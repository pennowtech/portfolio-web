import React, { useCallback, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { FiExternalLink, FiLoader, FiX } from 'react-icons/fi';
import { issueHref } from '@utils/issueboardNavigation';

const IssueDetail = dynamic(() => import('./IssueDetail'), {
  ssr: false,
  loading: () => (
    <div className='flex items-center justify-center gap-2 py-16 text-sm text-[#635648] dark:text-[#c9bbaa]'>
      <FiLoader className='size-4 animate-spin' aria-hidden='true' />
      Loading issue…
    </div>
  )
});

const IssueDetailModal = ({ adminEmail = '', issueKey, returnTo, onClose, onOpenIssue, onIssueChanged }) => {
  const requestCloseRef = useRef(null);
  const dialogRef = useRef(null);

  const requestClose = useCallback(() => {
    if (requestCloseRef.current) requestCloseRef.current();
    else onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!issueKey) return undefined;
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [issueKey]);

  useEffect(() => {
    if (!issueKey) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Let nested confirmation / lightbox dialogs handle Escape first.
      if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [issueKey, requestClose]);

  if (!issueKey) return null;

  const fullHref = issueHref(issueKey, returnTo);

  return (
    <div
      className='fixed inset-0 z-40 flex items-stretch justify-center bg-[#191a18]/60 backdrop-blur-[2px] sm:items-center sm:p-4 md:p-6'
      role='dialog'
      aria-modal='true'
      aria-labelledby='issue-modal-key'
      data-testid='issue-detail-modal'
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className='flex h-dvh w-full max-w-none flex-col overflow-hidden bg-[#fcf8ef] text-[#302821] outline-none dark:bg-[#191a18] dark:text-[#faf3e6] sm:h-auto sm:max-h-[92dvh] sm:max-w-5xl sm:rounded-2xl sm:border sm:border-[#dfd7c8] sm:shadow-2xl dark:sm:border-[#463f37]'
      >
        <div className='flex shrink-0 items-center justify-between gap-3 border-b border-[#dfd7c8] bg-[#f7f1e3] px-4 py-2.5 dark:border-[#463f37] dark:bg-[#21221f] sm:px-5 sm:py-3'>
          <div className='flex min-w-0 items-center gap-2'>
            <span
              id='issue-modal-key'
              className='truncate font-mono text-xs font-bold tracking-wide text-[#145b43] dark:text-[#88dbb6] sm:text-sm'
            >
              {issueKey}
            </span>
          </div>
          <div className='flex shrink-0 items-center gap-1.5'>
            <Link
              href={fullHref}
              className='inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-xs font-semibold text-[#302821] transition hover:border-[#d38b30] focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
              title='Open full issue page'
            >
              <FiExternalLink className='size-3.5' aria-hidden='true' />
              <span className='hidden sm:inline'>Open full</span>
            </Link>
            <button
              type='button'
              onClick={requestClose}
              aria-label='Close issue popup'
              className='grid size-10 place-items-center rounded-lg text-[#635648] transition hover:bg-[#dfd7c8]/60 hover:text-[#302821] focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
            >
              <FiX className='size-5' aria-hidden='true' />
            </button>
          </div>
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5'>
          <IssueDetail
            key={issueKey}
            adminEmail={adminEmail}
            issueKey={issueKey}
            embedded
            returnTo={returnTo}
            onClose={onClose}
            onOpenIssue={onOpenIssue}
            onIssueChanged={onIssueChanged}
            requestCloseRef={requestCloseRef}
          />
        </div>
      </div>
    </div>
  );
};

export default IssueDetailModal;
