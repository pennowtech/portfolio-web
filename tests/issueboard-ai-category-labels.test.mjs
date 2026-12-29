import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('utils/issueboard/issueAiTools.js', 'utf8');

test('create_issue exposes category and labels and attaches them on creation', () => {
  const start = source.indexOf("name: 'create_issue'");
  const tool = source.slice(start, source.indexOf("name: 'update_issue'", start));
  assert.match(tool, /category:\s*\{/);
  assert.match(tool, /labels:\s*\{\s*type:\s*'array'/);
  assert.match(tool, /resolveOrCreateCategoryId/);
  assert.match(tool, /attachLabelsByName/);
});

test('update_issue exposes category and labels and persists updates', () => {
  const start = source.indexOf("name: 'update_issue'");
  const tool = source.slice(start, source.indexOf('    name: ', start + 20));
  assert.match(tool, /category:\s*\{/);
  assert.match(tool, /labels:\s*\{\s*type:\s*'array'/);
  assert.match(tool, /resolveOrCreateCategoryId/);
  assert.match(tool, /attachLabelsByName/);
});

test('compactIssue returns category and labels names', () => {
  assert.match(source, /category:\s*issue\.category\?\.name \|\| null/);
  assert.match(source, /labels:\s*Array\.isArray\(issue\.labels\)/);
});
