import s from './Reader.module.css';
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { FiMinus, FiPlus } from 'react-icons/fi';
import { describeSelection, isSingleWord, locate, offsetsToRange, rangeToOffsets } from '@utils/books/reader/anchoring';
import { HIGHLIGHT_COLORS, KIND_UNDERLINE } from '@utils/books/reader/useAnnotations';

const POSITION_KEY = 'sb_books_reader_positions';
const buttonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

// Subset of pdf.js's pdf_viewer.css needed for a selectable, invisible text layer.
const TEXT_LAYER_CSS = `
.sb-pdf-page{position:relative;margin:0 auto 16px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.18);}
.sb-pdf-page canvas{position:absolute;inset:0;display:block;}
.sb-pdf-page .textLayer{position:absolute;inset:0;overflow:clip;opacity:1;line-height:1;text-align:initial;transform-origin:0 0;z-index:2;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;}
.sb-pdf-page .textLayer :is(span,br){color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%;}
.sb-pdf-page .textLayer{--min-font-size:1;--text-scale-factor:calc(var(--total-scale-factor) * var(--min-font-size));--min-font-size-inv:calc(1 / var(--min-font-size));}
.sb-pdf-page .textLayer > :not(.markedContent), .sb-pdf-page .textLayer .markedContent span:not(.markedContent){z-index:1;--font-height:0;font-size:calc(var(--text-scale-factor) * var(--font-height));--scale-x:1;--rotate:0deg;transform:rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));}
.sb-pdf-page .textLayer .markedContent{display:contents;}
.sb-pdf-page .textLayer ::selection{background:rgba(0,100,255,.28);color:transparent;}
.sb-pdf-page .textLayer br::selection{background:transparent;}
.sb-pdf-page .textLayer .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:0;cursor:default;user-select:none;}
.sb-pdf-page .textLayer.selecting .endOfContent{top:0;}
.sb-pdf-overlay{position:absolute;inset:0;z-index:1;pointer-events:none;}
.sb-pdf-overlay div{position:absolute;border-radius:2px;mix-blend-mode:multiply;}
.sb-pdf-overlay .flash{outline:2px solid #f59e0b;outline-offset:1px;}
`;

let pdfjsPromise = null;
const loadPdfjs = () => {
  pdfjsPromise ||= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    return pdfjs;
  });
  return pdfjsPromise;
};

/** Merges a range's client rects into one box per line, relative to `origin`. */
const lineRects = (range, origin) => {
  const o = origin.getBoundingClientRect();
  const rects = [...range.getClientRects()]
    .filter((r) => r.width > 0.5 && r.height > 0.5)
    .map((r) => ({ top: r.top - o.top, left: r.left - o.left, width: r.width, height: r.height }))
    .sort((a, b) => a.top - b.top || a.left - b.left);
  const merged = [];
  for (const r of rects) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.top - r.top) < r.height * 0.5) {
      const right = Math.max(last.left + last.width, r.left + r.width);
      last.left = Math.min(last.left, r.left);
      last.width = right - last.left;
      last.height = Math.max(last.height, r.height);
    } else merged.push({ ...r });
  }
  return merged;
};

const PdfPage = ({ pdf, pdfjs, pageNumber, scale, baseSize, annotations, flashId, onVisible, registerPage }) => {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const textRef = useRef(null);
  const [renderError, setRenderError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState(null);
  const [textReady, setTextReady] = useState(0);
  const [boxes, setBoxes] = useState([]);

  useEffect(() => registerPage(pageNumber, containerRef.current, textRef), [pageNumber, registerPage]);

  // Render pages near the viewport; free them again when far away (an 800-page book would otherwise hold GBs of canvases).
  useEffect(() => {
    const el = containerRef.current;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '150% 0px'
    });
    observer.observe(el);
    const pageObserver = new IntersectionObserver(([entry]) => entry.isIntersecting && onVisible(pageNumber), {
      threshold: 0.4
    });
    pageObserver.observe(el);
    return () => {
      observer.disconnect();
      pageObserver.disconnect();
    };
  }, [pageNumber, onVisible]);

  useEffect(() => {
    if (!visible) {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      if (textRef.current) textRef.current.replaceChildren();
      setTextReady(0);
      return undefined;
    }
    let cancelled = false;
    setRenderError(false);
    let renderTask = null;
    let textLayer = null;
    (async () => {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      setSize({ width: viewport.width, height: viewport.height });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      renderTask = page.render({ canvas, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      const textDiv = textRef.current;
      textDiv.replaceChildren();
      textLayer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport });
      await Promise.all([renderTask.promise, textLayer.render()]);
      if (cancelled) return;
      const end = document.createElement('div');
      end.className = 'endOfContent';
      textDiv.append(end);
      setTextReady((n) => n + 1);
    })().catch((error) => {
      if (!cancelled && error?.name !== 'RenderingCancelledException') setRenderError(true);
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [visible, pdf, pdfjs, pageNumber, scale, retry]);

  // Highlight boxes from the stored text offsets (recomputed when annotations, zoom or the text layer change).
  useEffect(() => {
    const textDiv = textRef.current;
    if (!textReady || !textDiv) return setBoxes([]);
    const next = [];
    for (const a of annotations) {
      const end = textDiv.querySelector('.endOfContent');
      end?.remove(); // keep offsets identical to the ones recorded at selection time
      const found = locate(textDiv, { ...a.location, quote: a.quote });
      const range = found && offsetsToRange(textDiv, found.start, found.end);
      if (end) textDiv.append(end);
      if (!range) continue;
      for (const rect of lineRects(range, containerRef.current)) next.push({ ...rect, annotation: a });
    }
    setBoxes(next);
  }, [annotations, textReady]);

  const width = size?.width || baseSize.width * scale;
  const height = size?.height || baseSize.height * scale;
  const totalScale = scale;

  return (
    <div
      ref={containerRef}
      className='sb-pdf-page'
      data-page={pageNumber}
      style={{ width, height, '--scale-factor': totalScale, '--user-unit': 1, '--total-scale-factor': totalScale }}
    >
      {renderError && (
        <button
          className='absolute inset-0 z-10 m-auto h-12 bg-white text-black'
          onClick={() => setRetry((n) => n + 1)}
        >
          Retry page {pageNumber}
        </button>
      )}
      <canvas ref={canvasRef} aria-hidden='true' />
      <div className='sb-pdf-overlay'>
        {boxes.map((b, i) => {
          const a = b.annotation;
          const style =
            a.kind === 'highlight'
              ? { background: HIGHLIGHT_COLORS[a.color || 'yellow'].fill }
              : { borderBottom: `2px ${a.kind === 'translation' ? 'dotted' : 'solid'} ${KIND_UNDERLINE[a.kind]}` };
          return (
            <div
              key={`${a.id}-${i}`}
              className={a.id === flashId ? 'flash' : ''}
              data-annotation-id={a.id}
              style={{ top: b.top, left: b.left, width: b.width, height: b.height, ...style }}
            />
          );
        })}
      </div>
      <div ref={textRef} className='textLayer' />
      {!visible && (
        <span className='absolute inset-0 grid place-items-center text-xs text-slate-300'>Page {pageNumber}</span>
      )}
    </div>
  );
};

const PdfReader = ({ fileUrl, filePath, annotations, onSelection, onAnnotationClick, readerRef }) => {
  const [pdfjs, setPdfjs] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState('');
  const [baseSize, setBaseSize] = useState({ width: 612, height: 792 });
  const [fitScale, setFitScale] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [flashId, setFlashId] = useState(null);
  const scrollRef = useRef(null);
  const pagesRef = useRef(new Map());
  const restoredRef = useRef(false);
  const callbacksRef = useRef({ onSelection, onAnnotationClick });
  useEffect(() => {
    callbacksRef.current = { onSelection, onAnnotationClick };
  }, [onSelection, onAnnotationClick]);

  useEffect(() => {
    let cancelled = false;
    let task = null;
    loadPdfjs()
      .then(async (lib) => {
        if (cancelled) return;
        setPdfjs(lib);
        // Range requests: only the pages being read are downloaded.
        task = lib.getDocument({ url: fileUrl, disableAutoFetch: true, rangeChunkSize: 256 * 1024 });
        const doc = await task.promise;
        if (cancelled) return;
        const first = await doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setBaseSize({ width: vp.width, height: vp.height });
        setPdf(doc);
      })
      .catch((err) => !cancelled && setError(err?.message || 'Could not open this PDF.'));
    return () => {
      cancelled = true;
      task?.destroy();
    };
  }, [fileUrl]);

  // Fit page width to the reading area.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const update = () => {
      const css = getComputedStyle(el);
      const available = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      if (available > 0) setFitScale(Math.min(2.5, available / baseSize.width));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [baseSize.width, pdf]);

  const scale = fitScale * zoom;

  const registerPage = useCallback((n, el, textRef) => {
    pagesRef.current.set(n, { el, textRef });
    return () => pagesRef.current.delete(n);
  }, []);

  const onVisible = useCallback((n) => setCurrentPage(n), []);

  // Remember and restore the reading position.
  useEffect(() => {
    if (!pdf || restoredRef.current) return;
    restoredRef.current = true;
    const saved = (() => {
      try {
        return JSON.parse(localStorage.getItem(POSITION_KEY) || '{}')[filePath];
      } catch {
        return 0;
      }
    })();
    if (saved > 1) setTimeout(() => pagesRef.current.get(saved)?.el.scrollIntoView(), 50);
  }, [pdf, filePath]);
  useEffect(() => {
    if (!pdf) return;
    try {
      const positions = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
      positions[filePath] = currentPage;
      localStorage.setItem(POSITION_KEY, JSON.stringify(positions));
    } catch {
      // ignore
    }
  }, [currentPage, pdf, filePath]);

  const pageOf = (node) => {
    const el = (node?.nodeType === 3 ? node.parentNode : node)?.closest?.('.sb-pdf-page');
    return el ? Number(el.dataset.page) : null;
  };

  const reportSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return callbacksRef.current.onSelection(null);
    const range = selection.getRangeAt(0);
    const page = pageOf(range.startContainer);
    if (!page || page !== pageOf(range.endContainer)) return callbacksRef.current.onSelection(null);
    const textDiv = pagesRef.current.get(page)?.textRef.current;
    if (!textDiv) return callbacksRef.current.onSelection(null);
    const end = textDiv.querySelector('.endOfContent');
    end?.remove();
    const offsets = rangeToOffsets(textDiv, range);
    const described = offsets && describeSelection(textDiv, offsets.start, offsets.end);
    if (end) textDiv.append(end);
    if (!described?.quote.trim()) return callbacksRef.current.onSelection(null);
    const r = range.getBoundingClientRect();
    return callbacksRef.current.onSelection({
      quote: described.quote.trim(),
      isWord: isSingleWord(described.quote),
      context: described.context,
      location: {
        format: 'pdf',
        page,
        start: offsets.start,
        end: offsets.end,
        prefix: described.prefix,
        suffix: described.suffix
      },
      rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    });
  }, []);

  useEffect(() => {
    let timer;
    const onSelectionChange = () => {
      clearTimeout(timer);
      const selection = window.getSelection();
      if (!selection?.isCollapsed && scrollRef.current?.contains(selection?.anchorNode))
        timer = setTimeout(reportSelection, 220);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [reportSelection]);
  const handleMouseDown = (event) => {
    event.target.closest?.('.textLayer')?.classList.add('selecting');
    callbacksRef.current.onSelection(null);
  };
  const handleMouseUp = () => {
    scrollRef.current?.querySelectorAll('.textLayer.selecting').forEach((el) => el.classList.remove('selecting'));
    setTimeout(reportSelection, 0);
  };
  const handleClick = (event) => {
    if (!window.getSelection()?.isCollapsed) return;
    const pageEl = event.target.closest?.('.sb-pdf-page');
    if (!pageEl) return;
    // Highlights sit under the text layer, so hit-test their boxes by position.
    for (const box of pageEl.querySelectorAll('.sb-pdf-overlay div')) {
      const r = box.getBoundingClientRect();
      if (
        event.clientX >= r.left &&
        event.clientX <= r.right &&
        event.clientY >= r.top - 2 &&
        event.clientY <= r.bottom + 2
      ) {
        callbacksRef.current.onAnnotationClick(box.dataset.annotationId, {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right
        });
        return;
      }
    }
  };

  useImperativeHandle(
    readerRef,
    () => ({
      goTo: (location, id) => {
        if (location?.format !== 'pdf' || !location.page) return;
        pagesRef.current.get(location.page)?.el.scrollIntoView({ block: id ? 'center' : 'start' });
        if (id) {
          setFlashId(id);
          setTimeout(() => setFlashId(null), 1600);
        }
      },
      clearSelection: () => window.getSelection()?.removeAllRanges(),
      currentLocation: () => ({ format: 'pdf', page: currentPage, label: `Page ${currentPage}` })
    }),
    [currentPage]
  );

  const byPage = useMemo(() => {
    const map = new Map();
    for (const a of annotations) {
      if (a.location?.format !== 'pdf' || !a.quote) continue;
      if (!map.has(a.location.page)) map.set(a.location.page, []);
      map.get(a.location.page).push(a);
    }
    return map;
  }, [annotations]);
  const empty = useMemo(() => [], []);

  if (error)
    return (
      <p role='alert' className='p-6'>
        Couldn’t open this PDF.{' '}
        <button className={buttonClass} onClick={() => window.location.reload()}>
          Retry
        </button>
      </p>
    );

  return (
    <div className={`${s.pdf} flex min-w-0 min-h-0 flex-1 flex-col`}>
      <style>{TEXT_LAYER_CSS}</style>
      <div className='flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800'>
        <span className='text-xs text-slate-500'>
          {pdf ? `Page ${currentPage} / ${pdf.numPages}` : 'Opening book…'}
        </span>
        <div className='flex items-center gap-1'>
          <button
            type='button'
            className={buttonClass}
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.1))}
            aria-label='Zoom out'
          >
            <FiMinus />
          </button>
          <button
            type='button'
            className={`${buttonClass} w-16 justify-center`}
            onClick={() => setZoom(1)}
            title='Fit width'
            aria-label='Fit width'
          >
            {zoom === 1 ? 'Fit' : Math.round(zoom * 100) + '%'}
          </button>
          <button
            type='button'
            className={buttonClass}
            onClick={() => setZoom((z) => Math.min(3, z + 0.1))}
            aria-label='Zoom in'
          >
            <FiPlus />
          </button>
        </div>
        <form
          className='flex items-center gap-1 text-xs text-slate-500'
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(new FormData(e.currentTarget).get('page'));
            if (n >= 1 && n <= (pdf?.numPages || 0)) pagesRef.current.get(n)?.el.scrollIntoView();
          }}
        >
          Go to
          <input
            name='page'
            placeholder='Go'
            enterKeyHint='go'
            required
            pattern='[0-9]+'
            inputMode='numeric'
            className='w-14 rounded border border-slate-300 px-1.5 py-1 dark:border-slate-700 dark:bg-slate-900'
            aria-label='Page number'
          />
        </form>
      </div>
      <div
        ref={scrollRef}
        className='min-h-0 flex-1 overflow-auto bg-slate-200/70 px-6 py-6 dark:bg-slate-900'
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onKeyUp={(e) => e.shiftKey && reportSelection()}
        onClick={handleClick}
      >
        {pdf &&
          pdfjs &&
          Array.from({ length: pdf.numPages }, (_, i) => (
            <PdfPage
              key={i + 1}
              pdf={pdf}
              pdfjs={pdfjs}
              pageNumber={i + 1}
              scale={scale}
              baseSize={baseSize}
              annotations={byPage.get(i + 1) || empty}
              flashId={flashId}
              onVisible={onVisible}
              registerPage={registerPage}
            />
          ))}
      </div>
    </div>
  );
};

export default PdfReader;
