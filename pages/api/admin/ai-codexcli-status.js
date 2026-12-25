import { authOptions, isAdminSession } from '@utils/authOptions';
import { getServerSession } from 'next-auth/next';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import { isSameOriginRequest } from '@utils/requestSecurity';
import { findCodexBinary, codexAuthStatus, CodexCliError } from '@utils/codexCli';

// Reports whether the Codex CLI is available and signed in on *this*
// server process -- meaningful only for local dev, where the Next.js
// process and the Codex app/CLI share the same machine. On a deployed host
// there is no such binary, so this must always answer {ok:false} cleanly,
// never throw -- the same requirement as ai-claudecli-status.js.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  if (!isSameOriginRequest(req))
    return res.status(403).json({ ok: false, message: 'Request origin could not be verified.' });
  // The local dev sign-in bypass counts as an admin session, as on the admin pages.
  if (!isIssueboardDevAuthBypassEnabled()) {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session))
      return res.status(401).json({ ok: false, message: 'Your admin session has expired.' });
  }

  const { cxBin } = req.body || {};

  let binaryPath = null;
  try {
    binaryPath = findCodexBinary(cxBin);
  } catch {
    binaryPath = null;
  }
  if (!binaryPath) {
    return res.status(200).json({
      ok: false,
      found: false,
      message: 'Codex was not found here. This only works when the app runs locally with the Codex app/CLI installed.'
    });
  }

  try {
    const status = await codexAuthStatus(cxBin);
    return res.status(200).json({
      ok: true,
      found: true,
      loggedIn: Boolean(status.loggedIn),
      method: status.method,
      message: status.raw,
      binaryPath
    });
  } catch (error) {
    const message = error instanceof CodexCliError ? error.message : error.message || 'Could not check Codex sign-in.';
    return res.status(200).json({ ok: false, found: true, loggedIn: false, message, binaryPath });
  }
}
