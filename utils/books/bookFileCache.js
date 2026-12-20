// Keeps downloaded cloud book files in this browser (Cache Storage), so a book is fetched from
// Cloudflare once per device and opens from the device after that. Entries are keyed by the
// object key and its upload time: uploading a new file for the book replaces the old copy.

const CACHE_NAME = 'sb-book-files-v1';
const PREFIX = '/__book-file-cache/';

const entryUrl = (key, version) =>
  new URL(`${PREFIX}${encodeURIComponent(key)}?v=${encodeURIComponent(version || '')}`, window.location.origin).href;

const canCache = () => typeof window !== 'undefined' && 'caches' in window && window.isSecureContext;

/**
 * Returns { url, fromDevice } for a cloud book file: a blob: URL from this browser's copy when there
 * is one, otherwise it downloads `downloadUrl`, keeps a copy, and returns that. The caller revokes `url`.
 */
export const openCloudBookFile = async ({ key, version, downloadUrl, signal }) => {
  if (!canCache()) return { url: downloadUrl, fromDevice: false, revoke: false };
  const cache = await caches.open(CACHE_NAME);
  const id = entryUrl(key, version);
  let response = await cache.match(id);
  const fromDevice = Boolean(response);
  if (!response) {
    const fresh = await fetch(downloadUrl, { signal });
    if (!fresh.ok) throw new Error(`Could not download the book from Cloudflare (${fresh.status}).`);
    // Drop copies of earlier uploads of this book.
    const stale = new URL(entryUrl(key, '')).href.split('?')[0];
    for (const request of await cache.keys()) if (request.url.split('?')[0] === stale) await cache.delete(request);
    await cache.put(id, fresh.clone()).catch(() => {}); // storage full: still open it this time
    response = fresh;
  }
  return { url: URL.createObjectURL(await response.blob()), fromDevice, revoke: true };
};
