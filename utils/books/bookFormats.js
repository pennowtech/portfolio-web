// Single source of truth for e-book file types, shared by the server-side scanner
// (libraryFs.js), the browser file picker (browserBookMeta.js) and the file-type
// settings/filters in the UI. No Node imports -- safe to import from the browser.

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

// On by default for a new scan or device pick, before the user narrows them down.
export const DEFAULT_FILE_TYPES = ['epub', 'pdf', 'mobi', 'azw', 'azw3', 'kfx', 'prc', 'fb2', 'djvu', 'cbz', 'cbr'];

export const ALL_FILE_TYPES = Object.keys(BOOK_FORMATS);

export const fileTypeLabel = (ext) =>
  BOOK_FORMATS[String(ext || '').toLowerCase()]?.label || String(ext || '').toUpperCase();
