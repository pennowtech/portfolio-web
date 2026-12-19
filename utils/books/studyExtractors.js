import imageCompression from 'browser-image-compression';

let pdfjsPromise = null;
const loadPdfjs = () => {
  pdfjsPromise ||= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    return pdfjs;
  });
  return pdfjsPromise;
};

export const extractPdfText = async (file, { startPage = 1, endPage = 10 } = {}) => {
  const pdfjs = await loadPdfjs();
  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const from = Math.max(1, Math.min(startPage, doc.numPages));
  const to = Math.max(from, Math.min(endPage, doc.numPages));
  const chunks = [];
  for (let p = from; p <= to; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => item.str || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) chunks.push(`[Page ${p}]\n${pageText}`);
  }
  return {
    text: chunks.join('\n\n').slice(0, 50000),
    numPages: doc.numPages,
    rangeLabel: `pp. ${from}–${to} of ${doc.numPages}`
  };
};

const stripHtml = (html) =>
  String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const inflateRaw = async (bytes) => {
  if (typeof DecompressionStream === 'undefined') return '';
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Response(stream).text();
};

export const extractEpubText = async (file, { maxChars = 45000 } = {}) => {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer);
  const decoder = new TextDecoder();
  const chapters = [];
  let offset = 0;

  while (offset + 30 < buf.length && chapters.join('\n\n').length < maxChars) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = decoder.decode(buf.subarray(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    if (/\.(xhtml|html|htm)$/i.test(name) && !/nav|toc/i.test(name) && compSize > 0 && dataEnd <= buf.length) {
      try {
        const rawBytes = buf.subarray(dataStart, dataEnd);
        const rawHtml = method === 0 ? decoder.decode(rawBytes) : method === 8 ? await inflateRaw(rawBytes) : '';
        const text = stripHtml(rawHtml);
        if (text.length > 80) {
          chapters.push(`[${name.split('/').pop()}]\n${text}`);
        }
      } catch {
        // skip unreadable entry
      }
    }
    if (compSize === 0 && (view.getUint16(offset + 6, true) & 0x08) !== 0) break;
    offset = dataEnd;
  }

  const combined = chapters.join('\n\n').slice(0, maxChars);
  return {
    text: combined,
    chapterCount: chapters.length,
    rangeLabel: chapters.length ? `${chapters.length} sections extracted` : 'EPUB text'
  };
};

export const compressImageToDataUrl = async (file) => {
  const compressed = await imageCompression(file, {
    maxSizeMB: 0.7,
    maxWidthOrHeight: 1600,
    useWebWorker: true
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(compressed);
  });
};
