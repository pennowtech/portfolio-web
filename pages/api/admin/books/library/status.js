import { requireIssueboardAdminApi } from '@utils/issueboard/api';
import {
  BOOK_FORMATS,
  DEFAULT_SCAN_EXTENSIONS,
  isLibraryFileAccessEnabled,
  listLocations
} from '@utils/books/library/libraryFs';

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  const enabled = isLibraryFileAccessEnabled();
  return res.status(200).json({
    ok: true,
    enabled,
    platform: process.platform,
    pathSeparator: process.platform === 'win32' ? '\\' : '/',
    restrictedRoots: Boolean(process.env.BOOK_LIBRARY_ROOTS),
    formats: Object.entries(BOOK_FORMATS).map(([ext, f]) => ({
      ext,
      label: f.label,
      viewer: f.viewer,
      defaultOn: DEFAULT_SCAN_EXTENSIONS.includes(ext)
    })),
    locations: enabled ? await listLocations().catch(() => []) : []
  });
}
