import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { chatComplete } from '@utils/aiProviders';
import { PROVIDER_KINDS } from '@utils/admin/aiConfigStore';
import { readUrl } from '@utils/books/webReader';

const requestSchema = z.object({
  url: z.string().trim().url().max(1000),
  provider: z.string().max(40).optional(),
  apiKey: z.string().max(500).optional(),
  baseUrl: z.string().max(500).optional(),
  model: z.string().max(200).optional()
});

const ENV_KEYS = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  groq: 'GROQ_API_KEY',
  mistral: 'MISTRAL_API_KEY'
};

const parseJsonLoose = (raw) => {
  const cleaned = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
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
    return res.status(400).json({ ok: false, error: { message: 'Enter a valid https:// book link.' } });
  }

  const { url, provider, baseUrl, model } = parsed.data;
  if (!/^https:\/\//i.test(url)) {
    return res.status(400).json({ ok: false, error: { message: 'Only https:// links are supported.' } });
  }

  let page;
  try {
    page = await readUrl(url);
  } catch (error) {
    return res.status(422).json({
      ok: false,
      error: { message: error?.message || 'Could not read that book link.' }
    });
  }

  const pageText = String(page?.text || '').slice(0, 14000);
  const resolvedProvider = provider && provider !== 'builtin' ? provider : '';
  const apiKey =
    parsed.data.apiKey?.trim() ||
    (resolvedProvider && ENV_KEYS[resolvedProvider] && process.env[ENV_KEYS[resolvedProvider]]?.trim()) ||
    '';
  const isLocal = Boolean(resolvedProvider && PROVIDER_KINDS[resolvedProvider]?.local);

  if (resolvedProvider && (apiKey || isLocal)) {
    try {
      const raw = await chatComplete(resolvedProvider, {
        apiKey,
        baseUrl,
        model,
        temperature: 0.1,
        maxOutputTokens: 1200,
        systemPrompt:
          'Extract book metadata from the provided webpage text. Return ONLY a JSON object with any fields found: ' +
          '{"title":"","author":"","isbn":"","publisher":"","publishedYear":null,"totalPages":null,"genre":"","language":"","description":"","coverUrl":""}. ' +
          'Leave unknown fields empty or null. Do not invent facts.',
        userText: `Source URL: ${url}\nPage title: ${page?.title || ''}\n\n${pageText}`
      });
      const book = parseJsonLoose(raw);
      return res.status(200).json({
        ok: true,
        source: new URL(url).hostname,
        book: {
          ...book,
          title: book.title || page?.title || ''
        }
      });
    } catch (error) {
      return res.status(502).json({
        ok: false,
        error: { message: error?.message || 'Could not extract metadata from link.' }
      });
    }
  }

  return res.status(200).json({
    ok: true,
    source: new URL(url).hostname,
    warning: 'No AI provider configured — imported basic page title & description only.',
    book: {
      title: String(page?.title || '').trim(),
      description: pageText.slice(0, 600)
    }
  });
}
