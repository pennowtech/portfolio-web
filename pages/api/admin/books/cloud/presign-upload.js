import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook, listBooks, patchBook } from '@utils/books/bookRepository';
import {
  cloudFileNameOf,
  createPresignedR2Url,
  isBookCloudKey,
  isCodespaceTransferEnabled,
  isR2Configured,
  r2ObjectExists,
  signTransfer
} from '@utils/books/cloudR2';
import {
  chooseCloudKey,
  findCloudDuplicate,
  removeCloudCopy,
  removeReplacedObject
} from '@utils/books/cloudDuplicates';

const schema = z.object({
  bookId: z.string().trim().min(1),
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().optional(),
  confirm: z.boolean().optional(),
  // On confirm: the key the upload was signed for.
  cloudKey: z.string().trim().max(400).optional(),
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
    const {
      bookId,
      fileName,
      contentType = 'application/octet-stream',
      fileSize,
      confirm,
      onDuplicate,
      cloudKey
    } = parsed.data;
    const book = await findBook(bookId);
    if (!book) return res.status(404).json({ ok: false, message: 'Book not found.' });

    // "Replace" may take over the other book's file name; anything else gets a free name.
    const replacing = onDuplicate === 'replace' ? await findCloudDuplicate(book, { fileName, fileSize }) : null;

    if (confirm) {
      // The key chosen when the upload was signed; check it's a book key that's free for this book and holds the file.
      const owner = cloudKey && (await listBooks()).find((b) => b.id !== bookId && b.cloudKey === cloudKey);
      if (!isBookCloudKey(cloudKey) || (owner && owner.id !== replacing?.bookId))
        return res.status(400).json({ ok: false, message: 'Invalid cloud file name.' });
      if (!(await r2ObjectExists(cloudKey)))
        return res.status(409).json({ ok: false, message: 'The upload did not arrive in Cloudflare. Try again.' });
      // The file is in place: now remove the copies it replaces.
      if (replacing) await removeCloudCopy(replacing.bookId, { keepKey: cloudKey });
      await removeReplacedObject(book, cloudKey);
      const updated = await patchBook(bookId, {
        cloudKey,
        cloudFileName: cloudFileNameOf(cloudKey),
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

    const key = await chooseCloudKey(book, fileName, { reuseFrom: replacing?.bookId || null });
    const uploadUrl = isCodespaceTransferEnabled()
      ? `/api/admin/books/cloud/transfer?${new URLSearchParams({ bookId, key, token: signTransfer({ bookId, key }) })}`
      : createPresignedR2Url({ method: 'PUT', key, expiresIn: 300, contentType });

    return res.status(200).json({
      ok: true,
      uploadUrl,
      cloudKey: key,
      cloudFileName: cloudFileNameOf(key),
      contentType
    });
  } catch (error) {
    console.error('R2 presign upload error:', error);
    return res.status(500).json({ ok: false, message: error.message || 'Could not create upload URL.' });
  }
}
