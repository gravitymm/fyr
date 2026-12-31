import { useMemo, useState } from 'react';
import type { SiteStatsResponse, StatsPeriodSlice } from '../../../shared/types';
import { Icon } from '../m3/Icon';
import { cameraLabel, lensLabel } from '../search/gearNames';
import { fmtNum, formatMonthFull, formatMonthLabel, pctShare } from './format';

interface ArchivePortraitProps {
  stats: SiteStatsResponse;
  slice: StatsPeriodSlice;
  onNavigate: (path: string) => void;
}

export function ArchivePortrait({ stats, slice, onNavigate }: ArchivePortraitProps) {
  const { monthlyPhotos, exif } = stats;
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const maxMonthly = useMemo(() => Math.max(1, ...monthlyPhotos.map((m) => m.count)), [monthlyPhotos]);
  const totalMonthly = useMemo(() => monthlyPhotos.reduce((acc, m) => acc + m.count, 0), [monthlyPhotos]);

  const defaultMonthIdx = useMemo(() => {
    if (monthlyPhotos.length === 0) return -1;
    let bestIdx = monthlyPhotos.length - 1;
    let best = -1;
    monthlyPhotos.forEach((m, i) => {
      if (m.count > best) {
        best = m.count;
        bestIdx = i;
      }
    });
    return bestIdx;
  }, [monthlyPhotos]);

  const activeMonthIdx = hoveredMonthIdx ?? defaultMonthIdx;
  const activeMonth = activeMonthIdx >= 0 ? monthlyPhotos[activeMonthIdx] : null;

  const totalCameras = useMemo(() => exif.cameras.reduce((s, c) => s + c.count, 0), [exif.cameras]);
  const maxCamera = Math.max(1, ...exif.cameras.map((c) => c.count));
  const totalLenses = useMemo(() => exif.lenses.reduce((s, l) => s + l.count, 0), [exif.lenses]);
  const maxLens = Math.max(1, ...exif.lenses.map((l) => l.count));
  const totalFocal = useMemo(() => exif.focalLengths.reduce((s, f) => s + f.count, 0), [exif.focalLengths]);
  const maxFocal = Math.max(1, ...exif.focalLengths.map((f) => f.count));
  const totalIso = useMemo(() => exif.isoBuckets.reduce((s, b) => s + b.count, 0), [exif.isoBuckets]);
  const maxIso = Math.max(1, ...exif.isoBuckets.map((b) => b.count));

  const sharesList = slice.topShares.length > 0 ? slice.topShares : stats.topShares;
  const sharesFallback = slice.period !== 'all' && slice.topShares.length === 0 && stats.topShares.length > 0;

  return (
    <div className="space-y-4">
      {/* Съёмки по месяцам */}
      <section
        className="rounded-[28px] p-5 md:p-6 space-y-4"
        style={{ background: 'var(--md-surface-container)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-brand text-[19px] md:text-[21px]">Съёмки по месяцам</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
              По дате съёмки EXIF · последние {monthlyPhotos.length} мес.
            </p>
          </div>
          {activeMonth && (
            <div
              className="rounded-full px-3.5 py-1.5 text-xs font-medium inline-flex items-center gap-2 tabular-nums"
              style={{ background: 'var(--md-surface-container-high)' }}
            >
              <Icon name="calendar" size={15} />
              <span>{formatMonthFull(activeMonth.month)}</span>
              <span className="font-bold" style={{ color: 'var(--md-primary)' }}>
                {fmtNum(activeMonth.count)} фото
              </span>
              <span style={{ color: 'var(--text-2)' }}>({pctShare(activeMonth.count, totalMonthly)}%)</span>
            </div>
          )}
        </div>

        {monthlyPhotos.length === 0 ? (
          <div className="h-36 flex items-center justify-center text-sm" style={{ color: 'var(--text-2)' }}>
            Нет данных о датах съёмки
          </div>
        ) : (
          <div className="space-y-2">
            <div
              className="h-40 flex items-end gap-1.5 pt-2"
              onMouseLeave={() => setHoveredMonthIdx(null)}
            >
              {monthlyPhotos.map((m, idx) => {
                const pct = Math.max(8, Math.round((m.count / maxMonthly) * 100));
                const isActive = idx === activeMonthIdx;
                return (
                  <button
                    key={m.month}
                    type="button"
                    aria-label={`${formatMonthFull(m.month)}: ${m.count} фото`}
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onFocus={() => setHoveredMonthIdx(idx)}
                    onClick={() => setHoveredMonthIdx(idx)}
                    className="flex-1 min-w-0 h-full flex flex-col justify-end cursor-pointer focus:outline-none"
                  >
                    <div
                      className="w-full rounded-t-xl transition-all duration-200"
                      style={{
                        height: `${pct}%`,
                        background: isActive ? 'var(--md-primary)' : 'var(--md-secondary-container)',
                        transform: isActive ? 'scaleY(1.03)' : 'scaleY(1)',
                        transformOrigin: 'bottom',
                      }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
              <span>{formatMonthLabel(monthlyPhotos[0].month)}</span>
              {monthlyPhotos.length > 2 && (
                <span>{formatMonthLabel(monthlyPhotos[Math.floor(monthlyPhotos.length / 2)].month)}</span>
              )}
              <span>{formatMonthLabel(monthlyPhotos[monthlyPhotos.length - 1].month)}</span>
            </div>
          </div>
        )}
      </section>

      {/* EXIF Gear Analytics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-4"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-brand text-[19px] md:text-[21px]">Камеры и объективы</h2>
            <Icon name="camera" size={20} className="opacity-70" />
          </div>

          <div className="space-y-3">
            {exif.cameras.length === 0 && exif.lenses.length === 0 ? (
              <div className="text-sm py-4 text-center" style={{ color: 'var(--text-2)' }}>
                Нет EXIF-данных о камерах
              </div>
            ) : (
              <>
                {exif.cameras.slice(0, 5).map((c) => {
                  const share = pctShare(c.count, totalCameras);
                  return (
                    <div key={c.name} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="truncate font-medium" title={c.name}>
                          {cameraLabel(c.name)}
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums shrink-0">
                          <span style={{ color: 'var(--text-2)' }}>{fmtNum(c.count)}</span>
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                            style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
                          >
                            {share}%
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-2.5 rounded-full overflow-hidden"
                        style={{ background: 'var(--md-surface-container-highest)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, (c.count / maxCamera) * 100)}%`,
                            background: 'var(--md-primary)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}

                {exif.lenses.length > 0 && (
                  <div
                    className="pt-3 space-y-2.5 border-t"
                    style={{ borderColor: 'var(--md-outline-variant)' }}
                  >
                    <div className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
                      Объективы
                    </div>
                    {exif.lenses.slice(0, 6).map((l) => {
                      const share = pctShare(l.count, totalLenses);
                      return (
                        <div key={l.name} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="truncate" title={l.name}>
                              {lensLabel(l.name)}
                            </span>
                            <span className="inline-flex items-center gap-1.5 tabular-nums shrink-0">
                              <span style={{ color: 'var(--text-2)' }}>{fmtNum(l.count)}</span>
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                                style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
                              >
                                {share}%
                              </span>
                            </span>
                          </div>
                          <div
                            className="h-2 rounded-full overflow-hidden"
                            style={{ background: 'var(--md-surface-container-highest)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.max(4, (l.count / maxLens) * 100)}%`,
                                background: 'var(--md-tertiary)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <section
          className="rounded-[28px] p-5 md:p-6 space-y-4"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-brand text-[19px] md:text-[21px]">Фокусные и ISO</h2>
            <Icon name="barChart" size={20} className="opacity-70" />
          </div>

          <div className="space-y-3">
            {exif.focalLengths.length === 0 && exif.isoBuckets.length === 0 ? (
              <div className="text-sm py-4 text-center" style={{ color: 'var(--text-2)' }}>
                Нет EXIF-данных о фокусных и ISO
              </div>
            ) : (
              <>
                {exif.focalLengths.slice(0, 6).map((f) => {
                  const share = pctShare(f.count, totalFocal);
                  return (
                    <div key={f.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium">{f.label}</span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums shrink-0">
                          <span style={{ color: 'var(--text-2)' }}>{fmtNum(f.count)}</span>
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                            style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
                          >
                            {share}%
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-2.5 rounded-full overflow-hidden"
                        style={{ background: 'var(--md-surface-container-highest)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, (f.count / maxFocal) * 100)}%`,
                            background: 'var(--md-primary)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}

                {exif.isoBuckets.length > 0 && (
                  <div
                    className="pt-3 space-y-2.5 border-t"
                    style={{ borderColor: 'var(--md-outline-variant)' }}
                  >
                    <div className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
                      Чувствительность ISO
                    </div>
                    {exif.isoBuckets.map((b) => {
                      const share = pctShare(b.count, totalIso);
                      return (
                        <div key={b.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span>{b.label}</span>
                            <span className="inline-flex items-center gap-1.5 tabular-nums shrink-0">
                              <span style={{ color: 'var(--text-2)' }}>{fmtNum(b.count)}</span>
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                                style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
                              >
                                {share}%
                              </span>
                            </span>
                          </div>
                          <div
                            className="h-2 rounded-full overflow-hidden"
                            style={{ background: 'var(--md-surface-container-highest)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.max(4, (b.count / maxIso) * 100)}%`,
                                background: 'var(--md-tertiary)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* Активные ссылки */}
      {sharesList.length > 0 && (
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3.5"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-brand text-[19px] md:text-[21px]">Активные ссылки</h2>
              {sharesFallback && (
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
                  За выбранный период переходов нет — показаны ссылки за всё время
                </p>
              )}
            </div>
            {sharesFallback && (
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-medium"
                style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
              >
                Всё время
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {sharesList.map((s) => (
              <button
                key={s.token}
                type="button"
                onClick={() => onNavigate(`/share/${encodeURIComponent(s.token)}`)}
                className="group flex items-center justify-between gap-3 p-3 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                style={{ background: 'var(--md-surface-container-high)' }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                    style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                  >
                    <Icon name="link" size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{s.title || s.token}</div>
                    <div className="text-xs truncate" style={{ color: 'var(--text-2)' }}>
                      /share/{s.token}
                    </div>
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums shrink-0">
                  <div className="font-semibold">{fmtNum(s.views)} просм.</div>
                  {s.downloads > 0 && (
                    <div style={{ color: 'var(--text-2)' }}>{fmtNum(s.downloads)} ZIP</div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
