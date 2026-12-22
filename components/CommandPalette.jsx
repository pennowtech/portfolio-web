import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { useLanguage } from '../utils/LanguageContext';
import { FaSearch, FaHome, FaUser, FaEnvelope, FaLanguage, FaFileAlt } from 'react-icons/fa';

// The article index is fetched once, on first open, from /api/search-index
// (every published article: title, slug, category, tags).
let indexPromise = null;
const loadIndex = () => {
  if (!indexPromise) {
    indexPromise = fetch('/api/search-index')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data) => data.articles ?? [])
      .catch((error) => {
        indexPromise = null;
        throw error;
      });
  }
  return indexPromise;
};

const RECENT_COUNT = 5;

const matches = (article, words) => {
  const haystack = [article.title, article.category, ...(article.tags ?? [])].join(' ').toLowerCase();
  return words.every((word) => haystack.includes(word));
};

const CommandPalette = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [articles, setArticles] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const router = useRouter();
  const { locale, setLocale } = useLanguage();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isOpen || articles) return;
    setLoadError(false);
    loadIndex()
      .then(setArticles)
      .catch(() => setLoadError(true));
  }, [isOpen, articles]);

  useEffect(() => {
    if (!isOpen) setSearch('');
  }, [isOpen]);

  const close = () => setIsOpen(false);

  const groups = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const pages = [
      { title: 'All articles', icon: FaFileAlt, run: () => router.push('/page') },
      { title: 'About me', icon: FaUser, run: () => router.push('/about-me') },
      { title: 'Contact', icon: FaEnvelope, run: () => router.push('/contact') },
      { title: 'Home', icon: FaHome, run: () => router.push('/') }
    ];
    // Only the language you're not already reading in.
    const other =
      locale === 'de' ? { code: 'en', title: 'Read in English' } : { code: 'de', title: 'Auf Deutsch lesen' };
    const settings = [{ title: other.title, icon: FaLanguage, run: () => setLocale(other.code) }];

    const articleItems = (articles ?? [])
      .filter((article) => (words.length ? matches(article, words) : true))
      .slice(0, words.length ? 20 : RECENT_COUNT)
      .map((article) => ({
        title: article.title,
        hint: article.category,
        icon: FaFileAlt,
        run: () => router.push(`/blog/${article.slug}`)
      }));
    const pick = (items) => (words.length ? items.filter((item) => matches({ title: item.title }, words)) : items);

    return [
      { label: words.length ? 'Articles' : 'Recent articles', items: articleItems },
      { label: 'Pages', items: pick(pages).slice(0, words.length ? 4 : 3) },
      { label: 'Language', items: pick(settings) }
    ].filter((group) => group.items.length);
  }, [articles, search, locale, router, setLocale]);

  if (!isOpen) return null;

  const loading = !articles && !loadError;
  const empty = groups.length === 0;

  return (
    <div
      className='fixed inset-0 z-[80] flex items-start justify-center bg-slate-950/50 p-4 pt-16 backdrop-blur-[2px] sm:pt-20'
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-label='Search articles and pages'
        className='w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-graphite-700 dark:bg-graphite-900 dark:text-slate-100'
      >
        <div className='flex items-center gap-2 border-b border-slate-200 p-3 dark:border-graphite-700'>
          <div className='flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-slate-300 bg-slate-50 px-3.5 transition focus-within:border-green-700 focus-within:ring-2 focus-within:ring-green-700/20 dark:border-graphite-600 dark:bg-graphite-950 dark:focus-within:border-green-400'>
            <FaSearch aria-hidden='true' className='size-3.5 shrink-0 text-slate-500 dark:text-slate-400' />
            <input
              type='search'
              autoFocus
              aria-label='Search articles and pages'
              placeholder='Search articles'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className='min-h-11 w-full min-w-0 !border-0 bg-transparent font-Monda text-base text-slate-900 placeholder-slate-500 !shadow-none !outline-none !ring-0 dark:text-slate-100 dark:placeholder-slate-400'
            />
            <kbd className='hidden shrink-0 rounded border border-slate-300 px-1.5 py-0.5 font-Monda text-[11px] font-bold text-slate-500 sm:inline dark:border-graphite-600 dark:text-slate-400'>
              Esc
            </kbd>
          </div>
          <button
            type='button'
            onClick={close}
            className='inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 font-Monda text-sm font-semibold text-green-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:text-green-300 dark:hover:bg-graphite-800 sm:hidden'
          >
            Cancel
          </button>
        </div>

        <div className='max-h-[60vh] overflow-y-auto p-2'>
          {loading && <p className='m-0 px-3 py-2 text-sm text-slate-500 dark:text-slate-400'>Loading articles…</p>}
          {loadError && (
            <p className='m-0 px-3 py-2 text-sm text-slate-600 dark:text-slate-300'>
              Articles couldn&apos;t be loaded.{' '}
              <button
                type='button'
                onClick={() => setArticles(null)}
                className='font-semibold text-green-800 underline underline-offset-4 dark:text-green-300'
              >
                Try again
              </button>
            </p>
          )}
          {groups.map((group) => (
            <section key={group.label} aria-label={group.label} className='mb-1'>
              <h2 className='m-0 px-3 pb-1 pt-2 font-Monda text-xs font-semibold text-slate-500 dark:text-slate-400'>
                {group.label}
              </h2>
              <ul className='m-0 list-none space-y-0.5 p-0'>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={`${group.label}-${item.title}`}>
                      <button
                        type='button'
                        onClick={() => {
                          item.run();
                          close();
                        }}
                        className='flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:hover:bg-graphite-800 dark:focus-visible:bg-graphite-800'
                      >
                        <span className='flex min-w-0 items-center gap-3'>
                          <Icon aria-hidden='true' className='size-3.5 shrink-0 text-green-700 dark:text-green-400' />
                          <span className='line-clamp-2 text-sm font-medium'>{item.title}</span>
                        </span>
                        {item.hint && (
                          <span className='shrink-0 font-Monda text-[11px] text-slate-500 dark:text-slate-400'>
                            {item.hint}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {!loading && empty && (
            <div className='px-3 py-6 text-center'>
              <p className='m-0 text-sm text-slate-600 dark:text-slate-300'>No articles match “{search.trim()}”.</p>
              <button
                type='button'
                onClick={() => {
                  router.push('/page');
                  close();
                }}
                className='mt-3 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 font-Monda text-sm font-semibold text-green-800 hover:border-green-700 dark:border-graphite-600 dark:text-green-300'
              >
                Browse all articles
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
