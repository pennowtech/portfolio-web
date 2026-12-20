// Exports the reader's notebook (words, translations, notes, highlights) as an Excel workbook with one
// tab per type, or as CSV files (one per type). The .xlsx is written here directly -- a few XML files in
// an uncompressed zip -- so no spreadsheet library is needed.

export const EXPORT_KINDS = [
  { id: 'word', label: 'Words', sheet: 'Words' },
  { id: 'translation', label: 'Translations', sheet: 'Translations' },
  { id: 'note', label: 'Notes', sheet: 'Notes' },
  { id: 'highlight', label: 'Highlights', sheet: 'Highlights' }
];

const text = (v) => (v === null || v === undefined ? '' : String(v));
const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const added = (a) => (a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : '');
const inContext = (a) =>
  [a.location?.prefix, a.quote, a.location?.suffix].filter(Boolean).join('').replace(/\s+/g, ' ').trim();

const SHEETS = {
  word: {
    columns: [
      ['Word', 18],
      ['Base form', 16],
      ['Part of speech', 12],
      ['Pronunciation', 16],
      ['Meaning here', 36],
      ['Translation', 22],
      ['Other meanings', 40],
      ['Synonyms', 30],
      ['Example from the book', 60],
      ['Example sentence', 60],
      ['Your note', 30],
      ['Chapter', 24],
      ['Added', 11]
    ],
    row: (a, where) => [
      a.ai?.word || a.quote,
      a.ai?.lemma,
      a.ai?.partOfSpeech,
      a.ai?.pronunciation,
      a.ai?.contextMeaning,
      a.ai?.contextTranslation,
      list(a.ai?.otherMeanings)
        .map((m) => `${m.meaning}${m.translation ? ` (${m.translation})` : ''}`)
        .join('; '),
      list(a.ai?.synonyms).join(', '),
      // The sentence the word was looked up in, and a separate, new example sentence.
      a.ai?.context || inContext(a),
      a.ai?.example,
      a.note,
      where(a),
      added(a)
    ]
  },
  translation: {
    columns: [
      ['Text', 40],
      ['Translation', 40],
      ['From', 10],
      ['To', 10],
      ['Sentence in the book', 60],
      ['Your note', 30],
      ['Chapter', 24],
      ['Added', 11]
    ],
    row: (a, where) => [
      a.quote,
      a.ai?.translation,
      a.ai?.sourceLanguage,
      a.ai?.targetLanguage,
      inContext(a),
      a.note,
      where(a),
      added(a)
    ]
  },
  note: {
    columns: [
      ['Passage', 60],
      ['Note', 60],
      ['Chapter', 24],
      ['Added', 11]
    ],
    row: (a, where) => [a.quote, a.note, where(a), added(a)]
  },
  highlight: {
    columns: [
      ['Passage', 70],
      ['Colour', 10],
      ['Note', 40],
      ['Chapter', 24],
      ['Added', 11]
    ],
    row: (a, where) => [a.quote, a.color, a.note, where(a), added(a)]
  }
};

/** [{ id, name, header, widths, rows }] for the chosen kinds that have entries. */
export const buildSheets = (annotations, kinds, where = () => '') =>
  EXPORT_KINDS.filter((k) => kinds.includes(k.id))
    .map((k) => {
      const spec = SHEETS[k.id];
      const rows = annotations.filter((a) => a.kind === k.id).map((a) => spec.row(a, where).map(text));
      return {
        id: k.id,
        name: k.sheet,
        header: spec.columns.map(([h]) => h),
        widths: spec.columns.map(([, w]) => w),
        rows
      };
    })
    .filter((s) => s.rows.length);

// ─── CSV ──────────────────────────────────────────────────────────────────────
const csvCell = (v) => `"${text(v).replace(/"/g, '""')}"`;
export const sheetToCsv = (sheet) =>
  // BOM so Excel opens UTF-8 (umlauts, accents) correctly.
  `﻿${[sheet.header, ...sheet.rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}`;

// ─── XLSX ─────────────────────────────────────────────────────────────────────
const xml = (v) =>
  text(v)
    // Characters XML 1.0 doesn't allow (control codes) would make Excel reject the file.

    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const colName = (i) => {
  let n = i + 1;
  let s = '';
  while (n) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const sheetXml = (sheet) => {
  const rowXml = (cells, r, style) =>
    `<row r="${r}">${cells
      .map((v, c) =>
        v === ''
          ? ''
          : `<c r="${colName(c)}${r}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`
      )
      .join('')}</row>`;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    // Header row stays visible while scrolling.
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${rowXml(sheet.header, 1, 1)}${sheet.rows.map((r, i) => rowXml(r, i + 2, 2)).join('')}</sheetData>` +
    `<autoFilter ref="A1:${colName(sheet.header.length - 1)}${sheet.rows.length + 1}"/>` +
    '</worksheet>'
  );
};

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>' +
  '</styleSheet>';

const workbookFiles = (sheets) => {
  const files = {
    '[Content_Types].xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
        )
        .join('') +
      '</Types>',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    'xl/workbook.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets>' +
      // Excel needs this defined name for the header filters to work.
      `<definedNames>${sheets
        .map(
          (s, i) =>
            `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(s.name)}'!$A$1:$${colName(s.header.length - 1)}$${s.rows.length + 1}</definedName>`
        )
        .join('')}</definedNames>` +
      '</workbook>',
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
        )
        .join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>',
    'xl/styles.xml': STYLES
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s);
  });
  return files;
};

// Uncompressed ("stored") zip: tiny to write, and Excel, Numbers, LibreOffice and Google Sheets all open it.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const zipStored = (files) => {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
};

export const sheetsToXlsx = (sheets) => zipStored(workbookFiles(sheets));

// ─── download ─────────────────────────────────────────────────────────────────
const safeName = (title) =>
  (title || 'book')
    .replace(/[^\p{L}\p{N}-]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);

const download = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Downloads the export. Returns the number of files produced (0 when nothing matched). */
export const exportNotebook = async ({ annotations, kinds, format, title, where }) => {
  const sheets = buildSheets(annotations, kinds, where);
  if (!sheets.length) return 0;
  const base = `${safeName(title)}_notebook`;
  if (format === 'xlsx') {
    download(sheetsToXlsx(sheets), `${base}.xlsx`);
    return 1;
  }
  for (const [i, sheet] of sheets.entries()) {
    // Browsers drop rapid back-to-back downloads; space them out.
    if (i) await new Promise((r) => setTimeout(r, 400));
    download(new Blob([sheetToCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${base}_${sheet.id}s.csv`);
  }
  return sheets.length;
};
