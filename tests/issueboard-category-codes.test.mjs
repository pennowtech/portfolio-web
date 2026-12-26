import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryCode, categoryCodeMap } from '../utils/issueboard/categoryCodes.js';

test('multi-word names use initials, single words their first three letters', () => {
  assert.equal(categoryCode('Book Library'), 'BL');
  assert.equal(categoryCode('Admin Dashboard'), 'AD');
  assert.equal(categoryCode('Articles'), 'ART');
  assert.equal(categoryCode('Website'), 'WEB');
  assert.equal(categoryCode('IssueBoard'), 'IB');
  assert.equal(categoryCode('Café'), 'CAF');
  assert.equal(categoryCode(''), '');
});

test('codes stay unique within a project', () => {
  const codes = categoryCodeMap([
    { id: '1', name: 'Book Library' },
    { id: '2', name: 'Blog Layout' },
    { id: '3', name: 'Website' },
    { id: '4', name: 'Webhooks' }
  ]);
  const values = [...codes.values()];
  assert.equal(new Set(values).size, values.length);
  assert.equal(codes.get('2'), 'BL');
  assert.notEqual(codes.get('1'), 'BL');
  assert.equal(codes.get('4'), 'WEB');
  assert.notEqual(codes.get('3'), 'WEB');
});

test('the same set of names always gets the same codes', () => {
  const a = categoryCodeMap([
    { id: 'x', name: 'Website' },
    { id: 'y', name: 'Webhooks' }
  ]);
  const b = categoryCodeMap([
    { id: 'y', name: 'Webhooks' },
    { id: 'x', name: 'Website' }
  ]);
  assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort());
});
