import { readEmbeddedCover } from '@utils/books/library/ebookMetadata';
import { requireLibraryAccess, resolveSafePath, sendLibraryError, localBookFile } from '@utils/books/library/libraryFs';

export default async function handler(req, res) {
  const actor = await requireLibraryAccess(req, res);
  if (!actor) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  try {
    const filePath = resolveSafePath(req.query.path, { bookFile: true });
    const { localPath } = await localBookFile(filePath);
    const cover = await readEmbeddedCover(localPath);
    if (!cover) return res.status(404).json({ ok: false, error: { message: 'No embedded cover.' } });
    res.writeHead(200, {
      'Content-Type': cover.mimetype,
      'Content-Length': cover.buffer.length,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.end(cover.buffer);
  } catch (error) {
    return sendLibraryError(res, error, 'The cover could not be read.');
  }
}
