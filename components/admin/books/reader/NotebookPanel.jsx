import React, { useId, useMemo, useState } from 'react';
import { FiDownload, FiEdit3, FiSearch, FiTrash2, FiX } from 'react-icons/fi';
import { HIGHLIGHT_COLORS, KIND_UNDERLINE } from '@utils/books/reader/useAnnotations';
import { EXPORT_KINDS, exportNotebook } from '@utils/books/reader/notebookExport';
import s from './Reader.module.css';
import { NoteEditor } from './ReaderPopover';

const TABS = [
  ['all', 'All'],
  ['highlight', 'Highlights'],
  ['note', 'Notes'],
  ['word', 'Words'],
  ['translation', 'Translations']
];

const locationLabel = (location) =>
  location?.format === 'pdf'
    ? `p. ${location.page}`
    : location?.label || (location?.entry || '').split('/').pop() || '';

const sortKey = (a) =>
  a.location?.format === 'pdf'
    ? [a.location.page || 0, a.location.start ?? -1]
    : [a.location?.entry || '', a.location?.start ?? -1];

const compare = (a, b) => {
  const [x1, x2] = sortKey(a);
  const [y1, y2] = sortKey(b);
  if (x1 < y1) return -1;
  if (x1 > y1) return 1;
  return x2 - y2;
};

const summary = (a) => {
  if (a.kind === 'word') return [a.ai.contextTranslation, a.ai.contextMeaning].filter(Boolean).join(' — ');
  if (a.kind === 'translation') return a.ai.translation;
  return '';
};

// Choose what to export (any mix of words, translations, notes, highlights) and the format.
const ExportPanel = ({ annotations, counts, title, describeLocation, onClose }) => {
  const uid = useId();
  const available = EXPORT_KINDS.filter((k) => counts[k.id] > 0);
  const [chosen, setChosen] = useState(() => new Set(available.map((k) => k.id)));
  const [format, setFormat] = useState('xlsx');
  const [status, setStatus] = useState('');
  const allChosen = available.length > 0 && available.every((k) => chosen.has(k.id));
  const toggle = (id) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const run = async () => {
    const files = await exportNotebook({
      annotations,
      kinds: [...chosen],
      format,
      title,
      where: (a) => describeLocation?.(a.location) || locationLabel(a.location)
    });
    setStatus(
      files ? `Downloaded ${files === 1 ? '1 file' : `${files} files`}.` : 'Nothing to export for that choice.'
    );
  };
  return (
    <div className='space-y-3 border-b border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900'>
      <fieldset>
        <legend className='mb-1.5 font-semibold text-slate-700 dark:text-slate-200'>Export</legend>
        <label className='flex min-h-7 items-center gap-2 font-semibold'>
          <input
            type='checkbox'
            checked={allChosen}
            disabled={!available.length}
            onChange={() => setChosen(new Set(allChosen ? [] : available.map((k) => k.id)))}
            className='size-4 accent-amber-600'
          />
          Everything
        </label>
        <div className='grid grid-cols-2 gap-x-3 pl-6'>
          {EXPORT_KINDS.map((k) => (
            <label
              key={k.id}
              className={`flex min-h-7 items-center gap-2 ${counts[k.id] ? '' : 'text-slate-400 dark:text-slate-600'}`}
            >
              <input
                type='checkbox'
                checked={chosen.has(k.id)}
                disabled={!counts[k.id]}
                onChange={() => toggle(k.id)}
                className='size-4 accent-amber-600'
              />
              {k.label} <span className='opacity-60'>{counts[k.id] || 0}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className='mb-1.5 font-semibold text-slate-700 dark:text-slate-200'>Format</legend>
        {[
          ['xlsx', 'Excel workbook', 'one tab per type'],
          ['csv', 'CSV', 'one file per type']
        ].map(([id, label, help]) => (
          <label key={id} className='flex min-h-7 items-center gap-2'>
            <input
              type='radio'
              name={`${uid}-format`}
              checked={format === id}
              onChange={() => setFormat(id)}
              className='size-4 accent-amber-600'
            />
            {label} <span className='text-slate-500 dark:text-slate-400'>({help})</span>
          </label>
        ))}
      </fieldset>
      <p className='text-slate-500 dark:text-slate-400'>
        Words get separate columns for the sentence in the book and an example sentence.
      </p>
      <div className='flex items-center justify-between gap-2'>
        <span aria-live='polite' className='text-slate-600 dark:text-slate-300'>
          {status}
        </span>
        <div className='flex gap-1'>
          <button
            type='button'
            onClick={onClose}
            className='h-8 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800'
          >
            Close
          </button>
          <button
            type='button'
            onClick={run}
            disabled={!chosen.size}
            className='inline-flex h-8 items-center gap-1 rounded-lg bg-amber-500 px-3 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50'
          >
            <FiDownload className='size-3.5' /> Download
          </button>
        </div>
      </div>
    </div>
  );
};

const NotebookPanel = ({ annotations, title, describeLocation, onGoTo, onUpdate, onDelete, onClose, undo }) => {
  const [tab, setTab] = useState('all');
  const [exportOpen, setExportOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState(null);

  const counts = useMemo(() => {
    const c = { all: annotations.length };
    for (const a of annotations) c[a.kind] = (c[a.kind] || 0) + 1;
    return c;
  }, [annotations]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return annotations
      .filter((a) => tab === 'all' || a.kind === tab)
      .filter((a) => !q || `${a.quote} ${a.note} ${summary(a)}`.toLowerCase().includes(q))
      .sort(compare);
  }, [annotations, tab, query]);

  return (
    <aside
      className='flex w-full max-w-sm shrink-0 flex-col border-l border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
      aria-label='Notebook'
    >
      <div className='flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800'>
        <h2 className='text-sm font-bold'>Notebook</h2>
        <div className='flex items-center gap-1'>
          {annotations.length > 0 && (
            <button
              type='button'
              onClick={() => setExportOpen((v) => !v)}
              aria-expanded={exportOpen}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-800 ${exportOpen ? 'bg-slate-200 dark:bg-slate-800' : ''}`}
              title='Download words, translations, notes or highlights as Excel or CSV'
            >
              <FiDownload className='size-3.5' /> Export
            </button>
          )}
          <button
            type='button'
            onClick={onClose}
            className='rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800'
            aria-label='Close notebook'
          >
            <FiX />
          </button>
        </div>
      </div>
      {exportOpen && (
        <ExportPanel
          annotations={annotations}
          counts={counts}
          title={title}
          describeLocation={describeLocation}
          onClose={() => setExportOpen(false)}
        />
      )}
      <div className={s.filters}>
        <select aria-label='Filter notebook' value={tab} onChange={(e) => setTab(e.target.value)}>
          {TABS.map(([id, label]) => (
            <option key={id} value={id}>
              {label} ({counts[id] || 0})
            </option>
          ))}
        </select>
        <div className='flex flex-wrap gap-1'>
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type='button'
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${tab === id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'}`}
            >
              {label} <span className='opacity-60'>{counts[id] || 0}</span>
            </button>
          ))}
        </div>
        <label className='flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-900'>
          <FiSearch className='size-3.5 text-slate-400' />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label='Search notebook'
            placeholder='Search notebook'
            className='h-8 w-full bg-transparent text-xs focus:outline-none'
          />
        </label>
      </div>
      {undo}
      <ul className='min-h-0 flex-1 space-y-2 overflow-y-auto p-3'>
        {visible.length === 0 && (
          <li className='p-4 text-center text-xs text-slate-500'>
            {annotations.length
              ? 'Nothing matches.'
              : 'Select text in the book to highlight, annotate, translate or look up a word.'}
          </li>
        )}
        {visible.map((a) => {
          const accent =
            a.kind === 'highlight'
              ? HIGHLIGHT_COLORS[a.color || 'yellow'].swatch
              : a.kind === 'note'
                ? '#f59e0b'
                : KIND_UNDERLINE[a.kind];
          return (
            <li
              key={a.id}
              className='group rounded-lg border border-slate-200 bg-white p-2.5 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900'
              style={{ borderLeft: `4px solid ${accent}` }}
            >
              <button type='button' className='block w-full text-left' onClick={() => onGoTo(a)}>
                <div className='mb-1 flex items-center justify-between text-[10px] font-bold uppercase leading-4 tracking-wide text-slate-400'>
                  <span>{a.kind}</span>
                  <span>{locationLabel(a.location)}</span>
                </div>
                {a.kind === 'word' ? (
                  <p className='font-serif font-bold'>{a.ai.word || a.quote}</p>
                ) : (
                  a.quote && <p className='line-clamp-3 font-serif text-slate-700 dark:text-slate-300'>{a.quote}</p>
                )}
                {summary(a) && (
                  <p className='mt-1 line-clamp-3 text-xs text-slate-600 dark:text-slate-400'>{summary(a)}</p>
                )}
              </button>
              {editingId === a.id ? (
                <div className='mt-2'>
                  <NoteEditor
                    draftKey={a.id}
                    initial={a.note}
                    onSave={async (note) => {
                      const saved = await (a.kind === 'note' && !note ? onDelete(a.id) : onUpdate(a.id, { note }));
                      if (saved) setEditingId(null);
                      return saved;
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                a.note && (
                  <p className='mt-1.5 whitespace-pre-wrap rounded bg-amber-50 px-2 py-1 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100'>
                    {a.note}
                  </p>
                )
              )}
              <div className='mt-1.5 flex justify-end gap-1'>
                <button
                  type='button'
                  onClick={() => setEditingId(a.id)}
                  className='inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] leading-4 hover:bg-slate-100 dark:hover:bg-slate-800'
                >
                  <FiEdit3 className='size-3' /> {a.note ? 'Edit' : 'Note'}
                </button>
                <button
                  type='button'
                  onClick={() => onDelete(a.id)}
                  className='inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] leading-4 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                >
                  <FiTrash2 className='size-3' /> Delete
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
};

export default NotebookPanel;
