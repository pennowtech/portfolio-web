import React, { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import AdminLayout from '@components/admin/AdminLayout';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { getServerSession } from 'next-auth/next';
import {
  FiArrowLeft,
  FiBookOpen,
  FiStar,
  FiCheck,
  FiClock,
  FiEdit2,
  FiTrash2,
  FiCopy,
  FiGlobe,
  FiUsers,
  FiTag,
  FiAward,
  FiLayers,
  FiTrendingUp,
  FiCheckCircle,
  FiSave,
  FiX,
  FiPlus,
  FiCloud,
  FiUploadCloud,
  FiHardDrive
} from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { getBookCoverSrc, BOOK_SHELVES } from '@utils/books/bookService';
import { deletePersistedBook, fetchBook, updatePersistedBook } from '@utils/books/bookApi';
import { BookAiProvider } from '@components/admin/books/ai/BookAiContext';
import { openPanelForBook, BOOK_AI_CHANGED_EVENT } from '@components/admin/books/ai/chatStore';
import WhyReadContent from '@components/admin/books/WhyReadContent';
import { isPickedPath, pickedDeviceLabel, uploadBookFileToCloud } from '@utils/books/cloudUploadClient';
import { DEFAULT_RENAME_PATTERN, applyRenamePattern } from '@utils/books/library/scannerModel';
import { fetchCollections } from '@utils/books/collectionsApi';
import StudyBookReader from '@components/admin/books/study/StudyBookReader';
import { BookToastRegion, leaveBookFlash, useBookToast } from '@components/admin/books/BookToast';
import CoverGenerator from '@components/admin/books/CoverGenerator';
import RefreshDetailsButton from '@components/admin/books/RefreshDetailsButton';

// ─── Inline editable text component ────────────────────────────────────────
const InlineText = ({
  value,
  onSave,
  className = '',
  placeholder = 'Click to edit...',
  multiline = false,
  inputClassName = '',
  renderValue = null
}) => {
  const [editing, setEditing] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [draft, setDraft] = useState(value || '');
  const ref = useRef(null);

  useEffect(() => {
    setDraft(value || '');
  }, [value]);

  const commit = useCallback(async () => {
    setEditing(false);
    if (draft.trim() !== (value || '').trim()) {
      await onSave(draft.trim());
    }
  }, [draft, value, onSave]);

  const handleKeyDown = (e) => {
    if (!multiline && e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
    if (multiline && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      commit();
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      setDraft(value || '');
      setEditing(false);
    }
  };

  if (editing) {
    const shared = {
      ref,
      autoFocus: true,
      value: draft,
      'aria-label': placeholder,
      onChange: (e) => setDraft(e.target.value),
      onBlur: commit,
      onKeyDown: handleKeyDown,
      className: `bg-white text-slate-900 dark:bg-neutral-950 dark:text-neutral-100 border border-amber-500 rounded-lg px-2.5 py-1 font-inherit leading-inherit focus:outline-none w-full resize-none ring-1 ring-amber-500/30 ${inputClassName}`
    };
    return multiline ? (
      <textarea {...shared} rows={Math.max(3, (draft.match(/\n/g) || []).length + 2)} />
    ) : (
      <input type='text' {...shared} />
    );
  }

  return (
    <span
      role='button'
      tabIndex={0}
      title='Click to edit'
      onClick={() => {
        setDraft(value || '');
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setDraft(value || '');
          setEditing(true);
        }
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className={`relative inline-flex items-start gap-1 rounded-sm pb-[1px] cursor-text border-b-[1.5px] border-dashed transition-colors ${
        hovered ? 'border-amber-500 bg-amber-500/10' : 'border-transparent'
      } ${className}`}
    >
      <span className={!value ? 'italic text-slate-500 dark:text-neutral-400' : 'flex-1 min-w-0'}>
        {value ? (renderValue ? renderValue(value) : value) : placeholder}
      </span>
      <FiEdit2
        aria-hidden='true'
        className={`ml-1 mt-1 size-3 shrink-0 text-amber-500 transition-opacity ${
          hovered ? 'opacity-100' : 'opacity-0 sm:opacity-0'
        }`}
      />
    </span>
  );
};

// ─── Inline editable tag list ────────────────────────────────────────────────
const InlineTagList = ({ tags, onSave, placeholder = 'Add item...' }) => {
  const [editingIdx, setEditingIdx] = useState(null);
  const [draftTag, setDraftTag] = useState('');
  const [addingNew, setAddingNew] = useState(false);
  const [newTagDraft, setNewTagDraft] = useState('');

  const commitEdit = async (idx) => {
    if (draftTag.trim() === '') {
      const next = tags.filter((_, i) => i !== idx);
      await onSave(next);
    } else if (draftTag.trim() !== tags[idx]) {
      const next = tags.map((t, i) => (i === idx ? draftTag.trim() : t));
      await onSave(next);
    }
    setEditingIdx(null);
  };

  const commitNew = async () => {
    if (newTagDraft.trim()) {
      await onSave([...tags, newTagDraft.trim()]);
    }
    setAddingNew(false);
    setNewTagDraft('');
  };

  const removeTag = async (idx) => {
    await onSave(tags.filter((_, i) => i !== idx));
  };

  return (
    <div className='flex flex-wrap gap-2 items-center'>
      {tags.map((tag, i) =>
        editingIdx === i ? (
          <input
            key={`${i}-${tag}`}
            autoFocus
            aria-label={`Edit tag ${tag}`}
            value={draftTag}
            onChange={(e) => setDraftTag(e.target.value)}
            onBlur={() => commitEdit(i)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEdit(i);
              }
              if (e.key === 'Escape') {
                setEditingIdx(null);
              }
            }}
            className='rounded-xl bg-amber-50 border border-amber-500 px-3 py-1.5 text-xs font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 focus:outline-none w-36'
          />
        ) : (
          <div key={`${i}-${tag}`} className='group inline-flex items-center gap-1'>
            <button
              type='button'
              onClick={() => {
                setDraftTag(tag);
                setEditingIdx(i);
              }}
              className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 hover:border-amber-300 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20 dark:hover:border-amber-500/40 transition-all'
            >
              <span className='size-1.5 rounded-full bg-amber-500 dark:bg-amber-400' />
              {tag}
            </button>
            <button
              type='button'
              onClick={() => removeTag(i)}
              aria-label={`Remove ${tag}`}
              className='flex items-center justify-center size-7 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/30 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity'
              title='Remove'
            >
              <FiX className='size-3.5' />
            </button>
          </div>
        )
      )}
      {addingNew ? (
        <input
          autoFocus
          aria-label={placeholder}
          value={newTagDraft}
          onChange={(e) => setNewTagDraft(e.target.value)}
          onBlur={commitNew}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitNew();
            }
            if (e.key === 'Escape') {
              setAddingNew(false);
              setNewTagDraft('');
            }
          }}
          placeholder={placeholder}
          className='rounded-xl bg-white border border-amber-500/60 px-3 py-1.5 text-xs text-slate-900 dark:bg-neutral-900 dark:text-white focus:outline-none focus:border-amber-500 w-40'
        />
      ) : (
        <button
          type='button'
          onClick={() => setAddingNew(true)}
          className='inline-flex min-h-9 items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:border-amber-500/60 hover:text-amber-700 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-amber-500/50 dark:hover:text-amber-400 transition-colors'
        >
          <FiPlus className='size-3' /> Add
        </button>
      )}
    </div>
  );
};

// ─── Inline editable quote list ──────────────────────────────────────────────
const InlineQuoteList = ({ quotes, onSave, author, copiedQuote, onCopy }) => {
  const [editingIdx, setEditingIdx] = useState(null);
  const [draftQuote, setDraftQuote] = useState('');
  const [addingNew, setAddingNew] = useState(false);
  const [newQuoteDraft, setNewQuoteDraft] = useState('');

  const commitEdit = async (idx) => {
    if (draftQuote.trim() === '') {
      await onSave(quotes.filter((_, i) => i !== idx));
    } else if (draftQuote.trim() !== quotes[idx]) {
      await onSave(quotes.map((q, i) => (i === idx ? draftQuote.trim() : q)));
    }
    setEditingIdx(null);
  };

  const commitNew = async () => {
    if (newQuoteDraft.trim()) {
      await onSave([...quotes, newQuoteDraft.trim()]);
    }
    setAddingNew(false);
    setNewQuoteDraft('');
  };

  const removeQuote = async (idx) => {
    setEditingIdx(null);
    await onSave(quotes.filter((_, i) => i !== idx));
  };

  return (
    <div className='space-y-3'>
      {quotes.map((quote, idx) =>
        editingIdx === idx ? (
          <div
            key={`${idx}-${quote.slice(0, 20)}`}
            className='rounded-xl border border-amber-500/50 bg-white dark:bg-neutral-950 p-3'
          >
            <textarea
              autoFocus
              rows={3}
              aria-label='Edit quote'
              value={draftQuote}
              onChange={(e) => setDraftQuote(e.target.value)}
              onBlur={() => commitEdit(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setEditingIdx(null);
                }
              }}
              className='w-full bg-transparent font-serif text-sm italic text-slate-800 dark:text-neutral-200 leading-relaxed focus:outline-none resize-none'
            />
            <div className='mt-2 flex justify-end gap-3'>
              <button
                type='button'
                onMouseDown={(e) => {
                  e.preventDefault();
                  removeQuote(idx);
                }}
                className='min-h-8 px-2 text-xs font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300'
              >
                Remove
              </button>
              <button
                type='button'
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitEdit(idx);
                }}
                className='min-h-8 px-2 text-xs font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300'
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div
            key={`${idx}-${quote.slice(0, 20)}`}
            role='button'
            tabIndex={0}
            className='group relative cursor-pointer rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-950/80 p-4 transition-all hover:border-amber-500/40 hover:bg-slate-50 dark:hover:bg-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500'
            onClick={() => {
              setDraftQuote(quote);
              setEditingIdx(idx);
            }}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                setDraftQuote(quote);
                setEditingIdx(idx);
              }
            }}
          >
            <p className='font-serif text-sm sm:text-base italic text-slate-800 dark:text-neutral-200 leading-relaxed'>
              &ldquo;{quote}&rdquo;
            </p>
            <div className='mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400'>
              <span className='text-[11px] font-medium text-amber-700 dark:text-amber-400/90'>
                {author ? <>&mdash; {author}</> : ''}
              </span>
              <div className='flex items-center gap-3'>
                <span className='inline-flex items-center gap-1 text-[11px] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 text-slate-500 dark:text-neutral-400'>
                  <FiEdit2 className='size-3' /> Edit
                </span>
                <button
                  type='button'
                  aria-label='Copy quote'
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopy(quote, idx);
                  }}
                  className='inline-flex min-h-8 items-center gap-1 px-1.5 text-[11px] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 hover:text-amber-700 dark:hover:text-amber-400'
                >
                  <FiCopy className='size-3' />
                  {copiedQuote === idx ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        )
      )}
      {addingNew ? (
        <div className='rounded-xl border border-amber-500/50 bg-white dark:bg-neutral-950 p-3'>
          <textarea
            autoFocus
            rows={3}
            aria-label='New quote'
            value={newQuoteDraft}
            onChange={(e) => setNewQuoteDraft(e.target.value)}
            onBlur={commitNew}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setAddingNew(false);
                setNewQuoteDraft('');
              }
            }}
            placeholder='Type a notable quote...'
            className='w-full bg-transparent font-serif text-sm italic text-slate-800 dark:text-neutral-200 placeholder:text-slate-400 dark:placeholder:text-neutral-500 leading-relaxed focus:outline-none resize-none'
          />
          <div className='mt-2 flex justify-end gap-3'>
            <button
              type='button'
              onMouseDown={(e) => {
                e.preventDefault();
                setAddingNew(false);
                setNewQuoteDraft('');
              }}
              className='min-h-8 px-2 text-xs text-slate-500 hover:text-slate-700 dark:text-neutral-400 dark:hover:text-neutral-200'
            >
              Cancel
            </button>
            <button
              type='button'
              onMouseDown={(e) => {
                e.preventDefault();
                commitNew();
              }}
              className='min-h-8 px-2 text-xs font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300'
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        <button
          type='button'
          onClick={() => setAddingNew(true)}
          className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 hover:border-amber-500/60 hover:text-amber-700 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-amber-500/50 dark:hover:text-amber-400 transition-colors'
        >
          <FiPlus className='size-3' /> Add Quote
        </button>
      )}
    </div>
  );
};

// ─── Audience card ──────────────────────────────────────────────────────────
const AudienceCard = ({ audience, onSave, onRemove }) => (
  <div className='group flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200 dark:bg-neutral-950/60 dark:border-neutral-800/70 p-3 text-xs text-slate-700 dark:text-neutral-300 hover:border-emerald-500/40 transition-colors'>
    <div className='mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold'>
      ✓
    </div>
    <InlineText
      value={audience}
      onSave={onSave}
      className='leading-tight flex-1'
      placeholder='Audience description...'
    />
    <button
      type='button'
      onClick={onRemove}
      aria-label={`Remove ${audience || 'audience entry'}`}
      className='flex items-center justify-center size-7 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/30 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity shrink-0'
      title='Remove'
    >
      <FiX className='size-3.5' />
    </button>
  </div>
);

// ─── Similar book card ──────────────────────────────────────────────────────
const SimilarBookCard = ({ title, idx, onSave, onRemove }) => (
  <div className='group flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 dark:bg-neutral-950/70 dark:border-neutral-800/80 p-3 text-xs text-slate-800 dark:text-neutral-200 hover:border-slate-300 dark:hover:border-neutral-700 transition-colors'>
    <div className='flex size-7 shrink-0 items-center justify-center rounded-lg bg-white text-amber-600 dark:bg-neutral-900 dark:text-amber-400 font-bold border border-slate-200 dark:border-neutral-800'>
      {idx + 1}
    </div>
    <InlineText value={title} onSave={onSave} className='font-medium flex-1' placeholder='Book title...' />
    <button
      type='button'
      onClick={onRemove}
      aria-label={`Remove ${title || 'similar book'}`}
      className='flex items-center justify-center size-7 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/30 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity shrink-0'
      title='Remove'
    >
      <FiX className='size-3.5' />
    </button>
  </div>
);

// ─── Main page ───────────────────────────────────────────────────────────────
const BookDetailPage = ({ adminEmail }) => {
  const router = useRouter();
  const { bookId } = router.query;

  const [book, setBook] = useState(null);
  // Real, user-editable collections; BOOK_SHELVES (no "all") is just the fallback before they load.
  const [collections, setCollections] = useState(BOOK_SHELVES.filter((s) => s.id !== 'all'));
  const [loading, setLoading] = useState(true);
  const [currentPageInput, setCurrentPageInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [copiedQuote, setCopiedQuote] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [saveFlash, setSaveFlash] = useState(false);
  const [coverError, setCoverError] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingBook, setDeletingBook] = useState(false);
  const [addingAudience, setAddingAudience] = useState(false);
  const [newAudienceDraft, setNewAudienceDraft] = useState('');
  const [addingSimilar, setAddingSimilar] = useState(false);
  const [newSimilarDraft, setNewSimilarDraft] = useState('');
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudRenameInput, setCloudRenameInput] = useState('');
  const [cloudMessage, setCloudMessage] = useState('');
  const cloudFileInputRef = useRef(null);
  const [localRenameInput, setLocalRenameInput] = useState('');
  const [localRenameBusy, setLocalRenameBusy] = useState(false);
  const [localRenameMessage, setLocalRenameMessage] = useState('');
  const [localRenameError, setLocalRenameError] = useState('');

  const flashTimerRef = useRef(null);
  const notesTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (notesTimerRef.current) clearTimeout(notesTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    fetchCollections()
      .then(setCollections)
      .catch(() => {});
  }, []);

  // The book assistant's agent loop runs server-side, so it writes straight
  // to Supabase without going through this page's own setBook -- without
  // this, an AI-made edit wouldn't show up here until a manual reload.
  useEffect(() => {
    const onBookAiChanged = (e) => {
      const { book: updated, deletedId } = e.detail || {};
      if (deletedId && deletedId === bookId) {
        router.push('/admin/books');
        return;
      }
      if (updated && updated.id === bookId) {
        setBook((prev) => {
          setNotesInput((currNotes) => (currNotes === (prev?.notes || '') ? updated.notes || '' : currNotes));
          return updated;
        });
      }
    };
    window.addEventListener(BOOK_AI_CHANGED_EVENT, onBookAiChanged);
    return () => window.removeEventListener(BOOK_AI_CHANGED_EVENT, onBookAiChanged);
  }, [bookId, router]);

  useEffect(() => {
    if (!bookId) return;
    let cancelled = false;
    setLoading(true);
    setBook(null);
    setSaveError('');
    setNotesSaved(false);
    setCoverError(false);
    setConfirmDeleteOpen(false);
    const loadBook = async () => {
      try {
        const found = await fetchBook(String(bookId));
        if (cancelled) return;
        setBook(found);
        setCurrentPageInput(String(found.currentPage || 0));
        setNotesInput(found.notes || '');
        setCloudRenameInput(found.cloudFileName || '');
        setLocalRenameInput(found.fileName || '');
      } catch (error) {
        if (!cancelled) setSaveError(error.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadBook();
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  useEffect(() => {
    setCoverError(false);
  }, [book?.coverUrl, book?.coverLocalPath, book?.coverImage]);

  useEffect(() => {
    if (!confirmDeleteOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !deletingBook) setConfirmDeleteOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteOpen, deletingBook]);

  // Every save, removal and failure is confirmed in a toast at the bottom, visible wherever you've scrolled.
  const { toast, showToast, dismiss: dismissToast } = useBookToast();
  useEffect(() => {
    if (saveError && book) showToast(saveError, { tone: 'error' });
  }, [saveError, book, showToast]);

  const flashSaved = useCallback(
    (message = 'Saved.') => {
      showToast(message);
      setSaveFlash(true);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => setSaveFlash(false), 1800);
    },
    [showToast]
  );

  const handleFieldSave = useCallback(
    async (fieldOrUpdates, value) => {
      if (!book?.id) return;
      setSaveError('');
      const updates = typeof fieldOrUpdates === 'object' ? fieldOrUpdates : { [fieldOrUpdates]: value };
      const updated = await updatePersistedBook(book.id, updates).catch((err) => {
        setSaveError(err.message);
        return null;
      });
      if (updated) {
        setBook(updated);
        flashSaved();
      }
    },
    [book, flashSaved]
  );

  const handleArrayFieldSave = useCallback(
    async (field, arr) => {
      if (!book?.id) return;
      setSaveError('');
      const updates = { [field]: arr };
      if (field === 'notableQuotes') updates.quotes = arr;
      if (field === 'quotes') updates.notableQuotes = arr;
      const updated = await updatePersistedBook(book.id, updates).catch((err) => {
        setSaveError(err.message);
        return null;
      });
      if (updated) {
        const before = Array.isArray(book[field]) ? book[field].length : 0;
        setBook(updated);
        flashSaved(arr.length < before ? 'Removed.' : arr.length > before ? 'Added.' : 'Saved.');
      }
    },
    [book, flashSaved]
  );

  const handleUpdateProgress = async (newPageVal) => {
    if (!book) return;
    setSaveError('');
    const totalPgs = book.pages || book.totalPages || 300;
    const pages = Math.max(0, Math.min(totalPgs, Number(newPageVal) || 0));
    const updated = await updatePersistedBook(book.id, { currentPage: pages }).catch((error) => {
      setSaveError(error.message);
      return null;
    });
    if (updated) {
      setBook(updated);
      setCurrentPageInput(String(pages));
      flashSaved(`Progress saved: page ${pages} of ${totalPgs}.`);
    }
  };

  const handleUpdateRating = async (newRating) => {
    if (!book) return;
    setSaveError('');
    const nextRating = book.rating === newRating ? 0 : newRating;
    const updated = await updatePersistedBook(book.id, { rating: nextRating }).catch((error) => {
      setSaveError(error.message);
      return null;
    });
    if (updated) {
      setBook(updated);
      flashSaved(nextRating ? `Rated ${nextRating} of 5.` : 'Rating cleared.');
    }
  };

  const handleUpdateShelf = async (newShelf) => {
    if (!book) return;
    setSaveError('');
    const updated = await updatePersistedBook(book.id, { shelf: newShelf }).catch((error) => {
      setSaveError(error.message);
      return null;
    });
    if (updated) {
      setBook(updated);
      flashSaved('Moved to another shelf.');
    }
  };

  const handleUpdateStatus = async (newStatus) => {
    if (!book) return;
    setSaveError('');
    const totalPgs = book.pages || book.totalPages || 300;
    const updates = { status: newStatus };
    if (newStatus === 'completed' && (book.currentPage || 0) < totalPgs) {
      updates.currentPage = totalPgs;
      setCurrentPageInput(String(totalPgs));
    }
    const updated = await updatePersistedBook(book.id, updates).catch((error) => {
      setSaveError(error.message);
      return null;
    });
    if (updated) {
      setBook(updated);
      flashSaved(`Status: ${newStatus.charAt(0).toUpperCase()}${newStatus.slice(1)}.`);
    }
  };

  const handleSaveNotes = async () => {
    if (!book || savingNotes) return;
    setSaveError('');
    setSavingNotes(true);
    try {
      const updated = await updatePersistedBook(book.id, { notes: notesInput });
      setBook(updated);
      setNotesSaved(true);
      showToast('Notes saved.');
      if (notesTimerRef.current) clearTimeout(notesTimerRef.current);
      notesTimerRef.current = setTimeout(() => setNotesSaved(false), 2500);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleCopyQuote = (quoteText, index) => {
    if (!navigator?.clipboard) {
      setSaveError('Clipboard access is unavailable in this browser.');
      return;
    }
    navigator.clipboard
      .writeText(quoteText)
      .then(() => {
        setCopiedQuote(index);
        showToast('Quote copied.');
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopiedQuote(null), 2000);
      })
      .catch(() => setSaveError('Could not copy the quote.'));
  };

  const handleDeleteBook = async () => {
    if (!book || deletingBook) return;
    setDeletingBook(true);
    setSaveError('');
    try {
      await deletePersistedBook(book.id);
      leaveBookFlash(`Removed “${book.title}” from your library.`);
      router.push('/admin/books');
    } catch (error) {
      setSaveError(error.message);
      setDeletingBook(false);
      setConfirmDeleteOpen(false);
    }
  };

  const handleUploadLocalToCloud = async () => {
    if (!book?.id || !book.filePath || cloudBusy) return;
    setCloudBusy(true);
    setCloudMessage('');
    setSaveError('');
    try {
      const send = (onDuplicate) =>
        fetch('/api/admin/books/cloud/upload-local', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookId: book.id, filePath: book.filePath, ...(onDuplicate ? { onDuplicate } : {}) })
        });
      let res = await send();
      let data = await res.json().catch(() => null);
      // Another book already has this one in Cloudflare: ask before uploading a second copy.
      if (res.status === 409 && data?.code === 'DUPLICATE') {
        const { askCloudDuplicate } = await import('@components/admin/books/CloudDuplicateDialog');
        const { choice } = await askCloudDuplicate(data.duplicate, { fileName: book.filePath.split(/[\\/]/).pop() });
        if (choice === 'skip') {
          setCloudMessage('Not uploaded: another book already has this file in Cloudflare.');
          showToast('Skipped: already in Cloudflare.');
          return;
        }
        res = await send(choice);
        data = await res.json().catch(() => null);
      }
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Cloud upload failed.');
      setBook(data.book);
      setCloudRenameInput(data.book.cloudFileName || '');
      setCloudMessage('Uploaded to Cloudflare R2.');
      flashSaved('Uploaded to Cloudflare. It now opens on any device.');
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDirectCloudUpload = async (file) => {
    if (!book?.id || !file || cloudBusy) return;
    setCloudBusy(true);
    setCloudMessage('');
    setSaveError('');
    try {
      const uploaded = await uploadBookFileToCloud(book.id, file);
      if (!uploaded) {
        setCloudMessage('Not uploaded: another book already has this file in Cloudflare.');
        showToast('Skipped: already in Cloudflare.');
        return;
      }
      setBook(uploaded);
      setCloudRenameInput(uploaded.cloudFileName || '');
      setCloudMessage('Uploaded to Cloudflare R2.');
      flashSaved('Uploaded to Cloudflare. It now opens on any device.');
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleRenameInCloud = async (e) => {
    e.preventDefault();
    if (!book?.id || !book.cloudKey || !cloudRenameInput.trim() || cloudBusy) return;
    setCloudBusy(true);
    setCloudMessage('');
    setSaveError('');
    try {
      const res = await fetch('/api/admin/books/cloud/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: book.id, newFileName: cloudRenameInput.trim() })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Could not rename cloud file.');
      setBook(data.book);
      setCloudRenameInput(data.book.cloudFileName || '');
      setCloudMessage('Renamed in cloud.');
      flashSaved('Renamed in Cloudflare.');
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setCloudBusy(false);
    }
  };

  // Renames the actual file on the device running the server (requires local file access, e.g.
  // `npm run dev` or BOOK_FILE_ACCESS=true -- the same access "Scan devices & folders" uses).
  const handleRenameOnDevice = async (e) => {
    e.preventDefault();
    if (!book?.id || !book.filePath || !localRenameInput.trim() || localRenameBusy) return;
    setLocalRenameBusy(true);
    setLocalRenameMessage('');
    setLocalRenameError('');
    setSaveError('');
    try {
      const res = await fetch('/api/admin/books/library/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operations: [{ key: book.id, sourcePath: book.filePath, action: 'keep', targetName: localRenameInput.trim() }]
        })
      });
      const data = await res.json().catch(() => null);
      const result = data?.results?.[0];
      if (!res.ok || !data?.ok) throw new Error(data?.error?.message || 'Could not rename the file.');
      if (!result?.ok) throw new Error(result?.message || 'Could not rename the file.');
      const updated = await fetchBook(book.id);
      setBook(updated);
      setLocalRenameInput(updated.fileName || '');
      setLocalRenameMessage('Renamed on device.');
      flashSaved('Renamed on device.');
    } catch (err) {
      setLocalRenameError(err.message);
    } finally {
      setLocalRenameBusy(false);
    }
  };

  const suggestDeviceFileName = () => {
    if (!book) return;
    const ext = (book.fileName || book.filePath || '').split('.').pop().toLowerCase();
    const { name } = applyRenamePattern(
      {
        edit: { title: book.title, author: book.author, publishedYear: book.publishedYear, isbn: book.isbn },
        name: book.fileName || '',
        ext
      },
      DEFAULT_RENAME_PATTERN,
      '/'
    );
    setLocalRenameInput(name);
  };

  if (loading) {
    return (
      <AdminLayout adminEmail={adminEmail} activeNav='books'>
        <div className='flex min-h-[60vh] items-center justify-center'>
          <div className='flex flex-col items-center gap-3'>
            <div className='size-8 animate-spin motion-reduce:animate-none rounded-full border-2 border-amber-500 border-t-transparent' />
            <p className='text-sm text-slate-600 dark:text-neutral-400'>Loading book record…</p>
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (!book) {
    return (
      <AdminLayout adminEmail={adminEmail} activeNav='books'>
        <div className='mx-auto max-w-xl px-4 py-24 text-center'>
          <div className='mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-white border border-slate-200 text-slate-500 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400'>
            <FiBookOpen className='size-7' />
          </div>
          <h1 className='text-xl font-bold text-slate-900 dark:text-neutral-100'>
            {saveError ? 'Could not load book record' : 'Book Record Not Found'}
          </h1>
          <p className='mt-2 text-sm text-slate-600 dark:text-neutral-400'>
            {saveError || (
              <>
                The book record with ID <code className='text-amber-600 dark:text-amber-400'>{bookId}</code> could not
                be located in your library.
              </>
            )}
          </p>
          <Link
            href='/admin/books'
            className='mt-6 inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
          >
            <FiArrowLeft className='size-4' /> Return to Library
          </Link>
        </div>
      </AdminLayout>
    );
  }

  const coverSrc = getBookCoverSrc(book);
  const rawTotalPages = book.pages || book.totalPages || null;
  const totalPages = rawTotalPages || 300;
  const progressPercent = Math.min(100, Math.round(((book.currentPage || 0) / totalPages) * 100));
  const currentShelfDef = collections.find((s) => s.id === book.shelf) || { label: book.shelf || '—' };
  const quotes = book.notableQuotes || book.quotes || [];
  const notesDirty = notesInput !== (book.notes || '');

  return (
    <BookAiProvider focusedBook={book}>
      <AdminLayout adminEmail={adminEmail} activeNav='books'>
        <Head>
          <title>{book.title} | Book Record</title>
        </Head>

        <div className='mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8'>
          {saveError && (
            <div
              role='alert'
              className='mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
            >
              <span>{saveError}</span>
              <button
                type='button'
                onClick={() => setSaveError('')}
                aria-label='Dismiss error'
                className='grid size-8 place-items-center rounded-lg text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/40'
              >
                <FiX className='size-4' />
              </button>
            </div>
          )}

          {/* Navigation Breadcrumb Bar */}
          <div className='mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-neutral-800/80 pb-4'>
            <div className='flex items-center gap-3'>
              <Link
                href='/admin/books'
                className='group inline-flex min-h-9 items-center gap-2 rounded-xl bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-950 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-700 dark:hover:text-white'
              >
                <FiArrowLeft className='size-3.5 transition-transform group-hover:-translate-x-0.5' />
                <span>Back to Library</span>
              </Link>
              <span className='text-xs text-slate-400 dark:text-neutral-500'>/</span>
              <span className='inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-neutral-900/60 dark:text-neutral-400'>
                <FiLayers className='size-3 text-amber-500' />
                {currentShelfDef.label}
              </span>
            </div>

            <div className='flex flex-wrap items-center gap-3'>
              <span
                aria-hidden='true'
                className={`inline-flex items-center gap-1 text-xs font-medium transition-all duration-300 ${saveFlash ? 'text-emerald-600 dark:text-emerald-400 opacity-100' : 'opacity-0 pointer-events-none'}`}
              >
                <FiCheck className='size-3.5' /> Saved
              </span>
              <button
                type='button'
                onClick={() => openPanelForBook({ bookId: book.id, title: book.title })}
                className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold px-3.5 py-1.5 text-xs shadow-sm transition active:scale-95 font-sans'
                title='Ask questions in context of this book'
              >
                <LuSparkles className='size-3.5 text-amber-300' />
                <span>Ask AI</span>
              </button>
              <RefreshDetailsButton
                book={book}
                label='Refresh details'
                onApply={async (updates) => {
                  const updated = await updatePersistedBook(book.id, updates);
                  setBook(updated);
                  if (updates.totalPages) setCurrentPageInput(String(updated.currentPage || 0));
                }}
                onNotify={(message, options) => showToast(message, options)}
              />
              <span className='text-xs text-slate-500 dark:text-neutral-400 italic'>Click any text to edit inline</span>
              <button
                type='button'
                onClick={() => setConfirmDeleteOpen(true)}
                className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-50 dark:bg-neutral-900 dark:border-neutral-800 dark:text-rose-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10'
              >
                <FiTrash2 className='size-3.5' />
                <span>Delete</span>
              </button>
            </div>
          </div>

          {/* 2-Column Workstation Layout */}
          <div className='grid grid-cols-1 gap-8 lg:grid-cols-12'>
            {/* ================= LEFT COLUMN ================= */}
            <div className='lg:col-span-4 lg:sticky lg:top-24 space-y-6 self-start'>
              {/* 3D Book Cover Card */}
              <div className='relative flex flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-neutral-800/80 dark:bg-gradient-to-b dark:from-neutral-900/90 dark:via-neutral-900/50 dark:to-neutral-950 dark:shadow-2xl'>
                <div className='group relative perspective-1000'>
                  {coverSrc && !coverError ? (
                    <div className='relative overflow-hidden rounded-xl shadow-xl transition-transform duration-500 group-hover:scale-[1.02] group-hover:-rotate-1'>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={coverSrc}
                        alt={book.title}
                        className='max-h-[380px] w-auto max-w-full rounded-xl object-contain shadow-2xl ring-1 ring-black/10 dark:ring-white/10'
                        onError={() => setCoverError(true)}
                      />
                      <div className='pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-tr from-black/25 via-transparent to-white/10' />
                    </div>
                  ) : (
                    <div
                      className={`flex h-[340px] w-[230px] flex-col justify-between rounded-xl bg-gradient-to-br ${book.coverColor || 'from-amber-700 to-stone-950'} p-6 shadow-2xl ring-1 ring-white/10`}
                    >
                      <div>
                        <span className='rounded bg-black/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-200'>
                          {book.genre || 'Hardcover'}
                        </span>
                        <h3 className='mt-4 font-serif text-lg font-bold leading-snug text-white'>{book.title}</h3>
                        <p className='mt-1 text-xs text-white/80'>{book.author}</p>
                      </div>
                      <div className='flex items-center justify-between border-t border-white/20 pt-4 text-[10px] text-white/75'>
                        <span>{book.publishedYear || '—'}</span>
                        <span>{rawTotalPages ? `${rawTotalPages} Pages` : 'Pages unset'}</span>
                      </div>
                    </div>
                  )}
                  <div className='pointer-events-none -bottom-4 mx-auto h-4 w-3/4 rounded-full bg-amber-500/10 blur-xl' />
                </div>

                <CoverGenerator
                  key={book.id}
                  book={book}
                  onSaved={(updated) => {
                    setBook((current) => (current?.id === updated.id ? updated : current));
                    flashSaved();
                  }}
                />
                {/* Cover path — inline editable */}
                <div className='mt-4 w-full'>
                  <p className='mb-1 text-[10px] uppercase tracking-wider text-slate-500 dark:text-neutral-400'>
                    Cover URL / Local Path
                  </p>
                  <InlineText
                    value={book.coverLocalPath || book.coverUrl || ''}
                    placeholder='Set cover path or URL...'
                    onSave={async (v) => {
                      const isUrl = v.startsWith('http');
                      await handleFieldSave(isUrl ? 'coverUrl' : 'coverLocalPath', v);
                    }}
                    className='w-full text-[11px] font-sans text-slate-600 dark:text-neutral-400'
                    inputClassName='font-sans text-[11px]'
                  />
                </div>

                {/* Status capsule */}
                <div className='mt-4 flex items-center gap-2'>
                  {book.status === 'completed' && (
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-400'>
                      <FiCheckCircle className='size-3.5' /> Completed
                    </span>
                  )}
                  {book.status === 'reading' && (
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-400'>
                      <FiBookOpen className='size-3.5' /> Currently Reading ({progressPercent}%)
                    </span>
                  )}
                  {['wishlist', 'shelved', 'queued'].includes(book.status) && (
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300'>
                      <FiClock className='size-3.5' />{' '}
                      {book.status === 'wishlist' ? 'Wishlist' : book.status === 'shelved' ? 'On shelf' : 'Queued'}
                    </span>
                  )}
                </div>
              </div>

              {/* Reading Telemetry */}
              <div className='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/70 dark:shadow-lg'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400'>
                  Reading Tracker
                </h2>

                {/* Status Switcher */}
                <div className='mt-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200 dark:bg-neutral-950 dark:border-neutral-800/80'>
                  {['reading', 'completed', 'wishlist'].map((s) => (
                    <button
                      key={s}
                      type='button'
                      aria-pressed={book.status === s}
                      onClick={() => handleUpdateStatus(s)}
                      className={`min-h-9 rounded-lg py-1.5 text-xs font-medium transition-colors capitalize ${
                        book.status === s
                          ? s === 'reading'
                            ? 'bg-amber-500 text-neutral-950 font-bold shadow'
                            : s === 'completed'
                              ? 'bg-emerald-600 text-white font-bold shadow'
                              : 'bg-slate-800 text-white dark:bg-neutral-700 font-bold shadow'
                          : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {/* Progress */}
                <div className='mt-5 space-y-2'>
                  <div className='flex items-center justify-between text-xs text-slate-600 dark:text-neutral-400'>
                    <label htmlFor='book-page-progress-input'>Page Progress</label>
                    <div className='flex items-center gap-1.5 font-sans text-slate-800 dark:text-neutral-200'>
                      <input
                        id='book-page-progress-input'
                        type='number'
                        min='0'
                        max={totalPages}
                        value={currentPageInput}
                        onChange={(e) => setCurrentPageInput(e.target.value)}
                        onBlur={() => handleUpdateProgress(currentPageInput)}
                        onKeyDown={(e) => e.key === 'Enter' && handleUpdateProgress(currentPageInput)}
                        className='w-16 rounded bg-slate-50 px-1.5 py-1 text-center text-xs font-bold text-amber-700 border border-slate-300 focus:border-amber-500 focus:outline-none dark:bg-neutral-950 dark:text-amber-400 dark:border-neutral-700'
                      />
                      <span>
                        / {rawTotalPages || '?'} ({progressPercent}%)
                      </span>
                    </div>
                  </div>
                  <div className='relative h-2 w-full overflow-hidden rounded-full bg-slate-200 border border-slate-300 dark:bg-neutral-950 dark:border-neutral-800'>
                    <div
                      className='h-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-300'
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <input
                    type='range'
                    aria-label='Reading progress slider'
                    min='0'
                    max={totalPages}
                    value={Number(currentPageInput) || 0}
                    onChange={(e) => setCurrentPageInput(e.target.value)}
                    onMouseUp={(e) => handleUpdateProgress(e.currentTarget.value)}
                    onTouchEnd={(e) => handleUpdateProgress(e.currentTarget.value)}
                    onKeyUp={(e) => handleUpdateProgress(e.currentTarget.value)}
                    className='w-full accent-amber-500 cursor-pointer'
                  />
                </div>

                {/* Star Rating */}
                <div className='mt-5 border-t border-slate-200 dark:border-neutral-800/80 pt-4'>
                  <div className='flex items-center justify-between'>
                    <span className='text-xs text-slate-600 dark:text-neutral-400'>Personal Rating</span>
                    <div className='flex items-center gap-0.5'>
                      {[1, 2, 3, 4, 5].map((star) => {
                        const isSelected = star <= (book.rating || 0);
                        return (
                          <button
                            key={star}
                            type='button'
                            aria-label={`Rate ${star} out of 5 stars`}
                            aria-pressed={book.rating === star}
                            onClick={() => handleUpdateRating(star)}
                            className='grid size-8 place-items-center rounded-lg transition-transform hover:scale-110'
                            title={book.rating === star ? 'Clear rating' : `Rate ${star} star`}
                          >
                            <FiStar
                              className={`size-4 ${
                                isSelected
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300 hover:text-slate-500 dark:text-neutral-600 dark:hover:text-neutral-400'
                              }`}
                            />
                          </button>
                        );
                      })}
                      <span className='ml-1 font-sans text-xs font-bold text-amber-600 dark:text-amber-400'>
                        {(book.rating || 0).toFixed(1)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Shelf */}
                <div className='mt-4 border-t border-slate-200 dark:border-neutral-800/80 pt-4'>
                  <label
                    htmlFor='book-assigned-shelf'
                    className='block text-xs text-slate-600 dark:text-neutral-400 mb-1.5'
                  >
                    Collection
                  </label>
                  <select
                    id='book-assigned-shelf'
                    value={book.shelf || 'technical'}
                    onChange={(e) => handleUpdateShelf(e.target.value)}
                    className='w-full min-h-10 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 border border-slate-300 focus:border-amber-500 focus:outline-none dark:bg-neutral-950 dark:text-neutral-200 dark:border-neutral-800'
                  >
                    {collections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* File on device: rename the actual file where this book was scanned from. */}
              {book.filePath && !isPickedPath(book.filePath) && (
                <div className='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/70 space-y-3'>
                  <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400 flex items-center gap-1.5'>
                    <FiHardDrive className='size-3.5 text-amber-600 dark:text-amber-400' /> File on device
                  </h2>
                  <p
                    className='truncate font-mono text-[11px] leading-4 text-slate-500 dark:text-neutral-400'
                    title={book.filePath}
                  >
                    {book.filePath}
                  </p>
                  <form onSubmit={handleRenameOnDevice} className='flex gap-1.5'>
                    <input
                      type='text'
                      aria-label='File name on device'
                      value={localRenameInput}
                      onChange={(e) => setLocalRenameInput(e.target.value)}
                      placeholder='book-name.epub'
                      className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white'
                    />
                    <button
                      type='submit'
                      disabled={localRenameBusy || !localRenameInput.trim()}
                      className='min-h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
                    >
                      {localRenameBusy ? 'Renaming…' : 'Rename'}
                    </button>
                  </form>
                  <button
                    type='button'
                    onClick={suggestDeviceFileName}
                    disabled={localRenameBusy}
                    className='text-[11px] font-semibold text-amber-700 underline disabled:opacity-50 dark:text-amber-400'
                  >
                    Use “Title_by_Author”
                  </button>
                  {localRenameMessage && (
                    <p className='text-[11px] font-medium text-emerald-700 dark:text-emerald-400'>
                      {localRenameMessage}
                    </p>
                  )}
                  {localRenameError && (
                    <p className='text-[11px] font-medium text-rose-700 dark:text-rose-400'>{localRenameError}</p>
                  )}
                  <p className='text-[11px] text-slate-500 dark:text-neutral-400'>
                    Works when this site runs on the computer the file is on (the same access{' '}
                    <Link href='/admin/books/scan' className='underline'>
                      Scan devices &amp; folders
                    </Link>{' '}
                    uses).
                  </p>
                </div>
              )}

              {/* Cloud Storage (R2) */}
              {book.bookKind !== 'study_book' && (
                <div className='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/70 space-y-3'>
                  <div className='flex items-center justify-between'>
                    <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400 flex items-center gap-1.5'>
                      <FiCloud className='size-3.5 text-emerald-600 dark:text-emerald-400' /> Cloud Reader (R2)
                    </h2>
                    {book.cloudKey && (
                      <span className='rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'>
                        Synced
                      </span>
                    )}
                  </div>

                  {book.cloudKey ? (
                    <>
                      <a
                        href={`/admin/books/read?bookId=${encodeURIComponent(book.id)}`}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='flex w-full min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-600 transition'
                      >
                        <FiBookOpen className='size-3.5' /> Read from Cloud
                      </a>
                      <form onSubmit={handleRenameInCloud} className='flex gap-1.5'>
                        <input
                          type='text'
                          aria-label='Cloud file name'
                          value={cloudRenameInput}
                          onChange={(e) => setCloudRenameInput(e.target.value)}
                          placeholder='book-name.pdf'
                          className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white'
                        />
                        <button
                          type='submit'
                          disabled={cloudBusy || !cloudRenameInput.trim()}
                          className='min-h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
                        >
                          Rename
                        </button>
                      </form>
                    </>
                  ) : isPickedPath(book.filePath) ? (
                    <p className='text-xs text-slate-600 dark:text-neutral-300'>
                      This book’s file is on <strong>{pickedDeviceLabel(book.filePath)}</strong>, where it was added
                      from the browser, so the server can’t open it. Choose the file below to upload it to Cloudflare;
                      then you can read it on any device.
                    </p>
                  ) : (
                    <p className='text-xs text-slate-500 dark:text-neutral-400'>
                      Upload this book to Cloudflare R2 to read and sync notes across all devices.
                    </p>
                  )}

                  <div className='flex flex-wrap gap-2'>
                    {book.filePath && !isPickedPath(book.filePath) && (
                      <button
                        type='button'
                        disabled={cloudBusy}
                        onClick={handleUploadLocalToCloud}
                        className='inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      >
                        <FiUploadCloud className='size-3.5' />
                        {cloudBusy ? 'Uploading…' : book.cloudKey ? 'Re-sync Local' : 'Upload Local File'}
                      </button>
                    )}
                    <button
                      type='button'
                      disabled={cloudBusy}
                      onClick={() => cloudFileInputRef.current?.click()}
                      className='inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
                    >
                      <FiUploadCloud className='size-3.5' />
                      {isPickedPath(book.filePath) ? 'Choose the file to upload' : 'Pick File'}
                    </button>
                    <input
                      ref={cloudFileInputRef}
                      type='file'
                      accept='.pdf,.epub,.mobi,.azw,.azw3,.txt'
                      className='sr-only'
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleDirectCloudUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  {cloudMessage && (
                    <p className='text-[11px] font-medium text-emerald-700 dark:text-emerald-400'>{cloudMessage}</p>
                  )}
                </div>
              )}

              {/* Study Book: no uploaded file -- its chapters are plain markdown,
                  read in their own simple reading view instead of the
                  file-based Cloud Reader above. */}
              {book.bookKind === 'study_book' && (
                <div className='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/70 space-y-3'>
                  <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400 flex items-center gap-1.5'>
                    <FiBookOpen className='size-3.5 text-emerald-600 dark:text-emerald-400' /> Study Book
                  </h2>
                  <a
                    href={`/admin/books/study-read?bookId=${encodeURIComponent(book.id)}`}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='flex w-full min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-600 transition'
                  >
                    <FiBookOpen className='size-3.5' /> Read Chapters
                  </a>
                </div>
              )}
            </div>

            {/* ================= RIGHT COLUMN ================= */}
            <div className='lg:col-span-8 space-y-6'>
              {/* Header: Title, Author */}
              <div className='space-y-4'>
                <div>
                  <h1 className='font-serif text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-neutral-100'>
                    <InlineText
                      value={book.title}
                      onSave={(v) => handleFieldSave('title', v)}
                      className='w-full'
                      inputClassName='font-serif text-3xl font-extrabold tracking-tight'
                      placeholder='Book title...'
                    />
                  </h1>
                  <p className='mt-2 text-base sm:text-lg text-slate-600 dark:text-neutral-400 font-medium flex flex-wrap items-center gap-1'>
                    <span>by</span>
                    <InlineText
                      value={book.author}
                      onSave={(v) => handleFieldSave('author', v)}
                      className='text-amber-700 dark:text-amber-400 font-semibold'
                      placeholder='Author name...'
                    />
                    <span className='text-slate-400 dark:text-neutral-500'>(</span>
                    <InlineText
                      value={String(book.publishedYear || '')}
                      onSave={(v) => handleFieldSave('publishedYear', Number(v) || book.publishedYear)}
                      className='text-slate-500 dark:text-neutral-400 font-sans text-sm'
                      inputClassName='w-16 text-center'
                      placeholder='Year'
                    />
                    <span className='text-slate-400 dark:text-neutral-500'>)</span>
                  </p>
                </div>

                {/* Primary Genre & Pages + Collapsible Bibliographic Details */}
                <div className='flex flex-wrap items-center gap-2 pt-1'>
                  <span className='inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-300'>
                    <FiTag className='size-3 text-amber-500 shrink-0' />
                    <InlineText
                      value={book.genre}
                      onSave={(v) => handleFieldSave('genre', v)}
                      placeholder='Genre'
                      className='text-slate-700 dark:text-neutral-300'
                      inputClassName='w-28'
                    />
                  </span>
                  <span className='inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-300'>
                    <FiLayers className='size-3 text-emerald-600 dark:text-emerald-400 shrink-0' />
                    <InlineText
                      value={rawTotalPages ? String(rawTotalPages) : ''}
                      onSave={(v) => {
                        const p = Number(v);
                        if (!isNaN(p) && p > 0) {
                          handleFieldSave({ pages: p, totalPages: p });
                        }
                      }}
                      placeholder='Set pages'
                      className='text-slate-700 dark:text-neutral-300'
                      inputClassName='w-16 text-center'
                    />
                    <span className='text-slate-500 dark:text-neutral-400'>Pages</span>
                  </span>
                  <button
                    type='button'
                    aria-expanded={detailsExpanded}
                    onClick={() => setDetailsExpanded((v) => !v)}
                    className='inline-flex min-h-8 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400 dark:hover:text-neutral-200 transition-colors'
                  >
                    {detailsExpanded ? 'Hide bibliographic details' : 'Bibliographic details'}
                  </button>
                </div>

                {detailsExpanded && (
                  <div className='flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-900/40'>
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-300'>
                      <FiGlobe className='size-3 text-emerald-600 dark:text-emerald-400 shrink-0' />
                      <InlineText
                        value={book.language}
                        onSave={(v) => handleFieldSave('language', v)}
                        placeholder='Language'
                        className='text-slate-700 dark:text-neutral-300'
                        inputClassName='w-20'
                      />
                    </span>
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-medium dark:bg-neutral-900 dark:border-neutral-800'>
                      <span className='text-slate-500 dark:text-neutral-400'>Publisher:</span>
                      <InlineText
                        value={book.publisher || ''}
                        onSave={(v) => handleFieldSave('publisher', v)}
                        placeholder='Add publisher...'
                        className='text-slate-800 dark:text-neutral-200'
                        inputClassName='w-32'
                      />
                    </span>
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-sans dark:bg-neutral-900 dark:border-neutral-800'>
                      <span className='text-slate-500 dark:text-neutral-400'>ISBN:</span>
                      <InlineText
                        value={book.isbn13 || ''}
                        onSave={(v) => handleFieldSave('isbn13', v)}
                        placeholder='Add ISBN-13...'
                        className='text-slate-700 dark:text-neutral-300'
                        inputClassName='w-32 font-sans'
                      />
                    </span>
                    <span className='inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-sans dark:bg-neutral-900 dark:border-neutral-800'>
                      <span className='text-slate-500 dark:text-neutral-400'>Circulation:</span>
                      <InlineText
                        value={book.sales || ''}
                        onSave={(v) => handleFieldSave('sales', v)}
                        placeholder='Add circulation...'
                        className='text-slate-700 dark:text-neutral-300'
                        inputClassName='w-32'
                      />
                    </span>
                  </div>
                )}
              </div>

              {/* Personal Study Book Chapters (only for study_book records) */}
              {book.bookKind === 'study_book' && <StudyBookReader bookId={book.id} />}

              {/* Description */}
              <div className='rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-neutral-800/80 dark:bg-neutral-900/50'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-500 mb-3'>
                  Synopsis &amp; Editorial Overview
                </h2>
                <InlineText
                  value={book.description || ''}
                  onSave={(v) => handleFieldSave('description', v)}
                  multiline
                  placeholder='Click to add a synopsis or editorial overview...'
                  className='w-full text-sm leading-relaxed text-slate-700 dark:text-neutral-300 sm:text-base font-normal'
                  inputClassName='text-sm sm:text-base font-normal leading-relaxed'
                />
              </div>

              {/* Why Read & Core Value Proposition */}
              <div className='rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-gradient-to-br from-emerald-50/70 via-amber-50/20 to-white dark:from-emerald-500/10 dark:via-neutral-900/60 dark:to-neutral-900/50 p-6 shadow-sm'>
                <div className='flex items-center justify-between mb-3'>
                  <h2 className='text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 flex items-center gap-2'>
                    <FiAward className='size-3.5 text-emerald-600 dark:text-emerald-400' />
                    Why Read &amp; Core Value Proposition
                  </h2>
                  <span className='text-[11px] text-slate-500 dark:text-neutral-400'>
                    Supports <code className='font-mono'>Topic: Detail</code> lines
                  </span>
                </div>
                <InlineText
                  value={book.whyRead || ''}
                  onSave={(v) => handleFieldSave('whyRead', v)}
                  multiline
                  renderValue={(val) => <WhyReadContent text={val} />}
                  placeholder='Why read this book? Tip: write "Topic: Detail" on each line for structured bullets...'
                  className='w-full text-sm leading-relaxed text-slate-800 dark:text-neutral-200 sm:text-base font-normal'
                  inputClassName='text-sm sm:text-base font-normal leading-relaxed'
                />
              </div>

              {/* Key Themes */}
              <div className='rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-neutral-800/80 dark:bg-neutral-900/50'>
                <div className='flex items-center justify-between mb-3'>
                  <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400'>
                    Key Themes &amp; Knowledge Pillars
                  </h2>
                  <span className='text-xs text-slate-500 dark:text-neutral-400'>
                    {(book.keyThemes || []).length} Themes
                  </span>
                </div>
                <InlineTagList
                  tags={book.keyThemes || []}
                  onSave={(arr) => handleArrayFieldSave('keyThemes', arr)}
                  placeholder='New theme...'
                />
              </div>

              {/* Target Audience */}
              <div className='rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-neutral-800/80 dark:bg-neutral-900/50'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400 mb-3 flex items-center gap-2'>
                  <FiUsers className='size-3.5 text-emerald-600 dark:text-emerald-400' />
                  Target Audience &amp; Intended Readership
                </h2>
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-2.5'>
                  {(book.targetAudience || []).map((audience, i) => (
                    <AudienceCard
                      key={`${i}-${audience}`}
                      audience={audience}
                      onSave={async (v) => {
                        const next = (book.targetAudience || []).map((a, j) => (j === i ? v : a)).filter(Boolean);
                        await handleArrayFieldSave('targetAudience', next);
                      }}
                      onRemove={async () => {
                        const next = (book.targetAudience || []).filter((_, j) => j !== i);
                        await handleArrayFieldSave('targetAudience', next);
                      }}
                    />
                  ))}
                  {addingAudience ? (
                    <input
                      autoFocus
                      aria-label='New audience entry'
                      value={newAudienceDraft}
                      onChange={(e) => setNewAudienceDraft(e.target.value)}
                      onBlur={async () => {
                        if (newAudienceDraft.trim()) {
                          await handleArrayFieldSave('targetAudience', [
                            ...(book.targetAudience || []),
                            newAudienceDraft.trim()
                          ]);
                        }
                        setAddingAudience(false);
                        setNewAudienceDraft('');
                      }}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                        if (e.key === 'Escape') {
                          setAddingAudience(false);
                          setNewAudienceDraft('');
                        }
                      }}
                      placeholder='e.g. Distributed Systems Engineers...'
                      className='rounded-xl border border-emerald-500 bg-white px-3 py-2.5 text-xs text-slate-900 focus:outline-none dark:bg-neutral-950 dark:text-white'
                    />
                  ) : (
                    <button
                      type='button'
                      onClick={() => setAddingAudience(true)}
                      className='flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-600 hover:border-emerald-500/60 hover:text-emerald-700 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-emerald-500/50 dark:hover:text-emerald-400 transition-colors'
                    >
                      <FiPlus className='size-3.5' /> Add Audience Entry
                    </button>
                  )}
                </div>
              </div>

              {/* Notable Quotes */}
              <div className='rounded-2xl border border-amber-200 bg-amber-50/40 p-6 shadow-sm dark:border-amber-500/20 dark:bg-gradient-to-br dark:from-amber-500/5 dark:via-neutral-900/60 dark:to-neutral-900/40'>
                <div className='flex items-center justify-between mb-4'>
                  <h2 className='text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2'>
                    <span>&ldquo;</span> Notable Wisdom &amp; Quotes
                  </h2>
                  <span className='text-[10px] text-slate-500 dark:text-neutral-400 uppercase tracking-wider'>
                    Click quote to edit
                  </span>
                </div>
                <InlineQuoteList
                  quotes={quotes}
                  onSave={(arr) => handleArrayFieldSave('notableQuotes', arr)}
                  author={book.author}
                  copiedQuote={copiedQuote}
                  onCopy={handleCopyQuote}
                />
              </div>

              {/* Cultural Legacy */}
              <div className='rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-neutral-800/80 dark:bg-neutral-900/50'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400 mb-2.5 flex items-center gap-2'>
                  <FiAward className='size-3.5 text-amber-500 dark:text-amber-400' />
                  Literary Legacy &amp; Historical Impact
                </h2>
                <InlineText
                  value={book.legacy || ''}
                  onSave={(v) => handleFieldSave('legacy', v)}
                  multiline
                  placeholder='Click to add cultural legacy and historical impact...'
                  className='w-full text-xs sm:text-sm text-slate-700 dark:text-neutral-300 leading-relaxed font-normal'
                  inputClassName='text-xs sm:text-sm leading-relaxed'
                />
              </div>

              {/* Similar Books */}
              <div className='rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-neutral-800/80 dark:bg-neutral-900/50'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400 mb-3 flex items-center gap-2'>
                  <FiTrendingUp className='size-3.5 text-emerald-600 dark:text-emerald-400' />
                  Similar &amp; Recommended Works
                </h2>
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-2.5'>
                  {(book.similarBooks || []).map((simTitle, idx) => (
                    <SimilarBookCard
                      key={`${idx}-${simTitle}`}
                      title={simTitle}
                      idx={idx}
                      onSave={async (v) => {
                        const next = (book.similarBooks || []).map((s, j) => (j === idx ? v : s)).filter(Boolean);
                        await handleArrayFieldSave('similarBooks', next);
                      }}
                      onRemove={async () => {
                        const next = (book.similarBooks || []).filter((_, j) => j !== idx);
                        await handleArrayFieldSave('similarBooks', next);
                      }}
                    />
                  ))}
                  {addingSimilar ? (
                    <input
                      autoFocus
                      aria-label='New similar book title'
                      value={newSimilarDraft}
                      onChange={(e) => setNewSimilarDraft(e.target.value)}
                      onBlur={async () => {
                        if (newSimilarDraft.trim()) {
                          await handleArrayFieldSave('similarBooks', [
                            ...(book.similarBooks || []),
                            newSimilarDraft.trim()
                          ]);
                        }
                        setAddingSimilar(false);
                        setNewSimilarDraft('');
                      }}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                        if (e.key === 'Escape') {
                          setAddingSimilar(false);
                          setNewSimilarDraft('');
                        }
                      }}
                      placeholder='e.g. Database Internals...'
                      className='rounded-xl border border-emerald-500 bg-white px-3 py-2.5 text-xs text-slate-900 focus:outline-none dark:bg-neutral-950 dark:text-white'
                    />
                  ) : (
                    <button
                      type='button'
                      onClick={() => setAddingSimilar(true)}
                      className='flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-600 hover:border-emerald-500/60 hover:text-emerald-700 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-emerald-500/50 dark:hover:text-emerald-400 transition-colors'
                    >
                      <FiPlus className='size-3.5' /> Add Similar Book
                    </button>
                  )}
                </div>
              </div>

              {/* Personal Notes */}
              <div className='rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-neutral-800/80 dark:bg-neutral-900/50'>
                <div className='flex items-center justify-between mb-3'>
                  <label
                    htmlFor='personal-study-notes'
                    className='text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-300 flex items-center gap-2'
                  >
                    <FiEdit2 className='size-3 text-amber-500 dark:text-amber-400' /> Personal Study Notes &amp; Key
                    Takeaways
                  </label>
                  <div className='flex items-center gap-2' aria-live='polite'>
                    {notesDirty && (
                      <span className='text-[11px] font-medium text-amber-700 dark:text-amber-400'>
                        Unsaved changes
                      </span>
                    )}
                    {notesSaved && (
                      <span className='inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-semibold'>
                        <FiCheck className='size-3.5' /> Saved
                      </span>
                    )}
                  </div>
                </div>
                <textarea
                  id='personal-study-notes'
                  rows={4}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleSaveNotes();
                    }
                  }}
                  placeholder='Record your architectural reflections, mental models, and personal insights from this book...'
                  className='w-full rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:bg-neutral-950 dark:border-neutral-800 dark:text-neutral-200 dark:placeholder:text-neutral-500'
                />
                <div className='mt-2.5 flex items-center justify-between'>
                  <span className='text-[11px] text-slate-500 dark:text-neutral-400'>
                    Tip: Press{' '}
                    <kbd className='rounded border border-slate-300 px-1 dark:border-neutral-700'>Ctrl+S</kbd> to save
                  </span>
                  <button
                    type='button'
                    disabled={savingNotes || !notesDirty}
                    onClick={handleSaveNotes}
                    className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed'
                  >
                    <FiSave className='size-3.5' /> {savingNotes ? 'Saving…' : 'Save Notes'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Delete Confirmation Dialog */}
        {confirmDeleteOpen && (
          <div
            role='dialog'
            aria-modal='true'
            aria-labelledby='delete-book-confirm-title'
            className='fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm dark:bg-black/80'
            onClick={() => !deletingBook && setConfirmDeleteOpen(false)}
          >
            <div
              className='w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 space-y-4'
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id='delete-book-confirm-title' className='text-base font-bold text-slate-900 dark:text-white'>
                Remove book from library?
              </h3>
              <p className='text-xs leading-relaxed text-slate-600 dark:text-neutral-300'>
                Are you sure you want to remove <strong>{book.title}</strong> from your personal library?
                {book.cloudKey ? ' Its copy in Cloudflare is deleted too.' : ''} This action cannot be undone.
              </p>
              <div className='flex justify-end gap-2 pt-2'>
                <button
                  type='button'
                  disabled={deletingBook}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className='min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
                >
                  Cancel
                </button>
                <button
                  type='button'
                  disabled={deletingBook}
                  onClick={handleDeleteBook}
                  className='min-h-10 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-60'
                >
                  {deletingBook ? 'Removing…' : 'Remove book'}
                </button>
              </div>
            </div>
          </div>
        )}
        <BookToastRegion toast={toast} onDismiss={dismissToast} />
      </AdminLayout>
    </BookAiProvider>
  );
};

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');

  if (isIssueboardDevAuthBypassEnabled()) {
    return { props: { adminEmail: issueboardDevIdentity } };
  }

  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) {
      return { redirect: { destination: '/admin/login', permanent: false } };
    }
    return { props: { adminEmail: session?.user?.email || '' } };
  } catch (error) {
    console.error('Failed to get session on /admin/books/[bookId]:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default BookDetailPage;
