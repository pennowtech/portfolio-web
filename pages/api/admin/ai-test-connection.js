import { authOptions, isAdminSession } from '@utils/authOptions';
import { getServerSession } from 'next-auth/next';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import { isSameOriginRequest } from '@utils/requestSecurity';
import { listModels, AiProviderError } from '@utils/aiProviders';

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

  const { provider, apiKey, baseUrl, connOpts } = req.body || {};
  if (typeof provider !== 'string') return res.status(400).json({ ok: false, message: 'A provider is required.' });

  try {
    // Listing models is a cheap, read-only call that proves the key and base
    // URL actually work, without spending real completion tokens.
    const models = await listModels(provider, {
      apiKey: typeof apiKey === 'string' ? apiKey.trim() : '',
      baseUrl,
      connOpts
    });
    return res.status(200).json({
      ok: true,
      message: `Connected${models.length ? ` \u00b7 ${models.length} model${models.length === 1 ? '' : 's'}` : ''}`,
      models
    });
  } catch (error) {
    if (error instanceof AiProviderError) return res.status(200).json({ ok: false, message: error.message });
    return res.status(502).json({ ok: false, message: error.message || 'Connection test failed.' });
  }
}
