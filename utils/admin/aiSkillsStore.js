// Client-side registry of reusable AI chat skills & plugins, referenced with `#slug`.
// Each skill carries a deterministic content hash (FNV-1a 32-bit hex) so custom
// skills and plugin revisions can be identified and verified cleanly.

const STORAGE_KEY = 'sb_ai_skills_v1';

export const computeSkillHash = (text) => {
  const input = String(text || '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const normalizeSkillSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

const rawBuiltIns = [
  {
    id: 'builtin-humanizer',
    slug: 'humanizer',
    name: 'Humanizer',
    description: 'Rewrite prose so it sounds natural, direct, and free of AI clichés.',
    prompt:
      'Write in clear, natural human prose. Avoid filler openers, forced triads, exaggerated claims, em-dash spam, and stock AI phrasing.',
    builtIn: true,
    enabled: true
  },
  {
    id: 'builtin-diagram-design',
    slug: 'diagram-design',
    name: 'Diagram Design',
    description: 'Include clean Mermaid flowcharts, sequence, or ER diagrams.',
    prompt:
      'Visualize relationships and workflows using concise, valid Mermaid diagrams (flowchart, sequenceDiagram, stateDiagram-v2, or erDiagram). Quote labels containing parentheses.',
    builtIn: true,
    enabled: true
  },
  {
    id: 'builtin-concise-summary',
    slug: 'summary',
    name: 'Concise Summary',
    description: 'Distill content into crisp takeaways and action items.',
    prompt: 'Summarize concisely with key takeaways first, followed by concrete next actions in short bullet points.',
    builtIn: true,
    enabled: true
  },
  {
    id: 'builtin-checklist-builder',
    slug: 'checklist',
    name: 'Checklist Builder',
    description: 'Turn requirements into actionable, verifiable checkboxes.',
    prompt:
      'Break the request into a clear, ordered checklist of concrete, independently verifiable steps using markdown checkboxes.',
    builtIn: true,
    enabled: true
  },
  {
    id: 'builtin-code-review',
    slug: 'review',
    name: 'Code Review',
    description: 'Audit for bugs, security risks, and missing edge cases.',
    prompt:
      'Review rigorously for correctness bugs, security issues, edge cases, and maintainability. Prioritize findings by impact and keep suggestions minimal.',
    builtIn: true,
    enabled: true
  }
];

export const BUILT_IN_SKILLS = rawBuiltIns.map((skill) => ({
  ...skill,
  hash: computeSkillHash(`${skill.slug}\n${skill.prompt}`)
}));

const readStoredState = () => {
  if (typeof window === 'undefined') return { custom: [], disabledIds: [] };
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
      disabledIds: Array.isArray(parsed.disabledIds) ? parsed.disabledIds : []
    };
  } catch {
    return { custom: [], disabledIds: [] };
  }
};

const writeStoredState = (state) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota / privacy mode errors
  }
};

export const loadAiSkills = () => {
  const { custom, disabledIds } = readStoredState();
  const disabledSet = new Set(disabledIds);
  const builtIns = BUILT_IN_SKILLS.map((s) => ({ ...s, enabled: !disabledSet.has(s.id) }));
  const customSkills = custom.map((s) => ({
    ...s,
    builtIn: false,
    enabled: !disabledSet.has(s.id),
    hash: computeSkillHash(`${s.slug}\n${s.prompt}`)
  }));
  return [...builtIns, ...customSkills];
};

export const saveCustomAiSkill = ({ name, slug, description, prompt }) => {
  const cleanName = String(name || '').trim();
  const cleanSlug = normalizeSkillSlug(slug || cleanName);
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanName || !cleanSlug || !cleanPrompt) {
    throw new Error('Name, #slug, and instructions are required.');
  }
  const state = readStoredState();
  if (BUILT_IN_SKILLS.some((s) => s.slug === cleanSlug)) {
    throw new Error(`#${cleanSlug} is reserved by a built-in skill.`);
  }
  const existingIndex = state.custom.findIndex((s) => s.slug === cleanSlug);
  const entry = {
    id: existingIndex >= 0 ? state.custom[existingIndex].id : `custom-${cleanSlug}-${Date.now()}`,
    slug: cleanSlug,
    name: cleanName.slice(0, 60),
    description: String(description || '')
      .trim()
      .slice(0, 140),
    prompt: cleanPrompt.slice(0, 2000),
    builtIn: false,
    hash: computeSkillHash(`${cleanSlug}\n${cleanPrompt}`)
  };
  if (existingIndex >= 0) state.custom[existingIndex] = entry;
  else state.custom.push(entry);
  writeStoredState(state);
  return loadAiSkills();
};

export const deleteCustomAiSkill = (id) => {
  const state = readStoredState();
  state.custom = state.custom.filter((s) => s.id !== id);
  state.disabledIds = state.disabledIds.filter((entry) => entry !== id);
  writeStoredState(state);
  return loadAiSkills();
};

export const toggleAiSkillEnabled = (id, enabled) => {
  const state = readStoredState();
  const disabledSet = new Set(state.disabledIds);
  if (enabled) disabledSet.delete(id);
  else disabledSet.add(id);
  state.disabledIds = Array.from(disabledSet);
  writeStoredState(state);
  return loadAiSkills();
};

/** Returns all enabled skills referenced via `#slug` in the given message text. */
export const resolveHashSkills = (text, skills = loadAiSkills()) => {
  const matches = new Set();
  const regex = /(?:^|\s)#([a-z0-9][a-z0-9-]{0,31})\b/gi;
  let match;
  while ((match = regex.exec(String(text || '')))) {
    matches.add(match[1].toLowerCase());
  }
  if (!matches.size) return [];
  return skills.filter((s) => s.enabled && matches.has(s.slug.toLowerCase()));
};

/** Injects active `#skill` directives into the prompt sent to the model. */
export const applySkillsToPrompt = (text, skills = loadAiSkills()) => {
  const active = resolveHashSkills(text, skills);
  if (!active.length) return { text, applied: [] };
  const header = active.map((s) => `[Skill #${s.slug} (${s.hash})]: ${s.prompt}`).join('\n');
  return { text: `${header}\n\n${text}`, applied: active };
};
