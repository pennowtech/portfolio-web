// Single source of truth for attachment MIME handling, shared by validation.js
// (request-shape enforcement) and attachmentService.js (storage + DB writes).
// SVG is deliberately excluded: it can carry inline <script>, and attachments
// with an image/* mimeType are rendered directly via <img src> in IssueDetail,
// so an SVG would be a stored-XSS vector if it slipped through.
export const MIME_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/json': 'json',
  'application/zip': 'zip',
  'text/markdown': 'md'
};

export const ACCEPTED_ATTACHMENT_MIME_TYPES = Object.keys(MIME_EXTENSION);

// For <input type="file" accept>: extensions too, since some systems give
// Markdown files no MIME type and the picker would otherwise grey them out.
export const ATTACHMENT_INPUT_ACCEPT = [...ACCEPTED_ATTACHMENT_MIME_TYPES, '.md', '.markdown'].join(',');

// Shown instead of the raw validation error when a file type isn't allowed.
export const UNSUPPORTED_ATTACHMENT_MESSAGE =
  'That file type isn’t supported. Attach an image (JPG, PNG, WebP, GIF), PDF, text, Markdown, JSON or ZIP file.';

// Browsers disagree on what to call some files: Markdown arrives as
// text/markdown, text/x-markdown, or no type at all (Windows), and
// unregistered types come through as application/octet-stream.
const MIME_ALIASES = {
  'text/x-markdown': 'text/markdown',
  'image/jpg': 'image/jpeg',
  'application/x-zip-compressed': 'application/zip'
};

const EXTENSION_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  json: 'application/json',
  zip: 'application/zip',
  md: 'text/markdown',
  markdown: 'text/markdown'
};

/**
 * Maps a browser-reported type (and the filename, when the type is missing or
 * generic) onto one of ACCEPTED_ATTACHMENT_MIME_TYPES. Unknown types are
 * returned unchanged so validation still rejects them.
 */
export const normalizeAttachmentMime = (mime, filename = '') => {
  const type = String(mime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const aliased = MIME_ALIASES[type] || type;
  if (aliased && aliased !== 'application/octet-stream') return aliased;
  const ext = String(filename).split('.').pop()?.toLowerCase();
  return (ext && EXTENSION_MIME[ext]) || aliased || 'application/octet-stream';
};

export const isImageMime = (mime) => Boolean(mime && mime.startsWith('image/'));
