// GET  ?path=<file>  -> { fileKey, book, annotations } for the opened e-book
// POST { fileKey, bookId?, kind, color?, location, quote?, note?, ai? } -> created annotation
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBookForFile, insertAnnotation, listAnnotations } from '@utils/books/annotationRepository';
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
  fileKey: z.string().regex(/^fp1:[0-9a-f]{40}$/),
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
    const actor = await requireLibraryAccess(req, res);
    if (!actor) return;
    try {
      const filePath = resolveSafePath(req.query.path, { bookFile: true });
      const { localPath, stat } = await localBookFile(filePath);
      const fileKey = await quickFingerprint(localPath, stat.size);
      const [book, annotations] = await Promise.all([
        findBookForFile(filePath, fileKey).catch(() => null),
        listAnnotations(fileKey)
      ]);
      return res.status(200).json({ ok: true, fileKey, book, annotations });
    } catch (error) {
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
