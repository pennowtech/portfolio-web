import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { FiChevronLeft, FiChevronRight, FiChevronsDown, FiList, FiMinus, FiPlus } from 'react-icons/fi';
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
const MODE_KEY = 'sb_books_reader_mode';
// Scroll: one long read; keep scrolling at a chapter's end (or start) to move on (or back).
// Pages: the chapter is laid out in pages; swipe, tap the edges, or use the arrow keys.
const MODES = [
  { id: 'scroll', label: 'Scroll' },
  { id: 'pages', label: 'Pages' }
];
// How far to keep scrolling past a chapter's end before the next one opens.
const OVERSCROLL_PX = 220;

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
  const [mode, setMode] = useState('scroll');
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [atChapterEnd, setAtChapterEnd] = useState(false);
  // Where to land in the next chapter that loads: its start, or its end when going back.
  const landRef = useRef('start');
  // Position in the chapter as a fraction (0 = first page, 1 = last), kept across re-layouts.
  const pagePosRef = useRef(0);
  // How far the chapter is shifted left (px) to show the current page.
  const offsetRef = useRef(0);
  const frameRef = useRef(null);
  const pendingFocusRef = useRef(null);
  const callbacksRef = useRef({ onSelection, onAnnotationClick });
  useEffect(() => {
    callbacksRef.current = { onSelection, onAnnotationClick };
  }, [onSelection, onAnnotationClick]);

  // Use vertical scrolling on every device unless the reader explicitly chose Pages.
  useEffect(() => {
    const saved = localStorage.getItem(MODE_KEY);
    if (MODES.some((m) => m.id === saved)) setMode(saved);
  }, []);
  const chooseMode = (next) => {
    setMode(next);
    localStorage.setItem(MODE_KEY, next);
  };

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
    const colors = dark
      ? 'background:#0f0d0b !important;color:#e7e2da !important;'
      : 'background:#fffdf8;color:#1f1a14;';
    const base = `html{font-size:${fontScale}%;${dark ? 'background:#0f0d0b;' : 'background:#fffdf8;'}} body{line-height:1.7;font-family:Georgia,'Iowan Old Style',serif;${colors}} a{color:${dark ? '#fbbf24' : '#b45309'};}`;
    // Pages: CSS columns exactly one frame wide, so each "page" is a column and turning a page is
    // scrolling sideways by the frame width. The side margin keeps lines at a readable length.
    // Pages: CSS columns exactly one frame wide, so each "page" is a column and turning a page is
    // scrolling sideways by the frame width. Whole pixels: fractional column widths drift a little
    // with every page, and after 30 pages the text sits visibly off-centre.
    const width = Math.floor(frameRef.current?.contentWindow?.innerWidth || 0);
    const side = Math.max(20, Math.floor((width - 672) / 2));
    const layout =
      mode === 'pages' && width
        ? `html{height:100%;overflow:hidden;touch-action:pinch-zoom;} body{box-sizing:border-box;height:100vh;width:${width}px;max-width:none;margin:0 !important;padding:2rem ${side}px !important;column-width:${width - 2 * side}px;column-gap:${2 * side}px;column-fill:auto;overflow:visible;} @media (prefers-reduced-motion:no-preference){body{transition:transform .18s ease-out;}} img,svg{max-width:100%;max-height:calc(100vh - 4rem);height:auto;object-fit:contain;break-inside:avoid;}`
        : `html{overflow-y:auto !important;overscroll-behavior-y:contain;} html,body{height:auto !important;touch-action:pan-y pinch-zoom !important;} body{overflow:visible !important;max-width:42rem;margin:2rem auto !important;padding:0 1.25rem 4rem !important;} img,svg{max-width:100%;height:auto;}`;
    style.textContent = `${base} ${layout}\n${annotationCss()}`;
  }, [fontScale, mode]);

  // â”€â”€â”€ pages â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const pageWidth = () => frameRef.current?.contentWindow?.innerWidth || 1;
  // Pages are shown by shifting the chapter left with a transform, not by scrolling: the browser leaves
  // the last page's right margin out of the scroll width, so scrolling can't reach the last page exactly.
  const measurePages = useCallback(() => {
    const doc = frameDoc();
    if (!doc?.body) return 1;
    // Count from where the content really ends (its rightmost line or picture), undoing the shift.
    // Scroll widths can't be trusted here: in some books the shifted element is also the scrolling one.
    const range = doc.createRange();
    range.selectNodeContents(doc.body);
    let right = 0;
    for (const rect of range.getClientRects()) if (rect.width && rect.right > right) right = rect.right;
    // The shift actually applied right now (mid-slide it differs from the target offset).
    const matrix = doc.defaultView.getComputedStyle(doc.body).transform;
    const shift = matrix && matrix !== 'none' ? -new doc.defaultView.DOMMatrixReadOnly(matrix).m41 : 0;
    const count = Math.max(1, Math.floor((right + shift - 1) / pageWidth()) + 1);
    setPageCount(count);
    return count;
  }, []);
  const showPage = useCallback((next, count) => {
    const doc = frameDoc();
    if (!doc?.scrollingElement) return;
    const p = Math.max(0, Math.min((count || 1) - 1, next));
    offsetRef.current = p * pageWidth();
    doc.scrollingElement.scrollLeft = 0;
    if (doc.body) doc.body.style.transform = offsetRef.current ? `translateX(-${offsetRef.current}px)` : '';
    pagePosRef.current = count > 1 ? p / (count - 1) : 0;
    setPage(p);
  }, []);
  /** The page an element (heading, annotation) is on. */
  const pageOf = (el) => {
    const doc = frameDoc();
    if (!el || !doc?.scrollingElement) return 0;
    return Math.floor((el.getBoundingClientRect().left + offsetRef.current + 1) / pageWidth());
  };

  // Re-lay out when the mode, the text size or the window size changes, keeping your place.
  useEffect(() => {
    styleFrame();
    const doc = frameDoc();
    if (!doc?.scrollingElement) return undefined;
    if (mode !== 'pages') {
      offsetRef.current = 0;
      if (doc.body) doc.body.style.transform = '';
      return undefined;
    }
    const relayout = () => {
      styleFrame(); // the page width depends on the frame's size
      const count = measurePages();
      showPage(Math.round(pagePosRef.current * (count - 1)), count);
    };
    const raf = requestAnimationFrame(relayout);
    const win = frameRef.current?.contentWindow;
    win?.addEventListener('resize', relayout);
    return () => {
      cancelAnimationFrame(raf);
      win?.removeEventListener('resize', relayout);
    };
  }, [styleFrame, mode, measurePages, showPage, loadedEntry]);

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
        if (mode === 'pages') showPage(pageOf(target), measurePages());
        else target.scrollIntoView({ block: 'center' });
        target.classList.add('ann-flash');
        setTimeout(() => target.classList.remove('ann-flash'), 1600);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    setAtChapterEnd(false);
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
      const land = landRef.current;
      landRef.current = 'start';
      const anchor = hash ? doc.getElementById(hash) : null;
      pagePosRef.current = land === 'end' ? 1 : 0;
      offsetRef.current = 0;
      if (mode === 'pages')
        requestAnimationFrame(() => {
          const count = measurePages();
          showPage(land === 'end' ? count - 1 : anchor ? pageOf(anchor) : 0, count);
        });
      else if (land === 'end') frame.contentWindow.scrollTo(0, doc.scrollingElement.scrollHeight);
      else anchor?.scrollIntoView();

      // Page turns, swipes and "keep scrolling for the next chapter". Handlers read the latest state via navRef.
      const win = frame.contentWindow;
      const atBottom = () => doc.scrollingElement.scrollTop + win.innerHeight >= doc.scrollingElement.scrollHeight - 4;
      const atTop = () => doc.scrollingElement.scrollTop <= 2;
      let lastTurn = 0;
      const turnOnce = (dir) => {
        const now = Date.now();
        if (now - lastTurn < 350) return; // one page per wheel flick / trackpad swipe
        lastTurn = now;
        navRef.current.turn(dir);
      };
      let overscroll = 0;
      doc.addEventListener(
        'wheel',
        (e) => {
          if (navRef.current.mode === 'pages') {
            const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (Math.abs(d) > 4) turnOnce(d > 0 ? 1 : -1);
            return;
          }
          if ((e.deltaY > 0 && atBottom()) || (e.deltaY < 0 && atTop())) {
            overscroll += e.deltaY;
            if (Math.abs(overscroll) > OVERSCROLL_PX) {
              const dir = Math.sign(overscroll);
              overscroll = 0;
              navRef.current.chapter(dir);
            }
          } else overscroll = 0;
        },
        { passive: true }
      );
      doc.addEventListener('scroll', () => navRef.current.mode === 'scroll' && setAtChapterEnd(atBottom()), {
        passive: true
      });
      let touch = null;
      doc.addEventListener(
        'touchstart',
        (e) => {
          const t = e.touches[0];
          touch = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, top: atTop(), bottom: atBottom() } : null;
        },
        { passive: true }
      );
      doc.addEventListener(
        'touchend',
        (e) => {
          const start = touch;
          touch = null;
          if (!start || e.touches.length || doc.getSelection()?.isCollapsed === false) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (navRef.current.mode === 'pages') {
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) navRef.current.turn(dx < 0 ? 1 : -1);
            else if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.5) navRef.current.turn(dy < 0 ? 1 : -1);
          } else if (start.bottom && atBottom() && dy < -90) navRef.current.chapter(1);
          else if (start.top && atTop() && dy > 90) navRef.current.chapter(-1);
        },
        { passive: true }
      );
      doc.addEventListener('keydown', (e) => navRef.current.key(e, atBottom()));
      doc.addEventListener('load', () => navRef.current.relayout(), true); // images (load doesn't bubble: capture)
      doc.fonts?.ready?.then(() => navRef.current.relayout());
      // Listeners live in this (scripted) page; the framed chapter itself runs no scripts.
      doc.addEventListener('mouseup', () => setTimeout(reportSelection, 0));
      doc.addEventListener('keyup', (e) => e.shiftKey && reportSelection());
      doc.addEventListener('mousedown', () => callbacksRef.current.onSelection(null));
      doc.addEventListener('click', (event) => {
        if (!doc.getSelection()?.isCollapsed) return;
        const mark = event.target.closest?.('mark[data-annotation-id]');
        if (!mark) {
          // Pages: tap or click the outer fifths of the page to turn it.
          if (navRef.current.mode !== 'pages' || event.target.closest?.('a[href]')) return;
          const x = event.clientX / frame.contentWindow.innerWidth;
          if (x < 0.2) navRef.current.turn(-1);
          else if (x > 0.8) navRef.current.turn(1);
          return;
        }
        const frameRect = frame.getBoundingClientRect();
        const r = mark.getBoundingClientRect();
        callbacksRef.current.onAnnotationClick(mark.dataset.annotationId, {
          top: frameRect.top + r.top,
          bottom: frameRect.top + r.bottom,
          left: frameRect.left + r.left,
          right: frameRect.left + r.right
        });
      });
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

  const lastIndex = (manifest?.spine.length || 1) - 1;
  const chapter = (dir) => {
    const target = index + dir;
    if (target < 0 || target > lastIndex) return;
    landRef.current = dir < 0 ? 'end' : 'start';
    go(target);
  };
  const turn = (dir) => {
    if (mode !== 'pages') return chapter(dir);
    if (dir > 0 && page < pageCount - 1) return showPage(page + 1, pageCount);
    if (dir < 0 && page > 0) return showPage(page - 1, pageCount);
    return chapter(dir);
  };
  const onKey = (e, atBottom = false) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const forward = ['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey);
    const back = ['ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey);
    if (mode === 'pages' && (forward || back)) {
      e.preventDefault();
      turn(forward ? 1 : -1);
    } else if (mode === 'scroll' && atBottom && (e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey))) {
      e.preventDefault();
      chapter(1);
    }
  };
  const navRef = useRef({});
  useEffect(() => {
    navRef.current = {
      mode,
      turn,
      chapter,
      key: onKey,
      // Pictures and web fonts that arrive after the first layout change the page count: lay out again, same place.
      relayout: () => {
        if (mode !== 'pages') return;
        styleFrame();
        const count = measurePages();
        showPage(Math.round(pagePosRef.current * (count - 1)), count);
      }
    };
  });
  // Arrow keys also turn pages when the focus is on the reader's toolbar rather than in the book.
  useEffect(() => {
    if (mode !== 'pages') return undefined;
    const onWindowKey = (e) => navRef.current.key(e);
    window.addEventListener('keydown', onWindowKey);
    return () => window.removeEventListener('keydown', onWindowKey);
  }, [mode]);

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
      // Chapter name for a saved location: the nearest contents entry at or before its file
      // (books split chapters into several files, and not every file is in the contents).
      chapterLabel: (location) => {
        if (!manifest || location?.format !== 'epub') return '';
        const at = manifest.spine.indexOf(location.entry);
        if (at < 0) return '';
        let best = null;
        for (const item of manifest.toc) {
          const i = manifest.spine.indexOf(item.entry);
          if (i >= 0 && i <= at && (!best || i >= best.i)) best = { i, label: item.label };
        }
        return best?.label || `Section ${at + 1}`;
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
  if (!manifest) return <p className='p-6 text-sm text-slate-500'>Opening bookâ€¦</p>;
  if (!manifest.spine.length) return <p className='p-6 text-sm text-slate-500'>This EPUB has no readable chapters.</p>;

  const src = `${manifest.base}${entry.split('/').map(encodeURIComponent).join('/')}`;

  return (
    <div className='flex min-h-0 min-w-0 flex-1'>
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
        <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800'>
          <div className='flex items-center gap-2'>
            <button type='button' className={buttonClass} onClick={() => setTocOpen((v) => !v)}>
              <FiList /> <span className='hidden sm:inline'>Contents</span>
            </button>
            <div
              role='radiogroup'
              aria-label='Reading mode'
              className='inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700'
            >
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type='button'
                  role='radio'
                  aria-checked={mode === m.id}
                  onClick={() => chooseMode(m.id)}
                  title={
                    m.id === 'pages'
                      ? 'Pages: swipe, tap the page edges, or use the arrow keys'
                      : 'Scroll: keep scrolling at the end of a chapter for the next one'
                  }
                  className={`min-h-8 rounded-md px-2.5 text-xs font-semibold transition ${
                    mode === m.id
                      ? 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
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
            <span className='text-center text-xs tabular-nums text-slate-500'>
              {mode === 'pages' && (
                <span className='block sm:inline'>
                  Page {page + 1}/{pageCount}
                  <span className='hidden sm:inline'> Â· </span>
                </span>
              )}
              <span className={mode === 'pages' ? 'hidden sm:inline' : ''}>
                {mode === 'pages' ? 'Chapter ' : ''}
                {index + 1} / {manifest.spine.length}
              </span>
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
        <div className='relative flex min-h-0 flex-1'>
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
          {mode === 'pages' && (
            <>
              <button
                type='button'
                onClick={() => turn(-1)}
                disabled={page === 0 && index === 0}
                aria-label='Previous page'
                className='absolute inset-y-0 left-0 hidden w-12 items-center justify-center text-slate-400 opacity-0 transition hover:bg-gradient-to-r hover:from-black/5 hover:opacity-100 focus-visible:opacity-100 disabled:hidden pointer-fine:flex dark:hover:from-white/5'
              >
                <FiChevronLeft className='size-6' />
              </button>
              <button
                type='button'
                onClick={() => turn(1)}
                disabled={page >= pageCount - 1 && index >= lastIndex}
                aria-label='Next page'
                className='absolute inset-y-0 right-0 hidden w-12 items-center justify-center text-slate-400 opacity-0 transition hover:bg-gradient-to-l hover:from-black/5 hover:opacity-100 focus-visible:opacity-100 disabled:hidden pointer-fine:flex dark:hover:from-white/5'
              >
                <FiChevronRight className='size-6' />
              </button>
            </>
          )}
          {mode === 'scroll' && atChapterEnd && index < lastIndex && (
            <button
              type='button'
              onClick={() => chapter(1)}
              className='absolute bottom-2 right-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-amber-200 bg-white/95 px-3.5 text-xs font-semibold text-amber-800 shadow-md backdrop-blur dark:border-amber-900/60 dark:bg-slate-900/95 dark:text-amber-300'
            >
              <FiChevronsDown className='size-3.5' aria-hidden='true' />
              Next chapter
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default EpubReader;
