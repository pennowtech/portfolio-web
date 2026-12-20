import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook, patchBook } from '@utils/books/bookRepository';
import {
  BOOK_FORMATS,
  extensionOf,
  localBookFile,
  quickFingerprint,
  resolveSafePath
} from '@utils/books/library/libraryFs';
import { cloudFileNameOf, createPresignedR2Url, isR2Configured, sanitizeCloudFileName } from '@utils/books/cloudR2';
import {
  chooseCloudKey,
  findCloudDuplicate,
  removeCloudCopy,
  removeReplacedObject
} from '@utils/books/cloudDuplicates';

const schema = z.object({
  bookId: z.string().trim().min(1),
  filePath: z.string().trim().optional(),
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
  if (!parsed.success) return res.status(400).json({ ok: false, message: 'bookId is required.' });

  try {
    const book = await findBook(parsed.data.bookId);
    if (!book) return res.status(404).json({ ok: false, message: 'Book not found.' });

    const rawPath = parsed.data.filePath || book.filePath;
    if (!rawPath) return res.status(400).json({ ok: false, message: 'Book has no local file path.' });

    const safePath = resolveSafePath(rawPath, { bookFile: true });
    const { localPath, stat } = await localBookFile(safePath);
    const ext = extensionOf(safePath);
    const contentType = BOOK_FORMATS[ext]?.mime || 'application/octet-stream';
    const cleanName = sanitizeCloudFileName(path.basename(safePath));

    const duplicate = await findCloudDuplicate(book, { fileName: cleanName, fileSize: stat.size });
    if (duplicate && !parsed.data.onDuplicate)
      return res.status(409).json({
        ok: false,
        code: 'DUPLICATE',
        message: `“${duplicate.title}” is already in Cloudflare.`,
        duplicate
      });
    const replacing = duplicate && parsed.data.onDuplicate === 'replace' ? duplicate : null;
    const cloudKey = await chooseCloudKey(book, cleanName, { reuseFrom: replacing?.bookId || null });

    const uploadUrl = createPresignedR2Url({
      method: 'PUT',
      key: cloudKey,
      expiresIn: 300,
      contentType
    });

    const bytes = await readFile(localPath);
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: bytes
    });
    if (!putRes.ok) {
      const text = await putRes.text().catch(() => '');
      throw new Error(`Cloud upload failed (${putRes.status}): ${text.slice(0, 160)}`);
    }

    if (replacing) await removeCloudCopy(replacing.bookId, { keepKey: cloudKey });
    await removeReplacedObject(book, cloudKey);
    const fileHash = book.fileHash || (await quickFingerprint(localPath, stat.size));
    const updated = await patchBook(book.id, {
      fileHash,
      cloudKey,
      cloudFileName: cloudFileNameOf(cloudKey),
      cloudFileSize: stat.size,
      cloudProvider: 'r2',
      cloudUploadedAt: new Date().toISOString()
    });

    return res.status(200).json({ ok: true, book: updated });
  } catch (error) {
    console.error('Upload local book to R2 error:', error);
    return res.status(500).json({ ok: false, message: error.message || 'Could not upload local file to cloud.' });
  }
}
