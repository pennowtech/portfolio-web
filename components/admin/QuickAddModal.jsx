// Quick add: a book (AI lookup -> review -> save, or manual entry), a batch import, or an issue.
// Opened from the books page ("Add Book", `n`) and from the admin header's Quick Add menu.
import React, { useEffect, useId, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import {
  FiX,
  FiBookOpen,
  FiEdit3,
  FiCheck,
  FiCamera,
  FiHash,
  FiSearch,
  FiArrowLeft,
  FiArrowRight,
  FiRotateCw,
  FiUploadCloud,
  FiCode,
  FiCopy,
  FiAlertTriangle,
  FiStar,
  FiExternalLink
} from 'react-icons/fi';
import { getBookCoverSrc, BOOK_SHELVES } from '@utils/books/bookService';
import { createPersistedBook, updatePersistedBook } from '@utils/books/bookApi';
import { fetchCollections } from '@utils/books/collectionsApi';
import { loadAiConfig, getActiveProviderCreds } from '@utils/admin/aiConfigStore';
import { loadBookSettings } from '@utils/books/bookSettingsStore';
import WhyReadContent from './books/WhyReadContent';
import { useActiveAiModel } from './AIModelBadge';
import { aiConnOpts } from '@utils/admin/aiConnOpts';
import { formatDuration, useElapsed } from '@utils/books/useElapsed';

const BatchImportStudio = dynamic(() => import('./books/BatchImportStudio'), { ssr: false });
const MarkdownEditor = dynamic(() => import('@components/issueboard/MarkdownEditor'), { ssr: false });

const renderHighlightedJson = (obj) => {
  if (!obj) return '';
  const str = JSON.stringify(obj, null, 2);
  const escaped = str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
    (match) => {
      let cls = 'text-amber-800 dark:text-amber-300';
      if (/^"/.test(match))
        cls = /:$/.test(match)
          ? 'text-slate-900 font-semibold dark:text-white'
          : 'text-emerald-800 dark:text-emerald-300';
      else if (/true|false|null/.test(match)) cls = 'text-rose-700 dark:text-rose-300';
      return `<span class="${cls}">${match}</span>`;
    }
  );
};

const cleanForMatching = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const cleanIsbn = (str) =>
  String(str || '')
    .replace(/[^0-9X]/gi, '')
    .toUpperCase();

/** "Thinking in Systems by Donella Meadows" -> { title, author } */
const parseTitleAuthor = (text) => {
  const value = String(text || '').trim();
  if (!/\s+by\s+/i.test(value)) return { title: value, author: '' };
  const parts = value.split(/\s+by\s+/i);
  return { title: parts[0].trim(), author: parts.slice(1).join(' by ').trim() };
};

/**
 * Library match for a lookup. `strength` decides what the owner may do next:
 * 'isbn' = this exact edition (no "add anyway"); 'title' = same title (maybe another edition);
 * 'similar' = one title contains the other (a possible match, never a hard block).
 */
const findBookInList = (books, { title, author, isbn }) => {
  if (!Array.isArray(books) || !books.length) return null;
  const targetIsbn = cleanIsbn(isbn);
  if (targetIsbn && targetIsbn.length >= 9) {
    const match = books.find((b) => cleanIsbn(b.isbn || b.isbn13) === targetIsbn);
    if (match) return { book: match, strength: 'isbn' };
  }
  const targetTitle = cleanForMatching(title);
  const targetAuthor = cleanForMatching(author);
  if (!targetTitle) return null;
  const exact = books.find((b) => cleanForMatching(b.title) === targetTitle);
  if (exact) return { book: exact, strength: 'title' };
  if (targetTitle.length >= 5) {
    const similar = books.find((b) => {
      const bTitle = cleanForMatching(b.title);
      if (!(bTitle.includes(targetTitle) || targetTitle.includes(bTitle))) return false;
      if (!targetAuthor) return true;
      const bAuthor = cleanForMatching(b.author);
      return bAuthor.includes(targetAuthor) || targetAuthor.includes(bAuthor);
    });
    if (similar) return { book: similar, strength: 'similar' };
  }
  return null;
};

const MATCH_COPY = {
  isbn: 'This edition is already in your library.',
  title: 'A book with this title is already in your library.',
  similar: 'This looks like a book already in your library.'
};

const EMPTY_EXTRA = {
  isbn: '',
  publisher: '',
  publishedYear: null,
  coverUrl: '',
  whyRead: '',
  publicRating: null,
  targetAudience: [],
  similarBooks: [],
  notableQuotes: [],
  legacy: ''
};

// Same words the bookshelf uses for these states.
const READING_STATUS_OPTIONS = [
  { id: 'shelved', label: 'On shelf' },
  { id: 'queued', label: 'Queued' },
  { id: 'reading', label: 'Reading' },
  { id: 'completed', label: 'Completed' },
  { id: 'wishlist', label: 'Wishlist' },
  { id: 'reference', label: 'Reference' }
];

const SOURCES = [
  { id: 'title', label: 'Title', hint: 'Type a title, optionally “by” the author', icon: FiSearch },
  { id: 'isbn', label: 'ISBN', hint: 'Finds the exact edition', icon: FiHash },
  { id: 'cover', label: 'Cover photo', hint: 'Reads the title from a photo', icon: FiCamera }
];

const MAX_COVER_PHOTO_BYTES = 4 * 1024 * 1024;

// ─── shared styles ───────────────────────────────────────────────────────────
const RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600';
const LABEL = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1';
const HINT = 'mt-1 text-xs text-slate-600 dark:text-slate-400';
const FIELD =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-500 outline-none transition-colors focus:border-amber-600 focus:ring-2 focus:ring-amber-500/25 pointer-coarse:min-h-11 sm:text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-amber-500';
const BTN_PRIMARY = `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11 ${RING}`;
const BTN_SECONDARY = `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 pointer-coarse:min-h-11 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 ${RING}`;
const BTN_QUIET = `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 pointer-coarse:min-h-11 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white ${RING}`;

const ExtraRow = ({ label, children }) => (
  <div className='grid gap-1 py-2.5 sm:grid-cols-[10rem_1fr] sm:gap-4'>
    <dt className='text-xs font-medium text-slate-600 dark:text-slate-400'>{label}</dt>
    <dd className='text-sm text-slate-800 dark:text-slate-200'>{children}</dd>
  </div>
);

export const QuickAddModal = ({
  isOpen,
  initialMode = 'issue',
  onClose,
  onBookCreated,
  onOpenDetail,
  existingBooks = []
}) => {
  const router = useRouter();
  const uid = useId();
  const ids = (name) => `${uid}-${name}`;
  const ai = useActiveAiModel();
  const hasAi = !ai.builtin;
  // Opened from the bookshelf (it passes onBookCreated): only the book modes belong here.
  const bookOnly = typeof onBookCreated === 'function';

  const [mode, setMode] = useState(initialMode || 'issue');
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [bookError, setBookError] = useState('');
  const [toast, setToast] = useState(null);

  // Lookup step
  const [studioSource, setStudioSource] = useState('title');
  const [titleQuery, setTitleQuery] = useState('');
  const [isbnQuery, setIsbnQuery] = useState('');
  const [studioShelf, setStudioShelf] = useState('technical');
  // Real, user-editable collections; BOOK_SHELVES (no "all") is just the fallback before they load.
  const [collections, setCollections] = useState(BOOK_SHELVES.filter((s) => s.id !== 'all'));
  const [studioStatus, setStudioStatus] = useState('shelved');
  const [coverImageDataUrl, setCoverImageDataUrl] = useState('');
  const [coverImageName, setCoverImageName] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [autofillMode, setAutofillMode] = useState(''); // '' | 'title-author' | 'isbn' | 'image'
  const [autofillError, setAutofillError] = useState('');
  const [lookupStartedAt, setLookupStartedAt] = useState(0);
  const [lookupTook, setLookupTook] = useState('');
  const lookupElapsed = useElapsed(lookupStartedAt);

  // Review step ('ai' | 'manual')
  const [showResultScreen, setShowResultScreen] = useState(false);
  const [reviewSource, setReviewSource] = useState('ai');
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookTotalPages, setBookTotalPages] = useState('');
  const [bookCurrentPage, setBookCurrentPage] = useState('');
  const [bookRating, setBookRating] = useState('');
  const [bookGenre, setBookGenre] = useState('');
  const [bookLanguage, setBookLanguage] = useState('English');
  const [bookKeyThemes, setBookKeyThemes] = useState('');
  const [bookDescription, setBookDescription] = useState('');
  const [bookWhyRead, setBookWhyRead] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  const [autofillExtra, setAutofillExtra] = useState(EMPTY_EXTRA);
  const [rawAiResponse, setRawAiResponse] = useState(null);
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  // Library match / overwrite
  const [existingMatch, setExistingMatch] = useState(null); // { book, strength }
  const [overwritingBook, setOverwritingBook] = useState(null);

  // Issue form
  const [issueProject, setIssueProject] = useState('PORT');
  const [issueTitle, setIssueTitle] = useState('');
  const [issueType, setIssueType] = useState('task');
  const [issuePriority, setIssuePriority] = useState('medium');
  const [issueDesc, setIssueDesc] = useState('');

  const panelRef = useRef(null);
  const jsonRef = useRef(null);
  const returnFocusRef = useRef(null);

  const resetBookFields = () => {
    setBookTitle('');
    setBookAuthor('');
    setBookTotalPages('');
    setBookCurrentPage('');
    setBookRating('');
    setBookGenre('');
    setBookLanguage('English');
    setBookKeyThemes('');
    setBookDescription('');
    setBookWhyRead('');
    setBookNotes('');
    setAutofillExtra(EMPTY_EXTRA);
    setRawAiResponse(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    fetchCollections()
      .then(setCollections)
      .catch(() => {});
  }, [isOpen]);

  // Reset when opening.
  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode || 'issue');
    setSuccessMessage('');
    setBookError('');
    setStudioSource('title');
    setTitleQuery('');
    setIsbnQuery('');
    setStudioShelf('technical');
    setStudioStatus('shelved');
    setCoverImageDataUrl('');
    setCoverImageName('');
    setAutofillMode('');
    setAutofillError('');
    setShowResultScreen(false);
    setReviewSource('ai');
    resetBookFields();
    setShowJsonModal(false);
    setCopiedJson(false);
    setExistingMatch(null);
    setOverwritingBook(null);
  }, [isOpen, initialMode]);

  // Dialog focus: remember the opener, keep the page behind inert, focus the first field, restore on close.
  useEffect(() => {
    if (!isOpen) return undefined;
    returnFocusRef.current = document.activeElement;
    const app = document.getElementById('__next');
    app?.setAttribute('inert', '');
    const frame = requestAnimationFrame(() => {
      const first =
        panelRef.current?.querySelector('[data-autofocus]') ||
        panelRef.current?.querySelector('input, select, textarea, button');
      first?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      app?.removeAttribute('inert');
      const target = returnFocusRef.current;
      if (target && document.contains(target)) target.focus?.();
    };
  }, [isOpen]);

  // Confirmation toast after saving; the modal itself closes at once.
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  const openSavedBook = (book) => {
    setToast(null);
    if (onOpenDetail) onOpenDetail(book);
    else router.push(`/admin/books/${encodeURIComponent(book.id)}`);
  };

  const toastNode =
    toast && typeof document !== 'undefined'
      ? createPortal(
          <div
            role='status'
            className='fixed bottom-4 left-1/2 z-[80] flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.35)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
          >
            <FiCheck aria-hidden='true' className='size-4 shrink-0 text-emerald-700 dark:text-emerald-400' />
            <span className='min-w-0 flex-1'>{toast.text}</span>
            {toast.book && (
              <button type='button' onClick={() => openSavedBook(toast.book)} className={BTN_QUIET}>
                Open
              </button>
            )}
            <button
              type='button'
              aria-label='Dismiss'
              onClick={() => setToast(null)}
              className={`grid size-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 ${RING}`}
            >
              <FiX aria-hidden='true' className='size-4' />
            </button>
          </div>,
          document.body
        )
      : null;

  if (!isOpen) return toastNode;

  const reviewDirty = mode === 'book' && showResultScreen;
  const requestClose = () => {
    if (reviewDirty && !window.confirm('Discard this book? The details on screen will be lost.')) return;
    onClose();
  };

  const handlePanelKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (showJsonModal) setShowJsonModal(false);
      else requestClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const scope = (showJsonModal && jsonRef.current) || panelRef.current;
    const focusable = [
      ...scope.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]'
      )
    ].filter((el) => el.offsetParent !== null || el.classList.contains('sr-only'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const focusSoon = (selector) => requestAnimationFrame(() => panelRef.current?.querySelector(selector)?.focus());

  const readCoverFile = (file) => {
    setAutofillError('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAutofillError('That file is not an image. Choose a photo of the front cover.');
      return;
    }
    if (file.size > MAX_COVER_PHOTO_BYTES) {
      setAutofillError('That photo is larger than 4 MB. Choose a smaller one or crop it.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCoverImageDataUrl(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => setAutofillError('Could not read that image file. Try another photo.');
    reader.readAsDataURL(file);
    setCoverImageName(file.name);
  };

  const openManualEntry = () => {
    const parsed = parseTitleAuthor(titleQuery);
    resetBookFields();
    setBookTitle(parsed.title);
    setBookAuthor(parsed.author);
    if (studioSource === 'isbn' && isbnQuery.trim()) setAutofillExtra({ ...EMPTY_EXTRA, isbn: isbnQuery.trim() });
    setAutofillError('');
    setExistingMatch(null);
    setReviewSource('manual');
    setShowResultScreen(true);
    focusSoon(`#${CSS.escape(ids('title'))}`);
  };

  const runLookup = async (options = {}) => {
    setAutofillError('');
    if (!options.forceRefetch) setOverwritingBook(null);

    if (!options.forceRefetch && studioSource === 'title' && !titleQuery.trim()) {
      setAutofillError('Type a title first, for example “Thinking in Systems by Donella Meadows”.');
      return;
    }
    if (!options.forceRefetch && studioSource === 'isbn' && cleanIsbn(isbnQuery).length < 10) {
      setAutofillError('An ISBN has 10 or 13 digits. Check the number on the back cover.');
      return;
    }
    if (!options.forceRefetch && studioSource === 'cover' && !coverImageDataUrl) {
      setAutofillError('Choose a cover photo first.');
      return;
    }

    const requestMode =
      options.mode || (studioSource === 'cover' ? 'image' : studioSource === 'isbn' ? 'isbn' : 'title-author');
    const parsed = parseTitleAuthor(titleQuery);

    // Library check before spending an AI call (skipped for "Add anyway" and refetches).
    if (!options.forceRefetch && !options.skipDuplicateCheck && requestMode !== 'image') {
      const match = findBookInList(existingBooks, {
        title: requestMode === 'title-author' ? parsed.title : '',
        author: requestMode === 'title-author' ? parsed.author : '',
        isbn: requestMode === 'isbn' ? isbnQuery : ''
      });
      if (match) {
        setExistingMatch(match);
        return;
      }
    }

    setExistingMatch(null);
    if (!hasAi) {
      setAutofillError('Lookup needs an AI provider. Choose one in Settings, or enter the details yourself.');
      return;
    }
    setAutofillMode(requestMode);
    const t0 = Date.now();
    setLookupStartedAt(t0);
    setLookupTook('');
    const took = () => formatDuration(Date.now() - t0);
    try {
      const creds = getActiveProviderCreds(loadAiConfig());
      const payload = {
        mode: requestMode,
        provider: creds.provider,
        apiKey: creds.apiKey,
        baseUrl: creds.baseUrl,
        model: creds.model,
        connOpts: aiConnOpts(creds),
        googleBooksApiKey: loadBookSettings().googleBooksApiKey,
        forceRefetch: Boolean(options.forceRefetch)
      };
      if (requestMode === 'isbn') payload.isbn = options.isbn || isbnQuery.trim();
      else if (requestMode === 'title-author') {
        payload.title = options.title || parsed.title;
        const author = options.title ? options.author : parsed.author;
        if (author) payload.author = author;
      } else payload.imageDataUrl = coverImageDataUrl;

      const response = await fetch('/api/admin/books/ai-autofill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        setAutofillError(
          `${data.message || 'The lookup failed.'} (after ${took()}) Try again, or enter the details yourself.`
        );
        return;
      }
      if (!options.forceRefetch && !options.skipDuplicateCheck && data.alreadyExists && data.existingBook) {
        setExistingMatch({ book: data.existingBook, strength: 'title' });
        return;
      }

      const b = data.book || data;
      setLookupTook(took());
      resetBookFields();
      setRawAiResponse(b);
      if (b.shelf && collections.some((s) => s.id === b.shelf)) setStudioShelf(b.shelf);
      setBookTitle(b.title || parsed.title || '');
      setBookAuthor(b.author || parsed.author || '');
      if (b.genre) setBookGenre(b.genre);
      if (b.language) setBookLanguage(b.language);
      if (b.totalPages || b.pages) setBookTotalPages(String(b.totalPages || b.pages));
      if (b.description) setBookDescription(b.description);
      if (b.whyRead) setBookWhyRead(b.whyRead);
      if (Array.isArray(b.keyThemes) && b.keyThemes.length) setBookKeyThemes(b.keyThemes.join(', '));
      setAutofillExtra({
        isbn: b.isbn13 || b.isbn || '',
        publisher: b.publisher || '',
        publishedYear: b.publishedYear || null,
        coverUrl: b.coverUrl || '',
        whyRead: b.whyRead || '',
        // The public average stays information; your own rating is yours to set.
        publicRating: typeof b.rating === 'number' && b.rating > 0 ? b.rating : null,
        targetAudience: Array.isArray(b.targetAudience) ? b.targetAudience.filter(Boolean) : [],
        similarBooks: Array.isArray(b.similarBooks) ? b.similarBooks.filter(Boolean) : [],
        notableQuotes: Array.isArray(b.notableQuotes) ? b.notableQuotes.filter(Boolean) : [],
        legacy: b.legacy || ''
      });
      setReviewSource('ai');
      setShowResultScreen(true);
      focusSoon(`#${CSS.escape(ids('title'))}`);
    } catch {
      setAutofillError(
        'Could not reach the server. Check your connection and try again, or enter the details yourself.'
      );
    } finally {
      setAutofillMode('');
      setLookupStartedAt(0);
    }
  };

  const handleRefetchAndOverwrite = async () => {
    if (!existingMatch) return;
    const target = existingMatch.book;
    setOverwritingBook(target);
    setExistingMatch(null);
    const isbn = target.isbn || target.isbn13;
    if (isbn) await runLookup({ mode: 'isbn', forceRefetch: true, isbn });
    else await runLookup({ mode: 'title-author', forceRefetch: true, title: target.title, author: target.author });
  };

  const handleSaveReviewedBook = async (e) => {
    e?.preventDefault();
    const finalTitle = bookTitle.trim();
    if (!finalTitle) {
      setBookError('Add a title before saving.');
      focusSoon(`#${CSS.escape(ids('title'))}`);
      return;
    }
    setLoading(true);
    setBookError('');
    try {
      const themes = bookKeyThemes
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const totalPages = Number(bookTotalPages) > 0 ? Math.round(Number(bookTotalPages)) : undefined;
      const currentPage =
        studioStatus === 'reading' && Number(bookCurrentPage) > 0
          ? Math.min(totalPages || Infinity, Math.round(Number(bookCurrentPage)))
          : 0;
      const bookPayload = {
        title: finalTitle,
        author: bookAuthor.trim() || 'Unknown author',
        shelf: studioShelf,
        status: studioStatus,
        totalPages,
        pages: totalPages,
        currentPage,
        rating: Number(bookRating) || undefined,
        genre: bookGenre.trim() || 'General',
        language: bookLanguage.trim() || 'English',
        coverUrl: autofillExtra.coverUrl || null,
        keyThemes: themes,
        targetAudience: autofillExtra.targetAudience,
        similarBooks: autofillExtra.similarBooks,
        notableQuotes: autofillExtra.notableQuotes,
        description: bookDescription.trim(),
        whyRead: bookWhyRead.trim(),
        notes: bookNotes,
        isbn: autofillExtra.isbn || undefined,
        publisher: autofillExtra.publisher || undefined,
        publishedYear: autofillExtra.publishedYear || undefined,
        legacy: autofillExtra.legacy || undefined
      };
      const shelfLabel = collections.find((s) => s.id === studioShelf)?.label || studioShelf;
      const saved = overwritingBook
        ? await updatePersistedBook(overwritingBook.id, bookPayload)
        : await createPersistedBook(bookPayload);
      onBookCreated?.(saved);
      setToast({
        text: overwritingBook ? `Updated “${saved.title}”.` : `Added “${saved.title}” to ${shelfLabel}.`,
        book: saved
      });
      onClose();
    } catch (err) {
      setBookError(`${err.message || 'Could not save this book.'} Your details are still here; try again.`);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateIssue = async (e) => {
    e.preventDefault();
    if (!issueTitle.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/issueboard/issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectKey: issueProject,
          title: issueTitle.trim(),
          issueType,
          priority: issuePriority,
          description: issueDesc.trim()
        })
      });
      const data = await res.json();
      if (data.ok && data.issue) {
        setSuccessMessage(`Ticket ${data.issue.key} created!`);
        setTimeout(() => {
          onClose();
          router.push(`/admin/issues?project=${issueProject}`);
        }, 700);
      } else {
        alert(data.error?.message || 'Failed to create issue');
      }
    } catch (err) {
      console.error(err);
      alert('Network error creating issue');
    } finally {
      setLoading(false);
    }
  };

  const modeTabs = [
    { id: 'book', label: 'Single book' },
    { id: 'batch', label: 'Batch import' },
    ...(bookOnly ? [] : [{ id: 'issue', label: 'New issue' }])
  ];
  const heading = mode === 'batch' ? 'Import books' : mode === 'issue' ? 'New issue' : 'Add book';
  const parsedQuery = parseTitleAuthor(titleQuery);
  const lookupBusy = Boolean(autofillMode);
  const panelWidth =
    mode === 'batch' ? 'sm:max-w-5xl' : mode === 'book' && showResultScreen ? 'sm:max-w-3xl' : 'sm:max-w-xl';
  const extrasToShow = [
    autofillExtra.publicRating && [
      'Average rating',
      `${autofillExtra.publicRating.toFixed(1)} out of 5 (not your rating)`
    ],
    autofillExtra.targetAudience.length && ['Who it’s for', autofillExtra.targetAudience.join(', ')],
    autofillExtra.notableQuotes.length && ['Quote', `“${autofillExtra.notableQuotes[0]}”`],
    autofillExtra.similarBooks.length && ['Similar books', autofillExtra.similarBooks.join(' · ')],
    autofillExtra.legacy && ['Influence', autofillExtra.legacy]
  ].filter(Boolean);
  const coverSrc = autofillExtra.coverUrl;

  // ─── book: lookup step ─────────────────────────────────────────────────────
  const lookupStep = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        runLookup();
      }}
      className='space-y-4'
      noValidate
    >
      {!hasAi && (
        <p className='flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100'>
          <FiAlertTriangle aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
          <span>
            Lookup needs an AI provider, and none is set. Choose one in Settings (the gear at the bottom of the left
            rail), or enter the details yourself.
          </span>
        </p>
      )}

      <fieldset>
        <legend className={LABEL}>Look up by</legend>
        <div role='radiogroup' aria-label='Look up by' className='grid grid-cols-3 gap-2'>
          {SOURCES.map((s) => {
            const Icon = s.icon;
            const active = studioSource === s.id;
            return (
              <button
                key={s.id}
                type='button'
                role='radio'
                aria-checked={active}
                onClick={() => {
                  setStudioSource(s.id);
                  setAutofillError('');
                  setExistingMatch(null);
                }}
                className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${RING} ${
                  active
                    ? 'border-amber-600 bg-amber-50 text-amber-950 dark:border-amber-500/70 dark:bg-amber-500/10 dark:text-amber-100'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500'
                }`}
              >
                <span className='flex items-center gap-1.5 text-sm font-medium'>
                  <Icon aria-hidden='true' className='size-4' /> {s.label}
                  {active && <FiCheck aria-hidden='true' className='size-3.5' />}
                </span>
                <span className='mt-0.5 hidden text-xs text-slate-600 sm:block dark:text-slate-400'>{s.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {studioSource === 'title' && (
        <div>
          <label htmlFor={ids('q-title')} className={LABEL}>
            Title
          </label>
          <input
            id={ids('q-title')}
            data-autofocus
            type='text'
            value={titleQuery}
            onChange={(e) => setTitleQuery(e.target.value)}
            placeholder='Thinking in Systems by Donella Meadows'
            autoComplete='off'
            enterKeyHint='search'
            className={FIELD}
            aria-describedby={ids('q-title-hint')}
          />
          <p id={ids('q-title-hint')} className={HINT}>
            Add “by” and the author to find the right book faster.
          </p>
        </div>
      )}

      {studioSource === 'isbn' && (
        <div>
          <label htmlFor={ids('q-isbn')} className={LABEL}>
            ISBN
          </label>
          <input
            id={ids('q-isbn')}
            data-autofocus
            type='text'
            inputMode='numeric'
            value={isbnQuery}
            onChange={(e) => setIsbnQuery(e.target.value)}
            placeholder='978-0-262-04396-9'
            autoComplete='off'
            enterKeyHint='search'
            className={`${FIELD} tabular-nums`}
            aria-describedby={ids('q-isbn-hint')}
          />
          <p id={ids('q-isbn-hint')} className={HINT}>
            10 or 13 digits, usually above the barcode. Dashes are fine.
          </p>
        </div>
      )}

      {studioSource === 'cover' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            readCoverFile(e.dataTransfer.files?.[0]);
          }}
          className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors ${
            dragOver
              ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10'
              : 'border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/60'
          }`}
        >
          <FiUploadCloud aria-hidden='true' className='size-6 text-slate-500 dark:text-slate-400' />
          <p className='text-sm font-medium text-slate-800 dark:text-slate-200'>Photo of the front cover</p>
          <p className='max-w-sm text-xs text-slate-600 dark:text-slate-400'>
            Drop it here or choose a file. The photo is only used to read the title; it isn’t saved as the cover.
          </p>
          <label
            className={`${BTN_SECONDARY} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-amber-600`}
          >
            <FiCamera aria-hidden='true' className='size-4' />
            {coverImageName ? 'Choose another photo' : 'Choose photo'}
            <input
              data-autofocus
              type='file'
              accept='image/*'
              capture='environment'
              onChange={(e) => {
                readCoverFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              className='sr-only'
            />
          </label>
          {coverImageName && (
            <p className='flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300'>
              <FiCheck aria-hidden='true' className='size-3.5 text-emerald-700 dark:text-emerald-400' />{' '}
              {coverImageName}
            </p>
          )}
        </div>
      )}

      {studioSource === 'title' && parsedQuery.title && !existingMatch && (
        <p className='text-xs text-slate-600 dark:text-slate-400'>
          Looking for <span className='font-medium text-slate-900 dark:text-white'>{parsedQuery.title}</span>
          {parsedQuery.author ? (
            <>
              {' '}
              by <span className='font-medium text-slate-900 dark:text-white'>{parsedQuery.author}</span>
            </>
          ) : (
            ', any author'
          )}
          .
        </p>
      )}

      <div role='status' aria-live='polite' className='text-sm text-slate-700 dark:text-slate-300'>
        {lookupBusy && (
          <span className='flex items-center gap-2'>
            <FiRotateCw aria-hidden='true' className='size-4 animate-spin motion-reduce:animate-none' />
            {autofillMode === 'image' ? 'Reading the cover photo…' : 'Looking up the book and its cover…'}
            <span className='tabular-nums text-slate-500 dark:text-slate-400'>{lookupElapsed}</span>
          </span>
        )}
      </div>

      {autofillError && (
        <div
          role='alert'
          className='flex flex-col gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100'
        >
          <span>{autofillError}</span>
          <button type='button' onClick={openManualEntry} className={`${BTN_SECONDARY} shrink-0`}>
            Enter manually
          </button>
        </div>
      )}

      {existingMatch && (
        <section
          aria-labelledby={ids('match')}
          className='rounded-lg border border-slate-300 bg-slate-50 p-4 dark:border-slate-600 dark:bg-slate-900/60'
        >
          <h3 id={ids('match')} className='text-sm font-semibold text-slate-900 dark:text-white'>
            {MATCH_COPY[existingMatch.strength]}
          </h3>
          <div className='mt-3 flex items-center gap-3'>
            <div className='grid h-20 w-14 shrink-0 place-items-center overflow-hidden rounded border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800'>
              {getBookCoverSrc(existingMatch.book) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={getBookCoverSrc(existingMatch.book)} alt='' className='size-full object-cover' />
              ) : (
                <FiBookOpen aria-hidden='true' className='size-5 text-slate-500' />
              )}
            </div>
            <div className='min-w-0 text-sm'>
              <p className='font-medium text-slate-900 dark:text-white'>{existingMatch.book.title}</p>
              <p className='text-slate-700 dark:text-slate-300'>
                {existingMatch.book.author}
                {existingMatch.book.publishedYear ? ` · ${existingMatch.book.publishedYear}` : ''}
              </p>
              <p className='mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-600 dark:text-slate-400 [&>*+*]:before:mr-1.5 [&>*+*]:before:content-["·"]'>
                <span>
                  {collections.find((s) => s.id === existingMatch.book.shelf)?.label || existingMatch.book.shelf}
                </span>
                <span>
                  {READING_STATUS_OPTIONS.find((s) => s.id === existingMatch.book.status)?.label ||
                    existingMatch.book.status}
                </span>
                {Number(existingMatch.book.rating) > 0 && (
                  <span className='inline-flex items-center gap-0.5'>
                    <FiStar aria-hidden='true' className='size-3' /> {existingMatch.book.rating}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className='mt-4 flex flex-wrap items-center gap-2'>
            <button
              type='button'
              onClick={() => {
                const target = existingMatch.book;
                onClose();
                openSavedBook(target);
              }}
              className={BTN_PRIMARY}
            >
              <FiExternalLink aria-hidden='true' className='size-4' /> Open book
            </button>
            {existingMatch.strength !== 'isbn' && (
              <button type='button' onClick={() => runLookup({ skipDuplicateCheck: true })} className={BTN_SECONDARY}>
                Add anyway
              </button>
            )}
            <button type='button' onClick={handleRefetchAndOverwrite} disabled={lookupBusy} className={BTN_SECONDARY}>
              <FiRotateCw aria-hidden='true' className='size-4' /> Look up again and replace details
            </button>
            <button
              type='button'
              onClick={() => {
                setExistingMatch(null);
                focusSoon('[data-autofocus]');
              }}
              className={BTN_QUIET}
            >
              Search another
            </button>
          </div>
        </section>
      )}

      {!existingMatch && (
        <div className='flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between'>
          <button type='button' onClick={openManualEntry} className={BTN_QUIET}>
            <FiEdit3 aria-hidden='true' className='size-4' /> Enter details manually
          </button>
          <button type='submit' disabled={lookupBusy} className={BTN_PRIMARY}>
            <FiSearch aria-hidden='true' className='size-4' /> {lookupBusy ? 'Looking up…' : 'Look up book'}
          </button>
        </div>
      )}
      {hasAi && !existingMatch && (
        <p className='text-xs text-slate-600 dark:text-slate-400'>
          Uses {ai.name}
          {ai.shortModel ? ` · ${ai.shortModel}` : ''}. You’ll check every detail before it’s saved.
        </p>
      )}
    </form>
  );

  // ─── book: review step ─────────────────────────────────────────────────────
  const reviewStep = (
    <form id={ids('review')} onSubmit={handleSaveReviewedBook} className='space-y-5' noValidate>
      {overwritingBook && (
        <div className='flex flex-col gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-600/60 dark:bg-amber-950/40 dark:text-amber-100'>
          <span className='flex items-start gap-2'>
            <FiAlertTriangle aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
            Saving replaces the details of “{overwritingBook.title}”. Your progress, shelf and notes there are kept.
          </span>
          <button type='button' onClick={() => setOverwritingBook(null)} className={`${BTN_QUIET} shrink-0`}>
            Save as a new book instead
          </button>
        </div>
      )}

      <div className='flex items-start gap-4'>
        <div className='grid h-28 w-20 shrink-0 place-items-center overflow-hidden rounded-md border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800'>
          {coverSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverSrc} alt='' className='size-full object-cover' />
          ) : (
            <FiBookOpen aria-hidden='true' className='size-6 text-slate-500' />
          )}
        </div>
        <div className='min-w-0 text-sm'>
          <p className='text-base font-semibold text-slate-950 text-balance dark:text-white'>
            {bookTitle.trim() || 'Untitled book'}
          </p>
          <p className='text-slate-700 dark:text-slate-300'>
            {[bookAuthor.trim() || 'Author unknown', autofillExtra.publisher, autofillExtra.publishedYear]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {autofillExtra.isbn && (
            <p className='text-xs tabular-nums text-slate-600 dark:text-slate-400'>ISBN {autofillExtra.isbn}</p>
          )}
          <p className='mt-2 text-xs text-slate-600 dark:text-slate-400'>
            {reviewSource === 'manual'
              ? 'Only the title is required. Everything else can be added later.'
              : `Filled in by the lookup${lookupTook ? ` in ${lookupTook}` : ''}${coverSrc ? ', cover from Google Books' : ''}. Check the details before saving.`}
          </p>
        </div>
      </div>

      {bookError && (
        <p
          role='alert'
          className='rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100'
        >
          {bookError}
        </p>
      )}

      <div className='grid gap-4 sm:grid-cols-2'>
        <div className='sm:col-span-2'>
          <label htmlFor={ids('title')} className={LABEL}>
            Title (required)
          </label>
          <input
            id={ids('title')}
            type='text'
            required
            value={bookTitle}
            onChange={(e) => setBookTitle(e.target.value)}
            className={FIELD}
          />
        </div>
        <div className='sm:col-span-2'>
          <label htmlFor={ids('author')} className={LABEL}>
            Author
          </label>
          <input
            id={ids('author')}
            type='text'
            value={bookAuthor}
            onChange={(e) => setBookAuthor(e.target.value)}
            className={FIELD}
            aria-describedby={ids('author-hint')}
          />
          <p id={ids('author-hint')} className={HINT}>
            Leave empty if you don’t know; it’s saved as “Unknown author”.
          </p>
        </div>
        <div>
          <label htmlFor={ids('shelf')} className={LABEL}>
            Shelf
          </label>
          <select
            id={ids('shelf')}
            value={studioShelf}
            onChange={(e) => setStudioShelf(e.target.value)}
            className={FIELD}
          >
            {collections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={ids('status')} className={LABEL}>
            Reading state
          </label>
          <select
            id={ids('status')}
            value={studioStatus}
            onChange={(e) => setStudioStatus(e.target.value)}
            className={FIELD}
          >
            {READING_STATUS_OPTIONS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={ids('pages')} className={LABEL}>
            Pages
          </label>
          <input
            id={ids('pages')}
            type='number'
            inputMode='numeric'
            min='1'
            value={bookTotalPages}
            onChange={(e) => setBookTotalPages(e.target.value)}
            className={`${FIELD} tabular-nums`}
          />
        </div>
        {studioStatus === 'reading' ? (
          <div>
            <label htmlFor={ids('current')} className={LABEL}>
              Current page
            </label>
            <input
              id={ids('current')}
              type='number'
              inputMode='numeric'
              min='0'
              max={bookTotalPages || undefined}
              value={bookCurrentPage}
              onChange={(e) => setBookCurrentPage(e.target.value)}
              className={`${FIELD} tabular-nums`}
            />
          </div>
        ) : (
          <div>
            <label htmlFor={ids('rating')} className={LABEL}>
              Your rating
            </label>
            <select
              id={ids('rating')}
              value={bookRating}
              onChange={(e) => setBookRating(e.target.value)}
              className={FIELD}
            >
              <option value=''>No rating yet</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} of 5
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor={ids('genre')} className={LABEL}>
            Genre
          </label>
          <input
            id={ids('genre')}
            type='text'
            value={bookGenre}
            onChange={(e) => setBookGenre(e.target.value)}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor={ids('lang')} className={LABEL}>
            Language
          </label>
          <input
            id={ids('lang')}
            type='text'
            value={bookLanguage}
            onChange={(e) => setBookLanguage(e.target.value)}
            className={FIELD}
          />
        </div>
        <div className='sm:col-span-2'>
          <label htmlFor={ids('desc')} className={LABEL}>
            Description
          </label>
          <textarea
            id={ids('desc')}
            rows={3}
            value={bookDescription}
            onChange={(e) => setBookDescription(e.target.value)}
            className={FIELD}
          />
        </div>
        <div className='sm:col-span-2'>
          <label htmlFor={ids('why')} className={LABEL}>
            Why read it
          </label>
          <textarea
            id={ids('why')}
            rows={3}
            value={bookWhyRead}
            onChange={(e) => setBookWhyRead(e.target.value)}
            className={FIELD}
          />
          {bookWhyRead.trim() && reviewSource === 'ai' && (
            <details className='mt-1.5 text-xs text-slate-600 dark:text-slate-400'>
              <summary className={`cursor-pointer rounded ${RING}`}>Preview formatted</summary>
              <div className='mt-2'>
                <WhyReadContent text={bookWhyRead} />
              </div>
            </details>
          )}
        </div>
        <div className='sm:col-span-2'>
          <label htmlFor={ids('themes')} className={LABEL}>
            Key themes
          </label>
          <input
            id={ids('themes')}
            type='text'
            value={bookKeyThemes}
            onChange={(e) => setBookKeyThemes(e.target.value)}
            className={FIELD}
            aria-describedby={ids('themes-hint')}
          />
          <p id={ids('themes-hint')} className={HINT}>
            Separate with commas.
          </p>
        </div>
        <div className='sm:col-span-2'>
          <label htmlFor={ids('notes')} className={LABEL}>
            Your notes
          </label>
          <textarea
            id={ids('notes')}
            rows={2}
            value={bookNotes}
            onChange={(e) => setBookNotes(e.target.value)}
            placeholder='Why you picked it up, what you want from it'
            className={FIELD}
          />
        </div>
      </div>

      {extrasToShow.length > 0 && (
        <section aria-labelledby={ids('extras')}>
          <h3 id={ids('extras')} className='text-sm font-semibold text-slate-900 dark:text-white'>
            Also found by the lookup
          </h3>
          <p className='text-xs text-slate-600 dark:text-slate-400'>
            Saved with the book; edit them later on its page.
          </p>
          <dl className='mt-1 divide-y divide-slate-200 dark:divide-slate-700'>
            {extrasToShow.map(([label, value]) => (
              <ExtraRow key={label} label={label}>
                {value}
              </ExtraRow>
            ))}
          </dl>
        </section>
      )}
    </form>
  );

  const reviewFooter = (
    <div className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 dark:border-slate-700 dark:bg-slate-900'>
      <div className='flex items-center gap-1'>
        <button
          type='button'
          onClick={() => {
            setShowResultScreen(false);
            setOverwritingBook(null);
            setBookError('');
            focusSoon('[data-autofocus]');
          }}
          className={BTN_QUIET}
        >
          <FiArrowLeft aria-hidden='true' className='size-4' /> Back to search
        </button>
        {rawAiResponse && (
          <button
            type='button'
            onClick={() => setShowJsonModal(true)}
            className={`${BTN_QUIET.replace('inline-flex ', '')} hidden sm:inline-flex`}
          >
            <FiCode aria-hidden='true' className='size-4' /> Raw response
          </button>
        )}
      </div>
      <div className='flex items-center gap-2'>
        <button type='button' onClick={requestClose} className={BTN_QUIET}>
          Cancel
        </button>
        <button type='submit' form={ids('review')} disabled={loading} className={BTN_PRIMARY}>
          {loading ? (
            <>
              <FiRotateCw aria-hidden='true' className='size-4 animate-spin motion-reduce:animate-none' /> Saving…
            </>
          ) : (
            <>
              <FiCheck aria-hidden='true' className='size-4' /> {overwritingBook ? 'Save changes' : 'Add book'}
            </>
          )}
        </button>
      </div>
    </div>
  );

  const modal = (
    <div
      className='fixed inset-0 z-[70] flex items-stretch justify-center bg-slate-950/60 sm:items-center sm:p-6'
      onPointerDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        ref={panelRef}
        role='dialog'
        aria-modal='true'
        aria-labelledby={ids('heading')}
        onKeyDown={handlePanelKeyDown}
        className={`relative flex h-dvh w-full flex-col overflow-hidden bg-white font-sans text-slate-900 sm:h-auto sm:max-h-[min(90vh,56rem)] sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-[0_24px_48px_-12px_rgba(15,23,42,0.4)] dark:bg-slate-900 dark:text-slate-100 sm:dark:border-slate-700 ${panelWidth}`}
      >
        <header className='shrink-0 border-b border-slate-200 px-4 pt-3 sm:px-6 sm:pt-4 dark:border-slate-700'>
          <div className='flex items-center justify-between gap-3'>
            <h2 id={ids('heading')} className='text-lg font-semibold text-slate-950 dark:text-white'>
              {heading}
            </h2>
            <button
              type='button'
              onClick={requestClose}
              aria-label='Close'
              className={`grid size-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-950 pointer-coarse:size-11 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white ${RING}`}
            >
              <FiX aria-hidden='true' className='size-5' />
            </button>
          </div>
          <nav aria-label='What to add' className='-mx-1 mt-1 flex gap-1 overflow-x-auto pb-2'>
            {modeTabs.map((t) => (
              <button
                key={t.id}
                type='button'
                aria-pressed={mode === t.id}
                onClick={() => {
                  if (mode === t.id) return;
                  if (reviewDirty && !window.confirm('Discard this book? The details on screen will be lost.')) return;
                  setMode(t.id);
                  setShowResultScreen(false);
                }}
                className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors pointer-coarse:min-h-11 ${RING} ${
                  mode === t.id
                    ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
            {!bookOnly && (
              <button
                type='button'
                onClick={() => {
                  onClose();
                  router.push('/admin/articles/new');
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-slate-600 hover:bg-slate-50 hover:text-slate-950 pointer-coarse:min-h-11 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white ${RING}`}
              >
                New article <FiArrowRight aria-hidden='true' className='size-3.5' />
              </button>
            )}
          </nav>
        </header>

        <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5'>
          {successMessage && (
            <p
              role='status'
              className='mb-4 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200'
            >
              <FiCheck aria-hidden='true' className='size-4 shrink-0' /> {successMessage}
            </p>
          )}

          {mode === 'issue' && (
            <form onSubmit={handleCreateIssue} className='space-y-4'>
              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label htmlFor={ids('i-project')} className={LABEL}>
                    Project
                  </label>
                  <select
                    id={ids('i-project')}
                    value={issueProject}
                    onChange={(e) => setIssueProject(e.target.value)}
                    className={FIELD}
                  >
                    <option value='PORT'>Portfolio (PORT)</option>
                    <option value='LEM'>Lemony Lingora (LEM)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={ids('i-type')} className={LABEL}>
                    Issue type
                  </label>
                  <select
                    id={ids('i-type')}
                    value={issueType}
                    onChange={(e) => setIssueType(e.target.value)}
                    className={FIELD}
                  >
                    <option value='task'>Task</option>
                    <option value='bug'>Bug</option>
                    <option value='story'>Story</option>
                    <option value='epic'>Epic</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor={ids('i-title')} className={LABEL}>
                  Title (required)
                </label>
                <input
                  id={ids('i-title')}
                  data-autofocus
                  required
                  type='text'
                  value={issueTitle}
                  onChange={(e) => setIssueTitle(e.target.value)}
                  placeholder='Add offline audio cache'
                  className={FIELD}
                />
              </div>
              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label htmlFor={ids('i-priority')} className={LABEL}>
                    Priority
                  </label>
                  <select
                    id={ids('i-priority')}
                    value={issuePriority}
                    onChange={(e) => setIssuePriority(e.target.value)}
                    className={FIELD}
                  >
                    <option value='highest'>Highest</option>
                    <option value='high'>High</option>
                    <option value='medium'>Medium</option>
                    <option value='low'>Low</option>
                    <option value='lowest'>Lowest</option>
                  </select>
                </div>
              </div>
              <div>
                <span className={LABEL}>Description</span>
                <MarkdownEditor
                  value={issueDesc}
                  onChange={(val) => setIssueDesc(val)}
                  placeholder='Optional context or acceptance criteria…'
                  minHeight='min-h-28'
                  ariaLabel='Issue description'
                />
              </div>
              <div className='flex justify-end gap-2 pt-2'>
                <button type='button' onClick={onClose} className={BTN_QUIET}>
                  Cancel
                </button>
                <button
                  type='submit'
                  disabled={loading}
                  className={`inline-flex min-h-10 items-center rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-800 disabled:opacity-60 ${RING}`}
                >
                  {loading ? 'Creating…' : 'Create issue'}
                </button>
              </div>
            </form>
          )}

          {mode === 'batch' && (
            <div className='space-y-4'>
              <p className='text-sm text-slate-700 dark:text-slate-300'>
                Paste titles and authors or ISBNs, or load a CSV. Each book is looked up in turn; check and approve them
                before they go on your shelves.
              </p>
              <BatchImportStudio
                onBookCreated={onBookCreated}
                onClose={onClose}
                existingBooks={existingBooks}
                collections={collections}
              />
            </div>
          )}

          {mode === 'book' && (showResultScreen ? reviewStep : lookupStep)}
        </div>

        {mode === 'book' && showResultScreen && reviewFooter}

        {showJsonModal && rawAiResponse && (
          <div className='absolute inset-0 z-10 flex items-center justify-center bg-slate-950/50 p-4'>
            <div
              ref={jsonRef}
              role='dialog'
              aria-modal='true'
              aria-labelledby={ids('json')}
              className='flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900'
            >
              <div className='flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700'>
                <h3 id={ids('json')} className='text-sm font-semibold text-slate-950 dark:text-white'>
                  Raw lookup response
                  <span className='ml-2 font-normal text-slate-600 dark:text-slate-400'>
                    {Object.keys(rawAiResponse || {}).length} fields
                  </span>
                </h3>
                <div className='flex items-center gap-1'>
                  <button
                    type='button'
                    onClick={() => {
                      navigator.clipboard.writeText(JSON.stringify(rawAiResponse, null, 2));
                      setCopiedJson(true);
                      setTimeout(() => setCopiedJson(false), 2000);
                    }}
                    className={BTN_QUIET}
                  >
                    {copiedJson ? (
                      <FiCheck aria-hidden='true' className='size-4' />
                    ) : (
                      <FiCopy aria-hidden='true' className='size-4' />
                    )}
                    {copiedJson ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type='button'
                    autoFocus
                    onClick={() => setShowJsonModal(false)}
                    aria-label='Close raw response'
                    className={`grid size-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${RING}`}
                  >
                    <FiX aria-hidden='true' className='size-4' />
                  </button>
                </div>
              </div>
              <pre
                className='overflow-auto bg-slate-50 p-4 font-mono text-xs leading-relaxed whitespace-pre text-slate-800 dark:bg-slate-950 dark:text-slate-200'
                dangerouslySetInnerHTML={{ __html: renderHighlightedJson(rawAiResponse) }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {createPortal(modal, document.body)}
      {toastNode}
    </>
  );
};

export default QuickAddModal;
