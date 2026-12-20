import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { signOut } from 'next-auth/react';
import {
  FiArrowRight,
  FiBarChart2,
  FiBook,
  FiBookOpen,
  FiCheck,
  FiChevronDown,
  FiEdit3,
  FiExternalLink,
  FiFileText,
  FiGrid,
  FiHardDrive,
  FiHome,
  FiLayers,
  FiList,
  FiLogOut,
  FiMoon,
  FiMoreHorizontal,
  FiPlus,
  FiSearch,
  FiSettings,
  FiSmartphone,
  FiSun,
  FiTrello,
  FiUploadCloud,
  FiX
} from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { BOOK_SHELVES } from '@utils/books/bookService';
import SettingsModal from '../SettingsModal';
import { openPanelForBook } from './ai/chatStore';
import s from './MobileBookshelf.module.css';

const views = [
  ['grid', 'Grid', FiGrid],
  ['list', 'List', FiList],
  ['shelves', 'Shelves', FiLayers],
  ['table', 'Table', FiTrello]
];
const recentKey = 'sb_books_last_opened';

export function rememberBook(book) {
  try {
    localStorage.setItem(recentKey, book.id);
  } catch {
    /* Optional on private browsers. */
  }
}

export default function MobileBookshelf({
  books,
  filtered,
  statusShelves,
  shelf,
  onShelf,
  view,
  onView,
  query,
  onQuery,
  onAdd,
  onImport,
  onDetail,
  onProgress,
  editingBook,
  progressForm,
  canRead,
  readerHref,
  progressOf,
  renderCover,
  stats,
  loading,
  failed
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [sheet, setSheet] = useState('');
  const [settings, setSettings] = useState(false);
  const [recent, setRecent] = useState('');
  const [searching, setSearching] = useState(false);
  const dialog = useRef(null);
  const top = useRef(null);
  const input = useRef(null);
  useEffect(() => {
    try {
      setRecent(localStorage.getItem(recentKey) || '');
    } catch {
      /* Private browsing. */
    }
  }, []);
  useEffect(() => {
    if (sheet) {
      dialog.current.showModal();
      dialog.current.scrollTop = 0;
    }
  }, [sheet]);
  const close = () => {
    dialog.current.close();
    setSheet('');
  };
  const remember = (book) => {
    setRecent(book.id);
    rememberBook(book);
  };
  const home = () => {
    onShelf('all');
    onQuery('');
    setSearching(false);
    top.current.closest('main')?.scrollTo(0, 0);
  };
  const featured =
    books.find((b) => b.id === recent && canRead(b)) ||
    books.find((b) => b.status === 'reading' && canRead(b)) ||
    books.find((b) => b.status === 'reading') ||
    books.find((b) => b.status === 'queued' && canRead(b)) ||
    books.find((b) => b.status === 'queued');
  const pct = featured && progressOf(featured);
  const [, viewName, ViewIcon] = views.find(([key]) => key === view) || views[0];
  const renderBook = (book) => (
    <article key={book.id} className={s.book}>
      <button className={s.details} onClick={() => onDetail(book)} aria-label={`Details for ${book.title}`}>
        <div className={s.cover}>{renderCover(book, 'h-full')}</div>
        <span className={s.caption}>
          <strong>{view === 'list' ? book.title : book.title.split(': ')[0]}</strong>
          <span>{book.author}</span>
          {view === 'list' && (
            <small>
              {book.format} · {book.status}
              {progressOf(book) != null && ` · ${progressOf(book)}%`}
            </small>
          )}
        </span>
      </button>
      {canRead(book) ? (
        <a className={s.read} href={readerHref(book)} onClick={() => remember(book)} aria-label={`Read ${book.title}`}>
          <FiBookOpen /> Read
        </a>
      ) : null}
    </article>
  );
  const collection = (items) => <div className={view === 'list' ? s.list : s.grid}>{items.map(renderBook)}</div>;
  const menuItem = (Icon, label, action) =>
    typeof action === 'string' ? (
      <Link href={action} onClick={close}>
        <Icon />
        {label}
      </Link>
    ) : (
      <button
        onClick={() => {
          close();
          action();
        }}
      >
        <Icon />
        {label}
      </button>
    );
  return (
    <div ref={top} className={s.library}>
      <header className={s.head}>
        <h1>My Library</h1>
        <button
          aria-label='Search books'
          aria-expanded={searching}
          onClick={() => {
            setSearching(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <FiSearch />
        </button>
        <button className={s.add} aria-label='Add book' onClick={() => setSheet('Add a book')}>
          <FiPlus />
        </button>
      </header>
      {searching && (
        <div className={s.search}>
          <input
            ref={input}
            type='search'
            aria-label='Search library'
            placeholder='Title, author or genre'
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
          <button
            aria-label='Close search'
            onClick={() => {
              onQuery('');
              setSearching(false);
            }}
          >
            <FiX />
          </button>
        </div>
      )}
      {featured && view !== 'table' && !searching && shelf === 'all' && (
        <section className={s.hero}>
          <button className={s.cover} onClick={() => onDetail(featured)} aria-label={`View ${featured.title}`}>
            {renderCover(featured, 'h-full')}
          </button>
          <div className={s.story}>
            <span>
              {featured.id === recent ? 'Recently opened' : featured.status === 'reading' ? 'Reading now' : 'Up next'}
            </span>
            <h2>{featured.title.split(': ')[0]}</h2>
            <p>{featured.author}</p>
            {pct != null && pct > 0 && (
              <div className={s.progress}>
                <progress value={pct} max='100' aria-label='Reading progress' />
                {pct}%
              </div>
            )}
            {canRead(featured) ? (
              <a href={readerHref(featured)} onClick={() => remember(featured)}>
                {featured.status === 'reading' || featured.id === recent ? 'Continue reading' : 'Read book'}{' '}
                <FiArrowRight />
              </a>
            ) : (
              <button onClick={() => onProgress(featured)} aria-expanded={editingBook === featured.id}>
                Update progress <FiArrowRight />
              </button>
            )}
          </div>
        </section>
      )}
      {featured && featured.id === editingBook && view !== 'table' && (
        <div className={s.editProgress}>{progressForm(featured)}</div>
      )}
      <div className={s.controls}>
        <button onClick={() => setSheet('Choose shelf')} className={s.shelf}>
          {BOOK_SHELVES.find((b) => b.id === shelf && shelf !== 'all')?.label || 'Collection'} <FiChevronDown />
        </button>
        <button onClick={() => setSheet('View options')} aria-label={`View options, ${view}`}>
          <ViewIcon />
          {viewName}
        </button>
      </div>
      <div className={s.tabs}>
        {[{ id: 'all', label: 'All books' }, ...statusShelves].map(({ id, label }) => (
          <button key={id} aria-pressed={shelf === id} onClick={() => onShelf(id)}>
            {label}
          </button>
        ))}
      </div>
      <p className='sr-only' role='status'>
        {filtered.length} books
      </p>
      {!loading && !failed && !filtered.length && (
        <div className={s.empty}>
          <h2>{books.length ? 'No matching books' : 'Your first shelf awaits'}</h2>
          <button onClick={books.length ? home : () => setSheet('Add a book')}>
            {books.length ? 'Clear filters and search' : 'Add your first book'}
          </button>
        </div>
      )}
      {view !== 'table' && (
        <div id='library-books' tabIndex={-1}>
          {view === 'shelves'
            ? BOOK_SHELVES.slice(1).map((group) => {
                const items = filtered.filter((b) => b.shelf === group.id);
                return items.length ? (
                  <section key={group.id}>
                    <h2 className={s.group}>
                      {group.label} <small>{items.length}</small>
                    </h2>
                    {collection(items)}
                  </section>
                ) : null;
              })
            : collection(filtered)}
        </div>
      )}
      <nav className={s.nav} aria-label='Library navigation'>
        <button aria-current='page' onClick={home}>
          <FiBookOpen />
          Library
        </button>
        <button onClick={() => setSheet('Reading stats')}>
          <FiBarChart2 />
          Stats
        </button>
        <Link href='/admin/books/study'>
          <FiBook />
          Study
        </Link>
        <button onClick={() => openPanelForBook({ bookId: null, title: 'Bookshelf chat' })}>
          <LuSparkles />
          Ask AI
        </button>
        <button onClick={() => setSheet('More')}>
          <FiMoreHorizontal />
          More
        </button>
      </nav>
      <dialog
        className={s.sheet}
        ref={dialog}
        onClose={() => setSheet('')}
        aria-label={sheet}
        onClick={(e) => {
          if (e.target === dialog.current && e.clientY < e.currentTarget.getBoundingClientRect().top) close();
        }}
      >
        <div className={s.head}>
          <h2>{sheet}</h2>
          <button aria-label='Close menu' onClick={close}>
            <FiX />
          </button>
        </div>
        {sheet === 'Reading stats' ? (
          stats || <p>Add a book to see your reading stats.</p>
        ) : (
          <div className={s.menu}>
            {sheet === 'Choose shelf' &&
              BOOK_SHELVES.map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => {
                    onShelf(id);
                    close();
                  }}
                >
                  {label}
                  {shelf === id && <FiCheck />}
                </button>
              ))}
            {sheet === 'View options' &&
              views.map(([key, label, Icon]) => (
                <button
                  key={key}
                  onClick={() => {
                    onView(key);
                    close();
                  }}
                >
                  <Icon />
                  {label}
                  {view === key && <FiCheck />}
                </button>
              ))}
            {sheet === 'Add a book' && (
              <>
                {menuItem(FiUploadCloud, 'Upload from this device', '/admin/books/add-from-device')}
                {menuItem(FiSearch, 'Title, ISBN, cover or manual entry', () => onAdd('book'))}
                {menuItem(FiLayers, 'Batch import · CSV or ISBN', () => onAdd('batch'))}
                {menuItem(FiFileText, 'Import metadata JSON', onImport)}
                {menuItem(FiHardDrive, 'Scan devices and folders', '/admin/books/scan')}
                {menuItem(FiSmartphone, 'On my devices', '/admin/books/devices')}
              </>
            )}
            {sheet === 'More' && (
              <>
                {menuItem(FiHome, 'Admin dashboard', '/admin')}
                {menuItem(FiEdit3, 'Articles', '/admin/articles')}
                {menuItem(FiTrello, 'Issues', '/admin/issues')}
                {menuItem(FiSmartphone, 'On my devices', '/admin/books/devices')}
                {menuItem(FiSettings, 'Settings', () => setSettings(true))}
                {menuItem(
                  resolvedTheme === 'dark' ? FiSun : FiMoon,
                  resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode',
                  () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
                )}
                {menuItem(FiExternalLink, 'View website', '/')}
                {menuItem(FiLogOut, 'Sign out', () => signOut({ callbackUrl: '/admin/login' }))}
              </>
            )}
          </div>
        )}
      </dialog>
      <SettingsModal isOpen={settings} onClose={() => setSettings(false)} />
    </div>
  );
}
