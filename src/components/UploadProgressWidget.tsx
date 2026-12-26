import { useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { Icon } from './m3/Icon';
import { Shape } from './m3/shapes';
import {
  formatBytes,
  formatSpeed,
  resultLine,
  shareUpload,
  transferLine,
  uploadErrorText,
  uploadProgress,
  useSharedUpload,
} from './owner/UploadJobStore';
import { UploadIcon, WavyProgress } from './owner/UploadParts';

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
  const { dialogOpen } = useSharedUpload();

  useLayoutEffect(() => {
    shareUpload({ job, dismiss: onDismiss });
  }, [job, onDismiss]);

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
    } else if (filter !== 'all') {
      list = items.filter((it) => it.status === filter);
    }

    if (items.length > 15 && filter === 'all') {
      return [...list].sort((a, b) => sortPriority(a) - sortPriority(b));
    }
    return list;
  }, [job?.items, filter]);

  // Пока открыто окно загрузки, ход виден в нём
  if (!job || dialogOpen) return null;

  const { processed, pct } = uploadProgress(job);
  const failed = job.finished && job.failed > 0;
  const visibleItems = filteredItems.slice(0, visibleLimit);
  const hasMore = filteredItems.length > visibleLimit;
  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'all', label: 'Все', count: stats.total },
    { id: 'active', label: 'В работе', count: stats.activeCount },
    { id: 'done', label: 'Готово', count: stats.doneCount },
    ...(stats.skippedCount > 0 ? [{ id: 'skipped' as const, label: 'Дубликаты', count: stats.skippedCount }] : []),
    { id: 'error', label: 'Ошибки', count: stats.errorCount },
  ];
  const iconButton =
    'w-11 h-11 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]';

  return (
    <div
      className="upl-widget fixed bottom-[88px] md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-[420px] z-[75] rounded-[28px] overflow-hidden shadow-2xl"
      style={{ background: 'var(--surface-2)', color: 'var(--text)' }}
      role="status"
      aria-live="polite"
    >
      {/* Header */}
      <div className="p-4">
        <div className="flex items-center gap-3">
          <span className={`shrink-0 ${job.finished ? '' : 'upl-spin'}`}>
            <Shape
              key={job.finished ? 'end' : 'run'}
              shape={job.finished ? 'cookie9' : 'sunny'}
              className="w-12 h-12 upl-badge"
              style={
                failed
                  ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                  : { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }
              }
            >
              <span className="w-full h-full flex items-center justify-center">
                {failed ? (
                  <UploadIcon name="priority" size={24} />
                ) : (
                  job.finished && <Icon name="check" size={24} />
                )}
              </span>
            </Shape>
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-brand text-[16px]">{job.finished ? 'Загрузили' : 'Загружаем'}</div>
            <div className="text-sm tabular-nums" style={{ color: 'var(--text-2)' }}>
              {job.finished ? resultLine(job) : `${processed} из ${job.total}, ${pct}%`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Свернуть список' : 'Развернуть список'}
            title={expanded ? 'Свернуть' : 'Подробнее по файлам'}
            className={iconButton}
          >
            <Icon name="up" className="fx-chevron" />
          </button>
          {job.finished && (
            <button type="button" onClick={onDismiss} aria-label="Закрыть" title="Закрыть" className={`${iconButton} -ml-2`}>
              <Icon name="close" />
            </button>
          )}
        </div>

        <div className="mt-3">
          <WavyProgress
            value={pct}
            running={!job.finished}
            tone={failed ? 'var(--danger)' : undefined}
            label="Ход загрузки"
          />
        </div>
        <div className="mt-1.5 text-sm tabular-nums truncate" style={{ color: 'var(--text-2)' }}>
          {transferLine(job)}
        </div>
        {!expanded && !job.finished && job.currentFile && (
          <div className="mt-0.5 text-sm truncate" style={{ color: 'var(--text-2)' }}>
            {job.currentFile}
          </div>
        )}
      </div>

      {/* Per-file panel */}
      {expanded && (
        <div className="upl-open">
          {stats.total > 1 && (
            <div className="px-4 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Какие файлы показать">
              {tabs.map((tab) => {
                const isSelected = filter === tab.id;
                const isErr = tab.id === 'error' && tab.count > 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={isSelected}
                    data-on={isSelected}
                    onClick={() => {
                      setFilter(tab.id);
                      setVisibleLimit(120);
                    }}
                    className="fx-chip upl-hit relative shrink-0 h-8 px-3 border text-sm font-medium whitespace-nowrap tabular-nums cursor-pointer"
                    style={
                      isSelected
                        ? {
                            background: 'var(--md-secondary-container)',
                            borderColor: 'transparent',
                            color: 'var(--md-on-secondary-container)',
                          }
                        : {
                            borderColor: isErr ? 'var(--private-border)' : 'var(--md-outline-variant)',
                            color: isErr ? 'var(--danger)' : 'var(--text-2)',
                          }
                    }
                  >
                    {tab.label} {tab.count}
                  </button>
                );
              })}
            </div>
          )}

          <div className="max-h-[min(380px,45dvh)] overflow-y-auto no-scrollbar px-4 pt-2 pb-4 space-y-0.5">
            {visibleItems.length === 0 ? (
              <div className="py-6 text-center text-sm" style={{ color: 'var(--text-2)' }}>
                Нет файлов в этой категории
              </div>
            ) : (
              visibleItems.map((item, i) => <UploadRow key={item.id} item={item} index={i} />)
            )}

            {hasMore && (
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 120)}
                className="upl-btn w-full h-11 mt-2 text-sm font-medium cursor-pointer"
                style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
              >
                Показать ещё ({filteredItems.length - visibleLimit})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function UploadRow({ item, index }: { item: UploadItemState; index: number }) {
  const isArchive = item.kind === 'archive';
  const isActive = item.status === 'uploading' || item.status === 'extracting' || item.status === 'processing';
  const isError = item.status === 'error';
  const isDone = item.status === 'done';
  const color = isError ? 'var(--danger)' : isDone || isActive ? 'var(--md-primary)' : 'var(--text-2)';
  const details = [
    item.sizeBytes > 0 &&
      (item.status === 'uploading' && item.loadedBytes > 0
        ? `${formatBytes(Math.min(item.loadedBytes, item.sizeBytes))} / ${formatBytes(item.sizeBytes)}`
        : formatBytes(item.sizeBytes)),
    item.status === 'uploading' && item.bytesPerSec ? formatSpeed(item.bytesPerSec) : '',
    item.subtitle,
  ].filter(Boolean);

  return (
    <div
      className={`upl-row rounded-[4px] first:rounded-t-[20px] last:rounded-b-[20px] px-3 py-2.5 ${
        item.kind === 'archive-photo' ? 'ml-4' : ''
      }`}
      style={{ '--i': Math.min(index, 10), background: isError ? 'var(--danger-soft)' : 'var(--surface)' } as CSSProperties}
    >
      <div className="flex items-center gap-3">
        <span className="shrink-0 w-6 h-6 flex items-center justify-center" style={{ color }}>
          {isActive ? (
            <span className="upl-spin">
              <Shape shape="burst" className="w-5 h-5" style={{ background: 'var(--md-primary)' }} />
            </span>
          ) : isArchive && !isError ? (
            <UploadIcon name="folderZip" size={22} />
          ) : isError ? (
            <UploadIcon name="priority" size={20} />
          ) : isDone ? (
            <Icon name="check" size={20} className="upl-badge" />
          ) : item.status === 'skipped' ? (
            <Icon name="copy" size={18} className="upl-badge" />
          ) : (
            <UploadIcon name="schedule" size={20} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium truncate" title={item.subtitle ? `${item.subtitle}, ${item.name}` : item.name}>
            {item.name}
          </div>
          {details.length > 0 && (
            <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-2)' }}>
              {details.join(' · ')}
            </div>
          )}
        </div>
        <span className="shrink-0 max-w-[45%] text-xs font-medium text-right tabular-nums" style={{ color }}>
          {itemStatusText(item)}
        </span>
      </div>

      {isActive && (
        <div className="mt-2 h-1 rounded-full overflow-hidden" style={{ background: 'var(--md-secondary-container)' }}>
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${item.status === 'extracting' ? 100 : Math.max(item.pct > 0 ? item.pct : 12, 8)}%`,
              background: 'var(--md-primary)',
              opacity: item.status === 'uploading' ? 1 : 0.7,
            }}
          />
        </div>
      )}
      {(isError || item.status === 'skipped') && item.error && (
        <div className="mt-1 pl-9 text-xs break-words" style={{ color }}>
          {uploadErrorText(item.error)}
        </div>
      )}
    </div>
  );
}
