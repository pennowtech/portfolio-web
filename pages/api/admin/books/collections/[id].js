import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { deleteCollection, renameCollection } from '@utils/books/collectionsRepository';

const patchSchema = z.object({ label: z.string().trim().min(1).max(80) });

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!['PATCH', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'PATCH, DELETE');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!id) return res.status(400).json({ ok: false, error: { message: 'Collection id is required.' } });
  try {
    if (req.method === 'DELETE') {
      const reassignTo = typeof req.body?.reassignTo === 'string' ? req.body.reassignTo.trim() : '';
      try {
        const deleted = await deleteCollection(id, { reassignTo: reassignTo || undefined });
        return deleted
          ? res.status(200).json({ ok: true })
          : res.status(404).json({ ok: false, error: { message: 'Collection not found.' } });
      } catch (error) {
        if (error.code === 'HAS_BOOKS')
          return res
            .status(409)
            .json({ ok: false, error: { code: 'HAS_BOOKS', message: error.message, count: error.count } });
        throw error;
      }
    }
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ ok: false, error: { message: 'Enter a name for the collection.' } });
    const collection = await renameCollection(id, parsed.data.label);
    return collection
      ? res.status(200).json({ ok: true, collection })
      : res.status(404).json({ ok: false, error: { message: 'Collection not found.' } });
  } catch (error) {
    console.error('Collection API failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'Collections are temporarily unavailable.' } });
  }
}
