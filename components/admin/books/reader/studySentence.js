import { offsetsToRange } from '@utils/books/reader/anchoring';

// Resolve the tap in the chapter document, then segment the whole paragraph
// so markup and line wrapping never become sentence boundaries.
export function studySentence(block, x, y) {
  const doc = block.ownerDocument;
  const point = doc.caretPositionFromPoint?.(x, y);
  const caret = doc.caretRangeFromPoint?.(x, y);
  const node = point?.offsetNode ?? caret?.startContainer;
  if (!node || !block.contains(node)) return null;
  const prefix = doc.createRange();
  prefix.selectNodeContents(block);
  prefix.setEnd(node, point?.offset ?? caret.startOffset);
  const text = block.textContent;
  let index = prefix.toString().length;
  // A caret on the right half of punctuation lands just after it.
  if (index && (!text[index] || /\s/.test(text[index]))) index--;
  const lang = block.closest('[lang]')?.lang || doc.documentElement.getAttribute('xml:lang');
  let segment;
  if (Intl.Segmenter) {
    let locale;
    try {
      locale = Intl.getCanonicalLocales(lang || undefined)[0];
    } catch {
      /* Invalid language metadata: use the browser default. */
    }
    segment = new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text).containing(index);
  } else {
    const match = Array.from(text.matchAll(/[^.!?。！？]+[.!?。！？]*\s*/gu)).find(
      (m) => m.index + m[0].length > index
    );
    if (match) segment = { index: match.index, segment: match[0] };
  }
  if (!segment?.segment.trim()) return null;
  const start = segment.index + segment.segment.search(/\S/);
  return offsetsToRange(block, start, start + segment.segment.trim().length);
}
