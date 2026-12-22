// Device catalog (table book_files): what e-book files exist on which device.
import path from 'node:path';
import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';

const TABLE = 'book_files';
const CHUNK = 500;

const throwIfError = (error) => {
  if (error) throw error;
};

const isPhone = (p) => /^(adb|mtp):\/\//i.test(p);
const DEVICE_KINDS = new Set(['phone', 'kindle', 'ereader', 'drive', 'folder']);

/**
 * Stable identity of a file: (device_key, relative_path). Phones use the path inside
 * internal storage, so the same file reached over ADB (/sdcard/...) or MTP
 * (Internal storage/...) is one row. Removable drives/Kindles drop the drive letter,
 * which changes between plug-ins.
 */
export const fileIdentity = (filePath, { label = '', kind = 'folder' } = {}) => {
  const deviceKind = DEVICE_KINDS.has(kind) ? kind : 'folder';
  if (isPhone(filePath)) {
    const [, transport, device, rest = ''] = filePath.match(/^(adb|mtp):\/\/([^/]+)\/?(.*)$/i);
    let relative = rest;
    if (transport.toLowerCase() === 'adb')
      relative = relative.replace(/^(sdcard|storage\/emulated\/0|storage\/self\/primary)(\/|$)/i, '');
    else relative = relative.replace(/^Internal storage(\/|$)/i, '');
    const deviceLabel = label || device;
    return {
      deviceKey: `phone:${deviceLabel.toLowerCase()}`,
      deviceLabel,
      deviceKind: 'phone',
      relativePath: relative || filePath
    };
  }
  const normalized = path.resolve(filePath);
  const removable = deviceKind === 'kindle' || deviceKind === 'ereader' || deviceKind === 'drive';
  let relative = removable ? normalized.replace(/^[A-Za-z]:[\\/]/, '') : normalized;
  if (process.platform === 'win32') relative = relative.toLowerCase();
  relative = relative.replace(/\\/g, '/');
  const deviceLabel = label || (removable ? normalized.slice(0, 2) : 'This computer');
  return { deviceKey: `${deviceKind}:${deviceLabel.toLowerCase()}`, deviceLabel, deviceKind, relativePath: relative };
};

const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Records one scan's files; marks files under the scanned folder that weren't found as missing. */
export const recordScan = async ({ root, files, label, kind, complete, extensions = [], minSizeBytes = 0 }) => {
  const supabase = getIssueboardSupabaseAdmin();
  const startedAt = new Date().toISOString();
  const rows = files.map((f) => {
    const id = fileIdentity(f.path, { label, kind });
    return {
      device_key: id.deviceKey,
      device_label: id.deviceLabel,
      device_kind: id.deviceKind,
      relative_path: id.relativePath,
      path: f.path,
      name: f.name,
      ext: f.ext,
      size: Number.isFinite(f.size) ? f.size : null,
      modified_at: f.modifiedAt || null,
      title: (f.meta?.title || '').slice(0, 500),
      author: (f.meta?.author || '').slice(0, 500),
      isbn: f.meta?.isbn || '',
      fingerprint: f.fingerprint || null,
      missing: false,
      dismissed_at: null,
      last_seen_at: startedAt,
      ...(f.libraryMatch?.book?.id ? { book_id: f.libraryMatch.book.id } : {})
    };
  });
  // Rows with and without a library link are upserted separately so an unmatched rescan never clears a link.
  for (const group of [rows.filter((r) => r.book_id), rows.filter((r) => !r.book_id)]) {
    for (let i = 0; i < group.length; i += CHUNK) {
      const { error } = await supabase
        .from(TABLE)
        .upsert(group.slice(i, i + CHUNK), { onConflict: 'device_key,relative_path' });
      throwIfError(error);
    }
  }

  let markedMissing = 0;
  if (complete) {
    const rootId = fileIdentity(root, { label, kind });
    const prefix = rootId.relativePath === root && isPhone(root) ? '' : rootId.relativePath.replace(/\/?$/, '/');
    let query = supabase
      .from(TABLE)
      .update({ missing: true })
      .eq('device_key', rootId.deviceKey)
      .eq('missing', false)
      .lt('last_seen_at', startedAt)
      // Only files this scan would have found: same formats, not under the size threshold.
      .in('ext', extensions)
      .gte('size', minSizeBytes);
    // A phone scanned from its storage root has an empty prefix: the whole device was scanned.
    if (prefix && prefix !== '/') query = query.like('relative_path', `${escapeLike(prefix)}%`);
    const { data, error } = await query.select('id');
    throwIfError(error);
    markedMissing = data.length;
  }
  return { recorded: rows.length, markedMissing };
};

export const listCatalog = async () => {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await getIssueboardSupabaseAdmin()
      .from('book_device_catalog')
      .select('*')
      .order('device_label')
      .order('relative_path')
      .range(from, from + 999);
    throwIfError(error);
    all.push(...data);
    if (data.length < 1000 || all.length >= 50000) break;
  }
  return all.map((r) => ({
    id: r.id,
    deviceKey: r.group_key || r.device_key,
    sourceKey: r.device_key,
    sourceLabel: r.device_label,
    revision: r.updated_at,
    libraryProtected: r.library_protected,
    deviceLabel: r.group_label || r.device_label,
    deviceKind: r.device_kind,
    relativePath: r.relative_path,
    path: r.path,
    name: r.name,
    ext: r.ext,
    size: r.size === null ? null : Number(r.size),
    modifiedAt: r.modified_at,
    title: r.title,
    author: r.author,
    isbn: r.isbn,
    fingerprint: r.fingerprint,
    bookId: r.book_id,
    missing: r.missing,
    firstSeenAt: r.first_seen_at,
    lastSeenAt: r.last_seen_at
  }));
};

/** Map(bookId -> catalogued copies) for every file in the catalog that is linked to a library book. */
export const catalogCopiesByBook = async () => {
  const map = new Map();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await getIssueboardSupabaseAdmin()
      .from(TABLE)
      .select('book_id, path, device_label, size, missing')
      .not('book_id', 'is', null)
      .range(from, from + 999);
    throwIfError(error);
    for (const r of data) {
      if (!map.has(r.book_id)) map.set(r.book_id, []);
      map.get(r.book_id).push({
        path: r.path,
        deviceLabel: r.device_label,
        size: r.size === null ? null : Number(r.size),
        missing: r.missing
      });
    }
    if (data.length < 1000) break;
  }
  return map;
};

export const findCatalogFile = async (id) => {
  const { data, error } = await getIssueboardSupabaseAdmin().from(TABLE).select('*').eq('id', id).maybeSingle();
  throwIfError(error);
  return data;
};

export const linkCatalogFile = async (id, bookId) => {
  const { error } = await getIssueboardSupabaseAdmin().from(TABLE).update({ book_id: bookId }).eq('id', id);
  throwIfError(error);
};

/** Keeps the catalog in step with changes made by the scanner's Apply. Never throws. */
export const catalogAfterApply = async ({ source, finalPath, deleted, bookId }) => {
  try {
    const supabase = getIssueboardSupabaseAdmin();
    if (deleted) {
      const { error } = await supabase.from(TABLE).delete().eq('path', source);
      throwIfError(error);
      return;
    }
    const { data: row } = await supabase.from(TABLE).select('*').eq('path', source).maybeSingle();
    if (!row) return;

    const patch = bookId ? { book_id: bookId } : {};
    if (finalPath && finalPath !== source) {
      const sameDevice =
        isPhone(source) === isPhone(finalPath) &&
        (!isPhone(source) || source.split('/')[2] === finalPath.split('/')[2]);
      const id = fileIdentity(finalPath, sameDevice ? { label: row.device_label, kind: row.device_kind } : {});
      Object.assign(patch, {
        path: finalPath,
        device_key: id.deviceKey,
        device_label: id.deviceLabel,
        device_kind: id.deviceKind,
        relative_path: id.relativePath,
        name: path.posix.basename(finalPath.replace(/\\/g, '/')),
        missing: false,
        dismissed_at: null,
        last_seen_at: new Date().toISOString()
      });
      // The destination may already be catalogued (e.g. a previous scan there): replace that row.
      await supabase
        .from(TABLE)
        .delete()
        .eq('device_key', id.deviceKey)
        .eq('relative_path', id.relativePath)
        .neq('id', row.id);
    }
    if (Object.keys(patch).length) await supabase.from(TABLE).update(patch).eq('id', row.id);
  } catch (error) {
    console.error('Device catalog update failed:', error);
  }
};

/** Catalog path for a file picked in a device's browser. The server can't reach it; libraryFs refuses it. */
export const pickedFilePath = (label, relativePath) => `picked://${label}/${relativePath}`;

/**
 * Records files picked in a phone/tablet/Kindle browser (details only; the files stay on the device).
 * Upserts on (device_key, relative_path), so picking the same files again updates them. Nothing is
 * marked missing: a browser only sees what was picked, not the whole device.
 * Returns the catalog rows ({ id, relativePath, bookId }) in input order.
 */
export const recordPickedFiles = async ({ label, kind, files }) => {
  const deviceKind = DEVICE_KINDS.has(kind) ? kind : 'phone';
  const deviceKey = `${deviceKind}:${label.toLowerCase()}`;
  const now = new Date().toISOString();
  const rows = files.map((f) => ({
    device_key: deviceKey,
    device_label: label,
    device_kind: deviceKind,
    relative_path: f.relativePath,
    path: pickedFilePath(label, f.relativePath),
    name: f.name,
    ext: f.ext,
    size: Number.isFinite(f.size) ? f.size : null,
    modified_at: f.modifiedAt || null,
    title: (f.title || '').slice(0, 500),
    author: (f.author || '').slice(0, 500),
    isbn: f.isbn || '',
    fingerprint: f.fingerprint || null,
    missing: false,
    dismissed_at: null,
    last_seen_at: now
  }));
  const saved = new Map();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { data, error } = await getIssueboardSupabaseAdmin()
      .from(TABLE)
      .upsert(rows.slice(i, i + CHUNK), { onConflict: 'device_key,relative_path' })
      .select('id, relative_path, book_id');
    throwIfError(error);
    for (const r of data) saved.set(r.relative_path, { id: r.id, relativePath: r.relative_path, bookId: r.book_id });
  }
  return files.map((f) => saved.get(f.relativePath) || null);
};
