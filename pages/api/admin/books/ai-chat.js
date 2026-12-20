import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook } from '@utils/books/bookRepository';
import { BOOK_TOOLS, BOOK_TOOLS_BY_NAME } from '@utils/books/bookAiTools';
import { extractUrls, readUrl, WebReadError } from '@utils/books/webReader';
import { chatCompleteWithTools, AiProviderError } from '@utils/aiProviders';
import { withBusyRetry } from '@utils/aiRetry';
import { PROVIDER_KINDS } from '@utils/admin/aiConfigStore';

// The book assistant's agent loop: tool-calling, multi-turn, streamed as
// newline-delimited JSON so the client can show a live busy-retry countdown
// and per-tool-call progress instead of one opaque spinner. One endpoint
// handles both a fresh turn and resuming after the user approves/rejects
// pending tool calls (see components/admin/books/ai/chatStore.js).
export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

const messageSchema = z.object({
  role: z.enum(['user', 'assistant', 'tool']),
  content: z.any().optional(),
  toolCalls: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        args: z.record(z.any()).optional(),
        // Gemini's thought_signature (see fromOpenAiToolCalls in
        // utils/aiProviders.js) -- must round-trip through here unchanged
        // or the client's stored history loses it on every later turn,
        // which is exactly what re-triggers Gemini's 400.
        extra: z.any().optional()
      })
    )
    .optional(),
  toolCallId: z.string().optional(),
  name: z.string().optional()
});

const pendingCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  args: z.record(z.any()).optional(),
  approved: z.boolean()
});

const requestSchema = z.object({
  bookId: z.string().nullable().optional(),
  readingPosition: z.string().max(200).nullable().optional(),
  messages: z.array(messageSchema).min(1),
  imageDataUrls: z.array(z.string()).max(4).optional(),
  provider: z.string(),
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  connOpts: z
    .object({
      auth: z.string().optional(),
      authHeader: z.string().optional(),
      apiVersion: z.string().optional(),
      headers: z.string().optional(),
      proxy: z.string().optional(),
      insecure: z.boolean().optional(),
      ghHost: z.string().optional(),
      ccBin: z.string().optional(),
      cxBin: z.string().optional()
    })
    .optional(),
  permissionMode: z.enum(['ask-each', 'ask-list', 'auto']).default('ask-list'),
  resolvePendingCalls: z.array(pendingCallSchema).optional()
});

const MAX_ITERATIONS = 6;

const bookDossier = (book) => {
  const themes = book.keyThemes?.length ? book.keyThemes.join(', ') : 'None listed';
  const audience = book.targetAudience?.length ? book.targetAudience.join(', ') : 'General readers';
  const quotes = book.notableQuotes?.length ? book.notableQuotes.map((q) => `"${q}"`).join('\n') : '';
  return `BOOK DOSSIER (id: ${book.id}):
- Title: "${book.title}"
- Author: "${book.author || 'Unknown'}"
- Published Year: ${book.publishedYear || 'Unknown'}
- Publisher: ${book.publisher || 'Unknown'}
- Shelf: ${book.shelf} · Status: ${book.status}
${book.description ? `- Synopsis: ${book.description}` : ''}
${book.whyRead ? `- Why Read: ${book.whyRead}` : ''}
- Key Themes: ${themes}
- Audience: ${audience}
${quotes ? `- Notable Quotes:\n${quotes}` : ''}
${book.legacy ? `- Legacy: ${book.legacy}` : ''}
${book.notes ? `- Reader's Notes: ${book.notes}` : ''}`;
};

const buildSystemPrompt = ({ book, urlContext, readingPosition }) => {
  const base = book
    ? `You are a scholarly, deeply knowledgeable reading companion grounded in one specific book from the user's personal library.\n\n${bookDossier(book)}\n\nGround your answers in this book's arguments, frameworks and examples.`
    : `You are the librarian assistant for the user's personal book collection ("the bookshelf"). Use your tools to look up, compare, and -- when asked -- edit any book's details, shelf, status, tags or notes.`;
  const positionBlock =
    book && readingPosition
      ? `\n\nThe user currently has this book open at: "${readingPosition}". When they ask about "this chapter", "this page", "where I am" or similar without naming a different part of the book, assume they mean this spot -- don't default to the book's opening or a different chapter.`
      : '';
  const urlsBlock = urlContext?.length
    ? `\n\nThe user referenced these URLs -- here is their content:\n${urlContext
        .map((u) => (u.error ? `${u.url}: (could not read -- ${u.error})` : `${u.url}:\n${u.text}`))
        .join('\n\n')}`
    : '';
  const photoBlock = `\n\nWhen a photo of books is attached: look at the whole image and list every distinct book you can identify from its spine or cover, not just the first or clearest one. For each, fill in real details from what you know (author, published year, genre, a short description, key themes, target audience) rather than leaving fields blank or guessing wildly -- if you aren't sure of a detail, say so in the description rather than inventing it. Call list_books or search_quotes first to check whether a book is already on the shelf before calling create_book for it, so photos don't create duplicates. After adding what you can, give a short summary: what you added, what you skipped (e.g. already owned, or the cover was unreadable), and why.`;
  return `${base}${positionBlock}${urlsBlock}${photoBlock}\n\nWhen the user asks you to change something, call update_book/create_book/delete_book rather than only describing the change in words. Reply in concise GitHub-flavored Markdown.`;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!requireSameOriginMutation(req, res)) return;

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid chat request.' } });

  const {
    bookId,
    readingPosition,
    messages: clientMessages,
    imageDataUrls,
    provider,
    apiKey,
    baseUrl,
    model,
    connOpts,
    permissionMode,
    resolvePendingCalls
  } = parsed.data;

  // Reads straight from PROVIDER_KINDS' own `local` flag rather than a
  // hardcoded list of kinds -- missing claudecode here (a local, never-a-key
  // kind that just hadn't been added to the old ollama/unsloth-only list) is
  // exactly what made every Claude Code CLI request fail immediately with
  // "Configure an active AI provider in Settings first.", even though it
  // was configured and ready.
  const keylessLocalProvider = Boolean(PROVIDER_KINDS[provider]?.local);
  if (!provider || (!apiKey?.trim() && !keylessLocalProvider)) {
    return res
      .status(400)
      .json({ ok: false, error: { message: 'Configure an active AI provider in Settings first.' } });
  }

  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Accel-Buffering': 'no'
  });
  const send = (event) => {
    if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };
  let aborted = false;
  req.on('close', () => {
    aborted = true;
  });

  const messages = [...clientMessages];
  const changesApplied = [];

  const runTool = async (call) => {
    const spec = BOOK_TOOLS_BY_NAME[call.name];
    if (!spec) return { error: `Unknown tool "${call.name}".` };
    try {
      const result = await spec.execute(call.args || {});
      if (spec.mutating && result && !result.error) {
        changesApplied.push({
          id: call.id,
          name: call.name,
          args: call.args,
          before: result.before,
          after: result.after
        });
      }
      return result;
    } catch (error) {
      return { error: error.message || 'That tool failed.' };
    }
  };

  try {
    if (resolvePendingCalls?.length) {
      for (const call of resolvePendingCalls) {
        if (aborted) return res.end();
        const result = call.approved ? await runTool(call) : { skipped: true, reason: 'Rejected by the user.' };
        send({ type: 'tool', toolCallId: call.id, name: call.name, args: call.args, result, applied: call.approved });
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: result });
      }
    }

    const book = bookId ? await findBook(bookId) : null;
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const urls = extractUrls(typeof lastUserMessage?.content === 'string' ? lastUserMessage.content : '');
    const urlContext = [];
    for (const url of urls) {
      if (aborted) return res.end();
      try {
        urlContext.push(await readUrl(url));
      } catch (error) {
        urlContext.push({ url, error: error instanceof WebReadError ? error.message : 'Could not read that URL.' });
      }
    }

    const systemPrompt = buildSystemPrompt({ book, urlContext, readingPosition });

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
      if (aborted) return res.end();
      let result;
      try {
        result = await withBusyRetry(
          () =>
            chatCompleteWithTools(provider, {
              apiKey: apiKey?.trim() || '',
              baseUrl,
              model,
              systemPrompt,
              messages,
              tools: BOOK_TOOLS,
              imageDataUrls: iteration === 0 ? imageDataUrls : undefined,
              temperature: 0.3,
              connOpts
            }),
          { onRetry: (info) => send({ type: 'retry', ...info }), isAborted: () => aborted }
        );
      } catch (error) {
        send({
          type: 'error',
          message: error instanceof AiProviderError ? error.message : error.message || 'The assistant hit an error.'
        });
        return res.end();
      }

      if (!result.toolCalls?.length) {
        send({ type: 'done', text: result.text, changesApplied });
        return res.end();
      }

      messages.push({ role: 'assistant', content: result.text || '', toolCalls: result.toolCalls });
      // The client only ever learns about individual tool calls/results via
      // 'tool' events -- without also sending this assistant turn itself, the
      // chat's stored history is missing the message every tool result is
      // supposed to answer. Every provider but this reaches checks that: the
      // very next turn (or, with ask-list, the approval resume) then sends a
      // tool result with no assistant tool_calls before it, which is exactly
      // what produced "tool results must immediately follow the assistant
      // tool calls they complete".
      send({ type: 'assistant-calls', content: result.text || '', toolCalls: result.toolCalls });

      const pending = result.toolCalls.filter(
        (call) => BOOK_TOOLS_BY_NAME[call.name]?.mutating && permissionMode !== 'auto'
      );
      const immediate = result.toolCalls.filter((call) => !pending.includes(call));

      for (const call of immediate) {
        if (aborted) return res.end();

        const toolResult = await runTool(call);
        send({
          type: 'tool',
          toolCallId: call.id,
          name: call.name,
          args: call.args,
          result: toolResult,
          applied: true
        });
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: toolResult });
      }

      if (pending.length) {
        send({ type: 'needs-approval', pendingCalls: pending });
        return res.end();
      }
    }

    send({ type: 'error', message: 'Too many tool calls without finishing -- try a narrower question.' });
    return res.end();
  } catch (error) {
    if (!aborted) send({ type: 'error', message: error.message || 'The assistant hit an unexpected error.' });
    return res.end();
  }
}
