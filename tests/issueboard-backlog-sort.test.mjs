import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BACKLOG_SORT_OPTIONS, extractIssueNumber, sortBacklogIssues } from '../utils/issueboard/backlogSort.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const sprintMap = new Map([
  ['s-active', { id: 's-active', name: 'Sprint 26-1', state: 'active' }],
  ['s-planned', { id: 's-planned', name: 'Sprint 26-2', state: 'planned' }]
]);

const items = [
  {
    id: '1',
    key: 'PORT-2',
    issueNumber: 2,
    rank: '000000000002',
    type: 'task',
    title: 'Zebra task',
    priority: 'low',
    category: { name: 'Library' },
    sprintId: 's-planned',
    storyPoints: 2,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    dueAt: '2027-02-01T00:00:00Z',
    archivedAt: null
  },
  {
    id: '2',
    key: 'PORT-10',
    issueNumber: 10,
    rank: '000000000010',
    type: 'epic',
    title: 'Alpha epic',
    priority: 'highest',
    category: null,
    sprintId: null,
    storyPoints: 8,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    dueAt: null,
    archivedAt: null
  },
  {
    id: '3',
    key: 'PORT-7',
    issueNumber: 7,
    rank: '000000000007',
    type: 'bug',
    title: 'Beta bug',
    priority: 'high',
    category: { name: 'Admin' },
    sprintId: 's-active',
    storyPoints: 5,
    createdAt: '2026-12-03T10:00:00Z',
    updatedAt: '2026-12-15T10:00:00Z',
    dueAt: '2027-01-10T00:00:00Z',
    archivedAt: null
  },
  {
    id: '4',
    key: 'PORT-99',
    issueNumber: 99,
    rank: '000000000099',
    type: 'story',
    title: 'Archived story',
    priority: 'highest',
    category: { name: 'Admin' },
    sprintId: null,
    storyPoints: 13,
    createdAt: '2026-12-22T10:00:00Z',
    updatedAt: '2026-12-22T10:00:00Z',
    dueAt: '2026-12-25T00:00:00Z',
    archivedAt: '2026-12-23T00:00:00Z'
  }
];

const keys = (sortBy) => sortBacklogIssues(items, sortBy, sprintMap).map((i) => i.key);

test('extractIssueNumber parses numeric IDs reliably', () => {
  assert.equal(extractIssueNumber({ key: 'PORT-2' }), 2);
  assert.equal(extractIssueNumber({ key: 'PORT-10' }), 10);
  assert.equal(extractIssueNumber({ issueNumber: 42, key: 'PORT-1' }), 42);
});

test('sortBacklogIssues supports key, date, type, priority, category, sprint, points, and title with archived last', () => {
  assert.ok(BACKLOG_SORT_OPTIONS.length >= 10);
  assert.deepEqual(keys('key-asc'), ['PORT-2', 'PORT-7', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('key-desc'), ['PORT-10', 'PORT-7', 'PORT-2', 'PORT-99']);
  assert.deepEqual(keys('updated-desc'), ['PORT-10', 'PORT-7', 'PORT-2', 'PORT-99']);
  assert.deepEqual(keys('created-desc'), ['PORT-10', 'PORT-7', 'PORT-2', 'PORT-99']);
  assert.deepEqual(keys('created-asc'), ['PORT-2', 'PORT-7', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('due-asc'), ['PORT-7', 'PORT-2', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('type'), ['PORT-10', 'PORT-2', 'PORT-7', 'PORT-99']);
  assert.deepEqual(keys('type-desc'), ['PORT-7', 'PORT-2', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('priority'), ['PORT-10', 'PORT-7', 'PORT-2', 'PORT-99']);
  assert.deepEqual(keys('priority-asc'), ['PORT-2', 'PORT-7', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('category'), ['PORT-7', 'PORT-2', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('sprint'), ['PORT-7', 'PORT-2', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('sprint-desc'), ['PORT-10', 'PORT-2', 'PORT-7', 'PORT-99']);
  assert.deepEqual(keys('points-desc'), ['PORT-10', 'PORT-7', 'PORT-2', 'PORT-99']);
  assert.deepEqual(keys('points-asc'), ['PORT-2', 'PORT-7', 'PORT-10', 'PORT-99']);
  assert.deepEqual(keys('title-asc'), ['PORT-10', 'PORT-7', 'PORT-2', 'PORT-99']);
  assert.deepEqual(keys('title-desc'), ['PORT-2', 'PORT-7', 'PORT-10', 'PORT-99']);
  // Original array is untouched.
  assert.equal(items[0].key, 'PORT-2');
});

test('IssueboardWorkspace wires sort picker and sortBacklogIssues', () => {
  const src = read('components/issueboard/IssueboardWorkspace.jsx');
  assert.match(src, /BACKLOG_SORT_OPTIONS/);
  assert.match(src, /sortBacklogIssues/);
  assert.match(src, /Sort issues/);
});
