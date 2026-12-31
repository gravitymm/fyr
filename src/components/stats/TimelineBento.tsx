import { useEffect, useMemo, useState } from 'react';
import type { StatsPeriodSlice, StatsTimelinePoint } from '../../../shared/types';
import { Icon, type IconName } from '../m3/Icon';
import { Shape } from '../m3/shapes';
import { fmtNum, pctShare } from './format';

type ChartMode = 'traffic' | 'content';

interface TimelineBentoProps {
  slice: StatsPeriodSlice;
}

function getDefaultActiveIndex(timeline: StatsTimelinePoint[], mode: ChartMode): number {
  if (timeline.length === 0) return -1;
  const currentIdx = timeline.findIndex((pt) => pt.isCurrent);
  if (currentIdx >= 0) return currentIdx;
  let bestIdx = timeline.length - 1;
  let bestVal = -1;
  for (let i = 0; i < timeline.length; i += 1) {
    const pt = timeline[i];
    const val = mode === 'traffic' ? pt.views + pt.downloads : pt.photos + pt.likes;
    if (val > bestVal) {
      bestVal = val;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function TimelineBento({ slice }: TimelineBentoProps) {
  const [mode, setMode] = useState<ChartMode>('traffic');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Reset manual bar hover/selection when period changes
  useEffect(() => {
    setSelectedIdx(null);
  }, [slice.period]);

  const timeline = slice.timeline;
  const defaultIdx = useMemo(() => getDefaultActiveIndex(timeline, mode), [timeline, mode]);
  const activeIdx = selectedIdx !== null && selectedIdx < timeline.length ? selectedIdx : defaultIdx;
  const activePoint = activeIdx >= 0 ? timeline[activeIdx] : null;

  const maxVal = useMemo(() => {
    let max = 1;
    for (const pt of timeline) {
      const total = mode === 'traffic' ? pt.views + pt.downloads : pt.photos + pt.likes;
      if (total > max) max = total;
    }
    return max;
  }, [timeline, mode]);

  const totalViewsByKind =
    slice.viewsByKind.photos +
    slice.viewsByKind.albums +
    slice.viewsByKind.characters +
    slice.viewsByKind.shares;

  const viewSegments: Array<{
    key: string;
    label: string;
    icon: IconName;
    value: number;
    color: string;
  }> = [
    { key: 'photos', label: 'Фотографии', icon: 'image', value: slice.viewsByKind.photos, color: 'var(--md-primary)' },
    { key: 'albums', label: 'Альбомы', icon: 'folder', value: slice.viewsByKind.albums, color: 'var(--md-tertiary)' },
    {
      key: 'characters',
      label: 'Персонажи',
      icon: 'person',
      value: slice.viewsByKind.characters,
      color: 'color-mix(in srgb, var(--md-primary) 58%, var(--md-secondary-container))',
    },
    {
      key: 'shares',
      label: 'Ссылки',
      icon: 'link',
      value: slice.viewsByKind.shares,
      color: 'var(--md-outline)',
    },
  ];

  const totalDownloads = slice.downloadsByKind.originals + slice.downloadsByKind.allZips;
  const showEveryLabel = timeline.length <= 7;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
      {/* Left: Interactive Timeline */}
      <section
        className="rounded-[28px] p-5 md:p-6 flex flex-col gap-4"
        style={{ background: 'var(--md-surface-container)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-brand text-[19px] md:text-[21px]">Динамика за период</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
              {slice.period === 'day'
                ? 'Сегодня выделено на фоне последних 7 дней · наведите или нажмите на столбец'
                : 'Наведите или нажмите на любой столбец для подробностей'}
            </p>
          </div>

          <div
            className="inline-flex p-1 rounded-full gap-1 shrink-0"
            style={{ background: 'var(--md-surface-container-highest)' }}
            role="group"
            aria-label="Метрики графика"
          >
            <button
              type="button"
              onClick={() => setMode('traffic')}
              aria-pressed={mode === 'traffic'}
              className="h-8 px-3.5 rounded-full text-xs font-medium cursor-pointer"
              style={
                mode === 'traffic'
                  ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                  : { color: 'var(--text-2)' }
              }
            >
              Трафик
            </button>
            <button
              type="button"
              onClick={() => setMode('content')}
              aria-pressed={mode === 'content'}
              className="h-8 px-3.5 rounded-full text-xs font-medium cursor-pointer"
              style={
                mode === 'content'
                  ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                  : { color: 'var(--text-2)' }
              }
            >
              Контент
            </button>
          </div>
        </div>

        {/* Live Readout Strip */}
        {activePoint && (
          <div
            data-testid="timeline-readout"
            className="rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
            style={{ background: 'var(--md-surface-container-high)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-brand text-sm">
                {activePoint.sublabel ? `${activePoint.label}, ${activePoint.sublabel}` : activePoint.label}
              </span>
              {activePoint.isCurrent && (
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                  style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
                >
                  Сегодня
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: mode === 'traffic' ? 'var(--md-primary)' : 'var(--md-outline)' }}
                />
                <span style={{ color: 'var(--text-2)' }}>Просм.:</span>
                <strong className="font-semibold">{fmtNum(activePoint.views)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: mode === 'traffic' ? 'var(--md-tertiary)' : 'var(--md-outline)' }}
                />
                <span style={{ color: 'var(--text-2)' }}>Скач.:</span>
                <strong className="font-semibold">{fmtNum(activePoint.downloads)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: mode === 'content' ? 'var(--md-tertiary)' : 'var(--md-outline)' }}
                />
                <span style={{ color: 'var(--text-2)' }}>Лайки:</span>
                <strong className="font-semibold">{fmtNum(activePoint.likes)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: mode === 'content' ? 'var(--md-primary)' : 'var(--md-outline)' }}
                />
                <span style={{ color: 'var(--text-2)' }}>Кадры:</span>
                <strong className="font-semibold">{fmtNum(activePoint.photos)}</strong>
              </span>
            </div>
          </div>
        )}

        {/* Interactive Bars */}
        {timeline.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-sm" style={{ color: 'var(--text-2)' }}>
            Нет данных за выбранный период
          </div>
        ) : (
          <div className="space-y-2 mt-auto">
            <div
              className="h-44 flex items-end gap-1 sm:gap-1.5 pt-2"
              onMouseLeave={() => setSelectedIdx(null)}
            >
              {timeline.map((pt, idx) => {
                const primaryVal = mode === 'traffic' ? pt.views : pt.photos;
                const secondaryVal = mode === 'traffic' ? pt.downloads : pt.likes;
                const total = primaryVal + secondaryVal;
                const heightPct = total > 0 ? Math.max(10, Math.round((total / maxVal) * 100)) : 4;
                const secondaryPct = total > 0 ? Math.round((secondaryVal / total) * 100) : 0;
                const isActive = idx === activeIdx;
                const isCurrent = Boolean(pt.isCurrent);

                return (
                  <button
                    key={pt.key}
                    type="button"
                    data-testid={`timeline-bar-${idx}`}
                    aria-label={`${pt.label}${pt.sublabel ? ` ${pt.sublabel}` : ''}: ${pt.views} просмотров, ${pt.downloads} скачиваний, ${pt.likes} лайков, ${pt.photos} кадров`}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onFocus={() => setSelectedIdx(idx)}
                    onClick={() => setSelectedIdx(idx)}
                    className="flex-1 min-w-0 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
                  >
                    <div
                      className="w-full rounded-t-lg overflow-hidden flex flex-col justify-end transition-all duration-200"
                      style={{
                        height: `${heightPct}%`,
                        background:
                          total > 0
                            ? 'var(--md-primary)'
                            : 'var(--md-surface-container-highest)',
                        opacity: isActive || isCurrent ? 1 : total > 0 ? 0.68 : 0.45,
                        transform: isActive ? 'scaleY(1.03)' : 'scaleY(1)',
                        transformOrigin: 'bottom',
                        boxShadow: isCurrent
                          ? '0 0 0 2px var(--md-primary)'
                          : isActive
                            ? '0 0 0 2px color-mix(in srgb, var(--md-primary) 55%, transparent)'
                            : 'none',
                      }}
                    >
                      {secondaryPct > 0 && (
                        <div
                          style={{
                            height: `${secondaryPct}%`,
                            minHeight: secondaryVal > 0 ? 3 : 0,
                            background: 'var(--md-tertiary)',
                          }}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* X-axis labels */}
            {showEveryLabel ? (
              <div className="flex items-start gap-1 sm:gap-1.5 text-[11px] tabular-nums">
                {timeline.map((pt, idx) => {
                  const isActive = idx === activeIdx;
                  const isCurrent = Boolean(pt.isCurrent);
                  return (
                    <div
                      key={pt.key}
                      className="flex-1 min-w-0 text-center truncate"
                      style={{
                        color: isActive || isCurrent ? 'var(--md-primary)' : 'var(--text-2)',
                        fontWeight: isActive || isCurrent ? 600 : 400,
                      }}
                    >
                      {pt.label}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex justify-between text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
                <span>{timeline[0]?.label}</span>
                <span>{timeline[Math.floor(timeline.length / 2)]?.label}</span>
                <span>{timeline[timeline.length - 1]?.label}</span>
              </div>
            )}

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs" style={{ color: 'var(--text-2)' }}>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--md-primary)' }} />
                {mode === 'traffic' ? 'Просмотры' : 'Новые кадры'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--md-tertiary)' }} />
                {mode === 'traffic' ? 'Скачивания' : 'Лайки'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Right: Attention Structure */}
      <section
        className="rounded-[28px] p-5 md:p-6 flex flex-col gap-4"
        style={{ background: 'var(--md-surface-container)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-brand text-[19px] md:text-[21px]">Куда смотрят гости</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
              Структура просмотров и скачиваний
            </p>
          </div>
          <span
            className="text-xs font-medium px-2.5 py-1 rounded-full tabular-nums shrink-0"
            style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
          >
            {fmtNum(totalViewsByKind)} просм.
          </span>
        </div>

        {totalViewsByKind === 0 && totalDownloads === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-6 gap-3">
            <Shape
              shape="cookie9"
              className="w-14 h-14"
              style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
            >
              <span className="w-full h-full flex items-center justify-center">
                <Icon name="eye" size={24} />
              </span>
            </Shape>
            <div className="space-y-1 max-w-[240px]">
              <div className="text-sm font-medium">За этот период пока тихо</div>
              <div className="text-xs" style={{ color: 'var(--text-2)' }}>
                Переключите период на «Месяц» или «Всё время», чтобы увидеть общую картину
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-between gap-4">
            {/* Multi-segment bar */}
            <div className="space-y-3">
              <div
                className="h-3.5 rounded-full overflow-hidden flex gap-0.5 p-0.5"
                style={{ background: 'var(--md-surface-container-highest)' }}
                aria-label="Доли просмотров по разделам"
              >
                {totalViewsByKind > 0 ? (
                  viewSegments
                    .filter((s) => s.value > 0)
                    .map((seg) => (
                      <div
                        key={seg.key}
                        title={`${seg.label}: ${fmtNum(seg.value)} (${pctShare(seg.value, totalViewsByKind)}%)`}
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, (seg.value / totalViewsByKind) * 100)}%`,
                          background: seg.color,
                        }}
                      />
                    ))
                ) : (
                  <div className="w-full h-full rounded-full opacity-35" style={{ background: 'var(--md-outline)' }} />
                )}
              </div>

              <div className="space-y-2">
                {viewSegments.map((seg) => {
                  const share = pctShare(seg.value, totalViewsByKind);
                  return (
                    <div
                      key={seg.key}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-2xl"
                      style={{ background: 'var(--md-surface-container-high)' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: seg.color }}
                        />
                        <Icon name={seg.icon} size={17} className="shrink-0 opacity-80" />
                        <span className="text-sm font-medium truncate">{seg.label}</span>
                      </div>
                      <div className="flex items-center gap-2 tabular-nums shrink-0">
                        <span className="text-sm font-semibold">{fmtNum(seg.value)}</span>
                        <span
                          className="text-[11px] px-2 py-0.5 rounded-full min-w-[38px] text-center"
                          style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
                        >
                          {share}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Download split */}
            <div
              className="rounded-2xl p-3.5 space-y-2"
              style={{ background: 'var(--md-surface-container-high)' }}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium inline-flex items-center gap-1.5">
                  <Icon name="download" size={15} />
                  <span>Скачивания</span>
                </span>
                <span className="tabular-nums" style={{ color: 'var(--text-2)' }}>
                  Всего {fmtNum(totalDownloads)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div
                  className="rounded-xl px-3 py-2"
                  style={{ background: 'var(--md-surface-container)' }}
                >
                  <div style={{ color: 'var(--text-2)' }}>Оригиналы</div>
                  <div className="font-brand text-base mt-0.5">
                    {fmtNum(slice.downloadsByKind.originals)}
                  </div>
                </div>
                <div
                  className="rounded-xl px-3 py-2"
                  style={{ background: 'var(--md-surface-container)' }}
                >
                  <div style={{ color: 'var(--text-2)' }}>ZIP-архивы</div>
                  <div className="font-brand text-base mt-0.5">
                    {fmtNum(slice.downloadsByKind.allZips)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
