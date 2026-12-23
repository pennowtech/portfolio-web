import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applySkillsToPrompt,
  buildSkillDirectives,
  computeSkillHash,
  normalizeSkillSlug,
  parseSkillMarkdown,
  resolveHashSkills
} from '../utils/admin/aiSkillsStore.js';

const SAMPLE_SKILLS = [
  {
    id: 'skill-humanizer',
    slug: 'humanizer',
    name: 'Humanizer',
    version: '3.1.0',
    prompt: 'Rewrite prose so it reads naturally.',
    hash: 'a1b2c3d4e5f6',
    enabled: true
  },
  {
    id: 'skill-diagram',
    slug: 'diagram-design',
    name: 'Diagram Design',
    version: '2.6',
    prompt: 'Create editorial inline SVG diagrams.',
    hash: '112233445566',
    enabled: true
  }
];

test('parseSkillMarkdown extracts frontmatter and body', () => {
  const md = `---
name: diagram-design
description: |
  Create branded diagrams.
license: MIT
metadata:
  version: "2.6"
---

# Diagram Design

Body content here.`;
  const parsed = parseSkillMarkdown(md, 'fallback');
  assert.equal(parsed.slug, 'diagram-design');
  assert.equal(parsed.name, 'diagram-design');
  assert.equal(parsed.version, '2.6');
  assert.equal(parsed.license, 'MIT');
  assert.equal(parsed.description, 'Create branded diagrams.');
  assert.ok(parsed.body.startsWith('# Diagram Design'));
});

test('computeSkillHash returns deterministic 8-char hex', () => {
  const a = computeSkillHash('humanizer\nWrite naturally');
  const b = computeSkillHash('humanizer\nWrite naturally');
  const c = computeSkillHash('diagram-design\nDraw SVG');
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('normalizeSkillSlug cleans hash prefixes and punctuation', () => {
  assert.equal(normalizeSkillSlug('#Diagram Design!'), 'diagram-design');
  assert.equal(normalizeSkillSlug('  Humanizer  '), 'humanizer');
});

test('resolveHashSkills matches enabled #slug tokens', () => {
  const matched = resolveHashSkills('Please rewrite #humanizer and add #diagram-design', SAMPLE_SKILLS);
  assert.deepEqual(
    matched.map((s) => s.slug),
    ['humanizer', 'diagram-design']
  );
});

test('applySkillsToPrompt injects full skill instructions with version and hash', () => {
  const { text, applied } = applySkillsToPrompt('Draw this #diagram-design', SAMPLE_SKILLS);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].slug, 'diagram-design');
  assert.ok(text.includes('=== Installed Skill #diagram-design v2.6 (hash: 112233445566) ==='));
  assert.ok(text.includes('Create editorial inline SVG diagrams.'));
  assert.ok(text.endsWith('User request:\nDraw this #diagram-design'));
});

test('buildSkillDirectives returns skill instructions separately and leaves the message alone', () => {
  const { directives, applied } = buildSkillDirectives('#humanizer tidy this', SAMPLE_SKILLS);
  assert.equal(applied.length, 1);
  assert.ok(directives.startsWith('=== Installed Skill #humanizer v3.1.0 (hash: a1b2c3d4e5f6) ==='));
  assert.ok(directives.includes('Rewrite prose so it reads naturally.'));
  assert.ok(!directives.includes('tidy this'));
  assert.deepEqual(buildSkillDirectives('no skills here', SAMPLE_SKILLS), { directives: '', applied: [] });
});
