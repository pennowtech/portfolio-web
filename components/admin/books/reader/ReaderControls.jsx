import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { FiX, FiMinus, FiPlus, FiMoon, FiSun, FiCoffee, FiFeather, FiChevronDown, FiCheck } from 'react-icons/fi';
import s from './Reader.module.css';

// One palette + type stack per theme. The mobile chrome reads these through the `data-theme`
// CSS variables below; EpubReader's styleFrame() reads the same values for the book's own text,
// so the two never drift apart the way separately-hardcoded colors would.
export const READER_THEMES = {
  paper: {
    label: 'Paper',
    icon: FiSun,
    bg: '#fcf7ed',
    ink: '#30271f',
    accent: '#8b3a23',
    selection: '#e8bc69',
    selectionInk: '#252014',
    serif: "Georgia,'Iowan Old Style',serif",
    sans: 'system-ui,sans-serif',
    colorScheme: 'light'
  },
  night: {
    label: 'Night',
    icon: FiMoon,
    bg: '#18262d',
    ink: '#f4ecda',
    accent: '#f4c888',
    selection: '#e8bc69',
    selectionInk: '#252014',
    serif: "Georgia,'Iowan Old Style',serif",
    sans: 'system-ui,sans-serif',
    colorScheme: 'dark'
  },
  sepia: {
    label: 'Sepia',
    icon: FiCoffee,
    bg: '#f1e3c6',
    ink: '#3b2a18',
    accent: '#92400e',
    selection: '#d8a34d',
    selectionInk: '#2a1d0f',
    serif: "'Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif",
    sans: "'Trebuchet MS',system-ui,sans-serif",
    colorScheme: 'light'
  },
  forest: {
    label: 'Forest',
    icon: FiFeather,
    bg: '#0e1613',
    ink: '#d3ead9',
    accent: '#5fd99a',
    selection: '#3f8f66',
    selectionInk: '#eafff2',
    serif: "Charter,'Iowan Old Style',Georgia,serif",
    sans: "'Avenir Next',-apple-system,system-ui,sans-serif",
    colorScheme: 'dark'
  }
};
export const READER_THEME_IDS = Object.keys(READER_THEMES);

// 'serif' and 'sans' resolve through the active theme's own stacks (so they
// keep matching each theme's character); the handwriting faces are the same
// everywhere, loaded once in styles/globals.css.
export const READER_TYPEFACES = {
  serif: { label: 'Serif', preview: null },
  sans: { label: 'Sans serif', preview: null },
  caveat: { label: 'Caveat', preview: "'Caveat',cursive" },
  patrick: { label: 'Patrick Hand', preview: "'Patrick Hand',cursive" },
  shadows: { label: 'Shadows Into Light', preview: "'Shadows Into Light',cursive" }
};
export const READER_TYPEFACE_IDS = Object.keys(READER_TYPEFACES);
export const readerFontFamily = (theme, typeface) =>
  READER_TYPEFACES[typeface]?.preview || (typeface === 'sans' ? theme.sans : theme.serif);

const query = '(max-width: 1023px)';
const subscribe = (notify) => {
  const match = window.matchMedia(query);
  match.addEventListener('change', notify);
  return () => match.removeEventListener('change', notify);
};
export const useCompactReader = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => null
  );

const defaults = {
  theme: 'paper',
  brightness: 100,
  study: false,
  size: 112,
  spacing: 1.65,
  typeface: 'serif',
  margin: 22
};
const preferenceKey = 'sb_reader_style_v1';
export function useReadingStyle() {
  const [style, setStyle] = useState(defaults);
  useEffect(() => {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(preferenceKey)) || {};
    } catch {
      /* Storage can be disabled. */
    }
    // Older saves only had a `night` boolean; fold it into a theme id once, then ignore it.
    const theme = READER_THEME_IDS.includes(saved.theme)
      ? saved.theme
      : typeof saved.night === 'boolean'
        ? saved.night
          ? 'night'
          : 'paper'
        : document.documentElement.classList.contains('dark')
          ? 'night'
          : 'paper';
    const brightness = Number.isFinite(saved.brightness)
      ? Math.min(100, Math.max(20, saved.brightness))
      : defaults.brightness;
    // Older saves had a `sans` boolean instead of `typeface`.
    const typeface = READER_TYPEFACE_IDS.includes(saved.typeface)
      ? saved.typeface
      : saved.sans
        ? 'sans'
        : defaults.typeface;
    setStyle({ ...defaults, ...saved, theme, brightness, typeface });
  }, []);
  const change = (patch) => {
    const next = { ...style, ...patch };
    setStyle(next);
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next));
    } catch {
      /* Session only. */
    }
  };
  return [style, change];
}

export function ReaderSheet({ title, children, onClose, full = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={full ? s.full : s.sheet}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && e.clientY < ref.current.getBoundingClientRect().top) onClose();
      }}
    >
      {!full && (
        <div className={s.row}>
          <h2>{title}</h2>
          <button aria-label='Close' onClick={onClose}>
            <FiX />
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}

// Replaces the old 5-button typeface grid with our usual accessible
// dropdown (button + listbox, arrow/Home/End/letter keys, click-outside):
// it scales to more typefaces without the sheet getting wider, and each
// option still previews live in its own font. No portal -- this lives
// inside the <dialog>'s own top-layer subtree, where a body-portaled menu
// would render but stay inert while the dialog is modal.
function TypefaceDropdown({ style, change }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => Math.max(0, READER_TYPEFACE_IDS.indexOf(style.typeface)));
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const theme = READER_THEMES[style.theme] || READER_THEMES.paper;
  const current = READER_TYPEFACES[style.typeface] || READER_TYPEFACES.serif;

  const openMenu = () => {
    setActive(Math.max(0, READER_TYPEFACE_IDS.indexOf(style.typeface)));
    setOpen(true);
  };
  const closeMenu = (refocus = true) => {
    setOpen(false);
    if (refocus) rootRef.current?.querySelector('button')?.focus();
  };
  const choose = (id) => {
    closeMenu();
    if (id !== style.typeface) change({ typeface: id });
  };

  useEffect(() => {
    if (!open) return undefined;
    listRef.current?.focus({ preventScroll: true });
    const onDown = (e) => {
      if (rootRef.current?.contains(e.target)) return;
      closeMenu(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const onListKeyDown = (e) => {
    const last = READER_TYPEFACE_IDS.length - 1;
    if (e.key === 'ArrowDown') setActive((i) => Math.min(last, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Enter' || e.key === ' ') choose(READER_TYPEFACE_IDS[active]);
    else if (e.key === 'Escape') {
      e.stopPropagation();
      closeMenu();
    } else if (e.key === 'Tab') {
      closeMenu(false);
      return;
    } else if (/^[a-z]$/i.test(e.key)) {
      const start = active + 1;
      const order = [...READER_TYPEFACE_IDS.slice(start), ...READER_TYPEFACE_IDS.slice(0, start)];
      const hit = order.find((id) => READER_TYPEFACES[id].label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (hit) setActive(READER_TYPEFACE_IDS.indexOf(hit));
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={rootRef} className={s.typefaceField}>
      <span id={`${uid}-label`} className={s.label}>
        Typeface
      </span>
      <button
        type='button'
        className={s.option}
        aria-haspopup='listbox'
        aria-expanded={open}
        aria-labelledby={`${uid}-label ${uid}-value`}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault();
            openMenu();
          }
        }}
      >
        <span id={`${uid}-value`} style={{ fontFamily: readerFontFamily(theme, style.typeface) }}>
          {current.label}
        </span>
        <FiChevronDown className={s.chevron} data-open={open} aria-hidden='true' />
      </button>
      {open && (
        <ul
          ref={listRef}
          role='listbox'
          tabIndex={-1}
          aria-labelledby={`${uid}-label`}
          aria-activedescendant={`${uid}-opt-${active}`}
          onKeyDown={onListKeyDown}
          className={s.typefaceMenu}
        >
          {READER_TYPEFACE_IDS.map((id, i) => {
            const typeface = READER_TYPEFACES[id];
            const selected = id === style.typeface;
            return (
              <li
                key={id}
                id={`${uid}-opt-${i}`}
                role='option'
                aria-selected={selected}
                data-active={i === active}
                onPointerMove={() => i !== active && setActive(i)}
                onClick={() => choose(id)}
                style={{ fontFamily: readerFontFamily(theme, id) }}
              >
                {typeface.label}
                {selected && <FiCheck aria-hidden='true' />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ReadingSettings({ style, change, mode, chooseMode, epub, onClose }) {
  const choice = (label, selected, action, key) => (
    <button key={key} aria-pressed={selected} onClick={action}>
      {label}
    </button>
  );
  return (
    <ReaderSheet title='Reading settings' onClose={onClose}>
      <div className={s.themes}>
        {READER_THEME_IDS.map((id) => {
          const theme = READER_THEMES[id];
          const Icon = theme.icon;
          return choice(
            <>
              <Icon />
              {theme.label}
            </>,
            style.theme === id,
            () => change({ theme: id }),
            id
          );
        })}
      </div>
      <div className={s.brightness}>
        <label htmlFor='book-brightness'>Brightness</label>
        <output htmlFor='book-brightness'>{style.brightness}%</output>
        <button
          type='button'
          disabled={style.brightness === 100}
          aria-label='Reset brightness'
          onClick={() => change({ brightness: 100 })}
        >
          Reset
        </button>
        <input
          id='book-brightness'
          type='range'
          min='20'
          max='100'
          step='1'
          value={style.brightness}
          aria-valuetext={style.brightness + '%'}
          onChange={(event) => change({ brightness: event.target.valueAsNumber })}
        />
      </div>
      {epub && (
        <>
          <div className={s.choices}>
            {choice('Scroll', mode === 'scroll', () => chooseMode('scroll'))}
            {choice('Pages', mode === 'pages', () => chooseMode('pages'))}
          </div>
          <p aria-live='polite'>
            {mode === 'pages'
              ? style.study
                ? 'Swipe to turn a page.'
                : 'Swipe or tap an edge to turn one page.'
              : 'Scroll within a chapter. The arrows change chapters.'}{' '}
            {style.study
              ? 'Tap once for a sentence or twice for a paragraph. Use the expand button in the Study bar to hide controls.'
              : 'Tap the centre to hide controls.'}
          </p>
          <div className={s.row}>
            <span>Text size</span>
            <button
              aria-label='Smaller text'
              disabled={style.size <= 80}
              onClick={() => change({ size: style.size - 8 })}
            >
              <FiMinus />
            </button>
            <output>{style.size}%</output>
            <button
              aria-label='Larger text'
              disabled={style.size >= 184}
              onClick={() => change({ size: style.size + 8 })}
            >
              <FiPlus />
            </button>
          </div>
          <TypefaceDropdown style={style} change={change} />
          <button className={s.option} onClick={() => change({ spacing: style.spacing === 1.65 ? 1.95 : 1.65 })}>
            Line spacing <span>{style.spacing === 1.65 ? 'Standard' : 'Relaxed'}</span>
          </button>
          <button className={s.option} onClick={() => change({ margin: style.margin === 22 ? 12 : 22 })}>
            Margins <span>{style.margin === 22 ? 'Standard' : 'Narrow'}</span>
          </button>
        </>
      )}
      <button className={s.option} aria-pressed={style.study} onClick={() => change({ study: !style.study })}>
        Study mode <span>{style.study ? 'On' : 'Off'}</span>
      </button>
      {(!epub || style.study) && (
        <p>
          {style.study
            ? 'Select a word for Meaning or a passage for Translate. Choose the language in the study bar.'
            : 'Use Fit to reset the zoom.'}
        </p>
      )}
    </ReaderSheet>
  );
}
