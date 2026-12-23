/**
 * Pure helpers for validating and applying book moves between collections.
 */

export const BOOK_DRAG_MIME = 'text/x-sb-book-id';
export const MOVE_BOOK_EVENT = 'sb:move-book-to-shelf';

export const validateMoveToCollection = (book, targetShelfId, collections = []) => {
  if (!book || !book.id) {
    return { ok: false, reason: 'missing_book', message: 'Book not found.' };
  }
  const normalizedTarget = String(targetShelfId || '').trim();
  const target = (Array.isArray(collections) ? collections : []).find((c) => c.id === normalizedTarget);
  if (!target) {
    return { ok: false, reason: 'not_found', message: 'Selected collection does not exist.' };
  }
  if (book.shelf === target.id) {
    return { ok: true, noop: true, targetLabel: target.label };
  }
  return { ok: true, noop: false, targetId: target.id, targetLabel: target.label };
};

/**
 * Moves `movedBook` to the end of the list so it appears after existing books
 * in its target collection while keeping other books in their original order.
 */
export const applyBookCollectionMove = (books = [], movedBook) => {
  if (!movedBook?.id) return Array.isArray(books) ? books : [];
  const list = Array.isArray(books) ? books : [];
  const remaining = list.filter((book) => book.id !== movedBook.id);
  return [...remaining, movedBook];
};
