import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildLibraryMetrics } from '../utils/admin/libraryMetrics.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('buildLibraryMetrics handles empty library gracefully', () => {
  const result = buildLibraryMetrics([], {}, new Date('2026-12-23T00:00:00Z'));
  assert.deepEqual(result.statusBreakdown, []);
  assert.deepEqual(result.shelfBreakdown, []);
  assert.equal(result.activitySeries.length, 6);
  assert.equal(result.activitySeries[5].month, '2026-12');
  assert.equal(result.activitySeries[5].cumulative, 0);
  assert.equal(result.cloudCount, 0);
  assert.equal(result.pagesRead, 0);
  assert.equal(result.totalPages, 0);
});

test('buildLibraryMetrics aggregates status, shelves, pages, cloud, and 6-month cumulative curve', () => {
  const books = [
    { status: 'completed', shelf: 'technical', totalPages: 300, currentPage: 300, cloudKey: 'k1', updatedAt: '2026-05-10T00:00:00Z' },
    { status: 'reading', shelf: 'technical', totalPages: 400, currentPage: 100, cloudKey: 'k2', updatedAt: '2026-09-15T00:00:00Z' },
    { status: 'queued', shelf: 'philosophy', totalPages: 200, currentPage: 0, updatedAt: '2026-12-01T00:00:00Z' },
    { status: 'wishlist', shelf: 'fiction', totalPages: 100, currentPage: 250, updatedAt: '2026-12-10T00:00:00Z' }
  ];
  const labels = { technical: 'Tech & Architecture', philosophy: 'Philosophy & Mind', fiction: 'Fiction & Sci-Fi' };
  const result = buildLibraryMetrics(books, labels, new Date('2026-12-23T00:00:00Z'));

  assert.equal(result.cloudCount, 2);
  assert.equal(result.totalPages, 1000);
  // Clamps currentPage (250) to totalPages (100).
  assert.equal(result.pagesRead, 500);
  assert.equal(result.shelfBreakdown[0].key, 'technical');
  assert.equal(result.shelfBreakdown[0].count, 2);
  assert.equal(result.shelfBreakdown[0].label, 'Tech & Architecture');
  assert.equal(result.statusBreakdown.length, 4);
  assert.equal(result.activitySeries.length, 6);
  // Book from 2026-05 counts toward baseline before Jul 2026.
  assert.equal(result.activitySeries[0].cumulative, 1);
  assert.equal(result.activitySeries[2].month, '2026-09');
  assert.equal(result.activitySeries[2].added, 1);
  assert.equal(result.activitySeries[2].cumulative, 2);
  assert.equal(result.activitySeries[5].month, '2026-12');
  assert.equal(result.activitySeries[5].added, 2);
  assert.equal(result.activitySeries[5].cumulative, 4);
});

test('admin overview removes Wishlist/Queued/Recent, preserves Continue Reading, and mounts charts', () => {
  const page = read('pages/admin/index.jsx');
  assert.doesNotMatch(page, /Wishlist, Queued &amp; Recent/);
  assert.match(page, /Continue reading/);
  assert.match(page, /<LibraryInsightsPanel\s+metrics=\{books\.metrics\}\s+totalCount=\{books\.totalCount\}\s*\/>/);

  const panel = read('components/admin/LibraryInsightsPanel.jsx');
  assert.match(panel, /Reading Status/);
  assert.match(panel, /conic-gradient/);
  assert.match(panel, /Books by Shelf/);
  assert.match(panel, /Library Growth \(6 mo\)/);
  assert.match(panel, /<svg/);
});
