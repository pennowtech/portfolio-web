import path from 'path';
import fs from 'fs';
import { requireIssueboardAdminApi } from '@utils/issueboard/api';
import { readStoredCover } from '@utils/books/coverStorage';
import { COVER_IMMUTABLE_CACHE_CONTROL, isImmutableCoverFilename } from '@utils/books/coverUrls';

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { filename } = req.query;
  if (!filename || typeof filename !== 'string') {
    return res.status(400).json({ error: 'Filename is required' });
  }

  const sanitizedFilename = path.basename(filename);
  const etag = `"${sanitizedFilename}"`;

  // Short-circuit BEFORE reading from R2 or disk when the browser already has
  // this immutable/matching ETag cached.
  if (req.headers['if-none-match'] === etag && isImmutableCoverFilename(sanitizedFilename)) {
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', COVER_IMMUTABLE_CACHE_CONTROL);
    return res.status(304).end();
  }

  try {
    const cover = await readStoredCover(sanitizedFilename);
    if (!cover) {
      return res.status(404).json({ error: 'Cover image not found' });
    }
    if (cover.unsupported) {
      return res.status(415).json({ error: 'Unsupported cover image format' });
    }

    if (req.headers['if-none-match'] === cover.etag) {
      res.setHeader('ETag', cover.etag);
      res.setHeader('Cache-Control', COVER_IMMUTABLE_CACHE_CONTROL);
      return res.status(304).end();
    }

    res.writeHead(200, {
      'Content-Type': cover.contentType,
      'Content-Length': cover.contentLength,
      'Cache-Control': COVER_IMMUTABLE_CACHE_CONTROL,
      ETag: cover.etag,
      'X-Content-Type-Options': 'nosniff'
    });

    if (cover.source === 'r2') {
      return res.end(cover.buffer);
    }

    const readStream = fs.createReadStream(cover.filePath);
    readStream.pipe(res);
  } catch (err) {
    console.error('Error serving book cover:', err);
    res.status(500).json({ error: 'Failed to read cover image' });
  }
}
