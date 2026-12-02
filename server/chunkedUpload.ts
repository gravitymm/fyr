import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

export type ChunkedUploadKind = 'model' | 'archive';

export interface ChunkedUploadSession {
  id: string;
  kind: ChunkedUploadKind;
  originalName: string;
  filePath: string;
  totalSize: number;
  receivedBytes: number;
  updatedAt: number;
}

export const CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16 MB per chunk (safely below 100 MB proxy/CF limits)
const SESSION_TTL_MS = 30 * 60 * 1000;

const sessions = new Map<string, ChunkedUploadSession>();

function pruneStaleSessions(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, sess] of sessions) {
    if (sess.updatedAt < cutoff) {
      sessions.delete(id);
      void fs.unlink(sess.filePath).catch(() => undefined);
    }
  }
}

export async function initChunkedUpload(
  kind: ChunkedUploadKind,
  originalName: string,
  totalSize: number,
  maxSize: number
): Promise<{ uploadId: string; chunkSize: number }> {
  pruneStaleSessions();
  if (!Number.isFinite(totalSize) || totalSize <= 0) {
    throw new Error('Пустой файл');
  }
  if (totalSize > maxSize) {
    const label =
      maxSize >= 1024 * 1024 * 1024
        ? `${Math.round(maxSize / (1024 * 1024 * 1024))} ГБ`
        : `${Math.round(maxSize / (1024 * 1024))} МБ`;
    throw new Error(`Файл слишком большой (максимум ${label})`);
  }

  const id = crypto.randomUUID().replace(/-/g, '');
  const lower = originalName.toLowerCase();
  const ext = lower.endsWith('.tar.gz') ? '.tar.gz' : path.extname(lower) || '.bin';
  const safeExt = ext.replace(/[^a-z0-9.]/g, '') || '.bin';
  const filePath = path.join(config.tmpDir, `chunk-${id}${safeExt}`);

  await fs.mkdir(config.tmpDir, { recursive: true });
  await fs.writeFile(filePath, Buffer.alloc(0));

  sessions.set(id, {
    id,
    kind,
    originalName,
    filePath,
    totalSize,
    receivedBytes: 0,
    updatedAt: Date.now(),
  });

  return { uploadId: id, chunkSize: CHUNK_SIZE_BYTES };
}

export async function appendUploadChunk(
  uploadId: string,
  offset: number,
  chunk: Buffer
): Promise<{ receivedBytes: number; totalSize: number }> {
  pruneStaleSessions();
  const sess = sessions.get(uploadId);
  if (!sess) {
    throw new Error('Сессия загрузки не найдена или истекла');
  }
  if (!Number.isInteger(offset) || offset !== sess.receivedBytes) {
    throw new Error(`Некорректное смещение чанка (ожидалось ${sess.receivedBytes}, получено ${offset})`);
  }
  if (sess.receivedBytes + chunk.length > sess.totalSize) {
    throw new Error('Размер загружаемых данных превышает заявленный размер файла');
  }

  await fs.appendFile(sess.filePath, chunk);
  sess.receivedBytes += chunk.length;
  sess.updatedAt = Date.now();
  return { receivedBytes: sess.receivedBytes, totalSize: sess.totalSize };
}

export function consumeChunkedUpload(
  uploadId: string,
  expectedKind: ChunkedUploadKind
): { filePath: string; originalName: string; totalSize: number } {
  pruneStaleSessions();
  const sess = sessions.get(uploadId);
  if (!sess || sess.kind !== expectedKind) {
    throw new Error('Сессия загрузки не найдена');
  }
  if (sess.receivedBytes !== sess.totalSize) {
    throw new Error(`Файл загружен не полностью (${sess.receivedBytes} из ${sess.totalSize} байт)`);
  }
  sessions.delete(uploadId);
  return {
    filePath: sess.filePath,
    originalName: sess.originalName,
    totalSize: sess.totalSize,
  };
}

export async function abortChunkedUpload(uploadId: string): Promise<void> {
  const sess = sessions.get(uploadId);
  if (!sess) return;
  sessions.delete(uploadId);
  await fs.unlink(sess.filePath).catch(() => undefined);
}
