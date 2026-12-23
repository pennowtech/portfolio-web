import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  groupIssuesByParent,
  issueHierarchyStorageKey,
  loadExpandedParents,
  saveExpandedParents
} from '../utils/issueboard/hierarchy.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
};

test('groupIssuesByParent nests child tasks and subtasks beneath parent stories/bugs', () => {
  const issues = [
    { id: 's1', key: 'PORT-82', type: 'story', parentIssueId: null },
    { id: 't1', key: 'PORT-87', type: 'task', parentIssueId: 's1' },
    { id: 't2', key: 'PORT-88', type: 'task', parentIssueId: 's1' },
    { id: 'b1', key: 'PORT-40', type: 'bug', parentIssueId: null },
    { id: 'sub1', key: 'PORT-41', type: 'subtask', parentIssueId: 'b1' },
    { id: 'orphan', key: 'PORT-99', type: 'task', parentIssueId: 'missing-parent' }
  ];
  const { roots, childrenByParentId } = groupIssuesByParent(issues);

  assert.deepEqual(
    roots.map((r) => r.key),
    ['PORT-82', 'PORT-40', 'PORT-99']
  );
  assert.deepEqual(
    childrenByParentId.get('s1').map((c) => c.key),
    ['PORT-87', 'PORT-88']
  );
  assert.deepEqual(
    childrenByParentId.get('b1').map((c) => c.key),
    ['PORT-41']
  );
});

test('groupIssuesByParent guards against cycles and self-references', () => {
  const issues = [
    { id: 'self', key: 'PORT-1', parentIssueId: 'self' },
    { id: 'a', key: 'PORT-2', parentIssueId: 'b' },
    { id: 'b', key: 'PORT-3', parentIssueId: 'a' }
  ];
  const { roots, childrenByParentId } = groupIssuesByParent(issues);
  assert.equal(roots.length, 3);
  assert.equal(childrenByParentId.size, 0);
});

test('expanded parents default to empty (collapsed) and persist across sessionStorage reads', () => {
  const storage = makeMemoryStorage();
  const key = issueHierarchyStorageKey('port', 'backlog');
  assert.equal(key, 'issueboard-expanded-parents:PORT:backlog');
  assert.equal(loadExpandedParents(key, storage).size, 0);

  saveExpandedParents(key, new Set(['s1', 'b1']), storage);
  const restored = loadExpandedParents(key, storage);
  assert.deepEqual([...restored].sort(), ['b1', 's1']);
});

test('IssueboardWorkspace integrates collapsible child rows across Backlog views and session persistence', () => {
  const src = read('components/issueboard/IssueboardWorkspace.jsx');
  assert.match(src, /groupIssuesByParent/);
  assert.match(src, /loadExpandedParents/);
  assert.match(src, /saveExpandedParents/);
  assert.match(src, /data-testid=\{`toggle-children-\$\{issue\.key\}`\}/);
  assert.match(src, /data-child-row=\{isChild \? 'true' : undefined\}/);
  // BacklogView no longer drops type === 'subtask' items.
  assert.doesNotMatch(src, /if \(issue\.issueType === 'subtask' \|\| issue\.type\?\.toLowerCase\(\) === 'subtask'\) return false;/);
});
