import { convert } from 'html-to-text';
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';

const schema = z.object({
  url: z.string().trim().url().max(2000)
});

const isBlockedHost = (hostname) => {
  const h = String(hostname || '').toLowerCase();
  if (!h || h === 'localhost' || h === '::1' || h.endsWith('.local')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  if (!requireSameOriginMutation(req, res)) return;

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, message: 'Please enter a valid http(s) URL.' });

  let parsedUrl;
  try {
    parsedUrl = new URL(parsed.data.url);
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || isBlockedHost(parsedUrl.hostname)) {
      return res.status(400).json({ ok: false, message: 'Only public http(s) webpage URLs are supported.' });
    }
  } catch {
    return res.status(400).json({ ok: false, message: 'Invalid URL.' });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      headers: { 'User-Agent': 'SinghBuildsTech-StudyStudio/1.0' }
    }).finally(() => clearTimeout(timer));

    if (!response.ok) {
      return res.status(400).json({ ok: false, message: `Could not fetch webpage (${response.status}).` });
    }
    const contentType = response.headers.get('content-type') || '';
    const raw = await response.text();
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 180) : parsedUrl.hostname;

    const text = contentType.includes('html')
      ? convert(raw, {
          wordwrap: false,
          selectors: [
            { selector: 'script', format: 'skip' },
            { selector: 'style', format: 'skip' },
            { selector: 'nav', format: 'skip' },
            { selector: 'footer', format: 'skip' },
            { selector: 'a', options: { ignoreHref: true } },
            { selector: 'img', format: 'skip' }
          ]
        })
      : raw;

    const cleanText = text
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 45000);
    if (!cleanText) {
      return res.status(400).json({ ok: false, message: 'No readable text could be extracted from that webpage.' });
    }

    return res.status(200).json({
      ok: true,
      url: parsedUrl.toString(),
      title,
      text: cleanText
    });
  } catch (error) {
    return res.status(502).json({ ok: false, message: error.message || 'Could not fetch the webpage.' });
  }
}
