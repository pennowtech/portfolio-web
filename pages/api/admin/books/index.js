import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { insertBook, listBooks } from '@utils/books/bookRepository';
import { isSafeRemoteCoverUrl, mirrorRemoteCover } from '@utils/books/coverStorage';

const bookSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    author: z.string().trim().min(1).max(300),
    shelf: z.string().trim().min(1).max(80).optional(),
    status: z.enum(['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference']).optional(),
    currentPage: z.coerce.number().int().min(0).optional(),
    totalPages: z.coerce.number().int().positive().optional(),
    pages: z.coerce.number().int().positive().optional(),
    rating: z.coerce.number().min(0).max(5).optional()
  })
  .passthrough();

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  try {
    if (req.method === 'GET') return res.status(200).json({ ok: true, books: await listBooks() });
    if (!requireSameOriginMutation(req, res)) return;
    const parsed = bookSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ ok: false, error: { message: 'Please check the book details.' } });
    const payload = { ...parsed.data };
    if (!payload.coverLocalPath && isSafeRemoteCoverUrl(payload.coverUrl)) {
      const mirrored = await mirrorRemoteCover(payload.coverUrl, { title: payload.title });
      if (mirrored) payload.coverLocalPath = mirrored.filename;
    }
    return res.status(201).json({ ok: true, book: await insertBook(payload) });
  } catch (error) {
    if (error?.code === '23503' && String(error.message).includes('shelf'))
      return res.status(400).json({ ok: false, error: { message: 'That collection doesn’t exist.' } });
    console.error('Books API failed:', error);
    // Admin-only route: a short cause (e.g. "fetch failed" when the database is paused) helps the owner act on it.
    const detail = String(error?.message || '').slice(0, 200) || undefined;
    return res.status(503).json({ ok: false, error: { message: 'Book storage is temporarily unavailable.', detail } });
  }
}
