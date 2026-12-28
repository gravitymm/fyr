import { useState } from 'react';
import type { BentoImagePosition, BentoPhotoFocus, BentoTile, Photo } from '../../../shared/types';
import { ContactsPanel, GearBento, ProfileHero, StatsBento, WithMePanel, resolveStats } from '../about/AboutTiles';
import type { BentoDataset } from './bentoGrid12';
import { BentoMiniMap } from './BentoMiniMap';
import { CustomTile, RandomTile, ShowcaseTile } from './photoTiles';
import { AlbumsTile, CharacterTile, EventsTile, GearTile, LinksTile, PeopleTile, STATUS_COLORS, StatsTile, StatusTile, TextTile, WithMeTile } from './tiles';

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

/** Контакты крупно, как в макете; на телефоне всегда списком. */
const isBigLinks = (tile: BentoTile, isMobile: boolean) =>
  isMobile || (tile.w >= 4 && tile.h >= 3 && (tile.links || []).length > 0 && (tile.links || []).length <= 4);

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
  const own = (tile.type === 'stats' || tile.type === 'gear') && large && (tile.type === 'stats' || Boolean(tile.items?.length));
  const accent = tile.tone === 'accent';
  const hero = tile.type === 'events' || tile.type === 'character';
  // Большие контакты держат свой отступ на странице, остальные плитки считают его сами
  const padded = tile.type === 'links' && isBigLinks(tile, isMobile);
  const base = accent ? 'var(--md-secondary-container)' : 'var(--md-surface-container-high)';

  let background = base;
  if (own) background = 'transparent';
  else if (tile.type === 'profile') background = 'var(--md-primary-container)';
  else if (tile.tone === 'photo' && !fullBleed) background = '#0c1210';
  else if (tile.type === 'custom' && tile.customBgUrl) background = '#0c1210';
  else if (hero) background = accent ? 'var(--md-primary)' : 'var(--md-primary-container)';
  else if (tile.type === 'status') {
    background = `color-mix(in srgb, ${STATUS_COLORS[tile.statusColor || 'green'] || STATUS_COLORS.green} ${accent ? 34 : 14}%, var(--bt-status-base, var(--md-surface-container-high)))`;
  }

  const theme =
    tile.type === 'events'
      ? 'fyr-purple'
      : tile.type === 'albums'
        ? 'fyr-album-theme'
        : tile.type === 'people' || tile.type === 'character'
          ? 'fyr-blue'
          : '';
  return { fullBleed, className: `${padded ? 'p-5' : 'p-0'} ${theme}`, background };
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

  const pan = onPhotoPan ? startPan : undefined;
  const focusOf = (key: string) => getPhotoFocus(tile, key);
  const base = { tile, data, isMobile, isOwner, interactive };
  const large = isLargeTile(tile, isMobile);

  switch (tile.type) {
    case 'showcase':
      return <ShowcaseTile {...base} focusOf={focusOf} panningKey={panningKey} onPan={pan} onOpen={onOpenPhotoById} />;
    case 'random':
      return <RandomTile {...base} focusOf={focusOf} panning={panningKey !== null} onPan={pan} onOpen={onOpenPhotoById} onToggleFavorite={onToggleFavorite} />;
    case 'links': {
      const ctx = { interactive, onCopySuccess, onNavigatePath };
      return isBigLinks(tile, isMobile) ? <ContactsPanel tile={tile} isMobile={isMobile} {...ctx} /> : <LinksTile tile={tile} isOwner={isOwner} {...ctx} />;
    }
    case 'status':
      return <StatusTile tile={tile} isMobile={isMobile} />;
    case 'people':
      return <PeopleTile {...base} onOpenAll={() => onNavigatePath('/search')} onOpen={(id) => onNavigatePath(`/search/person/${encodeURIComponent(id)}`)} />;
    case 'map':
      return (
        <BentoMiniMap
          title={tile.title || 'Карта съёмок'}
          photos={data.photos}
          mapCount={data.mapCount}
          topPlaces={data.topPlaces}
          interactive={interactive}
          onOpenMap={() => onNavigatePath('/map')}
          onOpenPhotoById={onOpenPhotoById}
        />
      );
    case 'stats':
      return large ? (
        <StatsBento items={resolveStats(tile, data)} data={data} isMobile={isMobile} interactive={interactive} onNavigatePath={onNavigatePath} />
      ) : (
        <StatsTile {...base} onNavigatePath={onNavigatePath} />
      );
    case 'character':
      return <CharacterTile {...base} focus={focusOf('main')} panning={panningKey === 'main'} onPan={pan} onOpen={onOpenFursuitPage} />;
    case 'with-me':
      return large ? (
        <WithMePanel tile={tile} data={data} interactive={interactive} focusOf={focusOf} onPan={pan} onOpenAll={onOpenAboutPhotos} onOpenEvents={onOpenAboutEvents} onSubmit={onOpenSubmitWithMe} />
      ) : (
        <WithMeTile {...base} focusOf={focusOf} panningKey={panningKey} onPan={pan} onOpenAll={onOpenAboutPhotos} onSubmit={onOpenSubmitWithMe} />
      );
    case 'events':
      return <EventsTile {...base} onOpen={onOpenAboutEvents} />;
    case 'albums':
      return <AlbumsTile {...base} onOpenAll={() => onNavigatePath('/albums')} onOpenAlbum={onOpenAlbumById} />;
    case 'gear':
      return large && tile.items?.length ? <GearBento title={tile.title || 'Чем снимаю'} items={tile.items} isMobile={isMobile} /> : <GearTile {...base} />;
    case 'text':
      return <TextTile {...base} onNavigatePath={onNavigatePath} />;
    default:
      return <CustomTile {...base} onOpenPhotoById={onOpenPhotoById} onNavigatePath={onNavigatePath} />;
  }
}
