import path from 'node:path';
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook, patchBook } from '@utils/books/bookRepository';
import { cloudFileNameOf, isR2Configured, renameR2Object, sanitizeCloudFileName } from '@utils/books/cloudR2';
import { chooseCloudKey } from '@utils/books/cloudDuplicates';

const schema = z.object({
  bookId: z.string().trim().min(1),
  newFileName: z.string().trim().min(1).max(300)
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
    return res.status(400).json({ ok: false, message: 'Cloudflare R2 is not configured.' });
  }

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, message: 'Invalid rename request.' });

  try {
    const book = await findBook(parsed.data.bookId);
    if (!book || !book.cloudKey) {
      return res.status(404).json({ ok: false, message: 'No cloud file found for this book.' });
    }

    const oldExt = path.extname(book.cloudFileName || book.cloudKey);
    const hasExt = Boolean(path.extname(parsed.data.newFileName));
    const cleanName = sanitizeCloudFileName(hasExt ? parsed.data.newFileName : `${parsed.data.newFileName}${oldExt}`);
    // Renamed files also move out of the old per-book folders.
    const destKey = await chooseCloudKey(book, cleanName);

    await renameR2Object({ sourceKey: book.cloudKey, destKey });
    const updated = await patchBook(book.id, {
      cloudKey: destKey,
      cloudFileName: cloudFileNameOf(destKey)
    });

    return res.status(200).json({ ok: true, book: updated });
  } catch (error) {
    console.error('Rename cloud book error:', error);
    return res.status(500).json({ ok: false, message: error.message || 'Could not rename cloud file.' });
  }
}
