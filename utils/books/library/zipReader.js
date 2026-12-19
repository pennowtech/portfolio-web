// Minimal read-only ZIP reader for EPUB files. Reads only the central
// directory and the entries asked for (random access through a file handle),
// so scanning a large EPUB never loads the whole archive into memory.
// Supports stored (0) and deflate (8) entries; ZIP64 archives are rejected.
import fs from 'node:fs/promises';
import zlib from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;

export class ZipError extends Error {}

const readAt = async (handle, position, length) => {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
};

export const openZip = async (filePath) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    const tailLength = Math.min(size, 65_557); // 64KB max comment + 22-byte EOCD
    const tail = await readAt(handle, size - tailLength, tailLength);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === EOCD_SIGNATURE) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ZipError('Not a ZIP archive.');
    const entryCount = tail.readUInt16LE(eocd + 10);
    const directorySize = tail.readUInt32LE(eocd + 12);
    const directoryOffset = tail.readUInt32LE(eocd + 16);
    if (directoryOffset === 0xffffffff || directorySize > size) throw new ZipError('ZIP64 archives are not supported.');

    const directory = await readAt(handle, directoryOffset, directorySize);
    const entries = new Map();
    let cursor = 0;
    for (let i = 0; i < entryCount && cursor + 46 <= directory.length; i += 1) {
      if (directory.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) break;
      const method = directory.readUInt16LE(cursor + 10);
      const compressedSize = directory.readUInt32LE(cursor + 20);
      const size = directory.readUInt32LE(cursor + 24);
      const nameLength = directory.readUInt16LE(cursor + 28);
      const extraLength = directory.readUInt16LE(cursor + 30);
      const commentLength = directory.readUInt16LE(cursor + 32);
      const localOffset = directory.readUInt32LE(cursor + 42);
      const name = directory.toString('utf8', cursor + 46, cursor + 46 + nameLength);
      entries.set(name, { name, method, compressedSize, size, localOffset });
      cursor += 46 + nameLength + extraLength + commentLength;
    }

    const read = async (name) => {
      const entry = entries.get(name) || findCaseInsensitive(entries, name);
      if (!entry) return null;
      if (entry.size > MAX_ENTRY_BYTES) throw new ZipError(`Entry ${name} is too large.`);
      const local = await readAt(handle, entry.localOffset, 30);
      if (local.length < 30 || local.readUInt32LE(0) !== LOCAL_SIGNATURE) throw new ZipError('Corrupt ZIP entry.');
      const dataStart = entry.localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      const raw = await readAt(handle, dataStart, entry.compressedSize);
      if (entry.method === 0) return raw;
      if (entry.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES });
      throw new ZipError(`Unsupported ZIP compression method ${entry.method}.`);
    };

    return { entries, read, close: () => handle.close() };
  } catch (error) {
    await handle.close();
    throw error;
  }
};

const findCaseInsensitive = (entries, name) => {
  const lower = name.toLowerCase();
  for (const [key, entry] of entries) if (key.toLowerCase() === lower) return entry;
  return null;
};

export const withZip = async (filePath, fn) => {
  const zip = await openZip(filePath);
  try {
    return await fn(zip);
  } finally {
    await zip.close();
  }
};
