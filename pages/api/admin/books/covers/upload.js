import fs from 'fs';
import formidable from 'formidable';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { COVER_MAX_BYTES, storeCoverBuffer } from '@utils/books/coverStorage';

export const config = {
  api: { bodyParser: false }
};

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!requireSameOriginMutation(req, res)) return;

  const form = formidable({ maxFileSize: COVER_MAX_BYTES });

  try {
    const [fields, files] = await form.parse(req);
    const file = files.file?.[0];

    if (!file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    if (file.size > COVER_MAX_BYTES) {
      return res.status(400).json({ error: 'File too large. Max 5MB' });
    }

    const buffer = fs.readFileSync(file.filepath);
    const title = String(fields.title?.[0] || '').slice(0, 300);
    const stored = await storeCoverBuffer(buffer, { title });
    res.status(200).json({ url: stored.url, filename: stored.filename, storedIn: stored.storedIn });
  } catch (e) {
    console.error('Cover upload error:', e);
    const status = /File too large|Invalid file type|Empty cover/i.test(e?.message || '') ? 400 : 500;
    res.status(status).json({ error: e.message || 'Upload failed' });
  }
}
