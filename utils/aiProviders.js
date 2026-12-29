// Shared server-side logic for talking to AI providers: listing models and
// running a chat completion. Used by pages/api/admin/ai-test-connection.js,
// ai-list-models.js, and ai-rephrase.js so provider-specific request shapes
// (OpenAI-style chat/completions vs Anthropic's Messages API) live in one
// place instead of three.
//
// Three more kinds live here too, each routed to its own module rather than
// a generic HTTP call: ghcopilot (GitHub Copilot's device-flow sign-in,
// ported from the architecture project -- see utils/githubCopilot.js),
// claudecode (the local Claude Code CLI relay -- see utils/claudeCli.js),
// and codexcli (the local OpenAI Codex CLI relay -- see utils/codexCli.js).
// All three degrade to a clean AiProviderError instead of throwing/crashing
// when their prerequisite (a GitHub sign-in, or the CLI binary) isn't
// present, which is always the case on the deployed site.
import { exchangeCopilotToken, listCopilotModels, copilotRequestHeaders, GithubCopilotError } from './githubCopilot';
import { claudeCliTurn, ClaudeCliError } from './claudeCli';
import { codexCliTurn, CodexCliError } from './codexCli';
import { makeOptionalParamsNullable } from './ai/toolSchema';

const DEFAULT_BASE_URLS = {
  groq: 'https://api.groq.com/openai/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
  unsloth: 'http://127.0.0.1:8888/v1',
  anthropic: 'https://api.anthropic.com/v1',
  mistral: 'https://api.mistral.ai/v1',
  // Google's OpenAI-compatibility layer: same /chat/completions and /models
  // shapes as OpenAI, so it doesn't need a bespoke integration like Anthropic.
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai'
};

const OPENAI_COMPATIBLE = new Set(['groq', 'openai', 'ollama', 'unsloth', 'mistral', 'gemini', 'magnitude', 'custom']);

export const resolveBaseUrl = (provider, baseUrl) => baseUrl?.trim() || DEFAULT_BASE_URLS[provider] || '';

export class AiProviderError extends Error {}

// GithubCopilotError/ClaudeCliError are already written as clean, user-safe
// messages -- just rethrown as the one error type every caller already
// knows to treat as "show this message", not a 500.
const asAiError = (error) => {
  if (error instanceof GithubCopilotError || error instanceof ClaudeCliError || error instanceof CodexCliError) {
    return new AiProviderError(error.message);
  }
  return error;
};

// "Corporate and network options" from a saved provider instance
// (utils/admin/aiConfigStore.js's blankProviderInstance) -- auth mode/custom
// header/api-version/extra headers/proxy/insecure cert. Only meaningful for
// the OpenAI-compatible wire protocol; Anthropic always authenticates with
// its own fixed x-api-key header.
const parseExtraHeaders = (headers) => {
  const out = {};
  String(headers || '')
    .split('\n')
    .forEach((line) => {
      const idx = line.indexOf(':');
      if (idx <= 0) return;
      const name = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      if (name) out[name] = value;
    });
  return out;
};

const buildAuthHeaders = (apiKey, connOpts = {}) => {
  const { auth = 'bearer', authHeader = '' } = connOpts;
  if (!apiKey || auth === 'none') return {};
  if (auth === 'api-key') return { 'api-key': apiKey };
  if (auth === 'header' && authHeader.trim()) return { [authHeader.trim()]: apiKey };
  return { Authorization: `Bearer ${apiKey}` };
};

const applyApiVersion = (url, connOpts = {}) => {
  if (!connOpts.apiVersion) return url;
  const u = new URL(url);
  u.searchParams.set('api-version', connOpts.apiVersion);
  return u.toString();
};

// Lazily imported: only corporate setups that actually set a proxy or ask to
// skip certificate checking need undici's dispatcher classes.
let undiciModulePromise = null;
const loadUndici = () => {
  if (!undiciModulePromise) undiciModulePromise = import('undici');
  return undiciModulePromise;
};

const buildDispatcher = async (connOpts = {}) => {
  const { proxy, insecure } = connOpts;
  if (!proxy && !insecure) return undefined;
  const { Agent, ProxyAgent } = await loadUndici();
  const tls = insecure ? { rejectUnauthorized: false } : undefined;
  if (proxy) return new ProxyAgent({ uri: proxy, requestTls: tls, proxyTls: tls });
  return new Agent({ connect: tls });
};

// A dispatcher built from the npm `undici` package only works with that same
// package's own fetch() -- Node's built-in global fetch is backed by its own
// internal, independently-versioned copy of undici and rejects a dispatcher
// from a different one (UND_ERR_INVALID_ARG). So once any proxy/insecure
// option is set, every fetch for that request must go through undici's own
// fetch, not the ambient global one.
const buildRequestExtras = async (connOpts) => {
  const dispatcher = await buildDispatcher(connOpts);
  const fetchFn = dispatcher ? (await loadUndici()).fetch : fetch;
  return {
    extraHeaders: parseExtraHeaders(connOpts?.headers),
    dispatcherOpt: dispatcher ? { dispatcher } : {},
    fetchFn
  };
};

// Builds a diagnostic message for a failed response, distinguishing "the
// provider rejected this" from "something between us and the provider
// intercepted this" (a corporate proxy/firewall doing SSL inspection or
// category blocking, which shows up as a redirect to an unrelated host and/or
// an HTML block page instead of the provider's real JSON response) -- the
// latter looks identical to a generic HTTP error otherwise and is genuinely
// confusing to debug from the error code alone.
// Response headers added by known SSL-inspection/security proxies, checked
// regardless of content-type or redirect target -- some of these proxies
// serve a block page with a JSON-looking content-type or without changing
// the host, so content-type/redirect checks alone can miss them.
const PROXY_VENDOR_HEADER_SIGNATURES = [
  { header: 'server', pattern: /zscaler/i, vendor: 'Zscaler' },
  { header: 'x-via', pattern: /zscaler/i, vendor: 'Zscaler' },
  { header: 'server', pattern: /forcepoint/i, vendor: 'Forcepoint' },
  { header: 'server', pattern: /fortinet|fortigate/i, vendor: 'Fortinet' },
  { header: 'x-proxy-error', pattern: /.+/i, vendor: 'a network proxy' }
];

const detectProxyVendor = (response) => {
  for (const { header, pattern, vendor } of PROXY_VENDOR_HEADER_SIGNATURES) {
    const value = response.headers.get(header);
    if (value && pattern.test(value)) return vendor;
  }
  return null;
};

const describeFailedResponse = async (response, requestedHost) => {
  const bodyText = await response.text().catch(() => '');
  const contentType = response.headers.get('content-type') || '';
  const finalHost = (() => {
    try {
      return new URL(response.url).host;
    } catch {
      return '';
    }
  })();

  const proxyVendor = detectProxyVendor(response);
  const redirectedElsewhere = response.redirected && finalHost && finalHost !== requestedHost;
  if (proxyVendor || !contentType.includes('json') || redirectedElsewhere) {
    const where = redirectedElsewhere
      ? `redirected to ${finalHost} instead of reaching ${requestedHost}`
      : `got HTTP ${response.status} back as ${contentType || 'a non-JSON response'} instead of ${requestedHost}'s API response`;
    const via = proxyVendor
      ? `this network's ${proxyVendor} security proxy`
      : `a network security proxy (e.g. a corporate firewall doing SSL inspection)`;
    return (
      `Request ${where} -- this looks like ${via} intercepted the request, not a rejection from the provider itself. ` +
      `Check network/VPN/proxy settings, or try a different network. You can still enter a model ID by hand below.`
    );
  }

  try {
    const parsed = JSON.parse(bodyText);
    const message = parsed?.error?.message || parsed?.message;
    if (message) return `HTTP ${response.status}: ${message}`;
  } catch {
    // fall through to the raw-text message below
  }
  return `HTTP ${response.status}. ${bodyText.slice(0, 300)}`;
};

export const listModels = async (provider, { apiKey, baseUrl, connOpts } = {}) => {
  const resolvedBaseUrl = resolveBaseUrl(provider, baseUrl);
  const { extraHeaders, dispatcherOpt, fetchFn } = await buildRequestExtras(connOpts);

  if (OPENAI_COMPATIBLE.has(provider)) {
    const headers = { ...buildAuthHeaders(apiKey, connOpts), ...extraHeaders };
    const url = applyApiVersion(`${resolvedBaseUrl.replace(/\/$/, '')}/models`, connOpts);
    const response = await fetchFn(url, { headers, ...dispatcherOpt });
    if (!response.ok) throw new AiProviderError(await describeFailedResponse(response, new URL(resolvedBaseUrl).host));
    const data = await response.json();
    return (data.data || []).map((m) => m.id).sort();
  }

  if (provider === 'anthropic') {
    if (!apiKey) throw new AiProviderError('API key is required for Anthropic.');
    const response = await fetchFn('https://api.anthropic.com/v1/models', {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', ...extraHeaders },
      ...dispatcherOpt
    });
    if (!response.ok) throw new AiProviderError(await describeFailedResponse(response, 'api.anthropic.com'));
    const data = await response.json();
    return (data.data || []).map((m) => m.id).sort();
  }

  if (provider === 'ghcopilot') {
    if (!apiKey) throw new AiProviderError('Sign in with GitHub first.');
    try {
      return (await listCopilotModels(connOpts?.ghHost, apiKey)).sort();
    } catch (error) {
      throw asAiError(error);
    }
  }

  if (provider === 'claudecode') {
    // No live listing call in the reference implementation either -- Claude
    // Code's own model names are fixed and well known.
    return ['sonnet', 'opus', 'haiku'];
  }

  if (provider === 'codexcli') {
    // Codex's own CLI has no "list models" call either; its valid model
    // names change over time, so these are offered as a starting point and
    // can be freely overridden with any model id Codex itself accepts.
    return ['gpt-5.1-codex', 'gpt-5.1', 'gpt-5.1-codex-mini'];
  }

  throw new AiProviderError(`Unknown provider "${provider}".`);
};

// Rough token estimate (chars/3.2 is a reasonable average for English prose)
// used only to size max_tokens generously enough that a whole-article
// rephrase isn't truncated.
const estimateTokens = (text) => Math.ceil((text || '').length / 3.2);

// Parses a data: URL (e.g. "data:image/jpeg;base64,...") into its media type
// and raw base64 payload, as Anthropic's image blocks need them split apart.
const parseImageDataUrl = (imageDataUrl) => {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(imageDataUrl || '');
  if (!match) throw new AiProviderError('Invalid image data.');
  return { mediaType: match[1], data: match[2] };
};

const numericOpt = (key, value) => (typeof value === 'number' && Number.isFinite(value) ? { [key]: value } : {});

export const chatComplete = async (
  provider,
  { apiKey, baseUrl, model, systemPrompt, userText, temperature = 0.3, imageDataUrl, maxOutputTokens, meta, connOpts }
) => {
  // Rewrites are sized from the input; generation from a short brief needs an explicit output budget.
  const rawMax =
    typeof maxOutputTokens === 'number' && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0
      ? maxOutputTokens
      : Math.max(1024, estimateTokens(userText) * 2);
  const maxTokens = Math.min(8192, Math.round(rawMax));
  const safeTemperature = typeof temperature === 'number' && Number.isFinite(temperature) ? temperature : undefined;

  if (OPENAI_COMPATIBLE.has(provider)) {
    const resolvedBaseUrl = resolveBaseUrl(provider, baseUrl);
    const { extraHeaders, dispatcherOpt, fetchFn } = await buildRequestExtras(connOpts);
    const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders(apiKey, connOpts), ...extraHeaders };
    const userContent = imageDataUrl
      ? [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: imageDataUrl } }
        ]
      : userText;
    const url = applyApiVersion(`${resolvedBaseUrl.replace(/\/$/, '')}/chat/completions`, connOpts);
    const response = await fetchFn(url, {
      method: 'POST',
      headers,
      ...dispatcherOpt,
      body: JSON.stringify({
        model,
        ...numericOpt('temperature', safeTemperature),
        ...numericOpt('max_tokens', maxTokens),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ]
      })
    });
    if (!response.ok) throw new AiProviderError(await describeFailedResponse(response, new URL(resolvedBaseUrl).host));
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new AiProviderError('Provider response did not include any content.');
    // Optional out-param so callers can tell a complete answer from one cut off at the token limit.
    if (meta) meta.truncated = data.choices?.[0]?.finish_reason === 'length';
    return content;
  }

  if (provider === 'anthropic') {
    if (!apiKey) throw new AiProviderError('API key is required for Anthropic.');
    const userContent = imageDataUrl
      ? (() => {
          const { mediaType, data } = parseImageDataUrl(imageDataUrl);
          return [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
            { type: 'text', text: userText }
          ];
        })()
      : userText;
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        ...numericOpt('max_tokens', maxTokens),
        ...numericOpt('temperature', safeTemperature),
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }]
      })
    });
    if (!response.ok) throw new AiProviderError(await describeFailedResponse(response, 'api.anthropic.com'));
    const data = await response.json();
    const content = data.content?.[0]?.text;
    if (!content) throw new AiProviderError('Anthropic response did not include any content.');
    if (meta) meta.truncated = data.stop_reason === 'max_tokens';
    return content;
  }

  if (provider === 'ghcopilot') {
    if (!apiKey) throw new AiProviderError('Sign in with GitHub first.');
    try {
      const session = await exchangeCopilotToken(connOpts?.ghHost, apiKey);
      const userContent = imageDataUrl
        ? [
            { type: 'text', text: userText },
            { type: 'image_url', image_url: { url: imageDataUrl } }
          ]
        : userText;
      const response = await fetch(`${session.apiBase}/chat/completions`, {
        method: 'POST',
        headers: copilotRequestHeaders(session, { hasImage: Boolean(imageDataUrl) }),
        body: JSON.stringify({
          model,
          ...numericOpt('temperature', safeTemperature),
          ...numericOpt('max_tokens', maxTokens),
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent }
          ]
        })
      });
      if (!response.ok) throw await buildFailedResponseError(response, new URL(session.apiBase).host);
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new AiProviderError('Copilot response did not include any content.');
      if (meta) meta.truncated = data.choices?.[0]?.finish_reason === 'length';
      return content;
    } catch (error) {
      throw asAiError(error);
    }
  }

  if (provider === 'claudecode') {
    try {
      const result = await claudeCliTurn({
        model,
        systemPrompt,
        messages: [{ role: 'user', content: userText }],
        tools: [],
        bin: connOpts?.ccBin,
        imageDataUrls: imageDataUrl ? [imageDataUrl] : undefined
      });
      if (!result.text) throw new AiProviderError('Claude Code did not return any text.');
      return result.text;
    } catch (error) {
      throw asAiError(error);
    }
  }

  if (provider === 'codexcli') {
    try {
      const result = await codexCliTurn({
        model,
        systemPrompt,
        messages: [{ role: 'user', content: userText }],
        tools: [],
        bin: connOpts?.cxBin,
        imageDataUrls: imageDataUrl ? [imageDataUrl] : undefined
      });
      if (!result.text) throw new AiProviderError('Codex did not return any text.');
      return result.text;
    } catch (error) {
      throw asAiError(error);
    }
  }

  throw new AiProviderError(`Unknown provider "${provider}".`);
};

// --- Tool-calling chat, for agentic flows (the book assistant's agent loop).
// Unlike chatComplete (one system+user turn, no tools), this sends a full
// message history and a tool schema, and normalizes each provider's
// tool-call shape into { text, toolCalls: [{id, name, args}] } so the agent
// loop in pages/api/admin/books/ai-chat.js doesn't need provider-specific code.

const buildFailedResponseError = async (response, requestedHost) => {
  const message = await describeFailedResponse(response, requestedHost);
  const error = new AiProviderError(message);
  error.status = response.status;
  return error;
};

// A message is either a plain turn ({role:'user'|'assistant'|'system', content}),
// an assistant turn that made tool calls ({role:'assistant', content, toolCalls}),
// or a tool result ({role:'tool', toolCallId, name, content}).
const toOpenAiMessages = (messages, imageDataUrls) => {
  const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
  return messages.map((m, i) => {
    if (m.role === 'tool') {
      // OpenAI itself only needs tool_call_id here, but Gemini's
      // OpenAI-compatibility layer maps this straight to its own
      // function_response, which requires `name` -- omitting it is what
      // produced "function_response.name: Name cannot be empty.".
      return {
        role: 'tool',
        tool_call_id: m.toolCallId,
        name: m.name || '',
        content: JSON.stringify(m.content ?? null)
      };
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args || {}) },
          // Echoes Gemini's thought_signature back unchanged where captured
          // (see fromOpenAiToolCalls) -- required on the very next request
          // or Gemini 3+ rejects it with HTTP 400.
          ...(tc.extra ? { extra_content: tc.extra } : {})
        }))
      };
    }
    if (i === lastUserIndex && imageDataUrls?.length) {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...imageDataUrls.map((url) => ({ type: 'image_url', image_url: { url } }))
        ]
      };
    }
    return { role: m.role, content: m.content };
  });
};

const toAnthropicMessages = (messages, imageDataUrls) => {
  const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
  const out = [];
  messages.forEach((m, i) => {
    if (m.role === 'system') return; // sent separately as top-level `system`
    if (m.role === 'tool') {
      out.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: JSON.stringify(m.content ?? null) }]
      });
      return;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      out.push({
        role: 'assistant',
        content: [
          ...(m.content ? [{ type: 'text', text: m.content }] : []),
          ...m.toolCalls.map((tc) => ({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args || {} }))
        ]
      });
      return;
    }
    if (i === lastUserIndex && imageDataUrls?.length) {
      out.push({
        role: m.role,
        content: [
          ...imageDataUrls.map((url) => {
            const { mediaType, data } = parseImageDataUrl(url);
            return { type: 'image', source: { type: 'base64', media_type: mediaType, data } };
          }),
          { type: 'text', text: m.content }
        ]
      });
      return;
    }
    out.push({ role: m.role, content: m.content });
  });
  return out;
};

const toolsToOpenAiFunctions = (tools, { nullableOptionals = false } = {}) =>
  (tools || []).map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: nullableOptionals ? makeOptionalParamsNullable(t.parameters) : t.parameters
    }
  }));

const toolsToAnthropic = (tools) =>
  (tools || []).map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));

const safeJsonParse = (text) => {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
};

// Gemini 3+ (including through its OpenAI-compatibility layer) attaches an
// opaque `extra_content.google.thought_signature` to each tool call and
// rejects the *next* request with HTTP 400 ("Function call is missing a
// thought_signature...") unless that exact field is echoed back unchanged
// on the matching tool_calls entry. Every other OpenAI-compatible provider
// just ignores a tool_calls field it doesn't recognize, so carrying this
// through unconditionally is harmless for them.
const fromOpenAiToolCalls = (toolCalls) =>
  (toolCalls || []).map((tc) => ({
    id: tc.id,
    name: tc.function?.name,
    args: safeJsonParse(tc.function?.arguments),
    ...(tc.extra_content ? { extra: tc.extra_content } : {})
  }));

export const chatCompleteWithTools = async (
  provider,
  {
    apiKey,
    baseUrl,
    model,
    systemPrompt,
    messages,
    tools,
    temperature = 0.3,
    imageDataUrls,
    maxOutputTokens,
    signal,
    connOpts
  }
) => {
  const lastText = [...messages].reverse().find((m) => m.content)?.content || '';
  const rawMax =
    typeof maxOutputTokens === 'number' && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0
      ? maxOutputTokens
      : Math.max(1024, estimateTokens(lastText) * 3);
  const maxTokens = Math.min(8192, Math.round(rawMax));
  const safeTemperature = typeof temperature === 'number' && Number.isFinite(temperature) ? temperature : undefined;

  if (OPENAI_COMPATIBLE.has(provider)) {
    const resolvedBaseUrl = resolveBaseUrl(provider, baseUrl);
    const { extraHeaders, dispatcherOpt, fetchFn } = await buildRequestExtras(connOpts);
    const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders(apiKey, connOpts), ...extraHeaders };
    const url = applyApiVersion(`${resolvedBaseUrl.replace(/\/$/, '')}/chat/completions`, connOpts);
    const response = await fetchFn(url, {
      method: 'POST',
      headers,
      signal,
      ...dispatcherOpt,
      body: JSON.stringify({
        model,
        ...numericOpt('temperature', safeTemperature),
        ...numericOpt('max_tokens', maxTokens),
        messages: [{ role: 'system', content: systemPrompt }, ...toOpenAiMessages(messages, imageDataUrls)],
        ...(tools?.length
          ? { tools: toolsToOpenAiFunctions(tools, { nullableOptionals: provider === 'groq' }), tool_choice: 'auto' }
          : {})
      })
    });
    if (!response.ok) throw await buildFailedResponseError(response, new URL(resolvedBaseUrl).host);
    const data = await response.json();
    const message = data.choices?.[0]?.message;
    if (!message) throw new AiProviderError('Provider response did not include a message.');
    const toolCalls = fromOpenAiToolCalls(message.tool_calls);
    return { text: message.content || '', toolCalls, finishReason: data.choices?.[0]?.finish_reason };
  }

  if (provider === 'anthropic') {
    if (!apiKey) throw new AiProviderError('API key is required for Anthropic.');
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        ...numericOpt('max_tokens', maxTokens),
        ...numericOpt('temperature', safeTemperature),
        system: systemPrompt,
        messages: toAnthropicMessages(messages, imageDataUrls),
        ...(tools?.length ? { tools: toolsToAnthropic(tools) } : {})
      })
    });
    if (!response.ok) throw await buildFailedResponseError(response, 'api.anthropic.com');
    const data = await response.json();
    const blocks = data.content || [];
    const text = blocks
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    const toolCalls = blocks
      .filter((b) => b.type === 'tool_use')
      .map((b) => ({ id: b.id, name: b.name, args: b.input || {} }));
    return { text, toolCalls, finishReason: data.stop_reason };
  }

  if (provider === 'ghcopilot') {
    if (!apiKey) throw new AiProviderError('Sign in with GitHub first.');
    try {
      const session = await exchangeCopilotToken(connOpts?.ghHost, apiKey);
      const call = async (forceFresh) => {
        const freshSession = forceFresh
          ? await exchangeCopilotToken(connOpts?.ghHost, apiKey, { force: true })
          : session;
        return fetch(`${freshSession.apiBase}/chat/completions`, {
          method: 'POST',
          signal,
          headers: copilotRequestHeaders(freshSession, { hasImage: Boolean(imageDataUrls?.length) }),
          body: JSON.stringify({
            model,
            ...numericOpt('temperature', safeTemperature),
            ...numericOpt('max_tokens', maxTokens),
            messages: [{ role: 'system', content: systemPrompt }, ...toOpenAiMessages(messages, imageDataUrls)],
            ...(tools?.length ? { tools: toolsToOpenAiFunctions(tools), tool_choice: 'auto' } : {})
          })
        });
      };
      let response = await call(false);
      if (response.status === 401) response = await call(true); // session token may have just expired
      if (!response.ok) throw await buildFailedResponseError(response, 'api.githubcopilot.com');
      const data = await response.json();
      const message = data.choices?.[0]?.message;
      if (!message) throw new AiProviderError('Copilot response did not include a message.');
      const toolCalls = fromOpenAiToolCalls(message.tool_calls);
      return { text: message.content || '', toolCalls, finishReason: data.choices?.[0]?.finish_reason };
    } catch (error) {
      throw asAiError(error);
    }
  }

  if (provider === 'claudecode') {
    try {
      return await claudeCliTurn({ model, systemPrompt, messages, tools, bin: connOpts?.ccBin, signal, imageDataUrls });
    } catch (error) {
      throw asAiError(error);
    }
  }

  if (provider === 'codexcli') {
    try {
      return await codexCliTurn({ model, systemPrompt, messages, tools, bin: connOpts?.cxBin, signal, imageDataUrls });
    } catch (error) {
      throw asAiError(error);
    }
  }

  throw new AiProviderError(`Unknown provider "${provider}".`);
};
