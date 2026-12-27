import fs from 'node:fs';
import { once } from 'node:events';
import zlib from 'node:zlib';
import type express from 'express';

export interface ZipFileEntry {
  /** Path on disk to stream */
  filePath: string;
  /** Desired filename inside the ZIP archive */
  entryName: string;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function sanitizeZipSegment(raw: string, fallback = 'photo'): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 96);
  return cleaned || fallback;
}

export function buildContentDisposition(archiveName: string): string {
  const safeBase = sanitizeZipSegment(archiveName, 'fyr-photos');
  const fullUtf8 = safeBase.toLowerCase().endsWith('.zip') ? safeBase : `${safeBase}.zip`;
  const asciiStem = safeBase
    .replace(/\.zip$/i, '')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/["\\]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/[-_]+/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '');
  const asciiFallback = `${asciiStem || 'fyr-photos'}.zip`;
  const encoded = encodeURIComponent(fullUtf8).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

async function writeChunk(res: express.Response, buf: Buffer): Promise<boolean> {
  if (res.writableEnded || res.destroyed) return false;
  if (!res.write(buf)) {
    await Promise.race([once(res, 'drain'), once(res, 'close')]);
    if (res.writableEnded || res.destroyed) return false;
  }
  return true;
}

/**
 * Streams a standard STORE (uncompressed) ZIP / ZIP64 archive with UTF-8 filenames
 * directly to an Express response using Node's native zlib.crc32 and
 * Data Descriptors (flag 0x0808) — zero temp files and minimal memory usage.
 * Automatically upgrades to ZIP64 when archive size exceeds 4 GiB or 65,535 entries.
 */
export async function streamZipToResponse(
  res: express.Response,
  archiveName: string,
  entries: ZipFileEntry[]
): Promise<void> {
  const MAX_UINT32 = 0xffffffffn;
  const MAX_UINT16 = 0xffff;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', buildContentDisposition(archiveName));
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const usedNames = new Set<string>();
  const centralDir: Array<{
    nameBuf: Buffer;
    crc: number;
    size: bigint;
    offset: bigint;
    dosTime: number;
    dosDate: number;
  }> = [];

  let offset = 0n;
  let usedAnyZip64 = false;

  for (const item of entries) {
    if (res.writableEnded || res.destroyed) return;

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(item.filePath);
      if (!stat.isFile()) continue;
    } catch {
      continue;
    }

    // Deduplicate entry names inside the archive (case-insensitive for Windows/macOS compatibility)
    const slashIdx = item.entryName.lastIndexOf('/');
    const dotIdx = item.entryName.lastIndexOf('.');
    const hasExt = dotIdx > slashIdx + 1;
    const base = hasExt ? item.entryName.slice(0, dotIdx) : item.entryName;
    const ext = hasExt ? item.entryName.slice(dotIdx) : '';
    let finalName = item.entryName;
    let suffix = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      finalName = `${base} (${suffix})${ext}`;
      suffix += 1;
    }
    usedNames.add(finalName.toLowerCase());

    const nameBuf = Buffer.from(finalName, 'utf8');
    const { dosTime, dosDate } = toDosTimeDate(stat.mtime);
    const localHeaderOffset = offset;
    const fileExceeds4GB = BigInt(stat.size) >= MAX_UINT32;

    // 1. Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(fileExceeds4GB ? 45 : 20, 4); // version needed (4.5 for ZIP64 file, else 2.0)
    localHeader.writeUInt16LE(0x0808, 6); // flags: bit 3 (data descriptor) + bit 11 (UTF-8)
    localHeader.writeUInt16LE(0, 8); // method: 0 (STORE)
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(0, 14); // crc32 (deferred to data descriptor)
    localHeader.writeUInt32LE(0, 18); // compressed size (deferred)
    localHeader.writeUInt32LE(0, 22); // uncompressed size (deferred)
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    if (!(await writeChunk(res, localHeader))) return;
    if (!(await writeChunk(res, nameBuf))) return;
    offset += BigInt(localHeader.length + nameBuf.length);

    // 2. File bytes streamed directly with running CRC32
    let crc = 0;
    let size = 0n;
    const stream = fs.createReadStream(item.filePath, { highWaterMark: 128 * 1024 });
    try {
      for await (const chunk of stream) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        crc = zlib.crc32(buf, crc);
        size += BigInt(buf.length);
        if (!(await writeChunk(res, buf))) {
          stream.destroy();
          return;
        }
        offset += BigInt(buf.length);
      }
    } catch {
      stream.destroy();
      if (!res.writableEnded) res.end();
      return;
    }

    // 3. Data Descriptor (24 bytes if ZIP64 file >= 4 GiB, else 16 bytes)
    if (fileExceeds4GB) {
      usedAnyZip64 = true;
      const descriptor = Buffer.alloc(24);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc >>> 0, 4);
      descriptor.writeBigUInt64LE(size, 8);
      descriptor.writeBigUInt64LE(size, 16);
      if (!(await writeChunk(res, descriptor))) return;
      offset += BigInt(descriptor.length);
    } else {
      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc >>> 0, 4);
      descriptor.writeUInt32LE(Number(size) >>> 0, 8);
      descriptor.writeUInt32LE(Number(size) >>> 0, 12);
      if (!(await writeChunk(res, descriptor))) return;
      offset += BigInt(descriptor.length);
    }

    centralDir.push({
      nameBuf,
      crc: crc >>> 0,
      size,
      offset: localHeaderOffset,
      dosTime,
      dosDate,
    });
  }

  // 4. Central Directory
  const cdStart = offset;
  for (const entry of centralDir) {
    const needZip64Size = entry.size >= MAX_UINT32;
    const needZip64Offset = entry.offset >= MAX_UINT32;
    let extraBuf = Buffer.alloc(0);

    if (needZip64Size || needZip64Offset) {
      usedAnyZip64 = true;
      const payloadBytes = (needZip64Size ? 16 : 0) + (needZip64Offset ? 8 : 0);
      extraBuf = Buffer.alloc(4 + payloadBytes);
      extraBuf.writeUInt16LE(0x0001, 0); // ZIP64 Extended Information Extra Field
      extraBuf.writeUInt16LE(payloadBytes, 2);
      let pos = 4;
      if (needZip64Size) {
        extraBuf.writeBigUInt64LE(entry.size, pos);
        extraBuf.writeBigUInt64LE(entry.size, pos + 8);
        pos += 16;
      }
      if (needZip64Offset) {
        extraBuf.writeBigUInt64LE(entry.offset, pos);
      }
    }

    const ver = extraBuf.length > 0 ? 45 : 20;
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); // signature
    cd.writeUInt16LE(ver, 4); // version made by
    cd.writeUInt16LE(ver, 6); // version needed
    cd.writeUInt16LE(0x0808, 8); // flags
    cd.writeUInt16LE(0, 10); // method: STORE
    cd.writeUInt16LE(entry.dosTime, 12);
    cd.writeUInt16LE(entry.dosDate, 14);
    cd.writeUInt32LE(entry.crc, 16);
    cd.writeUInt32LE(needZip64Size ? 0xffffffff : Number(entry.size) >>> 0, 20);
    cd.writeUInt32LE(needZip64Size ? 0xffffffff : Number(entry.size) >>> 0, 24);
    cd.writeUInt16LE(entry.nameBuf.length, 28);
    cd.writeUInt16LE(extraBuf.length, 30); // extra length
    cd.writeUInt16LE(0, 32); // comment length
    cd.writeUInt16LE(0, 34); // disk number start
    cd.writeUInt16LE(0, 36); // internal attrs
    cd.writeUInt32LE(0, 38); // external attrs
    cd.writeUInt32LE(needZip64Offset ? 0xffffffff : Number(entry.offset) >>> 0, 42);

    if (!(await writeChunk(res, cd))) return;
    if (!(await writeChunk(res, entry.nameBuf))) return;
    if (extraBuf.length > 0 && !(await writeChunk(res, extraBuf))) return;
    offset += BigInt(cd.length + entry.nameBuf.length + extraBuf.length);
  }

  const cdSize = offset - cdStart;
  const needZip64Eocd =
    usedAnyZip64 || centralDir.length >= MAX_UINT16 || cdSize >= MAX_UINT32 || cdStart >= MAX_UINT32;

  if (needZip64Eocd) {
    const zip64EocdOffset = offset;
    const zip64Eocd = Buffer.alloc(56);
    zip64Eocd.writeUInt32LE(0x06064b50, 0); // ZIP64 EOCD signature
    zip64Eocd.writeBigUInt64LE(44n, 4); // remaining size
    zip64Eocd.writeUInt16LE(45, 12); // version made by
    zip64Eocd.writeUInt16LE(45, 14); // version needed
    zip64Eocd.writeUInt32LE(0, 16); // disk number
    zip64Eocd.writeUInt32LE(0, 20); // disk with start of CD
    zip64Eocd.writeBigUInt64LE(BigInt(centralDir.length), 24);
    zip64Eocd.writeBigUInt64LE(BigInt(centralDir.length), 32);
    zip64Eocd.writeBigUInt64LE(cdSize, 40);
    zip64Eocd.writeBigUInt64LE(cdStart, 48);

    const zip64Locator = Buffer.alloc(20);
    zip64Locator.writeUInt32LE(0x07064b50, 0); // ZIP64 EOCD locator signature
    zip64Locator.writeUInt32LE(0, 4); // disk with start of ZIP64 EOCD
    zip64Locator.writeBigUInt64LE(zip64EocdOffset, 8);
    zip64Locator.writeUInt32LE(1, 16); // total number of disks

    if (!(await writeChunk(res, zip64Eocd))) return;
    if (!(await writeChunk(res, zip64Locator))) return;
  }

  // 5. End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // cd start disk
  eocd.writeUInt16LE(centralDir.length >= MAX_UINT16 ? MAX_UINT16 : centralDir.length, 8);
  eocd.writeUInt16LE(centralDir.length >= MAX_UINT16 ? MAX_UINT16 : centralDir.length, 10);
  eocd.writeUInt32LE(cdSize >= MAX_UINT32 ? 0xffffffff : Number(cdSize) >>> 0, 12);
  eocd.writeUInt32LE(cdStart >= MAX_UINT32 ? 0xffffffff : Number(cdStart) >>> 0, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  await writeChunk(res, eocd);
  if (!res.writableEnded) res.end();
}
