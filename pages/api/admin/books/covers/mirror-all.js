import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { listBooks, patchBook } from '@utils/books/bookRepository';
import { isR2Configured } from '@utils/books/cloudR2';
import {
  decodeImageDataUri,
  isSafeRemoteCoverUrl,
  mirrorRemoteCover,
  readLocalCoverFile,
  storeCoverBuffer,
  storedCoverExists
} from '@utils/books/coverStorage';

/**
 * Admin-only backfill endpoint that ensures ALL existing book covers are stored
 * in private Cloudflare R2 (or local disk when R2 is not configured) under
 * content-hashed immutable filenames and saved in cover_local_path.
 *
 * Checks, in order:
 * 1. Existing coverLocalPath already in R2 -> skip (already mirrored)
 * 2. Local file on disk (coverLocalPath) -> upload bytes to R2
 * 3. Remote coverUrl (http/https) -> download and upload bytes to R2
 * 4. Inline AI-generated / embedded coverImage (data:image/...) -> decode and upload to R2
 */
export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;

  try {
    const books = await listBooks();
    const r2Enabled = isR2Configured();
    const results = {
      total: books.length,
      r2Enabled,
      mirrored: 0,
      mirroredFromLocal: 0,
      mirroredFromUrl: 0,
      mirroredFromInline: 0,
      alreadyStored: 0,
      noCover: 0,
      failed: 0,
      details: []
    };

    for (const book of books) {
      // 1. Already present in the primary store (R2 when configured, else local disk).
      if (book.coverLocalPath && (await storedCoverExists(book.coverLocalPath))) {
        results.alreadyStored += 1;
        continue;
      }

      let stored = null;
      let source = null;

      // 2. Local file on disk (uploaded or previously downloaded) -> push to R2.
      if (book.coverLocalPath) {
        const localBytes = readLocalCoverFile(book.coverLocalPath);
        if (localBytes) {
          try {
            stored = await storeCoverBuffer(localBytes, { title: book.title });
            source = 'local';
          } catch {
            stored = null;
          }
        }
      }

      // 3. Remote coverUrl -> download safely and push to R2.
      if (!stored && book.coverUrl && isSafeRemoteCoverUrl(book.coverUrl)) {
        stored = await mirrorRemoteCover(book.coverUrl, { title: book.title });
        if (stored) source = 'url';
      }

      // 4. Inline AI-generated / base64 coverImage -> decode and push to R2.
      if (!stored && book.coverImage) {
        const inlineBytes = decodeImageDataUri(book.coverImage);
        if (inlineBytes) {
          try {
            stored = await storeCoverBuffer(inlineBytes, { title: book.title });
            source = 'inline';
          } catch {
            stored = null;
          }
        }
      }

      if (!stored) {
        const hadAnySource = Boolean(book.coverLocalPath || book.coverUrl || book.coverImage);
        if (hadAnySource) {
          results.failed += 1;
          results.details.push({ id: book.id, title: book.title, status: 'failed' });
        } else {
          results.noCover += 1;
        }
        continue;
      }

      await patchBook(book.id, { coverLocalPath: stored.filename });
      results.mirrored += 1;
      if (source === 'local') results.mirroredFromLocal += 1;
      if (source === 'url') results.mirroredFromUrl += 1;
      if (source === 'inline') results.mirroredFromInline += 1;
      results.details.push({ id: book.id, title: book.title, status: 'mirrored', source, storedIn: stored.storedIn });
    }

    return res.status(200).json({ ok: true, ...results });
  } catch (error) {
    console.error('Cover mirror backfill failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'Could not mirror covers right now.' } });
  }
}
