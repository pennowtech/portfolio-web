import { createCategory, listCategories } from '@utils/issueboard/categoryService';
import { getProjectByKey } from '@utils/issueboard/projectService';
import {
  allowIssueboardMethods,
  consumeIssueboardRateLimit,
  issueboardRequestId,
  requireIssueboardAdminApi,
  requireSameOriginMutation
} from '@utils/issueboard/api';
import { isIssueboardSupabaseConfigured, normalizeIssueboardDatastoreError } from '@utils/issueboard/supabaseAdmin';
import { createCategorySchema, validationErrorResponse } from '@utils/issueboard/validation';

const projectKeyPattern = /^[A-Z][A-Z0-9]{1,9}$/;

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor || !allowIssueboardMethods(req, res, ['GET', 'POST'])) return;
  const requestId = issueboardRequestId(req);
  res.setHeader('X-Request-Id', requestId);

  if (!isIssueboardSupabaseConfigured()) {
    return res.status(503).json({
      ok: false,
      requestId,
      error: { code: 'DATASTORE_UNAVAILABLE', message: 'Issue management storage is not configured.' }
    });
  }

  const projectKey = String(req.query.projectKey || '')
    .trim()
    .toUpperCase();
  if (!projectKeyPattern.test(projectKey)) {
    return res
      .status(400)
      .json({ ok: false, requestId, error: { code: 'VALIDATION_ERROR', message: 'Invalid project key.' } });
  }

  if (req.method === 'GET') {
    try {
      const project = await getProjectByKey(projectKey);
      if (!project) {
        return res
          .status(404)
          .json({ ok: false, requestId, error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found.' } });
      }
      const categories = await listCategories(project.id);
      return res.status(200).json({ ok: true, requestId, categories });
    } catch (error) {
      const normalized = normalizeIssueboardDatastoreError(error);
      return res
        .status(normalized.status)
        .json({ ok: false, requestId, error: { code: normalized.code, message: normalized.message } });
    }
  }

  if (!requireSameOriginMutation(req, res)) return;
  const parsed = createCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, requestId, error: validationErrorResponse(parsed.error) });
  }

  try {
    const allowed = await consumeIssueboardRateLimit({
      actor: actor.email,
      operation: 'categories:create',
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
    const category = await createCategory(projectKey, parsed.data, actor.email);
    if (!category) {
      return res
        .status(404)
        .json({ ok: false, requestId, error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found.' } });
    }
    return res.status(201).json({ ok: true, requestId, category });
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
