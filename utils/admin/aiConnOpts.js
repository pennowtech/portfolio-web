// The connection settings from AI Configure that the server needs to reach a provider: auth style, extra
// headers, proxy, TLS, API version, Copilot host, CLI paths. Send them with every AI request; without them
// providers behind a proxy, custom auth or a sign-in silently fail.
export const aiConnOpts = (creds = {}) => {
  const opts = {
    auth: creds.auth,
    authHeader: creds.authHeader,
    apiVersion: creds.apiVersion,
    headers: creds.headers,
    proxy: creds.proxy,
    insecure: creds.insecure,
    ghHost: creds.ghHost,
    ccBin: creds.ccBin,
    cxBin: creds.cxBin
  };
  return Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined && v !== null && v !== ''));
};
