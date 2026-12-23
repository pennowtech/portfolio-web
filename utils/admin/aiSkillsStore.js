// Client-side registry of user-installed AI chat skills & plugins, referenced with `#slug`.
// No stub/placeholder skills are pre-installed: users install real SKILL.md files from
// GitHub URLs, direct .md links, local file uploads, or custom instructions.

const STORAGE_KEY = 'sb_ai_skills_v2';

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
    .slice(0, 40);

/** Parses YAML frontmatter from a SKILL.md file without external dependencies. */
export const parseSkillMarkdown = (rawText, fallbackSlug = 'skill') => {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  let meta = {};
  let body = text.trim();

  const fmMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (fmMatch) {
    const frontmatter = fmMatch[1];
    body = fmMatch[2].trim();
    const lines = frontmatter.split('\n');
    let currentKey = '';
    for (const line of lines) {
      const kv = /^([a-zA-Z0-9_-]+):\s*(.*)$/.exec(line);
      if (kv && !line.startsWith(' ')) {
        currentKey = kv[1].toLowerCase();
        const val = kv[2].trim();
        if (val && val !== '|' && val !== '>') {
          meta[currentKey] = val.replace(/^["']|["']$/g, '');
        } else {
          meta[currentKey] = '';
        }
      } else if (currentKey && line.startsWith('  ')) {
        const trimmed = line.trim();
        const nested = /^version:\s*(.+)$/i.exec(trimmed);
        if (currentKey === 'metadata' && nested) {
          meta.version = nested[1].trim().replace(/^["']|["']$/g, '');
        } else if (currentKey === 'description' && trimmed) {
          meta.description = meta.description ? `${meta.description} ${trimmed}` : trimmed;
        }
      }
    }
  }

  const slug = normalizeSkillSlug(meta.name || fallbackSlug) || 'skill';
  const name = meta.name || slug;
  const description = String(meta.description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);

  return {
    slug,
    name: String(name).slice(0, 80),
    description,
    version: meta.version ? String(meta.version).slice(0, 40) : '',
    license: meta.license ? String(meta.license).slice(0, 40) : '',
    body
  };
};

const readStoredSkills = () => {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeStoredSkills = (list) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota / privacy mode errors
  }
};

export const loadAiSkills = () =>
  readStoredSkills().map((skill) => ({
    ...skill,
    enabled: skill.enabled !== false,
    hash: skill.hash || computeSkillHash(`${skill.slug}\n${skill.prompt}`)
  }));

export const installAiSkill = (skillInput) => {
  const cleanSlug = normalizeSkillSlug(skillInput?.slug || skillInput?.name);
  const cleanPrompt = String(skillInput?.prompt || skillInput?.raw || '').trim();
  if (!cleanSlug || !cleanPrompt) {
    throw new Error('A valid #slug and skill instructions are required.');
  }
  const current = readStoredSkills();
  const existingIndex = current.findIndex((s) => s.slug === cleanSlug);
  const entry = {
    id: existingIndex >= 0 ? current[existingIndex].id : `skill-${cleanSlug}-${Date.now()}`,
    slug: cleanSlug,
    name: String(skillInput?.name || cleanSlug)
      .trim()
      .slice(0, 80),
    description: String(skillInput?.description || '')
      .trim()
      .slice(0, 220),
    version: String(skillInput?.version || '')
      .trim()
      .slice(0, 40),
    license: String(skillInput?.license || '')
      .trim()
      .slice(0, 40),
    sourceUrl: String(skillInput?.sourceUrl || '').trim(),
    resolvedUrl: String(skillInput?.resolvedUrl || '').trim(),
    prompt: cleanPrompt,
    hash: skillInput?.hash || computeSkillHash(`${cleanSlug}\n${cleanPrompt}`),
    sha256: skillInput?.sha256 || '',
    installedAt: skillInput?.installedAt || new Date().toISOString(),
    enabled: skillInput?.enabled !== false
  };
  if (existingIndex >= 0) current[existingIndex] = entry;
  else current.push(entry);
  writeStoredSkills(current);
  return loadAiSkills();
};

export const uninstallAiSkill = (id) => {
  const next = readStoredSkills().filter((s) => s.id !== id);
  writeStoredSkills(next);
  return loadAiSkills();
};

export const toggleAiSkillEnabled = (id, enabled) => {
  const next = readStoredSkills().map((s) => (s.id === id ? { ...s, enabled: Boolean(enabled) } : s));
  writeStoredSkills(next);
  return loadAiSkills();
};

/** Returns all enabled skills referenced via `#slug` in the given message text. */
export const resolveHashSkills = (text, skills = loadAiSkills()) => {
  const matches = new Set();
  const regex = /(?:^|\s)#([a-z0-9][a-z0-9-]{0,39})\b/gi;
  let match;
  while ((match = regex.exec(String(text || '')))) {
    matches.add(match[1].toLowerCase());
  }
  if (!matches.size) return [];
  return skills.filter((s) => s.enabled !== false && matches.has(s.slug.toLowerCase()));
};

/** Formats active `#skill` directives for background injection into systemPrompt. */
export const buildSkillDirectives = (text, skills = loadAiSkills()) => {
  const active = resolveHashSkills(text, skills);
  if (!active.length) return { directives: '', applied: [] };
  const directives = active
    .map(
      (s) =>
        `=== Installed Skill #${s.slug}${s.version ? ` v${s.version}` : ''} (hash: ${s.hash}) ===\n${s.prompt}\n=== End Skill #${s.slug} ===`
    )
    .join('\n\n');
  return { directives, applied: active };
};

/** Injects active `#skill` full instructions into the prompt sent to the model. */
export const applySkillsToPrompt = (text, skills = loadAiSkills()) => {
  const { directives, applied } = buildSkillDirectives(text, skills);
  if (!applied.length) return { text, applied: [] };
  return { text: `${directives}\n\nUser request:\n${text}`, applied };
};
