import { useSyncExternalStore } from 'react';
import type { UploadJobState } from '../UploadProgressWidget';

/**
 * Одна загрузка видна в двух местах: в окне загрузки и в плавающей карточке.
 * Карточка получает её от приложения и делится ею с окном, а окно сообщает,
 * что открыто, и карточка на это время прячется.
 */
interface UploadShared {
  job: UploadJobState | null;
  dismiss: () => void;
  dialogOpen: boolean;
}

let state: UploadShared = { job: null, dismiss: () => undefined, dialogOpen: false };
const listeners = new Set<() => void>();

export function shareUpload(patch: Partial<UploadShared>) {
  state = { ...state, ...patch };
  for (const notify of listeners) notify();
}

export function useSharedUpload(): UploadShared {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => state
  );
}

export function uploadProgress(job: UploadJobState) {
  const processed = job.done + job.skipped + job.failed;
  // Пока отправляется большой архив, число снимков в нём ещё неизвестно: считаем по байтам
  const photoPct = job.total > 0 ? Math.round((processed / job.total) * 100) : 0;
  const bytePct = job.totalBytes > 0 ? Math.round((job.loadedBytes / job.totalBytes) * 100) : 0;
  const archivesOnly =
    !job.finished && processed === 0 && job.items.some((i) => i.kind === 'archive' && i.status === 'uploading');
  const photosOnly = job.items.every((i) => i.kind === 'photo');
  const pct = job.finished
    ? 100
    : archivesOnly
      ? Math.min(99, bytePct)
      : photosOnly
        ? Math.max(photoPct, Math.min(99, bytePct))
        : photoPct;
  return { processed, pct };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 КБ';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '';
  if (bytesPerSec >= 1024 * 1024) return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} МБ/с`;
  return `${Math.max(1, Math.round(bytesPerSec / 1024))} КБ/с`;
}

export function formatEta(remainingBytes: number, bytesPerSec: number): string {
  if (!Number.isFinite(remainingBytes) || remainingBytes <= 0 || bytesPerSec <= 0) return '';
  const sec = Math.ceil(remainingBytes / bytesPerSec);
  if (sec < 60) return `~${sec} с`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return remSec > 0 ? `~${min} мин ${remSec} с` : `~${min} мин`;
  const hr = Math.floor(min / 60);
  return `~${hr} ч ${min % 60} мин`;
}

/** «12.4 МБ / 40 МБ · 3.1 МБ/с · ~9 с» */
export function transferLine(job: UploadJobState): string {
  if (job.totalBytes <= 0) return '';
  if (job.finished) return formatBytes(job.totalBytes);
  const loaded = Math.min(job.loadedBytes, job.totalBytes);
  return [
    `${formatBytes(loaded)} / ${formatBytes(job.totalBytes)}`,
    formatSpeed(job.bytesPerSec),
    formatEta(job.totalBytes - loaded, job.bytesPerSec),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Сервер отвечает на нечитаемый файл по-английски */
export function uploadErrorText(error?: string): string {
  if (!error) return 'Не получилось загрузить';
  if (/unsupported image format|corrupt|premature end|bad seek|Input (file|buffer)/i.test(error)) {
    return 'Файл повреждён или это не картинка';
  }
  return error;
}

export function resultLine(job: UploadJobState): string {
  return [
    `Загружено: ${job.done}`,
    job.skipped > 0 ? `дубликатов: ${job.skipped}` : '',
    job.failed > 0 ? `ошибок: ${job.failed}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
