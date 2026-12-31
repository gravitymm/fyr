import { useEffect, useState } from 'react';
import type { SiteStatsResponse, StatsPeriodSlice } from '../../../shared/types';
import { Icon } from '../m3/Icon';
import { Shape, type ShapeName } from '../m3/shapes';
import { portraitUrl } from '../portrait';
import { fmtNum } from './format';

const CHAR_SHAPES: ShapeName[] = ['cookie9', 'clover', 'sunny', 'flower', 'cookie12'];

interface PeriodLeaderboardsProps {
  slice: StatsPeriodSlice;
  allSlice: StatsPeriodSlice;
  stats: SiteStatsResponse;
  onNavigate: (path: string) => void;
}

function rankStyle(index: number) {
  if (index === 0) return { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
  if (index === 1) return { background: 'var(--md-tertiary)', color: 'var(--md-surface)' };
  if (index === 2) return { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
  return { background: 'var(--md-surface-container-highest)', color: 'var(--text-2)' };
}

export function PeriodLeaderboards({ slice, allSlice, stats, onNavigate }: PeriodLeaderboardsProps) {
  const [showAllChars, setShowAllChars] = useState(false);
  const [showAllAlbums, setShowAllAlbums] = useState(false);
  const [photoTab, setPhotoTab] = useState<'period' | 'liked'>('period');

  useEffect(() => {
    setShowAllChars(false);
    setShowAllAlbums(false);
    setPhotoTab('period');
  }, [slice.period]);

  const charsQuiet = slice.period !== 'all' && slice.topCharacters.length === 0;
  const charList =
    slice.topCharacters.length > 0
      ? slice.topCharacters
      : showAllChars || charsQuiet
        ? allSlice.topCharacters.slice(0, 8)
        : [];
  const showingAllCharsFallback = charsQuiet && allSlice.topCharacters.length > 0;

  const albumsQuiet = slice.period !== 'all' && slice.topAlbums.length === 0;
  const albumList =
    slice.topAlbums.length > 0
      ? slice.topAlbums
      : showAllAlbums || albumsQuiet
        ? allSlice.topAlbums.slice(0, 8)
        : [];
  const showingAllAlbumsFallback = albumsQuiet && allSlice.topAlbums.length > 0;

  const periodPhotosQuiet = slice.period !== 'all' && slice.topPhotos.length === 0;
  const displayPhotos =
    photoTab === 'liked'
      ? stats.topLikedPhotos.map((p) => ({
          id: p.id,
          title: p.title,
          thumbUrl: p.thumbUrl,
          views: 0,
          downloads: 0,
          likes: p.likesCount,
        }))
      : slice.topPhotos.length > 0
        ? slice.topPhotos
        : allSlice.topPhotos.length > 0
          ? allSlice.topPhotos
          : stats.topLikedPhotos.map((p) => ({
              id: p.id,
              title: p.title,
              thumbUrl: p.thumbUrl,
              views: 0,
              downloads: 0,
              likes: p.likesCount,
            }));

  return (
    <div className="space-y-4">
      {/* Characters & Albums */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Персонажи периода */}
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3.5"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-brand text-[19px] md:text-[21px]">Персонажи периода</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
                {showingAllCharsFallback
                  ? 'За выбранный период просмотров нет — показан топ за всё время'
                  : `${fmtNum(stats.summary.namedCharacters)} с именем · всего ${fmtNum(stats.summary.totalCharacters)}`}
              </p>
            </div>
            {showingAllCharsFallback && (
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-medium"
                style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
              >
                Всё время
              </span>
            )}
          </div>

          {charList.length === 0 ? (
            <div className="py-8 text-center text-sm" style={{ color: 'var(--text-2)' }}>
              Персонажей пока нет
            </div>
          ) : (
            <div className="space-y-2">
              {charList.slice(0, 8).map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigate(`/search/person/${encodeURIComponent(c.id)}`)}
                  className="group w-full flex items-center gap-3 p-2.5 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                  style={{ background: 'var(--md-surface-container-high)' }}
                >
                  <span
                    className="w-6 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 tabular-nums"
                    style={rankStyle(idx)}
                  >
                    {idx + 1}
                  </span>
                  <div className="w-12 h-12 shrink-0">
                    <Shape
                      shape={CHAR_SHAPES[idx % CHAR_SHAPES.length]}
                      hover="verySunny"
                      className="w-full h-full"
                      style={{ background: 'var(--md-surface-container-highest)' }}
                    >
                      {c.coverCropUrl ? (
                        <img
                          src={portraitUrl(c.coverCropUrl)}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="w-full h-full flex items-center justify-center font-brand text-sm">
                          {c.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </Shape>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
                      {fmtNum(c.photoCount)} фото
                    </div>
                  </div>
                  <div className="text-right text-xs tabular-nums shrink-0">
                    <div className="font-semibold">{fmtNum(c.views)} просм.</div>
                    {c.downloads > 0 && (
                      <div style={{ color: 'var(--text-2)' }}>{fmtNum(c.downloads)} ZIP</div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Альбомы периода */}
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-3.5"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-brand text-[19px] md:text-[21px]">Альбомы периода</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
                {showingAllAlbumsFallback
                  ? 'За выбранный период просмотров нет — показан топ за всё время'
                  : `Всего альбомов: ${fmtNum(stats.summary.totalAlbums)}`}
              </p>
            </div>
            {showingAllAlbumsFallback && (
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-medium"
                style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
              >
                Всё время
              </span>
            )}
          </div>

          {albumList.length === 0 ? (
            <div className="py-8 text-center text-sm" style={{ color: 'var(--text-2)' }}>
              Альбомов пока нет
            </div>
          ) : (
            <div className="space-y-2">
              {albumList.slice(0, 8).map((a, idx) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onNavigate(`/albums/${encodeURIComponent(a.id)}`)}
                  className="group w-full flex items-center gap-3 p-2.5 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                  style={{ background: 'var(--md-surface-container-high)' }}
                >
                  <span
                    className="w-6 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 tabular-nums"
                    style={rankStyle(idx)}
                  >
                    {idx + 1}
                  </span>
                  <div
                    className="w-12 h-12 rounded-xl overflow-hidden shrink-0"
                    style={{ background: 'var(--md-surface-container-highest)' }}
                  >
                    {a.coverUrl ? (
                      <img
                        src={a.coverUrl}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <span className="w-full h-full flex items-center justify-center opacity-50">
                        <Icon name="folder" size={20} />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{a.name}</div>
                    <div className="text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
                      {fmtNum(a.photoCount)} фото
                    </div>
                  </div>
                  <div className="text-right text-xs tabular-nums shrink-0">
                    <div className="font-semibold">{fmtNum(a.views)} просм.</div>
                    {a.downloads > 0 && (
                      <div style={{ color: 'var(--text-2)' }}>{fmtNum(a.downloads)} ZIP</div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Кадры периода / Самые залайканные */}
      {displayPhotos.length > 0 && (
        <section
          className="rounded-[28px] p-5 md:p-6 space-y-4"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-brand text-[19px] md:text-[21px]">
                {photoTab === 'liked' ? 'Самые залайканные кадры' : 'Кадры периода'}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-2)' }}>
                {photoTab === 'liked'
                  ? 'Лидеры по лайкам за всё время'
                  : periodPhotosQuiet
                    ? 'За выбранный период активности по отдельным кадрам нет — показаны лидеры за всё время'
                    : 'По просмотрам, скачиваниям и лайкам'}
              </p>
            </div>

            {stats.topLikedPhotos.length > 0 && (
              <div
                className="inline-flex p-1 rounded-full gap-1 shrink-0"
                style={{ background: 'var(--md-surface-container-highest)' }}
                role="group"
                aria-label="Сортировка кадров"
              >
                <button
                  type="button"
                  onClick={() => setPhotoTab('period')}
                  aria-pressed={photoTab === 'period'}
                  className="h-8 px-3.5 rounded-full text-xs font-medium cursor-pointer"
                  style={
                    photoTab === 'period'
                      ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                      : { color: 'var(--text-2)' }
                  }
                >
                  По активности
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoTab('liked')}
                  aria-pressed={photoTab === 'liked'}
                  className="h-8 px-3.5 rounded-full text-xs font-medium cursor-pointer"
                  style={
                    photoTab === 'liked'
                      ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                      : { color: 'var(--text-2)' }
                  }
                >
                  По лайкам
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {displayPhotos.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate(`/photo/${encodeURIComponent(p.id)}`)}
                className="group relative aspect-[4/3] rounded-2xl overflow-hidden cursor-pointer text-left"
                style={{ background: 'var(--md-surface-container-highest)' }}
              >
                <img
                  src={p.thumbUrl}
                  alt={p.title || 'Кадр из архива'}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div
                  className="absolute inset-x-0 bottom-0 p-2.5 flex items-end justify-between gap-1.5"
                  style={{
                    background: 'linear-gradient(to top, rgba(12,18,16,0.72) 0%, rgba(12,18,16,0) 100%)',
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {p.views > 0 && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 tabular-nums backdrop-blur-sm"
                        style={{ background: 'rgba(15,21,18,0.76)', color: '#fff' }}
                      >
                        <Icon name="eye" size={13} />
                        {fmtNum(p.views)}
                      </span>
                    )}
                    {p.downloads > 0 && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 tabular-nums backdrop-blur-sm"
                        style={{ background: 'rgba(15,21,18,0.76)', color: '#fff' }}
                      >
                        <Icon name="download" size={13} />
                        {fmtNum(p.downloads)}
                      </span>
                    )}
                    {p.likes > 0 && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 tabular-nums backdrop-blur-sm"
                        style={{ background: 'rgba(15,21,18,0.76)', color: '#fff' }}
                      >
                        <Icon name="likeFill" size={13} />
                        {fmtNum(p.likes)}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
