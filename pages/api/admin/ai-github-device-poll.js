import { authOptions, isAdminSession } from '@utils/authOptions';
import { getServerSession } from 'next-auth/next';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import { isSameOriginRequest } from '@utils/requestSecurity';
import { pollDeviceFlow, fetchGithubUser, GithubCopilotError } from '@utils/githubCopilot';

// Step 2: one poll attempt against GitHub's token endpoint, called
// repeatedly by the browser on the `interval` startDeviceFlow returned. Once
// GitHub reports a token, this fetches the username too, in the same round
// trip, so the client gets a token it can show as "signed in as <user>"
// right away. The token itself stays in the browser (localStorage) from
// here on, exactly like every other provider's apiKey.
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

  const { ghHost, deviceCode } = req.body || {};
  if (typeof deviceCode !== 'string' || !deviceCode)
    return res.status(400).json({ ok: false, message: 'deviceCode is required.' });

  try {
    const result = await pollDeviceFlow(ghHost, deviceCode);
    if (result.status !== 'done')
      return res.status(200).json({ ok: true, status: result.status, message: result.message });

    let user = '';
    try {
      user = await fetchGithubUser(ghHost, result.token);
    } catch {
      // sign-in still succeeded even if the username lookup fails
    }
    return res.status(200).json({ ok: true, status: 'done', token: result.token, user });
  } catch (error) {
    if (error instanceof GithubCopilotError)
      return res.status(200).json({ ok: false, status: 'error', message: error.message });
    return res.status(502).json({ ok: false, status: 'error', message: error.message || 'GitHub sign-in failed.' });
  }
}
