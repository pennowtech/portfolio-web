// Reads bibliographic metadata embedded in e-book files without third-party
// parsers: EPUB (OPF package), PDF (Info dictionary + XMP), MOBI/AZW/AZW3/PRC
// (PalmDB + EXTH records) and FB2 (XML title-info). Anything else, or a file
// whose metadata is empty, falls back to parsing the file name.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { withZip } from './zipReader';

import {
  attr,
  clean,
  combineMetadata,
  findIsbn,
  isWeakTitle,
  languageName,
  normalizeIsbn,
  parseFileName,
  stripTags,
  tagValues,
  xmpValue,
  yearFrom
} from './bookTextUtils';

// Re-exported for existing importers (libraryScan.js).
export { findIsbn, isWeakTitle, normalizeIsbn, parseFileName };

// ─── EPUB ───────────────────────────────────────────────────────────────────
export const readEpubPackage = async (filePath) =>
  withZip(filePath, async (zip) => {
    const container = (await zip.read('META-INF/container.xml'))?.toString('utf8') || '';
    const rootfileTag = container.match(/<rootfile\b[^>]*>/i)?.[0] || '';
    let opfPath = attr(rootfileTag, 'full-path');
    if (!opfPath) opfPath = [...zip.entries.keys()].find((name) => name.toLowerCase().endsWith('.opf')) || '';
    const opf = opfPath ? (await zip.read(opfPath))?.toString('utf8') || '' : '';
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';

    const manifest = new Map();
    for (const [tag] of opf.matchAll(/<item\b[^>]*>/gi)) {
      const id = attr(tag, 'id');
      manifest.set(id, {
        id,
        href: attr(tag, 'href'),
        mediaType: attr(tag, 'media-type'),
        properties: attr(tag, 'properties')
      });
    }
    const spine = [...opf.matchAll(/<itemref\b[^>]*>/gi)]
      .map(([tag]) => manifest.get(attr(tag, 'idref')))
      .filter((item) => item?.href)
      .map((item) => opfDir + item.href);

    const items = [...manifest.values()];
    const coverMetaId = attr(opf.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/i)?.[0] || '', 'content');
    const coverItem =
      items.find((item) => item.properties.split(/\s+/).includes('cover-image')) ||
      manifest.get(coverMetaId) ||
      items.find((item) => item.mediaType.startsWith('image/') && /cover/i.test(`${item.id} ${item.href}`));

    const identifiers = tagValues(opf, 'identifier').map(stripTags);
    const isbn = identifiers.map(findIsbn).find(Boolean) || '';
    const spineBytes = spine.reduce(
      (sum, href) => sum + (zip.entries.get(decodeURI(href))?.size || zip.entries.get(href)?.size || 0),
      0
    );

    return {
      opfDir,
      spine,
      coverHref: coverItem?.mediaType?.startsWith('image/') ? opfDir + coverItem.href : '',
      metadata: {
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
        isbn,
        pages: null,
        pagesEstimated: false
      },
      spineBytes
    };
  });

const CHARS_PER_PAGE = 1800;
const MAX_TEXT_SCAN_BYTES = 60 * 1024 * 1024;

/** Print page count from the EPUB page list when the publisher included one, else an estimate from the text. */
const countEpubPages = (filePath, pkg) =>
  withZip(filePath, async (zip) => {
    for (const name of zip.entries.keys()) {
      if (!/\.(ncx|x?html?)$/i.test(name) || zip.entries.get(name).size > 4 * 1024 * 1024) continue;
      if (!/\.ncx$/i.test(name) && !/nav|toc/i.test(name)) continue;
      const xml = (await zip.read(name)).toString('utf8');
      const ncxTargets = xml.match(/<pageTarget\b/gi)?.length || 0;
      const navList = xml.match(/<nav\b[^>]*epub:type\s*=\s*["'][^"']*page-list[\s\S]*?<\/nav>/i)?.[0];
      const navTargets = navList ? navList.match(/<a\b/gi)?.length || 0 : 0;
      if (ncxTargets || navTargets) return { pages: Math.max(ncxTargets, navTargets), estimated: false };
    }
    if (!pkg.spineBytes || pkg.spineBytes > MAX_TEXT_SCAN_BYTES) return { pages: null, estimated: true };
    let characters = 0;
    for (const href of pkg.spine) {
      const data = (await zip.read(decodeURI(href))) || (await zip.read(href));
      if (!data) continue;
      characters += data
        .toString('utf8')
        .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[#\w]+;/g, ' ')
        .replace(/\s+/g, ' ').length;
    }
    return { pages: characters ? Math.max(1, Math.round(characters / CHARS_PER_PAGE)) : null, estimated: true };
  });

const readEpub = async (filePath) => {
  const pkg = await readEpubPackage(filePath);
  const { pages, estimated } = await countEpubPages(filePath, pkg).catch(() => ({ pages: null, estimated: true }));
  return { ...pkg.metadata, pages, pagesEstimated: estimated, hasCover: Boolean(pkg.coverHref) };
};

// ─── PDF ────────────────────────────────────────────────────────────────────
const readSlices = async (filePath, sliceBytes) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (size <= sliceBytes * 2) {
      const all = Buffer.alloc(size);
      await handle.read(all, 0, size, 0);
      return { head: all, tail: Buffer.alloc(0), size };
    }
    const head = Buffer.alloc(sliceBytes);
    const tail = Buffer.alloc(sliceBytes);
    await handle.read(head, 0, sliceBytes, 0);
    await handle.read(tail, 0, sliceBytes, size - sliceBytes);
    return { head, tail, size };
  } finally {
    await handle.close();
  }
};

const decodeUtf16Be = (bytes) => {
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  return out;
};

const decodePdfLiteral = (raw) => {
  const bytes = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      bytes.push(ch.charCodeAt(0) & 0xff);
      continue;
    }
    const next = raw[++i];
    const escapes = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };
    if (next in escapes) bytes.push(escapes[next]);
    else if (/[0-7]/.test(next)) {
      let oct = next;
      while (oct.length < 3 && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
      bytes.push(Number.parseInt(oct, 8) & 0xff);
    } else if (next === '\r' || next === '\n') {
      if (next === '\r' && raw[i + 1] === '\n') i += 1;
    } else if (next !== undefined) bytes.push(next.charCodeAt(0) & 0xff);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeUtf16Be(bytes.slice(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return Buffer.from(bytes.slice(3)).toString('utf8');
  return Buffer.from(bytes).toString('latin1');
};

// Reads one PDF string object starting at `start`: a literal "(...)" (nested
// parentheses and escapes allowed) or a hex string "<...>".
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
    const bytes = Buffer.from(text.slice(i + 1, end).replace(/\s/g, ''), 'hex');
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeUtf16Be([...bytes.subarray(2)]);
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return bytes.subarray(3).toString('utf8');
    return bytes.toString('latin1');
  }
  return '';
};

const MAX_PDF_FULL_READ = 150 * 1024 * 1024;
const MAX_OBJECT_STREAM_BYTES = 200 * 1024 * 1024;

const readPdfBytes = async (filePath) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (size <= MAX_PDF_FULL_READ) {
      const all = Buffer.alloc(size);
      await handle.read(all, 0, size, 0);
      return all;
    }
  } finally {
    await handle.close();
  }
  // Very large scans: the trailer and (usually) the metadata objects are near the start or the end.
  const { head, tail } = await readSlices(filePath, 16 * 1024 * 1024);
  return Buffer.concat([head, Buffer.from('\n'), tail]);
};

/**
 * Minimal PDF object access: finds `N G obj ... endobj` in the file body, and
 * falls back to compressed object streams (/Type /ObjStm, PDF 1.5+), which is
 * where many modern PDFs keep their document-info dictionary.
 */
const createPdfObjects = (buffer) => {
  const text = buffer.toString('latin1');
  let streamObjects = null;

  const decodeObjectStreams = () => {
    if (streamObjects) return streamObjects;
    streamObjects = new Map();
    let decodedBytes = 0;
    const marker = /\/Type\s*\/ObjStm\b/g;
    let match;
    while ((match = marker.exec(text)) && decodedBytes < MAX_OBJECT_STREAM_BYTES) {
      const dictStart = text.lastIndexOf('obj', match.index);
      const streamKeyword = text.indexOf('stream', match.index);
      if (dictStart < 0 || streamKeyword < 0 || streamKeyword - match.index > 4000) continue;
      const dict = text.slice(dictStart, streamKeyword);
      if (/\/Predictor|\/Filter\s*\[?\s*\/(?!FlateDecode)/.test(dict)) continue;
      let dataStart = streamKeyword + 6;
      if (text[dataStart] === '\r') dataStart += 1;
      if (text[dataStart] === '\n') dataStart += 1;
      // "/Length 9685 0 R" is a reference, not a byte count; fall back to the endstream keyword.
      const length = dict.match(/\/Length\s+(\d+)(\s+\d+\s+R)?/);
      const directLength = length && !length[2] ? Number(length[1]) : null;
      const dataEnd = directLength !== null ? dataStart + directLength : text.indexOf('endstream', dataStart);
      if (dataEnd <= dataStart) continue;
      let decoded;
      try {
        const raw = buffer.subarray(dataStart, dataEnd);
        decoded = /\/FlateDecode/.test(dict)
          ? zlib.inflateSync(raw, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1')
          : raw.toString('latin1');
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

  const getObject = (objectNumber) => {
    // The last definition wins (incremental updates append newer versions).
    const re = new RegExp(`(?:^|[^0-9])${objectNumber}\\s+\\d+\\s+obj\\b([\\s\\S]*?)endobj`, 'g');
    let body = null;
    for (const m of text.matchAll(re)) body = m[1];
    return body ?? decodeObjectStreams().get(objectNumber) ?? null;
  };

  const lastRef = (key) => {
    let ref = null;
    for (const m of text.matchAll(new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`, 'g'))) ref = Number(m[1]);
    return ref;
  };

  /** A string entry of a dictionary, following an indirect reference if needed. */
  const dictString = (dict, key) => {
    const m = new RegExp(`/${key}(?![A-Za-z0-9])`).exec(dict || '');
    if (!m) return '';
    const after = m.index + m[0].length;
    const ref = dict.slice(after).match(/^\s*(\d+)\s+\d+\s+R/);
    const value = ref ? readPdfString(getObject(Number(ref[1])) || '', 0) : readPdfString(dict, after);
    return value.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  };

  return { text, getObject, lastRef, dictString };
};

const readPdf = async (filePath) => {
  const pdf = createPdfObjects(await readPdfBytes(filePath));
  const infoRef = pdf.lastRef('Info');
  const info = infoRef !== null ? pdf.getObject(infoRef) || '' : '';

  const xmpStart = pdf.text.indexOf('<x:xmpmeta');
  const xmpEnd = xmpStart >= 0 ? pdf.text.indexOf('</x:xmpmeta>', xmpStart) : -1;
  const xmp = xmpEnd > 0 ? Buffer.from(pdf.text.slice(xmpStart, xmpEnd), 'latin1').toString('utf8') : '';

  const infoTitle = pdf.dictString(info, 'Title');
  const xmpTitle = xmpValue(xmp, 'title');
  const title = [infoTitle, xmpTitle].find((t) => !isWeakTitle(t)) || '';

  const rootRef = pdf.lastRef('Root');
  const catalog = rootRef !== null ? pdf.getObject(rootRef) || '' : '';
  const pagesRef = catalog.match(/\/Pages\s+(\d+)\s+\d+\s+R/)?.[1];
  const pagesCount = Number((pagesRef ? pdf.getObject(Number(pagesRef)) : '')?.match(/\/Count\s+(\d+)/)?.[1]);

  const subject = pdf.dictString(info, 'Subject') || xmpValue(xmp, 'description');
  const keywords = pdf.dictString(info, 'Keywords');
  return {
    title: title.slice(0, 300),
    author: (pdf.dictString(info, 'Author') || xmpValue(xmp, 'creator')).slice(0, 300),
    publisher: pdf.dictString(info, 'EBX_PUBLISHER') || xmpValue(xmp, 'publisher'),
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

// ─── MOBI / AZW / AZW3 / PRC ────────────────────────────────────────────────
const readMobiStructure = async (filePath) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(78);
    await handle.read(header, 0, 78, 0);
    const type = header.toString('latin1', 60, 68);
    if (!['BOOKMOBI', 'TEXtREAd'].includes(type)) {
      await handle.close();
      return null;
    }
    const recordCount = header.readUInt16BE(76);
    const list = Buffer.alloc(recordCount * 8);
    await handle.read(list, 0, list.length, 78);
    const offsets = Array.from({ length: recordCount }, (_, i) => list.readUInt32BE(i * 8));
    const { size } = await handle.stat();
    const recordBytes = async (index) => {
      if (index < 0 || index >= recordCount) return null;
      const start = offsets[index];
      const end = index + 1 < recordCount ? offsets[index + 1] : size;
      if (end <= start || end - start > 32 * 1024 * 1024) return null;
      const buffer = Buffer.alloc(end - start);
      await handle.read(buffer, 0, buffer.length, start);
      return buffer;
    };
    const record0 = await recordBytes(0);
    const result = {
      type,
      palmName: header.toString('latin1', 0, 32).replace(/\0.*$/s, ''),
      exth: new Map(),
      title: ''
    };
    if (type !== 'BOOKMOBI' || !record0 || record0.toString('latin1', 16, 20) !== 'MOBI')
      return { ...result, recordBytes, close: () => handle.close() };

    const mobiLength = record0.readUInt32BE(20);
    const encoding = record0.readUInt32BE(28) === 65001 ? 'utf8' : 'latin1';
    const nameOffset = record0.readUInt32BE(84);
    const nameLength = record0.readUInt32BE(88);
    result.title = record0.toString(encoding, nameOffset, nameOffset + nameLength);
    result.firstImage = record0.readUInt32BE(108);
    const hasExth = (record0.readUInt32BE(128) & 0x40) !== 0;
    const exthStart = 16 + mobiLength;
    if (hasExth && record0.toString('latin1', exthStart, exthStart + 4) === 'EXTH') {
      const count = record0.readUInt32BE(exthStart + 8);
      let cursor = exthStart + 12;
      for (let i = 0; i < count && cursor + 8 <= record0.length; i += 1) {
        const recType = record0.readUInt32BE(cursor);
        const recLength = record0.readUInt32BE(cursor + 4);
        if (recLength < 8) break;
        const data = record0.subarray(cursor + 8, cursor + recLength);
        if (!result.exth.has(recType)) result.exth.set(recType, []);
        result.exth.get(recType).push(data);
        cursor += recLength;
      }
    }
    result.encoding = encoding;
    return { ...result, recordBytes, close: () => handle.close() };
  } catch (error) {
    await handle.close();
    throw error;
  }
};

const readMobi = async (filePath) => {
  const mobi = await readMobiStructure(filePath);
  if (!mobi) return null;
  try {
    const text = (type) =>
      (mobi.exth.get(type) || []).map((b) => b.toString(mobi.encoding || 'utf8').trim()).filter(Boolean);
    return {
      title: clean(text(503)[0] || mobi.title || mobi.palmName.replace(/_/g, ' ')),
      author: text(100)
        .map((a) => clean(a))
        .join(', '),
      publisher: clean(text(101)[0]),
      publishedYear: yearFrom(text(106)[0]),
      language: languageName(text(524)[0]),
      description: clean(text(103)[0], 5000),
      subjects: text(105)
        .map((s) => clean(s, 100))
        .slice(0, 8),
      isbn: findIsbn(text(104)[0]),
      asin: text(113)[0] || '',
      pages: null,
      pagesEstimated: false,
      hasCover: mobi.exth.has(201) && Number.isFinite(mobi.firstImage) && mobi.firstImage !== 0xffffffff
    };
  } finally {
    await mobi.close();
  }
};

// ─── FB2 ────────────────────────────────────────────────────────────────────
const readFb2 = async (filePath) => {
  const { head } = await readSlices(filePath, 256 * 1024);
  const xml = head.toString('utf8');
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

// ─── public API ─────────────────────────────────────────────────────────────
const READERS = {
  epub: readEpub,
  pdf: readPdf,
  mobi: readMobi,
  azw: readMobi,
  azw3: readMobi,
  prc: readMobi,
  fb2: readFb2
};

/** `displayName` is the real file name when `filePath` is a cached copy (phones). */
export const readEbookMetadata = async (filePath, displayName = path.basename(filePath)) => {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  let embedded = null;
  let error = '';
  try {
    embedded = READERS[ext] ? await READERS[ext](filePath) : null;
  } catch (err) {
    error = err?.message || 'Could not read embedded metadata.';
  }
  return combineMetadata(embedded, displayName, error);
};

const IMAGE_SIGNATURES = [
  { bytes: [0xff, 0xd8, 0xff], mimetype: 'image/jpeg', ext: '.jpg' },
  { bytes: [0x89, 0x50, 0x4e, 0x47], mimetype: 'image/png', ext: '.png' },
  { bytes: [0x47, 0x49, 0x46, 0x38], mimetype: 'image/gif', ext: '.gif' }
];

export const detectImage = (buffer) => {
  if (!buffer?.length) return null;
  const hit = IMAGE_SIGNATURES.find((sig) => sig.bytes.every((byte, i) => buffer[i] === byte));
  if (hit) return hit;
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
    return { mimetype: 'image/webp', ext: '.webp' };
  return null;
};

/** Returns { buffer, mimetype, ext } for the embedded cover, or null. */
export const readEmbeddedCover = async (filePath) => {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  let buffer = null;
  if (ext === 'epub') {
    const pkg = await readEpubPackage(filePath);
    if (pkg.coverHref)
      buffer = await withZip(
        filePath,
        async (zip) => (await zip.read(decodeURI(pkg.coverHref))) || zip.read(pkg.coverHref)
      );
  } else if (['mobi', 'azw', 'azw3', 'prc'].includes(ext)) {
    const mobi = await readMobiStructure(filePath);
    if (mobi) {
      try {
        const coverOffset = mobi.exth.get(201)?.[0];
        if (coverOffset?.length >= 4 && Number.isFinite(mobi.firstImage))
          buffer = await mobi.recordBytes(mobi.firstImage + coverOffset.readUInt32BE(0));
      } finally {
        await mobi.close();
      }
    }
  } else if (ext === 'fb2') {
    const { head, tail } = await readSlices(filePath, 4 * 1024 * 1024);
    const xml = `${head.toString('utf8')}${tail.toString('utf8')}`;
    const href = xml.match(/<coverpage>[\s\S]*?href\s*=\s*["']#([^"']+)["']/i)?.[1];
    const binary =
      href &&
      xml.match(
        new RegExp(
          `<binary[^>]*id=["']${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>([\\s\\S]*?)</binary>`,
          'i'
        )
      )?.[1];
    if (binary) buffer = Buffer.from(binary.replace(/\s/g, ''), 'base64');
  }
  const type = detectImage(buffer);
  return type ? { buffer, ...type } : null;
};
