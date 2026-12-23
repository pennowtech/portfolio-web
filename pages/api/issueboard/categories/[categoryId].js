import { deleteCategory, updateCategory } from '@utils/issueboard/categoryService';
import {
  allowIssueboardMethods,
  consumeIssueboardRateLimit,
  issueboardRequestId,
  requireIssueboardAdminApi,
  requireSameOriginMutation
} from '@utils/issueboard/api';
import { isIssueboardSupabaseConfigured, normalizeIssueboardDatastoreError } from '@utils/issueboard/supabaseAdmin';
import { updateCategorySchema, validationErrorResponse } from '@utils/issueboard/validation';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor || !allowIssueboardMethods(req, res, ['PATCH', 'DELETE'])) return;
  const requestId = issueboardRequestId(req);
  res.setHeader('X-Request-Id', requestId);

  if (!isIssueboardSupabaseConfigured()) {
    return res.status(503).json({
      ok: false,
      requestId,
      error: { code: 'DATASTORE_UNAVAILABLE', message: 'Issue management storage is not configured.' }
    });
  }

  if (!requireSameOriginMutation(req, res)) return;

  const categoryId = String(req.query.categoryId || '');
  if (!uuidPattern.test(categoryId)) {
    return res
      .status(400)
      .json({ ok: false, requestId, error: { code: 'VALIDATION_ERROR', message: 'Invalid category id.' } });
  }

  try {
    const allowed = await consumeIssueboardRateLimit({
      actor: actor.email,
      operation: 'categories:mutate',
      limit: 30,
      windowSeconds: 60
    });
    if (!allowed) {
      return res.status(429).json({
        ok: false,
        requestId,
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again shortly.' }
      });
    }

    if (req.method === 'DELETE') {
      const deleted = await deleteCategory(categoryId, actor.email);
      if (!deleted) {
        return res
          .status(404)
          .json({ ok: false, requestId, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found.' } });
      }
      return res.status(200).json({ ok: true, requestId });
    }

    const parsed = updateCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, requestId, error: validationErrorResponse(parsed.error) });
    }
    const category = await updateCategory(categoryId, parsed.data, actor.email);
    if (!category) {
      return res
        .status(404)
        .json({ ok: false, requestId, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found.' } });
    }
    return res.status(200).json({ ok: true, requestId, category });
  } catch (error) {
    if (error.code === 'CATEGORY_EXISTS') {
      return res.status(409).json({
        ok: false,
        requestId,
        error: { code: 'CATEGORY_EXISTS', message: 'A category with this name already exists in this project.' }
      });
    }
    const normalized = normalizeIssueboardDatastoreError(error);
    return res
      .status(normalized.status)
      .json({ ok: false, requestId, error: { code: normalized.code, message: normalized.message } });
  }
}
