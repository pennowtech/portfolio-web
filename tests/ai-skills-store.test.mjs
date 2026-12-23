import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applySkillsToPrompt,
  BUILT_IN_SKILLS,
  computeSkillHash,
  normalizeSkillSlug,
  resolveHashSkills
} from '../utils/admin/aiSkillsStore.js';

test('computeSkillHash returns deterministic 8-char hex', () => {
  const a = computeSkillHash('humanizer\nWrite naturally');
  const b = computeSkillHash('humanizer\nWrite naturally');
  const c = computeSkillHash('diagram-design\nDraw Mermaid');
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('normalizeSkillSlug cleans hash prefixes and punctuation', () => {
  assert.equal(normalizeSkillSlug('#Diagram Design!'), 'diagram-design');
  assert.equal(normalizeSkillSlug('  Humanizer  '), 'humanizer');
});

test('resolveHashSkills matches enabled #slug tokens', () => {
  const matched = resolveHashSkills('Please rewrite #humanizer and add #diagram-design', BUILT_IN_SKILLS);
  assert.deepEqual(
    matched.map((s) => s.slug),
    ['humanizer', 'diagram-design']
  );
});

test('applySkillsToPrompt prepends skill directives with hashes', () => {
  const { text, applied } = applySkillsToPrompt('Review this #checklist', BUILT_IN_SKILLS);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].slug, 'checklist');
  assert.ok(text.includes(`[Skill #checklist (${applied[0].hash})]:`));
  assert.ok(text.endsWith('Review this #checklist'));
});
