// Filesystem access for the admin library scanner. This touches the disk of
// the machine running Next.js, so it is only enabled on a local machine (dev
// server, or BOOK_FILE_ACCESS=true on a self-hosted box) and never on Vercel.
// Every path is normalised and must point at an e-book file extension, so the
// API can't be used to read, move or delete anything else (.env, source, ...).
// BOOK_LIBRARY_ROOTS (";"-separated) optionally limits access to given folders.
import { createHash } from 'node:crypto';
import { createReadStream, constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { requireIssueboardAdminApi } from '@utils/issueboard/api';
import { PhoneError, isPhonePath, listPhones, materialize, parsePhonePath } from './phoneStorage';
import { createPresignedR2Url, isR2Configured } from '@utils/books/cloudR2';

// A book's Cloudflare R2 copy, addressed by its object key: cloud://books/<file name> (older uploads:
// cloud://books/<bookId>/<file name>).
// The server downloads it into a temp cache, so the EPUB reader works for books whose
// file only lives on a phone or another computer. Allowed everywhere, Vercel included,
// since it never touches the server's own disk outside the cache.
const CLOUD_PATH = /^cloud:\/\/(books\/(?:[A-Za-z0-9_-]+\/)?[^/\\]+)$/i;
export const isCloudPath = (value) => CLOUD_PATH.test(String(value || '').trim());
const CLOUD_CACHE_DIR = path.join(os.tmpdir(), 'sb-book-cloud-cache');

const materializeCloud = async (uri) => {
  const key = uri.match(CLOUD_PATH)[1];
  const file = path.join(
    CLOUD_CACHE_DIR,
    `${createHash('sha1').update(key).digest('hex').slice(0, 20)}${path.extname(key).toLowerCase()}`
  );
  if (await fs.stat(file).catch(() => null)) return file;
  if (!isR2Configured()) throw new LibraryAccessError('Cloudflare R2 is not configured on the server.', 400);
  const response = await fetch(createPresignedR2Url({ method: 'GET', key, expiresIn: 120 }));
  if (!response.ok)
    throw new LibraryAccessError(
      response.status === 404 ? 'The cloud copy of this book is missing.' : 'Could not download the cloud copy.',
      response.status === 404 ? 404 : 502
    );
  await fs.mkdir(CLOUD_CACHE_DIR, { recursive: true });
  const partial = `${file}.${process.pid}.${Date.now().toString(36)}.part`;
  await fs.writeFile(partial, Buffer.from(await response.arrayBuffer()));
  await fs.rename(partial, file);
  return file;
};

export const BOOK_FORMATS = {
  epub: { label: 'EPUB', mime: 'application/epub+zip', viewer: 'epub' },
  pdf: { label: 'PDF', mime: 'application/pdf', viewer: 'pdf' },
  mobi: { label: 'MOBI', mime: 'application/x-mobipocket-ebook', viewer: null },
  azw: { label: 'AZW', mime: 'application/vnd.amazon.ebook', viewer: null },
  azw3: { label: 'AZW3', mime: 'application/vnd.amazon.ebook', viewer: null },
  kfx: { label: 'KFX', mime: 'application/octet-stream', viewer: null },
  prc: { label: 'PRC', mime: 'application/x-mobipocket-ebook', viewer: null },
  fb2: { label: 'FB2', mime: 'text/xml', viewer: null },
  djvu: { label: 'DjVu', mime: 'image/vnd.djvu', viewer: null },
  cbz: { label: 'CBZ', mime: 'application/vnd.comicbook+zip', viewer: null },
  cbr: { label: 'CBR', mime: 'application/vnd.comicbook-rar', viewer: null },
  txt: { label: 'Text', mime: 'text/plain; charset=utf-8', viewer: 'text' },
  rtf: { label: 'RTF', mime: 'application/rtf', viewer: null }
};
export const DEFAULT_SCAN_EXTENSIONS = [
  'epub',
  'pdf',
  'mobi',
  'azw',
  'azw3',
  'kfx',
  'prc',
  'fb2',
  'djvu',
  'cbz',
  'cbr'
];

const SKIP_DIRECTORIES = new Set(
  [
    'node_modules',
    '.git',
    '.svn',
    '$recycle.bin',
    'system volume information',
    'windows',
    'program files',
    'program files (x86)',
    'programdata',
    'appdata',
    '.trash',
    '.trashes',
    '.spotlight-v100',
    '.fseventsd',
    '.cache',
    '.next',
    '.thumbnails'
  ].map((d) => d.toLowerCase())
);

export class LibraryAccessError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const isLibraryFileAccessEnabled = () => {
  if (process.env.VERCEL) return false;
  if (process.env.BOOK_FILE_ACCESS === 'false') return false;
  return process.env.NODE_ENV === 'development' || process.env.BOOK_FILE_ACCESS === 'true';
};

export const requireLibraryAccess = async (req, res, requestedPath = '') => {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return null;
  if (!isLibraryFileAccessEnabled() && !isCloudPath(requestedPath)) {
    res.status(403).json({
      ok: false,
      error: {
        code: 'FILE_ACCESS_DISABLED',
        message:
          'Device and folder access only works when the site runs on your own machine (npm run dev, or BOOK_FILE_ACCESS=true).'
      }
    });
    return null;
  }
  return actor;
};

export const sendLibraryError = (res, error, fallback = 'The file operation failed.') => {
  if (error instanceof LibraryAccessError || error instanceof PhoneError)
    return res.status(error.status).json({ ok: false, error: { message: error.message } });
  const known = {
    ENOENT: 'File or folder not found.',
    EACCES: 'Permission denied.',
    EPERM: 'Permission denied (the file may be read-only or open in another app).',
    EBUSY: 'The file is in use by another app.',
    EEXIST: 'A file with that name already exists.'
  };
  if (error?.code && known[error.code])
    return res.status(error.code === 'ENOENT' ? 404 : 409).json({ ok: false, error: { message: known[error.code] } });
  console.error('Library file operation failed:', error);
  return res.status(500).json({ ok: false, error: { message: fallback } });
};

const rootTokens = () =>
  (process.env.BOOK_LIBRARY_ROOTS || '')
    .split(';')
    .map((r) => r.trim())
    .filter(Boolean);
// The special entry "phones" in BOOK_LIBRARY_ROOTS allows connected phones when roots are restricted.
const allowedRoots = () =>
  rootTokens()
    .filter((r) => r.toLowerCase() !== 'phones')
    .map((r) => path.resolve(r));
const phonesAllowed = () => !rootTokens().length || rootTokens().some((r) => r.toLowerCase() === 'phones');

const isInside = (child, parent) => {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

const samePathCase = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);

/** Normalises an absolute path; throws when it's relative, malformed or outside BOOK_LIBRARY_ROOTS. */
export const resolveSafePath = (input, { bookFile = false } = {}) => {
  const raw = typeof input === 'string' ? input.trim().replace(/^["']|["']$/g, '') : '';
  if (!raw || raw.length > 1024 || raw.includes('\0')) throw new LibraryAccessError('A valid path is required.');
  if (isCloudPath(raw)) {
    if (bookFile && !BOOK_FORMATS[extensionOf(raw)])
      throw new LibraryAccessError('Only e-book files (EPUB, PDF, MOBI, AZW…) can be accessed.', 403);
    return raw;
  }
  // Files catalogued from a phone or Kindle browser: the server has no way to reach them.
  if (/^picked:\/\//i.test(raw))
    throw new LibraryAccessError(
      'This file was added from a device’s browser. Open, move, rename or delete it on that device.',
      409
    );
  if (isPhonePath(raw)) {
    if (!phonesAllowed())
      throw new LibraryAccessError('Phones are not allowed by BOOK_LIBRARY_ROOTS (add "phones").', 403);
    const { transport, device, segments } = parsePhonePath(raw);
    const uri = `${transport}://${device}/${segments.join('/')}`;
    if (bookFile && !BOOK_FORMATS[extensionOf(uri)])
      throw new LibraryAccessError('Only e-book files (EPUB, PDF, MOBI, AZW…) can be accessed.', 403);
    return uri;
  }
  if (!path.isAbsolute(raw))
    throw new LibraryAccessError('Use a full path, e.g. D:\\Books or /Volumes/Kindle/documents.');
  const resolved = path.resolve(raw);
  const roots = allowedRoots();
  if (roots.length && !roots.some((root) => isInside(samePathCase(resolved), samePathCase(root))))
    throw new LibraryAccessError('That path is outside the folders allowed by BOOK_LIBRARY_ROOTS.', 403);
  if (bookFile && !BOOK_FORMATS[extensionOf(resolved)])
    throw new LibraryAccessError('Only e-book files (EPUB, PDF, MOBI, AZW…) can be accessed.', 403);
  return resolved;
};

export const extensionOf = (filePath) => path.extname(filePath).slice(1).toLowerCase();

/**
 * A local file for reading the book's bytes: the file itself, or for a phone
 * path a cached copy (fetched from the phone on first use).
 */
export const localBookFile = async (resolved) => {
  const localPath = isCloudPath(resolved)
    ? await materializeCloud(resolved)
    : isPhonePath(resolved)
      ? await materialize(resolved)
      : resolved;
  return { localPath, stat: await statBookFile(localPath), phone: isPhonePath(resolved) };
};

export const statBookFile = async (filePath) => {
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new LibraryAccessError('That path is not a file.');
  return stat;
};

// ─── scanning ───────────────────────────────────────────────────────────────
export const scanDirectory = async (
  root,
  { recursive = true, extensions = DEFAULT_SCAN_EXTENSIONS, minSizeBytes = 0, maxFiles = 3000, maxDepth = 12 } = {}
) => {
  const wanted = new Set(extensions.filter((ext) => BOOK_FORMATS[ext]));
  const files = [];
  const skipped = [];
  let truncated = false;

  const walk = async (dir, depth) => {
    if (truncated) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (error) {
      skipped.push({ path: dir, reason: error.code || 'unreadable' });
      return;
    }
    for (const entry of entries) {
      if (files.length >= maxFiles) {
        truncated = true;
        return;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        // Kindle keeps reading positions in "<book>.sdr" sidecar folders.
        if (
          recursive &&
          depth < maxDepth &&
          !SKIP_DIRECTORIES.has(lower) &&
          !lower.endsWith('.sdr') &&
          !entry.name.startsWith('.')
        )
          await walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || entry.name.startsWith('~$') || entry.name.startsWith('._')) continue;
      const ext = extensionOf(entry.name);
      if (!wanted.has(ext)) continue;
      try {
        const stat = await fs.stat(full);
        if (stat.size < minSizeBytes) continue;
        files.push({ path: full, dir, name: entry.name, ext, size: stat.size, modifiedAt: stat.mtime.toISOString() });
      } catch (error) {
        skipped.push({ path: full, reason: error.code || 'unreadable' });
      }
    }
  };

  const rootStat = await fs.stat(root);
  if (!rootStat.isDirectory()) throw new LibraryAccessError('That path is not a folder.');
  await walk(root, 0);
  return { files, skipped, truncated };
};

const SAMPLE_BYTES = 64 * 1024;
/** Fast fingerprint (size + first/last 64KB). Equal fingerprints are confirmed with fullHash. */
export const quickFingerprint = async (filePath, size) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const hash = createHash('sha1').update(String(size));
    const head = Buffer.alloc(Math.min(SAMPLE_BYTES, size));
    await handle.read(head, 0, head.length, 0);
    hash.update(head);
    if (size > SAMPLE_BYTES * 2) {
      const tail = Buffer.alloc(SAMPLE_BYTES);
      await handle.read(tail, 0, SAMPLE_BYTES, size - SAMPLE_BYTES);
      hash.update(tail);
    }
    return `fp1:${hash.digest('hex')}`;
  } finally {
    await handle.close();
  }
};

export const fullHash = (filePath) =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(`sha256:${hash.digest('hex')}`));
  });

// ─── devices & quick locations ──────────────────────────────────────────────
const exists = async (p) =>
  fs.access(p).then(
    () => true,
    () => false
  );

const describeVolume = async (root) => {
  const [hasDocuments, hasSystem, hasKoboDir, hasBooksDir] = await Promise.all([
    exists(path.join(root, 'documents')),
    exists(path.join(root, 'system')),
    exists(path.join(root, '.kobo')),
    exists(path.join(root, 'Books'))
  ]);
  if (hasDocuments && hasSystem) return { kind: 'kindle', label: 'Kindle', scanPath: path.join(root, 'documents') };
  if (hasKoboDir) return { kind: 'ereader', label: 'Kobo', scanPath: root };
  if (hasBooksDir && (await exists(path.join(root, 'Android'))))
    return { kind: 'phone', label: 'Phone storage', scanPath: root };
  return { kind: 'drive', label: 'Drive', scanPath: root };
};

export const listLocations = async () => {
  const locations = [];
  if (process.platform === 'win32') {
    const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const found = await Promise.all(letters.map(async (l) => ((await exists(`${l}:\\`)) ? `${l}:\\` : null)));
    for (const root of found.filter(Boolean))
      locations.push({ path: root, ...(await describeVolume(root)), name: root });
  } else {
    const mountParents =
      process.platform === 'darwin'
        ? ['/Volumes']
        : [`/media/${os.userInfo().username}`, '/media', '/mnt', `/run/media/${os.userInfo().username}`];
    for (const parent of mountParents) {
      const children = await fs.readdir(parent, { withFileTypes: true }).catch(() => []);
      for (const child of children.filter((c) => c.isDirectory())) {
        const root = path.join(parent, child.name);
        locations.push({ path: root, ...(await describeVolume(root)), name: child.name });
      }
    }
  }
  const home = os.homedir();
  const homeFolders = [
    'Downloads',
    'Documents',
    'Desktop',
    'Books',
    'OneDrive',
    'Google Drive',
    'Dropbox',
    'Calibre Library'
  ];
  for (const folder of homeFolders) {
    const full = path.join(home, folder);
    if (await exists(full)) locations.push({ path: full, scanPath: full, kind: 'folder', label: folder, name: folder });
  }
  const roots = allowedRoots();
  const local = roots.length
    ? locations.filter((l) => roots.some((r) => isInside(samePathCase(l.scanPath), samePathCase(r))))
    : locations;
  const phones = phonesAllowed() ? await listPhones({ includeNotReady: true }).catch(() => []) : [];
  return [
    ...phones.map((p) => ({
      path: p.path,
      scanPath: p.scanPath,
      kind: 'phone',
      label: p.name,
      name: p.name,
      transport: p.transport,
      ready: p.ready,
      state: p.state || 'device'
    })),
    ...local
  ];
};

// ─── mutations ──────────────────────────────────────────────────────────────
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Validates a user-chosen file name, keeping the source file's extension. */
export const sanitizeTargetName = (name, sourceExt) => {
  let base = String(name || '').trim();
  if (extensionOf(base) === sourceExt) base = base.slice(0, -(sourceExt.length + 1));
  base = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim();
  if (!base || base === '.' || base === '..') throw new LibraryAccessError('File name cannot be empty.');
  if (RESERVED_WINDOWS_NAMES.test(base)) throw new LibraryAccessError(`"${base}" is a reserved file name.`);
  return `${base.slice(0, 180)}.${sourceExt}`;
};

/** Moves/renames without ever overwriting. Falls back to copy+verify+delete across drives. */
export const moveFile = async (source, target) => {
  if (samePathCase(source) === samePathCase(target)) {
    if (source !== target) await fs.rename(source, target); // case-only rename
    return;
  }
  if (await exists(target)) throw new LibraryAccessError(`A file already exists at ${target}.`, 409);
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.rename(source, target);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await fs.copyFile(source, target, fsConstants.COPYFILE_EXCL);
    const [a, b] = await Promise.all([fs.stat(source), fs.stat(target)]);
    if (a.size !== b.size) {
      await fs.unlink(target).catch(() => {});
      throw new LibraryAccessError('Copy to the destination drive was incomplete; the original was kept.', 500);
    }
    await fs.unlink(source);
  }
};

/** Opens a file with the OS default app, or reveals it in Explorer/Finder. No shell is involved. */
export const openWithSystem = (filePath, { reveal = false } = {}) => {
  let command;
  let args;
  if (process.platform === 'win32') {
    command = 'explorer.exe';
    args = reveal ? [`/select,${filePath}`] : [filePath];
  } else if (process.platform === 'darwin') {
    command = 'open';
    args = reveal ? ['-R', filePath] : [filePath];
  } else {
    command = 'xdg-open';
    args = [reveal ? path.dirname(filePath) : filePath];
  }
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', (error) => console.error('Could not open file with system app:', error));
  child.unref();
};
