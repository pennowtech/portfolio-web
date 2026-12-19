import React, { useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { getServerSession } from 'next-auth/next';
import { FiAlertTriangle, FiArrowLeft, FiDownload, FiExternalLink, FiFolder, FiRefreshCw } from 'react-icons/fi';
import { LuLanguages, LuNotebookPen, LuStickyNote } from 'react-icons/lu';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import {
  READER_LANGUAGES,
  loadTargetLanguage,
  requestLanguageHelp,
  saveTargetLanguage,
  useAnnotations
} from '@utils/books/reader/useAnnotations';
import EpubReader from '@components/admin/books/reader/EpubReader';
import NotebookPanel from '@components/admin/books/reader/NotebookPanel';
import { AnnotationCard, Floating, NoteEditor, SelectionMenu } from '@components/admin/books/reader/ReaderPopover';

// pdf.js is browser-only and large: load it only when a PDF is opened.
const PdfReader = dynamic(() => import('@components/admin/books/reader/PdfReader'), {
  ssr: false,
  loading: () => <p className='p-6 text-sm text-slate-500'>Opening book…</p>
});

const API = '/api/admin/books/library';
const VIEWERS = { pdf: 'pdf', txt: 'text', epub: 'epub' };

const buttonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

const sameSpot = (a, b) =>
  a.format === b.format &&
  a.start === b.start &&
  a.end === b.end &&
  (a.format === 'pdf' ? a.page === b.page : a.entry === b.entry);

const BookReaderPage = () => {
  const router = useRouter();
  const filePath = typeof router.query.path === 'string' ? router.query.path : '';
  const name = useMemo(() => filePath.split(/[\\/]/).pop() || '', [filePath]);
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const viewer = VIEWERS[ext];
  const annotatable = viewer === 'epub' || viewer === 'pdf';
  const [message, setMessage] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('German');
  const [selection, setSelection] = useState(null);
  // popover: { view: 'menu'|'annotate'|'loading'|'error'|'annotation'|'pageNote', rect, ... }
  const [popover, setPopover] = useState(null);
  const [notebookOpen, setNotebookOpen] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const readerRef = useRef(null);
  const notesButtonRef = useRef(null);

  const store = useAnnotations(annotatable ? filePath : '');
  const { items, create, update, remove } = store;

  useEffect(() => setTargetLanguage(loadTargetLanguage()), []);

  const closePopover = () => setPopover(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setPopover(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelection = (next) => {
    setSelection(next);
    setPopover((current) => {
      if (next) return { view: 'menu', rect: next.rect };
      // Clicking elsewhere closes the selection menu, but not an open card the user is working in.
      return current?.view === 'menu' ? null : current;
    });
  };

  const handleAnnotationClick = (id, rect) => setPopover({ view: 'annotation', id, rect });

  const finishSelection = () => {
    readerRef.current?.clearSelection();
    setSelection(null);
  };

  const highlight = async (color, note = '') => {
    if (!selection) return;
    const sel = selection;
    finishSelection();
    setPopover(null);
    await create({ kind: 'highlight', color, location: sel.location, quote: sel.quote, note });
  };

  // Translations/meanings are shown first and only saved to the notebook on "Save to notebook".
  // Results seen in this session are kept here so asking again is instant.
  const resultCacheRef = useRef(new Map());
  const cacheKey = (kind, sel, language) =>
    [kind, language, sel.quote, kind === 'word' ? JSON.stringify(sel.location) : ''].join('|');

  const askAi = async (kind, sel, { existing = null, refresh = false } = {}) => {
    const rect = sel?.rect || popover?.rect;
    setAiBusy(true);
    if (!existing && !refresh) setPopover({ view: 'loading', rect, mode: kind });
    try {
      const result = await requestLanguageHelp({
        mode: kind === 'word' ? 'word' : 'translate',
        text: sel.quote,
        context: sel.context,
        targetLanguage
      });
      const ai = kind === 'word' ? { ...result, context: sel.context } : result;
      if (existing) {
        await update(existing.id, { ai });
        return;
      }
      resultCacheRef.current.set(cacheKey(kind, sel, targetLanguage), ai);
      setPopover({ view: 'result', kind, sel, ai, rect });
    } catch (error) {
      setPopover({ view: 'error', rect, message: error.message, retry: () => askAi(kind, sel, { existing }) });
    } finally {
      setAiBusy(false);
    }
  };

  const lookup = (mode) => {
    if (!selection) return;
    const sel = selection;
    finishSelection();
    const kind = mode === 'word' ? 'word' : 'translation';
    // Already in the notebook for this language: show the saved one.
    const saved = items.find(
      (a) =>
        a.kind === kind &&
        a.quote === sel.quote &&
        a.ai?.targetLanguage === targetLanguage &&
        (kind === 'translation' || sameSpot(a.location, sel.location))
    );
    if (saved && !saved.id.startsWith('tmp-')) {
      setPopover({ view: 'annotation', id: saved.id, rect: sel.rect });
      return;
    }
    const cached = resultCacheRef.current.get(cacheKey(kind, sel, targetLanguage));
    if (cached) {
      setPopover({ view: 'result', kind, sel, ai: cached, rect: sel.rect });
      return;
    }
    askAi(kind, sel);
  };

  const saveResult = async ({ note = '' } = {}) => {
    if (popover?.view !== 'result') return;
    const { kind, sel, ai, rect } = popover;
    const saved = await create({ kind, location: sel.location, quote: sel.quote, ai, note });
    setPopover(saved ? { view: 'annotation', id: saved.id, rect } : { view: 'result', kind, sel, ai, rect });
  };

  const active = popover?.view === 'annotation' ? items.find((a) => a.id === popover.id) : null;
  useEffect(() => {
    // The annotation was deleted (here or in the notebook): close its card.
    if (popover?.view === 'annotation' && !active) setPopover(null);
  }, [popover, active]);

  const refreshActive = () => {
    if (!active) return;
    askAi(
      active.kind,
      {
        quote: active.quote,
        context: active.ai?.context || active.quote,
        location: active.location,
        rect: popover.rect
      },
      { existing: active }
    );
  };

  const goTo = (annotation) => {
    readerRef.current?.goTo(annotation.location, annotation.quote ? annotation.id : null);
  };

  const addPageNote = () => {
    const rect = notesButtonRef.current?.getBoundingClientRect();
    setPopover({ view: 'pageNote', rect, location: readerRef.current?.currentLocation() });
  };

  const openWithSystem = async (reveal) => {
    setMessage('');
    const response = await fetch(`${API}/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath, reveal })
    });
    const data = await response.json().catch(() => null);
    setMessage(
      data?.ok
        ? reveal
          ? 'Shown in your file manager.'
          : 'Opened in the default app on this computer.'
        : data?.error?.message || 'Could not open the file.'
    );
  };

  const fileUrl = `${API}/file?path=${encodeURIComponent(filePath)}`;
  const bookTitle = store.book?.title || name;
  const ready = store.status === 'ready';

  return (
    <div className='flex h-screen flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'>
      <Head>
        <title>{bookTitle ? `${bookTitle} | Reader` : 'Reader'}</title>
        <meta name='robots' content='noindex, nofollow' />
      </Head>
      <header className='flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-800'>
        <Link href='/admin/books' className={buttonClass}>
          <FiArrowLeft /> Library
        </Link>
        <div className='min-w-0 flex-1'>
          <p className='truncate text-sm font-bold'>{bookTitle || 'No file selected'}</p>
          <p className='truncate font-mono text-[11px] leading-4 text-slate-500' title={filePath}>
            {filePath}
          </p>
        </div>
        {message && <span className='text-xs text-slate-500'>{message}</span>}
        {annotatable && (
          <>
            <label
              className='inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300'
              title='Language for translations and word meanings'
            >
              <LuLanguages className='size-4' />
              <select
                value={targetLanguage}
                onChange={(e) => {
                  setTargetLanguage(e.target.value);
                  saveTargetLanguage(e.target.value);
                }}
                className='h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900'
                aria-label='Translate into'
              >
                {READER_LANGUAGES.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <button
              ref={notesButtonRef}
              type='button'
              className={buttonClass}
              onClick={addPageNote}
              disabled={!ready}
              title='Add a note to the current page or chapter'
            >
              <LuStickyNote /> Add note
            </button>
            <button
              type='button'
              className={buttonClass}
              onClick={() => setNotebookOpen((v) => !v)}
              aria-pressed={notebookOpen}
            >
              <LuNotebookPen /> Notebook {items.length ? <span className='opacity-60'>{items.length}</span> : null}
            </button>
          </>
        )}
        {filePath && (
          <>
            <button
              type='button'
              className={buttonClass}
              onClick={() => openWithSystem(false)}
              title='Open in the default app'
            >
              <FiExternalLink />
            </button>
            <button type='button' className={buttonClass} onClick={() => openWithSystem(true)} title='Show in folder'>
              <FiFolder />
            </button>
            <a className={buttonClass} href={`${fileUrl}&download=1`} title='Download'>
              <FiDownload />
            </a>
          </>
        )}
      </header>

      {annotatable && (store.status === 'error' || store.saveError) && (
        <div
          role='alert'
          className='flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
        >
          <span>
            <FiAlertTriangle className='mr-1 inline' />
            {store.status === 'error'
              ? `Notes and highlights are unavailable: ${store.error}`
              : `Not saved: ${store.saveError}`}
          </span>
          {store.saveError && (
            <button type='button' className='underline' onClick={store.clearSaveError}>
              Dismiss
            </button>
          )}
        </div>
      )}

      <div className='flex min-h-0 flex-1'>
        {!filePath ? (
          <p className='p-6 text-sm text-slate-500'>Open a book from the library or the scanner.</p>
        ) : viewer === 'epub' ? (
          <EpubReader
            filePath={filePath}
            annotations={items}
            onSelection={handleSelection}
            onAnnotationClick={handleAnnotationClick}
            readerRef={readerRef}
          />
        ) : viewer === 'pdf' ? (
          <PdfReader
            fileUrl={fileUrl}
            filePath={filePath}
            annotations={items}
            onSelection={handleSelection}
            onAnnotationClick={handleAnnotationClick}
            readerRef={readerRef}
          />
        ) : viewer ? (
          <iframe src={fileUrl} title={name} className='min-h-0 w-full flex-1' />
        ) : (
          <div className='m-6 max-w-xl space-y-2 rounded-xl border border-slate-200 p-5 text-sm dark:border-slate-800'>
            <p className='font-semibold'>{ext.toUpperCase()} files can’t be displayed in the browser.</p>
            <p className='text-slate-500'>
              Use <strong>Open in app</strong> to read it with Kindle, Calibre or another reader on this computer. Books
              bought on Amazon (DRM) only open in Kindle apps.
            </p>
          </div>
        )}
        {annotatable && notebookOpen && (
          <NotebookPanel
            annotations={items}
            title={bookTitle}
            onGoTo={goTo}
            onUpdate={update}
            onDelete={remove}
            onClose={() => setNotebookOpen(false)}
          />
        )}
      </div>

      {/* Floating UI */}
      {popover?.view === 'menu' && selection && ready && (
        <SelectionMenu
          selection={selection}
          targetLanguage={targetLanguage}
          onHighlight={(color) => highlight(color)}
          onAnnotate={() => setPopover({ view: 'annotate', rect: selection.rect })}
          onTranslate={() => lookup('translate')}
          onMeaning={() => lookup('word')}
          onClose={closePopover}
        />
      )}
      {popover?.view === 'annotate' && selection && (
        <Floating rect={popover.rect} width={380} onClose={closePopover} label='Annotate'>
          <div className='w-[min(380px,calc(100vw-16px))] space-y-2 p-3'>
            <blockquote className='line-clamp-3 border-l-4 border-amber-400 pl-3 font-serif text-sm text-slate-600 dark:text-slate-300'>
              {selection.quote}
            </blockquote>
            <NoteEditor
              placeholder='What do you think about this passage?'
              saveLabel='Save annotation'
              onSave={(note) => highlight('yellow', note)}
              onCancel={closePopover}
            />
          </div>
        </Floating>
      )}
      {popover?.view === 'pageNote' && (
        <Floating rect={popover.rect} width={380} onClose={closePopover} label='Add note'>
          <div className='w-[min(380px,calc(100vw-16px))] space-y-2 p-3'>
            <p className='text-xs font-semibold text-slate-500'>Note on {popover.location?.label || 'this page'}</p>
            <NoteEditor
              placeholder='Your note…'
              onSave={async (note) => {
                setPopover(null);
                if (note && popover.location) await create({ kind: 'note', location: popover.location, note });
              }}
              onCancel={closePopover}
            />
          </div>
        </Floating>
      )}
      {popover?.view === 'loading' && (
        <Floating rect={popover.rect} width={320} onClose={closePopover} label='Working'>
          <p className='flex items-center gap-2 p-4 text-sm text-slate-600 dark:text-slate-300'>
            <FiRefreshCw className='animate-spin' />
            {popover.mode === 'word' ? 'Looking up the meaning…' : `Translating into ${targetLanguage}…`}
          </p>
        </Floating>
      )}
      {popover?.view === 'error' && (
        <Floating rect={popover.rect} width={360} onClose={closePopover} label='Error'>
          <div className='space-y-2 p-4 text-sm'>
            <p className='text-rose-600'>{popover.message}</p>
            <div className='flex justify-end gap-2'>
              {popover.retry && (
                <button type='button' className={buttonClass} onClick={popover.retry}>
                  Try again
                </button>
              )}
              <button type='button' className={buttonClass} onClick={closePopover}>
                Close
              </button>
            </div>
          </div>
        </Floating>
      )}
      {popover?.view === 'result' && (
        <AnnotationCard
          key={`result-${popover.kind}-${popover.sel.quote}`}
          annotation={{ kind: popover.kind, quote: popover.sel.quote, ai: popover.ai, note: '' }}
          rect={popover.rect}
          targetLanguage={targetLanguage}
          busy={aiBusy}
          unsaved
          onSave={saveResult}
          onRefresh={() => askAi(popover.kind, popover.sel, { refresh: true })}
          onClose={closePopover}
        />
      )}
      {active && (
        <AnnotationCard
          key={active.id}
          annotation={active}
          rect={popover.rect}
          targetLanguage={targetLanguage}
          busy={aiBusy}
          onUpdate={(patch) => update(active.id, patch)}
          onDelete={() => {
            remove(active.id);
            setPopover(null);
          }}
          onRefresh={refreshActive}
          onClose={closePopover}
        />
      )}
    </div>
  );
};

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  if (isIssueboardDevAuthBypassEnabled()) return { props: {} };
  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) return { redirect: { destination: '/admin/login', permanent: false } };
    return { props: {} };
  } catch {
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default BookReaderPage;
