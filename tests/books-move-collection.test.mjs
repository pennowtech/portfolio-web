import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BOOK_DRAG_MIME,
  MOVE_BOOK_EVENT,
  applyBookCollectionMove,
  validateMoveToCollection
} from '../utils/books/moveCollection.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const collections = [
  { id: 'technical', label: 'Tech & Architecture' },
  { id: 'philosophy', label: 'Philosophy & Mind' },
  { id: 'fiction', label: 'Fiction & Sci-Fi' }
];

test('validateMoveToCollection handles valid move, same-collection noop, and invalid targets', () => {
  const book = { id: 'b1', title: 'DDIA', shelf: 'technical' };

  const valid = validateMoveToCollection(book, 'philosophy', collections);
  assert.deepEqual(valid, {
    ok: true,
    noop: false,
    targetId: 'philosophy',
    targetLabel: 'Philosophy & Mind'
  });

  const noop = validateMoveToCollection(book, 'technical', collections);
  assert.equal(noop.ok, true);
  assert.equal(noop.noop, true);

  const missing = validateMoveToCollection(book, 'does-not-exist', collections);
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'not_found');

  const noBook = validateMoveToCollection(null, 'technical', collections);
  assert.equal(noBook.ok, false);
  assert.equal(noBook.reason, 'missing_book');
});

test('applyBookCollectionMove places moved book at the end while preserving other book order', () => {
  const books = [
    { id: 'b1', shelf: 'technical' },
    { id: 'b2', shelf: 'philosophy' },
    { id: 'b3', shelf: 'philosophy' }
  ];
  const next = applyBookCollectionMove(books, { id: 'b1', shelf: 'philosophy' });
  assert.deepEqual(
    next.map((b) => b.id),
    ['b2', 'b3', 'b1']
  );
  assert.equal(next[2].shelf, 'philosophy');
});

test('books page and sidebar wire MoveCollectionModal, edit selector, and drag-and-drop', () => {
  assert.equal(BOOK_DRAG_MIME, 'text/x-sb-book-id');
  assert.equal(MOVE_BOOK_EVENT, 'sb:move-book-to-shelf');

  const booksPage = read('pages/admin/books/index.jsx');
  assert.match(booksPage, /MoveCollectionModal/);
  assert.match(booksPage, /CollectionDropdown/);
  assert.match(booksPage, /data-collection-dropzone=/);
  assert.match(booksPage, /startLongPressDrag/);
  assert.match(booksPage, /suppressCardClickRef/);
  assert.doesNotMatch(booksPage, /drag-handle-/);
  assert.doesNotMatch(booksPage, /aria-label='Book collection'/);

  const sidebar = read('components/admin/AdminContextSidebar.jsx');
  assert.match(sidebar, /data-shelf-dropzone=/);
  assert.match(sidebar, /sb:book-drag-hover/);

  const modal = read('components/admin/books/MoveCollectionModal.jsx');
  assert.match(modal, /role='dialog'/);
  assert.match(modal, /role='listbox'/);
  assert.doesNotMatch(modal, /<select\b/);
  assert.match(modal, /validateMoveToCollection/);

  const dropdown = read('components/admin/books/CollectionDropdown.jsx');
  assert.match(dropdown, /role='listbox'/);
  assert.doesNotMatch(dropdown, /<select\b/);
});
