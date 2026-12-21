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
const ExportPanel = ({ annotations, counts, title, describeLocation }) => {
  const uid = useId();
  const available = EXPORT_KINDS.filter((k) => counts[k.id] > 0);
  const [chosen, setChosen] = useState(() => new Set(available.map((k) => k.id)));
  const [format, setFormat] = useState('xlsx');
  const [status, setStatus] = useState('');
  const allChosen = available.length > 0 && available.every((k) => chosen.has(k.id));
  const selected = available.filter((k) => chosen.has(k.id));
  const total = selected.reduce((sum, k) => sum + counts[k.id], 0);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setStatus('');
    try {
      const files = await exportNotebook({
        annotations,
        kinds: [...chosen],
        format,
        title,
        where: (a) => describeLocation(a.location)
      });
      setStatus(files > 1 ? 'Downloads started. Allow multiple files if your browser asks.' : 'Download started.');
    } catch {
      setStatus('Couldn’t create the export. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={s.exportPanel} aria-label='Export notebook' onChange={() => setStatus('')}>
      <div className={s.exportOptions}>
        <fieldset disabled={busy}>
          <legend>
            <span>
              What to include
              <button
                type='button'
                onClick={() => {
                  setStatus('');
                  setChosen(new Set(allChosen ? [] : available.map((k) => k.id)));
                }}
              >
                {allChosen ? 'Clear selection' : 'Select all'}
              </button>
            </span>
          </legend>
          {EXPORT_KINDS.map(({ id, label }) => (
            <label key={id}>
              <input
                type='checkbox'
                checked={!!counts[id] && chosen.has(id)}
                disabled={!counts[id]}
                onChange={() => {
                  const next = new Set(chosen);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  setChosen(next);
                }}
              />
              {label}
              <span>{counts[id] || 0}</span>
            </label>
          ))}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>File format</legend>
          {[
            ['xlsx', 'Excel workbook', 'One file with a sheet for each category.'],
            ['csv', 'CSV files', 'A separate file for each category.']
          ].map(([id, label, help]) => (
            <label key={id}>
              <input type='radio' name={uid} checked={format === id} onChange={() => setFormat(id)} />
              <span>
                {label}
                <small>{help}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {chosen.has('word') && <p>Words include the original sentence and an example in separate columns.</p>}
      </div>
      <footer>
        <p role='status'>
          {status ||
            (total ? `${total} ${total === 1 ? 'entry' : 'entries'} selected` : 'Select at least one category.')}
        </p>
        <button type='button' data-primary onClick={run} disabled={!total || busy}>
          <FiDownload aria-hidden='true' />
          {busy
            ? 'Preparing…'
            : format === 'xlsx'
              ? 'Download Excel file'
              : selected.length > 1
                ? `Download ${selected.length} CSV files`
                : 'Download CSV file'}
        </button>
      </footer>
    </section>
  );
};

const NotebookPanel = ({ annotations, title, describeLocation, onGoTo, onUpdate, onDelete, onClose, undo }) => {
  const locationLabel = (location) =>
    describeLocation?.(location) ||
    (location?.label && !/\.x?html?(?:[#?].*)?$/i.test(location.label) ? location.label : '');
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
        <h2 className='text-sm font-bold'>{exportOpen ? 'Export' : 'Notebook'}</h2>
        <div className='flex items-center gap-1'>
          {annotations.length > 0 && (
            <button
              type='button'
              onClick={() => setExportOpen((v) => !v)}
              aria-expanded={exportOpen}
              className='inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-800'
            >
              {exportOpen ? (
                'Back to notebook'
              ) : (
                <>
                  <FiDownload className='size-3.5' /> Export
                </>
              )}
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
      {exportOpen ? (
        <ExportPanel annotations={annotations} counts={counts} title={title} describeLocation={locationLabel} />
      ) : (
        <>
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
                    <div className='mb-1 flex items-start justify-between gap-3 text-xs leading-4 text-slate-500'>
                      <span className='font-bold uppercase tracking-wide'>{a.kind}</span>
                      <span className='min-w-0 text-right wrap-anywhere'>{locationLabel(a.location)}</span>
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
        </>
      )}
    </aside>
  );
};

export default NotebookPanel;
