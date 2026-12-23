import React, { useMemo, useState } from 'react';
import { FiCheck, FiEdit2, FiGitMerge, FiSearch, FiTrash2, FiX } from 'react-icons/fi';

const splitGenres = (raw) =>
  String(raw || '')
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean);

const joinUnique = (list) => {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.join(', ');
};

/**
 * Scrollable modal for browsing and managing library genres (rename, merge,
 * delete across affected books). Clicking a genre filters the library.
 */
export default function GenresModal({ books = [], onSelectGenre, onUpdateBooks, onClose }) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [mergeTarget, setMergeTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const genres = useMemo(() => {
    const counts = new Map();
    for (const book of books) {
      for (const g of splitGenres(book.genre)) {
        counts.set(g, (counts.get(g) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [books]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? genres.filter(([name]) => name.toLowerCase().includes(term)) : genres;
  }, [genres, query]);

  const applyTransform = async (label, transformFn) => {
    if (!onUpdateBooks || busy) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const updates = [];
      for (const book of books) {
        const current = splitGenres(book.genre);
        const next = transformFn(current);
        const nextStr = joinUnique(next);
        if (nextStr !== joinUnique(current)) {
          updates.push({ id: book.id, genre: nextStr });
        }
      }
      if (updates.length > 0) await onUpdateBooks(updates);
      setStatusMsg(`${label} (${updates.length} book${updates.length === 1 ? '' : 's'} updated).`);
    } catch {
      setStatusMsg('Could not update genres. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (oldName) => {
    const nextName = editValue.trim();
    if (!nextName || nextName === oldName) {
      setEditing(null);
      return;
    }
    const oldLower = oldName.toLowerCase();
    await applyTransform(`Renamed "${oldName}" to "${nextName}"`, (list) =>
      list.map((g) => (g.toLowerCase() === oldLower ? nextName : g))
    );
    setEditing(null);
    setEditValue('');
  };

  const handleDelete = async (name) => {
    const lower = name.toLowerCase();
    await applyTransform(`Removed "${name}"`, (list) => list.filter((g) => g.toLowerCase() !== lower));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(name);
      return next;
    });
  };

  const handleMerge = async () => {
    const target = mergeTarget.trim();
    if (!target || selected.size < 2) return;
    const sources = new Set([...selected].map((s) => s.toLowerCase()));
    await applyTransform(`Merged ${selected.size} genres into "${target}"`, (list) =>
      list.map((g) => (sources.has(g.toLowerCase()) ? target : g))
    );
    setSelected(new Set());
    setMergeTarget('');
  };

  const toggleSelect = (name) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <div
      role='dialog'
      aria-modal='true'
      aria-labelledby='genres-modal-title'
      className='fixed inset-0 z-[70] flex items-center justify-center bg-[#191a18]/65 p-4 backdrop-blur-sm'
      onClick={() => !busy && onClose()}
    >
      <div
        className='flex max-h-[84vh] w-full max-w-xl flex-col rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='flex items-center justify-between gap-2 border-b border-[#dfd7c8] px-5 py-4 dark:border-[#463f37]'>
          <div>
            <h2 id='genres-modal-title' className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
              Manage Genres
            </h2>
            <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
              {genres.length} genre{genres.length === 1 ? '' : 's'} across {books.length} books
            </p>
          </div>
          <button
            type='button'
            disabled={busy}
            onClick={onClose}
            aria-label='Close genres modal'
            className='grid size-10 place-items-center rounded-xl text-[#635648] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
          >
            <FiX className='size-4' aria-hidden='true' />
          </button>
        </div>

        <div className='space-y-2 border-b border-[#dfd7c8] px-5 py-3 dark:border-[#463f37]'>
          <div className='relative'>
            <FiSearch
              aria-hidden='true'
              className='pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#635648] dark:text-[#c9bbaa]'
            />
            <input
              type='search'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Filter genres…'
              aria-label='Filter genres'
              className='min-h-10 w-full rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] pl-9 pr-3 text-base text-[#302821] placeholder:text-[#635648] focus-visible:outline-2 focus-visible:outline-[#d38b30] sm:text-xs dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]'
            />
          </div>
          {onUpdateBooks && selected.size >= 2 && (
            <div className='flex flex-wrap items-center gap-2 rounded-xl border border-[#145b43]/30 bg-[#145b43]/5 p-2.5 dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/10'>
              <FiGitMerge className='size-3.5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <input
                type='text'
                value={mergeTarget}
                onChange={(e) => setMergeTarget(e.target.value)}
                placeholder={`Merge ${selected.size} into…`}
                aria-label='Target genre name for merge'
                className='min-h-9 flex-1 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-xs text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
              />
              <button
                type='button'
                disabled={busy || !mergeTarget.trim()}
                onClick={handleMerge}
                className='min-h-9 rounded-lg bg-[#145b43] px-3 text-xs font-bold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18]'
              >
                Merge
              </button>
            </div>
          )}
          {statusMsg && (
            <p role='status' className='text-xs font-semibold text-[#145b43] dark:text-[#88dbb6]'>
              {statusMsg}
            </p>
          )}
        </div>

        <div className='flex-1 overflow-y-auto px-5 py-3'>
          {filtered.length === 0 ? (
            <p className='py-6 text-center text-xs text-[#635648] dark:text-[#c9bbaa]'>No matching genres found.</p>
          ) : (
            <ul className='divide-y divide-[#dfd7c8]/70 dark:divide-[#463f37]'>
              {filtered.map(([name, count]) => (
                <li key={name} className='flex items-center gap-2 py-1.5'>
                  {onUpdateBooks && (
                    <input
                      type='checkbox'
                      checked={selected.has(name)}
                      disabled={busy}
                      onChange={() => {
                        toggleSelect(name);
                        if (!mergeTarget) setMergeTarget(name);
                      }}
                      aria-label={`Select ${name} for merge`}
                      className='size-4 shrink-0 accent-[#145b43]'
                    />
                  )}
                  {editing === name ? (
                    <div className='flex flex-1 items-center gap-1.5'>
                      <input
                        type='text'
                        autoFocus
                        value={editValue}
                        disabled={busy}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRename(name);
                          if (e.key === 'Escape') setEditing(null);
                        }}
                        aria-label={`Rename ${name}`}
                        className='min-h-9 flex-1 rounded-lg border border-[#145b43] bg-[#fcf8ef] px-2.5 text-xs text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#88dbb6] dark:bg-[#191a18] dark:text-[#faf3e6]'
                      />
                      <button
                        type='button'
                        disabled={busy}
                        onClick={() => handleRename(name)}
                        aria-label='Save genre rename'
                        className='grid size-9 place-items-center rounded-lg bg-[#145b43] text-white dark:bg-[#88dbb6] dark:text-[#191a18]'
                      >
                        <FiCheck className='size-3.5' aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        disabled={busy}
                        onClick={() => setEditing(null)}
                        aria-label='Cancel rename'
                        className='grid size-9 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                      >
                        <FiX className='size-3.5' aria-hidden='true' />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type='button'
                        onClick={() => {
                          onSelectGenre?.(name);
                          onClose();
                        }}
                        className='flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2 text-left text-sm text-[#302821] transition hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                      >
                        <span className='truncate font-medium'>{name}</span>
                        <span className='shrink-0 rounded-full bg-[#145b43]/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
                          {count}
                        </span>
                      </button>
                      {onUpdateBooks && (
                        <>
                          <button
                            type='button'
                            disabled={busy}
                            onClick={() => {
                              setEditing(name);
                              setEditValue(name);
                            }}
                            aria-label={`Rename ${name}`}
                            className='grid size-9 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                          >
                            <FiEdit2 className='size-3.5' aria-hidden='true' />
                          </button>
                          <button
                            type='button'
                            disabled={busy}
                            onClick={() => handleDelete(name)}
                            aria-label={`Delete ${name}`}
                            className='grid size-9 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-rose-50 hover:text-rose-700 dark:text-[#c9bbaa] dark:hover:bg-rose-950'
                          >
                            <FiTrash2 className='size-3.5' aria-hidden='true' />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
