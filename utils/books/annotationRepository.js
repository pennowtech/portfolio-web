import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';

const TABLE = 'book_annotations';

const fromRow = (row) => ({
  id: row.id,
  fileKey: row.file_key,
  bookId: row.book_id,
  kind: row.kind,
  color: row.color,
  location: row.location || {},
  quote: row.quote || '',
  note: row.note || '',
  ai: row.ai || {},
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

const throwIfError = (error) => {
  if (error) throw error;
};

export const listAnnotations = async (fileKey) => {
  const { data, error } = await getIssueboardSupabaseAdmin()
    .from(TABLE)
    .select('*')
    .eq('file_key', fileKey)
    .order('created_at', { ascending: true })
    .limit(5000);
  throwIfError(error);
  return data.map(fromRow);
};

export const insertAnnotation = async (annotation) => {
  const { data, error } = await getIssueboardSupabaseAdmin()
    .from(TABLE)
    .insert({
      file_key: annotation.fileKey,
      book_id: annotation.bookId || null,
      kind: annotation.kind,
      color: annotation.color || null,
      location: annotation.location || {},
      quote: annotation.quote || '',
      note: annotation.note || '',
      ai: annotation.ai || {}
    })
    .select('*')
    .single();
  throwIfError(error);
  return fromRow(data);
};

export const updateAnnotation = async (id, updates) => {
  const row = {};
  if (updates.color !== undefined) row.color = updates.color || null;
  if (updates.note !== undefined) row.note = updates.note;
  if (updates.ai !== undefined) row.ai = updates.ai;
  if (updates.kind !== undefined) row.kind = updates.kind;
  const { data, error } = await getIssueboardSupabaseAdmin()
    .from(TABLE)
    .update(row)
    .eq('id', id)
    .select('*')
    .maybeSingle();
  throwIfError(error);
  return data ? fromRow(data) : null;
};

export const deleteAnnotation = async (id) => {
  const { data, error } = await getIssueboardSupabaseAdmin()
    .from(TABLE)
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  throwIfError(error);
  return Boolean(data);
};

/** The library record this file belongs to (by path, then by content fingerprint). */
export const findBookForFile = async (filePath, fileKey) => {
  const supabase = getIssueboardSupabaseAdmin();
  const byPath = await supabase
    .from('books_library')
    .select('id, title, author, language')
    .eq('file_path', filePath)
    .limit(1);
  if (!byPath.error && byPath.data?.[0]) return byPath.data[0];
  const byHash = await supabase
    .from('books_library')
    .select('id, title, author, language')
    .eq('file_hash', fileKey)
    .limit(1);
  if (!byHash.error && byHash.data?.[0]) return byHash.data[0];
  return null;
};
