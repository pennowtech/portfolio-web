import { pipeline } from 'node:stream/promises';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook } from '@utils/books/bookRepository';
import { createPresignedR2Url, isBookCloudKey, isCodespaceTransferEnabled, verifyTransfer } from '@utils/books/cloudR2';

export const config = { api: { bodyParser: false, responseLimit: false } };

// Keep temporary Codespace origins out of the production bucket's browser allowlist.
export default async function handler(req, res) {
  if (!isCodespaceTransferEnabled()) return res.status(404).end();
  if (!(await requireIssueboardAdminApi(req, res))) return;
  const {
    method,
    query: { bookId, key: uploadKey, token }
  } = req;
  if (!['GET', 'PUT'].includes(method)) return res.status(405).end();
  const upload = method === 'PUT';
  if (upload && !requireSameOriginMutation(req, res)) return;
  if (typeof bookId !== 'string') return res.status(400).end();
  // Uploads write only the key the presign step chose and signed for this book.
  if (upload && !(isBookCloudKey(uploadKey) && verifyTransfer({ bookId, key: uploadKey, token })))
    return res.status(403).end();

  try {
    const book = await findBook(bookId);
    if (!book || (!upload && !book.cloudKey)) return res.status(404).end();
    const key = upload ? uploadKey : book.cloudKey;
    const contentType = upload ? req.headers['content-type'] || 'application/octet-stream' : '';
    const url = createPresignedR2Url({ method, key, contentType, expiresIn: 300 });
    const headers = {};
    if (upload) {
      if (!req.headers['content-length']) return res.status(411).end();
      headers['content-type'] = contentType;
      headers['content-length'] = req.headers['content-length'];
    } else if (req.headers.range) headers.range = req.headers.range;
    const upstream = await fetch(url, { method, headers, ...(upload && { body: req, duplex: 'half' }) });
    if (!upstream.ok || upload) {
      await upstream.body?.cancel();
      return res.status(upstream.status).end();
    }
    res.status(upstream.status);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment');
    for (const name of ['content-range', 'accept-ranges']) {
      if (upstream.headers.has(name)) res.setHeader(name, upstream.headers.get(name));
    }
    await pipeline(upstream.body, res);
  } catch {
    if (!res.headersSent) res.status(502).end();
    else res.destroy();
  }
}
