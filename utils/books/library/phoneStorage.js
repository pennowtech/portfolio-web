// Phone storage for the library scanner. Phones have no drive letter, so their
// files are addressed with URIs:
//   adb://<serial>/sdcard/Books/x.epub                 (USB debugging on; any OS)
//   mtp://<device name>/Internal storage/Books/x.epub  ("File transfer" mode; Windows only)
// Files are copied to a local cache when their contents are needed (metadata,
// covers, reading), keyed by URI + size + modified time so repeat scans and
// opens are instant. Moves/renames/deletes run on the phone itself.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const CACHE_DIR = path.join(os.tmpdir(), 'sb-book-phone-cache');
const CACHE_LIMIT_BYTES = 4 * 1024 * 1024 * 1024;
const BOOK_DIR_SKIP = new Set(
  [
    'android',
    'dcim',
    'pictures',
    'movies',
    'music',
    'ringtones',
    'alarms',
    'notifications',
    'podcasts',
    'recordings',
    'call',
    'video',
    'mp3',
    'voice recorder',
    'audiobooks',
    '.thumbnails',
    '.$trash$',
    'lost.dir'
  ].map((d) => d.toLowerCase())
);

export class PhoneError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// ─── URIs ───────────────────────────────────────────────────────────────────
export const isPhonePath = (value) => /^(adb|mtp):\/\//i.test(String(value || ''));

export const parsePhonePath = (uri) => {
  const match = String(uri).match(/^(adb|mtp):\/\/([^/]+)(\/.*)?$/i);
  if (!match) throw new PhoneError('Invalid phone path.');
  const transport = match[1].toLowerCase();
  const device = match[2];
  const segments = (match[3] || '').split('/').filter(Boolean);
  if (segments.some((s) => s === '..' || s === '.' || s.includes('\0'))) throw new PhoneError('Invalid phone path.');
  return { transport, device, segments, remote: `/${segments.join('/')}` };
};

export const phoneUri = (transport, device, segments) => `${transport}://${device}/${segments.join('/')}`;
export const phoneDirOf = (uri) => uri.slice(0, uri.lastIndexOf('/'));
export const phoneNameOf = (uri) => uri.slice(uri.lastIndexOf('/') + 1);

// ─── process helpers ────────────────────────────────────────────────────────
const run = (command, args, { env, timeout = 120000, maxBuffer = 64 * 1024 * 1024 } = {}) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { env: { ...process.env, ...env }, timeout, maxBuffer, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          reject(error);
        } else resolve(stdout);
      }
    );
  });

// Arguments travel as JSON in an environment variable: nothing user-controlled is ever spliced into the script.
const runPowerShell = async (script, args, timeout) => {
  const prelude = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$a = $env:SB_ARGS | ConvertFrom-Json
$shell = New-Object -ComObject Shell.Application
function Get-Devices { @($shell.Namespace(17).Items() | Where-Object { -not $_.IsFileSystem -and $_.Path -match '\\\\\\?\\\\' }) }
function Get-Device($name) { $d = Get-Devices | Where-Object { $_.Name -eq $name } | Select-Object -First 1; if (-not $d) { throw 'DEVICE_NOT_FOUND' }; $d }
function Find-Child($item, $name) { $item.GetFolder.Items() | Where-Object { $_.Name -eq $name } | Select-Object -First 1 }
function Resolve-Item($device, $segments) {
  $item = Get-Device $device
  foreach ($s in $segments) { $next = Find-Child $item $s; if (-not $next) { throw "NOT_FOUND" }; $item = $next }
  $item
}
function Wait-Until($test, $seconds) { $end = (Get-Date).AddSeconds($seconds); while ((Get-Date) -lt $end) { if (& $test) { return $true }; Start-Sleep -Milliseconds 150 }; $false }
$flags = 4 + 16 + 512 + 1024
`;
  try {
    const stdout = await run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `${prelude}\n${script}`],
      { env: { SB_ARGS: JSON.stringify(args ?? {}) }, timeout }
    );
    const text = stdout.trim();
    return text ? JSON.parse(text) : null;
  } catch (error) {
    const detail = `${error.stderr || ''} ${error.message || ''}`;
    if (/DEVICE_NOT_FOUND/.test(detail))
      throw new PhoneError('The phone is not connected (or not in File transfer mode).', 404);
    if (/NOT_FOUND/.test(detail))
      throw Object.assign(new PhoneError('File or folder not found on the phone.', 404), { code: 'ENOENT' });
    if (/EXISTS/.test(detail)) throw new PhoneError('A file with that name already exists on the phone.', 409);
    if (error.killed) throw new PhoneError('The phone took too long to respond.', 504);
    throw new PhoneError(`Phone access failed: ${detail.replace(/\s+/g, ' ').trim().slice(0, 300)}`, 502);
  }
};

const adbQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
const adb = (serial, args, options) => run('adb', ['-s', serial, ...args], options);
const adbShell = (serial, command, options) => adb(serial, ['shell', command], options);

let adbAvailable = null;
const hasAdb = async () => {
  if (adbAvailable === null)
    adbAvailable = await run('adb', ['version'], { timeout: 10000 }).then(
      () => true,
      () => false
    );
  return adbAvailable;
};

// ─── devices ────────────────────────────────────────────────────────────────
/**
 * Connected phones. ADB entries carry `state` ('device' = ready, 'unauthorized' = waiting for the
 * "Allow USB debugging?" prompt, 'offline'). When the same phone is reachable over both ADB and
 * File transfer (matched by USB serial number), only the faster ADB entry is returned.
 */
export const listPhones = async ({ includeNotReady = false } = {}) => {
  const adbPhones = [];
  if (await hasAdb()) {
    const out = await run('adb', ['devices', '-l'], { timeout: 15000 }).catch(() => '');
    for (const line of out.split(/\r?\n/).slice(1)) {
      const [serial, state] = line.trim().split(/\s+/);
      if (!serial || !state) continue;
      const model = (line.match(/model:(\S+)/)?.[1] || serial).replace(/_/g, ' ');
      adbPhones.push({
        transport: 'adb',
        id: serial,
        name: model,
        state,
        ready: state === 'device',
        path: `adb://${serial}/sdcard`,
        scanPath: `adb://${serial}/sdcard`
      });
    }
  }
  const mtpPhones = [];
  if (process.platform === 'win32') {
    // The USB serial number (= the ADB serial) comes from the parent USB device of the MTP interface.
    const mtp = await runPowerShell(
      `$out = foreach ($d in Get-Devices) {
  $serial = $null
  if ($a.needSerial) { try {
    $p = [string]$d.Path
    $i = $p.ToLower().IndexOf('usb#')
    if ($i -ge 0) {
      $parts = $p.Substring($i).Split('#')
      $instance = ($parts[0] + '\\' + $parts[1] + '\\' + $parts[2]).ToUpper()
      # pnputil answers in ~0.1 s (Get-PnpDeviceProperty needs ~7 s to load). Match the parent id, not the
      # localized "Parent:" label: USB\\VID_xxxx&PID_xxxx\\<serial> (the MTP interface itself has &MI_).
      $rel = (pnputil /enum-devices /instanceid "$instance" /relations 2>$null) -join [char]10
      $m = [regex]::Match($rel, 'USB.VID_[0-9A-Fa-f]{4}&PID_[0-9A-Fa-f]{4}.([A-Za-z0-9]+)(\\s|$)')
      if ($m.Success) { $serial = $m.Groups[1].Value }
    }
  } catch { } }
  [pscustomobject]@{ name = $d.Name; serial = $serial; storages = @($d.GetFolder.Items() | ForEach-Object { $_.Name }) }
}
ConvertTo-Json -Compress -Depth 3 @($out)`,
      { needSerial: adbPhones.length > 0 },
      30000
    ).catch(() => []);
    for (const d of mtp || []) {
      const storage = d.storages.find((s) => /^internal/i.test(s) && !/dual|secure|clone/i.test(s)) || d.storages[0];
      if (!storage) continue; // phone locked or "charging only": no storage exposed
      mtpPhones.push({
        transport: 'mtp',
        id: d.name,
        name: d.name,
        serial: d.serial || null,
        ready: true,
        path: `mtp://${d.name}`,
        scanPath: `mtp://${d.name}/${storage}`,
        storages: d.storages
      });
    }
  }
  // Same phone on both: keep ADB (show it with the phone's friendly name), drop the MTP duplicate.
  for (const a of adbPhones) {
    const twin = mtpPhones.find((m) => m.serial && m.serial.toUpperCase() === a.id.toUpperCase());
    if (!twin) continue;
    a.name = twin.name;
    if (a.ready) mtpPhones.splice(mtpPhones.indexOf(twin), 1);
  }
  const phones = [...adbPhones, ...mtpPhones];
  return includeNotReady ? phones : phones.filter((p) => p.ready);
};

const isConnected = async (transport, device) =>
  (await listPhones()).some((p) => p.transport === transport && p.id === device);

// ─── listing ────────────────────────────────────────────────────────────────
export const scanPhone = async (rootUri, { recursive = true, extensions, minSizeBytes = 0, maxFiles = 3000 }) => {
  const { transport, device, segments, remote } = parsePhonePath(rootUri);
  const wanted = extensions.map((e) => e.toLowerCase());
  let entries;
  if (transport === 'adb') {
    const names = wanted.map((ext) => `-iname ${adbQuote(`*.${ext}`)}`).join(' -o ');
    const prune = [...BOOK_DIR_SKIP].map((d) => `-iname ${adbQuote(d)}`).join(' -o ');
    const depth = recursive ? '' : '-maxdepth 1';
    const out = await adbShell(
      device,
      // -H: /sdcard itself is a symlink; follow it as the starting point (but no symlinks below it).
      `find -H ${adbQuote(remote)} ${depth} \\( -type d \\( ${prune} -o -name '.*' \\) -prune \\) -o -type f \\( ${names} \\) -exec stat -c '%s|%Y|%n' {} + 2>/dev/null`,
      { timeout: 180000 }
    ).catch((error) => {
      if (/not found|offline|unauthorized/i.test(`${error.stderr}`))
        throw new PhoneError('The phone is not available over ADB.', 404);
      return error.stdout || '';
    });
    entries = out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [size, mtime, ...rest] = line.split('|');
        const full = rest.join('|');
        return {
          segments: full.split('/').filter(Boolean),
          size: Number(size),
          modifiedAt: new Date(Number(mtime) * 1000).toISOString()
        };
      });
  } else {
    entries = await runPowerShell(
      `$exts = @($a.extensions); $skip = @($a.skip); $max = [int]$a.maxFiles
$root = Resolve-Item $a.device @($a.segments)
$found = New-Object System.Collections.ArrayList
function Walk($item, $rel, $depth) {
  foreach ($it in $item.GetFolder.Items()) {
    if ($found.Count -ge $max) { return }
    $name = $it.Name
    if ($it.IsFolder) {
      if ($a.recursive -and $depth -lt 12 -and -not $name.StartsWith('.') -and -not ($skip -contains $name.ToLower())) { Walk $it (@($rel) + $name) ($depth + 1) }
      continue
    }
    $dot = $name.LastIndexOf('.'); if ($dot -lt 0) { continue }
    if (-not ($exts -contains $name.Substring($dot + 1).ToLower())) { continue }
    $size = $it.ExtendedProperty('System.Size'); $mod = $it.ExtendedProperty('System.DateModified')
    [void]$found.Add([pscustomobject]@{ segments = @($rel) + $name; size = [int64]$size; modifiedAt = $(if ($mod) { ([datetime]$mod).ToUniversalTime().ToString('o') } else { $null }) })
  }
}
Walk $root @() 0
ConvertTo-Json -Compress -Depth 4 @($found)`,
      { device, segments, extensions: wanted, skip: [...BOOK_DIR_SKIP], recursive, maxFiles },
      600000
    );
    entries = (entries || []).map((e) => ({ ...e, segments: [...segments, ...e.segments] }));
  }
  const files = entries
    .filter((e) => e.size >= minSizeBytes)
    .slice(0, maxFiles)
    .map((e) => {
      const uri = phoneUri(transport, device, e.segments);
      const name = e.segments[e.segments.length - 1];
      return {
        path: uri,
        dir: phoneDirOf(uri),
        name,
        ext: path.extname(name).slice(1).toLowerCase(),
        size: e.size,
        modifiedAt: e.modifiedAt || new Date(0).toISOString()
      };
    });
  return { files, skipped: [], truncated: entries.length >= maxFiles };
};

// ─── local cache ────────────────────────────────────────────────────────────
const cacheFileFor = (uri, size, modifiedAt) =>
  path.join(
    CACHE_DIR,
    `${createHash('sha1').update(`${uri}|${size}|${modifiedAt}`).digest('hex')}${path.extname(uri).toLowerCase()}`
  );

const pruneCache = async () => {
  const entries = await fs.readdir(CACHE_DIR, { withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    entries
      .filter((e) => e.isFile())
      .map(async (e) => ({ file: path.join(CACHE_DIR, e.name), stat: await fs.stat(path.join(CACHE_DIR, e.name)) }))
  );
  let total = files.reduce((sum, f) => sum + f.stat.size, 0);
  for (const f of files.sort((x, y) => x.stat.atimeMs - y.stat.atimeMs)) {
    if (total <= CACHE_LIMIT_BYTES) break;
    await fs.unlink(f.file).catch(() => {});
    total -= f.stat.size;
  }
};

const statPhoneFiles = async (uris) => {
  // Size/date are needed for the cache key; ask the phone once for all of them.
  const byDevice = new Map();
  for (const uri of uris) {
    const p = parsePhonePath(uri);
    const key = `${p.transport}|${p.device}`;
    if (!byDevice.has(key)) byDevice.set(key, []);
    byDevice.get(key).push({ uri, ...p });
  }
  const result = new Map();
  for (const items of byDevice.values()) {
    const { transport, device } = items[0];
    if (transport === 'adb') {
      const out = await adbShell(
        device,
        `stat -c '%s|%Y|%n' ${items.map((i) => adbQuote(i.remote)).join(' ')} 2>/dev/null`
      ).catch((e) => e.stdout || '');
      for (const line of out.split(/\r?\n/).filter(Boolean)) {
        const [size, mtime, ...rest] = line.split('|');
        const item = items.find((i) => i.remote === rest.join('|'));
        if (item)
          result.set(item.uri, { size: Number(size), modifiedAt: new Date(Number(mtime) * 1000).toISOString() });
      }
    } else {
      const stats = await runPowerShell(
        `$out = foreach ($x in $a.items) { try { $it = Resolve-Item $a.device @($x.segments); $mod = $it.ExtendedProperty('System.DateModified'); [pscustomobject]@{ uri = $x.uri; size = [int64]$it.ExtendedProperty('System.Size'); modifiedAt = $(if ($mod) { ([datetime]$mod).ToUniversalTime().ToString('o') } else { $null }) } } catch { } }
ConvertTo-Json -Compress -Depth 3 @($out)`,
        { device, items: items.map((i) => ({ uri: i.uri, segments: i.segments })) },
        120000
      ).catch(() => []);
      for (const s of stats || []) result.set(s.uri, { size: s.size, modifiedAt: s.modifiedAt });
    }
  }
  return result;
};

/**
 * Local copies of phone files: Map(uri -> local path). `known` may carry
 * { size, modifiedAt } from a scan, saving a round trip to the phone.
 */
export const materializeMany = async (uris, known = new Map()) => {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const missingStats = uris.filter((u) => !known.has(u));
  const stats = new Map([...known, ...(missingStats.length ? await statPhoneFiles(missingStats) : [])]);
  const result = new Map();
  const toFetch = [];
  for (const uri of uris) {
    const stat = stats.get(uri);
    if (!stat) continue;
    const file = cacheFileFor(uri, stat.size, stat.modifiedAt);
    const cached = await fs.stat(file).catch(() => null);
    if (cached?.size === stat.size) {
      result.set(uri, file);
      fs.utimes(file, new Date(), cached.mtime).catch(() => {});
    } else toFetch.push({ uri, file, size: stat.size, ...parsePhonePath(uri) });
  }
  const byDevice = new Map();
  for (const item of toFetch) {
    const key = `${item.transport}|${item.device}`;
    if (!byDevice.has(key)) byDevice.set(key, []);
    byDevice.get(key).push(item);
  }
  for (const items of byDevice.values()) {
    const { transport, device } = items[0];
    if (transport === 'adb') {
      for (const item of items) {
        const partial = `${item.file}.part`;
        await adb(device, ['pull', item.remote, partial], { timeout: 600000 }).catch(() => null);
        const s = await fs.stat(partial).catch(() => null);
        if (s?.size === item.size) {
          await fs.rename(partial, item.file);
          result.set(item.uri, item.file);
        } else await fs.unlink(partial).catch(() => {});
      }
    } else {
      // One PowerShell session copies the whole batch (each copy is asynchronous in the Shell API).
      const staging = path.join(CACHE_DIR, `staging-${Date.now().toString(36)}`);
      await fs.mkdir(staging, { recursive: true });
      const jobs = items.map((item, i) => ({ ...item, dest: path.join(staging, String(i)) }));
      await Promise.all(jobs.map((j) => fs.mkdir(j.dest, { recursive: true })));
      const copied = await runPowerShell(
        `$out = foreach ($x in $a.items) {
  try {
    $it = Resolve-Item $a.device @($x.segments)
    $shell.Namespace($x.dest).CopyHere($it, $flags)
    $target = Join-Path $x.dest $it.Name
    $ok = Wait-Until { (Test-Path -LiteralPath $target) -and ((Get-Item -LiteralPath $target).Length -eq [int64]$x.size) -and $(try { ([IO.File]::Open($target, 'Open', 'Read', 'None')).Close(); $true } catch { $false }) } ([Math]::Max(30, [double]$x.size / 1MB * 4))
    [pscustomobject]@{ uri = $x.uri; local = $(if ($ok) { $target } else { $null }) }
  } catch { [pscustomobject]@{ uri = $x.uri; local = $null } }
}
ConvertTo-Json -Compress -Depth 3 @($out)`,
        { device, items: jobs.map((j) => ({ uri: j.uri, segments: j.segments, dest: j.dest, size: j.size })) },
        Math.max(120000, (jobs.reduce((s, j) => s + j.size, 0) / 1024 / 1024) * 5000)
      );
      for (const c of copied || []) {
        const job = jobs.find((j) => j.uri === c.uri);
        if (c.local && job) {
          await fs.rename(c.local, job.file).catch(() => {});
          if (await fs.stat(job.file).catch(() => null)) result.set(job.uri, job.file);
        }
      }
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
  }
  if (toFetch.length) pruneCache().catch(() => {});
  return result;
};

export const materialize = async (uri) => {
  const local = (await materializeMany([uri])).get(uri);
  if (!local)
    throw Object.assign(new PhoneError('Could not read that file from the phone. Is it still connected?', 404), {
      code: 'ENOENT'
    });
  return local;
};

// ─── changes on the phone ───────────────────────────────────────────────────
const sameDevice = (a, b) => a.transport === b.transport && a.device === b.device;

export const phoneFileStat = async (uri) => (await statPhoneFiles([uri])).get(uri);

export const phoneExists = async (uri) => (await statPhoneFiles([uri])).has(uri);

export const phoneDelete = async (uri) => {
  const p = parsePhonePath(uri);
  if (p.transport === 'adb') {
    await adbShell(p.device, `rm -f -- ${adbQuote(p.remote)}`);
    return;
  }
  // The Shell "delete" verb pops up a confirmation; moving the file into a local temp folder doesn't.
  const trash = path.join(os.tmpdir(), `sb-phone-trash-${Date.now().toString(36)}`);
  await fs.mkdir(trash, { recursive: true });
  try {
    await runPowerShell(
      `$it = Resolve-Item $a.device @($a.segments); $parent = Resolve-Item $a.device @($a.parent); $name = $it.Name
$shell.Namespace($a.trash).MoveHere($it, $flags)
if (-not (Wait-Until { -not (Find-Child $parent $name) } 60)) { throw 'Delete timed out' }`,
      { device: p.device, segments: p.segments, parent: p.segments.slice(0, -1), trash },
      120000
    );
  } finally {
    await fs.rm(trash, { recursive: true, force: true }).catch(() => {});
  }
};

/** Move/rename on the same phone. Never overwrites. */
export const phoneMove = async (sourceUri, targetUri) => {
  const s = parsePhonePath(sourceUri);
  const t = parsePhonePath(targetUri);
  if (!sameDevice(s, t))
    throw new PhoneError('Moving between two different phones is not supported; move it to this computer first.');
  if (s.transport === 'adb') {
    const exists = await adbShell(s.device, `[ -e ${adbQuote(t.remote)} ] && echo yes || echo no`);
    if (exists.trim() === 'yes') throw new PhoneError('A file with that name already exists on the phone.', 409);
    await adbShell(
      s.device,
      `mkdir -p ${adbQuote(path.posix.dirname(t.remote))} && mv -n -- ${adbQuote(s.remote)} ${adbQuote(t.remote)}`
    );
    return;
  }
  await runPowerShell(
    `$it = Resolve-Item $a.device @($a.source)
$targetName = $a.targetName
$dir = Get-Device $a.device
foreach ($seg in @($a.targetDir)) { $next = Find-Child $dir $seg; if (-not $next) { $dir.GetFolder.NewFolder($seg); [void](Wait-Until { Find-Child $dir $seg } 20); $next = Find-Child $dir $seg }; if (-not $next) { throw 'NOT_FOUND' }; $dir = $next }
if (Find-Child $dir $targetName) { throw 'EXISTS' }
$sameDir = ((@($a.source)[0..(@($a.source).Count - 2)]) -join '/') -eq (@($a.targetDir) -join '/')
if (-not $sameDir) {
  $oldName = $it.Name
  $dir.GetFolder.MoveHere($it, $flags)
  if (-not (Wait-Until { Find-Child $dir $oldName } 120)) { throw 'Move timed out' }
  $it = Find-Child $dir $oldName
}
if ($it.Name -ne $targetName) { $it.Name = $targetName; if (-not (Wait-Until { Find-Child $dir $targetName } 30)) { throw 'Rename failed' } }`,
    {
      device: s.device,
      source: s.segments,
      targetDir: t.segments.slice(0, -1),
      targetName: t.segments[t.segments.length - 1]
    },
    300000
  );
};

/** Copies a phone file to a local path (no overwrite). */
export const pullToLocal = async (uri, localPath) => {
  const cached = await materialize(uri);
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.copyFile(cached, localPath, (await import('node:fs')).constants.COPYFILE_EXCL);
};

/** Copies a local file onto the phone as targetUri (no overwrite). */
export const pushToPhone = async (localPath, targetUri) => {
  const t = parsePhonePath(targetUri);
  if (await phoneExists(targetUri)) throw new PhoneError('A file with that name already exists on the phone.', 409);
  if (t.transport === 'adb') {
    await adbShell(t.device, `mkdir -p ${adbQuote(path.posix.dirname(t.remote))}`);
    await adb(t.device, ['push', localPath, t.remote], { timeout: 600000 });
    return;
  }
  // The Shell copies keep the source name: stage the file under its target name first.
  const staging = path.join(os.tmpdir(), `sb-phone-push-${Date.now().toString(36)}`);
  await fs.mkdir(staging, { recursive: true });
  const staged = path.join(staging, t.segments[t.segments.length - 1]);
  try {
    await fs.copyFile(localPath, staged);
    const size = (await fs.stat(staged)).size;
    await runPowerShell(
      `$dir = Get-Device $a.device
foreach ($seg in @($a.targetDir)) { $next = Find-Child $dir $seg; if (-not $next) { $dir.GetFolder.NewFolder($seg); [void](Wait-Until { Find-Child $dir $seg } 20); $next = Find-Child $dir $seg }; if (-not $next) { throw 'NOT_FOUND' }; $dir = $next }
$dir.GetFolder.CopyHere($a.staged, $flags)
$name = Split-Path $a.staged -Leaf
if (-not (Wait-Until { $f = Find-Child $dir $name; $f -and ([int64]$f.ExtendedProperty('System.Size') -eq [int64]$a.size) } ([Math]::Max(60, [double]$a.size / 1MB * 10)))) { throw 'Copy to phone timed out' }`,
      { device: t.device, targetDir: t.segments.slice(0, -1), staged, size },
      Math.max(180000, (size / 1024 / 1024) * 15000)
    );
  } finally {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
};

export { isConnected };
