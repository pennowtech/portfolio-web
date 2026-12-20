// Bottom-centre confirmation toast for the books area, matching the library page's toast.
// Errors use role="alert" so screen readers announce them at once; confirmations are polite.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FiAlertCircle, FiCheck, FiX } from 'react-icons/fi';

// Lets a page leave a message for the next page (e.g. "Removed …" after deleting and navigating away).
const FLASH_KEY = 'sb_books_flash';

export const leaveBookFlash = (message) => {
  try {
    sessionStorage.setItem(FLASH_KEY, JSON.stringify({ message, at: Date.now() }));
  } catch {
    // Private mode or storage full: the message is a nicety, not required.
  }
};

/** Reads and clears a message left by leaveBookFlash in the last 10 seconds. */
export const takeBookFlash = () => {
  try {
    const raw = sessionStorage.getItem(FLASH_KEY);
    sessionStorage.removeItem(FLASH_KEY);
    const flash = raw ? JSON.parse(raw) : null;
    return flash && Date.now() - flash.at < 10000 ? flash.message : '';
  } catch {
    return '';
  }
};

export const useBookToast = () => {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);
  const showToast = useCallback((message, { tone = 'success' } = {}) => {
    clearTimeout(timerRef.current);
    // A new object each time, so repeating the same message re-announces it.
    setToast({ message, tone, id: Date.now() });
    timerRef.current = setTimeout(() => setToast(null), tone === 'error' ? 7000 : 3500);
  }, []);
  const dismiss = useCallback(() => {
    clearTimeout(timerRef.current);
    setToast(null);
  }, []);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  return { toast, showToast, dismiss };
};

export const BookToastRegion = ({ toast, onDismiss }) => {
  const isError = toast?.tone === 'error';
  return (
    <>
      <div aria-live='polite' className='sr-only'>
        {toast && !isError ? toast.message : ''}
      </div>
      <div role='alert' className='sr-only'>
        {toast && isError ? toast.message : ''}
      </div>
      <div className='pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex justify-center px-4'>
        {toast && (
          <div
            key={toast.id}
            className={`pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl border px-4 py-2.5 font-sans text-sm shadow-[0_8px_24px_rgba(28,25,23,0.28)] motion-safe:animate-[toast-in_160ms_ease-out] ${
              isError
                ? 'border-rose-800 bg-rose-950 text-rose-50 dark:border-rose-300 dark:bg-rose-50 dark:text-rose-950'
                : 'border-stone-700 bg-stone-900 text-stone-100 dark:border-stone-600 dark:bg-stone-100 dark:text-stone-900'
            }`}
          >
            {isError ? (
              <FiAlertCircle className='size-4 shrink-0 text-rose-300 dark:text-rose-700' aria-hidden='true' />
            ) : (
              <FiCheck className='size-4 shrink-0 text-amber-300 dark:text-amber-700' aria-hidden='true' />
            )}
            <span className='min-w-0'>{toast.message}</span>
            <button
              type='button'
              onClick={onDismiss}
              aria-label='Dismiss'
              className='grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/10 dark:hover:bg-black/5'
            >
              <FiX className='size-3.5' />
            </button>
          </div>
        )}
      </div>
      <style jsx global>{`
        @keyframes toast-in {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
        }
      `}</style>
    </>
  );
};
