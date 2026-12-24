import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileBacklogFilter, isClauseActive, toggleFilterClause } from '../utils/issueboard/backlogFilter.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const sprints = [
  { id: 's-active', name: 'Sprint 26-1', state: 'active' },
  { id: 's-planned', name: 'Sprint 26-2', state: 'planned' }
];
const sprintMap = new Map(sprints.map((s) => [s.id, s]));

const sample = [
  {
    id: '1',
    key: 'PORT-1',
    type: 'story',
    title: 'Add dark mode toggle',
    description: 'Support theme switcher',
    priority: 'high',
    workState: 'normal',
    status: { name: 'To do', category: 'todo' },
    assignee: 'Sukhdeep Singh',
    category: { name: 'UI' },
    storyPoints: 5,
    sprintId: 's-active',
    archivedAt: null,
    labels: [{ name: 'frontend' }]
  },
  {
    id: '2',
    key: 'PORT-2',
    type: 'bug',
    title: 'Fix crash on empty list',
    description: 'Crash when null array',
    priority: 'highest',
    workState: 'normal',
    status: { name: 'Done', category: 'done' },
    assignee: null,
    category: null,
    storyPoints: 3,
    sprintId: null,
    archivedAt: null,
    labels: []
  },
  {
    id: '3',
    key: 'PORT-3',
    type: 'task',
    title: 'Legacy migration cleanup',
    description: 'Old script',
    priority: 'low',
    workState: 'normal',
    status: { name: 'Done', category: 'done' },
    assignee: null,
    category: null,
    storyPoints: 2,
    sprintId: null,
    archivedAt: '2026-12-01T00:00:00Z',
    labels: []
  }
];

const run = (expr) => {
  const compiled = compileBacklogFilter(expr);
  assert.equal(compiled.ok, true, compiled.error);
  return sample.filter((item) => compiled.predicate(item, sprintMap)).map((i) => i.key);
};

test('compileBacklogFilter supports empty and plain-text fallback', () => {
  assert.deepEqual(run(''), ['PORT-1', 'PORT-2', 'PORT-3']);
  assert.deepEqual(run('dark mode'), ['PORT-1']);
  assert.deepEqual(run('PORT-3'), ['PORT-3']);
});

test('compileBacklogFilter supports bare flags and boolean logic', () => {
  assert.deepEqual(run('archived'), ['PORT-3']);
  assert.deepEqual(run('!archived'), ['PORT-1', 'PORT-2']);
  assert.deepEqual(run('done'), ['PORT-2', 'PORT-3']);
  assert.deepEqual(run('!done && !archived'), ['PORT-1']);
  assert.deepEqual(run('sprint'), ['PORT-1']);
  assert.deepEqual(run('!sprint && !archived'), ['PORT-2']);
  assert.deepEqual(run('backlog'), ['PORT-2']);
  assert.deepEqual(run('unassigned && !archived'), ['PORT-2']);
  assert.deepEqual(run('(type == bug || priority == high) && !archived'), ['PORT-1', 'PORT-2']);
});

test('compileBacklogFilter supports field comparisons, quotes, and numeric operators', () => {
  assert.deepEqual(run('assignee == "Sukhdeep Singh"'), ['PORT-1']);
  assert.deepEqual(run('sprint == active'), ['PORT-1']);
  assert.deepEqual(run('sprint ~ "26-1"'), ['PORT-1']);
  assert.deepEqual(run('sprint == none && !archived'), ['PORT-2']);
  assert.deepEqual(run('title contains "crash"'), ['PORT-2']);
  assert.deepEqual(run('points >= 3'), ['PORT-1', 'PORT-2']);
  assert.deepEqual(run('points < 3'), ['PORT-3']);
  assert.deepEqual(run('label == frontend'), ['PORT-1']);
});

test('compileBacklogFilter returns validation errors for malformed expressions', () => {
  assert.equal(compileBacklogFilter('unknownfield == foo').ok, false);
  assert.equal(compileBacklogFilter('(type == bug').ok, false);
  assert.equal(compileBacklogFilter('title == "unterminated').ok, false);
  assert.equal(compileBacklogFilter('type ==').ok, false);
  assert.equal(compileBacklogFilter('type == bug foo').ok, false);
});

test('toggleFilterClause and isClauseActive cleanly manage quick filter chips', () => {
  assert.equal(toggleFilterClause('', '!archived'), '!archived');
  assert.equal(toggleFilterClause('!archived', '!done'), '!archived && !done');
  assert.equal(isClauseActive('!archived && !done', '!done'), true);
  assert.equal(toggleFilterClause('!archived && !done', '!done'), '!archived');
  assert.equal(toggleFilterClause('!archived', '!archived'), '');
});

test('API, data hook, and workspace wire includeArchived and backlog filter help', () => {
  const api = read('pages/api/issueboard/issues/index.js');
  assert.match(api, /includeArchived/);

  const hook = read('utils/issueboard/useIssueboardData.js');
  assert.match(hook, /includeArchived=true/);

  const workspace = read('components/issueboard/IssueboardWorkspace.jsx');
  assert.match(workspace, /compileBacklogFilter/);
  assert.match(workspace, /FILTER_EXAMPLES/);
  assert.match(workspace, /Filter syntax help/);
});
