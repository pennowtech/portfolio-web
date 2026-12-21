import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';
import { findBook, insertBook, listBooks } from './bookRepository';

const CHAPTERS_TABLE = 'book_study_chapters';

const fromChapterRow = (row) => ({
  id: row.id,
  bookId: row.book_id,
  position: Number(row.position) || 1,
  title: row.title,
  contentMd: row.content_md || '',
  sources: Array.isArray(row.sources) ? row.sources : [],
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

const cleanSources = (sources) =>
  Array.isArray(sources)
    ? sources
        .filter((s) => s && typeof s === 'object' && s.label)
        .map((s) => ({
          sourceType: ['pdf', 'epub', 'image', 'note'].includes(s.sourceType) ? s.sourceType : 'note',
          label: String(s.label).trim().slice(0, 300)
        }))
    : [];

export const listStudyChapters = async (bookId) => {
  const supabase = getIssueboardSupabaseAdmin();
  const { data, error } = await supabase
    .from(CHAPTERS_TABLE)
    .select('*')
    .eq('book_id', String(bookId))
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(fromChapterRow);
};

export const saveStudyChapter = async ({ bookId, newBook, title, contentMd, sources }) => {
  const supabase = getIssueboardSupabaseAdmin();
  let targetBook = null;

  if (bookId) {
    targetBook = await findBook(String(bookId));
    if (!targetBook) throw new Error('Target Study Book not found.');
  } else if (newBook && newBook.title?.trim()) {
    targetBook = await insertBook({
      title: newBook.title.trim(),
      author: newBook.author?.trim() || 'Sukhdeep Singh',
      shelf: newBook.shelf || 'technical',
      status: 'reading',
      bookKind: 'study_book',
      format: 'ebook',
      genre: newBook.genre?.trim() || 'Study Notes',
      totalPages: 1,
      currentPage: 1,
      description: newBook.description?.trim() || 'Personal Study Book authored from AI-assisted learning sessions.'
    });
  } else {
    throw new Error('Select an existing Study Book or provide a title for a new one.');
  }

  const existing = await listStudyChapters(targetBook.id);
  const nextPosition = existing.length > 0 ? Math.max(...existing.map((c) => c.position)) + 1 : 1;

  const { data, error } = await supabase
    .from(CHAPTERS_TABLE)
    .insert({
      book_id: targetBook.id,
      position: nextPosition,
      title: String(title || `Chapter ${nextPosition}`)
        .trim()
        .slice(0, 300),
      content_md: String(contentMd || '').trim(),
      sources: cleanSources(sources)
    })
    .select('*')
    .single();
  if (error) throw error;

  const chapters = [...existing, fromChapterRow(data)];
  return {
    book: targetBook,
    chapter: fromChapterRow(data),
    chapters
  };
};

export const updateStudyChapter = async (chapterId, { title, contentMd }) => {
  const supabase = getIssueboardSupabaseAdmin();
  const patch = {};
  if (title !== undefined) patch.title = String(title).trim().slice(0, 300);
  if (contentMd !== undefined) patch.content_md = String(contentMd);

  const { data, error } = await supabase
    .from(CHAPTERS_TABLE)
    .update(patch)
    .eq('id', String(chapterId))
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return data ? fromChapterRow(data) : null;
};

export const deleteStudyChapter = async (chapterId) => {
  const supabase = getIssueboardSupabaseAdmin();
  const { data, error } = await supabase
    .from(CHAPTERS_TABLE)
    .delete()
    .eq('id', String(chapterId))
    .select('id, book_id')
    .maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, bookId: data.book_id } : null;
};

export const listStudyBooks = async () => {
  const all = await listBooks();
  return all.filter((b) => b.bookKind === 'study_book');
};
