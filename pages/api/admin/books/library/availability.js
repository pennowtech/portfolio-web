// Which saved book files can be opened right now (device plugged in, folder
// synced, site running locally). Used to show "Read" only where it will work.
import fs from 'node:fs/promises';
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { isLibraryFileAccessEnabled, resolveSafePath } from '@utils/books/library/libraryFs';
import { isPhonePath, listPhones, parsePhonePath } from '@utils/books/library/phoneStorage';

const schema = z.object({ paths: z.array(z.string().min(1).max(1024)).max(5000) });

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid request.' } });
  if (!isLibraryFileAccessEnabled()) return res.status(200).json({ ok: true, enabled: false, available: [] });

  // Phone books: available while that phone is connected (checking every file over MTP would be slow).
  const unique = [...new Set(parsed.data.paths)];
  const phonePaths = unique.filter(isPhonePath);
  const phones = phonePaths.length ? await listPhones().catch(() => []) : [];
  const connected = new Set(phones.map((p) => `${p.transport}|${p.id}`));
  const phoneAvailable = phonePaths.filter((p) => {
    try {
      const { transport, device } = parsePhonePath(p);
      return connected.has(`${transport}|${device}`);
    } catch {
      return false;
    }
  });
  const checks = await Promise.all(
    unique
      .filter((p) => !isPhonePath(p))
      .map(async (input) => {
        try {
          const stat = await fs.stat(resolveSafePath(input, { bookFile: true }));
          return stat.isFile() ? input : null;
        } catch {
          return null;
        }
      })
  );
  return res.status(200).json({ ok: true, enabled: true, available: [...checks.filter(Boolean), ...phoneAvailable] });
}
