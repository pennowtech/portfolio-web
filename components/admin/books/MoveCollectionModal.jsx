import React, { useEffect, useRef, useState } from 'react';
import { FiCheck, FiFolder, FiX } from 'react-icons/fi';
import { validateMoveToCollection } from '@utils/books/moveCollection';

const MoveCollectionModal = ({ book, collections = [], onMove, onClose }) => {
  const [targetShelf, setTargetShelf] = useState(book?.shelf || collections[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    setTargetShelf(book?.shelf || collections[0]?.id || '');
    setError('');
  }, [book, collections]);

  useEffect(() => {
    if (!book) return undefined;
    listRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!saving) onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [book, saving, onClose]);

  if (!book) return null;

  const currentLabel = collections.find((c) => c.id === book.shelf)?.label || book.shelf || 'Unassigned';
  const sameCollection = targetShelf === book.shelf;

  const handleListKeyDown = (event) => {
    if (!collections.length) return;
    const idx = Math.max(
      0,
      collections.findIndex((c) => c.id === targetShelf)
    );
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setTargetShelf(collections[(idx + 1) % collections.length].id);
      setError('');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setTargetShelf(collections[(idx - 1 + collections.length) % collections.length].id);
      setError('');
    } else if (event.key === 'Home') {
      event.preventDefault();
      setTargetShelf(collections[0].id);
      setError('');
    } else if (event.key === 'End') {
      event.preventDefault();
      setTargetShelf(collections[collections.length - 1].id);
      setError('');
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const validation = validateMoveToCollection(book, targetShelf, collections);
    if (!validation.ok) {
      setError(validation.message);
      return;
    }
    if (validation.noop) {
      onClose?.();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onMove(book, validation.targetId);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Could not move this book. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role='dialog'
      aria-modal='true'
      aria-labelledby='move-collection-modal-title'
      data-testid='move-collection-modal'
      className='fixed inset-0 z-50 flex items-end justify-center bg-[#191a18]/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4'
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose?.();
      }}
    >
      <div className='w-full max-w-md rounded-t-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-5 text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] sm:rounded-2xl'>
        <div className='flex items-start justify-between gap-3 border-b border-[#dfd7c8] pb-3 dark:border-[#463f37]'>
          <div className='flex min-w-0 items-center gap-2.5'>
            <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-[#145b43]/12 text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
              <FiFolder className='size-4' aria-hidden='true' />
            </span>
            <div className='min-w-0'>
              <h2 id='move-collection-modal-title' className='text-sm font-bold leading-snug'>
                Move to collection
              </h2>
              <p className='truncate text-xs text-[#635648] dark:text-[#c9bbaa]' title={book.title}>
                {book.title}
              </p>
            </div>
          </div>
          <button
            type='button'
            disabled={saving}
            onClick={() => onClose?.()}
            aria-label='Close move collection modal'
            className='grid size-10 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
          >
            <FiX className='size-4' aria-hidden='true' />
          </button>
        </div>

        <form onSubmit={handleSubmit} className='mt-4 space-y-4'>
          <div>
            <p className='mb-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>
              Current collection: <strong className='text-[#302821] dark:text-[#faf3e6]'>{currentLabel}</strong>
            </p>
            <span id='move-collection-list-label' className='mb-1.5 block text-xs font-semibold'>
              Choose target collection
            </span>
            <ul
              ref={listRef}
              role='listbox'
              tabIndex={0}
              aria-labelledby='move-collection-list-label'
              onKeyDown={handleListKeyDown}
              className='m-0 max-h-64 list-none space-y-1.5 overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-2 outline-none focus-visible:ring-2 focus-visible:ring-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18]'
            >
              {collections.map((collection) => {
                const isSelected = targetShelf === collection.id;
                const isCurrent = collection.id === book.shelf;
                return (
                  <li key={collection.id} role='option' aria-selected={isSelected}>
                    <button
                      type='button'
                      disabled={saving}
                      onClick={() => {
                        setTargetShelf(collection.id);
                        setError('');
                      }}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition focus-visible:outline-2 focus-visible:outline-[#d38b30] ${
                        isSelected
                          ? 'border-[#145b43] bg-[#145b43]/12 font-semibold text-[#145b43] dark:border-[#88dbb6] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                          : 'border-transparent bg-[#fcf8ef] text-[#302821] hover:border-[#dfd7c8] hover:bg-white dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:border-[#463f37]'
                      }`}
                    >
                      <span className='inline-flex min-w-0 items-center gap-2'>
                        <FiFolder className='size-4 shrink-0 opacity-80' aria-hidden='true' />
                        <span className='truncate'>{collection.label}</span>
                        {isCurrent && (
                          <span className='shrink-0 rounded-full bg-[#dfd7c8]/70 px-2 py-0.5 text-[10px] font-semibold text-[#635648] dark:bg-[#2f302b] dark:text-[#c9bbaa]'>
                            Current
                          </span>
                        )}
                      </span>
                      {isSelected && <FiCheck className='size-4 shrink-0' aria-hidden='true' />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {error && (
            <p
              role='alert'
              className='rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
            >
              {error}
            </p>
          )}

          <div className='flex justify-end gap-2 pt-1'>
            <button
              type='button'
              disabled={saving}
              onClick={() => onClose?.()}
              className='min-h-11 rounded-xl border border-[#dfd7c8] px-4 text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
            >
              Cancel
            </button>
            <button
              type='submit'
              disabled={saving || sameCollection}
              className='min-h-11 rounded-xl bg-[#145b43] px-4 text-xs font-bold text-white transition hover:bg-[#104a36] focus-visible:outline-2 focus-visible:outline-[#d38b30] disabled:cursor-not-allowed disabled:opacity-55'
            >
              {saving ? 'Moving…' : 'Move book'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MoveCollectionModal;
