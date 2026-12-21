// Text anchoring for reader annotations. A selection is stored as character
// offsets into a root element's text (a chapter body, or one PDF page's text
// layer) plus the quoted text and a little surrounding context. Restoring
// prefers the offsets and falls back to searching for the quote, so small
// changes in how the text is laid out don't lose an annotation.

const textNodes = (root) => {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
  return nodes;
};

/** Character offset of (node, offset) within root's text. */
const offsetOf = (root, container, offset) => {
  const doc = root.ownerDocument;
  const range = doc.createRange();
  range.setStart(root, 0);
  range.setEnd(container, offset);
  return range.toString().length;
};

export const rangeToOffsets = (root, range) => {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = offsetOf(root, range.startContainer, range.startOffset);
  const end = offsetOf(root, range.endContainer, range.endOffset);
  return end > start ? { start, end } : null;
};

export const offsetsToRange = (root, start, end) => {
  const doc = root.ownerDocument;
  const range = doc.createRange();
  let position = 0;
  let startSet = false;
  for (const node of textNodes(root)) {
    const length = node.data.length;
    if (!startSet && start <= position + length) {
      range.setStart(node, Math.max(0, start - position));
      startSet = true;
    }
    if (startSet && end <= position + length) {
      range.setEnd(node, Math.max(0, end - position));
      return range;
    }
    position += length;
  }
  return null;
};

export const rootText = (root) => root.textContent || '';

/** Context saved with an annotation, and the sentence-ish snippet sent to the AI for word meanings. */
export const describeSelection = (root, start, end) => {
  const text = rootText(root);
  const quote = text.slice(start, end);
  const prefix = text.slice(Math.max(0, start - 40), start);
  const suffix = text.slice(end, end + 40);
  // Expand to sentence boundaries (bounded), for the AI's context.
  let s = start;
  let e = end;
  while (s > 0 && start - s < 300 && !/[.!?。]\s/.test(text.slice(s - 2, s))) s -= 1;
  while (e < text.length && e - end < 300 && !/[.!?。]/.test(text[e - 1] || '')) e += 1;
  return { quote, prefix, suffix, context: text.slice(s, e).replace(/\s+/g, ' ').trim() };
};

/** Finds a stored annotation in root: offsets first, then the quote (closest to the old offset). */
export const locate = (root, { start, end, quote, prefix = '' }) => {
  const text = rootText(root);
  if (Number.isFinite(start) && Number.isFinite(end) && text.slice(start, end) === quote) return { start, end };
  if (!quote) return null;
  let best = null;
  for (let i = text.indexOf(quote); i !== -1; i = text.indexOf(quote, i + 1)) {
    const prefixMatches = prefix && text.slice(Math.max(0, i - prefix.length), i) === prefix;
    const distance = Number.isFinite(start) ? Math.abs(i - start) : 0;
    const score = (prefixMatches ? 0 : 1e9) + distance;
    if (!best || score < best.score) best = { start: i, end: i + quote.length, score };
  }
  return best && { start: best.start, end: best.end };
};

export const isSingleWord = (text) => {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= 40 && !/\s/.test(trimmed) && /\p{L}/u.test(trimmed);
};

// ─── EPUB: wrap ranges in <mark> elements ────────────────────────────────────
export const wrapRange = (range, id, className, title) => {
  const doc = range.startContainer.ownerDocument;
  const marks = [];
  const common = range.commonAncestorContainer;
  const root = common.nodeType === 3 ? common.parentNode : common;
  // Work out every [node, start, end] segment first: splitting text nodes moves live range boundaries.
  const segments = textNodes(root)
    .filter((node) => range.intersectsNode(node))
    .map((node) => [
      node,
      node === range.startContainer ? range.startOffset : 0,
      node === range.endContainer ? range.endOffset : node.data.length
    ])
    .filter(([node, s, e]) => e > s && node.data.slice(s, e).trim());
  for (const [node, s, e] of segments) {
    if (e < node.data.length) node.splitText(e); // node is now [0, e)
    const target = s > 0 ? node.splitText(s) : node; // target is [s, e)
    const mark = doc.createElementNS('http://www.w3.org/1999/xhtml', 'mark');
    mark.className = className;
    mark.dataset.annotationId = id;
    if (title) mark.title = title;
    target.parentNode.insertBefore(mark, target);
    mark.appendChild(target);
    marks.push(mark);
  }
  return marks;
};

export const unwrapMarks = (root, id) => {
  const selector = id ? `mark[data-annotation-id="${id}"]` : 'mark[data-annotation-id]';
  for (const mark of root.querySelectorAll(selector)) {
    const parent = mark.parentNode;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
};
