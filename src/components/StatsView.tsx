import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { renderYearRecapCanvasBlob } from '../utils/recapCanvas';
import type { SiteStatsResponse } from '../../shared/types';
import { Icon } from './m3/Icon';
import { Shape } from './m3/shapes';

interface StatsViewProps {
  onNavigate: (path: string) => void;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

function fmtNum(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(n)));
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  const names = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
  if (!Number.isFinite(idx) || idx < 0 || idx > 11) return ym;
  return `${names[idx]} ${String(y).slice(-2)}`;
}

export function StatsView({ onNavigate, onToast }: StatsViewProps) {
  const [stats, setStats] = useState<SiteStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recapBusy, setRecapBusy] = useState(false);
  const [recapError, setRecapError] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const buildRecapBlob = useCallback(async (year: number): Promise<Blob> => {
    const data = await api.getYearRecap(year);
    return await renderYearRecapCanvasBlob(data);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!previewOpen) return;
    let cancelled = false;
    setRecapBusy(true);
    setRecapError(null);
    buildRecapBlob(selectedYear)
      .then((blob) => {
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = nextUrl;
        setPreviewUrl(nextUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setRecapError(err instanceof Error ? err.message : 'Не удалось сгенерировать карточку');
        }
      })
      .finally(() => {
        if (!cancelled) setRecapBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewOpen, selectedYear, buildRecapBlob]);

  const handleDownloadRecap = async () => {
    setRecapBusy(true);
    setRecapError(null);
    try {
      const blob = await buildRecapBlob(selectedYear);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fyr-recap-${selectedYear}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      onToast(`Карточка «Итоги ${selectedYear}» скачана`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось сгенерировать карточку';
      setRecapError(msg);
      onToast(msg, 'error');
    } finally {
      setRecapBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getStats()
      .then((data) => {
        if (cancelled) return;
        setStats(data);
        if (data.availableYears.length > 0 && !data.availableYears.includes(selectedYear)) {
          setSelectedYear(data.availableYears[0]);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить статистику');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 pb-8">
        <div className="h-10 w-64 rounded-2xl animate-pulse" style={{ background: 'var(--md-surface-container-high)' }} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-32 rounded-[28px] animate-pulse"
              style={{ background: 'var(--md-surface-container-high)' }}
            />
          ))}
        </div>
        <div className="h-64 rounded-[28px] animate-pulse" style={{ background: 'var(--md-surface-container-high)' }} />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div
        className="rounded-[28px] p-10 text-center space-y-3"
        style={{ background: 'var(--md-surface-container-low)' }}
      >
        <div className="font-brand text-[20px]">Не удалось загрузить статистику</div>
        <div className="text-sm" style={{ color: 'var(--text-2)' }}>
          {error || 'Проверьте соединение с сервером'}
        </div>
      </div>
    );
  }

  const { summary, dailyActivity, topAlbums, topCharacters, topShares, exif, monthlyPhotos, topLikedPhotos } = stats;
  const maxDaily = Math.max(1, ...dailyActivity.map((d) => d.views + d.downloads));
  const maxMonthly = Math.max(1, ...monthlyPhotos.map((m) => m.count));
  const maxCamera = Math.max(1, ...exif.cameras.map((c) => c.count));
  const maxLens = Math.max(1, ...exif.lenses.map((l) => l.count));
  const maxFocal = Math.max(1, ...exif.focalLengths.map((f) => f.count));
  const maxIso = Math.max(1, ...exif.isoBuckets.map((b) => b.count));

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
        <div>
          <h1 className="font-brand text-[29px] md:text-[36px]">Статистика архива</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-2)' }}>
            Видна только владельцу · локальные агрегаты без куки и трекеров
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/photos')}
          className="h-10 px-4 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
        >
          <Icon name="image" size={18} />
          <span>К галерее</span>
        </button>
      </div>

      {/* Top KPI Bento Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div
          className="rounded-[28px] p-5 flex flex-col justify-between gap-3"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium opacity-85">Фотографии</span>
            <Icon name="image" size={20} />
          </div>
          <div>
            <div className="font-brand text-[32px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(summary.totalPhotos)}
            </div>
            <div className="text-xs mt-1.5 opacity-80">
              {fmtNum(summary.publicPhotos)} публичных · {fmtNum(summary.privatePhotos)} скрытых
            </div>
          </div>
        </div>

        <div
          className="rounded-[28px] p-5 flex flex-col justify-between gap-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between" style={{ color: 'var(--text-2)' }}>
            <span className="text-sm font-medium">Просмотры (30 дн.)</span>
            <Icon name="eye" size={20} />
          </div>
          <div>
            <div className="font-brand text-[32px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(summary.totalViews30d)}
            </div>
            <div className="text-xs mt-1.5" style={{ color: 'var(--text-2)' }}>
              Всего за всё время: {fmtNum(summary.totalViewsAll)}
            </div>
          </div>
        </div>

        <div
          className="rounded-[28px] p-5 flex flex-col justify-between gap-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between" style={{ color: 'var(--text-2)' }}>
            <span className="text-sm font-medium">Скачивания (30 дн.)</span>
            <Icon name="download" size={20} />
          </div>
          <div>
            <div className="font-brand text-[32px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(summary.totalDownloads30d)}
            </div>
            <div className="text-xs mt-1.5" style={{ color: 'var(--text-2)' }}>
              Всего оригиналов и ZIP: {fmtNum(summary.totalDownloadsAll)}
            </div>
          </div>
        </div>

        <div
          className="rounded-[28px] p-5 flex flex-col justify-between gap-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between" style={{ color: 'var(--text-2)' }}>
            <span className="text-sm font-medium">Персонажи и лайки</span>
            <Icon name="heart" size={20} />
          </div>
          <div>
            <div className="font-brand text-[32px] md:text-[38px] leading-none tabular-nums">
              {fmtNum(summary.totalCharacters)}
            </div>
            <div className="text-xs mt-1.5" style={{ color: 'var(--text-2)' }}>
              {fmtNum(summary.namedCharacters)} подписано · {fmtNum(summary.totalLikes)} лайков
            </div>
          </div>
        </div>
      </div>

      {/* Year-in-Review 1080x1920 Telegram Card Generator */}
      <section
        className="rounded-[28px] p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
        style={{ background: 'var(--md-surface-container-low)' }}
      >
        <div className="flex items-start gap-4 min-w-0">
          <span className="block w-14 h-14 shrink-0">
            <Shape
              shape="sunny"
              hover="cookie12"
              className="w-full h-full"
              style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
            >
              <span className="w-full h-full flex items-center justify-center">
                <Icon name="sparkle" size={24} />
              </span>
            </Shape>
          </span>
          <div className="min-w-0">
            <h2 className="font-brand text-[20px] md:text-[22px]">Итоги года для Telegram</h2>
            <p className="text-sm mt-1" style={{ color: 'var(--text-2)' }}>
              Вертикальная карточка 1080×1920 PNG с лучшим кадром, топ-5 персонажами, оптикой и ритмом съёмок.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-3">
              {stats.availableYears.slice(0, 6).map((y) => {
                const active = y === selectedYear;
                return (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setSelectedYear(y)}
                    className="h-8 px-3.5 rounded-full text-sm font-medium cursor-pointer tabular-nums"
                    style={
                      active
                        ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                        : { background: 'var(--md-surface-container-highest)', color: 'var(--text)' }
                    }
                  >
                    {y}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={recapBusy}
            onClick={() => setPreviewOpen((v) => !v)}
            className="h-11 px-4 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
          >
            <Icon name="eye" size={18} />
            <span>{previewOpen ? 'Скрыть превью' : 'Предпросмотр'}</span>
          </button>
          <button
            type="button"
            disabled={recapBusy}
            onClick={() => void handleDownloadRecap()}
            className="h-11 px-5 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
          >
            <Icon name="download" size={18} />
            <span>{recapBusy ? 'Генерация…' : 'Скачать PNG'}</span>
          </button>
        </div>
      </section>

      {previewOpen && (
        <div
          className="rounded-[28px] p-4 md:p-6 flex flex-col items-center justify-center gap-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          {recapError ? (
            <div className="text-sm py-8 text-center" style={{ color: 'var(--danger)' }}>
              {recapError}
            </div>
          ) : recapBusy && !previewUrl ? (
            <div className="py-12 flex flex-col items-center gap-3">
              <div className="h-8 w-8 rounded-full border-2 border-[var(--md-primary)] border-t-transparent animate-spin" />
              <div className="text-sm" style={{ color: 'var(--text-2)' }}>
                Собираю карточку за {selectedYear}…
              </div>
            </div>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={`Итоги ${selectedYear}`}
              className="w-full max-w-[360px] rounded-[24px] shadow-2xl"
            />
          ) : null}
        </div>
      )}

      {/* 30-Day Activity & Monthly Uploads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-4"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-brand text-[18px]">Активность гостей (30 дней)</h2>
            <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--text-2)' }}>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--md-primary)' }} />
                Просмотры
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--md-tertiary)' }} />
                Скачивания
              </span>
            </div>
          </div>
          <div className="h-36 flex items-end gap-1">
            {dailyActivity.map((d) => {
              const total = d.views + d.downloads;
              const pct = total > 0 ? Math.max(8, Math.round((total / maxDaily) * 100)) : 3;
              const dlPct = total > 0 ? Math.round((d.downloads / total) * 100) : 0;
              return (
                <div
                  key={d.day}
                  title={`${d.day}: ${d.views} просм., ${d.downloads} скач.`}
                  className="flex-1 h-full flex flex-col justify-end"
                >
                  <div
                    className="w-full rounded-t-md overflow-hidden flex flex-col justify-end transition-all"
                    style={{
                      height: `${pct}%`,
                      background: total > 0 ? 'var(--md-primary)' : 'var(--md-surface-container-highest)',
                    }}
                  >
                    {dlPct > 0 && (
                      <div style={{ height: `${dlPct}%`, background: 'var(--md-tertiary)' }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
            <span>{dailyActivity[0]?.day}</span>
            <span>{dailyActivity[Math.floor(dailyActivity.length / 2)]?.day}</span>
            <span>{dailyActivity[dailyActivity.length - 1]?.day}</span>
          </div>
        </section>

        <section
          className="rounded-[28px] p-5 md:p-6 space-y-4"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-brand text-[18px]">Съёмки по месяцам</h2>
            <span className="text-xs" style={{ color: 'var(--text-2)' }}>
              Последние {monthlyPhotos.length} мес.
            </span>
          </div>
          {monthlyPhotos.length === 0 ? (
            <div className="h-36 flex items-center justify-center text-sm" style={{ color: 'var(--text-2)' }}>
              Нет данных о датах съёмки
            </div>
          ) : (
            <div className="h-36 flex items-end gap-1.5">
              {monthlyPhotos.map((m) => {
                const pct = Math.max(8, Math.round((m.count / maxMonthly) * 100));
                return (
                  <div
                    key={m.month}
                    title={`${formatMonthLabel(m.month)}: ${m.count} фото`}
                    className="flex-1 h-full flex flex-col justify-end items-center gap-1"
                  >
                    <div
                      className="w-full rounded-t-lg transition-all"
                      style={{ height: `${pct}%`, background: 'var(--md-secondary-container)' }}
                    />
                  </div>
                );
              })}
            </div>
          )}
          {monthlyPhotos.length > 0 && (
            <div className="flex justify-between text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
              <span>{formatMonthLabel(monthlyPhotos[0].month)}</span>
              <span>{formatMonthLabel(monthlyPhotos[monthlyPhotos.length - 1].month)}</span>
            </div>
          )}
        </section>
      </div>

      {/* Top Albums & Top Characters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-brand text-[18px]">Популярные альбомы</h2>
            <span className="text-xs" style={{ color: 'var(--text-2)' }}>
              Всего {summary.totalAlbums}
            </span>
          </div>
          <div className="space-y-2">
            {topAlbums.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onNavigate(`/albums/${encodeURIComponent(a.id)}`)}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                style={{ background: 'var(--md-surface-container)' }}
              >
                <div
                  className="w-11 h-11 rounded-xl overflow-hidden shrink-0"
                  style={{ background: 'var(--md-surface-container-highest)' }}
                >
                  {a.coverUrl && <img src={a.coverUrl} alt="" loading="lazy" className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{a.name}</div>
                  <div className="text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
                    {a.photoCount} фото
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums shrink-0" style={{ color: 'var(--text-2)' }}>
                  <div>{fmtNum(a.views)} просм.</div>
                  {a.downloads > 0 && <div>{fmtNum(a.downloads)} ZIP</div>}
                </div>
              </button>
            ))}
            {topAlbums.length === 0 && (
              <div className="text-sm py-4 text-center" style={{ color: 'var(--text-2)' }}>
                Альбомов пока нет
              </div>
            )}
          </div>
        </section>

        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-brand text-[18px]">Топ персонажей</h2>
            <span className="text-xs" style={{ color: 'var(--text-2)' }}>
              {summary.namedCharacters} с именем
            </span>
          </div>
          <div className="space-y-2">
            {topCharacters.slice(0, 10).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onNavigate(`/search/person/${encodeURIComponent(c.id)}`)}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                style={{ background: 'var(--md-surface-container)' }}
              >
                <div
                  className="w-11 h-11 rounded-full overflow-hidden shrink-0"
                  style={{ background: 'var(--md-surface-container-highest)' }}
                >
                  {c.coverCropUrl && (
                    <img src={c.coverCropUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{c.name}</div>
                  <div className="text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
                    {c.photoCount} фото
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums shrink-0" style={{ color: 'var(--text-2)' }}>
                  <div>{fmtNum(c.views)} просм.</div>
                  {c.downloads > 0 && <div>{fmtNum(c.downloads)} ZIP</div>}
                </div>
              </button>
            ))}
            {topCharacters.length === 0 && (
              <div className="text-sm py-4 text-center" style={{ color: 'var(--text-2)' }}>
                Персонажей пока нет
              </div>
            )}
          </div>
        </section>
      </div>

      {/* EXIF Gear Analytics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <h2 className="font-brand text-[18px]">Камеры и объективы</h2>
          <div className="space-y-2.5">
            {exif.cameras.map((c) => (
              <div key={c.name} className="space-y-1">
                <div className="flex justify-between text-xs gap-2">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="tabular-nums shrink-0" style={{ color: 'var(--text-2)' }}>
                    {fmtNum(c.count)}
                  </span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--md-surface-container-highest)' }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(4, (c.count / maxCamera) * 100)}%`, background: 'var(--md-primary)' }}
                  />
                </div>
              </div>
            ))}
            {exif.lenses.length > 0 && (
              <div className="pt-2 space-y-2.5 border-t" style={{ borderColor: 'var(--md-outline-variant)' }}>
                {exif.lenses.slice(0, 6).map((l) => (
                  <div key={l.name} className="space-y-1">
                    <div className="flex justify-between text-xs gap-2">
                      <span className="truncate">{l.name}</span>
                      <span className="tabular-nums shrink-0" style={{ color: 'var(--text-2)' }}>
                        {fmtNum(l.count)}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ background: 'var(--md-surface-container-highest)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, (l.count / maxLens) * 100)}%`,
                          background: 'var(--md-secondary)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <h2 className="font-brand text-[18px]">Фокусные и ISO</h2>
          <div className="space-y-2.5">
            {exif.focalLengths.slice(0, 6).map((f) => (
              <div key={f.label} className="space-y-1">
                <div className="flex justify-between text-xs gap-2">
                  <span className="font-medium">{f.label}</span>
                  <span className="tabular-nums" style={{ color: 'var(--text-2)' }}>
                    {fmtNum(f.count)}
                  </span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--md-surface-container-highest)' }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(4, (f.count / maxFocal) * 100)}%`, background: 'var(--md-primary)' }}
                  />
                </div>
              </div>
            ))}
            {exif.isoBuckets.length > 0 && (
              <div className="pt-2 space-y-2.5 border-t" style={{ borderColor: 'var(--md-outline-variant)' }}>
                {exif.isoBuckets.map((b) => (
                  <div key={b.label} className="space-y-1">
                    <div className="flex justify-between text-xs gap-2">
                      <span>{b.label}</span>
                      <span className="tabular-nums" style={{ color: 'var(--text-2)' }}>
                        {fmtNum(b.count)}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ background: 'var(--md-surface-container-highest)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, (b.count / maxIso) * 100)}%`,
                          background: 'var(--md-tertiary)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Top Liked Photos & Top Shares */}
      {topLikedPhotos.length > 0 && (
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <h2 className="font-brand text-[18px]">Самые залайканные кадры</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {topLikedPhotos.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate(`/photo/${encodeURIComponent(p.id)}`)}
                className="group relative aspect-square rounded-2xl overflow-hidden cursor-pointer"
                style={{ background: 'var(--md-surface-container-highest)' }}
              >
                <img
                  src={p.thumbUrl}
                  alt={p.title}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span
                  className="absolute right-2 bottom-2 px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 tabular-nums"
                  style={{ background: 'rgba(15,21,18,0.78)', color: '#fff' }}
                >
                  <Icon name="likeFill" size={14} />
                  {p.likesCount}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {topShares.length > 0 && (
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          <h2 className="font-brand text-[18px]">Активные ссылки</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {topShares.map((s) => (
              <button
                key={s.token}
                type="button"
                onClick={() => onNavigate(`/share/${encodeURIComponent(s.token)}`)}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)]"
                style={{ background: 'var(--md-surface-container)' }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{s.title || s.token}</div>
                  <div className="text-xs" style={{ color: 'var(--text-2)' }}>
                    /share/{s.token}
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums shrink-0" style={{ color: 'var(--text-2)' }}>
                  <div>{fmtNum(s.views)} просм.</div>
                  {s.downloads > 0 && <div>{fmtNum(s.downloads)} ZIP</div>}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
