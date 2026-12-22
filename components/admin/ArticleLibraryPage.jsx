import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import DesktopArticleLibrary from './DesktopArticleLibrary';
import MobileArticleLibrary from './MobileArticleLibrary';
import StudioDialog from './StudioDialog';
import { clearAllLocalHistory, clearLocalHistory, historyKey, countLocalVersions } from '@utils/articleHistory';
import styles from './ArticleStudio.module.css';

const STATUS_FILTERS = [
  ['all', 'All articles'],
  ['draft', 'Drafts'],
  ['published', 'Published']
];
const STATUSES = STATUS_FILTERS.map(([value]) => value);
const CHUNK = 25;

const formatUpdated = (value) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—';

const sortValue = (article, sort) => {
  if (sort === 'status') return article.published ? 'published' : 'draft';
  if (sort === 'updated') return article.updatedAt || article.updatedDate || '';
  return String(article[sort] || '').toLowerCase();
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

async function fetchLibrary(signal) {
  const response = await fetch('/api/admin/articles', { signal });
  if (!response.ok) throw new Error(String(response.status));
  const result = await response.json();
  if (!Array.isArray(result.articles)) throw new Error('Invalid catalog');
  return { articles: result.articles, syncedAt: Date.now() };
}

export default function ArticleLibraryPage({ mobile, adminEmail }) {
  const router = useRouter();
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [attempt, retry] = React.useReducer((n) => n + 1, 0);
  const [selected, setSelected] = useState(() => new Set());
  const [sort, setSort] = useState('updated');
  const [direction, setDirection] = useState(-1);
  const [renaming, setRenaming] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [dialog, setDialog] = useState(null); // 'draft' | 'history' | 'historyAll'
  const [historyCounts, setHistoryCounts] = useState(null);
  const [synced, setSynced] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [ack, setAck] = useState(false);
  const historyRequest = useRef(0);
  const [unresolved, setUnresolved] = useState([]);
  const [singleDraft, setSingleDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const searchRef = useRef(null);
  const toastTimer = useRef(null);

  // Filters live in the URL so a filtered view can be reloaded or shared.
  // Keep the controlled search field responsive while shallow navigation settles.
  const [pendingFilters, setPendingFilters] = useState(null);
  const filters = pendingFilters ?? router.query;
  const status = STATUSES.includes(filters.status) ? filters.status : 'all';
  const query = typeof filters.q === 'string' ? filters.q : '';
  const category = typeof filters.category === 'string' ? filters.category : 'all';

  const setFilters = useCallback(
    (next) => {
      const merged = { status, q: query, category, ...next };
      const params = {};
      if (merged.status !== 'all') params.status = merged.status;
      if (merged.q) params.q = merged.q;
      if (merged.category !== 'all') params.category = merged.category;
      setPendingFilters(merged);
      const settle = () => setPendingFilters((current) => (current === merged ? null : current));
      router
        .replace({ pathname: router.pathname, query: params }, undefined, { shallow: true, scroll: false })
        .then(settle, settle);
      if (mobile) setSelected(new Set());
    },
    [router, status, query, category, mobile]
  );

  const showToast = (message) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3500);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    const controller = new AbortController();
    fetchLibrary(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setArticles(result.articles);
        const currentIds = new Set(result.articles.map((a) => a.id));
        setSelected((prev) => new Set([...prev].filter((id) => currentIds.has(id))));
        setSynced(result.syncedAt);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error.message === '401' ? 'auth' : 'load');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const onKey = (event) => {
      if (mobile && event.key === '/' && !event.target.closest('dialog,input,textarea,select,[contenteditable]')) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobile]);

  const categories = useMemo(
    () => [...new Set(articles.map((article) => article.category).filter(Boolean))].sort(),
    [articles]
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return articles
      .filter(
        (article) =>
          (status === 'all' || (status === 'published') === Boolean(article.published)) &&
          (category === 'all' || article.category === category) &&
          `${article.title || ''} ${article.category || ''}`.toLowerCase().includes(needle)
      )
      .sort((a, b) => sortValue(a, sort).localeCompare(sortValue(b, sort)) * direction);
  }, [articles, status, category, query, sort, direction]);

  const publishedCount = articles.filter((article) => article.published).length;
  const selectedArticles = articles.filter((article) => selected.has(article.id));
  const selectedPublished = selectedArticles.filter((article) => article.published);
  const draftTargets =
    dialog === 'retryDraft'
      ? articles.filter((a) => unresolved.includes(a.id) && a.published)
      : singleDraft
        ? [singleDraft]
        : selectedPublished;
  const allVisibleSelected = visible.length > 0 && visible.every((article) => selected.has(article.id));
  const someVisibleSelected = visible.some((article) => selected.has(article.id));
  const selectAllRef = useRef(null);
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [someVisibleSelected, allVisibleSelected, mobile]);

  const toggleSort = (column) => {
    setDirection(sort === column ? -direction : 1);
    setSort(column);
  };
  const toggleSelected = (id, checked) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  const openRename = (article) => {
    setRenaming(article);
    setRenameValue(article.title || '');
  };

  const submitRename = async (event) => {
    event.preventDefault();
    const title = renameValue.trim();
    if (!title || !renaming || busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/admin/article-library', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rename', id: renaming.id, title })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not rename the article.');
      setArticles((current) => current.map((entry) => (entry.id === renaming.id ? { ...entry, title } : entry)));
      setRenaming(null);
      showToast('Title updated in Notion');
    } catch (error) {
      showToast(error.message);
    } finally {
      setBusy(false);
    }
  };

  const openDraft = (article = null) => {
    setSingleDraft(article);
    setDialog('draft');
  };
  const confirmMoveToDraft = async () => {
    const ids = draftTargets.map((a) => a.id);
    if (!ids.length || busy) return;
    setBusy(true);
    const pending = new Set(ids);
    try {
      for (let index = 0; index < ids.length; index += CHUNK) {
        const batch = ids.slice(index, index + CHUNK);
        const response = await fetch('/api/admin/article-library', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'unpublish', ids: batch })
        });
        const result = await response.json();
        if (!Array.isArray(result.moved)) throw new Error('Unknown outcome');
        const moved = new Set(result.moved);
        for (const id of batch) if (moved.has(id)) pending.delete(id);
        setArticles((current) => current.map((a) => (moved.has(a.id) ? { ...a, published: false } : a)));
      }
    } catch {
      // The server may have completed a write before the connection dropped.
      try {
        const result = await fetchLibrary();
        for (const row of result.articles) if (!row.published) pending.delete(row.id);
        setArticles(
          result.articles.map((a) => (ids.includes(a.id) && !pending.has(a.id) ? { ...a, published: false } : a))
        );
        setSynced(result.syncedAt);
      } catch {
        /* Keep the uncertain rows available for retry. */
      }
    } finally {
      setBusy(false);
      setDialog(null);
      setSingleDraft(null);
      setSelected((current) => new Set([...current].filter((id) => !ids.includes(id) || pending.has(id))));
      setUnresolved([...pending]);
      showToast(
        plural(ids.length - pending.size, 'article') +
          ' moved to drafts' +
          (pending.size ? ' · ' + pending.size + ' unresolved' : '')
      );
    }
  };

  const openHistoryDialog = async (kind) => {
    const request = ++historyRequest.current;
    setAck(false);
    setHistoryCounts(null);
    setHistoryError('');
    setDialog(kind);
    try {
      const response = await fetch('/api/admin/article-snapshots');
      const { counts } = await response.json();
      if (
        !response.ok ||
        !counts ||
        typeof counts !== 'object' ||
        Array.isArray(counts) ||
        Object.values(counts).some((n) => !Number.isSafeInteger(n) || n < 0)
      )
        throw new Error();
      const ids = kind === 'historyAll' ? null : selectedArticles.map((a) => a.id);
      const server = (ids ? ids.map((id) => counts[id] || 0) : Object.values(counts)).reduce((sum, n) => sum + n, 0);
      const local = countLocalVersions(window.localStorage, adminEmail, ids);
      if (request === historyRequest.current) setHistoryCounts({ server, local });
    } catch {
      if (request === historyRequest.current)
        setHistoryError('Couldn’t verify saved versions. Clearing is disabled until both counts are available.');
    }
  };
  const canClear =
    historyCounts &&
    historyCounts.server + historyCounts.local > 0 &&
    (dialog !== 'historyAll' || ack) &&
    !historyError;
  const selectionSummary = selectedArticles.map((a) => a.title || 'Untitled').join(', ');
  const confirmClearHistory = async () => {
    if (!canClear || busy) return;
    setBusy(true);
    try {
      let deleted = 0;
      if (dialog === 'historyAll') {
        const response = await fetch('/api/admin/article-snapshots', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ all: true })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Could not clear version history.');
        deleted = result.deleted;
        deleted += clearAllLocalHistory(window.localStorage, adminEmail);
      } else {
        const keys = selectedArticles.map((article) => article.id);
        for (let index = 0; index < keys.length; index += 200) {
          const response = await fetch('/api/admin/article-snapshots', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ articleKeys: keys.slice(index, index + 200) })
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.message || 'Could not clear version history.');
          deleted += result.deleted;
        }
        deleted += historyCounts.local;
        keys.forEach((id) => clearLocalHistory(window.localStorage, historyKey(adminEmail, id)));
      }
      setSelected(new Set());
      setDialog(null);
      showToast(`Version history cleared (${plural(deleted, 'saved version')} removed). Your articles are untouched.`);
    } catch (error) {
      setHistoryError(error.message + ' Verify the remaining versions before retrying.');
    } finally {
      setBusy(false);
    }
  };

  const ariaSort = (column) => (sort === column ? (direction === 1 ? 'ascending' : 'descending') : 'none');

  const failure = loadError && (
    <div className={styles.emptyState} role='alert'>
      {loadError === 'auth' ? (
        <>
          Your session expired.
          <br />
          <Link className={styles.primary} href='/admin/login'>
            Sign in again
          </Link>
        </>
      ) : (
        <>
          We couldn’t load your articles.
          <br />
          <button className={styles.button} onClick={retry}>
            Retry
          </button>
        </>
      )}
    </div>
  );
  const clearFilters = () => setFilters({ status: 'all', q: '', category: 'all' });
  return (
    <div className={styles.studio} aria-label='Article library'>
      {unresolved.length > 0 && (
        <div className={styles.notice} role='alert'>
          {unresolved.length} publication changes need verification.
          <button
            className={styles.button}
            onClick={() => {
              setSingleDraft(null);
              setDialog('retryDraft');
            }}
          >
            Review and retry
          </button>
          <button className={styles.button} onClick={() => setUnresolved([])}>
            Dismiss
          </button>
        </div>
      )}
      {mobile ? (
        <MobileArticleLibrary
          {...{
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
            publishedCount
          }}
          onSort={(key, order) => {
            setSort(key);
            setDirection(order);
          }}
          onDraft={() => openDraft()}
          canMove={selectedPublished.length > 0}
          onHistory={openHistoryDialog}
        />
      ) : (
        <DesktopArticleLibrary
          {...{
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
          }}
        />
      )}
      <StudioDialog
        open={renaming !== null}
        title='A better title'
        busy={busy}
        onClose={() => setRenaming(null)}
        actions={
          <>
            <button type='button' className={styles.button} disabled={busy} onClick={() => setRenaming(null)}>
              Cancel
            </button>
            <button
              type='submit'
              form='rename-article-form'
              className={styles.primary}
              disabled={busy || !renameValue.trim()}
            >
              {busy ? 'Saving…' : 'Save title'}
            </button>
          </>
        }
      >
        <form id='rename-article-form' className={styles.dialogField} onSubmit={submitRename}>
          <label htmlFor='rename-article-title'>Article title</label>
          <input
            id='rename-article-title'
            required
            maxLength={180}
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
          />
          <p className={styles.hint} style={{ marginTop: 12 }}>
            Renaming an article leaves its existing URL unchanged.
          </p>
        </form>
      </StudioDialog>

      <StudioDialog
        open={dialog === 'draft' || dialog === 'retryDraft'}
        title='Move articles to draft?'
        busy={busy}
        onClose={() => setDialog(null)}
        actions={
          <>
            <button type='button' className={styles.button} disabled={busy} onClick={() => setDialog(null)}>
              Keep published
            </button>
            <button
              type='button'
              className={styles.primary}
              disabled={busy || draftTargets.length === 0}
              onClick={confirmMoveToDraft}
            >
              {busy ? 'Moving…' : 'Move to draft'}
            </button>
          </>
        }
      >
        <p style={{ maxHeight: '25vh', overflow: 'auto' }}>{draftTargets.map((a) => a.title).join(', ')}</p>
        <p>
          {draftTargets.length
            ? `${plural(draftTargets.length, 'published article')} will be removed from the public site. Your writing is preserved in Notion.`
            : 'All selected articles are already drafts. Their content will stay unchanged.'}
        </p>
      </StudioDialog>

      <StudioDialog
        open={dialog === 'history' || dialog === 'historyAll'}
        title={dialog === 'historyAll' ? 'Clear all version history?' : 'Clear version history?'}
        busy={busy}
        onClose={() => setDialog(null)}
        actions={
          <>
            <button type='button' className={styles.button} disabled={busy} onClick={() => setDialog(null)}>
              Keep history
            </button>
            <button
              type='button'
              className={`${styles.primary} ${styles.dangerButton}`}
              disabled={busy || !canClear}
              onClick={confirmClearHistory}
            >
              {busy ? 'Clearing…' : 'Clear history'}
            </button>
          </>
        }
      >
        {historyError ? (
          <div role='alert'>
            {historyError}{' '}
            <button className={styles.button} onClick={() => openHistoryDialog(dialog)}>
              Retry
            </button>
          </div>
        ) : historyCounts ? (
          <>
            <p>Saved versions in the database · {historyCounts.server}</p>
            <p>Saved on this device · {historyCounts.local}</p>
            {dialog === 'historyAll' ? (
              <label>
                <input type='checkbox' checked={ack} onChange={(e) => setAck(e.target.checked)} /> I understand this
                permanently clears version history for every article.
              </label>
            ) : (
              <p style={{ maxHeight: '25vh', overflow: 'auto' }}>Permanently clear history for {selectionSummary}?</p>
            )}
          </>
        ) : (
          <p>Checking saved versions…</p>
        )}
        <div className={styles.dialogNote}>
          Your articles, your Notion pages, and any current working drafts are not affected. Only the saved-version
          history used for recovery is removed. Copies on other devices are not touched.
        </div>
      </StudioDialog>

      {toast && (
        <div className={styles.toast} role='status'>
          {toast}
        </div>
      )}
    </div>
  );
}
