import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from './config.js';
import { DuplicatePhotoError, processAndSavePhoto, type SavePhotoOptions } from './media.js';
import { aiSearch } from './ai.js';

export const ALLOWED_ARCHIVE_EXTS = new Set(['.zip', '.7z', '.rar', '.tar', '.tgz', '.gz']);
const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

export interface ArchiveItemStatus {
  name: string;
  relativePath: string;
  sizeBytes: number;
  status: 'pending' | 'processing' | 'done' | 'skipped' | 'error';
  error?: string;
}

export interface ArchiveJobStatus {
  id: string;
  archiveName: string;
  status: 'extracting' | 'processing' | 'done' | 'error';
  total: number;
  done: number;
  skipped: number;
  failed: number;
  currentFile: string;
  error: string | null;
  items: ArchiveItemStatus[];
  createdAt: number;
}

const archiveJobs = new Map<string, ArchiveJobStatus>();

function pruneOldJobs(): void {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, job] of archiveJobs) {
    if (job.status !== 'extracting' && job.status !== 'processing' && job.createdAt < cutoff) {
      archiveJobs.delete(id);
    }
  }
}

export function getArchiveJob(jobId: string): ArchiveJobStatus | null {
  pruneOldJobs();
  return archiveJobs.get(jobId) ?? null;
}

export function isSupportedArchiveName(filename: string): boolean {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.tar.gz')) return true;
  return ALLOWED_ARCHIVE_EXTS.has(path.extname(lower));
}

function mimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.avif':
      return 'image/avif';
    default:
      return 'image/jpeg';
  }
}

function decodeInfoZipEscapes(str: string): string {
  return str.replace(/#U([0-9a-fA-F]{4})/g, (_m, hex: string) =>
    String.fromCharCode(parseInt(hex, 16))
  );
}

async function runCmd(cmd: string, args: string[]): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      const child = spawn(cmd, args, {
        stdio: 'ignore',
        windowsHide: true,
        env: {
          ...process.env,
          LANG: 'C.UTF-8',
          LC_ALL: 'C.UTF-8',
        },
      });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
    } catch {
      resolve(false);
    }
  });
}

async function extractArchiveToDir(archivePath: string, originalName: string, outDir: string): Promise<void> {
  const lower = originalName.toLowerCase();
  const ext = lower.endsWith('.tar.gz') ? '.tar.gz' : path.extname(lower);

  const candidates: Array<{ cmd: string; args: string[] }> = [];

  if (process.platform === 'win32') {
    const sevenZ = 'C:\\Program Files\\7-Zip\\7z.exe';
    if (fsSync.existsSync(sevenZ)) {
      candidates.push({ cmd: sevenZ, args: ['x', '-y', `-o${outDir}`, archivePath] });
    }
    const unrar = 'C:\\Program Files\\WinRAR\\UnRAR.exe';
    if (ext === '.rar' && fsSync.existsSync(unrar)) {
      candidates.push({ cmd: unrar, args: ['x', '-y', archivePath, `${outDir}\\`] });
    }
    // Windows 10/11 built-in bsdtar supports .zip, .7z, .rar, .tar, .tar.gz
    candidates.push({ cmd: 'tar', args: ['-xf', archivePath, '-C', outDir] });
    if (ext === '.zip') {
      candidates.push({
        cmd: 'powershell',
        args: [
          '-NoProfile',
          '-Command',
          'Expand-Archive -LiteralPath $args[0] -DestinationPath $args[1] -Force',
          archivePath,
          outDir,
        ],
      });
    }
  } else {
    // Linux / Docker container: prefer 7z/7zz/bsdtar over Info-ZIP unzip to preserve UTF-8 Cyrillic & ZIP64 cleanly
    if (ext === '.tar' || ext === '.tgz' || ext === '.tar.gz' || ext === '.gz') {
      candidates.push({ cmd: 'tar', args: ['-xf', archivePath, '-C', outDir] });
    }
    candidates.push({ cmd: '7z', args: ['x', '-y', `-o${outDir}`, archivePath] });
    candidates.push({ cmd: '7zz', args: ['x', '-y', `-o${outDir}`, archivePath] });
    candidates.push({ cmd: 'bsdtar', args: ['-xf', archivePath, '-C', outDir] });
    if (ext === '.rar') {
      candidates.push({ cmd: 'unrar', args: ['x', '-y', archivePath, `${outDir}/`] });
    }
    if (ext === '.zip') {
      candidates.push({ cmd: 'unzip', args: ['-oq', archivePath, '-d', outDir] });
    }
    candidates.push({ cmd: 'tar', args: ['-xf', archivePath, '-C', outDir] });
  }

  for (const c of candidates) {
    // Always start each candidate with a clean extraction directory so a partial/warning failure never leaves duplicate files
    await fs.rm(outDir, { recursive: true, force: true }).catch(() => undefined);
    await fs.mkdir(outDir, { recursive: true });
    if (await runCmd(c.cmd, c.args)) {
      return;
    }
  }

  throw new Error(`Не удалось распаковать архив «${originalName}». Поддерживаются .zip, .7z, .tar, .tgz (.rar при наличии 7z/unrar).`);
}

async function collectImageFiles(
  rootDir: string
): Promise<Array<{ fullPath: string; displayName: string; relativePath: string; sizeBytes: number }>> {
  const results: Array<{ fullPath: string; displayName: string; relativePath: string; sizeBytes: number }> = [];
  const resolvedRoot = path.resolve(rootDir);

  async function walk(dir: string) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    for (const ent of entries) {
      if (ent.name.startsWith('.') || ent.name === '__MACOSX') continue;
      const full = path.resolve(dir, ent.name);
      // Guard against zip-slip / symlink traversal outside extraction dir
      if (!full.startsWith(resolvedRoot + path.sep)) continue;
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        await walk(full);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (ALLOWED_IMAGE_EXTS.has(ext)) {
          let sizeBytes = 0;
          try {
            const st = await fs.stat(full);
            sizeBytes = st.size;
          } catch {
            // ignore
          }
          const relativePath = decodeInfoZipEscapes(path.relative(resolvedRoot, full).split(path.sep).join('/'));
          results.push({
            fullPath: full,
            displayName: decodeInfoZipEscapes(ent.name),
            relativePath,
            sizeBytes,
          });
        }
      }
    }
  }

  await walk(resolvedRoot);
  return results;
}

export function startArchiveImportJob(
  archivePath: string,
  originalName: string,
  photoOptions: SavePhotoOptions & { deferIndex?: boolean }
): ArchiveJobStatus {
  pruneOldJobs();
  const job: ArchiveJobStatus = {
    id: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    archiveName: originalName,
    status: 'extracting',
    total: 0,
    done: 0,
    skipped: 0,
    failed: 0,
    currentFile: `Распаковка ${originalName}...`,
    error: null,
    items: [],
    createdAt: Date.now(),
  };
  archiveJobs.set(job.id, job);

  const extractDir = path.join(config.tmpDir, `arch-${job.id}`);
  const deferIndex = Boolean(photoOptions.deferIndex);

  void (async () => {
    const savedPhotoIds: string[] = [];
    aiSearch.beginUploadHold();
    try {
      await extractArchiveToDir(archivePath, originalName, extractDir);
      // Free archive file disk space immediately once extracted
      await fs.unlink(archivePath).catch(() => undefined);

      const images = await collectImageFiles(extractDir);
      if (images.length === 0) {
        job.status = 'error';
        job.error = 'В архиве не найдено подходящих изображений (JPG, PNG, WEBP, AVIF)';
        job.currentFile = '';
        return;
      }

      job.status = 'processing';
      job.total = images.length;
      job.items = images.map((img) => ({
        name: img.displayName,
        relativePath: img.relativePath,
        sizeBytes: img.sizeBytes,
        status: 'pending',
      }));

      // Process extracted photos in parallel across CPU cores (3-4x faster on multi-core servers)
      const workerCount = Math.max(2, Math.min(4, os.cpus().length - 1 || 2, images.length));
      let nextIdx = 0;

      async function worker() {
        while (nextIdx < images.length) {
          const i = nextIdx++;
          const img = images[i];
          const item = job.items[i];
          job.currentFile = img.relativePath;
          item.status = 'processing';
          try {
            const ext = path.extname(img.displayName).toLowerCase();
            const saved = await processAndSavePhoto(img.fullPath, img.displayName, mimeFromExt(ext), {
              albumId: photoOptions.albumId,
              place: photoOptions.place,
              isPrivate: photoOptions.isPrivate,
              isFavorite: photoOptions.isFavorite,
              overrideExif: photoOptions.overrideExif,
            });
            savedPhotoIds.push(saved.id);
            item.status = 'done';
            job.done += 1;
          } catch (err) {
            if (err instanceof DuplicatePhotoError) {
              item.status = 'skipped';
              item.error = err.existingTitle
                ? `Уже есть в галерее: «${err.existingTitle}»`
                : 'Дубликат (уже в галерее)';
              job.skipped += 1;
            } else {
              item.status = 'error';
              item.error = err instanceof Error ? err.message : 'Ошибка обработки фото';
              job.failed += 1;
            }
          }
        }
      }

      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      job.status = 'done';
      job.currentFile = '';
    } catch (err) {
      job.status = 'error';
      job.error = err instanceof Error ? err.message : 'Ошибка распаковки архива';
      job.currentFile = '';
    } finally {
      await fs.unlink(archivePath).catch(() => undefined);
      await fs.rm(extractDir, { recursive: true, force: true }).catch(() => undefined);
      aiSearch.endUploadHold();
      if (!deferIndex) {
        for (const id of savedPhotoIds) {
          aiSearch.enqueuePhoto(id);
        }
      }
    }
  })();

  return job;
}
