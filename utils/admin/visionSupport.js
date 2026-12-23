// Heuristic image-support check for the active provider/model, used to warn
// before an attached photo is silently ignored. Providers rename and ship
// vision-capable models often enough that a hardcoded exact list would go
// stale fast, so this only recognizes common naming patterns and otherwise
// says "unknown" rather than confidently guessing wrong.
const CHECKERS = {
  anthropic: (m) =>
    /claude-[12](\.|$)|instant/i.test(m) ? 'no' : /claude|sonnet|opus|haiku/i.test(m) ? 'yes' : 'unknown',
  openai: (m) =>
    /gpt-3\.5|o1-mini|o3-mini/i.test(m)
      ? 'no'
      : /gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|vision|^o1$|^o3$|^o4-mini/i.test(m)
        ? 'yes'
        : 'unknown',
  gemini: (m) => (/gemini/i.test(m) ? 'yes' : 'unknown'),
  groq: (m) => (/vision|llama-4|scout|maverick|qwen.*vl|pixtral/i.test(m) ? 'yes' : 'no'),
  mistral: (m) => (/pixtral/i.test(m) ? 'yes' : 'no'),
  ollama: (m) => (/llava|bakllava|moondream|vision|minicpm-v|vl\b|pixtral/i.test(m) ? 'yes' : 'no'),
  unsloth: (m) => (/llava|vision|pixtral|vl\b/i.test(m) ? 'yes' : 'unknown'),
  magnitude: (m) => (/llava|vision|pixtral|vl\b/i.test(m) ? 'yes' : 'unknown'),
  // GitHub Copilot exposes a mix of underlying models (GPT-4o, Claude,
  // Gemini...) under its own ids -- same heuristic as those providers combined.
  ghcopilot: (m) =>
    /gpt-3\.5|^o1-mini|^o3-mini/i.test(m)
      ? 'no'
      : /gpt-4o|gpt-4\.1|gpt-5|claude-3\.[5-9]|claude-sonnet|claude-opus|gemini/i.test(m)
        ? 'yes'
        : 'unknown',
  // The Claude Code CLI relay writes an attached photo to a temp file and
  // has the model open it with its own Read tool -- supported for every
  // model it offers (sonnet/opus/haiku), unlike the other kinds above.
  claudecode: () => 'yes',
  codexcli: () => 'yes',
  custom: (m) => (/vision|vl\b|pixtral|llava/i.test(m) ? 'yes' : 'unknown')
};

// Returns 'yes' | 'no' | 'unknown'.
export const supportsVision = (kind, model) => {
  const m = String(model || '').trim();
  if (!m) return 'unknown';
  const check = CHECKERS[kind];
  return check ? check(m) : 'unknown';
};

export const VISION_RECOMMENDATION =
  'Gemini 2.5 Flash (Google Gemini), GPT-4o / GPT-4.1 (OpenAI), or Claude Sonnet 4 / 3.5 (Anthropic)';
