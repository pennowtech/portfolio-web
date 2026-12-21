// Serves one entry of an EPUB archive: /api/admin/books/library/epub/<base64url(file path)>/<entry path>.
// Encoding the book in the path (not the query) lets relative links inside a
// chapter (images, CSS, the next chapter) resolve naturally. Scripts are
// blocked by CSP; the reader also frames this without allow-scripts.
import path from 'node:path';
import { withZip } from '@utils/books/library/zipReader';
import {
  extensionOf,
  requireLibraryAccess,
  resolveSafePath,
  sendLibraryError,
  localBookFile
} from '@utils/books/library/libraryFs';

const MIME = {
  '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.ncx': 'application/xml; charset=utf-8',
  '.opf': 'application/xml; charset=utf-8'
};

export default async function handler(req, res) {
  const [encoded, ...entryParts] = Array.isArray(req.query.slug) ? req.query.slug : [];
  const actor = await requireLibraryAccess(req, res, Buffer.from(encoded || '', 'base64url').toString('utf8'));
  if (!actor) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  const entry = entryParts.join('/');
  if (!encoded || !entry) return res.status(400).json({ ok: false, error: { message: 'Missing book or entry.' } });
  try {
    const filePath = resolveSafePath(Buffer.from(encoded, 'base64url').toString('utf8'), { bookFile: true });
    if (extensionOf(filePath) !== 'epub')
      return res.status(415).json({ ok: false, error: { message: 'Not an EPUB file.' } });
    const { localPath } = await localBookFile(filePath);
    const data = await withZip(localPath, (zip) => zip.read(entry));
    if (!data) return res.status(404).json({ ok: false, error: { message: 'Not found in this EPUB.' } });
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(entry).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self' data:; script-src 'none'; object-src 'none'; style-src 'self' 'unsafe-inline' data:; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'self'"
    });
    return res.end(data);
  } catch (error) {
    return sendLibraryError(res, error, 'The EPUB entry could not be read.');
  }
}
