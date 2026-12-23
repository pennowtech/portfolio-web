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
  imageDataUrls: z.array(z.string()).max(4).optional(),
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

    const systemPrompt = await buildSystemPrompt({ messages, isAborted });
    if (systemPrompt == null || aborted) return res.end();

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
              messages,
              tools,
              imageDataUrls: iteration === 0 ? imageDataUrls : undefined,
              temperature,
              connOpts
            }),
          { onRetry: (info) => send({ type: 'retry', ...info }), isAborted }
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
};
