// Reading-status picker for a book record: a button showing the current state and a listbox of all
// six states, each with its icon and a one-line meaning. Keyboard: arrows, Home/End, first letter,
// Enter/Space to choose, Escape to close. The menu is portalled so modal overflow can't clip it.
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FiBook,
  FiBookmark,
  FiClock,
  FiBookOpen,
  FiCheckCircle,
  FiArchive,
  FiChevronDown,
  FiCheck
} from 'react-icons/fi';

export const STATUS_STYLES = {
  wishlist: { icon: FiBookmark, tone: 'text-stone-600 dark:text-stone-300' },
  shelved: { icon: FiBook, tone: 'text-stone-600 dark:text-stone-300' },
  queued: { icon: FiClock, tone: 'text-stone-700 dark:text-stone-200' },
  reading: { icon: FiBookOpen, tone: 'text-amber-700 dark:text-amber-300' },
  completed: { icon: FiCheckCircle, tone: 'text-emerald-700 dark:text-emerald-400' },
  reference: { icon: FiArchive, tone: 'text-slate-600 dark:text-slate-300' }
};

const MENU_GAP = 6;

export default function StatusDropdown({ value, options, labels, help = {}, onChange, label = 'Reading status' }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => Math.max(0, options.indexOf(value)));
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const current = STATUS_STYLES[value] || STATUS_STYLES.shelved;
  const CurrentIcon = current.icon;

  const computePos = useCallback(() => {
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return null;
    const menuHeight = listRef.current?.offsetHeight || options.length * 56 + 12;
    const below = window.innerHeight - r.bottom;
    const up = below < menuHeight + MENU_GAP + 8 && r.top > below;
    return {
      left: r.left,
      width: Math.max(r.width, 260),
      top: up ? undefined : r.bottom + MENU_GAP,
      bottom: up ? window.innerHeight - r.top + MENU_GAP : undefined
    };
  }, [options.length]);
  const place = useCallback(() => setPos(computePos()), [computePos]);

  const openMenu = (index = options.indexOf(value)) => {
    setActive(Math.max(0, index));
    setPos(computePos());
    setOpen(true);
  };
  const closeMenu = (refocus = true) => {
    setOpen(false);
    setPos(null);
    if (refocus) buttonRef.current?.focus();
  };
  const choose = (id) => {
    closeMenu();
    if (id !== value) onChange(id);
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    listRef.current?.focus({ preventScroll: true });
    place(); // re-measure with the menu's real height
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  // Close on a press outside the button and the menu.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (buttonRef.current?.contains(e.target) || listRef.current?.contains(e.target)) return;
      closeMenu(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, uid]);

  const onButtonKeyDown = (e) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openMenu();
    }
  };

  const onListKeyDown = (e) => {
    const last = options.length - 1;
    if (e.key === 'ArrowDown') setActive((i) => Math.min(last, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Enter' || e.key === ' ') choose(options[active]);
    else if (e.key === 'Escape') {
      e.stopPropagation();
      closeMenu();
    } else if (e.key === 'Tab') {
      closeMenu(false);
      return;
    } else if (/^[a-z]$/i.test(e.key)) {
      const start = active + 1;
      const order = [...options.slice(start), ...options.slice(0, start)];
      const hit = order.find((id) => labels[id].toLowerCase().startsWith(e.key.toLowerCase()));
      if (hit) setActive(options.indexOf(hit));
    } else return;
    e.preventDefault();
  };

  return (
    <>
      <span id={`${uid}-label`} className='sr-only'>
        {label}
      </span>
      <button
        ref={buttonRef}
        type='button'
        aria-haspopup='listbox'
        aria-expanded={open}
        aria-labelledby={`${uid}-label ${uid}-value`}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onButtonKeyDown}
        className={`group flex min-h-11 w-full items-center gap-2.5 rounded-lg border bg-[#fcf8ef] px-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#191a18] ${
          open
            ? 'border-amber-500 ring-2 ring-amber-500/20'
            : 'border-stone-300 hover:border-stone-400 dark:border-neutral-700 dark:hover:border-neutral-500'
        }`}
      >
        <CurrentIcon aria-hidden='true' className={`size-4 shrink-0 ${current.tone}`} />
        <span className='min-w-0 flex-1'>
          <span id={`${uid}-value`} className='block font-medium text-stone-900 dark:text-neutral-100'>
            {labels[value] || value}
          </span>
        </span>
        <FiChevronDown
          aria-hidden='true'
          className={`size-4 shrink-0 text-stone-500 transition-transform duration-200 motion-reduce:transition-none dark:text-neutral-400 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <ul
            ref={listRef}
            role='listbox'
            tabIndex={-1}
            aria-labelledby={`${uid}-label`}
            aria-activedescendant={`${uid}-opt-${active}`}
            onKeyDown={onListKeyDown}
            style={{
              position: 'fixed',
              left: pos?.left ?? 0,
              top: pos?.top,
              bottom: pos?.bottom,
              width: pos?.width
            }}
            className='z-[90] font-sans max-h-[min(22rem,70vh)] overflow-y-auto rounded-xl border border-stone-200 bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(28,25,23,0.35)] outline-none animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none dark:border-neutral-700 dark:bg-neutral-900'
          >
            {options.map((id, i) => {
              const style = STATUS_STYLES[id] || STATUS_STYLES.queued;
              const Icon = style.icon;
              const selected = id === value;
              const isActive = i === active;
              return (
                <li
                  key={id}
                  id={`${uid}-opt-${i}`}
                  role='option'
                  aria-selected={selected}
                  onPointerMove={() => i !== active && setActive(i)}
                  onClick={() => choose(id)}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg px-2.5 py-2 ${
                    isActive ? 'bg-amber-50 dark:bg-amber-500/10' : ''
                  }`}
                >
                  <span
                    className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-md ${
                      selected ? 'bg-amber-100 dark:bg-amber-500/20' : 'bg-stone-100 dark:bg-neutral-800'
                    }`}
                  >
                    <Icon aria-hidden='true' className={`size-4 ${style.tone}`} />
                  </span>
                  <span className='min-w-0 flex-1'>
                    <span
                      className={`block text-sm ${
                        selected
                          ? 'font-semibold text-stone-950 dark:text-white'
                          : 'font-medium text-stone-800 dark:text-neutral-200'
                      }`}
                    >
                      {labels[id]}
                    </span>
                    {help[id] && (
                      <span className='block text-xs leading-snug text-stone-600 dark:text-neutral-400'>
                        {help[id]}
                      </span>
                    )}
                  </span>
                  {selected && (
                    <FiCheck aria-hidden='true' className='mt-1.5 size-4 shrink-0 text-amber-700 dark:text-amber-400' />
                  )}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </>
  );
}
