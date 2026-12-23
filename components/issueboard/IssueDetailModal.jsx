import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FiCheckSquare, FiExternalLink, FiLoader, FiMessageSquare, FiSquare, FiX } from 'react-icons/fi';
import { issueHref } from '@utils/issueboardNavigation';

const IssueDetailModal = ({ issueKey, returnTo, onClose, onIssueChanged }) => {
  const [issue, setIssue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [togglingId, setTogglingId] = useState('');

  const loadIssue = useCallback(async () => {
    if (!issueKey) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`, {
        headers: { Accept: 'application/json' }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error?.message || `Could not load ${issueKey}.`);
      }
      setIssue(payload.issue || payload.data || null);
    } catch (err) {
      setError(err.message || 'Failed to load issue details.');
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    loadIssue();
  }, [loadIssue]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleChecklistItem = async (item) => {
    if (togglingId) return;
    setTogglingId(item.id);
    try {
      const response = await fetch(`/api/issueboard/checklist-items/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ isCompleted: !item.isCompleted })
      });
      if (response.ok) {
        await loadIssue();
        onIssueChanged?.();
      }
    } finally {
      setTogglingId('');
    }
  };

  if (!issueKey) return null;

  const fullHref = issueHref(issueKey, returnTo);
  const statusName = typeof issue?.status === 'object' ? issue?.status?.name : issue?.status;
  const checklists = Array.isArray(issue?.checklists) ? issue.checklists : [];
  const comments = Array.isArray(issue?.comments) ? issue.comments : [];

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6 backdrop-blur-[2px]'
      role='dialog'
      aria-modal='true'
      aria-labelledby='issue-modal-title'
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className='flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
        {/* Header */}
        <div className='flex items-start justify-between gap-3 border-b border-[#dfd7c8] px-5 py-4 dark:border-[#463f37]'>
          <div className='min-w-0 space-y-1'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='font-mono text-xs font-bold text-[#635648] dark:text-[#c9bbaa]'>{issueKey}</span>
              {statusName && (
                <span className='rounded-full bg-[#145b43]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
                  {statusName}
                </span>
              )}
              {issue?.priority && (
                <span className='rounded-full bg-[#f7f1e3] px-2 py-0.5 text-[11px] font-semibold capitalize text-[#635648] dark:bg-[#2f302b] dark:text-[#c9bbaa]'>
                  {issue.priority}
                </span>
              )}
              {issue?.category?.name && (
                <span
                  style={{
                    backgroundColor: issue.category.backgroundColor,
                    color: issue.category.textColor
                  }}
                  className='rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-black/10'
                >
                  {issue.category.name}
                </span>
              )}
            </div>
            <h2 id='issue-modal-title' className='text-base font-bold leading-snug sm:text-lg'>
              {loading ? `Loading ${issueKey}…` : issue?.title || issueKey}
            </h2>
          </div>
          <div className='flex shrink-0 items-center gap-1'>
            <Link
              href={fullHref}
              className='inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-white px-2.5 text-xs font-semibold text-[#302821] hover:border-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
              title='Open full issue page'
            >
              <FiExternalLink className='size-3.5' aria-hidden='true' />
              <span className='hidden sm:inline'>Open full</span>
            </Link>
            <button
              type='button'
              onClick={onClose}
              aria-label='Close issue popup'
              className='grid size-9 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
            >
              <FiX className='size-5' />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className='flex-1 space-y-5 overflow-y-auto px-5 py-4 text-sm'>
          {loading ? (
            <div className='flex items-center justify-center gap-2 py-10 text-[#635648] dark:text-[#c9bbaa]'>
              <FiLoader className='size-4 animate-spin' aria-hidden='true' />
              Loading details…
            </div>
          ) : error ? (
            <div
              role='alert'
              className='rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
            >
              {error}
            </div>
          ) : (
            <>
              {/* Description */}
              <section className='space-y-1.5'>
                <h3 className='text-[11px] font-bold uppercase tracking-wide text-[#635648] dark:text-[#c9bbaa]'>
                  Description
                </h3>
                <div className='whitespace-pre-wrap rounded-xl border border-[#dfd7c8] bg-white/80 p-3 text-xs leading-relaxed text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] sm:text-sm'>
                  {issue?.description?.trim() ? issue.description : 'No description added yet.'}
                </div>
              </section>

              {/* Checklists */}
              {checklists.length > 0 && (
                <section className='space-y-2'>
                  <h3 className='text-[11px] font-bold uppercase tracking-wide text-[#635648] dark:text-[#c9bbaa]'>
                    Checklist
                  </h3>
                  {checklists.map((cl) => (
                    <div
                      key={cl.id}
                      className='space-y-1.5 rounded-xl border border-[#dfd7c8] bg-white/80 p-3 dark:border-[#463f37] dark:bg-[#21221f]'
                    >
                      {cl.title && <div className='text-xs font-bold'>{cl.title}</div>}
                      <ul className='space-y-1'>
                        {(cl.items || []).map((item) => (
                          <li key={item.id}>
                            <button
                              type='button'
                              disabled={togglingId === item.id}
                              onClick={() => toggleChecklistItem(item)}
                              className='flex w-full items-start gap-2 rounded-lg px-1 py-1 text-left text-xs hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
                            >
                              {item.isCompleted ? (
                                <FiCheckSquare className='mt-0.5 size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' />
                              ) : (
                                <FiSquare className='mt-0.5 size-4 shrink-0 text-[#635648] dark:text-[#c9bbaa]' />
                              )}
                              <span className={item.isCompleted ? 'line-through opacity-60' : ''}>
                                {item.title || item.label || item.body}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              )}

              {/* Recent comments */}
              {comments.length > 0 && (
                <section className='space-y-2'>
                  <h3 className='flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#635648] dark:text-[#c9bbaa]'>
                    <FiMessageSquare className='size-3.5' aria-hidden='true' />
                    Comments ({comments.length})
                  </h3>
                  <ul className='space-y-2'>
                    {comments.slice(-5).map((c) => (
                      <li
                        key={c.id}
                        className='rounded-xl border border-[#dfd7c8] bg-white/80 p-3 text-xs dark:border-[#463f37] dark:bg-[#21221f]'
                      >
                        <div className='mb-1 flex items-center justify-between text-[11px] text-[#635648] dark:text-[#c9bbaa]'>
                          <span className='font-semibold'>{c.author || 'Admin'}</span>
                          {c.createdAt && <span>{new Date(c.createdAt).toLocaleDateString()}</span>}
                        </div>
                        <p className='whitespace-pre-wrap leading-relaxed'>{c.body}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className='flex items-center justify-between gap-2 border-t border-[#dfd7c8] px-5 py-3 dark:border-[#463f37]'>
          <span className='text-[11px] text-[#635648] dark:text-[#c9bbaa]'>
            Press{' '}
            <kbd className='rounded border border-[#dfd7c8] px-1 py-0.5 font-mono text-[10px] dark:border-[#463f37]'>
              Esc
            </kbd>{' '}
            to close
          </span>
          <div className='flex items-center gap-2'>
            <button
              type='button'
              onClick={onClose}
              className='inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
            >
              Close
            </button>
            <Link
              href={fullHref}
              className='inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#145b43] px-3.5 text-xs font-bold text-white hover:bg-[#197053]'
            >
              Edit full issue
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default IssueDetailModal;
