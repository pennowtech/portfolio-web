// Custom collection picker matching StatusDropdown: avoids native OS/Android select dialogs.
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiChevronDown, FiFolder } from 'react-icons/fi';

const MENU_GAP = 6;

export default function CollectionDropdown({ value, collections = [], onChange, label = 'Book collection' }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      collections.findIndex((c) => c.id === value)
    )
  );
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);

  const selectedCollection = collections.find((c) => c.id === value) || null;

  const computePos = useCallback(() => {
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return null;
    const menuHeight = listRef.current?.offsetHeight || collections.length * 44 + 12;
    const below = window.innerHeight - r.bottom;
    const up = below < menuHeight + MENU_GAP + 8 && r.top > below;
    return {
      left: Math.min(r.left, Math.max(8, window.innerWidth - Math.max(r.width, 220) - 8)),
      width: Math.max(r.width, 220),
      top: up ? undefined : r.bottom + MENU_GAP,
      bottom: up ? window.innerHeight - r.top + MENU_GAP : undefined
    };
  }, [collections.length]);

  const place = useCallback(() => setPos(computePos()), [computePos]);

  const openMenu = () => {
    const idx = collections.findIndex((c) => c.id === value);
    setActive(Math.max(0, idx));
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
    if (id !== value) onChange?.(id);
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    listRef.current?.focus({ preventScroll: true });
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (buttonRef.current?.contains(event.target) || listRef.current?.contains(event.target)) return;
      closeMenu(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, uid]);

  const onButtonKeyDown = (event) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openMenu();
    }
  };

  const onListKeyDown = (event) => {
    const last = collections.length - 1;
    if (event.key === 'ArrowDown') setActive((i) => Math.min(last, i + 1));
    else if (event.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (event.key === 'Home') setActive(0);
    else if (event.key === 'End') setActive(last);
    else if (event.key === 'Enter' || event.key === ' ') {
      if (collections[active]) choose(collections[active].id);
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      closeMenu();
    } else if (event.key === 'Tab') {
      closeMenu(false);
      return;
    } else {
      return;
    }
    event.preventDefault();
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
        className={`inline-flex min-h-9 items-center justify-between gap-2 rounded-lg border bg-[#fcf8ef] px-2.5 text-left text-xs font-medium text-[#302821] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#191a18] dark:text-[#faf3e6] ${
          open
            ? 'border-[#d38b30] ring-2 ring-[#d38b30]/20'
            : 'border-amber-500/60 hover:border-[#145b43] dark:hover:border-[#88dbb6]'
        }`}
      >
        <span className='inline-flex min-w-0 items-center gap-1.5'>
          <FiFolder className='size-3.5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
          <span id={`${uid}-value`} className='truncate'>
            {selectedCollection?.label || 'Choose collection'}
          </span>
        </span>
        <FiChevronDown
          aria-hidden='true'
          className={`size-3.5 shrink-0 text-[#635648] transition-transform duration-150 dark:text-[#c9bbaa] ${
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
            className='z-[90] max-h-[min(18rem,60vh)] overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 font-sans shadow-xl outline-none dark:border-[#463f37] dark:bg-[#21221f]'
          >
            {collections.map((collection, i) => {
              const selected = collection.id === value;
              const isActive = i === active;
              return (
                <li
                  key={collection.id}
                  id={`${uid}-opt-${i}`}
                  role='option'
                  aria-selected={selected}
                  onPointerMove={() => i !== active && setActive(i)}
                  onClick={() => choose(collection.id)}
                  className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                    selected
                      ? 'bg-[#145b43]/12 font-semibold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                      : isActive
                        ? 'bg-[#f7f1e3] text-[#302821] dark:bg-[#2f302b] dark:text-[#faf3e6]'
                        : 'text-[#302821] dark:text-[#faf3e6]'
                  }`}
                >
                  <span className='inline-flex min-w-0 items-center gap-2'>
                    <FiFolder className='size-3.5 shrink-0 opacity-75' aria-hidden='true' />
                    <span className='truncate'>{collection.label}</span>
                  </span>
                  {selected && <FiCheck className='size-4 shrink-0' aria-hidden='true' />}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </>
  );
}
