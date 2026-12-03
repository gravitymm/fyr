import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileArchive,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';

export type UploadItemStatus =
  | 'queued'
  | 'uploading'
  | 'extracting'
  | 'processing'
  | 'done'
  | 'skipped'
  | 'error';

export interface UploadItemState {
  id: string;
  name: string;
  subtitle?: string;
  kind: 'photo' | 'archive' | 'archive-photo';
  parentArchiveName?: string;
  sizeBytes: number;
  loadedBytes: number;
  pct: number;
  bytesPerSec?: number;
  status: UploadItemStatus;
  stageLabel?: string;
  error?: string;
}

export interface UploadJobState {
  active: boolean;
  total: number;
  done: number;
  skipped: number;
  failed: number;
  currentFile: string;
  finished: boolean;
  startedAt: number;
  totalBytes: number;
  loadedBytes: number;
  bytesPerSec: number;
  items: UploadItemState[];
}

interface UploadProgressWidgetProps {
  job: UploadJobState | null;
  onDismiss: () => void;
}

type FilterTab = 'all' | 'active' | 'done' | 'skipped' | 'error';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 КБ';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '';
  if (bytesPerSec >= 1024 * 1024) return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} МБ/с`;
  return `${Math.max(1, Math.round(bytesPerSec / 1024))} КБ/с`;
}

function formatEta(remainingBytes: number, bytesPerSec: number): string {
  if (!Number.isFinite(remainingBytes) || remainingBytes <= 0 || bytesPerSec <= 0) return '';
  const sec = Math.ceil(remainingBytes / bytesPerSec);
  if (sec < 60) return `~${sec} с`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return remSec > 0 ? `~${min} мин ${remSec} с` : `~${min} мин`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return `~${hr} ч ${remMin} мин`;
}

function itemStatusText(item: UploadItemState): string {
  if (item.stageLabel) return item.stageLabel;
  switch (item.status) {
    case 'queued':
      return 'В очереди';
    case 'uploading':
      return item.pct > 0 ? `Отправка ${item.pct}%` : 'Отправка...';
    case 'extracting':
      return 'Распаковка...';
    case 'processing':
      return 'Обработка...';
    case 'done':
      return 'Готово';
    case 'skipped':
      return 'Дубликат';
    case 'error':
      return 'Ошибка';
  }
}

function sortPriority(item: UploadItemState): number {
  if (item.kind === 'archive' && item.status !== 'done' && item.status !== 'skipped' && item.status !== 'error') {
    return 0;
  }
  if (item.status === 'uploading' || item.status === 'extracting' || item.status === 'processing') return 1;
  if (item.status === 'error') return 2;
  if (item.kind === 'archive') return 3;
  if (item.status === 'queued') return 4;
  if (item.status === 'skipped') return 5;
  return 6;
}

export function UploadProgressWidget({ job, onDismiss }: UploadProgressWidgetProps) {
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [visibleLimit, setVisibleLimit] = useState(120);

  const stats = useMemo(() => {
    const items = job?.items || [];
    let activeCount = 0;
    let doneCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    for (const it of items) {
      if (it.status === 'done') doneCount += 1;
      else if (it.status === 'skipped') skippedCount += 1;
      else if (it.status === 'error') errorCount += 1;
      else activeCount += 1;
    }
    return { total: items.length, activeCount, doneCount, skippedCount, errorCount };
  }, [job?.items]);

  const filteredItems = useMemo(() => {
    const items = job?.items || [];
    let list = items;
    if (filter === 'active') {
      list = items.filter((it) => it.status !== 'done' && it.status !== 'skipped' && it.status !== 'error');
    } else if (filter === 'done') {
      list = items.filter((it) => it.status === 'done');
    } else if (filter === 'skipped') {
      list = items.filter((it) => it.status === 'skipped');
    } else if (filter === 'error') {
      list = items.filter((it) => it.status === 'error');
    }

    if (items.length > 15 && filter === 'all') {
      return [...list].sort((a, b) => sortPriority(a) - sortPriority(b));
    }
    return list;
  }, [job?.items, filter]);

  if (!job) return null;

  const processed = job.done + job.skipped + job.failed;
  // Blend byte upload progress when uploading a big archive before its photo count is known
  const photoPct = job.total > 0 ? Math.round((processed / job.total) * 100) : 0;
  const bytePct = job.totalBytes > 0 ? Math.round((job.loadedBytes / job.totalBytes) * 100) : 0;
  const isTransferringArchivesOnly =
    !job.finished &&
    job.items.some((i) => i.kind === 'archive' && i.status === 'uploading') &&
    processed === 0;
  const pct = job.finished ? 100 : isTransferringArchivesOnly ? Math.min(99, bytePct) : photoPct;

  const remainingBytes = Math.max(0, job.totalBytes - job.loadedBytes);
  const speedStr = !job.finished && job.bytesPerSec > 0 ? formatSpeed(job.bytesPerSec) : '';
  const etaStr = !job.finished && remainingBytes > 0 && job.bytesPerSec > 0 ? formatEta(remainingBytes, job.bytesPerSec) : '';

  const visibleItems = filteredItems.slice(0, visibleLimit);
  const hasMore = filteredItems.length > visibleLimit;

  return (
    <div
      className={`fixed bottom-16 md:bottom-5 right-4 z-[75] rounded-2xl border shadow-2xl animate-fade-in overflow-hidden transition-all duration-200 ${
        expanded ? 'w-[430px] max-w-[calc(100vw-2rem)]' : 'w-80 max-w-[calc(100vw-2rem)]'
      }`}
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: job.failed > 0 && job.finished ? 'var(--private-border)' : 'var(--border-strong)',
        color: 'var(--text)',
      }}
      role="status"
      aria-live="polite"
    >
      {/* Header */}
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {job.finished ? (
              job.failed > 0 ? (
                <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--private-text)' }} />
              ) : (
                <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
              )
            ) : (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" style={{ color: 'var(--accent)' }} />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {job.finished
                  ? [
                      `Загружено: ${job.done}`,
                      job.skipped > 0 ? `дубликатов: ${job.skipped}` : '',
                      job.failed > 0 ? `ошибок: ${job.failed}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : `Загрузка · ${processed} из ${job.total}`}
              </div>
              <div className="text-[11px] truncate flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
                {job.totalBytes > 0 && (
                  <span className="font-mono tabular-nums">
                    {job.finished
                      ? formatBytes(job.totalBytes)
                      : `${formatBytes(Math.min(job.loadedBytes, job.totalBytes))} / ${formatBytes(job.totalBytes)}`}
                  </span>
                )}
                {speedStr && <span className="font-mono tabular-nums">· {speedStr}</span>}
                {etaStr && <span className="font-mono tabular-nums">· {etaStr}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="text-xs font-mono font-semibold tabular-nums mr-1" style={{ color: 'var(--text)' }}>
              {pct}%
            </span>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Свернуть список' : 'Развернуть список'}
              title={expanded ? 'Свернуть' : 'Подробнее по файлам'}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-opacity opacity-75 hover:opacity-100 cursor-pointer"
              style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text)' }}
            >
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
            {job.finished && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Закрыть"
                title="Закрыть"
                className="w-7 h-7 rounded-lg flex items-center justify-center transition-opacity opacity-75 hover:opacity-100 cursor-pointer"
                style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text)' }}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Overall progress bar */}
        <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-2)' }}>
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{
              width: `${pct}%`,
              backgroundColor: job.failed > 0 && job.finished ? 'var(--private-border)' : 'var(--accent)',
            }}
          />
        </div>

        {!expanded && !job.finished && job.currentFile && (
          <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
            {job.currentFile}
          </div>
        )}
      </div>

      {/* Expanded Immich-style per-file panel */}
      {expanded && (
        <div className="border-t" style={{ borderColor: 'var(--border)' }}>
          {/* Status filter pills */}
          {stats.total > 1 && (
            <div
              className="px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
            >
              {(
                [
                  { id: 'all' as const, label: 'Все', count: stats.total },
                  { id: 'active' as const, label: 'В работе', count: stats.activeCount },
                  { id: 'done' as const, label: 'Готово', count: stats.doneCount },
                  ...(stats.skippedCount > 0
                    ? [{ id: 'skipped' as const, label: 'Дубликаты', count: stats.skippedCount }]
                    : []),
                  { id: 'error' as const, label: 'Ошибки', count: stats.errorCount },
                ]
              ).map((tab) => {
                const isSelected = filter === tab.id;
                const isErr = tab.id === 'error' && tab.count > 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilter(tab.id);
                      setVisibleLimit(120);
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent)' : 'var(--surface)',
                      color: isSelected
                        ? 'var(--accent-fg)'
                        : isErr
                          ? 'var(--private-text)'
                          : 'var(--muted)',
                      border: `1px solid ${
                        isSelected ? 'var(--accent)' : isErr ? 'var(--private-border)' : 'var(--border)'
                      }`,
                    }}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Per-file scrollable list */}
          <div className="max-h-[380px] overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
            {visibleItems.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs" style={{ color: 'var(--muted)' }}>
                Нет файлов в этой категории
              </div>
            ) : (
              visibleItems.map((item) => {
                const isArchive = item.kind === 'archive';
                const isActive =
                  item.status === 'uploading' || item.status === 'extracting' || item.status === 'processing';
                const isDone = item.status === 'done';
                const isSkipped = item.status === 'skipped';
                const isError = item.status === 'error';

                return (
                  <div
                    key={item.id}
                    className={`px-3.5 py-2.5 space-y-1.5 ${
                      item.kind === 'archive-photo' ? 'pl-6' : ''
                    }`}
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: isArchive
                        ? 'var(--surface-2)'
                        : isError
                          ? 'rgba(239, 68, 68, 0.06)'
                          : 'transparent',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2 min-w-0">
                        <div className="mt-0.5 shrink-0">
                          {isDone ? (
                            <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                          ) : isSkipped ? (
                            <Copy className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                          ) : isError ? (
                            <AlertCircle className="w-3.5 h-3.5" style={{ color: 'var(--private-text)' }} />
                          ) : isActive ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
                          ) : (
                            <Clock className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isArchive ? (
                              <FileArchive className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            ) : (
                              <ImageIcon className="w-3 h-3 shrink-0 opacity-60" style={{ color: 'var(--muted)' }} />
                            )}
                            <span
                              className={`text-xs truncate ${isArchive ? 'font-semibold' : 'font-medium'}`}
                              title={item.subtitle ? `${item.subtitle} — ${item.name}` : item.name}
                            >
                              {item.name}
                            </span>
                          </div>

                          <div
                            className="text-[11px] flex items-center flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5"
                            style={{ color: 'var(--muted)' }}
                          >
                            {item.sizeBytes > 0 && (
                              <span className="font-mono tabular-nums">
                                {item.status === 'uploading' && item.loadedBytes > 0
                                  ? `${formatBytes(Math.min(item.loadedBytes, item.sizeBytes))} / ${formatBytes(item.sizeBytes)}`
                                  : formatBytes(item.sizeBytes)}
                              </span>
                            )}
                            {item.status === 'uploading' && item.bytesPerSec && item.bytesPerSec > 0 ? (
                              <span className="font-mono tabular-nums">· {formatSpeed(item.bytesPerSec)}</span>
                            ) : null}
                            {item.subtitle && <span className="truncate max-w-[200px]">· {item.subtitle}</span>}
                          </div>
                        </div>
                      </div>

                      <span
                        className="text-[11px] font-medium shrink-0 whitespace-nowrap"
                        style={{
                          color: isError
                            ? 'var(--private-text)'
                            : isDone || isActive
                              ? 'var(--accent)'
                              : 'var(--muted)',
                        }}
                      >
                        {itemStatusText(item)}
                      </span>
                    </div>

                    {/* Per-item progress bar while active */}
                    {isActive && (
                      <div
                        className="h-1 rounded-full overflow-hidden"
                        style={{ backgroundColor: isArchive ? 'var(--surface)' : 'var(--surface-2)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${
                              item.status === 'extracting'
                                ? 100
                                : Math.max(item.pct > 0 ? item.pct : 12, 8)
                            }%`,
                            backgroundColor: 'var(--accent)',
                            opacity: item.status === 'extracting' || item.status === 'processing' ? 0.7 : 1,
                          }}
                        />
                      </div>
                    )}

                    {/* Error or duplicate detail */}
                    {isError && item.error && (
                      <div className="text-[11px] leading-snug break-words" style={{ color: 'var(--private-text)' }}>
                        {item.error}
                      </div>
                    )}
                    {isSkipped && item.error && (
                      <div className="text-[11px] leading-snug break-words" style={{ color: 'var(--muted)' }}>
                        {item.error}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {hasMore && (
              <div className="p-2.5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 120)}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg border cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  Показать ещё ({filteredItems.length - visibleLimit})
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
