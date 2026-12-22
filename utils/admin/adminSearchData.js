// Data for the admin search (components/admin/AdminSpatialPalette.jsx): real articles, issues and
// books, cached across opens, plus ranking and recently opened items. Browser-only.
import { BOOK_SHELVES, getBookCoverSrc } from '@utils/books/bookService';

const STALE_MS = 60 * 1000;
const RECENT_KEY = 'sb_admin_search_recent';
const RECENT_MAX = 6;

const BOOK_STATUS = {
  wishlist: 'Wishlist',
  shelved: 'On shelf',
  queued: 'Queued',
  reading: 'Reading',
  completed: 'Completed',
  reference: 'Reference'
};
const shelfLabel = (id) => BOOK_SHELVES.find((s) => s.id === id)?.label || '';

const getJson = async (url) => {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false)
    throw new Error(payload?.error?.message || payload?.message || `Request failed (${response.status}).`);
  return payload;
};

// ─── sources ─────────────────────────────────────────────────────────────────
const SOURCES = {
  articles: {
    label: 'Articles',
    load: async () => {
      const { articles = [] } = await getJson('/api/admin/articles');
      return articles.map((a) => ({
        kind: 'article',
        id: a.id,
        title: a.title || 'Untitled article',
        subtitle: [a.published ? 'Published' : 'Draft', a.category, a.updatedDate && `edited ${a.updatedDate}`]
          .filter(Boolean)
          .join(' · '),
        status: a.published ? 'Published' : 'Draft',
        keywords: [a.category, ...(a.tags || [])].filter(Boolean).join(' '),
        href: `/admin/articles/new?id=${encodeURIComponent(a.id)}`
      }));
    }
  },
  issues: {
    label: 'Issues',
    load: async () => {
      const { projects = [] } = await getJson('/api/issueboard/projects');
      const lists = await Promise.all(
        projects.map((p) =>
          getJson(`/api/issueboard/issues?projectKey=${encodeURIComponent(p.key)}`)
            .then((r) => r.issues || [])
            .catch(() => [])
        )
      );
      return lists.flat().map((i) => ({
        kind: 'issue',
        id: i.key,
        key: i.key,
        title: i.title,
        subtitle: [
          i.status?.name,
          i.type && i.type.charAt(0).toUpperCase() + i.type.slice(1),
          i.archivedAt && 'Archived'
        ]
          .filter(Boolean)
          .join(' · '),
        status: i.status?.name || '',
        archived: Boolean(i.archivedAt),
        keywords: (i.labels || []).map((l) => l.name).join(' '),
        href: `/admin/issues/${encodeURIComponent(i.key)}`
      }));
    }
  },
  books: {
    label: 'Books',
    load: async () => {
      const { books = [] } = await getJson('/api/admin/books');
      return books.map((b) => {
        const pages = Number(b.totalPages || b.pages) || 0;
        const progress = b.status === 'reading' && pages ? ` · page ${b.currentPage || 0} of ${pages}` : '';
        const progressPercent = pages > 0 ? Math.min(100, Math.round(((b.currentPage || 0) / pages) * 100)) : null;
        const format = b.format && b.format !== 'physical' ? b.format : 'Print';
        return {
          kind: 'book',
          id: b.id,
          title: b.title,
          author: b.author || '',
          coverUrl: getBookCoverSrc(b),
          coverColor: b.coverColor || '',
          publishedYear: b.publishedYear || '',
          progressPercent,
          // Format and year tell duplicate copies apart.
          subtitle: [b.author, `${BOOK_STATUS[b.status] || b.status}${progress}`, format, b.publishedYear]
            .filter(Boolean)
            .join(' · '),
          status: BOOK_STATUS[b.status] || '',
          keywords: [shelfLabel(b.shelf), b.genre, ...(Array.isArray(b.keyThemes) ? b.keyThemes : [])]
            .filter(Boolean)
            .join(' '),
          href: `/admin/books/${encodeURIComponent(b.id)}`
        };
      });
    }
  }
};
export const SOURCE_KEYS = Object.keys(SOURCES);
export const sourceLabel = (key) => SOURCES[key].label;

// Module-level cache shared by every open of the palette (and every page using it). Replaced, never
// mutated, so useSyncExternalStore sees each change.
let cache = Object.fromEntries(SOURCE_KEYS.map((k) => [k, { items: [], state: 'idle', error: '', loadedAt: 0 }]));
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export const subscribeSearchData = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getSearchSnapshot = () => cache;

/** Loads a source unless it is fresh; keeps showing cached items while refreshing. */
export const loadSource = async (key, { force = false } = {}) => {
  const entry = cache[key];
  if (entry.state === 'loading') return;
  if (!force && entry.state === 'ready' && Date.now() - entry.loadedAt < STALE_MS) return;
  const set = (next) => {
    cache = { ...cache, [key]: next };
  };
  set({ ...entry, state: entry.items.length ? 'refreshing' : 'loading', error: '' });
  emit();
  try {
    const items = await SOURCES[key].load();
    set({ items, state: 'ready', error: '', loadedAt: Date.now() });
  } catch (error) {
    set({ ...cache[key], state: 'error', error: error.message || 'Could not load.' });
  }
  emit();
};
export const loadAllSources = (options) => Promise.all(SOURCE_KEYS.map((k) => loadSource(k, options)));

// ─── ranking ─────────────────────────────────────────────────────────────────
const PREFIXES = { a: 'articles', i: 'issues', b: 'books' };

/** "b: rust" -> { scope: 'books', text: 'rust' } */
export const parseQuery = (raw) => {
  const match = String(raw || '').match(/^\s*([aib]):\s*(.*)$/i);
  return match ? { scope: PREFIXES[match[1].toLowerCase()], text: match[2].trim() } : { scope: null, text: raw.trim() };
};

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Letters of `q` appear in order in `s` (typo-tolerant fallback); returns a compactness score or 0. */
const subsequence = (s, q) => {
  let pos = -1;
  let first = -1;
  for (const ch of q) {
    pos = s.indexOf(ch, pos + 1);
    if (pos < 0) return 0;
    if (first < 0) first = pos;
  }
  const span = pos - first + 1;
  return span <= q.length * 2 ? 10 : 0;
};

/** Score an item for a query: exact key > title prefix > word start > anywhere > details > fuzzy. 0 = no match. */
export const scoreItem = (item, query) => {
  const q = norm(query);
  if (!q) return 1;
  const title = norm(item.title);
  const key = norm(item.key);
  if (key && key === q) return 1000;
  if (key && key.startsWith(q)) return 800;
  if (title === q) return 700;
  if (title.startsWith(q)) return 600;
  const words = q.split(/\s+/).filter(Boolean);
  const hay = `${title} ${norm(item.subtitle)} ${norm(item.keywords)}`;
  if (words.every((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title)))
    return 450;
  if (title.includes(q)) return 300;
  if (words.every((w) => hay.includes(w))) return 150 - (item.archived ? 50 : 0);
  const fuzzy = q.length >= 3 ? subsequence(title, q.replace(/\s+/g, '')) : 0;
  return fuzzy;
};

// ─── recents ─────────────────────────────────────────────────────────────────
export const readRecents = () => {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};
export const rememberRecent = (item) => {
  if (!item?.href || !['article', 'issue', 'book'].includes(item.kind)) return;
  const entry = {
    kind: item.kind,
    id: item.id,
    key: item.key,
    title: item.title,
    subtitle: item.subtitle,
    href: item.href
  };
  try {
    const next = [entry, ...readRecents().filter((r) => r.href !== entry.href)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore: recents just won't be remembered
  }
};

// ─── platform ────────────────────────────────────────────────────────────────
export const isMacPlatform = () =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
export const shortcutLabel = (key) => (isMacPlatform() ? `⌘${key}` : `Ctrl ${key}`);

/** Opens the admin search from anywhere (header trigger, rail button, other pages). */
export const OPEN_SEARCH_EVENT = 'admin-search:open';
export const openAdminSearch = (detail) => window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { detail }));
