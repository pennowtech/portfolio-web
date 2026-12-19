// GitHub Copilot access via the device-flow OAuth sign-in, ported from the
// architecture project's ai_assistant.py (ghHost/ghApi/ghSignIn/ghSession)
// rather than invented fresh here. Runs entirely server-side: GitHub's
// device-flow and Copilot endpoints don't allow direct browser calls (no
// CORS), exactly as that project's own `raw()` comment says, so every call
// here is proxied through a Next.js API route -- never called from the
// client directly.
//
// GHCLIENT is the public OAuth client id VS Code's own Copilot Chat
// extension uses for its device-flow sign-in (no client secret needed for
// device flow); GHV are the request headers GitHub's Copilot backend
// expects from an editor-integration client. Both are copied verbatim from
// the architecture project so this behaves the same way, not a fresh guess.
export const GH_CLIENT_ID = 'Iv1.b507a08c87ecfe98';

export const GH_EDITOR_HEADERS = {
  'Editor-Version': 'vscode/1.99.3',
  'Editor-Plugin-Version': 'copilot-chat/0.26.7',
  'User-Agent': 'GitHubCopilotChat/0.26.7',
  'Copilot-Integration-Id': 'vscode-chat'
};

export class GithubCopilotError extends Error {}

// github.com, GitHub Enterprise Cloud (*.ghe.com), and GitHub Enterprise
// Server (own host, API under /api/v3).
export const ghHostOf = (host) =>
  String(host || 'github.com')
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '') || 'github.com';

export const ghWebBase = (host) => `https://${ghHostOf(host)}`;

export const ghApiBase = (host) => {
  const h = ghHostOf(host);
  if (h === 'github.com') return 'https://api.github.com';
  if (/\.ghe\.com$/i.test(h)) return `https://api.${h}`;
  return `https://${h}/api/v3`;
};

const asJson = async (response) => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const request = async (url, { method = 'GET', headers, body } = {}) => {
  let response;
  try {
    response = await fetch(url, { method, headers, body });
  } catch (error) {
    throw new GithubCopilotError(`Could not reach ${url.split('?')[0]}: ${error.message || error}`);
  }
  const json = await asJson(response);
  if (!response.ok) {
    const message = json?.error_description || json?.message || json?.error || `HTTP ${response.status}`;
    const error = new GithubCopilotError(typeof message === 'string' ? message : JSON.stringify(message));
    error.status = response.status;
    throw error;
  }
  return json;
};

// Step 1 of the device flow: ask GitHub for a user code + verification URL.
export const startDeviceFlow = async (host) =>
  request(`${ghWebBase(host)}/login/device/code`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: GH_CLIENT_ID, scope: 'read:user' })
  });

// Step 2: one poll attempt against the token endpoint. The client calls this
// repeatedly on `interval` (from startDeviceFlow) until it gets a token or
// an error -- kept as single attempts, not a long-held connection, so nothing
// here can hang a serverless request past its own timeout.
export const pollDeviceFlow = async (host, deviceCode) => {
  const json = await (async () => {
    try {
      return await request(`${ghWebBase(host)}/login/oauth/access_token`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: GH_CLIENT_ID,
          device_code: deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
        })
      });
    } catch (error) {
      return { error: 'request_failed', error_description: error.message };
    }
  })();
  if (json?.access_token) return { status: 'done', token: json.access_token };
  if (json?.error === 'slow_down') return { status: 'slow_down' };
  if (json?.error === 'authorization_pending' || !json?.error) return { status: 'pending' };
  if (json.error === 'access_denied') return { status: 'error', message: 'You cancelled the sign-in on GitHub.' };
  return { status: 'error', message: json.error_description || json.error };
};

export const fetchGithubUser = async (host, ghToken) => {
  const user = await request(`${ghApiBase(host)}/user`, {
    headers: {
      Authorization: `token ${ghToken}`,
      Accept: 'application/json',
      'User-Agent': GH_EDITOR_HEADERS['User-Agent']
    }
  });
  return user?.login || '';
};

// In-process cache only (keyed by token), good for the lifetime of one
// dev-server/serverless-instance process -- correctness never depends on it,
// since a cold request just re-exchanges the token (cheap, no rate-limit
// concern at this volume).
const sessionCache = new Map();

// Exchanges the GitHub sign-in token for a short-lived Copilot session token
// + the real Copilot API base URL (sometimes a region-specific host, not
// always api.githubcopilot.com).
export const exchangeCopilotToken = async (host, ghToken, { force = false } = {}) => {
  const cacheKey = `${ghHostOf(host)}:${ghToken}`;
  const cached = sessionCache.get(cacheKey);
  if (cached && !force && cached.expiresAt * 1000 > Date.now() + 90000) return cached;

  let json;
  try {
    json = await request(`${ghApiBase(host)}/copilot_internal/v2/token`, {
      headers: { Authorization: `token ${ghToken}`, Accept: 'application/json', ...GH_EDITOR_HEADERS }
    });
  } catch (error) {
    if (error.status === 401)
      throw new GithubCopilotError('Your GitHub sign-in has expired or was revoked. Sign in again.');
    if (error.status === 403 || error.status === 404) {
      throw new GithubCopilotError(
        `This GitHub account has no Copilot access, or your organization blocks it here. ${error.message}`
      );
    }
    throw error;
  }
  const session = {
    token: json.token,
    expiresAt: json.expires_at || Math.floor(Date.now() / 1000) + 1500,
    apiBase: String(json.endpoints?.api || 'https://api.githubcopilot.com').replace(/\/+$/, '')
  };
  sessionCache.set(cacheKey, session);
  return session;
};

export const copilotRequestHeaders = (session, { hasImage = false } = {}) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${session.token}`,
  'OpenAI-Intent': 'conversation-panel',
  ...GH_EDITOR_HEADERS,
  ...(hasImage ? { 'Copilot-Vision-Request': 'true' } : {})
});

// Lists chat-capable Copilot models, same filter as the architecture
// project's listModels for ghcopilot (excludes disabled/embeddings/no-tool-call models).
export const listCopilotModels = async (host, ghToken) => {
  const session = await exchangeCopilotToken(host, ghToken);
  const data = await request(`${session.apiBase}/models`, { headers: copilotRequestHeaders(session) });
  const models = (data?.data || [])
    .filter((m) => {
      const caps = m.capabilities || {};
      return (
        (caps.type || 'chat') === 'chat' &&
        m.model_picker_enabled !== false &&
        m.policy?.state !== 'disabled' &&
        caps.supports?.tool_calls !== false
      );
    })
    .map((m) => m.id);
  return [...new Set(models)];
};
