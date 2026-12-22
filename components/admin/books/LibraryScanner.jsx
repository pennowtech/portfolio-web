import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiArrowRight,
  FiBookOpen,
  FiCheck,
  FiCheckCircle,
  FiChevronDown,
  FiChevronRight,
  FiCopy,
  FiEdit3,
  FiExternalLink,
  FiEye,
  FiFolder,
  FiFolderPlus,
  FiGlobe,
  FiHardDrive,
  FiInfo,
  FiRefreshCw,
  FiSave,
  FiSearch,
  FiSmartphone,
  FiTablet,
  FiTrash2,
  FiX,
  FiXCircle
} from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { fetchBooks } from '@utils/books/bookApi';
import { getBookCoverSrc } from '@utils/books/bookService';
import { loadBookSettings, saveBookSettings } from '@utils/books/bookSettingsStore';
import { getActiveProviderCreds, loadAiConfig } from '@utils/admin/aiConfigStore';
import {
  RENAME_PATTERNS,
  SHELF_OPTIONS,
  STATUS_OPTIONS,
  applyRenamePattern,
  buildOperation,
  buildOperations,
  copyDeletes,
  cleanFileBase,
  fileSourceFor,
  formatBytes,
  isMoved,
  isRenamed,
  joinPath,
  sepFor,
  isPhoneLocation,
  matchLibrary,
  mergeLookup,
  patchRow,
  mergeScanned,
  pendingKind,
  toRow
} from '@utils/books/library/scannerModel';
import { aiConnOpts } from '@utils/admin/aiConnOpts';
import { Elapsed, formatDuration } from '@utils/books/useElapsed';

const ROWS_PAGE = 100;
const RECENT_KEY = 'sb_books_scanner_recent';
const API = '/api/admin/books/library';

const postJson = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false)
    throw new Error(payload?.error?.message || payload?.message || 'Request failed.');
  return payload;
};

const inputBaseClass =
  'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const inputClass = `w-full ${inputBaseClass}`;
const buttonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
const primaryButtonClass =
  'inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-bold text-black shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50';

const LOCATION_ICONS = {
  kindle: FiTablet,
  ereader: FiTablet,
  phone: FiSmartphone,
  drive: FiHardDrive,
  folder: FiFolder
};

const MATCH_LABELS = {
  linked: 'Saved · linked to this file',
  'same-file': 'Saved · same file elsewhere',
  isbn: 'In library · ISBN match',
  title: 'In library · title match'
};

const Badge = ({ tone = 'slate', children, title }) => {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    amber:
      'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700/60',
    emerald:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-700/60',
    rose: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/40 dark:text-rose-200 dark:border-rose-700/60',
    indigo:
      'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-200 dark:border-indigo-700/60',
    cyan: 'bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-900/40 dark:text-cyan-200 dark:border-cyan-700/60'
  };
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] leading-4 font-semibold leading-4 ${tones[tone]}`}
    >
      {children}
    </span>
  );
};

const CoverThumb = ({ row }) => {
  const [failed, setFailed] = useState(false);
  const libraryCover = row.libraryMatch?.book ? getBookCoverSrc(row.libraryMatch.book) : null;
  const src =
    row.edit.coverUrl ||
    (row.meta?.hasCover && !failed ? `${API}/cover?path=${encodeURIComponent(row.path)}` : libraryCover);
  if (!src || (failed && !row.edit.coverUrl && !libraryCover))
    return (
      <div className='grid h-16 w-11 shrink-0 place-items-center rounded border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-200 text-[10px] leading-4 font-bold text-slate-500 dark:border-slate-700 dark:from-slate-800 dark:to-slate-900'>
        {row.format}
      </div>
    );
  return (
    // Local API and arbitrary cover hosts; next/image optimisation doesn't apply here.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=''
      loading='lazy'
      decoding='async'
      onError={() => setFailed(true)}
      className='h-16 w-11 shrink-0 rounded border border-slate-200 object-cover dark:border-slate-700'
    />
  );
};

// Shown whenever a phone is reached through Windows' File transfer (MTP) mode instead of USB debugging.
const MtpNotice = () => (
  <div
    role='note'
    className='space-y-1.5 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs text-sky-950 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-100'
  >
    <p className='flex items-center gap-1.5 text-sm font-bold'>
      <FiSmartphone /> Phone connected in File transfer (MTP) mode: limitations
    </p>
    <ul className='list-disc space-y-0.5 pl-5'>
      <li>
        <strong>Slower:</strong> each book is copied to this computer the first time its details are read or it is
        opened (later scans and opens use the cached copy). A first scan of a large library can take minutes.
      </li>
      <li>
        <strong>Changes on the phone are slow:</strong> moves/renames take a few seconds each, copying a book{' '}
        <em>onto</em> the phone can take 15 s or more per file.
      </li>
      <li>
        <strong>Keep the phone unlocked</strong> and in File transfer mode while scanning or applying; a locked phone
        hides its storage.
      </li>
      <li>
        <strong>No “Show in folder”</strong> for phone books; “Open in app” opens the cached copy on this computer.
      </li>
      <li>Windows only. Deleting removes the file from the phone permanently.</li>
    </ul>
    <p>
      For fast, reliable access turn on USB debugging: Settings → About phone → Software information → tap{' '}
      <em>Build number</em> 7 times → Developer options → <em>USB debugging</em>, then accept the prompt on the phone.
      It then appears as “· USB debugging”.
    </p>
  </div>
);

const Field = ({ label, children, className = '' }) => (
  <label className={`block space-y-1 ${className}`}>
    <span className='text-[11px] leading-4 font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
      {label}
    </span>
    {children}
  </label>
);

// ─── row detail editor ──────────────────────────────────────────────────────
const RowEditor = ({ row, onChange, sep }) => {
  const setEdit = (patch) => onChange({ edit: { ...row.edit, ...patch } });
  const match = row.libraryMatch;
  return (
    <div className='grid gap-4 border-t border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40 lg:grid-cols-[1fr_1fr]'>
      <div className='space-y-3'>
        <h4 className='text-xs font-bold uppercase tracking-wide text-slate-500'>File</h4>
        <Field label='File name'>
          <input
            className={inputClass}
            value={row.targetName}
            onChange={(e) => onChange({ targetName: e.target.value })}
            onBlur={(e) => {
              const base = cleanFileBase(e.target.value.replace(new RegExp(`\\.${row.ext}$`, 'i'), ''));
              onChange({ targetName: base ? `${base}.${row.ext}` : row.name });
            }}
          />
        </Field>
        <Field label='Folder'>
          <input
            className={inputClass}
            value={row.targetDir}
            onChange={(e) => onChange({ targetDir: e.target.value })}
            placeholder={row.dir}
          />
        </Field>
        {(isMoved(row) || isRenamed(row)) && (
          <p className='break-all text-xs text-amber-700 dark:text-amber-300'>
            Will move to <span className='font-mono'>{joinPath(row.targetDir, row.targetName, sep)}</span>{' '}
            <button
              type='button'
              className='underline'
              onClick={() => onChange({ targetDir: row.dir, targetName: row.name })}
            >
              undo
            </button>
          </p>
        )}
        <Field label='Device / source label'>
          <input
            className={inputClass}
            value={row.fileSource}
            onChange={(e) => onChange({ fileSource: e.target.value })}
            placeholder='Kindle, Laptop, NAS…'
          />
        </Field>
        <div className='flex flex-wrap gap-4 pt-1 text-sm'>
          <label className='inline-flex items-center gap-2'>
            <input
              type='checkbox'
              checked={row.save}
              onChange={(e) => onChange({ save: e.target.checked })}
              className='size-4 accent-amber-500'
            />
            Save to library
          </label>
          {match && match.reason !== 'linked' && row.save && (
            <select
              className={`${inputBaseClass} w-auto`}
              value={row.saveMode}
              onChange={(e) => onChange({ saveMode: e.target.value })}
            >
              <option value='update'>Link to “{match.book.title.slice(0, 40)}”</option>
              <option value='new'>Save as a new book</option>
            </select>
          )}
          {row.save && row.saveMode === 'update' && match && (
            <label
              className='inline-flex items-center gap-2'
              title='Off: only empty fields of the saved book are filled in.'
            >
              <input
                type='checkbox'
                checked={row.overwrite}
                onChange={(e) => onChange({ overwrite: e.target.checked })}
                className='size-4 accent-amber-500'
              />
              Overwrite saved details
            </label>
          )}
          {row.meta?.hasCover && (
            <label className='inline-flex items-center gap-2'>
              <input
                type='checkbox'
                checked={row.useEmbeddedCover}
                onChange={(e) => onChange({ useEmbeddedCover: e.target.checked })}
                className='size-4 accent-amber-500'
              />
              Use embedded cover if none found
            </label>
          )}
        </div>
        {row.meta?.metadataError && (
          <p className='text-xs text-rose-600'>Embedded metadata unreadable: {row.meta.metadataError}</p>
        )}
      </div>
      <div className='space-y-3'>
        <h4 className='text-xs font-bold uppercase tracking-wide text-slate-500'>Book details</h4>
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Title' className='col-span-2'>
            <input className={inputClass} value={row.edit.title} onChange={(e) => setEdit({ title: e.target.value })} />
          </Field>
          <Field label='Author' className='col-span-2'>
            <input
              className={inputClass}
              value={row.edit.author}
              onChange={(e) => setEdit({ author: e.target.value })}
            />
          </Field>
          <Field label='Shelf'>
            <select className={inputClass} value={row.edit.shelf} onChange={(e) => setEdit({ shelf: e.target.value })}>
              {SHELF_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label='Status'>
            <select
              className={inputClass}
              value={row.edit.status}
              onChange={(e) => setEdit({ status: e.target.value })}
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label='Genre'>
            <input className={inputClass} value={row.edit.genre} onChange={(e) => setEdit({ genre: e.target.value })} />
          </Field>
          <Field label='Publisher'>
            <input
              className={inputClass}
              value={row.edit.publisher}
              onChange={(e) => setEdit({ publisher: e.target.value })}
            />
          </Field>
          <Field label='Year'>
            <input
              className={inputClass}
              inputMode='numeric'
              value={row.edit.publishedYear}
              onChange={(e) => setEdit({ publishedYear: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            />
          </Field>
          <Field
            label={row.meta?.pagesEstimated && row.edit.totalPages === row.meta.pages ? 'Pages (estimated)' : 'Pages'}
          >
            <input
              className={inputClass}
              inputMode='numeric'
              value={row.edit.totalPages}
              onChange={(e) => setEdit({ totalPages: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            />
          </Field>
          <Field label='ISBN'>
            <input className={inputClass} value={row.edit.isbn} onChange={(e) => setEdit({ isbn: e.target.value })} />
          </Field>
          <Field label='Language'>
            <input
              className={inputClass}
              value={row.edit.language}
              onChange={(e) => setEdit({ language: e.target.value })}
            />
          </Field>
          <Field label='Rating (0–5)'>
            <input
              className={inputClass}
              inputMode='decimal'
              value={row.edit.rating}
              onChange={(e) => setEdit({ rating: e.target.value.replace(/[^\d.]/g, '').slice(0, 3) })}
              onBlur={(e) => {
                const n = Number(e.target.value);
                setEdit({ rating: e.target.value === '' || !Number.isFinite(n) ? '' : Math.min(5, Math.max(0, n)) });
              }}
            />
          </Field>
          <Field label='Cover image URL' className='col-span-2'>
            <input
              className={inputClass}
              value={row.edit.coverUrl}
              onChange={(e) => setEdit({ coverUrl: e.target.value })}
              placeholder='Filled by online lookup, or paste a URL'
            />
          </Field>
          <Field label='Description' className='col-span-2'>
            <textarea
              rows={3}
              className={inputClass}
              value={row.edit.description}
              onChange={(e) => setEdit({ description: e.target.value })}
            />
          </Field>
        </div>
      </div>
    </div>
  );
};

// ─── duplicate resolver ─────────────────────────────────────────────────────
const DuplicatePanel = ({ groups, rowsById, updateRow, onView }) => {
  if (!groups.length) return null;
  return (
    <section className='space-y-3 rounded-2xl border border-rose-300/60 bg-rose-50/40 p-4 dark:border-rose-900/60 dark:bg-rose-950/20'>
      <div className='flex items-center gap-2'>
        <FiCopy className='size-4 text-rose-600' />
        <h2 className='text-sm font-bold text-slate-900 dark:text-white'>Duplicates ({groups.length})</h2>
        <span className='text-xs text-slate-500'>
          Choose what to keep. Nothing is deleted until you review and apply.
        </span>
      </div>
      {groups.map((group) => {
        const rows = group.ids.map((id) => rowsById.get(id)).filter(Boolean);
        if (rows.length < 2) return null;
        const keepOnly = (keepId) =>
          rows.forEach((r) =>
            updateRow(r.id, { action: r.id === keepId ? 'keep' : 'delete', save: r.id === keepId ? r.save : false })
          );
        return (
          <div
            key={group.id}
            className='rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900'
          >
            <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                <Badge tone={group.kind === 'identical' ? 'rose' : 'amber'}>
                  {group.kind === 'identical'
                    ? 'Identical files (same content)'
                    : 'Same title & author, different files'}
                </Badge>
                <span className='text-sm font-semibold text-slate-800 dark:text-slate-100'>
                  {rows[0].edit.title || rows[0].name}
                </span>
              </div>
              <button
                type='button'
                className={buttonClass}
                onClick={() => rows.forEach((r) => updateRow(r.id, { action: 'keep' }))}
              >
                <FiCheck className='size-3.5' /> Keep all
              </button>
            </div>
            <ul className='divide-y divide-slate-100 dark:divide-slate-800'>
              {rows.map((r) => (
                <li
                  key={r.id}
                  className={`flex flex-wrap items-center gap-3 py-2 ${r.action === 'delete' ? 'opacity-70' : ''}`}
                >
                  <div className='min-w-0 flex-1'>
                    <p
                      className={`truncate text-sm font-medium ${r.action === 'delete' ? 'text-rose-700 line-through dark:text-rose-300' : 'text-slate-800 dark:text-slate-100'}`}
                    >
                      {r.name}
                    </p>
                    <p className='truncate font-mono text-[11px] leading-4 text-slate-500' title={r.dir}>
                      {r.dir}
                    </p>
                  </div>
                  <span className='text-xs text-slate-500'>
                    {r.format} · {formatBytes(r.size)} · {new Date(r.modifiedAt).toLocaleDateString()}
                  </span>
                  {r.viewer && (
                    <button type='button' className={buttonClass} onClick={() => onView(r)}>
                      <FiEye className='size-3.5' /> View
                    </button>
                  )}
                  <button type='button' className={buttonClass} onClick={() => keepOnly(r.id)}>
                    Keep only this
                  </button>
                  <div className='inline-flex overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700'>
                    <button
                      type='button'
                      onClick={() => updateRow(r.id, { action: 'keep' })}
                      className={`px-3 py-1.5 text-xs font-semibold ${r.action === 'keep' ? 'bg-emerald-500 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'}`}
                    >
                      Keep
                    </button>
                    <button
                      type='button'
                      onClick={() => updateRow(r.id, { action: 'delete', save: false })}
                      className={`px-3 py-1.5 text-xs font-semibold ${r.action === 'delete' ? 'bg-rose-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'}`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
};

// ─── already in the library at another location ─────────────────────────────
const KeepDelete = ({ value, onChange, label }) => (
  <div
    className='inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700'
    role='group'
    aria-label={label}
  >
    <button
      type='button'
      onClick={() => onChange('keep')}
      aria-pressed={value !== 'delete'}
      className={`px-3 py-1.5 text-xs font-semibold ${value !== 'delete' ? 'bg-emerald-500 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'}`}
    >
      Keep
    </button>
    <button
      type='button'
      onClick={() => onChange('delete')}
      aria-pressed={value === 'delete'}
      className={`px-3 py-1.5 text-xs font-semibold ${value === 'delete' ? 'bg-rose-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'}`}
    >
      Delete
    </button>
  </div>
);

/**
 * Scanned files whose library book is also stored somewhere else (the file the book points at, or
 * copies recorded in the device catalog). Shows every location side by side; nothing changes until
 * Review & apply.
 */
const OtherLocationsPanel = ({ rows, rowsByPath, updateRow, reachable, onView }) => {
  const items = rows.filter((r) => r.libraryMatch?.otherCopies?.length);
  if (!items.length) return null;
  return (
    <section className='space-y-3 rounded-2xl border border-cyan-300/70 bg-cyan-50/40 p-4 dark:border-cyan-900/60 dark:bg-cyan-950/20'>
      <div className='flex flex-wrap items-center gap-2'>
        <FiBookOpen className='size-4 text-cyan-600' />
        <h2 className='text-sm font-bold text-slate-900 dark:text-white'>
          Already in your library at another location ({items.length})
        </h2>
        <span className='text-xs text-slate-500'>
          Keep all copies, or pick which to delete. Nothing changes until you review and apply.
        </span>
      </div>
      {items.map((r) => {
        const book = r.libraryMatch.book;
        const copies = r.libraryMatch.otherCopies;
        // A copy that is also in this scan is handled through its own row.
        const copyAction = (path) =>
          (rowsByPath.get(path) ? rowsByPath.get(path).action : r.copyActions?.[path]) || 'keep';
        const setCopyAction = (copy, action) => {
          const twin = rowsByPath.get(copy.path);
          if (twin) updateRow(twin.id, { action, save: action === 'delete' ? false : twin.save });
          else updateRow(r.id, (row) => ({ copyActions: { ...row.copyActions, [copy.path]: action } }));
          // Deleting the file the library book points at: point the book at this scanned copy instead.
          if (action === 'delete' && copy.linked && r.action !== 'delete')
            updateRow(r.id, { save: true, saveMode: 'update' });
        };
        const linkedHere = r.libraryMatch.reason === 'linked' || (r.save && r.saveMode === 'update');
        const allKept = r.action !== 'delete' && copies.every((c) => copyAction(c.path) !== 'delete');
        return (
          <div
            key={r.id}
            className='space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900'
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <p className='text-sm font-semibold text-slate-900 dark:text-white'>
                “{book.title}” <span className='font-normal text-slate-500'>by {book.author}</span>
              </p>
              <button
                type='button'
                className={buttonClass}
                disabled={allKept}
                onClick={() => {
                  updateRow(r.id, { action: 'keep', copyActions: {} });
                  for (const c of copies)
                    if (rowsByPath.get(c.path)) updateRow(rowsByPath.get(c.path).id, { action: 'keep' });
                }}
              >
                <FiCheck className='size-3.5' /> Keep all
              </button>
            </div>
            <ul className='divide-y divide-slate-100 dark:divide-slate-800'>
              <li className={`flex flex-wrap items-center gap-3 py-2 ${r.action === 'delete' ? 'opacity-70' : ''}`}>
                <div className='min-w-0 flex-1'>
                  <p className='flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200'>
                    <Badge tone='amber'>Found in this scan</Badge>
                    {linkedHere && (
                      <Badge tone='emerald'>
                        library book {r.libraryMatch.reason === 'linked' ? 'points here' : 'will point here'}
                      </Badge>
                    )}
                  </p>
                  <p
                    className={`truncate font-mono text-[11px] leading-4 ${r.action === 'delete' ? 'text-rose-700 line-through dark:text-rose-300' : 'text-slate-500'}`}
                    title={r.path}
                  >
                    {r.path}
                  </p>
                </div>
                <span className='text-xs text-slate-500'>
                  {r.format} · {formatBytes(r.size)}
                </span>
                {r.viewer && (
                  <button type='button' className={buttonClass} onClick={() => onView(r)}>
                    <FiEye className='size-3.5' /> View
                  </button>
                )}
                <KeepDelete
                  label='This scanned copy'
                  value={r.action}
                  onChange={(action) => updateRow(r.id, { action, save: action === 'delete' ? false : r.save })}
                />
              </li>
              {copies.map((c) => {
                const action = copyAction(c.path);
                const status = c.missing
                  ? { tone: 'slate', text: 'no longer found at last scan' }
                  : reachable.has(c.path)
                    ? { tone: 'emerald', text: 'available now' }
                    : { tone: 'slate', text: 'device not connected' };
                return (
                  <li
                    key={c.path}
                    className={`flex flex-wrap items-center gap-3 py-2 ${action === 'delete' ? 'opacity-70' : ''}`}
                  >
                    <div className='min-w-0 flex-1'>
                      <p className='flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200'>
                        <Badge tone='cyan'>{c.deviceLabel || 'Saved location'}</Badge>
                        {c.linked && <Badge tone='emerald'>library book points here</Badge>}
                        <Badge tone={status.tone}>{status.text}</Badge>
                        {rowsByPath.get(c.path) && <Badge>also in this scan</Badge>}
                        {c.size && r.size === c.size && (
                          <Badge title='Same size as the scanned copy: probably identical'>same size</Badge>
                        )}
                      </p>
                      <p
                        className={`truncate font-mono text-[11px] leading-4 ${action === 'delete' ? 'text-rose-700 line-through dark:text-rose-300' : 'text-slate-500'}`}
                        title={c.path}
                      >
                        {c.path}
                      </p>
                    </div>
                    {c.size ? <span className='text-xs text-slate-500'>{formatBytes(c.size)}</span> : null}
                    <KeepDelete
                      label={`Copy at ${c.path}`}
                      value={action}
                      onChange={(next) => setCopyAction(c, next)}
                    />
                  </li>
                );
              })}
            </ul>
            {r.action !== 'delete' && r.libraryMatch.reason !== 'linked' && (
              <label className='flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300'>
                <input
                  type='checkbox'
                  checked={r.save && r.saveMode === 'update'}
                  onChange={(e) => updateRow(r.id, { save: e.target.checked, saveMode: 'update' })}
                  className='size-4 accent-amber-500'
                />
                Use this scanned copy for the library book (only empty details are filled in)
              </label>
            )}
            {copies.some((c) => c.linked && copyAction(c.path) === 'delete') && r.action === 'delete' && (
              <p className='text-xs text-amber-700 dark:text-amber-300'>
                All copies you know of are marked for deletion: the library book keeps its details but will have no
                file.
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
};

// ─── review & apply dialog ──────────────────────────────────────────────────
const ReviewSection = ({ title, tone, items, render, included, onToggle }) =>
  items.length ? (
    <div className={`space-y-1.5 ${included ? '' : 'opacity-50'}`}>
      <label className={`flex cursor-pointer items-center gap-2 text-xs font-bold uppercase tracking-wide ${tone}`}>
        <input type='checkbox' checked={included} onChange={(e) => onToggle(e.target.checked)} className='size-4' />
        {title} ({items.length})
        {!included && (
          <span className='font-normal normal-case tracking-normal text-slate-500'>— not now, stays pending</span>
        )}
      </label>
      <ul className='max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800'>
        {items.map(render)}
      </ul>
    </div>
  ) : null;

const ReviewDialog = ({ rows, sep, onClose, onApplied }) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  // Each kind of change can be applied on its own (e.g. only the deletions now, saves later).
  const [include, setInclude] = useState({ delete: true, move: true, save: true });
  const toggle = (kind) => (value) => setInclude((current) => ({ ...current, [kind]: value }));
  // Deletes: scanned files marked for deletion, plus other copies (elsewhere) of their library books.
  const copyItems = [];
  for (const r of rows)
    for (const path of copyDeletes(r))
      if (!copyItems.some((c) => c.path === path))
        copyItems.push({
          id: `copy:${path}`,
          path,
          note: `other copy of “${r.libraryMatch?.book?.title || r.edit.title}”`
        });
  const deletes = [...rows.filter((r) => r.action === 'delete'), ...copyItems];
  const moves = rows.filter((r) => r.action !== 'delete' && (isMoved(r) || isRenamed(r)));
  const saves = rows.filter((r) => r.action !== 'delete' && r.save);
  const invalidSaves = include.save ? saves.filter((r) => !r.edit.title.trim()) : [];
  // Copy deletes run first; the same copy staged from two rows is deleted once.
  const operations = (() => {
    const all = rows.flatMap((r) => buildOperations(r, include));
    const seen = new Set();
    return [
      ...all.filter((op) => op.key.startsWith('copy:')),
      ...all.filter((op) => !op.key.startsWith('copy:'))
    ].filter((op) => {
      const id = op.action === 'delete' ? `delete:${op.sourcePath}` : op.key;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  })();
  const needsDeleteConfirm = include.delete && deletes.length > 0;

  const apply = async () => {
    setApplying(true);
    setError('');
    try {
      const payload = await postJson(`${API}/apply`, { operations });
      onApplied(payload.results, include);
    } catch (err) {
      setError(err.message);
      setApplying(false);
    }
  };

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4'
      role='dialog'
      aria-modal='true'
      aria-labelledby='review-title'
    >
      <div className='max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900'>
        <div className='flex items-start justify-between'>
          <div>
            <h2 id='review-title' className='text-lg font-black text-slate-900 dark:text-white'>
              Review changes
            </h2>
            <p className='text-sm text-slate-500'>
              Files are changed first; each book record is saved once its file change succeeds.
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800'
            aria-label='Close'
          >
            <FiX className='size-5' />
          </button>
        </div>
        <ReviewSection
          title='Delete from device'
          tone='text-rose-600'
          items={deletes}
          included={include.delete}
          onToggle={toggle('delete')}
          render={(r) => (
            <li key={r.id} className='break-all font-mono text-rose-700 dark:text-rose-300'>
              {r.path}
              {r.note && <span className='ml-1 font-sans text-slate-500'>({r.note})</span>}
            </li>
          )}
        />
        <ReviewSection
          title='Move / rename'
          tone='text-amber-600'
          items={moves}
          included={include.move}
          onToggle={toggle('move')}
          render={(r) => (
            <li key={r.id} className='break-all font-mono text-slate-600 dark:text-slate-300'>
              {r.path} <FiArrowRight className='inline size-3' />{' '}
              <span className='text-amber-700 dark:text-amber-300'>{joinPath(r.targetDir, r.targetName, sep)}</span>
            </li>
          )}
        />
        <ReviewSection
          title='Save to library'
          tone='text-emerald-600'
          items={saves}
          included={include.save}
          onToggle={toggle('save')}
          render={(r) => (
            <li key={r.id} className='flex justify-between gap-2'>
              <span className='truncate text-slate-700 dark:text-slate-200'>
                {r.edit.title || <em className='text-rose-600'>missing title</em>} — {r.edit.author || 'Unknown Author'}
              </span>
              <span className='shrink-0 text-slate-500'>
                {r.saveMode === 'update' && r.libraryMatch
                  ? r.overwrite
                    ? 'update record'
                    : 'link + fill gaps'
                  : 'new record'}
              </span>
            </li>
          )}
        />
        {needsDeleteConfirm && (
          <label className='flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'>
            <input
              type='checkbox'
              checked={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.checked)}
              className='mt-0.5 size-4 accent-rose-600'
            />
            I understand {deletes.length === 1 ? 'this file is' : `these ${deletes.length} files are`} permanently
            deleted from the device (not sent to the recycle bin).
          </label>
        )}
        {invalidSaves.length > 0 && (
          <p className='text-sm text-rose-600'>
            {invalidSaves.length} book(s) to save have no title. Add one or untick “Save to library”.
          </p>
        )}
        {error && <p className='text-sm text-rose-600'>{error}</p>}
        <div className='flex justify-end gap-2'>
          <button type='button' className={buttonClass} onClick={onClose} disabled={applying}>
            Back
          </button>
          <button
            type='button'
            className={primaryButtonClass}
            onClick={apply}
            disabled={
              applying || !operations.length || (needsDeleteConfirm && !confirmDelete) || invalidSaves.length > 0
            }
          >
            {applying ? <FiRefreshCw className='size-4 animate-spin' /> : <FiCheckCircle className='size-4' />} Apply{' '}
            {operations.length} change{operations.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── main component ─────────────────────────────────────────────────────────
const LibraryScanner = () => {
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [scanPath, setScanPath] = useState('');
  const [recent, setRecent] = useState([]);
  const [recursive, setRecursive] = useState(true);
  const [extensions, setExtensions] = useState([]);
  const [minSizeKb, setMinSizeKb] = useState(20);
  const [sourceLabel, setSourceLabel] = useState('');
  const [autoLookup, setAutoLookup] = useState(true);
  const [rememberInCatalog, setRememberInCatalog] = useState(true);
  // Live scan progress: { phase: 'listing' | 'reading' | 'finishing', done, total, found }
  const [progress, setProgress] = useState(null);
  const scanAbortRef = useRef(null);
  // Long lists (a phone can have 1,000+ files) render a page at a time.
  const [visibleCount, setVisibleCount] = useState(ROWS_PAGE);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanInfo, setScanInfo] = useState(null);
  const [rows, setRows] = useState([]);
  const [groups, setGroups] = useState([]);
  const [libraryBooks, setLibraryBooks] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [expanded, setExpanded] = useState(() => new Set());
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [moveDest, setMoveDest] = useState('');
  const [renamePattern, setRenamePattern] = useState(RENAME_PATTERNS[0].id);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  const sep = status?.pathSeparator || '/';

  useEffect(() => {
    fetch(`${API}/status`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.ok) throw new Error(data.error?.message || 'Could not load scanner status.');
        setStatus(data);
        // Your saved file-type preference (Settings), narrowed to formats this server recognises.
        const { fileTypes } = loadBookSettings();
        const known = new Set(data.formats.map((f) => f.ext));
        const saved = (fileTypes || []).filter((ext) => known.has(ext));
        setExtensions(saved.length ? saved : data.formats.filter((f) => f.defaultOn).map((f) => f.ext));
      })
      .catch((err) => setStatusError(err.message));
    fetchBooks()
      .then(setLibraryBooks)
      .catch(() => {});
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'));
    } catch {
      setRecent([]);
    }
  }, []);

  const rowsById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  // Latest rows for code that runs after a streamed scan finishes (state in its closure is stale).
  // Which "other copies" of matched library books can be reached right now (device connected).
  const [reachableCopies, setReachableCopies] = useState(() => new Set());
  const otherCopyPaths = [
    ...new Set(rows.flatMap((r) => (r.libraryMatch?.otherCopies || []).filter((c) => !c.missing).map((c) => c.path)))
  ]
    .sort()
    .join('\n');
  useEffect(() => {
    if (!otherCopyPaths) return undefined;
    let cancelled = false;
    postJson(`${API}/availability`, { paths: otherCopyPaths.split('\n') })
      .then((data) => !cancelled && setReachableCopies(new Set(data.available || [])))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [otherCopyPaths]);

  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const duplicateIds = useMemo(() => new Set(groups.flatMap((g) => g.ids)), [groups]);

  const updateRow = useCallback((id, patch) => {
    setRows((current) =>
      current.map((r) => (r.id === id ? patchRow(r, typeof patch === 'function' ? patch(r) : patch) : r))
    );
  }, []);
  const updateSelected = (fn) =>
    setRows((current) => current.map((r) => (selected.has(r.id) ? patchRow(r, fn(r)) : r)));

  const locationFor = useCallback(
    (p) =>
      (status?.locations || [])
        .filter((l) => p.toLowerCase().startsWith(l.path.toLowerCase()))
        .sort((a, b) => b.path.length - a.path.length)[0],
    [status]
  );

  const runScan = async (pathOverride) => {
    const target = (pathOverride ?? scanPath).trim();
    if (!target) return;
    setScanPath(target);
    setScanning(true);
    setScanError('');
    setNotice(null);
    setProgress({ phase: 'listing' });
    const controller = new AbortController();
    scanAbortRef.current = controller;
    const location = locationFor(target);
    const label = sourceLabel.trim() || fileSourceFor(location);

    const pendingFiles = new Map();
    let latestProgress = null;
    let flushTimer = null;
    const flushFiles = () => {
      clearTimeout(flushTimer);
      flushTimer = null;
      if (pendingFiles.size) {
        const byPath = new Map(pendingFiles);
        pendingFiles.clear();
        // Only updated rows get new objects, so unchanged rows keep their identity.
        setRows((current) =>
          current.map((r) => (byPath.has(r.path) ? mergeScanned(r, byPath.get(r.path), { fileSource: label }) : r))
        );
      }
      if (latestProgress) {
        const { done, total } = latestProgress;
        setProgress((p) => ({ phase: 'reading', done, total, found: p?.found }));
      }
    };

    // The scan streams newline-delimited JSON events: books appear as soon as they're listed,
    // then fill in with real details batch by batch.
    const handleEvent = (event) => {
      if (event.type === 'listed') {
        setRows(event.files.map((f) => toRow(f, { fileSource: label })));
        setGroups([]);
        setScanInfo({
          root: event.root,
          scannedAt: null,
          truncated: event.truncated,
          skipped: event.skipped,
          libraryError: event.libraryError
        });
        setSelected(new Set());
        setExpanded(new Set());
        setFilter('all');
        setProgress({ phase: 'reading', done: 0, total: null, found: event.total });
      } else if (event.type === 'files') {
        // Batches can arrive many times a second: collect them and redraw at most ~4×/s.
        for (const f of event.files) pendingFiles.set(f.path, f);
        latestProgress = { done: event.done, total: event.total };
        if (!flushTimer) flushTimer = setTimeout(flushFiles, 250);
      } else if (event.type === 'duplicates') {
        flushFiles();
        setGroups(event.duplicateGroups);
        setProgress({ phase: 'finishing' });
      } else if (event.type === 'done') {
        setScanInfo((info) => ({ ...info, scannedAt: event.scannedAt }));
        let catalogNotice = null;
        if (event.catalog?.error) catalogNotice = { tone: 'rose', text: event.catalog.error };
        else if (event.catalog)
          catalogNotice = {
            tone: 'emerald',
            text: `Device catalog updated: ${event.catalog.recorded} file(s) on “${label}” remembered${event.catalog.markedMissing ? `, ${event.catalog.markedMissing} no longer found` : ''}.`,
            link: { href: '/admin/books/devices', label: 'On my devices' }
          };
        setNotice(catalogNotice);
        // New books, and saved books still missing a description/cover/rating, get online details now.
        const latest = rowsRef.current;
        const needsDetails = latest.filter((r) => {
          const saved = r.libraryMatch?.book;
          if (!saved) return Boolean(r.edit.title);
          return !saved.hasDescription || (!saved.coverUrl && !saved.coverLocalPath) || !(Number(saved.rating) > 0);
        });
        if (autoLookup && needsDetails.length) setTimeout(() => lookupOnline(needsDetails, catalogNotice), 0);
      } else if (event.type === 'error') {
        setScanError(event.message);
      }
    };

    try {
      const response = await fetch(`${API}/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          path: target,
          recursive,
          extensions,
          minSizeKb: Number(minSizeKb) || 0,
          catalog: rememberInCatalog,
          deviceLabel: label,
          deviceKind: isPhoneLocation(target) ? 'phone' : location?.kind || 'folder'
        })
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('ndjson')) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message || 'The scan failed.');
      }
      const nextRecent = [target, ...recent.filter((p) => p !== target)].slice(0, 6);
      setRecent(nextRecent);
      localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent));

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line) handleEvent(JSON.parse(line));
        }
      }
    } catch (err) {
      if (err.name === 'AbortError')
        setNotice({
          tone: 'amber',
          text: 'Scan stopped. Books found so far are listed; their details may be incomplete.'
        });
      else setScanError(err.message);
    } finally {
      flushFiles(); // apply the last collected batch (also after Stop)
      scanAbortRef.current = null;
      setScanning(false);
      setProgress(null);
    }
  };

  // preventDefault: the Stop button is swapped for the (submit) Scan button within the same click;
  // without it the click would finish as a form submit and start a new scan.
  const stopScan = (event) => {
    event?.preventDefault();
    scanAbortRef.current?.abort();
  };

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'new' && r.libraryMatch) return false;
      if (filter === 'library' && !r.libraryMatch) return false;
      if (filter === 'duplicates' && !duplicateIds.has(r.id)) return false;
      if (filter === 'pending' && !pendingKind(r)) return false;
      if (!q) return true;
      return `${r.name} ${r.dir} ${r.edit.title} ${r.edit.author}`.toLowerCase().includes(q);
    });
  }, [rows, filter, query, duplicateIds]);
  useEffect(() => setVisibleCount(ROWS_PAGE), [filter, query, scanInfo?.root]);

  const pendingRows = rows.filter((r) => pendingKind(r));
  const counts = {
    all: rows.length,
    new: rows.filter((r) => !r.libraryMatch).length,
    library: rows.filter((r) => r.libraryMatch).length,
    duplicates: duplicateIds.size,
    pending: pendingRows.length
  };
  const allVisibleSelected = filteredRows.length > 0 && filteredRows.every((r) => selected.has(r.id));
  const selectedRows = rows.filter((r) => selected.has(r.id));

  const toggleSelectAll = () =>
    setSelected((current) => {
      const next = new Set(current);
      filteredRows.forEach((r) => (allVisibleSelected ? next.delete(r.id) : next.add(r.id)));
      return next;
    });

  // ─── bulk actions ─────────────────────────────────────────────────────────
  // `previous`: a notice to keep (e.g. the catalog result of the scan that triggered this lookup).
  const lookupOnline = async (targets, previous = null) => {
    setBusy('lookup');
    if (!previous) setNotice(null);
    const { googleBooksApiKey } = loadBookSettings();
    let found = 0;
    for (let i = 0; i < targets.length; i += 10) {
      const chunk = targets.slice(i, i + 10);
      chunk.forEach((r) => updateRow(r.id, { lookup: { state: 'loading', message: '' } }));
      try {
        const data = await postJson(`${API}/enrich`, {
          googleBooksApiKey: googleBooksApiKey || undefined,
          items: chunk.map((r) => ({ key: r.id, title: r.edit.title, author: r.edit.author, isbn: r.edit.isbn }))
        });
        for (const r of chunk) {
          const result = data.results[r.id];
          if (result?.ok) found += 1;
          updateRow(r.id, (row) => {
            if (!result?.ok) return { lookup: { state: 'error', message: result?.message || 'No match.' } };
            const edit = mergeLookup(row.edit, result.book);
            const libraryMatch =
              row.libraryMatch ||
              (() => {
                const m = matchLibrary(libraryBooks, edit);
                return m ? { reason: m.reason, book: m.book } : null;
              })();
            // For a book that's already saved, propose an update only when the lookup fills something it lacks.
            const saved = libraryMatch?.book;
            const fillsGap =
              saved &&
              ((!(saved.hasDescription ?? Boolean(saved.description)) && edit.description) ||
                (!saved.coverUrl && !saved.coverLocalPath && edit.coverUrl) ||
                (!(Number(saved.rating) > 0) && Number(edit.rating) > 0) ||
                ((!saved.author || saved.author === 'Unknown Author') && edit.author));
            return {
              edit,
              libraryMatch,
              saveMode: libraryMatch ? 'update' : row.saveMode,
              save: row.save || Boolean(fillsGap),
              lookup: {
                state: 'done',
                message: fillsGap
                  ? 'Online details found: will fill the missing fields of the saved book'
                  : `Online details added${edit.description ? '' : ' (no description available)'}`
              }
            };
          });
        }
      } catch (err) {
        chunk.forEach((r) => updateRow(r.id, { lookup: { state: 'error', message: err.message } }));
      }
    }
    setBusy('');
    setNotice({
      tone: previous?.tone === 'rose' ? 'rose' : 'emerald',
      text: `${previous ? `${previous.text} ` : ''}Found online details for ${found} of ${targets.length} book(s). Empty fields were filled; your edits were kept.`,
      link: previous?.link
    });
  };

  const aiEnrich = async (targets) => {
    setBusy('ai');
    setNotice(null);
    const creds = getActiveProviderCreds(loadAiConfig());
    const { googleBooksApiKey } = loadBookSettings();
    let done = 0;
    for (const r of targets) {
      const t0 = Date.now();
      updateRow(r.id, { lookup: { state: 'loading', message: 'Asking AI…', startedAt: t0 } });
      try {
        const response = await fetch('/api/admin/books/ai-autofill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: r.edit.isbn ? 'isbn' : 'title-author',
            isbn: r.edit.isbn || undefined,
            title: r.edit.title,
            author: r.edit.author || undefined,
            provider: creds.provider,
            apiKey: creds.apiKey,
            baseUrl: creds.baseUrl,
            model: creds.model,
            connOpts: aiConnOpts(creds),
            googleBooksApiKey: googleBooksApiKey || undefined,
            forceRefetch: true
          })
        });
        const data = await response.json();
        const book = data.book || data.existingBook;
        if (!data.ok || !book) throw new Error(data.message || 'AI lookup failed.');
        done += 1;
        updateRow(r.id, (row) => ({
          edit: mergeLookup(row.edit, book),
          libraryMatch: row.libraryMatch || (data.existingBook ? { reason: 'title', book: data.existingBook } : null),
          saveMode: data.existingBook && !row.libraryMatch ? 'update' : row.saveMode,
          lookup: {
            state: 'done',
            message: `${data.existingBook ? 'Matches a saved book' : `AI details added (${creds.provider})`} · ${formatDuration(Date.now() - t0)}`
          }
        }));
      } catch (err) {
        updateRow(r.id, {
          lookup: { state: 'error', message: `${err.message} (after ${formatDuration(Date.now() - t0)})` }
        });
      }
    }
    setBusy('');
    setNotice({ tone: 'emerald', text: `AI enriched ${done} of ${targets.length} book(s).` });
  };

  const applyMove = () => {
    const dest = moveDest.trim();
    if (!dest) return;
    updateSelected(() => ({ targetDir: dest, moveBase: dest }));
    setNotice({
      tone: 'amber',
      text: `${selected.size} file(s) staged to move to ${dest}. Review & apply to move them.`
    });
  };

  const applyRename = () => {
    updateSelected((r) => {
      const base = r.moveBase || r.dir;
      const { name, subDir } = applyRenamePattern(r, renamePattern, sepFor(base, sep));
      return { targetName: name, targetDir: subDir ? joinPath(base, subDir, sep) : base };
    });
  };

  // `include` says which kinds of change were applied; the others stay pending on their rows.
  const onApplied = (results, include = { delete: true, move: true, save: true }) => {
    const byKey = new Map(results.map((r) => [r.key, r]));
    // Other copies deleted elsewhere: drop them from every row that listed them.
    const deletedCopies = new Set(
      results.filter((r) => r.ok && r.key.startsWith('copy:')).map((r) => r.key.slice('copy:'.length))
    );
    const withoutDeletedCopies = (r) => {
      if (!deletedCopies.size || !r.libraryMatch?.otherCopies) return r;
      const copyActions = Object.fromEntries(
        Object.entries(r.copyActions || {}).filter(([p]) => !deletedCopies.has(p))
      );
      return {
        ...r,
        copyActions,
        libraryMatch: {
          ...r.libraryMatch,
          otherCopies: r.libraryMatch.otherCopies.filter((c) => !deletedCopies.has(c.path))
        }
      };
    };
    setRows((current) =>
      current
        .filter((r) => !(byKey.get(r.id)?.ok && byKey.get(r.id)?.deleted))
        .map(withoutDeletedCopies)
        .map((r) => {
          const result = byKey.get(r.id);
          if (!result) return r;
          if (!result.ok) return { ...r, result };
          const finalPath = result.finalPath || r.path;
          const pathSep = sepFor(finalPath, sep);
          const cut = finalPath.lastIndexOf(pathSep);
          let dir = cut > 0 ? finalPath.slice(0, cut) : r.targetDir;
          if (/^[A-Za-z]:$/.test(dir) || dir === '') dir += pathSep; // drive or filesystem root keeps its separator
          const name = finalPath.slice(cut + 1);
          return {
            ...r,
            path: finalPath,
            dir,
            name,
            // A move that wasn't applied this time stays staged (same target as before).
            targetDir: include.move ? dir : r.targetDir,
            targetName: include.move ? name : r.targetName,
            moveBase: include.move ? undefined : r.moveBase,
            save: include.save ? false : r.save,
            // Saved: the library book now points at this file, not at the other copies.
            libraryMatch: result.book
              ? {
                  reason: 'linked',
                  book: result.book,
                  otherCopies: (r.libraryMatch?.otherCopies || []).map((c) => ({ ...c, linked: false }))
                }
              : r.libraryMatch,
            result
          };
        })
    );
    const failed = results.filter((r) => !r.ok).length;
    setReviewOpen(false);
    setSelected(new Set());
    setNotice(
      failed
        ? {
            tone: 'rose',
            text: `${results.length - failed} change(s) applied, ${failed} failed. Failed rows are marked below and kept for another try.`
          }
        : {
            tone: 'emerald',
            text: `All ${results.length} change(s) applied. Saved books now show their file location on the Books page.`
          }
    );
    fetchBooks()
      .then(setLibraryBooks)
      .catch(() => {});
  };

  const viewRow = (r) => window.open(`/admin/books/read?path=${encodeURIComponent(r.path)}`, '_blank', 'noopener');
  const openInApp = async (r, reveal = false) => {
    try {
      await postJson(`${API}/open`, { path: r.path, reveal });
    } catch (err) {
      setNotice({ tone: 'rose', text: err.message });
    }
  };

  // ─── render ───────────────────────────────────────────────────────────────
  if (statusError)
    return <div className='rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800'>{statusError}</div>;
  if (!status) return <div className='p-4 text-sm text-slate-500'>Loading scanner…</div>;

  if (!status.enabled)
    return (
      <div className='space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100'>
        <p className='flex items-center gap-2 font-bold'>
          <FiInfo /> Device and folder scanning is turned off here.
        </p>
        <p>
          It reads and changes files on the machine that runs the site, so it only works locally: run{' '}
          <code>npm run dev</code> on the computer your Kindle or drive is plugged into (or set{' '}
          <code>BOOK_FILE_ACCESS=true</code> on a self-hosted server). It is always off on Vercel.
        </p>
      </div>
    );

  const noticeTones = {
    emerald:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
    amber: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
    rose: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
  };

  return (
    <div className='space-y-5 pb-28'>
      {/* Source */}
      <section className='space-y-4 rounded-2xl border border-amber-500/30 bg-white p-5 shadow-sm dark:border-amber-500/30 dark:bg-[#14100c]'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h2 className='flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white'>
            <FiSearch className='text-amber-500' /> Where are your books?
          </h2>
          {status.restrictedRoots && <Badge tone='indigo'>Limited to BOOK_LIBRARY_ROOTS</Badge>}
        </div>
        <form
          className='flex flex-col gap-2 sm:flex-row'
          onSubmit={(e) => {
            e.preventDefault();
            runScan();
          }}
        >
          <input
            className={`${inputClass} min-h-11 font-mono`}
            value={scanPath}
            onChange={(e) => setScanPath(e.target.value)}
            placeholder={
              status.platform === 'win32'
                ? 'E:\\documents   or   C:\\Users\\you\\Books   or   mtp://Phone name/Internal storage/Books'
                : '/Volumes/Kindle/documents   or   adb://<serial>/sdcard/Books (full path)'
            }
            aria-label='Folder or drive path to scan'
          />
          {scanning ? (
            <button
              key='stop'
              type='button'
              onClick={stopScan}
              className='inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
            >
              <FiX className='size-4' /> Stop
            </button>
          ) : (
            <button
              key='scan'
              type='submit'
              className={primaryButtonClass}
              disabled={!scanPath.trim() || !extensions.length}
            >
              <FiSearch className='size-4' /> Scan
            </button>
          )}
        </form>
        <div className='flex flex-wrap gap-2'>
          {status.locations.map((l) => {
            const Icon = LOCATION_ICONS[l.kind] || FiFolder;
            const highlight = l.kind === 'kindle' || l.kind === 'ereader' || l.kind === 'phone';
            return (
              <button
                key={l.path}
                type='button'
                onClick={() => {
                  setSourceLabel(fileSourceFor(l));
                  runScan(l.scanPath);
                }}
                disabled={scanning || l.ready === false}
                className={`${buttonClass} ${highlight ? '!border-amber-400 !bg-amber-50 !text-amber-800 dark:!bg-amber-950/40 dark:!text-amber-200' : ''}`}
                title={
                  l.ready === false
                    ? l.state === 'unauthorized'
                      ? 'Unlock the phone and tap "Allow" on the USB debugging prompt, then reload this page'
                      : `The phone is ${l.state} over ADB; reconnect the cable`
                    : l.scanPath
                }
              >
                <Icon className='size-3.5' />{' '}
                {l.kind === 'phone'
                  ? l.ready === false
                    ? `${l.name} · ${l.state === 'unauthorized' ? 'tap “Allow” on the phone' : l.state}`
                    : `${l.name} · ${l.transport === 'adb' ? 'USB debugging' : 'File transfer'}`
                  : l.kind === 'drive'
                    ? l.name
                    : `${l.label}${l.kind === 'folder' ? '' : ` (${l.name})`}`}
              </button>
            );
          })}
          {recent
            .filter((p) => !status.locations.some((l) => l.scanPath === p))
            .map((p) => (
              <button
                key={p}
                type='button'
                className={buttonClass}
                onClick={() => runScan(p)}
                disabled={scanning}
                title='Recent'
              >
                <FiRefreshCw className='size-3' /> <span className='max-w-56 truncate font-mono'>{p}</span>
              </button>
            ))}
        </div>
        <div className='flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-slate-200 pt-3 text-sm dark:border-slate-800'>
          <label className='inline-flex items-center gap-2'>
            <input
              type='checkbox'
              checked={recursive}
              onChange={(e) => setRecursive(e.target.checked)}
              className='size-4 accent-amber-500'
            />{' '}
            Include sub-folders
          </label>
          <label
            className='inline-flex items-center gap-2'
            title='Fetch description, cover, rating and publisher from Google Books / Open Library right after scanning'
          >
            <input
              type='checkbox'
              checked={autoLookup}
              onChange={(e) => setAutoLookup(e.target.checked)}
              className='size-4 accent-amber-500'
            />{' '}
            Fetch details online
          </label>
          <label
            className='inline-flex items-center gap-2'
            title='Remember which e-books are on this device (shown under “On my devices”, even when it is not connected). Your library itself only changes on Review & apply.'
          >
            <input
              type='checkbox'
              checked={rememberInCatalog}
              onChange={(e) => setRememberInCatalog(e.target.checked)}
              className='size-4 accent-amber-500'
            />{' '}
            Remember in device catalog
          </label>
          <label className='inline-flex items-center gap-2 whitespace-nowrap'>
            Skip files under
            <input
              className={`${inputBaseClass} w-20`}
              inputMode='numeric'
              value={minSizeKb}
              onChange={(e) => setMinSizeKb(e.target.value.replace(/\D/g, ''))}
            />{' '}
            KB
          </label>
          <label className='inline-flex items-center gap-2 whitespace-nowrap'>
            Source label
            <input
              className={`${inputBaseClass} w-40`}
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder='auto (Kindle, Drive E…)'
            />
          </label>
          <div className='flex flex-wrap items-center gap-1.5'>
            {status.formats.map((f) => {
              const on = extensions.includes(f.ext);
              return (
                <button
                  key={f.ext}
                  type='button'
                  aria-pressed={on}
                  onClick={() =>
                    setExtensions((cur) => {
                      const next = on ? cur.filter((x) => x !== f.ext) : [...cur, f.ext];
                      saveBookSettings({ ...loadBookSettings(), fileTypes: next });
                      return next;
                    })
                  }
                  className={`rounded-full border px-2 py-0.5 text-[11px] leading-4 font-semibold leading-4 transition ${on ? 'border-amber-400 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' : 'border-slate-300 text-slate-500 dark:border-slate-700'}`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
        {(status.locations.some((l) => l.transport === 'mtp') || /^mtp:\/\//i.test(scanPath)) && <MtpNotice />}
        {status.locations.some((l) => l.kind === 'phone' && l.state === 'unauthorized') && (
          <p className='rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100'>
            USB debugging is on but not yet allowed for this computer: unlock the phone, tap <strong>Allow</strong> on
            the “Allow USB debugging?” prompt (tick “Always allow”), then reload this page. If there is no prompt,
            reconnect the cable.
          </p>
        )}
        <details className='text-xs text-slate-500'>
          <summary className='cursor-pointer font-semibold'>Kindle, phones and other devices</summary>
          <ul className='mt-2 list-disc space-y-1 pl-5'>
            <li>
              Kindle e-readers mount as a USB drive and are detected automatically (books live in <code>documents</code>
              ). Books bought from Amazon are DRM-protected: their details are read, but they can only be opened on the
              Kindle or in the Kindle app.
            </li>
            <li>
              Android phones appear as a chip above when connected. With <strong>USB debugging</strong> on they are used
              over ADB (fast, any OS): <code>adb://&lt;serial&gt;/sdcard/Books</code>. In plain{' '}
              <strong>File transfer</strong> mode they are used through Windows (MTP), with some limits:{' '}
              <code>mtp://Phone name/Internal storage/Books</code>. Click the chip to scan the whole phone (photo, music
              and app-data folders are skipped), or type a phone path to scan one folder.
            </li>
            <li>
              Network drives work with their full path, e.g. <code>\\nas\books</code>.
            </li>
          </ul>
        </details>
        {scanError && <p className='text-sm text-rose-600'>{scanError}</p>}
      </section>

      {notice && (
        <div
          role='status'
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${noticeTones[notice.tone]}`}
        >
          <span>
            {notice.text}{' '}
            {notice.link && (
              <Link href={notice.link.href} className='font-semibold underline'>
                {notice.link.label} →
              </Link>
            )}
          </span>
          <button type='button' onClick={() => setNotice(null)} aria-label='Dismiss'>
            <FiX />
          </button>
        </div>
      )}

      {progress && (
        <div
          role='status'
          className='space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-100'
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <span className='flex items-center gap-2 font-semibold'>
              <FiRefreshCw className='size-4 animate-spin' />
              {progress.phase === 'listing'
                ? 'Looking for e-books…'
                : progress.phase === 'finishing'
                  ? 'Checking for duplicates and updating the device catalog…'
                  : `Found ${progress.found ?? rows.length} e-book(s). Reading details${progress.total ? ` ${progress.done} / ${progress.total}` : '…'}`}
            </span>
            <span className='text-xs opacity-70'>
              Books appear below as they are found; you can start working on them now.
            </span>
          </div>
          {progress.phase === 'reading' && progress.total > 0 && (
            <div className='h-1.5 overflow-hidden rounded-full bg-indigo-200 dark:bg-indigo-900'>
              <div
                className='h-full rounded-full bg-indigo-500 transition-all duration-300'
                style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {scanInfo && (
        <>
          {(scanInfo.truncated || scanInfo.libraryError || scanInfo.skipped.length > 0) && (
            <div className='space-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100'>
              {scanInfo.truncated && (
                <p>
                  <FiAlertTriangle className='inline' /> Stopped after {rows.length} files. Scan a narrower folder to
                  see the rest.
                </p>
              )}
              {scanInfo.libraryError && (
                <p>
                  <FiAlertTriangle className='inline' /> {scanInfo.libraryError}
                </p>
              )}
              {scanInfo.skipped.length > 0 && (
                <p>{scanInfo.skipped.length} folder(s)/file(s) couldn’t be read (permissions or in use).</p>
              )}
            </div>
          )}

          <OtherLocationsPanel
            rows={rows}
            rowsByPath={rowsById}
            updateRow={updateRow}
            reachable={reachableCopies}
            onView={viewRow}
          />

          <DuplicatePanel groups={groups} rowsById={rowsById} updateRow={updateRow} onView={viewRow} />

          <section className='rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'>
            {/* toolbar */}
            <div className='space-y-3 border-b border-slate-200 p-4 dark:border-slate-800'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div className='flex flex-wrap gap-1'>
                  {[
                    ['all', 'All'],
                    ['new', 'Not in library'],
                    ['library', 'In library'],
                    ['duplicates', 'Duplicates'],
                    ['pending', 'Pending changes']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type='button'
                      onClick={() => setFilter(id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                    >
                      {label} <span className='opacity-60'>{counts[id]}</span>
                    </button>
                  ))}
                </div>
                <div className='flex items-center gap-2'>
                  <input
                    className={`${inputBaseClass} w-56`}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder='Filter by title, author, path…'
                  />
                  <button
                    type='button'
                    className={buttonClass}
                    onClick={() => runScan(scanInfo.root)}
                    disabled={scanning}
                    title='Rescan (discards unapplied edits)'
                  >
                    <FiRefreshCw className='size-3.5' /> Rescan
                  </button>
                </div>
              </div>
              <div
                className={`flex flex-wrap items-center gap-2 rounded-xl p-2 ${selected.size ? 'bg-amber-50 dark:bg-amber-950/20' : 'bg-slate-50 dark:bg-slate-950/40'}`}
              >
                <span className='px-1 text-xs font-semibold text-slate-600 dark:text-slate-300'>
                  {selected.size ? `${selected.size} selected` : 'Select books for bulk actions'}
                </span>
                <button
                  type='button'
                  className={buttonClass}
                  disabled={!selected.size || !!busy}
                  onClick={() => lookupOnline(selectedRows)}
                >
                  {busy === 'lookup' ? (
                    <FiRefreshCw className='size-3.5 animate-spin' />
                  ) : (
                    <FiGlobe className='size-3.5' />
                  )}{' '}
                  Look up online
                </button>
                <button
                  type='button'
                  className={buttonClass}
                  disabled={!selected.size || !!busy}
                  onClick={() => aiEnrich(selectedRows)}
                  title='Uses the AI provider from AI Configure (themes, why-read, quotes…)'
                >
                  {busy === 'ai' ? (
                    <FiRefreshCw className='size-3.5 animate-spin' />
                  ) : (
                    <LuSparkles className='size-3.5' />
                  )}{' '}
                  AI enrich
                </button>
                <span className='mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700' />
                <input
                  className={`${inputBaseClass} w-56 font-mono text-xs`}
                  value={moveDest}
                  onChange={(e) => setMoveDest(e.target.value)}
                  placeholder='Destination folder (full path)'
                />
                <button
                  type='button'
                  className={buttonClass}
                  disabled={!selected.size || !moveDest.trim()}
                  onClick={applyMove}
                >
                  <FiFolderPlus className='size-3.5' /> Move to
                </button>
                <span className='mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700' />
                <select
                  className={`${inputBaseClass} w-auto text-xs`}
                  value={renamePattern}
                  onChange={(e) => setRenamePattern(e.target.value)}
                  aria-label='Rename pattern'
                >
                  {RENAME_PATTERNS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button type='button' className={buttonClass} disabled={!selected.size} onClick={applyRename}>
                  <FiEdit3 className='size-3.5' /> Rename
                </button>
                <span className='mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700' />
                <button
                  type='button'
                  className={buttonClass}
                  disabled={!selected.size}
                  onClick={() => updateSelected(() => ({ save: true, action: 'keep' }))}
                >
                  <FiSave className='size-3.5' /> Save
                </button>
                <button
                  type='button'
                  className={buttonClass}
                  disabled={!selected.size}
                  onClick={() => updateSelected(() => ({ save: false }))}
                >
                  Don’t save
                </button>
                <button
                  type='button'
                  className={buttonClass}
                  disabled={!selected.size}
                  onClick={() =>
                    updateSelected((r) => ({
                      targetDir: r.dir,
                      targetName: r.name,
                      moveBase: undefined,
                      action: 'keep'
                    }))
                  }
                >
                  <FiX className='size-3.5' /> Reset file changes
                </button>
                <span className='mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700' />
                <button
                  type='button'
                  className={`${buttonClass} !border-rose-300 !text-rose-700 hover:!bg-rose-50 dark:!border-rose-800 dark:!text-rose-300 dark:hover:!bg-rose-950/40`}
                  disabled={!selected.size}
                  onClick={() => {
                    const count = selected.size;
                    updateSelected(() => ({ action: 'delete', save: false }));
                    setNotice({
                      tone: 'rose',
                      text: `${count} file(s) marked for deletion. Nothing is deleted yet: click “Review & apply” to check the list and delete them from the device. “Reset file changes” undoes the mark.`
                    });
                  }}
                  title='Mark all selected files for deletion (confirmed on Review & apply)'
                >
                  <FiTrash2 className='size-3.5' /> Delete selected
                </button>
              </div>
            </div>

            {/* rows */}
            {filteredRows.length === 0 ? (
              <p className='p-8 text-center text-sm text-slate-500'>
                {rows.length ? 'No books match this filter.' : 'No e-book files found in that location.'}
              </p>
            ) : (
              <div className='divide-y divide-slate-200 dark:divide-slate-800'>
                <div className='flex items-center gap-3 px-4 py-2 text-[11px] leading-4 font-semibold uppercase tracking-wide text-slate-500'>
                  <input
                    type='checkbox'
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className='size-4 accent-amber-500'
                    aria-label='Select all visible'
                  />
                  <span>{filteredRows.length} file(s)</span>
                </div>
                {filteredRows.slice(0, visibleCount).map((r) => {
                  const open = expanded.has(r.id);
                  const kind = pendingKind(r);
                  return (
                    <div key={r.id} className={r.action === 'delete' ? 'bg-rose-50/60 dark:bg-rose-950/20' : ''}>
                      <div className='flex flex-wrap items-center gap-3 px-4 py-3 lg:flex-nowrap'>
                        <input
                          type='checkbox'
                          checked={selected.has(r.id)}
                          onChange={() =>
                            setSelected((cur) => {
                              const next = new Set(cur);
                              next.has(r.id) ? next.delete(r.id) : next.add(r.id);
                              return next;
                            })
                          }
                          className='size-4 accent-amber-500'
                          aria-label={`Select ${r.name}`}
                        />
                        <CoverThumb row={r} />
                        <div className='min-w-0 flex-1 space-y-1'>
                          <div className='flex flex-wrap items-center gap-1.5'>
                            <p
                              className={`truncate text-sm font-bold ${r.action === 'delete' ? 'text-rose-700 line-through' : 'text-slate-900 dark:text-white'}`}
                            >
                              {r.edit.title || r.name}
                            </p>
                            <Badge>{r.format}</Badge>
                            {!r.detailsRead && scanning && (
                              <Badge tone='indigo' title='Reading title, author and cover from the file…'>
                                <FiRefreshCw className='size-3 animate-spin' /> reading…
                              </Badge>
                            )}
                            {r.meta?.metadataSource === 'filename' && (r.detailsRead || !scanning) && (
                              <Badge
                                tone='slate'
                                title={
                                  r.meta.ignoredEmbeddedTitle
                                    ? `The file's embedded title ("${r.meta.ignoredEmbeddedTitle}") didn't match its name, so the name was used`
                                    : 'No usable embedded title; guessed from the file name'
                                }
                              >
                                from file name
                              </Badge>
                            )}
                            {duplicateIds.has(r.id) && <Badge tone='rose'>duplicate</Badge>}
                          </div>
                          <p className='truncate text-xs text-slate-600 dark:text-slate-300'>
                            {r.edit.author || <span className='italic text-slate-400'>Unknown author</span>}
                            {r.edit.publishedYear ? ` · ${r.edit.publishedYear}` : ''}
                            {r.edit.totalPages
                              ? ` · ${r.edit.totalPages}${r.meta?.pagesEstimated ? '~' : ''} pages`
                              : ''}{' '}
                            · {formatBytes(r.size)}
                          </p>
                          <p className='truncate font-mono text-[11px] leading-4 text-slate-500' title={r.path}>
                            <FiFolder className='mr-1 inline size-3' />
                            {r.path}
                          </p>
                          {(isMoved(r) || isRenamed(r)) && r.action !== 'delete' && (
                            <p
                              className='truncate font-mono text-[11px] leading-4 text-amber-700 dark:text-amber-300'
                              title={joinPath(r.targetDir, r.targetName, sep)}
                            >
                              <FiArrowRight className='mr-1 inline size-3' />
                              {joinPath(r.targetDir, r.targetName, sep)}
                            </p>
                          )}
                          {r.lookup.state !== 'idle' && (
                            <p
                              className={`text-[11px] leading-4 ${r.lookup.state === 'error' ? 'text-rose-600' : 'text-slate-500'}`}
                            >
                              {r.lookup.state === 'loading' ? (
                                <FiRefreshCw className='mr-1 inline size-3 animate-spin' />
                              ) : null}
                              {r.lookup.message}
                              {r.lookup.state === 'loading' && r.lookup.startedAt ? (
                                <span className='ml-1 tabular-nums'>
                                  <Elapsed startedAt={r.lookup.startedAt} />
                                </span>
                              ) : null}
                            </p>
                          )}
                          {r.result && !r.result.ok && (
                            <p className='text-[11px] leading-4 font-semibold text-rose-600'>
                              <FiXCircle className='mr-1 inline' />
                              {r.result.message}
                            </p>
                          )}
                          {r.result?.ok && (
                            <p className='text-[11px] leading-4 font-semibold text-emerald-600'>
                              <FiCheckCircle className='mr-1 inline' />
                              Applied
                            </p>
                          )}
                        </div>
                        <div className='flex shrink-0 flex-col items-end gap-1.5'>
                          {r.libraryMatch ? (
                            <Badge
                              tone={r.libraryMatch.reason === 'linked' ? 'emerald' : 'cyan'}
                              title={`${r.libraryMatch.book.title} — ${r.libraryMatch.book.author}`}
                            >
                              <FiBookOpen className='size-3' /> {MATCH_LABELS[r.libraryMatch.reason]}
                            </Badge>
                          ) : (
                            <Badge tone='amber'>New</Badge>
                          )}
                          {kind && (
                            <Badge tone={kind === 'delete' || kind === 'delete-copy' ? 'rose' : 'indigo'}>
                              {kind === 'delete'
                                ? 'will delete'
                                : kind === 'delete-copy'
                                  ? 'will delete other copy'
                                  : kind === 'save'
                                    ? r.saveMode === 'update' && r.libraryMatch
                                      ? r.libraryMatch.reason === 'linked'
                                        ? 'will update'
                                        : 'will link'
                                      : 'will save'
                                    : kind === 'move'
                                      ? 'will move'
                                      : 'will move + save'}
                            </Badge>
                          )}
                        </div>
                        <div className='flex shrink-0 items-center gap-1'>
                          {r.viewer ? (
                            <button
                              type='button'
                              className={buttonClass}
                              onClick={() => viewRow(r)}
                              title='Read in the browser'
                            >
                              <FiEye className='size-3.5' /> View
                            </button>
                          ) : null}
                          <button
                            type='button'
                            className={buttonClass}
                            onClick={() => openInApp(r)}
                            title='Open with the default app on this computer'
                          >
                            <FiExternalLink className='size-3.5' />
                          </button>
                          {!isPhoneLocation(r.path) && (
                            <button
                              type='button'
                              className={buttonClass}
                              onClick={() => openInApp(r, true)}
                              title='Show in folder'
                            >
                              <FiFolder className='size-3.5' />
                            </button>
                          )}
                          <button
                            type='button'
                            className={`${buttonClass} ${r.action === 'delete' ? '!border-rose-400 !text-rose-700' : ''}`}
                            onClick={() =>
                              updateRow(r.id, {
                                action: r.action === 'delete' ? 'keep' : 'delete',
                                save: r.action === 'delete' ? r.save : false
                              })
                            }
                            title={r.action === 'delete' ? 'Undo delete' : 'Delete this file from the device'}
                          >
                            {r.action === 'delete' ? <FiX className='size-3.5' /> : <FiTrash2 className='size-3.5' />}
                          </button>
                          <button
                            type='button'
                            className={buttonClass}
                            onClick={() =>
                              setExpanded((cur) => {
                                const next = new Set(cur);
                                next.has(r.id) ? next.delete(r.id) : next.add(r.id);
                                return next;
                              })
                            }
                            aria-expanded={open}
                          >
                            {open ? <FiChevronDown className='size-3.5' /> : <FiChevronRight className='size-3.5' />}{' '}
                            Edit
                          </button>
                        </div>
                      </div>
                      {open && <RowEditor row={r} sep={sep} onChange={(patch) => updateRow(r.id, patch)} />}
                    </div>
                  );
                })}
                {filteredRows.length > visibleCount && (
                  <div className='p-3 text-center'>
                    <button
                      type='button'
                      onClick={() => setVisibleCount((n) => n + ROWS_PAGE * 2)}
                      className='text-sm font-semibold text-amber-600 hover:underline'
                    >
                      Show more ({filteredRows.length - visibleCount} more)
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {/* sticky apply bar */}
      {pendingRows.length > 0 && (
        <div className='fixed inset-x-0 bottom-[calc(65px+env(safe-area-inset-bottom))] md:bottom-0 z-40 border-t border-amber-500/40 bg-white/95 px-6 py-3 shadow-2xl backdrop-blur dark:bg-slate-950/95'>
          <div className='mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3'>
            <p className='text-sm text-slate-700 dark:text-slate-200'>
              <strong>{pendingRows.length}</strong> pending:{' '}
              {[
                [
                  pendingRows.filter((r) => r.action === 'delete').length +
                    new Set(pendingRows.flatMap((r) => copyDeletes(r))).size,
                  'delete'
                ],
                [
                  pendingRows.filter((r) => r.action !== 'delete' && (isMoved(r) || isRenamed(r))).length,
                  'move/rename'
                ],
                [pendingRows.filter((r) => r.action !== 'delete' && r.save).length, 'save to library']
              ]
                .filter(([n]) => n)
                .map(([n, label]) => `${n} ${label}`)
                .join(' · ')}
            </p>
            <div className='flex gap-2'>
              <button type='button' className={buttonClass} onClick={() => setFilter('pending')}>
                Show pending
              </button>
              <button type='button' className={primaryButtonClass} onClick={() => setReviewOpen(true)}>
                <FiCheckCircle className='size-4' /> Review & apply
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewOpen && (
        <ReviewDialog rows={pendingRows} sep={sep} onClose={() => setReviewOpen(false)} onApplied={onApplied} />
      )}

      <p className='text-xs text-slate-500'>
        <Link href='/admin/books' className='inline-flex items-center gap-1 underline'>
          <FiArrowLeft /> Back to the library
        </Link>
      </p>
    </div>
  );
};

export default LibraryScanner;
