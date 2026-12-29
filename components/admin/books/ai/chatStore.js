// Client-side multi-chat store + agent-loop runtime for the book assistant.
// Chats (and their full transcripts) live in localStorage -- never a key,
// never the shared Supabase db, consistent with every other AI setting in
// this app (see utils/admin/aiConfigStore.js). A chat keeps running (and can
// finish, or pause for approval) even while the panel shows a different
// chat or is closed, because the fetch + stream-reading loop here is a
// plain module-level function, not tied to any component's lifecycle.
import { useEffect, useState } from 'react';
import { loadAiConfig, getActiveProviderCreds, getProviderCredsById } from '@utils/admin/aiConfigStore';

const STORAGE_KEY = 'sb_admin_book_ai_chats';
const MAX_CHATS = 30;

// Fired whenever the assistant actually writes to a book, since the agent
// loop runs server-side and the book pages' own `books`/`book` state has no
// other way to learn their data just changed underneath them.
export const BOOK_AI_CHANGED_EVENT = 'sbt:book-ai-changed';
export const ISSUE_AI_CHANGED_EVENT = 'sbt:issue-ai-changed';

const listeners = new Set();
const controllers = new Map(); // chatId -> AbortController, in-flight only

// A chat's `scope` says what it's grounded in: 'books' (the default -- the
// library, or one book) or 'article' (the article open in the editor). A
// scope other than books registers a bridge from the page that owns it:
//   endpoint                 the agent-loop route to call
//   getContext()             -> { payload, snapshot }: extra request fields,
//                            read fresh on every send, plus what to keep
//                            for applying this turn's edits later
//   applyCall(call, snapshot) applies one clientSide tool call in the page and
//                            returns its tool result
//   clientTools              names of the tools applyCall handles
//   undo(change)             reverts one applied change; true when it did
const bridges = new Map();
export const registerChatBridge = (scope, bridge) => {
  bridges.set(scope, bridge);
  return () => {
    if (bridges.get(scope) === bridge) bridges.delete(scope);
  };
};
export const getChatBridge = (scope) => bridges.get(scope) || null;
const scopeOf = (chat) => chat?.scope || 'books';
const ENDPOINTS = { books: '/api/admin/books/ai-chat', issues: '/api/admin/issueboard-ai-chat' };
const endpointFor = (chat) => bridges.get(scopeOf(chat))?.endpoint || ENDPOINTS[scopeOf(chat)] || ENDPOINTS.books;

const notify = () => listeners.forEach((fn) => fn());

export const subscribeChats = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const readAll = () => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeAll = (chats) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(chats.slice(0, MAX_CHATS)));
  } catch {
    // ignore -- chat history just won't persist across reloads
  }
  notify();
};

const patchChat = (id, patch) => {
  const chats = readAll();
  const idx = chats.findIndex((c) => c.id === id);
  if (idx === -1) return;
  chats[idx] = { ...chats[idx], ...(typeof patch === 'function' ? patch(chats[idx]) : patch), updatedAt: Date.now() };
  writeAll(chats);
};

export const getChats = () => readAll().sort((a, b) => b.updatedAt - a.updatedAt);
export const getChat = (id) => readAll().find((c) => c.id === id) || null;
export const getChatsForBook = (bookId) => getChats().filter((c) => c.bookId === bookId);
export const getChatsInScope = (scope = 'books') => getChats().filter((c) => scopeOf(c) === scope);
export const isChatBusy = (id) => controllers.has(id);

export const createChat = ({ bookId = null, scope = 'books', title = 'New chat' } = {}) => {
  const creds = getActiveProviderCreds(loadAiConfig());
  const chat = {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    scope,
    bookId,
    messages: [],
    status: 'idle',
    pendingCalls: [],
    retry: null,
    error: null,
    changesApplied: [],
    providerId: creds.providerId || '',
    provider: creds.provider,
    model: creds.model,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  const chats = readAll();
  chats.unshift(chat);
  writeAll(chats);
  return chat.id;
};

// Resolves the creds a given chat should actually use: its own provider
// instance and its own chosen model, if that instance is still configured
// and ready, else the global active one (a removed/unready instance can't
// be used, so this falls back rather than silently failing). A chat's own
// `model` always wins over the instance's own saved model, so switching the
// model from one open chat never moves another chat (or the instance's own
// default, used by new chats and every other AI feature) off what it had.
export const credsForChat = (chat, config) => {
  const base = chat.providerId ? getProviderCredsById(config, chat.providerId) : getActiveProviderCreds(config);
  if (chat.model && base.providerId === chat.providerId) return { ...base, model: chat.model };
  return base;
};

// Switches one chat's own provider/model -- called from the panel header's
// switcher while that chat is open. Deliberately does not touch
// config.activeProviderId or the instance's own saved model: other chats,
// the next *new* chat, and every other AI feature keep whatever they
// already had, same as architecture's own per-chat pid/model override.
export const setChatProvider = (chatId, providerId, model) => {
  const config = loadAiConfig();
  const instance = (config.providers || []).find((p) => p.id === providerId);
  if (!instance) return;
  patchChat(chatId, { providerId, provider: instance.kind, model: model || instance.model || '' });
};

// Reuses the most recent still-empty chat for this focus (so repeatedly
// clicking "Ask AI" on the same book doesn't pile up blank chats), else
// starts a new one.
export const ensureChat = ({ bookId = null, scope = 'books', title = 'New chat' } = {}) => {
  const reusable = getChatsInScope(scope).find(
    (c) => c.bookId === bookId && c.messages.length === 0 && c.status === 'idle'
  );
  return reusable ? reusable.id : createChat({ bookId, scope, title });
};

export const deleteChat = (id) => {
  stopChat(id);
  writeAll(readAll().filter((c) => c.id !== id));
};

export const renameChat = (id, title) => patchChat(id, { title });

export const stopChat = (id) => {
  const controller = controllers.get(id);
  if (controller) controller.abort();
  controllers.delete(id);
  patchChat(id, (chat) => (chat.status === 'running' ? { status: 'idle', runStartedAt: 0 } : {}));
};

const titleFromText = (text) =>
  String(text || '')
    .trim()
    .slice(0, 60) || 'New chat';

const buildUserContent = (text, textFiles) => {
  if (!textFiles?.length) return text;
  const attached = textFiles.map((f) => `\n\n--- ${f.name} ---\n${f.text}`).join('');
  return `${text}${attached}`;
};

// How long the current request has been running (local models can take minutes); shown with each answer.
const tookSince = (chat) => (chat?.runStartedAt ? Date.now() - chat.runStartedAt : undefined);

// Reads the streamed ndjson response, updating the chat in localStorage (and
// notifying subscribers) as each event arrives.
const consumeStream = async (chatId, response) => {
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('ndjson')) {
    const payload = await response.json().catch(() => null);
    patchChat(chatId, (chat) => ({
      status: 'error',
      error: payload?.error?.message || `Request failed (HTTP ${response.status}).`,
      errorStatus: response.status,
      errorTookMs: tookSince(chat),
      runStartedAt: 0
    }));
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleEvent = (event) => {
    if (event.type === 'retry') {
      patchChat(chatId, { retry: event });
      return;
    }
    if (event.type === 'assistant-calls') {
      // Must land in chat.messages before any 'tool' event for this same
      // turn -- the server sends this one first, and ndjson lines are
      // handled in arrival order, so that ordering holds here too.
      patchChat(chatId, (chat) => ({
        messages: [...chat.messages, { role: 'assistant', content: event.content, toolCalls: event.toolCalls }]
      }));
      return;
    }
    if (event.type === 'tool') {
      patchChat(chatId, (chat) => ({
        retry: null,
        messages: [
          ...chat.messages,
          {
            role: 'tool',
            toolCallId: event.toolCallId,
            name: event.name,
            args: event.args,
            content: event.result,
            applied: event.applied
          }
        ]
      }));
      const result = event.result;
      const isBookChange = scopeOf(getChat(chatId)) === 'books';
      if (isBookChange && event.applied && result && !result.error && ('before' in result || 'after' in result)) {
        window.dispatchEvent(
          new CustomEvent(BOOK_AI_CHANGED_EVENT, {
            detail: { book: result.after || null, deletedId: result.after ? null : result.before?.id || null }
          })
        );
      }
      const isIssueChange = scopeOf(getChat(chatId)) === 'issues';
      if (isIssueChange && event.applied && result && !result.error && ('before' in result || 'after' in result)) {
        window.dispatchEvent(new CustomEvent(ISSUE_AI_CHANGED_EVENT, { detail: { name: event.name, result } }));
      }
      return;
    }
    if (event.type === 'needs-approval') {
      // Waiting for you isn't the model's time: the clock restarts when the run resumes.
      patchChat(chatId, { status: 'needs-approval', retry: null, pendingCalls: event.pendingCalls, runStartedAt: 0 });
      return;
    }
    if (event.type === 'done') {
      patchChat(chatId, (chat) => ({
        status: 'idle',
        retry: null,
        pendingCalls: [],
        changesApplied: [...chat.changesApplied, ...(event.changesApplied || [])],
        messages: [...chat.messages, { role: 'assistant', content: event.text, tookMs: tookSince(chat) }],
        runStartedAt: 0
      }));
      return;
    }
    if (event.type === 'error') {
      patchChat(chatId, (chat) => ({
        status: 'error',
        retry: null,
        error: event.message,
        errorTookMs: tookSince(chat),
        runStartedAt: 0
      }));
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        handleEvent(JSON.parse(line));
      } catch {
        // ignore a malformed line rather than breaking the whole stream
      }
    }
  }
};

const runRequest = async (chatId, payload) => {
  const controller = new AbortController();
  controllers.set(chatId, controller);
  patchChat(chatId, { status: 'running', error: null, retry: null, runStartedAt: Date.now(), errorTookMs: undefined });
  try {
    const response = await fetch(endpointFor(getChat(chatId)), {
      method: 'POST',
      mode: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
      signal: controller.signal,
      body: JSON.stringify(payload)
    });
    await consumeStream(chatId, response);
  } catch (error) {
    if (error.name !== 'AbortError') {
      patchChat(chatId, (chat) => ({
        status: 'error',
        error: error.message || 'Could not reach the server.',
        errorTookMs: tookSince(chat),
        runStartedAt: 0
      }));
    }
  } finally {
    controllers.delete(chatId);
  }
  // Edits the page applies itself can't be applied by the server even when
  // the chat is set to apply changes straight away, so they come back as
  // pending calls; apply them here without asking.
  const after = getChat(chatId);
  const bridge = bridges.get(scopeOf(after));
  if (
    after?.status === 'needs-approval' &&
    bridge &&
    (loadAiConfig().permissionMode || 'ask-list') === 'auto' &&
    after.pendingCalls.every((call) => bridge.clientTools?.includes(call.name))
  ) {
    await resolvePendingCalls(
      chatId,
      after.pendingCalls.map((c) => ({ id: c.id, name: c.name, args: c.args, approved: true }))
    );
  }
};

// The request fields every turn carries for this chat's provider/model.
const providerPayload = (chat, config) => {
  const creds = credsForChat(chat, config);
  return {
    provider: creds.provider,
    apiKey: creds.apiKey,
    baseUrl: creds.baseUrl,
    model: creds.model,
    connOpts: {
      auth: creds.auth,
      authHeader: creds.authHeader,
      apiVersion: creds.apiVersion,
      headers: creds.headers,
      proxy: creds.proxy,
      insecure: creds.insecure,
      ghHost: creds.ghHost,
      ccBin: creds.ccBin,
      cxBin: creds.cxBin
    },
    permissionMode: config.permissionMode || 'ask-list'
  };
};

// Reads the owning page's context (e.g. the article as it is right now) and
// keeps its snapshot on the chat, so the edits this turn proposes are later
// applied against exactly what the assistant was shown.
const scopeContext = (chatId) => {
  const bridge = bridges.get(scopeOf(getChat(chatId)));
  if (!bridge?.getContext) return {};
  const { payload = {}, snapshot = null } = bridge.getContext() || {};
  patchChat(chatId, { snapshot });
  return payload;
};

const assistantAndToolMessagesOnly = (messages) =>
  messages.map((m) =>
    m.role === 'tool' ? { role: 'tool', toolCallId: m.toolCallId, name: m.name, content: m.content } : m
  );

// Sends a new user turn in an existing chat. `images` are data: URLs,
// `textFiles` are [{name, text}] already read client-side. `readingPosition`
// is a short label (e.g. "Chapter 4: ..." or "Page 112") read fresh from the
// reader page at send time -- so "what's happening in this chapter" grounds
// on wherever the user actually is, not wherever they were when the chat
// was first opened.
export const sendMessage = async (
  chatId,
  { text, images = [], textFiles = [], skillDirectives = '', readingPosition = null }
) => {
  const chat = getChat(chatId);
  if (!chat) return;
  const userMessage = { role: 'user', content: buildUserContent(text, textFiles) };
  const nextMessages = [...chat.messages, userMessage];
  patchChat(chatId, (c) => ({
    messages: nextMessages,
    title: c.messages.length === 0 ? titleFromText(text) : c.title
  }));

  const config = loadAiConfig();
  await runRequest(chatId, {
    ...(scopeOf(chat) === 'books' ? { bookId: chat.bookId, readingPosition } : {}),
    ...scopeContext(chatId),
    messages: assistantAndToolMessagesOnly(nextMessages),
    imageDataUrls: images,
    ...(skillDirectives ? { skillDirectives } : {}),
    ...providerPayload(chat, config)
  });
};

// Approves/rejects the chat's current pendingCalls and resumes the loop.
// Edits the owning page applies itself (an article's) are applied here, in
// order, before the loop resumes; their results go back with the approval.
export const resolvePendingCalls = async (chatId, resolutions, { readingPosition = null } = {}) => {
  const chat = getChat(chatId);
  if (!chat) return;
  const bridge = bridges.get(scopeOf(chat));
  const resolved = resolutions.map((call) => {
    if (!call.approved || !bridge?.clientTools?.includes(call.name)) return call;
    try {
      return { ...call, result: bridge.applyCall(call, chat.snapshot) };
    } catch (error) {
      return { ...call, result: { error: error.message || 'The change could not be applied.' } };
    }
  });
  const config = loadAiConfig();
  await runRequest(chatId, {
    ...(scopeOf(chat) === 'books' ? { bookId: chat.bookId, readingPosition } : {}),
    ...scopeContext(chatId),
    messages: assistantAndToolMessagesOnly(chat.messages),
    ...providerPayload(chat, config),
    resolvePendingCalls: resolved
  });
};

// Reverts one applied update_book change by writing its "before" snapshot
// straight back through the normal book API -- independent of any chat, so
// it still works once the conversation has moved on. Only update_book is
// revertible this way; create_book/delete_book changes don't offer Undo in
// the UI since there is no single-field snapshot to restore.
export const undoChange = async (change, scope = 'books') => {
  const bridge = bridges.get(scope);
  if (bridge?.undo) {
    if (!bridge.undo(change)) throw new Error('That text has changed since, so it was left as it is.');
    return null;
  }
  const { updatePersistedBook } = await import('@utils/books/bookApi');
  if (change.name !== 'update_book' || !change.before) throw new Error('This change cannot be undone automatically.');
  const fields = { ...change.args?.fields };
  for (const key of Object.keys(fields)) {
    fields[key] = change.before[key];
  }
  const reverted = await updatePersistedBook(change.before.id, fields);
  window.dispatchEvent(new CustomEvent(BOOK_AI_CHANGED_EVENT, { detail: { book: reverted, deletedId: null } }));
  return reverted;
};

// --- React hooks -------------------------------------------------------

export const useChats = (scope = 'books') => {
  // Start empty so the first render matches the server (which has no
  // localStorage); the effect below fills in the stored chats after mount.
  const [chats, setChats] = useState([]);
  useEffect(() => {
    const refresh = () => setChats(getChatsInScope(scope));
    refresh();
    return subscribeChats(refresh);
  }, [scope]);
  return chats;
};

export const useChat = (chatId) => {
  const [chat, setChat] = useState(() => (chatId ? getChat(chatId) : null));
  useEffect(() => {
    const refresh = () => setChat(chatId ? getChat(chatId) : null);
    refresh();
    return subscribeChats(refresh);
  }, [chatId]);
  return chat;
};

// Any chat currently running or waiting on an approval -- drives the
// history button's status dot even when its own chat isn't open.
export const useHasAttentionNeeded = (scope = 'books') => {
  const chats = useChats(scope);
  return chats.some((c) => c.status === 'needs-approval')
    ? 'ask'
    : chats.some((c) => c.status === 'running')
      ? 'run'
      : null;
};

// --- Panel open/close + which chat is showing -----------------------
// Plain module state (not React context) so a book page's own "Ask AI"
// button can open the panel that AdminLayout mounts as its sibling,
// regardless of where in the tree the button lives.
let panelState = { isOpen: false, activeChatId: null };
const panelListeners = new Set();
const notifyPanel = () => panelListeners.forEach((fn) => fn());
const subscribePanelState = (fn) => {
  panelListeners.add(fn);
  return () => panelListeners.delete(fn);
};

export const openPanelForBook = ({ bookId = null, scope = 'books', title = 'Bookshelf chat' } = {}) => {
  const id = ensureChat({ bookId, scope, title });
  panelState = { isOpen: true, activeChatId: id };
  notifyPanel();
  return id;
};

export const openPanelWithChat = (chatId) => {
  panelState = { isOpen: true, activeChatId: chatId };
  notifyPanel();
};

export const closePanel = () => {
  panelState = { ...panelState, isOpen: false };
  notifyPanel();
};

export const setActivePanelChat = (chatId) => {
  panelState = { ...panelState, activeChatId: chatId };
  notifyPanel();
};

export const usePanelState = () => {
  const [state, setState] = useState(panelState);
  useEffect(() => subscribePanelState(() => setState(panelState)), []);
  return state;
};
