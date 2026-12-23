// Add books from the device this page is open on (phone, iPad, Android tablet, computer).
// The browser reads each picked file locally, looks it up online, and saves only the details
// to the device catalog under a location name the user chooses; ticked books also go into the
// library. Cloud upload optionally saves a copy to R2.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FiAlertTriangle,
  FiBook,
  FiCheck,
  FiChevronDown,
  FiChevronRight,
  FiFolder,
  FiInfo,
  FiLoader,
  FiSmartphone,
  FiTablet,
  FiMonitor,
  FiUploadCloud,
  FiX
} from 'react-icons/fi';
import { fetchBooks } from '@utils/books/bookApi';
import { createCollection, fetchCollections } from '@utils/books/collectionsApi';
import { loadBookSettings, saveBookSettings } from '@utils/books/bookSettingsStore';
import { fileTypeLabel } from '@utils/books/bookFormats';
import { PICKABLE_EXTENSIONS, extensionOfName, readPickedBook } from '@utils/books/library/browserBookMeta';
import { coverBlobToDataUrl, uploadBookFileToCloud } from '@utils/books/cloudUploadClient';
import { hasAiProvider, lookupBookDetails } from '@utils/books/bookLookupClient';
import {
  SHELF_OPTIONS,
  STATUS_OPTIONS,
  formatBytes,
  guessShelf,
  matchLibrary,
  mergeLookup
} from '@utils/books/library/scannerModel';
import { Elapsed, formatDuration } from '@utils/books/useElapsed';

const DEVICE_KEY = 'sb_books_picked_device';
const KINDS = [
  { id: 'phone', label: 'Phone', Icon: FiSmartphone },
  { id: 'ereader', label: 'Tablet / e-reader', Icon: FiTablet },
  { id: 'kindle', label: 'Kindle', Icon: FiBook },
  { id: 'folder', label: 'Computer', Icon: FiMonitor }
];
const SAVE_BATCH = 10;
const LOOKUP_BATCH = 10;
const DETAIL_FIELDS = [
  'description',
  'coverUrl',
  'publisher',
  'publishedYear',
  'totalPages',
  'genre',
  'language',
  'rating',
  'keyThemes',
  'targetAudience',
  'similarBooks',
  'notableQuotes',
  'whyRead'
];

/** A sensible first guess at what this device is; the user can rename it. */
const guessDevice = () => {
  if (typeof navigator === 'undefined') return { label: '', kind: 'phone' };
  const ua = navigator.userAgent;
  if (/Kindle|Silk|KF[A-Z]{2,4}\b/.test(ua)) return { label: 'Kindle', kind: 'kindle' };
  if (/iPhone/.test(ua)) return { label: 'iPhone', kind: 'phone' };
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return { label: 'iPad', kind: 'ereader' };
  if (/Android/.test(ua))
    return /Mobile/.test(ua) ? { label: 'Android phone', kind: 'phone' } : { label: 'Android tablet', kind: 'ereader' };
  return { label: 'This computer', kind: 'folder' };
};

const isAppleMobile = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

const postJson = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    mode: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) throw new Error(payload?.error?.message || `Request failed (${response.status}).`);
  return payload;
};

let nextId = 0;

/** Same book already in the library: same file bytes, ISBN, or title + author surname. */
const matchBook = (books, edit, fingerprint) => {
  const byHash = fingerprint && books.find((b) => b.fileHash && b.fileHash === fingerprint);
  if (byHash) return { reason: 'same file', book: byHash };
  const m = matchLibrary(books, edit);
  return m ? { reason: m.reason === 'isbn' ? 'same ISBN' : 'same title', book: m.book } : null;
};

const detailInputClass =
  'min-h-9 w-full rounded-lg border border-stone-300 bg-white px-2 text-xs text-stone-900 placeholder-stone-500 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100';

const DetailField = ({ label, children, className = '' }) => (
  <label className={`block space-y-1 ${className}`}>
    <span className='text-[10px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400'>{label}</span>
    {children}
  </label>
);

/** Full detail editor for one picked book, opened with "Edit details" -- the same fields
    available when editing a book already in the library, so nothing needs fixing up later. */
const ItemDetailEditor = ({ item, setEdit, collections }) => (
  <div className='grid grid-cols-2 gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-stone-950/40'>
    <DetailField label='Collection' className='col-span-2 sm:col-span-1'>
      <select
        className={detailInputClass}
        value={item.edit.shelfOverride || ''}
        onChange={(e) => setEdit({ shelfOverride: e.target.value })}
      >
        <option value=''>Use batch collection</option>
        {collections.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </DetailField>
    <DetailField label='Genre' className='col-span-2 sm:col-span-1'>
      <input
        className={detailInputClass}
        value={item.edit.genre || ''}
        onChange={(e) => setEdit({ genre: e.target.value })}
      />
    </DetailField>
    <DetailField label='Publisher' className='col-span-2 sm:col-span-1'>
      <input
        className={detailInputClass}
        value={item.edit.publisher || ''}
        onChange={(e) => setEdit({ publisher: e.target.value })}
      />
    </DetailField>
    <DetailField label='Year'>
      <input
        className={detailInputClass}
        inputMode='numeric'
        value={item.edit.publishedYear || ''}
        onChange={(e) => setEdit({ publishedYear: e.target.value.replace(/\D/g, '').slice(0, 4) })}
      />
    </DetailField>
    <DetailField label='Pages'>
      <input
        className={detailInputClass}
        inputMode='numeric'
        value={item.edit.totalPages || ''}
        onChange={(e) => setEdit({ totalPages: e.target.value.replace(/\D/g, '').slice(0, 6) })}
      />
    </DetailField>
    <DetailField label='ISBN'>
      <input
        className={detailInputClass}
        value={item.edit.isbn || ''}
        onChange={(e) => setEdit({ isbn: e.target.value })}
      />
    </DetailField>
    <DetailField label='Language'>
      <input
        className={detailInputClass}
        value={item.edit.language || ''}
        onChange={(e) => setEdit({ language: e.target.value })}
      />
    </DetailField>
    <DetailField label='Rating (0–5)'>
      <input
        className={detailInputClass}
        inputMode='decimal'
        value={item.edit.rating ?? ''}
        onChange={(e) => setEdit({ rating: e.target.value.replace(/[^\d.]/g, '').slice(0, 3) })}
        onBlur={(e) => {
          const n = Number(e.target.value);
          setEdit({ rating: e.target.value === '' || !Number.isFinite(n) ? '' : Math.min(5, Math.max(0, n)) });
        }}
      />
    </DetailField>
    <DetailField label='Cover image URL'>
      <input
        className={detailInputClass}
        value={item.edit.coverUrl || ''}
        onChange={(e) => setEdit({ coverUrl: e.target.value })}
        placeholder='Filled by online lookup, or paste a URL'
      />
    </DetailField>
    <DetailField label='Description' className='col-span-2'>
      <textarea
        rows={3}
        className={`${detailInputClass} min-h-0`}
        value={item.edit.description || ''}
        onChange={(e) => setEdit({ description: e.target.value })}
      />
    </DetailField>
  </div>
);

const DeviceBookPicker = () => {
  const [editingDevice, setEditingDevice] = useState(false);
  const [device, setDevice] = useState({ label: '', kind: 'phone' });
  const [items, setItems] = useState([]);
  const [library, setLibrary] = useState(null);
  const [libraryError, setLibraryError] = useState('');
  const [shelf, setShelf] = useState('auto');
  const [collections, setCollections] = useState(SHELF_OPTIONS);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newCollectionLabel, setNewCollectionLabel] = useState('');
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [collectionError, setCollectionError] = useState('');
  const [status, setStatus] = useState('shelved');
  const [saving, setSaving] = useState(false);
  // Upload the picked files to Cloudflare R2 after saving, so the books open on any device.
  const [uploadToCloud, setUploadToCloud] = useState(true);
  const [uploadProgress, setUploadProgress] = useState('');
  const [saveResult, setSaveResult] = useState(null);
  const [message, setMessage] = useState('');
  // Items whose full detail editor (description, cover, publisher…) is open.
  const [expanded, setExpanded] = useState(() => new Set());
  const [folderPicking, setFolderPicking] = useState(false);
  const [appleMobile, setAppleMobile] = useState(false);
  // Which file types to look for; saved so it applies next time too (Settings also reachable here).
  const [fileTypes, setFileTypes] = useState(PICKABLE_EXTENSIONS);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const previewsRef = useRef([]);
  const libraryRef = useRef(null);
  // Lets "Cancel" stop the cloud upload loop after the file in flight, instead of the whole batch.
  const uploadAbortRef = useRef(null);
  // Resolves once the library list has loaded (or failed), so matching never runs against an empty list.
  const libraryReadyRef = useRef(null);

  const loadLibrary = useCallback(() => {
    setLibraryError('');
    setLibrary(null);
    libraryReadyRef.current = fetchBooks()
      .then((books) => {
        libraryRef.current = books;
        setLibrary(books);
        setItems((current) =>
          current.map((item) => {
            if (!item.edit || item.match) return item;
            const match = matchBook(books, item.edit, item.fingerprint);
            return match ? { ...item, match, add: false } : item;
          })
        );
      })
      .catch(() => {
        setLibraryError('Couldn’t check for duplicate books. Retry before saving.');
      });
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null');
      setDevice(saved?.label ? saved : guessDevice());
    } catch {
      setDevice(guessDevice());
    }
    setAppleMobile(isAppleMobile());
    // Folder picking works in desktop browsers and Android Chrome, not on iPhone/iPad.
    setFolderPicking(!isAppleMobile() && 'webkitdirectory' in document.createElement('input'));
    const { fileTypes: saved } = loadBookSettings();
    const narrowed = (saved || []).filter((ext) => PICKABLE_EXTENSIONS.includes(ext));
    if (narrowed.length) setFileTypes(narrowed);
    loadLibrary();
    fetchCollections()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setCollections(list);
      })
      .catch(() => {
        // Keep built-in SHELF_OPTIONS fallback if collections API is unavailable
      });
    const previews = previewsRef.current;
    return () => previews.forEach((url) => URL.revokeObjectURL(url));
  }, [loadLibrary]);

  const saveDevice = (next) => {
    setDevice(next);
    try {
      localStorage.setItem(DEVICE_KEY, JSON.stringify(next));
    } catch {
      // ignore: the name just won't be remembered
    }
  };

  const update = (id, patch) =>
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item
      )
    );

  const findInLibrary = (edit, fingerprint) => matchBook(libraryRef.current || [], edit, fingerprint);

  const lookupOnline = async (targets) => {
    const { googleBooksApiKey } = loadBookSettings();
    for (let i = 0; i < targets.length; i += LOOKUP_BATCH) {
      const chunk = targets.slice(i, i + LOOKUP_BATCH);
      const chunkStart = Date.now();
      chunk.forEach((t) => update(t.id, { lookup: 'loading', lookupStartedAt: chunkStart, lookupTook: '' }));
      try {
        const data = await postJson('/api/admin/books/library/enrich', {
          googleBooksApiKey: googleBooksApiKey || undefined,
          items: chunk.map((t) => ({ key: t.id, title: t.edit.title, author: t.edit.author, isbn: t.edit.isbn }))
        });
        for (const t of chunk) {
          let result = data.results[t.id];
          // Not found or not certain: ask the AI provider, like "Look up book" in Add Book does.
          let t0 = chunkStart;
          let via = 'online';
          if (!result?.ok && hasAiProvider()) {
            t0 = Date.now();
            via = 'with AI';
            update(t.id, { lookup: 'loading', lookupStartedAt: t0, lookupVia: 'AI' });
            result = await lookupBookDetails({ title: t.edit.title, author: t.edit.author, isbn: t.edit.isbn })
              .then(({ book }) => ({ ok: true, book }))
              .catch((error) => ({
                ok: false,
                message: `${result?.message || 'No match found online.'} AI: ${error.message}`
              }));
          }
          update(t.id, (item) => {
            const took = formatDuration(Date.now() - t0);
            if (!result?.ok)
              return {
                lookup: 'none',
                lookupMessage: `${result?.message || 'No match found online.'} (${took})`
              };
            const edit = mergeLookup(item.edit, result.book);
            const match = item.match || findInLibrary(edit, item.fingerprint);
            return {
              edit,
              match,
              add: match ? false : item.add,
              lookup: 'done',
              lookupMessage: '',
              lookupTook: `Details found ${via} in ${took}`
            };
          });
        }
      } catch (error) {
        chunk.forEach((t) => update(t.id, { lookup: 'none', lookupMessage: error.message }));
      }
    }
  };

  const addFiles = async (fileList) => {
    setSaveResult(null);
    setMessage('');
    const picked = [...fileList].filter((f) => fileTypes.includes(extensionOfName(f.name)));
    const skipped = fileList.length - picked.length;
    if (skipped)
      setMessage(
        `${skipped} file${skipped === 1 ? ' isn’t' : 's aren’t'} an e-book and ${skipped === 1 ? 'was' : 'were'} skipped.`
      );
    if (!picked.length) return;
    const fresh = picked.map((file) => ({
      id: `pick-${(nextId += 1)}`,
      file,
      name: file.name,
      // Android/desktop folder picks carry "Folder/Sub/Book.epub"; single picks are just the name.
      relativePath: (file.webkitRelativePath || file.name).replace(/\\/g, '/'),
      ext: extensionOfName(file.name),
      size: file.size,
      modifiedAt: file.lastModified ? new Date(file.lastModified).toISOString() : undefined,
      state: 'reading',
      edit: { title: '', author: '', isbn: '' },
      match: null,
      duplicateOf: null,
      add: true,
      lookup: 'idle'
    }));
    setItems((current) => {
      // Picking the same file twice replaces the earlier entry.
      const incoming = new Set(fresh.map((f) => f.relativePath));
      return [...current.filter((item) => !incoming.has(item.relativePath)), ...fresh];
    });

    await libraryReadyRef.current;
    // Read one file at a time: phones have little memory to spare.
    const ready = [];
    for (const item of fresh) {
      const { meta, fingerprint, coverBlob } = await readPickedBook(item.file);
      let preview = '';
      if (coverBlob) {
        preview = URL.createObjectURL(coverBlob);
        previewsRef.current.push(preview);
      }
      const edit = {
        title: meta.title,
        author: meta.author,
        isbn: meta.isbn,
        publisher: meta.publisher,
        publishedYear: meta.publishedYear,
        language: meta.language,
        description: meta.description,
        totalPages: meta.pages || null,
        genre: meta.subjects?.slice(0, 3).join(', ') || '',
        shelf: guessShelf(`${meta.subjects?.join(' ')} ${meta.title}`)
      };
      const match = findInLibrary(edit, fingerprint);
      setItems((current) => {
        const twin = fingerprint && current.find((c) => c.id !== item.id && c.fingerprint === fingerprint);
        const duplicateOf = twin ? twin.relativePath : null;
        return current.map((c) =>
          c.id === item.id
            ? {
                ...c,
                state: meta.metadataError && !meta.title ? 'error' : 'ready',
                error: meta.metadataError,
                fingerprint,
                preview,
                coverBlob: coverBlob || null,
                edit,
                match,
                duplicateOf,
                add: !match && !duplicateOf
              }
            : c
        );
      });
      if (!match && edit.title) ready.push({ id: item.id, edit, fingerprint });
      // Look books up in small batches while the rest are still being read.
      if (ready.length >= LOOKUP_BATCH) lookupOnline(ready.splice(0));
    }
    if (ready.length) await lookupOnline(ready);
  };

  const onPick = (event) => {
    const { files } = event.target;
    if (files?.length) addFiles(files);
    event.target.value = '';
  };

  const removeItem = (id) => setItems((current) => current.filter((item) => item.id !== id));

  const readyItems = items.filter((item) => item.state !== 'reading');
  const selectableItems = readyItems.filter((item) => !item.match && !item.duplicateOf);
  const toAdd = selectableItems.filter((item) => item.add);
  const allSelected = selectableItems.length > 0 && toAdd.length === selectableItems.length;
  const setAllSelected = (checked) =>
    setItems((current) =>
      current.map((item) =>
        item.state !== 'reading' && !item.match && !item.duplicateOf ? { ...item, add: checked } : item
      )
    );
  const busyReading = items.some((item) => item.state === 'reading');
  const busyLookup = items.some((item) => item.lookup === 'loading');
  const label = device.label.trim();
  const labelInvalid = /[/\\]/.test(label);
  const showDevice = editingDevice || !label || labelInvalid;

  // Uploads each saved file to R2, one at a time (phones have little memory and bandwidth to spare).
  // Books already in the cloud are skipped. Stops early if R2 isn't configured, or if cancelled.
  const uploadSavedFiles = async (results) => {
    const inCloud = new Set((library || []).filter((b) => b.cloudKey).map((b) => b.id));
    for (const r of results) {
      if (r.bookId && inCloud.has(r.bookId)) {
        const matched = readyItems.find((c) => c.relativePath === r.relativePath);
        if (matched) update(matched.id, { uploadStatus: 'already', uploadError: '' });
      }
    }
    const targets = results
      .filter((r) => r.bookId && !inCloud.has(r.bookId))
      .map((r) => ({ result: r, item: readyItems.find((c) => c.relativePath === r.relativePath) }))
      .filter((t) => t.item?.file);
    const summary = {
      uploaded: 0,
      skipped: results.filter((r) => r.bookId).length - targets.length,
      duplicatesSkipped: 0,
      failed: []
    };
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    // Another book already has this one in the cloud: ask, and offer to reuse the answer for the rest.
    let rememberedChoice = null;
    for (const [i, { result, item }] of targets.entries()) {
      if (controller.signal.aborted) {
        summary.cancelled = targets.length - i;
        for (const rest of targets.slice(i)) {
          update(rest.item.id, { uploadStatus: 'cancelled', uploadError: '' });
        }
        break;
      }
      update(item.id, { uploadStatus: 'uploading', uploadError: '' });
      setUploadProgress(`Uploading ${i + 1} of ${targets.length} to Cloudflare: ${item.edit.title || item.name}…`);
      try {
        const askDuplicate = async (duplicate, { fileName }) => {
          if (rememberedChoice) return rememberedChoice;
          const { askCloudDuplicate } = await import('@components/admin/books/CloudDuplicateDialog');
          const { choice, applyToAll } = await askCloudDuplicate(duplicate, {
            fileName,
            remaining: targets.length - i - 1
          });
          if (applyToAll) rememberedChoice = choice;
          return choice;
        };
        const uploaded = await uploadBookFileToCloud(result.bookId, item.file, {
          askDuplicate,
          signal: controller.signal
        });
        if (uploaded) {
          summary.uploaded += 1;
          update(item.id, { uploadStatus: 'uploaded', uploadError: '' });
        } else {
          summary.duplicatesSkipped += 1;
          update(item.id, { uploadStatus: 'duplicate', uploadError: '' });
        }
      } catch (error) {
        if (error.name === 'AbortError') {
          summary.cancelled = targets.length - i;
          for (const rest of targets.slice(i)) {
            update(rest.item.id, { uploadStatus: 'cancelled', uploadError: '' });
          }
          break;
        }
        update(item.id, { uploadStatus: 'error', uploadError: error.message || 'Upload failed.' });
        summary.failed.push({ relativePath: item.relativePath, error: error.message });
        if (error.status === 400 && /not configured/i.test(error.message)) {
          summary.notConfigured = true;
          break;
        }
      }
    }
    uploadAbortRef.current = null;
    setUploadProgress('');
    return summary;
  };

  const handleCreateCollection = async (event) => {
    event?.preventDefault?.();
    const trimmed = newCollectionLabel.trim();
    if (!trimmed || creatingCollection) return;
    setCreatingCollection(true);
    setCollectionError('');
    try {
      const created = await createCollection(trimmed);
      setCollections((cur) => (cur.some((c) => c.id === created.id) ? cur : [...cur, created]));
      setShelf(created.id);
      setNewCollectionLabel('');
      setShowNewCollection(false);
    } catch (error) {
      setCollectionError(error.message || 'Could not create collection.');
    } finally {
      setCreatingCollection(false);
    }
  };

  const cancelUpload = () => uploadAbortRef.current?.abort();

  const save = async () => {
    if (saving || library === null || !label || labelInvalid || !toAdd.length) return;
    setSaving(true);
    setSaveResult(null);
    setMessage('');
    const results = [];
    const targetsToSave = toAdd;
    try {
      for (let i = 0; i < targetsToSave.length; i += SAVE_BATCH) {
        const chunk = targetsToSave.slice(i, i + SAVE_BATCH);
        // New books without an online cover keep the cover embedded in the file.
        const covers = await Promise.all(
          chunk.map((item) =>
            item.add && !item.match && !item.edit.coverUrl && item.coverBlob ? coverBlobToDataUrl(item.coverBlob) : ''
          )
        );
        const data = await postJson('/api/admin/books/devices/picked', {
          device: { label, kind: device.kind },
          files: chunk.map((item, index) => ({
            relativePath: item.relativePath,
            name: item.name,
            ext: item.ext,
            size: item.size,
            modifiedAt: item.modifiedAt,
            title: item.edit.title,
            author: item.edit.author,
            isbn: item.edit.isbn,
            fingerprint: item.fingerprint || null,
            ...(item.match ? { bookId: item.match.book.id } : {}),
            ...(item.add && !item.match
              ? {
                  add: {
                    shelf: item.edit.shelfOverride || (shelf === 'auto' ? item.edit.shelf || 'wishlist' : shelf),
                    status,
                    details: {
                      ...Object.fromEntries(
                        DETAIL_FIELDS.filter(
                          (k) => item.edit[k] !== undefined && item.edit[k] !== '' && item.edit[k] !== null
                        ).map((k) => [k, item.edit[k]])
                      ),
                      ...(covers[index] ? { coverImage: covers[index] } : {})
                    }
                  }
                }
              : {})
          }))
        });
        results.push(...data.results);
        // Mark saved rows so a second Save doesn't add the same books again.
        for (const r of data.results) {
          const item = chunk.find((c) => c.relativePath === r.relativePath);
          if (item && r.bookId)
            update(item.id, {
              match: { reason: r.added ? 'added now' : 'linked', book: { id: r.bookId, title: item.edit.title } },
              add: false
            });
        }
      }
      const cloud = uploadToCloud ? await uploadSavedFiles(results) : null;
      setSaveResult({
        catalogued: results.filter((r) => r.catalogId).length,
        added: results.filter((r) => r.added).length,
        linked: results.filter((r) => r.linked).length,
        failed: results.filter((r) => r.error),
        cloud
      });
    } catch (error) {
      setMessage(
        results.length
          ? 'Some books were saved. Your selection is still here. Tap Save to retry the rest.'
          : 'Couldn’t save. Your files are still selected. Check your connection and tap Save again.'
      );
      if (results.length)
        setSaveResult({
          catalogued: results.filter((r) => r.catalogId).length,
          added: results.filter((r) => r.added).length,
          linked: results.filter((r) => r.linked).length,
          failed: results.filter((r) => r.error)
        });
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder-stone-500 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100';

  return (
    <div className='space-y-5 pb-48'>
      {/* 1. Where the books are */}
      <section aria-labelledby='device-heading' className='space-y-3'>
        {label && !labelInvalid && (
          <button
            type='button'
            aria-expanded={showDevice}
            aria-controls='device-settings'
            onClick={() => setEditingDevice(!editingDevice)}
            className='flex w-full min-h-11 items-center justify-between gap-3 text-left text-sm md:hidden'
          >
            <span className='break-all'>
              Location · <strong>{label}</strong>
            </span>
            <span className='font-semibold underline'>{editingDevice ? 'Done' : 'Edit'}</span>
          </button>
        )}
        <h2 id='device-heading' className='sr-only md:not-sr-only text-base font-bold text-stone-900 dark:text-white'>
          1. Name this device
        </h2>
        <div id='device-settings' className={`${showDevice ? 'grid' : 'hidden'} md:grid gap-3 sm:grid-cols-[1fr_auto]`}>
          <div>
            <label
              htmlFor='device-label'
              className='mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300'
            >
              Location name, shown with each book
            </label>
            <input
              id='device-label'
              className={inputClass}
              value={device.label}
              maxLength={80}
              placeholder='e.g. Sukh’s iPhone'
              aria-invalid={labelInvalid || undefined}
              aria-describedby={labelInvalid ? 'device-label-error' : undefined}
              onChange={(e) => {
                setEditingDevice(true);
                saveDevice({ ...device, label: e.target.value });
              }}
            />
            {labelInvalid && (
              <p id='device-label-error' className='mt-1 text-xs font-medium text-rose-700 dark:text-rose-400'>
                Use a name without “/” or “\”.
              </p>
            )}
          </div>
          <fieldset>
            <legend className='mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300'>Type</legend>
            <div className='grid grid-cols-2 gap-1 rounded-xl border border-stone-200 bg-white p-1 dark:border-stone-800 dark:bg-stone-900 sm:flex'>
              {KINDS.map(({ id, label: kindLabel, Icon }) => (
                <button
                  key={id}
                  type='button'
                  aria-pressed={device.kind === id}
                  onClick={() => saveDevice({ ...device, kind: id })}
                  className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                    device.kind === id
                      ? 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  <Icon className='size-3.5' aria-hidden='true' /> {kindLabel}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      {/* 2. Pick the books */}
      <section aria-labelledby='pick-heading' className='space-y-3'>
        <h2 id='pick-heading' className='text-base font-bold text-stone-900 dark:text-white'>
          <span className='hidden md:inline'>2. </span>Choose books on this device
        </h2>
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            disabled={!label || labelInvalid}
            onClick={() => fileInputRef.current?.click()}
            className='inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50'
          >
            <FiUploadCloud className='size-4' aria-hidden='true' /> Choose books
          </button>
          {folderPicking && (
            <button
              type='button'
              disabled={!label || labelInvalid}
              onClick={() => folderInputRef.current?.click()}
              className='inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800'
            >
              <FiFolder className='size-4' aria-hidden='true' /> Choose a folder
            </button>
          )}
          <input
            ref={fileInputRef}
            type='file'
            multiple
            // iOS greys out files whose type it doesn't recognise (MOBI, AZW…), so accept anything there and filter here.
            accept={appleMobile ? undefined : fileTypes.map((e) => `.${e}`).join(',')}
            onChange={onPick}
            className='sr-only'
            tabIndex={-1}
            aria-hidden='true'
          />
          <input
            ref={folderInputRef}
            type='file'
            webkitdirectory=''
            multiple
            onChange={onPick}
            className='sr-only'
            tabIndex={-1}
            aria-hidden='true'
          />
        </div>
        <div className='flex flex-wrap items-center gap-1.5'>
          <span className='text-[11px] font-semibold text-stone-600 dark:text-stone-400'>File types:</span>
          {PICKABLE_EXTENSIONS.map((ext) => {
            const on = fileTypes.includes(ext);
            return (
              <button
                key={ext}
                type='button'
                aria-pressed={on}
                onClick={() =>
                  setFileTypes((cur) => {
                    const next = on ? cur.filter((x) => x !== ext) : [...cur, ext];
                    saveBookSettings({ ...loadBookSettings(), fileTypes: next });
                    return next.length ? next : cur;
                  })
                }
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${on ? 'border-amber-400 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' : 'border-stone-300 text-stone-500 dark:border-stone-700'}`}
              >
                {fileTypeLabel(ext)}
              </button>
            );
          })}
        </div>
        {!label && <p className='text-xs text-stone-600 dark:text-stone-400'>Name the device first.</p>}
        <p className='flex items-start gap-2 text-xs leading-5 text-stone-600 dark:text-stone-400'>
          <FiInfo className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
          <span>
            {appleMobile
              ? 'On iPhone and iPad, books in Apple Books can’t be picked; choose them from the Files app (On My iPhone, iCloud Drive…). '
              : ''}
            We look up book details online. Your originals stay here. To manage files, connect this device to your
            computer and use{' '}
            <Link href='/admin/books/scan' className='font-semibold text-amber-800 underline dark:text-amber-300'>
              Scan devices &amp; folders
            </Link>
            .
          </span>
        </p>
        {libraryError && (
          <p role='alert' className='text-xs text-rose-700 dark:text-rose-400'>
            {libraryError}{' '}
            <button type='button' className='min-h-11 font-bold underline' onClick={loadLibrary}>
              Retry library check
            </button>
          </p>
        )}
        {message && (
          <p role='status' className='text-xs font-medium text-stone-700 dark:text-stone-300'>
            {message}
          </p>
        )}
      </section>

      {/* <span className='hidden md:inline'>3. </span>Review books */}
      {items.length > 0 && (
        <section aria-labelledby='review-heading' className='space-y-3'>
          <div className='flex flex-wrap items-end justify-between gap-3'>
            <div>
              <h2 id='review-heading' className='text-base font-bold text-stone-900 dark:text-white'>
                <span className='hidden md:inline'>3. </span>Review books
              </h2>
              <p className='text-xs text-stone-600 dark:text-stone-400' aria-live='polite'>
                {items.length} file{items.length === 1 ? '' : 's'}
                {busyReading ? ` · reading ${items.filter((i) => i.state === 'reading').length}…` : ''}
                {busyLookup ? ' · looking up details online…' : ''}
                {!busyReading && !busyLookup ? ` · ${toAdd.length} to add to the library` : ''}
              </p>
            </div>
            <div className='flex flex-wrap items-end gap-2'>
              <label className='text-xs font-semibold text-stone-700 dark:text-stone-300'>
                <span className='mb-1 block'>Collection for new books</span>
                <select value={shelf} onChange={(e) => setShelf(e.target.value)} className={`${inputClass} w-auto`}>
                  <option value='auto'>Best guess per book</option>
                  {collections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type='button'
                onClick={() => {
                  setShowNewCollection((v) => !v);
                  setCollectionError('');
                }}
                className='inline-flex min-h-11 items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800'
              >
                + New collection
              </button>
              <label className='text-xs font-semibold text-stone-700 dark:text-stone-300'>
                <span className='mb-1 block'>Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputClass} w-auto`}>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {showNewCollection && (
              <form
                onSubmit={handleCreateCollection}
                className='flex w-full flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5 dark:border-stone-800 dark:bg-stone-900/60'
              >
                <label className='sr-only' htmlFor='new-collection-name'>
                  New collection name
                </label>
                <input
                  id='new-collection-name'
                  type='text'
                  value={newCollectionLabel}
                  onChange={(e) => setNewCollectionLabel(e.target.value)}
                  placeholder='e.g. German Learning, History…'
                  maxLength={60}
                  className={`${inputClass} min-w-[200px] flex-1`}
                  autoFocus
                />
                <button
                  type='submit'
                  disabled={creatingCollection || !newCollectionLabel.trim()}
                  className='inline-flex min-h-11 items-center rounded-xl bg-amber-600 px-3.5 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50'
                >
                  {creatingCollection ? 'Creating…' : 'Create'}
                </button>
                <button
                  type='button'
                  onClick={() => {
                    setShowNewCollection(false);
                    setNewCollectionLabel('');
                    setCollectionError('');
                  }}
                  className='inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-semibold text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800'
                >
                  Cancel
                </button>
                {collectionError && (
                  <p role='alert' className='w-full text-xs font-medium text-rose-700 dark:text-rose-400'>
                    {collectionError}
                  </p>
                )}
              </form>
            )}
          </div>

          {selectableItems.length > 0 && (
            <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-900/50'>
              <label className='inline-flex min-h-8 cursor-pointer items-center gap-2 font-semibold text-stone-800 dark:text-stone-200'>
                <input
                  type='checkbox'
                  checked={allSelected}
                  onChange={(e) => setAllSelected(e.target.checked)}
                  className='size-4 accent-amber-600'
                />
                Select all ({toAdd.length} of {selectableItems.length} selected)
              </label>
              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  onClick={() => setAllSelected(true)}
                  disabled={allSelected}
                  className='font-semibold text-amber-800 hover:underline disabled:opacity-40 dark:text-amber-300'
                >
                  Select all
                </button>
                <span aria-hidden='true' className='text-stone-300 dark:text-stone-700'>
                  ·
                </span>
                <button
                  type='button'
                  onClick={() => setAllSelected(false)}
                  disabled={toAdd.length === 0}
                  className='font-semibold text-stone-600 hover:underline disabled:opacity-40 dark:text-stone-400'
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <ul className='divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-950/60'>
            {items.map((item) => {
              const cover = item.preview || item.edit.coverUrl;
              return (
                <li key={item.id} className='flex gap-3 p-3 sm:p-4'>
                  <div className='h-24 w-16 shrink-0 overflow-hidden rounded-md bg-stone-200 dark:bg-stone-800'>
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element -- local blob or remote cover preview
                      <img src={cover} alt='' className='h-full w-full object-cover' />
                    ) : (
                      <div className='flex h-full items-end bg-gradient-to-br from-amber-800 to-stone-950 p-1.5'>
                        <span className='line-clamp-3 text-[11px] font-bold leading-tight text-white'>
                          {item.edit.title || item.name}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className='min-w-0 flex-1 space-y-1.5'>
                    {item.state === 'reading' ? (
                      <p className='flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300'>
                        <FiLoader className='size-4 animate-spin motion-reduce:animate-none' aria-hidden='true' />{' '}
                        Reading {item.name}…
                      </p>
                    ) : (
                      <>
                        <label className='sr-only' htmlFor={`${item.id}-title`}>
                          Title
                        </label>
                        <input
                          id={`${item.id}-title`}
                          value={item.edit.title}
                          placeholder='Title'
                          onChange={(e) => update(item.id, (it) => ({ edit: { ...it.edit, title: e.target.value } }))}
                          className='w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-stone-900 hover:border-stone-300 focus:border-amber-500 focus:outline-none dark:text-white dark:hover:border-stone-700'
                        />
                        <label className='sr-only' htmlFor={`${item.id}-author`}>
                          Author
                        </label>
                        <input
                          id={`${item.id}-author`}
                          value={item.edit.author}
                          placeholder='Author'
                          onChange={(e) => update(item.id, (it) => ({ edit: { ...it.edit, author: e.target.value } }))}
                          className='w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs text-stone-700 hover:border-stone-300 focus:border-amber-500 focus:outline-none dark:text-stone-300 dark:hover:border-stone-700'
                        />
                        <p
                          className='truncate px-1 text-[11px] leading-4 text-stone-600 dark:text-stone-400'
                          title={item.relativePath}
                        >
                          {item.ext.toUpperCase()} · {formatBytes(item.size)}
                          {item.edit.totalPages ? ` · ${item.edit.totalPages} pages` : ''}
                          {item.relativePath.includes('/')
                            ? ` · ${item.relativePath.split('/').slice(0, -1).join('/')}`
                            : ''}
                        </p>
                        <div className='flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs'>
                          {item.match ? (
                            <span className='inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-400'>
                              <FiCheck className='size-3.5' aria-hidden='true' />
                              {item.match.reason === 'added now'
                                ? 'Added to your library'
                                : item.match.reason === 'linked'
                                  ? 'Linked to your library'
                                  : `In your library (${item.match.reason})`}
                            </span>
                          ) : item.duplicateOf ? (
                            <span className='inline-flex items-center gap-1 font-semibold text-stone-700 dark:text-stone-300'>
                              <FiAlertTriangle className='size-3.5' aria-hidden='true' /> Same file as{' '}
                              {item.duplicateOf}
                            </span>
                          ) : (
                            <label className='inline-flex min-h-8 items-center gap-2 font-semibold text-stone-800 dark:text-stone-200'>
                              <input
                                type='checkbox'
                                checked={item.add}
                                onChange={(e) => update(item.id, { add: e.target.checked })}
                                className='size-4 accent-amber-600'
                              />
                              Add to library
                            </label>
                          )}
                          {item.lookup === 'loading' && (
                            <span className='text-stone-600 dark:text-stone-400'>
                              {item.lookupVia === 'AI' ? 'Asking AI…' : 'Looking up online…'}{' '}
                              <span className='tabular-nums'>
                                <Elapsed startedAt={item.lookupStartedAt} />
                              </span>
                            </span>
                          )}
                          {item.lookup === 'done' && (
                            <span className='text-stone-600 dark:text-stone-400'>
                              {item.lookupTook || 'Details found online'}
                            </span>
                          )}
                          {item.lookup === 'none' && item.lookupMessage && (
                            <span className='text-stone-600 dark:text-stone-400'>{item.lookupMessage}</span>
                          )}
                          {item.uploadStatus === 'uploading' && (
                            <span className='inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'>
                              <FiLoader className='size-3 animate-spin motion-reduce:animate-none' aria-hidden='true' />
                              Uploading to R2…
                            </span>
                          )}
                          {item.uploadStatus === 'uploaded' && (
                            <span className='inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'>
                              <FiUploadCloud className='size-3' aria-hidden='true' />
                              Uploaded to R2
                            </span>
                          )}
                          {item.uploadStatus === 'already' && (
                            <span className='inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-800 dark:bg-sky-900/40 dark:text-sky-200'>
                              <FiCheck className='size-3' aria-hidden='true' />
                              Already in R2
                            </span>
                          )}
                          {item.uploadStatus === 'duplicate' && (
                            <span className='inline-flex items-center gap-1 rounded-full bg-stone-200 px-2 py-0.5 font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-300'>
                              Duplicate skipped
                            </span>
                          )}
                          {item.uploadStatus === 'cancelled' && (
                            <span className='inline-flex items-center gap-1 rounded-full bg-stone-200 px-2 py-0.5 font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-300'>
                              Upload cancelled
                            </span>
                          )}
                          {item.uploadStatus === 'error' && (
                            <span
                              title={item.uploadError || 'Upload failed'}
                              className='inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
                            >
                              <FiAlertTriangle className='size-3' aria-hidden='true' />
                              Upload failed
                            </span>
                          )}
                          {item.state === 'error' && item.error && (
                            <span className='text-rose-700 dark:text-rose-400'>{item.error}</span>
                          )}
                        </div>
                        <button
                          type='button'
                          onClick={() =>
                            setExpanded((current) => {
                              const next = new Set(current);
                              next.has(item.id) ? next.delete(item.id) : next.add(item.id);
                              return next;
                            })
                          }
                          aria-expanded={expanded.has(item.id)}
                          className='inline-flex min-h-8 items-center gap-1 px-1 text-xs font-semibold text-amber-800 dark:text-amber-300'
                        >
                          {expanded.has(item.id) ? (
                            <FiChevronDown className='size-3.5' aria-hidden='true' />
                          ) : (
                            <FiChevronRight className='size-3.5' aria-hidden='true' />
                          )}
                          {expanded.has(item.id) ? 'Hide details' : 'Edit details'}
                        </button>
                        {expanded.has(item.id) && (
                          <ItemDetailEditor
                            item={item}
                            collections={collections}
                            setEdit={(patch) => update(item.id, (it) => ({ edit: { ...it.edit, ...patch } }))}
                          />
                        )}
                      </>
                    )}
                  </div>
                  <button
                    type='button'
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.edit.title || item.name} from this list`}
                    className='grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white'
                  >
                    <FiX className='size-4' />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {saveResult && (
        <div
          role='status'
          className='space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100'
        >
          <p className='font-bold'>
            Saved {saveResult.catalogued} file{saveResult.catalogued === 1 ? '' : 's'} under “{label}”.
            {saveResult.added ? ` ${saveResult.added} added to the library.` : ''}
            {saveResult.linked ? ` ${saveResult.linked} linked to books already there.` : ''}
          </p>
          {saveResult.cloud && (
            <p>
              {saveResult.cloud.notConfigured
                ? 'Originals are safe on this device. Set up Cloudflare R2 before retrying cloud uploads.'
                : `${saveResult.cloud.uploaded} uploaded to Cloudflare, so they open on any device.${
                    saveResult.cloud.skipped ? ` ${saveResult.cloud.skipped} already there.` : ''
                  }${
                    saveResult.cloud.duplicatesSkipped
                      ? ` ${saveResult.cloud.duplicatesSkipped} skipped: another book already has ${saveResult.cloud.duplicatesSkipped === 1 ? 'it' : 'them'} in the cloud.`
                      : ''
                  }${
                    saveResult.cloud.cancelled
                      ? ` Cancelled: ${saveResult.cloud.cancelled} not uploaded. Their details are saved; upload them from each book’s page whenever you like.`
                      : ''
                  }`}
            </p>
          )}
          {saveResult.cloud?.failed.length > 0 && !saveResult.cloud.notConfigured && (
            <ul className='list-disc pl-5 text-rose-800 dark:text-rose-300'>
              {saveResult.cloud.failed.map((f) => (
                <li key={`cloud-${f.relativePath}`}>
                  {f.relativePath} wasn’t uploaded. Retry from the book’s page.
                  <details>
                    <summary>Technical details</summary>
                    {f.error}
                  </details>
                </li>
              ))}
            </ul>
          )}
          {saveResult.failed.length > 0 && (
            <ul className='list-disc pl-5 text-rose-800 dark:text-rose-300'>
              {saveResult.failed.map((f) => (
                <li key={f.relativePath}>
                  {f.relativePath} wasn’t saved. Check its details and retry.
                  <details>
                    <summary>Technical details</summary>
                    {f.error}
                  </details>
                </li>
              ))}
            </ul>
          )}
          <p className='flex flex-wrap gap-x-4 gap-y-1'>
            <Link href='/admin/books/devices' className='font-semibold underline'>
              See them under On my devices
            </Link>
            <Link href='/admin/books' className='font-semibold underline'>
              Open the library
            </Link>
          </p>
        </div>
      )}

      {/* Save bar: always reachable on a phone */}
      {readyItems.length > 0 && (
        <div className='fixed inset-x-0 bottom-[calc(65px+env(safe-area-inset-bottom))] md:bottom-0 z-40 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95'>
          {/* Right padding keeps Save clear of the floating Ask AI button (bottom-right) on narrower screens. */}
          <div className='mx-auto flex max-w-3xl items-center justify-between gap-3 md:pr-28 xl:pr-0'>
            <div className='min-w-0 space-y-1'>
              <p
                className='max-h-24 overflow-y-auto break-words text-sm text-stone-700 dark:text-stone-300'
                aria-live='polite'
              >
                {libraryError ? (
                  libraryError
                ) : saving ? (
                  uploadProgress || 'Saving to your library…'
                ) : message ? (
                  <strong className='text-rose-700 dark:text-rose-300'>{message}</strong>
                ) : saveResult ? (
                  <>
                    Saved {saveResult.catalogued} · Added {saveResult.added} · Linked {saveResult.linked}
                    {saveResult.cloud &&
                      ` · Uploaded ${saveResult.cloud.uploaded} · Already in R2 ${saveResult.cloud.skipped}${
                        saveResult.cloud.duplicatesSkipped
                          ? ` · Duplicates skipped ${saveResult.cloud.duplicatesSkipped}`
                          : ''
                      }`}
                    {(saveResult.failed.length > 0 || saveResult.cloud?.failed.length > 0) && (
                      <strong className='block text-rose-700 dark:text-rose-300'>
                        {saveResult.failed.length
                          ? 'Some books weren’t saved. Review the save results.'
                          : 'Cloud upload incomplete. See the results for next steps.'}
                      </strong>
                    )}
                  </>
                ) : (
                  <>
                    {toAdd.length} of {selectableItems.length} selected ·{' '}
                    {library === null
                      ? 'Loading library…'
                      : toAdd.length === 0
                        ? 'Select at least one book'
                        : 'Tap Save to continue'}
                  </>
                )}
              </p>
              <label className='flex min-h-11 items-center gap-2 text-xs text-stone-800 dark:text-stone-200'>
                <input
                  type='checkbox'
                  checked={uploadToCloud}
                  onChange={(e) => setUploadToCloud(e.target.checked)}
                  disabled={saving}
                  className='size-4 rounded border-stone-400 accent-amber-600'
                />
                <span>
                  Save a cloud copy
                  <small className='block text-xs'>{uploadToCloud ? 'Cloudflare R2' : 'Off · Details only'}</small>
                </span>
              </label>
            </div>
            <div className='flex shrink-0 items-center gap-2'>
              {saving && uploadProgress && (
                <button
                  type='button'
                  onClick={cancelUpload}
                  className='inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-sm font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  title='Stop uploading the rest; books already saved and uploaded stay that way'
                >
                  <FiX className='size-4' aria-hidden='true' /> Cancel
                </button>
              )}
              <button
                type='button'
                onClick={libraryError ? loadLibrary : save}
                disabled={
                  !libraryError &&
                  (saving || busyReading || !label || labelInvalid || library === null || !toAdd.length)
                }
                className='inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-800 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50'
              >
                {saving ? (
                  <FiLoader className='size-4 animate-spin motion-reduce:animate-none' aria-hidden='true' />
                ) : (
                  <FiCheck className='size-4' aria-hidden='true' />
                )}
                {libraryError
                  ? 'Retry'
                  : saving
                    ? uploadProgress
                      ? 'Uploading…'
                      : 'Saving…'
                    : toAdd.length > 0
                      ? `Save (${toAdd.length})`
                      : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DeviceBookPicker;
