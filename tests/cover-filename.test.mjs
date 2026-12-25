import assert from 'node:assert/strict';
import test from 'node:test';
import { coverFilename, coverSlug, isImmutableCoverFilename } from '../utils/books/coverUrls.js';

const HASH = 'ec02c98151cc6bd6';

test('coverSlug makes a short, filename-safe slug from a title', () => {
  assert.equal(coverSlug('The Pragmatic Programmer!'), 'the-pragmatic-programmer');
  assert.equal(coverSlug("Man's Search for Meaning"), 'mans-search-for-meaning');
  assert.equal(coverSlug('Crime & Punishment'), 'crime-and-punishment');
  assert.equal(coverSlug('Cien años de soledad'), 'cien-anos-de-soledad');
  assert.equal(coverSlug('  ../../etc/passwd  '), 'etc-passwd');
  assert.equal(coverSlug('गोदान'), '');
  assert.equal(coverSlug(''), '');
  assert.equal(coverSlug(undefined), '');
});

test('coverSlug trims long titles at a word boundary', () => {
  const slug = coverSlug('Thinking, Fast and Slow: The Complete Edition With Notes And Extras');
  assert.ok(slug.length <= 48, slug);
  assert.ok(!slug.endsWith('-'), slug);
  assert.equal(slug, 'thinking-fast-and-slow-the-complete-edition');
});

test('coverFilename puts the title before the hash, or falls back to the hash alone', () => {
  assert.equal(coverFilename({ hash: HASH, ext: '.jpg', title: 'Atomic Habits' }), `cover-atomic-habits-${HASH}.jpg`);
  assert.equal(coverFilename({ hash: HASH, ext: '.png', title: '' }), `cover-${HASH}.png`);
  assert.equal(coverFilename({ hash: HASH, ext: '.png' }), `cover-${HASH}.png`);
});

test('new and old cover names are both treated as immutable', () => {
  assert.equal(isImmutableCoverFilename(`cover-${HASH}.jpg`), true);
  assert.equal(isImmutableCoverFilename(`cover-atomic-habits-${HASH}.jpg`), true);
  assert.equal(isImmutableCoverFilename(`/api/admin/books/covers/cover-atomic-habits-${HASH}.webp?v=1`), true);
  assert.equal(isImmutableCoverFilename('cover-atomic-habits.jpg'), false);
  assert.equal(isImmutableCoverFilename('my-cover.jpg'), false);
});
