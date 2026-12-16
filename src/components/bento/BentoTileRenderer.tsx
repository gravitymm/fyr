import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture,
  ArrowUpRight,
  Calendar,
  Camera,
  Code2,
  Copy,
  Flame,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Move,
  PawPrint,
  Play,
  Send,
  Share2,
  Shuffle,
  Sparkles,
  Tv,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import type {
  BentoImagePosition,
  BentoLinkItem,
  BentoPhotoFocus,
  BentoStatusColor,
  BentoTile,
  Photo,
} from '../../../shared/types';
import { CustomTileContent } from '../CustomTileBuilderModal';
import { type BentoDataset, resolveHref } from './bentoGrid12';
import { BentoMiniMap } from './BentoMiniMap';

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

function BlinkIcon({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <path d="M12 21s-6.5-5.2-6.5-10.5a6.5 6.5 0 1 1 13 0C18.5 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="13" cy="9.6" r="0.85" fill="#0f1116" stroke="none" />
    </svg>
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
  if (c.includes('объект') || c.includes('lens') || c.includes('mm') || c.includes('фикс') || c.includes('зум')) {
    return { Icon: Aperture, bg: 'rgba(139, 92, 246, 0.14)', color: '#a78bfa' };
  }
  if (c.includes('камер') || c.includes('camera') || c.includes('body') || c.includes('туш')) {
    return { Icon: Camera, bg: 'rgba(94, 142, 255, 0.16)', color: '#60a5fa' };
  }
  if (c.includes('свет') || c.includes('вспыш') || c.includes('flash') || c.includes('led')) {
    return { Icon: Zap, bg: 'rgba(251, 191, 36, 0.15)', color: '#fbbf24' };
  }
  return { Icon: Layers, bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8' };
}

export function getLinkVisual(link: BentoLinkItem) {
  const hay = `${link.label} ${link.url} ${link.value}`.toLowerCase();
  if (hay.includes('blink') || hay.includes('блинк')) {
    return { Icon: BlinkIcon, bg: 'rgba(163, 230, 53, 0.16)', color: '#a3e635', isCopy: false };
  }
  if (hay.includes('telegram') || hay.includes('t.me')) {
    return { Icon: Send, bg: 'rgba(56, 189, 248, 0.14)', color: '#38bdf8', isCopy: false };
  }
  if (hay.includes('discord')) {
    return { Icon: MessageCircle, bg: 'rgba(129, 140, 248, 0.16)', color: '#818cf8', isCopy: true };
  }
  if (hay.includes('vk.com') || /\bvk\b|вк/.test(hay)) {
    return { Icon: Share2, bg: 'rgba(59, 130, 246, 0.16)', color: '#60a5fa', isCopy: false };
  }
  if (hay.includes('boosty')) {
    return { Icon: Flame, bg: 'rgba(249, 115, 22, 0.16)', color: '#fb923c', isCopy: false };
  }
  if (hay.includes('furaffinity') || /\bfa\b/.test(hay)) {
    return { Icon: PawPrint, bg: 'rgba(251, 191, 36, 0.15)', color: '#fbbf24', isCopy: false };
  }
  if (hay.includes('youtube') || hay.includes('youtu.be')) {
    return { Icon: Play, bg: 'rgba(248, 113, 113, 0.15)', color: '#f87171', isCopy: false };
  }
  if (hay.includes('twitch')) {
    return { Icon: Tv, bg: 'rgba(168, 85, 247, 0.16)', color: '#c084fc', isCopy: false };
  }
  if (hay.includes('github')) {
    return { Icon: Code2, bg: 'rgba(148, 163, 184, 0.16)', color: '#cbd5e1', isCopy: false };
  }
  if (hay.includes('twitter') || hay.includes('x.com')) {
    return { Icon: Share2, bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8', isCopy: false };
  }
  if (hay.includes('mail') || (hay.includes('@') && hay.includes('.'))) {
    return { Icon: Mail, bg: 'rgba(251, 191, 36, 0.14)', color: '#fbbf24', isCopy: false };
  }
  return { Icon: Globe, bg: 'var(--accent-soft)', color: 'var(--accent)', isCopy: false };
}

const STATUS_DOT_STYLES: Record<BentoStatusColor, { dot: string; glow: string }> = {
  green: { dot: '#22c55e', glow: 'rgba(34, 197, 94, 0.25)' },
  amber: { dot: '#f59e0b', glow: 'rgba(245, 158, 11, 0.25)' },
  blue: { dot: '#5e8eff', glow: 'rgba(94, 142, 255, 0.25)' },
  rose: { dot: '#f43f5e', glow: 'rgba(244, 63, 94, 0.25)' },
  gray: { dot: '#94a3b8', glow: 'rgba(148, 163, 184, 0.22)' },
};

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
        <div className="pointer-events-none absolute top-3 right-3 px-2 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-[10px] font-mono text-white flex items-center gap-1">
          <Move className="w-3 h-3" />
          <span>{panning ? `${focus.x}% · ${focus.y}%` : 'Тяни'}</span>
        </div>
      )}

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
          {tile.w >= 4 && (photo.place || photo.camera) && (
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
  const chipBg = darkSurface ? 'rgba(255,255,255,0.12)' : 'var(--surface-2)';
  const chipBorder = darkSurface ? 'rgba(255,255,255,0.18)' : 'var(--border)';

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
    const avatarSrc = tile.avatarDataUrl || data.about.avatarUrl;
    const displayName = tile.displayName || data.about.displayName || 'Фыр Фыр';
    const bio = tile.bio ?? data.about.bio ?? '';
    const contacts = tile.showContacts === false ? [] : tile.links || [];
    const horizontalBanner = isWideW && tile.h <= 2;
    const isHeroBanner = isWideW && tile.h >= 2;
    const avatarFocus = getPhotoFocus(tile, 'main');
    const showStatsStrip = tile.showStats !== false && !isCompactH && (isHeroBanner || tile.h >= 3);

    const quickStats = showStatsStrip
      ? [
          { key: 'photos', count: data.photosCount, label: 'фото', path: '/', Icon: ImageIcon },
          { key: 'albums', count: data.albumsCount, label: 'альбомов', path: '/albums', Icon: FolderOpen },
          { key: 'people', count: data.peopleCount, label: 'людей', path: '/search', Icon: Users },
          { key: 'events', count: data.events.length, label: 'ивентов', path: '/about/events', Icon: Calendar },
        ].filter((s) => s.count > 0)
      : [];

    return (
      <div
        className={`relative z-10 w-full h-full flex ${
          horizontalBanner
            ? isCompactH
              ? 'flex-row items-center justify-between gap-4 px-1'
              : 'flex-row items-center justify-between gap-6 lg:gap-8 px-1 sm:px-3'
            : 'flex-col justify-between gap-3'
        }`}
      >
        {/* Subtle ambient accent glow so wide profile cards feel rich, not flat */}
        {!darkSurface && tile.tone === 'default' && !isCompactH && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -left-16 w-72 h-72 rounded-full blur-3xl opacity-[0.09]"
            style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 70%)' }}
          />
        )}

        <div
          className={`relative flex ${
            !isMobile && tile.w <= 5 && tile.h >= 3
              ? 'flex-col items-start gap-3'
              : isHeroBanner
                ? 'items-center gap-5 lg:gap-6'
                : 'items-center gap-3.5'
          } min-w-0 flex-1`}
        >
          <div
            onPointerDown={onPhotoPan && avatarSrc ? (e) => startPan(e, 'main') : undefined}
            className={`relative ${
              isCompactH
                ? 'w-12 h-12 rounded-xl'
                : isHeroBanner
                  ? 'w-20 h-20 md:w-24 md:h-24 lg:w-28 lg:h-28 rounded-[22px] shadow-lg'
                  : 'w-14 h-14 rounded-2xl'
            } overflow-hidden border shrink-0 flex items-center justify-center ${
              onPhotoPan && avatarSrc ? 'cursor-grab active:cursor-grabbing select-none touch-none' : ''
            }`}
            style={{ backgroundColor: chipBg, borderColor: chipBorder }}
          >
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={displayName}
                draggable={false}
                style={{ objectPosition: `${avatarFocus.x}% ${avatarFocus.y}%` }}
                className="w-full h-full object-cover block"
              />
            ) : (
              <span
                className={`${isHeroBanner ? 'text-3xl' : 'text-xl'} font-bold`}
                style={{ color: textMuted }}
              >
                {displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1
                className={`${
                  isCompactH
                    ? 'text-base sm:text-lg'
                    : isHeroBanner
                      ? 'text-xl sm:text-2xl lg:text-[26px]'
                      : 'text-base sm:text-lg'
                } font-bold tracking-tight truncate leading-tight`}
                style={{ color: textMain }}
              >
                {displayName}
              </h1>
              {tile.tagline && (
                <span
                  className="text-[11px] font-medium px-2.5 py-0.5 rounded-full border truncate max-w-full"
                  style={{
                    backgroundColor: darkSurface ? 'rgba(255,255,255,0.14)' : 'var(--accent-soft)',
                    borderColor: darkSurface ? 'rgba(255,255,255,0.22)' : 'var(--accent-border)',
                    color: darkSurface ? '#ffffff' : 'var(--accent)',
                  }}
                >
                  {tile.tagline}
                </span>
              )}
            </div>

            {bio && (
              <p
                className={`${
                  isHeroBanner ? 'text-[13px] sm:text-sm max-w-2xl' : 'text-xs sm:text-[13px]'
                } leading-relaxed ${
                  isCompactH ? 'line-clamp-1' : tile.h <= 2 ? 'line-clamp-2' : 'line-clamp-5'
                }`}
                style={{ color: textSub }}
              >
                {bio}
              </p>
            )}

            {quickStats.length > 0 && (
              <div className="flex items-center flex-wrap gap-1.5 pt-1">
                {quickStats.map((st) => {
                  const StatIcon = st.Icon;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      disabled={!interactive}
                      onClick={() => interactive && onNavigatePath(st.path)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] transition-colors ${
                        interactive ? 'cursor-pointer hover:border-[var(--accent-border)]' : 'cursor-default'
                      }`}
                      style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textSub }}
                    >
                      <StatIcon className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} />
                      <span className="font-mono font-semibold tabular-nums" style={{ color: textMain }}>
                        {st.count}
                      </span>
                      <span style={{ color: textMuted }}>{st.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {contacts.length > 0 && (
          <div
            className={
              horizontalBanner
                ? isCompactH
                  ? 'flex items-center gap-1.5 shrink-0'
                  : 'flex flex-col justify-center gap-2 shrink-0 lg:border-l lg:pl-7'
                : 'flex flex-col gap-1.5 w-full'
            }
            style={horizontalBanner && !isCompactH ? { borderColor: chipBorder } : undefined}
          >
            {!isCompactH && tile.contactsTitle && (
              <div
                className="text-[10px] font-semibold uppercase tracking-wider px-0.5"
                style={{ color: textMuted }}
              >
                {tile.contactsTitle}
              </div>
            )}

            <div
              className={
                horizontalBanner
                  ? isCompactH
                    ? 'flex items-center gap-1.5'
                    : contacts.length >= 2
                      ? 'grid grid-cols-2 gap-2 w-full sm:w-auto'
                      : 'flex items-center justify-end'
                  : 'grid grid-cols-1 sm:grid-cols-2 gap-1.5 w-full'
              }
            >
              {contacts.slice(0, isCompactH ? 3 : 4).map((link) => {
                const { visual, href, isDiscordCopy, handleClick } = renderLinkAction(
                  link,
                  interactive,
                  onCopySuccess,
                  onNavigatePath
                );
                const Icon = visual.Icon;
                const primaryLabel = (link.label || '').trim() || link.value || 'Ссылка';
                const subValue = (link.value || '').trim();
                const showSub = Boolean(subValue && subValue !== primaryLabel);

                return (
                  <a
                    key={link.id}
                    href={isDiscordCopy ? '#copy' : href || '#'}
                    target={!isDiscordCopy && href && !href.startsWith('/') ? '_blank' : undefined}
                    rel={!isDiscordCopy && href && !href.startsWith('/') ? 'noreferrer' : undefined}
                    onClick={handleClick}
                    className={`group/clnk inline-flex items-center justify-between gap-2.5 ${
                      isHeroBanner ? 'px-3 py-2.5 min-w-[178px] lg:min-w-[196px]' : 'px-2.5 py-1.5'
                    } rounded-xl border transition-colors hover:border-[var(--accent-border)] cursor-pointer min-w-0`}
                    style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textMain }}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`${
                          isCompactH ? 'w-6 h-6' : 'w-8 h-8'
                        } rounded-lg flex items-center justify-center shrink-0`}
                        style={{ backgroundColor: visual.bg, color: visual.color }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold truncate leading-tight" style={{ color: textMain }}>
                          {primaryLabel}
                        </span>
                        {showSub && (
                          <span className="block text-[11px] truncate leading-tight mt-0.5" style={{ color: textMuted }}>
                            {subValue}
                          </span>
                        )}
                      </span>
                    </span>
                    {isDiscordCopy ? (
                      <Copy className="w-3 h-3 shrink-0 opacity-50 group-hover/clnk:opacity-100" />
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover/clnk:opacity-100" />
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>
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
                    className={`pointer-events-none absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-[10px] font-mono text-white inline-flex items-center gap-1 transition-opacity ${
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
            <span className="text-xs font-semibold shrink-0 mr-1" style={{ color: textMain }}>
              {tile.title}
            </span>
          )}
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            {links.map((link) => {
              const { visual, href, isDiscordCopy, handleClick } = renderLinkAction(
                link,
                interactive,
                onCopySuccess,
                onNavigatePath
              );
              const Icon = visual.Icon;
              const primaryLabel = (link.label || '').trim() || link.value || 'Ссылка';
              const subValue = (link.value || '').trim();
              const showSub = Boolean(subValue && subValue !== primaryLabel);

              return (
                <a
                  key={link.id}
                  href={isDiscordCopy ? '#copy' : href || '#'}
                  target={!isDiscordCopy && href && !href.startsWith('/') ? '_blank' : undefined}
                  rel={!isDiscordCopy && href && !href.startsWith('/') ? 'noreferrer' : undefined}
                  onClick={handleClick}
                  title={`${primaryLabel}${showSub ? `: ${subValue}` : ''}`}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border shrink-0 transition-colors hover:border-[var(--accent-border)] cursor-pointer"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder, color: textMain }}
                >
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: visual.bg, color: visual.color }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 max-w-[140px]">
                    <span className="block text-xs font-semibold truncate leading-tight" style={{ color: textMain }}>
                      {primaryLabel}
                    </span>
                    {showSub && (
                      <span className="block text-[10px] truncate leading-tight mt-0.5" style={{ color: textMuted }}>
                        {subValue}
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

    const useTwoCols = isMobile || tile.w >= 4;
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5 min-h-0">
        {tile.title && (
          <h2 className="text-xs sm:text-sm font-semibold shrink-0 truncate" style={{ color: textMain }}>
            {tile.title}
          </h2>
        )}
        {links.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs" style={{ color: textMuted }}>
            Добавь ссылки в настройках
          </div>
        ) : (
          <AutoFitBox
            disabled={isMobile}
            depsKey={`${tile.w}x${tile.h}-${links.length}-${links.map((l) => l.label + l.value).join('|')}`}
          >
            <div className={`grid ${useTwoCols ? 'grid-cols-2' : 'grid-cols-1'} auto-rows-max content-start gap-2`}>
              {links.map((link) => {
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
                    className="group/lnk rounded-xl border px-2.5 py-2 flex items-center gap-2 min-w-0 overflow-hidden transition-colors hover:border-[var(--accent-border)] cursor-pointer"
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
          </AutoFitBox>
        )}
      </div>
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
          <span className="text-[11px] uppercase tracking-wider font-semibold truncate" style={{ color: textMuted }}>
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
          <div className="inline-flex items-center gap-1 text-[11px] truncate" style={{ color: textMuted }}>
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
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold truncate cursor-pointer hover:text-[var(--accent)]"
            style={{ color: textMain }}
          >
            <Users className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{tile.title || 'Люди и сьюты'}</span>
          </button>
          <span className="text-[11px] font-mono shrink-0" style={{ color: textMuted }}>
            {data.peopleCount}
          </span>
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
                  className={`group/sub relative rounded-xl overflow-hidden border text-left aspect-square ${
                    interactive ? 'cursor-pointer hover:border-[var(--accent-border)]' : 'cursor-default'
                  }`}
                  style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                >
                  {sub.coverCropUrl && (
                    <img
                      src={sub.coverCropUrl}
                      alt={sub.name || 'Персонаж'}
                      loading="lazy"
                      className="w-full h-full object-cover block transition-transform duration-300 group-hover/sub:scale-105"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />
                  <div className="absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1">
                    <span className="text-[10px] font-semibold text-white truncate">{sub.name || 'без имени'}</span>
                    <span className="text-[9px] font-mono text-white/80 shrink-0">{sub.photoCount}</span>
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

    const colsCls = !isMobile && (tile.w >= 8 || isCompactH) ? 'grid-cols-4' : 'grid-cols-2';
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2 min-h-0">
        {tile.title && !isCompactH && (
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
              className={`rounded-xl border px-3 py-1.5 flex flex-col justify-center text-left transition-colors min-w-0 ${
                interactive && it.path ? 'cursor-pointer hover:border-[var(--accent-border)]' : 'cursor-default'
              }`}
              style={{ backgroundColor: chipBg, borderColor: chipBorder }}
            >
              <div
                className={`${isCompactH || isNarrowW ? 'text-base' : 'text-xl'} font-bold font-mono tabular-nums leading-none truncate`}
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
              <div className="pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-[10px] font-mono text-white inline-flex items-center gap-1">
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

  // 10. WITH-ME
  if (tile.type === 'with-me') {
    const maxThumbs = isWideW ? 5 : tile.h >= 3 ? 4 : 3;
    const list = data.photosWithMe.slice(0, maxThumbs);
    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-2.5 min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => interactive && onOpenAboutPhotos()}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold truncate cursor-pointer hover:text-[var(--accent)]"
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
            className="flex-1 rounded-xl border border-dashed flex items-center justify-center text-xs cursor-pointer"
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
                      className={`group/wm relative rounded-xl overflow-hidden border w-full h-full ${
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
                          className={`pointer-events-none absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-[10px] font-mono text-white inline-flex items-center gap-1 transition-opacity ${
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
          <AutoFitBox disabled={isMobile} depsKey={`${tile.w}x${tile.h}-${shown.length}`}>
            <div className="flex flex-col justify-start gap-2">
              {shown.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 min-w-0 shrink-0"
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
                      {[ev.dateLabel, !isNarrowW ? ev.location : ''].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {!ev.isPast && !isNarrowW && (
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
        ) : isWideW && tile.h <= 2 ? (
          <div className="grid grid-cols-4 gap-2 flex-1 min-h-0">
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
          <AutoFitBox disabled={isMobile} depsKey={`${tile.w}x${tile.h}-${shown.length}`}>
            <div className="flex flex-col justify-start gap-2">
              {shown.map((alb) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => interactive && onOpenAlbumById(alb.id)}
                  className="rounded-xl border px-2.5 py-1.5 flex items-center gap-2.5 text-left transition-colors hover:border-[var(--accent-border)] cursor-pointer min-w-0 shrink-0"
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
          </AutoFitBox>
        )}
      </div>
    );
  }

  // 13. GEAR (Mini-tiles grid by default, optional compact list mode)
  if (tile.type === 'gear') {
    const items = tile.items || [];
    const useGrid = (tile.gearLayout ?? 'grid') === 'grid' && (isMobile || tile.w >= 4);
    const gridCols = !isMobile && tile.w >= 9 ? 3 : 2;

    return (
      <div className="relative z-10 w-full h-full flex flex-col gap-3 min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <h2 className="text-xs sm:text-sm font-semibold truncate" style={{ color: textMain }}>
              {tile.title || 'Техника'}
            </h2>
          </div>
          {items.length > 0 && (
            <span className="text-[11px] font-mono shrink-0" style={{ color: textMuted }}>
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
                    className={`rounded-xl border p-2.5 flex flex-col gap-1.5 min-w-0 overflow-hidden ${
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
                          className="px-2 py-0.5 rounded-md text-[10px] font-medium truncate"
                          style={{ backgroundColor: 'var(--surface)', color: textMuted }}
                        >
                          {item.value}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div
                        className="text-xs font-semibold leading-snug line-clamp-2 break-words"
                        style={{ color: textMain }}
                      >
                        {item.label}
                      </div>
                      {item.sub && (
                        <div
                          className="text-[11px] leading-snug line-clamp-2 break-words"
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
                  className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2 min-w-0 shrink-0"
                  style={{ backgroundColor: chipBg, borderColor: chipBorder }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate" style={{ color: textMain }}>
                      {item.label}
                    </div>
                    {item.sub && (
                      <div className="text-[11px] truncate mt-0.5" style={{ color: textMuted }}>
                        {item.sub}
                      </div>
                    )}
                  </div>
                  {item.value && !isNarrowW && (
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
              <h2 className="text-xs sm:text-sm font-semibold truncate" style={{ color: textMain }}>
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
