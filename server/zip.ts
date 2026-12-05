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
 * Streams a standard STORE (uncompressed) ZIP archive with UTF-8 filenames
 * directly to an Express response using Node's native zlib.crc32 and
 * Data Descriptors (flag 0x0808) — zero temp files and minimal memory usage.
 */
export async function streamZipToResponse(
  res: express.Response,
  archiveName: string,
  entries: ZipFileEntry[]
): Promise<void> {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', buildContentDisposition(archiveName));
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const usedNames = new Set<string>();
  const centralDir: Array<{
    nameBuf: Buffer;
    crc: number;
    size: number;
    offset: number;
    dosTime: number;
    dosDate: number;
  }> = [];

  let offset = 0;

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
    const dotIdx = item.entryName.lastIndexOf('.');
    const base = dotIdx > 0 ? item.entryName.slice(0, dotIdx) : item.entryName;
    const ext = dotIdx > 0 ? item.entryName.slice(dotIdx) : '';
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

    // 1. Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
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
    offset += localHeader.length + nameBuf.length;

    // 2. File bytes streamed directly with running CRC32
    let crc = 0;
    let size = 0;
    const stream = fs.createReadStream(item.filePath, { highWaterMark: 128 * 1024 });
    try {
      for await (const chunk of stream) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        crc = zlib.crc32(buf, crc);
        size += buf.length;
        if (!(await writeChunk(res, buf))) {
          stream.destroy();
          return;
        }
        offset += buf.length;
      }
    } catch {
      stream.destroy();
      if (!res.writableEnded) res.end();
      return;
    }

    // 3. Data Descriptor (16 bytes)
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc >>> 0, 4);
    descriptor.writeUInt32LE(size >>> 0, 8);
    descriptor.writeUInt32LE(size >>> 0, 12);
    if (!(await writeChunk(res, descriptor))) return;
    offset += descriptor.length;

    centralDir.push({
      nameBuf,
      crc: crc >>> 0,
      size: size >>> 0,
      offset: localHeaderOffset,
      dosTime,
      dosDate,
    });
  }

  // 4. Central Directory
  const cdStart = offset;
  for (const entry of centralDir) {
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); // signature
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0808, 8); // flags
    cd.writeUInt16LE(0, 10); // method: STORE
    cd.writeUInt16LE(entry.dosTime, 12);
    cd.writeUInt16LE(entry.dosDate, 14);
    cd.writeUInt32LE(entry.crc, 16);
    cd.writeUInt32LE(entry.size, 20);
    cd.writeUInt32LE(entry.size, 24);
    cd.writeUInt16LE(entry.nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra length
    cd.writeUInt16LE(0, 32); // comment length
    cd.writeUInt16LE(0, 34); // disk number start
    cd.writeUInt16LE(0, 36); // internal attrs
    cd.writeUInt32LE(0, 38); // external attrs
    cd.writeUInt32LE(entry.offset >>> 0, 42);

    if (!(await writeChunk(res, cd))) return;
    if (!(await writeChunk(res, entry.nameBuf))) return;
    offset += cd.length + entry.nameBuf.length;
  }

  const cdSize = offset - cdStart;

  // 5. End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // cd start disk
  eocd.writeUInt16LE(centralDir.length, 8);
  eocd.writeUInt16LE(centralDir.length, 10);
  eocd.writeUInt32LE(cdSize >>> 0, 12);
  eocd.writeUInt32LE(cdStart >>> 0, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  await writeChunk(res, eocd);
  if (!res.writableEnded) res.end();
}
