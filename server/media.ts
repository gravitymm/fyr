import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import exifr from 'exifr';
import { config } from './config.js';
import {
  findPhotoByFileHash,
  insertPhoto,
  insertWithMePhoto,
  listPhotosWithoutFileHash,
  setPhotoFileHash,
} from './db.js';
import type { Photo, PhotoWithMe } from '../shared/types.js';

// Avoid libvips thread oversubscription when multiple photos are processed in parallel
// and disable file-descriptor caching so temp directories always unlink cleanly
sharp.concurrency(Math.max(1, Math.min(2, Math.floor(os.cpus().length / 2) || 1)));
sharp.cache({ files: 0 });

// Guard against concurrent duplicate uploads of the exact same file hash
const inFlightHashes = new Set<string>();

export class DuplicatePhotoError extends Error {
  public readonly code = 'DUPLICATE_PHOTO';
  public readonly existingId: string;
  public readonly existingTitle: string;

  constructor(existingId: string, existingTitle: string) {
    super('Уже есть в галерее (дубликат)');
    this.name = 'DuplicatePhotoError';
    this.existingId = existingId;
    this.existingTitle = existingTitle;
  }
}

export async function computeFileSha256(input: Buffer | string): Promise<string> {
  if (Buffer.isBuffer(input)) {
    return crypto.createHash('sha256').update(input).digest('hex');
  }
  return new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fsSync.createReadStream(input);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function backfillMissingPhotoHashes(): Promise<number> {
  const rows = listPhotosWithoutFileHash();
  let updated = 0;
  for (const row of rows) {
    const filePath = path.join(config.originalsDir, row.filename);
    if (!fsSync.existsSync(filePath)) continue;
    try {
      const hash = await computeFileSha256(filePath);
      setPhotoFileHash(row.id, hash);
      updated += 1;
    } catch {
      // ignore missing/corrupt files
    }
  }
  return updated;
}

function formatShutter(exposureTime?: number): string | null {
  if (!exposureTime || !Number.isFinite(exposureTime) || exposureTime <= 0) return null;
  if (exposureTime >= 1) return `${Number(exposureTime.toFixed(1))}s`;
  const denom = Math.round(1 / exposureTime);
  return `1/${denom}s`;
}

function formatCamera(make?: string, model?: string): string | null {
  const m1 = (make || '').trim();
  const m2 = (model || '').trim();
  if (!m1 && !m2) return null;
  if (!m1) return m2;
  if (!m2) return m1;
  if (m2.toLowerCase().startsWith(m1.toLowerCase())) return m2;
  return `${m1} ${m2}`;
}

function extensionFromMime(mime: string, originalName: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return '.jpg';
  if (lower.includes('png')) return '.png';
  if (lower.includes('webp')) return '.webp';
  if (lower.includes('avif')) return '.avif';
  const ext = path.extname(originalName).toLowerCase();
  return ['.jpg', '.jpeg', '.png', '.webp', '.avif'].includes(ext) ? ext : '.jpg';
}

function cleanTitleFromFilename(originalName: string): string {
  const base = path.basename(originalName, path.extname(originalName));
  return base.replace(/[_-]+/g, ' ').trim() || 'Без названия';
}

export interface SavePhotoOptions {
  title?: string;
  description?: string;
  albumId?: string | null;
  place?: string;
  isFavorite?: boolean;
  isPrivate?: boolean;
  overrideExif?: {
    camera?: string | null;
    lens?: string | null;
    focalLength?: string | null;
    aperture?: string | null;
    shutterSpeed?: string | null;
    iso?: number | null;
    takenAt?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
}

export async function processAndSavePhoto(
  input: Buffer | string,
  originalName: string,
  mimeType: string,
  options: SavePhotoOptions = {}
): Promise<Photo> {
  const fileHash = await computeFileSha256(input);
  const duplicate = findPhotoByFileHash(fileHash);
  if (duplicate || inFlightHashes.has(fileHash)) {
    if (typeof input === 'string') {
      await fs.unlink(input).catch(() => undefined);
    }
    throw new DuplicatePhotoError(duplicate?.id || '', duplicate?.title || originalName);
  }
  inFlightHashes.add(fileHash);

  try {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const ext = extensionFromMime(mimeType, originalName);
    const filename = `${id}${ext}`;

    const originalPath = path.join(config.originalsDir, filename);
    const mediumPath = path.join(config.mediumDir, `${id}.webp`);
    const thumbPath = path.join(config.thumbsDir, `${id}.webp`);

    // Save original to disk first (zero extra RAM copy when input is already a temp file path)
    if (typeof input === 'string') {
      await fs.rename(input, originalPath).catch(async () => {
        await fs.copyFile(input, originalPath);
        await fs.unlink(input).catch(() => undefined);
      });
    } else {
      await fs.writeFile(originalPath, input);
    }

    // Read only the first 256 KB header explicitly (closing FileHandle in finally)
    // so exifr never opens/leaks a FileHandle on Node 26+, while staying fast & low-RAM
    let parsed: Record<string, unknown> = {};
    let fh: fs.FileHandle | null = null;
    try {
      fh = await fs.open(originalPath, 'r');
      const headerBuf = Buffer.alloc(262144);
      const { bytesRead } = await fh.read(headerBuf, 0, headerBuf.length, 0);
      const slice = bytesRead < headerBuf.length ? headerBuf.subarray(0, bytesRead) : headerBuf;
      parsed =
        (await exifr.parse(slice, {
          tiff: true,
          exif: true,
          gps: true,
          pick: [
            'Make',
            'Model',
            'LensModel',
            'FocalLength',
            'FNumber',
            'ExposureTime',
            'ISO',
            'DateTimeOriginal',
            'CreateDate',
            'GPSLatitude',
            'GPSLatitudeRef',
            'GPSLongitude',
            'GPSLongitudeRef',
          ],
        })) || {};
    } catch {
      parsed = {};
    } finally {
      if (fh) await fh.close().catch(() => undefined);
    }

    const camera = options.overrideExif?.camera ?? formatCamera(parsed.Make as string, parsed.Model as string);
    const lens = options.overrideExif?.lens ?? ((parsed.LensModel as string | undefined)?.trim() || null);
    const focalRaw = parsed.FocalLength as number | undefined;
    const focalLength =
      options.overrideExif?.focalLength ??
      (typeof focalRaw === 'number' && Number.isFinite(focalRaw) ? `${Math.round(focalRaw)}mm` : null);
    const fNumberRaw = parsed.FNumber as number | undefined;
    const aperture =
      options.overrideExif?.aperture ??
      (typeof fNumberRaw === 'number' && Number.isFinite(fNumberRaw) ? `f/${Number(fNumberRaw.toFixed(1))}` : null);
    const shutterSpeed =
      options.overrideExif?.shutterSpeed ?? formatShutter(parsed.ExposureTime as number | undefined);
    const isoRaw = parsed.ISO as number | undefined;
    const iso =
      options.overrideExif?.iso ??
      (typeof isoRaw === 'number' && Number.isFinite(isoRaw) ? Math.round(isoRaw) : null);

    let takenAt: string | null = options.overrideExif?.takenAt ?? null;
    if (!takenAt) {
      const dt = (parsed.DateTimeOriginal || parsed.CreateDate) as Date | string | undefined;
      if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
        takenAt = dt.toISOString();
      } else if (typeof dt === 'string') {
        const d = new Date(dt);
        if (!Number.isNaN(d.getTime())) takenAt = d.toISOString();
      }
    }

    const latRaw = parsed.latitude as number | undefined;
    const lngRaw = parsed.longitude as number | undefined;
    const lat =
      options.overrideExif?.lat !== undefined
        ? options.overrideExif.lat
        : typeof latRaw === 'number' && Number.isFinite(latRaw)
          ? Number(latRaw.toFixed(6))
          : null;
    const lng =
      options.overrideExif?.lng !== undefined
        ? options.overrideExif.lng
        : typeof lngRaw === 'number' && Number.isFinite(lngRaw)
          ? Number(lngRaw.toFixed(6))
          : null;

    // Fast two-stage pipeline:
    // 1) Read JPEG/image header metadata (instant) + decode original once -> 1800px WebP (effort: 1)
    // 2) Downscale 680px thumb from already-rotated 1800px medium (~10x fewer pixels to process)
    const meta = await sharp(originalPath, { failOn: 'none' }).metadata();
    await sharp(originalPath, { failOn: 'none' })
      .rotate()
      .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 1 })
      .toFile(mediumPath);
    await sharp(mediumPath, { failOn: 'none' })
      .resize({ width: 680, height: 680, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78, effort: 1 })
      .toFile(thumbPath);

    // Account for EXIF rotation (5-8 swap width & height)
    const swapped = Boolean(meta.orientation && meta.orientation >= 5 && meta.orientation <= 8);
    const width = (swapped ? meta.height : meta.width) || 1200;
    const height = (swapped ? meta.width : meta.height) || 800;

    return insertPhoto({
      id,
      filename,
      originalName,
      mimeType,
      title: (options.title || '').trim() || cleanTitleFromFilename(originalName),
      description: options.description || '',
      albumId: options.albumId || null,
      place: options.place || '',
      isFavorite: Boolean(options.isFavorite),
      isPrivate: Boolean(options.isPrivate),
      width,
      height,
      camera,
      lens,
      focalLength,
      aperture,
      shutterSpeed,
      iso,
      takenAt,
      lat,
      lng,
      fileHash,
    });
  } finally {
    inFlightHashes.delete(fileHash);
  }
}

export async function removePhotoFiles(id: string, filename: string): Promise<void> {
  const targets = [
    path.join(config.originalsDir, filename),
    path.join(config.mediumDir, `${id}.webp`),
    path.join(config.thumbsDir, `${id}.webp`),
  ];
  await Promise.all(targets.map((file) => fs.unlink(file).catch(() => undefined)));
}

export function resolveMediaFile(
  variant: string,
  id: string,
  filename: string
): { filePath: string; contentType?: string } | null {
  if (variant === 'thumb') {
    return { filePath: path.join(config.thumbsDir, `${id}.webp`), contentType: 'image/webp' };
  }
  if (variant === 'medium') {
    return { filePath: path.join(config.mediumDir, `${id}.webp`), contentType: 'image/webp' };
  }
  if (variant === 'original') {
    return { filePath: path.join(config.originalsDir, filename) };
  }
  return null;
}

// ---- Avatar ----
export async function saveAvatarImage(inputPath: string): Promise<string> {
  try {
    const meta = await sharp(inputPath, { failOn: 'none' }).metadata();
    // Квадрат до 1280px; маленькие снимки не растягиваем
    const side = Math.min(1280, meta.width || 1280, meta.height || 1280);
    await sharp(inputPath, { failOn: 'none' })
      .rotate()
      .resize({ width: side, height: side, fit: 'cover', position: 'centre' })
      .webp({ quality: 90 })
      .toFile(config.avatarPath);
  } finally {
    await fs.unlink(inputPath).catch(() => undefined);
  }
  return `/api/media/avatar?v=${Date.now()}`;
}

export async function removeAvatarImage(): Promise<void> {
  await fs.unlink(config.avatarPath).catch(() => undefined);
}

// ---- Refsheet ----
export async function saveRefSheetImage(inputPath: string): Promise<string> {
  try {
    await sharp(inputPath, { failOn: 'none' })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toFile(config.refSheetPath);
  } finally {
    await fs.unlink(inputPath).catch(() => undefined);
  }
  return `/api/media/refsheet?v=${Date.now()}`;
}

export async function removeRefSheetImage(): Promise<void> {
  await fs.unlink(config.refSheetPath).catch(() => undefined);
}

// ---- Suit Photos ("Фото в сьюте") ----
export async function saveSuitPhotoImage(inputPath: string): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  const target = path.join(config.suitPhotosDir, `${id}.webp`);
  try {
    await sharp(inputPath, { failOn: 'none' })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toFile(target);
  } finally {
    await fs.unlink(inputPath).catch(() => undefined);
  }
  return `/api/media/suit-photos/${id}`;
}

export async function removeSuitPhotoImage(id: string): Promise<void> {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return;
  await fs.unlink(path.join(config.suitPhotosDir, `${safeId}.webp`)).catch(() => undefined);
}

// ---- Event Covers ----
export async function saveEventCoverImage(eventId: string, inputPath: string): Promise<string> {
  const safeId = eventId.replace(/[^a-zA-Z0-9_-]/g, '');
  const target = path.join(config.eventCoversDir, `${safeId}.webp`);
  try {
    await sharp(inputPath, { failOn: 'none' })
      .rotate()
      .resize({ width: 1600, height: 900, fit: 'cover', position: 'centre' })
      .webp({ quality: 86 })
      .toFile(target);
  } finally {
    await fs.unlink(inputPath).catch(() => undefined);
  }
  return `/api/media/event-covers/${safeId}?v=${Date.now()}`;
}

export async function removeEventCoverImage(eventId: string): Promise<void> {
  const safeId = eventId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return;
  await fs.unlink(path.join(config.eventCoversDir, `${safeId}.webp`)).catch(() => undefined);
}

// ---- Photos With Me ("Фото со мной") ----
export async function processAndSaveWithMePhoto(
  inputPath: string,
  originalName: string,
  mimeType: string,
  options: {
    batchId?: string | null;
    photographer: string;
    photographerLink?: string;
    eventId?: string | null;
    caption?: string;
    stripGeo: boolean;
    status: 'pending' | 'approved';
  }
): Promise<PhotoWithMe> {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const ext = options.stripGeo ? '.jpg' : extensionFromMime(mimeType, originalName);
  const filename = `${id}${ext}`;

  const originalPath = path.join(config.withMeOriginalsDir, filename);
  const mediumPath = path.join(config.withMeMediumDir, `${id}.webp`);
  const thumbPath = path.join(config.withMeThumbsDir, `${id}.webp`);

  // Read capture date from EXIF before any stripping (explicitly closing FileHandle)
  let takenAt: string | null = null;
  let fh: fs.FileHandle | null = null;
  try {
    fh = await fs.open(inputPath, 'r');
    const headerBuf = Buffer.alloc(131072);
    const { bytesRead } = await fh.read(headerBuf, 0, headerBuf.length, 0);
    const slice = bytesRead < headerBuf.length ? headerBuf.subarray(0, bytesRead) : headerBuf;
    const parsed = (await exifr.parse(slice, { tiff: true, exif: true, pick: ['DateTimeOriginal', 'CreateDate'] })) || {};
    const dt = (parsed.DateTimeOriginal || parsed.CreateDate) as Date | string | undefined;
    if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
      takenAt = dt.toISOString();
    } else if (typeof dt === 'string') {
      const d = new Date(dt);
      if (!Number.isNaN(d.getTime())) takenAt = d.toISOString();
    }
  } catch {
    takenAt = null;
  } finally {
    if (fh) await fh.close().catch(() => undefined);
  }

  const base = sharp(inputPath, { failOn: 'none' }).rotate();

  // If stripGeo is enabled (default), re-encode original without EXIF/GPS metadata so all geolocation tags are physically stripped
  const saveOriginalPromise = options.stripGeo
    ? base.clone().jpeg({ quality: 92, mozjpeg: true }).toFile(originalPath)
    : fs.copyFile(inputPath, originalPath);

  const [meta] = await Promise.all([
    base.metadata(),
    saveOriginalPromise,
    base
      .clone()
      .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 3 })
      .toFile(mediumPath),
    base
      .clone()
      .resize({ width: 680, height: 680, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78, effort: 3 })
      .toFile(thumbPath),
  ]);

  await fs.unlink(inputPath).catch(() => undefined);

  const swapped = Boolean(meta.orientation && meta.orientation >= 5 && meta.orientation <= 8);
  const width = (swapped ? meta.height : meta.width) || 1200;
  const height = (swapped ? meta.width : meta.height) || 800;

  return insertWithMePhoto({
    id,
    batchId: options.batchId,
    filename,
    originalName,
    mimeType: options.stripGeo ? 'image/jpeg' : mimeType,
    photographer: options.photographer,
    photographerLink: options.photographerLink,
    eventId: options.eventId,
    caption: options.caption,
    stripGeo: options.stripGeo,
    status: options.status,
    width,
    height,
    takenAt,
  });
}

export async function removeWithMePhotoFiles(id: string, filename: string): Promise<void> {
  const targets = [
    path.join(config.withMeOriginalsDir, filename),
    path.join(config.withMeMediumDir, `${id}.webp`),
    path.join(config.withMeThumbsDir, `${id}.webp`),
  ];
  await Promise.all(targets.map((file) => fs.unlink(file).catch(() => undefined)));
}

export function resolveWithMeMediaFile(
  variant: string,
  id: string,
  filename: string
): { filePath: string; contentType?: string } | null {
  if (variant === 'thumb') {
    return { filePath: path.join(config.withMeThumbsDir, `${id}.webp`), contentType: 'image/webp' };
  }
  if (variant === 'medium') {
    return { filePath: path.join(config.withMeMediumDir, `${id}.webp`), contentType: 'image/webp' };
  }
  if (variant === 'original') {
    return { filePath: path.join(config.withMeOriginalsDir, filename) };
  }
  return null;
}
