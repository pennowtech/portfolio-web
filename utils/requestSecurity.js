export const isSameOriginRequest = (req) => {
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!host) return false;

  try {
    // The Codespaces tunnel can forward localhost as the upstream host.
    const { CODESPACE_NAME, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN } = process.env;
    if (process.env.NODE_ENV === 'development' && CODESPACE_NAME && GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
      const workspaceHost = `${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`;
      const expected = `https://${workspaceHost}`;
      if (origin === expected) return true;
      // The tunnel may strip or rewrite Origin. Require browser fetch metadata
      // and the exact workspace host or the origin supplied by the admin client.
      if (
        req.headers['sec-fetch-site'] === 'same-origin' &&
        (host === workspaceHost || req.headers['x-admin-origin'] === expected) &&
        (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
      )
        return true;
    }
    if (!origin) return false;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};
