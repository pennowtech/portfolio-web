import React, { useId, useState } from 'react';
import { FiAlertCircle, FiCheckCircle, FiEye, FiEyeOff, FiInfo } from 'react-icons/fi';

// Shared building blocks for the Settings dialog panels, all in the admin's
// warm palette: paper #fcf8ef / #f7f1e3, line #dfd7c8, ink #302821, muted
// #635648, green #145b43, and the amber #d38b30 focus ring.

export const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] focus-visible:outline-offset-2';

export const INPUT_CLASS = `w-full min-h-11 rounded-lg border border-[#dfd7c8] bg-white px-3 text-sm text-[#302821] transition placeholder:text-[#6b5d4f] hover:border-[#c9bba6] focus:border-[#145b43] disabled:cursor-not-allowed disabled:bg-[#f7f1e3] disabled:text-[#6b5d4f] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#b8aa98] dark:hover:border-[#5a5148] dark:focus:border-[#88dbb6] dark:disabled:bg-[#21221f] sm:min-h-10 ${FOCUS_RING} focus-visible:outline-offset-1`;

export const LABEL_CLASS = 'mb-1.5 block text-sm font-semibold text-[#302821] dark:text-[#faf3e6]';

export const HINT_CLASS = 'mt-1.5 text-xs leading-relaxed text-[#635648] dark:text-[#c9bbaa]';

export const SUBHEADING_CLASS = 'text-base font-semibold text-[#302821] dark:text-[#faf3e6]';

export const PRIMARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#145b43] px-4 text-sm font-semibold text-white transition hover:bg-[#104a36] disabled:cursor-not-allowed disabled:bg-[#ece5d6] disabled:text-[#6b5d4f] dark:bg-[#88dbb6] dark:text-[#191a18] dark:hover:bg-[#a5e6c8] dark:disabled:bg-[#2f302b] dark:disabled:text-[#b8aa98] sm:min-h-10 ${FOCUS_RING}`;

export const SECONDARY_BUTTON = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3.5 text-sm font-semibold text-[#302821] transition hover:border-[#c9bba6] hover:bg-[#f7f1e3] disabled:cursor-not-allowed disabled:text-[#6b5d4f] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] dark:disabled:text-[#b8aa98] sm:min-h-10 ${FOCUS_RING}`;

export const QUIET_BUTTON = `inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[#145b43] transition hover:bg-[#e8efe7] disabled:cursor-not-allowed disabled:text-[#6b5d4f] dark:text-[#88dbb6] dark:hover:bg-[#26332b] dark:disabled:text-[#b8aa98] sm:min-h-10 ${FOCUS_RING}`;

export const DANGER_QUIET_BUTTON = `inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[#a3361f] transition hover:bg-[#f8e6df] dark:text-[#f2a58e] dark:hover:bg-[#3a2620] sm:min-h-10 ${FOCUS_RING}`;

export const LINK_CLASS = `rounded-sm font-semibold text-[#145b43] underline decoration-[#145b43]/40 underline-offset-2 hover:decoration-[#145b43] dark:text-[#88dbb6] dark:decoration-[#88dbb6]/40 dark:hover:decoration-[#88dbb6] ${FOCUS_RING}`;

const TONES = {
  ok: {
    box: 'border-[#b9d8c6] bg-[#e8efe7] text-[#145b43] dark:border-[#2f5a45] dark:bg-[#26332b] dark:text-[#a5e6c8]',
    icon: FiCheckCircle
  },
  bad: {
    box: 'border-[#e8c3b6] bg-[#f8e6df] text-[#8a2e1a] dark:border-[#6a3a2c] dark:bg-[#3a2620] dark:text-[#f2b9a6]',
    icon: FiAlertCircle
  },
  info: {
    box: 'border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] dark:border-[#463f37] dark:bg-[#2f302b] dark:text-[#faf3e6]',
    icon: FiInfo
  }
};

// One status pattern for every "did it work" message: test results, CLI
// checks, GitHub sign-in. Errors are announced assertively, the rest politely.
export const StatusNote = ({ tone = 'info', children, action = null, className = '' }) => {
  const t = TONES[tone] || TONES.info;
  const Icon = t.icon;
  return (
    <div
      role={tone === 'bad' ? 'alert' : 'status'}
      className={`flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg border px-3 py-2.5 text-sm ${t.box} ${className}`}
    >
      <span className='flex min-w-0 flex-1 items-start gap-2'>
        <Icon className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
        <span className='min-w-0 break-words'>{children}</span>
      </span>
      {action}
    </div>
  );
};

// Label + control wired together with useId so screen readers name every field.
export const Field = ({ label, hint, children, className = '' }) => {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      {children({ id, describedBy: hintId })}
      {hint && (
        <div id={hintId} className={HINT_CLASS}>
          {hint}
        </div>
      )}
    </div>
  );
};

// A password field with a 44px show/hide toggle that says what it does.
export const SecretInput = ({ id, describedBy, value, onChange, onEnter, placeholder, icon: Icon }) => {
  const [shown, setShown] = useState(false);
  return (
    <div className='relative'>
      {Icon && (
        <Icon
          className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#635648] dark:text-[#c9bbaa]'
          aria-hidden='true'
        />
      )}
      <input
        id={id}
        aria-describedby={describedBy}
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        placeholder={placeholder}
        autoComplete='off'
        spellCheck={false}
        className={`${INPUT_CLASS} ${Icon ? 'pl-9' : ''} pr-12 font-mono`}
      />
      <button
        type='button'
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Hide key' : 'Show key'}
        aria-pressed={shown}
        className={`absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] sm:size-10 ${FOCUS_RING} focus-visible:outline-offset-[-3px]`}
      >
        {shown ? <FiEyeOff className='size-4' aria-hidden='true' /> : <FiEye className='size-4' aria-hidden='true' />}
      </button>
    </div>
  );
};
