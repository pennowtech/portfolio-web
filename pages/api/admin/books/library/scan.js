import { z } from 'zod';
import { requireSameOriginMutation } from '@utils/issueboard/api';
import { listBooks } from '@utils/books/bookRepository';
import {
  BOOK_FORMATS,
  DEFAULT_SCAN_EXTENSIONS,
  requireLibraryAccess,
  resolveSafePath,
  sendLibraryError
} from '@utils/books/library/libraryFs';
import { catalogCopiesByBook, recordScan } from '@utils/books/fileCatalogRepository';
import { scanLibrary } from '@utils/books/library/libraryScan';

const scanSchema = z.object({
  path: z.string().trim().min(1).max(1024),
  recursive: z.boolean().default(true),
  extensions: z
    .array(z.string().refine((ext) => Boolean(BOOK_FORMATS[ext])))
    .min(1)
    .max(20)
    .optional(),
  minSizeKb: z.coerce
    .number()
    .int()
    .min(0)
    .max(1024 * 1024)
    .default(0),
  maxFiles: z.coerce.number().int().min(1).max(10000).default(3000),
  // Device catalog: remember which files are on this device (book_files), for finding them later.
  catalog: z.boolean().default(true),
  deviceLabel: z.string().trim().max(200).optional().default(''),
  deviceKind: z.enum(['phone', 'kindle', 'ereader', 'drive', 'folder']).optional().default('folder')
});

export const config = { api: { responseLimit: '20mb' } };

export default async function handler(req, res) {
  const actor = await requireLibraryAccess(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = scanSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Please check the scan options.' } });

  // Results stream as newline-delimited JSON events (see scanLibrary) so books appear as they are found.
  // The stream starts with the first event; errors before that (bad path, phone gone) are a normal JSON error.
  let streaming = false;
  const send = (event) => {
    if (res.writableEnded || res.destroyed) return;
    if (!streaming) {
      streaming = true;
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        // no-transform: keeps Next's compression from buffering the stream until the end.
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no'
      });
    }
    res.write(`${JSON.stringify(event)}\n`);
  };
  let clientGone = false;
  res.on('close', () => {
    if (!res.writableFinished) clientGone = true; // user pressed Stop or left the page
  });

  try {
    const root = resolveSafePath(parsed.data.path);
    // The scan still works without the database (e.g. Supabase offline); it just can't flag books already saved.
    let libraryBooks = [];
    let libraryError = '';
    try {
      libraryBooks = await listBooks();
    } catch (error) {
      console.error('Library scan could not load saved books:', error);
      libraryError = 'Saved books could not be loaded, so "already in library" matching is unavailable.';
    }
    // Other known copies of library books (phone, Kindle, folders), to show next to a scanned match.
    const catalogCopies = libraryBooks.length ? await catalogCopiesByBook().catch(() => new Map()) : new Map();
    const result = await scanLibrary(
      root,
      {
        recursive: parsed.data.recursive,
        extensions: parsed.data.extensions,
        minSizeBytes: parsed.data.minSizeKb * 1024,
        maxFiles: parsed.data.maxFiles
      },
      libraryBooks,
      {
        onEvent: (event) => send(event.type === 'listed' ? { ...event, root, libraryError } : event),
        isCancelled: () => clientGone,
        catalogCopies
      }
    );
    if (clientGone) return undefined;
    send({ type: 'duplicates', duplicateGroups: result.duplicateGroups });
    let catalog = null;
    if (parsed.data.catalog) {
      const extensions = parsed.data.extensions || DEFAULT_SCAN_EXTENSIONS;
      catalog = await recordScan({
        root,
        files: result.files,
        label: parsed.data.deviceLabel,
        kind: parsed.data.deviceKind,
        complete: !result.truncated && parsed.data.recursive,
        extensions,
        minSizeBytes: parsed.data.minSizeKb * 1024
      }).catch((error) => {
        console.error('Device catalog update failed:', error);
        return { error: 'The device catalog could not be updated (is the book_files migration applied?).' };
      });
    }
    send({ type: 'done', root, scannedAt: result.scannedAt, truncated: result.truncated, catalog });
    res.end();
    return undefined;
  } catch (error) {
    if (!streaming) return sendLibraryError(res, error, 'The folder could not be scanned.');
    console.error('Library scan failed mid-way:', error);
    send({ type: 'error', message: error?.message || 'The scan stopped because of an error.' });
    res.end();
    return undefined;
  }
}
