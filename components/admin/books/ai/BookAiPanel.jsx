import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  FiX,
  FiPlus,
  FiClock,
  FiSettings,
  FiSend,
  FiPaperclip,
  FiSquare,
  FiCheck,
  FiTrash2,
  FiCornerDownLeft,
  FiBookOpen,
  FiAlertTriangle,
  FiCamera,
  FiCopy,
  FiEdit3,
  FiFileText,
  FiHash,
  FiImage
} from 'react-icons/fi';
import { buildSkillDirectives, loadAiSkills } from '@utils/admin/aiSkillsStore';
import { LuSparkles } from 'react-icons/lu';
import { useBookAiContext } from './BookAiContext';
import {
  useChats,
  useChat,
  useHasAttentionNeeded,
  usePanelState,
  openPanelForBook,
  openPanelWithChat,
  closePanel,
  setActivePanelChat,
  deleteChat,
  stopChat,
  sendMessage,
  resolvePendingCalls,
  undoChange,
  isChatBusy,
  setChatProvider,
  credsForChat
} from './chatStore';
import { AiToasts } from './AiToasts';
import {
  loadAiConfig,
  saveAiConfig,
  isProviderReady,
  shortModelLabel,
  PROVIDER_KINDS,
  AI_CONFIG_CHANGED_EVENT
} from '@utils/admin/aiConfigStore';
import { supportsVision, VISION_RECOMMENDATION } from '@utils/admin/visionSupport';
import { ProviderMark, providerDisplayName } from '../../aiProviderMark';
import { Elapsed, formatDuration } from '@utils/books/useElapsed';
import DiffView from '../../DiffView';
import { blockLabel } from '@utils/admin/articleBlocks';

const AiSkillsModal = dynamic(() => import('./AiSkillsModal'), { ssr: false });
const MarkdownMessage = dynamic(() => import('./MarkdownMessage').then((m) => m.MarkdownMessage), { ssr: false });
const SettingsModal = dynamic(() => import('../../SettingsModal'), { ssr: false });

// Describes the provider/model a specific chat will actually use right now
// (its own choice if set and still valid, else the global default) -- the
// chat-scoped equivalent of AIModelBadge/useActiveAiModel, which only ever
// reflects the one global default and so showed the same badge for every
// chat regardless of which one was open.
const describeChatModel = (chat, config) => {
  if (!chat) return { id: '', provider: '', name: '', model: '', shortModel: '', instance: null, builtin: true };
  const creds = credsForChat(chat, config);
  const instance = (config.providers || []).find((p) => p.id === creds.providerId) || null;
  return {
    id: creds.providerId || '',
    provider: creds.provider,
    name: instance ? providerDisplayName(instance) : '',
    model: creds.model,
    shortModel: shortModelLabel(creds.model),
    instance,
    builtin: !instance
  };
};

const useChatActiveModel = (chat) => {
  const [info, setInfo] = useState(() => describeChatModel(chat, loadAiConfig()));
  useEffect(() => {
    const refresh = () => setInfo(describeChatModel(chat, loadAiConfig()));
    refresh();
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(AI_CONFIG_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
    // Keyed to the fields that actually change what's displayed, not the
    // whole chat object, so this doesn't refresh on every message/status
    // update -- only when the chat itself or its provider choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.id, chat?.providerId, chat?.model]);
  return info;
};

const ChatModelBadge = ({ info, className = '' }) => {
  const text = info.builtin
    ? 'No AI provider selected'
    : `${info.name}${info.shortModel ? ` · ${info.shortModel}` : ''}`;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight ${
        info.builtin
          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
          : 'border-emerald-500/30 bg-emerald-50/60 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
      } ${className}`}
      title={info.builtin ? 'Choose a provider in AI settings' : `This chat is using ${text}`}
    >
      {info.instance ? <ProviderMark instance={info.instance} size={12} /> : null}
      <span className='truncate'>{text}</span>
    </span>
  );
};

const SUGGESTED_PROMPTS = {
  book: (title) => [
    `What are the key themes in "${title}"?`,
    `Who would enjoy "${title}", and why?`,
    'Suggest a similar book to read next',
    "Summarize what I've noted about this book"
  ],
  library: [
    'What should I read next from my wishlist?',
    'Which books am I currently reading?',
    'Find a quote about a theme I care about',
    'What have I rated highest?'
  ],
  article: [
    'What is this article missing? Suggest sections to add.',
    'Tighten the introduction',
    'Add a class diagram of the main components',
    'Add a sequence diagram of the request flow',
    'Add a use case diagram for this system'
  ],
  issues: (projectName) => [
    `Create a task in ${projectName || 'this project'} with sensible defaults and acceptance criteria`,
    'List high-priority open issues',
    'Create a bug ticket for a login redirect issue',
    'Draft a story broken into subtasks'
  ],
  issue: (issueKey) => [
    `Define checklist for ${issueKey}`,
    `Break ${issueKey} down into subtasks`,
    `Improve the description and priority of ${issueKey}`,
    'Suggest edge cases and QA steps'
  ]
};

const PHOTO_PROMPT =
  "I'm attaching a photo of some books. Please: identify every distinct book you can see from its spine/cover; " +
  'look up or recall real details for each (author, year, genre, short description, key themes, target audience) ' +
  "rather than leaving fields blank or guessed; check my existing shelf first so you don't create duplicates; add " +
  'each new one to the closest-matching collection (check list_collections; ask me if none fits) with status ' +
  '"shelved" (On shelf) unless I say otherwise; then give me a short summary of what you added and what you skipped, and why.';

const TOOL_LABELS = {
  list_collections: 'Checked your collections',
  list_books: 'Looked through the library',
  get_book: 'Opened a book',
  search_quotes: 'Searched quotes',
  read_url: 'Read a web page',
  update_book: 'Updated a book',
  create_book: 'Added a book',
  delete_book: 'Removed a book',
  insert_blocks: 'Added to the article',
  replace_block: 'Rewrote',
  delete_block: 'Deleted',
  list_projects: 'Checked projects',
  list_project_statuses: 'Checked workflow statuses',
  list_issues: 'Searched issues',
  get_issue: 'Read issue details',
  create_issue: 'Created an issue',
  update_issue: 'Updated an issue',
  create_checklist: 'Created a checklist',
  add_checklist_items: 'Added checklist items',
  create_subtasks: 'Created subtasks',
  add_comment: 'Added a comment'
};

// The same article tools, as proposals awaiting approval.
const PENDING_LABELS = {
  insert_blocks: 'Insert',
  replace_block: 'Replace',
  delete_block: 'Delete'
};

const ARTICLE_TOOLS = new Set(['insert_blocks', 'replace_block', 'delete_block']);
const findBlock = (blocks, id) =>
  (blocks || []).find(
    (b) =>
      b.id ===
      String(id || '')
        .trim()
        .toUpperCase()
  ) || null;

// "after B7 “The cache…”", "B12 diagram" -- where an article edit lands.
const describeArticleTarget = (call, blocks) => {
  const args = call.args || {};
  if (call.name === 'insert_blocks') {
    const where = String(args.after || 'end').toLowerCase();
    if (where === 'start') return 'at the start';
    if (where === 'end') return 'at the end';
    const block = findBlock(blocks, args.after);
    return `after ${String(args.after).toUpperCase()}${block ? ` ${blockLabel(block)}` : ''}`;
  }
  const block = findBlock(blocks, args.block);
  return `${String(args.block || '').toUpperCase()}${block ? ` ${blockLabel(block)}` : ''}`;
};

// What a proposed article edit will do: new text and diagrams drawn as the
// reader will see them (diagram first, code a click away), a rewrite as a
// word diff, a deletion struck through.
const ArticleEditPreview = ({ call, blocks }) => {
  const markdown = String(call.args?.markdown || '');
  const block = findBlock(blocks, call.name === 'insert_blocks' ? null : call.args?.block);
  if (call.name === 'delete_block') {
    return block ? (
      <p className='line-clamp-4 whitespace-pre-wrap text-[11px] text-rose-700 line-through decoration-rose-400/70 dark:text-rose-300'>
        {block.text}
      </p>
    ) : null;
  }
  const hasDiagramOrCode = /(^|\n)\s*(```|~~~)/.test(markdown) || /(^|\n)\s*(```|~~~)/.test(block?.text || '');
  if (call.name === 'replace_block' && block && !hasDiagramOrCode) {
    return <DiffView before={block.text} after={markdown} />;
  }
  return (
    <div className='text-[12px] text-slate-800 dark:text-slate-100'>
      <MarkdownMessage content={markdown} />
    </div>
  );
};

const describeArgs = (name, args) => {
  if (!args) return '';
  if (name === 'insert_blocks') return args.after ? `after ${args.after}` : '';
  if (name === 'replace_block' || name === 'delete_block') return args.block || '';
  if (name === 'update_book' || name === 'get_book' || name === 'delete_book') return args.id ? `#${args.id}` : '';
  if (name === 'create_book') return args.fields?.title || '';
  if (name === 'list_books') return [args.shelf, args.status, args.query].filter(Boolean).join(' · ');
  if (name === 'search_quotes' || name === 'read_url') return args.query || args.url || '';
  return '';
};

const MAX_IMAGE_DIM = 1600;
const IMAGE_JPEG_QUALITY = 0.82;

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// Compress large photos client-side before sending base64 payloads through
// serverless API routes (Vercel hard-caps request bodies at 4.5 MB).
const compressImageToDataUrl = async (file) => {
  const raw = await readFileAsDataUrl(file);
  if (typeof Image === 'undefined' || typeof document === 'undefined') return raw;
  // Skip small files that are already well under API limits.
  if (file.size <= 350 * 1024 && /^image\/(jpeg|webp|png)$/i.test(file.type)) return raw;
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = raw;
    });
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY);
  } catch {
    return raw;
  }
};

const readFileAsText = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });

const MAX_ATTACHMENTS = 20;

const ToolChip = ({ call, result, chatId }) => {
  const { scope = 'books' } = useBookAiContext();
  const [undoing, setUndoing] = useState(false);
  const [undone, setUndone] = useState(false);
  const [undoError, setUndoError] = useState('');
  const label = TOOL_LABELS[call.name] || call.name;
  const detail = describeArgs(call.name, call.args);
  const hasError = Boolean(result?.content?.error);
  const skipped = Boolean(result?.content?.skipped);
  const change = result?.content && !hasError && !skipped && 'after' in result.content ? result.content : null;

  const handleUndo = async () => {
    setUndoing(true);
    try {
      await undoChange({ name: call.name, args: call.args, before: change.before, after: change.after }, scope);
      setUndone(true);
    } catch (error) {
      setUndoError(error?.message || 'Could not undo this change.');
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className='flex flex-wrap items-center gap-2 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-2.5 py-1.5 text-[11px] text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
      {skipped ? (
        <FiX aria-hidden='true' className='size-3 shrink-0 text-[#635648] dark:text-[#c9bbaa]' />
      ) : hasError ? (
        <FiAlertTriangle aria-hidden='true' className='size-3 shrink-0 text-rose-700 dark:text-rose-300' />
      ) : (
        <FiCheck aria-hidden='true' className='size-3 shrink-0 text-[#145b43] dark:text-[#88dbb6]' />
      )}
      <span className='truncate'>
        {label}
        {detail ? <span className='text-[#635648] dark:text-[#c9bbaa]'> · {detail}</span> : ''}
        {hasError ? <span className='text-rose-700 dark:text-rose-300'> — {result.content.error}</span> : ''}
        {skipped ? <span className='text-[#635648] dark:text-[#c9bbaa]'> — rejected</span> : ''}
      </span>
      {undoError && (
        <span role='alert' className='ml-auto shrink-0 font-semibold text-rose-700 dark:text-rose-300'>
          {undoError}
        </span>
      )}
      {change && !undone && (call.name === 'update_book' || (scope === 'article' && change.after)) && (
        <button
          type='button'
          onClick={handleUndo}
          disabled={undoing}
          className='ml-auto min-h-8 shrink-0 rounded px-1.5 font-semibold text-[#145b43] hover:underline disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#88dbb6]'
        >
          {undoing ? 'Undoing…' : 'Undo'}
        </button>
      )}
      {undone && <span className='ml-auto shrink-0 font-semibold text-[#145b43] dark:text-[#88dbb6]'>Undone</span>}
    </div>
  );
};

const ISSUE_PREVIEW_TOOLS = new Set([
  'create_issue',
  'update_issue',
  'create_checklist',
  'add_checklist_items',
  'create_subtasks'
]);

const IssueEditPreview = ({ call, args, onChangeArgs, disabled }) => {
  const { name } = call;
  if (name === 'create_issue' || name === 'update_issue') {
    return (
      <div className='space-y-2 text-xs'>
        <div className='flex flex-wrap items-center gap-1.5'>
          {args.projectKey && (
            <span className='rounded-md bg-[#145b43]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
              {args.projectKey}
            </span>
          )}
          {args.issueKey && (
            <span className='rounded-md bg-[#145b43]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
              {args.issueKey}
            </span>
          )}
          {name === 'create_issue' && (
            <select
              aria-label='Issue type'
              disabled={disabled}
              value={args.issueType || 'task'}
              onChange={(e) => onChangeArgs({ ...args, issueType: e.target.value })}
              className='rounded-md border border-[#dfd7c8] bg-[#fcf8ef] px-1.5 py-0.5 text-[11px] font-semibold capitalize text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
            >
              {['task', 'story', 'bug', 'epic'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label='Issue priority'
            disabled={disabled}
            value={args.priority || 'medium'}
            onChange={(e) => onChangeArgs({ ...args, priority: e.target.value })}
            className='rounded-md border border-[#dfd7c8] bg-[#fcf8ef] px-1.5 py-0.5 text-[11px] font-semibold capitalize text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
          >
            {['highest', 'high', 'medium', 'low', 'lowest'].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          {name === 'create_issue' && (
            <input
              type='number'
              min={1}
              max={21}
              aria-label='Story points'
              placeholder='pts'
              disabled={disabled}
              value={args.storyPoints ?? ''}
              onChange={(e) =>
                onChangeArgs({ ...args, storyPoints: e.target.value ? Number(e.target.value) : undefined })
              }
              className='w-14 rounded-md border border-[#dfd7c8] bg-[#fcf8ef] px-1.5 py-0.5 text-[11px] font-semibold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
            />
          )}
        </div>
        {(args.title !== undefined || name === 'create_issue') && (
          <input
            type='text'
            aria-label='Preview issue title'
            disabled={disabled}
            value={args.title || ''}
            onChange={(e) => onChangeArgs({ ...args, title: e.target.value })}
            placeholder='Issue title'
            className='w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1.5 text-xs font-semibold text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
          />
        )}
        {(args.description !== undefined || name === 'create_issue') && (
          <textarea
            rows={3}
            aria-label='Preview issue description'
            disabled={disabled}
            value={args.description || ''}
            onChange={(e) => onChangeArgs({ ...args, description: e.target.value })}
            placeholder='Description & acceptance criteria…'
            className='w-full resize-y rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1.5 text-xs leading-relaxed text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
          />
        )}
      </div>
    );
  }
  if (name === 'create_checklist' || name === 'add_checklist_items') {
    return (
      <div className='space-y-1 text-xs text-[#302821] dark:text-[#faf3e6]'>
        {args.title && <p className='font-semibold'>{args.title}</p>}
        <ul className='ml-4 list-disc space-y-0.5 text-[11px] text-[#635648] dark:text-[#c9bbaa]'>
          {(args.items || []).map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>
    );
  }
  if (name === 'create_subtasks') {
    return (
      <ul className='ml-4 list-disc space-y-1 text-[11px] text-[#302821] dark:text-[#faf3e6]'>
        {(args.subtasks || []).map((sub, idx) => (
          <li key={idx}>
            <b>{sub.title}</b>
            {sub.priority ? <span className='ml-1 text-[#635648] dark:text-[#c9bbaa]'>({sub.priority})</span> : null}
          </li>
        ))}
      </ul>
    );
  }
  return null;
};

const PendingApprovalCard = ({ chat }) => {
  const [busy, setBusy] = useState(false);
  const { getReadingPosition, scope = 'books' } = useBookAiContext();
  // Every proposed change starts ticked; untick one to reject just that one.
  const [skipped, setSkipped] = useState(() => new Set());
  const [editedArgs, setEditedArgs] = useState({});
  const [regenNote, setRegenNote] = useState('');
  const [regenOpen, setRegenOpen] = useState(false);
  const blocks = chat.snapshot?.blocks;
  const isArticle = scope === 'article';
  const hasIssueDraft = chat.pendingCalls.some((c) => c.name === 'create_issue' || c.name === 'update_issue');
  const chosen = chat.pendingCalls.filter((c) => !skipped.has(c.id)).length;

  const regenerate = async () => {
    setBusy(true);
    const hint = regenNote.trim();
    try {
      await resolvePendingCalls(
        chat.id,
        chat.pendingCalls.map((c) => ({
          id: c.id,
          name: c.name,
          args: editedArgs[c.id] ?? c.args,
          approved: false
        })),
        { readingPosition: getReadingPosition?.() || null }
      );
      setRegenNote('');
      setRegenOpen(false);
      await sendMessage(chat.id, {
        text: hint
          ? `Please regenerate an alternative version of the proposed issue draft with this direction: ${hint}`
          : 'Please regenerate a fresh alternative version of the proposed issue draft (title, description, and acceptance criteria).',
        readingPosition: getReadingPosition?.() || null
      });
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (approveIds) => {
    setBusy(true);
    try {
      await resolvePendingCalls(
        chat.id,
        chat.pendingCalls.map((c) => ({
          id: c.id,
          name: c.name,
          args: editedArgs[c.id] ?? c.args,
          approved: approveIds.has(c.id)
        })),
        { readingPosition: getReadingPosition?.() || null }
      );
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id) =>
    setSkipped((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className='rounded-xl border border-amber-300/70 bg-amber-50/80 p-3 text-xs dark:border-amber-800/60 dark:bg-amber-950/30'>
      <p className='mb-2 flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300'>
        <FiAlertTriangle className='size-3.5' />
        {isArticle ? 'Wants to change the article' : 'Wants to make these changes'}
      </p>
      <ul className='mb-3 space-y-1.5'>
        {chat.pendingCalls.map((call) => {
          const articleEdit = ARTICLE_TOOLS.has(call.name);
          const issueEdit = ISSUE_PREVIEW_TOOLS.has(call.name);
          const on = !skipped.has(call.id);
          return (
            <li key={call.id} className={`rounded-lg bg-white/80 dark:bg-slate-900/60 ${on ? '' : 'opacity-55'}`}>
              <label className='flex cursor-pointer items-center gap-2 px-2 py-1.5'>
                <input
                  type='checkbox'
                  checked={on}
                  disabled={busy}
                  onChange={() => toggle(call.id)}
                  className='accent-amber-600'
                />
                <span className='min-w-0 truncate text-slate-700 dark:text-slate-200'>
                  {articleEdit ? (
                    <>
                      <b>{PENDING_LABELS[call.name]}</b> {describeArticleTarget(call, blocks)}
                    </>
                  ) : (
                    <>
                      {TOOL_LABELS[call.name] || call.name}
                      {describeArgs(call.name, editedArgs[call.id] ?? call.args)
                        ? ` · ${describeArgs(call.name, editedArgs[call.id] ?? call.args)}`
                        : ''}
                    </>
                  )}
                </span>
              </label>
              {articleEdit && on && (
                <div className='max-h-80 overflow-y-auto border-t border-amber-100 px-2.5 py-2 dark:border-amber-900/40'>
                  <ArticleEditPreview call={call} blocks={blocks} />
                </div>
              )}
              {issueEdit && on && (
                <div className='max-h-80 overflow-y-auto border-t border-[#dfd7c8]/60 px-2.5 py-2 dark:border-[#463f37]'>
                  <IssueEditPreview
                    call={call}
                    args={editedArgs[call.id] ?? call.args ?? {}}
                    disabled={busy}
                    onChangeArgs={(next) => setEditedArgs((prev) => ({ ...prev, [call.id]: next }))}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {hasIssueDraft && regenOpen && (
        <div className='flex gap-1.5'>
          <input
            type='text'
            value={regenNote}
            onChange={(e) => setRegenNote(e.target.value)}
            placeholder='Optional steering (e.g. shorter, more technical)…'
            className='min-h-8 flex-1 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-[11px] dark:border-[#463f37] dark:bg-[#21221f]'
          />
          <button
            type='button'
            disabled={busy}
            onClick={regenerate}
            className='min-h-8 rounded-lg bg-[#d38b30] px-2.5 text-[11px] font-bold text-white hover:bg-[#b87624] disabled:opacity-50'
          >
            Go
          </button>
        </div>
      )}
      <div className='flex flex-wrap gap-2'>
        <button
          type='button'
          disabled={busy || chosen === 0}
          onClick={() => resolve(new Set(chat.pendingCalls.filter((c) => !skipped.has(c.id)).map((c) => c.id)))}
          className='min-h-10 flex-[1.5] rounded-lg bg-[#145b43] px-3 py-1.5 font-bold text-white hover:bg-[#104a36] disabled:opacity-50 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18]'
        >
          {chosen === chat.pendingCalls.length
            ? isArticle
              ? chosen === 1
                ? 'Apply'
                : 'Apply all'
              : 'Approve all'
            : `${isArticle ? 'Apply' : 'Approve'} ${chosen} of ${chat.pendingCalls.length}`}
        </button>
        {hasIssueDraft && (
          <button
            type='button'
            disabled={busy}
            onClick={() => (regenOpen ? regenerate() : setRegenOpen(true))}
            className='min-h-10 rounded-lg border border-[#d38b30]/60 bg-[#d38b30]/10 px-3 py-1.5 font-bold text-[#8a5514] hover:bg-[#d38b30]/20 disabled:opacity-50 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:text-[#f2c078]'
          >
            Regenerate
          </button>
        )}
        <button
          type='button'
          disabled={busy}
          onClick={() => resolve(new Set())}
          className='min-h-10 flex-1 rounded-lg border border-[#dfd7c8] bg-transparent px-3 py-1.5 font-bold text-[#302821] hover:bg-[#f7f1e3] disabled:opacity-50 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
        >
          Reject all
        </button>
      </div>
    </div>
  );
};

// Lets you switch which configured assistant/model answers THIS chat right
// from the panel header, instead of only in Settings -- mirrors the
// architecture project's click-the-model-badge switcher. Scoped to the
// chat that's currently open: picking one here never moves any other chat,
// and switching to another chat shows that chat's own choice instead.
// Exported so other book surfaces (the EPUB/PDF/markdown readers) can show
// the same "which AI, which model, click to switch" control without a chat
// -- same dropdown, same provider list, just pointed at whatever onPick
// does for that surface instead of one chat's own provider/model.
export const ProviderSwitcher = ({
  activeInstanceId,
  activeModelId,
  onPick,
  onClose,
  onOpenSettings,
  header,
  hideList,
  children
}) => {
  const [config] = useState(() => loadAiConfig());
  const providers = config.providers || [];

  const pick = (id, model) => {
    const instance = providers.find((p) => p.id === id);
    if (!instance || !isProviderReady(instance)) return;
    onPick(id, model || instance.model);
    onClose();
  };

  return (
    <div
      role='menu'
      aria-label='AI providers and models'
      className='absolute left-0 top-9 z-20 max-h-80 w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'
    >
      {header}
      {!hideList && (
        <>
          {providers.length === 0 && (
            <p className='px-2 py-3 text-center text-xs text-[#635648] dark:text-[#c9bbaa]'>
              No assistants configured yet.
            </p>
          )}
          {providers.map((p) => {
            const ready = isProviderReady(p);
            const isActive = activeInstanceId === p.id;
            return (
              <div key={p.id}>
                <button
                  type='button'
                  role='menuitemradio'
                  aria-checked={isActive}
                  onClick={() => (ready ? pick(p.id) : onOpenSettings())}
                  className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] ${
                    isActive
                      ? 'bg-emerald-50 text-[#145b43] dark:bg-emerald-950/40 dark:text-[#88dbb6]'
                      : 'text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  }`}
                >
                  <ProviderMark instance={p} size={18} />
                  <span className='min-w-0 flex-1 truncate font-semibold'>{providerDisplayName(p)}</span>
                  <span className='shrink-0 text-[10px] text-[#635648] dark:text-[#c9bbaa]'>
                    {ready ? (PROVIDER_KINDS[p.kind]?.local ? 'local' : 'cloud') : 'Set up…'}
                  </span>
                </button>
                {isActive && p.models?.length > 1 && (
                  <div className='mb-1 ml-7 flex flex-col'>
                    {p.models.slice(0, 12).map((m) => (
                      <button
                        key={m}
                        type='button'
                        role='menuitemradio'
                        aria-checked={m === activeModelId}
                        onClick={() => pick(p.id, m)}
                        className={`min-h-8 rounded-md px-2 py-1 text-left text-[11px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] ${
                          m === activeModelId
                            ? 'font-bold text-[#145b43] dark:text-[#88dbb6]'
                            : 'text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                        }`}
                      >
                        {shortModelLabel(m)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <hr className='my-1 border-[#dfd7c8] dark:border-[#463f37]' />
          <button
            type='button'
            role='menuitem'
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className='min-h-9 w-full rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] hover:text-[#302821] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
          >
            AI settings…
          </button>
        </>
      )}
      {children}
    </div>
  );
};

// A hover-only toolbar on each message bubble: copy its text, and (user
// messages only) load it back into the composer so it can be appended to
// and re-sent without retyping it.
const MessageBubble = ({ msg, chat, toolResultsByCallId, onReuse }) => {
  const [copied, setCopied] = useState(false);
  const { onSaveMessage } = useBookAiContext();
  const text = typeof msg.content === 'string' ? msg.content : '';
  // An assistant turn that only made tool calls has nothing to show until
  // their results arrive (while they wait for approval, the card below
  // shows them instead) -- don't draw an empty bubble for it.
  if (msg.role === 'assistant' && !text && !msg.toolCalls?.some((call) => toolResultsByCallId[call.id])) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard permission denied or unavailable -- the button just won't flip to "Copied"
    }
  };

  return (
    <div className={`group flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
      <div className={`flex max-w-[88%] flex-col gap-1 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
        <div
          className={`rounded-2xl px-3.5 py-2.5 text-[13px] ${
            msg.role === 'user'
              ? 'bg-[#145b43] text-white dark:bg-[#88dbb6] dark:text-[#191a18]'
              : 'border border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
          }`}
        >
          {msg.role === 'user' ? (
            <p className='whitespace-pre-wrap leading-relaxed'>{msg.content}</p>
          ) : (
            <>
              {msg.content ? <MarkdownMessage content={msg.content} /> : null}
              {msg.toolCalls?.length > 0 && (
                <div className='mt-2 space-y-1.5'>
                  {msg.toolCalls
                    .filter((call) => toolResultsByCallId[call.id])
                    .map((call) => (
                      <ToolChip key={call.id} call={call} result={toolResultsByCallId[call.id]} chatId={chat.id} />
                    ))}
                </div>
              )}
            </>
          )}
        </div>
        {msg.role === 'assistant' && msg.tookMs > 0 && (
          <span className='px-1 text-[10px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
            Answered in {formatDuration(msg.tookMs)}
          </span>
        )}
        {text && (
          <div className='flex flex-wrap items-center gap-2 px-1 opacity-85 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 focus-within:opacity-100'>
            <button
              type='button'
              onClick={handleCopy}
              title='Copy text'
              className='inline-flex min-h-8 items-center gap-1 rounded px-1 text-[11px] font-medium text-[#635648] hover:text-[#145b43] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:text-[#88dbb6]'
            >
              {copied ? (
                <FiCheck aria-hidden='true' className='size-3 text-[#145b43] dark:text-[#88dbb6]' />
              ) : (
                <FiCopy aria-hidden='true' className='size-3' />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
            {msg.role === 'user' && (
              <button
                type='button'
                onClick={() => onReuse(text)}
                title='Load this back into the composer to edit and re-send'
                className='inline-flex min-h-8 items-center gap-1 rounded px-1 text-[11px] font-medium text-[#635648] hover:text-[#145b43] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:text-[#88dbb6]'
              >
                <FiEdit3 aria-hidden='true' className='size-3' /> Edit &amp; resend
              </button>
            )}
            {msg.role === 'assistant' && onSaveMessage && (
              <button
                type='button'
                onClick={() => onSaveMessage(text)}
                title='Save this reply as a chapter in your Study Book'
                className='inline-flex min-h-8 items-center gap-1 rounded px-1 text-[11px] font-medium text-[#635648] hover:text-[#145b43] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:text-[#88dbb6]'
              >
                <FiBookOpen aria-hidden='true' className='size-3' /> Save to Study Book
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// `embedded`: renders the exact same chat (header model badge/switcher,
// history, message log, tool chips, approval cards, composer) inline in
// the page's own layout instead of as the floating docked panel -- same
// component, same chatStore state, just a different shell around it, so a
// page that wants "its own chat box" never reimplements the chat itself.
export const BookAiPanel = ({
  embedded = false,
  hideLauncher = false,
  passage,
  inputPlaceholder = 'Ask, paste a link, or attach files…',
  ProviderMenu = ProviderSwitcher
} = {}) => {
  const { focusedBook: contextBook, getReadingPosition, scope = 'books', article, issue, project } = useBookAiContext();
  const isArticle = scope === 'article';
  const isIssues = scope === 'issues';
  // In the article editor the chat's focus is the open article (its key
  // takes the place of a book id), never a book. In Issueboard it is the open
  // issue or project.
  const focusedBook = isArticle || isIssues ? null : contextBook;
  const focus = isArticle
    ? { id: article?.key || null, title: article?.title?.trim() || 'Untitled article' }
    : isIssues
      ? {
          id: issue?.key || project?.key || null,
          title: issue?.key ? `${issue.key}: ${issue.title || 'Issue'}` : project?.name || project?.key || 'Issueboard'
        }
      : { id: focusedBook?.id || null, title: focusedBook?.title || 'Bookshelf chat' };
  const openFocus = () => openPanelForBook({ bookId: focus.id, scope, title: focus.title });
  const { isOpen, activeChatId } = usePanelState();
  const chats = useChats(scope);
  const chat = useChat(activeChatId);
  const attention = useHasAttentionNeeded(scope);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [fullSettingsOpen, setFullSettingsOpen] = useState(false);
  const [permissionMode, setPermissionMode] = useState(() => loadAiConfig().permissionMode || 'ask-list');
  const [input, setInput] = useState('');
  // Sent-message recall (Up/Down arrows), mirroring the VS Code extension's
  // chat input: in-memory only for this mounted session, never persisted,
  // so it's gone on reload. historyIndex -1 means "not browsing".
  const sentHistoryRef = useRef([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const draftBeforeHistoryRef = useRef('');
  // A passage is a draft. Only the reader can submit it to the provider.
  useEffect(() => {
    if (!passage?.quote) return;
    setInput((current) => [current, '“' + passage.quote + '”'].filter(Boolean).join('\n\n'));
    textareaRef.current?.focus();
  }, [passage]);
  const [attachments, setAttachments] = useState([]);
  const [skills, setSkills] = useState(() => loadAiSkills());
  const [skillsOpen, setSkillsOpen] = useState(false); // [{kind:'image'|'text', name, dataUrl|text}]
  // Skills and attach used to be two separate icon buttons, each eating
  // into the textarea's width -- real estate that's especially tight on
  // the 80vw mobile panel (PORT-121). One "+" menu now covers both.
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');

  useEffect(() => {
    if (embedded) return undefined;
    const toggle = () => {
      if (isOpen) closePanel();
      else openPanelForBook({ bookId: focus.id, scope, title: focus.title });
    };
    window.addEventListener('sb:toggle-book-ai', toggle);
    return () => window.removeEventListener('sb:toggle-book-ai', toggle);
  }, [embedded, isOpen, focus.id, focus.title, scope]);
  const logRef = useRef(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const textareaRef = useRef(null);
  const activeModel = useChatActiveModel(chat);

  const hasImageAttachment = attachments.some((a) => a.kind === 'image');
  const visionStatus = useMemo(
    () => (hasImageAttachment ? supportsVision(activeModel.provider, activeModel.model) : 'yes'),
    [hasImageAttachment, activeModel.provider, activeModel.model]
  );
  const activeProviderLabel = activeModel.name;

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [chat?.messages?.length, chat?.status]);

  const toolResultsByCallId = useMemo(
    () => Object.fromEntries((chat?.messages || []).filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m])),
    [chat?.messages]
  );

  // Re-grounds the showing chat to *this page's* book whenever the page's
  // own focus changes -- covers both embedded mode (no launcher to click,
  // so there must always be a live chat) and the floating panel left open
  // while navigating to a different book's page, which otherwise keeps
  // answering from whatever book the chat was last grounded in. Gated on
  // the book id actually changing (not just a chat switch) so picking an
  // older chat from the history menu is never fought by this effect, and
  // skipped while the current chat is running/awaiting approval so no
  // in-flight turn is silently abandoned.
  const groundedBookIdRef = useRef();
  useEffect(() => {
    const pageBookId = focus.id;
    if (groundedBookIdRef.current === pageBookId) return;
    groundedBookIdRef.current = pageBookId;
    if (!embedded && !isOpen) return;
    if (chat && (chat.status === 'running' || chat.status === 'needs-approval')) return;
    if (activeChatId && (chat?.bookId || null) === pageBookId && (chat?.scope || 'books') === scope) return;
    openFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.id]);

  const handleOpen = openFocus;

  const handleNewChat = () => {
    openFocus();
    setHistoryOpen(false);
  };

  const handlePermissionChange = (mode) => {
    setPermissionMode(mode);
    saveAiConfig({ ...loadAiConfig(), permissionMode: mode });
  };

  const addFiles = async (fileList) => {
    const all = Array.from(fileList || []);
    const remaining = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    const skipped = [];
    if (all.length > remaining) {
      skipped.push(`${all.length - remaining} file(s) skipped (max ${MAX_ATTACHMENTS} attachments)`);
    }
    const files = all.slice(0, remaining);
    const next = [];
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        if (file.size > 15 * 1024 * 1024) {
          skipped.push(`"${file.name}" is over 15 MB`);
          continue;
        }
        try {
          next.push({ kind: 'image', name: file.name, dataUrl: await compressImageToDataUrl(file) });
        } catch {
          skipped.push(`"${file.name}" couldn’t be read`);
        }
      } else {
        if (file.size > 200 * 1024) {
          skipped.push(`"${file.name}" is over 200 KB`);
          continue;
        }
        next.push({ kind: 'text', name: file.name, text: await readFileAsText(file) });
      }
    }
    setAttachmentError(skipped.join(' · '));
    setAttachments((cur) => [...cur, ...next].slice(0, MAX_ATTACHMENTS));
  };

  const handleAddFromCamera = () => {
    setInput(PHOTO_PROMPT);
    cameraInputRef.current?.click();
  };

  const handleAddFromGallery = () => {
    setInput(PHOTO_PROMPT);
    galleryInputRef.current?.click();
  };

  // "Edit & resend" on a past message: loads its text back into the
  // composer (appending to whatever's already typed, if anything) instead
  // of resending it outright, so it can be tweaked first.
  const handleReuse = (text) => {
    setInput((cur) => (cur.trim() ? `${cur}\n${text}` : text));
    textareaRef.current?.focus();
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const rawText = input.trim();
    if (!rawText || !chat) return;
    const history = sentHistoryRef.current;
    if (history[history.length - 1] !== rawText) history.push(rawText);
    setHistoryIndex(-1);
    setInput('');
    const { directives } = buildSkillDirectives(rawText, skills);
    const images = attachments.filter((a) => a.kind === 'image').map((a) => a.dataUrl);
    const textFiles = attachments.filter((a) => a.kind === 'text').map((a) => ({ name: a.name, text: a.text }));
    setAttachments([]);
    await sendMessage(chat.id, {
      text: rawText,
      images,
      textFiles,
      skillDirectives: directives,
      readingPosition: getReadingPosition?.() || null
    });
  };

  const insertSkillSlug = (slug) => {
    setInput((cur) => {
      const token = `#${slug} `;
      if (/(?:^|\s)#[a-z0-9-]*$/i.test(cur)) return cur.replace(/#[a-z0-9-]*$/i, token);
      return cur.trim() ? `${cur.trimEnd()} ${token}` : token;
    });
    textareaRef.current?.focus();
  };

  const hashMatch = /(?:^|\s)#([a-z0-9-]*)$/i.exec(input);
  const matchingSkills = hashMatch
    ? skills.filter((s) => s.enabled && s.slug.startsWith(hashMatch[1].toLowerCase())).slice(0, 6)
    : [];

  // Only recalls history when the cursor has nowhere else to go -- the
  // first line for Up, the last line for Down -- so normal cursor movement
  // through multiline text is never hijacked.
  const isOnFirstLine = (el) => !el.value.slice(0, el.selectionStart).includes('\n');
  const isOnLastLine = (el) => !el.value.slice(el.selectionEnd).includes('\n');

  const moveHistory = (direction) => {
    const history = sentHistoryRef.current;
    if (!history.length) return false;
    if (direction === 'up') {
      if (historyIndex === -1) {
        draftBeforeHistoryRef.current = input;
        setHistoryIndex(history.length - 1);
        setInput(history[history.length - 1]);
        return true;
      }
      if (historyIndex === 0) return false;
      setHistoryIndex(historyIndex - 1);
      setInput(history[historyIndex - 1]);
      return true;
    }
    if (historyIndex === -1) return false;
    if (historyIndex < history.length - 1) {
      setHistoryIndex(historyIndex + 1);
      setInput(history[historyIndex + 1]);
    } else {
      setHistoryIndex(-1);
      setInput(draftBeforeHistoryRef.current);
    }
    return true;
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
      return;
    }
    if (matchingSkills.length > 0) return; // leave arrows for the #skill suggestion list
    const plain = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
    if (plain && e.key === 'ArrowUp' && isOnFirstLine(e.currentTarget) && moveHistory('up')) {
      e.preventDefault();
    } else if (plain && e.key === 'ArrowDown' && isOnLastLine(e.currentTarget) && moveHistory('down')) {
      e.preventDefault();
    }
  };

  // Controlled value changes don't move the caret on their own; land it at
  // the end so continued typing/navigating picks up where recall left off.
  useEffect(() => {
    if (historyIndex === -1) return;
    const el = textareaRef.current;
    if (!el) return;
    requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
  }, [historyIndex]);

  useEffect(() => {
    if (embedded || !isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (switcherOpen) setSwitcherOpen(false);
        else if (historyOpen) setHistoryOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (composerMenuOpen) setComposerMenuOpen(false);
        else closePanel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [embedded, isOpen, switcherOpen, historyOpen, settingsOpen, composerMenuOpen]);

  if (!embedded && !isOpen) {
    if (hideLauncher) return <AiToasts openChatId={activeChatId} onOpenChat={openPanelWithChat} scope={scope} />;
    return (
      <>
        <button
          type='button'
          onClick={handleOpen}
          className='fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-[#145b43] px-4 py-3 text-xs font-bold text-white shadow-xl hover:bg-[#104a36] focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18]'
        >
          <LuSparkles className='size-4 text-[#f2b799] dark:text-[#8d422b]' aria-hidden='true' />
          Ask AI
          {attention && (
            <span
              className={`size-2 rounded-full ${attention === 'ask' ? 'bg-[#d38b30]' : 'bg-white motion-safe:animate-pulse'}`}
            />
          )}
        </button>
        <AiToasts openChatId={activeChatId} onOpenChat={openPanelWithChat} scope={scope} />
      </>
    );
  }

  const busy = chat ? isChatBusy(chat.id) || chat.status === 'running' : false;
  const wrapperClass = embedded
    ? 'flex h-full w-full flex-col rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] font-sans text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
    : 'fixed inset-y-0 right-0 z-50 flex h-[100dvh] w-[80vw] sm:w-full max-w-[440px] flex-col border-l border-[#dfd7c8] bg-[#fcf8ef] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] font-sans text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]';

  return (
    <>
      {!embedded && (
        <div
          aria-hidden='true'
          onClick={closePanel}
          className='fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] sm:hidden'
        />
      )}
      <aside
        className={wrapperClass}
        role={embedded ? undefined : 'dialog'}
        aria-modal={embedded ? undefined : 'false'}
        aria-label='Book AI assistant'
      >
        {/* HEADER */}
        <div className='flex items-center gap-2 border-b border-[#dfd7c8] bg-[#f7f1e3] px-3 py-2.5 dark:border-[#463f37] dark:bg-[#191a18]'>
          <LuSparkles className='size-4 shrink-0 text-[#d38b30]' aria-hidden='true' />
          <div className='relative min-w-0'>
            <button
              type='button'
              aria-haspopup='menu'
              aria-expanded={switcherOpen}
              aria-label='Switch AI provider or model for this chat'
              onClick={() => setSwitcherOpen((v) => !v)}
              className='block min-w-0 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30]'
            >
              <ChatModelBadge info={activeModel} className='min-w-0' />
            </button>
            {switcherOpen && (
              <ProviderMenu
                activeInstanceId={activeModel.id}
                activeModelId={activeModel.model}
                onPick={(id, model) => chat && setChatProvider(chat.id, id, model)}
                onClose={() => setSwitcherOpen(false)}
                onOpenSettings={() => {
                  setSwitcherOpen(false);
                  setFullSettingsOpen(true);
                }}
              />
            )}
          </div>
          <span className='flex-1' />
          {permissionMode === 'auto' && (
            <button
              type='button'
              onClick={() => setSettingsOpen(true)}
              title='Changes apply automatically — click to change'
              className='shrink-0 rounded-full border border-[#d38b30]/50 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#8d422b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:bg-amber-950/40 dark:text-[#f2b799]'
            >
              Auto-apply
            </button>
          )}
          <div className='relative'>
            <button
              type='button'
              title='Chats'
              aria-label='Chat history'
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen((v) => !v)}
              className='relative rounded-lg p-1.5 text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
            >
              <FiClock className='size-4' aria-hidden='true' />
              {attention && (
                <i
                  className={`absolute right-0.5 top-0.5 block size-2 rounded-full ${attention === 'ask' ? 'bg-[#d38b30]' : 'bg-[#145b43] dark:bg-[#88dbb6]'}`}
                />
              )}
            </button>
            {historyOpen && (
              <div className='absolute right-0 top-9 z-10 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'>
                {chats.length === 0 && (
                  <p className='px-2 py-3 text-center text-xs text-[#635648] dark:text-[#c9bbaa]'>No chats yet.</p>
                )}
                {chats.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b] ${c.id === activeChatId ? 'bg-[#f7f1e3] dark:bg-[#2f302b]' : ''}`}
                  >
                    <button
                      type='button'
                      onClick={() => {
                        setActivePanelChat(c.id);
                        setHistoryOpen(false);
                      }}
                      className='flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-[#d38b30] rounded'
                    >
                      <ProviderMark instance={{ kind: c.provider }} size={14} />
                      <i
                        className={`size-1.5 shrink-0 rounded-full ${c.status === 'needs-approval' ? 'bg-[#d38b30]' : c.status === 'running' ? 'bg-[#145b43] motion-safe:animate-pulse dark:bg-[#88dbb6]' : c.status === 'error' ? 'bg-rose-600' : 'bg-[#c9bbaa] dark:bg-[#463f37]'}`}
                      />
                      <span className='truncate font-medium text-[#302821] dark:text-[#faf3e6]'>{c.title}</span>
                    </button>
                    {c.status === 'running' ? (
                      <button
                        type='button'
                        onClick={() => stopChat(c.id)}
                        title='Stop'
                        aria-label={`Stop ${c.title}`}
                        className='shrink-0 text-[#635648] hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:text-rose-300'
                      >
                        <FiSquare className='size-3' aria-hidden='true' />
                      </button>
                    ) : (
                      <button
                        type='button'
                        onClick={() => {
                          deleteChat(c.id);
                          if (c.id === activeChatId) setActivePanelChat(null);
                        }}
                        title='Delete'
                        aria-label={`Delete ${c.title}`}
                        className='shrink-0 text-[#635648] hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:text-rose-300'
                      >
                        <FiTrash2 className='size-3' aria-hidden='true' />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type='button'
            title='New chat'
            aria-label='New chat'
            onClick={handleNewChat}
            className='rounded-lg p-1.5 text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
          >
            <FiPlus className='size-4' aria-hidden='true' />
          </button>
          <div className='relative'>
            <button
              type='button'
              title='Settings'
              aria-label='Assistant settings'
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((v) => !v)}
              className='rounded-lg p-1.5 text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
            >
              <FiSettings className='size-4' aria-hidden='true' />
            </button>
            {settingsOpen && (
              <div className='absolute right-0 top-9 z-10 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3 text-xs shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'>
                <p className='mb-2 font-bold text-[#302821] dark:text-[#faf3e6]'>
                  When the assistant wants to change {isArticle ? 'the article' : isIssues ? 'your issues' : 'a book'}
                </p>
                {[
                  { id: 'ask-list', label: 'Review before applying' },
                  { id: 'auto', label: isArticle ? 'Apply changes right away' : 'Save changes right away' }
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className='mb-1 flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
                  >
                    <input
                      type='radio'
                      name='ai-permission-mode'
                      checked={permissionMode === opt.id}
                      onChange={() => handlePermissionChange(opt.id)}
                    />
                    <span className='text-[#302821] dark:text-[#faf3e6]'>{opt.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {!embedded && (
            <button
              type='button'
              title='Close'
              aria-label='Close AI assistant'
              onClick={closePanel}
              className='rounded-lg p-1.5 text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
            >
              <FiX className='size-4' aria-hidden='true' />
            </button>
          )}
        </div>

        {isArticle && (
          <div className='flex items-center gap-2 border-b border-[#dfd7c8] bg-[#f7f1e3]/70 px-3 py-2 text-xs dark:border-[#463f37] dark:bg-[#191a18]/70'>
            <FiFileText aria-hidden='true' className='size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' />
            <span className='truncate text-[#635648] dark:text-[#c9bbaa]'>
              Working on <b className='text-[#302821] dark:text-[#faf3e6]'>{focus.title}</b>
            </span>
          </div>
        )}

        {isIssues && (
          <div className='flex items-center gap-2 border-b border-[#dfd7c8] bg-[#f7f1e3]/70 px-3 py-2 text-xs dark:border-[#463f37] dark:bg-[#191a18]/70'>
            <LuSparkles aria-hidden='true' className='size-3.5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' />
            <span className='truncate text-[#635648] dark:text-[#c9bbaa]'>
              Grounded in <b className='text-[#302821] dark:text-[#faf3e6]'>{focus.title}</b>
            </span>
          </div>
        )}

        {focusedBook && (
          <div className='flex items-center gap-2 border-b border-[#dfd7c8] bg-[#f7f1e3]/70 px-3 py-2 text-xs dark:border-[#463f37] dark:bg-[#191a18]/70'>
            <FiBookOpen aria-hidden='true' className='size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' />
            <span className='truncate text-[#635648] dark:text-[#c9bbaa]'>
              Grounded in <b className='text-[#302821] dark:text-[#faf3e6]'>{focusedBook.title}</b>
            </span>
          </div>
        )}

        {/* LOG */}
        <div ref={logRef} role='log' aria-live='polite' className='flex-1 space-y-3 overflow-y-auto px-3 py-3'>
          {!chat || chat.messages.length === 0 ? (
            <div className='mx-auto max-w-xs py-8 text-center'>
              <div className='mx-auto mb-3 grid size-10 place-items-center rounded-2xl border border-[#dfd7c8] bg-[#f7f1e3] dark:border-[#463f37] dark:bg-[#191a18]'>
                <LuSparkles className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              </div>
              <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                {isArticle
                  ? 'Ask about this article, or ask me to write a section, rework a paragraph, or draw a class, sequence or use case diagram. You review each change before it goes in.'
                  : isIssues
                    ? issue?.key
                      ? `Ask about ${issue.key}, or ask me to update its details, define a checklist, or break it into subtasks with sensible defaults.`
                      : 'Describe a task, bug, or story and I will create it with smart defaults, checklists, and subtasks.'
                    : focusedBook
                      ? `Ask about "${focusedBook.title}", or ask me to update its shelf, status, tags or notes.`
                      : 'Ask about any book in your library, or ask me to find, add, or edit one.'}
              </p>
              {activeModel.builtin ? (
                <button
                  type='button'
                  onClick={() => setSwitcherOpen(true)}
                  className='mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#145b43] px-3 text-sm font-semibold text-[#145b43] hover:bg-[#145b43]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:border-[#88dbb6] dark:text-[#88dbb6]'
                >
                  Choose an AI provider to start
                </button>
              ) : (
                <div className='mt-3 flex flex-wrap justify-center gap-1.5'>
                  {(isArticle
                    ? SUGGESTED_PROMPTS.article
                    : isIssues
                      ? issue?.key
                        ? SUGGESTED_PROMPTS.issue(issue.key)
                        : SUGGESTED_PROMPTS.issues(project?.name || project?.key)
                      : focusedBook
                        ? SUGGESTED_PROMPTS.book(focusedBook.title)
                        : SUGGESTED_PROMPTS.library
                  ).map((s) => (
                    <button
                      key={s}
                      type='button'
                      onClick={() =>
                        chat &&
                        sendMessage(chat.id, {
                          text: s,
                          images: [],
                          textFiles: [],
                          readingPosition: getReadingPosition?.() || null
                        })
                      }
                      className='rounded-full border border-[#dfd7c8] bg-[#f7f1e3] px-2.5 py-1 text-left text-[11px] text-[#302821] hover:border-[#145b43] hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6]'
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            chat.messages
              .filter((m) => m.role !== 'tool')
              .map((msg, idx) => (
                <MessageBubble
                  key={idx}
                  msg={msg}
                  chat={chat}
                  toolResultsByCallId={toolResultsByCallId}
                  onReuse={handleReuse}
                />
              ))
          )}

          {chat?.status === 'needs-approval' && chat.pendingCalls.length > 0 && <PendingApprovalCard chat={chat} />}

          {chat?.status === 'running' && !chat.retry && (
            <div role='status' className='flex items-center gap-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>
              <span aria-hidden='true' className='flex gap-1'>
                <span
                  className='size-1.5 motion-safe:animate-pulse rounded-full bg-[#145b43] dark:bg-[#88dbb6]'
                  style={{ animationDelay: '0ms' }}
                />
                <span
                  className='size-1.5 motion-safe:animate-pulse rounded-full bg-[#145b43] dark:bg-[#88dbb6]'
                  style={{ animationDelay: '150ms' }}
                />
                <span
                  className='size-1.5 motion-safe:animate-pulse rounded-full bg-[#145b43] dark:bg-[#88dbb6]'
                  style={{ animationDelay: '300ms' }}
                />
              </span>
              Thinking…
              {chat.runStartedAt ? (
                <span className='tabular-nums'>
                  <Elapsed startedAt={chat.runStartedAt} />
                </span>
              ) : null}
            </div>
          )}

          {chat?.retry && (
            <div
              role='status'
              className='flex items-center justify-between gap-2 rounded-lg border border-[#d38b30]/50 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-[#d38b30]/50 dark:bg-amber-950/30 dark:text-amber-200'
            >
              <span>
                The provider is busy — retrying in {chat.retry.waitSeconds}s (attempt {chat.retry.attempt}/
                {chat.retry.maxAttempts})
              </span>
              <button type='button' onClick={() => stopChat(chat.id)} className='min-h-8 font-semibold underline'>
                Stop
              </button>
            </div>
          )}

          {chat?.status === 'error' && chat.error && (
            <div
              role='alert'
              className='space-y-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
            >
              <p>
                {chat.errorStatus === 401 ||
                /unauth|sign in|log in|admin access|admin auth|session expired|\b401\b/i.test(chat.error)
                  ? 'Your admin session expired. Sign in in a new tab, then come back and retry without losing your chat.'
                  : chat.error}
                {chat.errorTookMs > 0 && (
                  <span className='tabular-nums opacity-80'> (after {formatDuration(chat.errorTookMs)})</span>
                )}
              </p>
              <div className='flex flex-wrap items-center gap-2'>
                {(chat.errorStatus === 401 ||
                  /unauth|sign in|log in|admin access|admin auth|session expired|\b401\b/i.test(chat.error)) && (
                  <a
                    href='/admin/login'
                    target='_blank'
                    rel='noopener noreferrer'
                    className='inline-flex min-h-8 items-center rounded bg-[#145b43] px-2.5 py-1 font-bold text-white hover:bg-[#197053] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30]'
                  >
                    Open login in new tab
                  </a>
                )}
                <button
                  type='button'
                  onClick={() => {
                    const lastUser = [...(chat.messages || [])]
                      .reverse()
                      .find((m) => m.role === 'user' && typeof m.content === 'string');
                    if (lastUser) handleReuse(lastUser.content);
                  }}
                  className='min-h-8 rounded border border-rose-300 px-2 py-0.5 font-semibold hover:bg-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-rose-700 dark:hover:bg-rose-900/50'
                >
                  Retry message
                </button>
                <button
                  type='button'
                  onClick={() => setSwitcherOpen(true)}
                  className='min-h-8 rounded px-2 py-0.5 font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30]'
                >
                  Switch model
                </button>
              </div>
            </div>
          )}
        </div>

        {/* COMPOSER */}
        <form
          onSubmit={handleSend}
          className='border-t border-[#dfd7c8] bg-[#f7f1e3]/60 px-2 py-2 dark:border-[#463f37] dark:bg-[#191a18]/60'
        >
          <input
            ref={cameraInputRef}
            type='file'
            accept='image/*'
            capture='environment'
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={galleryInputRef}
            type='file'
            accept='image/*'
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          {hasImageAttachment && visionStatus !== 'yes' && (
            <div
              className={`mb-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
                visionStatus === 'no'
                  ? 'border border-amber-300/70 bg-amber-50/80 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300'
                  : 'border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400'
              }`}
            >
              {visionStatus === 'no' ? (
                <>
                  <b>{activeProviderLabel}</b> ({activeModel.shortModel || 'no model set'}) likely can&apos;t read
                  images — switch to {VISION_RECOMMENDATION} in{' '}
                  <button type='button' onClick={() => setSwitcherOpen(true)} className='font-semibold underline'>
                    Switch model
                  </button>
                  .
                </>
              ) : (
                <>
                  Not sure <b>{activeProviderLabel}</b> ({activeModel.shortModel || 'no model set'}) can read images —
                  if it ignores the photo, switch to {VISION_RECOMMENDATION}.
                </>
              )}
            </div>
          )}
          {attachmentError && (
            <p
              role='alert'
              className='mb-2 flex items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
            >
              <span>{attachmentError}</span>
              <button
                type='button'
                aria-label='Dismiss attachment error'
                onClick={() => setAttachmentError('')}
                className='shrink-0 rounded p-0.5 hover:bg-rose-100 dark:hover:bg-rose-900/50'
              >
                <FiX className='size-3' aria-hidden='true' />
              </button>
            </p>
          )}
          {attachments.length > 0 && (
            <div className='mb-2 flex flex-wrap items-center gap-1.5'>
              <span className='rounded-full bg-[#f7f1e3] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#635648] dark:bg-[#2f302b] dark:text-[#c9bbaa]'>
                {attachments.length}/{MAX_ATTACHMENTS}
              </span>
              {attachments.map((a, i) => (
                <span
                  key={i}
                  className='inline-flex items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-1 text-[11px] text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                >
                  {a.name}
                  <button
                    type='button'
                    aria-label={`Remove ${a.name}`}
                    onClick={() => setAttachments((cur) => cur.filter((_, j) => j !== i))}
                    className='rounded focus-visible:outline-2 focus-visible:outline-[#d38b30]'
                  >
                    <FiX className='size-3' aria-hidden='true' />
                  </button>
                </span>
              ))}
            </div>
          )}
          {matchingSkills.length > 0 && (
            <div className='mb-2 flex flex-wrap items-center gap-1.5'>
              {matchingSkills.map((skill) => (
                <button
                  key={skill.id}
                  type='button'
                  onClick={() => insertSkillSlug(skill.slug)}
                  className='inline-flex items-center gap-1 rounded-full border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#145b43] hover:border-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#88dbb6]'
                >
                  <span className='font-mono'>#{skill.slug}</span>
                  <span className='text-[10px] opacity-60'>{skill.hash.slice(0, 4)}</span>
                </button>
              ))}
            </div>
          )}
          <div className='flex items-end gap-1'>
            <div className='relative shrink-0'>
              <button
                type='button'
                aria-haspopup='menu'
                aria-expanded={composerMenuOpen}
                onClick={() => setComposerMenuOpen((v) => !v)}
                title='Attach files, or manage AI skills (#)'
                aria-label='Attach files or manage AI skills'
                className='rounded-lg p-2 text-[#635648] hover:bg-[#dfd7c8]/60 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
              >
                <FiPlus className='size-4' aria-hidden='true' />
              </button>
              {composerMenuOpen && (
                <div
                  role='menu'
                  aria-label='Attach or manage skills'
                  className='absolute bottom-full left-0 z-10 mb-1 w-48 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'
                >
                  <button
                    type='button'
                    role='menuitem'
                    onClick={() => {
                      setComposerMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className='flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  >
                    <FiPaperclip className='size-4 shrink-0' aria-hidden='true' /> Attach files or images
                  </button>
                  <button
                    type='button'
                    role='menuitem'
                    onClick={() => {
                      setComposerMenuOpen(false);
                      setSkillsOpen(true);
                    }}
                    className='flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  >
                    <FiHash className='size-4 shrink-0' aria-hidden='true' /> AI Skills & Plugins
                  </button>
                  {!isArticle && !isIssues && attachments.length === 0 && (
                    <>
                      <hr className='my-1 border-[#dfd7c8] dark:border-[#463f37]' />
                      <button
                        type='button'
                        role='menuitem'
                        onClick={() => {
                          setComposerMenuOpen(false);
                          handleAddFromCamera();
                        }}
                        className='flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                      >
                        <FiCamera className='size-4 shrink-0' aria-hidden='true' /> Add books from camera
                      </button>
                      <button
                        type='button'
                        role='menuitem'
                        onClick={() => {
                          setComposerMenuOpen(false);
                          handleAddFromGallery();
                        }}
                        className='flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                      >
                        <FiImage className='size-4 shrink-0' aria-hidden='true' /> Add books from gallery
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type='file'
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <textarea
              ref={textareaRef}
              rows={3}
              value={input}
              onChange={(e) => {
                if (historyIndex !== -1) setHistoryIndex(-1); // typing ends history recall
                setInput(e.target.value);
              }}
              onKeyDown={handleKeyDown}
              onPaste={(e) => {
                if (e.clipboardData.files.length) addFiles(e.clipboardData.files);
              }}
              aria-label='Message the assistant'
              title='Up/Down arrow at the start/end of the message recalls previously sent messages'
              placeholder={busy ? 'Working…' : inputPlaceholder}
              disabled={busy}
              className='max-h-40 flex-1 resize-none rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-2 text-base sm:text-[13px] text-[#302821] placeholder:text-[#635648]/75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] disabled:opacity-60 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75'
            />
            {busy ? (
              <button
                type='button'
                onClick={() => stopChat(chat.id)}
                title='Stop'
                aria-label='Stop generating'
                className='shrink-0 rounded-xl bg-[#dfd7c8] p-2.5 text-[#302821] hover:bg-[#c9bbaa] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:bg-[#2f302b] dark:text-[#faf3e6]'
              >
                <FiSquare className='size-4' aria-hidden='true' />
              </button>
            ) : (
              <button
                type='submit'
                disabled={!input.trim()}
                title='Send (Enter)'
                aria-label='Send message'
                className='shrink-0 rounded-xl bg-[#145b43] p-2.5 text-white hover:bg-[#104a36] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18]'
              >
                <FiSend className='size-4' aria-hidden='true' />
              </button>
            )}
          </div>
          <div className='mt-1.5 flex items-center justify-between px-1 text-[10.5px] text-[#635648] dark:text-[#c9bbaa]'>
            <span className='truncate'>
              {isArticle || isIssues ? focus.title : focusedBook ? focusedBook.title : 'Whole library'}
            </span>
            <span className='hidden items-center gap-1 sm:flex'>
              <FiCornerDownLeft className='size-2.5' /> to send
            </span>
          </div>
        </form>
      </aside>
      <AiToasts openChatId={activeChatId} onOpenChat={openPanelWithChat} scope={scope} />
      {fullSettingsOpen && <SettingsModal isOpen={fullSettingsOpen} onClose={() => setFullSettingsOpen(false)} />}
      {skillsOpen && (
        <AiSkillsModal
          skills={skills}
          onSkillsChange={setSkills}
          onInsertSkill={insertSkillSlug}
          onClose={() => setSkillsOpen(false)}
        />
      )}
    </>
  );
};

export default BookAiPanel;
