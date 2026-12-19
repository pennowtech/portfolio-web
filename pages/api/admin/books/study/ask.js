import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { chatComplete, AiProviderError } from '@utils/aiProviders';

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

const attachmentSchema = z.object({
  type: z.enum(['pdf', 'epub', 'image', 'note']),
  name: z.string().trim().min(1).max(300),
  text: z.string().max(60000).optional(),
  imageDataUrl: z.string().max(3000000).optional()
});

const requestSchema = z.object({
  question: z.string().trim().min(1).max(5000),
  targetBookTitle: z.string().trim().max(300).optional(),
  attachments: z.array(attachmentSchema).max(6).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string()
      })
    )
    .optional(),
  provider: z.string().optional(),
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  connOpts: z.record(z.any()).optional()
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  if (!requireSameOriginMutation(req, res)) return;

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, message: 'Invalid study question request.' });

  const { question, targetBookTitle, attachments = [], history = [], connOpts } = parsed.data;
  let { provider, apiKey, baseUrl, model } = parsed.data;

  const keylessProvider =
    provider === 'ollama' ||
    provider === 'unsloth' ||
    provider === 'ghcopilot' ||
    provider === 'claudecode' ||
    connOpts?.auth === 'none';
  if (!apiKey?.trim() && !keylessProvider) {
    if (process.env.GEMINI_API_KEY) {
      provider = provider || 'gemini';
      apiKey = process.env.GEMINI_API_KEY;
      model = model || 'gemini-2.0-flash';
    } else if (process.env.OPENAI_API_KEY) {
      provider = provider || 'openai';
      apiKey = process.env.OPENAI_API_KEY;
      model = model || 'gpt-4o';
    } else if (process.env.GROQ_API_KEY) {
      provider = provider || 'groq';
      apiKey = process.env.GROQ_API_KEY;
      model = model || 'llama-3.3-70b-versatile';
    } else if (process.env.ANTHROPIC_API_KEY) {
      provider = provider || 'anthropic';
      apiKey = process.env.ANTHROPIC_API_KEY;
      model = model || 'claude-3-5-sonnet-latest';
    }
  }

  if (!provider || provider === 'builtin' || (!apiKey?.trim() && !keylessProvider)) {
    return res.status(400).json({
      ok: false,
      message: 'Please configure an active AI provider (e.g. Gemini, OpenAI, Groq, or Ollama) in AI Configure first.'
    });
  }

  const textAttachments = attachments
    .filter((a) => a.text && a.text.trim())
    .map((a) => `--- SOURCE [${a.type.toUpperCase()}: ${a.name}] ---\n${a.text.trim()}`)
    .join('\n\n');

  const firstImage = attachments.find((a) => a.type === 'image' && a.imageDataUrl);

  const systemPrompt = `You are a deeply knowledgeable technical study mentor helping the user learn topics from their uploaded PDFs, EPUB chapters, and diagrams, and author their own personal Study Book${
    targetBookTitle ? ` ("${targetBookTitle}")` : ''
  }.

INSTRUCTIONS:
1. Explain concepts clearly, deeply, and practically using clean GitHub-flavored Markdown (headings, bullet points, bold key terms, code or formulas where helpful).
2. Ground your explanation in the attached reference material when provided.
3. Keep explanations structured so they can be saved directly as a clean chapter or section in the user's Study Book (avoid conversational filler).
4. If the user asks to add/save something to their book, produce a clean, self-contained Markdown chapter ready for them to review and save.`;

  const parts = [];
  if (textAttachments) {
    parts.push(`ATTACHED REFERENCE MATERIAL:\n${textAttachments}`);
  }
  if (history.length > 0) {
    const priorDialogue = history
      .slice(-6)
      .map((msg) => `${msg.role === 'user' ? 'User' : 'AI'}: ${msg.content}`)
      .join('\n\n');
    parts.push(`PREVIOUS CONVERSATION:\n${priorDialogue}`);
  }
  parts.push(`CURRENT QUESTION:\n${question}`);

  try {
    const answer = await chatComplete(provider, {
      apiKey: apiKey?.trim() || '',
      baseUrl,
      model,
      systemPrompt,
      userText: parts.join('\n\n'),
      imageDataUrl: firstImage?.imageDataUrl,
      temperature: 0.3,
      maxOutputTokens: 2048,
      connOpts
    });

    return res.status(200).json({
      ok: true,
      answer: answer.trim(),
      provider,
      model: model || 'default'
    });
  } catch (error) {
    if (error instanceof AiProviderError) {
      return res.status(200).json({ ok: false, message: error.message });
    }
    console.error('Study AI error:', error);
    return res.status(502).json({ ok: false, message: error.message || 'Could not reach the AI provider.' });
  }
}
