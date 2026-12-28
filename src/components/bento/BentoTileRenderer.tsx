import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Camera,
  FolderOpen,
  Heart,
  HeartFilled,
  Image as ImageIcon,
  Layers,
  MapPin,
  Move,
  PawPrint,
  Shuffle,
  Sparkles,
  Upload,
  Users,
} from '../about/glyphs';
import type {
  BentoImagePosition,
  BentoPhotoFocus,
  BentoStatusColor,
  BentoTile,
  Photo,
} from '../../../shared/types';
import { CustomTileContent } from '../CustomTileBuilderModal';
import { ContactsPanel, GearBento, ProfileHero, StatsBento, WithMePanel, resolveStats } from '../about/AboutTiles';
import { resolveLink } from '../about/links';
import { type BentoDataset, resolveHref } from './bentoGrid12';
import { BentoMiniMap } from './BentoMiniMap';
import { portraitUrl } from '../portrait';

function AutoFitBox({
  disabled,
  depsKey,
  className = '',
  children,
}: {
  disabled?: boolean;
  depsKey?: string | number;
  className?: string;
  children: ReactNode;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const inner = innerRef.current;
    const outer = outerRef.current;
    if (disabled || !outer || !inner) {
      if (inner) {
        inner.style.transform = 'none';
        inner.style.width = '100%';
      }
      setScale(1);
      return;
    }

    const recalc = () => {
      const availH = outer.clientHeight;
      const availW = outer.clientWidth;
      if (availH <= 4 || availW <= 4) return;

      inner.style.transform = 'none';
      inner.style.width = '100%';
      if (inner.scrollHeight <= availH + 1) {
        setScale(1);
        return;
      }

      let lo = 0.4;
      let hi = 1;
      let best = lo;
      for (let i = 0; i < 7; i += 1) {
        const mid = (lo + hi) / 2;
        inner.style.width = `${(100 / mid).toFixed(3)}%`;
        const scaledH = inner.scrollHeight * mid;
        if (scaledH <= availH + 0.5) {
          best = mid;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const finalScale = Math.max(0.4, Math.min(1, Math.floor(best * 1000) / 1000));
      inner.style.width = finalScale < 1 ? `${(100 / finalScale).toFixed(3)}%` : '100%';
      inner.style.transform = finalScale < 1 ? `scale(${finalScale})` : 'none';
      setScale(finalScale);
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(outer);
    return () => ro.disconnect();
  }, [disabled, depsKey]);

  return (
    <div
      ref={outerRef}
      className={`flex-1 min-h-0 overflow-hidden relative ${className}`}
    >
      <div
        ref={innerRef}
        style={{
          transformOrigin: 'top left',
          width: !disabled && scale < 1 ? `${(100 / scale).toFixed(3)}%` : '100%',
          transform: !disabled && scale < 1 ? `scale(${scale})` : 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
}

interface BentoTileRendererProps {
  tile: BentoTile;
  data: BentoDataset;
  isOwner: boolean;
  isMobile: boolean;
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
  onPhotoPan?: (photoKey: string, focus: BentoPhotoFocus) => void;
}

/** Крупный вид плитки из макета; на телефоне используется всегда. */
export function isLargeTile(tile: BentoTile, isMobile: boolean): boolean {
  if (tile.type === 'stats') return isMobile || (tile.w >= 4 && tile.h >= 3);
  if (tile.type === 'with-me') return isMobile || tile.h >= 3;
  if (tile.type === 'gear') return (tile.gearLayout ?? 'grid') === 'grid' && (isMobile || (tile.w >= 9 && tile.h >= 3));
  return false;
}

/** Подложка плитки: общая для страницы и предпросмотра в редакторе. */
export function getTileFrame(tile: BentoTile, isMobile: boolean): { className: string; background: string; fullBleed: boolean } {
  const large = isLargeTile(tile, isMobile);
  const fullBleed =
    tile.type === 'showcase' || tile.type === 'random' || tile.type === 'map' || (tile.type === 'with-me' && large);
  const own = (tile.type === 'stats' || tile.type === 'gear') && large;
  const compact = !isMobile && tile.h === 1;
  return {
    fullBleed,
    className: fullBleed || own || tile.type === 'profile' ? 'p-0' : compact ? 'p-4' : 'p-5',
    background: own
      ? 'transparent'
      : tile.type === 'profile'
        ? 'var(--md-primary-container)'
        : tile.tone === 'accent'
          ? 'var(--md-secondary-container)'
          : 'var(--md-surface-container-high)',
  };
}

export function getImagePosClass(pos?: BentoImagePosition): string {
  if (pos === 'top') return 'object-top';
  if (pos === 'bottom') return 'object-bottom';
  return 'object-center';
}

export function getPhotoFocus(tile: BentoTile, key: string): BentoPhotoFocus {
  const saved = tile.photoPositions?.[key];
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    return {
      x: Math.max(0, Math.min(100, Math.round(saved.x))),
      y: Math.max(0, Math.min(100, Math.round(saved.y))),
    };
  }
  if (tile.imagePosition === 'top') return { x: 50, y: 12 };
  if (tile.imagePosition === 'bottom') return { x: 50, y: 88 };
  return { x: 50, y: 50 };
}

export function getPhotoObjectPosition(tile: BentoTile, key: string): string {
  const f = getPhotoFocus(tile, key);
  return `${f.x}% ${f.y}%`;
}

function getGearVisual(category: string) {
  const c = (category || '').toLowerCase();
  const isCamera = c.includes('камер') || c.includes('camera') || c.includes('body') || c.includes('туш');
  return {
    Icon: isCamera ? Camera : Layers,
    bg: 'var(--md-secondary-container)',
    color: 'var(--md-on-secondary-container)',
  };
}

const STATUS_DOT_STYLES: Record<BentoStatusColor, { dot: string; glow: string }> = {
  green: { dot: '#22c55e', glow: 'rgba(34, 197, 94, 0.25)' },
  amber: { dot: '#f59e0b', glow: 'rgba(245, 158, 11, 0.25)' },
  blue: { dot: '#5e8eff', glow: 'rgba(94, 142, 255, 0.25)' },
  rose: { dot: '#f43f5e', glow: 'rgba(244, 63, 94, 0.25)' },
  gray: { dot: '#94a3b8', glow: 'rgba(148, 163, 184, 0.22)' },
};

function RandomPhotoTile({
  tile,
  photos,
  isOwner,
  interactive,
  onOpenPhotoById,
  onToggleFavorite,
  onPhotoPan,
}: {
  tile: BentoTile;
  photos: Photo[];
  isOwner: boolean;
  interactive: boolean;
  onOpenPhotoById: (id: string) => void;
  onToggleFavorite: (photo: Photo) => Promise<void>;
  onPhotoPan?: (photoKey: string, focus: BentoPhotoFocus) => void;
}) {
  const [idx, setIdx] = useState(() => (photos.length > 0 ? Math.floor(Math.random() * photos.length) : 0));
  const [panning, setPanning] = useState(false);
  const photo = photos.length > 0 ? photos[idx % photos.length] : null;

  function shuffle(e: React.MouseEvent) {
    e.stopPropagation();
    if (!interactive || photos.length <= 1) return;
    let next = Math.floor(Math.random() * photos.length);
    if (next === idx % photos.length) next = (next + 1) % photos.length;
    setIdx(next);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!onPhotoPan || !photo) return;
    e.preventDefault();
    e.stopPropagation();
    const box = e.currentTarget.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const base = getPhotoFocus(tile, photo.id);
    setPanning(true);

    function onMove(ev: PointerEvent) {
      const dx = ((ev.clientX - startX) / Math.max(1, box.width)) * 100;
      const dy = ((ev.clientY - startY) / Math.max(1, box.height)) * 100;
      onPhotoPan!(photo!.id, {
        x: Math.max(0, Math.min(100, Math.round(base.x - dx))),
        y: Math.max(0, Math.min(100, Math.round(base.y - dy))),
      });
    }
    function onUp() {
      setPanning(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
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

  const focus = getPhotoFocus(tile, photo.id);

  return (
    <div
      onClick={() => interactive && !onPhotoPan && onOpenPhotoById(photo.id)}
      onPointerDown={onPhotoPan ? handlePointerDown : undefined}
      className={`group/rnd relative w-full h-full overflow-hidden ${
        onPhotoPan ? 'cursor-grab active:cursor-grabbing select-none touch-none' : interactive ? 'cursor-pointer' : ''
      }`}
    >
      <img
        src={photo.mediumUrl}
        alt={photo.title}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
        className={`w-full h-full object-cover block transition-transform duration-500 ${
          onPhotoPan ? '' : 'group-hover/rnd:scale-[1.03]'
        }`}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent" />

      {onPhotoPan && (
        <div className="pointer-events-none absolute top-3 right-3 px-2 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-xs tabular-nums text-white flex items-center gap-1">
          <Move className="w-3 h-3" />
          <span>{panning ? `${focus.x}% · ${focus.y}%` : 'Тяни'}</span>
        </div>
      )}

      {tile.title && (
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[var(--md-surface)] text-sm font-medium text-[var(--md-on-surface)] truncate max-w-[60%]">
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
              className="w-10 h-10 rounded-full bg-[var(--md-surface)] flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
              style={{ color: photo.isFavorite ? 'var(--danger)' : 'var(--md-on-surface)' }}
            >
              {photo.isFavorite ? <HeartFilled className="w-4 h-4" /> : <Heart className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={shuffle}
            title="Другой кадр"
            aria-label="Случайный кадр"
            className="w-10 h-10 rounded-full bg-[var(--md-surface)] text-[var(--md-on-surface)] flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium text-white truncate drop-shadow">
            {photo.title || 'Без названия'}
          </div>
          {tile.w >= 4 && (photo.place || photo.camera) && (
            <div className="text-xs text-white/75 truncate drop-shadow">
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
  isMobile,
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
  onPhotoPan,
}: BentoTileRendererProps) {
  const [panningKey, setPanningKey] = useState<string | null>(null);
  const darkSurface = tile.tone === 'photo' || (tile.type === 'custom' && Boolean(tile.customBgUrl));
  const textMain = darkSurface ? '#ffffff' : 'var(--text)';
  const textSub = darkSurface ? 'rgba(255,255,255,0.82)' : 'var(--text-2)';
  const textMuted = darkSurface ? 'rgba(255,255,255,0.62)' : 'var(--muted)';
  const chipBg = darkSurface ? 'rgba(255,255,255,0.12)' : 'var(--md-surface-container-highest)';
  const chipBorder = 'transparent';

  const isCompactH = !isMobile && tile.h === 1;
  const isNarrowW = !isMobile && tile.w <= 4;
  const isWideW = !isMobile && tile.w >= 8;

  const photoMap = useMemo(() => {
    const m = new Map<string, Photo>();
    for (const p of data.photos) m.set(p.id, p);
    return m;
  }, [data.photos]);

  function startPan(e: React.PointerEvent<HTMLElement>, photoKey: string) {
    if (!onPhotoPan) return;
    e.preventDefault();
    e.stopPropagation();
    const box = e.currentTarget.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const base = getPhotoFocus(tile, photoKey);
    setPanningKey(photoKey);

    function onMove(ev: PointerEvent) {
      const dx = ((ev.clientX - startX) / Math.max(1, box.width)) * 100;
      const dy = ((ev.clientY - startY) / Math.max(1, box.height)) * 100;
      onPhotoPan!(photoKey, {
        x: Math.max(0, Math.min(100, Math.round(base.x - dx))),
        y: Math.max(0, Math.min(100, Math.round(base.y - dy))),
      });
    }
    function onUp() {
      setPanningKey(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  // 1. PROFILE
  if (tile.type === 'profile') {
    return (
      <ProfileHero
        tile={tile}
        data={data}
        isMobile={isMobile}
        focus={getPhotoFocus(tile, 'main')}
        onPan={onPhotoPan ? startPan : undefined}
        interactive={interactive}
        onCopySuccess={onCopySuccess}
        onNavigatePath={onNavigatePath}
      />
    );
  }

  // 2. SHOWCASE (Full-bleed 1 / 2 / 4 photos with per-photo drag-to-pan focal alignment)
  if (tile.type === 'showcase') {
    const picked: Photo[] = [];
    for (const pid of tile.photoIds || []) {
      const p = photoMap.get(pid);
      if (p) picked.push(p);
    }
    const maxPhotos = !isMobile && tile.w <= 3 ? 1 : !isMobile && tile.h <= 2 && tile.w <= 6 ? 2 : 4;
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
        : !isMobile && tile.w >= 8 && tile.h <= 2
          ? 'grid-cols-4 grid-rows-1'
          : shown.length === 2
            ? 'grid-cols-2 grid-rows-1'
            : 'grid-cols-2 grid-rows-2';

    return (
      <div className="relative w-full h-full overflow-hidden">
        <div className={`grid ${gridCls} gap-1.5 w-full h-full`}>
          {shown.map((photo, idx) => {
            const focus = getPhotoFocus(tile, photo.id);
            const isPanningThis = panningKey === photo.id;
            return (
              <div
                key={photo.id}
                role={!onPhotoPan && interactive ? 'button' : undefined}
                tabIndex={!onPhotoPan && interactive ? 0 : undefined}
                onClick={() => interactive && !onPhotoPan && onOpenPhotoById(photo.id)}
                onKeyDown={(e) => {
                  if (!onPhotoPan && interactive && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onOpenPhotoById(photo.id);
                  }
                }}
                onPointerDown={onPhotoPan ? (e) => startPan(e, photo.id) : undefined}
                className={`group/img relative w-full h-full overflow-hidden ${
                  shown.length === 3 && idx === 0 && !(!isMobile && tile.w >= 8 && tile.h <= 2) ? 'col-span-2' : ''
                } ${
                  onPhotoPan
                    ? 'cursor-grab active:cursor-grabbing select-none touch-none'
                    : interactive
                      ? 'cursor-pointer'
                      : 'cursor-default'
                }`}
                style={{ backgroundColor: 'var(--surface-2)' }}
              >
                <img
                  src={shown.length === 1 ? photo.mediumUrl : photo.thumbUrl}
                  alt={photo.title}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
                  className={`w-full h-full object-cover block transition-transform duration-300 ${
                    onPhotoPan ? '' : 'group-hover/img:scale-[1.04]'
                  }`}
                />
                {onPhotoPan && (
                  <div
                    className={`pointer-events-none absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-xs tabular-nums text-white inline-flex items-center gap-1 transition-opacity ${
                      isPanningThis ? 'opacity-100' : 'opacity-80 group-hover/img:opacity-100'
                    }`}
                  >
                    <Move className="w-2.5 h-2.5" />
                    <span>{isPanningThis ? `${focus.x}% · ${focus.y}%` : `#${idx + 1}`}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {tile.title && (
          <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[var(--md-surface)] text-sm font-medium text-[var(--md-on-surface)]">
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
        isOwner={isOwner}
        interactive={interactive}
        onOpenPhotoById={onOpenPhotoById}
        onToggleFavorite={onToggleFavorite}
        onPhotoPan={onPhotoPan}
      />
    );
  }

  // 4. LINKS (2x2 balanced grid or compact single-row chips when h === 1 — always shows name + tag!)
  if (tile.type === 'links') {
    const links = tile.links || [];

    if (isCompactH) {
      return (
        <div className="relative z-10 w-full h-full flex items-center gap-2 overflow-x-auto no-scrollbar">
          {tile.title && tile.w >= 5 && (
            <span className="text-sm font-medium shrink-0 mr-1" style={{ color: textMain }}>
              {tile.title}
            </span>
          )}
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            {links.map((link) => {
              const l = resolveLink(link, { interactive, onCopySuccess, onNavigatePath });
              const Icon = l.visual.Icon;

              return (
                <a
                  key={link.id}
                  {...l.anchorProps}
                  title={l.value ? `${l.label}: ${l.value}` : l.label}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-2xl border shrink-0 transition-colors hover:brightness-110 cursor-pointer"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textMain }}
                >
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: l.visual.bg, color: l.visual.color }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 max-w-[140px]">
                    <span className="block text-sm font-medium truncate leading-tight" style={{ color: textMain }}>
                      {l.label}
                    </span>
                    {l.value && (
                      <span className="block text-xs truncate leading-tight mt-0.5" style={{ color: textMuted }}>
                        {l.value}
                      </span>
                    )}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <ContactsPanel
        tile={tile}
        isMobile={isMobile}
        interactive={interactive}
        onCopySuccess={onCopySuccess}
        onNavigatePath={onNavigatePath}
      />
    );
  }

  // 5. NEW: STATUS TILE
  if (tile.type === 'status') {
    const colorKey: BentoStatusColor = tile.statusColor || 'green';
    const dotStyle = STATUS_DOT_STYLES[colorKey] || STATUS_DOT_STYLES.green;
    const statusText = tile.statusText || 'Открыт к съёмкам';

    return (
      <div className="relative z-10 w-full h-full flex flex-col justify-center gap-1.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="relative w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: dotStyle.dot, boxShadow: `0 0 0 4px ${dotStyle.glow}` }}
          />
          <span className="text-xs uppercase tracking-wider font-semibold truncate" style={{ color: textMuted }}>
            {tile.title || 'Статус'}
          </span>
        </div>
        <div className="text-sm sm:text-[15px] font-semibold leading-snug truncate" style={{ color: textMain }}>
          {statusText}
        </div>
        {(tile.statusLocation || tile.text) && !isCompactH && (
          <div className="space-y-0.5 min-w-0">
            {tile.statusLocation && (
              <div className="inline-flex items-center gap-1 text-xs truncate max-w-full" style={{ color: textSub }}>
                <MapPin className="w-3 h-3 shrink-0" style={{ color: dotStyle.dot }} />
                <span className="truncate">{tile.statusLocation}</span>
              </div>
            )}
            {tile.text && (
              <p className="text-xs line-clamp-2" style={{ color: textMuted }}>
                {tile.text}
              </p>
            )}
          </div>
        )}
        {tile.statusLocation && isCompactH && (
          <div className="inline-flex items-center gap-1 text-xs truncate" style={{ color: textMuted }}>
            <MapPin className="w-3 h-3 shrink-0" />
            <span className="truncate">{tile.statusLocation}</span>
          </div>
        )}
      </div>
    );
  }

  // 6. NEW: PEOPLE / FURSUITS TILE
  if (tile.type === 'people') {
    const customIds = tile.subjectIds || [];
    const byId = new Map(data.subjects.map((s) => [s.id, s]));
    const picked = customIds.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
    const fallback = data.subjects.filter((s) => (s.category || 'person') === 'person');
    const maxItems = !isMobile && tile.w >= 8 ? 8 : tile.h >= 3 ? 6 : 4;
    const shown = (picked.length > 0 ? picked : fallback).slice(0, maxItems);

    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5 min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => interactive && onNavigatePath('/search')}
            className="inline-flex items-center gap-1.5 font-brand text-[17px] truncate cursor-pointer hover:text-[var(--accent)]"
            style={{ color: textMain }}
          >
            <Users className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{tile.title || 'Часто в кадре'}</span>
          </button>
        </div>

        {shown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Персонажей пока нет
          </div>
        ) : (
          <AutoFitBox disabled={isMobile} depsKey={`${tile.w}x${tile.h}-${shown.length}`}>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.max(
                  1,
                  Math.min(shown.length, !isMobile && tile.w >= 8 ? 4 : isNarrowW ? 2 : 4)
                )}, minmax(0, 1fr))`,
              }}
            >
              {shown.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => interactive && onNavigatePath(`/search/person/${encodeURIComponent(sub.id)}`)}
                  className={`group/sub relative rounded-2xl overflow-hidden border text-left aspect-square ${
                    interactive ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
                  }`}
                  style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                >
                  {sub.coverCropUrl && (
                    <img
                      src={portraitUrl(sub.coverCropUrl)}
                      alt={sub.name || 'Персонаж'}
                      loading="lazy"
                      className="w-full h-full object-cover block transition-transform duration-300 group-hover/sub:scale-105"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />
                  <div className="absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1">
                    <span className="text-sm font-medium text-white truncate">{sub.name || 'без имени'}</span>
                    <span className="text-xs tabular-nums text-white/80 shrink-0">{sub.photoCount}</span>
                  </div>
                </button>
              ))}
            </div>
          </AutoFitBox>
        )}
      </div>
    );
  }

  // 7. NEW: MINI-MAP TILE (Real interactive Leaflet 2GIS map with photo pins)
  if (tile.type === 'map') {
    return (
      <BentoMiniMap
        title={tile.title || 'Карта съёмок'}
        photos={data.photos}
        mapCount={data.mapCount}
        topPlaces={data.topPlaces}
        interactive={interactive}
        isNarrowW={isNarrowW}
        onOpenMap={() => onNavigatePath('/map')}
        onOpenPhotoById={onOpenPhotoById}
      />
    );
  }

  // 8. STATS
  if (tile.type === 'stats') {
    const items = resolveStats(tile, data);
    if (isLargeTile(tile, isMobile)) {
      return <StatsBento items={items} data={data} isMobile={isMobile} interactive={interactive} onNavigatePath={onNavigatePath} />;
    }

    const colsCls = !isMobile && (tile.w >= 8 || isCompactH) ? 'grid-cols-4' : 'grid-cols-2';
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2 min-h-0">
        {tile.title && !isCompactH && (
          <h2 className="font-brand text-[17px] shrink-0" style={{ color: textMain }}>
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
              className={`rounded-2xl border px-3 py-1.5 flex flex-col justify-center text-left transition-colors min-w-0 ${
                interactive && it.path ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
              }`}
              style={{ backgroundColor: chipBg, borderColor: chipBorder }}
            >
              <div
                className={`${isCompactH || isNarrowW ? 'text-base' : 'text-xl'} font-brand tabular-nums leading-none truncate`}
                style={{ color: textMain }}
              >
                {it.value}
              </div>
              <div className="text-xs truncate mt-1" style={{ color: textMuted }}>
                {it.label}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 9. CHARACTER
  if (tile.type === 'character') {
    const img = tile.customImageUrl || data.about.suitPhotos[0] || data.about.refSheetUrl || data.about.avatarUrl;
    const name = tile.title || data.about.fursuiter?.characterName || 'Персонаж';
    const sub = tile.text || data.about.fursuiter?.species || data.about.fursuiter?.maker || '';
    const palette = (data.about.palette || []).slice(0, 5);
    const tallCard = !isMobile && tile.h >= 3;
    const focus = getPhotoFocus(tile, 'main');

    if (tallCard) {
      return (
        <div
          onClick={() => interactive && !onPhotoPan && onOpenFursuitPage()}
          className={`group/ch relative z-10 w-full h-full flex flex-col gap-3 ${interactive && !onPhotoPan ? 'cursor-pointer' : ''}`}
        >
          <div
            onPointerDown={onPhotoPan && img ? (e) => startPan(e, 'main') : undefined}
            className={`flex-1 min-h-0 rounded-2xl overflow-hidden border relative ${
              onPhotoPan && img ? 'cursor-grab active:cursor-grabbing select-none touch-none' : ''
            }`}
            style={{ backgroundColor: chipBg, borderColor: chipBorder }}
          >
            {img ? (
              <img
                src={img}
                alt={name}
                draggable={false}
                style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
                className={`w-full h-full object-cover block transition-transform duration-300 ${
                  onPhotoPan ? '' : 'group-hover/ch:scale-[1.03]'
                }`}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <PawPrint className="w-8 h-8" style={{ color: textMuted }} />
              </div>
            )}
            {onPhotoPan && img && (
              <div className="pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-xs tabular-nums text-white inline-flex items-center gap-1">
                <Move className="w-2.5 h-2.5" />
                <span>{panningKey === 'main' ? `${focus.x}% · ${focus.y}%` : 'Тяни'}</span>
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

    return (
      <div
        onClick={() => interactive && !onPhotoPan && onOpenFursuitPage()}
        className={`group/ch relative z-10 w-full h-full flex items-center gap-3.5 ${interactive && !onPhotoPan ? 'cursor-pointer' : ''}`}
      >
        <div
          onPointerDown={onPhotoPan && img ? (e) => startPan(e, 'main') : undefined}
          className={`relative h-full max-h-[160px] aspect-square rounded-2xl overflow-hidden border shrink-0 flex items-center justify-center ${
            onPhotoPan && img ? 'cursor-grab active:cursor-grabbing select-none touch-none' : ''
          }`}
          style={{ backgroundColor: chipBg, borderColor: chipBorder }}
        >
          {img ? (
            <img
              src={img}
              alt={name}
              draggable={false}
              style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
              className={`w-full h-full object-cover block transition-transform duration-300 ${
                onPhotoPan ? '' : 'group-hover/ch:scale-[1.04]'
              }`}
            />
          ) : (
            <PawPrint className="w-6 h-6" style={{ color: textMuted }} />
          )}
        </div>
        <div className="min-w-0 flex-1 flex flex-col justify-between h-full py-0.5">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-brand text-[17px] truncate" style={{ color: textMain }}>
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

  // 10. WITH-ME
  if (tile.type === 'with-me') {
    if (isLargeTile(tile, isMobile)) {
      return (
        <WithMePanel
          tile={tile}
          data={data}
          interactive={interactive}
          focusOf={(key) => getPhotoFocus(tile, key)}
          onPan={onPhotoPan ? startPan : undefined}
          onOpenAll={onOpenAboutPhotos}
          onOpenEvents={onOpenAboutEvents}
          onSubmit={onOpenSubmitWithMe}
        />
      );
    }
    const maxThumbs = isWideW ? 5 : tile.h >= 3 ? 4 : 3;
    const list = data.photosWithMe.slice(0, maxThumbs);
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5 min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => interactive && onOpenAboutPhotos()}
            className="inline-flex items-center gap-1.5 font-brand text-[17px] truncate cursor-pointer hover:text-[var(--accent)]"
            style={{ color: textMain }}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{tile.title || 'Фото со мной'}</span>
            {data.photosWithMe.length > 0 && (
              <span className="text-xs tabular-nums font-normal" style={{ color: textMuted }}>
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer shrink-0 transition-opacity hover:opacity-90"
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
            className="flex-1 rounded-2xl border border-dashed flex items-center justify-center text-xs cursor-pointer"
            style={{ borderColor: chipBorder, color: textMuted }}
          >
            Пока нет кадров — можно прислать первый
          </button>
        ) : (
          (() => {
            const useTwoRows = !isMobile && tile.h >= 3 && !isWideW && list.length >= 3;
            const withMeGridCls =
              list.length === 1
                ? 'grid-cols-1 grid-rows-1'
                : list.length === 2
                  ? 'grid-cols-2 grid-rows-1'
                  : list.length === 3
                    ? useTwoRows
                      ? 'grid-cols-2 grid-rows-2'
                      : 'grid-cols-3 grid-rows-1'
                    : list.length === 4
                      ? useTwoRows
                        ? 'grid-cols-2 grid-rows-2'
                        : 'grid-cols-4 grid-rows-1'
                      : 'grid-cols-5 grid-rows-1';

            return (
              <div
                onClick={() => interactive && !onPhotoPan && onOpenAboutPhotos()}
                className={`grid ${withMeGridCls} gap-2 flex-1 min-h-0 ${
                  interactive && !onPhotoPan ? 'cursor-pointer' : ''
                }`}
              >
                {list.map((item, idx) => {
                  const focus = getPhotoFocus(tile, item.id);
                  const isPanningThis = panningKey === item.id;
                  const spanTop = list.length === 3 && useTwoRows && idx === 0;
                  return (
                    <div
                      key={item.id}
                      onPointerDown={onPhotoPan ? (e) => startPan(e, item.id) : undefined}
                      className={`group/wm relative rounded-2xl overflow-hidden border w-full h-full ${
                        spanTop ? 'col-span-2' : ''
                      } ${onPhotoPan ? 'cursor-grab active:cursor-grabbing select-none touch-none' : ''}`}
                      style={{ backgroundColor: chipBg, borderColor: chipBorder, minHeight: '72px' }}
                    >
                      <img
                        src={list.length <= 2 ? item.mediumUrl || item.thumbUrl : item.thumbUrl}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
                        className={`w-full h-full object-cover block transition-transform duration-300 ${
                          onPhotoPan ? '' : 'group-hover/wm:scale-[1.03]'
                        }`}
                      />
                      {onPhotoPan && (
                        <div
                          className={`pointer-events-none absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-xs tabular-nums text-white inline-flex items-center gap-1 transition-opacity ${
                            isPanningThis ? 'opacity-100' : 'opacity-80 group-hover/wm:opacity-100'
                          }`}
                        >
                          <Move className="w-2.5 h-2.5" />
                          <span>{isPanningThis ? `${focus.x}% · ${focus.y}%` : `#${idx + 1}`}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()
        )}
      </div>
    );
  }

  // 11. EVENTS
  if (tile.type === 'events') {
    const upcoming = data.events.filter((e) => !e.isPast);
    const ordered = upcoming.length > 0 ? [...upcoming, ...data.events.filter((e) => e.isPast)] : data.events;
    const shown = ordered.slice(0, tile.h >= 3 ? 5 : 3);

    return (
      <div
        onClick={() => interactive && onOpenAboutEvents()}
        className={`relative z-10 w-full h-full flex flex-col gap-2.5 min-h-0 ${interactive ? 'cursor-pointer' : ''}`}
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <h2 className="font-brand text-[17px] truncate" style={{ color: textMain }}>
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
          <AutoFitBox disabled={isMobile} depsKey={`${tile.w}x${tile.h}-${shown.length}`}>
            <div className="flex flex-col justify-start gap-2">
              {shown.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border px-2.5 py-2 flex items-center justify-between gap-2 min-w-0 shrink-0"
                  style={{
                    backgroundColor: !ev.isPast ? 'var(--accent-soft)' : chipBg,
                    borderColor: !ev.isPast ? 'var(--accent-border)' : chipBorder,
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: textMain }}>
                      {ev.title}
                    </div>
                    <div className="text-xs truncate" style={{ color: textMuted }}>
                      {[ev.dateLabel, !isNarrowW ? ev.location : ''].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {!ev.isPast && !isNarrowW && (
                    <span
                      className="px-2 py-0.5 rounded-full text-xs font-medium shrink-0"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      Скоро
                    </span>
                  )}
                </div>
              ))}
            </div>
          </AutoFitBox>
        )}
      </div>
    );
  }

  // 12. ALBUMS
  if (tile.type === 'albums') {
    const shown = data.albums.slice(0, isWideW ? 4 : tile.h >= 3 ? 6 : 3);
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5 min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => interactive && onNavigatePath('/albums')}
            className="inline-flex items-center gap-1.5 font-brand text-[17px] truncate cursor-pointer hover:text-[var(--accent)]"
            style={{ color: textMain }}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span>{tile.title || 'Альбомы'}</span>
          </button>
          <span className="text-xs tabular-nums" style={{ color: textMuted }}>
            {data.albumsCount}
          </span>
        </div>

        {shown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Альбомов пока нет
          </div>
        ) : isWideW && tile.h <= 2 ? (
          <div className="grid grid-cols-4 gap-2 flex-1 min-h-0">
            {shown.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => interactive && onOpenAlbumById(alb.id)}
                className="group/alb relative rounded-2xl overflow-hidden border text-left cursor-pointer"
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
                  <span className="text-sm font-medium text-white truncate">{alb.name}</span>
                  <span className="text-xs tabular-nums text-white/80 shrink-0">{alb.photoCount}</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <AutoFitBox disabled={isMobile} depsKey={`${tile.w}x${tile.h}-${shown.length}`}>
            <div className="flex flex-col justify-start gap-2">
              {shown.map((alb) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => interactive && onOpenAlbumById(alb.id)}
                  className="rounded-2xl border px-2.5 py-1.5 flex items-center gap-2.5 text-left transition-colors hover:brightness-110 cursor-pointer min-w-0 shrink-0"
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
                  <span className="text-xs tabular-nums shrink-0" style={{ color: textMuted }}>
                    {alb.photoCount}
                  </span>
                </button>
              ))}
            </div>
          </AutoFitBox>
        )}
      </div>
    );
  }

  // 13. GEAR (Mini-tiles grid by default, optional compact list mode)
  if (tile.type === 'gear') {
    const items = tile.items || [];
    if (items.length > 0 && isLargeTile(tile, isMobile)) {
      return <GearBento title={tile.title || 'Чем снимаю'} items={items} isMobile={isMobile} />;
    }
    const useGrid = (tile.gearLayout ?? 'grid') === 'grid' && (isMobile || tile.w >= 4);
    const gridCols = !isMobile && tile.w >= 9 ? 3 : 2;

    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-3 min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <h2 className="font-brand text-[17px] truncate" style={{ color: textMain }}>
              {tile.title || 'Чем снимаю'}
            </h2>
          </div>
          {items.length > 0 && (
            <span className="text-xs tabular-nums shrink-0" style={{ color: textMuted }}>
              {items.length}
            </span>
          )}
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Список пуст
          </div>
        ) : useGrid ? (
          <AutoFitBox
            disabled={isMobile}
            depsKey={`grid-${tile.w}x${tile.h}-${items.map((i) => `${i.label}:${i.value}:${i.sub || ''}`).join('|')}`}
          >
            <div
              className={`grid ${
                gridCols === 3 ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
              } auto-rows-max content-start gap-2`}
            >
              {items.map((item, idx) => {
                const vis = getGearVisual(item.value);
                const Icon = vis.Icon;
                const spanFullRow = gridCols === 2 && items.length % 2 === 1 && idx === items.length - 1;
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-2.5 flex flex-col gap-1.5 min-w-0 overflow-hidden ${
                      spanFullRow ? 'sm:col-span-2' : ''
                    }`}
                    style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
                      <span
                        className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: vis.bg, color: vis.color }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      {item.value && (
                        <span
                          className="px-2 py-0.5 rounded-md text-xs font-medium truncate"
                          style={{ backgroundColor: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                        >
                          {item.value}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div
                        className="text-sm font-medium leading-snug line-clamp-2 break-words"
                        style={{ color: textMain }}
                      >
                        {item.label}
                      </div>
                      {item.sub && (
                        <div
                          className="text-xs leading-snug line-clamp-2 break-words"
                          style={{ color: textMuted }}
                        >
                          {item.sub}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </AutoFitBox>
        ) : (
          <AutoFitBox
            disabled={isMobile}
            depsKey={`list-${tile.w}x${tile.h}-${items.map((i) => `${i.label}:${i.value}:${i.sub || ''}`).join('|')}`}
          >
            <div className="flex flex-col justify-start gap-2">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border px-3 py-2 flex items-center justify-between gap-2 min-w-0 shrink-0"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: textMain }}>
                      {item.label}
                    </div>
                    {item.sub && (
                      <div className="text-xs truncate mt-0.5" style={{ color: textMuted }}>
                        {item.sub}
                      </div>
                    )}
                  </div>
                  {item.value && !isNarrowW && (
                    <span
                      className="px-2 py-0.5 rounded-md text-xs font-medium shrink-0"
                      style={{ backgroundColor: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                    >
                      {item.value}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </AutoFitBox>
        )}
      </div>
    );
  }

  // 14. TEXT NOTE
  if (tile.type === 'text') {
    const btnHref = resolveHref(tile.buttonUrl || '');
    return (
      <div className="relative z-10 w-full h-full flex flex-col justify-between gap-2.5 min-h-0">
        <AutoFitBox disabled={isMobile} depsKey={`${tile.w}x${tile.h}-${tile.title || ''}-${tile.text || ''}`}>
          <div className="space-y-1.5 min-w-0">
            {tile.title && (
              <h2 className="font-brand text-[17px] truncate" style={{ color: textMain }}>
                {tile.title}
              </h2>
            )}
            {tile.text && (
              <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-line" style={{ color: textSub }}>
                {tile.text}
              </p>
            )}
          </div>
        </AutoFitBox>
        {tile.buttonLabel && btnHref && (
          <div className="shrink-0">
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

  // 15. CUSTOM MODULAR TILE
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
