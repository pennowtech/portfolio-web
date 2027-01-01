import React, { useLayoutEffect, useRef, useState } from 'react';
import s from './Reader.module.css';
import { FiBookmark, FiCopy, FiEdit3, FiRefreshCw, FiShare2, FiTrash2, FiX } from 'react-icons/fi';
import { LuLanguages, LuBookA, LuHighlighter, LuSparkles } from 'react-icons/lu';
import { HIGHLIGHT_COLORS } from '@utils/books/reader/useAnnotations';
import { formatDuration } from '@utils/books/useElapsed';
import { PROVIDER_KINDS, shortModelLabel } from '@utils/admin/aiConfigStore';

const iconButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800';

/** Fixed-position card next to a viewport rect, flipped above when there's no room below. */
export const Floating = ({ rect, width = 360, children, onClose, label }) => {
  const ref = useRef(null);
  const [position, setPosition] = useState({ top: -9999, left: -9999 });
  // Re-place when the anchor moves or the card's own size changes (e.g. loading -> result).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !rect) return undefined;
    const place = () => {
      const viewport = window.visualViewport;
      const height = viewport?.height || window.innerHeight;
      const y = viewport?.offsetTop || 0;
      el.style.maxHeight = Math.max(80, height - 16) + 'px';
      const h = el.offsetHeight;
      const w = el.offsetWidth;
      const below = rect.bottom + 10;
      const top =
        window.innerWidth < 768
          ? y + height - h - 8
          : below + h < y + height - 8
            ? below
            : Math.max(y + 8, rect.top - h - 10);
      const center = (rect.left + rect.right) / 2;
      const left = Math.min(window.innerWidth - w - 8, Math.max(8, center - w / 2));
      setPosition((p) => (p.top === top && p.left === left ? p : { top, left }));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [rect]);
  return (
    <div
      ref={ref}
      role='dialog'
      aria-label={label}
      onKeyDown={(e) => e.key === 'Escape' && onClose?.()}
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        maxWidth: 'min(' + width + 'px, calc(100vw - 16px))',
        overflow: 'auto',
        zIndex: 60
      }}
      className={`${s.popover} rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100`}
    >
      {children}
    </div>
  );
};

const ColorDots = ({ value, onPick }) => (
  <div className='flex items-center gap-1 px-1'>
    {Object.entries(HIGHLIGHT_COLORS).map(([id, c]) => (
      <button
        key={id}
        type='button'
        onClick={() => onPick(id)}
        aria-label={`Highlight ${c.label}`}
        title={`Highlight ${c.label.toLowerCase()}`}
        className={`size-5 rounded-full border-2 transition hover:scale-110 ${value === id ? 'border-slate-900 dark:border-white' : 'border-white dark:border-slate-900'}`}
        style={{ background: c.swatch, boxShadow: '0 0 0 1px rgba(0,0,0,.15)' }}
      />
    ))}
  </div>
);

const compactIconBtn =
  'grid size-9 shrink-0 place-items-center rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 dark:text-slate-200 dark:hover:bg-slate-800';

const shareSelectionText = async (text) => {
  const quote = String(text || '').trim();
  if (!quote) return;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: `“${quote}”` });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  await navigator.clipboard?.writeText(quote);
};

/** Compact icon-button toolbar for a fresh selection. */
export const SelectionMenu = ({
  selection,
  targetLanguage,
  onHighlight,
  onAnnotate,
  onAsk,
  onTranslate,
  onMeaning,
  onClose
}) => (
  <Floating rect={selection.rect} width={440} onClose={onClose} label='Selection actions'>
    <div className={`${s.selection} flex flex-wrap items-center gap-1 p-1.5`}>
      <div className={s.colors}>
        <ColorDots onPick={onHighlight} />
      </div>
      <span aria-hidden='true' className='mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700' />
      <button
        type='button'
        className={compactIconBtn}
        onClick={onAnnotate}
        title='Highlight and add a note'
        aria-label='Annotate'
      >
        <FiEdit3 className='size-4' aria-hidden='true' />
      </button>
      {onAsk && (
        <button
          type='button'
          className={compactIconBtn}
          onClick={onAsk}
          title='Ask AI about this selection'
          aria-label='Ask AI'
        >
          <LuSparkles className='size-4' aria-hidden='true' />
        </button>
      )}
      {selection.isWord ? (
        <button
          type='button'
          className={compactIconBtn}
          onClick={onMeaning}
          title={`Meaning in context, other meanings, synonyms (${targetLanguage})`}
          aria-label='Meaning'
        >
          <LuBookA className='size-4' aria-hidden='true' />
        </button>
      ) : null}
      <button
        type='button'
        className={compactIconBtn}
        onClick={onTranslate}
        title={`Translate into ${targetLanguage}`}
        aria-label='Translate'
      >
        <LuLanguages className='size-4' aria-hidden='true' />
      </button>
      <button
        type='button'
        className={compactIconBtn}
        onClick={() => {
          navigator.clipboard?.writeText(selection.quote);
          onClose();
        }}
        title='Copy selection'
        aria-label='Copy'
      >
        <FiCopy className='size-4' aria-hidden='true' />
      </button>
      <button
        type='button'
        className={compactIconBtn}
        onClick={async () => {
          await shareSelectionText(selection.quote);
          onClose();
        }}
        title='Share selection'
        aria-label='Share'
      >
        <FiShare2 className='size-4' aria-hidden='true' />
      </button>
      <button type='button' className={compactIconBtn} onClick={onClose} title='Close' aria-label='Close selection'>
        <FiX className='size-4' aria-hidden='true' />
      </button>
    </div>
  </Floating>
);

// Keep unsent text in this tab, scoped to a single book location or saved entry.
const pendingNotes = new Map();
function readDraft(key) {
  try {
    return sessionStorage.getItem(key) ?? pendingNotes.get(key);
  } catch {
    return pendingNotes.get(key);
  }
}
function writeDraft(key, value) {
  if (value === null) pendingNotes.delete(key);
  else pendingNotes.set(key, value);
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* In-memory fallback */
  }
}
export const NoteEditor = ({ draftKey, initial = '', placeholder, onSave, onCancel, saveLabel = 'Save note' }) => {
  const key = 'reader-draft:' + draftKey;
  const [value, setValue] = useState(() => readDraft(key) ?? initial ?? '');
  const [restored, setRestored] = useState(() => readDraft(key) != null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    if (busy || (!value.trim() && !initial)) return;
    setBusy(true);
    try {
      const saved = await onSave(value.trim());
      if (saved) writeDraft(key, null);
      setFailed(!saved);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='space-y-2'>
      <textarea
        autoFocus
        aria-label={placeholder || 'Note'}
        disabled={busy}
        rows={4}
        value={value}
        onChange={(e) => {
          setRestored(false);
          setValue(e.target.value);
          writeDraft(key, e.target.value === (initial || '') ? null : e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (!busy) onCancel();
          }
        }}
        placeholder={placeholder}
        className='w-full resize-y rounded-lg border border-slate-300 bg-white p-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-slate-700 dark:bg-slate-950'
      />
      {restored && !failed && (
        <p role='status' className='text-sm'>
          Draft restored from this tab.
        </p>
      )}
      {failed && (
        <p role='alert' className='text-sm'>
          Couldn’t save. Your draft is still here.
        </p>
      )}
      <div className='flex items-center justify-end'>
        <span className='mr-auto hidden sm:inline text-xs'>Ctrl+Enter to save</span>
        <div className='flex gap-1'>
          <button
            type='button'
            className={iconButton}
            disabled={busy}
            onClick={() => {
              if (value !== (initial || '') && !window.confirm('Discard this draft?')) return;
              writeDraft(key, null);
              onCancel();
            }}
          >
            Cancel
          </button>
          <button
            type='button'
            disabled={busy || (!value.trim() && !initial)}
            data-primary=''
            onClick={save}
            className='inline-flex h-8 items-center rounded-lg bg-amber-500 px-3 text-xs font-bold text-black hover:bg-amber-400'
          >
            {busy ? 'Saving…' : failed ? 'Retry' : saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

const Section = ({ title, children }) => (
  <div className='space-y-1'>
    <p className='text-[10px] font-bold uppercase leading-4 tracking-wider text-slate-400'>{title}</p>
    {children}
  </div>
);

const WordDetails = ({ ai }) => (
  <div className='space-y-3'>
    <div className='flex flex-wrap items-baseline gap-x-2'>
      <span className='font-serif text-xl font-bold'>{ai.word}</span>
      {ai.lemma && ai.lemma.toLowerCase() !== ai.word?.toLowerCase() && (
        <span className='text-xs text-slate-500'>({ai.lemma})</span>
      )}
      {ai.partOfSpeech && <span className='text-xs italic text-slate-500'>{ai.partOfSpeech}</span>}
      {ai.pronunciation && <span className='font-mono text-xs text-slate-500'>{ai.pronunciation}</span>}
    </div>
    <Section title={`${ai.targetLanguage || 'Translation'} · in this context`}>
      {ai.contextTranslation ? (
        <p className='rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-3 py-1.5 text-lg font-bold text-[#145b43] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#88dbb6]'>
          {ai.contextTranslation}
        </p>
      ) : (
        <p className='text-xs text-slate-500'>The AI didn’t return a translation. Use Refresh to ask again.</p>
      )}
      {ai.sourceLanguage &&
        ai.targetLanguage &&
        ai.sourceLanguage.toLowerCase() === ai.targetLanguage.toLowerCase() && (
          <p className='text-[11px] leading-4 text-amber-700 dark:text-amber-300'>
            This word is already in {ai.targetLanguage}. Pick another language at the top to translate it.
          </p>
        )}
    </Section>
    {ai.contextMeaning && (
      <Section title='Meaning here'>
        <p className='text-sm'>{ai.contextMeaning}</p>
      </Section>
    )}
    {ai.otherMeanings?.length > 0 && (
      <Section title='Other meanings'>
        <ol className='list-decimal space-y-0.5 pl-5 text-sm'>
          {ai.otherMeanings.map((m, i) => (
            <li key={i}>
              {m.meaning}
              {m.translation && <span className='text-slate-500'> — {m.translation}</span>}
            </li>
          ))}
        </ol>
      </Section>
    )}
    {ai.synonyms?.length > 0 && (
      <Section title='Synonyms'>
        <div className='flex flex-wrap gap-1'>
          {ai.synonyms.map((s) => (
            <span
              key={s}
              className='rounded-full border border-slate-200 px-2 py-0.5 text-xs leading-4 dark:border-slate-700'
            >
              {s}
            </span>
          ))}
        </div>
      </Section>
    )}
    {ai.example && (
      <Section title='Example'>
        <p className='text-sm italic text-slate-600 dark:text-slate-300'>“{ai.example}”</p>
      </Section>
    )}
  </div>
);

const KIND_TITLES = { highlight: 'Highlight', note: 'Note', translation: 'Translation', word: 'Word' };

/**
 * Details of an annotation: change colour, edit/remove note, refresh the AI result, delete.
 * With `unsaved`, it shows a translation/meaning that isn't in the notebook yet, with "Save to notebook".
 */
export const AnnotationCard = ({
  draftKey,
  annotation,
  rect,
  targetLanguage,
  busy,
  tookMs,
  startEditing,
  unsaved = false,
  onSave,
  onUpdate,
  onDelete,
  onRefresh,
  onClose
}) => {
  const [editing, setEditing] = useState(Boolean(startEditing));
  const [copied, setCopied] = useState(false);
  const a = annotation;
  const ai = a.ai || {};
  // Always from ai.provider/ai.model (what actually produced this result),
  // never the currently active AI provider -- those can differ, e.g. when
  // the translate engine is set to Google Translate instead of the AI.
  const providerLabel = ai.provider
    ? ai.provider === 'google-translate'
      ? ai.model || 'Google Translate'
      : [PROVIDER_KINDS[ai.provider]?.label || ai.provider, ai.model ? shortModelLabel(ai.model) : '']
          .filter(Boolean)
          .join(' · ')
    : '';
  const staleLanguage =
    (a.kind === 'translation' || a.kind === 'word') && ai.targetLanguage && ai.targetLanguage !== targetLanguage;
  return (
    <Floating rect={rect} width={400} onClose={onClose} label={KIND_TITLES[a.kind]}>
      <div className='w-[min(400px,calc(100vw-16px))] space-y-3 p-4'>
        <div className='flex items-start justify-between gap-2'>
          <div className='flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500'>
            {a.kind === 'word' ? <LuBookA /> : a.kind === 'translation' ? <LuLanguages /> : <LuHighlighter />}
            {KIND_TITLES[a.kind]}
            {providerLabel && (
              <span className='font-normal normal-case tracking-normal text-slate-400'>· {providerLabel}</span>
            )}
            {tookMs > 0 && (
              <span className='font-normal normal-case tracking-normal tabular-nums text-slate-400'>
                · {formatDuration(tookMs)}
              </span>
            )}
          </div>
          <button
            type='button'
            onClick={onClose}
            className='rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800'
            aria-label='Close'
          >
            <FiX />
          </button>
        </div>

        {a.quote && a.kind !== 'word' && (
          <blockquote className='max-h-32 overflow-y-auto border-l-4 border-amber-400 pl-3 font-serif text-sm text-slate-700 dark:text-slate-300'>
            {a.quote}
          </blockquote>
        )}

        {a.kind === 'translation' && (
          <Section title={`${ai.sourceLanguage ? `${ai.sourceLanguage} → ` : ''}${ai.targetLanguage || ''}`}>
            <p className='max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] p-2 text-sm text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
              {ai.translation}
            </p>
          </Section>
        )}
        {a.kind === 'word' && <WordDetails ai={ai} />}

        {a.kind === 'highlight' && (
          <div className='flex items-center gap-2'>
            <span className='text-xs text-slate-500'>Colour</span>
            <ColorDots value={a.color || 'yellow'} onPick={(color) => onUpdate({ color })} />
          </div>
        )}

        {editing ? (
          <NoteEditor
            draftKey={draftKey || a.id}
            initial={a.note}
            placeholder='Your note…'
            saveLabel={unsaved ? 'Save to notebook' : 'Save note'}
            onSave={async (note) => {
              const saved = await (unsaved ? onSave({ note }) : onUpdate({ note }));
              if (saved) setEditing(false);
              return saved;
            }}
            onCancel={() => setEditing(false)}
          />
        ) : a.note ? (
          <Section title='Note'>
            <p className='whitespace-pre-wrap text-sm'>{a.note}</p>
          </Section>
        ) : null}

        {unsaved && !editing && (
          <div className='flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2 dark:border-slate-800'>
            <div className='flex gap-1'>
              <button
                type='button'
                className={iconButton}
                disabled={busy}
                onClick={onRefresh}
                title={staleLanguage ? `Redo in ${targetLanguage}` : 'Ask the AI again'}
              >
                <FiRefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />
                {staleLanguage ? `Redo in ${targetLanguage}` : 'Refresh'}
              </button>
              <button
                type='button'
                className={iconButton}
                onClick={() => {
                  navigator.clipboard?.writeText(
                    a.kind === 'word' ? `${ai.word} — ${ai.contextTranslation || ai.contextMeaning}` : ai.translation
                  );
                  setCopied(true);
                }}
              >
                <FiCopy className='size-3.5' /> {copied ? 'Copied' : 'Copy'}
              </button>
              <button type='button' className={iconButton} onClick={() => setEditing(true)} title='Save with a note'>
                <FiEdit3 className='size-3.5' /> Note
              </button>
            </div>
            <button
              type='button'
              data-primary=''
              onClick={() => onSave({})}
              className='inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-black hover:bg-amber-400'
              title='Keep it in the notebook and mark it in the book'
            >
              <FiBookmark className='size-3.5' /> Save to notebook
            </button>
          </div>
        )}

        <div
          className={`flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2 dark:border-slate-800 ${unsaved ? 'hidden' : ''}`}
        >
          <div className='flex gap-1'>
            {!editing && (
              <button type='button' className={iconButton} onClick={() => setEditing(true)}>
                <FiEdit3 className='size-3.5' /> {a.note ? 'Edit note' : 'Add note'}
              </button>
            )}
            {(a.kind === 'translation' || a.kind === 'word') && (
              <button
                type='button'
                className={iconButton}
                disabled={busy}
                onClick={onRefresh}
                title={staleLanguage ? `Saved in ${ai.targetLanguage}; redo in ${targetLanguage}` : 'Ask the AI again'}
              >
                <FiRefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />
                {staleLanguage ? `Redo in ${targetLanguage}` : 'Refresh'}
              </button>
            )}
          </div>
          <button type='button' className={`${iconButton} text-rose-600 dark:text-rose-400`} onClick={onDelete}>
            <FiTrash2 className='size-3.5' /> Delete
          </button>
        </div>
      </div>
    </Floating>
  );
};
