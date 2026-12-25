import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isR2Configured, putR2Object, getR2Object, r2ObjectExists } from './cloudR2';
import { COVER_IMMUTABLE_CACHE_CONTROL, coverFilename } from './coverUrls';

export const COVER_UPLOAD_DIR = path.join(process.cwd(), 'tools/book-metadata/output/covers');
export const COVER_FALLBACK_DIR = path.join(process.cwd(), 'public/covers/books');
export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_R2_PREFIX = 'covers/';

// Signature -> { mimetype, extension }. Checked against actual bytes so a
// spoofed Content-Type/filename cannot smuggle arbitrary content.
const SIGNATURES = [
  { bytes: [0xff, 0xd8, 0xff], mimetype: 'image/jpeg', ext: '.jpg' },
  { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], mimetype: 'image/png', ext: '.png' },
  { bytes: [0x47, 0x49, 0x46, 0x38], mimetype: 'image/gif', ext: '.gif' }
];

export const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

export const detectImageType = (buffer) => {
  if (!buffer || buffer.length < 12) return null;
  const bySignature = SIGNATURES.find((sig) => sig.bytes.every((byte, i) => buffer[i] === byte));
  if (bySignature) return bySignature;
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { mimetype: 'image/webp', ext: '.webp' };
  }
  return null;
};

export const coverR2Key = (filename) => `${COVER_R2_PREFIX}${path.basename(String(filename || ''))}`;

const isPrivateOrLocalHostname = (hostname) => {
  const host = String(hostname || '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
};

export const isSafeRemoteCoverUrl = (value) => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (isPrivateOrLocalHostname(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
};

/**
 * Stores validated image bytes under an immutable filename: the book title
 * (for easier debugging) plus a content hash, which keeps names unique and
 * changes whenever the image does.
 * Writes to private Cloudflare R2 when configured; falls back to local disk
 * (and also avoids failing local dev if R2 is unavailable).
 */
export const storeCoverBuffer = async (buffer, { title } = {}) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Empty cover image.');
  }
  if (buffer.length > COVER_MAX_BYTES) {
    throw new Error('File too large. Max 5MB.');
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error('Invalid file type. Allowed: JPEG, PNG, WebP, GIF.');
  }

  const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  const filename = coverFilename({ hash, ext: detected.ext, title });
  const key = coverR2Key(filename);

  let storedIn = 'local';
  if (isR2Configured()) {
    await putR2Object({
      key,
      body: buffer,
      contentType: detected.mimetype,
      cacheControl: COVER_IMMUTABLE_CACHE_CONTROL
    });
    storedIn = 'r2';
  } else {
    try {
      if (!fs.existsSync(COVER_UPLOAD_DIR)) fs.mkdirSync(COVER_UPLOAD_DIR, { recursive: true });
      const filepath = path.join(COVER_UPLOAD_DIR, filename);
      if (!fs.existsSync(filepath)) fs.writeFileSync(filepath, buffer);
    } catch (err) {
      throw new Error(`Could not save cover image locally: ${err.message}`);
    }
  }

  return {
    filename,
    url: `/api/admin/books/covers/${encodeURIComponent(filename)}`,
    contentType: detected.mimetype,
    size: buffer.length,
    storedIn
  };
};

/** Decodes a data:image/...;base64,... URI into a Buffer, or returns null. */
export const decodeImageDataUri = (dataUri) => {
  if (typeof dataUri !== 'string') return null;
  const match = dataUri.trim().match(/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[1], 'base64');
    return buffer.length > 0 && buffer.length <= COVER_MAX_BYTES ? buffer : null;
  } catch {
    return null;
  }
};

/** Reads raw bytes from a local cover file on disk, or returns null if absent. */
export const readLocalCoverFile = (rawFilename) => {
  const filename = path.basename(String(rawFilename || ''));
  if (!filename) return null;
  for (const dir of [COVER_UPLOAD_DIR, COVER_FALLBACK_DIR]) {
    const filePath = path.join(dir, filename);
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath);
    }
  }
  return null;
};

/** Safely downloads a remote cover image and stores it via storeCoverBuffer. */
export const mirrorRemoteCover = async (remoteUrl, { title } = {}) => {
  if (!isSafeRemoteCoverUrl(remoteUrl)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(remoteUrl.trim(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'SinghBuildsTech-Library/1.0 (+cover-cache)',
        Accept: 'image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8'
      }
    });
    if (!res.ok) return null;
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > COVER_MAX_BYTES) return null;
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0 || buffer.length > COVER_MAX_BYTES) return null;
    return await storeCoverBuffer(buffer, { title });
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

/** Reads a cover image by filename from local disk first, then private Cloudflare R2. */
export const readStoredCover = async (rawFilename) => {
  const filename = path.basename(String(rawFilename || ''));
  if (!filename) return null;
  const ext = path.extname(filename).toLowerCase();
  const fallbackContentType = MIME_TYPES[ext];
  if (!fallbackContentType) return { unsupported: true };

  for (const dir of [COVER_UPLOAD_DIR, COVER_FALLBACK_DIR]) {
    const filePath = path.join(dir, filename);
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      return {
        source: 'local',
        filePath,
        contentType: fallbackContentType,
        contentLength: stat.size,
        etag: `"${filename}"`
      };
    }
  }

  if (isR2Configured()) {
    const obj = await getR2Object(coverR2Key(filename));
    if (obj) {
      return {
        source: 'r2',
        buffer: obj.buffer,
        contentType: obj.contentType || fallbackContentType,
        contentLength: obj.contentLength,
        etag: `"${filename}"`
      };
    }
  }

  return null;
};

/** Checks whether a cover file already exists in private R2 or local disk. */
export const storedCoverExists = async (rawFilename) => {
  const filename = path.basename(String(rawFilename || ''));
  if (!filename) return false;
  if (isR2Configured()) {
    return await r2ObjectExists(coverR2Key(filename)).catch(() => false);
  }
  return fs.existsSync(path.join(COVER_UPLOAD_DIR, filename)) || fs.existsSync(path.join(COVER_FALLBACK_DIR, filename));
};
