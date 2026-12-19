import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { deleteAnnotation, updateAnnotation } from '@utils/books/annotationRepository';

const updateSchema = z
  .object({
    kind: z.enum(['highlight', 'note', 'translation', 'word']).optional(),
    color: z.enum(['yellow', 'green', 'blue', 'pink', 'purple']).nullable().optional(),
    note: z.string().max(20000).optional(),
    ai: z.record(z.string(), z.unknown()).optional()
  })
  .refine((value) => Object.keys(value).length > 0);

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!['PATCH', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'PATCH, DELETE');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const id = typeof req.query.id === 'string' ? req.query.id : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ ok: false, error: { message: 'Invalid id.' } });
  try {
    if (req.method === 'DELETE') {
      return (await deleteAnnotation(id))
        ? res.status(200).json({ ok: true })
        : res.status(404).json({ ok: false, error: { message: 'Annotation not found.' } });
    }
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid update.' } });
    const annotation = await updateAnnotation(id, parsed.data);
    return annotation
      ? res.status(200).json({ ok: true, annotation })
      : res.status(404).json({ ok: false, error: { message: 'Annotation not found.' } });
  } catch (error) {
    console.error('Annotation update failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'Annotation storage is unavailable.' } });
  }
}
