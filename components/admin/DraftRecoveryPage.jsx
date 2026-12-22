import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FiArrowLeft, FiArrowRight, FiChevronDown, FiChevronUp, FiClock, FiWifiOff, FiX } from 'react-icons/fi';
import StudioDialog from './StudioDialog';
import AdminMobileNav from './AdminMobileNav';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import { diffWords } from './wordDiff';
import {
  articleTags,
  draftKey,
  emptyArticle,
  formFingerprint,
  readArticleDraft,
  writeArticleDraft
} from '@utils/articleDraft';
import { addLocalSnapshot, clearLocalHistory, historyKey, readLocalHistory, stripCover } from '@utils/articleHistory';
import styles from './ArticleStudio.module.css';

const COMPARABLE = ['title', 'slug', 'description', 'coverUrl', 'publicationDate', 'category', 'tags', 'markdown'];
const METADATA_FIELDS = [
  ['title', 'Title'],
  ['slug', 'Slug'],
  ['description', 'Description'],
  ['category', 'Category'],
  ['tags', 'Tags'],
  ['publicationDate', 'Date'],
  ['coverUrl', 'Cover']
];

// Unchanged stretches longer than this collapse in Compare, keeping a little context either side.
const COLLAPSE_WORDS = 60;
const CONTEXT_WORDS = 20;
// On a phone the list of earlier versions starts short; "Show older" reveals the rest.
const PHONE_EARLIER_LIMIT = 3;

const comparable = (form) =>
  formFingerprint(
    Object.fromEntries(
      COMPARABLE.map((field) => [
        field,
        field === 'tags' ? articleTags(form[field] || '').join(',') : form[field] || ''
      ])
    )
  );

const notionToForm = (article) => ({
  ...emptyArticle(),
  ...Object.fromEntries(
    Object.keys(emptyArticle()).map((field) => [
      field,
      field === 'tags' ? (article.tags || []).join(', ') : (article[field] ?? emptyArticle()[field])
    ])
  ),
  coverUpload: null,
  coverCredit: null
});

const wordCount = (text) => (text || '').match(/\S+/g)?.length || 0;

const validDate = (iso) => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
};

const dayOffset = (date) =>
  Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000);

const clock = (date) => date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayMonth = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// "Today, 14:20" / "Yesterday, 14:20" / "15 Dec, 14:20": for list rows and headings.
const formatWhen = (iso) => {
  const date = validDate(iso);
  if (!date) return 'Time not recorded';
  const days = dayOffset(date);
  if (days === 0) return `Today, ${clock(date)}`;
  if (days === 1) return `Yesterday, ${clock(date)}`;
  return `${dayMonth(date)}, ${clock(date)}`;
};

// "today at 14:20" / "15 Dec at 14:20": for use inside a sentence (month keeps its capital).
const whenPhrase = (iso) => {
  const date = validDate(iso);
  if (!date) return 'an unrecorded time';
  const days = dayOffset(date);
  if (days === 0) return `today at ${clock(date)}`;
  if (days === 1) return `yesterday at ${clock(date)}`;
  return `${dayMonth(date)} at ${clock(date)}`;
};

const SERVER_NAMES = {
  notion_saved: 'Saved to Notion',
  published: 'Published',
  restored: 'Restored an earlier version'
};
const LOCAL_NAMES = {
  before_restore: 'Draft before a restore',
  set_aside: 'Draft set aside for Notion',
  local: 'Autosave on this device'
};

const snippet = (text, length = 110) => {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > length ? `${clean.slice(0, length).trim()}…` : clean;
};

// First readable line of a markdown body, with heading/list/quote markers removed.
const firstLine = (markdown) => {
  const line = (markdown || '')
    .split('\n')
    .map((value) => value.replace(/^\s*(#{1,6}\s+|[-*+]\s+|>\s*|\d+\.\s+)/, '').trim())
    .find(Boolean);
  return snippet(line, 90);
};

// First sentence of an added run, so the banner can quote what is actually new.
const firstSentence = (text) => {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  const match = clean.match(/^.{12,}?[.!?](\s|$)/);
  return snippet(match ? match[0] : clean, 120);
};

const signedWords = (delta) => {
  if (!delta) return 'same length';
  return `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('en-GB')} words`;
};

const isQuotaError = (error) =>
  error?.name === 'QuotaExceededError' || error?.code === 22 || /quota/i.test(error?.message || '');

// Groups the word diff into runs, collapses long unchanged runs, and numbers each change for navigation.
const buildRuns = (parts) => {
  const runs = [];
  parts.forEach((part) => {
    const last = runs[runs.length - 1];
    if (last && last.type === part.type) last.value += part.value;
    else runs.push({ type: part.type, value: part.value });
  });
  let change = -1;
  let inChange = false;
  runs.forEach((run) => {
    if (run.type === 'same') {
      inChange = false;
      return;
    }
    if (!inChange) change += 1;
    inChange = true;
    run.change = change;
  });
  return { runs, changeCount: change + 1 };
};

const takeWords = (value, count, fromEnd) => {
  const tokens = value.match(/\S+|\s+/g) || [];
  const ordered = fromEnd ? [...tokens].reverse() : tokens;
  const kept = [];
  let words = 0;
  for (const token of ordered) {
    if (/\S/.test(token)) {
      if (words === count) break;
      words += 1;
    }
    kept.push(token);
  }
  return (fromEnd ? kept.reverse() : kept).join('');
};

// Side-by-side compare lines up paragraphs (LCS over paragraphs), then pairs each removed paragraph with
// the added one in the same spot and word-diffs the pair, so each column reads as its own version.
const splitParagraphs = (text) =>
  (text || '')
    .split(/\n{2,}/)
    .map((value) => value.trim())
    .filter(Boolean);

const buildSplitRows = (before, after) => {
  const a = splitParagraphs(before);
  const b = splitParagraphs(after);
  const ops = [];
  if (a.length * b.length > 4_000_000) {
    a.forEach((text) => ops.push({ type: 'removed', text }));
    b.forEach((text) => ops.push({ type: 'added', text }));
  } else {
    const width = b.length + 1;
    const table = new Uint32Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--)
        table[i * width + j] =
          a[i] === b[j]
            ? table[(i + 1) * width + j + 1] + 1
            : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        ops.push({ type: 'same', text: a[i] });
        i++;
        j++;
      } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) ops.push({ type: 'removed', text: a[i++] });
      else ops.push({ type: 'added', text: b[j++] });
    }
    while (i < a.length) ops.push({ type: 'removed', text: a[i++] });
    while (j < b.length) ops.push({ type: 'added', text: b[j++] });
  }
  const rows = [];
  let removed = [];
  let added = [];
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      const left = removed[k] ?? null;
      const right = added[k] ?? null;
      rows.push({ type: 'change', left, right, parts: left && right ? diffWords(left, right) : null });
    }
    removed = [];
    added = [];
  };
  ops.forEach((op) => {
    if (op.type === 'removed') removed.push(op.text);
    else if (op.type === 'added') added.push(op.text);
    else {
      flush();
      const last = rows[rows.length - 1];
      if (last?.type === 'same') last.items.push(op.text);
      else rows.push({ type: 'same', items: [op.text] });
    }
  });
  flush();
  let change = 0;
  rows.forEach((row) => {
    if (row.type === 'change') row.change = change++;
  });
  return { rows, changeCount: change };
};

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] focus-visible:outline-offset-2';

const MARKDOWN_COMPONENTS = {
  // Links in a saved version are for reading, not leaving the recovery page mid-decision.
  a: ({ children, href }) => (
    <a href={href} target='_blank' rel='noreferrer noopener'>
      {children}
    </a>
  ),
  img: ({ alt }) => <span className={styles.revisionImage}>Image{alt ? `: ${alt}` : ''}</span>
};

export default function DraftRecoveryPage({ adminEmail, mobile = false }) {
  const router = useRouter();
  const rawId = router.query.id;
  const articleId = typeof rawId === 'string' ? rawId : Array.isArray(rawId) ? rawId[0] || '' : '';
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null); // { kind: 'auth' | 'missing' | 'general', message }
  const [notion, setNotion] = useState(null);
  const [localDraft, setLocalDraft] = useState(null);
  const [serverSnapshots, setServerSnapshots] = useState([]);
  const [serverHistoryError, setServerHistoryError] = useState('');
  const [localSnapshots, setLocalSnapshots] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [view, setView] = useState('read');
  const [compareBase, setCompareBase] = useState('working'); // 'working' | 'notion'
  const [online, setOnline] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [dialog, setDialog] = useState(null); // 'restore' | 'clear'
  const [busy, setBusy] = useState(false);
  const [justRestored, setJustRestored] = useState(false);
  const [toast, setToast] = useState(null); // { message, undo? }
  const [reload, setReload] = useState(0);
  const [showOlder, setShowOlder] = useState(false);
  const [expandedRuns, setExpandedRuns] = useState(() => new Set());
  const [activeChange, setActiveChange] = useState(-1);
  const [compareLayout, setCompareLayout] = useState('inline'); // 'inline' | 'split' (split is desktop-only)
  const openRestoredRef = useRef(null);
  const snapshotRefs = useRef({});
  const changeRefs = useRef({});
  const toastTimerRef = useRef(null);
  const key = draftKey(adminEmail, articleId);
  const versionsKey = historyKey(adminEmail, articleId);

  // Plain messages fade; messages that offer Undo stay until dismissed, so there is time to use it.
  const showToast = useCallback((message, undo) => {
    setToast({ message, undo });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = undo ? null : window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    },
    []
  );

  useEffect(() => {
    if (justRestored) openRestoredRef.current?.focus();
  }, [justRestored]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    if (!router.isReady) return undefined;
    const controller = new AbortController();
    const load = async () => {
      setLoaded(false);
      setError(null);
      setServerHistoryError('');
      try {
        try {
          setLocalDraft(readArticleDraft(window.localStorage, key));
        } catch {
          setLocalDraft(null);
        }
        try {
          setLocalSnapshots(readLocalHistory(window.localStorage, versionsKey));
        } catch {
          setLocalSnapshots([]);
        }
        if (articleId) {
          const [articleResponse, historyResponse] = await Promise.all([
            fetch(`/api/admin/articles?id=${encodeURIComponent(articleId)}`, { signal: controller.signal }),
            fetch(`/api/admin/article-snapshots?articleKey=${encodeURIComponent(articleId)}`, {
              signal: controller.signal
            }).catch((fetchError) => {
              if (fetchError.name === 'AbortError') throw fetchError;
              return null;
            })
          ]);
          const article = await articleResponse.json().catch(() => ({}));
          if (!articleResponse.ok) {
            historyResponse?.body?.cancel().catch(() => {});
            const message = article.message || 'This article could not be loaded.';
            const missing =
              articleResponse.status === 404 ||
              /could not find|object_not_found|should be a valid uuid|archived/i.test(message);
            throw Object.assign(new Error(message), {
              kind: articleResponse.status === 401 ? 'auth' : missing ? 'missing' : 'general'
            });
          }
          setNotion({
            form: notionToForm(article),
            published: Boolean(article.published),
            updatedAt: article.updatedAt || ''
          });
          if (historyResponse?.ok) {
            const historyPayload = await historyResponse.json().catch(() => ({}));
            setServerSnapshots(historyPayload.snapshots || []);
          } else {
            // Drain the unread error body so the connection is released.
            historyResponse?.body?.cancel().catch(() => {});
            setServerSnapshots([]);
            setServerHistoryError(
              'Versions saved from other devices could not be loaded, so only this device’s versions are shown.'
            );
          }
        } else {
          setNotion(null);
          setServerSnapshots([]);
        }
      } catch (loadError) {
        if (loadError.name === 'AbortError') return;
        setError({
          kind: loadError.kind || 'general',
          message: loadError.message || 'Could not load this article’s history.'
        });
      }
      if (!controller.signal.aborted) setLoaded(true);
    };
    load();
    return () => controller.abort();
  }, [router.isReady, articleId, key, versionsKey, reload]);

  const versions = useMemo(() => {
    if (!loaded || error) return [];
    const list = [];
    const liveFingerprint = notion ? comparable(notion.form) : null;
    const localFingerprint = localDraft ? comparable(localDraft.form) : null;
    const differsFromNotion = localDraft && (!notion || localFingerprint !== liveFingerprint);

    if (differsFromNotion)
      list.push({
        id: 'local-current',
        name: 'Working draft on this device',
        short: 'your working draft',
        time: localDraft.savedAt,
        form: localDraft.form,
        badge: 'Draft',
        current: true
      });

    const matchingServer = serverSnapshots.find((snap) => comparable(snap.form) === liveFingerprint);
    if (notion)
      list.push({
        id: 'notion-live',
        name: differsFromNotion ? 'Version in Notion' : 'Working draft (same as Notion)',
        short: differsFromNotion ? 'the Notion version' : 'your working draft',
        time: notion.updatedAt || matchingServer?.createdAt || null,
        form: notion.form,
        badge: notion.published ? 'Published' : 'Draft',
        current: true
      });

    const rest = [
      ...serverSnapshots
        .filter((snap) => snap !== matchingServer)
        .map((snap) => ({
          id: `server-${snap.id}`,
          name: SERVER_NAMES[snap.kind] || 'Saved version',
          short: 'this version',
          time: snap.createdAt,
          form: { ...emptyArticle(), ...snap.form },
          badge: snap.kind === 'published' ? 'Published' : 'Draft'
        })),
      ...localSnapshots
        .filter((snap) => !localFingerprint || comparable(snap.form) !== localFingerprint)
        .map((snap) => ({
          id: `local-${snap.id}`,
          name: LOCAL_NAMES[snap.kind] || LOCAL_NAMES.local,
          short: 'this version',
          time: snap.savedAt,
          form: { ...emptyArticle(), ...snap.form },
          badge: 'Draft'
        }))
    ].sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));
    const workingWords = wordCount((list[0] || rest[0])?.form.markdown);
    return [...list, ...rest].map((version, index) => ({
      ...version,
      words: wordCount(version.form.markdown),
      delta: index === 0 ? null : wordCount(version.form.markdown) - workingWords
    }));
  }, [loaded, error, notion, localDraft, serverSnapshots, localSnapshots]);

  useEffect(() => {
    if (versions.length && !versions.some((version) => version.id === selectedId)) setSelectedId(versions[0].id);
  }, [versions, selectedId]);

  const currentVersions = versions.filter((version) => version.current);
  const earlierVersions = versions.filter((version) => !version.current);
  const earlierLimit = mobile && !showOlder ? PHONE_EARLIER_LIMIT : earlierVersions.length;
  const visibleEarlier = earlierVersions.slice(0, earlierLimit);
  const hiddenEarlier = earlierVersions.length - visibleEarlier.length;
  const visibleVersions = [...currentVersions, ...visibleEarlier];

  const selected = versions.find((version) => version.id === selectedId);
  const workingVersion = versions[0] || null;
  const notionVersion = versions.find((version) => version.id === 'notion-live');
  const localCurrent = versions.find((version) => version.id === 'local-current');
  const isWorking = Boolean(selected && workingVersion && selected.id === workingVersion.id);
  const showBanner = !bannerDismissed && !justRestored && Boolean(localCurrent && notionVersion);

  const baselineVersion = useMemo(() => {
    if (!selected) return null;
    if (compareBase === 'notion' && notionVersion && notionVersion.id !== selected.id) return notionVersion;
    if (workingVersion && workingVersion.id !== selected.id) return workingVersion;
    if (notionVersion && notionVersion.id !== selected.id) return notionVersion;
    return null;
  }, [selected, compareBase, workingVersion, notionVersion]);

  useEffect(() => {
    if (view === 'compare' && !baselineVersion) setView('read');
  }, [view, baselineVersion]);

  const compareParts = useMemo(
    () =>
      selected && baselineVersion ? diffWords(baselineVersion.form.markdown || '', selected.form.markdown || '') : null,
    [selected, baselineVersion]
  );

  const compareStats = useMemo(() => {
    if (!compareParts) return null;
    const count = (type) => compareParts.filter((p) => p.type === type).reduce((sum, p) => sum + wordCount(p.value), 0);
    return { added: count('added'), removed: count('removed') };
  }, [compareParts]);

  const diff = useMemo(() => (compareParts ? buildRuns(compareParts) : null), [compareParts]);
  const split = !mobile && compareLayout === 'split';
  const splitDiff = useMemo(
    () =>
      split && selected && baselineVersion
        ? buildSplitRows(baselineVersion.form.markdown || '', selected.form.markdown || '')
        : null,
    [split, selected, baselineVersion]
  );
  const changeTotal = (split ? splitDiff?.changeCount : diff?.changeCount) || 0;

  useEffect(() => {
    setExpandedRuns(new Set());
    setActiveChange(-1);
  }, [selectedId, baselineVersion, split]);

  const changedMetadata = useMemo(() => {
    if (!selected || !baselineVersion) return [];
    return METADATA_FIELDS.filter(([field]) => {
      const a =
        field === 'tags'
          ? articleTags(baselineVersion.form[field] || '').join(', ')
          : baselineVersion.form[field] || '';
      const b = field === 'tags' ? articleTags(selected.form[field] || '').join(', ') : selected.form[field] || '';
      return a !== b;
    }).map(([field, label]) => ({
      field,
      label,
      value: field === 'tags' ? articleTags(selected.form[field] || '').join(', ') : selected.form[field] || '—'
    }));
  }, [selected, baselineVersion]);

  const localVsNotion = useMemo(() => {
    if (!localCurrent || !notionVersion) return null;
    const parts = diffWords(notionVersion.form.markdown || '', localCurrent.form.markdown || '');
    const words = (type) =>
      parts.filter((part) => part.type === type).reduce((sum, part) => sum + wordCount(part.value), 0);
    return {
      added: words('added'),
      removed: words('removed'),
      firstAdded: firstSentence(parts.find((part) => part.type === 'added' && part.value.trim())?.value)
    };
  }, [localCurrent, notionVersion]);

  const openEditor = (recover) => ({
    pathname: '/admin/articles/new',
    query: { ...(articleId ? { id: articleId } : {}), ...(recover ? { recover } : {}) }
  });

  const selectVersion = (id) => {
    setSelectedId(id);
    setCompareBase('working');
    setJustRestored(false);
  };

  // Puts the raw saved draft back exactly as it was (or removes it if there was none).
  const putDraftBack = (raw) => {
    try {
      if (raw === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, raw);
      return true;
    } catch {
      return false;
    }
  };

  const restoreSelected = async () => {
    if (!selected) return;
    setBusy(true);
    let previousRaw = null;
    let syncFailed = false;
    try {
      previousRaw = window.localStorage.getItem(key);
      if (localDraft) addLocalSnapshot(window.localStorage, versionsKey, localDraft.form, { kind: 'before_restore' });
      writeArticleDraft(window.localStorage, key, { ...emptyArticle(), ...stripCover(selected.form) }, true);
    } catch (restoreError) {
      setBusy(false);
      setDialog(null);
      showToast(
        isQuotaError(restoreError)
          ? 'Could not restore: this browser has run out of storage space. Nothing was changed.'
          : 'Could not restore this version. Nothing was changed.'
      );
      return;
    }
    if (articleId) {
      const res = await fetch('/api/admin/article-snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ articleKey: articleId, kind: 'restored', form: stripCover(selected.form) })
      }).catch(() => null);
      if (!res?.ok) syncFailed = true;
    }
    const restoredName = selected.name;
    setBusy(false);
    setDialog(null);
    setView('read');
    setSelectedId('');
    setBannerDismissed(true);
    setJustRestored(true);
    setReload((value) => value + 1);
    showToast(
      syncFailed
        ? `Restored “${restoredName}” on this device. Other devices won’t see it until your next save.`
        : `Restored “${restoredName}” as your working draft.`,
      () => {
        if (!putDraftBack(previousRaw)) return showToast('Could not undo: browser storage is unavailable.');
        setJustRestored(false);
        setSelectedId('');
        setReload((value) => value + 1);
        showToast('Restore undone. Your previous working draft is back.');
      }
    );
  };

  const keepNotionVersion = () => {
    if (busy) return;
    setBusy(true);
    try {
      const previousRaw = window.localStorage.getItem(key);
      if (localDraft) addLocalSnapshot(window.localStorage, versionsKey, localDraft.form, { kind: 'set_aside' });
      window.localStorage.removeItem(key);
      setBannerDismissed(true);
      setSelectedId('');
      setView('read');
      setReload((value) => value + 1);
      showToast('Using the Notion version. This device’s draft is kept under earlier versions.', () => {
        if (!putDraftBack(previousRaw)) return showToast('Could not undo: browser storage is unavailable.');
        setBannerDismissed(false);
        setSelectedId('');
        setReload((value) => value + 1);
        showToast('Undone. This device’s draft is your working draft again.');
      });
    } catch {
      showToast('Could not update this browser’s storage. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  const clearHistory = async () => {
    setBusy(true);
    try {
      if (articleId) {
        const response = await fetch('/api/admin/article-snapshots', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ articleKeys: [articleId] })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || 'Could not clear earlier versions.');
      }
      clearLocalHistory(window.localStorage, versionsKey);
      setDialog(null);
      setSelectedId('');
      setShowOlder(false);
      setReload((value) => value + 1);
      showToast('Earlier versions cleared. The article and your working draft are untouched.');
    } catch (clearError) {
      showToast(clearError.message);
    } finally {
      setBusy(false);
    }
  };

  // One tab stop for the whole list; arrows, Home and End move the selection (listbox pattern).
  const handleVersionKeyDown = (e, index) => {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    let next;
    if (e.key in keys) next = visibleVersions[(index + keys[e.key] + visibleVersions.length) % visibleVersions.length];
    else if (e.key === 'Home') next = visibleVersions[0];
    else if (e.key === 'End') next = visibleVersions[visibleVersions.length - 1];
    else return;
    e.preventDefault();
    if (next) {
      selectVersion(next.id);
      snapshotRefs.current[next.id]?.focus();
    }
  };

  const goToChange = (step) => {
    if (!changeTotal) return;
    const next = (activeChange + step + changeTotal) % changeTotal;
    // A change inside a collapsed run can't exist (only unchanged runs collapse), so the target is always rendered.
    setActiveChange(next);
    const node = changeRefs.current[next];
    node?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node?.focus({ preventScroll: true });
  };

  const articleTitle = notion?.form?.title || localDraft?.form?.title || 'Untitled draft';
  const blocked = error && error.kind !== 'general';
  const selectedLabel = selected?.short || 'this version';
  const baselineLabel = baselineVersion?.short || 'your working draft';
  const comparingToWorking = baselineVersion && workingVersion && baselineVersion.id === workingVersion.id;

  const renderVersion = (version, index) => {
    const isSelected = version.id === selectedId;
    return (
      <button
        key={version.id}
        ref={(el) => {
          snapshotRefs.current[version.id] = el;
        }}
        type='button'
        role='option'
        aria-selected={isSelected}
        tabIndex={isSelected ? 0 : -1}
        className={`${styles.snapshot} ${isSelected ? styles.snapshotActive : ''} ${FOCUS_RING}`}
        onClick={() => selectVersion(version.id)}
        onKeyDown={(e) => handleVersionKeyDown(e, index)}
      >
        <span className={styles.timelineDot} aria-hidden='true' />
        <span className={styles.snapshotText}>
          <strong>{version.name}</strong>
          <small>{formatWhen(version.time)}</small>
          <span className={styles.snapshotNote}>
            {version.delta === null
              ? `${version.words.toLocaleString('en-GB')} words`
              : `${signedWords(version.delta)} vs working draft`}
          </span>
        </span>
        {version.badge === 'Published' && <span className={styles.badge}>Published</span>}
      </button>
    );
  };

  const renderRuns = () =>
    diff.runs.map((run, index) => {
      const isFirst = index === 0;
      const isLast = index === diff.runs.length - 1;
      if (run.type === 'same') {
        const words = wordCount(run.value);
        if (words <= COLLAPSE_WORDS || expandedRuns.has(index)) return <span key={index}>{run.value}</span>;
        const hidden = words - (isFirst ? 0 : CONTEXT_WORDS) - (isLast ? 0 : CONTEXT_WORDS);
        return (
          <span key={index}>
            {!isFirst && takeWords(run.value, CONTEXT_WORDS, false)}
            <button
              type='button'
              className={`${styles.collapsedRun} ${FOCUS_RING}`}
              onClick={() => setExpandedRuns((set) => new Set(set).add(index))}
            >
              {hidden.toLocaleString('en-GB')} unchanged words
            </button>
            {!isLast && takeWords(run.value, CONTEXT_WORDS, true)}
          </span>
        );
      }
      const Tag = run.type === 'added' ? 'ins' : 'del';
      const startsChange = index === 0 || diff.runs[index - 1].type === 'same';
      return (
        <Tag
          key={index}
          ref={
            startsChange
              ? (el) => {
                  changeRefs.current[run.change] = el;
                }
              : undefined
          }
          tabIndex={startsChange ? -1 : undefined}
          className={run.change === activeChange ? styles.activeChange : undefined}
        >
          <span className='sr-only'>
            {run.type === 'added' ? `Only in ${selectedLabel}: ` : `Only in ${baselineLabel}: `}
          </span>
          {run.value}
        </Tag>
      );
    });

  const renderSplitCell = (row, side) => {
    const text = side === 'left' ? row.left : row.right;
    if (text === null) return <div className={`${styles.splitCell} ${styles.splitEmpty}`} aria-hidden='true' />;
    const Mark = side === 'left' ? 'del' : 'ins';
    const hiddenLabel = side === 'left' ? `Only in ${baselineLabel}: ` : `Only in ${selectedLabel}: `;
    if (!row.parts)
      return (
        <div className={styles.splitCell}>
          <Mark>
            <span className='sr-only'>{hiddenLabel}</span>
            {text}
          </Mark>
        </div>
      );
    const skip = side === 'left' ? 'added' : 'removed';
    return (
      <div className={styles.splitCell}>
        {row.parts
          .filter((part) => part.type !== skip)
          .map((part, index) =>
            part.type === 'same' ? (
              <span key={index}>{part.value}</span>
            ) : (
              <Mark key={index}>
                <span className='sr-only'>{hiddenLabel}</span>
                {part.value}
              </Mark>
            )
          )}
      </div>
    );
  };

  const renderSplit = () => (
    <div className={styles.splitDiff}>
      <div className={styles.splitHeading} aria-hidden='true'>
        <span>{capitalise(baselineLabel)}</span>
        <span>{capitalise(selectedLabel)}</span>
      </div>
      {splitDiff.rows.map((row, index) => {
        if (row.type === 'same') {
          const key = `split-${index}`;
          const collapse = row.items.length > 2 && !expandedRuns.has(key);
          if (collapse)
            return (
              <div key={index} className={styles.splitCollapsed}>
                <button
                  type='button'
                  className={`${styles.collapsedRun} ${FOCUS_RING}`}
                  onClick={() => setExpandedRuns((set) => new Set(set).add(key))}
                >
                  {row.items.length} unchanged paragraphs
                </button>
              </div>
            );
          return row.items.map((text, item) => (
            <div key={`${index}-${item}`} className={`${styles.splitRow} ${styles.splitSame}`}>
              <div className={styles.splitCell}>{text}</div>
              <div className={styles.splitCell} aria-hidden='true'>
                {text}
              </div>
            </div>
          ));
        }
        return (
          <div
            key={index}
            ref={(el) => {
              changeRefs.current[row.change] = el;
            }}
            tabIndex={-1}
            className={`${styles.splitRow} ${row.change === activeChange ? styles.activeChange : ''}`}
          >
            {renderSplitCell(row, 'left')}
            {renderSplitCell(row, 'right')}
          </div>
        );
      })}
    </div>
  );

  const decisionActions = () => {
    if (justRestored)
      return (
        <Link ref={openRestoredRef} className={`${styles.primary} ${FOCUS_RING}`} href={openEditor('local')}>
          Open in editor <FiArrowRight aria-hidden='true' />
        </Link>
      );
    if (selected?.id === 'local-current' && notionVersion)
      return (
        <div className={styles.row}>
          <button
            type='button'
            className={`${styles.button} ${FOCUS_RING}`}
            disabled={busy}
            onClick={keepNotionVersion}
          >
            Use Notion version
          </button>
          <Link className={`${styles.primary} ${FOCUS_RING}`} href={openEditor('local')}>
            Keep editing this draft
          </Link>
        </div>
      );
    if (isWorking)
      return (
        <Link className={`${styles.primary} ${FOCUS_RING}`} href={openEditor(localDraft && articleId ? 'local' : '')}>
          Open in editor <FiArrowRight aria-hidden='true' />
        </Link>
      );
    return (
      <button
        type='button'
        className={`${styles.primary} ${FOCUS_RING}`}
        disabled={!selected || busy}
        onClick={() => setDialog('restore')}
      >
        Restore this version
      </button>
    );
  };

  const errorPanel = error && (
    <div className={`${styles.panel} ${styles.recoveryError}`} role='alert'>
      {error.kind === 'auth' ? (
        <>
          <h2>Your admin session has expired</h2>
          <p>Sign in again to see this article’s saved versions. Drafts kept on this device are not affected.</p>
          <Link className={`${styles.primary} ${FOCUS_RING}`} href='/admin/login'>
            Sign in again
          </Link>
        </>
      ) : error.kind === 'missing' ? (
        <>
          <h2>This article no longer exists</h2>
          <p>It may have been deleted in Notion, or the link is incomplete.</p>
          <Link className={`${styles.primary} ${FOCUS_RING}`} href='/admin/articles'>
            <FiArrowLeft aria-hidden='true' /> Back to articles
          </Link>
        </>
      ) : (
        <>
          <h2>Saved versions couldn’t be loaded</h2>
          <p>{error.message} Your drafts are safe; nothing has been changed.</p>
          <button
            type='button'
            className={`${styles.primary} ${FOCUS_RING}`}
            onClick={() => setReload((value) => value + 1)}
          >
            Try again
          </button>
        </>
      )}
    </div>
  );

  const loadingList = (
    <div className={styles.skeletonList} aria-hidden='true'>
      {[0, 1, 2].map((item) => (
        <span key={item} className={styles.skeletonRow} />
      ))}
    </div>
  );

  return (
    <div className={styles.studio} role='region' aria-label='Draft history'>
      {!mobile && (
        <header className={styles.header}>
          <div className={styles.brand}>
            <Link href='/admin/articles' className={`${styles.brand} ${FOCUS_RING}`}>
              <span className={styles.brandMark}>S</span>
              <span>Article Studio</span>
            </Link>
            <span className={styles.mutedText}>Version history</span>
          </div>
          <div className={styles.headerActions}>
            {!online && (
              <span className={`${styles.connection} ${styles.connectionOffline}`} role='status'>
                <FiWifiOff aria-hidden='true' />
                Offline
              </span>
            )}
            <Link className={`${styles.button} ${FOCUS_RING}`} href='/admin/articles'>
              All articles
            </Link>
          </div>
        </header>
      )}

      <div className={styles.recoveryShell}>
        {mobile && (
          <div className={styles.recoveryTopBar}>
            <Link href='/admin/articles' className={`${styles.backLink} ${FOCUS_RING}`}>
              <FiArrowLeft aria-hidden='true' /> Articles
            </Link>
            {!online && (
              <span className={`${styles.connection} ${styles.connectionOffline}`} role='status'>
                <FiWifiOff aria-hidden='true' />
                Offline
              </span>
            )}
          </div>
        )}

        <div className={styles.pageHeading}>
          <div>
            <h1>{loaded || !articleId ? articleTitle : 'Version history'}</h1>
            <p>
              Every saved version of this article. Restoring one makes it your working draft; the published article
              doesn’t change until you publish.
            </p>
          </div>
          {!blocked && (
            <Link
              className={`${styles.button} ${FOCUS_RING}`}
              href={openEditor(localDraft && articleId ? 'local' : '')}
            >
              Open in editor <FiArrowRight aria-hidden='true' />
            </Link>
          )}
        </div>

        {!articleId && loaded && (
          <div className={styles.pageNotice}>
            This article hasn’t been saved to Notion yet, so only versions on this device are shown. Save it once to
            start a history that follows you across devices.
          </div>
        )}
        {serverHistoryError && !error && (
          <div className={styles.pageNotice} role='status'>
            {serverHistoryError}{' '}
            <button
              type='button'
              className={`${styles.linkButton} ${FOCUS_RING}`}
              onClick={() => setReload((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        )}
        {!online && (
          <div className={styles.pageNotice} role='status'>
            You’re offline. Versions on this device are still here; nothing is sent to Notion until you reconnect.
          </div>
        )}

        {showBanner && (
          <div className={styles.recoveryBanner}>
            <div className={styles.row}>
              <FiClock aria-hidden='true' />
              <div>
                <strong>This device has a newer draft than Notion</strong>
                <p>
                  Saved {whenPhrase(localDraft?.savedAt)}
                  {localVsNotion ? ` · ${localVsNotion.added} words added, ${localVsNotion.removed} removed` : ''}
                </p>
                {localVsNotion?.firstAdded && <q className={styles.bannerQuote}>{localVsNotion.firstAdded}</q>}
              </div>
            </div>
            <div className={styles.row}>
              <button
                type='button'
                className={`${styles.button} ${FOCUS_RING}`}
                onClick={() => setBannerDismissed(true)}
              >
                Decide later
              </button>
              <button
                type='button'
                className={`${styles.primary} ${FOCUS_RING}`}
                onClick={() => {
                  selectVersion('local-current');
                  setCompareBase('notion');
                  setView('compare');
                }}
              >
                Review changes <FiArrowRight aria-hidden='true' />
              </button>
            </div>
          </div>
        )}

        {error ? (
          errorPanel
        ) : (
          <div className={styles.recoveryGrid}>
            <aside className={`${styles.panel} ${styles.history}`} aria-label='Saved versions'>
              {!loaded ? (
                <>
                  <p className={styles.loadingText} role='status'>
                    Looking for saved versions…
                  </p>
                  {loadingList}
                </>
              ) : versions.length === 0 ? (
                <p className={styles.loadingText}>No saved versions yet. They appear here as you write.</p>
              ) : (
                <div
                  role='listbox'
                  aria-label='Saved versions'
                  aria-orientation='vertical'
                  className={styles.historyList}
                >
                  {currentVersions.length > 0 && (
                    <div role='group' aria-label='Current'>
                      <h2 aria-hidden='true'>Current</h2>
                      {currentVersions.map((version, index) => renderVersion(version, index))}
                    </div>
                  )}
                  {earlierVersions.length > 0 && (
                    <div role='group' aria-label={`Earlier versions (${earlierVersions.length})`}>
                      <h2 aria-hidden='true'>Earlier versions ({earlierVersions.length})</h2>
                      {visibleEarlier.map((version, index) => renderVersion(version, currentVersions.length + index))}
                    </div>
                  )}
                </div>
              )}
              {hiddenEarlier > 0 && (
                <button
                  type='button'
                  className={`${styles.showOlder} ${FOCUS_RING}`}
                  onClick={() => setShowOlder(true)}
                >
                  Show {hiddenEarlier} older version{hiddenEarlier === 1 ? '' : 's'}
                </button>
              )}
              {loaded && earlierVersions.length > 0 && (
                <div className={styles.historyClear}>
                  <button
                    type='button'
                    className={`${styles.linkButton} ${FOCUS_RING}`}
                    onClick={() => setDialog('clear')}
                  >
                    Clear earlier versions…
                  </button>
                </div>
              )}
            </aside>

            <section className={`${styles.panel} ${styles.revisionPanel}`} aria-label='Selected version'>
              <div className={styles.revisionPanelHeading}>
                <div className={styles.segmented} role='group' aria-label='View'>
                  {[
                    ['read', 'Read'],
                    ['compare', 'Compare']
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type='button'
                      disabled={!loaded || (value === 'compare' && !baselineVersion)}
                      className={`${view === value ? styles.selected : ''} ${FOCUS_RING}`}
                      aria-pressed={view === value}
                      onClick={() => setView(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {loaded && selected && !baselineVersion && (
                  <span className={styles.panelHint}>This is your working draft. Pick another version to compare.</span>
                )}
                {view === 'compare' && changeTotal > 0 && (
                  <div className={styles.changeNav}>
                    <span aria-live='polite'>
                      {activeChange < 0
                        ? `${changeTotal} change${changeTotal === 1 ? '' : 's'}`
                        : `Change ${activeChange + 1} of ${changeTotal}`}
                    </span>
                    <button
                      type='button'
                      className={`${styles.iconButton} ${FOCUS_RING}`}
                      aria-label='Previous change'
                      onClick={() => goToChange(-1)}
                    >
                      <FiChevronUp />
                    </button>
                    <button
                      type='button'
                      className={`${styles.iconButton} ${FOCUS_RING}`}
                      aria-label='Next change'
                      onClick={() => goToChange(1)}
                    >
                      <FiChevronDown />
                    </button>
                  </div>
                )}
              </div>

              {!loaded ? (
                <div className={styles.revisionContent} aria-hidden='true'>
                  <span className={styles.skeletonTitle} />
                  {[0, 1, 2, 3].map((item) => (
                    <span key={item} className={styles.skeletonLine} />
                  ))}
                </div>
              ) : selected ? (
                <div className={styles.revisionContent}>
                  <div className={styles.revisionTop}>
                    <span>{selected.form.category || 'Uncategorised'}</span>
                    <span>{formatWhen(selected.time)}</span>
                  </div>
                  <h2>{selected.form.title || 'Untitled'}</h2>

                  {view === 'compare' && baselineVersion && (
                    <div className={styles.compareBar}>
                      <span>
                        {comparingToWorking ? (
                          <>
                            Restoring brings back <strong>{compareStats?.added ?? 0} words</strong> and removes{' '}
                            <strong>{compareStats?.removed ?? 0}</strong> from your working draft.
                          </>
                        ) : (
                          <>
                            Compared with {baselineVersion.short}: <strong>{compareStats?.added ?? 0} words</strong>{' '}
                            only here, <strong>{compareStats?.removed ?? 0}</strong> only there.
                          </>
                        )}
                      </span>
                      {workingVersion &&
                        notionVersion &&
                        workingVersion.id !== notionVersion.id &&
                        workingVersion.id !== selected.id &&
                        notionVersion.id !== selected.id && (
                          <button
                            type='button'
                            onClick={() => setCompareBase((b) => (b === 'working' ? 'notion' : 'working'))}
                            className={`${styles.linkButton} ${FOCUS_RING}`}
                          >
                            Compare with {compareBase === 'working' ? 'the Notion version' : 'your working draft'}
                          </button>
                        )}
                    </div>
                  )}

                  {view === 'compare' && changedMetadata.length > 0 && (
                    <div className={styles.compareBar}>
                      <div>
                        <strong className='block'>Details that differ</strong>
                        <div className='mt-1 flex flex-wrap gap-x-4 gap-y-1'>
                          {changedMetadata.map((item) => (
                            <span key={item.field}>
                              <span className={styles.mutedText}>{item.label}:</span> {item.value}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {view === 'compare' && baselineVersion && (
                    <div className={styles.diffLegend}>
                      <span className={styles.legendAdded}>Only in {selectedLabel}</span>
                      <span className={styles.legendRemoved}>Only in {baselineLabel}</span>
                      {!mobile && (
                        <div
                          className={`${styles.segmented} ${styles.layoutToggle}`}
                          role='group'
                          aria-label='Compare layout'
                        >
                          {[
                            ['inline', 'Inline'],
                            ['split', 'Side by side']
                          ].map(([value, label]) => (
                            <button
                              key={value}
                              type='button'
                              className={`${compareLayout === value ? styles.selected : ''} ${FOCUS_RING}`}
                              aria-pressed={compareLayout === value}
                              onClick={() => setCompareLayout(value)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {view === 'read' || !baselineVersion ? (
                    selected.form.markdown ? (
                      <div className={styles.revisionMarkdown}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                          {selected.form.markdown}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <p className={styles.panelHint}>This version has no body text.</p>
                    )
                  ) : split && splitDiff?.changeCount ? (
                    renderSplit()
                  ) : !split && diff?.changeCount ? (
                    <div className={styles.revisionBody}>{renderRuns()}</div>
                  ) : (
                    <p className={styles.panelHint}>The body text is identical to {baselineLabel}.</p>
                  )}
                </div>
              ) : (
                <div className={styles.revisionContent}>
                  <p className={styles.panelHint}>
                    Nothing has been saved for this article yet. Versions appear here once you write in Article Studio.
                  </p>
                </div>
              )}

              {loaded && selected && (
                <footer className={styles.revisionFooter}>
                  <span className={styles.decisionText} aria-live='polite'>
                    {justRestored ? (
                      <strong>Restored. This is now your working draft.</strong>
                    ) : (
                      <>
                        <strong>{selected.name}</strong>
                        <span>
                          {formatWhen(selected.time)}
                          {selected.delta === null ? '' : ` · ${signedWords(selected.delta)}`}
                        </span>
                      </>
                    )}
                  </span>
                  {decisionActions()}
                </footer>
              )}
            </section>
          </div>
        )}
      </div>

      <StudioDialog
        open={dialog === 'restore'}
        title='Restore this version?'
        busy={busy}
        onClose={() => setDialog(null)}
        actions={
          <>
            <button type='button' className={styles.button} disabled={busy} onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type='button' className={styles.primary} disabled={busy} onClick={restoreSelected}>
              {busy ? 'Restoring…' : 'Restore as working draft'}
            </button>
          </>
        }
      >
        {selected && (
          <>
            <p>
              “{selected.name}” from {whenPhrase(selected.time)} has {selected.words.toLocaleString('en-GB')} words
              {selected.delta === null ? '' : ` (${signedWords(selected.delta)} compared with your working draft)`}.
            </p>
            {firstLine(selected.form.markdown) && (
              <q className={styles.bannerQuote}>{firstLine(selected.form.markdown)}</q>
            )}
          </>
        )}
        <div className={styles.dialogNote}>
          Your current draft is kept under earlier versions, and you can undo straight after. The published article
          won’t change until you publish again.
        </div>
      </StudioDialog>

      <StudioDialog
        open={dialog === 'clear'}
        title='Clear earlier versions?'
        busy={busy}
        onClose={() => setDialog(null)}
        actions={
          <>
            <button type='button' className={styles.button} disabled={busy} onClick={() => setDialog(null)}>
              Keep them
            </button>
            <button
              type='button'
              className={`${styles.primary} ${styles.dangerButton}`}
              disabled={busy}
              onClick={clearHistory}
            >
              {busy ? 'Clearing…' : `Clear ${earlierVersions.length} version${earlierVersions.length === 1 ? '' : 's'}`}
            </button>
          </>
        }
      >
        <p>
          This permanently deletes the {earlierVersions.length} earlier version
          {earlierVersions.length === 1 ? '' : 's'} listed for this article, from the database and from this device.
        </p>
        <div className={styles.dialogNote}>
          The article, its Notion page and your working draft stay as they are. Copies kept on other devices aren’t
          touched.
        </div>
      </StudioDialog>

      <div className={styles.toastRegion} role='status' aria-live='polite'>
        {toast && (
          <div className={styles.toast}>
            <span>{toast.message}</span>
            {toast.undo && (
              <button type='button' className={`${styles.toastAction} ${FOCUS_RING}`} onClick={toast.undo}>
                Undo
              </button>
            )}
            <button
              type='button'
              className={`${styles.toastClose} ${FOCUS_RING}`}
              aria-label='Dismiss message'
              onClick={() => setToast(null)}
            >
              <FiX aria-hidden='true' />
            </button>
          </div>
        )}
      </div>

      {mobile && <AdminMobileNav onOpenSearch={openAdminSearch} />}
    </div>
  );
}
