import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook, patchBook } from '@utils/books/bookRepository';
import {
  isCodespaceTransferEnabled,
  buildBookCloudKey,
  createPresignedR2Url,
  isR2Configured,
  sanitizeCloudFileName
} from '@utils/books/cloudR2';
import { findCloudDuplicate, removeCloudCopy, removeReplacedObject } from '@utils/books/cloudDuplicates';

const schema = z.object({
  bookId: z.string().trim().min(1),
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().optional(),
  confirm: z.boolean().optional(),
  // What to do when another book already has a cloud copy of this one. Unset: ask (409 DUPLICATE).
  onDuplicate: z.enum(['keep', 'replace']).optional()
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  if (!requireSameOriginMutation(req, res)) return;

  if (!isR2Configured()) {
    return res.status(400).json({
      ok: false,
      message:
        'Cloudflare R2 is not configured. Add R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET.'
    });
  }

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, message: 'Invalid upload request.' });

  try {
    const { bookId, fileName, contentType = 'application/octet-stream', fileSize, confirm, onDuplicate } = parsed.data;
    const book = await findBook(bookId);
    if (!book) return res.status(404).json({ ok: false, message: 'Book not found.' });

    const cleanName = sanitizeCloudFileName(fileName);
    const cloudKey = buildBookCloudKey(bookId, cleanName);

    if (confirm) {
      // The file is in place: now remove the copies it replaces.
      if (onDuplicate === 'replace') {
        const duplicate = await findCloudDuplicate(book, { fileName, fileSize });
        if (duplicate) await removeCloudCopy(duplicate.bookId);
      }
      await removeReplacedObject(book, cloudKey);
      const updated = await patchBook(bookId, {
        cloudKey,
        cloudFileName: cleanName,
        cloudFileSize: fileSize ?? book.cloudFileSize ?? null,
        cloudProvider: 'r2',
        cloudUploadedAt: new Date().toISOString()
      });
      return res.status(200).json({ ok: true, book: updated });
    }

    if (!onDuplicate) {
      const duplicate = await findCloudDuplicate(book, { fileName, fileSize });
      if (duplicate)
        return res.status(409).json({
          ok: false,
          code: 'DUPLICATE',
          message: `“${duplicate.title}” is already in Cloudflare.`,
          duplicate
        });
    }

    const uploadUrl = createPresignedR2Url({
      method: 'PUT',
      key: cloudKey,
      expiresIn: 300,
      contentType
    });

    return res.status(200).json({
      ok: true,
      uploadUrl: isCodespaceTransferEnabled()
        ? `/api/admin/books/cloud/transfer?${new URLSearchParams({ bookId, fileName })}`
        : uploadUrl,
      cloudKey,
      cloudFileName: cleanName,
      contentType
    });
  } catch (error) {
    console.error('R2 presign upload error:', error);
    return res.status(500).json({ ok: false, message: error.message || 'Could not create upload URL.' });
  }
}
