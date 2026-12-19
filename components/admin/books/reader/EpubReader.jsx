import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { FiChevronLeft, FiChevronRight, FiList, FiMinus, FiPlus } from 'react-icons/fi';
import {
  describeSelection,
  isSingleWord,
  locate,
  offsetsToRange,
  rangeToOffsets,
  unwrapMarks,
  wrapRange
} from '@utils/books/reader/anchoring';
import { HIGHLIGHT_COLORS, KIND_UNDERLINE } from '@utils/books/reader/useAnnotations';

const API = '/api/admin/books/library';
const POSITION_KEY = 'sb_books_reader_positions';

const buttonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

const loadPositions = () => {
  try {
    return JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
  } catch {
    return {};
  }
};

const annotationCss = () =>
  [
    'mark[data-annotation-id]{color:inherit;background:transparent;border-radius:2px;cursor:pointer;padding:0 1px;}',
    ...Object.entries(HIGHLIGHT_COLORS).map(([c, v]) => `mark.ann-hl-${c}{background:${v.fill};}`),
    `mark.ann-translation{text-decoration:underline dotted ${KIND_UNDERLINE.translation};text-decoration-thickness:2px;text-underline-offset:3px;}`,
    `mark.ann-word{text-decoration:underline ${KIND_UNDERLINE.word};text-decoration-thickness:2px;text-underline-offset:3px;}`,
    "mark.ann-has-note::after{content:'\\270E';font-size:.7em;vertical-align:super;margin-left:1px;color:#b45309;}",
    'mark.ann-flash{outline:2px solid #f59e0b;outline-offset:2px;}'
  ].join('\n');

const EpubReader = ({ filePath, annotations, onSelection, onAnnotationClick, readerRef }) => {
  const [manifest, setManifest] = useState(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [hash, setHash] = useState('');
  const [fontScale, setFontScale] = useState(100);
  const [tocOpen, setTocOpen] = useState(true);
  const [loadedEntry, setLoadedEntry] = useState('');
  const frameRef = useRef(null);
  const pendingFocusRef = useRef(null);
  const callbacksRef = useRef({ onSelection, onAnnotationClick });
  useEffect(() => {
    callbacksRef.current = { onSelection, onAnnotationClick };
  }, [onSelection, onAnnotationClick]);

  useEffect(() => {
    fetch(`${API}/epub-manifest?path=${encodeURIComponent(filePath)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.ok) throw new Error(data.error?.message || 'Could not open this EPUB.');
        setManifest(data);
        setIndex(Math.min(loadPositions()[filePath] || 0, Math.max(0, data.spine.length - 1)));
      })
      .catch((err) => setError(err.message));
  }, [filePath]);

  useEffect(() => {
    if (!manifest) return;
    const positions = loadPositions();
    positions[filePath] = index;
    localStorage.setItem(POSITION_KEY, JSON.stringify(positions));
  }, [index, manifest, filePath]);

  const frameDoc = () => frameRef.current?.contentDocument;
  const entry = manifest?.spine[index] || '';

  const styleFrame = useCallback(() => {
    const doc = frameDoc();
    if (!doc?.documentElement) return;
    const dark = document.documentElement.classList.contains('dark');
    let style = doc.getElementById('sb-reader-style');
    if (!style) {
      style = doc.createElementNS('http://www.w3.org/1999/xhtml', 'style');
      style.id = 'sb-reader-style';
      (doc.head || doc.documentElement).appendChild(style);
    }
    style.textContent = `html{font-size:${fontScale}%;} body{max-width:42rem;margin:2rem auto !important;padding:0 1.25rem 4rem !important;line-height:1.7;font-family:Georgia,'Iowan Old Style',serif;${dark ? 'background:#0f0d0b !important;color:#e7e2da !important;' : 'background:#fffdf8;color:#1f1a14;'}} img,svg{max-width:100%;height:auto;} a{color:${dark ? '#fbbf24' : '#b45309'};}\n${annotationCss()}`;
  }, [fontScale]);

  useEffect(() => styleFrame(), [styleFrame]);

  // Draw the annotations of the loaded chapter.
  useEffect(() => {
    const doc = frameDoc();
    if (!doc?.body || loadedEntry !== entry) return;
    unwrapMarks(doc.body);
    const mine = annotations.filter((a) => a.location?.format === 'epub' && a.location.entry === entry && a.quote);
    for (const a of mine) {
      const found = locate(doc.body, { ...a.location, quote: a.quote });
      const range = found && offsetsToRange(doc.body, found.start, found.end);
      if (!range) continue;
      const classes = ['ann'];
      if (a.kind === 'highlight') classes.push(`ann-hl-${a.color || 'yellow'}`);
      else classes.push(`ann-${a.kind}`);
      const marks = wrapRange(
        range,
        a.id,
        classes.join(' '),
        a.note || a.ai?.translation || a.ai?.contextTranslation || ''
      );
      if (a.note && marks.length) marks[marks.length - 1].classList.add('ann-has-note');
    }
    const focus = pendingFocusRef.current;
    if (focus?.entry === entry) {
      pendingFocusRef.current = null;
      const target = focus.id ? doc.querySelector(`mark[data-annotation-id="${focus.id}"]`) : null;
      if (target) {
        target.scrollIntoView({ block: 'center' });
        target.classList.add('ann-flash');
        setTimeout(() => target.classList.remove('ann-flash'), 1600);
      }
    }
  }, [annotations, entry, loadedEntry]);

  const reportSelection = useCallback(() => {
    const doc = frameDoc();
    const selection = doc?.getSelection();
    if (!doc?.body || !selection || selection.isCollapsed || !selection.rangeCount) {
      callbacksRef.current.onSelection(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const offsets = rangeToOffsets(doc.body, range);
    if (!offsets) return callbacksRef.current.onSelection(null);
    const { quote, prefix, suffix, context } = describeSelection(doc.body, offsets.start, offsets.end);
    if (!quote.trim()) return callbacksRef.current.onSelection(null);
    const frameRect = frameRef.current.getBoundingClientRect();
    const r = range.getBoundingClientRect();
    callbacksRef.current.onSelection({
      quote: quote.trim(),
      isWord: isSingleWord(quote),
      context,
      location: { format: 'epub', entry, start: offsets.start, end: offsets.end, prefix, suffix },
      rect: {
        top: frameRect.top + r.top,
        bottom: frameRect.top + r.bottom,
        left: frameRect.left + r.left,
        right: frameRect.left + r.right
      }
    });
  }, [entry]);

  const handleFrameLoad = () => {
    const frame = frameRef.current;
    frame?.contentWindow?.scrollTo(0, 0);
    styleFrame();
    const doc = frame?.contentDocument;
    const loc = frame?.contentWindow?.location?.pathname || '';
    if (manifest && loc.startsWith(manifest.base)) {
      const current = decodeURIComponent(loc.slice(manifest.base.length));
      const found = manifest.spine.indexOf(current);
      if (found >= 0 && found !== index) {
        setIndex(found);
        return;
      }
    }
    if (doc) {
      // Listeners live in this (scripted) page; the framed chapter itself runs no scripts.
      doc.addEventListener('mouseup', () => setTimeout(reportSelection, 0));
      doc.addEventListener('keyup', (e) => e.shiftKey && reportSelection());
      doc.addEventListener('mousedown', () => callbacksRef.current.onSelection(null));
      doc.addEventListener('click', (event) => {
        if (!doc.getSelection()?.isCollapsed) return;
        const mark = event.target.closest?.('mark[data-annotation-id]');
        if (!mark) return;
        const frameRect = frame.getBoundingClientRect();
        const r = mark.getBoundingClientRect();
        callbacksRef.current.onAnnotationClick(mark.dataset.annotationId, {
          top: frameRect.top + r.top,
          bottom: frameRect.top + r.bottom,
          left: frameRect.left + r.left,
          right: frameRect.left + r.right
        });
      });
      if (hash) doc.getElementById(hash)?.scrollIntoView();
    }
    setLoadedEntry(entry);
  };

  const go = useCallback(
    (next, nextHash = '') => {
      if (!manifest) return;
      setHash(nextHash);
      setLoadedEntry('');
      setIndex(Math.max(0, Math.min(manifest.spine.length - 1, next)));
    },
    [manifest]
  );

  useImperativeHandle(
    readerRef,
    () => ({
      goTo: (location, id) => {
        if (!manifest || location?.format !== 'epub') return;
        const target = manifest.spine.indexOf(location.entry);
        if (target < 0) return;
        pendingFocusRef.current = { entry: location.entry, id };
        if (target === index && loadedEntry === entry) setLoadedEntry(''); // re-run drawing to focus
        if (target === index) setTimeout(() => setLoadedEntry(entry), 0);
        else go(target);
      },
      clearSelection: () => frameDoc()?.getSelection()?.removeAllRanges(),
      currentLocation: () => {
        const label = manifest?.toc.find((t) => t.entry === entry)?.label || `Section ${index + 1}`;
        return { format: 'epub', entry, label };
      }
    }),
    [manifest, index, entry, loadedEntry, go]
  );

  if (error) return <p className='p-6 text-sm text-rose-600'>{error}</p>;
  if (!manifest) return <p className='p-6 text-sm text-slate-500'>Opening book…</p>;
  if (!manifest.spine.length) return <p className='p-6 text-sm text-slate-500'>This EPUB has no readable chapters.</p>;

  const src = `${manifest.base}${entry.split('/').map(encodeURIComponent).join('/')}`;

  return (
    <div className='flex min-h-0 flex-1'>
      {tocOpen && (
        <nav
          className='hidden w-64 shrink-0 overflow-y-auto border-r border-slate-200 p-3 text-sm dark:border-slate-800 lg:block'
          aria-label='Table of contents'
        >
          <p className='mb-2 text-xs font-bold uppercase tracking-wide text-slate-500'>Contents</p>
          <ul className='space-y-0.5'>
            {manifest.toc.map((item, i) => {
              const target = manifest.spine.indexOf(item.entry);
              return (
                <li key={`${item.entry}-${i}`}>
                  <button
                    type='button'
                    disabled={target < 0}
                    onClick={() => go(target, item.hash)}
                    className={`w-full truncate rounded px-2 py-1 text-left hover:bg-amber-50 disabled:opacity-40 dark:hover:bg-slate-800 ${target === index ? 'bg-amber-100 font-semibold dark:bg-slate-800' : ''}`}
                    title={item.label}
                  >
                    {item.label || `Section ${i + 1}`}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <div className='flex min-w-0 flex-1 flex-col'>
        <div className='flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800'>
          <button type='button' className={buttonClass} onClick={() => setTocOpen((v) => !v)}>
            <FiList /> Contents
          </button>
          <div className='flex items-center gap-1'>
            <button
              type='button'
              className={buttonClass}
              onClick={() => setFontScale((s) => Math.max(70, s - 10))}
              aria-label='Smaller text'
            >
              <FiMinus />
            </button>
            <span className='w-12 text-center text-xs text-slate-500'>{fontScale}%</span>
            <button
              type='button'
              className={buttonClass}
              onClick={() => setFontScale((s) => Math.min(200, s + 10))}
              aria-label='Larger text'
            >
              <FiPlus />
            </button>
          </div>
          <div className='flex items-center gap-1'>
            <button type='button' className={buttonClass} disabled={index === 0} onClick={() => go(index - 1)}>
              <FiChevronLeft /> Prev
            </button>
            <span className='text-xs text-slate-500'>
              {index + 1} / {manifest.spine.length}
            </span>
            <button
              type='button'
              className={buttonClass}
              disabled={index >= manifest.spine.length - 1}
              onClick={() => go(index + 1)}
            >
              Next <FiChevronRight />
            </button>
          </div>
        </div>
        {/* No allow-scripts: book content can't run code; allow-same-origin keeps the admin session for images/CSS. */}
        <iframe
          ref={frameRef}
          key={src}
          src={src}
          title='Book chapter'
          sandbox='allow-same-origin'
          onLoad={handleFrameLoad}
          className='min-h-0 w-full flex-1 bg-white dark:bg-[#0f0d0b]'
        />
      </div>
    </div>
  );
};

export default EpubReader;
