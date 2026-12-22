import { absoluteUrl } from '../../utils/site';
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Image from 'next/image';
import {
  FiPlus,
  FiSearch,
  FiRefreshCw,
  FiMoreHorizontal,
  FiSettings,
  FiX,
  FiArrowUp,
  FiArrowDown,
  FiArrowRight,
  FiBookOpen,
  FiEdit2,
  FiClock,
  FiCopy,
  FiLink,
  FiEye,
  FiFileText,
  FiCornerUpRight
} from 'react-icons/fi';
import StudioDialog from './StudioDialog';
import ui from './ArticleStudio.module.css';
import s from './DesktopArticleLibrary.module.css';

const editor = (a, preview = false) => ({
  pathname: '/admin/articles/new',
  query: { id: a.id, ...(preview ? { view: 'preview' } : {}) }
});
const modes = ['Comfortable', 'Compact', 'Preview'];
const prefs = 'article-library-desktop-v1';

function SyncStatus({ loading, synced, failure, retry }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.max(0, Math.floor((now - synced) / 60000));
  return (
    <div className={s.sync}>
      <span role='status'>
        {failure
          ? 'Notion unavailable'
          : loading
            ? 'Refreshing…'
            : minutes < 1
              ? 'Synced just now'
              : 'Synced ' + minutes + ' min ago'}
      </span>
      <button aria-label='Refresh from Notion' title='Refresh from Notion' disabled={loading} onClick={retry}>
        <FiRefreshCw />
      </button>
    </div>
  );
}

function Cover({ item }) {
  const [failed, setFailed] = useState(false);
  if (!failed && /^https:\/\//.test(item.coverUrl))
    return <Image unoptimized width={76} height={54} src={item.coverUrl} alt='' onError={() => setFailed(true)} />;
  return (
    <span aria-hidden='true' className={s.fallback}>
      {item.title?.[0] || 'A'}
    </span>
  );
}

function Actions({ item, rename, duplicate, draft, showToast }) {
  const button = useRef(null);
  const panel = useRef(null);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    if (!pos) return;
    function dismiss(e) {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type !== 'keydown' && e.target instanceof Node && button.current?.parentElement.contains(e.target)) return;
      setPos(null);
      if (e.key === 'Escape') {
        e.preventDefault();
        button.current?.focus();
      }
    }
    panel.current?.querySelector('a')?.focus({ preventScroll: true });
    document.addEventListener('keydown', dismiss, true);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('keydown', dismiss, true);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [pos]);
  const act = (fn) => {
    setPos(null);
    button.current?.focus();
    fn(item);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(absoluteUrl('/blog/' + encodeURIComponent(item.slug)));
      showToast('Public link copied');
    } catch {
      showToast('Clipboard unavailable. Open the public article to copy its link.');
    }
  };
  return (
    <div className={s.actions}>
      <button
        ref={button}
        aria-label={'Actions for ' + item.title}
        aria-expanded={!!pos}
        onClick={() => {
          const r = button.current.getBoundingClientRect();
          setPos(
            pos
              ? null
              : {
                  right: window.innerWidth - r.right,
                  ...(window.innerHeight - r.bottom >= 324 || window.innerHeight - r.bottom > r.top
                    ? { top: r.bottom + 4, maxHeight: window.innerHeight - r.bottom - 12 }
                    : { bottom: window.innerHeight - r.top + 4, maxHeight: r.top - 12 })
                }
          );
        }}
      >
        <FiMoreHorizontal />
      </button>
      {pos && (
        <div data-article-menu ref={panel} style={pos} className={s.pop}>
          <Link href={editor(item)}>
            <FiEdit2 />
            Edit article
          </Link>
          <button onClick={() => act(rename)}>
            <FiFileText />
            Rename
          </button>
          <Link href={editor(item, true)}>
            <FiEye />
            Preview
          </Link>
          <Link href={{ pathname: '/admin/articles/recovery', query: { id: item.id } }}>
            <FiClock />
            Version history
          </Link>
          <button onClick={() => act(duplicate)}>
            <FiCopy />
            Duplicate as draft
          </button>
          {item.published && item.slug && (
            <>
              <Link href={'/blog/' + encodeURIComponent(item.slug)} target='_blank' rel='noreferrer'>
                <FiCornerUpRight />
                Open public article
              </Link>
              <button onClick={() => act(copy)}>
                <FiLink />
                Copy public link
              </button>
            </>
          )}
          {item.published && (
            <button onClick={() => act(draft)}>
              <FiBookOpen />
              Move to draft
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function DesktopArticleLibrary({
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
  allVisibleSelected,
  selectAllRef,
  toggleSort,
  ariaSort,
  synced,
  retry,
  openDraft,
  openHistoryDialog,
  selectedArticles,
  selectedPublished,
  showToast
}) {
  const router = useRouter();
  const [mode, setMode] = useState('Comfortable');
  const [shortcuts, setShortcuts] = useState(true);
  const [panel, setPanel] = useState('');
  const [source, setSource] = useState(null);
  const [saving, setSaving] = useState(false);
  const [copyError, setCopyError] = useState('');
  const table = useRef(null);
  const filtered = query || status !== 'all' || category !== 'all';
  const hidden = selected.size - visible.filter((a) => selected.has(a.id)).length;
  const recent = articles
    .filter((a) => !a.published)
    .sort((a, b) => (b.updatedAt || b.updatedDate || '').localeCompare(a.updatedAt || a.updatedDate || ''))[0];
  const tabs = [
    ['all', 'All articles', articles.length],
    ['draft', 'Drafts', articles.length - publishedCount],
    ['published', 'Published', publishedCount]
  ];
  const close = () => setPanel('');
  const clear = () => setSelected(new Set());
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(prefs) || '{}');
      if (modes.includes(saved.mode)) setMode(saved.mode);
      setShortcuts(saved.shortcuts !== false);
    } catch {}
  }, []);
  function savePrefs(next, enabled) {
    setMode(next);
    setShortcuts(enabled);
    try {
      localStorage.setItem(prefs, JSON.stringify({ mode: next, shortcuts: enabled }));
    } catch {
      showToast('Preferences will last until you reload.');
    }
  }
  useEffect(() => {
    const key = (e) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        document.querySelector('dialog[open],[role="dialog"],[data-article-menu]')
      )
        return;
      const el = e.target;
      if (el.isContentEditable || el.closest('input:not([type=checkbox]),textarea,select')) return;
      if (e.key === 'Escape') {
        if (selected.size) clear();
        return;
      }
      if (!shortcuts) return;
      const k = e.key.toLowerCase();
      if (k === '/') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (k === '?') {
        e.preventDefault();
        setPanel('settings');
        return;
      }
      if (k === 'n' && !e.repeat) {
        e.preventDefault();
        router.push('/admin/articles/new');
        return;
      }
      const links = Array.from(table.current?.querySelectorAll('[data-title]') || []);
      if (!links.length) return;
      const current = links.findIndex((link) => link.closest('tr').contains(el));
      if (k === 'j' || k === 'k') {
        e.preventDefault();
        const index =
          current < 0
            ? k === 'j'
              ? 0
              : links.length - 1
            : Math.max(0, Math.min(links.length - 1, current + (k === 'j' ? 1 : -1)));
        links[index].focus();
      } else if (k === ' ' && el.hasAttribute('data-title')) {
        e.preventDefault();
        if (!e.repeat) {
          const id = visible[current].id;
          toggleSelected(id, !selected.has(id));
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  async function duplicate() {
    if (saving) return;
    setSaving(true);
    setCopyError('');
    try {
      const get = await fetch('/api/admin/articles?id=' + encodeURIComponent(source.id));
      if (!get.ok) throw new Error('Could not load the original. Please try again.');
      const data = await get.json();
      const slug =
        (data.slug || 'article').slice(0, 158).replace(/-+$/, '') + '-copy-' + crypto.randomUUID().slice(0, 8);
      const post = await fetch('/api/admin/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          id: undefined,
          title: ('Copy of ' + data.title).slice(0, 180),
          slug,
          category: data.category || 'Uncategorized',
          published: false,
          publicationDate: new Date().toISOString().slice(0, 10)
        })
      });
      const result = await post.json();
      if (!post.ok || !result.article?.id) throw new Error(result.message || 'Could not create the draft.');
      close();
      retry();
      await router.push(editor(result.article));
    } catch (err) {
      setCopyError(err.message);
    } finally {
      setSaving(false);
    }
  }
  const ready = !failure && !loading;
  return (
    <section className={s.root} aria-label='Article library' data-mode={mode}>
      <header className={s.header}>
        <h1>Articles</h1>
        <SyncStatus {...{ loading, synced, failure, retry }} />
        <button
          className={s.icon}
          aria-label='Library settings'
          title='Library settings and keyboard shortcuts'
          onClick={() => setPanel('settings')}
        >
          <FiSettings />
        </button>
        <Link className={ui.primary} href='/admin/articles/new'>
          <FiPlus />
          New article
        </Link>
      </header>
      {ready && recent && (
        <Link className={s.resume} href={editor(recent)}>
          <FiEdit2 />
          <span>Continue writing</span>
          <strong>{recent.title}</strong>
          <FiArrowRight />
        </Link>
      )}
      {failure}
      {loading && <p role='status'>Loading articles from Notion…</p>}
      {ready &&
        (!articles.length ? (
          <div className={s.empty}>
            <h2>Your library is empty</h2>
            <Link className={ui.primary} href='/admin/articles/new'>
              Write your first article
            </Link>
          </div>
        ) : (
          <>
            <div className={s.tools}>
              <div className={s.tabs} role='group' aria-label='Article status'>
                {tabs.map(([v, label, count]) => (
                  <button key={v} aria-pressed={status === v} onClick={() => setFilters({ status: v })}>
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
              <label className={s.search}>
                <FiSearch />
                <input
                  ref={searchRef}
                  type='search'
                  aria-label='Search articles'
                  placeholder='Search articles'
                  value={query}
                  onChange={(e) => setFilters({ q: e.target.value })}
                />
                {shortcuts && <kbd>/</kbd>}
              </label>
              <select
                aria-label='Filter category'
                value={category}
                onChange={(e) => setFilters({ category: e.target.value })}
              >
                <option value='all'>All categories</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            {filtered && (
              <div className={s.filters}>
                <span aria-live='polite'>
                  {visible.length} of {articles.length} articles · Filters saved in the URL
                </span>
                <button onClick={clearFilters}>Clear filters</button>
              </div>
            )}
            {visible.length ? (
              <table ref={table} className={s.table}>
                <thead>
                  <tr>
                    <th>
                      <input
                        type='checkbox'
                        ref={selectAllRef}
                        aria-label='Select all visible articles'
                        checked={allVisibleSelected}
                        onChange={(e) => {
                          const next = new Set(selected);
                          visible.forEach((a) => (e.target.checked ? next.add(a.id) : next.delete(a.id)));
                          setSelected(next);
                        }}
                      />
                    </th>
                    {Object.entries({
                      title: 'Article',
                      status: 'Status',
                      category: 'Category',
                      updated: 'Updated'
                    }).map(([v, label]) => (
                      <th key={v} aria-sort={ariaSort(v)}>
                        <button onClick={() => toggleSort(v)}>
                          {label}
                          {v === sort && (direction === 1 ? <FiArrowUp /> : <FiArrowDown />)}
                        </button>
                      </th>
                    ))}
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((a) => (
                    <tr key={a.id} data-selected={selected.has(a.id)}>
                      <td>
                        <input
                          aria-label={'Select ' + a.title}
                          type='checkbox'
                          checked={selected.has(a.id)}
                          onChange={(e) => toggleSelected(a.id, e.target.checked)}
                        />
                      </td>
                      <td>
                        <div className={s.titleCell}>
                          {mode === 'Preview' && <Cover item={a} />}
                          <div>
                            <Link data-title href={editor(a)}>
                              {a.title || 'Untitled'}
                            </Link>
                            <small>{a.category}</small>
                            {mode === 'Preview' && a.description && <p>{a.description}</p>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={s.badge} data-live={a.published}>
                          {a.published ? 'Published' : 'Draft'}
                        </span>
                      </td>
                      <td>{a.category || '—'}</td>
                      <td>
                        <time dateTime={a.updatedDate || undefined} title={a.updatedAt || a.updatedDate}>
                          {formatUpdated(a.updatedDate)}
                          {a.updatedDate && a.updatedDate.slice(0, 4) !== String(new Date().getFullYear())
                            ? ' ' + a.updatedDate.slice(0, 4)
                            : ''}
                        </time>
                      </td>
                      <td>
                        <Actions
                          item={a}
                          rename={openRename}
                          duplicate={(item) => {
                            setSource(item);
                            setCopyError('');
                            setPanel('duplicate');
                          }}
                          draft={openDraft}
                          showToast={showToast}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className={s.empty}>
                <h2>No matching articles</h2>
                <p>Try a different title, category or status.</p>
              </div>
            )}
            {selected.size > 0 && (
              <div className={s.bulk}>
                <button onClick={() => setPanel('selection')}>
                  {selected.size} selected{hidden ? ' · ' + hidden + ' hidden' : ''} · Review
                </button>
                <button
                  disabled={!selectedPublished.length}
                  title={!selectedPublished.length ? 'All selected articles are drafts' : undefined}
                  onClick={() => openDraft()}
                >
                  Move to draft
                </button>
                <button onClick={() => openHistoryDialog('history')}>Clear version history</button>
                <button aria-label='Clear selection' onClick={clear}>
                  <FiX />
                </button>
              </div>
            )}
          </>
        ))}
      <StudioDialog open={panel === 'selection'} title='Selected articles' onClose={close}>
        {selectedArticles.map((a) => (
          <div key={a.id} className={s.choice}>
            <span>{a.title}</span>
            <button
              className={ui.button}
              onClick={() => {
                toggleSelected(a.id, false);
                if (selected.size === 1) close();
              }}
            >
              Deselect
            </button>
          </div>
        ))}
      </StudioDialog>
      <StudioDialog open={panel === 'settings'} title='Library settings' onClose={close}>
        <div className={s.settings}>
          <label>
            Display density
            <select value={mode} onChange={(e) => savePrefs(e.target.value, shortcuts)}>
              {modes.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            <input type='checkbox' checked={shortcuts} onChange={(e) => savePrefs(mode, e.target.checked)} /> Keyboard
            shortcuts
          </label>
          <p>
            / Search · N New article · J / K Next or previous article · Enter Open focused title · Space Select · Esc
            Clear selection · ? Settings
          </p>
          <button
            className={ui.button}
            disabled={!ready}
            onClick={() => {
              close();
              openHistoryDialog('historyAll');
            }}
          >
            Clear all version history…
          </button>
        </div>
      </StudioDialog>
      <StudioDialog
        open={panel === 'duplicate'}
        busy={saving}
        title='Duplicate as draft?'
        onClose={close}
        actions={
          <>
            <button disabled={saving} className={ui.button} onClick={close}>
              Cancel
            </button>
            <button disabled={saving} className={ui.primary} onClick={duplicate}>
              {saving ? 'Creating…' : 'Create draft'}
            </button>
          </>
        }
      >
        <p>
          Create an unpublished copy of “{source?.title}” from the saved Notion version, with a new URL. Uploaded cover
          files and version history stay with the original.
        </p>
        {copyError && <p role='alert'>{copyError}</p>}
      </StudioDialog>
    </section>
  );
}
