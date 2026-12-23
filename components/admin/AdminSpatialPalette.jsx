// Admin search (Ctrl/⌘ K): one list of real articles, issues and books plus the three areas and
// "create" actions. Owns its own open state so any admin page can mount it; open it from elsewhere
// with openAdminSearch() from @utils/admin/adminSearchData.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import {
  FiSearch,
  FiEdit3,
  FiTrello,
  FiBookOpen,
  FiPlus,
  FiClock,
  FiX,
  FiCornerDownLeft,
  FiRefreshCw,
  FiArrowRight,
  FiGrid,
  FiList
} from 'react-icons/fi';
import {
  OPEN_SEARCH_EVENT,
  SOURCE_KEYS,
  getSearchSnapshot,
  isMacPlatform,
  loadAllSources,
  loadSource,
  parseQuery,
  readRecents,
  rememberRecent,
  scoreItem,
  sourceLabel,
  subscribeSearchData
} from '@utils/admin/adminSearchData';

const KIND_ICON = { article: FiEdit3, issue: FiTrello, book: FiBookOpen };
const SOURCE_KIND = { articles: 'article', issues: 'issue', books: 'book' };
const SOURCE_PREFIX = { articles: 'a', issues: 'i', books: 'b' };
const DEFAULT_QUICK_ADD = ['issue', 'book'];
const PER_GROUP = 5;
const PER_SCOPED_GROUP = 30;

export const AREAS = [
  { key: '1', title: 'Articles', href: '/admin/articles', keywords: 'articles drafts posts writing blog' },
  { key: '2', title: 'Issues', href: '/admin/issues', keywords: 'issues tickets sprint backlog board' },
  { key: '3', title: 'Library', href: '/admin/books', keywords: 'library books shelves reading' }
];

const startsWords = (hay, query) => {
  const words = hay.toLowerCase().split(/[^a-z0-9]+/);
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((q) => words.some((w) => w.startsWith(q)));
};

const isEditable = (el) =>
  !!el &&
  (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest?.('[contenteditable="true"]'));

const Kbd = ({ children }) => (
  <kbd className='inline-flex min-w-5 items-center justify-center rounded border border-slate-300 bg-white px-1 font-sans text-[11px] font-medium leading-4 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'>
    {children}
  </kbd>
);

export const AdminSpatialPalette = ({ onOpenQuickAdd, quickAddKinds = DEFAULT_QUICK_ADD }) => {
  const router = useRouter();
  // Search results for the area you are in come first; other areas' load errors drop to one footer line.
  const currentSource = router.pathname.startsWith('/admin/issues')
    ? 'issues'
    : router.pathname.startsWith('/admin/books')
      ? 'books'
      : router.pathname.startsWith('/admin/articles')
        ? 'articles'
        : null;
  const [isOpen, setIsOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recents, setRecents] = useState([]);
  const [isMac, setIsMac] = useState(false);
  const [bookLayout, setBookLayout] = useState('list');
  const [brokenCovers, setBrokenCovers] = useState(() => new Set());
  const data = useSyncExternalStore(subscribeSearchData, getSearchSnapshot, getSearchSnapshot);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const listRef = useRef(null);
  const returnFocusRef = useRef(null);
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = (i) => `${uid}-opt-${i}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sb_admin_search_books_layout');
      if (saved === 'grid' || saved === 'list') setBookLayout(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const changeBookLayout = (nextLayout) => {
    setBookLayout(nextLayout);
    try {
      window.localStorage.setItem('sb_admin_search_books_layout', nextLayout);
    } catch {
      // ignore storage errors
    }
  };

  const open = useCallback((initialQuery = '') => {
    returnFocusRef.current = document.activeElement;
    setQuery(typeof initialQuery === 'string' ? initialQuery : '');
    setSelectedIndex(0);
    setRecents(readRecents());
    setIsMac(isMacPlatform());
    setIsOpen(true);
    loadAllSources();
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  // Global shortcuts: Ctrl/⌘ K toggles search anywhere; Alt 1/2/3 jump to an area unless typing.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) close();
        else open();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[123]$/.test(e.code) && !isEditable(e.target)) {
        const area = AREAS.find((a) => a.key === e.code.slice(-1));
        e.preventDefault();
        close();
        router.push(area.href);
      }
    };
    const onOpenEvent = (e) => open(e?.detail?.query || '');
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpenEvent);
    };
  }, [isOpen, open, close, router]);

  // While open: background inert (focus and screen readers stay in the dialog), focus the input,
  // then hand focus back to whatever opened it.
  useEffect(() => {
    if (!isOpen) return undefined;
    const app = document.getElementById('__next');
    app?.setAttribute('inert', '');
    inputRef.current?.focus();
    const frame = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(frame);
      setShown(false);
      app?.removeAttribute('inert');
      const target = returnFocusRef.current;
      if (target && document.contains(target)) target.focus?.();
    };
  }, [isOpen]);

  const actions = useMemo(() => {
    const areaItems = AREAS.map((a) => ({
      kind: 'area',
      id: `area-${a.key}`,
      title: a.title,
      subtitle: `Go to ${a.title.toLowerCase()}`,
      keywords: a.keywords,
      shortcut: `Alt ${a.key}`,
      icon: FiArrowRight,
      href: a.href
    }));
    const createItems = [
      { id: 'new-article', title: 'New article', subtitle: 'Open the editor', href: '/admin/articles/new' },
      onOpenQuickAdd &&
        quickAddKinds.includes('issue') && {
          id: 'new-issue',
          title: 'New issue',
          subtitle: 'Task or bug in a project',
          run: () => onOpenQuickAdd('issue')
        },
      onOpenQuickAdd &&
        quickAddKinds.includes('book') && {
          id: 'new-book',
          title: 'New book',
          subtitle: 'Add a book to the library',
          run: () => onOpenQuickAdd('book')
        }
    ]
      .filter(Boolean)
      .map((item) => ({ ...item, kind: 'create', icon: FiPlus, keywords: 'new create add' }));
    return { areaItems, createItems };
  }, [onOpenQuickAdd, quickAddKinds]);

  const { scope, text } = parseQuery(query);

  // Groups shown in the list. Each option gets a flat index for keyboard selection.
  const view = useMemo(() => {
    const groups = [];
    const failed = [];
    if (!text && !scope) {
      if (recents.length)
        groups.push({ id: 'recent', label: 'Recent', items: recents.map((r) => ({ ...r, icon: FiClock })) });
      groups.push({ id: 'areas', label: 'Go to', items: actions.areaItems });
      groups.push({ id: 'create', label: 'Create', items: actions.createItems });
    } else {
      if (!scope) {
        const matched = [...actions.areaItems, ...actions.createItems]
          // Actions match only at word starts, so "re" finds "Reading", not "create".
          .filter((item) => startsWords(`${item.title} ${item.keywords}`, text))
          .sort((a, b) => scoreItem(b, text) - scoreItem(a, text));
        if (matched.length) groups.push({ id: 'actions', label: 'Go to and create', items: matched });
      }
      const orderedKeys = currentSource
        ? [currentSource, ...SOURCE_KEYS.filter((key) => key !== currentSource)]
        : SOURCE_KEYS;
      for (const key of orderedKeys) {
        if (scope && scope !== key) continue;
        const source = data[key];
        const ranked = source.items
          .map((item) => ({ item, score: scoreItem(item, text) }))
          .filter((m) => m.score > 0)
          .sort((a, b) => b.score - a.score);
        const limit = scope ? PER_SCOPED_GROUP : PER_GROUP;
        const items = ranked.slice(0, limit).map((m) => m.item);
        if (ranked.length > limit && !scope)
          items.push({
            kind: 'more',
            id: `more-${key}`,
            title: `Show all ${ranked.length} ${sourceLabel(key).toLowerCase()}`,
            icon: FiArrowRight,
            query: `${SOURCE_PREFIX[key]}: ${text}`
          });
        const pending = source.state === 'loading' || source.state === 'idle';
        if (source.state === 'error' && !scope && key !== currentSource && !items.length) {
          failed.push({ key, error: source.error });
          continue;
        }
        if (items.length || pending || source.state === 'error')
          groups.push({ id: key, label: sourceLabel(key), count: ranked.length, items, source, sourceKey: key });
      }
    }
    let index = 0;
    for (const g of groups) g.items = g.items.map((item) => ({ ...item, index: index++ }));
    return { groups, failed, options: groups.flatMap((g) => g.items) };
  }, [text, scope, recents, actions, data, currentSource]);

  const { groups, failed, options } = view;
  const stillLoading = SOURCE_KEYS.some((k) => (!scope || scope === k) && ['idle', 'loading'].includes(data[k].state));
  const noMatches = Boolean(text || scope) && options.length === 0 && !stillLoading;
  const fallbackOptions = noMatches ? actions.createItems.map((item, i) => ({ ...item, index: i })) : [];
  const allOptions = noMatches ? fallbackOptions : options;
  const active = Math.min(selectedIndex, Math.max(0, allOptions.length - 1));

  // Keep the selected row visible.
  useEffect(() => {
    if (!isOpen) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
    // optionId is derived from a stable useId value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isOpen, query]);

  const activate = (item, { newTab = false } = {}) => {
    if (!item) return;
    if (item.kind === 'more') {
      setQuery(item.query);
      setSelectedIndex(0);
      inputRef.current?.focus();
      return;
    }
    if (newTab && item.href) {
      window.open(item.href, '_blank', 'noopener');
      return;
    }
    rememberRecent(item);
    close();
    if (item.href) router.push(item.href);
    else item.run?.();
  };

  const onInputKeyDown = (e) => {
    const count = allOptions.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!count) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setSelectedIndex((active + step + count) % count);
    } else if (e.key === 'Home' && e.ctrlKey) {
      e.preventDefault();
      setSelectedIndex(0);
    } else if (e.key === 'End' && e.ctrlKey) {
      e.preventDefault();
      setSelectedIndex(Math.max(0, count - 1));
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      activate(allOptions[active], { newTab: e.ctrlKey || e.metaKey });
    }
  };

  // Escape closes; Tab stays inside the dialog.
  const onPanelKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = [...panelRef.current.querySelectorAll('input, button:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const liveMessage = stillLoading
    ? 'Loading results'
    : noMatches
      ? `No matches for ${text || 'this search'}`
      : `${allOptions.length} ${allOptions.length === 1 ? 'result' : 'results'}`;

  const renderOption = (item) => {
    const Icon = item.icon || KIND_ICON[item.kind] || FiArrowRight;
    const isActive = item.index === active;
    return (
      <li
        key={`${item.kind}-${item.id}`}
        id={optionId(item.index)}
        role='option'
        aria-selected={isActive}
        onPointerMove={() => item.index !== active && setSelectedIndex(item.index)}
        onPointerDown={(e) => e.preventDefault()}
        onClick={(e) => activate(item, { newTab: e.ctrlKey || e.metaKey })}
        className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${
          isActive ? 'bg-emerald-50 dark:bg-emerald-950/80' : ''
        }`}
      >
        <Icon
          aria-hidden='true'
          className={`size-4 shrink-0 ${isActive ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}
        />
        <span className='min-w-0 flex-1'>
          <span className='flex items-baseline gap-2'>
            {item.key && (
              <span className='shrink-0 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300'>
                {item.key}
              </span>
            )}
            <span
              className={`truncate text-sm ${isActive ? 'font-medium text-slate-950 dark:text-white' : 'text-slate-800 dark:text-slate-200'}`}
            >
              {item.title}
            </span>
          </span>
          {item.subtitle && (
            <span className='block truncate text-xs text-slate-600 dark:text-slate-400'>{item.subtitle}</span>
          )}
        </span>
        {item.shortcut && (
          <span className='hidden shrink-0 pointer-fine:inline-flex' aria-hidden='true'>
            <Kbd>{item.shortcut}</Kbd>
          </span>
        )}
        {isActive && (
          <FiCornerDownLeft
            aria-hidden='true'
            className='hidden size-3.5 shrink-0 text-emerald-800 pointer-fine:block dark:text-emerald-300'
          />
        )}
      </li>
    );
  };

  const renderBookGridCard = (item) => {
    const isActive = item.index === active;
    const hasCover = Boolean(item.coverUrl) && !brokenCovers.has(item.id);
    return (
      <li
        key={`${item.kind}-${item.id}`}
        id={optionId(item.index)}
        role='option'
        aria-selected={isActive}
        onPointerMove={() => item.index !== active && setSelectedIndex(item.index)}
        onPointerDown={(e) => e.preventDefault()}
        onClick={(e) => activate(item, { newTab: e.ctrlKey || e.metaKey })}
        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
          isActive
            ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-500/40 dark:border-emerald-500 dark:bg-emerald-950/70'
            : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-700/80 dark:bg-slate-800/50 dark:hover:border-slate-600'
        }`}
      >
        {hasCover ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={item.coverUrl}
            alt={item.title}
            className='h-16 w-11 shrink-0 rounded-md object-cover shadow-sm ring-1 ring-black/10 dark:ring-white/10'
            onError={() =>
              setBrokenCovers((prev) => {
                const next = new Set(prev);
                next.add(item.id);
                return next;
              })
            }
          />
        ) : (
          <div
            className={`flex h-16 w-11 shrink-0 flex-col justify-between rounded-md bg-gradient-to-br ${
              item.coverColor || 'from-amber-700 to-stone-900'
            } p-1.5 text-white shadow-sm`}
          >
            <span className='line-clamp-2 font-serif text-[8px] font-bold leading-tight'>{item.title}</span>
            <span className='truncate text-[7px] text-white/75'>{item.publishedYear || ''}</span>
          </div>
        )}
        <div className='min-w-0 flex-1 space-y-0.5'>
          <p
            className={`line-clamp-2 text-xs leading-snug ${
              isActive
                ? 'font-semibold text-slate-950 dark:text-white'
                : 'font-medium text-slate-800 dark:text-slate-100'
            }`}
          >
            {item.title}
          </p>
          {item.author && <p className='truncate text-[11px] text-slate-600 dark:text-slate-400'>{item.author}</p>}
          <div className='flex items-center gap-1.5 pt-1'>
            {item.status && (
              <span className='inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold leading-none text-amber-800 dark:text-amber-300'>
                {item.status}
              </span>
            )}
            {item.progressPercent !== null && item.progressPercent > 0 && item.status === 'Reading' && (
              <span className='text-[10px] leading-none tabular-nums text-slate-500 dark:text-slate-400'>
                {item.progressPercent}%
              </span>
            )}
          </div>
        </div>
      </li>
    );
  };

  const hasBookResults = groups.some((g) => g.id === 'books' && g.items.some((it) => it.kind === 'book'));

  const renderSourceState = (group) => {
    const { source, sourceKey } = group;
    if (source.state === 'error')
      return (
        <div className='flex items-center justify-between gap-3 px-3 py-2 text-xs text-rose-800 dark:text-rose-300'>
          <span>
            Couldn&rsquo;t load {group.label.toLowerCase()}. {source.error}
          </span>
          <button
            type='button'
            onClick={() => {
              loadSource(sourceKey, { force: true });
              inputRef.current?.focus();
            }}
            className='inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
          >
            <FiRefreshCw aria-hidden='true' className='size-3' /> Retry
          </button>
        </div>
      );
    if ((source.state === 'loading' || source.state === 'idle') && !group.items.length)
      return (
        <div className='px-3 py-2 text-xs text-slate-600 dark:text-slate-400'>Loading {group.label.toLowerCase()}…</div>
      );
    return null;
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/40 p-3 pt-3 transition-opacity duration-150 ease-out motion-reduce:transition-none sm:p-6 sm:pt-[12vh] dark:bg-black/60 ${
        shown ? 'opacity-100' : 'opacity-0'
      }`}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        ref={panelRef}
        role='dialog'
        aria-modal='true'
        aria-label='Search admin'
        onKeyDown={onPanelKeyDown}
        className={`flex max-h-full w-full font-sans ${hasBookResults && bookLayout === 'grid' ? 'max-w-3xl' : 'max-w-2xl'} flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-[0_24px_48px_-12px_rgba(15,23,42,0.35)] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${
          shown ? 'translate-y-0' : '-translate-y-1'
        }`}
      >
        <div className='flex items-center gap-2 border-b border-slate-200 pl-4 pr-2 dark:border-slate-700'>
          <FiSearch aria-hidden='true' className='size-4 shrink-0 text-slate-500 dark:text-slate-400' />
          <input
            ref={inputRef}
            type='text'
            role='combobox'
            aria-label='Search books, issues and articles'
            aria-expanded='true'
            aria-controls={listId}
            aria-autocomplete='list'
            aria-activedescendant={allOptions.length ? optionId(active) : undefined}
            autoComplete='off'
            spellCheck={false}
            enterKeyHint='go'
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder='Search books, issues, articles…'
            className='h-14 min-w-0 flex-1 border-0 bg-transparent text-base text-slate-900 caret-emerald-700 outline-none placeholder:text-slate-500 focus:ring-0 dark:text-slate-100 dark:caret-emerald-400 dark:placeholder:text-slate-400'
          />
          {(hasBookResults || scope === 'books') && (
            <div
              role='group'
              aria-label='Book results layout'
              className='flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800'
            >
              <button
                type='button'
                onClick={() => changeBookLayout('list')}
                aria-label='List view'
                aria-pressed={bookLayout === 'list'}
                title='List view'
                className={`grid size-7 place-items-center rounded-md transition ${
                  bookLayout === 'list'
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-emerald-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <FiList className='size-3.5' />
              </button>
              <button
                type='button'
                onClick={() => changeBookLayout('grid')}
                aria-label='Grid view'
                aria-pressed={bookLayout === 'grid'}
                title='Book cover grid view'
                className={`grid size-7 place-items-center rounded-md transition ${
                  bookLayout === 'grid'
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-emerald-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <FiGrid className='size-3.5' />
              </button>
            </div>
          )}
          {query && (
            <button
              type='button'
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className='min-h-9 rounded-md px-2.5 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            >
              Clear
            </button>
          )}
          <button
            type='button'
            onClick={close}
            aria-label='Close search'
            className='grid size-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
          >
            <FiX aria-hidden='true' className='size-4' />
          </button>
        </div>

        <div ref={listRef} className='max-h-[60vh] overflow-y-auto overscroll-contain p-2'>
          <p aria-live='polite' className='sr-only'>
            {liveMessage}
          </p>
          {noMatches && (
            <p className='px-3 pb-1 pt-3 text-sm text-slate-700 dark:text-slate-300'>
              Nothing matches &ldquo;{text || query}&rdquo;. Check the spelling, try fewer words, or create it:
            </p>
          )}
          <ul id={listId} role='listbox' aria-label='Results' className='flex flex-col'>
            {noMatches ? (
              <li role='presentation'>
                <ul role='group' aria-label='Create'>
                  {fallbackOptions.map(renderOption)}
                </ul>
              </li>
            ) : (
              groups.map((group, gi) => (
                <li
                  key={group.id}
                  role='presentation'
                  className={`pb-1 ${gi ? 'mt-1 border-t border-slate-100 pt-1 dark:border-slate-800' : ''}`}
                >
                  <div
                    id={`${uid}-g-${group.id}`}
                    className='flex items-baseline gap-2 px-3 pb-1 pt-2 text-xs font-semibold text-slate-600 dark:text-slate-400'
                  >
                    {group.label}
                    {group.count > 0 && (
                      <span className='font-normal tabular-nums text-slate-500 dark:text-slate-400'>{group.count}</span>
                    )}
                    {group.source?.state === 'refreshing' && (
                      <span className='font-normal text-slate-500 dark:text-slate-400'>updating…</span>
                    )}
                  </div>
                  {group.source && renderSourceState(group)}
                  {group.items.length > 0 &&
                    (group.id === 'books' && bookLayout === 'grid' ? (
                      <>
                        <ul
                          role='group'
                          aria-labelledby={`${uid}-g-${group.id}`}
                          className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 px-1 py-1'
                        >
                          {group.items.filter((it) => it.kind === 'book').map(renderBookGridCard)}
                        </ul>
                        {group.items.some((it) => it.kind !== 'book') && (
                          <ul role='group' aria-label='More book results'>
                            {group.items.filter((it) => it.kind !== 'book').map(renderOption)}
                          </ul>
                        )}
                      </>
                    ) : (
                      <ul role='group' aria-labelledby={`${uid}-g-${group.id}`}>
                        {group.items.map(renderOption)}
                      </ul>
                    ))}
                </li>
              ))
            )}
          </ul>
          {failed.length > 0 && (
            <div className='mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 px-3 pb-1 pt-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400'>
              <span>Couldn&rsquo;t search {failed.map((f) => sourceLabel(f.key).toLowerCase()).join(' and ')}.</span>
              {failed.some((f) => /session/i.test(f.error || '')) ? (
                <a
                  href='/admin/login'
                  className='font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300'
                >
                  Sign in again
                </a>
              ) : (
                <button
                  type='button'
                  onClick={() => {
                    failed.forEach((f) => loadSource(f.key, { force: true }));
                    inputRef.current?.focus();
                  }}
                  className='min-h-9 font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300'
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        <div className='hidden items-center justify-between gap-4 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600 pointer-fine:flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'>
          <span className='flex items-center gap-3'>
            <span className='flex items-center gap-1'>
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> move
            </span>
            <span className='flex items-center gap-1'>
              <Kbd>Enter</Kbd> open
            </span>
            <span className='flex items-center gap-1'>
              <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
              <Kbd>Enter</Kbd> new tab
            </span>
          </span>
          <span>
            Start with <span className='font-mono text-slate-700 dark:text-slate-300'>b:</span>{' '}
            <span className='font-mono text-slate-700 dark:text-slate-300'>i:</span> or{' '}
            <span className='font-mono text-slate-700 dark:text-slate-300'>a:</span> to search one area
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AdminSpatialPalette;
