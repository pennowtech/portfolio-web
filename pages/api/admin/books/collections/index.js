import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { createCollection, listCollections, reorderCollections } from '@utils/books/collectionsRepository';

const createSchema = z.object({ label: z.string().trim().min(1).max(80) });
const reorderSchema = z.object({ reorder: z.array(z.string().min(1).max(80)).min(1) });

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  try {
    if (req.method === 'GET') return res.status(200).json({ ok: true, collections: await listCollections() });
    if (!requireSameOriginMutation(req, res)) return;
    if (req.method === 'PATCH') {
      const parsed = reorderSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid order.' } });
      return res.status(200).json({ ok: true, collections: await reorderCollections(parsed.data.reorder) });
    }
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ ok: false, error: { message: 'Enter a name for the collection.' } });
    const collection = await createCollection(parsed.data.label);
    return res.status(201).json({ ok: true, collection });
  } catch (error) {
    console.error('Collections API failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'Collections are temporarily unavailable.' } });
  }
}
