// Server-side: before a book's file goes to Cloudflare R2, find another library book that already has a
// cloud copy of what looks like the same book (same title + author, same file fingerprint, or the same
// file name and size), so the uploader can choose: keep both, replace the other copy, or skip.
import { listBooks, patchBook } from '@utils/books/bookRepository';
import { buildBookCloudKey, deleteR2Object, r2ObjectExists, sanitizeCloudFileName } from '@utils/books/cloudR2';

// "(German Edition)", "[Kindle]", "(Series Book 1)", subtitles after ":" are labels, not the title.
const normTitle = (title) =>
  String(title || '')
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .split(/\s*:\s|\s[-–—]\s/)[0]
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const surname = (author) =>
  String(author || '')
    .split(/,|\band\b|&|;/i)[0]
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .pop() || '';

const sameBook = (a, b) => {
  if (a.fileHash && b.fileHash && a.fileHash === b.fileHash) return 'same file';
  const ta = normTitle(a.title);
  if (ta && ta === normTitle(b.title) && surname(a.author) === surname(b.author)) return 'same title and author';
  return '';
};

const describe = (other, reason) => ({
  bookId: other.id,
  title: other.title,
  author: other.author,
  cloudFileName: other.cloudFileName,
  cloudFileSize: other.cloudFileSize,
  cloudUploadedAt: other.cloudUploadedAt,
  reason
});

/** Another book with a cloud copy of the same book/file, or null. */
export const findCloudDuplicate = async (book, { fileName = '', fileSize = null } = {}) => {
  const others = (await listBooks()).filter((b) => b.id !== book.id && b.cloudKey);
  const cleanName = fileName ? sanitizeCloudFileName(fileName) : '';
  for (const other of others) {
    const reason = sameBook(book, other);
    if (reason) return describe(other, reason);
  }
  if (cleanName && fileSize)
    for (const other of others)
      if (other.cloudFileName === cleanName && Number(other.cloudFileSize) === Number(fileSize))
        return describe(other, 'same file name and size');
  return null;
};

/**
 * Where a book's file goes in the bucket: books/<file name>, or "Name (2).epub", "Name (3).epub"… when
 * that name belongs to another book or to any other file already there. The book's own current key
 * is reused (a re-upload overwrites it). `reuseFrom`: a book being replaced, whose name may be taken over.
 */
export const chooseCloudKey = async (book, fileName, { reuseFrom = null } = {}) => {
  const owners = new Map(
    (await listBooks()).filter((b) => b.cloudKey && b.id !== book.id).map((b) => [b.cloudKey, b.id])
  );
  for (let copy = 1; copy <= 100; copy++) {
    const key = buildBookCloudKey(fileName, copy);
    if (key === book.cloudKey) return key;
    const owner = owners.get(key);
    if (owner) {
      if (owner === reuseFrom) return key;
      continue;
    }
    if (!(await r2ObjectExists(key))) return key;
  }
  throw new Error('Too many cloud files share this name.');
};

/**
 * "Replace": delete the other book's cloud copy and clear it from that book. `keepKey`: the new upload
 * took over that same name, so the object now holds the new file and must stay.
 */
export const removeCloudCopy = async (bookId, { keepKey = '' } = {}) => {
  const other = (await listBooks()).find((b) => b.id === bookId);
  if (!other?.cloudKey) return;
  if (other.cloudKey !== keepKey)
    await deleteR2Object({ key: other.cloudKey }).catch((error) => {
      // Already gone is fine; anything else should stop the replace.
      if (!/\(404\)/.test(error.message)) throw error;
    });
  await patchBook(bookId, {
    cloudKey: null,
    cloudFileName: null,
    cloudFileSize: null,
    cloudProvider: null,
    cloudUploadedAt: null
  });
};

/** A book's previous cloud file, when a new upload stores it under another name. */
export const removeReplacedObject = async (book, newKey) => {
  if (!book.cloudKey || book.cloudKey === newKey) return;
  await deleteR2Object({ key: book.cloudKey }).catch((error) =>
    console.warn('Old cloud copy not deleted:', error.message)
  );
};
