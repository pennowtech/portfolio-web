import crypto from 'crypto';
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { parseSkillMarkdown } from '@utils/admin/aiSkillsStore';

const requestSchema = z.object({
  url: z.string().trim().url().max(500)
});

const MAX_SKILL_BYTES = 200 * 1024;

const isBlockedHost = (hostname) => {
  const h = String(hostname || '').toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h.endsWith('.local') ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^169\.254\./.test(h)
  );
};

const toCandidateRawUrls = (rawUrl) => {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') throw new Error('Only https:// URLs are supported.');
  if (isBlockedHost(parsed.hostname)) throw new Error('This host is not allowed.');

  // Already a raw GitHub or direct markdown URL
  if (parsed.hostname === 'raw.githubusercontent.com' || parsed.pathname.toLowerCase().endsWith('.md')) {
    return [parsed.toString()];
  }

  // GitHub blob URL: https://github.com/owner/repo/blob/branch/path/to/SKILL.md
  if (parsed.hostname === 'github.com' || parsed.hostname === 'www.github.com') {
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length >= 4 && parts[2] === 'blob') {
      const [owner, repo, , branch, ...rest] = parts;
      return [`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`];
    }
    // GitHub repo or directory URL: try SKILL.md at HEAD, main, master
    if (parts.length === 2) {
      const [owner, repo] = parts;
      const cleanRepo = repo.replace(/\.git$/i, '');
      return [
        `https://raw.githubusercontent.com/${owner}/${cleanRepo}/HEAD/SKILL.md`,
        `https://raw.githubusercontent.com/${owner}/${cleanRepo}/main/SKILL.md`,
        `https://raw.githubusercontent.com/${owner}/${cleanRepo}/master/SKILL.md`
      ];
    }
    if (parts.length >= 4 && parts[2] === 'tree') {
      const [owner, repo, , branch, ...rest] = parts;
      const suffix = rest.length ? `${rest.join('/')}/SKILL.md` : 'SKILL.md';
      return [`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${suffix}`];
    }
  }

  return [parsed.toString()];
};

const fetchSkillText = async (url) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/plain, text/markdown;q=0.9, */*;q=0.1', 'User-Agent': 'portfolio-web-skill-importer' }
    });
    if (!response.ok) return { ok: false, status: response.status };
    const text = await response.text();
    if (!text.trim()) return { ok: false, status: 404 };
    if (Buffer.byteLength(text, 'utf8') > MAX_SKILL_BYTES) {
      throw new Error('SKILL.md exceeds the 200 KB limit.');
    }
    return { ok: true, text, resolvedUrl: url };
  } finally {
    clearTimeout(timeout);
  }
};

export default async function handler(req, res) {
  if (!(await requireIssueboardAdminApi(req, res))) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: { message: 'Enter a valid https:// GitHub or SKILL.md URL.' } });
  }

  let candidates;
  try {
    candidates = toCandidateRawUrls(parsed.data.url);
  } catch (err) {
    return res.status(400).json({ ok: false, error: { message: err.message } });
  }

  let found = null;
  try {
    for (const candidate of candidates) {
      const result = await fetchSkillText(candidate);
      if (result.ok) {
        found = result;
        break;
      }
    }
  } catch (err) {
    return res.status(422).json({ ok: false, error: { message: err.message || 'Could not fetch skill.' } });
  }

  if (!found) {
    return res.status(404).json({
      ok: false,
      error: { message: 'No SKILL.md found at that URL. Paste a direct GitHub blob or raw .md link.' }
    });
  }

  const normalized = found.text.replace(/\r\n/g, '\n');
  const sha256 = crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
  const fallbackSlug = parsed.data.url.split('/').filter(Boolean).pop()?.replace(/\.md$/i, '') || 'skill';
  const meta = parseSkillMarkdown(normalized, fallbackSlug);

  return res.status(200).json({
    ok: true,
    skill: {
      slug: meta.slug,
      name: meta.name,
      description: meta.description,
      version: meta.version,
      license: meta.license,
      sourceUrl: parsed.data.url,
      resolvedUrl: found.resolvedUrl,
      prompt: meta.body,
      raw: normalized,
      hash: sha256.slice(0, 12),
      sha256,
      installedAt: new Date().toISOString(),
      enabled: true
    }
  });
}
