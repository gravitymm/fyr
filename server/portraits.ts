/**
 * Крупные портреты персонажей. Вырезки 256px нужны нейросети, а на экране они
 * мылят, поэтому квадрат побольше делаем по той же рамке из самого снимка.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';

export type PortraitSize = 'm' | 'l';

const SIZES: Record<PortraitSize, number> = { m: 512, l: 1080 };
/** Сторона вырезки для нейросети: меньше этого новый файл не даёт ничего. */
const CROP_SIDE = 256;
const MAX_PARALLEL = 2;

export interface PortraitSource {
  detectionId: string;
  photoId: string;
  filename: string;
  cropFilename: string;
  box: { x: number; y: number; w: number; h: number };
}

const variantName = (cropFilename: string, size: PortraitSize) =>
  `${cropFilename.replace(/\.webp$/i, '')}-${size}.webp`;

/** Удаляет вырезку вместе с крупными вариантами. */
export async function removeCropFiles(cropFilename: string): Promise<void> {
  const names = [cropFilename, variantName(cropFilename, 'm'), variantName(cropFilename, 'l')];
  await Promise.all(names.map((n) => fs.unlink(path.join(config.cropsDir, n)).catch(() => undefined)));
}

let active = 0;
const waiting: Array<() => void> = [];

async function withSlot<T>(job: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  else active++;
  try {
    return await job();
  } finally {
    // Слот переходит следующему без освобождения, чтобы никто не влез без очереди
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/** Размеры снимка с учётом поворота из EXIF. */
async function rotatedSize(file: string): Promise<{ w: number; h: number }> {
  const meta = await sharp(file, { failOn: 'none' }).metadata();
  const swapped = (meta.orientation || 1) >= 5;
  const w = (swapped ? meta.height : meta.width) || 0;
  const h = (swapped ? meta.width : meta.height) || 0;
  if (!w || !h) throw new Error('Неизвестный размер снимка');
  return { w, h };
}

/**
 * Квадрат в пикселях файла. Повторяет вырезку из ai-worker: рамка считается на
 * копии до 1600px (сделанной из medium), затем берётся центральный квадрат.
 */
function squareIn(box: PortraitSource['box'], base: { w: number; h: number }, file: { w: number; h: number }) {
  const left = Math.max(0, Math.min(base.w - 2, Math.floor(box.x * base.w)));
  const top = Math.max(0, Math.min(base.h - 2, Math.floor(box.y * base.h)));
  const width = Math.max(2, Math.min(base.w - left, Math.floor(box.w * base.w)));
  const height = Math.max(2, Math.min(base.h - top, Math.floor(box.h * base.h)));
  const short = Math.min(width, height);
  const kx = file.w / base.w;
  const ky = file.h / base.h;
  const side = Math.max(1, Math.min(file.w, file.h, Math.round(short * Math.min(kx, ky))));
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
  return {
    left: clamp((left + width / 2) * kx - side / 2, file.w - side),
    top: clamp((top + height / 2) * ky - side / 2, file.h - side),
    width: side,
    height: side,
  };
}

async function generate(src: PortraitSource, target: number, outPath: string): Promise<'ok' | 'small' | 'missing'> {
  const mediumPath = path.join(config.mediumDir, `${src.photoId}.webp`);
  const originalPath = path.join(config.originalsDir, src.filename);
  const hasMedium = fsSync.existsSync(mediumPath);
  const hasOriginal = fsSync.existsSync(originalPath);
  if (!hasMedium && !hasOriginal) return 'missing';

  const first = await rotatedSize(hasMedium ? mediumPath : originalPath);
  const k = Math.min(1, 1600 / Math.max(first.w, first.h));
  const base = { w: Math.round(first.w * k), h: Math.round(first.h * k) };

  let file = hasMedium ? mediumPath : originalPath;
  let region = squareIn(src.box, base, first);
  if (hasMedium && hasOriginal && region.width < target) {
    try {
      const full = squareIn(src.box, base, await rotatedSize(originalPath));
      if (full.width > region.width) {
        file = originalPath;
        region = full;
      }
    } catch {
      // Оригинал не читается — обойдёмся medium
    }
  }

  const side = Math.min(target, region.width);
  if (side <= CROP_SIDE) return 'small';

  const tmp = `${outPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const render = (input: string, area: typeof region, out: number) =>
    sharp(input, { failOn: 'none' })
      .rotate()
      .extract(area)
      .resize(out, out, { kernel: 'lanczos3' })
      .webp({ quality: 86 })
      .toFile(tmp);
  try {
    try {
      await render(file, region, side);
    } catch (err) {
      const fallback = squareIn(src.box, base, first);
      if (file !== originalPath || !hasMedium || fallback.width <= CROP_SIDE) throw err;
      await render(mediumPath, fallback, Math.min(target, fallback.width));
    }
    await fs.rename(tmp, outPath);
  } finally {
    await fs.unlink(tmp).catch(() => undefined);
  }
  return 'ok';
}

const pending = new Map<string, Promise<string | null>>();
/** Где крупнее вырезки всё равно не получится: не открываем снимок заново. */
const tooSmall = new Set<string>();

/** Путь к крупному портрету или null, если надо отдать обычную вырезку. */
export function getPortraitFile(src: PortraitSource, size: PortraitSize): Promise<string | null> {
  const name = variantName(src.cropFilename, size);
  const outPath = path.join(config.cropsDir, name);
  if (fsSync.existsSync(outPath)) return Promise.resolve(outPath);
  if (tooSmall.has(name)) return Promise.resolve(null);

  let job = pending.get(name);
  if (!job) {
    job = withSlot(async () => {
      const cropPath = path.join(config.cropsDir, src.cropFilename);
      // Пока ждали очереди, рамку могли удалить
      if (!fsSync.existsSync(cropPath)) return null;
      const result = await generate(src, SIZES[size], outPath);
      if (result !== 'ok') {
        if (result === 'small') tooSmall.add(name);
        return null;
      }
      if (!fsSync.existsSync(cropPath)) {
        await removeCropFiles(src.cropFilename);
        return null;
      }
      return outPath;
    })
      .catch((err) => {
        console.warn(`[portraits] ${src.detectionId}:`, err instanceof Error ? err.message : err);
        return null;
      })
      .finally(() => pending.delete(name));
    pending.set(name, job);
  }
  return job;
}
