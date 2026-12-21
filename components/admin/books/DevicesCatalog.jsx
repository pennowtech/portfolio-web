import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FiBookOpen,
  FiCheckCircle,
  FiCloud,
  FiFolder,
  FiHardDrive,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiSmartphone,
  FiTablet,
  FiUploadCloud,
  FiXCircle
} from 'react-icons/fi';
import { formatBytes } from '@utils/books/library/scannerModel';
import usePhoneLayout from './usePhoneLayout';
import DeviceManagement, { removable } from './DeviceManagement';
import MobileDevices from './MobileDevices';
import useDeviceTransfers from './useDeviceTransfers';
import { isPickedPath } from '@utils/books/cloudUploadClient';

const KIND_ICONS = { phone: FiSmartphone, kindle: FiTablet, ereader: FiTablet, drive: FiHardDrive, folder: FiFolder };
const PAGE = 100;

const request = async (url, options) => {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json' } });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error?.message || 'Request failed.');
  return payload;
};

const timeAgo = (iso) => {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString();
};

const folderOf = (relativePath) => relativePath.split('/').slice(0, -1).join('/') || '/';

const DevicesCatalog = () => {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  const [available, setAvailable] = useState(() => new Set());
  const [device, setDevice] = useState('all');
  const [view, setView] = useState('present'); // present | notInLibrary | inLibrary | missing
  const [format, setFormat] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('title');
  const [limit, setLimit] = useState(PAGE);
  const mobile = usePhoneLayout();
  const transfers = useDeviceTransfers(setFiles);
  const { jobs, upload, notice, addError, busyId, bulkUploading, selectedFileIds, setSelectedFileIds, addToLibrary } =
    transfers;
  const pickInputRef = useRef(null);
  const [pickTarget, setPickTarget] = useState(null);
  const [access, setAccess] = useState('checking');
  const controller = useRef();
  const load = React.useCallback(async () => {
    controller.current?.abort();
    controller.current = new AbortController();
    const { signal } = controller.current;
    setError('');
    setAccess('checking');
    setAvailable(new Set());
    let list;
    try {
      ({ files: list } = await request('/api/admin/books/devices', { signal }));
      if (signal.aborted) return;
      setFiles(list);
      setSelectedFileIds((current) => new Set(list.filter((f) => current.has(f.id)).map((f) => f.id)));
    } catch (err) {
      if (!signal.aborted) {
        setError(err.message);
        setAccess('unknown');
      }
      return;
    }
    const paths = list.filter((f) => !f.missing && !isPickedPath(f.path)).map((f) => f.path);
    try {
      const found = new Set();
      for (let i = 0; i < paths.length; i += 500) {
        const data = await request('/api/admin/books/library/availability', {
          signal,
          method: 'POST',
          body: JSON.stringify({ paths: paths.slice(i, i + 500) })
        });
        if (signal.aborted) return;
        if (data.enabled === false) {
          setAccess('disabled');
          return;
        }
        data.available.forEach((path) => found.add(path));
      }
      setAvailable(found);
      setAccess('ready');
    } catch {
      if (!signal.aborted) setAccess('unknown');
    }
  }, [setSelectedFileIds]);
  useEffect(() => {
    load();
    return () => controller.current?.abort();
  }, [load]);
  const devices = useMemo(() => {
    const map = new Map();
    for (const f of files || []) {
      if (!map.has(f.deviceKey))
        map.set(f.deviceKey, {
          key: f.deviceKey,
          label: f.deviceLabel,
          kind: f.deviceKind,
          count: 0,
          size: 0,
          inLibrary: 0,
          missing: 0,
          lastSeen: '',
          pickedOnly: true,
          connected: false
        });
      const d = map.get(f.deviceKey);
      if (f.missing) d.missing += 1;
      else {
        d.count += 1;
        d.size += f.size || 0;
        if (f.bookId) d.inLibrary += 1;
      }
      if (f.lastSeenAt > d.lastSeen) d.lastSeen = f.lastSeenAt;
      if (!isPickedPath(f.path)) d.pickedOnly = false;
      if (available.has(f.path)) d.connected = true;
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [files, available]);

  const formats = useMemo(() => [...new Set((files || []).map((f) => f.ext))].sort(), [files]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (files || []).filter((f) => {
      if (device !== 'all' && f.deviceKey !== device) return false;
      if (format !== 'all' && f.ext !== format) return false;
      if (view === 'missing' ? !f.missing : f.missing) return false;
      if (view === 'notInLibrary' && f.bookId) return false;
      if (view === 'inLibrary' && !f.bookId) return false;
      return !q || `${f.title} ${f.author} ${f.name} ${f.relativePath} ${f.deviceLabel}`.toLowerCase().includes(q);
    });
    const by = {
      title: (a, b) => (a.title || a.name).localeCompare(b.title || b.name),
      size: (a, b) => (b.size || 0) - (a.size || 0),
      recent: (a, b) => (b.modifiedAt || '').localeCompare(a.modifiedAt || ''),
      folder: (a, b) => a.relativePath.localeCompare(b.relativePath)
    };
    return list.sort(by[sort]);
  }, [files, device, format, view, query, sort]);

  useEffect(() => setLimit(PAGE), [device, format, view, query, sort]);

  const targets = (mobile ? files || [] : visible).filter((f) => selectedFileIds.has(f.id) && available.has(f.path));
  const [management, manage] = useState(null);
  const managementDialog = management && (
    <DeviceManagement
      selection={management}
      devices={devices}
      available={available}
      close={() => manage(null)}
      complete={(removed, message, grouped, partial = false) => {
        manage(null);
        const ids = new Set(removed);
        if (grouped) {
          setDevice('all');
          setQuery('');
          load();
        } else {
          setFiles((current) => current.filter((f) => !ids.has(f.id)));
          setSelectedFileIds((current) => new Set([...current].filter((id) => !ids.has(id))));
          transfers.setJobs((current) => current.filter((j) => !ids.has(j.id)));
          if (!files.some((f) => !ids.has(f.id) && f.deviceKey === device)) setDevice('all');
          if (!files.some((f) => !ids.has(f.id) && f.ext === format)) setFormat('all');
        }
        transfers.setAddError(partial);
        transfers.setNotice(message);
      }}
    />
  );
  if (mobile === null) return null;
  if (mobile)
    return (
      <>
        {managementDialog}
        <MobileDevices
          manage={manage}
          {...{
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
          }}
        />
      </>
    );
  if (error)
    return (
      <div className='rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'>
        {error} <button onClick={load}>Retry</button>
      </div>
    );
  if (!files) return <p className='text-sm text-slate-500'>Loading the device catalog…</p>;
  if (!files.length)
    return (
      <div className='rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700'>
        Nothing catalogued yet. Scan your phone, Kindle or a folder in the{' '}
        <Link href='/admin/books/scan' className='font-semibold text-amber-600 underline'>
          scanner
        </Link>{' '}
        and every e-book it finds is remembered here.
      </div>
    );

  const tabs = [
    ['present', 'On device'],
    ['notInLibrary', 'Not in library'],
    ['inLibrary', 'In library'],
    ['missing', 'No longer found']
  ];

  return (
    <div className='space-y-5'>
      {managementDialog}
      <button className='font-semibold underline' disabled={!!busyId} onClick={() => manage('devices')}>
        Rename or merge devices
      </button>
      {/* device cards */}
      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        {devices.map((d) => {
          const Icon = KIND_ICONS[d.kind] || FiFolder;
          const active = device === d.key;
          return (
            <button
              key={d.key}
              type='button'
              onClick={() => setDevice(active ? 'all' : d.key)}
              aria-pressed={active}
              className={`rounded-2xl border p-4 text-left shadow-sm transition hover:border-amber-400 ${active ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}
            >
              <div className='flex items-start justify-between gap-2'>
                <span className='flex min-w-0 items-center gap-2 font-bold text-slate-900 dark:text-white'>
                  <Icon className='size-4 shrink-0 text-amber-600' />
                  <span className='truncate' title={d.label}>
                    {d.label}
                  </span>
                </span>
                <span
                  className={`mt-1 inline-flex items-center gap-1 text-[11px] leading-4 ${d.connected ? 'text-emerald-600' : 'text-slate-400'}`}
                  title={d.connected ? 'Connected now' : 'Not connected'}
                >
                  <span className={`size-2 rounded-full ${d.connected ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                  {d.pickedOnly
                    ? 'browser files'
                    : access === 'checking'
                      ? 'checking'
                      : access !== 'ready'
                        ? 'unknown'
                        : d.connected
                          ? 'connected'
                          : 'offline'}
                </span>
              </div>
              <p className='mt-2 text-2xl font-black text-slate-900 dark:text-white'>{d.count}</p>
              <p className='text-xs text-slate-500'>
                e-books · {formatBytes(d.size)} · {d.inLibrary} in library
              </p>
              <p className='mt-1 text-[11px] leading-4 text-slate-400'>
                Last scanned {timeAgo(d.lastSeen)}
                {d.missing ? ` · ${d.missing} no longer found` : ''}
              </p>
            </button>
          );
        })}
      </div>

      {access === 'unknown' && (
        <p role='alert'>
          Couldn’t check access. <button onClick={load}>Retry</button>
        </p>
      )}
      {jobs.length > 0 && (
        <div role='status'>
          {jobs.filter((j) => j.state === 'uploaded').length} of {jobs.length} uploaded{bulkUploading ? '…' : ''}
          {jobs
            .filter((j) => j.error || j.state === 'skipped')
            .map((j) => (
              <p key={j.id}>
                {j.title} · {j.error || 'Skipped'}
              </p>
            ))}
        </div>
      )}
      {notice && (
        <p role='status' className={addError ? 'text-rose-700' : 'text-emerald-700'}>
          {notice}
        </p>
      )}

      <section className='rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'>
        <div className='flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800'>
          <div className='flex flex-wrap gap-1'>
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type='button'
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className='ml-auto flex min-w-60 flex-1 items-center gap-2 rounded-lg border border-slate-300 px-2 dark:border-slate-700 sm:flex-none'>
            <FiSearch className='size-3.5 text-slate-400' />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Find a book on any device…'
              className='h-9 w-full bg-transparent text-sm focus:outline-none'
            />
          </label>
          <select
            value={device}
            onChange={(e) => setDevice(e.target.value)}
            className='h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900'
            aria-label='Device'
          >
            <option value='all'>All devices</option>
            {devices.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </select>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className='h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900'
            aria-label='Format'
          >
            <option value='all'>All formats</option>
            {formats.map((f) => (
              <option key={f} value={f}>
                {f.toUpperCase()}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className='h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900'
            aria-label='Sort'
          >
            <option value='title'>Title</option>
            <option value='recent'>Newest file</option>
            <option value='size'>Largest</option>
            <option value='folder'>Folder</option>
          </select>
          <button
            type='button'
            disabled={!!busyId}
            onClick={load}
            className='inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2 text-xs dark:border-slate-700'
            title='Reload'
          >
            <FiRefreshCw className='size-3.5' />
          </button>
        </div>

        <div className='flex flex-wrap items-center justify-between gap-2 px-4 pt-3'>
          <p className='text-xs text-slate-500'>
            {visible.length} file{visible.length === 1 ? '' : 's'}
            {view === 'missing' && ' that were on the device at an earlier scan but not at the latest one'}
          </p>
          {selectedFileIds.size > 0 && (
            <>
              <button disabled={!!busyId} onClick={() => manage(files.filter((f) => selectedFileIds.has(f.id)))}>
                Manage {selectedFileIds.size} selected
              </button>
              <button onClick={() => setSelectedFileIds(new Set())}>Clear selection</button>
            </>
          )}
          {selectedFileIds.size > 0 && (
            <button
              type='button'
              disabled={
                !!busyId || !targets.length || new Set(targets.map((f) => f.bookId || f.id)).size !== targets.length
              }
              onClick={() => upload(targets)}
              className='inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-60'
            >
              <FiUploadCloud className='size-3.5' />
              {bulkUploading
                ? 'Uploading…'
                : new Set(targets.map((f) => f.bookId || f.id)).size !== targets.length
                  ? 'Select only one copy per book'
                  : `Upload ${targets.length} visible to Cloud`}
            </button>
          )}
        </div>
        <ul className='divide-y divide-slate-100 dark:divide-slate-800'>
          {visible.slice(0, limit).map((f) => {
            const Icon = KIND_ICONS[f.deviceKind] || FiFolder;
            const isAccessible = available.has(f.path);
            const canRead = isAccessible && ['pdf', 'epub', 'txt'].includes(f.ext);
            const isSelected = selectedFileIds.has(f.id);
            return (
              <li key={f.id} className='flex flex-wrap items-center gap-3 px-4 py-2.5 lg:flex-nowrap'>
                {(isAccessible || removable(f)) && (
                  <input
                    type='checkbox'
                    aria-label={`Select ${f.title || f.name}`}
                    checked={isSelected}
                    onChange={() =>
                      setSelectedFileIds((curr) => {
                        const next = new Set(curr);
                        if (next.has(f.id)) next.delete(f.id);
                        else next.add(f.id);
                        return next;
                      })
                    }
                    className='accent-emerald-600'
                  />
                )}
                <span className='grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-500 dark:bg-slate-800'>
                  {f.ext.toUpperCase()}
                </span>
                <div className='min-w-0 flex-1'>
                  <p className='truncate text-sm font-semibold text-slate-900 dark:text-white' title={f.name}>
                    {f.title || f.name}
                  </p>
                  <p className='truncate text-xs text-slate-500'>
                    {f.author || <span className='italic'>Unknown author</span>} · {formatBytes(f.size)}
                    {f.modifiedAt ? ` · ${new Date(f.modifiedAt).toLocaleDateString()}` : ''}
                  </p>
                  <p className='truncate font-mono text-[11px] leading-4 text-slate-400' title={f.path}>
                    <Icon className='mr-1 inline size-3' />
                    {f.deviceLabel} · {folderOf(f.relativePath)}
                  </p>
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  {removable(f) && (
                    <button
                      disabled={!!busyId}
                      onClick={() => manage([f])}
                      className='text-xs font-semibold text-rose-700'
                    >
                      Remove…
                    </button>
                  )}
                  {f.missing ? (
                    <span
                      className='inline-flex items-center gap-1 text-xs text-slate-400'
                      title={`Last seen ${timeAgo(f.lastSeenAt)}`}
                    >
                      <FiXCircle /> not found {timeAgo(f.lastSeenAt)}
                    </span>
                  ) : null}
                  {f.bookId ? (
                    <Link
                      href={`/admin/books/${encodeURIComponent(f.bookId)}`}
                      className='inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold leading-4 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    >
                      <FiCheckCircle className='size-3' /> In library
                    </Link>
                  ) : (
                    !f.missing && (
                      <button
                        type='button'
                        disabled={!!busyId}
                        onClick={() => addToLibrary(f)}
                        className='inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800'
                      >
                        {busyId === f.id ? (
                          <FiRefreshCw className='size-3.5 animate-spin' />
                        ) : (
                          <FiPlus className='size-3.5' />
                        )}{' '}
                        Add to library
                      </button>
                    )
                  )}
                  {isAccessible && (
                    <button
                      type='button'
                      disabled={!!busyId}
                      onClick={() => upload([f])}
                      className='inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      title={
                        f.cloudKey
                          ? `Uploaded as ${f.cloudFileName} — click to re-sync`
                          : 'Upload this book to Cloudflare R2'
                      }
                    >
                      {f.cloudKey ? <FiCloud className='size-3.5' /> : <FiUploadCloud className='size-3.5' />}
                      {f.cloudKey ? 'Sync again' : 'Upload to Cloud'}
                    </button>
                  )}
                  {isPickedPath(f.path) && f.bookId && !f.cloudKey && (
                    <button
                      type='button'
                      disabled={!!busyId}
                      onClick={() => {
                        setPickTarget(f);
                        pickInputRef.current?.click();
                      }}
                      className='inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      title={`This file is on ${f.deviceLabel}. Choose it here to upload it to Cloudflare.`}
                    >
                      <FiUploadCloud className='size-3.5' /> Choose file to upload
                    </button>
                  )}
                  {isPickedPath(f.path) && f.cloudKey && (
                    <a
                      href={`/admin/books/read?bookId=${encodeURIComponent(f.bookId)}`}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-500'
                    >
                      <FiBookOpen className='size-3.5' /> Read
                    </a>
                  )}
                  {canRead && (
                    <a
                      href={`/admin/books/read?path=${encodeURIComponent(f.path)}`}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-500'
                    >
                      <FiBookOpen className='size-3.5' /> Read
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <input
          ref={pickInputRef}
          type='file'
          accept='.pdf,.epub,.mobi,.azw,.azw3,.txt'
          className='sr-only'
          tabIndex={-1}
          aria-hidden='true'
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && pickTarget) upload([pickTarget], file);
          }}
        />
        {visible.length > limit && (
          <div className='border-t border-slate-200 p-3 text-center dark:border-slate-800'>
            <button
              type='button'
              onClick={() => setLimit((n) => n + PAGE * 2)}
              className='text-sm font-semibold text-amber-600 hover:underline'
            >
              Show more ({visible.length - limit} left)
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

export default DevicesCatalog;
