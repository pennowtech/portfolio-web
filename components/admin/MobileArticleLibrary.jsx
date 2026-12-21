import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  FiMenu,
  FiPlus,
  FiSearch,
  FiSliders,
  FiMoreHorizontal,
  FiX,
  FiCheckSquare,
  FiClock,
  FiEdit2,
  FiType
} from 'react-icons/fi';
import SettingsModal from './SettingsModal';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import StudioDialog from './StudioDialog';
import s from './MobileArticleLibrary.module.css';

const orders = {
  'updated:-1': 'Recently updated',
  'updated:1': 'Oldest updates first',
  'title:1': 'Title A–Z',
  'title:-1': 'Title Z–A',
  'category:1': 'Category A–Z',
  'category:-1': 'Category Z–A',
  'status:1': 'Drafts first',
  'status:-1': 'Published first'
};
const route = (article, page = 'new') => ({ pathname: '/admin/articles/' + page, query: { id: article.id } });
export default function MobileArticleLibrary({
  articles,
  visible,
  loading,
  failure,
  searchRef,
  query,
  status,
  category,
  categories,
  setFilters,
  clearFilters,
  sort,
  direction,
  selected,
  setSelected,
  toggleSelected,
  openRename,
  formatUpdated,
  publishedCount,
  onSort,
  onDraft,
  canMove,
  onHistory
}) {
  const [settings, setSettings] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const selecting = selectMode || selected.size > 0;
  const close = () => setSheet(null);
  const exit = () => {
    setSelectMode(false);
    setSelected(new Set());
  };
  const order = sort + ':' + direction;
  const ready = !loading && !failure;
  const filtered = query || status !== 'all' || category !== 'all';
  const all = visible.length > 0 && visible.every((a) => selected.has(a.id));
  const timer = useRef();
  const held = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  const tabs = [
    ['all', 'All', articles.length],
    ['draft', 'Drafts', articles.length - publishedCount],
    ['published', 'Published', publishedCount]
  ];
  const target = sheet?.article;
  return (
    <section className={s.library} aria-label='Articles'>
      <header className={s.header}>
        <button aria-label='Navigation' onClick={() => setSheet('nav')}>
          <FiMenu />
        </button>
        <h1>Articles</h1>
        <Link href='/admin/articles/new'>
          <FiPlus /> New article
        </Link>
      </header>
      {loading ? <p role='status'>Loading your articles…</p> : failure}
      {ready && (
        <>
          {(articles.length > 0 || filtered) && (
            <>
              <div className={s.searchRow}>
                <label>
                  <FiSearch />
                  <input
                    ref={searchRef}
                    type='search'
                    aria-label='Search articles'
                    placeholder='Search articles'
                    value={query}
                    onChange={(e) => setFilters({ q: e.target.value })}
                  />
                </label>
                <button aria-label='Filter and sort' aria-haspopup='dialog' onClick={() => setSheet('filters')}>
                  <FiSliders />
                </button>
              </div>
              <div className={s.tabs} role='group' aria-label='Article status'>
                {tabs.map(([value, label, count]) => (
                  <button key={value} aria-pressed={status === value} onClick={() => setFilters({ status: value })}>
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
              {category !== 'all' && (
                <button className={s.category} onClick={() => setFilters({ category: 'all' })}>
                  {category} <FiX aria-label='Remove filter' />
                </button>
              )}
              <div className={s.summary}>
                <span aria-live='polite'>
                  {filtered ? visible.length + ' of ' + articles.length + ' · ' : ''}
                  {orders[order]}
                </span>
                {visible.length > 0 && (
                  <button
                    onClick={() =>
                      selecting ? setSelected(new Set(all ? [] : visible.map((a) => a.id))) : setSelectMode(true)
                    }
                  >
                    {selecting ? (all ? 'Deselect all' : 'Select all') : 'Select'}
                  </button>
                )}
              </div>
            </>
          )}
          {!visible.length && (
            <div className={s.empty}>
              {filtered ? (
                <>
                  No matching articles.<button onClick={clearFilters}>Clear filters</button>
                </>
              ) : (
                <>
                  Your library is empty.<Link href='/admin/articles/new'>Write your first article</Link>
                </>
              )}
            </div>
          )}
          <ul
            className={s.list}
            onPointerDownCapture={() => {
              held.current = false;
            }}
            onClickCapture={(e) => {
              // A long press replaces the link with a checkbox before touch release.
              // Suppress the resulting synthetic click so it cannot undo the selection.
              if (held.current && e.detail > 0) {
                held.current = false;
                e.preventDefault();
                e.stopPropagation();
              }
            }}
          >
            {visible.map((a) => {
              const title = a.title || 'Untitled';
              const content = (
                <span className={s.content}>
                  <strong>{title}</strong>
                  <span className={s.meta}>
                    <span className={a.published ? s.live : s.draft}>{a.published ? 'Published' : 'Draft'}</span>
                    {a.category && <span>{a.category}</span>}
                    {a.updatedDate && <time dateTime={a.updatedDate}>Updated {formatUpdated(a.updatedDate)}</time>}
                  </span>
                </span>
              );
              return (
                <li key={a.id}>
                  {selecting ? (
                    <label>
                      <input
                        type='checkbox'
                        checked={selected.has(a.id)}
                        onChange={(e) => toggleSelected(a.id, e.target.checked)}
                      />
                      {content}
                    </label>
                  ) : (
                    <>
                      <Link
                        href={route(a)}
                        onPointerDown={(e) => {
                          if (e.pointerType !== 'touch') return;
                          cancel();
                          timer.current = setTimeout(() => {
                            held.current = true;
                            setSelectMode(true);
                            toggleSelected(a.id, true);
                          }, 550);
                        }}
                        onPointerMove={cancel}
                        onPointerCancel={cancel}
                        onPointerUp={cancel}
                        onContextMenu={(e) => {
                          if (held.current) e.preventDefault();
                        }}
                      >
                        {content}
                      </Link>
                      <button
                        aria-label={'Actions for ' + title}
                        aria-haspopup='dialog'
                        onClick={() => setSheet({ article: a })}
                      >
                        <FiMoreHorizontal />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {selecting ? (
            <div className={s.bulk}>
              <span aria-live='polite'>{selected.size} selected</span>
              <button disabled={!selected.size} onClick={() => setSheet('bulk')}>
                Actions
              </button>
              <button onClick={exit} aria-label='Clear selection'>
                <FiX />
              </button>
            </div>
          ) : (
            articles.length > 0 && <footer>Synced from Notion</footer>
          )}
        </>
      )}
      {settings && <SettingsModal isOpen onClose={() => setSettings(false)} />}
      <StudioDialog
        open={!!sheet}
        title={
          target
            ? target.title || 'Untitled'
            : sheet === 'filters'
              ? 'Filter and sort'
              : sheet === 'bulk'
                ? selected.size + ' selected'
                : 'Navigation'
        }
        onClose={close}
      >
        <div className={s.menu}>
          {sheet === 'nav' && (
            <>
              <button
                onClick={() => {
                  close();
                  openAdminSearch();
                }}
              >
                Search admin
              </button>
              <Link href='/admin'>Dashboard</Link>
              <Link href='/admin/issues'>Issue board</Link>
              <Link href='/admin/books'>Bookshelf</Link>
              <button
                onClick={() => {
                  close();
                  setSettings(true);
                }}
              >
                Settings
              </button>
              <Link href='/'>View website</Link>
              {ready && (
                <button
                  onClick={() => {
                    close();
                    onHistory('historyAll');
                  }}
                >
                  Clear all version history
                </button>
              )}
            </>
          )}
          {target && (
            <>
              <Link href={route(target)}>
                <FiEdit2 />
                Edit article
              </Link>
              <button
                onClick={() => {
                  close();
                  openRename(target);
                }}
              >
                <FiType />
                Rename
              </button>
              <Link href={route(target, 'recovery')}>
                <FiClock />
                Version history
              </Link>
              <button
                onClick={() => {
                  close();
                  setSelectMode(true);
                  toggleSelected(target.id, true);
                }}
              >
                <FiCheckSquare />
                Select article
              </button>
            </>
          )}
          {sheet === 'bulk' && (
            <>
              <button
                disabled={!canMove}
                onClick={() => {
                  close();
                  onDraft();
                }}
              >
                Move to draft
              </button>
              <button
                onClick={() => {
                  close();
                  onHistory('history');
                }}
              >
                Clear version history
              </button>
            </>
          )}
          {sheet === 'filters' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const [key, dir] = data.get('order').split(':');
                onSort(key, Number(dir));
                if (category !== data.get('category')) setFilters({ category: data.get('category') });
                close();
              }}
            >
              <label>
                Category
                <select name='category' defaultValue={category}>
                  <option value='all'>All categories</option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Sort by
                <select name='order' defaultValue={order}>
                  {Object.entries(orders).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button type='submit'>Apply</button>
            </form>
          )}
        </div>
      </StudioDialog>
    </section>
  );
}
