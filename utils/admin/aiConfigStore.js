// Single source of truth for the AI provider/persona configuration shared by
// every admin surface (Article Studio, Issueboard, Book Library) — the
// settings are one browser-wide config, not scoped per feature.
//
// Providers are named instances, not one fixed slot per kind: you can add
// several assistants of the same kind (two company gateways, a cloud key and
// a local server) side by side, each remembering its own key/model/status,
// exactly like the architecture project's "Assistants" settings tab.
const STORAGE_KEY = 'sb_admin_ai_config';
const LEGACY_STORAGE_KEY = 'article_studio_ai_config';

// Provider "kinds" an assistant instance can be. `api` is the wire protocol
// (OpenAI-style chat/completions vs. Anthropic's Messages API) -- it decides
// which request shape utils/aiProviders.js builds and whether the "Corporate
// and network options" section applies. `local: true` means no key is
// required to be considered ready.
export const PROVIDER_KINDS = {
  openai: {
    label: 'OpenAI',
    api: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyHint: 'sk-…',
    keyUrl: 'https://platform.openai.com/api-keys',
    blurb: 'The official OpenAI API.',
    fallbackModels: ['gpt-4o', 'gpt-4o-mini', 'o1-mini']
  },
  anthropic: {
    label: 'Anthropic',
    api: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    keyHint: 'sk-ant-…',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    blurb: 'Anthropic\u2019s API with a key from console.anthropic.com or your company.',
    fallbackModels: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest']
  },
  gemini: {
    label: 'Google Gemini',
    api: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyHint: 'Gemini API key',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    blurb: 'Google AI Studio, through Gemini\u2019s OpenAI-compatible endpoint.',
    fallbackModels: ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash']
  },
  groq: {
    label: 'Groq',
    api: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyHint: 'gsk_…',
    keyUrl: 'https://console.groq.com/keys',
    blurb: 'Fast inference on Groq\u2019s cloud.',
    fallbackModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768']
  },
  mistral: {
    label: 'Mistral',
    api: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    keyHint: 'Mistral API key',
    keyUrl: 'https://console.mistral.ai/api-keys',
    blurb: 'Mistral\u2019s own API.',
    fallbackModels: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest']
  },
  ollama: {
    label: 'Ollama',
    api: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    keyHint: '',
    blurb: 'Runs on this computer or network. Nothing leaves it.',
    local: true,
    fallbackModels: ['deepseek-r1:14b', 'llama3.2:latest', 'qwen2.5-coder:7b']
  },
  unsloth: {
    label: 'Local server',
    api: 'openai',
    baseUrl: 'http://127.0.0.1:8888/v1',
    keyHint: '',
    blurb: 'Any local OpenAI-compatible server (Unsloth, LM Studio, vLLM…).',
    local: true,
    fallbackModels: ['unsloth-model', 'llama-3-8b-instruct', 'qwen2.5-14b-instruct']
  },
  magnitude: {
    label: 'Magnitude',
    api: 'openai',
    baseUrl: 'http://localhost:10100/inference/v1',
    keyHint: 'mag-…',
    blurb: 'Runs on your computer or network. Page content does not go to the cloud.',
    local: true,
    fallbackModels: []
  },
  ghcopilot: {
    label: 'GitHub Copilot',
    api: 'openai',
    signIn: 'github',
    baseUrl: '',
    keyHint: '',
    blurb:
      'Sign in with your GitHub account, as in VS Code. Uses your Copilot licence (personal, Business or Enterprise); no API key.',
    fallbackModels: []
  },
  claudecode: {
    label: 'Claude (sign in)',
    api: 'claudecode',
    signIn: 'claudecode',
    baseUrl: '',
    keyHint: '',
    blurb:
      'Uses the Claude Code program already signed in on this computer (shared with the VS Code/Cursor/Windsurf extension) -- your Claude plan, no API key. Works only while this app runs locally, not on a deployed site.',
    local: true,
    fallbackModels: ['sonnet', 'opus', 'haiku']
  },
  codexcli: {
    label: 'Codex (sign in)',
    api: 'codexcli',
    signIn: 'codexcli',
    baseUrl: '',
    keyHint: '',
    blurb:
      'Uses the OpenAI Codex app/CLI already signed in on this computer with your ChatGPT account -- your ChatGPT plan, no API key. Works only while this app runs locally, not on a deployed site.',
    local: true,
    fallbackModels: ['gpt-5.1-codex', 'gpt-5.1', 'gpt-5.1-codex-mini']
  },
  custom: {
    label: 'Other',
    api: 'openai',
    baseUrl: '',
    keyHint: 'Key, if the server needs one',
    blurb: 'Any other OpenAI-compatible endpoint — a company gateway, Azure OpenAI, LiteLLM…'
  }
};

export const PROVIDER_KIND_IDS = Object.keys(PROVIDER_KINDS);

// Kept for the few callers (AIModelBadge) that just want a default
// base/model for a kind id, independent of any particular saved instance.
export const PROVIDER_DEFAULTS = PROVIDER_KIND_IDS.reduce((acc, id) => {
  acc[id] = { baseUrl: PROVIDER_KINDS[id].baseUrl, model: PROVIDER_KINDS[id].fallbackModels?.[0] || '' };
  return acc;
}, {});

const makeInstanceId = (kind) => `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const blankProviderInstance = (kind) => {
  const kindId = PROVIDER_KINDS[kind] ? kind : 'custom';
  const k = PROVIDER_KINDS[kindId];
  return {
    id: makeInstanceId(kindId),
    kind: kindId,
    name: k.label,
    baseUrl: k.baseUrl,
    apiKey: '',
    // Sign-in kinds have no model list to fetch up front, so start them on
    // their first known model; "Use for chat" would otherwise stay disabled.
    model: k.signIn ? k.fallbackModels?.[0] || '' : '',
    models: [],
    // Corporate and network options -- only consulted when api(kind)==='openai'.
    auth: 'bearer', // 'bearer' | 'api-key' | 'header' | 'none'
    authHeader: '',
    apiVersion: '',
    proxy: '',
    headers: '',
    insecure: false,
    local: k.local ?? null, // null = infer from the base URL's hostname
    status: '', // '' | 'ok' | 'bad'
    msg: '',
    // Only set by a successful "Test connection" -- entering a key just
    // means it's present, not that it's actually valid.
    validated: false,
    // GitHub Copilot's device-flow sign-in (kind: ghcopilot). ghToken plays
    // the same "stays in this browser, sent per-request, never stored
    // server-side" role as apiKey does for every other kind.
    ghHost: 'github.com',
    ghToken: '',
    ghUser: '',
    // Claude Code CLI relay (kind: claudecode): optional override of the
    // `claude` executable path; left empty, the server looks for it itself.
    ccBin: '',
    // Codex CLI relay (kind: codexcli): optional override of the `codex`
    // executable path; left empty, the server looks for it itself.
    cxBin: ''
  };
};

export const providerApi = (instance) => PROVIDER_KINDS[instance?.kind]?.api || 'openai';

export const providerSignIn = (instance) => PROVIDER_KINDS[instance?.kind]?.signIn || null;

// Display-only helpers, used anywhere a provider/model shows up in the UI
// (the settings list, the chat header, the provider switcher) so a renamed
// instance and a long raw model id both read the way they do in the
// architecture project's chat panel, not as a generic kind label or a
// multi-part filesystem-style model id.
export const shortProviderName = (instance) =>
  String(instance?.name || '').replace(/\s*\((local|corporate)\)\s*$/i, '') ||
  PROVIDER_KINDS[instance?.kind]?.label ||
  '';

export const shortModelLabel = (model, maxLength = 34) => {
  const raw = String(model || '');
  if (!raw) return '';
  const last = raw
    .split('/')
    .pop()
    .replace(/\.gguf$/i, '')
    .replace(/-\d{5}-of-\d{5}$/, '');
  return last.length > maxLength ? `${last.slice(0, maxLength - 1)}\u2026` : last;
};

export const isProviderReady = (instance) => {
  if (!instance) return false;
  // Sign-in kinds don't carry a base URL/key the normal way -- claudecode
  // only needs a model chosen (the CLI itself is checked at request time);
  // ghcopilot needs its GitHub sign-in token, exactly like architecture's
  // ready(p) for these two kinds.
  if (instance.kind === 'claudecode') return !!instance.model;
  if (instance.kind === 'codexcli') return !!instance.model;
  if (instance.kind === 'ghcopilot') return !!(instance.ghToken && instance.model);
  return !!(
    instance.baseUrl &&
    instance.model &&
    (instance.apiKey || instance.auth === 'none' || PROVIDER_KINDS[instance.kind]?.local)
  );
};

const DEFAULT_SEEDED_KINDS = ['openai', 'anthropic', 'gemini', 'groq', 'mistral'];

const MAX_CUSTOM_MODEL_HISTORY = 5;

export const DEFAULT_AI_CONFIG = {
  activeProviderId: '',
  providers: DEFAULT_SEEDED_KINDS.map((kind) => blankProviderInstance(kind)),
  temperature: 0.3,
  systemPrompt:
    'You are a Principal Software Architect and elite technical writer. Provide crisp, pragmatic explanations with concrete code and no fluff.',
  personas: ['architecture'],
  // Manually-typed model IDs the user has applied before, kept per provider
  // instance id so they're offered again as quick picks instead of having to
  // retype them.
  customModelHistory: {},
  // How a tool-using assistant (the book assistant's agent loop) may apply
  // changes it proposes: ask before every single change, collect them into
  // one review list, or save them straight away. Shared across any future
  // tool-using assistant, not just books.
  permissionMode: 'ask-list'
};

// Returns the configured active instance if it's ready, else the first ready
// instance in the list, else null -- mirrors the architecture project's
// active()/ready() fallback so a stale or removed "active" choice never
// leaves every feature without a working provider.
export const getActiveProviderInstance = (config) => {
  const providers = Array.isArray(config?.providers) ? config.providers : [];
  const active = providers.find((p) => p.id === config?.activeProviderId);
  if (isProviderReady(active)) return active;
  return providers.find(isProviderReady) || null;
};

// Records a manually-typed model id for this provider instance (most-recent-
// first, deduped, capped) and returns the updated config -- call before
// saveAiConfig.
export const rememberCustomModel = (config, providerId, modelId) => {
  const trimmed = String(modelId || '').trim();
  if (!trimmed) return config;
  const existing = config.customModelHistory?.[providerId] || [];
  const next = [trimmed, ...existing.filter((m) => m !== trimmed)].slice(0, MAX_CUSTOM_MODEL_HISTORY);
  return { ...config, customModelHistory: { ...config.customModelHistory, [providerId]: next } };
};

const mergeInstance = (raw) => {
  const blank = blankProviderInstance(raw?.kind);
  return { ...blank, ...raw, id: raw?.id || blank.id, kind: blank.kind };
};

// Migrates every earlier saved shape forward into the current
// array-of-named-instances shape:
//   1. current shape: { providers: [{id, kind, ...}], activeProviderId }
//   2. the previous one-slot-per-kind shape: { providers: {groq:{...}, ...}, activeProvider }
//   3. the oldest flat shape: { provider, apiKey, baseUrl, model, ... }
export const normalizeAiConfig = (raw) => {
  if (!raw || typeof raw !== 'object') return DEFAULT_AI_CONFIG;

  const personas = Array.isArray(raw.personas) ? raw.personas : typeof raw.tone === 'string' ? [raw.tone] : undefined;
  const base = { ...DEFAULT_AI_CONFIG, ...raw, personas: personas || DEFAULT_AI_CONFIG.personas };

  // 1. Already the current shape.
  if (Array.isArray(raw.providers)) {
    const providers = raw.providers.map(mergeInstance);
    return {
      ...base,
      providers,
      activeProviderId: providers.some((p) => p.id === raw.activeProviderId)
        ? raw.activeProviderId
        : providers[0]?.id || ''
    };
  }

  // 2. The one-slot-per-kind object shape.
  if (raw.providers && typeof raw.providers === 'object') {
    const providers = [];
    let activeProviderId = '';
    for (const kind of Object.keys(raw.providers)) {
      const old = raw.providers[kind] || {};
      const instance = blankProviderInstance(kind);
      instance.apiKey = old.apiKey || '';
      instance.baseUrl = old.baseUrl || instance.baseUrl;
      instance.model = old.model || instance.model;
      instance.validated = Boolean(old.validated);
      instance.status = old.validated ? 'ok' : '';
      providers.push(instance);
      if (kind === raw.activeProvider) activeProviderId = instance.id;
    }
    if (!providers.length) return { ...base, providers: DEFAULT_AI_CONFIG.providers, activeProviderId: '' };
    return { ...base, providers, activeProviderId: activeProviderId || providers[0].id };
  }

  // 3. The oldest flat shape: { provider, apiKey, baseUrl, model, ... }
  if (typeof raw.provider === 'string' && PROVIDER_KINDS[raw.provider]) {
    const instance = blankProviderInstance(raw.provider);
    instance.apiKey = raw.apiKey || '';
    instance.baseUrl = raw.baseUrl || instance.baseUrl;
    instance.model = raw.model || instance.model;
    return {
      ...base,
      providers: [instance],
      activeProviderId: instance.id,
      temperature: typeof raw.temperature === 'number' ? raw.temperature : DEFAULT_AI_CONFIG.temperature,
      systemPrompt: typeof raw.systemPrompt === 'string' ? raw.systemPrompt : DEFAULT_AI_CONFIG.systemPrompt
    };
  }

  return { ...base, providers: DEFAULT_AI_CONFIG.providers, activeProviderId: '' };
};

export const loadAiConfig = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    return stored ? normalizeAiConfig(JSON.parse(stored)) : DEFAULT_AI_CONFIG;
  } catch {
    return DEFAULT_AI_CONFIG;
  }
};

// Lets open AI windows refresh their "provider · model" label as soon as settings are saved.
export const AI_CONFIG_CHANGED_EVENT = 'sbt:ai-config-changed';

export const saveAiConfig = (config) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignore -- config just won't persist across reloads
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AI_CONFIG_CHANGED_EVENT));
};

// Flattens the active provider instance into the {provider, apiKey, baseUrl,
// model} shape the /api/admin/ai-* routes and AI Rephrase/Autofill already
// expect, plus the shared writing settings and (additively) the corporate
// connection options, for callers that want to honor them. Callers that used
// to read config.provider/apiKey/baseUrl/model directly should use this
// instead.
const credsFromInstance = (config, instance) => {
  if (!instance) {
    return {
      provider: '',
      apiKey: '',
      baseUrl: '',
      model: '',
      temperature: config.temperature,
      systemPrompt: config.systemPrompt,
      personas: config.personas
    };
  }
  return {
    providerId: instance.id,
    provider: instance.kind,
    // For ghcopilot, the "key" every existing caller already threads
    // through to the server is the GitHub sign-in token -- so every
    // consumer that just forwards creds.apiKey keeps working unchanged.
    apiKey: instance.kind === 'ghcopilot' ? instance.ghToken || '' : instance.apiKey || '',
    baseUrl: instance.baseUrl || '',
    model: instance.model || '',
    auth: instance.auth,
    authHeader: instance.authHeader,
    apiVersion: instance.apiVersion,
    headers: instance.headers,
    proxy: instance.proxy,
    insecure: instance.insecure,
    ghHost: instance.ghHost,
    ccBin: instance.ccBin,
    cxBin: instance.cxBin,
    temperature: config.temperature,
    systemPrompt: config.systemPrompt,
    personas: config.personas
  };
};

export const getActiveProviderCreds = (config) => credsFromInstance(config, getActiveProviderInstance(config));

// Same shape as getActiveProviderCreds, but for one specific instance --
// lets a caller (a single chat, say) keep using the provider/model it was
// started with even while the global "active" one is something else.
// Falls back to the active instance if `id` no longer exists (removed since)
// or isn't ready.
export const getProviderCredsById = (config, id) => {
  const providers = Array.isArray(config?.providers) ? config.providers : [];
  const instance = providers.find((p) => p.id === id);
  if (isProviderReady(instance)) return credsFromInstance(config, instance);
  return getActiveProviderCreds(config);
};
