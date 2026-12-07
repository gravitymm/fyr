import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Camera,
  Copy,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  PawPrint,
  Play,
  Send,
  Shuffle,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { BentoLinkItem, BentoTile, BentoTileSize, Photo } from '../../../shared/types';
import { CustomTileContent } from '../CustomTileBuilderModal';
import { type BentoDataset, getTileSize, resolveHref } from './bentoUtils';

interface BentoTileRendererProps {
  tile: BentoTile;
  data: BentoDataset;
  isOwner: boolean;
  interactive: boolean;
  onOpenPhotoById: (id: string) => void;
  onOpenAlbumById: (id: string) => void;
  onNavigatePath: (path: string) => void;
  onOpenFursuitPage: () => void;
  onOpenAboutPhotos: () => void;
  onOpenAboutEvents: () => void;
  onOpenSubmitWithMe: () => void;
  onToggleFavorite: (photo: Photo) => Promise<void>;
  onCopySuccess: (msg: string) => void;
}

function getLinkVisual(link: BentoLinkItem) {
  const hay = `${link.label} ${link.url} ${link.value}`.toLowerCase();
  if (hay.includes('telegram') || hay.includes('t.me')) {
    return { Icon: Send, bg: 'rgba(56, 189, 248, 0.14)', color: '#38bdf8', isCopy: false };
  }
  if (hay.includes('discord')) {
    return { Icon: MessageCircle, bg: 'rgba(129, 140, 248, 0.16)', color: '#818cf8', isCopy: true };
  }
  if (hay.includes('youtube') || hay.includes('youtu.be')) {
    return { Icon: Play, bg: 'rgba(248, 113, 113, 0.14)', color: '#f87171', isCopy: false };
  }
  if (hay.includes('mail') || hay.includes('@') && hay.includes('.')) {
    return { Icon: Mail, bg: 'rgba(251, 191, 36, 0.14)', color: '#fbbf24', isCopy: false };
  }
  return { Icon: Globe, bg: 'var(--accent-soft)', color: 'var(--accent)', isCopy: false };
}

function renderLinkAction(
  link: BentoLinkItem,
  interactive: boolean,
  onCopySuccess: (msg: string) => void,
  onNavigatePath: (path: string) => void
) {
  const visual = getLinkVisual(link);
  const href = resolveHref(link.url);
  const isDiscordCopy = visual.isCopy || !href;

  const handleClick = (e: React.MouseEvent) => {
    if (!interactive) {
      e.preventDefault();
      return;
    }
    if (isDiscordCopy) {
      e.preventDefault();
      const val = link.value || link.label;
      if (val) {
        void navigator.clipboard?.writeText(val).catch(() => undefined);
        onCopySuccess(`Скопировано: ${val}`);
      }
      return;
    }
    if (href && href.startsWith('/')) {
      e.preventDefault();
      onNavigatePath(href);
    }
  };

  return { visual, href, isDiscordCopy, handleClick };
}

function RandomPhotoTile({
  tile,
  photos,
  size,
  isOwner,
  interactive,
  onOpenPhotoById,
  onToggleFavorite,
}: {
  tile: BentoTile;
  photos: Photo[];
  size: BentoTileSize;
  isOwner: boolean;
  interactive: boolean;
  onOpenPhotoById: (id: string) => void;
  onToggleFavorite: (photo: Photo) => Promise<void>;
}) {
  const [idx, setIdx] = useState(() => (photos.length > 0 ? Math.floor(Math.random() * photos.length) : 0));
  const photo = photos.length > 0 ? photos[idx % photos.length] : null;

  function shuffle(e: React.MouseEvent) {
    e.stopPropagation();
    if (!interactive || photos.length <= 1) return;
    let next = Math.floor(Math.random() * photos.length);
    if (next === idx % photos.length) next = (next + 1) % photos.length;
    setIdx(next);
  }

  if (!photo) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
        <ImageIcon className="w-6 h-6" style={{ color: 'var(--muted)' }} />
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          Нет фото в галерее
        </span>
      </div>
    );
  }

  return (
    <div
      onClick={() => interactive && onOpenPhotoById(photo.id)}
      className={`group/rnd relative w-full h-full overflow-hidden ${interactive ? 'cursor-pointer' : ''}`}
    >
      <img
        src={photo.mediumUrl}
        alt={photo.title}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover block transition-transform duration-500 group-hover/rnd:scale-[1.03]"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent" />

      {tile.title && (
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-[11px] font-medium text-white/95 truncate max-w-[60%]">
          {tile.title}
        </div>
      )}

      {interactive && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          {isOwner && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void onToggleFavorite(photo);
              }}
              aria-label="Избранное"
              className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
              style={{ color: photo.isFavorite ? '#f43f5e' : '#ffffff' }}
            >
              <Heart className="w-3.5 h-3.5" fill={photo.isFavorite ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            type="button"
            onClick={shuffle}
            title="Другой кадр"
            aria-label="Случайный кадр"
            className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white truncate drop-shadow">
            {photo.title || 'Без названия'}
          </div>
          {size !== '1x1' && (photo.place || photo.camera) && (
            <div className="text-[11px] text-white/75 truncate drop-shadow">
              {[photo.place, photo.camera].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        <span className="w-6 h-6 rounded-full bg-white/15 backdrop-blur-md flex items-center justify-center text-white shrink-0">
          <ArrowUpRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
}

export function BentoTileRenderer({
  tile,
  data,
  isOwner,
  interactive,
  onOpenPhotoById,
  onOpenAlbumById,
  onNavigatePath,
  onOpenFursuitPage,
  onOpenAboutPhotos,
  onOpenAboutEvents,
  onOpenSubmitWithMe,
  onToggleFavorite,
  onCopySuccess,
}: BentoTileRendererProps) {
  const size = getTileSize(tile);
  const darkSurface = tile.tone === 'photo' || (tile.type === 'custom' && Boolean(tile.customBgUrl));
  const textMain = darkSurface ? '#ffffff' : 'var(--text)';
  const textSub = darkSurface ? 'rgba(255,255,255,0.8)' : 'var(--text-2)';
  const textMuted = darkSurface ? 'rgba(255,255,255,0.62)' : 'var(--muted)';
  const chipBg = darkSurface ? 'rgba(255,255,255,0.12)' : 'var(--surface-2)';
  const chipBorder = darkSurface ? 'rgba(255,255,255,0.18)' : 'var(--border)';

  const photoMap = useMemo(() => {
    const m = new Map<string, Photo>();
    for (const p of data.photos) m.set(p.id, p);
    return m;
  }, [data.photos]);

  // 1. PROFILE
  if (tile.type === 'profile') {
    const avatarSrc = tile.avatarDataUrl || data.about.avatarUrl;
    const displayName = tile.displayName || data.about.displayName || 'Фыр Фыр';
    const bio = tile.bio ?? data.about.bio ?? '';
    const contacts = tile.showContacts === false ? [] : tile.links || [];
    const isWide = size === '4x1' || size === '4x2';

    return (
      <div
        className={`relative z-10 w-full h-full flex ${
          isWide ? 'flex-col md:flex-row md:items-center md:justify-between gap-4' : 'flex-col justify-between gap-3'
        }`}
      >
        <div className={`flex ${size === '2x2' ? 'flex-col items-start gap-3' : 'items-center gap-3.5'} min-w-0 flex-1`}>
          <div
            className={`${
              isWide ? 'w-16 h-16 md:w-20 md:h-20' : size === '2x2' ? 'w-16 h-16' : 'w-14 h-14'
            } rounded-2xl overflow-hidden border shrink-0 flex items-center justify-center`}
            style={{ backgroundColor: chipBg, borderColor: chipBorder }}
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover block" />
            ) : (
              <span className="text-xl font-bold" style={{ color: textMuted }}>
                {displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className={`${isWide ? 'text-lg sm:text-xl' : 'text-base'} font-bold tracking-tight truncate`}
                style={{ color: textMain }}
              >
                {displayName}
              </h1>
              {tile.tagline && (
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full border truncate max-w-full"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textMuted }}
                >
                  {tile.tagline}
                </span>
              )}
            </div>
            {bio && (
              <p
                className={`text-xs sm:text-[13px] leading-relaxed ${
                  size === '2x1' ? 'line-clamp-2' : isWide ? 'line-clamp-3' : 'line-clamp-4'
                }`}
                style={{ color: textSub }}
              >
                {bio}
              </p>
            )}
          </div>
        </div>

        {contacts.length > 0 && (
          <div
            className={`flex flex-wrap items-center gap-1.5 ${
              isWide ? 'md:justify-end md:max-w-[340px] shrink-0' : ''
            }`}
          >
            {contacts.slice(0, 4).map((link) => {
              const { visual, href, isDiscordCopy, handleClick } = renderLinkAction(
                link,
                interactive,
                onCopySuccess,
                onNavigatePath
              );
              const Icon = visual.Icon;
              return (
                <a
                  key={link.id}
                  href={isDiscordCopy ? '#copy' : href || '#'}
                  target={!isDiscordCopy && href && !href.startsWith('/') ? '_blank' : undefined}
                  rel={!isDiscordCopy && href && !href.startsWith('/') ? 'noreferrer' : undefined}
                  onClick={handleClick}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors hover:border-[var(--accent-border)] cursor-pointer max-w-full"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textMain }}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: visual.color }} />
                  <span className="truncate">{link.value || link.label}</span>
                  {isDiscordCopy ? (
                    <Copy className="w-3 h-3 shrink-0 opacity-60" />
                  ) : (
                    <ArrowUpRight className="w-3 h-3 shrink-0 opacity-60" />
                  )}
                </a>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 2. SHOWCASE (Full-bleed adaptive 1 / 2 / 4 photos)
  if (tile.type === 'showcase') {
    const picked: Photo[] = [];
    for (const pid of tile.photoIds || []) {
      const p = photoMap.get(pid);
      if (p) picked.push(p);
    }
    const maxPhotos = size === '1x1' ? 1 : size === '2x1' ? 2 : 4;
    const shown = (picked.length > 0 ? picked : data.photos).slice(0, maxPhotos);

    if (shown.length === 0) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
          <ImageIcon className="w-6 h-6" style={{ color: 'var(--muted)' }} />
          <span className="text-xs" style={{ color: 'var(--muted)' }}>
            Выбери фото в настройках плитки
          </span>
        </div>
      );
    }

    const gridCls =
      shown.length === 1
        ? 'grid-cols-1 grid-rows-1'
        : size === '4x1'
          ? 'grid-cols-2 sm:grid-cols-4 grid-rows-2 sm:grid-rows-1'
          : size === '2x1'
            ? 'grid-cols-2 grid-rows-1'
            : shown.length === 2
              ? 'grid-cols-2 grid-rows-1'
              : 'grid-cols-2 grid-rows-2';

    return (
      <div className="relative w-full h-full overflow-hidden">
        <div className={`grid ${gridCls} gap-1 w-full h-full`}>
          {shown.map((photo, idx) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => interactive && onOpenPhotoById(photo.id)}
              className={`group/img relative w-full h-full overflow-hidden ${
                shown.length === 3 && idx === 0 && size === '2x2' ? 'col-span-2' : ''
              } ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
              style={{ backgroundColor: 'var(--surface-2)' }}
            >
              <img
                src={shown.length === 1 ? photo.mediumUrl : photo.thumbUrl}
                alt={photo.title}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover block transition-transform duration-300 group-hover/img:scale-[1.04]"
              />
            </button>
          ))}
        </div>
        {tile.title && (
          <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[11px] font-medium text-white/95">
            {tile.title}
          </div>
        )}
      </div>
    );
  }

  // 3. RANDOM PHOTO
  if (tile.type === 'random') {
    return (
      <RandomPhotoTile
        tile={tile}
        photos={data.photos}
        size={size}
        isOwner={isOwner}
        interactive={interactive}
        onOpenPhotoById={onOpenPhotoById}
        onToggleFavorite={onToggleFavorite}
      />
    );
  }

  // 4. LINKS (2x2 clean grid or 1x1 icon squares)
  if (tile.type === 'links') {
    const links = tile.links || [];
    const maxItems = size === '2x2' ? 6 : 4;
    const shown = links.slice(0, maxItems);

    if (size === '1x1') {
      return (
        <div className="relative z-10 w-full h-full flex flex-col justify-between gap-2">
          <div className="text-xs font-semibold truncate" style={{ color: textMain }}>
            {tile.title || 'Ссылки'}
          </div>
          <div className="grid grid-cols-2 gap-1.5 flex-1">
            {shown.slice(0, 4).map((link) => {
              const { visual, href, isDiscordCopy, handleClick } = renderLinkAction(
                link,
                interactive,
                onCopySuccess,
                onNavigatePath
              );
              const Icon = visual.Icon;
              return (
                <a
                  key={link.id}
                  href={isDiscordCopy ? '#copy' : href || '#'}
                  target={!isDiscordCopy && href && !href.startsWith('/') ? '_blank' : undefined}
                  rel={!isDiscordCopy && href && !href.startsWith('/') ? 'noreferrer' : undefined}
                  onClick={handleClick}
                  title={`${link.label}${link.value ? `: ${link.value}` : ''}`}
                  className="rounded-xl border flex flex-col items-center justify-center gap-1 p-1.5 transition-colors hover:border-[var(--accent-border)] cursor-pointer min-w-0"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                >
                  <Icon className="w-4 h-4 shrink-0" style={{ color: visual.color }} />
                  <span className="text-[10px] font-medium truncate max-w-full" style={{ color: textMain }}>
                    {link.label}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <h2 className="text-xs sm:text-sm font-semibold truncate" style={{ color: textMain }}>
            {tile.title || 'Ссылки'}
          </h2>
        </div>
        {shown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Добавь ссылки в настройках
          </div>
        ) : (
          <div className="grid grid-cols-2 auto-rows-fr gap-2 flex-1 min-h-0">
            {shown.map((link) => {
              const { visual, href, isDiscordCopy, handleClick } = renderLinkAction(
                link,
                interactive,
                onCopySuccess,
                onNavigatePath
              );
              const Icon = visual.Icon;
              return (
                <a
                  key={link.id}
                  href={isDiscordCopy ? '#copy' : href || '#'}
                  target={!isDiscordCopy && href && !href.startsWith('/') ? '_blank' : undefined}
                  rel={!isDiscordCopy && href && !href.startsWith('/') ? 'noreferrer' : undefined}
                  onClick={handleClick}
                  className="group/lnk rounded-xl border px-2.5 py-2 flex items-center gap-2 min-w-0 transition-colors hover:border-[var(--accent-border)] cursor-pointer"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: visual.bg, color: visual.color }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold truncate leading-tight" style={{ color: textMain }}>
                      {link.label}
                    </span>
                    {link.value && (
                      <span className="block text-[11px] truncate leading-tight mt-0.5" style={{ color: textMuted }}>
                        {link.value}
                      </span>
                    )}
                  </span>
                  {isDiscordCopy ? (
                    <Copy className="w-3 h-3 shrink-0 opacity-50 group-hover/lnk:opacity-100" style={{ color: textMuted }} />
                  ) : (
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover/lnk:opacity-100" style={{ color: textMuted }} />
                  )}
                </a>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 5. STATS (Live gallery counters)
  if (tile.type === 'stats') {
    const items = (tile.statsItems || []).map((it) => {
      let val = it.value;
      let path: string | null = null;
      if (it.autoKey === 'photos') {
        val = String(data.photosCount);
        path = '/';
      } else if (it.autoKey === 'albums') {
        val = String(data.albumsCount);
        path = '/albums';
      } else if (it.autoKey === 'people') {
        val = String(data.peopleCount);
        path = '/search';
      } else if (it.autoKey === 'events') {
        val = String(data.events.length);
        path = '/about/events';
      }
      return { ...it, resolvedValue: val, path };
    });

    const colsCls = size === '4x1' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2';
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5">
        {tile.title && size !== '1x1' && (
          <h2 className="text-xs sm:text-sm font-semibold shrink-0" style={{ color: textMain }}>
            {tile.title}
          </h2>
        )}
        <div className={`grid ${colsCls} auto-rows-fr gap-2 flex-1 min-h-0`}>
          {items.slice(0, 4).map((it) => (
            <button
              key={it.id}
              type="button"
              disabled={!interactive || !it.path}
              onClick={() => interactive && it.path && onNavigatePath(it.path)}
              className={`rounded-xl border px-3 py-2 flex flex-col justify-center text-left transition-colors min-w-0 ${
                interactive && it.path ? 'cursor-pointer hover:border-[var(--accent-border)]' : 'cursor-default'
              }`}
              style={{ backgroundColor: chipBg, borderColor: chipBorder }}
            >
              <div
                className={`${
                  size === '1x1' ? 'text-base' : size === '4x1' || size === '2x2' ? 'text-2xl' : 'text-lg'
                } font-bold font-mono tabular-nums leading-none truncate`}
                style={{ color: textMain }}
              >
                {it.resolvedValue}
              </div>
              <div className="text-[11px] truncate mt-1" style={{ color: textMuted }}>
                {it.label}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 6. CHARACTER
  if (tile.type === 'character') {
    const img = tile.customImageUrl || data.about.suitPhotos[0] || data.about.refSheetUrl || data.about.avatarUrl;
    const name = tile.title || data.about.fursuiter?.characterName || 'Персонаж';
    const sub = tile.text || data.about.fursuiter?.species || data.about.fursuiter?.maker || '';
    const palette = (data.about.palette || []).slice(0, 5);

    if (size === '1x1') {
      return (
        <button
          type="button"
          onClick={() => interactive && onOpenFursuitPage()}
          className={`group/ch relative w-full h-full rounded-[14px] overflow-hidden text-left ${
            interactive ? 'cursor-pointer' : 'cursor-default'
          }`}
          style={{ backgroundColor: chipBg }}
        >
          {img ? (
            <img
              src={img}
              alt={name}
              className="w-full h-full object-cover block transition-transform duration-300 group-hover/ch:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <PawPrint className="w-7 h-7" style={{ color: textMuted }} />
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
          <div className="absolute inset-x-2.5 bottom-2.5 space-y-1">
            <div className="text-xs font-semibold text-white truncate">{name}</div>
            {palette.length > 0 && (
              <div className="flex items-center gap-1">
                {palette.map((hex, i) => (
                  <span
                    key={`${hex}-${i}`}
                    className="w-3 h-3 rounded-full border border-white/30"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            )}
          </div>
        </button>
      );
    }

    if (size === '2x2') {
      return (
        <div
          onClick={() => interactive && onOpenFursuitPage()}
          className={`group/ch relative z-10 w-full h-full flex flex-col gap-3 ${interactive ? 'cursor-pointer' : ''}`}
        >
          <div
            className="flex-1 min-h-0 rounded-2xl overflow-hidden border relative"
            style={{ backgroundColor: chipBg, borderColor: chipBorder }}
          >
            {img ? (
              <img
                src={img}
                alt={name}
                className="w-full h-full object-cover block transition-transform duration-300 group-hover/ch:scale-[1.03]"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <PawPrint className="w-8 h-8" style={{ color: textMuted }} />
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate" style={{ color: textMain }}>
                {name}
              </div>
              {sub && (
                <div className="text-xs truncate" style={{ color: textMuted }}>
                  {sub}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {palette.length > 0 && (
                <div className="flex items-center -space-x-1">
                  {palette.map((hex, i) => (
                    <span
                      key={`${hex}-${i}`}
                      className="w-4 h-4 rounded-full border-2"
                      style={{ backgroundColor: hex, borderColor: 'var(--surface)' }}
                    />
                  ))}
                </div>
              )}
              <span
                className="w-7 h-7 rounded-full border flex items-center justify-center"
                style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textMain }}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>
      );
    }

    // 2x1 horizontal card
    return (
      <div
        onClick={() => interactive && onOpenFursuitPage()}
        className={`group/ch relative z-10 w-full h-full flex items-center gap-3.5 ${interactive ? 'cursor-pointer' : ''}`}
      >
        <div
          className="h-full aspect-square rounded-2xl overflow-hidden border shrink-0 flex items-center justify-center"
          style={{ backgroundColor: chipBg, borderColor: chipBorder }}
        >
          {img ? (
            <img
              src={img}
              alt={name}
              className="w-full h-full object-cover block transition-transform duration-300 group-hover/ch:scale-[1.04]"
            />
          ) : (
            <PawPrint className="w-6 h-6" style={{ color: textMuted }} />
          )}
        </div>
        <div className="min-w-0 flex-1 flex flex-col justify-between h-full py-0.5">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold truncate" style={{ color: textMain }}>
                {name}
              </h2>
              <ArrowUpRight className="w-4 h-4 shrink-0" style={{ color: textMuted }} />
            </div>
            {sub && (
              <p className="text-xs line-clamp-2" style={{ color: textMuted }}>
                {sub}
              </p>
            )}
          </div>
          {palette.length > 0 && (
            <div className="flex items-center gap-1.5 pt-1">
              {palette.map((hex, i) => (
                <span
                  key={`${hex}-${i}`}
                  className="w-4 h-4 rounded-full border"
                  style={{ backgroundColor: hex, borderColor: chipBorder }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 7. WITH-ME (Photos with me + submit CTA)
  if (tile.type === 'with-me') {
    const maxThumbs = size === '4x1' ? 5 : size === '2x2' ? 4 : 3;
    const list = data.photosWithMe.slice(0, maxThumbs);
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => interactive && onOpenAboutPhotos()}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold truncate cursor-pointer hover:text-[var(--accent)] transition-colors"
            style={{ color: textMain }}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{tile.title || 'Фото со мной'}</span>
            {data.photosWithMe.length > 0 && (
              <span className="text-[11px] font-mono font-normal" style={{ color: textMuted }}>
                {data.photosWithMe.length}
              </span>
            )}
          </button>
          {interactive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSubmitWithMe();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer shrink-0 transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Upload className="w-3 h-3" />
              <span>{tile.buttonLabel || 'Прислать'}</span>
            </button>
          )}
        </div>

        {list.length === 0 ? (
          <button
            type="button"
            onClick={() => interactive && onOpenSubmitWithMe()}
            className="flex-1 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 text-xs cursor-pointer"
            style={{ borderColor: chipBorder, color: textMuted }}
          >
            <span>Пока нет кадров — можно прислать первый</span>
          </button>
        ) : (
          <div
            onClick={() => interactive && onOpenAboutPhotos()}
            className={`grid ${
              size === '2x2' ? 'grid-cols-2 grid-rows-2' : size === '4x1' ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-3'
            } gap-1.5 flex-1 min-h-0 ${interactive ? 'cursor-pointer' : ''}`}
          >
            {list.map((item) => (
              <div
                key={item.id}
                className="rounded-xl overflow-hidden border h-full"
                style={{ backgroundColor: chipBg, borderColor: chipBorder }}
              >
                <img src={item.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover block" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 8. EVENTS
  if (tile.type === 'events') {
    const upcoming = data.events.filter((e) => !e.isPast);
    const ordered = upcoming.length > 0 ? [...upcoming, ...data.events.filter((e) => e.isPast)] : data.events;
    const maxItems = size === '1x1' ? 1 : size === '2x2' ? 4 : 2;
    const shown = ordered.slice(0, maxItems);

    return (
      <div
        onClick={() => interactive && onOpenAboutEvents()}
        className={`relative z-10 w-full h-full flex flex-col gap-2.5 ${interactive ? 'cursor-pointer' : ''}`}
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <h2 className="text-xs sm:text-sm font-semibold truncate" style={{ color: textMain }}>
              {tile.title || 'Ивенты'}
            </h2>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" style={{ color: textMuted }} />
        </div>

        {shown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Пока нет ивентов
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col justify-start gap-2">
            {shown.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 min-w-0"
                style={{
                  backgroundColor: !ev.isPast ? 'var(--accent-soft)' : chipBg,
                  borderColor: !ev.isPast ? 'var(--accent-border)' : chipBorder,
                }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate" style={{ color: textMain }}>
                    {ev.title}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: textMuted }}>
                    {[ev.dateLabel, size !== '1x1' ? ev.location : ''].filter(Boolean).join(' · ')}
                  </div>
                </div>
                {!ev.isPast && size !== '1x1' && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Скоро
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 9. ALBUMS
  if (tile.type === 'albums') {
    const maxItems = size === '4x1' ? 4 : size === '2x2' ? 5 : 2;
    const shown = data.albums.slice(0, maxItems);

    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => interactive && onNavigatePath('/albums')}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold truncate cursor-pointer hover:text-[var(--accent)]"
            style={{ color: textMain }}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span>{tile.title || 'Альбомы'}</span>
          </button>
          <span className="text-[11px] font-mono" style={{ color: textMuted }}>
            {data.albumsCount}
          </span>
        </div>

        {shown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Альбомов пока нет
          </div>
        ) : size === '4x1' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 min-h-0">
            {shown.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => interactive && onOpenAlbumById(alb.id)}
                className="group/alb relative rounded-xl overflow-hidden border text-left cursor-pointer"
                style={{ backgroundColor: chipBg, borderColor: chipBorder }}
              >
                {alb.coverUrl ? (
                  <img
                    src={alb.coverUrl}
                    alt={alb.name}
                    loading="lazy"
                    className="w-full h-full object-cover block transition-transform duration-300 group-hover/alb:scale-105"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <FolderOpen className="w-5 h-5" style={{ color: textMuted }} />
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent" />
                <div className="absolute inset-x-2 bottom-1.5 flex items-end justify-between gap-1">
                  <span className="text-[11px] font-semibold text-white truncate">{alb.name}</span>
                  <span className="text-[10px] font-mono text-white/80 shrink-0">{alb.photoCount}</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col justify-start gap-2">
            {shown.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => interactive && onOpenAlbumById(alb.id)}
                className="rounded-xl border px-2.5 py-1.5 flex items-center gap-2.5 text-left transition-colors hover:border-[var(--accent-border)] cursor-pointer min-w-0"
                style={{ backgroundColor: chipBg, borderColor: chipBorder }}
              >
                <div
                  className="w-8 h-8 rounded-lg overflow-hidden shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: 'var(--surface)' }}
                >
                  {alb.coverUrl ? (
                    <img src={alb.coverUrl} alt="" loading="lazy" className="w-full h-full object-cover block" />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5" style={{ color: textMuted }} />
                  )}
                </div>
                <span className="text-xs font-medium truncate flex-1" style={{ color: textMain }}>
                  {alb.name}
                </span>
                <span className="text-[11px] font-mono shrink-0" style={{ color: textMuted }}>
                  {alb.photoCount}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 10. GEAR
  if (tile.type === 'gear') {
    const items = tile.items || [];
    const maxItems = size === '2x2' ? 6 : size === '2x1' ? 3 : 2;
    const shown = items.slice(0, maxItems);

    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5">
        <div className="flex items-center gap-1.5 shrink-0">
          <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <h2 className="text-xs sm:text-sm font-semibold truncate" style={{ color: textMain }}>
            {tile.title || 'Техника'}
          </h2>
        </div>

        {shown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Список пуст
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col justify-start gap-2">
            {shown.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                style={{ backgroundColor: chipBg, borderColor: chipBorder }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate" style={{ color: textMain }}>
                    {item.label}
                  </div>
                  {item.sub && size === '2x2' && (
                    <div className="text-[11px] truncate mt-0.5" style={{ color: textMuted }}>
                      {item.sub}
                    </div>
                  )}
                </div>
                {item.value && size !== '1x1' && (
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0"
                    style={{ backgroundColor: 'var(--surface)', color: textMuted }}
                  >
                    {item.value}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 11. TEXT NOTE
  if (tile.type === 'text') {
    const btnHref = resolveHref(tile.buttonUrl || '');
    const clampCls = size === '2x2' ? 'line-clamp-8' : size === '1x1' ? 'line-clamp-4' : 'line-clamp-3';
    return (
      <div className="relative z-10 w-full h-full flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5 min-w-0">
          {tile.title && (
            <h2 className="text-xs sm:text-sm font-semibold truncate" style={{ color: textMain }}>
              {tile.title}
            </h2>
          )}
          {tile.text && (
            <p className={`text-xs sm:text-[13px] leading-relaxed whitespace-pre-line ${clampCls}`} style={{ color: textSub }}>
              {tile.text}
            </p>
          )}
        </div>
        {tile.buttonLabel && btnHref && (
          <div>
            <a
              href={btnHref}
              target={btnHref.startsWith('/') ? undefined : '_blank'}
              rel={btnHref.startsWith('/') ? undefined : 'noreferrer'}
              onClick={(e) => {
                if (!interactive) {
                  e.preventDefault();
                  return;
                }
                if (btnHref.startsWith('/')) {
                  e.preventDefault();
                  onNavigatePath(btnHref);
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <span>{tile.buttonLabel}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </div>
    );
  }

  // 12. CUSTOM MODULAR TILE
  return (
    <CustomTileContent
      tile={tile}
      photos={data.photos}
      interactive={interactive}
      onOpenPhotoById={onOpenPhotoById}
      onNavigatePath={onNavigatePath}
    />
  );
}
