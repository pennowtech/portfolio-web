import React, { useMemo, useState } from 'react';
import { FiSearch, FiX } from 'react-icons/fi';

const splitGenres = (raw) =>
  String(raw || '')
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean);

/**
 * Scrollable modal listing every genre in the library with its book count.
 * Clicking a genre filters the library to that genre.
 */
export default function GenresModal({ books = [], onSelectGenre, onClose }) {
  const [query, setQuery] = useState('');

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

  return (
    <div
      role='dialog'
      aria-modal='true'
      aria-labelledby='genres-modal-title'
      className='fixed inset-0 z-[70] flex items-center justify-center bg-[#191a18]/65 p-4 backdrop-blur-sm'
      onClick={onClose}
    >
      <div
        className='flex max-h-[82vh] w-full max-w-lg flex-col rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='flex items-center justify-between gap-2 border-b border-[#dfd7c8] px-5 py-4 dark:border-[#463f37]'>
          <div>
            <h2 id='genres-modal-title' className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
              Genres
            </h2>
            <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
              {genres.length} genre{genres.length === 1 ? '' : 's'} across {books.length} books
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            aria-label='Close genres modal'
            className='grid size-10 place-items-center rounded-xl text-[#635648] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
          >
            <FiX className='size-4' aria-hidden='true' />
          </button>
        </div>

        <div className='border-b border-[#dfd7c8] px-5 py-3 dark:border-[#463f37]'>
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
        </div>

        <div className='flex-1 overflow-y-auto px-5 py-3'>
          {filtered.length === 0 ? (
            <p className='py-6 text-center text-xs text-[#635648] dark:text-[#c9bbaa]'>No matching genres found.</p>
          ) : (
            <ul className='divide-y divide-[#dfd7c8]/70 dark:divide-[#463f37]'>
              {filtered.map(([name, count]) => (
                <li key={name}>
                  <button
                    type='button'
                    onClick={() => {
                      onSelectGenre?.(name);
                      onClose();
                    }}
                    className='flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm text-[#302821] transition hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  >
                    <span className='truncate font-medium'>{name}</span>
                    <span className='shrink-0 rounded-full bg-[#145b43]/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
                      {count}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
