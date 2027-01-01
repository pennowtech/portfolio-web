import React, { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import usePhoneLayout from '@components/admin/books/usePhoneLayout';
import MobileBookshelf, { rememberBook, views } from '@components/admin/books/MobileBookshelf';
import mobileStyles from '@components/admin/books/MobileBookshelf.module.css';
import AdminLayout from '@components/admin/AdminLayout';
import { BookAiProvider } from '@components/admin/books/ai/BookAiContext';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { getServerSession } from 'next-auth/next';
import {
  FiBookOpen,
  FiPlus,
  FiGrid,
  FiList,
  FiStar,
  FiCheck,
  FiBookmark,
  FiEdit2,
  FiTrash2,
  FiX,
  FiLayers,
  FiCpu,
  FiCompass,
  FiFeather,
  FiBriefcase,
  FiClock,
  FiHardDrive,
  FiSmartphone,
  FiTag,
  FiChevronLeft,
  FiChevronRight,
  FiCopy,
  FiGlobe,
  FiMapPin,
  FiUserCheck,
  FiUploadCloud,
  FiBook,
  FiAlertTriangle,
  FiTablet,
  FiAward,
  FiImage,
  FiMaximize2,
  FiHeadphones,
  FiChevronUp,
  FiChevronDown,
  FiArrowRight,
  FiMove
} from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { BOOK_SHELVES } from '@utils/books/bookService';
import { deletePersistedBook, fetchBooks, updatePersistedBook } from '@utils/books/bookApi';
import { fetchCollections } from '@utils/books/collectionsApi';
import { useLazyReveal } from '@utils/books/useLazyReveal';
import {
  BOOK_DRAG_MIME,
  MOVE_BOOK_EVENT,
  applyBookCollectionMove,
  validateMoveToCollection
} from '@utils/books/moveCollection';
import StatusDropdown from '@components/admin/books/StatusDropdown';
import CollectionDropdown from '@components/admin/books/CollectionDropdown';
import { takeBookFlash } from '@components/admin/books/BookToast';
import { coverSlug, resolveCoverSources } from '@utils/books/coverUrls';
import BookOptionsMenu from '@components/admin/books/BookOptionsMenu';
import RefreshDetailsButton from '@components/admin/books/RefreshDetailsButton';
import { openPanelForBook, BOOK_AI_CHANGED_EVENT } from '@components/admin/books/ai/chatStore';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import WhyReadContent from '@components/admin/books/WhyReadContent';

const ManageCollectionsModal = dynamic(() => import('@components/admin/books/ManageCollectionsModal'), { ssr: false });
const GenresModal = dynamic(() => import('@components/admin/books/GenresModal'), { ssr: false });
const QuickAddModal = dynamic(() => import('@components/admin/QuickAddModal'), { ssr: false });
const CoverGenerator = dynamic(() => import('@components/admin/books/CoverGenerator'), { ssr: false });
const MoveCollectionModal = dynamic(() => import('@components/admin/books/MoveCollectionModal'), { ssr: false });

const statusShelves = [
  { id: 'available', label: 'Readable' },
  { id: 'completed', label: 'Finished' },
  // Wishlist is a reading status, not a collection: it filters books by status, across every collection.
  { id: 'wishlist', label: 'Wishlist' }
];

const SHELF_DEFINITIONS = [
  {
    id: 'technical',
    title: 'Tech & Architecture',
    subtitle: 'Distributed systems, system design, reliability engineering & code craft',
    icon: FiCpu,
    accentColor: 'text-amber-700 dark:text-amber-400',
    borderColor: 'border-stone-200 dark:border-stone-800',
    bgBadge: 'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600'
  },
  {
    id: 'philosophy',
    title: 'Philosophy & Mind',
    subtitle: 'Cognitive models, history, deep focus, and decision heuristics',
    icon: FiCompass,
    accentColor: 'text-amber-700 dark:text-amber-400',
    borderColor: 'border-stone-200 dark:border-stone-800',
    bgBadge: 'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600'
  },
  {
    id: 'fiction',
    title: 'Fiction & Sci-Fi',
    subtitle: 'World-building, prescience, hard science fiction & deep ecology',
    icon: FiFeather,
    accentColor: 'text-amber-700 dark:text-amber-400',
    borderColor: 'border-stone-200 dark:border-stone-800',
    bgBadge: 'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600'
  },
  {
    id: 'business',
    title: 'Product & Leadership',
    subtitle: 'Managerial leverage, organization scaling, and engineering strategy',
    icon: FiBriefcase,
    accentColor: 'text-amber-700 dark:text-amber-400',
    borderColor: 'border-stone-200 dark:border-stone-800',
    bgBadge: 'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600'
  }
];

// ─── Inline editable text component ────────────────────────────────────────
const InlineText = ({
  value,
  displayValue = value,
  onSave,
  onChange,
  className = '',
  placeholder = 'Click to edit...',
  multiline = false,
  type = 'text',
  rows = 3,
  label: labelProp = '',
  showLabel = false
}) => {
  // Field name for assistive tech; falls back to a meaningful placeholder.
  const label = labelProp || (placeholder !== 'Click to edit...' ? placeholder.replace(/(\.\.\.|…)$/, '') : '');
  const [editing, setEditing] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [draft, setDraft] = useState(value || '');
  const ref = useRef(null);
  const saveHandler = onSave || onChange;

  useEffect(() => {
    setDraft(value || '');
  }, [value]);

  useEffect(() => {
    if (editing && ref.current) {
      ref.current.focus();
    }
  }, [editing]);

  const commit = useCallback(async () => {
    setEditing(false);
    const trimmed = String(draft ?? '').trim();
    if (trimmed !== String(value || '').trim() && typeof saveHandler === 'function') {
      await saveHandler(trimmed);
    }
  }, [draft, value, saveHandler]);

  const handleKeyDown = (e) => {
    if (!multiline && e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setDraft(value || '');
      setEditing(false);
    }
  };

  if (editing) {
    if (multiline) {
      return (
        <textarea
          ref={ref}
          rows={rows}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={label || placeholder}
          className={`w-full rounded-lg border border-amber-500/60 bg-white/80 px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-amber-500/30 dark:bg-neutral-900/80 ${className}`}
        />
      );
    }
    return (
      <input
        ref={ref}
        type={type}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={label || placeholder}
        className={`rounded-lg border border-amber-500/60 bg-white/80 px-2 py-0.5 outline-none focus:ring-2 focus:ring-amber-500/30 dark:bg-neutral-900/80 ${className}`}
      />
    );
  }

  return (
    <span
      role='button'
      tabIndex={0}
      title={label ? `Edit ${label.toLowerCase()}` : 'Click to edit'}
      aria-label={label ? `${label}: ${displayValue || 'empty'}. Edit` : undefined}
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
      className={`relative inline-flex items-start gap-1 rounded transition-colors ${className}`}
      style={{
        cursor: 'text',
        // Always hint that the value is editable; stronger on hover/focus.
        borderBottom: hovered ? '1.5px dashed #b45309' : '1.5px dashed rgba(180,83,9,0.35)',
        borderRadius: '2px',
        paddingBottom: '1px',
        transition: 'border-color 0.15s'
      }}
    >
      {showLabel && label && value && <span className='text-stone-600 dark:text-stone-400'>{label}:</span>}
      <span className={!value ? 'italic text-stone-600 dark:text-stone-400' : ''}>
        {value ? displayValue : showLabel ? `Add ${label.toLowerCase()}` : placeholder}
      </span>
    </span>
  );
};

// ─── Inline editable tag list ────────────────────────────────────────────────
const InlineTagList = ({
  tags = [],
  onSave,
  placeholder = 'Add item...',
  icon: Icon,
  accentColor = 'amber',
  display = 'tags'
}) => {
  const [editingIdx, setEditingIdx] = useState(null);
  const [draftTag, setDraftTag] = useState('');
  const [addingNew, setAddingNew] = useState(false);
  const [newTagDraft, setNewTagDraft] = useState('');
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const colorMap = {
    amber: {
      bg: 'bg-amber-500/10',
      border: 'border-amber-500/20',
      text: 'text-amber-900',
      darkBg: 'dark:bg-amber-500/10',
      darkBorder: 'dark:border-amber-500/20',
      darkText: 'dark:text-amber-100',
      dot: 'bg-amber-400',
      inputBg: 'bg-amber-500/20',
      inputBorder: 'border-amber-500',
      inputText: 'text-amber-900',
      inputDarkBg: 'dark:bg-amber-500/30',
      inputDarkBorder: 'dark:border-amber-500',
      inputDarkText: 'dark:text-amber-100',
      addBorder: 'border-amber-500/60',
      addHoverBorder: 'hover:border-amber-500/50',
      addHoverText: 'hover:text-amber-700',
      addDarkHoverBorder: 'dark:hover:border-amber-500/50',
      addDarkHoverText: 'dark:hover:text-amber-400'
    },
    cyan: {
      bg: 'bg-stone-500/10',
      border: 'border-stone-500/20',
      text: 'text-stone-900',
      darkBg: 'dark:bg-stone-500/10',
      darkBorder: 'dark:border-stone-500/20',
      darkText: 'dark:text-stone-100',
      dot: 'bg-stone-400',
      inputBg: 'bg-stone-500/20',
      inputBorder: 'border-stone-500',
      inputText: 'text-stone-900',
      inputDarkBg: 'dark:bg-stone-500/30',
      inputDarkBorder: 'dark:border-stone-500',
      inputDarkText: 'dark:text-stone-100',
      addBorder: 'border-stone-500/60',
      addHoverBorder: 'hover:border-stone-500/50',
      addHoverText: 'hover:text-stone-600',
      addDarkHoverBorder: 'dark:hover:border-stone-500/50',
      addDarkHoverText: 'dark:hover:text-stone-400'
    },
    teal: {
      bg: 'bg-stone-500/10',
      border: 'border-stone-500/20',
      text: 'text-stone-900',
      darkBg: 'dark:bg-stone-500/10',
      darkBorder: 'dark:border-stone-500/20',
      darkText: 'dark:text-stone-100',
      dot: 'bg-stone-400',
      inputBg: 'bg-stone-500/20',
      inputBorder: 'border-stone-500',
      inputText: 'text-stone-900',
      inputDarkBg: 'dark:bg-stone-500/30',
      inputDarkBorder: 'dark:border-stone-500',
      inputDarkText: 'dark:text-stone-100',
      addBorder: 'border-stone-500/60',
      addHoverBorder: 'hover:border-stone-500/50',
      addHoverText: 'hover:text-stone-600',
      addDarkHoverBorder: 'dark:hover:border-stone-500/50',
      addDarkHoverText: 'dark:hover:text-stone-400'
    }
  };
  const c = colorMap[accentColor] || colorMap.amber;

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

  if (display === 'list') {
    return (
      <div className='space-y-1'>
        {tags.map((tag, i) =>
          editingIdx === i ? (
            <div key={i} className='flex items-start gap-2'>
              <span className={`size-1.5 rounded-full ${c.dot} flex-shrink-0 mt-1`} />
              <textarea
                autoFocus
                value={draftTag}
                onChange={(e) => setDraftTag(e.target.value)}
                onBlur={() => commitEdit(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    commitEdit(i);
                  }
                  if (e.key === 'Escape') {
                    setEditingIdx(null);
                  }
                }}
                className={`flex-1 min-w-0 bg-transparent border-none text-sm font-medium ${c.text} ${c.darkText} focus:outline-none resize-none`}
                style={{
                  minHeight: '2.5rem',
                  lineHeight: '1.5',
                  padding: 0
                }}
                rows={2}
              />
            </div>
          ) : (
            <div
              key={i}
              className='flex items-start gap-2 cursor-pointer w-full min-w-0'
              onClick={() => {
                setDraftTag(tag);
                setEditingIdx(i);
              }}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{
                borderBottom: hoveredIdx === i ? '1.5px dashed #f59e0b' : '1.5px dashed transparent',
                borderRadius: '2px',
                paddingBottom: '1px',
                transition: 'border-color 0.15s'
              }}
            >
              <span className={`size-1.5 rounded-full ${c.dot} flex-shrink-0 mt-1`} />
              <span className={`flex-1 min-w-0 text-sm ${c.text} ${c.darkText} whitespace-normal break-words`}>
                {tag}
              </span>
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  removeTag(i);
                }}
                className='flex items-center justify-center size-5 rounded-full bg-rose-500/20 text-rose-400 hover:bg-rose-500/40 shrink-0'
                aria-label={`Remove ${tag}`}
              >
                <FiX className='size-2.5' />
              </button>
            </div>
          )
        )}
        {addingNew ? (
          <div className='flex items-center gap-2'>
            <input
              autoFocus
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
              className={`flex-1 rounded-xl bg-slate-100 ${c.addBorder} px-3 py-1.5 text-xs text-slate-900 dark:bg-neutral-900 ${c.darkBorder} dark:text-white focus:outline-none focus:border-amber-500`}
            />
          </div>
        ) : (
          <button
            type='button'
            onClick={() => setAddingNew(true)}
            className={`inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-1.5 text-xs text-slate-500 ${c.addHoverBorder} ${c.addHoverText} dark:border-slate-600 dark:text-slate-400 ${c.addDarkHoverBorder} ${c.addDarkHoverText} transition-colors`}
          >
            <FiPlus className='size-3' /> Add
          </button>
        )}
      </div>
    );
  }

  return (
    <div className='flex flex-wrap gap-2 items-center'>
      {tags.map((tag, i) =>
        editingIdx === i ? (
          <input
            key={i}
            autoFocus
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
            className={`rounded-xl ${c.inputBorder} px-3 py-1.5 text-xs font-medium ${c.inputText} ${c.inputDarkBg} ${c.inputDarkBorder} ${c.inputDarkText} focus:outline-none w-32`}
          />
        ) : (
          <span
            key={i}
            className='inline-flex items-center gap-1 cursor-pointer'
            onClick={() => {
              setDraftTag(tag);
              setEditingIdx(i);
            }}
            onMouseEnter={() => setHoveredIdx(i)}
            onMouseLeave={() => setHoveredIdx(null)}
            style={{
              borderBottom: hoveredIdx === i ? '1.5px dashed #f59e0b' : '1.5px dashed transparent',
              borderRadius: '2px',
              paddingBottom: '1px',
              transition: 'border-color 0.15s'
            }}
          >
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs ${c.text} ${c.darkText} ${c.border} ${c.darkBorder}`}
            >
              <span className={`size-1.5 rounded-full ${c.dot}`} />
              {tag}
            </span>
            <button
              type='button'
              onClick={(e) => {
                e.stopPropagation();
                removeTag(i);
              }}
              className='ml-0.5 flex items-center justify-center size-4 rounded-full bg-rose-500/20 text-rose-400 hover:bg-rose-500/40'
              aria-label={`Remove ${tag}`}
            >
              <FiX className='size-2.5' />
            </button>
          </span>
        )
      )}
      {addingNew ? (
        <input
          autoFocus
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
          className='rounded-xl bg-slate-100 border border-amber-500/60 px-3 py-1.5 text-xs text-slate-900 dark:bg-neutral-900 dark:border-amber-500/60 dark:text-white focus:outline-none focus:border-amber-500 w-40'
        />
      ) : (
        <button
          type='button'
          onClick={() => setAddingNew(true)}
          className='inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-1.5 text-xs text-slate-500 hover:border-amber-500/50 hover:text-amber-700 dark:border-slate-600 dark:text-slate-400 dark:hover:border-amber-500/50 dark:hover:text-amber-400 transition-colors'
        >
          <FiPlus className='size-3' /> Add
        </button>
      )}
    </div>
  );
};

// ─── Inline editable quote list ──────────────────────────────────────────────
const InlineQuoteList = ({ quotes = [], onSave, author, copiedQuote, onCopy }) => {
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
    await onSave(quotes.filter((_, i) => i !== idx));
  };

  return (
    <div className='space-y-3'>
      {quotes.map((quote, idx) =>
        editingIdx === idx ? (
          <div key={idx} className='rounded-xl border border-amber-500/50 bg-white dark:bg-neutral-900 p-3'>
            <textarea
              autoFocus
              aria-label='Edit quote'
              rows={3}
              value={draftQuote}
              onChange={(e) => setDraftQuote(e.target.value)}
              onBlur={() => commitEdit(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setEditingIdx(null);
                }
              }}
              className='w-full rounded bg-transparent font-serif text-sm italic text-[#302821] dark:text-[#faf3e6] leading-relaxed focus-visible:outline-2 focus-visible:outline-[#d38b30] resize-none'
            />
            <div className='mt-2 flex justify-end gap-2'>
              <button
                type='button'
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => removeQuote(idx)}
                className='text-xs font-semibold text-rose-700 hover:underline dark:text-rose-300'
              >
                Remove
              </button>
              <button
                type='button'
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commitEdit(idx)}
                className='text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6]'
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div
            key={idx}
            className='group relative rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] dark:border-[#463f37] dark:bg-[#191a18] p-4 transition-all hover:border-[#d38b30]/60'
          >
            <button
              type='button'
              className='w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] rounded'
              onClick={() => {
                setDraftQuote(quote);
                setEditingIdx(idx);
              }}
            >
              <p className='font-serif text-sm sm:text-base italic text-[#302821] dark:text-[#faf3e6] leading-relaxed'>
                &ldquo;{quote}&rdquo;
              </p>
            </button>
            <div className='mt-2 flex items-center justify-between text-xs text-[#635648] dark:text-[#c9bbaa]'>
              <span className='text-[11px] font-medium text-[#8d422b] dark:text-[#f2b799]'>
                {author ? <>&mdash; {author}</> : ''}
              </span>
              <div className='flex items-center gap-3'>
                <button
                  type='button'
                  onClick={() => {
                    setDraftQuote(quote);
                    setEditingIdx(idx);
                  }}
                  className='inline-flex min-h-8 items-center gap-1 px-1.5 text-[11px] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 text-[#635648] hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] rounded dark:text-[#c9bbaa] dark:hover:text-[#88dbb6]'
                >
                  <FiEdit2 className='size-3' aria-hidden='true' /> Edit
                </button>
                {typeof onCopy === 'function' && (
                  <button
                    type='button'
                    onClick={() => onCopy(quote, idx)}
                    className='inline-flex min-h-8 items-center gap-1 px-1.5 text-[11px] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] rounded dark:hover:text-[#88dbb6]'
                    aria-label='Copy quote'
                  >
                    <FiCopy className='size-3' aria-hidden='true' />
                    {copiedQuote === idx ? 'Copied!' : 'Copy'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      )}
      {addingNew ? (
        <div className='rounded-xl border border-[#d38b30]/60 bg-[#fcf8ef] dark:bg-[#191a18] p-3'>
          <textarea
            autoFocus
            aria-label='New quote'
            rows={3}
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
            className='w-full rounded bg-transparent font-serif text-sm italic text-[#302821] dark:text-[#faf3e6] placeholder:text-[#635648]/75 dark:placeholder:text-[#c9bbaa]/75 leading-relaxed focus-visible:outline-2 focus-visible:outline-[#d38b30] resize-none'
          />
        </div>
      ) : (
        <button
          type='button'
          onClick={() => setAddingNew(true)}
          className='inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#dfd7c8] px-3 py-2 text-xs text-[#635648] hover:border-[#145b43] hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] transition-colors'
        >
          <FiPlus className='size-3' aria-hidden='true' /> Add Quote
        </button>
      )}
    </div>
  );
};

// ─── Similar book card (needs own hover/focus state) ────────────────────────
const SimilarBookCard = ({ title, idx, onSave, onRemove }) => (
  <div className='group flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 dark:bg-neutral-950/70 dark:border-neutral-800/80 p-3 text-xs text-slate-900 dark:text-neutral-200 hover:border-slate-300 dark:hover:border-neutral-700 transition-colors'>
    <div className='flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-amber-700 dark:text-amber-400 font-bold border border-slate-200 dark:bg-neutral-900 dark:border-neutral-800'>
      {idx + 1}
    </div>
    <InlineText
      value={title}
      onSave={onSave}
      className='font-medium flex-1'
      placeholder='Book title...'
      label='Similar book title'
    />
    <button
      type='button'
      onClick={onRemove}
      aria-label={`Remove ${title || 'similar book'}`}
      className='flex items-center justify-center size-7 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/30 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity shrink-0'
    >
      <FiX className='size-3.5' />
    </button>
  </div>
);

// ─── Inline image editor ────────────────────────────────────────────────────
const InlineImageEditor = ({ value, onSave, bookTitle = '' }) => {
  const [urlDraft, setUrlDraft] = useState(value || '');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const handleSave = async () => {
    setUploadError('');
    await onSave(urlDraft.trim());
  };

  const handleFileSelect = async (file) => {
    if (!file) return;
    setUploadError('');
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (bookTitle) formData.append('title', bookTitle);
      const res = await fetch('/api/admin/books/covers/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setUrlDraft(data.url);
      await onSave(data.url);
    } catch (e) {
      setUploadError(e.message || 'Could not upload cover image.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          handleFileSelect(item.getAsFile());
          break;
        }
      }
    }
  };

  return (
    <div className='space-y-2 p-3 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50/50 dark:bg-neutral-900/50'>
      <div className='flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-neutral-300'>
        <FiImage className='size-4 text-stone-600' />
        Cover Image
      </div>

      {/* Preview */}
      <div className='relative w-full aspect-[3/4] rounded-lg overflow-hidden bg-slate-100 dark:bg-neutral-900'>
        {urlDraft ? (
          <img
            src={urlDraft}
            alt='Cover preview'
            className='w-full h-full object-cover'
            onError={(e) => {
              e.target.style.display = 'none';
            }}
          />
        ) : (
          <div className='w-full h-full flex items-center justify-center text-slate-500 dark:text-neutral-500'>
            <span className='text-xs'>No image</span>
          </div>
        )}
        {uploading && (
          <div className='absolute inset-0 bg-black/50 flex items-center justify-center'>
            <div className='animate-spin rounded-full h-8 w-8 border-2 border-white border-t-transparent' />
          </div>
        )}
      </div>

      {/* URL Input */}
      <div className='space-y-1'>
        <label htmlFor='cover-image-url-input' className='text-xs text-slate-600 dark:text-neutral-400'>
          Image URL
        </label>
        <input
          id='cover-image-url-input'
          type='url'
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          onBlur={handleSave}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSave();
            }
          }}
          placeholder='https://example.com/cover.jpg'
          className='w-full rounded-lg border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500'
        />
      </div>

      {/* Upload / Drag-drop Zone */}
      <div
        role='button'
        tabIndex={0}
        aria-label='Upload cover image by dropping, pasting, or browsing files'
        className={`relative rounded-lg border-2 border-dashed ${
          dragActive ? 'border-stone-500 bg-stone-50 dark:bg-stone-900/20' : 'border-slate-300 dark:border-neutral-700'
        } p-4 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500`}
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        onPaste={handlePaste}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
      >
        <input
          ref={fileInputRef}
          type='file'
          accept='image/*'
          tabIndex={-1}
          aria-hidden='true'
          className='absolute inset-0 opacity-0 cursor-pointer'
          onChange={(e) => e.target.files[0] && handleFileSelect(e.target.files[0])}
        />
        <div className='flex flex-col items-center gap-2 text-center'>
          <FiUploadCloud className='size-6 text-slate-500 dark:text-neutral-500' />
          <span className='text-sm text-slate-600 dark:text-neutral-400'>Drag & drop, paste, or click to upload</span>
          <span className='text-xs text-slate-500 dark:text-neutral-400'>PNG, JPG, WebP · Max 5MB</span>
        </div>
      </div>
      {uploadError && (
        <p role='alert' className='text-xs font-medium text-rose-600 dark:text-rose-400'>
          {uploadError}
        </p>
      )}

      {/* Current URL display */}
      {value && <p className='text-xs text-slate-500 dark:text-neutral-400 truncate'>Current: {value}</p>}
    </div>
  );
};

// ─── Shared view helpers ──────────────────────────────────────────────────────
const EBOOK_FORMAT_RE = /e-?book|epub|pdf|kindle|mobi|azw|kfx/i;
const AUDIO_FORMAT_RE = /audio|audible/i;

/** The stored format with a matching icon; "physical" (the default) reads as "Print", never a guessed "Hardcover". */
const formatInfo = (fmt) => {
  const raw = String(fmt || '').trim();
  if (!raw || raw.toLowerCase() === 'physical') return { label: 'Print', Icon: FiBook };
  if (AUDIO_FORMAT_RE.test(raw))
    return { label: raw.toLowerCase() === 'audio' ? 'Audiobook' : raw, Icon: FiHeadphones };
  if (EBOOK_FORMAT_RE.test(raw)) return { label: raw.toLowerCase() === 'ebook' ? 'E-book' : raw, Icon: FiTablet };
  return { label: raw.charAt(0).toUpperCase() + raw.slice(1), Icon: FiBook };
};

/** Page count when known (no invented 300-page default). */
const pageCountOf = (book) => {
  const n = Number(book?.totalPages || book?.pages);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Reading progress in %, or null when the page count is unknown. */
const progressOf = (book) => {
  const pages = pageCountOf(book);
  if (!pages) return null;
  if (book.status === 'completed') return 100;
  return Math.min(100, Math.round(((book.currentPage || 0) / pages) * 100));
};

const STATUS_ORDER = ['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference'];
const STATUS_HELP = {
  wishlist: 'Want to read some day; not on the reading queue yet',
  shelved: 'In the library, no reading plans yet',
  queued: 'On the queue: one of the next books to read',
  reading: 'Currently reading',
  completed: 'Finished',
  reference: 'Kept to look things up in, not read cover to cover'
};

const TABLE_COLUMNS = [
  { key: 'title', label: 'Title & author' },
  { key: 'shelf', label: 'Shelf' },
  { key: 'format', label: 'Format' },
  { key: 'pages', label: 'Pages', align: 'right' },
  { key: 'progress', label: 'Progress' },
  { key: 'status', label: 'Status' },
  { key: 'rating', label: 'Rating' }
];

const shelfLabelOf = (id, collections = BOOK_SHELVES) => collections.find((s) => s.id === id)?.label || id || '—';

/** Cover sources in order of preference: stored immutable cover, remote URL fallback, then inline image. */
const coverSourcesOf = resolveCoverSources;

// Opens the book's file in the reader (new tab). Uses local file when reachable, or cloud R2 copy.
// A Study Book has no uploaded file at all -- its chapters are plain
// markdown, so it always goes to the markdown reader instead.
const readerHref = (book, preferCloud = false) =>
  book.bookKind === 'study_book'
    ? `/admin/books/study-read?bookId=${encodeURIComponent(book.id)}`
    : !preferCloud && !book.cloudKey && book.filePath
      ? `/admin/books/read?path=${encodeURIComponent(book.filePath)}`
      : `/admin/books/read?bookId=${encodeURIComponent(book.id)}`;
const ReadLink = ({ book, className, children, preferCloud = Boolean(book.cloudKey) }) => (
  <a
    href={readerHref(book, preferCloud)}
    target='_blank'
    rel='noopener noreferrer'
    onClick={(e) => e.stopPropagation()}
    className={className}
    title={
      book.bookKind === 'study_book'
        ? 'Read chapters'
        : book.cloudKey && preferCloud
          ? `Read from Cloud · ${book.cloudFileName}`
          : `Read ${book.fileFormat || 'file'} · ${book.filePath || book.cloudFileName}`
    }
  >
    {children}
  </a>
);

const findDropShelfAtPoint = (x, y) => {
  const el = document.elementFromPoint(x, y);
  const zone = el?.closest?.('[data-collection-dropzone], [data-shelf-dropzone]');
  if (!zone) return null;
  return zone.getAttribute('data-collection-dropzone') || zone.getAttribute('data-shelf-dropzone') || null;
};

const beginLongPressBookDrag = (event, book, callbacks) => {
  if (event.button !== undefined && event.button !== 0) return;
  // Let footer action buttons (Read, Open, Progress, Move, Delete) handle their own clicks.
  if (event.target?.closest?.('[data-book-actions]')) return;

  const startX = event.clientX;
  const startY = event.clientY;
  let lastX = startX;
  let lastY = startY;
  let dragActive = false;
  let activeTarget = null;
  let holdTimer = null;

  function onTouchMove(touchEvent) {
    if (dragActive) touchEvent.preventDefault();
  }

  function onScrollBeforeDrag() {
    if (!dragActive) cleanup();
  }

  function cleanup() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('scroll', onScrollBeforeDrag, true);
    if (dragActive) {
      document.body.style.userSelect = '';
      callbacks.onDragEnd();
    }
  }

  function onPointerMove(moveEvent) {
    lastX = moveEvent.clientX;
    lastY = moveEvent.clientY;
    if (!dragActive) {
      // User is scrolling or moving normally before hold completed: cancel long-press.
      if (Math.hypot(lastX - startX, lastY - startY) > 8) cleanup();
      return;
    }

    moveEvent.preventDefault?.();
    callbacks.onDragMove({ book, x: lastX, y: lastY });

    // Smooth edge auto-scroll when dragging near viewport top/bottom.
    if (lastY < 80) window.scrollBy(0, -14);
    else if (lastY > window.innerHeight - 80) window.scrollBy(0, 14);

    const shelfId = findDropShelfAtPoint(lastX, lastY);
    const validTarget = shelfId && shelfId !== book.shelf ? shelfId : null;
    if (validTarget !== activeTarget) {
      activeTarget = validTarget;
      callbacks.onTargetChange(validTarget);
    }
  }

  function onPointerUp() {
    const target = dragActive ? activeTarget : null;
    cleanup();
    if (target && target !== book.shelf) callbacks.onDrop(book, target);
  }

  holdTimer = setTimeout(() => {
    dragActive = true;
    document.body.style.userSelect = 'none';
    callbacks.onDragStart({ book, x: lastX, y: lastY });
    try {
      navigator.vibrate?.(20);
    } catch {
      // Ignore browsers without vibration support.
    }
  }, 280);

  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('scroll', onScrollBeforeDrag, true);
};

// Sentinel + fallback button for a lazily-revealed list: scrolling it into
// view reveals the next page, and the button covers browsers/assistive
// tech that don't fire the IntersectionObserver (or just prefer a click).
const LazyMore = ({ hasMore, remaining, sentinelRef, onShowMore }) =>
  hasMore && (
    <div ref={sentinelRef} className='flex justify-center py-4'>
      <button
        type='button'
        onClick={onShowMore}
        className='rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10'
      >
        Show {Math.min(remaining, 60)} more ({remaining} left)
      </button>
    </div>
  );

// Each shelf section gets its own reveal state -- calling useLazyReveal in
// the shelves .map() itself would break the Rules of Hooks, so this is its
// own component instead, one per collection.
const ShelfBooksGrid = ({ shelfBooks, resetKey, renderBookCard }) => {
  const { revealed, hasMore, sentinelRef, showMore } = useLazyReveal(shelfBooks.length, resetKey);
  return (
    <>
      <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
        {shelfBooks.slice(0, revealed).map((book) => renderBookCard(book, { TitleTag: 'h3' }))}
      </div>
      <LazyMore
        hasMore={hasMore}
        remaining={shelfBooks.length - revealed}
        sentinelRef={sentinelRef}
        onShowMore={showMore}
      />
    </>
  );
};

const BooksPage = ({ adminEmail }) => {
  const router = useRouter();
  const mobile = usePhoneLayout();
  const [status, setStatus] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [books, setBooks] = useState([]);
  const [booksLoading, setBooksLoading] = useState(true);
  const [booksError, setBooksError] = useState('');
  // Real, user-editable collections; BOOK_SHELVES (no "all") is just the fallback before they load.
  const [collections, setCollections] = useState(BOOK_SHELVES.filter((s) => s.id !== 'all'));
  const [manageCollectionsOpen, setManageCollectionsOpen] = useState(false);
  const [genresModalOpen, setGenresModalOpen] = useState(false);
  const [moveBookTarget, setMoveBookTarget] = useState(null);
  const [draggingBookId, setDraggingBookId] = useState(null);
  const [dropTargetShelf, setDropTargetShelf] = useState(null);
  const [pointerDrag, setPointerDrag] = useState(null); // { book, x, y }
  const dragStateRef = useRef(null);
  const suppressCardClickRef = useRef(false);
  const [lastLoadedAt, setLastLoadedAt] = useState(null);
  const [activeShelf, setActiveShelf] = useState('all');
  const [viewMode, setViewMode] = useState('shelves');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalMounted, setAddModalMounted] = useState(false);
  useEffect(() => {
    if (addModalOpen) setAddModalMounted(true);
  }, [addModalOpen]);
  const [addModalInitialMode, setAddModalInitialMode] = useState('book');
  const [editingBook, setEditingBook] = useState(null);
  const [updatePageInput, setUpdatePageInput] = useState('');
  const [progressError, setProgressError] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);
  const [activeDetailBook, setActiveDetailBook] = useState(null); // Studio Editorial Modal
  const [detailEditMode, setDetailEditMode] = useState(false);
  // A delayed response must never reopen a closed book or replace a new draft.
  const viewingBook = useRef(null);
  useEffect(() => {
    viewingBook.current = detailEditMode ? null : activeDetailBook?.id;
  }, [activeDetailBook?.id, detailEditMode]);
  const [detailSnapshot, setDetailSnapshot] = useState(null);
  const [detailSaving, setDetailSaving] = useState(false);
  const discardDialog = useRef(null);
  const [detailSaveError, setDetailSaveError] = useState('');
  const [detailPageInput, setDetailPageInput] = useState('');
  const [similarPage, setSimilarPage] = useState(0);
  const [confirmDeleteBook, setConfirmDeleteBook] = useState(null);
  const [readingConflict, setReadingConflict] = useState(null);
  const [resolvingReadingConflict, setResolvingReadingConflict] = useState(false);
  const [deletingBook, setDeletingBook] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [shelfMenuOpen, setShelfMenuOpen] = useState(false);
  const [brokenCovers, setBrokenCovers] = useState(() => new Set());
  const [tableSort, setTableSort] = useState({ key: 'title', dir: 'asc' });
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [copiedQuote, setCopiedQuote] = useState(null);
  const [importingMetadata, setImportingMetadata] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const metadataFileInputRef = useRef(null);
  const headerMenuRef = useRef(null);
  const shelfMenuRef = useRef(null);

  useEffect(() => {
    setSearch('');
    setEditingBook(null);
    setSelectedIds(new Set());
  }, [mobile]);

  // The book assistant's agent loop runs server-side, so it writes straight
  // to Supabase without going through this page's own setBooks -- without
  // this, an AI-made edit wouldn't show up here until a manual reload.
  useEffect(() => {
    const onBookAiChanged = (e) => {
      const { book, deletedId } = e.detail || {};
      if (deletedId) {
        setBooks((curr) => curr.filter((b) => b.id !== deletedId));
        setActiveDetailBook((curr) => (curr?.id === deletedId ? null : curr));
        return;
      }
      if (!book) return;
      setBooks((curr) =>
        curr.some((b) => b.id === book.id) ? curr.map((b) => (b.id === book.id ? book : b)) : [...curr, book]
      );
      if (!detailEditMode) setActiveDetailBook((curr) => (curr?.id === book.id ? book : curr));
    };
    window.addEventListener(BOOK_AI_CHANGED_EVENT, onBookAiChanged);
    return () => window.removeEventListener(BOOK_AI_CHANGED_EVENT, onBookAiChanged);
  }, [detailEditMode]);

  // Reading goal: set by the owner, remembered in this browser.
  const [readingGoal, setReadingGoal] = useState(25);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState('25');
  useEffect(() => {
    const saved = Number(window.localStorage.getItem('sb_books_reading_goal'));
    if (Number.isInteger(saved) && saved > 0) setReadingGoal(saved);
  }, []);
  const saveGoal = () => {
    const value = Math.round(Number(goalDraft));
    if (Number.isFinite(value) && value > 0 && value <= 1000) {
      setReadingGoal(value);
      try {
        window.localStorage.setItem('sb_books_reading_goal', String(value));
      } catch {
        // ignore: the goal just won't persist
      }
    }
    setEditingGoal(false);
  };

  // Confirmation toast (aria-live) with an optional Undo action.
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((next) => {
    clearTimeout(toastTimerRef.current);
    setToast(next);
    toastTimerRef.current = setTimeout(() => setToast(null), next?.undo ? 8000 : 4000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimerRef.current), []);
  // A message left by the book page (e.g. after removing a book there and coming back here).
  useEffect(() => {
    const message = takeBookFlash();
    if (message) showToast({ message });
  }, [showToast]);

  const openBookDetail = useCallback((book) => {
    setActiveDetailBook(book);
    setDetailEditMode(false);
    setDetailSnapshot(null);
    setDetailSaveError('');
    setDetailPageInput(String(book?.currentPage || 0));
    setSimilarPage(0);
  }, []);

  const dirty = Boolean(
    detailEditMode && detailSnapshot && JSON.stringify(activeDetailBook) !== JSON.stringify(detailSnapshot)
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const closeBookDetail = useCallback(() => {
    if (detailSaving) return;
    if (dirty) {
      discardDialog.current?.showModal();
      return;
    }
    setActiveDetailBook(null);
    setDetailEditMode(false);
    setDetailSnapshot(null);
    setDetailSaveError('');
  }, [dirty, detailSaving]);
  const editDetail = () => {
    setDetailSnapshot(activeDetailBook);
    setDetailSaveError('');
    setDetailEditMode(true);
    detailDialogRef.current?.scrollTo(0, 0);
  };
  const cancelEdit = () => {
    if (dirty) {
      discardDialog.current?.showModal();
      return;
    }
    setDetailEditMode(false);
    setDetailSnapshot(null);
    setDetailSaveError('');
  };

  // Record dialog focus: move focus in on open, keep Tab inside, return focus on close.
  const detailDialogRef = useRef(null);
  const detailReturnFocusRef = useRef(null);
  const detailOpenId = activeDetailBook?.id || null;
  useEffect(() => {
    if (!detailOpenId) return undefined;
    detailReturnFocusRef.current = document.activeElement;
    detailDialogRef.current?.querySelector('[data-autofocus]')?.focus();
    return () => {
      const back = detailReturnFocusRef.current;
      if (back && document.contains(back)) back.focus();
    };
  }, [detailOpenId]);
  useEffect(() => {
    if (!detailOpenId) return undefined;
    const onTab = (e) => {
      // Nested dialogs (delete confirm) manage their own focus.
      if (discardDialog.current?.open || e.key !== 'Tab' || confirmDeleteBook || !detailDialogRef.current) return;
      const focusable = [
        ...detailDialogRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ].filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!detailDialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onTab);
    return () => document.removeEventListener('keydown', onTab);
  }, [detailOpenId, confirmDeleteBook]);

  useEffect(() => {
    if (!activeDetailBook) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (confirmDeleteBook) {
          setConfirmDeleteBook(null);
          return;
        }
        if (discardDialog.current?.open || e.defaultPrevented) return;
        e.preventDefault();
        closeBookDetail();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDetailBook, closeBookDetail, confirmDeleteBook]);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onDocClick = (e) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target)) {
        setHeaderMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [headerMenuOpen]);

  useEffect(() => {
    if (!shelfMenuOpen) return;
    const onDocClick = (e) => {
      if (shelfMenuRef.current && !shelfMenuRef.current.contains(e.target)) {
        setShelfMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShelfMenuOpen(false);
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shelfMenuOpen]);

  // Sync with router query param if set (e.g. ?shelf=technical or ?status=wishlist)
  useEffect(() => {
    const id = String(router.query.shelf || 'all');
    const legacyStatus = statusShelves.some((group) => group.id === id);
    const requestedStatus = legacyStatus ? id : String(router.query.status || 'all');
    setStatus(statusShelves.some((group) => group.id === requestedStatus) ? requestedStatus : 'all');
    setActiveShelf(id === 'all' || collections.some((group) => group.id === id) ? id : 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- collections changes once, after the initial fetch
  }, [router.query.shelf, router.query.status]);

  // Shelf, view and search live in the URL (shareable, survive reload); the last view is also
  // remembered in this browser for visits without a ?view.
  const updateUrl = (patch) => {
    const query = { ...router.query, ...patch };
    Object.keys(query).forEach((key) => {
      if (query[key] === '' || query[key] == null) delete query[key];
    });
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  };
  const changeView = (mode) => {
    setEditingBook(null);
    setSelectedIds(new Set());
    setViewMode(mode);
    try {
      window.localStorage.setItem(mobile ? 'sb_books_phone_view' : 'sb_books_view', mode);
    } catch {
      // The selected view still applies to this page.
    }
    updateUrl({ view: mode });
  };
  const changeFilters = (shelfId, nextStatus) => {
    setEditingBook(null);
    setSelectedIds(new Set());
    setActiveShelf(shelfId);
    setStatus(nextStatus);
    updateUrl({ shelf: shelfId === 'all' ? '' : shelfId, status: nextStatus === 'all' ? '' : nextStatus });
  };
  const changeShelf = (id) => changeFilters(id, status);
  const changeStatus = (id) => changeFilters(activeShelf, id);
  const resetFilters = () => changeFilters('all', 'all');
  useEffect(() => {
    if (!router.isReady) return;
    const fromUrl = String(router.query.view || '');
    let fromStorage = '';
    try {
      fromStorage = window.localStorage.getItem(mobile ? 'sb_books_phone_view' : 'sb_books_view') || '';
    } catch {
      /* Storage unavailable */
    }
    const mode = [fromUrl, fromStorage].find(
      (m) => ['shelves', 'grid', 'table'].includes(m) || (mobile && m === 'list')
    );
    setViewMode(mode || (mobile ? 'grid' : 'shelves'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read the URL once when it becomes available
  }, [router.isReady, mobile]);

  // Keyboard shortcuts: "/" search (Ctrl+K scoped to books), "n" new book, 1/2/3 switch view. Ignored while typing or in a dialog.
  const anyDialogOpen = Boolean(activeDetailBook || addModalOpen || confirmDeleteBook || readingConflict);
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || anyDialogOpen || document.querySelector('dialog[open]')) return;
      const el = e.target;
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === '/') {
        e.preventDefault();
        if (mobile) document.getElementById('library-search-trigger')?.click();
        else {
          const input = document.getElementById('desktop-library-search');
          if (input) input.focus();
          else openAdminSearch({ query: 'b: ' });
        }
      } else if (e.key === 'n') {
        e.preventDefault();
        if (mobile) document.getElementById('library-add-trigger')?.click();
        else {
          setAddModalInitialMode('book');
          setAddModalOpen(true);
        }
      } else if (/^[1-4]$/.test(e.key)) {
        const mode = (mobile ? views.map(([key]) => key) : ['shelves', 'grid', 'table'])[Number(e.key) - 1];
        if (mode) changeView(mode);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // The delete dialog closes on Escape even when no record is open.
  useEffect(() => {
    if (!confirmDeleteBook || activeDetailBook) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !deletingBook) setConfirmDeleteBook(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDeleteBook, activeDetailBook, deletingBook]);

  useEffect(() => {
    if (!readingConflict) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !resolvingReadingConflict) setReadingConflict(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [readingConflict, resolvingReadingConflict]);

  const refreshBooks = async () => {
    setBooksLoading(true);
    try {
      setBooksError('');
      setBooks(await fetchBooks());
      setLastLoadedAt(new Date());
    } catch (error) {
      setBooksError('Check your connection and reload the library. Your saved books are unchanged.');
    } finally {
      setBooksLoading(false);
    }
  };

  useEffect(() => {
    refreshBooks();
  }, []);

  const refreshCollections = () =>
    fetchCollections()
      .then(setCollections)
      .catch(() => {});
  useEffect(() => {
    refreshCollections();
  }, []);

  // Which books have a file that can be opened right now (device connected, running locally).
  const [availablePaths, setAvailablePaths] = useState(() => new Set());
  const canRead = (book) => book.cloudKey || book.bookKind === 'study_book' || availablePaths.has(book.filePath);
  const filePathsKey = books
    .map((b) => b.filePath)
    .filter((path) => path && !path.startsWith('picked://'))
    .join('\n');
  useEffect(() => {
    setAvailablePaths(new Set());
    if (!filePathsKey) return undefined;
    let cancelled = false;
    fetch('/api/admin/books/library/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
      body: JSON.stringify({ paths: filePathsKey.split('\n') })
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.ok) return;
        setAvailablePaths(new Set(data.available));
      })
      .catch(() => {
        // Cloud and study books remain readable without local storage.
      });
    return () => {
      cancelled = true;
    };
  }, [filePathsKey]);

  const matchesShelf = (book, id) => {
    if (id === 'available') return canRead(book);
    if (id === 'reading' || id === 'completed' || id === 'wishlist') return book.status === id;
    return id === 'all' || book.shelf === id;
  };
  const isPaperBook = (book) => formatInfo(book.format).Icon === FiBook && !book.fileFormat;
  const term = search.trim().toLowerCase();
  const filteredBooks = books.filter(
    (book) =>
      matchesShelf(book, activeShelf) &&
      matchesShelf(book, status) &&
      (formatFilter === 'all' || (formatFilter === 'paper' ? isPaperBook(book) : book.fileFormat === formatFilter)) &&
      (!term ||
        [book.title, book.author, book.genre].some((text) =>
          String(text || '')
            .toLowerCase()
            .includes(term)
        ))
  );
  const statusFilter = status !== 'all';
  // Changes whenever the filtered set should be, so grid/table lazy reveal restarts from the top.
  const filterSignature = `${activeShelf}|${status}|${formatFilter}|${term}`;
  // File types actually present in the library, plus Paper books when present.
  const availableFormats = [...new Set(books.map((b) => b.fileFormat).filter(Boolean))].sort();
  const hasPaperBooks = books.some(isPaperBook);

  // Telemetry Metrics
  const totalBooksCount = books.length;
  // Records carry no completion date, so this is an all-time count against a goal the owner sets
  // (not a per-year "challenge", which the data can't support).
  const completedCount = books.filter((b) => b.status === 'completed').length;
  const goalPercentage = readingGoal > 0 ? Math.min(100, Math.round((completedCount / readingGoal) * 100)) : 0;
  const readingNow = books.find((book) => book.status === 'reading' && Boolean(book.cloudKey));
  const nextBook = readingNow || books.find((book) => book.status === 'queued' && Boolean(book.cloudKey));

  // The page failed to load at all (as opposed to a failed action on a loaded library).
  const loadFailed = Boolean(booksError) && books.length === 0;
  const libraryReady = books.length > 0 || (!booksLoading && !booksError);

  // Live counts for the admin sidebar's shelf links. Wishlist counts by status, every other
  // key by collection (shelf), since wishlist is a reading status, never a collection.
  const shelfCounts = libraryReady
    ? {
        all: books.length,
        wishlist: books.filter((b) => b.status === 'wishlist').length,
        ...Object.fromEntries(
          collections.filter((c) => c.id !== 'all').map((c) => [c.id, books.filter((b) => b.shelf === c.id).length])
        )
      }
    : null;

  // Same rule as the cards' format label, so the tile and the cards always agree.
  const ebookCount = books.filter((b) => formatInfo(b.format).Icon === FiTablet).length;
  const audiobookCount = books.filter((b) => formatInfo(b.format).Icon === FiHeadphones).length;
  const physicalCount = Math.max(0, totalBooksCount - ebookCount - audiobookCount);
  const physicalPercent = totalBooksCount > 0 ? Math.round((physicalCount / totalBooksCount) * 100) : 0;
  const ebookPercent = totalBooksCount > 0 ? 100 - physicalPercent : 0;

  // Genre distribution counts
  const genreCounts = {};
  // Books can carry several comma-separated genres; count each tag (so totals can exceed the book count).
  books.forEach((b) => {
    const tags = String(b.genre || '')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
    (tags.length ? tags : ['Uncategorised']).forEach((g) => {
      genreCounts[g] = (genreCounts[g] || 0) + 1;
    });
  });
  const genreTagTotal = Object.values(genreCounts).reduce((sum, c) => sum + c, 0);
  const genreColors = ['bg-amber-600', 'bg-amber-400', 'bg-stone-500', 'bg-stone-400', 'bg-stone-300'];
  const sortedGenres = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]);
  const topGenres = sortedGenres.slice(0, 4);
  const otherGenresCount = sortedGenres.slice(4).reduce((sum, [, c]) => sum + c, 0);
  const otherGenresDistinct = Math.max(0, sortedGenres.length - 4);
  // The long tail is one grey segment in the bar and a "+N more" note, not a dominant "Other" entry.
  const displayGenres =
    otherGenresCount > 0 ? [...topGenres, [`+${otherGenresDistinct} more`, otherGenresCount]] : topGenres;

  const startProgress = (book) => {
    setProgressError('');
    setEditingBook(book.id);
    setUpdatePageInput(String(book.currentPage || 0));
  };
  const handleUpdateProgress = async (bookId) => {
    if (savingProgress) return;
    const page = Number(updatePageInput);
    if (isNaN(page) || page < 0) return;
    const target = books.find((book) => book.id === bookId);
    setProgressError('');
    setSavingProgress(true);
    const safePage = Math.min(page, target?.totalPages || target?.pages || page);
    try {
      const updated = await updatePersistedBook(bookId, { currentPage: safePage });
      setBooks((current) => current.map((book) => (book.id === bookId ? updated : book)));
      setEditingBook(null);
      setUpdatePageInput('');
      if (viewingBook.current === bookId) setActiveDetailBook(updated);
      showToast({ message: `Progress saved to page ${updated.currentPage}.` });
    } catch (error) {
      setProgressError('Couldn’t save this page. Check your connection and try again.');
    } finally {
      setSavingProgress(false);
    }
  };

  const STATUS_LABELS = {
    wishlist: 'Wishlist',
    shelved: 'On shelf',
    queued: 'Queued',
    reading: 'Reading',
    completed: 'Completed',
    reference: 'Reference'
  };

  // One click changes a status, so every change gets a short-lived "Undo".
  // Only one book may be in "reading" at a time: switching opens a clear
  // confirmation popup asking what to do with the current book.
  const handleUpdateBookStatus = async (bookId, newStatus, { isUndo = false, skipConflictCheck = false } = {}) => {
    const before = books.find((book) => book.id === bookId);
    // Undo runs from an earlier render where `books` still shows the old status, so it skips this check.
    if (!before || (!isUndo && before.status === newStatus)) return;
    if (newStatus === 'reading' && !isUndo && !skipConflictCheck) {
      const currentReading = books.find((book) => book.id !== bookId && book.status === 'reading');
      if (currentReading) {
        setReadingConflict({
          targetBook: before,
          currentBook: currentReading,
          nextStatusForCurrent: 'queued'
        });
        return;
      }
    }
    try {
      const updated = await updatePersistedBook(bookId, { status: newStatus });
      setBooks((current) => current.map((book) => (book.id === bookId ? updated : book)));
      if (viewingBook.current === bookId) setActiveDetailBook(updated);
      showToast(
        isUndo
          ? { message: `Status restored to ${STATUS_LABELS[updated.status] || updated.status}.` }
          : {
              message: `“${before.title}” moved to ${STATUS_LABELS[updated.status] || updated.status}.`,
              undo: () => handleUpdateBookStatus(bookId, before.status, { isUndo: true })
            }
      );
    } catch (error) {
      showToast({ message: `Couldn't change the status of “${before.title}”. Try again.` });
    }
  };

  const resolveReadingConflict = async (previousBookNewStatus) => {
    if (!readingConflict || resolvingReadingConflict) return;
    const { targetBook, currentBook } = readingConflict;
    setResolvingReadingConflict(true);
    try {
      const [updatedPrevious, updatedTarget] = await Promise.all([
        updatePersistedBook(currentBook.id, { status: previousBookNewStatus }),
        updatePersistedBook(targetBook.id, { status: 'reading' })
      ]);
      setBooks((current) =>
        current.map((book) =>
          book.id === updatedPrevious.id ? updatedPrevious : book.id === updatedTarget.id ? updatedTarget : book
        )
      );
      if (viewingBook.current === updatedTarget.id) setActiveDetailBook(updatedTarget);
      else if (viewingBook.current === updatedPrevious.id) setActiveDetailBook(updatedPrevious);
      setReadingConflict(null);
      showToast({
        message: `“${currentBook.title}” moved to ${STATUS_LABELS[previousBookNewStatus] || previousBookNewStatus}. Now reading “${targetBook.title}”.`
      });
    } catch {
      showToast({ message: 'Could not switch reading books. Please try again.' });
    } finally {
      setResolvingReadingConflict(false);
    }
  };

  const handleDelete = (bookId, title) => {
    setConfirmDeleteBook({ id: bookId, title: title || 'this book' });
  };

  // ─── Book options menu (⋮) actions ───
  const openBookEditor = (book) => {
    openBookDetail(book);
    setDetailSnapshot(book);
    setDetailEditMode(true);
  };

  // Phones get the system share sheet; elsewhere the link is copied.
  const shareBook = async (book) => {
    const url = `${window.location.origin}/admin/books/${encodeURIComponent(book.id)}`;
    if (mobile && navigator.share) {
      try {
        await navigator.share({
          title: book.title,
          text: book.author ? `${book.title} by ${book.author}` : book.title,
          url
        });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast({ message: `Link to “${book.title}” copied.` });
    } catch {
      showToast({ message: `Couldn’t copy the link. It is ${url}` });
    }
  };

  // Same { books: [...] } shape that "Import metadata" reads, so the file can be imported again.
  const exportBook = (book) => {
    const blob = new Blob([JSON.stringify({ books: [book] }, null, 2)], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = `book-${coverSlug(book.title) || book.id}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const renderBookMenu = (book, props = {}) => (
    <BookOptionsMenu
      book={book}
      onEdit={openBookEditor}
      onMove={setMoveBookTarget}
      onRemoveFromWishlist={(target) => handleUpdateBookStatus(target.id, 'shelved')}
      onShare={shareBook}
      onExport={exportBook}
      onDelete={(target) => handleDelete(target.id, target.title)}
      {...props}
    />
  );

  const confirmDelete = async () => {
    if (!confirmDeleteBook) return;
    setDeletingBook(true);
    const ids = confirmDeleteBook.ids || [confirmDeleteBook.id];
    try {
      // Sequential so a failure stops with an accurate picture of what was removed.
      const removed = new Set();
      try {
        for (const id of ids) {
          await deletePersistedBook(id);
          removed.add(id);
        }
      } finally {
        setBooks((current) => current.filter((book) => !removed.has(book.id)));
        setSelectedIds((current) => new Set([...current].filter((id) => !removed.has(id))));
      }
      if (activeDetailBook && ids.includes(activeDetailBook.id)) {
        setActiveDetailBook(null);
        setDetailEditMode(false);
        setDetailSnapshot(null);
      }
      showToast({
        message: confirmDeleteBook.ids
          ? `${ids.length} book${ids.length === 1 ? '' : 's'} removed from the library.`
          : `“${confirmDeleteBook.title}” removed from the library.`
      });
      setConfirmDeleteBook(null);
    } catch (error) {
      if (activeDetailBook) setDetailSaveError('Couldn’t remove this book. Check your connection and try again.');
      else setBooksError('Could not finish removing books. Reload the library to check which books remain.');
      setConfirmDeleteBook(null);
    } finally {
      setDeletingBook(false);
    }
  };

  const handleCopyQuote = (quoteText, idx = 'banner') => {
    if (navigator?.clipboard) {
      navigator.clipboard
        .writeText(quoteText)
        .then(() => {
          setCopiedQuote(idx);
          setTimeout(() => setCopiedQuote(null), 2200);
        })
        .catch(() => setBooksError('Could not copy the quote.'));
    }
  };

  const handleDetailSave = async () => {
    if (!activeDetailBook || detailSaving) return false;
    if (!activeDetailBook.title?.trim() || !activeDetailBook.author?.trim()) {
      setDetailSaveError('Enter both a title and an author before saving.');
      return false;
    }
    setDetailSaving(true);
    setDetailSaveError('');
    try {
      // Preserve unrelated updates made while this record was open.
      const edits = Object.fromEntries(
        Object.entries(activeDetailBook).filter(
          ([key, value]) => JSON.stringify(value) !== JSON.stringify(detailSnapshot?.[key])
        )
      );
      if (!Object.keys(edits).length) {
        cancelEdit();
        return true;
      }
      const updated = await updatePersistedBook(activeDetailBook.id, edits);
      setBooks((current) =>
        edits.shelf !== undefined
          ? applyBookCollectionMove(current, updated)
          : current.map((book) => (book.id === activeDetailBook.id ? updated : book))
      );
      setActiveDetailBook(updated);
      setDetailPageInput(String(updated?.currentPage || 0));
      setDetailSnapshot(null);
      setDetailEditMode(false);
      showToast({ message: 'Changes saved.' });
      return true;
    } catch (error) {
      detailDialogRef.current?.scrollTo(0, 0);
      setDetailSaveError(
        'Couldn’t save this book. Your edits are still here. Check your connection and try Save again.'
      );
      return false;
    } finally {
      setDetailSaving(false);
    }
  };

  const handleImportMetadata = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportingMetadata(true);
    setBooksError('');
    setImportMessage('');
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a JSON file smaller than 2 MB.');
      const parsedFile = JSON.parse(await file.text());
      const booksToImport = Array.isArray(parsedFile) ? parsedFile : parsedFile?.books;
      if (!Array.isArray(booksToImport) || booksToImport.length === 0) {
        throw new Error('The selected file must contain a non-empty books array.');
      }
      const response = await fetch('/api/admin/books/sync-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ books: booksToImport })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Could not import book metadata.');
      setImportMessage(
        `${file.name}: imported ${payload.added} new and updated ${payload.updated} existing book${payload.updated === 1 ? '' : 's'}.`
      );
      await refreshBooks();
    } catch (error) {
      setBooksError(
        error instanceof SyntaxError
          ? 'The selected file is not valid JSON.'
          : error instanceof TypeError
            ? 'Import failed. Check your connection and choose the file again.'
            : error.message
      );
    } finally {
      setImportingMetadata(false);
    }
  };

  // 4-state status capsule helper (compact, tight padding)
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return (
          <span className='h-5 inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-400 px-2 text-[11px] font-bold leading-normal text-emerald-800 dark:bg-emerald-900/40 dark:border-emerald-500/50 dark:text-emerald-200'>
            <FiCheck className='size-3 shrink-0' /> Completed
          </span>
        );
      case 'reading':
        return (
          <span className='h-5 inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-400 px-2 text-[11px] font-bold leading-none text-amber-800 dark:bg-amber-900/40 dark:border-amber-500/50 dark:text-amber-200'>
            <FiBookOpen className='size-3 shrink-0' /> Reading
          </span>
        );
      case 'queued':
        return (
          <span className='h-5 inline-flex items-center gap-1 rounded-full bg-stone-100 border border-stone-400 px-2 text-[11px] font-bold leading-normal text-stone-800 dark:bg-stone-800 dark:border-stone-500/50 dark:text-stone-200'>
            <FiClock className='size-3 shrink-0' /> Queued
          </span>
        );
      case 'shelved':
        return (
          <span className='h-5 inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2 text-[11px] font-bold leading-normal text-stone-700 dark:bg-transparent dark:border-stone-500/60 dark:text-stone-300'>
            <FiBook className='size-3 shrink-0' /> On shelf
          </span>
        );
      case 'wishlist':
        return (
          <span className='h-5 inline-flex items-center gap-1 rounded-full border border-dashed border-stone-400 bg-white px-2 text-[11px] font-bold leading-normal text-stone-700 dark:bg-transparent dark:border-stone-500/60 dark:text-stone-300'>
            <FiBookmark className='size-3 shrink-0' /> Wishlist
          </span>
        );
      case 'reference':
      default:
        return (
          <span className='h-5 inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-400 px-2 text-[11px] font-bold leading-normal text-slate-800 dark:bg-slate-800 dark:border-slate-500/50 dark:text-slate-200'>
            <FiBookmark className='size-3 shrink-0' /> Reference
          </span>
        );
    }
  };

  // Cover image resolver
  const renderCardCover = (book, heightClass = 'h-28') => {
    // Try each cover source in turn (local file, then online URL); fall back to a typeset cover.
    const src = coverSourcesOf(book).find((candidate) => !brokenCovers.has(candidate));
    if (src) {
      return (
        <div
          className={`relative overflow-hidden rounded-xl bg-stone-200 shadow-md ring-1 ring-stone-900/10 shrink-0 dark:bg-stone-800 dark:ring-white/10 ${heightClass}`}
        >
          <img
            key={src}
            src={src}
            alt=''
            loading='lazy'
            className={`w-full object-cover rounded-xl ${heightClass}`}
            onError={() => {
              setBrokenCovers((prev) => {
                const next = new Set(prev);
                next.add(src);
                return next;
              });
            }}
          />
        </div>
      );
    }
    return (
      <div
        className={`relative flex flex-col justify-between p-2 rounded-lg bg-gradient-to-br from-amber-800 to-stone-950 ${heightClass} shrink-0`}
      >
        {/* Small card covers have room for the title and author only. */}
        {heightClass !== 'h-28' && (
          <span className='text-[11px] font-sans font-bold text-amber-100 line-clamp-1'>
            {book.genre ? book.genre.split(',')[0].trim() : ''}
          </span>
        )}
        <div
          className={`min-h-0 font-bold text-white line-clamp-4 leading-tight break-words ${
            heightClass === 'h-28' ? 'font-sans text-[11px]' : 'font-serif text-sm'
          }`}
        >
          {book.title.split(':')[0]}
        </div>
        <span className='text-[11px] font-sans font-medium text-white line-clamp-1'>{book.author || ''}</span>
      </div>
    );
  };

  // ─── Table sorting and bulk actions ─────────────────────────────────────────
  const sortValueOf = (book, key) => {
    switch (key) {
      case 'shelf':
        return shelfLabelOf(book.shelf, collections).toLowerCase();
      case 'format':
        return formatInfo(book.format).label.toLowerCase();
      case 'pages':
        return pageCountOf(book);
      case 'progress':
        return progressOf(book) ?? -1;
      case 'status':
        return STATUS_ORDER.indexOf(book.status);
      case 'rating':
        return Number(book.rating) || 0;
      default:
        return String(book.title || '').toLowerCase();
    }
  };
  const sortedTableBooks = [...filteredBooks].sort((a, b) => {
    const x = sortValueOf(a, tableSort.key);
    const y = sortValueOf(b, tableSort.key);
    const order = x < y ? -1 : x > y ? 1 : 0;
    return tableSort.dir === 'asc' ? order : -order;
  });
  // Grid and table render one flat list each; reveal it a page at a time
  // instead of mounting thousands of cards/rows up front.
  const gridLazy = useLazyReveal(filteredBooks.length, filterSignature);
  const tableLazy = useLazyReveal(sortedTableBooks.length, `${filterSignature}|${tableSort.key}|${tableSort.dir}`);

  const handleBulkStatus = async (status) => {
    const ids = [...selectedIds];
    if (status === 'reading' && ids.length > 1) {
      showToast({ message: 'Only one book can be set to Reading at a time. Queue the others instead.' });
      return;
    }
    if (status === 'reading' && ids.length === 1) {
      await handleUpdateBookStatus(ids[0], 'reading');
      return;
    }
    const before = books.filter((b) => ids.includes(b.id)).map((b) => ({ id: b.id, status: b.status }));
    try {
      const updated = await Promise.all(ids.map((id) => updatePersistedBook(id, { status })));
      setBooks((current) => current.map((book) => updated.find((u) => u.id === book.id) || book));
      showToast({
        message: `${ids.length} book${ids.length === 1 ? '' : 's'} moved to ${STATUS_LABELS[status]}.`,
        undo: async () => {
          const restored = await Promise.all(before.map((x) => updatePersistedBook(x.id, { status: x.status })));
          setBooks((current) => current.map((book) => restored.find((u) => u.id === book.id) || book));
          showToast({ message: 'Statuses restored.' });
        }
      });
    } catch (error) {
      setBooksError('Some status changes failed. Reload the library before trying again.');
    }
  };

  const moveBookToCollection = useCallback(
    async (book, targetShelfId) => {
      const validation = validateMoveToCollection(book, targetShelfId, collections);
      if (!validation.ok) {
        showToast({ message: validation.message });
        throw new Error(validation.message);
      }
      if (validation.noop) return;

      const previousBooks = books;
      const previousShelf = book.shelf;
      const optimisticBook = { ...book, shelf: validation.targetId };
      setBooks((current) => applyBookCollectionMove(current, optimisticBook));
      setActiveDetailBook((current) =>
        current?.id === book.id ? { ...current, shelf: validation.targetId } : current
      );

      try {
        const updated = await updatePersistedBook(book.id, { shelf: validation.targetId });
        setBooks((current) => applyBookCollectionMove(current, updated));
        setActiveDetailBook((current) => (current?.id === book.id ? updated : current));
        showToast({
          message: `Moved “${book.title}” to ${validation.targetLabel}.`,
          undo: async () => {
            const restored = await updatePersistedBook(book.id, { shelf: previousShelf });
            setBooks((current) => applyBookCollectionMove(current, restored));
            setActiveDetailBook((current) => (current?.id === book.id ? restored : current));
            showToast({ message: `Restored “${book.title}” to ${shelfLabelOf(previousShelf, collections)}.` });
          }
        });
      } catch (err) {
        setBooks(previousBooks);
        setActiveDetailBook((current) => (current?.id === book.id ? { ...current, shelf: previousShelf } : current));
        const message = err?.message || 'Could not move book to that collection.';
        showToast({ message });
        throw new Error(message);
      }
    },
    [books, collections, showToast]
  );

  useEffect(() => {
    const onMoveBookEvent = (event) => {
      const { bookId, shelfId } = event.detail || {};
      const targetBook = books.find((entry) => entry.id === bookId);
      if (targetBook && shelfId) moveBookToCollection(targetBook, shelfId).catch(() => {});
    };
    window.addEventListener(MOVE_BOOK_EVENT, onMoveBookEvent);
    return () => window.removeEventListener(MOVE_BOOK_EVENT, onMoveBookEvent);
  }, [books, moveBookToCollection]);

  const startLongPressDrag = useCallback(
    (event, book) => {
      beginLongPressBookDrag(event, book, {
        onDragStart: ({ book: nextBook, x, y }) => {
          suppressCardClickRef.current = true;
          dragStateRef.current = { book: nextBook, activeTarget: null };
          setDraggingBookId(nextBook.id);
          setPointerDrag({ book: nextBook, x, y });
        },
        onDragMove: ({ book: nextBook, x, y }) => {
          setPointerDrag({ book: nextBook, x, y });
        },
        onTargetChange: (validTarget) => {
          if (dragStateRef.current) dragStateRef.current.activeTarget = validTarget;
          setDropTargetShelf(validTarget);
          window.dispatchEvent(new CustomEvent('sb:book-drag-hover', { detail: { shelfId: validTarget } }));
        },
        onDragEnd: () => {
          dragStateRef.current = null;
          setDraggingBookId(null);
          setDropTargetShelf(null);
          setPointerDrag(null);
          window.dispatchEvent(new CustomEvent('sb:book-drag-hover', { detail: { shelfId: null } }));
          // Clear click suppression shortly after pointerup if no synthetic click fired.
          setTimeout(() => {
            suppressCardClickRef.current = false;
          }, 200);
        },
        onDrop: (droppedBook, target) => {
          moveBookToCollection(droppedBook, target).catch(() => {});
        }
      });
    },
    [moveBookToCollection]
  );

  const handleBulkShelf = async (shelf) => {
    const ids = [...selectedIds];
    const before = books.filter((b) => ids.includes(b.id)).map((b) => ({ id: b.id, shelf: b.shelf }));
    const label = shelfLabelOf(shelf, collections);
    try {
      const updated = await Promise.all(ids.map((id) => updatePersistedBook(id, { shelf })));
      setBooks((current) => current.map((book) => updated.find((u) => u.id === book.id) || book));
      showToast({
        message: `${ids.length} book${ids.length === 1 ? '' : 's'} moved to ${label}.`,
        undo: async () => {
          const restored = await Promise.all(before.map((x) => updatePersistedBook(x.id, { shelf: x.shelf })));
          setBooks((current) => current.map((book) => restored.find((u) => u.id === book.id) || book));
          showToast({ message: 'Collections restored.' });
        }
      });
    } catch (error) {
      setBooksError('Some collection changes failed. Reload the library before trying again.');
    }
  };

  // ─── Shared card, actions and progress form (one set for all three views) ───
  const renderRating = (book) =>
    Number(book.rating) > 0 ? (
      <span className='inline-flex items-center gap-1 text-xs font-semibold text-stone-800 dark:text-stone-200'>
        <FiStar className='size-3.5 fill-amber-400 text-amber-600' aria-hidden='true' />
        <span className='tabular-nums'>{Number(book.rating)}</span>
        <span className='sr-only'> out of 5</span>
      </span>
    ) : (
      <span className='text-xs text-stone-600 dark:text-stone-400'>Unrated</span>
    );

  const actionClass =
    'inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-white';

  const renderProgressForm = (book) => {
    const pages = pageCountOf(book);
    return (
      <form
        className='flex flex-wrap w-full items-center gap-1.5'
        onSubmit={(e) => {
          e.preventDefault();
          handleUpdateProgress(book.id);
        }}
      >
        <label htmlFor={`progress-${book.id}`} className='sr-only'>
          Current page of {book.title}
        </label>
        <input
          id={`progress-${book.id}`}
          required
          inputMode='numeric'
          disabled={savingProgress}
          type='number'
          min='0'
          max={pages || undefined}
          autoFocus
          value={updatePageInput}
          onChange={(e) => setUpdatePageInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditingBook(null);
            }
          }}
          className='h-11 w-20 rounded-lg border border-stone-300 bg-white px-2 text-sm tabular-nums text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-stone-700 dark:bg-stone-900 dark:text-white'
        />
        {pages > 0 && <span className='text-xs text-stone-600 dark:text-stone-400'>of {pages}</span>}
        <button
          type='submit'
          disabled={savingProgress}
          className='ml-auto min-h-11 rounded-lg bg-emerald-800 px-3 text-sm font-bold text-white disabled:opacity-60'
        >
          {savingProgress ? 'Saving…' : progressError ? 'Retry' : 'Save page'}
        </button>
        <button
          type='button'
          onClick={() => setEditingBook(null)}
          disabled={savingProgress}
          aria-label='Cancel progress update'
          className='grid size-11 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
        >
          <FiX className='size-4' />
        </button>
        {progressError && (
          <p className='w-full text-sm text-rose-800 dark:text-rose-300' role='alert'>
            {progressError}
          </p>
        )}
      </form>
    );
  };

  const renderBookActions = (book, { compact = false } = {}) => {
    if (editingBook === book.id) return renderProgressForm(book);
    return (
      <div className={`flex items-center gap-0.5 ${compact ? '' : 'w-full'}`}>
        {canRead(book) && (
          <ReadLink book={book} className={`${actionClass} text-emerald-800 dark:text-emerald-400`}>
            <FiBookOpen className='size-3.5' aria-hidden='true' /> Read
          </ReadLink>
        )}
        <button
          type='button'
          onClick={() => openBookDetail(book)}
          className={actionClass}
          aria-label={compact ? `Open ${book.title}` : undefined}
        >
          <FiMaximize2 className='size-3.5' aria-hidden='true' /> {!compact && 'Open'}
        </button>
        <button
          type='button'
          onClick={() => startProgress(book)}
          className={actionClass}
          aria-label={compact ? `Update progress for ${book.title}` : undefined}
        >
          <FiEdit2 className='size-3.5' aria-hidden='true' /> {!compact && 'Progress'}
        </button>
        {renderBookMenu(book, { className: compact ? '' : 'ml-auto' })}
      </div>
    );
  };

  const renderBookCard = (book, { TitleTag = 'h3', showShelf = false } = {}) => {
    const pages = pageCountOf(book);
    const pct = progressOf(book);
    const { label: formatLabel, Icon: FormatIcon } = formatInfo(book.format);
    const isDragging = draggingBookId === book.id;
    return (
      <article
        key={book.id}
        data-book-card={book.id}
        onPointerDown={(event) => startLongPressDrag(event, book)}
        onContextMenu={(event) => {
          if (draggingBookId === book.id) event.preventDefault();
        }}
        className={`group relative flex select-none flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(28,25,23,0.12)] focus-within:ring-2 focus-within:ring-amber-500 dark:border-stone-800 dark:bg-stone-950/70 ${
          isDragging ? 'scale-[0.98] opacity-55 ring-2 ring-[#d38b30]' : ''
        }`}
      >
        <div className='flex gap-3 p-4'>
          <div className='w-20 shrink-0'>{renderCardCover(book, 'h-28')}</div>
          <div className='min-w-0 flex-1 space-y-1'>
            <div className='flex items-center justify-between gap-2'>
              {renderStatusBadge(book.status)}
              {renderRating(book)}
            </div>
            <TitleTag className='text-sm font-bold leading-snug text-stone-900 dark:text-white'>
              {/* Stretched button: the whole card opens the record; footer actions sit above it. */}
              <button
                type='button'
                onClick={(event) => {
                  if (suppressCardClickRef.current) {
                    event.preventDefault();
                    event.stopPropagation();
                    suppressCardClickRef.current = false;
                    return;
                  }
                  openBookDetail(book);
                }}
                className="line-clamp-2 text-left after:absolute after:inset-0 after:content-[''] hover:text-amber-800 focus-visible:outline-none dark:hover:text-amber-300"
              >
                {book.title}
              </button>
            </TitleTag>
            <p className='truncate text-xs text-stone-600 dark:text-stone-400'>{book.author || 'Unknown author'}</p>
            <p className='flex flex-wrap items-center gap-x-1 text-[11px] leading-4 text-stone-600 dark:text-stone-400'>
              <FormatIcon className='size-3 shrink-0' aria-hidden='true' />
              {formatLabel}
              {pages > 0 && <span>· {pages} pages</span>}
              {book.publishedYear ? <span>· {book.publishedYear}</span> : null}
              {showShelf && <span>· {shelfLabelOf(book.shelf, collections)}</span>}
            </p>
            {book.status === 'reading' && pct !== null && (
              <div className='flex items-center gap-2 pt-1'>
                <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800'>
                  <div className='h-full rounded-full bg-amber-500' style={{ width: `${pct}%` }} />
                </div>
                <span className='text-[11px] leading-4 tabular-nums text-stone-700 dark:text-stone-300'>{pct}%</span>
              </div>
            )}
          </div>
        </div>
        {book.description && (
          <p className='line-clamp-3 px-4 pb-3 text-xs leading-5 text-stone-700 dark:text-stone-300'>
            {book.description}
          </p>
        )}
        <div
          data-book-actions
          className='relative z-10 mt-auto border-t border-stone-200 px-2 py-0.5 dark:border-stone-800'
        >
          {renderBookActions(book)}
        </div>
      </article>
    );
  };

  const getBookGlowClass = () => 'hover:shadow-[0_8px_24px_rgba(28,25,23,0.12)]';

  const refreshDetail = activeDetailBook && (
    <RefreshDetailsButton
      label={mobile ? 'Refresh details' : ''}
      book={activeDetailBook}
      onApply={async (updates) => {
        const updated = await updatePersistedBook(activeDetailBook.id, updates);
        setBooks((current) => current.map((b) => (b.id === updated.id ? updated : b)));
        if (viewingBook.current !== updated.id) return;
        setActiveDetailBook(updated);
        setDetailPageInput(String(updated?.currentPage || 0));
      }}
      onNotify={(message) => showToast({ message })}
    />
  );
  const stats = libraryReady && books.length > 0 && (
    <div
      className={
        mobile
          ? 'grid gap-3'
          : '-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 md:pb-0 [&>*]:min-w-[85%] [&>*]:snap-start md:[&>*]:min-w-0'
      }
    >
      {/* Reading goal (all-time completions; records have no completion date) */}
      <div className='rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-3 dark:border-amber-500/20 dark:bg-stone-950/60'>
        <div className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1'>
          <span className='text-xs font-bold text-stone-800 dark:text-stone-200'>Reading goal</span>
          {editingGoal ? (
            <form
              className='flex items-center gap-1'
              onSubmit={(e) => {
                e.preventDefault();
                saveGoal();
              }}
            >
              <label htmlFor='reading-goal-input' className='sr-only'>
                Books to complete
              </label>
              <input
                id='reading-goal-input'
                type='number'
                min='1'
                max='1000'
                autoFocus
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setEditingGoal(false)}
                className='h-8 w-16 rounded-md border border-amber-400 bg-white px-2 text-xs tabular-nums text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-stone-900 dark:text-stone-100'
              />
              <button
                type='submit'
                className='h-8 rounded-md bg-amber-500 px-2.5 text-[11px] font-bold text-black hover:bg-amber-400'
              >
                Save
              </button>
            </form>
          ) : (
            <button
              type='button'
              onClick={() => {
                setGoalDraft(String(readingGoal));
                setEditingGoal(true);
              }}
              className='rounded-md px-1.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-500/10'
              title='Change your reading goal'
            >
              <strong className='tabular-nums'>{completedCount}</strong> of{' '}
              <span className='tabular-nums'>{readingGoal}</span> completed · Edit
            </button>
          )}
        </div>
        <div
          className='mt-2 h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden'
          role='progressbar'
          aria-label='Reading goal progress'
          aria-valuemin={0}
          aria-valuemax={readingGoal}
          aria-valuenow={Math.min(completedCount, readingGoal)}
        >
          <div className='h-full rounded-full bg-amber-500' style={{ width: `${goalPercentage}%` }} />
        </div>
        <p className='mt-1.5 truncate text-xs text-stone-600 dark:text-stone-400'>
          {readingNow
            ? `Reading now: ${readingNow.title}`
            : nextBook
              ? `Up next: ${nextBook.title}`
              : 'Nothing queued yet'}
        </p>
      </div>

      {/* Genres */}
      <button
        type='button'
        onClick={() => setGenresModalOpen(true)}
        aria-label={`View all ${Object.keys(genreCounts).length} genres`}
        className='w-full rounded-xl border border-stone-200 bg-white px-3.5 py-3 text-left transition hover:border-[#145b43]/50 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:border-stone-800 dark:bg-stone-950/60 dark:hover:border-[#88dbb6]/50'
      >
        <div className='flex items-center justify-between gap-2 text-xs'>
          <span className='font-bold text-stone-800 dark:text-stone-200'>Genres</span>
          <span className='text-[11px] text-stone-600 dark:text-stone-400 tabular-nums'>
            {Object.keys(genreCounts).length} genres
          </span>
        </div>
        <div className='mt-2 h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden flex'>
          {displayGenres.map(([name, count], index) => (
            <div
              key={name}
              className={`h-full ${genreColors[index]}`}
              style={{ width: `${genreTagTotal > 0 ? (count / genreTagTotal) * 100 : 0}%` }}
              title={`${name}: ${count}`}
            />
          ))}
        </div>
        <ul className='mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-stone-700 dark:text-stone-300'>
          {displayGenres.map(([name, count], index) => (
            <li key={name} className='inline-flex items-center gap-1'>
              <span className={`size-1.5 rounded-full ${genreColors[index]} shrink-0`} aria-hidden='true' />
              <span className='truncate max-w-[110px]'>{name}</span>
              {!name.startsWith('+') && <span className='font-semibold tabular-nums'>{count}</span>}
            </li>
          ))}
        </ul>
      </button>

      {/* Formats */}
      <div className='rounded-xl border border-stone-200 bg-white px-3.5 py-3 dark:border-stone-800 dark:bg-stone-950/60'>
        <div className='flex items-center justify-between gap-2 text-xs'>
          <span className='font-bold text-stone-800 dark:text-stone-200'>Formats</span>
          <span className='text-[11px] text-stone-600 dark:text-stone-400 tabular-nums'>{totalBooksCount} books</span>
        </div>
        <div className='mt-2 h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden flex'>
          <div className='h-full bg-amber-500' style={{ width: `${physicalPercent}%` }} />
          <div className='h-full bg-stone-400' style={{ width: `${ebookPercent}%` }} />
        </div>
        <div className='mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-stone-700 dark:text-stone-300'>
          <span className='inline-flex items-center gap-1'>
            <FiBook className='size-3 text-amber-700 dark:text-amber-400' aria-hidden='true' />
            Physical <strong className='tabular-nums'>{physicalCount}</strong>
            <span className='text-stone-600 dark:text-stone-400 tabular-nums'>({physicalPercent}%)</span>
          </span>
          <span className='inline-flex items-center gap-1'>
            <FiTablet className='size-3 text-stone-500 dark:text-stone-400' aria-hidden='true' />
            E-books <strong className='tabular-nums'>{ebookCount}</strong>
            <span className='text-stone-600 dark:text-stone-400 tabular-nums'>({ebookPercent}%)</span>
          </span>
        </div>
      </div>
    </div>
  );
  return (
    <BookAiProvider books={books}>
      <AdminLayout
        adminEmail={adminEmail}
        title='Book Records & Library | SinghBuildsTech Admin'
        description='Personal book catalog, reading progress, and mental model notes.'
        activeNav='books'
        shelfCounts={shelfCounts}
        syncState={
          booksError && books.length === 0 ? 'error' : booksLoading ? 'loading' : booksError ? 'warning' : 'ok'
        }
      >
        <div className={mobile ? mobileStyles.canvas : 'mx-auto max-w-7xl p-4 sm:p-8 space-y-6'}>
          <a
            href='#library-books'
            className='sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-amber-500 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-black'
          >
            Skip to books
          </a>
          {/* A failed action on a loaded library: the books stay visible, this explains what didn't happen. */}
          {booksError && !loadFailed && (
            <div
              role='alert'
              className='flex items-center justify-between gap-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
            >
              <span>{booksError}</span>
              <div className='flex shrink-0 gap-1'>
                <button
                  type='button'
                  onClick={refreshBooks}
                  className='min-h-11 rounded-lg px-3 font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/40'
                >
                  Reload library
                </button>
                <button
                  type='button'
                  onClick={() => setBooksError('')}
                  aria-label='Dismiss message'
                  className='grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/40'
                >
                  <FiX className='size-4' />
                </button>
              </div>
            </div>
          )}

          {/* The library could not be loaded at all: one panel, no zeroed stats or "library is empty". */}
          {loadFailed && (
            <div
              role='alert'
              className='rounded-2xl border border-rose-300 bg-rose-50 p-5 sm:p-6 dark:border-rose-900 dark:bg-rose-950/30'
            >
              <div className='flex items-start gap-3'>
                <FiAlertTriangle
                  className='mt-0.5 size-5 shrink-0 text-rose-700 dark:text-rose-300'
                  aria-hidden='true'
                />
                <div className='space-y-2'>
                  <h2 className='text-base font-bold text-rose-900 dark:text-rose-100'>Couldn’t load your library</h2>
                  <p className='max-w-prose text-sm text-rose-900/90 dark:text-rose-200'>
                    The page couldn’t reach book storage, so no books are shown. This doesn’t change or remove any saved
                    books. Try again in a moment.
                  </p>

                  <button
                    type='button'
                    onClick={refreshBooks}
                    disabled={booksLoading}
                    className='mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-60'
                  >
                    {booksLoading ? 'Retrying…' : 'Retry'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {booksLoading && !loadFailed && (
            <div
              role='status'
              className='rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-700 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
            >
              Loading your library…
            </div>
          )}
          {importMessage && (
            <div
              role='status'
              className='rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
            >
              {importMessage}
            </div>
          )}

          {/* ============================================================== */}
          <input
            ref={metadataFileInputRef}
            type='file'
            accept='application/json,.json'
            onChange={handleImportMetadata}
            className='sr-only'
            aria-label='Select book metadata JSON file'
          />

          {mobile ? (
            <MobileBookshelf
              books={books}
              filtered={filteredBooks}
              statusShelves={statusShelves}
              status={status}
              onStatus={changeStatus}
              onReset={resetFilters}
              shelf={activeShelf}
              onShelf={changeShelf}
              collections={collections}
              onManageCollections={() => setManageCollectionsOpen(true)}
              view={viewMode}
              onView={changeView}
              query={search}
              onQuery={(query) => {
                setSelectedIds(new Set());
                setEditingBook(null);
                setSearch(query);
              }}
              onAdd={(mode) => {
                setAddModalInitialMode(mode);
                setAddModalOpen(true);
              }}
              onImport={() => metadataFileInputRef.current?.click()}
              onDetail={openBookDetail}
              onProgress={startProgress}
              renderOptions={renderBookMenu}
              editingBook={editingBook}
              progressForm={renderProgressForm}
              canRead={canRead}
              readerHref={readerHref}
              progressOf={progressOf}
              renderCover={renderCardCover}
              stats={stats}
              loading={booksLoading}
              failed={loadFailed}
            />
          ) : (
            <>
              {/* HEADER: title, actions and a compact stats strip               */}
              {/* ============================================================== */}
              <div className='space-y-4'>
                <div className='flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3'>
                  <div className='min-w-0'>
                    <h1 className='text-2xl font-black tracking-tight text-balance text-stone-900 dark:text-white sm:text-3xl'>
                      Library
                    </h1>
                    <p className='mt-1 text-xs text-stone-600 dark:text-stone-400'>
                      {libraryReady && books.length > 0 ? `${books.length} books` : 'Books, shelves and reading log'}
                      {lastLoadedAt && (
                        <>
                          {' · '}
                          <time dateTime={lastLoadedAt.toISOString()}>
                            updated {lastLoadedAt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                          </time>
                        </>
                      )}
                      <span className='hidden lg:inline'>
                        {' · '}Shortcuts: <kbd className='font-sans'>/</kbd> search, <kbd className='font-sans'>n</kbd>{' '}
                        add, <kbd className='font-sans'>1</kbd>–<kbd className='font-sans'>3</kbd> layout
                      </span>
                    </p>
                  </div>

                  <div className='flex w-full flex-wrap items-center gap-2 lg:w-auto'>
                    <div ref={headerMenuRef} className='relative flex-1 sm:flex-none'>
                      <button
                        type='button'
                        onClick={() => setHeaderMenuOpen((open) => !open)}
                        aria-expanded={headerMenuOpen}
                        aria-haspopup='menu'
                        className='inline-flex w-full min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 transition'
                      >
                        <FiLayers className='size-4' /> Import &amp; Devices
                      </button>
                      {headerMenuOpen && (
                        <div
                          role='menu'
                          className='absolute right-0 mt-2 w-60 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl z-50 dark:border-stone-700 dark:bg-stone-900'
                        >
                          <button
                            type='button'
                            role='menuitem'
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setAddModalInitialMode('batch');
                              setAddModalOpen(true);
                            }}
                            className='flex w-full min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
                          >
                            <FiLayers className='size-4 text-stone-500 shrink-0' />
                            <span>Batch Import (CSV / ISBN)</span>
                          </button>
                          <button
                            type='button'
                            role='menuitem'
                            disabled={importingMetadata}
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              metadataFileInputRef.current?.click();
                            }}
                            className='flex w-full min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-60 dark:text-stone-200 dark:hover:bg-stone-800'
                            title='Import a books metadata JSON file'
                          >
                            <FiUploadCloud className='size-4 text-stone-500 shrink-0' />
                            <span>
                              {importingMetadata ? 'Importing…' : 'Import metadata JSON'}
                              <span className='block text-[11px] font-normal text-stone-600 dark:text-stone-400'>
                                A list of books, or {'{ "books": [...] }'}, with title and author
                              </span>
                            </span>
                          </button>
                          <button
                            type='button'
                            role='menuitem'
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              router.push('/admin/books/scan');
                            }}
                            className='flex w-full min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
                          >
                            <FiHardDrive className='size-4 text-stone-500 shrink-0' />
                            <span>Scan Devices &amp; Folders</span>
                          </button>
                          <button
                            type='button'
                            role='menuitem'
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              router.push('/admin/books/devices');
                            }}
                            className='flex w-full min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
                          >
                            <FiSmartphone className='size-4 text-stone-500 shrink-0' />
                            <span>On My Devices</span>
                          </button>
                          <button
                            type='button'
                            role='menuitem'
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              router.push('/admin/books/add-from-device');
                            }}
                            className='flex w-full min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
                          >
                            <FiUploadCloud className='size-4 text-stone-500 shrink-0' />
                            <span>
                              Add from this device
                              <span className='block text-[11px] font-normal text-stone-600 dark:text-stone-400'>
                                Pick books on your phone, iPad or computer
                              </span>
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                    <button
                      type='button'
                      onClick={() => router.push('/admin/books/study')}
                      className='inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3.5 text-xs font-bold text-[#302821] hover:border-[#145b43] hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] transition'
                      title='Open AI Study Studio to learn from PDFs, EPUBs, or pictures and author Study Books'
                    >
                      <LuSparkles className='size-4 text-[#d38b30]' aria-hidden='true' /> Study Studio
                    </button>
                    <button
                      type='button'
                      onClick={() => {
                        setAddModalInitialMode('book');
                        setAddModalOpen(true);
                      }}
                      title='Add a book (N)'
                      aria-keyshortcuts='n'
                      className='inline-flex flex-1 min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#145b43] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#104a36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] transition active:scale-95 sm:flex-none dark:bg-[#88dbb6] dark:text-[#191a18]'
                    >
                      <FiPlus className='size-4' aria-hidden='true' /> Add Book
                      <kbd className='ml-1 hidden rounded border border-white/30 px-1 font-sans text-[11px] font-semibold leading-4 pointer-fine:inline dark:border-[#191a18]/30'>
                        N
                      </kbd>
                    </button>
                  </div>
                </div>

                {stats}

                {nextBook && !term && activeShelf === 'all' && status === 'all' && (
                  <section
                    aria-label={readingNow ? 'Currently reading' : 'Up next'}
                    className='flex items-center gap-5 rounded-2xl bg-[#145b43] p-5 text-[#fff6e3] shadow-sm dark:border dark:border-[#88dbb6]/20 dark:bg-[#104634]'
                  >
                    <button
                      type='button'
                      onClick={() => openBookDetail(nextBook)}
                      aria-label={`View details for ${nextBook.title}`}
                      className='w-20 shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30]'
                    >
                      {renderCardCover(nextBook, 'h-28')}
                    </button>
                    <div className='min-w-0 flex-1'>
                      <p className='text-[11px] font-semibold uppercase tracking-[0.1em] text-[#fff6e3]/80'>
                        {readingNow ? 'Currently reading' : 'Up next'} · eBook
                      </p>
                      <h2
                        className='mt-0.5 line-clamp-1 text-xl font-normal leading-snug text-[#fff6e3]'
                        style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                      >
                        {nextBook.title}
                      </h2>
                      <p className='truncate text-sm text-[#fff6e3]/80'>{nextBook.author || nextBook.genre || ''}</p>
                      {progressOf(nextBook) > 0 && (
                        <div className='mt-2.5 flex max-w-md items-center gap-2.5'>
                          <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-[#fff6e3]/20'>
                            <div
                              className='h-full rounded-full bg-[#88dbb6]'
                              style={{ width: `${progressOf(nextBook)}%` }}
                            />
                          </div>
                          <span className='font-mono text-xs tabular-nums text-[#fff6e3]/90'>
                            {progressOf(nextBook)}%
                          </span>
                        </div>
                      )}
                    </div>
                    <div className='flex shrink-0 items-center gap-2'>
                      <button
                        type='button'
                        onClick={() => openBookDetail(nextBook)}
                        className='inline-flex min-h-11 items-center rounded-xl border border-[#fff6e3]/25 bg-black/15 px-4 text-xs font-semibold text-[#fff6e3] transition hover:bg-black/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30]'
                      >
                        Details
                      </button>
                      <ReadLink
                        book={nextBook}
                        className='inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#fcf8ef] px-4 text-xs font-bold text-[#302821] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30]'
                      >
                        <span>{readingNow ? 'Continue reading' : 'Read book'}</span>
                        <FiArrowRight className='size-3.5' aria-hidden='true' />
                      </ReadLink>
                    </div>
                  </section>
                )}
              </div>

              {/* Toolbar: Inline Search, Shelf Filters, View Mode Toggle */}
              {!loadFailed && (
                <div className='flex flex-col md:flex-row flex-wrap items-stretch md:items-center justify-between gap-3'>
                  <div className='relative flex-1 min-w-[200px] max-w-sm'>
                    <input
                      id='desktop-library-search'
                      type='search'
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder='Search title, author, or genre… (/)'
                      aria-label='Search library by title, author, or genre'
                      className='min-h-10 w-full rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-1.5 pr-8 text-xs font-medium text-[#302821] placeholder:text-[#635648]/75 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75'
                    />
                    {search && (
                      <button
                        type='button'
                        aria-label='Clear search'
                        onClick={() => setSearch('')}
                        className='absolute right-1.5 top-1/2 -translate-y-1/2 grid size-7 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                      >
                        <FiX className='size-3.5' aria-hidden='true' />
                      </button>
                    )}
                  </div>
                  <div className='flex flex-wrap items-center gap-2'>
                    <label className='flex items-center gap-2 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
                      Status
                      <select
                        className='min-h-10 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-1.5 text-xs font-semibold text-[#302821] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                        value={status}
                        onChange={(e) => changeStatus(e.target.value)}
                      >
                        <option value='all'>All books</option>
                        {statusShelves.map((group) => (
                          <option key={group.id} value={group.id}>
                            {group.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {availableFormats.length + (hasPaperBooks ? 1 : 0) > 1 && (
                      <label className='flex items-center gap-2 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
                        Format
                        <select
                          className='min-h-10 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-1.5 text-xs font-semibold text-[#302821] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                          value={formatFilter}
                          onChange={(e) => setFormatFilter(e.target.value)}
                        >
                          <option value='all'>All formats</option>
                          {hasPaperBooks && <option value='paper'>Paper</option>}
                          {availableFormats.map((format) => (
                            <option key={format} value={format}>
                              {format}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {/* Shelf Filter Dropdown */}
                    {(() => {
                      const shelfFilterOptions = [{ id: 'all', label: 'All Shelves' }, ...collections];
                      const getShelfCount = (id) =>
                        books.filter((book) => matchesShelf(book, id) && matchesShelf(book, status)).length;
                      const currentShelfObj =
                        shelfFilterOptions.find((s) => s.id === activeShelf) || shelfFilterOptions[0];
                      const currentShelfDef = SHELF_DEFINITIONS.find((d) => d.id === activeShelf);
                      const CurrentIcon = currentShelfDef?.icon || FiLayers;
                      const currentCount = getShelfCount(currentShelfObj.id);

                      return (
                        <div ref={shelfMenuRef} className='relative'>
                          <button
                            type='button'
                            onClick={() => setShelfMenuOpen((open) => !open)}
                            aria-haspopup='listbox'
                            aria-expanded={shelfMenuOpen}
                            aria-label='Filter by shelf'
                            className='inline-flex min-h-10 w-full sm:w-auto items-center justify-between gap-2.5 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3.5 py-1.5 text-xs font-semibold text-[#302821] shadow-sm hover:border-[#145b43] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:border-[#88dbb6] transition'
                          >
                            <span className='inline-flex items-center gap-2 min-w-0'>
                              <CurrentIcon
                                className={`size-3.5 shrink-0 ${currentShelfDef?.accentColor || 'text-[#145b43] dark:text-[#88dbb6]'}`}
                                aria-hidden='true'
                              />
                              <span className='truncate'>{currentShelfObj.label}</span>
                              <span className='rounded-full bg-[#f7f1e3] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'>
                                {currentCount}
                              </span>
                            </span>
                            <FiChevronDown
                              className={`size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa] transition-transform duration-150 ${shelfMenuOpen ? 'rotate-180' : ''}`}
                              aria-hidden='true'
                            />
                          </button>

                          {shelfMenuOpen && (
                            <div className='absolute left-0 mt-2 w-64 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 shadow-xl z-40 dark:border-[#463f37] dark:bg-[#21221f]'>
                              <div
                                role='listbox'
                                aria-label='Shelves'
                                onKeyDown={(e) => {
                                  const buttons = Array.from(e.currentTarget.querySelectorAll('[role="option"]'));
                                  const idx = buttons.indexOf(document.activeElement);
                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    buttons[(idx + 1) % buttons.length]?.focus();
                                  } else if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
                                  } else if (e.key === 'Home') {
                                    e.preventDefault();
                                    buttons[0]?.focus();
                                  } else if (e.key === 'End') {
                                    e.preventDefault();
                                    buttons[buttons.length - 1]?.focus();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setShelfMenuOpen(false);
                                  }
                                }}
                              >
                                {shelfFilterOptions.map((shelf) => {
                                  const isSelected = activeShelf === shelf.id;
                                  const def = SHELF_DEFINITIONS.find((d) => d.id === shelf.id);
                                  const ShelfIcon = def?.icon || FiLayers;
                                  const count = getShelfCount(shelf.id);

                                  return (
                                    <button
                                      key={shelf.id}
                                      type='button'
                                      role='option'
                                      aria-selected={isSelected}
                                      onClick={() => {
                                        changeShelf(shelf.id);
                                        setShelfMenuOpen(false);
                                      }}
                                      className={`flex w-full min-h-10 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition focus-visible:outline-2 focus-visible:outline-[#d38b30] ${
                                        isSelected
                                          ? 'bg-[#145b43]/12 font-bold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                                          : 'font-medium text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                                      }`}
                                    >
                                      <span className='inline-flex items-center gap-2.5 min-w-0'>
                                        <ShelfIcon
                                          className={`size-3.5 shrink-0 ${
                                            isSelected
                                              ? 'text-[#145b43] dark:text-[#88dbb6]'
                                              : 'text-[#635648] dark:text-[#c9bbaa]'
                                          }`}
                                          aria-hidden='true'
                                        />
                                        <span className='truncate'>{shelf.label}</span>
                                      </span>
                                      <span className='inline-flex items-center gap-2 shrink-0'>
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                                            isSelected
                                              ? 'bg-[#145b43]/15 text-[#145b43] dark:bg-[#88dbb6]/20 dark:text-[#88dbb6]'
                                              : 'bg-[#f7f1e3] text-[#635648] dark:bg-[#191a18] dark:text-[#c9bbaa]'
                                          }`}
                                        >
                                          {count}
                                        </span>
                                        {isSelected && (
                                          <FiCheck
                                            className='size-3.5 text-[#145b43] dark:text-[#88dbb6]'
                                            aria-hidden='true'
                                          />
                                        )}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                              <div className='mt-1 border-t border-[#dfd7c8] pt-1 dark:border-[#463f37]'>
                                <button
                                  type='button'
                                  onClick={() => {
                                    setShelfMenuOpen(false);
                                    setManageCollectionsOpen(true);
                                  }}
                                  className='flex w-full min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-semibold text-[#145b43] hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#88dbb6] dark:hover:bg-emerald-950/40'
                                >
                                  <FiEdit2 className='size-3.5' aria-hidden='true' /> Manage collections…
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* View Mode Switcher */}
                    <div className='flex items-center gap-2'>
                      <div
                        role='group'
                        aria-label='Layout'
                        className='flex items-center rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-0.5 dark:border-[#463f37] dark:bg-[#191a18]'
                      >
                        {[
                          { id: 'shelves', label: 'Shelves', Icon: FiLayers, key: '1' },
                          { id: 'grid', label: 'Grid', Icon: FiGrid, key: '2' },
                          { id: 'table', label: 'Table', Icon: FiList, key: '3' }
                        ].map(({ id, label, Icon, key }) => (
                          <button
                            key={id}
                            type='button'
                            onClick={() => changeView(id)}
                            aria-pressed={viewMode === id}
                            aria-keyshortcuts={key}
                            title={`${label} (${key})`}
                            className={`flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#d38b30] transition ${
                              viewMode === id
                                ? 'bg-[#fcf8ef] text-[#145b43] shadow-sm dark:bg-[#2a2b27] dark:text-[#88dbb6]'
                                : 'text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6]'
                            }`}
                          >
                            <Icon className='size-3.5' aria-hidden='true' />
                            <span className='sr-only sm:not-sr-only'>{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================== */}
            </>
          )}
          {/* SHARED EMPTY STATE (NO LIBRARY BOOKS OR NO FILTER MATCHES)     */}
          {/* ============================================================== */}
          {!mobile && libraryReady && !booksLoading && filteredBooks.length === 0 && (
            <div className='rounded-2xl border border-dashed border-[#dfd7c8] bg-[#fcf8ef] p-10 text-center dark:border-[#463f37] dark:bg-[#21221f] space-y-3'>
              <div className='mx-auto grid size-12 place-items-center rounded-2xl bg-[#f7f1e3] text-[#145b43] dark:bg-[#191a18] dark:text-[#88dbb6]'>
                <FiBookOpen className='size-6' aria-hidden='true' />
              </div>
              <h2 className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
                {books.length === 0 ? 'Your library is empty' : 'No matching books'}
              </h2>
              <p className='mx-auto max-w-md text-xs text-[#635648] dark:text-[#c9bbaa]'>
                {books.length === 0
                  ? 'Add your first book manually, or import from a CSV/ISBN list or connected device.'
                  : 'Try clearing your search or changing the active filters.'}
              </p>
              <div className='pt-1 flex justify-center gap-2'>
                {books.length > 0 &&
                (activeShelf !== 'all' || statusFilter || formatFilter !== 'all' || Boolean(term)) ? (
                  <button
                    type='button'
                    onClick={() => {
                      setFormatFilter('all');
                      setSearch('');
                      resetFilters();
                    }}
                    className='inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] px-4 text-xs font-bold text-[#302821] hover:border-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
                  >
                    Reset filters
                  </button>
                ) : (
                  <button
                    type='button'
                    onClick={() => {
                      setAddModalInitialMode('book');
                      setAddModalOpen(true);
                    }}
                    className='inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#145b43] px-4 text-xs font-bold text-white hover:bg-[#104a36] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18]'
                  >
                    <FiPlus className='size-4' aria-hidden='true' /> Add your first book
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW 1: BOOKS GROUPED BY SHELF                                 */}
          {/* ============================================================== */}
          {!mobile && viewMode === 'shelves' && filteredBooks.length > 0 && (
            <div id='library-books' tabIndex={-1} className='space-y-8 focus:outline-none'>
              {collections
                .filter(
                  (c) =>
                    (activeShelf === 'all' || activeShelf === c.id) &&
                    (!statusFilter || filteredBooks.some((b) => b.shelf === c.id))
                )
                .map((collection) => {
                  const shelfDef = SHELF_DEFINITIONS.find((d) => d.id === collection.id);
                  const shelfBooks = filteredBooks.filter((b) => b.shelf === collection.id);
                  const ShelfIcon = shelfDef?.icon || FiLayers;

                  const isDropTarget = dropTargetShelf === collection.id && draggingBookId;
                  const draggingBook = draggingBookId ? books.find((b) => b.id === draggingBookId) : null;
                  const canDropHere = Boolean(draggingBook && draggingBook.shelf !== collection.id);

                  return (
                    <section
                      key={collection.id}
                      aria-labelledby={`shelf-heading-${collection.id}`}
                      data-collection-dropzone={collection.id}
                      onDragOver={(event) => {
                        if (!draggingBookId && !event.dataTransfer?.types?.includes(BOOK_DRAG_MIME)) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (dropTargetShelf !== collection.id) setDropTargetShelf(collection.id);
                      }}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget) && dropTargetShelf === collection.id) {
                          setDropTargetShelf(null);
                        }
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const bookId = event.dataTransfer?.getData(BOOK_DRAG_MIME) || draggingBookId;
                        setDropTargetShelf(null);
                        setDraggingBookId(null);
                        const dragged = books.find((b) => b.id === bookId);
                        if (dragged) moveBookToCollection(dragged, collection.id).catch(() => {});
                      }}
                      className={`space-y-4 rounded-2xl p-2 -m-2 transition ${
                        isDropTarget && canDropHere
                          ? 'bg-[#d38b30]/10 ring-2 ring-dashed ring-[#d38b30] dark:bg-[#d38b30]/15'
                          : ''
                      }`}
                    >
                      <div className='flex items-start justify-between gap-3 border-b border-stone-200 pb-3 dark:border-stone-800'>
                        <div className='flex items-start gap-3 min-w-0'>
                          <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'>
                            <ShelfIcon className='size-4' aria-hidden='true' />
                          </span>
                          <div className='min-w-0'>
                            <h2
                              id={`shelf-heading-${collection.id}`}
                              className='text-base font-bold tracking-tight text-stone-900 dark:text-white'
                            >
                              {collection.label}{' '}
                              <span className='ml-1 text-xs font-semibold tabular-nums text-stone-600 dark:text-stone-400'>
                                {shelfBooks.length} {shelfBooks.length === 1 ? 'book' : 'books'}
                              </span>
                            </h2>
                            {shelfDef?.subtitle && (
                              <p className='mt-0.5 text-xs text-stone-600 dark:text-stone-400'>{shelfDef.subtitle}</p>
                            )}
                          </div>
                        </div>
                        {isDropTarget && canDropHere && (
                          <span className='shrink-0 rounded-full bg-[#d38b30] px-2.5 py-1 text-[11px] font-bold text-white'>
                            Drop to move here
                          </span>
                        )}
                      </div>

                      {shelfBooks.length === 0 ? (
                        <p className='py-6 text-center text-xs text-stone-600 dark:text-stone-400'>
                          No books on this shelf yet.
                        </p>
                      ) : (
                        <ShelfBooksGrid
                          shelfBooks={shelfBooks}
                          resetKey={filterSignature}
                          renderBookCard={renderBookCard}
                        />
                      )}
                    </section>
                  );
                })}
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW 2: COVER GRID                                             */}
          {/* ============================================================== */}
          {!mobile && viewMode === 'grid' && filteredBooks.length > 0 && (
            <>
              <div
                id='library-books'
                tabIndex={-1}
                className='grid grid-cols-1 gap-4 focus:outline-none sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
              >
                {filteredBooks
                  .slice(0, gridLazy.revealed)
                  .map((book) => renderBookCard(book, { TitleTag: 'h2', showShelf: true }))}
              </div>
              <LazyMore
                hasMore={gridLazy.hasMore}
                remaining={filteredBooks.length - gridLazy.revealed}
                sentinelRef={gridLazy.sentinelRef}
                onShowMore={gridLazy.showMore}
              />
            </>
          )}

          {/* ============================================================== */}
          {/* VIEW 3: SORTABLE TABLE WITH BULK ACTIONS                       */}
          {/* ============================================================== */}
          {viewMode === 'table' && filteredBooks.length > 0 && (
            <div id='library-books' tabIndex={-1} className='space-y-3 focus:outline-none'>
              {selectedIds.size > 0 && (
                <div
                  role='region'
                  aria-label='Bulk actions'
                  className='flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-stone-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-stone-200'
                >
                  <strong className='tabular-nums'>{selectedIds.size} selected</strong>
                  <label htmlFor='bulk-status' className='ml-2 text-stone-700 dark:text-stone-300'>
                    Set status
                  </label>
                  <select
                    id='bulk-status'
                    value=''
                    onChange={(e) => e.target.value && handleBulkStatus(e.target.value)}
                    className='h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100'
                  >
                    <option value=''>Choose…</option>
                    {STATUS_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {STATUS_LABELS[id]}
                      </option>
                    ))}
                  </select>
                  <label htmlFor='bulk-shelf' className='ml-2 text-stone-700 dark:text-stone-300'>
                    Move to
                  </label>
                  <select
                    id='bulk-shelf'
                    value=''
                    onChange={(e) => e.target.value && handleBulkShelf(e.target.value)}
                    className='h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100'
                  >
                    <option value=''>Choose…</option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type='button'
                    onClick={() =>
                      setConfirmDeleteBook({
                        ids: [...selectedIds],
                        title: `${selectedIds.size} book${selectedIds.size === 1 ? '' : 's'}`
                      })
                    }
                    className='inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:bg-stone-900 dark:text-rose-300'
                  >
                    <FiTrash2 className='size-3.5' /> Delete selected
                  </button>
                  <button
                    type='button'
                    onClick={() => setSelectedIds(new Set())}
                    className='ml-auto min-h-9 rounded-lg px-2.5 font-semibold text-stone-700 hover:bg-white dark:text-stone-300 dark:hover:bg-stone-900'
                  >
                    Clear selection
                  </button>
                </div>
              )}

              <div className='relative overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-800 dark:bg-stone-900/90'>
                <table className='w-full min-w-[860px] text-left text-xs'>
                  <caption className='sr-only'>Books, sortable by column</caption>
                  <thead className='border-b border-stone-200 bg-stone-50 text-xs text-stone-700 dark:border-stone-800 dark:bg-stone-950/70 dark:text-stone-300'>
                    <tr>
                      <th scope='col' className='w-10 p-3'>
                        <input
                          type='checkbox'
                          aria-label='Select all books in the list'
                          checked={sortedTableBooks.length > 0 && sortedTableBooks.every((b) => selectedIds.has(b.id))}
                          onChange={(e) =>
                            setSelectedIds(e.target.checked ? new Set(sortedTableBooks.map((b) => b.id)) : new Set())
                          }
                          className='size-4 accent-amber-600'
                        />
                      </th>
                      {TABLE_COLUMNS.map((col) => {
                        const active = tableSort.key === col.key;
                        return (
                          <th
                            key={col.key}
                            scope='col'
                            aria-sort={active ? (tableSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                            className={`p-3 font-semibold ${col.align === 'right' ? 'text-right' : ''}`}
                          >
                            <button
                              type='button'
                              onClick={() =>
                                setTableSort((cur) => ({
                                  key: col.key,
                                  dir: cur.key === col.key && cur.dir === 'asc' ? 'desc' : 'asc'
                                }))
                              }
                              className='inline-flex min-h-8 items-center gap-1 rounded px-1 hover:text-stone-950 dark:hover:text-white'
                            >
                              {col.label}
                              {active ? (
                                tableSort.dir === 'asc' ? (
                                  <FiChevronUp className='size-3.5' aria-hidden='true' />
                                ) : (
                                  <FiChevronDown className='size-3.5' aria-hidden='true' />
                                )
                              ) : (
                                <span className='inline-block size-3.5' aria-hidden='true' />
                              )}
                            </button>
                          </th>
                        );
                      })}
                      <th scope='col' className='p-3 text-right font-semibold'>
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-stone-200 dark:divide-stone-800/80'>
                    {sortedTableBooks.slice(0, tableLazy.revealed).map((book) => {
                      const pages = pageCountOf(book);
                      const pct = progressOf(book);
                      const format = formatInfo(book.format);
                      return (
                        <tr
                          key={book.id}
                          className={`transition hover:bg-stone-50 dark:hover:bg-stone-800/50 ${selectedIds.has(book.id) ? 'bg-amber-50/70 dark:bg-amber-500/5' : ''}`}
                        >
                          <td className='p-3'>
                            <input
                              type='checkbox'
                              aria-label={`Select ${book.title}`}
                              checked={selectedIds.has(book.id)}
                              onChange={() =>
                                setSelectedIds((cur) => {
                                  const next = new Set(cur);
                                  next.has(book.id) ? next.delete(book.id) : next.add(book.id);
                                  return next;
                                })
                              }
                              className='size-4 accent-amber-600'
                            />
                          </td>
                          <td className='p-3'>
                            <div className='flex items-center gap-2.5'>
                              <div className='w-8 shrink-0 overflow-hidden rounded'>
                                {renderCardCover(book, 'h-11')}
                              </div>
                              <div className='min-w-0'>
                                <button
                                  type='button'
                                  onClick={() => openBookDetail(book)}
                                  className='line-clamp-1 text-left text-sm font-semibold text-stone-900 hover:text-amber-800 hover:underline dark:text-white dark:hover:text-amber-300'
                                >
                                  {book.title}
                                </button>
                                <p className='text-xs text-stone-600 dark:text-stone-400'>
                                  {book.author || 'Unknown author'}
                                  {book.publishedYear ? ` · ${book.publishedYear}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className='p-3 text-stone-700 dark:text-stone-300'>
                            {shelfLabelOf(book.shelf, collections)}
                          </td>
                          <td className='p-3 text-stone-700 dark:text-stone-300'>{format.label}</td>
                          <td className='p-3 text-right tabular-nums text-stone-600 dark:text-stone-400'>
                            {pages || '—'}
                          </td>
                          <td className='p-3'>
                            {pct === null ? (
                              <span className='text-stone-600 dark:text-stone-400'>—</span>
                            ) : (
                              <div className='flex items-center gap-2'>
                                <div className='h-1.5 w-16 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800'>
                                  <div className='h-full rounded-full bg-amber-500' style={{ width: `${pct}%` }} />
                                </div>
                                <span className='tabular-nums text-stone-700 dark:text-stone-300'>{pct}%</span>
                              </div>
                            )}
                          </td>
                          <td className='p-3'>{renderStatusBadge(book.status)}</td>
                          <td className='p-3'>{renderRating(book)}</td>
                          <td className='p-3'>
                            <div className='flex justify-end'>{renderBookActions(book, { compact: true })}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <LazyMore
                hasMore={tableLazy.hasMore}
                remaining={sortedTableBooks.length - tableLazy.revealed}
                sentinelRef={tableLazy.sentinelRef}
                onShowMore={tableLazy.showMore}
              />
            </div>
          )}

          {/* Quick Add Modal */}
          {(addModalOpen || addModalMounted) && (
            <QuickAddModal
              isOpen={addModalOpen}
              initialMode={addModalInitialMode}
              onClose={() => setAddModalOpen(false)}
              onBookCreated={() => refreshBooks()}
              onOpenDetail={(book) => {
                setAddModalOpen(false);
                openBookDetail(book);
              }}
              existingBooks={books}
            />
          )}

          {genresModalOpen && (
            <GenresModal
              books={books}
              onSelectGenre={(name) => setSearch(name)}
              onUpdateBooks={async (updates) => {
                const results = await Promise.all(updates.map(({ id, genre }) => updatePersistedBook(id, { genre })));
                setBooks((current) => current.map((book) => results.find((u) => u.id === book.id) || book));
              }}
              onClose={() => setGenresModalOpen(false)}
            />
          )}

          {manageCollectionsOpen && (
            <ManageCollectionsModal
              collections={collections}
              onChange={() => {
                refreshCollections();
                refreshBooks();
              }}
              onClose={() => setManageCollectionsOpen(false)}
            />
          )}

          {pointerDrag && (
            <div
              aria-hidden='true'
              data-testid='drag-ghost'
              style={{
                position: 'fixed',
                left: pointerDrag.x + 14,
                top: pointerDrag.y + 14,
                pointerEvents: 'none',
                zIndex: 100
              }}
              className='flex max-w-[240px] items-center gap-2 rounded-xl border border-[#d38b30] bg-[#fcf8ef] px-3 py-2 text-xs font-semibold text-[#302821] shadow-xl dark:bg-[#21221f] dark:text-[#faf3e6]'
            >
              <FiMove className='size-3.5 shrink-0 text-[#d38b30]' />
              <span className='truncate'>{pointerDrag.book.title}</span>
            </div>
          )}

          {moveBookTarget && (
            <MoveCollectionModal
              book={moveBookTarget}
              collections={collections}
              onMove={moveBookToCollection}
              onClose={() => setMoveBookTarget(null)}
            />
          )}

          {/* ============================================================== */}
          {/* STUDIO EDITORIAL MODAL (MATCHED TO REFERENCE IMAGE)            */}
          {/* ============================================================== */}
          {activeDetailBook && (
            <div
              role='dialog'
              aria-modal='true'
              aria-labelledby='book-detail-modal-title'
              className={
                mobile
                  ? mobileStyles.recordBackdrop
                  : 'fixed inset-0 z-50 flex items-center justify-center bg-[#191a18]/65 p-4 backdrop-blur-[12px]'
              }
              onClick={closeBookDetail}
            >
              <div
                ref={detailDialogRef}
                className={
                  mobile
                    ? mobileStyles.record
                    : 'relative w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#dfd7c8] bg-[#fcf8ef] shadow-[0_24px_64px_rgba(25,26,24,0.28)] text-left dark:border-[#463f37] dark:bg-[#21221f] dark:shadow-2xl'
                }
                onClick={(e) => e.stopPropagation()}
              >
                <dialog
                  className={mobileStyles.discard}
                  ref={discardDialog}
                  aria-labelledby='discard-title'
                  onClick={(e) => e.stopPropagation()}
                >
                  <h2 id='discard-title'>Keep your changes?</h2>
                  <p>Your edits to {activeDetailBook.title || 'this book'} haven’t been saved.</p>
                  <button type='button' onClick={() => discardDialog.current.close()}>
                    Keep editing
                  </button>
                  <button
                    type='button'
                    onClick={() => {
                      discardDialog.current.close();
                      setActiveDetailBook(detailSnapshot);
                      setDetailEditMode(false);
                      setDetailSnapshot(null);
                      setDetailSaveError('');
                    }}
                  >
                    Discard changes
                  </button>
                </dialog>
                {mobile ? (
                  <header className={mobileStyles.recordHead} data-editing={detailEditMode}>
                    <div className={mobileStyles.recordBar}>
                      <span>{detailEditMode ? 'Editing book' : 'Book details'}</span>
                      <button type='button' data-autofocus aria-label='Close book record' onClick={closeBookDetail}>
                        <FiX />
                      </button>
                    </div>
                    {!detailEditMode && (
                      <div className={mobileStyles.identity}>
                        <div className={mobileStyles.cover}>{renderCardCover(activeDetailBook, 'h-full')}</div>
                        <div>
                          <h2 id='book-detail-modal-title'>{activeDetailBook.title}</h2>
                          <p>
                            {activeDetailBook.author}
                            {activeDetailBook.publishedYear && ` · ${activeDetailBook.publishedYear}`}
                          </p>
                        </div>
                      </div>
                    )}
                    <div className={mobileStyles.recordActions}>
                      {detailEditMode ? (
                        <>
                          <span id='book-detail-modal-title' className='sr-only'>
                            Edit {activeDetailBook.title}
                          </span>
                          <button disabled={detailSaving} onClick={handleDetailSave}>
                            {detailSaving ? 'Saving…' : 'Save changes'}
                          </button>
                          <button disabled={detailSaving} onClick={cancelEdit}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          {canRead(activeDetailBook) ? (
                            <a href={readerHref(activeDetailBook)} onClick={() => rememberBook(activeDetailBook)}>
                              <FiBookOpen />
                              Read
                            </a>
                          ) : (
                            <button onClick={() => document.getElementById('detail-page-input')?.focus()}>
                              Progress
                            </button>
                          )}
                          <button disabled={savingProgress} onClick={editDetail}>
                            <FiEdit2 /> Edit
                          </button>
                          <details>
                            <summary>
                              More <FiChevronDown />
                            </summary>
                            <div>
                              <button
                                onClick={() => {
                                  closeBookDetail();
                                  openPanelForBook({ bookId: activeDetailBook.id, title: activeDetailBook.title });
                                }}
                              >
                                <LuSparkles />
                                Ask AI
                              </button>
                              {refreshDetail}
                              <button onClick={() => router.push(`/admin/books/${activeDetailBook.id}`)}>
                                <FiArrowRight />
                                Full editor
                              </button>
                              <button onClick={() => handleDelete(activeDetailBook.id, activeDetailBook.title)}>
                                <FiTrash2 />
                                Remove from library
                              </button>
                            </div>
                          </details>
                        </>
                      )}
                    </div>
                  </header>
                ) : (
                  <div className='sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd7c8] px-6 py-3.5 bg-[#f7f1e3]/95 backdrop-blur-md dark:border-[#463f37] dark:bg-[#191a18]/95'>
                    <div className='flex min-w-0 items-center gap-2 text-sm font-semibold text-[#302821] font-sans dark:text-[#faf3e6]'>
                      <FiBookOpen className='size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                      <span id='book-detail-modal-title' className='truncate'>
                        {activeDetailBook.title || 'Book record'}
                      </span>
                    </div>
                    <div className='flex flex-wrap items-center gap-2'>
                      {!detailEditMode ? (
                        <>
                          {canRead(activeDetailBook) && (
                            <a
                              href={readerHref(activeDetailBook)}
                              onClick={() => rememberBook(activeDetailBook)}
                              target='_blank'
                              rel='noopener noreferrer'
                              className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 transition shadow-sm'
                              title={
                                activeDetailBook.bookKind === 'study_book'
                                  ? 'Read chapters'
                                  : `Open ${activeDetailBook.filePath}`
                              }
                            >
                              <FiBookOpen className='size-3.5' />
                              {activeDetailBook.bookKind === 'study_book' ? 'Read Chapters' : 'Read file'}
                            </a>
                          )}
                          <button
                            type='button'
                            onClick={() =>
                              openPanelForBook({ bookId: activeDetailBook.id, title: activeDetailBook.title })
                            }
                            className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100 transition dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800'
                            title='Ask questions in context of this book'
                          >
                            <LuSparkles className='size-3.5 text-amber-700 dark:text-amber-400' aria-hidden='true' />
                            Ask AI
                          </button>
                          {refreshDetail}
                          <button
                            type='button'
                            disabled={savingProgress}
                            onClick={editDetail}
                            className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-amber-400 transition shadow-sm'
                            title='Enable inline editing'
                          >
                            <FiEdit2 className='size-3.5' />
                            Edit
                          </button>
                          <button
                            type='button'
                            onClick={() => router.push(`/admin/books/${activeDetailBook.id}`)}
                            className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                            title='Open full editor'
                          >
                            Full editor
                            <FiArrowRight className='size-3.5' aria-hidden='true' />
                          </button>

                          <button
                            type='button'
                            onClick={() => handleDelete(activeDetailBook.id, activeDetailBook.title)}
                            aria-label={`Delete ${activeDetailBook.title}`}
                            className='inline-grid min-h-9 min-w-9 place-items-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 transition dark:border-rose-900/50 dark:bg-neutral-900 dark:text-rose-400 dark:hover:bg-rose-950/40'
                            title='Delete book'
                          >
                            <FiTrash2 className='size-3.5' />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type='button'
                            disabled={detailSaving}
                            onClick={handleDetailSave}
                            className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60 transition shadow-sm'
                            title='Save changes'
                          >
                            <FiCheck className='size-3.5' />
                            {detailSaving ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type='button'
                            disabled={detailSaving}
                            onClick={cancelEdit}
                            className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60 transition dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                            title='Cancel editing'
                          >
                            <FiX className='size-3.5' />
                            Cancel
                          </button>
                        </>
                      )}
                      <button
                        type='button'
                        onClick={closeBookDetail}
                        data-autofocus
                        aria-label='Close book record'
                        className='size-9 rounded-xl bg-white border border-stone-200 flex items-center justify-center text-slate-600 hover:text-stone-900 hover:bg-stone-100 transition dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-800'
                      >
                        <FiX className='size-4' />
                      </button>
                    </div>
                  </div>
                )}
                {detailSaveError && (
                  <div
                    role='alert'
                    className='mx-6 mt-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                  >
                    <span>{detailSaveError}</span>
                    <button
                      type='button'
                      onClick={() => setDetailSaveError('')}
                      aria-label='Dismiss error'
                      className='text-rose-600 hover:text-rose-800 dark:text-rose-300'
                    >
                      <FiX className='size-3.5' />
                    </button>
                  </div>
                )}

                {/* 2-Column Workstation Layout */}
                <div className={mobile ? mobileStyles.recordBody : 'p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8'}>
                  {/* LEFT COLUMN: 3D Hardcover Cover with Glow & Progress Card (4 Cols) */}
                  <div className='lg:col-span-4 space-y-6 flex flex-col items-center'>
                    {/* 3D Hardcover with ambient teal glow */}
                    {!mobile && (
                      <div className='relative w-64 max-w-full flex justify-center pt-2'>
                        <div className='w-56 rounded-xl relative overflow-hidden ring-1 ring-stone-900/10 shadow-[0_10px_24px_rgba(28,25,23,0.22)] dark:ring-white/10'>
                          {coverSourcesOf(activeDetailBook).some((src) => !brokenCovers.has(src)) ? (
                            renderCardCover(activeDetailBook, 'h-80')
                          ) : (
                            <div className='w-full h-80 bg-gradient-to-br from-amber-800 to-stone-950 p-5 flex flex-col justify-between text-white'>
                              <div>
                                {activeDetailBook.publisher && (
                                  <span className='text-[11px] font-sans font-bold uppercase tracking-wider text-amber-200'>
                                    {activeDetailBook.publisher}
                                  </span>
                                )}
                                <p className='font-serif text-lg font-bold mt-3 leading-snug'>
                                  {activeDetailBook.title}
                                </p>
                              </div>
                              <div className='text-xs text-white/70 font-sans font-medium'>
                                {activeDetailBook.author}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {!detailEditMode && (
                      <CoverGenerator
                        key={activeDetailBook.id}
                        book={activeDetailBook}
                        onSaved={(updated) => {
                          setBooks((current) => current.map((b) => (b.id === updated.id ? updated : b)));
                          setActiveDetailBook((current) => (current?.id === updated.id ? updated : current));
                          showToast({ message: 'Cover saved.' });
                        }}
                      />
                    )}
                    {/* Cover Image Editor */}
                    {detailEditMode && (
                      <div className='w-full space-y-3'>
                        <InlineImageEditor
                          bookTitle={activeDetailBook.title}
                          value={
                            activeDetailBook.coverUrl ||
                            (activeDetailBook.coverImage?.startsWith('data:') ? '' : activeDetailBook.coverImage) ||
                            ''
                          }
                          onSave={async (val) => {
                            const updated = { ...activeDetailBook, coverUrl: val, coverImage: val };
                            setActiveDetailBook(updated);
                          }}
                        />
                      </div>
                    )}

                    {!detailEditMode && (
                      <div className='w-full rounded-2xl border border-stone-200 bg-stone-50/60 p-4 space-y-3 dark:border-neutral-800 dark:bg-neutral-900/60'>
                        <div className='flex justify-between text-xs font-sans font-semibold leading-relaxed'>
                          <span className='text-slate-700 font-bold dark:text-neutral-300'>
                            {pageCountOf(activeDetailBook)
                              ? `Page ${activeDetailBook.currentPage || 0} of ${pageCountOf(activeDetailBook)}`
                              : `Page ${activeDetailBook.currentPage || 0} · page count unknown`}
                          </span>
                          {progressOf(activeDetailBook) !== null && (
                            <span className='text-stone-800 tabular-nums dark:text-stone-300 font-bold'>
                              {progressOf(activeDetailBook)}%
                            </span>
                          )}
                        </div>
                        <div className='h-2 w-full rounded-full bg-slate-200 overflow-hidden border border-slate-300 dark:bg-neutral-950 dark:border-neutral-800'>
                          <div
                            className='h-full bg-amber-500'
                            style={{
                              width: `${progressOf(activeDetailBook) ?? 0}%`
                            }}
                          />
                        </div>

                        {/* Inline Page Progress Control */}
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (savingProgress || !String(detailPageInput).trim()) return;
                            const page = Number(detailPageInput);
                            if (isNaN(page) || page < 0) return;
                            const maxP = activeDetailBook.pages || activeDetailBook.totalPages || page;
                            const safePage = Math.min(page, maxP);
                            setSavingProgress(true);
                            try {
                              const updated = await updatePersistedBook(activeDetailBook.id, { currentPage: safePage });
                              setBooks((current) => current.map((b) => (b.id === activeDetailBook.id ? updated : b)));
                              if (viewingBook.current !== updated.id) return;
                              setActiveDetailBook(updated);
                              setDetailPageInput(String(updated?.currentPage || 0));
                              setDetailSaveError('');
                              showToast({ message: 'Reading progress saved.' });
                            } catch (err) {
                              if (viewingBook.current !== activeDetailBook.id) return;
                              setDetailSaveError(
                                'Could not save your reading progress. Check your connection and tap Save page again.'
                              );
                            } finally {
                              setSavingProgress(false);
                            }
                          }}
                          className='flex items-center gap-2 pt-1'
                        >
                          <label htmlFor='detail-page-input' className='sr-only'>
                            Current page
                          </label>
                          <input
                            id='detail-page-input'
                            required
                            inputMode='numeric'
                            disabled={savingProgress}
                            type='number'
                            min='0'
                            max={activeDetailBook.pages || activeDetailBook.totalPages || undefined}
                            value={detailPageInput}
                            onChange={(e) => setDetailPageInput(e.target.value)}
                            className='min-h-11 w-20 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1 text-base font-sans text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
                          />
                          <button
                            type='submit'
                            disabled={savingProgress}
                            className='min-h-8 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-900 hover:bg-stone-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-stone-300 dark:hover:bg-neutral-800 transition'
                          >
                            {savingProgress ? 'Saving…' : 'Save page'}
                          </button>
                        </form>

                        <div className='flex items-center justify-between pt-1'>
                          <div
                            className='flex items-center gap-1 text-amber-700 dark:text-amber-400 text-xs'
                            aria-label={`Rating: ${activeDetailBook.rating || 0} out of 5`}
                          >
                            {[1, 2, 3, 4, 5].map((star) => {
                              const filled = star <= Math.round(Number(activeDetailBook.rating) || 0);
                              return (
                                <FiStar
                                  key={star}
                                  className={`size-3.5 ${filled ? 'fill-amber-400 text-amber-700' : 'text-slate-300 dark:text-neutral-700'}`}
                                />
                              );
                            })}
                            {activeDetailBook.rating ? (
                              <span className='ml-1 text-[11px] font-bold text-slate-700 dark:text-neutral-300'>
                                {activeDetailBook.rating}
                              </span>
                            ) : (
                              <span className='ml-1 text-[11px] text-slate-500 dark:text-neutral-500'>Unrated</span>
                            )}
                          </div>
                        </div>

                        {/* Reading status: one dropdown with all five states and what each means */}
                        <div className='pt-2 border-t border-stone-200 dark:border-neutral-800/80'>
                          <StatusDropdown
                            value={activeDetailBook.status}
                            options={STATUS_ORDER}
                            labels={STATUS_LABELS}
                            help={STATUS_HELP}
                            onChange={(id) => handleUpdateBookStatus(activeDetailBook.id, id)}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN: Metadata, 2x2 Grid, Quote & Similar Books (8 Cols) */}
                  <div className='lg:col-span-8 space-y-6'>
                    {/* Title & Author Byline */}
                    <div>
                      {detailEditMode ? (
                        mobile ? (
                          <fieldset className={mobileStyles.editFields} disabled={detailSaving}>
                            {['title', 'author', 'publishedYear'].map((field) => (
                              <label key={field}>
                                {field === 'publishedYear'
                                  ? 'Publication year'
                                  : field === 'title'
                                    ? 'Title'
                                    : 'Author'}
                                <input
                                  type={field === 'publishedYear' ? 'number' : 'text'}
                                  value={activeDetailBook[field] ?? ''}
                                  onChange={(e) =>
                                    setActiveDetailBook({
                                      ...activeDetailBook,
                                      [field]:
                                        field === 'publishedYear' ? Number(e.target.value) || null : e.target.value
                                    })
                                  }
                                />
                              </label>
                            ))}
                          </fieldset>
                        ) : (
                          <div className='space-y-3'>
                            <InlineText
                              value={activeDetailBook.title || ''}
                              onChange={(val) => {
                                const updated = { ...activeDetailBook, title: val };
                                setActiveDetailBook(updated);
                              }}
                              placeholder='Book title'
                              className='font-serif text-3xl font-extrabold text-slate-950 tracking-tight leading-snug dark:text-white'
                            />
                            <div className='flex items-center gap-3'>
                              <InlineText
                                value={activeDetailBook.author || ''}
                                onChange={(val) => {
                                  const updated = { ...activeDetailBook, author: val };
                                  setActiveDetailBook(updated);
                                }}
                                placeholder='Author name'
                                className='text-sm leading-relaxed text-slate-600 font-medium dark:text-neutral-400 flex-1'
                              />
                              <InlineText
                                value={String(activeDetailBook.publishedYear || '')}
                                onChange={(val) => {
                                  const year = val ? parseInt(val, 10) : null;
                                  const updated = { ...activeDetailBook, publishedYear: year };
                                  setActiveDetailBook(updated);
                                }}
                                placeholder='Year'
                                type='number'
                                className='text-sm leading-relaxed text-slate-600 font-medium dark:text-neutral-400 w-24'
                              />
                            </div>
                          </div>
                        )
                      ) : (
                        !mobile && (
                          <>
                            <h2 className='font-serif text-3xl font-extrabold text-slate-950 tracking-tight leading-snug dark:text-white'>
                              {activeDetailBook.title}
                            </h2>
                            <p className='text-sm leading-relaxed text-slate-600 mt-1 font-medium dark:text-neutral-400'>
                              by <strong className='text-slate-950 dark:text-white'>{activeDetailBook.author}</strong>{' '}
                              {activeDetailBook.publishedYear ? `(${activeDetailBook.publishedYear})` : ''}
                            </p>
                          </>
                        )
                      )}

                      {/* Meta Tags Ribbon */}
                      <div className='flex flex-wrap items-center gap-2 pt-2.5 text-xs font-sans'>
                        {detailEditMode ? (
                          <div className='flex flex-wrap items-center gap-2 w-full'>
                            <div className='inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-neutral-300'>
                              <span className='text-stone-600 dark:text-stone-400'>Collection:</span>
                              <CollectionDropdown
                                label='Book collection'
                                value={activeDetailBook.shelf || ''}
                                collections={collections}
                                onChange={(shelf) => setActiveDetailBook({ ...activeDetailBook, shelf })}
                              />
                            </div>
                            <InlineText
                              value={activeDetailBook.language || ''}
                              onChange={(val) => {
                                const updated = { ...activeDetailBook, language: val };
                                setActiveDetailBook(updated);
                              }}
                              placeholder='Language'
                              showLabel
                              className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'
                            />
                            <InlineText
                              value={activeDetailBook.publisher || ''}
                              onChange={(val) => {
                                const updated = { ...activeDetailBook, publisher: val };
                                setActiveDetailBook(updated);
                              }}
                              placeholder='Publisher'
                              showLabel
                              className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'
                            />
                            <InlineText
                              value={activeDetailBook.format || ''}
                              displayValue={activeDetailBook.format && formatInfo(activeDetailBook.format).label}
                              onChange={(val) => {
                                const updated = { ...activeDetailBook, format: val };
                                setActiveDetailBook(updated);
                              }}
                              placeholder='Format'
                              showLabel
                              className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'
                            />
                            <InlineText
                              value={activeDetailBook.location || ''}
                              onChange={(val) => {
                                const updated = { ...activeDetailBook, location: val };
                                setActiveDetailBook(updated);
                              }}
                              placeholder='Location'
                              showLabel
                              className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'
                            />
                            <InlineTagList
                              tags={(activeDetailBook.genre || '')
                                .split(',')
                                .map((g) => g.trim())
                                .filter(Boolean)}
                              onSave={(val) => {
                                const updated = { ...activeDetailBook, genre: val.join(', ') };
                                setActiveDetailBook(updated);
                              }}
                              placeholder='Add genre...'
                              icon={FiBookOpen}
                              accentColor='cyan'
                            />
                          </div>
                        ) : (
                          <>
                            {activeDetailBook.language && (
                              <span className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'>
                                <FiGlobe className='size-3.5 text-neutral-500' /> {activeDetailBook.language}
                              </span>
                            )}
                            {activeDetailBook.publisher && (
                              <span className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'>
                                <FiMapPin className='size-3.5 text-neutral-500' /> {activeDetailBook.publisher}
                              </span>
                            )}
                            {activeDetailBook.format && (
                              <span className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'>
                                <FiBookOpen className='size-3.5 text-neutral-500' />{' '}
                                {formatInfo(activeDetailBook.format).label}
                              </span>
                            )}
                            {activeDetailBook.location && !activeDetailBook.filePath && (
                              <span className='inline-flex items-center gap-1 text-slate-700 dark:text-neutral-300'>
                                <FiMapPin className='size-3.5 text-neutral-500' /> {activeDetailBook.location}
                              </span>
                            )}
                            {activeDetailBook.filePath && (
                              <span
                                className='inline-flex max-w-full items-center gap-1 text-slate-700 dark:text-neutral-300'
                                title={activeDetailBook.filePath}
                              >
                                <FiHardDrive className='size-3.5 shrink-0 text-neutral-500' />
                                {activeDetailBook.fileSource ? `${activeDetailBook.fileSource} · ` : ''}
                                <span className='truncate font-mono text-[11px]'>{activeDetailBook.filePath}</span>
                                {activeDetailBook.fileFormat ? ` (${activeDetailBook.fileFormat})` : ''}
                              </span>
                            )}
                            {activeDetailBook.genre && (
                              <>
                                <span className='text-slate-500 dark:text-neutral-500'>Genre:</span>
                                {activeDetailBook.genre
                                  .split(',')
                                  .map((g) => g.trim())
                                  .filter(Boolean)
                                  .map((g, idx) => (
                                    <span
                                      key={idx}
                                      className='h-5 inline-flex items-center px-2 rounded-full bg-stone-50 border border-stone-300 text-stone-900 text-[11px] font-sans font-semibold leading-none dark:bg-neutral-900 dark:border-stone-500/30 dark:text-stone-300'
                                    >
                                      {g}
                                    </span>
                                  ))}
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Description Card - Full Width */}
                    <div className='rounded-2xl border border-stone-200 bg-stone-50/50 p-4 space-y-2 dark:border-neutral-800 dark:bg-neutral-900/50'>
                      <h3 className='text-xs font-bold font-sans text-slate-700 uppercase tracking-wider dark:text-neutral-300'>
                        Description
                      </h3>
                      {detailEditMode ? (
                        <InlineText
                          value={activeDetailBook.description || ''}
                          onChange={(val) => {
                            const updated = { ...activeDetailBook, description: val };
                            setActiveDetailBook(updated);
                          }}
                          placeholder='Book description...'
                          multiline
                          rows={4}
                          className='text-sm leading-relaxed text-slate-700 dark:text-neutral-300'
                        />
                      ) : (
                        <p className='text-sm leading-relaxed text-slate-700 dark:text-neutral-300'>
                          {activeDetailBook.description || (
                            <span className='italic text-slate-500 dark:text-neutral-500'>
                              No description added yet.
                            </span>
                          )}
                        </p>
                      )}
                    </div>

                    {/* Why Read & Core Value Proposition Card - Full Width */}
                    {(detailEditMode || activeDetailBook.whyRead || activeDetailBook.notes) && (
                      <div className='rounded-2xl border border-stone-200/90 bg-gradient-to-br from-stone-50/70 via-stone-50/40 to-transparent p-4 space-y-2 dark:border-stone-800/60 dark:bg-gradient-to-br dark:from-stone-950/30 dark:via-stone-950/15 dark:to-transparent'>
                        <div className='flex items-center justify-between'>
                          <h3 className='text-xs font-bold font-sans text-stone-800 uppercase tracking-wider dark:text-stone-300 flex items-center gap-1.5'>
                            <FiAward className='size-3.5 text-stone-600' />
                            Why Read &amp; Core Value Proposition
                          </h3>
                        </div>
                        {detailEditMode ? (
                          <InlineText
                            value={activeDetailBook.whyRead || activeDetailBook.notes || ''}
                            onChange={(val) => {
                              const updated = { ...activeDetailBook, whyRead: val };
                              setActiveDetailBook(updated);
                            }}
                            placeholder='Why should one read this book, what value does it provide, and is it really worth reading?...'
                            label='Why read it'
                            multiline
                            rows={3}
                            className='text-sm leading-relaxed text-slate-800 dark:text-neutral-200 font-sans'
                          />
                        ) : (
                          <WhyReadContent text={activeDetailBook.whyRead || activeDetailBook.notes} />
                        )}
                      </div>
                    )}

                    {/* Target Audience & Key Themes Side by Side */}
                    <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                      {/* Target Audience Card */}
                      <div className='rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2 dark:border-neutral-800 dark:bg-neutral-900/50'>
                        <h3 className='text-xs font-bold font-sans text-slate-700 uppercase tracking-wider dark:text-neutral-300'>
                          Target Audience
                        </h3>
                        {detailEditMode ? (
                          <InlineTagList
                            tags={activeDetailBook.targetAudience || []}
                            onSave={(val) => {
                              const updated = { ...activeDetailBook, targetAudience: val };
                              setActiveDetailBook(updated);
                            }}
                            placeholder='Add audience...'
                            icon={FiUserCheck}
                            accentColor='amber'
                            display='list'
                          />
                        ) : (
                          <div className='space-y-1.5'>
                            {Array.isArray(activeDetailBook.targetAudience) &&
                            activeDetailBook.targetAudience.length > 0 ? (
                              activeDetailBook.targetAudience.map((aud, i) => (
                                <p
                                  key={i}
                                  className='text-[12px] leading-relaxed text-slate-700 dark:text-neutral-300 flex items-center gap-2'
                                >
                                  <FiUserCheck className='size-4 text-amber-700 dark:text-amber-400 shrink-0' /> {aud}
                                </p>
                              ))
                            ) : (
                              <p className='text-xs italic text-slate-500 dark:text-neutral-500'>
                                No target audience listed yet.
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Key Themes Card */}
                      <div className='rounded-2xl border border-stone-200 bg-stone-50/50 p-4 space-y-2 dark:border-neutral-800 dark:bg-neutral-900/50'>
                        <h3 className='text-xs font-bold font-sans text-slate-700 uppercase tracking-wider dark:text-neutral-300'>
                          Key Themes
                        </h3>
                        {detailEditMode ? (
                          <InlineTagList
                            tags={activeDetailBook.keyThemes || []}
                            onSave={(val) => {
                              const updated = { ...activeDetailBook, keyThemes: val };
                              setActiveDetailBook(updated);
                            }}
                            placeholder='Add theme...'
                            icon={FiTag}
                            accentColor='cyan'
                            display='list'
                          />
                        ) : (
                          <div className='space-y-1.5'>
                            {Array.isArray(activeDetailBook.keyThemes) && activeDetailBook.keyThemes.length > 0 ? (
                              activeDetailBook.keyThemes.map((th, i) => (
                                <p
                                  key={i}
                                  className='text-[12px] leading-relaxed text-slate-700 dark:text-neutral-300 flex items-center gap-2'
                                >
                                  <FiTag className='size-4 text-stone-700 dark:text-stone-400 shrink-0' /> {th}
                                </p>
                              ))
                            ) : (
                              <p className='text-xs italic text-slate-500 dark:text-neutral-500'>
                                No themes tagged yet.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Notable Quote Banner with Speech Bubble */}
                    <div className='space-y-2'>
                      {detailEditMode ? (
                        <InlineQuoteList
                          quotes={activeDetailBook.notableQuotes || activeDetailBook.quotes || []}
                          author={activeDetailBook.author}
                          copiedQuote={copiedQuote}
                          onCopy={handleCopyQuote}
                          onSave={(val) => {
                            const updated = { ...activeDetailBook, notableQuotes: val, quotes: val };
                            setActiveDetailBook(updated);
                          }}
                          placeholder='Add a notable quote...'
                        />
                      ) : (
                        (() => {
                          const quoteText =
                            (activeDetailBook.notableQuotes && activeDetailBook.notableQuotes[0]) ||
                            (activeDetailBook.quotes && activeDetailBook.quotes[0]) ||
                            '';

                          if (!quoteText) {
                            return (
                              <div className='p-4 rounded-2xl border border-dashed border-slate-300 text-xs italic text-slate-500 dark:border-neutral-800 dark:text-neutral-500'>
                                No notable quotes saved yet. Click Edit to add one.
                              </div>
                            );
                          }

                          return (
                            <>
                              <button
                                type='button'
                                onClick={() => handleCopyQuote(quoteText, 'banner')}
                                className='w-full flex items-center justify-between p-3.5 rounded-2xl bg-stone-50 border border-stone-300 text-xs font-bold text-stone-900 hover:border-stone-500 transition group dark:bg-gradient-to-r dark:from-stone-950/60 dark:via-neutral-900 dark:to-neutral-900 dark:border-stone-500/30 dark:text-stone-300'
                              >
                                <span className='flex items-center gap-2'>
                                  <span className='text-amber-700 dark:text-amber-400 font-serif font-black text-sm'>
                                    ❝
                                  </span>{' '}
                                  Notable Quote
                                </span>
                                <span className='text-stone-800 group-hover:text-stone-900 transition flex items-center gap-1 text-[11px] dark:text-neutral-400 dark:group-hover:text-white'>
                                  {copiedQuote === 'banner' ? 'Copied!' : 'Copy Quote'}{' '}
                                  <FiChevronRight className='size-3.5' />
                                </span>
                              </button>

                              {/* Speech Bubble Display */}
                              <div className='p-4 rounded-2xl bg-stone-50/70 border border-stone-200 text-xs italic font-serif text-slate-700 leading-relaxed dark:bg-stone-950/30 dark:border-stone-500/20 dark:text-neutral-200'>
                                {quoteText} —{' '}
                                <span className='font-sans font-semibold text-[11px] text-stone-800 dark:text-stone-400 not-italic'>
                                  {activeDetailBook.author}
                                </span>
                              </div>
                            </>
                          );
                        })()
                      )}
                    </div>

                    {/* Similar Books Carousel Row */}
                    {(() => {
                      const similarList = Array.isArray(activeDetailBook.similarBooks)
                        ? activeDetailBook.similarBooks
                        : [];
                      const totalSimilarPages = Math.max(1, Math.ceil(similarList.length / 2));
                      const safePage = Math.min(similarPage, totalSimilarPages - 1);
                      const visibleSimilar = similarList.slice(safePage * 2, safePage * 2 + 2);

                      return (
                        <div className='border-t border-slate-200 pt-4 space-y-3 dark:border-neutral-800'>
                          <div className='flex items-center justify-between'>
                            <span className='text-xs font-bold font-sans text-slate-600 dark:text-neutral-400 uppercase tracking-wider'>
                              Similar Books
                            </span>
                            {!detailEditMode && similarList.length > 2 && (
                              <div className='flex items-center gap-1'>
                                <button
                                  type='button'
                                  aria-label='Previous similar books'
                                  disabled={safePage === 0}
                                  onClick={() => setSimilarPage((p) => Math.max(0, p - 1))}
                                  className='size-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center hover:text-slate-900 disabled:opacity-40 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white'
                                >
                                  <FiChevronLeft className='size-3.5' />
                                </button>
                                <button
                                  type='button'
                                  aria-label='Next similar books'
                                  disabled={safePage >= totalSimilarPages - 1}
                                  onClick={() => setSimilarPage((p) => Math.min(totalSimilarPages - 1, p + 1))}
                                  className='size-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center hover:text-slate-900 disabled:opacity-40 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white'
                                >
                                  <FiChevronRight className='size-3.5' />
                                </button>
                              </div>
                            )}
                          </div>

                          {detailEditMode ? (
                            <div className='space-y-2'>
                              {similarList.map((simTitle, idx) => (
                                <SimilarBookCard
                                  key={idx}
                                  title={simTitle}
                                  idx={idx}
                                  onSave={async (v) => {
                                    const next = similarList.map((s, j) => (j === idx ? v : s)).filter(Boolean);
                                    const updated = { ...activeDetailBook, similarBooks: next };
                                    setActiveDetailBook(updated);
                                  }}
                                  onRemove={async () => {
                                    const next = similarList.filter((_, j) => j !== idx);
                                    const updated = { ...activeDetailBook, similarBooks: next };
                                    setActiveDetailBook(updated);
                                  }}
                                />
                              ))}
                              <button
                                type='button'
                                onClick={() => {
                                  const next = [...similarList, ''];
                                  const updated = { ...activeDetailBook, similarBooks: next };
                                  setActiveDetailBook(updated);
                                }}
                                className='inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 hover:border-amber-500/50 hover:text-amber-700 dark:border-slate-600 dark:text-slate-400 dark:hover:border-amber-500/50 dark:hover:text-amber-400 transition-colors'
                              >
                                <FiPlus className='size-3.5' /> Add Similar Book
                              </button>
                            </div>
                          ) : visibleSimilar.length > 0 ? (
                            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                              {visibleSimilar.map((sim, i) => (
                                <div
                                  key={`${safePage}-${i}`}
                                  className='flex items-center gap-3 p-3 rounded-xl bg-amber-50/60 border border-amber-200 hover:border-amber-400 transition dark:bg-neutral-900/60 dark:border-neutral-800 dark:hover:border-neutral-700'
                                >
                                  <div className='size-10 rounded-lg bg-white border border-amber-200 flex items-center justify-center font-bold text-amber-700 shrink-0 dark:bg-neutral-950 dark:border-neutral-800 dark:text-amber-400'>
                                    <FiBookOpen className='size-4' />
                                  </div>
                                  <div className='min-w-0 flex-1 leading-relaxed'>
                                    <h5 className='text-xs font-bold text-slate-900 truncate dark:text-white'>{sim}</h5>
                                    <p className='text-[11px] leading-relaxed text-slate-600 truncate dark:text-neutral-400'>
                                      Related reading
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className='text-xs italic text-slate-500 dark:text-neutral-500'>
                              No similar books linked yet.
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SINGLE ACTIVE READING CONFIRMATION DIALOG */}
          {readingConflict && (
            <div
              role='dialog'
              aria-modal='true'
              aria-labelledby='reading-conflict-dialog-title'
              className='fixed inset-0 z-[70] flex items-center justify-center bg-[#191a18]/65 p-4 backdrop-blur-sm'
              onClick={() => !resolvingReadingConflict && setReadingConflict(null)}
            >
              <div
                className='w-full max-w-md space-y-4 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-6 shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'
                onClick={(e) => e.stopPropagation()}
              >
                <h3
                  id='reading-conflict-dialog-title'
                  className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'
                >
                  You&apos;re already reading another book
                </h3>
                <p className='text-sm leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                  Only one book is marked as <strong className='text-[#302821] dark:text-[#faf3e6]'>Reading</strong> at
                  a time. You&apos;re currently reading{' '}
                  <strong className='text-[#302821] dark:text-[#faf3e6]'>
                    &ldquo;{readingConflict.currentBook.title}&rdquo;
                  </strong>
                  . What should happen to it if you start{' '}
                  <strong className='text-[#302821] dark:text-[#faf3e6]'>
                    &ldquo;{readingConflict.targetBook.title}&rdquo;
                  </strong>
                  ?
                </p>

                <div className='space-y-3 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-3.5 dark:border-[#463f37] dark:bg-[#191a18]/60'>
                  <label
                    htmlFor='reading-conflict-next-status'
                    className='block text-xs font-semibold text-[#302821] dark:text-[#faf3e6]'
                  >
                    Or move &ldquo;{readingConflict.currentBook.title}&rdquo; to another status:
                  </label>
                  <div className='flex items-center gap-2'>
                    <select
                      id='reading-conflict-next-status'
                      value={readingConflict.nextStatusForCurrent}
                      disabled={resolvingReadingConflict}
                      onChange={(e) =>
                        setReadingConflict((prev) => (prev ? { ...prev, nextStatusForCurrent: e.target.value } : null))
                      }
                      className='min-h-10 flex-1 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-xs font-semibold text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                    >
                      <option value='queued'>Queued (Up next)</option>
                      <option value='shelved'>On shelf</option>
                      <option value='wishlist'>Wishlist</option>
                      <option value='reference'>Reference</option>
                    </select>
                    <button
                      type='button'
                      disabled={resolvingReadingConflict}
                      onClick={() => resolveReadingConflict(readingConflict.nextStatusForCurrent)}
                      className='min-h-10 shrink-0 rounded-xl border border-[#145b43]/40 bg-[#fcf8ef] px-3.5 text-xs font-bold text-[#145b43] transition hover:bg-[#145b43]/10 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#88dbb6]/40 dark:bg-[#21221f] dark:text-[#88dbb6] dark:hover:bg-[#88dbb6]/10'
                    >
                      Move &amp; switch
                    </button>
                  </div>
                </div>

                <div className='flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end'>
                  <button
                    type='button'
                    disabled={resolvingReadingConflict}
                    onClick={() => setReadingConflict(null)}
                    className='min-h-10 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] px-4 text-xs font-semibold text-[#302821] hover:bg-[#dfd7c8]/60 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  >
                    Cancel
                  </button>
                  <button
                    type='button'
                    autoFocus
                    disabled={resolvingReadingConflict}
                    onClick={() => resolveReadingConflict('completed')}
                    className='min-h-10 rounded-xl bg-[#145b43] px-4 text-xs font-bold text-white transition hover:bg-[#104a36] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18] dark:hover:bg-[#a5e6c8]'
                  >
                    {resolvingReadingConflict ? 'Updating…' : 'Mark previous as Completed'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* DELETE CONFIRMATION DIALOG */}
          {confirmDeleteBook && (
            <div
              role='dialog'
              aria-modal='true'
              aria-labelledby='delete-book-dialog-title'
              className='fixed inset-0 z-[60] flex items-center justify-center bg-[#191a18]/65 p-4 backdrop-blur-sm'
              onClick={() => !deletingBook && setConfirmDeleteBook(null)}
            >
              <div
                className='w-full max-w-md rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-6 shadow-2xl dark:border-[#463f37] dark:bg-[#21221f] space-y-4'
                onClick={(e) => e.stopPropagation()}
              >
                <h3 id='delete-book-dialog-title' className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
                  {confirmDeleteBook.ids
                    ? `Remove ${confirmDeleteBook.ids.length} book${confirmDeleteBook.ids.length === 1 ? '' : 's'} from the library?`
                    : 'Remove book from library?'}
                </h3>
                <p className='text-sm leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                  This permanently removes{' '}
                  <strong className='text-[#302821] dark:text-[#faf3e6]'>{confirmDeleteBook.title}</strong> and{' '}
                  {confirmDeleteBook.ids ? 'their' : 'its'} reading notes from your library records, and{' '}
                  {confirmDeleteBook.ids ? 'their copies' : 'its copy'} in Cloudflare if there is one. Files on your
                  devices are not touched.
                </p>
                <div className='flex justify-end gap-2 pt-2'>
                  <button
                    type='button'
                    autoFocus
                    disabled={deletingBook}
                    onClick={() => setConfirmDeleteBook(null)}
                    className='min-h-10 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] px-4 text-xs font-semibold text-[#302821] hover:bg-[#dfd7c8]/60 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  >
                    Cancel
                  </button>
                  <button
                    type='button'
                    disabled={deletingBook}
                    onClick={confirmDelete}
                    className='min-h-10 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#d38b30]'
                  >
                    {deletingBook ? 'Removing…' : confirmDeleteBook.ids ? 'Remove books' : 'Remove book'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Confirmation toast with optional Undo; announced to screen readers */}
          <div
            aria-live='polite'
            className='pointer-events-none fixed inset-x-0 bottom-24 md:bottom-4 z-[60] flex justify-center px-4'
          >
            {toast && (
              <div className='pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl border border-stone-700 bg-stone-900 px-4 py-2.5 text-sm text-stone-100 shadow-[0_8px_24px_rgba(28,25,23,0.28)] dark:border-stone-600 dark:bg-stone-100 dark:text-stone-900'>
                <span className='min-w-0 break-words'>{toast.message}</span>
                {toast.undo && (
                  <button
                    type='button'
                    onClick={() => {
                      const undo = toast.undo;
                      setToast(null);
                      undo();
                    }}
                    className='min-h-9 shrink-0 rounded-lg px-2.5 text-xs font-bold text-amber-300 hover:bg-white/10 dark:text-amber-800 dark:hover:bg-black/5'
                  >
                    Undo
                  </button>
                )}
                <button
                  type='button'
                  onClick={() => setToast(null)}
                  aria-label='Dismiss'
                  className='grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/10 dark:hover:bg-black/5'
                >
                  <FiX className='size-3.5' />
                </button>
              </div>
            )}
          </div>
        </div>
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
    console.error('Failed to get session on /admin/books:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default BooksPage;
