import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiBookOpen, FiCheck, FiEdit2, FiPlus, FiTrash2, FiX } from 'react-icons/fi';
import { MarkdownMessage } from '@components/admin/books/ai/MarkdownMessage';

export default function StudyBookReader({ bookId }) {
  const [chapters, setChapters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!bookId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/admin/books/study/chapters?bookId=${encodeURIComponent(bookId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok) {
          setChapters(data.chapters || []);
          setActiveIdx(0);
        } else {
          setError(data?.message || 'Could not load study chapters.');
        }
      })
      .catch((err) => !cancelled && setError(err.message || 'Could not load study chapters.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  const activeChapter = chapters[activeIdx] || null;

  const startEdit = () => {
    if (!activeChapter) return;
    setDraftTitle(activeChapter.title);
    setDraftContent(activeChapter.contentMd);
    setEditing(true);
    setError('');
  };

  const saveEdit = async () => {
    if (!activeChapter || !draftTitle.trim()) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/admin/books/study/chapters', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterId: activeChapter.id,
          title: draftTitle.trim(),
          contentMd: draftContent
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Could not update chapter.');
      setChapters((curr) => curr.map((c) => (c.id === activeChapter.id ? data.chapter : c)));
      setEditing(false);
    } catch (err) {
      setError(err.message || 'Could not update chapter.');
    } finally {
      setSaving(false);
    }
  };

  const deleteChapter = async () => {
    if (!activeChapter) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/books/study/chapters?chapterId=${encodeURIComponent(activeChapter.id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Could not delete chapter.');
      setChapters((curr) => {
        const next = curr.filter((c) => c.id !== activeChapter.id);
        setActiveIdx((idx) => Math.max(0, Math.min(idx, next.length - 1)));
        return next;
      });
      setEditing(false);
    } catch (err) {
      setError(err.message || 'Could not delete chapter.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className='rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm dark:border-emerald-500/30 dark:bg-neutral-900/70 space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-neutral-800'>
        <div className='flex items-center gap-2'>
          <span className='inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white'>
            <FiBookOpen className='size-3' /> Personal Study Book
          </span>
          <span className='text-xs font-semibold text-slate-600 dark:text-neutral-400'>
            {chapters.length} {chapters.length === 1 ? 'Chapter' : 'Chapters'}
          </span>
        </div>
        <Link
          href={`/admin/books/study?bookId=${encodeURIComponent(bookId)}`}
          className='inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 transition'
        >
          <FiPlus className='size-3.5' /> Continue Learning in Study Studio
        </Link>
      </div>

      {error && (
        <p role='alert' className='text-xs font-medium text-rose-600 dark:text-rose-400'>
          {error}
        </p>
      )}

      {loading ? (
        <p className='text-xs text-slate-500 dark:text-neutral-400'>Loading study chapters…</p>
      ) : chapters.length === 0 ? (
        <div className='rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-neutral-700 space-y-2'>
          <p className='text-xs text-slate-600 dark:text-neutral-400'>No chapters saved in this Study Book yet.</p>
          <Link
            href={`/admin/books/study?bookId=${encodeURIComponent(bookId)}`}
            className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
          >
            Open AI Study Studio →
          </Link>
        </div>
      ) : (
        <div className='grid grid-cols-1 md:grid-cols-12 gap-4'>
          <nav aria-label='Study book chapters' className='md:col-span-4 space-y-1.5'>
            {chapters.map((ch, idx) => (
              <button
                key={ch.id}
                type='button'
                onClick={() => {
                  setActiveIdx(idx);
                  setEditing(false);
                }}
                className={`w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                  idx === activeIdx
                    ? 'bg-emerald-700 font-bold text-white shadow-sm'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-neutral-950/60 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                <span className='mr-1.5 opacity-75'>{idx + 1}.</span>
                {ch.title}
              </button>
            ))}
          </nav>

          {activeChapter && (
            <div className='md:col-span-8 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/60 space-y-3'>
              {editing ? (
                <div className='space-y-3'>
                  <input
                    type='text'
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    aria-label='Chapter title'
                    className='w-full min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white'
                  />
                  <textarea
                    rows={10}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    aria-label='Chapter markdown content'
                    className='w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100'
                  />
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <button
                      type='button'
                      disabled={saving}
                      onClick={deleteChapter}
                      className='inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40'
                    >
                      <FiTrash2 className='size-3.5' /> Delete Chapter
                    </button>
                    <div className='flex gap-2'>
                      <button
                        type='button'
                        disabled={saving}
                        onClick={() => setEditing(false)}
                        className='inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
                      >
                        <FiX className='size-3.5' /> Cancel
                      </button>
                      <button
                        type='button'
                        disabled={saving}
                        onClick={saveEdit}
                        className='inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-600'
                      >
                        <FiCheck className='size-3.5' /> {saving ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className='flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-neutral-800'>
                    <h3 className='font-serif text-lg font-bold text-slate-900 dark:text-white'>
                      {activeChapter.title}
                    </h3>
                    <button
                      type='button'
                      onClick={startEdit}
                      className='inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                    >
                      <FiEdit2 className='size-3' /> Edit
                    </button>
                  </div>
                  <div className='prose prose-sm max-w-none dark:prose-invert text-slate-800 dark:text-neutral-200'>
                    <MarkdownMessage content={activeChapter.contentMd} />
                  </div>
                  {activeChapter.sources?.length > 0 && (
                    <div className='flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500 dark:border-neutral-800 dark:text-neutral-400'>
                      <span>Sources:</span>
                      {activeChapter.sources.map((s, i) => (
                        <span
                          key={i}
                          className='rounded-md border border-slate-200 bg-white px-2 py-0.5 dark:border-neutral-700 dark:bg-neutral-900'
                        >
                          {s.label}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
