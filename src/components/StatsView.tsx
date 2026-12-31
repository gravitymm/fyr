import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api';
import { RecapStudio } from './RecapStudio';
import type { SiteStatsResponse, StatsPeriodKey } from '../../shared/types';
import { Icon } from './m3/Icon';
import { Shape } from './m3/shapes';
import { ArchivePortrait } from './stats/ArchivePortrait';
import { PeriodLeaderboards } from './stats/PeriodLeaderboards';
import { TimelineBento } from './stats/TimelineBento';
import { calcDelta, fmtNum, formatDayShort, PERIOD_ITEMS, plural, type DeltaInfo } from './stats/format';

interface StatsViewProps {
  onNavigate: (path: string) => void;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

function RefreshSvg({ spinning }: { spinning: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={spinning ? 'animate-spin' : ''}
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function DeltaPill({ delta, onAccent = false }: { delta: DeltaInfo; onAccent?: boolean }) {
  const style: CSSProperties = onAccent
    ? {
        background: 'color-mix(in srgb, var(--md-on-primary-container) 14%, transparent)',
        color: 'var(--md-on-primary-container)',
      }
    : delta.direction === 'up'
      ? {
          background: 'var(--md-secondary-container)',
          color: 'var(--md-on-secondary-container)',
        }
      : delta.direction === 'down'
        ? {
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
          }
        : {
            background: 'var(--md-surface-container-highest)',
            color: 'var(--text-2)',
          };

  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums max-w-full"
      style={style}
    >
      {delta.direction === 'up' && <Icon name="up" size={14} />}
      {delta.direction === 'down' && <Icon name="down" size={14} />}
      <span className="truncate">{delta.label}</span>
    </span>
  );
}

const statsRootStyle = {
  '--md-surface-container-low': 'color-mix(in srgb, var(--md-surface-container) 82%, var(--md-surface))',
} as CSSProperties;

export function StatsView({ onNavigate, onToast }: StatsViewProps) {
  const [stats, setStats] = useState<SiteStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<StatsPeriodKey>('month');

  const fetchStats = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await api.getStats();
        setStats(data);
        if (isRefresh) {
          onToast('Статистика обновлена');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Не удалось загрузить статистику';
        if (isRefresh) {
          onToast(msg, 'error');
        } else {
          setError(msg);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    void fetchStats(false);
  }, [fetchStats]);

  if (loading) {
    return (
      <div className="space-y-5 pb-10" style={statsRootStyle}>
        <div className="h-44 rounded-[28px] animate-pulse" style={{ background: 'var(--md-surface-container-high)' }} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-40 rounded-[28px] animate-pulse"
              style={{ background: 'var(--md-surface-container-high)' }}
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
          <div className="h-72 rounded-[28px] animate-pulse" style={{ background: 'var(--md-surface-container-high)' }} />
          <div className="h-72 rounded-[28px] animate-pulse" style={{ background: 'var(--md-surface-container-high)' }} />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div
        className="rounded-[28px] p-10 text-center space-y-4"
        style={{ ...statsRootStyle, background: 'var(--md-surface-container)' }}
      >
        <div className="font-brand text-[20px]">Не удалось загрузить статистику</div>
        <div className="text-sm" style={{ color: 'var(--text-2)' }}>
          {error || 'Проверьте соединение с сервером'}
        </div>
        <button
          type="button"
          onClick={() => void fetchStats(false)}
          className="h-10 px-5 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
        >
          <RefreshSvg spinning={false} />
          <span>Повторить</span>
        </button>
      </div>
    );
  }

  const { summary } = stats;
  const slice = stats.periods[period];
  const allSlice = stats.periods.all;
  const periodMeta = PERIOD_ITEMS.find((p) => p.id === period) ?? PERIOD_ITEMS[2];

  const viewsDelta = calcDelta(slice.views, slice.prevViews, period);
  const downloadsDelta = calcDelta(slice.downloads, slice.prevDownloads, period);
  const likesDelta = calcDelta(slice.likes, slice.prevLikes, period);

  const periodDaysDivisor =
    period === 'day'
      ? 1
      : period === 'week'
        ? 7
        : period === 'month'
          ? 30
          : Math.max(1, slice.activeDays);
  const avgViewsPerDay = Math.round(slice.views / periodDaysDivisor);

  const heroShade = 'color-mix(in srgb, var(--md-on-primary-container) 11%, transparent)';

  return (
    <div className="space-y-5 md:space-y-6 pb-12" style={statsRootStyle}>
      {/* 1. Expressive Hero Banner + Instant Period Switcher */}
      <section
        className="relative isolate overflow-hidden rounded-[28px] p-5 sm:p-6 md:p-7 space-y-5"
        style={{
          background: 'var(--md-primary-container)',
          color: 'var(--md-on-primary-container)',
        }}
      >
        {/* Decorative M3 Parametric Shapes */}
        <Shape
          shape="verySunny"
          idle="spin"
          className="pointer-events-none select-none absolute -right-16 -top-20 w-64 h-64 md:w-80 md:h-80 opacity-90"
          style={{ background: heroShade }}
        />
        <Shape
          shape="cookie12"
          className="pointer-events-none select-none hidden md:block absolute right-40 -bottom-24 w-48 h-48 opacity-65"
          style={{ background: heroShade }}
        />

        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5 min-w-0 max-w-2xl">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium tabular-nums"
                style={{
                  background: 'color-mix(in srgb, var(--md-on-primary-container) 14%, transparent)',
                }}
              >
                <Icon name="barChart" size={15} />
                <span>
                  {fmtNum(summary.totalPhotos)} фото · {fmtNum(summary.totalAlbums)}{' '}
                  {plural(summary.totalAlbums, 'альбом', 'альбома', 'альбомов')} ·{' '}
                  {fmtNum(summary.totalCharacters)}{' '}
                  {plural(summary.totalCharacters, 'герой', 'героя', 'героев')}
                </span>
              </span>
            </div>

            <h1 className="font-brand text-[28px] sm:text-[34px] md:text-[38px] leading-[1.12]">
              Статистика архива
            </h1>

            <p className="text-xs sm:text-sm opacity-85">
              Видна только владельцу · локальные агрегаты без куки и трекеров · {periodMeta.hint}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchStats(true)}
              disabled={refreshing}
              aria-label="Обновить статистику"
              className="h-10 px-4 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              style={{
                background: 'color-mix(in srgb, var(--md-on-primary-container) 14%, transparent)',
                color: 'var(--md-on-primary-container)',
              }}
            >
              <RefreshSvg spinning={refreshing} />
              <span className="hidden sm:inline">Обновить</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/photos')}
              className="h-10 px-4 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              style={{
                background: 'var(--md-primary)',
                color: 'var(--md-on-primary)',
              }}
            >
              <Icon name="image" size={18} />
              <span>К галерее</span>
            </button>
          </div>
        </div>

        {/* Connected M3 Period Selector */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1">
          <div
            className="flex gap-1 w-full sm:w-auto sm:min-w-[420px] p-1 rounded-[24px]"
            style={{
              background: 'color-mix(in srgb, var(--md-surface) 78%, transparent)',
            }}
            role="group"
            aria-label="Период статистики"
          >
            {PERIOD_ITEMS.map((item) => {
              const active = item.id === period;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`period-tab-${item.id}`}
                  aria-pressed={active}
                  onClick={() => setPeriod(item.id)}
                  className={`fx-seg h-10 px-2.5 sm:px-4 text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap inline-flex items-center justify-center ${
                    active ? 'fyr-seg-on' : ''
                  }`}
                  style={
                    active
                      ? undefined
                      : {
                          background: 'transparent',
                          color: 'var(--text)',
                        }
                  }
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs opacity-80 tabular-nums hidden md:inline">
            Обновлено: {new Date(stats.generatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </section>

      {/* 2. 4 Expressive Bento KPI Cards */}
      <div
        key={`kpi-${period}`}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4"
      >
        {/* KPI 1: Просмотры (Accented Primary Container) */}
        <article
          data-testid="kpi-views"
          className="group rounded-[28px] p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--md-primary-container)',
            color: 'var(--md-on-primary-container)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="text-sm font-medium opacity-85">Просмотры</div>
              <DeltaPill delta={viewsDelta} onAccent />
            </div>
            <span className="w-11 h-11 shrink-0">
              <Shape
                shape="cookie9"
                hover="verySunny"
                className="w-full h-full"
                style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
              >
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="eye" size={20} />
                </span>
              </Shape>
            </span>
          </div>

          <div>
            <div className="font-brand text-[34px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(slice.views)}
            </div>
            <div className="text-xs mt-2 opacity-80 tabular-nums leading-relaxed">
              Фото {fmtNum(slice.viewsByKind.photos)} · Альбомы {fmtNum(slice.viewsByKind.albums)} · Герои{' '}
              {fmtNum(slice.viewsByKind.characters)} · Ссылки {fmtNum(slice.viewsByKind.shares)}
            </div>
          </div>
        </article>

        {/* KPI 2: Скачивания */}
        <article
          data-testid="kpi-downloads"
          className="group rounded-[28px] p-5 flex flex-col justify-between gap-4"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                Скачивания
              </div>
              <DeltaPill delta={downloadsDelta} />
            </div>
            <span className="w-11 h-11 shrink-0">
              <Shape
                shape="sunny"
                hover="cookie12"
                className="w-full h-full"
                style={{
                  background: 'var(--md-secondary-container)',
                  color: 'var(--md-on-secondary-container)',
                }}
              >
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="download" size={20} />
                </span>
              </Shape>
            </span>
          </div>

          <div>
            <div className="font-brand text-[34px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(slice.downloads)}
            </div>
            <div className="text-xs mt-2 tabular-nums leading-relaxed" style={{ color: 'var(--text-2)' }}>
              Оригиналы {fmtNum(slice.downloadsByKind.originals)} · ZIP-архивы{' '}
              {fmtNum(slice.downloadsByKind.allZips)}
            </div>
          </div>
        </article>

        {/* KPI 3: Лайки и пополнение */}
        <article
          data-testid="kpi-likes"
          className="group rounded-[28px] p-5 flex flex-col justify-between gap-4"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                Лайки и пополнение
              </div>
              <DeltaPill delta={likesDelta} />
            </div>
            <span className="w-11 h-11 shrink-0">
              <Shape
                shape="flower"
                hover="cookie9"
                className="w-full h-full"
                style={{
                  background: 'var(--md-secondary-container)',
                  color: 'var(--md-on-secondary-container)',
                }}
              >
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="heart" size={20} />
                </span>
              </Shape>
            </span>
          </div>

          <div>
            <div className="font-brand text-[34px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(slice.likes)}
            </div>
            <div className="text-xs mt-2 tabular-nums leading-relaxed" style={{ color: 'var(--text-2)' }}>
              +{fmtNum(slice.uploadedPhotos)} загружено · {fmtNum(slice.takenPhotos)} снято · всего{' '}
              {fmtNum(summary.totalLikes)} лайков
            </div>
          </div>
        </article>

        {/* KPI 4: Пульс периода */}
        <article
          data-testid="kpi-pulse"
          className="group rounded-[28px] p-5 flex flex-col justify-between gap-4"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                {period === 'all' ? 'Масштаб архива' : 'Пульс периода'}
              </div>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums"
                style={{ background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
              >
                {period === 'all'
                  ? `${fmtNum(slice.activeDays)} ${plural(slice.activeDays, 'активный день', 'активных дня', 'активных дней')}`
                  : `В среднем ${fmtNum(avgViewsPerDay)} просм./день`}
              </span>
            </div>
            <span className="w-11 h-11 shrink-0">
              <Shape
                shape="cookie12"
                hover="sunny"
                className="w-full h-full"
                style={{
                  background: 'var(--md-tertiary)',
                  color: 'var(--md-surface)',
                }}
              >
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name={period === 'all' ? 'image' : 'calendar'} size={20} />
                </span>
              </Shape>
            </span>
          </div>

          {period === 'all' ? (
            <div>
              <div className="font-brand text-[34px] md:text-[38px] leading-none tabular-nums">
                {fmtNum(summary.totalPhotos)}
              </div>
              <div className="text-xs mt-2 tabular-nums leading-relaxed" style={{ color: 'var(--text-2)' }}>
                {fmtNum(summary.publicPhotos)} публичных · {fmtNum(summary.privatePhotos)} скрытых
                {slice.peakDay ? ` · пик ${formatDayShort(slice.peakDay.day)}` : ''}
              </div>
            </div>
          ) : (
            <div>
              <div className="font-brand text-[26px] md:text-[30px] leading-tight tabular-nums">
                {slice.peakDay ? formatDayShort(slice.peakDay.day) : 'Нет пика'}
              </div>
              <div className="text-xs mt-2 tabular-nums leading-relaxed" style={{ color: 'var(--text-2)' }}>
                {slice.peakDay
                  ? `Пик: ${fmtNum(slice.peakDay.views)} просм., ${fmtNum(slice.peakDay.downloads)} скач. · `
                  : ''}
                {fmtNum(slice.activeDays)} {plural(slice.activeDays, 'активный день', 'активных дня', 'активных дней')}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* 3. Interactive Timeline Chart + Attention Structure Bento */}
      <TimelineBento slice={slice} />

      {/* 4. Period Leaderboards */}
      <PeriodLeaderboards slice={slice} allSlice={allSlice} stats={stats} onNavigate={onNavigate} />

      {/* 5. Year-in-Review Studio (intact) */}
      <RecapStudio availableYears={stats.availableYears} onToast={onToast} />

      {/* 6. Archive Portrait & EXIF Gear */}
      <ArchivePortrait stats={stats} slice={slice} onNavigate={onNavigate} />
    </div>
  );
}
