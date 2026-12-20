// Asked before an upload when another book in the library already has a Cloudflare copy of the
// same book: replace that copy, keep both, or skip this upload. Imperative on purpose, so any upload
// path (book page, reader, device list, "Add from this device") can ask without wiring its own UI:
//   const { choice, applyToAll } = await askCloudDuplicate(duplicate, { fileName, remaining });
import React, { useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

const formatBytes = (n) => {
  const v = Number(n);
  if (!v) return '';
  if (v < 1024 * 1024) return `${Math.round(v / 1024)} KB`;
  return `${(v / 1024 / 1024).toFixed(1)} MB`;
};

const formatDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const OPTIONS = [
  { id: 'skip', label: 'Skip', help: 'Don’t upload this file. The copy already in Cloudflare stays.' },
  {
    id: 'replace',
    label: 'Replace it',
    help: 'Upload this file and delete the existing copy (it’s removed from the other book too).'
  },
  { id: 'keep', label: 'Keep both', help: 'Upload a second copy.' }
];

const Dialog = ({ duplicate, fileName, remaining, onDone }) => {
  const uid = useId();
  const [applyToAll, setApplyToAll] = useState(false);
  const panelRef = useRef(null);
  const previousFocus = useRef(typeof document !== 'undefined' ? document.activeElement : null);

  useEffect(() => {
    panelRef.current?.querySelector('[data-autofocus]')?.focus();
    const restore = previousFocus.current;
    return () => restore?.focus?.();
  }, []);

  const finish = (choice) => onDone({ choice, applyToAll });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      finish('skip');
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...panelRef.current.querySelectorAll('button, input')];
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const details = [
    formatBytes(duplicate.cloudFileSize),
    formatDate(duplicate.cloudUploadedAt) && `uploaded ${formatDate(duplicate.cloudUploadedAt)}`
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className='fixed inset-0 z-[100] flex items-end justify-center bg-stone-950/50 font-sans sm:items-center sm:p-4'>
      <div
        ref={panelRef}
        role='alertdialog'
        aria-modal='true'
        aria-labelledby={`${uid}-title`}
        aria-describedby={`${uid}-desc`}
        onKeyDown={onKeyDown}
        className='w-full max-w-md rounded-t-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:rounded-2xl dark:border-stone-700 dark:bg-stone-900'
      >
        <h2 id={`${uid}-title`} className='text-base font-bold text-stone-900 dark:text-white'>
          Already in Cloudflare
        </h2>
        <div id={`${uid}-desc`} className='mt-2 space-y-2 text-sm text-stone-700 dark:text-stone-300'>
          <p>
            <strong className='text-stone-900 dark:text-white'>{duplicate.title}</strong>
            {duplicate.author ? ` by ${duplicate.author}` : ''} already has a cloud copy
            {duplicate.cloudFileName ? (
              <>
                : <span className='break-all font-mono text-xs'>{duplicate.cloudFileName}</span>
              </>
            ) : null}
            {details ? ` (${details})` : ''}.
          </p>
          <p className='text-xs text-stone-500 dark:text-stone-400'>
            Matched by {duplicate.reason || 'title and author'}
            {fileName ? (
              <>
                {' '}
                · uploading <span className='break-all font-mono'>{fileName}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className='mt-4 space-y-2'>
          {OPTIONS.map((option) => (
            <button
              key={option.id}
              type='button'
              data-autofocus={option.id === 'skip' ? '' : undefined}
              onClick={() => finish(option.id)}
              className={`block w-full rounded-xl border px-3.5 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 ${
                option.id === 'replace'
                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:hover:bg-amber-950/50'
                  : 'border-stone-200 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800'
              }`}
            >
              <span className='block text-sm font-semibold text-stone-900 dark:text-white'>{option.label}</span>
              <span className='block text-xs text-stone-600 dark:text-stone-400'>{option.help}</span>
            </button>
          ))}
        </div>
        {remaining > 0 && (
          <label className='mt-4 flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300'>
            <input
              type='checkbox'
              checked={applyToAll}
              onChange={(e) => setApplyToAll(e.target.checked)}
              className='size-4 rounded border-stone-400 accent-amber-600'
            />
            Do the same for the other {remaining} upload{remaining === 1 ? '' : 's'} that are already there
          </label>
        )}
      </div>
    </div>
  );
};

/** Resolves to { choice: 'skip' | 'replace' | 'keep', applyToAll }. */
export const askCloudDuplicate = (duplicate, { fileName = '', remaining = 0 } = {}) =>
  new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const app = document.getElementById('__next');
    const wasInert = app?.inert;
    if (app) app.inert = true;
    root.render(
      <Dialog
        duplicate={duplicate}
        fileName={fileName}
        remaining={remaining}
        onDone={(result) => {
          if (app) app.inert = Boolean(wasInert);
          root.unmount();
          host.remove();
          resolve(result);
        }}
      />
    );
  });
