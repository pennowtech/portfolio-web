import React, { useEffect, useState } from 'react';
import { FiBookOpen, FiCheck, FiX } from 'react-icons/fi';
import { BOOK_SHELVES } from '@utils/books/bookService';
import { fetchCollections } from '@utils/books/collectionsApi';
import { BOOK_AI_CHANGED_EVENT } from '@components/admin/books/ai/chatStore';

const suggestTitle = (markdown) => {
  const heading = String(markdown || '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => /^#{1,3}\s+/.test(l));
  if (heading) return heading.replace(/^#{1,3}\s+/, '').slice(0, 120);
  const firstLine = String(markdown || '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  return firstLine
    ? firstLine
        .replace(/[*_`>#-]/g, '')
        .trim()
        .slice(0, 80)
    : 'Study Note';
};

export default function SaveToBookModal({
  isOpen,
  onClose,
  studyBooks = [],
  defaultBookId = '',
  initialContent = '',
  sources = [],
  onSaved
}) {
  const [mode, setMode] = useState(studyBooks.length > 0 ? 'existing' : 'new');
  const [selectedBookId, setSelectedBookId] = useState(defaultBookId || studyBooks[0]?.id || '');
  const [newTitle, setNewTitle] = useState('');
  const [newShelf, setNewShelf] = useState('technical');
  const [collections, setCollections] = useState(BOOK_SHELVES.filter((s) => s.id !== 'all'));

  useEffect(() => {
    if (!isOpen) return;
    fetchCollections()
      .then(setCollections)
      .catch(() => {});
  }, [isOpen]);
  const [chapterTitle, setChapterTitle] = useState('');
  const [contentMd, setContentMd] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMode(defaultBookId || studyBooks.length > 0 ? 'existing' : 'new');
    setSelectedBookId(defaultBookId || studyBooks[0]?.id || '');
    setChapterTitle(suggestTitle(initialContent));
    setContentMd(initialContent || '');
    setError('');
  }, [isOpen, defaultBookId, studyBooks, initialContent]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!chapterTitle.trim() || !contentMd.trim()) {
      setError('Please provide both a chapter title and content.');
      return;
    }
    if (mode === 'new' && !newTitle.trim()) {
      setError('Please enter a title for your new Study Book.');
      return;
    }
    if (mode === 'existing' && !selectedBookId) {
      setError('Please select a Study Book.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(mode === 'existing'
          ? { bookId: selectedBookId }
          : { newBook: { title: newTitle.trim(), shelf: newShelf } }),
        title: chapterTitle.trim(),
        contentMd: contentMd.trim(),
        sources: sources.map((s) => ({ sourceType: s.type, label: s.label || s.name }))
      };
      const res = await fetch('/api/admin/books/study/chapters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.message || data?.error?.message || `Could not save chapter (HTTP ${res.status}).`);
      }
      window.dispatchEvent(new CustomEvent(BOOK_AI_CHANGED_EVENT, { detail: { book: data.book } }));
      onSaved?.(data);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save chapter.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role='dialog'
      aria-modal='true'
      aria-labelledby='save-study-book-title'
      className='fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm dark:bg-black/80'
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className='w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 space-y-4'
      >
        <div className='flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-neutral-800'>
          <div>
            <h2
              id='save-study-book-title'
              className='text-base font-bold text-slate-900 dark:text-white flex items-center gap-2'
            >
              <FiBookOpen className='size-4 text-emerald-600 dark:text-emerald-400' />
              Add Explanation to Your Study Book
            </h2>
            <p className='mt-0.5 text-xs text-slate-500 dark:text-neutral-400'>
              Creates or appends a chapter in your own Study Book. External PDFs/EPUBs are never modified.
            </p>
          </div>
          <button
            type='button'
            disabled={saving}
            onClick={onClose}
            aria-label='Close dialog'
            className='grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
          >
            <FiX className='size-4' />
          </button>
        </div>

        <div className='flex gap-2'>
          <button
            type='button'
            onClick={() => setMode('existing')}
            disabled={studyBooks.length === 0}
            className={`min-h-9 flex-1 rounded-xl px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
              mode === 'existing'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-300 bg-white text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
            }`}
          >
            Append to Existing ({studyBooks.length})
          </button>
          <button
            type='button'
            onClick={() => setMode('new')}
            className={`min-h-9 flex-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              mode === 'new'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-300 bg-white text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
            }`}
          >
            Create New Study Book
          </button>
        </div>

        {mode === 'existing' ? (
          <label className='block text-xs font-semibold text-slate-700 dark:text-neutral-300'>
            Target Study Book
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              className='mt-1 w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white'
            >
              {studyBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
            <label className='block text-xs font-semibold text-slate-700 dark:text-neutral-300'>
              New Study Book Title
              <input
                type='text'
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder='e.g. Distributed Systems Field Notes'
                className='mt-1 w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white'
              />
            </label>
            <label className='block text-xs font-semibold text-slate-700 dark:text-neutral-300'>
              Shelf
              <select
                value={newShelf}
                onChange={(e) => setNewShelf(e.target.value)}
                className='mt-1 w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white'
              >
                {collections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <label className='block text-xs font-semibold text-slate-700 dark:text-neutral-300'>
          Chapter / Section Title
          <input
            type='text'
            value={chapterTitle}
            onChange={(e) => setChapterTitle(e.target.value)}
            placeholder='e.g. Raft Terms & Split-Vote Resolution'
            className='mt-1 w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white'
          />
        </label>

        <label className='block text-xs font-semibold text-slate-700 dark:text-neutral-300'>
          Chapter Content (Editable Markdown)
          <textarea
            rows={8}
            value={contentMd}
            onChange={(e) => setContentMd(e.target.value)}
            className='mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100'
          />
        </label>

        {sources.length > 0 && (
          <div className='flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-neutral-400'>
            <span>Sources:</span>
            {sources.map((s, idx) => (
              <span
                key={idx}
                className='rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-neutral-700 dark:bg-neutral-800'
              >
                {s.label || s.name}
              </span>
            ))}
          </div>
        )}

        {error && (
          <p role='alert' className='text-xs font-medium text-rose-600 dark:text-rose-400'>
            {error}
          </p>
        )}

        <div className='flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-neutral-800'>
          <button
            type='button'
            disabled={saving}
            onClick={onClose}
            className='min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
          >
            Cancel
          </button>
          <button
            type='submit'
            disabled={saving}
            className='inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-60'
          >
            <FiCheck className='size-3.5' />
            {saving ? 'Saving…' : 'Save Chapter to Book'}
          </button>
        </div>
      </form>
    </div>
  );
}
