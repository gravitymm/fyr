import { useEffect, useRef, useState } from 'react';
import { FileArchive, Heart, Lock, MapPin, Plus, Trash2, UploadCloud, X } from 'lucide-react';
import { MapPicker } from './MapPicker';
import type { Album } from '../../shared/types';

const ARCHIVE_EXT_RE = /\.(zip|7z|rar|tar|tgz|tar\.gz|gz)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif|heic|heif)$/i;

export function isArchiveFile(file: File): boolean {
  return ARCHIVE_EXT_RE.test(file.name);
}

export function isUploadableImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
}

export function isExternalOsFileDrag(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types || []);
  if (!types.includes('Files')) return false;
  // Dragging an <img> or link from this page or another browser tab always includes text/uri-list or text/html
  if (types.includes('text/uri-list') || types.includes('text/html')) return false;
  return true;
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitFileSystemEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

async function readEntryFiles(entry: WebkitFileSystemEntry): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise<File[]>((resolve) => {
      entry.file!(
        (f) => resolve([f]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const out: File[] = [];
    while (true) {
      const batch = await new Promise<WebkitFileSystemEntry[]>((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });
      if (batch.length === 0) break;
      for (const child of batch) {
        const nested = await readEntryFiles(child);
        for (const f of nested) out.push(f);
      }
    }
    return out;
  }
  return [];
}

export async function extractDroppedFiles(dataTransfer: DataTransfer | null): Promise<File[]> {
  if (!dataTransfer) return [];
  const fallbackFiles = Array.from(dataTransfer.files || []);
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries: WebkitFileSystemEntry[] = [];
  for (const item of items) {
    const withEntry = item as DataTransferItem & { webkitGetAsEntry?: () => WebkitFileSystemEntry | null };
    if (typeof withEntry.webkitGetAsEntry === 'function') {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }
  if (entries.length > 0 && entries.some((e) => e.isDirectory)) {
    const collected: File[] = [];
    for (const entry of entries) {
      const list = await readEntryFiles(entry);
      for (const f of list) collected.push(f);
    }
    if (collected.length > 0) return collected;
  }
  return fallbackFiles;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export interface UploadStartPayload {
  files: File[];
  albumId: string | null;
  place: string;
  title: string;
  isPrivate: boolean;
  isFavorite: boolean;
  lat: number | null;
  lng: number | null;
  concurrency: number;
}

const CONCURRENCY_STORAGE_KEY = 'fyr_upload_concurrency';
const CONCURRENCY_OPTIONS = [1, 2, 4, 6, 8] as const;

export function readSavedConcurrency(): number {
  try {
    const raw = Number(window.localStorage.getItem(CONCURRENCY_STORAGE_KEY));
    if (Number.isInteger(raw) && raw >= 1 && raw <= 8) return raw;
  } catch {
    // ignore
  }
  return 4;
}

interface UploadModalProps {
  open: boolean;
  albums: Album[];
  theme: 'dark' | 'light';
  defaultAlbumId?: string | null;
  onClose: () => void;
  onCreateAlbum: (payload: { name: string; description: string; isPrivate: boolean }) => Promise<Album>;
  onStartUpload: (payload: UploadStartPayload) => void;
}

interface QueuedFile {
  id: string;
  file: File;
  isArchive: boolean;
  thumbUrl: string | null;
}

async function buildTinyPreview(file: File): Promise<string | null> {
  try {
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(file, {
        resizeWidth: 200,
        resizeQuality: 'low',
      });
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return null;
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.72)
      );
      return blob ? URL.createObjectURL(blob) : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export function UploadModal({
  open,
  albums,
  theme,
  defaultAlbumId,
  onClose,
  onCreateAlbum,
  onStartUpload,
}: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [albumId, setAlbumId] = useState(defaultAlbumId || '');
  const [place, setPlace] = useState('');
  const [title, setTitle] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Inline album creation
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumPrivate, setNewAlbumPrivate] = useState(false);
  const [savingAlbum, setSavingAlbum] = useState(false);

  // Map location picker
  const [mapOpen, setMapOpen] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [concurrency, setConcurrency] = useState<number>(() => readSavedConcurrency());

  const previewRunId = useRef(0);
  const queueRef = useRef<QueuedFile[]>([]);
  queueRef.current = queue;

  useEffect(() => {
    if (open) {
      setAlbumId(defaultAlbumId || '');
    }
  }, [open, defaultAlbumId]);

  useEffect(() => {
    return () => {
      previewRunId.current += 1;
      for (const item of queueRef.current) {
        if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
      }
    };
  }, []);

  if (!open) return null;

  function clearPreviewUrls(list: QueuedFile[]) {
    previewRunId.current += 1;
    for (const q of list) {
      if (q.thumbUrl) URL.revokeObjectURL(q.thumbUrl);
    }
  }

  function addFiles(fileList: FileList | File[] | null) {
    if (!fileList) return;
    const accepted: QueuedFile[] = [];
    for (const file of Array.from(fileList)) {
      const archive = isArchiveFile(file);
      if (!archive && !isUploadableImageFile(file)) continue;
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        isArchive: archive,
        thumbUrl: null,
      });
    }
    if (accepted.length === 0) return;

    setQueue((prev) => [...prev, ...accepted]);

    const runToken = previewRunId.current;
    void (async () => {
      for (const entry of accepted) {
        if (entry.isArchive) continue;
        if (previewRunId.current !== runToken) return;
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        if (previewRunId.current !== runToken) return;
        const url = await buildTinyPreview(entry.file);
        if (previewRunId.current !== runToken) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          setQueue((prev) =>
            prev.map((q) => (q.id === entry.id ? { ...q, thumbUrl: url } : q))
          );
        }
      }
    })();
  }

  function removeById(id: string) {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.thumbUrl) URL.revokeObjectURL(target.thumbUrl);
      return prev.filter((q) => q.id !== id);
    });
  }

  function resetState() {
    clearPreviewUrls(queueRef.current);
    setQueue([]);
    setTitle('');
    setPlace('');
    setIsPrivate(false);
    setIsFavorite(false);
    setCreatingAlbum(false);
    setNewAlbumName('');
    setNewAlbumPrivate(false);
    setMapOpen(false);
    setCoords(null);
  }

  function resetAndClose() {
    resetState();
    onClose();
  }

  async function handleQuickCreateAlbum() {
    if (!newAlbumName.trim() || savingAlbum) return;
    setSavingAlbum(true);
    try {
      const created = await onCreateAlbum({
        name: newAlbumName.trim(),
        description: '',
        isPrivate: newAlbumPrivate,
      });
      setAlbumId(created.id);
      setNewAlbumName('');
      setNewAlbumPrivate(false);
      setCreatingAlbum(false);
    } finally {
      setSavingAlbum(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (queue.length === 0) return;

    const payload: UploadStartPayload = {
      files: queue.map((q) => q.file),
      albumId: albumId || null,
      place: place.trim(),
      title: queue.length === 1 && !queue[0].isArchive ? title.trim() : '',
      isPrivate,
      isFavorite,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      concurrency,
    };

    resetState();
    onClose();
    onStartUpload(payload);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Загрузка фотографий"
      onClick={resetAndClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in w-full max-w-xl rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Загрузка
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Закрыть окно загрузки"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            if (!isExternalOsFileDrag(e.dataTransfer)) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragging(false);
            if (!isExternalOsFileDrag(e.dataTransfer)) return;
            void extractDroppedFiles(e.dataTransfer).then((files) => addFiles(files));
          }}
          onClick={() => inputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed p-5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer transition-colors"
          style={{
            backgroundColor: dragging ? 'var(--surface-hover)' : 'var(--surface-2)',
            borderColor: dragging ? 'var(--accent)' : 'var(--border-strong)',
          }}
        >
          <UploadCloud className="w-6 h-6" style={{ color: 'var(--muted)' }} />
          <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            Перетащи фото или архивы сюда
          </div>
          <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
            JPG, PNG, WEBP, AVIF · архивы .zip, .7z, .rar, .tar, .tgz (до 50 ГБ)
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif,.zip,.7z,.rar,.tar,.tgz,.tar.gz,.gz"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {/* Selected Lightweight Previews */}
        {queue.length > 0 && (
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto pr-0.5">
            {queue.map((item) => (
              <div
                key={item.id}
                className="relative aspect-square rounded-xl overflow-hidden border group"
                style={{
                  backgroundColor: item.isArchive ? 'var(--accent-soft)' : 'var(--surface-2)',
                  borderColor: item.isArchive ? 'var(--accent-border)' : 'var(--border)',
                }}
              >
                {item.isArchive ? (
                  <div className="w-full h-full flex flex-col items-center justify-center p-1.5 text-center gap-1">
                    <FileArchive className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <div
                      className="text-[9px] font-medium leading-tight line-clamp-2 break-all"
                      style={{ color: 'var(--text)' }}
                    >
                      {item.file.name}
                    </div>
                    <div className="text-[9px] font-mono" style={{ color: 'var(--muted)' }}>
                      {formatFileSize(item.file.size)}
                    </div>
                  </div>
                ) : item.thumbUrl ? (
                  <img
                    src={item.thumbUrl}
                    alt=""
                    decoding="async"
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center p-1.5 text-[10px] text-center truncate"
                    style={{ color: 'var(--muted)' }}
                  >
                    {item.file.name.slice(0, 12)}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => removeById(item.id)}
                  aria-label="Убрать из очереди"
                  className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Metadata fields */}
        <div className="space-y-3">
          {queue.length === 1 && !queue[0].isArchive && (
            <label className="block space-y-1">
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Название
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Название фото"
                className="w-full px-3 py-2 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
          )}

          {/* Album selector + inline create */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Альбом
              </span>
              <button
                type="button"
                onClick={() => setCreatingAlbum((v) => !v)}
                className="inline-flex items-center gap-1 text-xs cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingAlbum ? 'Скрыть' : 'Новый альбом'}</span>
              </button>
            </div>

            {creatingAlbum ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={newAlbumName}
                  onChange={(e) => setNewAlbumName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleQuickCreateAlbum();
                    }
                  }}
                  placeholder="Название альбома"
                  className="flex-1 px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
                <button
                  type="button"
                  onClick={() => setNewAlbumPrivate((v) => !v)}
                  title="Приватный альбом"
                  aria-pressed={newAlbumPrivate}
                  className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer"
                  style={
                    newAlbumPrivate
                      ? {
                          backgroundColor: 'var(--private-bg)',
                          borderColor: 'var(--private-border)',
                          color: 'var(--private-text)',
                        }
                      : {
                          backgroundColor: 'var(--surface-2)',
                          borderColor: 'var(--border)',
                          color: 'var(--muted)',
                        }
                  }
                >
                  <Lock className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!newAlbumName.trim() || savingAlbum}
                  onClick={() => void handleQuickCreateAlbum()}
                  className="px-3 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-45 shrink-0"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  Создать
                </button>
              </div>
            ) : (
              <select
                value={albumId}
                onChange={(e) => setAlbumId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              >
                <option value="">Без альбома</option>
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {a.isPrivate ? ' (приватный)' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Place input + Map picker toggle */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Место съёмки
              </span>
              <div className="flex items-center gap-2">
                {coords && (
                  <button
                    type="button"
                    onClick={() => setCoords(null)}
                    className="text-[11px] font-mono cursor-pointer opacity-75 hover:opacity-100"
                    style={{ color: 'var(--muted)' }}
                  >
                    {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)} ×
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMapOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{mapOpen ? 'Скрыть карту' : 'Выбрать на карте'}</span>
                </button>
              </div>
            </div>

            <input
              type="text"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder="Город или локация"
              className="w-full px-3 py-2 rounded-xl border text-xs"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
            />

            {mapOpen && (
              <MapPicker
                lat={coords?.lat ?? null}
                lng={coords?.lng ?? null}
                theme={theme}
                onChange={(next) => setCoords(next)}
              />
            )}
          </div>
        </div>

        {/* Privacy & Like Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setIsPrivate((v) => !v)}
            className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors"
            style={
              isPrivate
                ? {
                    backgroundColor: 'var(--private-bg)',
                    borderColor: 'var(--private-border)',
                    color: 'var(--private-text)',
                  }
                : {
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            <span className="flex items-center gap-2 font-medium">
              <Lock className="w-3.5 h-3.5" />
              <span>Приватные</span>
            </span>
            <span>{isPrivate ? 'Да' : 'Нет'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFavorite((v) => !v)}
            className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--surface-2)',
              borderColor: isFavorite ? 'rgba(244, 63, 94, 0.45)' : 'var(--border)',
              color: isFavorite ? '#f43f5e' : 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2 font-medium">
              <Heart className="w-3.5 h-3.5" fill={isFavorite ? 'currentColor' : 'none'} />
              <span>Лайк</span>
            </span>
            <span>{isFavorite ? 'Да' : 'Нет'}</span>
          </button>
        </div>

        {/* Upload Concurrency (threads) */}
        <div
          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border"
          style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>
              Потоки загрузки
            </div>
            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
              Одновременно для фото и чанков архивов
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {CONCURRENCY_OPTIONS.map((n) => {
              const active = concurrency === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setConcurrency(n);
                    try {
                      window.localStorage.setItem(CONCURRENCY_STORAGE_KEY, String(n));
                    } catch {
                      // ignore
                    }
                  }}
                  className="w-7 h-7 rounded-lg text-xs font-mono font-medium border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--surface)',
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={resetAndClose}
            className="px-4 py-2 rounded-xl text-xs cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={queue.length === 0}
            className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-45"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            Загрузить ({queue.length})
          </button>
        </div>
      </form>
    </div>
  );
}
