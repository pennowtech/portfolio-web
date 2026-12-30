// Language help for the reader, using the AI provider the user selected in
// AI Configure (never a different one):
//   mode 'translate' -> translation of the selected text only
//   mode 'word'      -> meaning that fits the context, 2-3 other meanings, synonyms
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { AiProviderError, chatComplete } from '@utils/aiProviders';
import { PROVIDER_KINDS } from '@utils/admin/aiConfigStore';

const requestSchema = z.object({
  mode: z.enum(['translate', 'word']),
  text: z.string().trim().min(1).max(4000),
  context: z.string().max(2000).optional().default(''),
  targetLanguage: z.string().trim().min(2).max(60),
  provider: z.string().trim().min(1).max(40),
  apiKey: z.string().max(500).optional(),
  baseUrl: z.string().max(500).optional(),
  model: z.string().max(200).optional()
});

const ENV_KEYS = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  groq: 'GROQ_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  'google-translate': 'GOOGLE_TRANSLATE_API_KEY'
};

const LANGUAGE_CODES = {
  english: 'en',
  german: 'de',
  french: 'fr',
  spanish: 'es',
  italian: 'it',
  portuguese: 'pt',
  dutch: 'nl',
  hindi: 'hi',
  punjabi: 'pa',
  urdu: 'ur',
  japanese: 'ja',
  'chinese (simplified)': 'zh-CN',
  korean: 'ko',
  russian: 'ru',
  arabic: 'ar',
  turkish: 'tr',
  polish: 'pl'
};

const translateWithGoogle = async ({ text, targetLanguage, apiKey }) => {
  const target = LANGUAGE_CODES[String(targetLanguage || '').toLowerCase()] || 'en';
  const response = await fetch(
    `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, target, format: 'text' })
    }
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AiProviderError(payload?.error?.message || `Google Translate failed (HTTP ${response.status}).`);
  }
  const entry = payload?.data?.translations?.[0];
  const translation = str(entry?.translatedText, 20000);
  if (!translation) throw new AiProviderError('Google Translate returned an empty translation.');
  return {
    provider: 'google-translate',
    model: 'Google Translate v2',
    targetLanguage,
    sourceLanguage: str(entry?.detectedSourceLanguage, 20),
    translation
  };
};
// Any PROVIDER_KINDS entry marked `local` (Ollama/Unsloth/Magnitude/Claude
// Code) never has a key, so it must never be blocked for having none --
// a hardcoded two-kind list here is what kept Claude Code's own requests
// 400-ing with "Configure an active AI provider" (it was simply missing
// from the list, despite being configured and ready).
const isKeylessLocal = (provider) => Boolean(PROVIDER_KINDS[provider]?.local);

const stripThinking = (text) =>
  String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();

const parseJson = (text) => {
  const cleaned = stripThinking(text);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
};

const str = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const list = (value, max) =>
  Array.isArray(value)
    ? value
        .map((v) => (typeof v === 'string' ? v.trim() : v))
        .filter(Boolean)
        .slice(0, max)
    : [];

const translatePrompt = (target) => ({
  systemPrompt:
    `You are a professional literary translator. Translate the user's text into ${target}. ` +
    'Keep the meaning, tone and register; keep technical terms and code unchanged. ' +
    'Respond with ONLY valid JSON (no markdown): {"sourceLanguage": "<language of the original>", "translation": "<translation>"}.',
  temperature: 0.2
});

const wordPrompt = (target) => ({
  systemPrompt:
    'You are a bilingual lexicographer helping a language learner read a book. ' +
    `The learner's target language is ${target}. Given a word (or short phrase) and the sentence it appears in, ` +
    'respond with ONLY valid JSON (no markdown). All keys are required. Shape:\n' +
    '{\n' +
    `  "contextTranslation": "<REQUIRED: the word translated into ${target} exactly as it is used in this sentence - a word or short phrase written in ${target}, not an explanation>",\n` +
    '  "word": "<as selected>",\n' +
    '  "lemma": "<dictionary form>",\n' +
    '  "partOfSpeech": "<noun/verb/adjective/...>",\n' +
    '  "pronunciation": "<IPA, if known>",\n' +
    '  "sourceLanguage": "<language of the word>",\n' +
    `  "contextMeaning": "<the meaning that fits THIS sentence, explained simply in the word's own language>",\n` +
    `  "otherMeanings": [{"meaning": "<another common meaning, in the word's language>", "translation": "<that meaning as a ${target} word/phrase>"}],\n` +
    '  "synonyms": ["<3-6 synonyms that fit this context, in the word\'s language>"],\n' +
    '  "example": "<a short new example sentence using the word in the context sense>"\n' +
    '}\n' +
    'otherMeanings has 2-3 items and excludes the context meaning. ' +
    'Example for the English word "bank" in "We sat on the bank of the river" with target German: ' +
    '"contextTranslation": "das Ufer", "otherMeanings": [{"meaning": "a financial institution", "translation": "die Bank"}, ...].',
  temperature: 0.2
});

// Models sometimes rename the field; accept the common variants.
const pickContextTranslation = (data) =>
  str(
    data.contextTranslation ||
      data.translationInContext ||
      data.context_translation ||
      data.translation ||
      (typeof data.translations === 'object' && !Array.isArray(data.translations)
        ? Object.values(data.translations)[0]
        : ''),
    300
  );

export const config = { api: { bodyParser: { sizeLimit: '64kb' } } };

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid request.' } });

  const { mode, text, context, targetLanguage, provider, baseUrl, model } = parsed.data;
  if (provider === 'builtin')
    return res.status(400).json({ ok: false, error: { message: 'Select an AI provider in AI Configure first.' } });
  // Only the selected provider: fall back to the server's key for that same provider, never another one.
  const apiKey = parsed.data.apiKey?.trim() || (ENV_KEYS[provider] && process.env[ENV_KEYS[provider]]?.trim()) || '';
  if (!apiKey && !isKeylessLocal(provider))
    return res
      .status(400)
      .json({ ok: false, error: { message: `No API key for ${provider}. Add one in AI Configure.` } });

  if (provider === 'google-translate') {
    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: { message: 'Add a Google Translate API key in Reader AI settings (or set GOOGLE_TRANSLATE_API_KEY).' }
      });
    }
    try {
      const translated = await translateWithGoogle({ text, targetLanguage, apiKey });
      if (mode === 'word') {
        return res.status(200).json({
          ok: true,
          result: {
            provider: translated.provider,
            model: translated.model,
            targetLanguage,
            word: text,
            lemma: '',
            partOfSpeech: '',
            pronunciation: '',
            sourceLanguage: translated.sourceLanguage,
            contextTranslation: translated.translation,
            contextMeaning: '',
            otherMeanings: [],
            synonyms: [],
            example: ''
          }
        });
      }
      return res.status(200).json({ ok: true, result: translated });
    } catch (error) {
      return res.status(502).json({ ok: false, error: { message: error.message || 'Google Translate failed.' } });
    }
  }

  const { systemPrompt, temperature } =
    mode === 'translate' ? translatePrompt(targetLanguage) : wordPrompt(targetLanguage);
  const userText =
    mode === 'translate'
      ? text
      : `Word: ${text}\nSentence/context from the book: ${context.replace(/\s+/g, ' ').trim() || '(none)'}`;

  try {
    const raw = await chatComplete(provider, {
      apiKey,
      baseUrl,
      model,
      systemPrompt,
      userText,
      temperature,
      maxOutputTokens: mode === 'translate' ? Math.min(4000, 400 + text.length * 2) : 900
    });
    let data;
    try {
      data = parseJson(raw);
    } catch {
      const fallbackText = stripThinking(raw);
      if (mode === 'translate' && fallbackText) {
        data = { translation: fallbackText };
      } else if (mode === 'word' && fallbackText) {
        // Reasoning / lightweight models (e.g. DeepSeek Flash) sometimes answer in plain text instead of JSON.
        data = { word: text, contextMeaning: fallbackText };
      } else {
        throw new AiProviderError('The AI response could not be read. Try again or pick another model.');
      }
    }
    const meta = { provider, model: model || 'default', targetLanguage };
    if (mode === 'translate') {
      const translation = str(data.translation, 20000);
      if (!translation) throw new AiProviderError('The AI returned an empty translation.');
      return res
        .status(200)
        .json({ ok: true, result: { ...meta, sourceLanguage: str(data.sourceLanguage, 60), translation } });
    }
    let contextTranslation = pickContextTranslation(data);
    if (!contextTranslation) {
      // Still missing: ask for just that, it's the part a learner needs most.
      const retry = await chatComplete(provider, {
        apiKey,
        baseUrl,
        model,
        systemPrompt: `Translate the given word into ${targetLanguage} exactly as it is used in the given sentence. Reply with ONLY the ${targetLanguage} word or short phrase, nothing else.`,
        userText: `Word: ${text}\nSentence: ${context.replace(/\s+/g, ' ').trim() || text}`,
        temperature: 0,
        maxOutputTokens: 60
      }).catch(() => '');
      contextTranslation = str(String(retry).replace(/^["'`]+|["'`.]+$/g, ''), 300);
    }
    return res.status(200).json({
      ok: true,
      result: {
        ...meta,
        contextTranslation,
        word: str(data.word, 120) || text,
        lemma: str(data.lemma, 120),
        partOfSpeech: str(data.partOfSpeech, 60),
        pronunciation: str(data.pronunciation, 120),
        sourceLanguage: str(data.sourceLanguage, 60),
        contextMeaning: str(data.contextMeaning, 1000),
        otherMeanings: list(data.otherMeanings, 3)
          .map((m) =>
            typeof m === 'string'
              ? { meaning: m, translation: '' }
              : { meaning: str(m.meaning, 500), translation: str(m.translation, 500) }
          )
          .filter((m) => m.meaning),
        synonyms: list(data.synonyms, 8).map((s) => String(s).slice(0, 80)),
        example: str(data.example, 500)
      }
    });
  } catch (error) {
    if (error instanceof AiProviderError) return res.status(502).json({ ok: false, error: { message: error.message } });
    console.error('AI language help failed:', error);
    return res.status(502).json({ ok: false, error: { message: 'The AI request failed.' } });
  }
}
