import React, { useState } from 'react';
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

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newLabel.trim() || adding) return;
    setAdding(true);
    setError('');
    try {
      await createCollection(newLabel.trim());
      setNewLabel('');
      onChange();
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
      onChange();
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
      onChange();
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
      onChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'
      role='dialog'
      aria-modal='true'
    >
      <div className='max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900'>
        <div className='mb-3 flex items-center justify-between'>
          <h2 className='text-base font-bold text-slate-900 dark:text-white'>Manage collections</h2>
          <button
            type='button'
            onClick={onClose}
            className='rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800'
          >
            <FiX className='size-4' />
          </button>
        </div>
        <p className='mb-3 text-xs text-slate-500 dark:text-slate-400'>
          Collections are the shelves your books belong to. “Wishlist” isn’t one of them -- that’s a reading status any
          book in any collection can have.
        </p>
        {error && <p className='mb-2 text-xs font-semibold text-rose-700 dark:text-rose-400'>{error}</p>}
        <ul className='space-y-1.5'>
          {collections.map((c, index) => (
            <li
              key={c.id}
              className='flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/60 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-950/40'
            >
              <div className='flex shrink-0 flex-col'>
                <button
                  type='button'
                  disabled={index === 0 || busyId}
                  onClick={() => move(index, -1)}
                  aria-label={`Move ${c.label} up`}
                  className='rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800'
                >
                  <FiArrowUp className='size-3' />
                </button>
                <button
                  type='button'
                  disabled={index === collections.length - 1 || busyId}
                  onClick={() => move(index, 1)}
                  aria-label={`Move ${c.label} down`}
                  className='rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800'
                >
                  <FiArrowDown className='size-3' />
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
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                  />
                  <button
                    type='submit'
                    disabled={busyId === c.id}
                    className='rounded p-1 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                  >
                    <FiCheck className='size-3.5' />
                  </button>
                  <button
                    type='button'
                    onClick={() => setEditingId(null)}
                    className='rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                  >
                    <FiX className='size-3.5' />
                  </button>
                </form>
              ) : (
                <>
                  <span className='min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100'>
                    {c.label}
                  </span>
                  <span className='shrink-0 rounded-full bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300'>
                    {c.bookCount}
                  </span>
                  <button
                    type='button'
                    onClick={() => startEdit(c)}
                    aria-label={`Rename ${c.label}`}
                    className='rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                  >
                    <FiEdit2 className='size-3.5' />
                  </button>
                  <button
                    type='button'
                    disabled={collections.length <= 1}
                    onClick={() => askDelete(c)}
                    aria-label={`Delete ${c.label}`}
                    title={collections.length <= 1 ? 'At least one collection must remain' : undefined}
                    className='rounded p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-30 dark:text-rose-400 dark:hover:bg-rose-950/40'
                  >
                    <FiTrash2 className='size-3.5' />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>

        <form onSubmit={handleAdd} className='mt-3 flex gap-1.5'>
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder='New collection name'
            className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
          />
          <button
            type='submit'
            disabled={adding || !newLabel.trim()}
            className='inline-flex min-h-8 items-center gap-1 rounded-lg bg-amber-500 px-3 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50'
          >
            <FiPlus className='size-3.5' /> Add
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
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className='w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white'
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
                className='rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900'
              >
                Cancel
              </button>
              <button
                type='button'
                onClick={confirmDelete}
                disabled={busyId === deleteTarget.id || (deleteTarget.bookCount > 0 && !reassignTo)}
                className='rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50'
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
