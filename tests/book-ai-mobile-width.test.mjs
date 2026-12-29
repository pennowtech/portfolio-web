import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('components/admin/books/ai/BookAiPanel.jsx', 'utf8');

test('floating AI chat drawer is constrained to 80vw on mobile viewports', () => {
  assert.match(source, /w-\[80vw\]\s+sm:w-full\s+max-w-\[440px\]/);
});

test('mobile drawer exposes a tap-to-dismiss backdrop showing underlying context', () => {
  assert.match(source, /onClick=\{closePanel\}[\s\S]{0,120}bg-black\/25[\s\S]{0,80}sm:hidden/);
});
