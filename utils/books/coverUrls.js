/**
 * Browser-safe helpers for book cover URLs, versioning, and fallback ordering.
 * Server-side storage/mirroring lives in utils/books/coverStorage.js so client
 * bundles never pull in fs/crypto.
 */

export const COVER_API_PREFIX = '/api/admin/books/covers/';
export const COVER_IMMUTABLE_CACHE_CONTROL = 'private, max-age=31536000, immutable';

/**
 * Turns a book title into a short filename-safe slug ("The Pragmatic
 * Programmer!" -> "the-pragmatic-programmer"). Returns '' when nothing usable
 * is left, e.g. for titles written entirely in non-Latin scripts.
 */
export const coverSlug = (title, maxLength = 48) => {
  const slug = String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= maxLength) return slug;
  const cut = slug.slice(0, maxLength);
  const lastHyphen = cut.lastIndexOf('-');
  return (lastHyphen > maxLength / 2 ? cut.slice(0, lastHyphen) : cut).replace(/-+$/, '');
};

/** cover-<title-slug>-<hash>.<ext>, or cover-<hash>.<ext> when there is no usable title. */
export const coverFilename = ({ hash, ext, title }) => {
  const slug = coverSlug(title);
  return `cover-${slug ? `${slug}-` : ''}${hash}${ext}`;
};

/** Browser-safe check for filenames that are already unique/immutable by content or upload timestamp. */
export const isImmutableCoverFilename = (filename) => {
  const base = String(filename || '')
    .split('/')
    .pop()
    .split('?')[0];
  return (
    /^cover-(?:[a-z0-9]+(?:-[a-z0-9]+)*-)?[a-f0-9]{12,64}\.(jpg|jpeg|png|webp|gif)$/i.test(base) ||
    /^\d{10,16}-[a-z0-9]{4,16}\.(jpg|jpeg|png|webp|gif)$/i.test(base)
  );
};

/** Short cache-busting token derived from the book's updatedAt timestamp (only for non-hashed filenames). */
export const coverVersionOf = (book) => {
  if (!book) return '';
  if (book.coverLocalPath && isImmutableCoverFilename(book.coverLocalPath)) return '';
  if (book.updatedAt) {
    const ms = Date.parse(book.updatedAt);
    if (Number.isFinite(ms)) return String(ms);
    return String(book.updatedAt)
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 16);
  }
  return '';
};

/** Appends `?v=<version>` to our own cover API URLs so updated covers invalidate immediately. */
export const withCoverVersion = (url, version) => {
  if (!url || !version || typeof url !== 'string') return url;
  if (!url.startsWith(COVER_API_PREFIX)) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}v=${encodeURIComponent(version)}`;
};

/**
 * Ordered cover sources for rendering a book:
 * 1. Stored immutable cover (R2 / local disk via /api/admin/books/covers/<file>?v=<updatedAt>)
 * 2. Remote coverUrl fallback (if not mirrored yet)
 * 3. Inline coverImage fallback (AI-generated / embedded data URI)
 */
export const resolveCoverSources = (book) => {
  const version = coverVersionOf(book);
  const stored = book?.coverLocalPath
    ? withCoverVersion(`${COVER_API_PREFIX}${encodeURIComponent(book.coverLocalPath)}`, version)
    : null;
  const remote = book?.coverUrl || null;
  const inline = book?.coverImage || null;
  return [stored, remote, inline].filter(Boolean);
};

/** First preferred cover URL string (or empty string). */
export const primaryCoverUrl = (book) => resolveCoverSources(book)[0] || '';
