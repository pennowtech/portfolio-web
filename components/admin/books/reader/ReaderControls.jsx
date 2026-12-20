import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FiX, FiMinus, FiPlus, FiMoon, FiSun } from 'react-icons/fi';
import s from './Reader.module.css';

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

const defaults = { night: false, study: false, size: 112, spacing: 1.65, sans: false, margin: 22 };
const preferenceKey = 'sb_reader_style_v1';
export function useReadingStyle() {
  const [style, setStyle] = useState(defaults);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(preferenceKey));
      setStyle({ ...defaults, night: document.documentElement.classList.contains('dark'), ...saved });
    } catch {
      /* Storage can be disabled. */
    }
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

export function ReadingSettings({ style, change, mode, chooseMode, epub, onClose }) {
  const choice = (label, selected, action) => (
    <button aria-pressed={selected} onClick={action}>
      {label}
    </button>
  );
  return (
    <ReaderSheet title='Reading settings' onClose={onClose}>
      <div className={s.choices}>
        {choice(
          <>
            <FiSun />
            Paper
          </>,
          !style.night,
          () => change({ night: false })
        )}
        {choice(
          <>
            <FiMoon />
            Night
          </>,
          style.night,
          () => change({ night: true })
        )}
      </div>
      {epub && (
        <>
          <div className={s.choices}>
            {choice('Scroll', mode === 'scroll', () => chooseMode('scroll'))}
            {choice('Pages', mode === 'pages', () => chooseMode('pages'))}
          </div>
          <p aria-live='polite'>
            {mode === 'pages'
              ? 'Swipe or tap an edge to turn one page.'
              : 'Scroll within a chapter. The arrows change chapters.'}{' '}
            {style.study ? 'Tap a paragraph for study tools.' : 'Tap the centre to hide controls.'}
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
          <button className={s.option} onClick={() => change({ sans: !style.sans })}>
            Typeface <span>{style.sans ? 'Sans serif' : 'Serif'}</span>
          </button>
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
