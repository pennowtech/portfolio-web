// Reads e-book metadata in the browser from a File the user picked (phone, iPad, Kindle,
// computer). Nothing is uploaded: the file is read locally, and only the details are sent
// on. Mirrors the server scanner (ebookMetadata.js) for EPUB, PDF, MOBI/AZW and FB2, and
// shares its text rules (bookTextUtils.js), so a book reads the same either way.
import {
  attr,
  clean,
  combineMetadata,
  findIsbn,
  isWeakTitle,
  languageName,
  stripTags,
  tagValues,
  xmpValue,
  yearFrom
} from './bookTextUtils';

export const PICKABLE_EXTENSIONS = [
  'epub',
  'pdf',
  'mobi',
  'azw',
  'azw3',
  'prc',
  'fb2',
  'kfx',
  'djvu',
  'cbz',
  'cbr',
  'txt'
];
export const extensionOfName = (name) => (String(name).match(/\.([^./\\]+)$/)?.[1] || '').toLowerCase();

// ─── byte helpers ────────────────────────────────────────────────────────────
const bytesOf = async (file, start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer());

/** Byte-for-byte latin1 (TextDecoder's "latin1" is really windows-1252, which remaps 0x80–0x9F). */
const latin1 = (bytes) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return out;
};
const utf8 = (bytes) => new TextDecoder('utf-8').decode(bytes);
const latin1ToBytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 0xff);

const canInflate = typeof DecompressionStream !== 'undefined';
/** "deflate-raw" for ZIP entries, "deflate" (zlib) for PDF streams. Tolerates a missing end marker. */
const inflate = async (bytes, format) => {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
  } catch (error) {
    if (!total) throw error; // truncated stream: keep what was decoded
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
};

// ─── ZIP (EPUB) ──────────────────────────────────────────────────────────────
const openZip = async (file) => {
  const tailLength = Math.min(file.size, 65_557);
  const tail = await bytesOf(file, file.size - tailLength, file.size);
  const tv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a valid EPUB (ZIP) file.');
  const count = tv.getUint16(eocd + 10, true);
  const dirSize = tv.getUint32(eocd + 12, true);
  const dirOffset = tv.getUint32(eocd + 16, true);
  if (dirOffset === 0xffffffff) throw new Error('ZIP64 EPUBs are not supported.');
  const dir = await bytesOf(file, dirOffset, dirOffset + dirSize);
  const dv = new DataView(dir.buffer);
  const entries = new Map();
  let p = 0;
  for (let i = 0; i < count && p + 46 <= dir.length; i += 1) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const compressed = dv.getUint32(p + 20, true);
    const size = dv.getUint32(p + 24, true);
    const nameLength = dv.getUint16(p + 28, true);
    const extraLength = dv.getUint16(p + 30, true);
    const commentLength = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = utf8(dir.subarray(p + 46, p + 46 + nameLength));
    entries.set(name, { method, compressed, size, localOffset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  const read = async (name) => {
    const entry = entries.get(name);
    if (!entry || entry.size > 32 * 1024 * 1024) return null;
    const header = await bytesOf(file, entry.localOffset, entry.localOffset + 30);
    const hv = new DataView(header.buffer);
    const start = entry.localOffset + 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
    const data = await bytesOf(file, start, start + entry.compressed);
    if (entry.method === 0) return data;
    if (entry.method === 8 && canInflate) return inflate(data, 'deflate-raw');
    return null;
  };
  return { entries, read };
};

const readEpub = async (file) => {
  const zip = await openZip(file);
  const text = async (name) => {
    const data = await zip.read(name);
    return data ? utf8(data) : '';
  };
  const container = await text('META-INF/container.xml');
  let opfPath = attr(container.match(/<rootfile\b[^>]*>/i)?.[0] || '', 'full-path');
  if (!opfPath) opfPath = [...zip.entries.keys()].find((n) => n.toLowerCase().endsWith('.opf')) || '';
  const opf = opfPath ? await text(opfPath) : '';
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';

  const items = [...opf.matchAll(/<item\b[^>]*>/gi)].map(([tag]) => ({
    id: attr(tag, 'id'),
    href: attr(tag, 'href'),
    mediaType: attr(tag, 'media-type'),
    properties: attr(tag, 'properties')
  }));
  const coverMetaId = attr(opf.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/i)?.[0] || '', 'content');
  const coverItem =
    items.find((item) => item.properties.split(/\s+/).includes('cover-image')) ||
    items.find((item) => item.id === coverMetaId) ||
    items.find((item) => item.mediaType.startsWith('image/') && /cover/i.test(`${item.id} ${item.href}`));
  let coverBlob = null;
  if (coverItem?.mediaType?.startsWith('image/')) {
    const href = opfDir + coverItem.href;
    const data = (await zip.read(decodeURI(href)).catch(() => null)) || (await zip.read(href).catch(() => null));
    if (data && data.length < 5 * 1024 * 1024) coverBlob = new Blob([data], { type: coverItem.mediaType });
  }

  // Print page count, when the publisher included a page list.
  let pages = null;
  for (const name of zip.entries.keys()) {
    if (!/\.ncx$/i.test(name) && !(/\.x?html?$/i.test(name) && /nav|toc/i.test(name))) continue;
    const xml = await text(name).catch(() => '');
    const ncxTargets = xml.match(/<pageTarget\b/gi)?.length || 0;
    const navList = xml.match(/<nav\b[^>]*epub:type\s*=\s*["'][^"']*page-list[\s\S]*?<\/nav>/i)?.[0];
    const navTargets = navList ? navList.match(/<a\b/gi)?.length || 0 : 0;
    if (ncxTargets || navTargets) {
      pages = Math.max(ncxTargets, navTargets);
      break;
    }
  }

  return {
    title: clean(tagValues(opf, 'title')[0]),
    author: tagValues(opf, 'creator')
      .map((v) => clean(v))
      .filter(Boolean)
      .join(', '),
    publisher: clean(tagValues(opf, 'publisher')[0]),
    publishedYear: yearFrom(tagValues(opf, 'date')[0]),
    language: languageName(clean(tagValues(opf, 'language')[0], 20)),
    description: clean(tagValues(opf, 'description')[0], 5000),
    subjects: tagValues(opf, 'subject')
      .map((v) => clean(v, 100))
      .filter(Boolean)
      .slice(0, 8),
    isbn: tagValues(opf, 'identifier').map(stripTags).map(findIsbn).find(Boolean) || '',
    pages,
    pagesEstimated: false,
    hasCover: Boolean(coverBlob),
    coverBlob
  };
};

// ─── PDF ─────────────────────────────────────────────────────────────────────
const decodeUtf16Be = (bytes) => {
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  return out;
};
const decodeTextBytes = (bytes) => {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeUtf16Be(bytes.slice(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return utf8(Uint8Array.from(bytes.slice(3)));
  return latin1(Uint8Array.from(bytes));
};

const decodePdfLiteral = (raw) => {
  const bytes = [];
  const escapes = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      bytes.push(ch.charCodeAt(0) & 0xff);
      continue;
    }
    const next = raw[++i];
    if (next in escapes) bytes.push(escapes[next]);
    else if (/[0-7]/.test(next)) {
      let oct = next;
      while (oct.length < 3 && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
      bytes.push(Number.parseInt(oct, 8) & 0xff);
    } else if (next === '\r' || next === '\n') {
      if (next === '\r' && raw[i + 1] === '\n') i += 1;
    } else if (next !== undefined) bytes.push(next.charCodeAt(0) & 0xff);
  }
  return decodeTextBytes(bytes);
};

const readPdfString = (text, start) => {
  let i = start;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  if (text[i] === '(') {
    let depth = 0;
    let raw = '';
    for (; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === '\\') {
        raw += ch + (text[i + 1] ?? '');
        i += 1;
        continue;
      }
      if (ch === '(') {
        depth += 1;
        if (depth === 1) continue;
      } else if (ch === ')') {
        depth -= 1;
        if (depth === 0) return decodePdfLiteral(raw);
      }
      raw += ch;
    }
    return '';
  }
  if (text[i] === '<' && text[i + 1] !== '<') {
    const end = text.indexOf('>', i);
    if (end < 0) return '';
    const hex = text.slice(i + 1, end).replace(/\s/g, '');
    const bytes = [];
    for (let k = 0; k + 1 < hex.length; k += 2) bytes.push(Number.parseInt(hex.slice(k, k + 2), 16));
    return decodeTextBytes(bytes);
  }
  return '';
};

// Phones have little memory: whole files up to 32 MB, else the first and last 6 MB, where the
// trailer and (usually) the document-info objects live.
const MAX_PDF_FULL_READ = 32 * 1024 * 1024;
const PDF_SLICE = 6 * 1024 * 1024;

const readPdf = async (file) => {
  const bytes =
    file.size <= MAX_PDF_FULL_READ
      ? await bytesOf(file, 0, file.size)
      : new Uint8Array(
          await new Blob([file.slice(0, PDF_SLICE), '\n', file.slice(file.size - PDF_SLICE, file.size)]).arrayBuffer()
        );
  const text = latin1(bytes);

  let streamObjects = null;
  const decodeObjectStreams = async () => {
    if (streamObjects) return streamObjects;
    streamObjects = new Map();
    if (!canInflate) return streamObjects;
    const marker = /\/Type\s*\/ObjStm\b/g;
    let match;
    let decodedBytes = 0;
    while ((match = marker.exec(text)) && decodedBytes < 64 * 1024 * 1024) {
      const dictStart = text.lastIndexOf('obj', match.index);
      const streamKeyword = text.indexOf('stream', match.index);
      if (dictStart < 0 || streamKeyword < 0 || streamKeyword - match.index > 4000) continue;
      const dict = text.slice(dictStart, streamKeyword);
      if (/\/Predictor|\/Filter\s*\[?\s*\/(?!FlateDecode)/.test(dict)) continue;
      let dataStart = streamKeyword + 6;
      if (text[dataStart] === '\r') dataStart += 1;
      if (text[dataStart] === '\n') dataStart += 1;
      const length = dict.match(/\/Length\s+(\d+)(\s+\d+\s+R)?/);
      const directLength = length && !length[2] ? Number(length[1]) : null;
      const dataEnd = directLength !== null ? dataStart + directLength : text.indexOf('endstream', dataStart);
      if (dataEnd <= dataStart) continue;
      let decoded;
      try {
        const raw = bytes.subarray(dataStart, dataEnd);
        decoded = /\/FlateDecode/.test(dict) ? latin1(await inflate(raw, 'deflate')) : latin1(raw);
      } catch {
        continue;
      }
      decodedBytes += decoded.length;
      const first = Number(dict.match(/\/First\s+(\d+)/)?.[1]);
      const count = Number(dict.match(/\/N\s+(\d+)/)?.[1]);
      if (!Number.isFinite(first) || !Number.isFinite(count)) continue;
      const pairs = decoded.slice(0, first).trim().split(/\s+/).map(Number);
      for (let k = 0; k < count; k += 1) {
        const objectNumber = pairs[k * 2];
        const offset = pairs[k * 2 + 1];
        const next = k + 1 < count ? pairs[k * 2 + 3] : decoded.length - first;
        if (Number.isFinite(objectNumber) && Number.isFinite(offset))
          streamObjects.set(objectNumber, decoded.slice(first + offset, first + next));
      }
    }
    return streamObjects;
  };
  const getObject = async (objectNumber) => {
    const re = new RegExp(`(?:^|[^0-9])${objectNumber}\\s+\\d+\\s+obj\\b([\\s\\S]*?)endobj`, 'g');
    let body = null;
    for (const m of text.matchAll(re)) body = m[1];
    return body ?? (await decodeObjectStreams()).get(objectNumber) ?? null;
  };
  const lastRef = (key) => {
    let ref = null;
    for (const m of text.matchAll(new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`, 'g'))) ref = Number(m[1]);
    return ref;
  };
  const dictString = async (dict, key) => {
    const m = new RegExp(`/${key}(?![A-Za-z0-9])`).exec(dict || '');
    if (!m) return '';
    const after = m.index + m[0].length;
    const ref = dict.slice(after).match(/^\s*(\d+)\s+\d+\s+R/);
    const value = ref ? readPdfString((await getObject(Number(ref[1]))) || '', 0) : readPdfString(dict, after);
    return value.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  };

  const infoRef = lastRef('Info');
  const info = infoRef !== null ? (await getObject(infoRef)) || '' : '';
  const xmpStart = text.indexOf('<x:xmpmeta');
  const xmpEnd = xmpStart >= 0 ? text.indexOf('</x:xmpmeta>', xmpStart) : -1;
  const xmp = xmpEnd > 0 ? utf8(latin1ToBytes(text.slice(xmpStart, xmpEnd))) : '';

  const title = [await dictString(info, 'Title'), xmpValue(xmp, 'title')].find((t) => !isWeakTitle(t)) || '';
  const rootRef = lastRef('Root');
  const catalog = rootRef !== null ? (await getObject(rootRef)) || '' : '';
  const pagesRef = catalog.match(/\/Pages\s+(\d+)\s+\d+\s+R/)?.[1];
  const pagesCount = Number(((pagesRef ? await getObject(Number(pagesRef)) : '') || '').match(/\/Count\s+(\d+)/)?.[1]);
  const subject = (await dictString(info, 'Subject')) || xmpValue(xmp, 'description');
  const keywords = await dictString(info, 'Keywords');
  return {
    title: title.slice(0, 300),
    author: ((await dictString(info, 'Author')) || xmpValue(xmp, 'creator')).slice(0, 300),
    publisher: (await dictString(info, 'EBX_PUBLISHER')) || xmpValue(xmp, 'publisher'),
    publishedYear: null,
    language: languageName(xmpValue(xmp, 'language')),
    description: subject.slice(0, 2000),
    subjects: keywords
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8),
    isbn: findIsbn(`${subject} ${keywords} ${xmp.match(/ISBN[^<]{0,30}/i)?.[0] || ''}`),
    pages: Number.isFinite(pagesCount) && pagesCount > 0 && pagesCount < 100000 ? pagesCount : null,
    pagesEstimated: false,
    hasCover: false
  };
};

// ─── MOBI / AZW / AZW3 / PRC ─────────────────────────────────────────────────
const readMobi = async (file) => {
  const header = await bytesOf(file, 0, 78);
  if (header.length < 78) return null;
  const type = latin1(header.subarray(60, 68));
  if (!['BOOKMOBI', 'TEXtREAd'].includes(type)) return null;
  const hv = new DataView(header.buffer);
  const recordCount = hv.getUint16(76);
  const list = await bytesOf(file, 78, 78 + Math.min(recordCount, 2) * 8);
  const lv = new DataView(list.buffer);
  const start = lv.getUint32(0);
  const end = recordCount > 1 ? lv.getUint32(8) : file.size;
  const palmName = latin1(header.subarray(0, 32)).replace(/\0.*$/s, '').replace(/_/g, ' ');
  const result = { title: palmName, author: '' };
  if (type !== 'BOOKMOBI' || end <= start || end - start > 4 * 1024 * 1024) return result;
  const record0 = await bytesOf(file, start, end);
  const rv = new DataView(record0.buffer);
  if (latin1(record0.subarray(16, 20)) !== 'MOBI') return result;
  const mobiLength = rv.getUint32(20);
  const decode = rv.getUint32(28) === 65001 ? utf8 : latin1;
  const nameOffset = rv.getUint32(84);
  const nameLength = rv.getUint32(88);
  const fullName = decode(record0.subarray(nameOffset, nameOffset + nameLength));
  const exth = new Map();
  const exthStart = 16 + mobiLength;
  if ((rv.getUint32(128) & 0x40) !== 0 && latin1(record0.subarray(exthStart, exthStart + 4)) === 'EXTH') {
    const count = rv.getUint32(exthStart + 8);
    let cursor = exthStart + 12;
    for (let i = 0; i < count && cursor + 8 <= record0.length; i += 1) {
      const recType = rv.getUint32(cursor);
      const recLength = rv.getUint32(cursor + 4);
      if (recLength < 8) break;
      if (!exth.has(recType)) exth.set(recType, []);
      exth.get(recType).push(decode(record0.subarray(cursor + 8, cursor + recLength)).trim());
      cursor += recLength;
    }
  }
  const values = (t) => (exth.get(t) || []).filter(Boolean);
  return {
    title: clean(values(503)[0] || fullName || palmName),
    author: values(100)
      .map((a) => clean(a))
      .join(', '),
    publisher: clean(values(101)[0]),
    publishedYear: yearFrom(values(106)[0]),
    language: languageName(values(524)[0]),
    description: clean(values(103)[0], 5000),
    subjects: values(105)
      .map((s) => clean(s, 100))
      .slice(0, 8),
    isbn: findIsbn(values(104)[0]),
    asin: values(113)[0] || '',
    pages: null,
    pagesEstimated: false,
    hasCover: exth.has(201)
  };
};

// ─── FB2 ─────────────────────────────────────────────────────────────────────
const readFb2 = async (file) => {
  const xml = utf8(await bytesOf(file, 0, 256 * 1024));
  const titleInfo = xml.match(/<title-info>([\s\S]*?)<\/title-info>/i)?.[1] || '';
  const authors = [...titleInfo.matchAll(/<author>([\s\S]*?)<\/author>/gi)].map((m) =>
    ['first-name', 'middle-name', 'last-name']
      .map((t) => clean(m[1].match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1]))
      .filter(Boolean)
      .join(' ')
  );
  return {
    title: clean(titleInfo.match(/<book-title>([\s\S]*?)<\/book-title>/i)?.[1]),
    author: authors.filter(Boolean).join(', '),
    publisher: clean(xml.match(/<publisher>([\s\S]*?)<\/publisher>/i)?.[1]),
    publishedYear: yearFrom(titleInfo.match(/<date[^>]*>([\s\S]*?)<\/date>/i)?.[1]),
    language: languageName(clean(titleInfo.match(/<lang>([\s\S]*?)<\/lang>/i)?.[1])),
    description: clean(titleInfo.match(/<annotation>([\s\S]*?)<\/annotation>/i)?.[1], 5000),
    subjects: [...titleInfo.matchAll(/<genre>([\s\S]*?)<\/genre>/gi)].map((m) => clean(m[1])).slice(0, 8),
    isbn: findIsbn(xml.match(/<isbn>([\s\S]*?)<\/isbn>/i)?.[1]),
    pages: null,
    pagesEstimated: false,
    hasCover: /<coverpage>/i.test(titleInfo)
  };
};

const READERS = {
  epub: readEpub,
  pdf: readPdf,
  mobi: readMobi,
  azw: readMobi,
  azw3: readMobi,
  prc: readMobi,
  fb2: readFb2
};

// ─── fingerprint ─────────────────────────────────────────────────────────────
const SAMPLE_BYTES = 64 * 1024;
/**
 * Same value as the server scanner's quickFingerprint (SHA-1 of size + first/last 64 KB), so a
 * book picked on a phone is recognised as the same file the PC scanner saw. Needs a secure
 * context (https or localhost); returns null elsewhere.
 */
export const quickFingerprint = async (file) => {
  if (!globalThis.crypto?.subtle) return null;
  const parts = [
    new TextEncoder().encode(String(file.size)),
    await bytesOf(file, 0, Math.min(SAMPLE_BYTES, file.size))
  ];
  if (file.size > SAMPLE_BYTES * 2) parts.push(await bytesOf(file, file.size - SAMPLE_BYTES, file.size));
  const digest = await crypto.subtle.digest('SHA-1', await new Blob(parts).arrayBuffer());
  return `fp1:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
};

/**
 * Details of one picked file. `meta` matches the server scanner's readEbookMetadata output;
 * `coverBlob` (EPUB only) is the embedded cover, for an on-screen preview.
 */
export const readPickedBook = async (file) => {
  const ext = extensionOfName(file.name);
  let embedded = null;
  let error = '';
  try {
    embedded = READERS[ext] ? await READERS[ext](file) : null;
  } catch (err) {
    error = err?.message || 'Could not read the file’s details.';
  }
  const fingerprint = await quickFingerprint(file).catch(() => null);
  return {
    ext,
    fingerprint,
    coverBlob: embedded?.coverBlob || null,
    meta: combineMetadata(embedded, file.name, error)
  };
};
