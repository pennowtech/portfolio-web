import { authOptions, isAdminSession } from '@utils/authOptions';
import { getServerSession } from 'next-auth/next';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import { isSameOriginRequest } from '@utils/requestSecurity';
import { findClaudeBinary, claudeAuthStatus, claudeWhoAmI, ClaudeCliError } from '@utils/claudeCli';

// Reports whether the Claude Code CLI is available and signed in on
// *this* server process -- meaningful only for local dev, where the
// Next.js process and the CLI/editor extension share the same machine.
// On a deployed host there is no such binary, so this must always answer
// {ok:false} cleanly, never throw -- the one requirement the user set for
// this whole feature: it can never crash or 500 the real site.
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

  const { ccBin } = req.body || {};

  let binaryPath = null;
  try {
    binaryPath = findClaudeBinary(ccBin);
  } catch {
    binaryPath = null;
  }
  if (!binaryPath) {
    return res.status(200).json({
      ok: false,
      found: false,
      message:
        'Claude Code was not found here. This only works when the app runs locally with Claude Code (or its VS Code/Cursor/Windsurf extension) installed.'
    });
  }

  try {
    const status = await claudeAuthStatus(ccBin);
    const who = claudeWhoAmI(status);
    return res.status(200).json({ ok: true, found: true, loggedIn: Boolean(status?.loggedIn), who, binaryPath });
  } catch (error) {
    const message =
      error instanceof ClaudeCliError ? error.message : error.message || 'Could not check Claude Code sign-in.';
    return res.status(200).json({ ok: false, found: true, loggedIn: false, message, binaryPath });
  }
}
