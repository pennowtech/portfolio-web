import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildIssueboardMetrics } from '../utils/admin/issueboardMetrics.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('buildIssueboardMetrics handles empty issue list gracefully', () => {
  const result = buildIssueboardMetrics([], new Date('2026-12-23T00:00:00Z'));
  assert.deepEqual(result.statusBreakdown, []);
  assert.deepEqual(result.priorityBreakdown, []);
  assert.equal(result.activitySeries.length, 6);
  assert.equal(result.activitySeries[5].month, '2026-12');
  assert.equal(result.activitySeries[5].cumulativeTotal, 0);
  assert.equal(result.activitySeries[5].cumulativeDone, 0);
});

test('buildIssueboardMetrics aggregates status colors, priority order, and 6-month cumulative series', () => {
  const issues = [
    {
      status: { name: 'Done', category: 'done' },
      priority: 'high',
      createdAt: '2026-05-01T00:00:00Z',
      completedAt: '2026-08-10T00:00:00Z'
    },
    {
      status: { name: 'In progress', category: 'in_progress' },
      priority: 'highest',
      createdAt: '2026-09-12T00:00:00Z'
    },
    {
      status: { name: 'Review', category: 'in_progress' },
      priority: 'medium',
      createdAt: '2026-12-02T00:00:00Z'
    },
    {
      status: { name: 'To do', category: 'todo' },
      priority: 'medium',
      createdAt: '2026-12-10T00:00:00Z'
    }
  ];
  const result = buildIssueboardMetrics(issues, new Date('2026-12-23T00:00:00Z'));

  assert.equal(result.statusBreakdown.length, 4);
  // Distinct colors even when two statuses share category 'in_progress'.
  const colors = new Set(result.statusBreakdown.map((s) => s.color));
  assert.equal(colors.size, 4);
  // Highest comes before high and medium.
  assert.deepEqual(
    result.priorityBreakdown.map((p) => p.key),
    ['highest', 'high', 'medium']
  );
  assert.equal(result.activitySeries.length, 6);
  // Issue from 2026-05 counts toward Jul baseline.
  assert.equal(result.activitySeries[0].cumulativeTotal, 1);
  assert.equal(result.activitySeries[0].cumulativeDone, 0);
  // Completed in 2026-08.
  assert.equal(result.activitySeries[1].month, '2026-08');
  assert.equal(result.activitySeries[1].cumulativeDone, 1);
  // Final month totals.
  assert.equal(result.activitySeries[5].month, '2026-12');
  assert.equal(result.activitySeries[5].cumulativeTotal, 4);
  assert.equal(result.activitySeries[5].cumulativeDone, 1);
});

test('admin overview keeps Open Queue and renders all three Issueboard charts', () => {
  const page = read('pages/admin/index.jsx');
  assert.match(page, /Open Queue/);
  assert.match(page, /<IssueboardInsightsPanel/);

  const panel = read('components/admin/IssueboardInsightsPanel.jsx');
  assert.match(panel, /Issue Status/);
  assert.match(panel, /conic-gradient/);
  assert.match(panel, /Priority Mix/);
  assert.match(panel, /Issue Activity \(6 mo\)/);
  assert.match(panel, /issueActivityFill/);
  assert.match(panel, /Bugs &amp; tasks/);
  assert.match(panel, /Stories &amp; epics/);
});
