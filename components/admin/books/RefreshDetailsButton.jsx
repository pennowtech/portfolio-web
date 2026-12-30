// Icon button that looks a book up again (like "Look up book" in Add Book) and shows what would
// change before anything is saved. Missing details are ticked; replacing a value you already have
// is opt-in, so a lookup never silently overwrites your edits.
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiLink, FiRefreshCw, FiX } from 'react-icons/fi';
import { diffLookup, lookupBookDetails, updatesFromChanges } from '@utils/books/bookLookupClient';
import { getActiveProviderCreds, loadAiConfig } from '@utils/admin/aiConfigStore';
import { formatDuration, useElapsed } from '@utils/books/useElapsed';

const preview = (change, value) => {
  if (change.kind === 'list')
    return value.length ? value.slice(0, 3).join(' · ') + (value.length > 3 ? ` +${value.length - 3}` : '') : '';
  return String(value ?? '');
};

const RefreshDetailsButton = ({ book, onApply, onNotify, className = '', label = '' }) => {
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const elapsed = useElapsed(startedAt);
  const [saving, setSaving] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [review, setReview] = useState(null); // { changes, source, warning, chosen: Set }
  const buttonRef = useRef(null);
  const panelRef = useRef(null);

  const notify = (message, options) => onNotify?.(message, options);

  const start = async () => {
    if (!book || busy) return;
    setBusy(true);
    const t0 = Date.now();
    setStartedAt(t0);
    const took = () => formatDuration(Date.now() - t0);
    try {
      const {
        book: found,
        source,
        warning
      } = await lookupBookDetails({
        title: book.title,
        author: book.author,
        isbn: book.isbn13 || book.isbn
      });
      const changes = diffLookup(book, found);
      if (!changes.length) {
        notify(
          warning ? `${warning} (took ${took()})` : `Looked it up again in ${took()}: nothing new to add.`,
          warning ? { tone: 'error' } : undefined
        );
        return;
      }
      setReview({
        changes,
        source,
        warning,
        took: took(),
        chosen: new Set(changes.filter((c) => c.empty).map((c) => c.key))
      });
    } catch (error) {
      notify(`Couldn’t look it up (after ${took()}): ${error.message}`, { tone: 'error' });
    } finally {
      setBusy(false);
      setStartedAt(0);
    }
  };

  const startFromLink = async (event) => {
    event?.preventDefault?.();
    const trimmed = linkUrl.trim();
    if (!book || busy || !trimmed) return;
    setBusy(true);
    const t0 = Date.now();
    setStartedAt(t0);
    const took = () => formatDuration(Date.now() - t0);
    try {
      const creds = getActiveProviderCreds(loadAiConfig());
      const res = await fetch('/api/admin/books/from-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({
          url: trimmed,
          provider: creds.provider || undefined,
          apiKey: creds.apiKey || undefined,
          baseUrl: creds.baseUrl || undefined,
          model: creds.model || undefined
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.ok) {
        throw new Error(payload?.error?.message || `Could not read link (HTTP ${res.status}).`);
      }
      const changes = diffLookup(book, payload.book || {});
      setLinkOpen(false);
      setLinkUrl('');
      if (!changes.length) {
        notify(`Checked ${payload.source || 'link'} in ${took()}: nothing new to add.`);
        return;
      }
      setReview({
        changes,
        source: payload.source || 'link',
        warning: payload.warning,
        took: took(),
        chosen: new Set(changes.filter((c) => c.empty).map((c) => c.key))
      });
    } catch (error) {
      notify(`Couldn’t fetch from link (after ${took()}): ${error.message}`, { tone: 'error' });
    } finally {
      setBusy(false);
      setStartedAt(0);
    }
  };

  const close = () => {
    setReview(null);
    requestAnimationFrame(() => buttonRef.current?.focus());
  };

  const apply = async () => {
    const picked = review.changes.filter((c) => review.chosen.has(c.key));
    if (!picked.length) return close();
    setSaving(true);
    try {
      await onApply(updatesFromChanges(picked));
      notify(
        `Updated ${picked.length} detail${picked.length === 1 ? '' : 's'}: ${picked.map((c) => c.label.toLowerCase()).join(', ')}.`
      );
      close();
    } catch (error) {
      notify(`Not saved: ${error.message}`, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!review) return undefined;
    requestAnimationFrame(() => panelRef.current?.querySelector('input, button')?.focus());
    return undefined;
  }, [review]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!saving) close();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = [...panelRef.current.querySelectorAll('button:not([disabled]), input:not([disabled])')];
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

  const toggle = (key) =>
    setReview((r) => {
      const chosen = new Set(r.chosen);
      if (chosen.has(key)) chosen.delete(key);
      else chosen.add(key);
      return { ...r, chosen };
    });

  const allChosen = review && review.chosen.size === review.changes.length;
  const missing = review ? review.changes.filter((c) => c.empty) : [];
  const replacing = review ? review.changes.filter((c) => !c.empty) : [];

  const row = (change) => (
    <li key={change.key}>
      <label className='flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-stone-100 dark:hover:bg-stone-800/60'>
        <input
          type='checkbox'
          checked={review.chosen.has(change.key)}
          onChange={() => toggle(change.key)}
          className='mt-0.5 size-4 shrink-0 rounded border-stone-400 accent-amber-600'
        />
        <span className='min-w-0 flex-1'>
          <span className='block text-xs font-semibold text-stone-900 dark:text-stone-100'>{change.label}</span>
          {change.kind === 'cover' ? (
            <span className='mt-1 flex items-center gap-2'>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={change.after} alt='' className='h-16 w-11 rounded object-cover shadow-sm' />
              <span className='truncate text-[11px] text-stone-500 dark:text-stone-400'>{change.after}</span>
            </span>
          ) : (
            <>
              <span
                className={`block text-sm text-stone-800 dark:text-stone-200 ${change.kind === 'long' ? 'line-clamp-3' : 'truncate'}`}
              >
                {preview(change, change.after)}
              </span>
              {!change.empty && (
                <span className='block truncate text-xs text-stone-500 dark:text-stone-400'>
                  Now: {preview(change, change.before)}
                </span>
              )}
            </>
          )}
        </span>
      </label>
    </li>
  );

  return (
    <>
      <button
        ref={buttonRef}
        type='button'
        onClick={start}
        disabled={busy || !book}
        aria-label={label ? undefined : 'Look up details again'}
        title='Look up details again (like “Look up book”) and choose what to update'
        className={
          className ||
          'inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700 transition hover:border-amber-400 hover:text-amber-800 disabled:cursor-wait disabled:opacity-70 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-amber-300'
        }
      >
        <FiRefreshCw className={`size-3.5 ${busy ? 'motion-safe:animate-spin' : ''}`} aria-hidden='true' />
        {label && (
          <span>
            {busy ? (
              <>
                Looking up… <span className='tabular-nums'>{elapsed}</span>
              </>
            ) : (
              label
            )}
          </span>
        )}
        {!label && busy && (
          <span className='text-[11px] tabular-nums' aria-label={`Looking up, ${elapsed}`}>
            {elapsed}
          </span>
        )}
      </button>

      <button
        type='button'
        onClick={() => setLinkOpen(true)}
        disabled={busy || !book}
        aria-label='Fetch details from a pasted link'
        title='Fetch or refresh details from an Amazon, Goodreads, Open Library, or Google Books link'
        className='inline-flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 transition hover:border-amber-400 hover:text-amber-800 disabled:cursor-wait disabled:opacity-70 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-amber-300'
      >
        <FiLink className='size-3.5' aria-hidden='true' />
      </button>

      {linkOpen &&
        createPortal(
          <div
            className='fixed inset-0 z-[95] flex items-center justify-center bg-stone-950/50 p-4 font-sans'
            onMouseDown={(e) => e.target === e.currentTarget && !busy && setLinkOpen(false)}
          >
            <form
              onSubmit={startFromLink}
              role='dialog'
              aria-modal='true'
              aria-labelledby={`${uid}-link-title`}
              className='w-full max-w-md space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-stone-800 dark:bg-stone-950'
            >
              <div className='flex items-center justify-between'>
                <h2 id={`${uid}-link-title`} className='text-sm font-bold text-stone-900 dark:text-white'>
                  Fetch book details from link
                </h2>
                <button
                  type='button'
                  disabled={busy}
                  onClick={() => setLinkOpen(false)}
                  aria-label='Close link dialog'
                  className='grid size-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'
                >
                  <FiX className='size-4' />
                </button>
              </div>
              <input
                type='url'
                required
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder='https://www.amazon.com/… or Goodreads / Open Library'
                className='min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder-stone-500 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100'
                autoFocus
              />
              <div className='flex justify-end gap-2'>
                <button
                  type='button'
                  disabled={busy}
                  onClick={() => setLinkOpen(false)}
                  className='min-h-9 rounded-xl px-3 text-xs font-semibold text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
                >
                  Cancel
                </button>
                <button
                  type='submit'
                  disabled={busy || !linkUrl.trim()}
                  className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50'
                >
                  <FiLink className='size-3.5' aria-hidden='true' />
                  {busy ? `Fetching… ${elapsed}` : 'Fetch details'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {review &&
        createPortal(
          <div
            className='fixed inset-0 z-[95] flex items-end justify-center bg-stone-950/50 p-0 font-sans sm:items-center sm:p-4'
            onMouseDown={(e) => e.target === e.currentTarget && !saving && close()}
          >
            <div
              ref={panelRef}
              role='dialog'
              aria-modal='true'
              aria-labelledby={`${uid}-title`}
              onKeyDown={onKeyDown}
              className='flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl dark:border-stone-700 dark:bg-stone-900'
            >
              <div className='flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800'>
                <div className='min-w-0'>
                  <h2 id={`${uid}-title`} className='text-base font-bold text-stone-900 dark:text-white'>
                    Update details
                  </h2>
                  <p className='mt-0.5 text-xs text-stone-600 dark:text-stone-400'>
                    Found{' '}
                    {review.source === 'ai' && !review.warning
                      ? 'with AI and the book catalogues'
                      : 'in the book catalogues'}{' '}
                    in <span className='tabular-nums'>{review.took}</span>. Tick what to save.
                  </p>
                  {review.warning && (
                    <p
                      role='alert'
                      className='mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                    >
                      {review.warning}
                    </p>
                  )}
                </div>
                <button
                  type='button'
                  onClick={close}
                  disabled={saving}
                  aria-label='Close'
                  className='grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'
                >
                  <FiX className='size-4' />
                </button>
              </div>
              <div className='min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3'>
                {missing.length > 0 && (
                  <section>
                    <h3 className='px-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400'>
                      Missing now
                    </h3>
                    <ul>{missing.map(row)}</ul>
                  </section>
                )}
                {replacing.length > 0 && (
                  <section>
                    <h3 className='px-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400'>
                      Different from what you have
                    </h3>
                    <ul>{replacing.map(row)}</ul>
                  </section>
                )}
              </div>
              <div className='flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-5 py-3 dark:border-stone-800'>
                <button
                  type='button'
                  onClick={() =>
                    setReview((r) => ({ ...r, chosen: new Set(allChosen ? [] : r.changes.map((c) => c.key)) }))
                  }
                  className='min-h-9 rounded-lg px-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40'
                >
                  {allChosen ? 'Untick all' : 'Tick all'}
                </button>
                <div className='flex gap-2'>
                  <button
                    type='button'
                    onClick={close}
                    disabled={saving}
                    className='min-h-10 rounded-lg px-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
                  >
                    Cancel
                  </button>
                  <button
                    type='button'
                    onClick={apply}
                    disabled={saving || review.chosen.size === 0}
                    className='min-h-10 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50'
                  >
                    {saving ? 'Saving…' : `Save ${review.chosen.size} change${review.chosen.size === 1 ? '' : 's'}`}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default RefreshDetailsButton;
