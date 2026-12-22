import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiBookOpen, FiCheck, FiEdit3, FiX } from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { loadAiConfig, saveAiConfig } from '@utils/admin/aiConfigStore';
import { loadBookSettings, saveBookSettings } from '@utils/books/bookSettingsStore';
import AiProviderSettingsPanel from './settings/AiProviderSettingsPanel';
import WritingSettingsPanel from './settings/WritingSettingsPanel';
import GoogleBooksSettingsPanel from './settings/GoogleBooksSettingsPanel';
import { FOCUS_RING, PRIMARY_BUTTON } from './settings/settingsUi';
import useAutoSaved from './settings/useAutoSaved';

const TABS = [
  { id: 'ai', label: 'AI Provider', icon: LuSparkles, accent: 'green' },
  { id: 'writing', label: 'Writing', icon: FiEdit3, accent: 'green' },
  { id: 'books', label: 'Google Books', icon: FiBookOpen, accent: 'amber' }
];

const ACCENT_CLASSES = {
  green: {
    active:
      'border-[#145b43] bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]',
    icon: 'text-[#145b43] dark:text-[#88dbb6]'
  },
  amber: {
    active:
      'border-[#d38b30] bg-[#d38b30]/12 text-[#8d422b] dark:border-[#f2b799] dark:bg-[#f2b799]/15 dark:text-[#f2b799]',
    icon: 'text-[#8d422b] dark:text-[#f2b799]'
  }
};

const UNDO_MS = 10000;

const SettingsDialog = ({ onClose, initialTab }) => {
  const [activeTab, setActiveTab] = useState(TABS.some((t) => t.id === initialTab) ? initialTab : 'ai');
  const [undo, setUndo] = useState(null); // { label, before, restore? }
  const [manualSave, setManualSave] = useState(false);
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const bodyRef = useRef(null);

  const ai = useAutoSaved(loadAiConfig, saveAiConfig);
  const books = useAutoSaved(loadBookSettings, saveBookSettings);
  const savedOnce = ai.savedTick + books.savedTick > 0;

  const flushAll = useCallback(() => {
    ai.flush();
    books.flush();
  }, [ai, books]);

  const offerUndo = useCallback((label, before, restore) => setUndo({ label, before, restore, at: Date.now() }), []);

  useEffect(() => {
    if (!undo) return undefined;
    const t = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undo]);

  useEffect(() => {
    if (!manualSave) return undefined;
    const t = setTimeout(() => setManualSave(false), 2500);
    return () => clearTimeout(t);
  }, [manualSave]);

  const flushAllRef = useRef(flushAll);
  useEffect(() => {
    flushAllRef.current = flushAll;
  }, [flushAll]);

  // Focus, keyboard, background inert, and scroll lock while open.
  useEffect(() => {
    const prevFocus = document.activeElement;
    const appRoot = document.getElementById('__next');
    const prevOverflow = document.body.style.overflow;
    if (appRoot) appRoot.inert = true;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKey = (e) => {
      // Inner popovers (model list, add picker) handle their own Escape first.
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose?.();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        flushAllRef.current();
        setManualSave(true);
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = [
          ...dialogRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
          )
        ].filter((el) => el.getClientRects().length > 0 && el.tabIndex !== -1);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (appRoot) appRoot.inert = false;
      document.body.style.overflow = prevOverflow;
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
    };
  }, [onClose]);

  const selectTab = (id) => {
    setActiveTab(id);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  const runUndo = () => {
    if (!undo) return;
    ai.update(() => undo.before);
    undo.restore?.();
    setUndo(null);
  };

  return (
    <div
      className='fixed inset-0 z-50 flex items-end justify-center bg-[#191a18]/60 backdrop-blur-xs sm:items-center sm:p-4'
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={dialogRef}
        className='flex h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] sm:h-auto sm:max-h-[min(46rem,calc(100dvh-2rem))] sm:min-h-[min(30rem,calc(100dvh-2rem))] sm:rounded-2xl'
        role='dialog'
        aria-modal='true'
        aria-labelledby='settings-modal-title'
      >
        <div className='flex items-center justify-between border-b border-[#dfd7c8] px-4 py-2 dark:border-[#463f37] [@media(max-height:520px)]:py-0.5'>
          <h2
            id='settings-modal-title'
            className='text-xl font-normal leading-tight text-[#302821] dark:text-[#faf3e6]'
            style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            Settings
          </h2>
          <button
            ref={closeBtnRef}
            type='button'
            onClick={onClose}
            className={`grid min-h-11 min-w-11 place-items-center rounded-lg text-[#635648] transition hover:bg-[#f7f1e3] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
            aria-label='Close settings'
          >
            <FiX className='size-5' aria-hidden='true' />
          </button>
        </div>

        <div
          role='tablist'
          aria-label='Settings sections'
          className='flex items-center gap-1 overflow-x-auto border-b border-[#dfd7c8] px-3 pt-2 dark:border-[#463f37] sm:px-4'
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const accent = ACCENT_CLASSES[tab.accent];
            return (
              <button
                key={tab.id}
                id={`settings-tab-${tab.id}`}
                type='button'
                role='tab'
                aria-selected={isActive}
                aria-controls='settings-panel'
                tabIndex={isActive ? 0 : -1}
                onClick={() => selectTab(tab.id)}
                onKeyDown={(e) => {
                  const idx = TABS.findIndex((t) => t.id === tab.id);
                  let next = null;
                  if (e.key === 'ArrowRight') next = TABS[(idx + 1) % TABS.length];
                  else if (e.key === 'ArrowLeft') next = TABS[(idx - 1 + TABS.length) % TABS.length];
                  else if (e.key === 'Home') next = TABS[0];
                  else if (e.key === 'End') next = TABS[TABS.length - 1];
                  if (!next) return;
                  e.preventDefault();
                  selectTab(next.id);
                  document.getElementById(`settings-tab-${next.id}`)?.focus();
                }}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-lg border border-b-0 px-3 text-sm font-semibold transition ${FOCUS_RING} ${
                  isActive
                    ? accent.active
                    : 'border-transparent text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6]'
                }`}
              >
                <Icon className={`size-4 ${isActive ? accent.icon : ''}`} aria-hidden='true' />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          ref={bodyRef}
          id='settings-panel'
          role='tabpanel'
          aria-labelledby={`settings-tab-${activeTab}`}
          className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5'
        >
          {activeTab === 'ai' && (
            <AiProviderSettingsPanel config={ai.value} update={ai.update} onUndoable={offerUndo} />
          )}
          {activeTab === 'writing' && <WritingSettingsPanel config={ai.value} update={ai.update} />}
          {activeTab === 'books' && <GoogleBooksSettingsPanel settings={books.value} update={books.update} />}
        </div>

        {undo && (
          <div
            role='status'
            className='mx-3 mb-2 flex items-center justify-between gap-3 rounded-xl border border-[#463f37] bg-[#21221f] py-1 pl-4 pr-1 text-sm text-[#faf3e6] shadow-lg dark:border-[#dfd7c8] dark:bg-[#fcf8ef] dark:text-[#302821] sm:mx-5'
          >
            <span className='min-w-0'>{undo.label}.</span>
            <span className='flex shrink-0 items-center'>
              <button
                type='button'
                onClick={runUndo}
                className={`min-h-11 rounded-lg px-3 font-semibold text-[#88dbb6] hover:bg-[#2f302b] dark:text-[#145b43] dark:hover:bg-[#f7f1e3] ${FOCUS_RING}`}
              >
                Undo
              </button>
              <button
                type='button'
                onClick={() => setUndo(null)}
                aria-label='Dismiss'
                className={`grid size-11 place-items-center rounded-lg text-[#c9bbaa] hover:bg-[#2f302b] dark:text-[#635648] dark:hover:bg-[#f7f1e3] ${FOCUS_RING}`}
              >
                <FiX className='size-4' aria-hidden='true' />
              </button>
            </span>
          </div>
        )}

        <div className='flex items-center justify-between gap-3 border-t border-[#dfd7c8] bg-[#f7f1e3]/60 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] dark:border-[#463f37] dark:bg-[#191a18]/40 sm:px-5'>
          <p role='status' className='flex min-w-0 items-center gap-1.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
            {savedOnce || manualSave ? (
              <>
                <FiCheck className='size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                <span>Saved in this browser</span>
              </>
            ) : (
              <span>Changes save automatically, in this browser only.</span>
            )}
          </p>
          <button type='button' onClick={onClose} className={PRIMARY_BUTTON}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export const SettingsModal = ({ isOpen, onClose, initialTab = 'ai' }) => {
  if (!isOpen || typeof document === 'undefined') return null;
  return createPortal(<SettingsDialog onClose={onClose} initialTab={initialTab} />, document.body);
};

export default SettingsModal;
