import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { getIssueboardSupabaseAdmin } from '@utils/issueboard/supabaseAdmin';
import {
  isLibraryFileAccessEnabled,
  isCloudPath,
  resolveSafePath,
  quickFingerprint
} from '@utils/books/library/libraryFs';
import { isPhonePath, phoneDelete, phoneFileStat } from '@utils/books/library/phoneStorage';

const entry = z.object({ id: z.string().uuid(), revision: z.string().datetime({ offset: true }) });
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('remove'), entries: z.array(entry).min(1).max(100) }),
  z.object({ action: z.literal('delete'), entries: z.array(entry).length(1) }),
  z.object({
    action: z.literal('group'),
    keys: z.array(z.string().min(1).max(200)).min(1).max(100),
    label: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[^\x00-\x1f\/\\]+$/)
  })
]);

async function groupDevices(db, { keys, label }) {
  // Only change display aliases. A path collision must never overwrite a file or a library link.
  const { data: aliases, error } = await db.from('book_device_aliases').select('*');
  if (error) throw error;
  const byKey = new Map(aliases.map((a) => [a.source_key, a.group_key]));
  const sources = new Set(aliases.filter((a) => keys.includes(a.group_key)).map((a) => a.source_key));
  const current = new Set();
  const kinds = new Set();
  for (let offset = 0; ; offset += 1000) {
    const { data, error: err } = await db
      .from('book_files')
      .select('device_key,device_label,device_kind')
      .order('id')
      .range(offset, offset + 999);
    if (err) throw err;
    for (const f of data) {
      const key = byKey.get(f.device_key) || f.device_key;
      if (keys.includes(key)) {
        current.add(key);
        sources.add(f.device_key);
        kinds.add(f.device_kind);
      } else if (!byKey.has(f.device_key) && f.device_label.toLowerCase() === label.toLowerCase()) return false;
    }
    if (data.length < 1000) break;
  }
  if (
    keys.some((key) => !current.has(key)) ||
    aliases.some((a) => !keys.includes(a.group_key) && a.label.toLowerCase() === label.toLowerCase())
  )
    return false;
  // Future scans using the new name should resolve to this same group.
  for (const kind of kinds) {
    const source = kind + ':' + label.toLowerCase();
    if (byKey.has(source) && !keys.includes(byKey.get(source))) return false;
    sources.add(source);
  }
  const group_key = 'group:' + randomUUID();
  const { error: writeError } = await db
    .from('book_device_aliases')
    .upsert([...sources].map((source_key) => ({ source_key, group_key, label })));
  if (writeError) throw writeError;
  return true;
}

async function deleteOriginal(db, expected) {
  if (!isLibraryFileAccessEnabled()) return 'Device access is disabled. Remove the listing only or connect locally.';
  const { data: file, error } = await db.from('book_device_catalog').select('*').eq('id', expected.id).maybeSingle();
  if (error) throw error;
  if (!file || file.library_protected || file.updated_at !== expected.revision)
    return 'Protected or changed since selection. Refresh the catalog.';
  if (file.missing || isCloudPath(file.path) || /^picked:/i.test(file.path))
    return 'This original cannot be deleted here.';
  const source = resolveSafePath(file.path, { bookFile: true });
  if (source !== file.path) return 'The original path changed. Scan again.';
  const phone = isPhonePath(source);
  const stat = phone ? await phoneFileStat(source) : await fs.lstat(source);
  if (!stat || (!phone && (!stat.isFile() || (await fs.realpath(source)) !== source)))
    return 'The original is unavailable. Check the device.';
  const modified = phone ? stat.modifiedAt : stat.mtime.toISOString();
  if (
    file.size === null ||
    Number(file.size) !== stat.size ||
    !file.modified_at ||
    !modified ||
    Date.parse(file.modified_at) !== Date.parse(modified)
  )
    return 'File changed or could not be verified. Scan again before deleting.';
  if (
    !phone &&
    file.fingerprint?.startsWith('fp1:') &&
    (await quickFingerprint(source, stat.size)) !== file.fingerprint
  )
    return 'File contents changed. Scan again.';
  // Recheck the revision and library guard after the device lookup.
  const { data: confirmed, error: checkError } = await db
    .from('book_device_catalog')
    .select('id')
    .eq('id', expected.id)
    .eq('updated_at', expected.revision)
    .eq('library_protected', false)
    .maybeSingle();
  if (checkError) throw checkError;
  if (!confirmed) return 'The file changed or is now part of your library.';
  if (phone) await phoneDelete(source);
  else await fs.unlink(source);
  return null;
}

export default async function handler(req, res) {
  if (!(await requireIssueboardAdminApi(req, res))) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = schema.safeParse(req.body);
  const fail = (status, message) => res.status(status).json({ ok: false, error: { message } });
  if (!parsed.success) return fail(400, 'Check the device name or refresh the selection.');
  const input = parsed.data;
  const db = getIssueboardSupabaseAdmin();
  let deleted = false;
  try {
    if (input.action === 'group') {
      if (!(await groupDevices(db, input)))
        return fail(409, 'That name is in use or the devices changed. Check the selection and try again.');
      return res.json({ ok: true });
    }
    if (input.action === 'delete') {
      const reason = await deleteOriginal(db, input.entries[0]);
      if (reason) return fail(409, reason);
      deleted = true;
    }
    const { data, error } = await db.rpc('dismiss_device_files', { entries: input.entries });
    if (error) throw error;
    if (deleted && !data.length) return fail(409, 'Original deleted. Refresh to check the listing.');
    return res.json({ ok: true, removed: data.map((row) => row.file_id) });
  } catch (error) {
    console.error('Device management failed', error.message);
    return fail(
      503,
      deleted
        ? 'Original deleted. Remove the remaining listing after refreshing.'
        : input.action === 'delete'
          ? 'Could not delete the original. Check the device and rescan.'
          : 'Could not save your changes. Refresh and retry.'
    );
  }
}
