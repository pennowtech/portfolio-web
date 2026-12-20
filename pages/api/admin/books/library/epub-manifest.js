import { readEpubPackage } from '@utils/books/library/ebookMetadata';
import { withZip } from '@utils/books/library/zipReader';
import {
  extensionOf,
  requireLibraryAccess,
  resolveSafePath,
  sendLibraryError,
  localBookFile
} from '@utils/books/library/libraryFs';

const resolveHref = (baseFile, href) => {
  const [target, hash = ''] = href.split('#');
  const parts = baseFile.split('/').slice(0, -1);
  for (const segment of decodeURI(target).split('/')) {
    if (segment === '..') parts.pop();
    else if (segment && segment !== '.') parts.push(segment);
  }
  return { entry: parts.join('/'), hash };
};

const stripTags = (s) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const readToc = async (filePath, pkg) =>
  withZip(filePath, async (zip) => {
    const names = [...zip.entries.keys()];
    const ncx = names.find((n) => n.toLowerCase().endsWith('.ncx'));
    if (ncx) {
      const xml = (await zip.read(ncx)).toString('utf8');
      return [
        ...xml.matchAll(
          /<navLabel>\s*<text>([\s\S]*?)<\/text>\s*<\/navLabel>\s*<content\b[^>]*src\s*=\s*["']([^"']+)["']/gi
        )
      ]
        .map((m) => ({ label: stripTags(m[1]), ...resolveHref(ncx, m[2]) }))
        .slice(0, 500);
    }
    const nav = names.find((n) => /nav\.x?html$/i.test(n));
    if (nav) {
      const html = (await zip.read(nav)).toString('utf8');
      return [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
        .map((m) => ({ label: stripTags(m[2]), ...resolveHref(nav, m[1]) }))
        .slice(0, 500);
    }
    return pkg.spine.map((entry, i) => ({ label: `Section ${i + 1}`, entry, hash: '' }));
  });

export default async function handler(req, res) {
  const actor = await requireLibraryAccess(req, res, req.query.path);
  if (!actor) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  try {
    const filePath = resolveSafePath(req.query.path, { bookFile: true });
    if (extensionOf(filePath) !== 'epub')
      return res.status(415).json({ ok: false, error: { message: 'Not an EPUB file.' } });
    const { localPath } = await localBookFile(filePath);
    const pkg = await readEpubPackage(localPath);
    const toc = await readToc(localPath, pkg).catch(() => []);
    return res.status(200).json({
      ok: true,
      title: pkg.metadata.title,
      author: pkg.metadata.author,
      spine: pkg.spine.map((href) => decodeURI(href)),
      toc,
      base: `/api/admin/books/library/epub/${Buffer.from(filePath, 'utf8').toString('base64url')}/`
    });
  } catch (error) {
    return sendLibraryError(res, error, 'The EPUB could not be opened.');
  }
}
