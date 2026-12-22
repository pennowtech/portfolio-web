// POST: books picked in a phone, tablet or Kindle browser (/admin/books/add-from-device).
// Saves each file's details to the device catalog under the chosen location name, links files
// that are already library books, and adds the ones the user ticked as new library books.
// Only details arrive here: the files stay on the device. Database only, so it works on the
// deployed site too.
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { insertBook } from '@utils/books/bookRepository';
import { linkCatalogFile, pickedFilePath, recordPickedFiles } from '@utils/books/fileCatalogRepository';

const SHELVES = ['technical', 'philosophy', 'fiction', 'business', 'wishlist'];
const STATUSES = ['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference'];
// Details may come from an AI lookup: trim overlong values rather than rejecting the whole batch.
const text = (max) =>
  z
    .string()
    .optional()
    .default('')
    .transform((v) => v.trim().slice(0, max));
const list = z
  .array(z.string())
  .optional()
  .transform((a) =>
    a
      ? a
          .map((v) => v.trim().slice(0, 600))
          .filter(Boolean)
          .slice(0, 20)
      : a
  );

const detailsSchema = z
  .object({
    description: text(8000),
    coverUrl: z
      .string()
      .optional()
      .transform((v) => (v && /^https?:\/\/\S+$/i.test(v.trim()) && v.length <= 2000 ? v.trim() : '')),
    // The file's own embedded cover, resized in the browser (used when no online cover was found).
    coverImage: z
      .string()
      .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
      .max(200000)
      .optional(),
    publisher: text(300),
    publishedYear: z.coerce.number().int().min(0).max(3000).nullable().optional(),
    totalPages: z.coerce.number().int().positive().max(100000).nullable().optional(),
    genre: text(300),
    language: text(60),
    rating: z.coerce.number().min(0).max(5).optional(),
    keyThemes: list,
    targetAudience: list,
    similarBooks: list,
    notableQuotes: list,
    whyRead: text(4000)
  })
  .partial();

const fileSchema = z.object({
  // Path inside the picked folder (Android "choose folder"), else just the file name.
  relativePath: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .refine((p) => !p.split('/').includes('..'), 'Invalid path.'),
  name: z.string().trim().min(1).max(300),
  ext: z.string().trim().toLowerCase().max(10),
  size: z.coerce.number().int().min(0).optional(),
  modifiedAt: z.string().datetime().optional(),
  title: text(500),
  author: text(500),
  isbn: text(32),
  fingerprint: z
    .string()
    .regex(/^fp1:[0-9a-f]{40}$/)
    .nullable()
    .optional(),
  // Already in the library: link this file to that book.
  bookId: z.string().trim().min(1).max(200).optional(),
  // Add as a new library book.
  add: z
    .object({
      shelf: z.enum(SHELVES),
      status: z.enum(STATUSES),
      details: detailsSchema.optional()
    })
    .optional()
});

const schema = z.object({
  device: z.object({
    label: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((l) => !/[/\\]/.test(l), 'Use a name without slashes.'),
    kind: z.enum(['phone', 'kindle', 'ereader', 'folder'])
  }),
  files: z.array(fileSchema).min(1).max(300)
});

// The page sends 25 files per request; descriptions make that up to ~250 KB.
// Room for a batch of small embedded covers (each at most ~180 KB as a data URL).
export const config = { api: { bodyParser: { sizeLimit: '6mb' } } };

const FORMAT_LABELS = { epub: 'EPUB', pdf: 'PDF', mobi: 'MOBI', azw: 'AZW', azw3: 'AZW3', kfx: 'KFX', fb2: 'FB2' };
const folderOf = (relativePath) => relativePath.split('/').slice(0, -1).join('/') || '/';

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(400).json({
      ok: false,
      error: { message: `Invalid request: ${issue?.path?.join('.') || ''} ${issue?.message || ''}`.trim() }
    });
  }
  const { device, files } = parsed.data;

  let rows;
  try {
    rows = await recordPickedFiles({ label: device.label, kind: device.kind, files });
  } catch (error) {
    console.error('Saving picked files failed:', error);
    return res.status(503).json({ ok: false, error: { message: 'Book storage is temporarily unavailable.' } });
  }

  // Per file, so one bad book doesn't lose the others.
  const results = [];
  for (const [index, file] of files.entries()) {
    const row = rows[index];
    const result = { relativePath: file.relativePath, catalogId: row?.id || null, bookId: row?.bookId || null };
    try {
      if (!row) throw new Error('Not saved to the device catalog.');
      if (file.add && !row.bookId) {
        const { details = {} } = file.add;
        const book = await insertBook({
          ...details,
          title: file.title || file.name.replace(/\.[^.]+$/, ''),
          author: file.author || 'Unknown Author',
          isbn: file.isbn,
          shelf: file.add.shelf,
          status: file.add.status,
          format: 'ebook',
          filePath: pickedFilePath(device.label, file.relativePath),
          fileName: file.name,
          fileSize: file.size,
          fileFormat: FORMAT_LABELS[file.ext] || file.ext.toUpperCase(),
          fileHash: file.fingerprint || null,
          fileSource: device.label,
          location: `${device.label} · ${folderOf(file.relativePath)}`
        });
        await linkCatalogFile(row.id, book.id);
        Object.assign(result, { bookId: book.id, added: true, title: book.title });
      } else if (file.bookId && row.bookId !== file.bookId) {
        await linkCatalogFile(row.id, file.bookId);
        Object.assign(result, { bookId: file.bookId, linked: true });
      }
    } catch (error) {
      console.error('Picked file failed:', file.relativePath, error);
      result.error = error?.message?.slice(0, 200) || 'Could not save this book.';
    }
    results.push(result);
  }
  return res.status(200).json({ ok: true, deviceLabel: device.label, results });
}
