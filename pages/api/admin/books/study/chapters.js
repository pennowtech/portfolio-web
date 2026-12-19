import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import {
  deleteStudyChapter,
  listStudyChapters,
  saveStudyChapter,
  updateStudyChapter
} from '@utils/books/studyRepository';

const sourceSchema = z.object({
  sourceType: z.enum(['pdf', 'epub', 'image', 'note']).optional(),
  label: z.string().trim().min(1).max(300)
});

const createChapterSchema = z.object({
  bookId: z.string().trim().optional(),
  newBook: z
    .object({
      title: z.string().trim().min(1).max(300),
      author: z.string().trim().max(300).optional(),
      shelf: z.enum(['technical', 'philosophy', 'fiction', 'business', 'wishlist']).optional(),
      genre: z.string().trim().max(120).optional(),
      description: z.string().trim().max(2000).optional()
    })
    .optional(),
  title: z.string().trim().min(1).max(300),
  contentMd: z.string().trim().min(1),
  sources: z.array(sourceSchema).optional()
});

const updateChapterSchema = z.object({
  chapterId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(300).optional(),
  contentMd: z.string().optional()
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;

  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    if (req.method === 'GET') {
      const bookId = String(req.query.bookId || '').trim();
      if (!bookId) return res.status(400).json({ ok: false, message: 'bookId is required.' });
      const chapters = await listStudyChapters(bookId);
      return res.status(200).json({ ok: true, chapters });
    }

    if (!requireSameOriginMutation(req, res)) return;

    if (req.method === 'POST') {
      const parsed = createChapterSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ ok: false, message: 'Please provide a chapter title, content, and target book.' });
      }
      const result = await saveStudyChapter(parsed.data);
      return res.status(201).json({ ok: true, ...result });
    }

    if (req.method === 'PATCH') {
      const parsed = updateChapterSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ ok: false, message: 'Invalid chapter update.' });
      const chapter = await updateStudyChapter(parsed.data.chapterId, parsed.data);
      if (!chapter) return res.status(404).json({ ok: false, message: 'Chapter not found.' });
      return res.status(200).json({ ok: true, chapter });
    }

    if (req.method === 'DELETE') {
      const chapterId = String(req.query.chapterId || req.body?.chapterId || '').trim();
      if (!chapterId) return res.status(400).json({ ok: false, message: 'chapterId is required.' });
      const deleted = await deleteStudyChapter(chapterId);
      if (!deleted) return res.status(404).json({ ok: false, message: 'Chapter not found.' });
      return res.status(200).json({ ok: true, deleted });
    }
  } catch (error) {
    console.error('Study chapters API error:', error);
    return res.status(500).json({ ok: false, message: error.message || 'Could not process study chapter.' });
  }
}
