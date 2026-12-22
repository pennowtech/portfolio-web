import React, { useEffect, useState } from 'react';
import { FiArrowDown, FiArrowUp, FiCheck, FiEdit2, FiPlus, FiTrash2, FiX } from 'react-icons/fi';
import { createCollection, deleteCollection, renameCollection, reorderCollections } from '@utils/books/collectionsApi';

/**
 * Add, rename, reorder and delete collections ("shelves"). Deleting one that still has books
 * asks where to move them first -- a collection can never be deleted out from under its books.
 */
const ManageCollectionsModal = ({ collections, onChange, onClose }) => {
  const [newLabel, setNewLabel] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null); // { id, label, bookCount }
  const [reassignTo, setReassignTo] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const notifyChange = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('sb:collections-changed'));
    onChange();
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newLabel.trim() || adding) return;
    setAdding(true);
    setError('');
    try {
      await createCollection(newLabel.trim());
      setNewLabel('');
      notifyChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditLabel(c.label);
  };

  const saveEdit = async (id) => {
    if (!editLabel.trim()) return;
    setBusyId(id);
    setError('');
    try {
      await renameCollection(id, editLabel.trim());
      setEditingId(null);
      notifyChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const move = async (index, dir) => {
    const next = [...collections];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setBusyId(collections[index].id);
    setError('');
    try {
      await reorderCollections(next.map((c) => c.id));
      notifyChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const askDelete = (c) => {
    setError('');
    setReassignTo(collections.find((other) => other.id !== c.id)?.id || '');
    setDeleteTarget(c);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setError('');
    try {
      await deleteCollection(deleteTarget.id, { reassignTo: deleteTarget.bookCount > 0 ? reassignTo : undefined });
      setDeleteTarget(null);
      notifyChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-[#191a18]/60 p-4'
      role='dialog'
      aria-modal='true'
      aria-labelledby='manage-collections-title'
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className='max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-5 shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'>
        <div className='mb-3 flex items-center justify-between'>
          <h2 id='manage-collections-title' className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
            Manage collections
          </h2>
          <button
            type='button'
            aria-label='Close manage collections dialog'
            onClick={onClose}
            className='rounded-lg p-1.5 text-[#635648] hover:bg-[#f7f1e3] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
          >
            <FiX className='size-4' aria-hidden='true' />
          </button>
        </div>
        <p className='mb-3 text-xs text-[#635648] dark:text-[#c9bbaa]'>
          Collections are the shelves your books belong to. “Wishlist” isn’t one of them — that’s a reading status any
          book in any collection can have.
        </p>
        {error && (
          <p role='alert' className='mb-2 text-xs font-semibold text-rose-700 dark:text-rose-300'>
            {error}
          </p>
        )}
        <ul className='space-y-1.5'>
          {collections.map((c, index) => (
            <li
              key={c.id}
              className='flex items-center gap-1.5 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] px-2 py-1.5 dark:border-[#463f37] dark:bg-[#191a18]'
            >
              <div className='flex shrink-0 flex-col'>
                <button
                  type='button'
                  disabled={index === 0 || busyId}
                  onClick={() => move(index, -1)}
                  aria-label={`Move ${c.label} up`}
                  className='rounded p-0.5 text-[#635648] hover:bg-[#dfd7c8]/60 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                >
                  <FiArrowUp className='size-3' aria-hidden='true' />
                </button>
                <button
                  type='button'
                  disabled={index === collections.length - 1 || busyId}
                  onClick={() => move(index, 1)}
                  aria-label={`Move ${c.label} down`}
                  className='rounded p-0.5 text-[#635648] hover:bg-[#dfd7c8]/60 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                >
                  <FiArrowDown className='size-3' aria-hidden='true' />
                </button>
              </div>
              {editingId === c.id ? (
                <form
                  className='flex min-w-0 flex-1 items-center gap-1.5'
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit(c.id);
                  }}
                >
                  <input
                    autoFocus
                    aria-label={`Rename ${c.label}`}
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    className='min-w-0 flex-1 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-1 text-xs text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                  />
                  <button
                    type='submit'
                    aria-label='Save collection name'
                    disabled={busyId === c.id}
                    className='rounded p-1 text-[#145b43] hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#88dbb6] dark:hover:bg-emerald-950/40'
                  >
                    <FiCheck className='size-3.5' aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    aria-label='Cancel renaming'
                    onClick={() => setEditingId(null)}
                    className='rounded p-1 text-[#635648] hover:bg-[#dfd7c8]/60 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                  >
                    <FiX className='size-3.5' aria-hidden='true' />
                  </button>
                </form>
              ) : (
                <>
                  <span className='min-w-0 flex-1 truncate text-sm font-medium text-[#302821] dark:text-[#faf3e6]'>
                    {c.label}
                  </span>
                  <span className='shrink-0 rounded-full bg-[#dfd7c8]/70 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[#302821] dark:bg-[#2f302b] dark:text-[#faf3e6]'>
                    {c.bookCount}
                  </span>
                  <button
                    type='button'
                    onClick={() => startEdit(c)}
                    aria-label={`Rename ${c.label}`}
                    className='rounded p-1 text-[#635648] hover:bg-[#dfd7c8]/60 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                  >
                    <FiEdit2 className='size-3.5' aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    disabled={collections.length <= 1}
                    onClick={() => askDelete(c)}
                    aria-label={`Delete ${c.label}`}
                    title={collections.length <= 1 ? 'At least one collection must remain' : undefined}
                    className='rounded p-1 text-rose-700 hover:bg-rose-50 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-rose-300 dark:hover:bg-rose-950/40'
                  >
                    <FiTrash2 className='size-3.5' aria-hidden='true' />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>

        <form onSubmit={handleAdd} className='mt-3 flex gap-1.5'>
          <input
            aria-label='New collection name'
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder='New collection name'
            className='min-w-0 flex-1 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-2.5 py-1.5 text-xs text-[#302821] placeholder:text-[#635648]/75 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75'
          />
          <button
            type='submit'
            disabled={adding || !newLabel.trim()}
            className='inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#145b43] px-3 text-xs font-bold text-white hover:bg-[#104a36] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18]'
          >
            <FiPlus className='size-3.5' aria-hidden='true' /> Add
          </button>
        </form>

        {deleteTarget && (
          <div className='mt-4 space-y-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs dark:border-rose-900 dark:bg-rose-950/30'>
            <p className='font-semibold text-rose-800 dark:text-rose-200'>
              Delete “{deleteTarget.label}”
              {deleteTarget.bookCount > 0
                ? `? ${deleteTarget.bookCount} book${deleteTarget.bookCount === 1 ? '' : 's'} will move to:`
                : '?'}
            </p>
            {deleteTarget.bookCount > 0 && (
              <select
                aria-label='Move books to collection'
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className='w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-1.5 text-xs text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
              >
                {collections
                  .filter((c) => c.id !== deleteTarget.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
              </select>
            )}
            <div className='flex justify-end gap-2'>
              <button
                type='button'
                onClick={() => setDeleteTarget(null)}
                className='rounded-lg px-3 py-1.5 text-xs font-semibold text-[#302821] hover:bg-[#fcf8ef] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              >
                Cancel
              </button>
              <button
                type='button'
                onClick={confirmDelete}
                disabled={busyId === deleteTarget.id || (deleteTarget.bookCount > 0 && !reassignTo)}
                className='rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#d38b30]'
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ManageCollectionsModal;
