import { z } from 'zod';
import { requireSameOriginMutation } from '@utils/issueboard/api';
import {
  openWithSystem,
  requireLibraryAccess,
  resolveSafePath,
  sendLibraryError,
  localBookFile
} from '@utils/books/library/libraryFs';

const openSchema = z.object({ path: z.string().min(1).max(1024), reveal: z.boolean().default(false) });

export default async function handler(req, res) {
  const actor = await requireLibraryAccess(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = openSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'A file path is required.' } });
  try {
    const filePath = resolveSafePath(parsed.data.path, { bookFile: true });
    const { localPath, phone } = await localBookFile(filePath);
    if (phone && parsed.data.reveal)
      return res
        .status(400)
        .json({ ok: false, error: { message: 'Show in folder is not available for books on a phone.' } });
    // Phone books open from their cached copy on this computer.
    openWithSystem(localPath, { reveal: parsed.data.reveal });
    return res.status(200).json({ ok: true });
  } catch (error) {
    return sendLibraryError(res, error, 'The file could not be opened.');
  }
}
