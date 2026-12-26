import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import BookNavigation, { menuItem } from './BookNavigation';
import {
  FiArrowRight,
  FiBook,
  FiBookOpen,
  FiCheck,
  FiChevronDown,
  FiFileText,
  FiGrid,
  FiHardDrive,
  FiLayers,
  FiList,
  FiPlus,
  FiSearch,
  FiSmartphone,
  FiTrello,
  FiUploadCloud,
  FiX
} from 'react-icons/fi';
import { BOOK_SHELVES } from '@utils/books/bookService';
import s from './MobileBookshelf.module.css';
import { rememberBook } from '@utils/books/lastOpenedBook';

export const views = [
  ['grid', 'Grid', FiGrid],
  ['list', 'List', FiList],
  ['shelves', 'Shelves', FiLayers],
  ['table', 'Table', FiTrello]
];
// Kept here too so existing imports of rememberBook from this file still work.
export { rememberBook };

export default function MobileBookshelf({
  books,
  filtered,
  statusShelves,
  status,
  onStatus,
  onReset,
  shelf,
  onShelf,
  collections,
  onManageCollections,
  view,
  onView,
  query,
  onQuery,
  onAdd,
  onImport,
  onDetail,
  onProgress,
  renderOptions,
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
  const router = useRouter();
  const [sheet, setSheet] = useState('');
  useEffect(() => {
    if (router.query.panel === 'stats') {
      setSheet('Reading stats');
      const query = { ...router.query };
      delete query.panel;
      router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
    }
  }, [router]);

  const [searching, setSearching] = useState(false);
  const dialog = useRef(null);
  const top = useRef(null);
  const input = useRef(null);
  const searchTrigger = useRef(null);
  const closeSearch = () => {
    onQuery('');
    setSearching(false);
    searchTrigger.current?.focus();
  };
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
    rememberBook(book);
  };
  const home = () => {
    onReset();
    onQuery('');
    setSearching(false);
    top.current.closest('main')?.scrollTo(0, 0);
  };
  // Only show books marked "reading" AND available as an ebook on R2 under "Continue reading".
  // If none is currently reading on R2, preview the next queued ebook on R2 as "Up next".
  const featured =
    books.find((b) => b.status === 'reading' && Boolean(b.cloudKey)) ||
    books.find((b) => b.status === 'queued' && Boolean(b.cloudKey));
  const pct = featured && progressOf(featured);
  const [, viewName, ViewIcon] = views.find(([key]) => key === view) || views[0];
  const renderBook = (book) => (
    <article key={book.id} className={s.book}>
      <button
        className={s.details}
        onClick={() => onDetail(book)}
        aria-label={`Details for ${book.title} by ${book.author}`}
        aria-describedby={`book-meta-${book.id}`}
      >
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
      <span className='sr-only' id={`book-meta-${book.id}`}>
        {[book.format, book.status, progressOf(book) != null ? `${progressOf(book)}% complete` : null]
          .filter(Boolean)
          .join(', ')}
      </span>
      <div className={s.bookActions}>
        {canRead(book) ? (
          <a
            className={s.read}
            href={readerHref(book)}
            onClick={() => remember(book)}
            aria-label={`Read ${book.title}`}
          >
            <FiBookOpen /> Read
          </a>
        ) : null}
        {renderOptions?.(book, { className: s.options })}
      </div>
    </article>
  );
  const collection = (items) => <div className={view === 'list' ? s.list : s.grid}>{items.map(renderBook)}</div>;

  return (
    <div ref={top} className={s.library}>
      <header className={s.head}>
        <h1>My Library</h1>
        <button
          id='library-search-trigger'
          ref={searchTrigger}
          aria-label='Search books'
          aria-keyshortcuts='/'
          aria-expanded={searching}
          onClick={() => {
            setSearching(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <FiSearch />
        </button>
        <button
          className={s.add}
          id='library-add-trigger'
          aria-label='Add book'
          aria-keyshortcuts='n'
          onClick={() => setSheet('Add a book')}
        >
          <FiPlus />
        </button>
      </header>
      {searching && (
        <div className={s.search}>
          <input
            ref={input}
            type='search'
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeSearch();
              }
            }}
            aria-label='Search library'
            placeholder='Title, author or genre'
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
          <button aria-label='Close search' onClick={closeSearch}>
            Cancel
          </button>
        </div>
      )}
      {featured && view !== 'table' && !searching && shelf === 'all' && status === 'all' && (
        <section className={s.hero}>
          <button className={s.cover} onClick={() => onDetail(featured)} aria-label={`View ${featured.title}`}>
            {renderCover(featured, 'h-full')}
          </button>
          <div className={s.story}>
            <span>{featured.status === 'reading' ? 'Continue reading' : 'Up next'}</span>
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
                {featured.status === 'reading' ? 'Continue reading' : 'Read book'} <FiArrowRight />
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
          {(collections || BOOK_SHELVES).find((b) => b.id === shelf && shelf !== 'all')?.label || 'Collection'}{' '}
          <FiChevronDown />
        </button>
        <button onClick={() => setSheet('View options')} aria-label={`View options, ${view}`}>
          <ViewIcon />
          {viewName}
        </button>
      </div>
      <div className={s.tabs}>
        {[{ id: 'all', label: 'All books' }, ...statusShelves].map(({ id, label }) => (
          <button key={id} aria-pressed={status === id} onClick={() => onStatus(id)}>
            {label}
          </button>
        ))}
      </div>
      {shelf !== 'all' && (
        <button className={s.clearShelf} onClick={() => onShelf('all')}>
          <FiX />
          Clear shelf
        </button>
      )}
      <p className={shelf !== 'all' || searching || status !== 'all' ? s.count : 'sr-only'} role='status'>
        {filtered.length} {filtered.length === 1 ? 'book' : 'books'}
        {status === 'available' && ' available to read here'}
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
      <BookNavigation onHome={home} onStats={() => setSheet('Reading stats')} />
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
              (collections || BOOK_SHELVES).map(({ id, label }) => (
                <button
                  key={id}
                  aria-pressed={shelf === id}
                  onClick={() => {
                    onShelf(id);
                    close();
                  }}
                >
                  {label}
                  {shelf === id && <FiCheck />}
                </button>
              ))}
            {sheet === 'Choose shelf' && onManageCollections && (
              <button
                type='button'
                onClick={() => {
                  close();
                  onManageCollections();
                }}
              >
                <FiPlus />
                Add / manage collections
              </button>
            )}
            {sheet === 'View options' &&
              views.map(([key, label, Icon], index) => (
                <button
                  key={key}
                  aria-pressed={view === key}
                  aria-keyshortcuts={String(index + 1)}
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
            {sheet === 'View options' && (
              <p className={s.keyHelp}>
                After closing this menu, press 1–4 to switch views, / to search or N to add a book.
              </p>
            )}
            {sheet === 'Add a book' && (
              <>
                <h3>One book or a few files</h3>
                {menuItem(FiUploadCloud, 'Upload from this device', '/admin/books/add-from-device')}
                {menuItem(FiSearch, 'Title, ISBN, cover or manual entry', () => onAdd('book'))}
                <h3>Import a list</h3>
                {menuItem(FiLayers, 'Batch import · CSV or ISBN', () => onAdd('batch'))}
                {menuItem(FiFileText, 'Import metadata JSON', onImport)}
                <h3>Device library</h3>
                {menuItem(
                  FiHardDrive,
                  'Scan devices and folders',
                  '/admin/books/scan',
                  'Find files on a connected drive or computer.'
                )}
                {menuItem(
                  FiSmartphone,
                  'On my devices',
                  '/admin/books/devices',
                  'Browse files you already added or scanned.'
                )}
              </>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
