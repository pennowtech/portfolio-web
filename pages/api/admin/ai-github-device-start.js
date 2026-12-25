import { authOptions, isAdminSession } from '@utils/authOptions';
import { getServerSession } from 'next-auth/next';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import { isSameOriginRequest } from '@utils/requestSecurity';
import { startDeviceFlow, GithubCopilotError } from '@utils/githubCopilot';

// Step 1 of GitHub Copilot's device-flow sign-in: ask GitHub for a user
// code + verification URL the browser opens, same mechanism the
// architecture project's own Copilot sign-in uses (ported, not reinvented).
// Proxied through the server because GitHub's device-flow endpoint doesn't
// allow this call directly from a browser page.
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

  const { ghHost } = req.body || {};

  try {
    const data = await startDeviceFlow(ghHost);
    return res.status(200).json({
      ok: true,
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      interval: data.interval || 5,
      expiresIn: data.expires_in || 900
    });
  } catch (error) {
    if (error instanceof GithubCopilotError) return res.status(200).json({ ok: false, message: error.message });
    return res.status(502).json({ ok: false, message: error.message || 'Could not start GitHub sign-in.' });
  }
}
