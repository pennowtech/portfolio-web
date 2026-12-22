// Browser-side helpers for book files the server can't reach (picked on a phone, Kindle or in a
// desktop browser): upload the file straight to Cloudflare R2 with a presigned URL, and turn an
// embedded cover into a small data URL that can be stored with the book.

const postJson = async (url, body, { signal } = {}) => {
  const res = await fetch(url, {
    method: 'POST',
    mode: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
    body: JSON.stringify(body),
    signal
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    const error = new Error(data?.message || `Request failed (${res.status}).`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
};

/**
 * Asks what to do when another book already has a cloud copy of this one. The default shows a
 * dialog; batch uploads pass their own to remember "do the same for the rest".
 * Resolves to 'skip' | 'replace' | 'keep'.
 */
const defaultAskDuplicate = async (duplicate, { fileName }) => {
  const { askCloudDuplicate } = await import('@components/admin/books/CloudDuplicateDialog');
  return (await askCloudDuplicate(duplicate, { fileName })).choice;
};

/**
 * Uploads one file for a book to R2 and records it on the book. Returns the updated book, or null
 * when you chose to skip because another book already has this file in the cloud.
 * Pass `signal` (an AbortController's) to let the caller cancel a file mid-transfer; an aborted
 * upload rejects with an `AbortError`, leaving the book as it was before the call.
 */
export const uploadBookFileToCloud = async (bookId, file, { askDuplicate = defaultAskDuplicate, signal } = {}) => {
  const contentType = file.type || 'application/octet-stream';
  const request = { bookId, fileName: file.name, contentType, fileSize: file.size };
  let presign;
  try {
    presign = await postJson('/api/admin/books/cloud/presign-upload', request, { signal });
  } catch (error) {
    if (error.data?.code !== 'DUPLICATE') throw error;
    const choice = await askDuplicate(error.data.duplicate, { fileName: file.name });
    if (choice !== 'keep' && choice !== 'replace') return null;
    request.onDuplicate = choice;
    presign = await postJson('/api/admin/books/cloud/presign-upload', request, { signal });
  }
  const put = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      ...(presign.uploadUrl.startsWith('/') && { 'X-Admin-Origin': window.location.origin })
    },
    body: file,
    signal
  });
  if (!put.ok) throw new Error(`Cloudflare refused the upload (${put.status}).`);
  const confirmed = await postJson(
    '/api/admin/books/cloud/presign-upload',
    {
      bookId,
      fileName: file.name,
      fileSize: file.size,
      confirm: true,
      cloudKey: presign.cloudKey,
      ...(request.onDuplicate ? { onDuplicate: request.onDuplicate } : {})
    },
    { signal }
  );
  return (await saveEmbeddedCoverIfMissing(confirmed.book, file)) || confirmed.book;
};

/**
 * A book without any cover gets the cover embedded in its file (EPUB/PDF), stored as a small
 * data URL. Best effort: returns the updated book, or null if nothing was saved.
 */
export const saveEmbeddedCoverIfMissing = async (book, file) => {
  if (!book?.id || book.coverUrl || book.coverImage || book.coverLocalPath) return null;
  try {
    const { readPickedBook } = await import('@utils/books/library/browserBookMeta');
    const coverImage = await coverBlobToDataUrl((await readPickedBook(file)).coverBlob);
    if (!coverImage) return null;
    const res = await fetch(`/api/admin/books/${encodeURIComponent(book.id)}`, {
      method: 'PATCH',
      mode: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
      body: JSON.stringify({ coverImage })
    });
    const data = await res.json().catch(() => null);
    return res.ok && data?.book ? data.book : null;
  } catch {
    return null;
  }
};

/** Embedded cover -> JPEG data URL at most `maxWidth` wide (about 20–40 KB), or '' if it can't be read. */
export const coverBlobToDataUrl = async (blob, maxWidth = 360) => {
  if (!blob) return '';
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const url = canvas.toDataURL('image/jpeg', 0.82);
    return url.length <= 180000 ? url : '';
  } catch {
    return '';
  }
};

/** Paths of files the server can't open: they were added from a device's browser. */
export const isPickedPath = (filePath) => /^picked:\/\//i.test(String(filePath || ''));

/** "picked://iPhone/Folder/Book.epub" -> "iPhone" */
export const pickedDeviceLabel = (filePath) => (isPickedPath(filePath) ? String(filePath).slice(9).split('/')[0] : '');
