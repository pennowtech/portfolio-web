// GET  -> the device catalog (every e-book file seen on phones, Kindles, drives, folders).
// POST { id, shelf?, status? } -> adds that file to the library as a book and links it.
// Reads the database only, so it works without the device connected (and on the deployed site).
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { insertBook } from '@utils/books/bookRepository';
import { findCatalogFile, linkCatalogFile, listCatalog } from '@utils/books/fileCatalogRepository';
import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';

const addSchema = z.object({
  id: z.string().uuid(),
  shelf: z.enum(['technical', 'philosophy', 'fiction', 'business', 'wishlist']).optional(),
  status: z.enum(['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference']).optional()
});

const FORMAT_LABELS = {
  epub: 'EPUB',
  pdf: 'PDF',
  mobi: 'MOBI',
  azw: 'AZW',
  azw3: 'AZW3',
  kfx: 'KFX',
  fb2: 'FB2',
  djvu: 'DjVu',
  cbz: 'CBZ',
  cbr: 'CBR'
};

export const config = { api: { responseLimit: '30mb' } };

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  try {
    if (req.method === 'GET') {
      const files = await listCatalog();
      // Which linked books already have a Cloudflare copy (lets the page offer Read instead of Upload).
      const { data: inCloud } = await getIssueboardSupabaseAdmin()
        .from('books_library')
        .select('id, cloud_key, cloud_file_name')
        .not('cloud_key', 'is', null);
      const cloud = new Map((inCloud || []).map((b) => [b.id, b]));
      return res.status(200).json({
        ok: true,
        files: files.map((f) =>
          cloud.has(f.bookId)
            ? { ...f, cloudKey: cloud.get(f.bookId).cloud_key, cloudFileName: cloud.get(f.bookId).cloud_file_name }
            : f
        )
      });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
    }
    if (!requireSameOriginMutation(req, res)) return;
    const parsed = addSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid request.' } });
    const row = await findCatalogFile(parsed.data.id);
    if (!row) return res.status(404).json({ ok: false, error: { message: 'File not found in the catalog.' } });
    if (row.book_id) return res.status(409).json({ ok: false, error: { message: 'Already in the library.' } });
    const book = await insertBook({
      title: row.title || row.name.replace(/\.[^.]+$/, ''),
      author: row.author || 'Unknown Author',
      shelf: parsed.data.shelf || 'wishlist',
      status: parsed.data.status || 'shelved',
      format: 'ebook',
      isbn: row.isbn || '',
      filePath: row.path,
      fileName: row.name,
      fileSize: row.size === null ? undefined : Number(row.size),
      fileFormat: FORMAT_LABELS[row.ext] || row.ext.toUpperCase(),
      fileHash: row.fingerprint,
      fileSource: row.device_label,
      location: `${row.device_label} · ${row.relative_path.split('/').slice(0, -1).join('/') || '/'}`
    });
    await linkCatalogFile(row.id, book.id);
    return res.status(201).json({ ok: true, book });
  } catch (error) {
    console.error('Device catalog request failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'The device catalog is unavailable.' } });
  }
}
