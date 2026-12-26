import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { CustomSelect } from './CustomSelect';
import { Icon } from './m3/Icon';
import { reveal } from './m3/motion';
import { Shape } from './m3/shapes';
import { uploadErrorText } from './owner/UploadJobStore';
import {
  buildTinyPreview,
  DashedFrame,
  footerMain,
  footerText,
  UploadDialog,
  UploadField,
  UploadSwitch,
  UploadThumb,
  WavyProgress,
} from './owner/UploadParts';
import type { UploadItemStatus } from './UploadProgressWidget';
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
  ratio: number;
}

const MAX_GUEST_FILES = 50;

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
  const [states, setStates] = useState<Record<string, UploadItemStatus>>({});
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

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
    if (!open || avatarUrl) return;
    let cancelled = false;
    api
      .getAbout()
      .then((about) => !cancelled && setAvatarUrl(about.avatarUrl))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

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
        ratio: 1,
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
        const preview = await buildTinyPreview(entry.file);
        if (previewRunId.current !== runToken) {
          if (preview) URL.revokeObjectURL(preview.url);
          return;
        }
        if (preview) {
          setQueue((prev) =>
            prev.map((q) => (q.id === entry.id ? { ...q, thumbUrl: preview.url, ratio: preview.ratio } : q))
          );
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
    setStates({});
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (queue.length === 0 || submitting) return;

    setSubmitting(true);
    setError(null);
    setDoneCount(0);
    setStates(Object.fromEntries(queue.map((q) => [q.id, 'queued'])));

    const batchId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const snapshot = [...queue];
    let nextIdx = 0;
    let succeeded = 0;
    let firstError: string | null = null;
    const sentIds = new Set<string>();
    const mark = (id: string, status: UploadItemStatus) => setStates((prev) => ({ ...prev, [id]: status }));
    const concurrency = Math.min(2, snapshot.length);

    async function worker() {
      while (nextIdx < snapshot.length) {
        const entry = snapshot[nextIdx++];
        mark(entry.id, 'uploading');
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
          sentIds.add(entry.id);
          mark(entry.id, 'done');
          setDoneCount((c) => c + 1);
        } catch (err) {
          mark(entry.id, 'error');
          if (!firstError) firstError = uploadErrorText(err instanceof Error ? err.message : 'Ошибка загрузки');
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

    if (firstError) {
      // Отправленные убираем, а неудачные оставляем: их можно послать ещё раз той же кнопкой
      const left = snapshot.length - succeeded;
      for (const q of snapshot) {
        if (sentIds.has(q.id) && q.thumbUrl) URL.revokeObjectURL(q.thumbUrl);
      }
      setQueue((prev) => prev.filter((q) => !sentIds.has(q.id)));
      setDoneCount(0);
      setError(succeeded > 0 ? `Отправлено ${succeeded}, не получилось ${left}. ${firstError}` : firstError);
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
      setStates({});
      onClose();
    }
  }

  const pct = queue.length > 0 ? Math.round((doneCount / queue.length) * 100) : 0;

  const avatar = (size: string, icon: number) => (
    <span className="fx-pop block shrink-0" ref={reveal}>
      <Shape
        shape="cookie12"
        hover="heart"
        idle="sway"
        className={size}
        style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="Фыр" />
        ) : (
          <span className="w-full h-full flex items-center justify-center">
            <Icon name="camera" size={icon} />
          </span>
        )}
      </Shape>
    </span>
  );
  const lead = isOwner
    ? 'Добавь снимок. Он сразу появится на сайте, без проверки'
    : 'Пришли свой снимок. Он появится на сайте после проверки';
  const full = !isOwner && queue.length >= MAX_GUEST_FILES;

  return (
    <UploadDialog
      label="Прислать фото"
      widthClass="md:max-w-[880px]"
      onClose={resetAndClose}
      onSubmit={handleSubmit}
      onDropFiles={{
        over: (e) => {
          e.preventDefault();
          if (!submitting) setDragging(true);
        },
        leave: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        },
        drop: (e) => {
          e.preventDefault();
          setDragging(false);
          if (!submitting) addFiles(e.dataTransfer.files);
        },
      }}
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={resetAndClose}
            className={footerText}
            style={{ color: 'var(--md-primary)' }}
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={queue.length === 0 || submitting}
            className={footerMain}
            style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
          >
            <Icon name="upload" size={20} />
            {submitting
              ? `Отправляем ${doneCount} из ${queue.length}`
              : `${isOwner ? 'Опубликовать' : 'Отправить'}${queue.length > 0 ? ` ${queue.length} фото` : ''}`}
          </button>
        </>
      }
    >
      <div className="md:grid md:grid-cols-[320px_minmax(0,1fr)] md:gap-6">
        <div
          className="group flex md:flex-col items-center md:items-stretch gap-6 md:justify-between rounded-[28px] p-6 md:min-h-[477px]"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <span className="md:hidden">{avatar('w-24 h-24', 40)}</span>
          <span className="hidden md:flex justify-center pt-5">{avatar('w-[222px] h-[222px]', 88)}</span>
          <span className="min-w-0">
            <span className="block font-brand text-[18px] md:text-[23px]">Сфоткали Фыра?</span>
            <span className="block mt-1 md:mt-2 text-sm md:text-base font-medium">{lead}</span>
          </span>
        </div>

        <div className="mt-4 md:mt-0 min-w-0 space-y-4">
          <div className="hidden md:flex items-center justify-between gap-3 h-8">
            <h2 className="font-brand text-[26px]">Прислать фото</h2>
            <button
              type="button"
              disabled={submitting}
              onClick={resetAndClose}
              aria-label="Закрыть"
              className="upl-hit relative w-10 h-10 -mr-2 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)] disabled:opacity-30"
              style={{ color: 'var(--text-2)' }}
            >
              <Icon name="close" />
            </button>
          </div>

          {/* Снимки ряда одной высоты, последняя плитка добавляет ещё */}
          <div className="flex flex-wrap gap-2 max-h-[264px] overflow-y-auto no-scrollbar rounded-[20px]">
            {queue.map((item, i) => (
              <UploadThumb
                key={item.id}
                index={i}
                name={item.file.name}
                url={item.thumbUrl}
                status={states[item.id]}
                onRemove={submitting ? undefined : () => removeById(item.id)}
                className="h-28 md:h-32 !rounded-[20px]"
                style={{ flex: `${item.ratio} 1 ${Math.round(Math.min(1.45, Math.max(0.8, item.ratio)) * 88)}px`, maxWidth: 220 }}
              />
            ))}
            {!full && !(submitting && queue.length > 0) && (
              <button
                type="button"
                disabled={submitting}
                data-over={dragging}
                onClick={() => inputRef.current?.click()}
                className="upl-drop group h-28 md:h-32 flex flex-col items-center justify-center gap-2.5 px-3 cursor-pointer text-center"
                style={{ flex: '1 1 104px' }}
              >
                <DashedFrame />
                <Shape shape="cookie9" hover="sunny" className="w-10 h-10" style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}>
                  <span className="w-full h-full flex items-center justify-center">
                    <Icon name="add" size={24} />
                  </span>
                </Shape>
                <span className="text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                  {queue.length === 0 && <span className="hidden md:inline">Перетащи снимки или нажми. </span>}
                  {isOwner ? 'Добавить фото' : `До ${MAX_GUEST_FILES} фото`}
                </span>
              </button>
            )}
          </div>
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

          {submitting && (
            <div className="upl-open rounded-[20px] p-4" style={{ background: 'var(--upl-inset)' }} role="status">
              <div className="flex items-baseline justify-between text-base font-medium mb-2.5">
                <span>Загружаем</span>
                <span className="tabular-nums" style={{ color: 'var(--text-2)' }}>
                  {doneCount} из {queue.length}
                </span>
              </div>
              <WavyProgress value={pct} running label="Ход отправки" />
            </div>
          )}

          {error && (
            <p
              className="upl-open rounded-[20px] px-4 py-3 text-sm break-words"
              role="alert"
              style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              {error}
            </p>
          )}

          <fieldset disabled={submitting} className="min-w-0 space-y-3 md:space-y-4 transition-opacity duration-300 disabled:opacity-60">
            <div className="grid md:grid-cols-2 gap-3">
              <UploadField label="Кто снимал">
                {(id) => (
                  <input id={id} type="text" value={photographer} onChange={(e) => setPhotographer(e.target.value)} placeholder="Имя или @ник" className="upl-input" />
                )}
              </UploadField>
              <UploadField label="Ссылка на автора">
                {(id) => (
                  <input id={id} type="text" value={photographerLink} onChange={(e) => setPhotographerLink(e.target.value)} placeholder="Можно пропустить" className="upl-input" />
                )}
              </UploadField>
            </div>

            <UploadField
              label="Ивент"
              icon={<Icon name="event" />}
              trailing={
                <span className="absolute right-4 top-4 pointer-events-none flex" style={{ color: 'var(--text-2)' }}>
                  <Icon name="dropDown" />
                </span>
              }
            >
              {() => (
                <CustomSelect
                  disabled={submitting}
                  value={eventId}
                  onChange={setEventId}
                  variant="field"
                  fullWidth
                  ariaLabel="Ивент"
                  className="!h-14 !pt-6 !pb-2 !pl-14 !pr-12 !border-0 !bg-transparent !rounded-2xl !text-base [&>span]:!font-normal [&>svg]:!hidden"
                  options={[
                    { value: '', label: 'Без ивента' },
                    ...events.map((ev) => ({
                      value: ev.id,
                      label: `${ev.title} (${ev.startDate.slice(0, 4)})`,
                    })),
                  ]}
                />
              )}
            </UploadField>

            <UploadField label="Подпись">
              {(id) => (
                <textarea id={id} rows={1} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Комментарий к фото" className="upl-input" />
              )}
            </UploadField>

            {/* Strip Geodata: ON by default */}
            <UploadSwitch
              title="Удалить геоданные"
              sub={stripGeo ? 'Место съёмки никто не увидит' : 'Место съёмки останется в файле'}
              checked={stripGeo}
              onChange={setStripGeo}
              disabled={submitting}
              className="h-[70px] rounded-[20px]"
            />
          </fieldset>
        </div>
      </div>
    </UploadDialog>
  );
}
