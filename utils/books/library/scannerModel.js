// Browser-side model for the library scanner: turns scan results into editable
// rows, works out which rows have pending changes, and builds the operations
// sent to /api/admin/books/library/apply. No Node imports — safe for the client.

// Static fallback only, shown until the real (addable/renameable) collections load from
// utils/books/collectionsApi.js's fetchCollections(). No "Wishlist": that's a reading status,
// never a collection -- see utils/books/collectionsRepository.js.
export const SHELF_OPTIONS = [
  { id: 'technical', label: 'Tech & Architecture' },
  { id: 'philosophy', label: 'Philosophy & Mind' },
  { id: 'fiction', label: 'Fiction & Sci-Fi' },
  { id: 'business', label: 'Product & Leadership' }
];
export const STATUS_OPTIONS = [
  { id: 'shelved', label: 'On shelf' },
  { id: 'queued', label: 'Queued' },
  { id: 'reading', label: 'Reading' },
  { id: 'completed', label: 'Completed' },
  { id: 'reference', label: 'Reference' },
  { id: 'wishlist', label: 'Wishlist' }
];
// Default for newly found books: strips verbose filenames (e.g. a site watermark ahead of the
// real title) down to "Title_by_Author", so a pattern like "OceanofPDF.com_One_Up_on_Wall_Street__
// How_to_Use_What_You_-_Peter_Lynch.epub" becomes "One_Up_On_Wall_Street_by_Peter_Lynch.epub".
export const DEFAULT_RENAME_PATTERN = '{title}_by_{author}';
export const RENAME_PATTERNS = [
  { id: DEFAULT_RENAME_PATTERN, label: 'Title_by_Author (default)' },
  { id: '{title} - {author}', label: 'Title - Author' },
  { id: '{author} - {title}', label: 'Author - Title' },
  { id: '{title}', label: 'Title' },
  { id: '{title} ({year})', label: 'Title (Year)' },
  { id: '{author}/{title}', label: 'Author folder / Title' }
];

export const guessShelf = (text) => {
  const value = String(text || '').toLowerCase();
  if (
    /program|software|comput|engineer|algorithm|data|system|code|devops|cloud|architect|machine learning|\bai\b|network|security|linux|python|java/.test(
      value
    )
  )
    return 'technical';
  if (/fiction|novel|fantasy|thriller|mystery|romance|science fiction|sci-fi|stories|poetry|drama/.test(value))
    return 'fiction';
  if (
    /business|leader|manage|econom|finance|invest|market|startup|entrepreneur|strategy|product|career|negotiat/.test(
      value
    )
  )
    return 'business';
  // Everything else, including philosophy/psychology/history and any text with no clear match.
  return 'philosophy';
};

export const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes)) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
};

const INVALID_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;
export const cleanFileBase = (text) =>
  String(text || '')
    .replace(INVALID_NAME_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, 180);

/** Phone locations (adb://, mtp://) always use "/"; local paths use the computer's separator. */
export const isPhoneLocation = (p) => /^(adb|mtp):\/\//i.test(String(p || ''));
export const sepFor = (p, sep) => (isPhoneLocation(p) ? '/' : sep);

export const joinPath = (dir, name, sep) => {
  if (!dir) return name;
  return dir.endsWith('\\') || dir.endsWith('/') ? `${dir}${name}` : `${dir}${sepFor(dir, sep)}${name}`;
};

/** Applies a rename pattern; "{author}/{title}" also returns a sub-folder of the chosen base folder. */
export const applyRenamePattern = (row, pattern, sep) => {
  // The default pattern reads as "title_by_author", so spaces inside the title/author
  // themselves become underscores too (otherwise they'd collide visually with the separator).
  const underscoreSpaces = pattern === DEFAULT_RENAME_PATTERN;
  const clean = (text) => {
    const base = cleanFileBase(text);
    return underscoreSpaces ? base.replace(/\s+/g, '_') : base;
  };
  const tokens = {
    title: clean(row.edit.title) || clean(row.name.replace(/\.[^.]+$/, '')),
    author: clean(row.edit.author.split(',')[0]) || 'Unknown Author',
    year: row.edit.publishedYear || 'n.d.',
    isbn: row.edit.isbn || ''
  };
  const filled = pattern.replace(/\{(title|author|year|isbn)\}/g, (_, key) => tokens[key]);
  const parts = filled.split('/').map(cleanFileBase).filter(Boolean);
  const base = parts.pop() || tokens.title;
  const subDir = parts.join(sep);
  return { name: `${base}.${row.ext}`, subDir };
};

export const fileSourceFor = (location) => {
  if (!location) return 'Folder';
  if (location.kind === 'kindle') return 'Kindle';
  if (location.kind === 'ereader') return location.label;
  if (location.kind === 'phone') return location.name || 'Phone';
  if (location.kind === 'drive') return `Drive ${location.name.replace(/[\\/:]+$/, '')}`;
  return location.label || 'Folder';
};

export const toRow = (file, defaults) => {
  const meta = file.meta || {};
  const match = file.libraryMatch;
  const subjects = (meta.subjects || []).join(', ');
  const edit = {
    title: meta.title || '',
    author: meta.author || '',
    publisher: meta.publisher || '',
    publishedYear: meta.publishedYear || '',
    language: meta.language || 'English',
    description: meta.description || '',
    isbn: meta.isbn || '',
    totalPages: meta.pages || '',
    genre: subjects,
    coverUrl: '',
    rating: '',
    shelf: guessShelf(`${subjects} ${meta.title} ${meta.description}`),
    status: 'shelved'
  };
  // New books default to a clean "Title_by_Author" file name instead of the original (often
  // verbose) one; the user can still change it, per-row or with another bulk rename pattern.
  const sep = sepFor(file.dir, '/');
  const renamed =
    !match && meta.title
      ? applyRenamePattern({ edit, name: file.name, ext: file.ext }, DEFAULT_RENAME_PATTERN, sep)
      : null;
  return {
    ...file,
    edit,
    targetDir: renamed?.subDir ? joinPath(file.dir, renamed.subDir, sep) : file.dir,
    targetName: renamed ? renamed.name : file.name,
    action: 'keep',
    // Nothing is saved to the library unless the user asks (Save button / row checkbox); a scan only
    // proposes updates to books already in the library when an online lookup can fill their gaps.
    save: false,
    // Any library match (including the record already linked to this file) is updated, never duplicated.
    saveMode: match ? 'update' : 'new',
    overwrite: false,
    useEmbeddedCover: true,
    fileSource: defaults.fileSource,
    lookup: { state: 'idle', message: '' },
    result: null,
    // Keep/delete choices for other known copies of the matched library book: { [path]: 'delete' }
    copyActions: {}
  };
};

const EDIT_FIELDS = [
  'copyActions',
  'targetDir',
  'targetName',
  'action',
  'save',
  'saveMode',
  'overwrite',
  'edit',
  'fileSource',
  'moveBase'
];

/** Applies a change to a row; editing it again clears the previous Apply result badge. */
export const patchRow = (row, patch) => {
  const next = { ...row, ...patch };
  const userChange = Object.keys(patch).some((key) => EDIT_FIELDS.includes(key));
  if (userChange) next.touched = true; // later scan updates won't overwrite what the user set
  if (row.result && userChange) next.result = null;
  return next;
};

const USER_STATE = [
  'copyActions',
  'targetDir',
  'targetName',
  'action',
  'save',
  'saveMode',
  'overwrite',
  'useEmbeddedCover',
  'fileSource',
  'moveBase',
  'edit',
  'touched'
];

/**
 * Applies a streamed scan update (a file whose details have now been read) to its row.
 * Fresh details replace the file-name guesses unless the user already edited the row.
 */
export const mergeScanned = (existing, file, defaults) => {
  const fresh = toRow(file, { fileSource: existing?.fileSource ?? defaults.fileSource });
  if (!existing) return fresh;
  const merged = { ...fresh, lookup: existing.lookup, result: existing.result };
  if (existing.touched) for (const key of USER_STATE) merged[key] = existing[key];
  return merged;
};

export const isMoved = (row) => row.targetDir !== row.dir;
export const isRenamed = (row) => row.targetName !== row.name;

// Purely from the row's current state: after Apply the row's folder/name become the new location and
// `save` is cleared, so nothing is pending until the user changes it again (and then it is).
/** Other copies (elsewhere) of this row's library book that the user chose to delete. */
export const copyDeletes = (row) =>
  Object.entries(row.copyActions || {})
    .filter(([, action]) => action === 'delete')
    .map(([path]) => path);

export const pendingKind = (row) => {
  if (row.action === 'delete') return 'delete';
  const fileChange = isMoved(row) || isRenamed(row);
  if (row.save) return fileChange ? 'move+save' : 'save';
  if (fileChange) return 'move';
  return copyDeletes(row).length ? 'delete-copy' : null;
};

const numberOrUndefined = (value) =>
  value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? undefined : Number(value);

/**
 * All operations for a row under `include`: deletes of other copies first (so re-pointing the library
 * book to this file happens after the old copy is gone), then the row's own change, if any.
 */
export const buildOperations = (row, include = { delete: true, move: true, save: true }) => {
  const ops = [];
  if (include.delete)
    for (const path of copyDeletes(row)) ops.push({ key: `copy:${path}`, sourcePath: path, action: 'delete' });
  if (row.action === 'delete') {
    if (include.delete) ops.push(buildOperation(row));
  } else if ((include.move && (isMoved(row) || isRenamed(row))) || (include.save && row.save)) {
    ops.push(buildOperation(row, include));
  }
  return ops;
};

/** `include` limits the operation to the kinds of change being applied now (others stay pending). */
export const buildOperation = (row, include = { move: true, save: true }) => {
  const op = { key: row.id, sourcePath: row.path, action: row.action };
  if (row.action === 'delete') return op;
  if (include.move && isMoved(row)) op.targetDir = row.targetDir;
  if (include.move && isRenamed(row)) op.targetName = row.targetName;
  if (include.save && row.save) {
    const e = row.edit;
    op.useEmbeddedCover = row.useEmbeddedCover && row.meta?.hasCover;
    op.save = {
      bookId: row.saveMode === 'update' ? row.libraryMatch?.book?.id || null : null,
      overwrite: row.overwrite,
      book: {
        title: e.title.trim() || row.name,
        author: e.author.trim() || 'Unknown Author',
        shelf: e.shelf,
        status: e.status,
        rating: numberOrUndefined(e.rating),
        genre: e.genre || undefined,
        language: e.language || undefined,
        publisher: e.publisher || undefined,
        publishedYear: numberOrUndefined(e.publishedYear) ?? null,
        isbn: e.isbn || undefined,
        isbn13: e.isbn || undefined,
        totalPages: numberOrUndefined(e.totalPages),
        description: e.description || undefined,
        coverUrl: e.coverUrl || null,
        keyThemes: e.keyThemes,
        targetAudience: e.targetAudience,
        similarBooks: e.similarBooks,
        notableQuotes: e.notableQuotes,
        whyRead: e.whyRead,
        fileSource: row.fileSource || ''
      }
    };
  }
  return op;
};

/** Merges looked-up metadata into a row's edit fields without clobbering what the user typed. */
export const mergeLookup = (edit, book, { prefer = false } = {}) => {
  const next = { ...edit };
  const take = (field, value) => {
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) return;
    if (prefer || next[field] === '' || next[field] === undefined || next[field] === null) next[field] = value;
  };
  take('title', book.title);
  take('author', book.author);
  take('publisher', book.publisher);
  take('publishedYear', book.publishedYear);
  take('language', book.language);
  take('isbn', book.isbn13 || book.isbn);
  take('totalPages', book.totalPages || book.pages);
  if (Number(book.rating) > 0) take('rating', Math.min(5, Math.round(Number(book.rating) * 10) / 10));
  take('description', book.description);
  take('coverUrl', book.coverUrl);
  if (book.genre && (prefer || !next.genre)) next.genre = book.genre;
  for (const field of ['keyThemes', 'targetAudience', 'similarBooks', 'notableQuotes', 'whyRead'])
    take(field, book[field]);
  if (book.shelf) next.shelf = book.shelf;
  else if (book.genre) next.shelf = guessShelf(`${book.genre} ${next.title}`);
  return next;
};

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .split(/[:(\[]/)[0]
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const isbnOf = (s) =>
  String(s || '')
    .replace(/[^0-9X]/gi, '')
    .toUpperCase();

/** Client-side re-match after an online lookup filled in an ISBN or a cleaner title. */
export const matchLibrary = (books, edit) => {
  const isbn = isbnOf(edit.isbn);
  const byIsbn = isbn.length >= 10 && books.find((b) => isbnOf(b.isbn13 || b.isbn) === isbn);
  if (byIsbn) return { reason: 'isbn', book: byIsbn };
  const title = norm(edit.title);
  const surname =
    String(edit.author || '')
      .split(',')[0]
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .pop() || '';
  const byTitle =
    title.length >= 4 &&
    books.find(
      (b) =>
        norm(b.title) === title &&
        (!surname ||
          String(b.author || '')
            .toLowerCase()
            .includes(surname))
    );
  return byTitle ? { reason: 'title', book: byTitle } : null;
};
