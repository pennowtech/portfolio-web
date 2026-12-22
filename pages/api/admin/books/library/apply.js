// Applies the changes the user confirmed in the library scanner, one file at a
// time: delete, or move/rename, then insert/update the library record with the
// file's final location. Each operation succeeds or fails on its own and the
// response reports every result, so a locked file never blocks the rest.
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { requireSameOriginMutation } from '@utils/issueboard/api';
import { insertBook, listBooks, patchBook } from '@utils/books/bookRepository';
import { catalogAfterApply } from '@utils/books/fileCatalogRepository';
import { readEmbeddedCover } from '@utils/books/library/ebookMetadata';
import {
  BOOK_FORMATS,
  LibraryAccessError,
  extensionOf,
  moveFile,
  quickFingerprint,
  requireLibraryAccess,
  resolveSafePath,
  sanitizeTargetName,
  localBookFile
} from '@utils/books/library/libraryFs';
import {
  PhoneError,
  isPhonePath,
  phoneDelete,
  phoneDirOf,
  phoneMove,
  phoneNameOf,
  pullToLocal,
  pushToPhone
} from '@utils/books/library/phoneStorage';

const COVER_DIR = path.join(process.cwd(), 'tools/book-metadata/output/covers');

const bookSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    author: z.string().trim().min(1).max(300),
    shelf: z.string().trim().min(1).max(80).optional(),
    status: z.enum(['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference']).optional(),
    totalPages: z.coerce.number().int().positive().max(100000).optional(),
    currentPage: z.coerce.number().int().min(0).optional(),
    rating: z.coerce.number().min(0).max(5).optional(),
    publishedYear: z.coerce.number().int().min(1000).max(9999).nullable().optional(),
    description: z.string().max(20000).optional(),
    coverUrl: z.string().max(2000).nullable().optional(),
    location: z.string().max(300).optional(),
    fileSource: z.string().max(100).optional()
  })
  .passthrough();

const operationSchema = z.object({
  key: z.string().min(1).max(2100),
  sourcePath: z.string().min(1).max(1024),
  action: z.enum(['keep', 'delete']).default('keep'),
  targetDir: z.string().max(1024).optional(),
  targetName: z.string().max(255).optional(),
  useEmbeddedCover: z.boolean().optional(),
  save: z
    .object({
      bookId: z.string().max(200).nullable().optional(),
      overwrite: z.boolean().default(false),
      book: bookSchema
    })
    .nullable()
    .optional()
});

const applySchema = z.object({ operations: z.array(operationSchema).min(1).max(500) });

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } };

const samePath = (a, b) =>
  Boolean(a && b) && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

const slug = (text) =>
  String(text || 'book')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60) || 'book';

// Fields a scan may fill in on an existing record. Personal state (shelf,
// status, progress, rating, notes) is never touched by a scan update.
const METADATA_FIELDS = [
  'title',
  'author',
  'genre',
  'language',
  'publisher',
  'publishedYear',
  'isbn',
  'isbn13',
  'description',
  'totalPages',
  'coverUrl',
  'rating',
  'keyThemes',
  'targetAudience',
  'similarBooks',
  'notableQuotes'
];
// Placeholders written by earlier saves count as "missing" so a later lookup can fill them.
const isEmptyValue = (value, field) =>
  value === undefined ||
  value === null ||
  value === '' ||
  value === 'General' ||
  (field === 'author' && value === 'Unknown Author') ||
  (field === 'rating' && Number(value) === 0) ||
  (Array.isArray(value) && value.length === 0);

const metadataUpdates = (existing, incoming, overwrite) => {
  const updates = {};
  for (const field of METADATA_FIELDS) {
    if (isEmptyValue(incoming[field], field)) continue;
    if (overwrite || !existing || isEmptyValue(existing[field], field)) updates[field] = incoming[field];
  }
  return updates;
};

const saveEmbeddedCover = async (filePath, title) => {
  const cover = await readEmbeddedCover(filePath).catch(() => null);
  if (!cover) return null;
  await fs.mkdir(COVER_DIR, { recursive: true });
  const fileName = `${slug(title)}_${Date.now().toString(36)}${cover.ext}`;
  await fs.writeFile(path.join(COVER_DIR, fileName), cover.buffer, { flag: 'wx' });
  return fileName;
};

// Paths are either local files or phone URIs (adb://, mtp://).
const dirOf = (p) => (isPhonePath(p) ? phoneDirOf(p) : path.dirname(p));
const nameOf = (p) => (isPhonePath(p) ? phoneNameOf(p) : path.basename(p));
const joinTo = (dir, name) => (isPhonePath(dir) ? `${dir.replace(/\/+$/, '')}/${name}` : path.join(dir, name));

/** Moves a book between any two locations, never overwriting. */
const transfer = async (source, target) => {
  const fromPhone = isPhonePath(source);
  const toPhone = isPhonePath(target);
  if (!fromPhone && !toPhone) return moveFile(source, target);
  if (fromPhone && toPhone) return phoneMove(source, target);
  if (fromPhone) {
    // Phone -> computer: copy (verified via the size-checked cache), then remove from the phone.
    await pullToLocal(source, target);
    await phoneDelete(source);
    return undefined;
  }
  // Computer -> phone: push (size verified on the phone), then remove the local file.
  await pushToPhone(source, target);
  return fs.unlink(source);
};

const applyOne = async (op, libraryBooks) => {
  const source = resolveSafePath(op.sourcePath, { bookFile: true });
  // For phone books this is the cached copy: fingerprint and covers are read from it.
  const { localPath: sourceLocal, stat: sourceStat } = await localBookFile(source);
  const linkedBooks = libraryBooks.filter((b) => samePath(b.filePath, source));

  if (op.action === 'delete') {
    if (isPhonePath(source)) await phoneDelete(source);
    else await fs.unlink(source);
    // Keep the library record (it's your reading history) but forget the file it pointed at.
    for (const book of linkedBooks) await patchBook(book.id, { filePath: null, location: '' });
    await catalogAfterApply({ source, deleted: true });
    return { finalPath: null, deleted: true, unlinkedBooks: linkedBooks.map((b) => b.id) };
  }

  const ext = extensionOf(source);
  const targetDir = op.targetDir?.trim() ? resolveSafePath(op.targetDir) : dirOf(source);
  const targetName = op.targetName?.trim() ? sanitizeTargetName(op.targetName, ext) : nameOf(source);
  const finalPath = resolveSafePath(joinTo(targetDir, targetName), { bookFile: true });
  const moved = finalPath !== source;

  // Everything that needs the file's bytes happens before it moves (the source may stop existing).
  const fileHash = await quickFingerprint(sourceLocal, sourceStat.size).catch(() => null);
  const existing = op.save?.bookId ? libraryBooks.find((b) => b.id === op.save.bookId) : null;
  if (op.save?.bookId && !existing) throw new LibraryAccessError('The library record to update no longer exists.', 404);
  const incoming = op.save?.book;
  const needsCover =
    op.save &&
    op.useEmbeddedCover &&
    !(existing
      ? existing.coverLocalPath || existing.coverUrl || incoming.coverUrl
      : incoming.coverUrl || incoming.coverLocalPath);
  const coverLocalPath = needsCover ? await saveEmbeddedCover(sourceLocal, incoming.title) : null;

  if (moved) await transfer(source, finalPath);

  const filePatch = {
    filePath: finalPath,
    fileName: nameOf(finalPath),
    fileSize: sourceStat.size,
    fileFormat: BOOK_FORMATS[ext]?.label || ext.toUpperCase(),
    fileHash,
    fileScannedAt: new Date().toISOString()
  };

  let saved = null;
  if (op.save) {
    const fileSource = incoming.fileSource || '';
    const book = {
      ...(existing ? metadataUpdates(existing, incoming, op.save.overwrite) : { ...incoming, format: 'ebook' }),
      ...filePatch,
      fileSource,
      location: incoming.location || `${fileSource ? `${fileSource} · ` : ''}${dirOf(finalPath)}`
    };
    if (coverLocalPath) book.coverLocalPath = coverLocalPath;
    saved = existing ? await patchBook(existing.id, book) : await insertBook(book);
    if (!saved) throw new LibraryAccessError('The library record to update no longer exists.', 404);
  }
  // Moving a file that's already linked to a saved book keeps that link current.
  if (moved) {
    for (const book of linkedBooks) {
      if (saved?.id === book.id) continue;
      await patchBook(book.id, {
        ...filePatch,
        location: `${book.fileSource ? `${book.fileSource} · ` : ''}${dirOf(finalPath)}`
      });
    }
  }
  await catalogAfterApply({ source, finalPath, bookId: saved?.id });
  return { finalPath, moved, book: saved };
};

export default async function handler(req, res) {
  const actor = await requireLibraryAccess(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json({ ok: false, error: { message: 'Some of the changes are invalid. Check titles and authors.' } });

  // Loaded once up front: used to keep existing file links current after moves/deletes.
  let libraryBooks = [];
  try {
    libraryBooks = await listBooks();
  } catch (error) {
    console.error('Library apply could not load books:', error);
    if (parsed.data.operations.some((op) => op.save))
      return res
        .status(503)
        .json({ ok: false, error: { message: 'Book storage is unavailable, so nothing was changed.' } });
  }

  const results = [];
  for (const op of parsed.data.operations) {
    try {
      results.push({ key: op.key, ok: true, ...(await applyOne(op, libraryBooks)) });
    } catch (error) {
      const known = {
        ENOENT: 'The file no longer exists at that location.',
        EPERM: 'Permission denied (read-only device or file in use).',
        EACCES: 'Permission denied.',
        EBUSY: 'The file is open in another app.',
        EEXIST: 'A file with that name already exists.'
      };
      const message =
        error instanceof LibraryAccessError || error instanceof PhoneError
          ? error.message
          : error?.code === '23503' && String(error.message).includes('shelf')
            ? 'That collection doesn’t exist.'
            : known[error?.code] || error?.message || 'Failed.';
      const isShelfFkError = error?.code === '23503' && String(error.message).includes('shelf');
      if (
        !(error instanceof LibraryAccessError || error instanceof PhoneError) &&
        !known[error?.code] &&
        !isShelfFkError
      )
        console.error('Library apply operation failed:', error);
      results.push({ key: op.key, ok: false, message });
    }
  }
  return res.status(200).json({
    ok: true,
    results,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length
  });
}
