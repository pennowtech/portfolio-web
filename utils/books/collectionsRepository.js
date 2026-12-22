// Collections ("shelves"): a small, user-editable list the reader organizes their library
// into. Stored separately from books_library.shelf so adding, renaming, reordering or
// deleting one never needs a code change -- only books_library's shelf column references
// a collection's id (a database foreign key enforces that every book points at a real one).
import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';

const TABLE = 'book_collections';
const BOOKS_TABLE = 'books_library';

const throwIfError = (error) => {
  if (error) throw error;
};

const fromRow = (row) => ({ id: row.id, label: row.label, sortOrder: row.sort_order });

const slugify = (label) =>
  String(label || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'collection';

export const listCollections = async () => {
  const supabase = getIssueboardSupabaseAdmin();
  const [{ data, error }, { data: counts, error: countsError }] = await Promise.all([
    supabase.from(TABLE).select('*').order('sort_order').order('label'),
    supabase.from(BOOKS_TABLE).select('shelf')
  ]);
  throwIfError(error);
  throwIfError(countsError);
  const bookCounts = new Map();
  for (const row of counts || []) bookCounts.set(row.shelf, (bookCounts.get(row.shelf) || 0) + 1);
  return data.map((row) => ({ ...fromRow(row), bookCount: bookCounts.get(row.id) || 0 }));
};

/** A unique id derived from the label (e.g. "Sci-Fi Favorites" -> "sci-fi-favorites", "-2" if taken). */
const uniqueId = async (supabase, label) => {
  const base = slugify(label);
  let id = base;
  for (let attempt = 2; ; attempt += 1) {
    const { data, error } = await supabase.from(TABLE).select('id').eq('id', id).maybeSingle();
    throwIfError(error);
    if (!data) return id;
    id = `${base}-${attempt}`;
  }
};

export const createCollection = async (label) => {
  const supabase = getIssueboardSupabaseAdmin();
  const trimmed = String(label || '').trim();
  if (!trimmed) throw new Error('A collection name is required.');
  const id = await uniqueId(supabase, trimmed);
  const { data: maxRow, error: maxError } = await supabase
    .from(TABLE)
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  throwIfError(maxError);
  const nextOrder = (maxRow?.sort_order ?? 0) + 1;
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ id, label: trimmed, sort_order: nextOrder })
    .select('*')
    .single();
  throwIfError(error);
  return { ...fromRow(data), bookCount: 0 };
};

export const renameCollection = async (id, label) => {
  const trimmed = String(label || '').trim();
  if (!trimmed) throw new Error('A collection name is required.');
  const { data, error } = await getIssueboardSupabaseAdmin()
    .from(TABLE)
    .update({ label: trimmed })
    .eq('id', id)
    .select('*')
    .maybeSingle();
  throwIfError(error);
  return data ? fromRow(data) : null;
};

export const reorderCollections = async (orderedIds) => {
  const supabase = getIssueboardSupabaseAdmin();
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from(TABLE)
        .update({ sort_order: index + 1 })
        .eq('id', id)
    )
  );
  for (const { error } of results) throwIfError(error);
  return listCollections();
};

/**
 * Deletes a collection. If it still has books, pass `reassignTo` (another collection's id) to
 * move them there first, atomically with the delete failing if that move didn't happen.
 */
export const deleteCollection = async (id, { reassignTo } = {}) => {
  const supabase = getIssueboardSupabaseAdmin();
  const { count, error: countError } = await supabase
    .from(BOOKS_TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('shelf', id);
  throwIfError(countError);
  if (count > 0) {
    if (!reassignTo) {
      const error = new Error(`${count} book${count === 1 ? '' : 's'} still use this collection.`);
      error.code = 'HAS_BOOKS';
      error.count = count;
      throw error;
    }
    if (reassignTo === id) throw new Error('Choose a different collection to move its books to.');
    const { error: moveError } = await supabase.from(BOOKS_TABLE).update({ shelf: reassignTo }).eq('shelf', id);
    throwIfError(moveError);
  }
  const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id').maybeSingle();
  throwIfError(error);
  return Boolean(data);
};
