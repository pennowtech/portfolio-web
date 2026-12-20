// Pure text helpers for e-book metadata, shared by the server scanner (ebookMetadata.js)
// and the in-browser reader (browserBookMeta.js). No Node imports: safe for the client.

// ─── shared helpers ─────────────────────────────────────────────────────────
export const decodeEntities = (text) =>
  String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

// Run twice: OPF descriptions are often HTML that was escaped once more (&lt;p&gt;).
export const stripTags = (html) =>
  decodeEntities(decodeEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

export const clean = (value, max = 300) => stripTags(value).slice(0, max);

export const yearFrom = (value) => {
  const match = String(value || '').match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
};

const LANGUAGE_NAMES = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  hi: 'Hindi',
  pa: 'Punjabi',
  pt: 'Portuguese',
  nl: 'Dutch',
  ru: 'Russian',
  ja: 'Japanese',
  zh: 'Chinese'
};
export const languageName = (code) => {
  const value = String(code || '').trim();
  if (!value) return '';
  const short = value.toLowerCase().slice(0, 2);
  return value.length <= 5 || value === 'eng' ? LANGUAGE_NAMES[value === 'eng' ? 'en' : short] || value : value;
};

export const normalizeIsbn = (value) =>
  String(value || '')
    .replace(/[^0-9Xx]/g, '')
    .toUpperCase();

const isbnChecksumOk = (isbn) => {
  if (isbn.length === 13 && /^\d{13}$/.test(isbn)) {
    const sum = [...isbn].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0;
  }
  if (isbn.length === 10 && /^\d{9}[\dX]$/.test(isbn)) {
    const sum = [...isbn].reduce((acc, d, i) => acc + (d === 'X' ? 10 : Number(d)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  return false;
};

export const findIsbn = (text) => {
  const candidates = String(text || '').match(/(?:97[89][\s-]?)?\d[\d\s-]{7,14}[\dXx]/g) || [];
  for (const candidate of candidates) {
    const isbn = normalizeIsbn(candidate);
    if (isbnChecksumOk(isbn)) return isbn;
  }
  return '';
};

// ─── file name fallback ─────────────────────────────────────────────────────
const NOISE =
  /[([{](?:z-?lib(?:\.org)?|libgen(?:\.\w+)?|epub|pdf|mobi|azw3?|retail|ebook|e-book|kindle edition|www\.[^)\]}]+|[^)\]}]*\.(?:com|org|net))[)\]}]/gi;

const SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
  'vs'
]);
const titleCase = (text) =>
  text
    .split(' ')
    .map((word, i) =>
      /[A-Z+#]/.test(word) || (i > 0 && SMALL_WORDS.has(word)) ? word : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');

export const parseFileName = (fileName) => {
  const rawName = String(fileName)
    .replace(/^.*[\\/]/, '')
    .replace(/(?:\.(?:pdf|epub|mobi|azw3?|kfx|djvu|fb2|cbz|txt))+$/i, '') // "Book.pdf.pdf" from phone downloads
    .replace(/\.[^.\s]{1,5}$/, '')
    // Download-site tags without brackets: "_OceanofPDF.com_Title", "Title (z-lib.org)" is handled by NOISE.
    .replace(/^[\s_-]*(?:OceanofPDF\.com|dokumen\.pub|pdfdrive\.com|ebook3000\.com)[\s_-]*/i, '')
    // Trailing upload IDs / timestamps: "Docker_Notes__1732567871".
    .replace(/[\s_-]+\d{8,}$/, '');
  // "rust_book", "modern-cpp-programming-cookbook-3rd": separators instead of spaces.
  const machineName = !/\s/.test(rawName.replace(/_(?:B0[0-9A-Z]{8}).*$/i, ''));
  let base = rawName
    .replace(NOISE, ' ')
    .replace(/_(?:B0[0-9A-Z]{8}|[0-9A-F]{32})(?:_\w+)?$/i, '') // Kindle "Title_ASIN_EBOK"
    .replace(/(?<![A-Za-z0-9])([CcFf])__(?![A-Za-z0-9])/g, '$1++') // "C__" is how "C++" survives many downloads
    .replace(/[_]+/g, ' ');
  if (machineName) base = base.replace(/(?<=[A-Za-z0-9+])-(?=[A-Za-z0-9])/g, ' ');
  // "SystemDesign" -> "System Design": exactly two joined words, so "ByteByteGo" or "McGraw" stay intact.
  if (machineName) base = base.replace(/\b([A-Z][a-z]{2,})([A-Z][a-z]{2,})\b/g, '$1 $2');
  base = base
    .replace(/\bcpp\b/gi, 'C++')
    .replace(/\bcsharp\b/gi, 'C#')
    .replace(/[\s(,-]*\b(\d+(st|nd|rd|th)|first|second|third|fourth|fifth|sixth)\b(\s+(ed\.?|edition))?\)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (machineName) base = titleCase(base);
  const isbn = findIsbn(base);
  if (isbn) base = base.replace(/(?:97[89][\s-]?)?\d[\d\s-]{7,14}[\dXx]/, '').trim();

  let title = base;
  let author = '';
  const byMatch = base.match(/^(.+?)\s+by\s+(.+)$/i);
  const parenMatch = base.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  const dashParts = base.split(/\s+[-–—]\s+/);
  if (byMatch) [, title, author] = byMatch;
  else if (dashParts.length >= 2) {
    // Calibre's default is "Title - Author"; "Author - Title" is also common.
    // Treat the side that looks like a person's name ("First Last", "Last, First") as the author.
    const [first, ...rest] = dashParts;
    const second = rest.join(' - ');
    const looksLikeName = (s) => {
      const words = s.trim().split(/\s+/);
      const hasInitial = words.some((w) => /^[A-Z]\.$/.test(w));
      return /^[A-Z][\w.'-]+(?:,?\s+[A-Z][\w.'-]*){1,3}$/.test(s.trim()) && words.length <= (hasInitial ? 4 : 3);
    };
    if (looksLikeName(first) && !looksLikeName(second)) [author, title] = [first, second];
    else [title, author] = [first, second];
  } else if (parenMatch && !/\d{4}/.test(parenMatch[2])) [, title, author] = parenMatch;

  return { title: title.replace(/\s+/g, ' ').trim(), author: author.replace(/\s+/g, ' ').trim(), isbn };
};

export const tagValues = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'gi'))].map(
    (m) => m[1]
  );

export const attr = (tag, name) => {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return match ? decodeEntities(match[2] ?? match[3]) : '';
};

export const xmpValue = (xmp, tag) => {
  const block = xmp.match(new RegExp(`<dc:${tag}\\b[^>]*>([\\s\\S]*?)</dc:${tag}>`, 'i'))?.[1];
  if (!block) return '';
  const items = [...block.matchAll(/<rdf:li\b[^>]*>([\s\S]*?)<\/rdf:li>/gi)].map((m) => clean(m[1]));
  return (items.length ? items.join(', ') : clean(block)).trim();
};

// Titles that are layout/production artefacts rather than the book's title.
const WEAK_TITLE =
  /^(untitled|microsoft (word|powerpoint)|document\d*|\.?pdf|title|placed|layout\b|print\b|cover\b|book\d*$)|^(chapter|part|section|lesson|module|unit)\s*[\dIVXLC]+\b/i;
export const isWeakTitle = (title) =>
  !title ||
  title.length < 2 ||
  WEAK_TITLE.test(title.trim()) ||
  /\.(docx?|indd|tex|qxd|pdf|epub|txt)$/i.test(title) ||
  (title.match(/\p{L}/gu) || []).length < 2;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'edition',
  'book',
  'books',
  'ebook',
  'guide',
  'pdf',
  'epub'
]);
export const significantWords = (text) =>
  new Set(
    String(text || '')
      .toLowerCase()
      .replace(/c\+\+/g, 'cpp')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  );

/** "Marius Bancila;" -> "Marius Bancila"; "A; B" / "A & B" -> "A, B". */
export const cleanAuthor = (value) =>
  String(value || '')
    .split(/\s*;\s*|\s+&\s+|\s+and\s+/i)
    .map((a) => a.replace(/^[\s,.;:]+|[\s,;:]+$/g, '').trim())
    // "Bancila, Marius" -> "Marius Bancila" (one comma, surname first)
    .map((a) => a.replace(/^([\p{Lu}][\p{L}'-]+),\s*([\p{Lu}][\p{L}'. -]+)$/u, '$2 $1'))
    .filter(Boolean)
    .join(', ');

/**
 * Merges metadata embedded in a file with what its file name says. Embedded titles are sometimes
 * production artefacts ("placed", "Chapter 1: ...", an image name): when the file name is
 * descriptive and shares no word with the embedded title, the file name wins.
 */
export const combineMetadata = (embedded, displayName, error = '') => {
  const fromName = parseFileName(displayName);
  const embeddedTitle = embedded?.title && !isWeakTitle(embedded.title) ? embedded.title : '';
  const nameWords = significantWords(fromName.title);
  const titleConflicts =
    embeddedTitle && nameWords.size >= 2 && ![...significantWords(embeddedTitle)].some((w) => nameWords.has(w));
  const title = (titleConflicts ? '' : embeddedTitle) || fromName.title;
  const embeddedAuthor = cleanAuthor(embedded?.author);
  const author =
    embeddedAuthor && !/^(unknown|admin|user|owner)$/i.test(embeddedAuthor) ? embeddedAuthor : fromName.author;
  return {
    title,
    author,
    publisher: embedded?.publisher || '',
    publishedYear: embedded?.publishedYear || null,
    language: embedded?.language || '',
    description: embedded?.description || '',
    subjects: embedded?.subjects || [],
    isbn: embedded?.isbn || fromName.isbn || '',
    asin: embedded?.asin || '',
    pages: embedded?.pages || null,
    pagesEstimated: Boolean(embedded?.pagesEstimated),
    hasCover: Boolean(embedded?.hasCover),
    metadataSource: title === embeddedTitle && embeddedTitle ? 'embedded' : 'filename',
    ignoredEmbeddedTitle: embedded?.title && title !== embedded.title ? embedded.title : '',
    metadataError: error
  };
};
