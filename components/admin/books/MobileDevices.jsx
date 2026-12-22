import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  FiBookOpen,
  FiPlus,
  FiSearch,
  FiSliders,
  FiMoreHorizontal,
  FiRefreshCw,
  FiSmartphone,
  FiHardDrive,
  FiTablet,
  FiX,
  FiCheck,
  FiCloud
} from 'react-icons/fi';
import { formatBytes } from '@utils/books/library/scannerModel';
import { isPickedPath } from '@utils/books/cloudUploadClient';
import { getBookCoverSrc } from '@utils/books/bookService';
import { removable } from './DeviceManagement';
import s from './MobileDevices.module.css';

const views = { present: 'All files', notInLibrary: 'Not in library', inLibrary: 'In library', missing: 'Missing' };
const orders = { title: 'Title', recent: 'Newest file', size: 'Largest', folder: 'Folder' };
const title = (f) => f.title || f.name;
const keyOf = (f) => (f.bookId ? 'book:' + f.bookId : 'file:' + f.id);
const readUrl = (f, available) => {
  if (f.cloudKey && f.bookId && /\.(pdf|epub|txt)$/i.test(f.cloudFileName || f.name))
    return '/admin/books/read?bookId=' + encodeURIComponent(f.bookId);
  if (!f.missing && available.has(f.path) && ['epub', 'pdf', 'txt'].includes(f.ext))
    return '/admin/books/read?path=' + encodeURIComponent(f.path);
  return null;
};

function Cover({ file }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!file.bookId) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        fetch('/api/admin/books/' + encodeURIComponent(file.bookId), { signal: controller.signal })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (!controller.signal.aborted) setSrc(getBookCoverSrc(data?.book));
          })
          .catch(() => {});
      },
      { rootMargin: '100px' }
    );
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [file.bookId]);
  return (
    <span aria-hidden='true' ref={ref} className={s.cover}>
      {src ? (
        <Image width={57} height={85} unoptimized alt='' src={src} onError={() => setSrc(null)} />
      ) : (
        <>
          {title(file).slice(0, 1)}
          <small>{file.ext.toUpperCase()}</small>
        </>
      )}
    </span>
  );
}

function Sheet({ heading, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.sheet}
      aria-label={heading}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current && e.clientY < ref.current.getBoundingClientRect().top) close();
      }}
    >
      <div className={s.heading}>
        <h2>{heading}</h2>
        <button aria-label='Close' onClick={close}>
          <FiX />
        </button>
      </div>
      <div className={s.options}>{children}</div>
    </dialog>
  );
}

export default function MobileDevices({
  manage,
  files,
  error,
  load,
  access,
  available,
  devices,
  device,
  setDevice,
  view,
  setView,
  format,
  setFormat,
  formats,
  query,
  setQuery,
  sort,
  setSort,
  visible,
  limit,
  setLimit,
  transfers,
  timeAgo,
  targets
}) {
  const {
    jobs,
    setJobs,
    upload,
    busyId,
    bulkUploading,
    notice,
    setNotice,
    addError,
    addToLibrary,
    selectedFileIds: selected,
    setSelectedFileIds: setSelected
  } = transfers;
  const [sheet, setSheet] = useState('');
  const [active, setActive] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const pick = useRef(null);
  const pickTarget = useRef();
  const close = () => setSheet('');
  const openManagement = (selection) => {
    close();
    setSelecting(false);
    manage(selection);
  };
  const groups = useMemo(() => {
    const map = new Map();
    for (const f of visible) {
      const key = keyOf(f);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(f);
    }
    return [...map.values()];
  }, [visible]);
  const copyCounts = useMemo(() => {
    const counts = new Map();
    for (const f of files || []) if (f.bookId) counts.set(f.bookId, (counts.get(f.bookId) || 0) + 1);
    return counts;
  }, [files]);
  const removableMatches = visible.filter(removable);
  const selectedFiles = (files || []).filter((f) => selected.has(f.id));
  const hidden =
    selected.size -
    groups
      .slice(0, limit)
      .flat()
      .filter((f) => selected.has(f.id)).length;
  const failed = jobs.filter((j) => j.state === 'failed');
  const completed = jobs.filter((j) => j.state === 'uploaded').length;
  const picked = jobs.find((j) => j.picked && j.error);
  const failedIds = new Set(failed.map((job) => job.id));
  const retries = (files || []).filter((f) => available.has(f.path) && failedIds.has(f.id));
  const pickedRetry = picked && files?.find((f) => f.id === picked.id);
  const filtered = device !== 'all' || view !== 'present' || format !== 'all' || query;
  const reset = () => {
    setDevice('all');
    setView('present');
    setFormat('all');
    setQuery('');
    setSort('title');
  };
  const selectFile = (f) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(f.id)) next.delete(f.id);
      else next.add(f.id);
      return next;
    });
  };
  const status = (d) =>
    d.pickedOnly
      ? 'Browser files'
      : access === 'checking'
        ? 'Checking…'
        : access === 'disabled'
          ? 'Local access off'
          : access === 'unknown'
            ? 'Unknown'
            : d.connected
              ? 'Connected'
              : 'Offline';
  const choose = (f) => {
    close();
    pickTarget.current = f;
    pick.current.click();
  };
  const details = (f) => {
    setActive(f);
    setSheet('book');
  };
  const run = (items) => {
    close();
    setSelecting(false);
    upload(items);
  };
  const fileActions = (f) => {
    const read = readUrl(f, available);
    const local = available.has(f.path);
    return (
      <section key={f.id}>
        <strong>
          {f.deviceLabel} · {f.ext.toUpperCase()} · {formatBytes(f.size)}
        </strong>
        <p>{f.relativePath}</p>
        {f.sourceLabel && f.sourceLabel !== f.deviceLabel && <p>Scanned as {f.sourceLabel}</p>}
        {f.cloudKey && <p>Cloud copy · {f.cloudFileName || f.name}</p>}
        <p>
          {f.missing
            ? 'Missing'
            : local
              ? 'Available locally'
              : isPickedPath(f.path)
                ? 'Browser file'
                : 'Local file unavailable'}{' '}
          · Last seen {timeAgo(f.lastSeenAt) || 'unknown'}
        </p>
        {read && <Link href={read}>Read</Link>}
        {f.bookId ? (
          <Link href={'/admin/books/' + encodeURIComponent(f.bookId)}>Library details</Link>
        ) : (
          !f.missing && (
            <button
              disabled={!!busyId}
              onClick={() => {
                close();
                addToLibrary(f);
              }}
            >
              Add to library
            </button>
          )
        )}
        {local && (
          <>
            <button
              disabled={!!busyId}
              onClick={() => {
                setActive(f);
                setSheet('confirm');
              }}
            >
              {f.cloudKey ? 'Sync again' : 'Upload to cloud'}
            </button>
            <button
              disabled={!!busyId || (!selected.has(f.id) && selectedFiles.some((other) => keyOf(other) === keyOf(f)))}
              onClick={() => {
                selectFile(f);
                close();
              }}
            >
              {selected.has(f.id) ? 'Remove from selection' : 'Select for upload'}
            </button>
          </>
        )}
        {isPickedPath(f.path) && !f.missing && (
          <button disabled={!!busyId} onClick={() => choose(f)}>
            {f.cloudKey ? 'Choose file to sync again' : 'Choose file to upload'}
          </button>
        )}
        {!local && (!isPickedPath(f.path) || f.missing) && <Link href='/admin/books/scan'>Scan to locate file</Link>}
        {removable(f) ? (
          <button disabled={!!busyId} className={s.remove} onClick={() => openManagement([f])}>
            Remove or delete…
          </button>
        ) : (
          <p>Protected by your library</p>
        )}
      </section>
    );
  };
  const hasDock = jobs.length || selected.size || selecting || notice;
  const deviceList = expanded ? devices : devices.slice(0, 3);
  const activeCopies = sheet === 'book' && active ? files.filter((f) => keyOf(f) === keyOf(active)) : [];
  const batchReady =
    targets.length === selected.size && targets.length > 0 && new Set(targets.map(keyOf)).size === targets.length;
  return (
    <div className={s.page} data-dock={!!hasDock}>
      <div className={s.heading}>
        <h1>My devices</h1>
        <button onClick={load} disabled={!!busyId || access === 'checking'} aria-label='Refresh catalog'>
          <FiRefreshCw />
        </button>
        <button className={s.primary} onClick={() => setSheet('add')}>
          <FiPlus />
          Add
        </button>
      </div>
      {error ? (
        <div role='alert'>
          Couldn’t load your catalog. <button onClick={load}>Try again</button>
        </div>
      ) : !files ? (
        <p role='status'>Loading your books…</p>
      ) : !files.length ? (
        <div className={s.empty}>
          <h2>Find your first book</h2>
          <Link href='/admin/books/add-from-device'>Add from this device</Link>
          <Link href='/admin/books/scan'>Scan a device</Link>
        </div>
      ) : (
        <>
          <div className={s.search}>
            <label>
              <FiSearch />
              <input
                type='search'
                aria-label='Search books'
                placeholder='Search books or files'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button aria-label='Filter and sort' onClick={() => setSheet('filter')}>
              <FiSliders />
            </button>
          </div>
          <div className={s.line}>
            <h2>Devices</h2>
            <button onClick={() => setSheet('devices')}>Details</button>
          </div>
          {access === 'unknown' && (
            <div role='alert'>
              Couldn’t check local access. <button onClick={load}>Retry</button>
            </div>
          )}
          {deviceList.map((d) => {
            const Icon =
              d.kind === 'phone' ? FiSmartphone : ['kindle', 'ereader'].includes(d.kind) ? FiTablet : FiHardDrive;
            return (
              <button
                key={d.key}
                className={s.device}
                aria-pressed={device === d.key}
                onClick={() => setDevice(device === d.key ? 'all' : d.key)}
              >
                <Icon />
                <strong>{d.label}</strong>
                <span>{d.count}</span>
                <small data-online={d.connected}>{status(d)}</small>
              </button>
            );
          })}
          {devices.length > 3 && (
            <button onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show fewer' : 'Show all ' + devices.length + ' devices'}
            </button>
          )}
          <div className={s.tabs}>
            {Object.entries(views).map(([v, label]) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                {label}
              </button>
            ))}
          </div>
          <div className={s.line}>
            <span aria-live='polite'>
              {groups.length} {groups.length === 1 ? 'book' : 'books'} · {orders[sort]}
              {format !== 'all' ? ' · ' + format.toUpperCase() : ''}
            </span>
            {filtered && <button onClick={reset}>Reset</button>}
            {visible.some((f) => available.has(f.path) || removable(f)) && (
              <button disabled={!!busyId} onClick={() => setSelecting(!selecting)}>
                {selecting ? 'Done' : 'Select'}
              </button>
            )}
          </div>
          {selecting && removableMatches.length > 0 && (
            <button disabled={!!busyId} onClick={() => setSelected(new Set(removableMatches.map((f) => f.id)))}>
              Select all {removableMatches.length} removable files
            </button>
          )}
          {!visible.length && (
            <div className={s.empty}>
              No files match this search or filter.<button onClick={reset}>Clear filters</button>
            </div>
          )}
          {groups.slice(0, limit).map((copies) => {
            const f =
              copies.find((item) => readUrl(item, available)) ||
              copies.find((item) => available.has(item.path)) ||
              copies[0];
            const local = copies.find((item) => available.has(item.path));
            const activeGroupSize = f.bookId ? copyCounts.get(f.bookId) : 1;
            const checked = copies.some((item) => selected.has(item.id));
            const read = readUrl(f, available);
            const action = read
              ? 'Read'
              : f.missing
                ? 'Locate file'
                : !f.bookId
                  ? 'Add to library'
                  : isPickedPath(f.path) && !f.cloudKey
                    ? 'Choose file'
                    : local && !f.cloudKey
                      ? 'Upload'
                      : 'Details';
            const open = () => {
              if (action === 'Add to library') addToLibrary(f);
              else if (action === 'Choose file') choose(f);
              else if (action === 'Upload') {
                setActive(local);
                setSheet('confirm');
              } else details(f);
            };
            return (
              <article className={s.item} key={keyOf(f)}>
                <button className={s.book} onClick={() => details(f)}>
                  <Cover file={f} />
                  <span>
                    <strong>{title(f)}</strong>
                    <small>{f.author || 'Unknown author'}</small>
                    <small>
                      {copies.length > 1 ? copies.length + ' copies' : f.deviceLabel} · {f.ext.toUpperCase()} ·{' '}
                      {formatBytes(f.size)}
                    </small>
                  </span>
                </button>
                {selecting && (local || removable(f)) ? (
                  <button
                    aria-label={'Select ' + title(f)}
                    aria-pressed={checked}
                    disabled={!!busyId}
                    className={s.check}
                    onClick={() => (activeGroupSize > 1 ? details(f) : selectFile(local || f))}
                  >
                    {checked ? <FiCheck /> : '○'}
                  </button>
                ) : (
                  <button aria-label={'Actions for ' + title(f)} onClick={() => details(f)}>
                    <FiMoreHorizontal />
                  </button>
                )}
                <div className={s.actions}>
                  <span>
                    {f.cloudKey && (
                      <>
                        <FiCloud />
                        Cloud{' '}
                      </>
                    )}
                    {f.bookId && (
                      <>
                        <FiCheck />
                        Library{!f.cloudKey || f.missing ? ' · ' : ''}
                      </>
                    )}
                    {f.missing
                      ? 'Missing'
                      : !f.cloudKey && (local ? 'Local only' : isPickedPath(f.path) ? 'On device' : 'Unavailable')}
                  </span>
                  {read ? (
                    <Link className={s.primary} href={read}>
                      <FiBookOpen />
                      Read
                    </Link>
                  ) : (
                    <button disabled={!!busyId} onClick={open}>
                      {busyId === f.id ? 'Working…' : action}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {groups.length > limit && <button onClick={() => setLimit(limit + 100)}>Show more books</button>}
        </>
      )}
      <input
        ref={pick}
        type='file'
        hidden
        accept='.epub,.pdf,.mobi,.azw,.azw3,.txt'
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && pickTarget.current) upload([pickTarget.current], file);
        }}
      />
      {hasDock ? (
        <aside className={s.dock}>
          {notice && (
            <div role='status' data-error={addError}>
              <span>{notice}</span>
              <button aria-label='Dismiss message' onClick={() => setNotice('')}>
                <FiX />
              </button>
            </div>
          )}
          {bulkUploading && (
            <progress
              aria-label='Files processed'
              max={jobs.length}
              value={jobs.filter((j) => !['queued', 'uploading'].includes(j.state)).length}
            />
          )}
          {jobs.length > 0 && (
            <div data-error={failed.length > 0} role='status'>
              <button onClick={() => setSheet('jobs')}>
                {bulkUploading
                  ? 'Uploading'
                  : failed.length
                    ? failed.length + ' failed'
                    : jobs.some((j) => j.state === 'skipped')
                      ? 'Skipped'
                      : 'Uploaded'}{' '}
                · {completed}/{jobs.length}
                {failed.length > 0 ? ' uploaded' : ''} · Details
              </button>
              {!bulkUploading && (
                <button aria-label='Dismiss uploads' onClick={() => setJobs([])}>
                  <FiX />
                </button>
              )}
            </div>
          )}
          {!bulkUploading && (selected.size > 0 || selecting) && (
            <div>
              <span>
                {selected.size} selected{hidden > 0 ? ' · ' + hidden + ' hidden' : ''}
              </span>
              <button disabled={!selected.size} onClick={() => setSheet('review')}>
                Review
              </button>
              <button
                aria-label='Clear selection'
                onClick={() => {
                  setSelected(new Set());
                  setSelecting(false);
                }}
              >
                <FiX />
              </button>
            </div>
          )}
        </aside>
      ) : null}
      {sheet && (
        <Sheet
          close={close}
          heading={
            {
              add: 'Add books',
              filter: 'Filter and sort',
              devices: 'Device details',
              book: active && title(active),
              review: 'Review selection',
              jobs: 'Cloud uploads',
              confirm: active?.cloudKey ? 'Sync again?' : 'Upload to cloud?'
            }[sheet]
          }
        >
          {sheet === 'add' && (
            <>
              <Link href='/admin/books/add-from-device'>Add from this device</Link>
              <Link href='/admin/books/scan'>Scan a device</Link>
            </>
          )}
          {sheet === 'devices' && (
            <button disabled={!!busyId} className={s.primary} onClick={() => openManagement('devices')}>
              Rename or merge devices
            </button>
          )}
          {sheet === 'devices' &&
            devices.map((d) => (
              <section key={d.key}>
                <strong>
                  {d.label} · {status(d)}
                </strong>
                <p>
                  {d.count} files · {formatBytes(d.size)} · {d.inLibrary} in library
                </p>
                <p>
                  Last scanned {timeAgo(d.lastSeen) || 'unknown'} · {d.missing} missing
                </p>
                {d.pickedOnly && <p>Choose the original file on this device to upload it.</p>}
                <button
                  onClick={() => {
                    setDevice(d.key);
                    setExpanded(true);
                    close();
                  }}
                >
                  Show books
                </button>
              </section>
            ))}
          {sheet === 'filter' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                setFormat(form.get('format'));
                setSort(form.get('sort'));
                close();
              }}
            >
              <label>
                Format
                <select name='format' defaultValue={format}>
                  <option value='all'>All formats</option>
                  {formats.map((v) => (
                    <option key={v} value={v}>
                      {v.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Sort by
                <select name='sort' defaultValue={sort}>
                  {Object.entries(orders).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button className={s.primary}>Apply</button>
            </form>
          )}
          {sheet === 'book' && activeCopies.map(fileActions)}
          {sheet === 'confirm' && (
            <>
              <p>
                {title(active)} · {active.deviceLabel}
              </p>
              <p>
                {active.cloudKey
                  ? 'This will replace the current cloud copy.'
                  : active.bookId
                    ? 'Save a copy in Cloudflare R2.'
                    : 'This will add the book to your library and save a cloud copy.'}
              </p>
              <button className={s.primary} onClick={() => run([active])}>
                {active.cloudKey ? 'Sync again' : 'Upload'}
              </button>
            </>
          )}
          {sheet === 'review' && (
            <>
              <p>
                {hidden > 0 && <>{hidden} hidden by filters or pagination. </>}
                {batchReady
                  ? 'Uploading adds unlinked books to your library and replaces existing cloud copies.'
                  : 'Only connected files can be uploaded together.'}
              </p>
              <div className={s.reviewList} tabIndex={0} aria-label='Selected files' role='region'>
                {selectedFiles.map((f) => (
                  <section key={f.id}>
                    {title(f)} · {f.deviceLabel}
                    {f.cloudKey ? ' · Sync again' : ''}
                    {!available.has(f.path) ? ' · Unavailable' : ''}
                    <button
                      onClick={() => {
                        selectFile(f);
                        if (selected.size === 1) close();
                      }}
                    >
                      Deselect
                    </button>
                  </section>
                ))}
              </div>
              {selectedFiles.some(removable) && (
                <button disabled={!!busyId} className={s.remove} onClick={() => openManagement(selectedFiles)}>
                  Remove or delete files…
                </button>
              )}
              {batchReady && (
                <button disabled={!!busyId} className={s.primary} onClick={() => run(targets)}>
                  Upload {selected.size} to cloud
                </button>
              )}
            </>
          )}
          {sheet === 'jobs' && (
            <>
              {jobs.map((j) => (
                <section key={j.id}>
                  <strong>{j.title}</strong>
                  <p>
                    {j.device} · {j.state}
                  </p>
                  {j.error && <p data-error='true'>{j.error}</p>}
                </section>
              ))}
              {failed.length > 0 && !bulkUploading && (
                <button
                  disabled={!!busyId || (!pickedRetry && !retries.length)}
                  onClick={() => (pickedRetry ? choose(pickedRetry) : run(retries))}
                >
                  {picked ? 'Choose file again' : 'Retry failed uploads'}
                </button>
              )}
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
