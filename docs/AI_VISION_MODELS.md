# AI Vision / Image Scanner Evaluation (`PORT-68`)

## Root Causes Found

1. **Uncompressed Base64 Payloads (`413 Payload Too Large`):**
   `BookAiPanel.jsx` previously allowed raw images up to 5 MB and encoded them directly as base64 data URLs (~33% larger). Any smartphone photo over ~3 MB exceeded Vercel's 4.5 MB serverless body limit before reaching the AI provider.
2. **Incomplete Model Capability Checks (`visionSupport.js`):**
   `codexcli` was missing from vision capability checks, OpenAI `o3`/`o4-mini` were reported as `unknown`, and Groq `qwen*vl`/`pixtral` models were marked `no`.
3. **Silent Read Errors:**
   Failed image reads threw out of the attachment loop without telling the user which file failed.

## Fixes Implemented

- Added client-side canvas compression (`compressImageToDataUrl`, max 1600px, JPEG 0.82) in `components/admin/books/ai/BookAiPanel.jsx` so large photos compress to ~180–350 KB while staying crisp for book cover / OCR scanning.
- Raised the input guard from 5 MB to 15 MB (since images are compressed client-side) with per-file error feedback.
- Updated `utils/admin/visionSupport.js` to cover modern vision-capable models across OpenAI, Gemini, Groq, Anthropic, Claude Code CLI, and Codex CLI.

## Model Comparison

| Model / Provider                    | Vision Support                   | Book/OCR Quality                     | Cost / Speed                  | Recommendation                  |
| ----------------------------------- | -------------------------------- | ------------------------------------ | ----------------------------- | ------------------------------- |
| **Google Gemini 2.5 Flash**         | Native multimodal                | Strong OCR & cover recognition       | Very fast, generous free tier | **Primary recommended default** |
| **OpenAI GPT-4o / GPT-4.1**         | Native multimodal                | Excellent on angled/low-light photos | Fast, moderate cost           | Strong fallback / high accuracy |
| **Anthropic Claude Sonnet 4 / 3.5** | Native multimodal                | Strong text extraction & reasoning   | Fast, higher cost             | Great for complex book pages    |
| **Groq Llama 4 Scout / Maverick**   | Multimodal via OpenAI-compat API | Good on clean covers                 | Extremely fast, low cost      | Fast alternative                |
| **Ollama LLaVA / Qwen-VL**          | Local multimodal                 | Good on printed text                 | Free, depends on local GPU    | Offline/private option          |

## Fallback Strategy

1. Use the active configured provider/model when `supportsVision(provider, model)` returns `'yes'` (or `'unknown'` with an inline notice).
2. Warn immediately when a text-only model is active and recommend switching to Gemini 2.5 Flash, GPT-4o / GPT-4.1, or Claude Sonnet 4 / 3.5.
3. Always compress images client-side before sending so no provider or serverless route rejects valid phone photos for size.
