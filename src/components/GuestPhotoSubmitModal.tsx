import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Shield, Trash2, UploadCloud, X } from 'lucide-react';
import { api } from '../api';
import type { EventItem } from '../../shared/types';

interface GuestPhotoSubmitModalProps {
  open: boolean;
  events: EventItem[];
  isOwner: boolean;
  defaultEventId?: string;
  initialFiles?: File[];
  onConsumeInitialFiles?: () => void;
  onClose: () => void;
  onSubmitted: (count: number, wasAutoApproved: boolean) => Promise<void>;
}

interface QueuedFile {
  id: string;
  file: File;
  thumbUrl: string | null;
}

const MAX_GUEST_FILES = 50;

async function buildTinyPreview(file: File): Promise<string | null> {
  try {
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(file, { resizeWidth: 200, resizeQuality: 'low' });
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
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
      return blob ? URL.createObjectURL(blob) : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export function GuestPhotoSubmitModal({
  open,
  events,
  isOwner,
  defaultEventId,
  initialFiles,
  onConsumeInitialFiles,
  onClose,
  onSubmitted,
}: GuestPhotoSubmitModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [photographer, setPhotographer] = useState('');
  const [photographerLink, setPhotographerLink] = useState('');
  const [eventId, setEventId] = useState('');
  const [caption, setCaption] = useState('');
  const [stripGeo, setStripGeo] = useState(true); // Checked by default!
  const [dragging, setDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const previewRunId = useRef(0);
  const queueRef = useRef<QueuedFile[]>([]);
  queueRef.current = queue;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  useEffect(() => {
    return () => {
      previewRunId.current += 1;
      for (const item of queueRef.current) {
        if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (open && defaultEventId && !eventId) {
      setEventId(defaultEventId);
    }
  }, [open, defaultEventId]);

  useEffect(() => {
    if (open && initialFiles && initialFiles.length > 0) {
      addFiles(initialFiles);
      onConsumeInitialFiles?.();
    }
  }, [open, initialFiles]);

  if (!open) return null;

  function addFiles(fileList: FileList | File[] | null) {
    if (!fileList) return;
    const accepted: QueuedFile[] = [];
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('image/')) continue;
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        thumbUrl: null,
      });
    }
    if (accepted.length === 0) return;

    const remaining = isOwner ? accepted.length : Math.max(0, MAX_GUEST_FILES - queue.length);
    const sliced = accepted.slice(0, remaining);
    if (!isOwner && accepted.length > remaining) {
      setError(`Можно отправить максимум ${MAX_GUEST_FILES} фото за раз`);
    } else {
      setError(null);
    }
    if (sliced.length === 0) return;

    setQueue((prev) => [...prev, ...sliced]);

    const runToken = previewRunId.current;
    void (async () => {
      for (const entry of sliced) {
        if (previewRunId.current !== runToken) return;
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        if (previewRunId.current !== runToken) return;
        const url = await buildTinyPreview(entry.file);
        if (previewRunId.current !== runToken) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          setQueue((prev) => prev.map((q) => (q.id === entry.id ? { ...q, thumbUrl: url } : q)));
        }
      }
    })();
  }

  function removeById(id: string) {
    if (submitting) return;
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.thumbUrl) URL.revokeObjectURL(target.thumbUrl);
      return prev.filter((q) => q.id !== id);
    });
  }

  function resetAndClose() {
    if (submitting) return;
    previewRunId.current += 1;
    for (const q of queueRef.current) {
      if (q.thumbUrl) URL.revokeObjectURL(q.thumbUrl);
    }
    setQueue([]);
    setPhotographer('');
    setPhotographerLink('');
    setEventId('');
    setCaption('');
    setStripGeo(true);
    setDoneCount(0);
    setError(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (queue.length === 0 || submitting) return;

    setSubmitting(true);
    setError(null);
    setDoneCount(0);

    const batchId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const snapshot = [...queue];
    let nextIdx = 0;
    let succeeded = 0;
    let firstError: string | null = null;
    const concurrency = Math.min(2, snapshot.length);

    async function worker() {
      while (nextIdx < snapshot.length) {
        const entry = snapshot[nextIdx++];
        try {
          const fd = new FormData();
          fd.append('file', entry.file);
          fd.append('batchId', batchId);
          fd.append('photographer', photographer.trim());
          fd.append('photographerLink', photographerLink.trim());
          if (eventId) fd.append('eventId', eventId);
          fd.append('caption', caption.trim());
          fd.append('stripGeo', String(stripGeo));

          await api.uploadWithMePhoto(fd);
          succeeded += 1;
          setDoneCount((c) => c + 1);
        } catch (err) {
          if (!firstError) firstError = err instanceof Error ? err.message : 'Ошибка загрузки';
        }
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    if (succeeded > 0 && !isOwner) {
      await api.notifyWithMeBatch(batchId).catch(() => undefined);
    }

    setSubmitting(false);

    if (succeeded > 0) {
      await onSubmitted(succeeded, isOwner);
    }

    if (firstError && succeeded === 0) {
      setError(firstError);
    } else {
      previewRunId.current += 1;
      for (const q of queueRef.current) {
        if (q.thumbUrl) URL.revokeObjectURL(q.thumbUrl);
      }
      setQueue([]);
      setPhotographer('');
      setPhotographerLink('');
      setEventId('');
      setCaption('');
      setStripGeo(true);
      setDoneCount(0);
      onClose();
    }
  }

  const pct = queue.length > 0 ? Math.round((doneCount / queue.length) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Добавить фото со мной"
      onClick={resetAndClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in w-full max-w-lg rounded-t-3xl sm:rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto pb-safe"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
              Добавить фото со мной
            </h2>
            {isOwner && (
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                сразу без проверки
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={resetAndClose}
            aria-label="Закрыть"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer disabled:opacity-30 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!submitting) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!submitting) addFiles(e.dataTransfer.files);
          }}
          onClick={() => !submitting && inputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed p-5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer transition-colors"
          style={{
            backgroundColor: dragging ? 'var(--surface-hover)' : 'var(--surface-2)',
            borderColor: dragging ? 'var(--accent)' : 'var(--border-strong)',
          }}
        >
          <UploadCloud className="w-6 h-6" style={{ color: 'var(--muted)' }} />
          <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            Перетащи фото или нажми для выбора
          </div>
          {!isOwner && (
            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
              До {MAX_GUEST_FILES} фото
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {/* Previews */}
        {queue.length > 0 && (
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
            {queue.map((item) => (
              <div
                key={item.id}
                className="relative aspect-square rounded-lg overflow-hidden border group"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                {item.thumbUrl ? (
                  <img src={item.thumbUrl} alt="" decoding="async" className="w-full h-full object-cover block" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-1 text-[9px] truncate" style={{ color: 'var(--muted)' }}>
                    {item.file.name.slice(0, 10)}
                  </div>
                )}
                {!submitting && (
                  <button
                    type="button"
                    onClick={() => removeById(item.id)}
                    aria-label="Убрать"
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Fields */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Кто снимал</span>
              <input
                type="text"
                disabled={submitting}
                value={photographer}
                onChange={(e) => setPhotographer(e.target.value)}
                placeholder="Имя или @ник"
                className="w-full px-3 py-2 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ссылка на автора</span>
              <input
                type="text"
                disabled={submitting}
                value={photographerLink}
                onChange={(e) => setPhotographerLink(e.target.value)}
                placeholder="t.me/... или сайт"
                className="w-full px-3 py-2 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ивент</span>
            <select
              disabled={submitting}
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
            >
              <option value="">Без ивента</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.startDate.slice(0, 4)})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Подпись</span>
            <textarea
              rows={2}
              disabled={submitting}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Комментарий к фото"
              className="w-full px-3 py-2 rounded-xl border text-xs resize-none"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
            />
          </label>

          {/* Strip Geodata checkbox — ON by default */}
          <button
            type="button"
            disabled={submitting}
            onClick={() => setStripGeo((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--surface-2)',
              borderColor: stripGeo ? 'var(--border-strong)' : 'var(--border)',
              color: 'var(--text)',
            }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Shield className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
              <span>Удалить геоданные</span>
            </span>
            <span
              className="w-5 h-5 rounded-md border flex items-center justify-center"
              style={
                stripGeo
                  ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                  : { borderColor: 'var(--border-strong)' }
              }
            >
              {stripGeo && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
            </span>
          </button>
        </div>

        {submitting && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Загрузка...</span>
              </span>
              <span className="font-mono tabular-nums">
                {doneCount} / {queue.length} ({pct}%)
              </span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-2)' }}>
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            className="px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--private-bg)',
              borderColor: 'var(--private-border)',
              color: 'var(--private-text)',
            }}
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={resetAndClose}
            className="px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={queue.length === 0 || submitting}
            className="px-4 py-2 rounded-full text-xs font-medium cursor-pointer disabled:opacity-45"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {submitting
              ? `${doneCount}/${queue.length}`
              : isOwner
                ? `Опубликовать (${queue.length})`
                : `Отправить (${queue.length})`}
          </button>
        </div>
      </form>
    </div>
  );
}
