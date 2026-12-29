import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ISSUE_TYPE_VALUES, updateIssueSchema } from '../utils/issueboard/validation.js';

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

test('updateIssueSchema accepts every issue type and keeps issueType optional', () => {
  assert.equal(updateIssueSchema.safeParse(base).success, true);
  for (const issueType of ISSUE_TYPE_VALUES) {
    const parsed = updateIssueSchema.safeParse({ ...base, issueType });
    assert.equal(parsed.success, true, issueType);
    assert.equal(parsed.data.issueType, issueType);
  }
});

test('updateIssueSchema rejects unknown issue types', () => {
  assert.equal(updateIssueSchema.safeParse({ ...base, issueType: 'chore' }).success, false);
});

test('the assistant update_issue tool exposes issueType and passes it to the service', () => {
  const source = read('utils/issueboard/issueAiTools.js');
  const start = source.indexOf("name: 'update_issue'");
  // The whole tool definition, up to the next tool.
  const tool = source.slice(start, source.indexOf('    name: ', start + 20));
  assert.match(tool, /issueType: \{ type: 'string', enum: ISSUE_TYPE_VALUES/);
  assert.match(tool, /args\.issueType != null \? \{ issueType: args\.issueType \}/);
});

test('the type change keeps the issue row, so its key and links survive', () => {
  const sql = read('supabase/migrations/20261226140000_issueboard_set_issue_type.sql');
  assert.match(sql, /update public\.issueboard_issues\s+set issue_type = issue_type_input/);
  assert.doesNotMatch(sql, /insert into public\.issueboard_issues/);
  assert.match(sql, /'issue\.type_changed'/);
});
