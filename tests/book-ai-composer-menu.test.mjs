import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('components/admin/books/ai/BookAiPanel.jsx', 'utf8');

test('attachment and skill icons are combined into a single "+" menu trigger, not two separate buttons', () => {
  const rowStart = source.indexOf("<div className='flex items-end gap-1'>");
  const row = source.slice(rowStart, source.indexOf('<textarea', rowStart));
  const trigger = row.slice(0, row.indexOf("role='menu'"));
  assert.match(trigger, /aria-haspopup='menu'[\s\S]{0,700}<FiPlus className='size-4' aria-hidden='true' \/>/);
  assert.doesNotMatch(trigger, /<FiHash|<FiPaperclip/);
});

test('the "+" menu offers both attach and skills actions', () => {
  assert.match(source, /Attach files or images\s*<\/button>/);
  assert.match(source, /AI Skills & Plugins\s*<\/button>/);
  assert.match(source, /onClick=\{\(\) => \{\s*setComposerMenuOpen\(false\);\s*fileInputRef\.current\?\.click\(\);\s*\}\}/);
  assert.match(source, /onClick=\{\(\) => \{\s*setComposerMenuOpen\(false\);\s*setSkillsOpen\(true\);\s*\}\}/);
});

test('Escape closes the composer menu like the other popovers', () => {
  assert.match(source, /else if \(composerMenuOpen\) setComposerMenuOpen\(false\);/);
});
