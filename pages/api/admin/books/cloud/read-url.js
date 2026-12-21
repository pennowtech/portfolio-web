import { requireIssueboardAdminApi } from '@utils/issueboard/api';
import { findBook, listBooks } from '@utils/books/bookRepository';
import { isCodespaceTransferEnabled, createPresignedR2Url, isR2Configured } from '@utils/books/cloudR2';
import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';

// Every copy of the book the server might open itself: its own path, then copies seen on drives,
// folders and phones (catalog). The reader opens the first one that's reachable before using the cloud.
const localCopies = async (book) => {
  const { data } = await getIssueboardSupabaseAdmin()
    .from('book_files')
    .select('path, missing')
    .eq('book_id', book.id)
    .eq('missing', false)
    .limit(20);
  const paths = [book.filePath, ...(data || []).map((r) => r.path)].filter((p) => p && !/^picked:\/\//i.test(p));
  // Files on a disk open faster than files that must be copied off a phone first.
  return [...new Set(paths)].sort((a, b) => /^(adb|mtp):/i.test(a) - /^(adb|mtp):/i.test(b));
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    const bookId = String(req.query.bookId || '').trim();
    const filePath = String(req.query.path || '').trim();

    let book = bookId ? await findBook(bookId) : null;
    if (!book && filePath) {
      const all = await listBooks();
      book = all.find((b) => b.filePath === filePath) || null;
    }

    const localPaths = book ? await localCopies(book).catch(() => []) : [];
    if (!book || !book.cloudKey) {
      // bookId lets the reader offer to upload the file when the book exists but has no cloud copy yet.
      return res
        .status(404)
        .json({ ok: false, message: 'No cloud file available for this book.', bookId: book?.id || null, localPaths });
    }
    if (!isR2Configured()) {
      return res.status(400).json({ ok: false, message: 'Cloudflare R2 is not configured.' });
    }

    const url = createPresignedR2Url({ method: 'GET', key: book.cloudKey, expiresIn: 300 });
    return res.status(200).json({
      ok: true,
      url: isCodespaceTransferEnabled()
        ? `/api/admin/books/cloud/transfer?${new URLSearchParams({ bookId: book.id })}`
        : url,
      fileName: book.cloudFileName || book.title,
      book,
      localPaths
    });
  } catch (error) {
    console.error('R2 read URL error:', error);
    return res.status(500).json({ ok: false, message: error.message || 'Could not generate cloud read URL.' });
  }
}
