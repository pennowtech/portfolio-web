// GET  ?path=<file>  -> { fileKey, book, annotations } for the opened e-book
// POST { fileKey, bookId?, kind, color?, location, quote?, note?, ai? } -> created annotation
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBookForFile, insertAnnotation, listAnnotations } from '@utils/books/annotationRepository';
import { findBook, listBooks } from '@utils/books/bookRepository';
import {
  quickFingerprint,
  requireLibraryAccess,
  resolveSafePath,
  sendLibraryError,
  localBookFile
} from '@utils/books/library/libraryFs';

const annotationKindSchema = z.enum(['highlight', 'note', 'translation', 'word']);
const annotationColorSchema = z.enum(['yellow', 'green', 'blue', 'pink', 'purple']).nullable();

const locationSchema = z
  .object({
    format: z.enum(['epub', 'pdf']),
    entry: z.string().max(1000).optional(),
    page: z.number().int().min(1).max(100000).optional(),
    start: z.number().int().min(0).optional(),
    end: z.number().int().min(0).optional(),
    prefix: z.string().max(200).optional(),
    suffix: z.string().max(200).optional(),
    label: z.string().max(300).optional()
  })
  .strict();

const createSchema = z.object({
  fileKey: z.string().regex(/^(fp1:[0-9a-f]{40}|book:[a-zA-Z0-9_-]+)$/),
  bookId: z.string().max(200).nullable().optional(),
  kind: annotationKindSchema,
  color: annotationColorSchema.optional(),
  location: locationSchema,
  quote: z.string().max(5000).optional(),
  note: z.string().max(20000).optional(),
  ai: z.record(z.string(), z.unknown()).optional()
});

export const config = { api: { bodyParser: { sizeLimit: '256kb' } } };

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const actor = await requireIssueboardAdminApi(req, res);
    if (!actor) return;
    try {
      const bookIdParam = String(req.query.bookId || '').trim();
      const rawPath = String(req.query.path || '').trim();

      if (rawPath) {
        try {
          const libActor = await requireLibraryAccess(req, res);
          if (!libActor) return;
          const filePath = resolveSafePath(rawPath, { bookFile: true });
          const { localPath, stat } = await localBookFile(filePath);
          const fileKey = await quickFingerprint(localPath, stat.size);
          const [book, annotations] = await Promise.all([
            findBookForFile(filePath, fileKey).catch(() => null),
            listAnnotations(fileKey)
          ]);
          return res.status(200).json({ ok: true, fileKey, book, annotations });
        } catch {
          // Fall through to cloud/DB lookup if local file is unavailable on this device
        }
      }

      let book = bookIdParam ? await findBook(bookIdParam) : null;
      if (!book && rawPath) {
        const all = await listBooks();
        book = all.find((b) => b.filePath === rawPath) || null;
      }
      if (!book) {
        return res.status(404).json({ ok: false, error: { message: 'Book annotations could not be resolved.' } });
      }
      const fileKey = book.fileHash || `book:${book.id}`;
      const annotations = await listAnnotations(fileKey);
      return res.status(200).json({ ok: true, fileKey, book, annotations });
    } catch (error) {
      // Supabase timeouts arrive as a DOMException with a numeric code; they aren't file errors.
      if (
        error?.name === 'TimeoutError' ||
        error?.name === 'AbortError' ||
        /fetch failed/i.test(error?.message || '')
      ) {
        console.warn('Annotations load timed out:', error?.message);
        return res
          .status(503)
          .json({ ok: false, error: { message: 'The database took too long to answer. Try again.' } });
      }
      if (error?.code || error?.status) return sendLibraryError(res, error, 'Annotations could not be loaded.');
      console.error('Annotations load failed:', error);
      return res.status(503).json({ ok: false, error: { message: 'Annotation storage is unavailable.' } });
    }
  }

  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid annotation.' } });
  try {
    return res.status(201).json({ ok: true, annotation: await insertAnnotation(parsed.data) });
  } catch (error) {
    console.error('Annotation save failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'The annotation could not be saved.' } });
  }
}
