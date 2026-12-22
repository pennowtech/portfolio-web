// Browser-side client for the collections ("shelves") a book can belong to -- distinct from a
// book's reading status, which is never a collection (see utils/books/collectionsRepository.js).

const mutationHeaders = () => ({ 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin });

const parseResponse = async (response) => {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || 'The collections request failed.');
    error.code = payload?.error?.code;
    error.count = payload?.error?.count;
    throw error;
  }
  return payload;
};

export const fetchCollections = async () => {
  const payload = await parseResponse(
    await fetch('/api/admin/books/collections', { headers: { Accept: 'application/json' } })
  );
  return payload.collections;
};

export const createCollection = async (label) => {
  const payload = await parseResponse(
    await fetch('/api/admin/books/collections', {
      method: 'POST',
      headers: mutationHeaders(),
      body: JSON.stringify({ label })
    })
  );
  return payload.collection;
};

export const renameCollection = async (id, label) => {
  const payload = await parseResponse(
    await fetch(`/api/admin/books/collections/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: mutationHeaders(),
      body: JSON.stringify({ label })
    })
  );
  return payload.collection;
};

export const reorderCollections = async (orderedIds) => {
  const payload = await parseResponse(
    await fetch('/api/admin/books/collections', {
      method: 'PATCH',
      headers: mutationHeaders(),
      body: JSON.stringify({ reorder: orderedIds })
    })
  );
  return payload.collections;
};

/** Throws with `error.code === 'HAS_BOOKS'` (and `error.count`) when books still use it and no `reassignTo` is given. */
export const deleteCollection = async (id, { reassignTo } = {}) => {
  await parseResponse(
    await fetch(`/api/admin/books/collections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: mutationHeaders(),
      body: JSON.stringify({ reassignTo: reassignTo || undefined })
    })
  );
};
