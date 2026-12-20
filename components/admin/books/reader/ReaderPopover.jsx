import React, { useLayoutEffect, useRef, useState } from 'react';
import { FiBookmark, FiCopy, FiEdit3, FiRefreshCw, FiTrash2, FiX } from 'react-icons/fi';
import { LuLanguages, LuBookA, LuHighlighter } from 'react-icons/lu';
import { HIGHLIGHT_COLORS } from '@utils/books/reader/useAnnotations';
import { formatDuration } from '@utils/books/useElapsed';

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
      const h = el.offsetHeight;
      const w = el.offsetWidth;
      const below = rect.bottom + 10;
      const top = below + h < window.innerHeight - 8 ? below : Math.max(8, rect.top - h - 10);
      const center = (rect.left + rect.right) / 2;
      const left = Math.min(window.innerWidth - w - 8, Math.max(8, center - w / 2));
      setPosition((p) => (p.top === top && p.left === left ? p : { top, left }));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [rect]);
  return (
    <div
      ref={ref}
      role='dialog'
      aria-label={label}
      onKeyDown={(e) => e.key === 'Escape' && onClose?.()}
      style={{ position: 'fixed', top: position.top, left: position.left, maxWidth: width, zIndex: 60 }}
      className='rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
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

/** Compact toolbar for a fresh selection. */
export const SelectionMenu = ({
  selection,
  targetLanguage,
  onHighlight,
  onAnnotate,
  onTranslate,
  onMeaning,
  onClose
}) => (
  <Floating rect={selection.rect} width={520} onClose={onClose} label='Selection actions'>
    <div className='flex flex-wrap items-center gap-1 p-1.5'>
      <ColorDots onPick={onHighlight} />
      <span className='mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700' />
      <button type='button' className={iconButton} onClick={onAnnotate} title='Highlight and add a note'>
        <FiEdit3 className='size-3.5' /> Annotate
      </button>
      {selection.isWord ? (
        <button
          type='button'
          className={iconButton}
          onClick={onMeaning}
          title={`Meaning in context, other meanings, synonyms (${targetLanguage})`}
        >
          <LuBookA className='size-3.5' /> Meaning
        </button>
      ) : null}
      <button type='button' className={iconButton} onClick={onTranslate} title={`Translate into ${targetLanguage}`}>
        <LuLanguages className='size-3.5' /> Translate
      </button>
      <button
        type='button'
        className={iconButton}
        onClick={() => {
          navigator.clipboard?.writeText(selection.quote);
          onClose();
        }}
        title='Copy'
      >
        <FiCopy className='size-3.5' />
      </button>
    </div>
  </Floating>
);

export const NoteEditor = ({ initial = '', placeholder, onSave, onCancel, saveLabel = 'Save note' }) => {
  const [value, setValue] = useState(initial);
  return (
    <div className='space-y-2'>
      <textarea
        autoFocus
        rows={4}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSave(value.trim());
          if (e.key === 'Escape') onCancel();
        }}
        placeholder={placeholder}
        className='w-full resize-y rounded-lg border border-slate-300 bg-white p-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-slate-700 dark:bg-slate-950'
      />
      <div className='flex items-center justify-between'>
        <span className='text-[11px] leading-4 text-slate-400'>Ctrl+Enter to save</span>
        <div className='flex gap-1'>
          <button type='button' className={iconButton} onClick={onCancel}>
            Cancel
          </button>
          <button
            type='button'
            onClick={() => onSave(value.trim())}
            className='inline-flex h-8 items-center rounded-lg bg-amber-500 px-3 text-xs font-bold text-black hover:bg-amber-400'
          >
            {saveLabel}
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
        <p className='rounded-lg bg-teal-50 px-3 py-1.5 text-lg font-bold text-teal-900 dark:bg-teal-950/50 dark:text-teal-200'>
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
  const staleLanguage =
    (a.kind === 'translation' || a.kind === 'word') && ai.targetLanguage && ai.targetLanguage !== targetLanguage;
  return (
    <Floating rect={rect} width={400} onClose={onClose} label={KIND_TITLES[a.kind]}>
      <div className='w-[min(400px,calc(100vw-16px))] space-y-3 p-4'>
        <div className='flex items-start justify-between gap-2'>
          <div className='flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500'>
            {a.kind === 'word' ? <LuBookA /> : a.kind === 'translation' ? <LuLanguages /> : <LuHighlighter />}
            {KIND_TITLES[a.kind]}
            {ai.provider && (
              <span className='font-normal normal-case tracking-normal text-slate-400'>· {ai.provider}</span>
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
            <p className='max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg bg-indigo-50 p-2 text-sm text-indigo-950 dark:bg-indigo-950/50 dark:text-indigo-100'>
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
            initial={a.note}
            placeholder='Your note…'
            saveLabel={unsaved ? 'Save to notebook' : 'Save note'}
            onSave={(note) => {
              if (unsaved) onSave({ note });
              else onUpdate({ note });
              setEditing(false);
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
