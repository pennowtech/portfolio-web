import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook, patchBook, removeBook } from '@utils/books/bookRepository';
import { deleteR2Object, isR2Configured } from '@utils/books/cloudR2';
import {
  decodeImageDataUri,
  isSafeRemoteCoverUrl,
  mirrorRemoteCover,
  storeCoverBuffer
} from '@utils/books/coverStorage';

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    author: z.string().trim().min(1).max(300).optional(),
    shelf: z.string().trim().min(1).max(80).optional(),
    status: z.enum(['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference']).optional(),
    currentPage: z.coerce.number().int().min(0).optional(),
    totalPages: z.coerce.number().int().positive().optional(),
    pages: z.coerce.number().int().positive().optional(),
    rating: z.coerce.number().min(0).max(5).optional()
  })
  .passthrough()
  .refine((value) => Object.keys(value).length > 0);

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!['GET', 'PATCH', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PATCH, DELETE');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  const id = Array.isArray(req.query.bookId) ? req.query.bookId[0] : req.query.bookId;
  if (!id) return res.status(400).json({ ok: false, error: { message: 'Book id is required.' } });
  try {
    if (req.method === 'GET') {
      const book = await findBook(id);
      return book
        ? res.status(200).json({ ok: true, book })
        : res.status(404).json({ ok: false, error: { message: 'Book not found.' } });
    }
    if (!requireSameOriginMutation(req, res)) return;
    if (req.method === 'DELETE') {
      const existing = await findBook(id);
      const deleted = await removeBook(id);
      if (!deleted) return res.status(404).json({ ok: false, error: { message: 'Book not found.' } });
      // Its Cloudflare copy goes too, or it lingers in the bucket with no book (and looks like a duplicate).
      let cloudDeleted = false;
      if (existing?.cloudKey && isR2Configured())
        cloudDeleted = await deleteR2Object({ key: existing.cloudKey })
          .then(() => true)
          .catch((error) => {
            console.warn('Cloud copy of a deleted book was not removed:', error.message);
            return false;
          });
      return res.status(200).json({ ok: true, cloudDeleted });
    }
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ ok: false, error: { message: 'Please check the book details.' } });
    const updates = { ...parsed.data };
    if (updates.coverLocalPath === undefined) {
      if (typeof updates.coverUrl === 'string' && isSafeRemoteCoverUrl(updates.coverUrl)) {
        const existing = await findBook(id);
        if (existing && updates.coverUrl.trim() !== String(existing.coverUrl || '').trim()) {
          const mirrored = await mirrorRemoteCover(updates.coverUrl, { title: updates.title || existing.title });
          if (mirrored) updates.coverLocalPath = mirrored.filename;
        }
      } else if (typeof updates.coverImage === 'string' && updates.coverImage.trim().startsWith('data:image/')) {
        const inlineBytes = decodeImageDataUri(updates.coverImage);
        if (inlineBytes) {
          const title = updates.title || (await findBook(id))?.title;
          const stored = await storeCoverBuffer(inlineBytes, { title }).catch(() => null);
          if (stored) updates.coverLocalPath = stored.filename;
        }
      }
    }
    const book = await patchBook(id, updates);
    return book
      ? res.status(200).json({ ok: true, book })
      : res.status(404).json({ ok: false, error: { message: 'Book not found.' } });
  } catch (error) {
    if (error?.code === '23503' && String(error.message).includes('shelf'))
      return res.status(400).json({ ok: false, error: { message: 'That collection doesn’t exist.' } });
    console.error('Book API failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'Book storage is temporarily unavailable.' } });
  }
}
