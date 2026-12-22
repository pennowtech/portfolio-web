import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { getServerSession } from 'next-auth/next';
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiChevronsUp,
  FiCloud,
  FiDownload,
  FiExternalLink,
  FiFolder,
  FiRefreshCw
} from 'react-icons/fi';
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
import { FiMoreHorizontal, FiMaximize2 } from 'react-icons/fi';
import { openPanelForBook } from '@components/admin/books/ai/chatStore';
import {
  ReaderSheet,
  ReadingSettings,
  useCompactReader,
  useReadingStyle
} from '@components/admin/books/reader/ReaderControls';
import s from '@components/admin/books/reader/Reader.module.css';
import EpubReader from '@components/admin/books/reader/EpubReader';
import { isPickedPath, pickedDeviceLabel, uploadBookFileToCloud } from '@utils/books/cloudUploadClient';
import { openCloudBookFile } from '@utils/books/bookFileCache';
import NotebookPanel from '@components/admin/books/reader/NotebookPanel';
import { AnnotationCard, Floating, NoteEditor, SelectionMenu } from '@components/admin/books/reader/ReaderPopover';
import { fetchBook } from '@utils/books/bookApi';
import { BookAiProvider } from '@components/admin/books/ai/BookAiContext';
import BookAiPanel from '@components/admin/books/ai/BookAiPanel';
import ReaderAiModelControl, { ReaderProviderMenu } from '@components/admin/books/reader/ReaderAiModelControl';
import { Elapsed, formatDuration, nowMs } from '@utils/books/useElapsed';
import { rememberBook } from '@utils/books/lastOpenedBook';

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
  const queryBookId = typeof router.query.bookId === 'string' ? router.query.bookId : '';
  const [cloudSource, setCloudSource] = useState({ url: '', fileName: '', key: '', bookId: '', checked: false });
  // Bumped after uploading a picked file, to fetch the new cloud copy.
  const [cloudVersion, setCloudVersion] = useState(0);
  const [pickedUpload, setPickedUpload] = useState({ busy: false, error: '' });
  // undefined while checking which copy to open, null when none on this computer is reachable.
  const [localPath, setLocalPath] = useState(undefined);
  const effectiveName = useMemo(() => {
    const path = localPath || (isPickedPath(filePath) ? '' : filePath);
    return path ? path.split(/[\\/]/).pop() || '' : cloudSource.fileName || filePath.split('/').pop() || '';
  }, [localPath, filePath, cloudSource.fileName]);
  const ext = effectiveName.split('.').pop()?.toLowerCase() || '';
  const viewer = VIEWERS[ext];
  const annotatable = viewer === 'epub' || viewer === 'pdf';
  const [message, setMessage] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('German');
  const [passage, setPassage] = useState(null);
  const [selection, setSelection] = useState(null);
  // popover: { view: 'menu'|'annotate'|'loading'|'error'|'annotation'|'pageNote', rect, ... }
  const [popover, setPopover] = useState(null);
  const [notebookOpen, setNotebookOpen] = useState(false);
  // The top bar can be hidden for more reading room; remembered per browser.
  const [barHidden, setBarHidden] = useState(false);
  useEffect(() => setBarHidden(localStorage.getItem('sb_books_reader_bar_hidden') === '1'), []);
  const showBarRef = useRef(null);
  const hideBarRef = useRef(null);
  const toggleBar = (hidden) => {
    setBarHidden(hidden);
    localStorage.setItem('sb_books_reader_bar_hidden', hidden ? '1' : '0');
    // Keep keyboard focus on the control that brings the bar back (or on the one that hides it).
    requestAnimationFrame(() => (hidden ? showBarRef : hideBarRef).current?.focus());
  };
  const compact = useCompactReader();
  const [style, changeStyle] = useReadingStyle();
  const [settings, setSettings] = useState(false);
  const [tools, setTools] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [removed, setRemoved] = useState(null);
  // On phones and small tablets the notebook would cover the book: start with it closed there.
  useEffect(() => {
    setNotebookOpen(!window.matchMedia('(max-width: 1023px)').matches);
  }, []);
  const [aiBusy, setAiBusy] = useState(false);
  const [chapterLabels, setChapterLabels] = useState(null);
  const readerRef = useRef(null);

  const store = useAnnotations(filePath, queryBookId);
  const { items, create, update, remove } = store;

  // Grounds the "Ask AI" panel's chats in this book (title, dossier, tool access), like the book
  // detail and shelf pages. Links by file path (?path=…, e.g. picked:// files) name no book, so use the
  // library book the reader matched to the file; without this the assistant answered about the
  // whole library (and so about some other book).
  const aiBookId = queryBookId || store.book?.id || cloudSource.bookId || '';
  // This is now the book you're reading: the dashboard and the phone library feature it.
  useEffect(() => {
    if (aiBookId) rememberBook({ id: aiBookId });
  }, [aiBookId]);
  const [focusedBook, setFocusedBook] = useState(null);
  useEffect(() => {
    if (!aiBookId) {
      setFocusedBook(null);
      return undefined;
    }
    let cancelled = false;
    fetchBook(aiBookId)
      .then((b) => !cancelled && setFocusedBook(b))
      .catch(() => !cancelled && setFocusedBook(null));
    return () => {
      cancelled = true;
    };
  }, [aiBookId]);

  useEffect(() => {
    if (!queryBookId && !filePath) return undefined;
    let cancelled = false;
    const qs = queryBookId ? `bookId=${encodeURIComponent(queryBookId)}` : `path=${encodeURIComponent(filePath)}`;
    fetch(`/api/admin/books/cloud/read-url?${qs}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.url) {
          setCloudSource({
            url: data.url,
            fileName: data.fileName || '',
            key: data.book?.cloudKey || '',
            version: data.book?.cloudUploadedAt || '',
            bookId: data.book?.id || '',
            localPaths: data.localPaths || [],
            checked: true
          });
        } else {
          setCloudSource({
            url: '',
            fileName: '',
            key: '',
            bookId: data?.bookId || '',
            localPaths: data?.localPaths || [],
            checked: true
          });
        }
      })
      .catch(() => !cancelled && setCloudSource({ url: '', fileName: '', key: '', localPaths: [], checked: true }));
    return () => {
      cancelled = true;
    };
  }, [queryBookId, filePath, cloudVersion]);

  // Prefer a copy this computer can open (the path in the link, the book's own path, or a copy seen on a
  // drive or phone); only fall back to Cloudflare when none is reachable. The state is declared above.
  const candidateKey = cloudSource.checked
    ? JSON.stringify([...new Set([filePath, ...(cloudSource.localPaths || [])])].filter((p) => p && !isPickedPath(p)))
    : '';
  useEffect(() => {
    if (!candidateKey) return undefined;
    const candidates = JSON.parse(candidateKey);
    if (!candidates.length) {
      setLocalPath(null);
      return undefined;
    }
    let cancelled = false;
    fetch(`${API}/availability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: candidates })
    })
      .then((r) => r.json())
      .then((data) => {
        const available = new Set(data?.available || []);
        if (!cancelled) setLocalPath(candidates.find((p) => available.has(p)) || null);
      })
      .catch(() => !cancelled && setLocalPath(null));
    return () => {
      cancelled = true;
    };
  }, [candidateKey]);

  useEffect(() => setTargetLanguage(loadTargetLanguage()), []);

  const closePopover = () => setPopover(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setPopover(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelection = (next) => {
    if (['annotate', 'pageNote'].includes(popover?.view)) return;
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
    const saved = await create({ kind: 'highlight', color, location: sel.location, quote: sel.quote, note });
    if (saved) {
      finishSelection();
      setPopover(null);
    }
    return saved;
  };

  // Translations/meanings are shown first and only saved to the notebook on "Save to notebook".
  // Results seen in this session are kept here so asking again is instant.
  const resultCacheRef = useRef(new Map());
  const cacheKey = (kind, sel, language) =>
    [kind, language, sel.quote, kind === 'word' ? JSON.stringify(sel.location) : ''].join('|');

  const askAi = async (kind, sel, { existing = null, refresh = false } = {}) => {
    const rect = sel?.rect || popover?.rect;
    setAiBusy(true);
    const t0 = nowMs();
    if (!existing && !refresh) setPopover({ view: 'loading', rect, mode: kind, startedAt: t0 });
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
      setPopover({ view: 'result', kind, sel, ai, rect, tookMs: nowMs() - t0 });
    } catch (error) {
      setPopover({
        view: 'error',
        rect,
        message: error.message,
        tookMs: nowMs() - t0,
        retry: () => askAi(kind, sel, { existing })
      });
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
    if (saved) setPopover({ view: 'annotation', id: saved.id, rect });
    return saved;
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

  const deleteNote = async (id) => {
    const item = items.find((a) => a.id === id);
    if (!item || !window.confirm('Delete this notebook entry?')) return false;
    if (!(await remove(id))) return false;
    setRemoved(item);
    return true;
  };
  const goTo = (annotation) => {
    if (compact) setNotebookOpen(false);
    readerRef.current?.goTo(annotation.location, annotation.quote ? annotation.id : null);
  };

  const addPageNote = (event) => {
    if (compact) setTools(false);
    const rect = event.currentTarget.getBoundingClientRect();
    setPopover({ view: 'pageNote', rect, location: readerRef.current?.currentLocation() });
  };

  const openWithSystem = async (reveal) => {
    setMessage('');
    const response = await fetch(`${API}/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: localPath || filePath, reveal })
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

  const sourceReady = cloudSource.checked && localPath !== undefined;
  const usingCloud = sourceReady && !localPath && Boolean(cloudSource.url);
  const pickedWithoutCloud = isPickedPath(filePath) && !localPath && !cloudSource.url;
  const readPath = localPath || filePath;
  const uploadPickedFile = async (file) => {
    if (!file || !cloudSource.bookId) return;
    setPickedUpload({ busy: true, error: '' });
    try {
      const uploaded = await uploadBookFileToCloud(cloudSource.bookId, file);
      if (!uploaded) {
        setPickedUpload({ busy: false, error: 'Skipped: another book already has this file in Cloudflare.' });
        return;
      }
      setPickedUpload({ busy: false, error: '' });
      setCloudVersion((n) => n + 1);
    } catch (error) {
      setPickedUpload({ busy: false, error: error.message });
    }
  };
  // Cloud PDFs and text files open from this browser's saved copy; only the first open downloads.
  // (EPUBs are unpacked by the server, which keeps its own copy.)
  const [cloudFile, setCloudFile] = useState({ url: '', fromDevice: false, error: '' });
  const cloudFileNeeded = usingCloud && viewer && viewer !== 'epub';
  useEffect(() => {
    if (!cloudFileNeeded) return undefined;
    const controller = new AbortController();
    let opened = null;
    setCloudFile({ url: '', fromDevice: false, error: '' });
    openCloudBookFile({
      key: cloudSource.key,
      version: cloudSource.version,
      downloadUrl: cloudSource.url,
      signal: controller.signal
    })
      .then((result) => {
        opened = result;
        if (controller.signal.aborted) {
          if (result.revoke) URL.revokeObjectURL(result.url);
          return;
        }
        setCloudFile({ url: result.url, fromDevice: result.fromDevice, error: '' });
      })
      .catch(
        (error) => !controller.signal.aborted && setCloudFile({ url: '', fromDevice: false, error: error.message })
      );
    return () => {
      controller.abort();
      if (opened?.revoke) URL.revokeObjectURL(opened.url);
    };
    // The presigned URL changes on every visit; the key and upload time identify the file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudFileNeeded, cloudSource.key, cloudSource.version]);
  const fileUrl = usingCloud ? cloudFile.url : `${API}/file?path=${encodeURIComponent(readPath)}`;
  const downloadUrl = usingCloud ? cloudSource.url : `${fileUrl}&download=1`;
  const bookTitle = store.book?.title || effectiveName;
  const ready = store.status === 'ready';
  const draftKey = (kind, location) =>
    JSON.stringify([
      store.fileKey || queryBookId || filePath,
      kind,
      location?.entry,
      location?.page,
      kind === 'note' ? null : location?.start
    ]);
  const mobile = compact && annotatable;
  const mobileEpub = mobile && viewer === 'epub';
  const immersive = mobileEpub && quiet;
  const toggleChrome = () => {
    setTools(false);
    setQuiet((v) => !v);
  };
  const openNotes = () => {
    setTools(false);
    setNotebookOpen(true);
  };
  const ask = () => {
    setTools(false);
    openPanelForBook({ bookId: queryBookId || store.book?.id || null, title: bookTitle });
  };
  const language = (
    <select
      aria-label='Translate into'
      value={targetLanguage}
      onChange={(e) => {
        setTargetLanguage(e.target.value);
        saveTargetLanguage(e.target.value);
      }}
    >
      {READER_LANGUAGES.map((l) => (
        <option key={l}>{l}</option>
      ))}
    </select>
  );
  const undo = removed && (
    <div className={s.actions} role='status'>
      <span>Entry deleted</span>
      <button
        onClick={async () => {
          const { kind, location, quote, ai, color, note } = removed;
          if (await create({ kind, location, quote, ai, color, note })) setRemoved(null);
        }}
      >
        Undo
      </button>
      <button aria-label='Dismiss undo' onClick={() => setRemoved(null)}>
        ×
      </button>
    </div>
  );
  const notices = (
    <>
      {!notebookOpen && undo}
      {annotatable &&
        (store.status === 'error' || (store.saveError && !['pageNote', 'annotate'].includes(popover?.view))) && (
          <div
            role='alert'
            className='flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
          >
            <span>
              <FiAlertTriangle className='mr-1 inline' />
              {store.status === 'error'
                ? 'Notes are unavailable. Reload to reconnect.'
                : 'Couldn’t save. Check your connection and try again.'}
            </span>
            {store.saveError && (
              <button type='button' className='underline' onClick={store.clearSaveError}>
                Dismiss
              </button>
            )}
          </div>
        )}
    </>
  );
  const epubPath = usingCloud && cloudSource.key ? `cloud://${cloudSource.key}` : readPath;
  const notebook = annotatable && notebookOpen && (
    <NotebookPanel
      annotations={items}
      title={bookTitle}
      describeLocation={(location) =>
        location?.format === 'pdf'
          ? `Page ${location.page}`
          : chapterLabels?.filePath === epubPath
            ? chapterLabels?.labels.get(location?.entry)
            : ''
      }
      onGoTo={goTo}
      onUpdate={update}
      onDelete={deleteNote}
      onClose={() => setNotebookOpen(false)}
      undo={undo}
    />
  );
  const toolsHeader = (
    <header
      hidden={!mobile && barHidden}
      className={`${s.tools} flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-800`}
    >
      {!mobile && (
        <Link href='/admin/books' className={buttonClass}>
          <FiArrowLeft /> Library
        </Link>
      )}
      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-bold flex items-center gap-2'>
          <span className='truncate'>{bookTitle || 'No file selected'}</span>
          {usingCloud && (
            <span
              className={`${s.cloudBadge} inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300`}
              title={
                cloudFile.fromDevice
                  ? 'Opened from the copy this browser saved earlier; nothing was downloaded.'
                  : 'Downloaded from Cloudflare; this browser keeps a copy for next time.'
              }
            >
              <FiCloud className='size-3' /> {cloudFile.fromDevice ? 'Cloud · saved here' : 'Cloud'}
            </span>
          )}
        </p>
        <p className='truncate font-mono text-[11px] leading-4 text-slate-500' title={readPath || cloudSource.fileName}>
          {localPath || (!usingCloud && filePath) || (cloudSource.fileName ? `Cloud: ${cloudSource.fileName}` : '')}
        </p>
      </div>
      <ReaderAiModelControl mobile={mobile} />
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
            onClick={() => (notebookOpen ? setNotebookOpen(false) : openNotes())}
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
          <a className={buttonClass} href={downloadUrl} title='Download'>
            <FiDownload />
          </a>
        </>
      )}
      {!mobile && (
        <button
          ref={hideBarRef}
          type='button'
          className={buttonClass}
          onClick={() => toggleBar(true)}
          aria-label='Hide top bar'
          title='Hide top bar for more reading room'
        >
          <FiChevronsUp />
        </button>
      )}
    </header>
  );
  const options = { style, change: changeStyle, onClose: () => setSettings(false) };

  // Read fresh at send time (not stored in state) so it always reflects
  // wherever the reader has scrolled/paged to by the moment the user
  // actually asks, not wherever they were when the chat was opened.
  const getReadingPosition = useCallback(() => readerRef.current?.currentLocation?.()?.label || null, []);

  return (
    <BookAiProvider focusedBook={focusedBook} getReadingPosition={getReadingPosition}>
      <div
        style={mobile ? { '--book-brightness': style.brightness / 100 } : undefined}
        data-theme={mobile ? style.theme : undefined}
        className={`${s.reader} flex flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100`}
      >
        <Head>
          <title>{bookTitle ? `${bookTitle} | Reader` : 'Reader'}</title>
          <meta name='robots' content='noindex, nofollow' />
        </Head>
        <div className={mobileEpub ? s.epubTop : 'contents'}>
          {mobile && !immersive && (
            <header className={s.top}>
              <Link href='/admin/books' aria-label='Library'>
                <FiArrowLeft />
              </Link>
              <strong>{bookTitle || 'Opening book…'}</strong>
              <button
                className={s.type}
                aria-label='Reading settings'
                onClick={() => {
                  setTools(false);
                  setSettings(true);
                }}
              >
                Aa
              </button>
              <button aria-label='Reading tools' aria-expanded={tools} onClick={() => setTools((v) => !v)}>
                <FiMoreHorizontal />
              </button>
            </header>
          )}
          {immersive && (
            <button className={s.restore} aria-label='Show reading controls' onClick={toggleChrome}>
              <FiMoreHorizontal />
            </button>
          )}
          {mobile && style.study && !immersive && (
            <div className={s.study} title='Select text to translate or look up a word'>
              <span>
                Study · <span className='sr-only'>Translate into</span>
              </span>
              {language}
              {mobileEpub && (
                <button aria-label='Hide reading controls' title='Hide reading controls' onClick={toggleChrome}>
                  <FiMaximize2 />
                </button>
              )}
              <button disabled={!ready} onClick={addPageNote}>
                <LuStickyNote />
                Note
              </button>
            </div>
          )}
          {mobileEpub && notices}
        </div>
        {mobile && tools && (
          <ReaderSheet title='Reading tools' onClose={() => setTools(false)}>
            <div className={s.actions}>
              <button
                onClick={() => {
                  changeStyle({ study: !style.study });
                  setTools(false);
                }}
                aria-pressed={style.study}
              >
                {style.study ? 'Exit study' : 'Study mode'}
              </button>
              <button onClick={ask}>Ask AI</button>
              {viewer === 'epub' && (
                <button onClick={toggleChrome}>
                  <FiMaximize2 />
                  Focus
                </button>
              )}
            </div>
            {toolsHeader}
          </ReaderSheet>
        )}
        {!mobile && barHidden && (
          // A slim strip with a handle: brings the bar back without covering the book's own toolbar.
          <button
            ref={showBarRef}
            type='button'
            onClick={() => toggleBar(false)}
            aria-label='Show top bar'
            title='Show top bar'
            className='group flex h-3.5 w-full shrink-0 items-center justify-center border-b border-slate-200 bg-slate-50 hover:bg-amber-50 focus-visible:bg-amber-50 focus-visible:outline-none dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
          >
            <span className='h-1 w-10 rounded-full bg-slate-300 transition group-hover:w-14 group-hover:bg-amber-500 group-focus-visible:w-14 group-focus-visible:bg-amber-500 dark:bg-slate-600' />
          </button>
        )}
        {compact !== null && !mobile && toolsHeader}
        {mobile && settings && viewer === 'pdf' && <ReadingSettings {...options} />}
        {!mobileEpub && notices}
        <div className='flex min-h-0 flex-1'>
          {compact === null ? null : pickedWithoutCloud ? (
            <div className='m-6 max-w-xl space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-5 text-sm text-stone-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-stone-200'>
              {!cloudSource.checked ? (
                <p>Looking for a cloud copy…</p>
              ) : (
                <>
                  <p className='font-semibold'>
                    This book’s file is on {pickedDeviceLabel(filePath) || 'another device'}.
                  </p>
                  <p>
                    It was added from that device’s browser, so the server can’t open it. Choose the file once to upload
                    it to Cloudflare; after that it opens here and on any other device.
                  </p>
                  {cloudSource.bookId ? (
                    <label className='inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-3.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 has-[:disabled]:cursor-wait has-[:disabled]:opacity-60 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-amber-600'>
                      {pickedUpload.busy ? 'Uploading…' : 'Choose the file'}
                      <input
                        type='file'
                        accept='.pdf,.epub,.mobi,.azw,.azw3,.txt'
                        className='sr-only'
                        disabled={pickedUpload.busy}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          uploadPickedFile(file);
                        }}
                      />
                    </label>
                  ) : (
                    <p className='text-stone-600 dark:text-stone-400'>
                      This file isn’t linked to a book in your library.
                    </p>
                  )}
                  {pickedUpload.error && (
                    <p role='alert' className='text-rose-700 dark:text-rose-300'>
                      Not uploaded: {pickedUpload.error}
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (filePath || queryBookId) && (!sourceReady || (cloudFileNeeded && !cloudFile.url && !cloudFile.error)) ? (
            <p className='p-6 text-sm text-slate-500'>Opening book…</p>
          ) : cloudFileNeeded && cloudFile.error ? (
            <p role='alert' className='p-6 text-sm text-rose-700 dark:text-rose-300'>
              Couldn’t open this book.{' '}
              <button className={buttonClass} onClick={() => window.location.reload()}>
                Retry
              </button>
            </p>
          ) : !readPath && !cloudSource.url ? (
            <p className='p-6 text-sm text-slate-500'>
              {queryBookId && !cloudSource.checked ? (
                'Loading book from cloud…'
              ) : queryBookId ? (
                <>
                  Couldn’t find a readable copy.{' '}
                  <button className={buttonClass} onClick={() => window.location.reload()}>
                    Retry
                  </button>
                </>
              ) : (
                'Open a book from the library or the scanner.'
              )}
            </p>
          ) : viewer === 'epub' ? (
            <EpubReader
              key={queryBookId || filePath}
              mobile={mobile}
              style={style}
              settings={settings && options}
              quiet={immersive}
              onToggle={toggleChrome}
              onNotebook={openNotes}
              filePath={epubPath}
              onChapterLabels={setChapterLabels}
              annotations={items}
              onSelection={handleSelection}
              onAnnotationClick={handleAnnotationClick}
              readerRef={readerRef}
            />
          ) : viewer === 'pdf' ? (
            <PdfReader
              fileUrl={fileUrl}
              filePath={filePath || queryBookId}
              annotations={items}
              onSelection={handleSelection}
              onAnnotationClick={handleAnnotationClick}
              readerRef={readerRef}
            />
          ) : viewer ? (
            <iframe src={fileUrl} title={effectiveName} className='min-h-0 w-full flex-1' />
          ) : (
            <div className='m-6 max-w-xl space-y-2 rounded-xl border border-slate-200 p-5 text-sm dark:border-slate-800'>
              <p className='font-semibold'>{ext.toUpperCase()} files can’t be displayed in the browser.</p>
              <p className='text-slate-500'>
                Use <strong>Open in app</strong> to read it with Kindle, Calibre or another reader on this computer.
                Books bought on Amazon (DRM) only open in Kindle apps.
              </p>
            </div>
          )}
          {notebook &&
            (mobile ? (
              <ReaderSheet title='Notebook' full onClose={() => setNotebookOpen(false)}>
                {notebook}
              </ReaderSheet>
            ) : (
              notebook
            ))}
        </div>

        {/* Floating UI */}
        {popover?.view === 'menu' && selection && ready && (
          <SelectionMenu
            selection={selection}
            targetLanguage={targetLanguage}
            onHighlight={(color) => highlight(color)}
            onAnnotate={() => setPopover({ view: 'annotate', rect: selection.rect })}
            onAsk={
              mobile
                ? () => {
                    setPassage({ quote: selection.quote });
                    finishSelection();
                    closePopover();
                    ask();
                  }
                : undefined
            }
            onTranslate={() => lookup('translate')}
            onMeaning={() => lookup('word')}
            onClose={() => {
              finishSelection();
              closePopover();
            }}
          />
        )}
        {popover?.view === 'annotate' && selection && (
          <Floating rect={popover.rect} width={380} onClose={closePopover} label='Annotate'>
            <div className='w-[min(380px,calc(100vw-16px))] space-y-2 p-3'>
              <blockquote className='line-clamp-3 border-l-4 border-amber-400 pl-3 font-serif text-sm text-slate-600 dark:text-slate-300'>
                {selection.quote}
              </blockquote>
              <NoteEditor
                draftKey={draftKey('annotation', selection.location)}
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
                draftKey={draftKey('note', popover.location)}
                placeholder='Your note…'
                onSave={async (note) => {
                  if (!note || !popover.location) return null;
                  const saved = await create({ kind: 'note', location: popover.location, note });
                  if (saved) setPopover(null);
                  return saved;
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
              <span className='ml-auto tabular-nums text-slate-500 dark:text-slate-400'>
                <Elapsed startedAt={popover.startedAt} />
              </span>
            </p>
          </Floating>
        )}
        {popover?.view === 'error' && (
          <Floating rect={popover.rect} width={360} onClose={closePopover} label='Error'>
            <div className='space-y-2 p-4 text-sm'>
              <p className='text-rose-600'>
                {popover.message}
                {popover.tookMs > 0 && (
                  <span className='tabular-nums opacity-80'> (after {formatDuration(popover.tookMs)})</span>
                )}
              </p>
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
            draftKey={draftKey(popover.kind, popover.sel.location)}
            key={`result-${popover.kind}-${popover.sel.quote}`}
            annotation={{ kind: popover.kind, quote: popover.sel.quote, ai: popover.ai, note: '' }}
            rect={popover.rect}
            targetLanguage={targetLanguage}
            busy={aiBusy}
            tookMs={popover.tookMs}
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
            onDelete={async () => {
              if (await deleteNote(active.id)) setPopover(null);
            }}
            onRefresh={refreshActive}
            onClose={closePopover}
          />
        )}
        <div className={s.readerAi}>
          <BookAiPanel
            inputPlaceholder={mobile ? 'Ask AI…' : undefined}
            ProviderMenu={mobile ? ReaderProviderMenu : undefined}
            passage={passage}
            hideLauncher={compact !== false && annotatable}
          />
        </div>
      </div>
    </BookAiProvider>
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
