import React from 'react';
import { useLanguage } from '../utils/LanguageContext';
import { MdLanguage } from 'react-icons/md';

const LanguageSwitcher = ({ className = '' }) => {
  const { locale, setLocale } = useLanguage();

  return (
    <div className={`flex items-center gap-1 font-Monda font-semibold text-sm ${className}`}>
      <MdLanguage aria-hidden='true' className='text-xl text-slate-600 dark:text-slate-300' />
      <button
        type='button'
        onClick={() => setLocale('en')}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 md:min-h-8 md:min-w-8 md:px-1.5 ${
          locale === 'en'
            ? 'bg-green-800 text-white dark:bg-green-700'
            : 'text-slate-700 hover:text-green-800 dark:text-slate-300 dark:hover:text-green-300'
        }`}
        aria-label='Switch to English'
        aria-pressed={locale === 'en'}
      >
        EN
      </button>
      <span className='text-slate-400 dark:text-slate-600'>|</span>
      <button
        type='button'
        onClick={() => setLocale('de')}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 md:min-h-8 md:min-w-8 md:px-1.5 ${
          locale === 'de'
            ? 'bg-green-800 text-white dark:bg-green-700'
            : 'text-slate-700 hover:text-green-800 dark:text-slate-300 dark:hover:text-green-300'
        }`}
        aria-label='Switch to German'
        aria-pressed={locale === 'de'}
      >
        DE
      </button>
    </div>
  );
};

export default LanguageSwitcher;
