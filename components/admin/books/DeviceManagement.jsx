import React, { useEffect, useRef, useState } from 'react';
import { FiX } from 'react-icons/fi';
import s from './DeviceManagement.module.css';

export const removable = (f) => !f.bookId && !f.libraryProtected && !f.cloudKey;

async function send(body) {
  const res = await fetch('/api/admin/books/devices/manage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
    body: JSON.stringify(body)
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result?.ok) throw new Error(result?.error?.message || 'Could not save changes. Refresh and retry.');
  return result;
}

export default function DeviceManagement({ selection, devices, available, close, complete }) {
  const ref = useRef(null);
  const [keys, setKeys] = useState([]);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const grouping = selection === 'devices';
  const chosen = devices.filter((d) => keys.includes(d.key));
  const candidates = grouping ? [] : selection.filter(removable);
  const originals = candidates.filter((f) => !f.missing && available.has(f.path) && !/^(picked|cloud):/i.test(f.path));
  const deleting = confirm === 'delete';
  const items = deleting ? originals : candidates;
  const count = (n) => n + ' ' + (n === 1 ? 'file' : 'files');
  useEffect(() => {
    ref.current.scrollTop = 0;
  }, [confirm]);
  const action = grouping
    ? keys.length > 1
      ? 'Merge devices'
      : 'Rename device'
    : deleting
      ? 'Delete originals'
      : 'Remove from list';
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    const removed = [];
    try {
      if (grouping) {
        await send({ action: 'group', keys, label: name.trim() });
        complete([], keys.length > 1 ? 'Devices merged.' : 'Device renamed.', true);
        return;
      }
      const size = deleting ? 1 : 100;
      const failed = [];
      for (let i = 0; i < items.length; i += size) {
        const batch = items.slice(i, i + size);
        setProgress('Processing ' + Math.min(items.length, i + size) + ' of ' + items.length);
        try {
          const result = await send({
            action: confirm,
            entries: batch.map((f) => ({ id: f.id, revision: f.revision }))
          });
          removed.push(...result.removed);
          if (result.removed.length !== batch.length) failed.push('Protected or changed files were kept.');
        } catch (err) {
          failed.push(batch[0].name + ' · ' + err.message);
          if (!deleting) break;
        }
      }
      const summary =
        removed.length + ' of ' + items.length + (deleting ? ' originals deleted.' : ' listings removed.');
      if (!removed.length) {
        setError(failed[0] || summary);
        return;
      }
      complete(removed, summary + (failed.length ? ' ' + failed[0] : ''), false, !!failed.length);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setProgress('');
    }
  };
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby='manage-heading'
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className={s.header}>
        <h2 id='manage-heading'>{confirm ? action : grouping ? 'Rename or merge' : 'Manage files'}</h2>
        <button disabled={busy} onClick={close} aria-label='Close management'>
          <FiX />
        </button>
      </div>
      {grouping ? (
        <>
          {!confirm ? (
            <>
              <p>Choose one device to rename it, or select multiple names for the same device.</p>
              {devices.map((d) => (
                <label key={d.key}>
                  <input
                    type='checkbox'
                    checked={keys.includes(d.key)}
                    onChange={(e) => {
                      const next = e.target.checked ? [...keys, d.key] : keys.filter((key) => key !== d.key);
                      setKeys(next);
                      if (next.length === 1) setName(devices.find((x) => x.key === next[0]).label);
                      if (!next.length) setName('');
                    }}
                  />
                  <span>
                    {d.label} <small>{count(d.count + d.missing)}</small>
                  </span>
                </label>
              ))}
              <label className={s.name}>
                Display name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </label>
              <button
                className={s.primary}
                disabled={!keys.length || !name.trim() || (keys.length === 1 && chosen[0]?.label === name.trim())}
                onClick={() => setConfirm('group')}
              >
                Preview changes
              </button>
            </>
          ) : (
            <>
              <p>{chosen.map((d) => d.label).join(' + ')}</p>
              <p>
                Will appear as <strong>{name}</strong> with {chosen.reduce((n, d) => n + d.count + d.missing, 0)}{' '}
                catalog entries.
              </p>
              <p>
                Original files, library links and paths stay unchanged. Future scans under these names will use this
                group. {keys.length > 1 && 'Merging cannot be undone here.'}
              </p>
            </>
          )}
        </>
      ) : (
        <>
          {selection.length > candidates.length && (
            <p>Protected by your library or cloud storage · {count(selection.length - candidates.length)} kept.</p>
          )}
          {deleting ? (
            <p role='alert'>
              Permanently delete {count(originals.length)} from the device and catalog? This cannot be undone. Offline
              and browser files stay untouched.
            </p>
          ) : (
            <p>Removing a listing leaves the original on your device. A later scan can find it again.</p>
          )}
          {!confirm && originals.length < candidates.length && (
            <p>Delete offline or browser-picked originals on the device itself.</p>
          )}
          <ul tabIndex={0} aria-label='Files affected'>
            {items.map((f) => (
              <li key={f.id}>
                <strong>{f.name}</strong>
                <small>
                  {f.deviceLabel} · {f.relativePath}
                </small>
              </li>
            ))}
          </ul>
          {!confirm && (
            <>
              <button className={s.primary} disabled={!candidates.length} onClick={() => setConfirm('remove')}>
                Remove {candidates.length} from list
              </button>
              {!!originals.length && (
                <button className={s.danger} onClick={() => setConfirm('delete')}>
                  Delete {originals.length} from device…
                </button>
              )}
            </>
          )}
        </>
      )}
      {error && <p role='alert'>{error}</p>}
      {confirm && (
        <>
          <button className={deleting ? s.danger : s.primary} disabled={busy} onClick={submit}>
            {busy ? progress || 'Saving…' : deleting ? 'Permanently delete ' + originals.length : action}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setConfirm('');
              setError('');
            }}
          >
            Back
          </button>
        </>
      )}
    </dialog>
  );
}
