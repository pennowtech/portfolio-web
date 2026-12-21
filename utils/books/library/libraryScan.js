// Turns a folder scan into reviewable rows: embedded metadata, a content
// fingerprint, duplicate groups (identical bytes, or the same title/author in
// several files) and the matching library record, if the book is already saved.
import { readEbookMetadata, normalizeIsbn, parseFileName } from './ebookMetadata';

const PHONE_READ_BUDGET_BYTES = 1.5 * 1024 * 1024 * 1024;

const fileNameMetadata = (name) => {
  const parsed = parseFileName(name);
  return {
    ...parsed,
    publisher: '',
    publishedYear: null,
    language: '',
    description: '',
    subjects: [],
    asin: '',
    pages: null,
    pagesEstimated: false,
    hasCover: false,
    metadataSource: 'filename',
    metadataError: ''
  };
};
import { BOOK_FORMATS, DEFAULT_SCAN_EXTENSIONS, fullHash, quickFingerprint, scanDirectory } from './libraryFs';
import { isPhonePath, materializeMany, scanPhone } from './phoneStorage';

const mapLimit = async (items, limit, fn) => {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
};

export const normalizeTitle = (title) =>
  String(title || '')
    .toLowerCase()
    .split(/[:(\[]/)[0]
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const authorSurname = (author) =>
  String(author || '')
    .split(/[,&;]| and /i)[0]
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .pop()
    ?.replace(/[^a-z0-9]/g, '') || '';

const workKey = (meta) => {
  const title = normalizeTitle(meta.title);
  if (title.length < 3) return '';
  return `${title}::${authorSurname(meta.author)}`;
};

const samePath = (a, b) =>
  Boolean(a && b) && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

export const findLibraryMatch = (books, file) => {
  const byPath = books.find((b) => samePath(b.filePath, file.path));
  if (byPath) return { book: byPath, reason: 'linked' };
  const byHash = file.fingerprint && books.find((b) => b.fileHash && b.fileHash === file.fingerprint);
  if (byHash) return { book: byHash, reason: 'same-file' };
  const isbn = normalizeIsbn(file.meta.isbn);
  const byIsbn = isbn.length >= 10 && books.find((b) => normalizeIsbn(b.isbn13 || b.isbn) === isbn);
  if (byIsbn) return { book: byIsbn, reason: 'isbn' };
  const title = normalizeTitle(file.meta.title);
  if (title.length >= 4) {
    const surname = authorSurname(file.meta.author);
    const byTitle = books.find(
      (b) =>
        normalizeTitle(b.title) === title &&
        (!surname ||
          String(b.author || '')
            .toLowerCase()
            .includes(surname))
    );
    if (byTitle) return { book: byTitle, reason: 'title' };
  }
  return null;
};

const summarizeBook = (book) =>
  book && {
    id: book.id,
    title: book.title,
    author: book.author,
    shelf: book.shelf,
    status: book.status,
    filePath: book.filePath || null,
    hasDescription: Boolean(book.description?.trim()),
    rating: Number(book.rating) || 0,
    coverLocalPath: book.coverLocalPath || null,
    coverUrl: book.coverUrl || null,
    fileSize: book.fileSize ?? null,
    fileSource: book.fileSource || ''
  };

const samePathLoose = (a, b) =>
  Boolean(a && b) && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

/**
 * Other places this library book is known to exist, besides the file being scanned: the file the book
 * record points at, plus copies recorded for it in the device catalog (phone, Kindle, folders).
 */
const otherCopiesOf = (book, scannedPath, catalogCopies) => {
  const copies = [];
  if (book.filePath && !samePathLoose(book.filePath, scannedPath))
    copies.push({
      path: book.filePath,
      deviceLabel: book.fileSource || '',
      size: book.fileSize ?? null,
      linked: true, // the library book currently points at this file
      missing: false
    });
  for (const c of catalogCopies.get(book.id) || []) {
    if (samePathLoose(c.path, scannedPath) || copies.some((x) => samePathLoose(x.path, c.path))) continue;
    copies.push({ path: c.path, deviceLabel: c.deviceLabel, size: c.size, linked: false, missing: c.missing });
  }
  return copies;
};

/**
 * Scans in three phases and reports each as it happens through `onEvent`, so the UI can show books
 * immediately and fill them in:
 *   { type: 'listed', files, total, truncated, skipped }  all files, described from their names
 *   { type: 'files', files, done, total }                  a batch with real details (repeated)
 *   (then duplicates are computed and the full result is returned)
 * `isCancelled()` is checked between batches; a cancelled scan returns what it has.
 */
export const scanLibrary = async (
  root,
  options,
  libraryBooks = [],
  // catalogCopies: Map(bookId -> [{ path, deviceLabel, size, missing }]) from the device catalog.
  { onEvent = () => {}, isCancelled = () => false, catalogCopies = new Map() } = {}
) => {
  const phone = isPhonePath(root);
  const listed = phone
    ? await scanPhone(root, { ...options, extensions: options.extensions || DEFAULT_SCAN_EXTENSIONS })
    : await scanDirectory(root, options);
  const { truncated } = listed;
  const skipped = [...listed.skipped];

  const toRow = (file, meta, fingerprint, detailsRead) => {
    const row = {
      ...file,
      id: file.path,
      fingerprint,
      meta,
      detailsRead,
      format: BOOK_FORMATS[file.ext]?.label || file.ext.toUpperCase(),
      viewer: BOOK_FORMATS[file.ext]?.viewer || null
    };
    const match = findLibraryMatch(libraryBooks, row);
    return {
      ...row,
      libraryMatch: match
        ? {
            reason: match.reason,
            book: summarizeBook(match.book),
            otherCopies: otherCopiesOf(match.book, file.path, catalogCopies)
          }
        : null
    };
  };

  // Phase 1: everything that's there, right away.
  const rowsByPath = new Map(listed.files.map((f) => [f.path, toRow(f, fileNameMetadata(f.name), null, false)]));
  onEvent({ type: 'listed', files: [...rowsByPath.values()], total: listed.files.length, truncated, skipped });

  // Phase 2: real details, batch by batch. Phone files are read from local cached copies (fetched once,
  // reused later); a per-scan budget keeps a first scan of a big phone library from copying everything.
  let toRead = listed.files;
  if (phone) {
    let budget = PHONE_READ_BUDGET_BYTES;
    toRead = [...listed.files].sort((a, b) => a.size - b.size).filter((f) => (budget -= f.size) >= 0);
  }
  const localPaths = new Map();
  const localOf = (file) => (phone ? localPaths.get(file.path) : file.path);
  const batchSize = phone ? 8 : 24;
  let done = 0;
  let cancelled = false;
  for (let i = 0; i < toRead.length; i += batchSize) {
    if (isCancelled()) {
      cancelled = true;
      break;
    }
    const batch = toRead.slice(i, i + batchSize);
    if (phone) {
      const copied = await materializeMany(
        batch.map((f) => f.path),
        new Map(batch.map((f) => [f.path, { size: f.size, modifiedAt: f.modifiedAt }]))
      );
      for (const [uri, local] of copied) localPaths.set(uri, local);
    }
    const updated = await mapLimit(batch, 6, async (file) => {
      const local = localOf(file);
      if (!local) return toRow(file, { ...fileNameMetadata(file.name), contentNotRead: true }, null, true);
      const [meta, fingerprint] = await Promise.all([
        readEbookMetadata(local, file.name),
        quickFingerprint(local, file.size).catch(() => null)
      ]);
      return toRow(file, meta, fingerprint, true);
    });
    for (const row of updated) rowsByPath.set(row.path, row);
    done += batch.length;
    onEvent({ type: 'files', files: updated, done, total: toRead.length });
  }
  const rows = [...rowsByPath.values()];

  // Identical files: equal fingerprint, confirmed with a full SHA-256 of just those files.
  const byFingerprint = new Map();
  for (const row of rows) {
    if (!row.fingerprint) continue;
    if (!byFingerprint.has(row.fingerprint)) byFingerprint.set(row.fingerprint, []);
    byFingerprint.get(row.fingerprint).push(row);
  }
  const duplicateGroups = [];
  for (const group of byFingerprint.values()) {
    if (group.length < 2) continue;
    const hashed = await mapLimit(group, 2, async (row) => ({
      row,
      hash: await fullHash(localOf(row)).catch(() => null)
    }));
    const byHash = new Map();
    for (const { row, hash } of hashed) {
      if (!hash) continue;
      if (!byHash.has(hash)) byHash.set(hash, []);
      byHash.get(hash).push(row.id);
    }
    for (const ids of byHash.values()) if (ids.length > 1) duplicateGroups.push({ kind: 'identical', ids });
  }

  // Same work, different files (other format, edition or a renamed copy).
  const identicalIds = new Set(duplicateGroups.flatMap((g) => g.ids));
  const byWork = new Map();
  for (const row of rows) {
    const key = workKey(row.meta);
    if (!key) continue;
    if (!byWork.has(key)) byWork.set(key, []);
    byWork.get(key).push(row.id);
  }
  for (const ids of byWork.values()) {
    if (ids.length < 2) continue;
    // Skip groups already fully described as identical copies.
    if (ids.every((id) => identicalIds.has(id)) && duplicateGroups.some((g) => ids.every((id) => g.ids.includes(id))))
      continue;
    duplicateGroups.push({ kind: 'same-title', ids });
  }

  return {
    root,
    scannedAt: new Date().toISOString(),
    files: rows,
    duplicateGroups: duplicateGroups.map((g, i) => ({ id: `dup-${i + 1}`, ...g })),
    skipped: skipped.slice(0, 50),
    truncated,
    cancelled
  };
};
