// Streams an e-book file to the browser for viewing (PDF/text inline) or
// download. Supports HTTP Range so the browser's PDF viewer can seek.
import { createReadStream } from 'node:fs';
import path from 'node:path';
import {
  BOOK_FORMATS,
  extensionOf,
  requireLibraryAccess,
  resolveSafePath,
  sendLibraryError,
  localBookFile
} from '@utils/books/library/libraryFs';

export const config = { api: { responseLimit: false } };

const contentDisposition = (type, fileName) => {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

export default async function handler(req, res) {
  const actor = await requireLibraryAccess(req, res);
  if (!actor) return;
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  try {
    const filePath = resolveSafePath(req.query.path, { bookFile: true });
    const { localPath, stat } = await localBookFile(filePath);
    const format = BOOK_FORMATS[extensionOf(filePath)];
    const inline = req.query.download !== '1' && ['pdf', 'text'].includes(format.viewer);
    const headers = {
      'Content-Type': format.mime,
      'Accept-Ranges': 'bytes',
      'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', path.basename(filePath)),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      // Browsers refuse to run their PDF viewer in a sandboxed document, so the sandbox is text-only.
      ...(format.viewer === 'text' ? { 'Content-Security-Policy': "default-src 'none'; sandbox" } : {})
    };

    const range = typeof req.headers.range === 'string' ? req.headers.range.match(/^bytes=(\d*)-(\d*)$/) : null;
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
      start = Math.max(0, start);
      end = Math.min(end, stat.size - 1);
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': end - start + 1
      });
      if (req.method === 'HEAD') return res.end();
      return createReadStream(localPath, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(localPath)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch (error) {
    return sendLibraryError(res, error, 'The file could not be opened.');
  }
}
