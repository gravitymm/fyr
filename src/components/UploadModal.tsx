import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MapPicker } from './MapPicker';
import { plural } from './albums/shared';
import { useEscape } from './events/lib';
import { Icon } from './m3/Icon';
import { reducedMotion, reveal } from './m3/motion';
import { Shape } from './m3/shapes';
import { formatBytes, resultLine, shareUpload, transferLine, uploadErrorText, uploadProgress, useSharedUpload } from './owner/UploadJobStore';
import {
  buildTinyPreview,
  DashedFrame,
  footerMain,
  footerText,
  UploadDialog,
  UploadField,
  UploadIcon,
  UploadSwitch,
  UploadThumb,
  WavyProgress,
} from './owner/UploadParts';
import type { UploadItemState } from './UploadProgressWidget';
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

const filled = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
const tonal = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };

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
  const albumsRef = useRef<HTMLDivElement>(null);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [albumId, setAlbumId] = useState(defaultAlbumId || '');
  const [place, setPlace] = useState('');
  const [title, setTitle] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState(0);

  // Inline album creation
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumPrivate, setNewAlbumPrivate] = useState(false);
  const [savingAlbum, setSavingAlbum] = useState(false);

  // Map location picker
  const [mapOpen, setMapOpen] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [concurrency, setConcurrency] = useState<number>(() => readSavedConcurrency());

  // Загрузка, начатая из этого окна: её снимки показываем со знаками состояния
  const { job, dismiss } = useSharedUpload();
  const [runFrom, setRunFrom] = useState<number | null>(null);
  const ownJob = runFrom !== null && job && job.startedAt >= runFrom ? job : null;
  const running = Boolean(ownJob?.active);
  const finished = Boolean(ownJob?.finished);
  // Файлы, брошенные прямо на страницу, грузятся без окна
  const otherJob = !ownJob && job?.active ? job : null;
  const locked = running || finished;

  const previewRunId = useRef(0);
  const queueRef = useRef<QueuedFile[]>([]);
  queueRef.current = queue;

  useEffect(() => {
    shareUpload({ dialogOpen: open });
  }, [open]);

  useEffect(() => {
    if (!open || running) return;
    // Окно закрыли во время загрузки, а она уже закончилась: начинаем с чистого листа
    if (runFrom !== null) resetState();
    setAlbumId(defaultAlbumId || '');
  }, [open, defaultAlbumId]);

  useEffect(() => {
    return () => {
      previewRunId.current += 1;
      for (const item of queueRef.current) {
        if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
      }
    };
  }, []);

  useEscape(open, () => (creatingAlbum ? setCreatingAlbum(false) : closeDialog()));

  // Альбом, из которого открыли окно, стоит первым
  const orderedAlbums = useMemo(
    () => [...albums].sort((a, b) => Number(b.id === defaultAlbumId) - Number(a.id === defaultAlbumId)),
    [albums, defaultAlbumId]
  );

  useEffect(() => {
    if (!open) return;
    albumsRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' });
  }, [open, albumId, orderedAlbums, creatingAlbum]);

  // Приложение раскладывает файлы так: сначала снимки, потом архивы, в исходном порядке
  const itemByFile = useMemo(() => {
    const result = new Map<string, UploadItemState>();
    if (!ownJob) return result;
    const photos = ownJob.items.filter((it) => it.kind === 'photo');
    const archives = ownJob.items.filter((it) => it.kind === 'archive');
    let p = 0;
    let a = 0;
    for (const q of queue) {
      const item = q.isArchive ? archives[a++] : photos[p++];
      if (item) result.set(q.id, item);
    }
    return result;
  }, [ownJob, queue]);

  if (!open) return null;

  function clearPreviewUrls(list: QueuedFile[]) {
    previewRunId.current += 1;
    for (const q of list) {
      if (q.thumbUrl) URL.revokeObjectURL(q.thumbUrl);
    }
  }

  function addFiles(fileList: FileList | File[] | null) {
    if (!fileList || running) return;
    const all = Array.from(fileList);
    const accepted: QueuedFile[] = [];
    for (const file of all) {
      const archive = isArchiveFile(file);
      if (!archive && !isUploadableImageFile(file)) continue;
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        isArchive: archive,
        thumbUrl: null,
      });
    }
    setRejected(all.length - accepted.length);
    if (accepted.length === 0) return;

    if (finished) {
      // Прошлая партия уже на сайте, новые файлы начинают следующую
      clearPreviewUrls(queueRef.current);
      setRunFrom(null);
      setTitle('');
      if (ownJob?.failed === 0) dismiss();
      setQueue(accepted);
    } else {
      setQueue((prev) => [...prev, ...accepted]);
    }

    const runToken = previewRunId.current;
    void (async () => {
      for (const entry of accepted) {
        if (entry.isArchive) continue;
        if (previewRunId.current !== runToken) return;
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        if (previewRunId.current !== runToken) return;
        const preview = await buildTinyPreview(entry.file);
        if (previewRunId.current !== runToken) {
          if (preview) URL.revokeObjectURL(preview.url);
          return;
        }
        if (preview) {
          setQueue((prev) => prev.map((q) => (q.id === entry.id ? { ...q, thumbUrl: preview.url } : q)));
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
    setRunFrom(null);
    setRejected(0);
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

  function closeDialog() {
    // Загрузка идёт дальше в плавающей карточке, а окно помнит снимки, если его откроют снова
    if (!running) {
      if (finished && ownJob?.failed === 0) dismiss();
      resetState();
    }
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
    if (queue.length === 0 || locked || otherJob) return;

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

    setCreatingAlbum(false);
    setMapOpen(false);
    setRunFrom(Date.now());
    onStartUpload(payload);
  }

  const hasArchives = queue.some((q) => q.isArchive);
  const countLabel = hasArchives
    ? `${queue.length} ${plural(queue.length, 'файл', 'файла', 'файлов')}`
    : `${queue.length} фото`;
  const shownJob = ownJob ?? otherJob;
  const progress = shownJob ? uploadProgress(shownJob) : null;
  const errors = ownJob?.items.filter((it) => it.status === 'error') ?? [];
  const albumTile = 'upl-album group shrink-0 snap-start w-[172px] h-24 md:w-auto md:h-28 cursor-pointer text-left';

  return (
    <UploadDialog
      label="Загрузка фотографий"
      widthClass="md:max-w-[936px]"
      onClose={closeDialog}
      onSubmit={handleSubmit}
      onDropFiles={{
        over: (e) => {
          if (!isExternalOsFileDrag(e.dataTransfer)) return;
          e.preventDefault();
          if (!running) setDragging(true);
        },
        leave: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        },
        drop: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          if (!isExternalOsFileDrag(e.dataTransfer)) return;
          void extractDroppedFiles(e.dataTransfer).then((files) => addFiles(files));
        },
      }}
      footer={
        locked ? (
          <button type="button" onClick={closeDialog} className={footerMain} style={filled}>
            <Icon name="check" size={20} />
            Готово
          </button>
        ) : (
          <>
            <button type="button" onClick={closeDialog} className={footerText} style={{ color: 'var(--md-primary)' }}>
              Отмена
            </button>
            <button type="submit" disabled={queue.length === 0 || Boolean(otherJob)} className={footerMain} style={filled}>
              <Icon name="upload" size={20} />
              {queue.length > 0 ? `Загрузить ${countLabel}` : 'Загрузить'}
            </button>
          </>
        )
      }
    >
      <div className="flex items-center justify-between gap-3 mb-3 md:mb-5">
        <h2 className="font-brand text-[24px] md:text-[26px]">Загрузка фото</h2>
        <button
          type="button"
          onClick={closeDialog}
          aria-label="Закрыть окно загрузки"
          className="upl-hit relative w-10 h-10 -my-2 -mr-2 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          style={{ color: 'var(--text-2)' }}
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 md:gap-6 items-start">
        <div className="min-w-0 space-y-4">
          {/* Dropzone */}
          <button
            type="button"
            disabled={running}
            data-over={dragging}
            onClick={() => inputRef.current?.click()}
            className="upl-drop group w-full h-[108px] md:h-[280px] px-6 flex md:flex-col items-center md:justify-center gap-5 md:gap-0 text-left md:text-center cursor-pointer disabled:cursor-default disabled:opacity-60"
          >
            <DashedFrame />
            <span className="fx-pop shrink-0" ref={reveal}>
              <Shape
                shape="sunny"
                hover="verySunny"
                idle="sway"
                className="w-[60px] h-[60px] md:w-[88px] md:h-[88px]"
                style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
              >
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="upload" size={28} className="md:!w-10 md:!h-10" />
                </span>
              </Shape>
            </span>
            <span className="min-w-0 md:mt-5">
              <span className="md:hidden block text-base font-medium">Добавь фото или архив</span>
              <span className="hidden md:block text-[22px] leading-7">
                {dragging ? 'Отпускай, забираю' : 'Перетащи фото или архивы сюда'}
              </span>
              <span className="block mt-1 text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                <span className="md:hidden">Картинки или архив до 50 ГБ</span>
                <span className="hidden md:inline" title="Архивы: .zip, .7z, .rar, .tar, .tgz, .gz">
                  JPG, PNG, WEBP, AVIF или архив до 50 ГБ
                </span>
              </span>
            </span>
            <span
              className="hidden md:inline-flex mt-4 h-10 px-4 items-center rounded-full text-sm font-medium transition-[border-radius] duration-300 group-hover:rounded-xl"
              style={tonal}
            >
              Выбрать файлы
            </span>
          </button>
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

          {rejected > 0 && (
            <p className="upl-open text-sm" role="status" style={{ color: 'var(--danger)' }}>
              Не подошли по формату: {rejected}
            </p>
          )}

          {/* Снимки и ход загрузки: на телефоне одной карточкой, на компьютере отдельно */}
          {(queue.length > 0 || shownJob) && (
            <div className="upl-open flex flex-col-reverse md:flex-col gap-3 md:gap-4 p-4 md:p-0 rounded-[20px] md:rounded-none bg-[var(--upl-inset)] md:bg-transparent">
              {queue.length > 0 && (
                <div className="grid grid-cols-6 md:grid-cols-3 gap-1.5 md:gap-2 max-h-[232px] md:max-h-[268px] overflow-y-auto no-scrollbar">
                  {queue.map((item, i) => {
                    const state = itemByFile.get(item.id);
                    return (
                      <UploadThumb
                        key={item.id}
                        index={i}
                        name={item.file.name}
                        url={item.thumbUrl}
                        archiveSize={item.isArchive ? item.file.size : undefined}
                        status={state?.status}
                        error={state?.status === 'error' ? uploadErrorText(state.error) : undefined}
                        onRemove={locked ? undefined : () => removeById(item.id)}
                        className="h-[72px] md:h-[84px]"
                      />
                    );
                  })}
                </div>
              )}

              <div className="md:p-4 md:rounded-[20px] md:bg-[var(--upl-inset)]" role="status">
                <div className="flex items-baseline justify-between gap-3 text-base font-medium">
                  <span>{running || otherJob ? 'Загружаем' : finished ? 'Загрузили' : 'Выбрано'}</span>
                  <span className="tabular-nums whitespace-nowrap" style={{ color: 'var(--text-2)' }}>
                    {shownJob && progress ? `${progress.processed} из ${shownJob.total}` : countLabel}
                  </span>
                </div>
                {shownJob && progress ? (
                  <>
                    <div className="mt-2.5">
                      <WavyProgress
                        value={progress.pct}
                        running={shownJob.active}
                        tone={shownJob.finished && shownJob.failed > 0 ? 'var(--danger)' : undefined}
                        label="Ход загрузки"
                      />
                    </div>
                    <p className="mt-2 text-sm tabular-nums" style={{ color: 'var(--text-2)' }}>
                      {shownJob.finished ? resultLine(shownJob) : transferLine(shownJob)}
                    </p>
                    {otherJob && (
                      <p className="mt-1 text-sm" style={{ color: 'var(--text-2)' }}>
                        Новые файлы можно отправить, когда эта загрузка закончится
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm tabular-nums" style={{ color: 'var(--text-2)' }}>
                    {formatBytes(queue.reduce((sum, q) => sum + q.file.size, 0))}
                  </p>
                )}
              </div>
            </div>
          )}

          {errors.length > 0 && (
            <ul
              className="upl-open max-h-36 overflow-y-auto no-scrollbar rounded-[20px] px-4 py-3 space-y-2 text-sm"
              style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              {errors.map((it) => (
                <li key={it.id} className="break-words">
                  <span className="font-medium">{it.name}</span>
                  <span className="block">{uploadErrorText(it.error)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <fieldset
          disabled={locked}
          className="min-w-0 space-y-4 transition-opacity duration-300 disabled:opacity-60"
        >
          {/* Album selector + inline create */}
          <div>
            <div className="flex items-center justify-between gap-3 mb-3 md:mb-4 md:mt-1">
              <h3 className="font-brand text-[17px]">В какой альбом</h3>
              <button
                type="button"
                onClick={() => setCreatingAlbum((v) => !v)}
                aria-expanded={creatingAlbum}
                className="upl-btn upl-hit relative h-10 px-4 inline-flex items-center gap-2 text-sm font-medium cursor-pointer whitespace-nowrap hover:bg-[var(--accent-soft)]"
                style={{ color: 'var(--md-primary)' }}
              >
                <Icon name={creatingAlbum ? 'close' : 'add'} size={20} />
                {creatingAlbum ? 'Скрыть' : 'Новый альбом'}
              </button>
            </div>

            {creatingAlbum && (
              <div className="upl-open flex items-center gap-2 mb-3">
                <div className="flex-1 min-w-0">
                  <UploadField label="Название альбома">
                    {(id) => (
                      <input
                        id={id}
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
                        placeholder="Например: Ночной город"
                        className="upl-input"
                      />
                    )}
                  </UploadField>
                </div>
                <button
                  type="button"
                  onClick={() => setNewAlbumPrivate((v) => !v)}
                  title="Приватный альбом"
                  aria-label="Приватный альбом"
                  aria-pressed={newAlbumPrivate}
                  className="w-11 h-11 shrink-0 flex items-center justify-center cursor-pointer"
                  style={{
                    borderRadius: newAlbumPrivate ? 14 : 22,
                    ...(newAlbumPrivate ? filled : tonal),
                  }}
                >
                  <Icon name="lock" size={20} />
                </button>
                <button
                  type="button"
                  disabled={!newAlbumName.trim() || savingAlbum}
                  onClick={() => void handleQuickCreateAlbum()}
                  className="upl-btn h-11 px-4 shrink-0 text-sm font-medium cursor-pointer disabled:opacity-45 disabled:cursor-default"
                  style={filled}
                >
                  Создать
                </button>
              </div>
            )}

            <div
              ref={albumsRef}
              role="group"
              aria-label="Альбом"
              className="flex md:grid md:grid-cols-2 gap-2 -mx-4 px-4 scroll-px-4 md:mx-0 md:px-0 md:scroll-px-0 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto md:max-h-[232px] snap-x md:snap-none no-scrollbar md:rounded-[20px]"
            >
              <button
                type="button"
                aria-pressed={!albumId}
                onClick={() => setAlbumId('')}
                className={albumTile}
                style={{ '--i': 0, order: 1, color: 'var(--text-2)' } as CSSProperties}
              >
                <span className="absolute inset-0 bottom-8 flex items-center justify-center">
                  <UploadIcon name="folderOff" size={32} />
                </span>
                <AlbumLabel active={!albumId}>Без альбома</AlbumLabel>
                {!albumId && <AlbumCheck />}
              </button>
              {orderedAlbums.map((album, i) => {
                const active = albumId === album.id;
                return (
                  <button
                    key={album.id}
                    type="button"
                    aria-pressed={active}
                    title={album.name}
                    onClick={() => setAlbumId(active ? '' : album.id)}
                    className={albumTile}
                    style={{ '--i': Math.min(i, 8), order: album.id === defaultAlbumId ? 0 : 1 } as CSSProperties}
                  >
                    {album.coverUrl ? (
                      <img src={album.coverUrl} alt="" loading="lazy" className="fx-zoom w-full h-full object-cover" />
                    ) : (
                      <span className="w-full h-full flex items-center justify-center" style={{ color: 'var(--muted)' }}>
                        <Icon name="folder" size={32} />
                      </span>
                    )}
                    <AlbumLabel active={active}>
                      {album.isPrivate && <Icon name="lock" size={16} />}
                      <span className="truncate">{album.name}</span>
                      {album.isPrivate && <span className="sr-only">(приватный)</span>}
                    </AlbumLabel>
                    {active && <AlbumCheck />}
                  </button>
                );
              })}
            </div>
          </div>

          {queue.length === 1 && !queue[0].isArchive && (
            <div className="upl-open">
              <UploadField label="Название">
                {(id) => (
                  <input
                    id={id}
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Название фото"
                    className="upl-input"
                  />
                )}
              </UploadField>
            </div>
          )}

          {/* Place input + Map picker toggle */}
          <div className="space-y-2">
            <UploadField
              label="Место съёмки"
              icon={<Icon name="pin" />}
              trailing={
                <button
                  type="button"
                  onClick={() => setMapOpen((v) => !v)}
                  aria-expanded={mapOpen}
                  aria-label={mapOpen ? 'Скрыть карту' : 'Выбрать на карте'}
                  title={mapOpen ? 'Скрыть карту' : 'Выбрать на карте'}
                  className="upl-btn absolute right-1.5 top-1.5 w-11 h-11 flex items-center justify-center cursor-pointer hover:bg-[var(--accent-soft)]"
                  style={{ color: 'var(--md-primary)' }}
                >
                  {mapOpen ? <Icon name="up" /> : <UploadIcon name="map" />}
                </button>
              }
            >
              {(id) => (
                <input
                  id={id}
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Город или локация"
                  className="upl-input !pr-14"
                />
              )}
            </UploadField>

            {coords && (
              <button
                type="button"
                onClick={() => setCoords(null)}
                aria-label="Убрать точку на карте"
                className="fx-chip upl-hit upl-open relative h-8 pl-3 pr-2 inline-flex items-center gap-1.5 border text-sm font-medium tabular-nums cursor-pointer"
                style={{ borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }}
              >
                {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}
                <Icon name="close" size={16} />
              </button>
            )}

            {mapOpen && (
              <div className="upl-open">
                <MapPicker
                  lat={coords?.lat ?? null}
                  lng={coords?.lng ?? null}
                  theme={theme}
                  onChange={(next) => setCoords(next)}
                />
              </div>
            )}
          </div>

          {/* Privacy & Like Toggles */}
          <div className="hidden md:block space-y-1">
            <UploadSwitch
              title="Приватные"
              checked={isPrivate}
              onChange={setIsPrivate}
              disabled={locked}
              className="h-14 rounded-t-[20px] rounded-b-[4px]"
            />
            <UploadSwitch
              title="Поставить лайк"
              checked={isFavorite}
              onChange={setIsFavorite}
              disabled={locked}
              className="h-14 rounded-b-[20px] rounded-t-[4px]"
            />
          </div>
          <div className="md:hidden flex flex-wrap gap-2">
            {(
              [
                ['Приватные', isPrivate, setIsPrivate],
                ['Поставить лайк', isFavorite, setIsFavorite],
              ] as const
            ).map(([label, on, set]) => (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                data-on={on}
                onClick={() => set(!on)}
                className="fx-chip upl-hit relative h-8 px-4 inline-flex items-center border text-sm font-medium cursor-pointer"
                style={on ? { ...tonal, borderColor: 'transparent' } : { borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }}
              >
                <span className="fx-chip-check">
                  <Icon name="check" size={18} />
                </span>
                {label}
              </button>
            ))}
          </div>

          {/* Upload Concurrency (threads) */}
          <div
            className="flex items-center justify-between gap-4 pt-1"
            title="Сколько фото и частей архива отправлять одновременно"
          >
            <span className="text-base font-medium" id="upl-threads">
              Потоки
            </span>
            <div className="flex gap-0.5 flex-1 max-w-[300px]" role="group" aria-labelledby="upl-threads">
              {CONCURRENCY_OPTIONS.map((n) => {
                const active = concurrency === n;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setConcurrency(n);
                      try {
                        window.localStorage.setItem(CONCURRENCY_STORAGE_KEY, String(n));
                      } catch {
                        // ignore
                      }
                    }}
                    className="fx-seg upl-hit relative basis-0 h-10 text-sm font-medium tabular-nums cursor-pointer"
                    style={
                      active
                        ? { background: 'var(--md-on-secondary-container)', color: 'var(--md-secondary-container)' }
                        : tonal
                    }
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        </fieldset>
      </div>
    </UploadDialog>
  );
}

function AlbumLabel({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <span
      className="absolute left-2 bottom-2 max-w-[calc(100%-16px)] h-8 px-3 rounded-xl flex items-center gap-1.5 text-sm font-medium"
      style={{
        background: 'var(--md-surface)',
        color: 'var(--md-on-surface)',
        translate: active ? '7px -6px' : undefined,
        maxWidth: active ? 'calc(100% - 30px)' : undefined,
        transition: 'translate 420ms var(--spring)',
      }}
    >
      {children}
    </span>
  );
}

function AlbumCheck() {
  return (
    <span className="upl-badge absolute top-3 right-3">
      <Shape
        shape="cookie7"
        hover="sunny"
        className="w-8 h-8"
        style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
      >
        <span className="w-full h-full flex items-center justify-center">
          <Icon name="check" size={20} />
        </span>
      </Shape>
    </span>
  );
}
