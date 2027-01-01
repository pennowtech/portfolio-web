import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { READER_THEMES, ReaderSheet, ReadingSettings, readerFontFamily } from './ReaderControls';
import s from './Reader.module.css';
import { studySentence } from './studySentence';
import { FiBookOpen } from 'react-icons/fi';
import { FiChevronLeft, FiChevronRight, FiChevronsDown, FiList, FiMinus, FiPlus, FiSearch, FiX } from 'react-icons/fi';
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
const BLOCKS = 'p,h1,h2,h3,li,blockquote,figure';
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

const EpubReader = ({
  filePath,
  annotations,
  onSelection,
  onAnnotationClick,
  readerRef,
  mobile,
  style,
  settings,
  quiet,
  onToggle,
  onChapterLabels,
  onNotebook
}) => {
  const [manifest, setManifest] = useState(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [hash, setHash] = useState('');
  const [fontScale, setFontScale] = useState(100);
  const [contents, setContents] = useState(false);
  const [progress, setProgress] = useState(0);
  const spot = useRef(null);
  const spotKey = 'sb_reader_spot:' + filePath;
  const [tocOpen, setTocOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchIndex, setSearchIndex] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const searchAbortRef = useRef(null);
  const chapterCacheRef = useRef(new Map());
  const [loadedEntry, setLoadedEntry] = useState('');
  const [selectedMode, setMode] = useState('scroll');
  // Chromium can leave native touch scrolling disabled if the iframe is restyled
  // while a modal makes it inert. Apply layout changes after the sheet closes.
  const [applied, setApplied] = useState({ style, mode: selectedMode });
  const settingsOpen = Boolean(mobile && settings);
  useEffect(() => {
    if (settingsOpen || (style === applied.style && selectedMode === applied.mode)) return;
    setApplied({ style, mode: selectedMode });
  }, [settingsOpen, style, selectedMode, applied]);
  const mode = applied.mode;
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
  const jumpToSearchResult = useCallback(
    (nextIdx, list = searchResults) => {
      const hit = list[nextIdx];
      if (!hit) return;
      setSearchIndex(nextIdx);
      setIndex(hit.chapterIndex);
      requestAnimationFrame(() => {
        try {
          const win = frameRef.current?.contentWindow;
          if (win && typeof win.find === 'function') {
            win.find(hit.query, false, false, true, false, false, false);
          }
        } catch {
          /* ignore cross-document find errors */
        }
      });
    },
    [searchResults]
  );

  const runBookSearch = useCallback(
    async (event) => {
      event?.preventDefault?.();
      const needle = searchQuery.trim();
      if (!manifest?.spine?.length || needle.length < 2) return;
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      setSearchDone(false);
      setSearchResults([]);
      setSearchIndex(-1);
      const needleLower = needle.toLowerCase();
      const hits = [];
      try {
        for (let ci = 0; ci < manifest.spine.length; ci += 1) {
          if (controller.signal.aborted) return;
          const chapterEntry = manifest.spine[ci];
          let plainText = chapterCacheRef.current.get(chapterEntry);
          if (plainText === undefined) {
            const url = `${manifest.base}${chapterEntry.split('/').map(encodeURIComponent).join('/')}`;
            const res = await fetch(url, { signal: controller.signal });
            if (!res.ok) continue;
            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            plainText = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
            chapterCacheRef.current.set(chapterEntry, plainText);
          }
          const lower = plainText.toLowerCase();
          let pos = 0;
          while ((pos = lower.indexOf(needleLower, pos)) !== -1 && hits.length < 150) {
            const start = Math.max(0, pos - 40);
            const end = Math.min(plainText.length, pos + needle.length + 60);
            const snippet = `${start > 0 ? '…' : ''}${plainText.slice(start, end)}${end < plainText.length ? '…' : ''}`;
            hits.push({ chapterIndex: ci, entry: chapterEntry, snippet, query: needle });
            pos += needle.length;
          }
          if (hits.length >= 150) break;
        }
        if (!controller.signal.aborted) {
          setSearchResults(hits);
          setSearchDone(true);
          if (hits.length > 0) jumpToSearchResult(0, hits);
        }
      } catch (err) {
        if (err?.name !== 'AbortError') setSearchDone(true);
      } finally {
        if (searchAbortRef.current === controller) {
          searchAbortRef.current = null;
          setSearching(false);
        }
      }
    },
    [manifest, searchQuery, jumpToSearchResult]
  );

  useEffect(() => () => searchAbortRef.current?.abort(), []);
  const callbacksRef = useRef({ onSelection, onAnnotationClick, onToggle, mobile, study: style?.study });
  useEffect(() => {
    callbacksRef.current = { onSelection, onAnnotationClick, onToggle, mobile, study: style?.study };
  }, [onSelection, onAnnotationClick, onToggle, mobile, style?.study]);

  // Use vertical scrolling on every device unless the reader explicitly chose Pages.
  useEffect(() => {
    let saved;
    try {
      saved = localStorage.getItem(MODE_KEY);
    } catch {
      return;
    }
    if (MODES.some((m) => m.id === saved)) setMode(saved);
  }, []);
  const chooseMode = (next) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* Session only */
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/epub-manifest?path=${encodeURIComponent(filePath)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        const code = data?.error?.code;
        if ([404, 410].includes(response.status) || code === 'ENOENT') throw new Error('missing');
        if ([401, 403].includes(response.status) || ['EACCES', 'EPERM'].includes(code)) throw new Error('access');
        if ([415, 422].includes(response.status) || code === 'INVALID_EPUB') throw new Error('invalid');
        if (response.status === 409 || code === 'EBUSY') throw new Error('busy');
        if (!response.ok || !data?.ok || !Array.isArray(data.spine) || !Array.isArray(data.toc))
          throw new Error('unknown');
        if (cancelled) return;
        try {
          spot.current = JSON.parse(localStorage.getItem(spotKey));
        } catch {
          spot.current = null;
        }
        const saved = data.spine.indexOf(spot.current?.entry);
        // A chapter can span several spine files. Carry its title forward until the next heading.
        const headings = new Map(
          data.toc
            .filter((t) => t.label?.trim() && !/\.x?html?(?:[#?].*)?$/i.test(t.label.trim()))
            .map((t) => [t.entry, t.label.trim()])
        );
        let chapter = '';
        const labels = new Map(
          data.spine.map((entry, i) => {
            chapter = headings.get(entry) || chapter;
            return [entry, chapter || `Section ${i + 1}`];
          })
        );
        setManifest({ ...data, labels });
        onChapterLabels({ filePath, labels });
        setIndex(saved >= 0 ? saved : Math.min(loadPositions()[filePath] || 0, Math.max(0, data.spine.length - 1)));
      })
      .catch((err) => !cancelled && setError(err instanceof TypeError ? 'network' : err.message));
    return () => {
      cancelled = true;
    };
  }, [filePath, spotKey, onChapterLabels]);

  useEffect(() => {
    if (!manifest) return;
    const positions = loadPositions();
    positions[filePath] = index;
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(positions));
    } catch {
      /* Session only */
    }
  }, [index, manifest, filePath]);

  const frameDoc = () => frameRef.current?.contentDocument;
  const entry = manifest?.spine[index] || '';

  const styleFrame = useCallback(() => {
    const doc = frameDoc();
    if (!doc?.documentElement) return;
    const style = applied.style;
    const dark = !mobile && document.documentElement.classList.contains('dark');
    let sheet = doc.getElementById('sb-reader-style');
    if (!sheet) {
      sheet = doc.createElementNS('http://www.w3.org/1999/xhtml', 'style');
      sheet.id = 'sb-reader-style';
      (doc.head || doc.documentElement).appendChild(sheet);
    }
    const colors = dark
      ? 'background:#0f0d0b !important;color:#e7e2da !important;'
      : 'background:#fffdf8;color:#1f1a14;';
    const theme = READER_THEMES[style.theme] || READER_THEMES.paper;
    const mobileStyle = mobile
      ? `html{color-scheme:${theme.colorScheme}} html,body{background:${theme.bg} !important;color:${theme.ink} !important} body{overflow-wrap:anywhere;-webkit-text-size-adjust:100%} body,body p,body li{font-family:${readerFontFamily(theme, style.typeface)} !important;line-height:${style.spacing} !important} body p,body p span,body li,body h1,body h2,body h3{color:inherit !important} a{color:${theme.accent} !important} ::selection{background:${theme.selection};color:${theme.selectionInk}}`
      : '';
    const base = `html{font-size:${mobile ? style.size : fontScale}%;${dark ? 'background:#0f0d0b;' : 'background:#fffdf8;'}} body{line-height:1.7;font-family:Georgia,'Iowan Old Style',serif;${colors}} a{color:${dark ? '#fbbf24' : '#b45309'};}`;
    // Pages: CSS columns exactly one frame wide, so each "page" is a column and turning a page is
    // scrolling sideways by the frame width. Whole pixels: fractional column widths drift a little
    // with every page, and after 30 pages the text sits visibly off-centre.
    const width = Math.floor(frameRef.current?.contentWindow?.innerWidth || 0);
    const side = Math.max(mobile ? style.margin : 20, Math.floor((width - 672) / 2));
    const layout =
      mode === 'pages' && width
        ? `html{height:100%;overflow:hidden;touch-action:pinch-zoom;} body{box-sizing:border-box;height:100vh;width:${width}px;max-width:none;margin:0 !important;padding:2rem ${side}px !important;column-width:${width - 2 * side}px;column-gap:${2 * side}px;column-fill:auto;overflow:visible;} @media (prefers-reduced-motion:no-preference){body{transition:transform .18s ease-out;}} img,svg{max-width:100%;max-height:calc(100vh - 4rem);height:auto;object-fit:contain;break-inside:avoid;}`
        : `html{overflow-y:auto !important;overscroll-behavior-y:contain;} html,body{height:auto !important;touch-action:pan-y pinch-zoom !important;} body{overflow:visible !important;max-width:42rem;margin:2rem auto !important;padding:0 ${mobile ? style.margin + 'px' : '1.25rem'} 4rem !important;} img,svg{max-width:100%;height:auto;}`;
    sheet.textContent = `${base} ${layout} ${mobileStyle}\n${annotationCss()}`;
  }, [fontScale, mode, mobile, applied]);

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
  const pageOf = useCallback((el) => {
    const doc = frameDoc();
    if (!el || !doc?.scrollingElement) return 0;
    return Math.floor((el.getBoundingClientRect().left + offsetRef.current + 1) / pageWidth());
  }, []);

  // Store a paragraph and its offset, with a proportional fallback for image-only chapters.
  useEffect(() => {
    const doc = frameDoc();
    const win = frameRef.current?.contentWindow;
    if (!entry || loadedEntry !== entry || !doc?.body || !win) return undefined;
    const root = doc.scrollingElement;
    const blocks = Array.from(doc.body.querySelectorAll(BLOCKS));
    const remember = () => {
      const fraction =
        mode === 'pages' ? pagePosRef.current : root.scrollTop / Math.max(1, root.scrollHeight - win.innerHeight);
      const block = blocks.findIndex((el) => {
        const rect = el.getBoundingClientRect();
        return mode === 'pages' ? rect.right > 0 && rect.left < win.innerWidth : rect.bottom > 0;
      });
      const top = blocks[block]?.getBoundingClientRect().top || 0;
      spot.current = { entry, mode, block, top, fraction };
      setProgress(Math.round(fraction * 100));
      try {
        localStorage.setItem(spotKey, JSON.stringify(spot.current));
      } catch {
        /* Private browsing */
      }
    };
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(remember, 140);
    };
    const relayout = () => {
      const last = spot.current?.entry === entry ? spot.current : null;
      if (!root) return;
      doc.body.style.transform = '';
      offsetRef.current = 0;
      styleFrame();
      const anchor = blocks[last?.block];
      if (mode === 'pages') {
        const count = measurePages();
        const target =
          last?.mode === 'scroll' && anchor
            ? pageOf(anchor)
            : Math.round((last?.fraction ?? pagePosRef.current) * (count - 1));
        showPage(target, count);
      } else if (last) {
        const y =
          anchor && last.fraction > 0 && last.fraction < 1
            ? anchor.getBoundingClientRect().top + root.scrollTop - (last.mode === 'scroll' ? last.top : 0)
            : last.fraction * (root.scrollHeight - win.innerHeight);
        win.scrollTo(0, y);
      }
      schedule();
    };
    relayout();
    win.addEventListener('resize', relayout);
    win.addEventListener('scroll', schedule);
    window.addEventListener('pagehide', remember);
    return () => {
      clearTimeout(timer);
      win.removeEventListener('resize', relayout);
      win.removeEventListener('scroll', schedule);
      window.removeEventListener('pagehide', remember);
    };
  }, [entry, loadedEntry, styleFrame, mode, measurePages, showPage, pageOf, spotKey]);
  useEffect(() => {
    if (mode !== 'pages' || !entry || loadedEntry !== entry) return;
    const saved = { entry, mode, fraction: pagePosRef.current };
    spot.current = saved;
    try {
      localStorage.setItem(spotKey, JSON.stringify(saved));
    } catch {
      /* Session only */
    }
  }, [page, pageCount, mode, entry, loadedEntry, spotKey]);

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
      const range = Number.isInteger(focus.start) ? offsetsToRange(doc.body, focus.start, focus.start + 1) : null;
      const target = focus.id
        ? doc.querySelector(`mark[data-annotation-id="${focus.id}"]`)
        : range?.endContainer.parentElement;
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
      const resume = spot.current?.entry === entry && !anchor ? spot.current : null;
      pagePosRef.current = land === 'end' ? 1 : resume?.fraction || 0;
      offsetRef.current = 0;
      if (mode === 'pages') {
        const count = measurePages();
        showPage(anchor ? pageOf(anchor) : Math.round(pagePosRef.current * (count - 1)), count);
      } else if (land === 'end') frame.contentWindow.scrollTo(0, doc.scrollingElement.scrollHeight);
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
      let selectionTimer;
      doc.addEventListener('selectionchange', () => {
        clearTimeout(selectionTimer);
        if (!doc.getSelection()?.isCollapsed)
          selectionTimer = setTimeout(() => {
            if (frameDoc() === doc) reportSelection();
          }, 220);
      });
      doc.addEventListener('mouseup', () => setTimeout(reportSelection, 0));
      doc.addEventListener('keyup', (e) => e.shiftKey && reportSelection());
      doc.addEventListener('mousedown', () => callbacksRef.current.onSelection(null));
      let pendingTap;
      const cancelTap = () => {
        clearTimeout(pendingTap?.timer);
        pendingTap = null;
      };
      doc.addEventListener('scroll', cancelTap, { passive: true });
      doc.addEventListener('click', (event) => {
        const { mobile, study, onToggle } = callbacksRef.current;
        const mark = event.target.closest?.('mark[data-annotation-id]');
        const paragraph = mobile && study && !mark && event.target.closest?.('p,li,h1,h2,h3,blockquote');
        const { clientX: x, clientY: y } = event;
        const twice =
          paragraph && pendingTap?.paragraph === paragraph && Math.hypot(pendingTap.x - x, pendingTap.y - y) < 28;
        cancelTap();
        const selected = doc.getSelection();
        if (!selected || (!selected.isCollapsed && !twice)) return;
        if (!mark) {
          if (event.target.closest?.('a[href],button,input')) return;
          const select = (range) => {
            selected.removeAllRanges();
            selected.addRange(range);
            reportSelection();
          };
          if (twice) {
            const range = doc.createRange();
            range.selectNodeContents(paragraph);
            select(range);
            return;
          }
          if (paragraph) {
            const sentence = studySentence(paragraph, x, y);
            if (sentence) {
              // Wait for the second tap before opening a menu over the text.
              const timer = setTimeout(() => {
                pendingTap = null;
                if (frameDoc() === doc && selected.isCollapsed && callbacksRef.current.study) select(sentence);
              }, 300);
              pendingTap = { paragraph, x, y, timer };
              return;
            }
          }
          const fraction = x / win.innerWidth;
          if (navRef.current.mode === 'pages' && fraction < 0.2) navRef.current.turn(-1);
          else if (navRef.current.mode === 'pages' && fraction > 0.8) navRef.current.turn(1);
          else if (mobile) onToggle();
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
      if (next === index) {
        const anchor = nextHash && frameDoc()?.getElementById(nextHash);
        if (mode === 'pages') showPage(anchor ? pageOf(anchor) : 0, pageCount);
        else if (anchor) anchor.scrollIntoView();
        else frameRef.current?.contentWindow.scrollTo(0, 0);
        return;
      }
      spot.current = null;
      setProgress(0);
      setHash(nextHash);
      setLoadedEntry('');
      setIndex(Math.max(0, Math.min(manifest.spine.length - 1, next)));
    },
    [manifest, index, mode, pageCount, showPage, pageOf]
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
    if (
      document.querySelector('dialog[open]') ||
      e.target?.closest?.('input, textarea, select, [contenteditable="true"],button,a')
    )
      return;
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
        pendingFocusRef.current = { entry: location.entry, id, start: location.start };
        if (target === index && loadedEntry === entry) setLoadedEntry(''); // re-run drawing to focus
        if (target === index) setTimeout(() => setLoadedEntry(entry), 0);
        else go(target);
      },
      clearSelection: () => frameDoc()?.getSelection()?.removeAllRanges(),
      currentLocation: () => {
        const label = manifest?.labels.get(entry) || `Section ${index + 1}`;
        const doc = frameDoc();
        const block = Array.from(doc?.body?.querySelectorAll(BLOCKS) || []).find((el) => {
          const rect = el.getBoundingClientRect();
          return mode === 'pages' ? rect.right > 0 && rect.left < pageWidth() : rect.bottom > 0;
        });
        if (!block) return { format: 'epub', entry, label };
        const range = doc.createRange();
        range.selectNodeContents(block);
        const start = rangeToOffsets(doc.body, range)?.start;
        return { format: 'epub', entry, label, start };
      }
    }),
    [manifest, index, entry, loadedEntry, go, mode]
  );

  if (error)
    return (
      <p role='alert' className='p-6'>
        {{
          missing: 'This file could not be found. Reconnect its device or upload a copy from the library.',
          access: 'Access to this file was denied. Check your sign-in and file permissions.',
          busy: 'The file is in use. Close it in other apps and retry.',
          invalid: 'This file could not be read as an EPUB. Check the original or try another copy.',
          network: 'Couldn’t reach the library. Check your connection and retry.'
        }[error] || 'Couldn’t open this EPUB. Retry or choose another copy in the library.'}{' '}
        <a className={buttonClass} href='/admin/books'>
          Library
        </a>{' '}
        <button className={buttonClass} onClick={() => window.location.reload()}>
          Retry
        </button>
      </p>
    );
  if (!manifest) return <p className='p-6 text-sm text-slate-500'>Opening book…</p>;
  if (!manifest.spine.length)
    return (
      <p role='alert' className='p-6'>
        This EPUB has no readable chapters. Try another copy.{' '}
        <a className={buttonClass} href='/admin/books'>
          Library
        </a>
      </p>
    );

  const atStart = index === 0 && (mode === 'scroll' || page === 0);
  const atEnd = index === lastIndex && (mode === 'scroll' || page === pageCount - 1);
  const unit = mode === 'pages' ? 'page' : 'chapter';
  const src = `${manifest.base}${entry.split('/').map(encodeURIComponent).join('/')}`;
  // The iframe navigates to a whole new (unstyled) document on every chapter change, so it paints
  // the book's own light HTML for a beat before handleFrameLoad's styleFrame() repaints it. Hiding
  // it behind a themed placeholder until that's done turns that flash into a brief, on-theme blank.
  const activeTheme = mobile ? READER_THEMES[style.theme] || READER_THEMES.paper : null;
  const frameReady = loadedEntry === entry;

  return (
    <div className='flex min-h-0 min-w-0 flex-1'>
      {!mobile && tocOpen && (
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
        {mobile && settings && <ReadingSettings {...settings} epub mode={selectedMode} chooseMode={chooseMode} />}
        {mobile && contents && (
          <ReaderSheet title='Contents' onClose={() => setContents(false)}>
            <p>
              Chapter {index + 1} of {lastIndex + 1}
            </p>
            {manifest.spine.flatMap((item, i) => {
              const headings = manifest.toc.filter((t) => t.entry === item);
              return (headings.length ? headings : [{}]).map(({ label: title, hash: fragment }, j) => {
                return (
                  <button
                    key={i + '-' + j}
                    className={s.option}
                    aria-current={i === index}
                    ref={(el) => {
                      if (i === index && !j && el) requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
                    }}
                    onClick={() => {
                      go(i, fragment);
                      setContents(false);
                    }}
                  >
                    {i + 1}　{title || 'Section ' + (i + 1)}
                  </button>
                );
              });
            })}
          </ReaderSheet>
        )}
        {!mobile && (
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800'>
            <div className='flex items-center gap-2'>
              <button type='button' className={buttonClass} onClick={() => setTocOpen((v) => !v)}>
                <FiList /> <span className='hidden sm:inline'>Contents</span>
              </button>
              <button
                type='button'
                aria-expanded={searchOpen}
                aria-label='Search inside this book'
                className={buttonClass}
                onClick={() => setSearchOpen((v) => !v)}
              >
                <FiSearch /> <span className='hidden sm:inline'>Search</span>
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
              <button type='button' className={buttonClass} disabled={atStart} onClick={() => turn(-1)}>
                <FiChevronLeft /> Prev
              </button>
              <span className='text-center text-xs tabular-nums text-slate-500'>
                {mode === 'pages' && (
                  <span className='block sm:inline'>
                    Page {page + 1}/{pageCount}
                    <span className='hidden sm:inline'> · </span>
                  </span>
                )}
                <span className={mode === 'pages' ? 'hidden sm:inline' : ''}>
                  {mode === 'pages' ? 'Chapter ' : ''}
                  {index + 1} / {manifest.spine.length}
                </span>
              </span>
              <button type='button' className={buttonClass} disabled={atEnd} onClick={() => turn(1)}>
                Next <FiChevronRight />
              </button>
            </div>
          </div>
        )}
        <div className='relative flex min-h-0 flex-1' style={activeTheme ? { background: activeTheme.bg } : undefined}>
          {/* No allow-scripts: book content can't run code; allow-same-origin keeps the admin session for images/CSS. */}
          <iframe
            ref={frameRef}
            key={src}
            src={src}
            title='Book chapter'
            sandbox='allow-same-origin'
            onLoad={handleFrameLoad}
            className={`${s.chapterFrame} min-h-0 w-full flex-1 bg-white transition-opacity duration-150 dark:bg-[#0f0d0b] ${frameReady ? 'opacity-100' : 'opacity-0'}`}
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
          {!mobile && mode === 'scroll' && atChapterEnd && index < lastIndex && (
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
        <span className='sr-only' role='status' aria-atomic='true'>
          Chapter {index + 1} of {lastIndex + 1}
          {mode === 'pages' ? `, page ${page + 1} of ${pageCount}` : ''}
        </span>
        {mobile && !quiet && (
          <div className={s.epubBottom}>
            <div className={s.track}>
              <div
                style={{
                  width:
                    ((index + (mode === 'pages' ? (page + 1) / pageCount : progress / 100)) / (lastIndex + 1)) * 100 +
                    '%'
                }}
              />
            </div>
            <footer className={s.bottom}>
              <button className={s.turn} aria-label={'Previous ' + unit} disabled={atStart} onClick={() => turn(-1)}>
                <FiChevronLeft />
                {unit}
              </button>
              <button
                className={s.location}
                aria-label={`Contents, chapter ${index + 1} of ${lastIndex + 1}${mode === 'pages' ? ', page ' + (page + 1) + ' of ' + pageCount : ''}`}
                onClick={() => setContents(true)}
              >
                <FiList />
                <span>
                  Chapter {index + 1} of {lastIndex + 1}
                  <small>{mode === 'pages' ? `Page ${page + 1} of ${pageCount}` : `${progress}% read`}</small>
                </span>
              </button>
              <button aria-label='Search inside book' onClick={() => setSearchOpen((v) => !v)}>
                <FiSearch />
              </button>
              <button aria-label='Notebook' onClick={onNotebook}>
                <FiBookOpen />
              </button>
              <button className={s.turn} aria-label={'Next ' + unit} disabled={atEnd} onClick={() => turn(1)}>
                <FiChevronRight />
                {unit}
              </button>
            </footer>
          </div>
        )}
      </div>
      {searchOpen && (
        <div
          role='search'
          aria-label='Search in book'
          className='fixed inset-x-2 top-16 z-40 mx-auto max-w-lg rounded-2xl border border-slate-300 bg-white/95 p-3 shadow-2xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95'
        >
          <form onSubmit={runBookSearch} className='flex items-center gap-2'>
            <input
              type='search'
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder='Search word or phrase…'
              autoFocus
              className='min-h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
            />
            <button
              type='submit'
              disabled={searching || searchQuery.trim().length < 2}
              className='min-h-9 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50'
            >
              {searching ? 'Searching…' : 'Find'}
            </button>
            <button
              type='button'
              aria-label='Close search'
              onClick={() => setSearchOpen(false)}
              className='grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            >
              <FiX className='size-4' />
            </button>
          </form>
          {searchResults.length > 0 && (
            <div className='mt-2 space-y-2'>
              <div className='flex items-center justify-between text-xs text-slate-600 dark:text-slate-300'>
                <span className='tabular-nums font-semibold'>
                  {searchIndex + 1} / {searchResults.length} match{searchResults.length === 1 ? '' : 'es'}
                  {searchResults.length === 150 ? '+' : ''}
                </span>
                <div className='flex items-center gap-1'>
                  <button
                    type='button'
                    onClick={() => jumpToSearchResult((searchIndex - 1 + searchResults.length) % searchResults.length)}
                    className='rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                  >
                    Prev
                  </button>
                  <button
                    type='button'
                    onClick={() => jumpToSearchResult((searchIndex + 1) % searchResults.length)}
                    className='rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                  >
                    Next
                  </button>
                </div>
              </div>
              <ul className='max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800'>
                {searchResults.map((hit, i) => (
                  <li key={`${hit.chapterIndex}-${i}`}>
                    <button
                      type='button'
                      onClick={() => jumpToSearchResult(i)}
                      className={`w-full px-3 py-2 text-left text-xs transition hover:bg-amber-50 dark:hover:bg-slate-800 ${
                        i === searchIndex ? 'bg-amber-100/70 dark:bg-amber-950/40' : ''
                      }`}
                    >
                      <span className='font-bold text-amber-700 dark:text-amber-300'>Ch. {hit.chapterIndex + 1}</span>{' '}
                      <span className='text-slate-700 dark:text-slate-300'>{hit.snippet}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {searchDone && !searching && searchResults.length === 0 && (
            <p className='mt-2 text-xs text-slate-500 dark:text-slate-400'>No matches found in this book.</p>
          )}
        </div>
      )}
    </div>
  );
};

export default EpubReader;
