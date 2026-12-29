import { z } from 'zod';
import { chatCompleteWithTools, AiProviderError } from '@utils/aiProviders';
import { withBusyRetry } from '@utils/aiRetry';
import { PROVIDER_KINDS } from '@utils/admin/aiConfigStore';

// The assistant agent loop shared by every admin chat (the book assistant in
// pages/api/admin/books/ai-chat.js, the article assistant in
// pages/api/admin/article-ai-chat.js): tool-calling, multi-turn, streamed as
// newline-delimited JSON so the client can show a live busy-retry countdown
// and per-tool-call progress. One request handles both a fresh turn and
// resuming after the user approves/rejects pending tool calls (see
// components/admin/books/ai/chatStore.js).
//
// A tool spec is { name, description, parameters, mutating, clientSide?, execute? }.
// `mutating` tools wait for approval unless the chat's permission mode is
// 'auto'. `clientSide` tools change something only the browser holds (the
// article open in the editor), so the server never runs them: they always
// come back as pending calls, the client applies them and sends its own
// result with the approval.

export const chatMessageSchema = z.object({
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

export const pendingCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  args: z.record(z.any()).optional(),
  approved: z.boolean(),
  // What a clientSide tool did in the browser; ignored for server tools.
  result: z.any().optional()
});

export const connOptsSchema = z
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
  .optional();

// Fields every chat request carries, whatever it's grounded in.
export const agentChatRequestFields = {
  messages: z.array(chatMessageSchema).min(1),
  imageDataUrls: z.array(z.string()).max(20).optional(),
  skillDirectives: z.string().max(120000).optional(),
  provider: z.string(),
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  connOpts: connOptsSchema,
  permissionMode: z.enum(['ask-each', 'ask-list', 'auto']).default('ask-list'),
  resolvePendingCalls: z.array(pendingCallSchema).optional()
};

// Reads straight from PROVIDER_KINDS' own `local` flag rather than a
// hardcoded list of kinds -- missing claudecode here (a local, never-a-key
// kind that just hadn't been added to the old ollama/unsloth-only list) is
// exactly what made every Claude Code CLI request fail immediately with
// "Configure an active AI provider in Settings first.", even though it
// was configured and ready.
export const hasUsableProvider = ({ provider, apiKey }) =>
  Boolean(provider) && (Boolean(apiKey?.trim()) || Boolean(PROVIDER_KINDS[provider]?.local));

// Providers reject a request that is bigger than the model or plan allows
// (Groq's free tier: 8,000 tokens per request) with a 413 or a "context
// length" error. Waiting doesn't help, so instead of retrying the same
// request the loop trims the history and tries again.
const TOO_LARGE = /HTTP 413|request too large|context[_ ]length|maximum context|prompt is too long|too many tokens/i;
const MAX_SHRINK_ATTEMPTS = 2;
const OLD_TOOL_RESULT_CHARS = 200;
const OLD_ASSISTANT_CHARS = 600;

// "Limit 8000, Requested 8135" (Groq, OpenAI) -> { limit, requested }.
const parseTokenLimit = (message = '') => {
  const match = /limit\D{0,20}?(\d[\d,]*)\D{1,30}?requested\D{0,5}?(\d[\d,]*)/i.exec(message);
  if (!match) return null;
  const toNumber = (value) => Number(value.replace(/,/g, ''));
  return { limit: toNumber(match[1]), requested: toNumber(match[2]) };
};

const sizeOf = (value) => (typeof value === 'string' ? value.length : JSON.stringify(value ?? '').length);

const clip = (text, max) => (text.length > max ? `${text.slice(0, max)}… (trimmed)` : text);

// Returns a shorter copy of `messages` that is at least `cutChars` smaller,
// or null when nothing more can go. Everything from the last user message on
// (the question being answered and any tool calls made for it) is kept whole.
const shrinkHistory = (messages, cutChars) => {
  const lastUser = messages.map((message) => message.role).lastIndexOf('user');
  if (lastUser <= 0) return null;
  const before = sizeOf(messages);
  const enough = (candidate) => before - sizeOf(candidate) >= cutChars;

  // 1. Shorten old tool results and long assistant replies.
  let older = messages.slice(0, lastUser).map((message) => {
    if (message.role === 'tool') {
      const text = typeof message.content === 'string' ? message.content : JSON.stringify(message.content ?? '');
      return text.length > OLD_TOOL_RESULT_CHARS ? { ...message, content: clip(text, OLD_TOOL_RESULT_CHARS) } : message;
    }
    if (message.role === 'assistant' && typeof message.content === 'string') {
      return { ...message, content: clip(message.content, OLD_ASSISTANT_CHARS) };
    }
    return message;
  });
  const recent = messages.slice(lastUser);
  let candidate = [...older, ...recent];
  if (enough(candidate)) return candidate;

  // 2. Drop the oldest whole turns (a user message and everything up to the
  // next one), so no tool result is left without the call it answers.
  while (older.length) {
    const nextUser = older.findIndex((message, index) => index > 0 && message.role === 'user');
    older = nextUser === -1 ? [] : older.slice(nextUser);
    candidate = [...older, ...recent];
    if (enough(candidate)) return candidate;
  }
  return sizeOf(candidate) < before ? candidate : null;
};

const tooLargeMessage = ({ limit, requested, fixedTokens }) => {
  const sizes =
    limit && requested
      ? ` (limit ${limit.toLocaleString('en')} tokens; this one needed about ${requested.toLocaleString('en')})`
      : '';
  // When the instructions and grounding (e.g. the whole article) are the problem, a new chat won't help.
  if (fixedTokens && limit && fixedTokens > limit * 0.8) {
    return `This request is too large for the selected model${sizes}. The instructions and the content this chat works on take about ${fixedTokens.toLocaleString('en')} tokens on their own, so leaving out earlier messages isn't enough. Choose a model or provider with a higher limit in Settings.`;
  }
  return `This request is too large for the selected model${sizes}, even after leaving out earlier messages. Start a new chat, or choose a model or provider with a higher limit in Settings.`;
};

/**
 * Runs the loop and writes the ndjson stream to `res`.
 * `buildSystemPrompt({ messages, isAborted })` is called once per request,
 * after any resolved pending calls have been added to `messages`; return
 * null to end the response quietly (the client went away meanwhile).
 */
export const runAgentChat = async ({
  req,
  res,
  tools,
  toolContext = {},
  buildSystemPrompt,
  request: {
    messages: clientMessages,
    imageDataUrls,
    skillDirectives,
    provider,
    apiKey,
    baseUrl,
    model,
    connOpts,
    permissionMode,
    resolvePendingCalls
  },
  maxIterations = 6,
  temperature = 0.3
}) => {
  const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));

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
  const isAborted = () => aborted;

  const messages = [...clientMessages];
  const changesApplied = [];

  const runTool = async (call) => {
    const spec = toolsByName[call.name];
    if (!spec) return { error: `Unknown tool "${call.name}".` };
    if (spec.clientSide) return { error: `"${call.name}" can only be applied in the browser.` };
    try {
      const result = await spec.execute(call.args || {}, toolContext);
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

  const resolvedResult = async (call) => {
    if (!call.approved) return { skipped: true, reason: 'Rejected by the user.' };
    if (toolsByName[call.name]?.clientSide) return call.result ?? { error: 'The change was not applied.' };
    return runTool(call);
  };

  try {
    if (resolvePendingCalls?.length) {
      for (const call of resolvePendingCalls) {
        if (aborted) return res.end();
        const result = await resolvedResult(call);
        send({ type: 'tool', toolCallId: call.id, name: call.name, args: call.args, result, applied: call.approved });
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: result });
      }
    }

    const baseSystemPrompt = await buildSystemPrompt({ messages, isAborted });
    if (baseSystemPrompt == null || aborted) return res.end();
    const systemPrompt = skillDirectives ? `${baseSystemPrompt}\n\n${skillDirectives}` : baseSystemPrompt;

    // What the provider sees. Starts as the full history and only shrinks when
    // a provider says the request is too large; the client keeps the full chat.
    let sentMessages = messages;
    let shrinkAttempts = 0;
    const record = (message) => {
      messages.push(message);
      if (sentMessages !== messages) sentMessages.push(message);
    };

    for (let iteration = 0; iteration < maxIterations; iteration += 1) {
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
              messages: sentMessages,
              tools,
              imageDataUrls: iteration === 0 ? imageDataUrls : undefined,
              temperature,
              connOpts
            }),
          { onRetry: (info) => send({ type: 'retry', ...info }), isAborted }
        );
      } catch (error) {
        const message =
          error instanceof AiProviderError ? error.message : error.message || 'The assistant hit an error.';
        if (TOO_LARGE.test(message)) {
          const sizes = parseTokenLimit(message);
          const fixedChars = sizeOf(systemPrompt) + sizeOf(tools);
          const totalChars = fixedChars + sizeOf(sentMessages);
          const charsPerToken = sizes ? totalChars / sizes.requested : 4;
          // Aim 10% under the limit; without numbers, halve the history.
          const cutChars = sizes
            ? Math.ceil((sizes.requested - sizes.limit * 0.9) * charsPerToken)
            : Math.ceil(sizeOf(sentMessages) / 2);
          const smaller = shrinkAttempts < MAX_SHRINK_ATTEMPTS ? shrinkHistory(sentMessages, cutChars) : null;
          if (smaller) {
            shrinkAttempts += 1;
            sentMessages = smaller;
            iteration -= 1; // the same step again, not a new tool round
            continue;
          }
          send({
            type: 'error',
            message: tooLargeMessage({ ...sizes, fixedTokens: Math.round(fixedChars / charsPerToken) })
          });
          return res.end();
        }
        send({ type: 'error', message });
        return res.end();
      }

      if (!result.toolCalls?.length) {
        send({ type: 'done', text: result.text, changesApplied });
        return res.end();
      }

      record({ role: 'assistant', content: result.text || '', toolCalls: result.toolCalls });
      // The client only ever learns about individual tool calls/results via
      // 'tool' events -- without also sending this assistant turn itself, the
      // chat's stored history is missing the message every tool result is
      // supposed to answer. Every provider but this reaches checks that: the
      // very next turn (or, with ask-list, the approval resume) then sends a
      // tool result with no assistant tool_calls before it, which is exactly
      // what produced "tool results must immediately follow the assistant
      // tool calls they complete".
      send({ type: 'assistant-calls', content: result.text || '', toolCalls: result.toolCalls });

      const pending = result.toolCalls.filter((call) => {
        const spec = toolsByName[call.name];
        return spec?.mutating && (permissionMode !== 'auto' || spec.clientSide);
      });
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
        record({ role: 'tool', toolCallId: call.id, name: call.name, content: toolResult });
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
};
