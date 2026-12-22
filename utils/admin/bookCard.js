// The dashboard's compact book card, built from a full book record -- on the
// server for the overview (utils/admin/overviewData.js), and in the browser
// when the dashboard swaps in the ebook you opened last.
export const SHELF_LABELS = {
  technical: 'Tech & Architecture',
  philosophy: 'Philosophy & Mind',
  fiction: 'Fiction & Sci-Fi',
  business: 'Product & Leadership',
  wishlist: 'Wishlist & Up Next'
};

export const isEbookRecord = (book) =>
  Boolean(
    book.cloudKey ||
    book.filePath ||
    /^(ebook|pdf|epub|azw|azw3|mobi|kindle|digital)$/i.test(String(book.format || '').trim())
  );

// Where "read" goes for a book: the reader when it has a file the reader can
// open (a cloud copy, or a local file path), the Study Book reader for a
// Study Book, else the book's own page.
export const canOpenInReader = (book) =>
  Boolean(
    book &&
    (book.bookKind === 'study_book' ||
      book.cloudKey ||
      (book.filePath && !String(book.filePath).startsWith('picked://')))
  );

export const readerHrefForBook = (book) => {
  if (!book) return '/admin/books';
  if (book.bookKind === 'study_book') return `/admin/books/study-read?bookId=${encodeURIComponent(book.id)}`;
  if (book.cloudKey) return `/admin/books/read?bookId=${encodeURIComponent(book.id)}`;
  if (book.filePath && !String(book.filePath).startsWith('picked://')) {
    return `/admin/books/read?path=${encodeURIComponent(book.filePath)}`;
  }
  return `/admin/books/${encodeURIComponent(book.id)}`;
};

export const toBookCard = (book) => {
  const totalPages = Number(book.totalPages) || 0;
  const currentPage = Number(book.currentPage) || 0;
  const progress =
    totalPages > 0
      ? Math.min(100, Math.round((currentPage / totalPages) * 100))
      : book.status === 'completed'
        ? 100
        : 0;

  return {
    id: book.id,
    title: book.title,
    author: book.author || '',
    shelf: SHELF_LABELS[book.shelf] || book.shelf || 'Library',
    status: book.status || 'shelved',
    formatLabel: isEbookRecord(book) ? 'eBook' : 'Paper',
    // Same order as the Books pages: the online cover, then a saved local
    // file, then an inline image (where AI-generated covers are kept).
    coverUrl:
      book.coverUrl ||
      (book.coverLocalPath ? `/api/admin/books/covers/${encodeURIComponent(book.coverLocalPath)}` : '') ||
      book.coverImage ||
      '',
    currentPage,
    totalPages,
    progress,
    readHref: readerHrefForBook(book),
    hasCloud: Boolean(book.cloudKey),
    canRead: canOpenInReader(book)
  };
};
