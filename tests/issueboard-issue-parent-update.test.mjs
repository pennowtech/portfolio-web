import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { updateIssueSchema } from '../utils/issueboard/validation.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const base = {
  title: 'Fix the thing',
  description: '',
  priority: 'medium',
  assignee: null,
  statusId: '6bd21b51-a5e8-47e3-ae22-e9074715f11a',
  expectedUpdatedAt: '2026-12-26T10:00:00+00:00'
};

test('parentIssueId is optional: omitted keeps the parent, null unlinks, a uuid links', () => {
  assert.equal(updateIssueSchema.parse(base).parentIssueId, undefined);
  assert.equal(updateIssueSchema.parse({ ...base, parentIssueId: null }).parentIssueId, null);
  const id = 'fc420a38-099a-41b8-b7ed-3e7ae9910a9c';
  assert.equal(updateIssueSchema.parse({ ...base, parentIssueId: id }).parentIssueId, id);
  assert.equal(updateIssueSchema.safeParse({ ...base, parentIssueId: 'PORT-75' }).success, false);
});

test('the assistant update_issue tool resolves parentIssueKey and can unlink', () => {
  const source = read('utils/issueboard/issueAiTools.js');
  const start = source.indexOf("name: 'update_issue'");
  // The whole tool definition, up to the next tool.
  const tool = source.slice(start, source.indexOf('    name: ', start + 20));
  assert.match(tool, /parentIssueKey: \{/);
  assert.match(tool, /raw\.toLowerCase\(\) === 'none'\) parentIssueId = null/);
  assert.match(tool, /parentIssueId !== undefined \? \{ parentIssueId \}/);
});

test('set-parent guards against loops, epics under issues and deep nesting', () => {
  const sql = read('supabase/migrations/20261226150000_issueboard_set_issue_parent.sql');
  assert.match(sql, /cannot be its own parent/);
  assert.match(sql, /already below this one/);
  assert.match(sql, /an epic cannot sit under another issue/);
  assert.match(sql, /parent_level \+ 1 \+ subtree_height > 3/);
  assert.match(sql, /'issue\.parent_changed'/);
});
