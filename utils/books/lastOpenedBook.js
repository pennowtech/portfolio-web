// The book you opened last in this browser -- the phone library and the admin
// dashboard both feature it with "Continue reading". Set by the library when
// you open a book and by the reader itself, so books opened from anywhere count.
const LAST_OPENED_KEY = 'sb_books_last_opened';

export function rememberBook(book) {
  if (!book?.id) return;
  try {
    localStorage.setItem(LAST_OPENED_KEY, book.id);
  } catch {
    /* Optional on private browsers. */
  }
}

export function lastOpenedBookId() {
  try {
    return localStorage.getItem(LAST_OPENED_KEY) || '';
  } catch {
    return '';
  }
}
