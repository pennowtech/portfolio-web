import React, { useEffect, useRef, useState } from 'react';
import { FiCheck, FiAlertTriangle, FiX } from 'react-icons/fi';
import { useChats } from './chatStore';

// A chat can keep running (or pause for approval) while the user is looking
// at a different chat, or a different book page entirely -- these toasts
// are how they find out without having to keep the history menu open, the
// same job the architecture doc's "toast when a background chat finishes or
// needs approval" does.
export const AiToasts = ({ openChatId, onOpenChat, scope = 'books' }) => {
  const chats = useChats(scope);
  const prevStatuses = useRef({});
  const timers = useRef(new Map());
  const nextIdRef = useRef(0);
  const [toasts, setToasts] = useState([]);

  const dismissToast = (id) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((cur) => cur.filter((t) => t.id !== id));
  };

  const scheduleAutoDismiss = (id) => {
    const existing = timers.current.get(id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      timers.current.delete(id);
      setToasts((cur) => cur.filter((t) => t.id !== id));
    }, 8000);
    timers.current.set(id, timer);
  };

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  useEffect(() => {
    const next = [];
    for (const chat of chats) {
      const prev = prevStatuses.current[chat.id];
      const isBackground = chat.id !== openChatId;
      if (isBackground && prev === 'running' && chat.status === 'idle') {
        nextIdRef.current += 1;
        next.push({ id: `${chat.id}-done-${nextIdRef.current}`, chatId: chat.id, kind: 'done', title: chat.title });
      }
      if (isBackground && prev !== 'needs-approval' && chat.status === 'needs-approval') {
        nextIdRef.current += 1;
        next.push({ id: `${chat.id}-ask-${nextIdRef.current}`, chatId: chat.id, kind: 'ask', title: chat.title });
      }
      prevStatuses.current[chat.id] = chat.status;
    }
    if (next.length) {
      setToasts((cur) => [...cur, ...next]);
      // Only auto-dismiss finished ("done") toasts; keep "needs-approval" until acted on or dismissed.
      next.filter((t) => t.kind === 'done').forEach((toast) => scheduleAutoDismiss(toast.id));
    }
  }, [chats, openChatId]);

  if (!toasts.length) return null;

  return (
    <div className='pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] flex flex-col gap-2 font-sans md:inset-x-auto md:bottom-4 md:right-[calc(var(--ai-w,min(440px,40vw))+1rem)] md:max-w-sm'>
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role='status'
          onMouseEnter={() => {
            const t = timers.current.get(toast.id);
            if (t) clearTimeout(t);
          }}
          onMouseLeave={() => {
            if (toast.kind === 'done') scheduleAutoDismiss(toast.id);
          }}
          className='pointer-events-auto flex items-center gap-2.5 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3.5 py-2.5 text-xs shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'
        >
          {toast.kind === 'ask' ? (
            <FiAlertTriangle aria-hidden='true' className='size-4 shrink-0 text-[#d38b30]' />
          ) : (
            <FiCheck aria-hidden='true' className='size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' />
          )}
          <span className='min-w-0 flex-1 text-[#302821] dark:text-[#faf3e6]'>
            <b className='font-semibold'>{toast.title}</b> {toast.kind === 'ask' ? 'needs your approval' : 'finished'}
          </span>
          <button
            type='button'
            onClick={() => {
              onOpenChat?.(toast.chatId);
              dismissToast(toast.id);
            }}
            className='min-h-9 shrink-0 rounded-lg bg-[#f7f1e3] px-2.5 py-1 font-semibold text-[#145b43] hover:bg-[#dfd7c8]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:bg-[#191a18] dark:text-[#88dbb6] dark:hover:bg-[#2f302b]'
          >
            Open
          </button>
          <button
            type='button'
            onClick={() => dismissToast(toast.id)}
            className='grid min-h-9 min-w-9 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] hover:text-[#302821] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
            aria-label='Dismiss notification'
          >
            <FiX aria-hidden='true' className='size-4' />
          </button>
        </div>
      ))}
    </div>
  );
};

export default AiToasts;
