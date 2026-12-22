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
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const next = [];
    for (const chat of chats) {
      const prev = prevStatuses.current[chat.id];
      const isBackground = chat.id !== openChatId;
      if (isBackground && prev === 'running' && chat.status === 'idle') {
        next.push({ id: `${chat.id}-done-${Date.now()}`, chatId: chat.id, kind: 'done', title: chat.title });
      }
      if (isBackground && prev !== 'needs-approval' && chat.status === 'needs-approval') {
        next.push({ id: `${chat.id}-ask-${Date.now()}`, chatId: chat.id, kind: 'ask', title: chat.title });
      }
      prevStatuses.current[chat.id] = chat.status;
    }
    if (next.length) {
      setToasts((cur) => [...cur, ...next]);
      next.forEach((toast) => {
        setTimeout(() => setToasts((cur) => cur.filter((t) => t.id !== toast.id)), 8000);
      });
    }
  }, [chats, openChatId]);

  if (!toasts.length) return null;

  return (
    <div className='pointer-events-none fixed bottom-4 right-[calc(var(--ai-w,min(440px,40vw))+1rem)] z-[60] flex flex-col gap-2 font-sans'>
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role='status'
          className='pointer-events-auto flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900'
        >
          {toast.kind === 'ask' ? (
            <FiAlertTriangle className='size-4 shrink-0 text-amber-500' />
          ) : (
            <FiCheck className='size-4 shrink-0 text-emerald-500' />
          )}
          <span className='text-slate-700 dark:text-slate-200'>
            <b className='font-semibold'>{toast.title}</b> {toast.kind === 'ask' ? 'needs your approval' : 'finished'}
          </span>
          <button
            type='button'
            onClick={() => {
              onOpenChat?.(toast.chatId);
              setToasts((cur) => cur.filter((t) => t.id !== toast.id));
            }}
            className='ml-1 rounded-lg bg-slate-100 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
          >
            Open
          </button>
          <button
            type='button'
            onClick={() => setToasts((cur) => cur.filter((t) => t.id !== toast.id))}
            className='text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            aria-label='Dismiss'
          >
            <FiX className='size-3.5' />
          </button>
        </div>
      ))}
    </div>
  );
};

export default AiToasts;
