import {
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Link2,
  Lock,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import type { GalleryCounts } from '../../shared/types';

export type GallerySection =
  | 'all'
  | 'favorites'
  | 'albums'
  | 'map'
  | 'search'
  | 'private'
  | 'shares'
  | 'trash';

const SECTION_PATHS: Record<GallerySection, string> = {
  all: '/photos',
  favorites: '/favorites',
  albums: '/albums',
  map: '/map',
  search: '/search',
  private: '/private',
  shares: '/shares',
  trash: '/trash',
};

interface SidebarProps {
  section: GallerySection;
  onSelectSection: (section: GallerySection) => void;
  counts: GalleryCounts;
  isOwner: boolean;
  hidePrivate?: boolean;
}

export function Sidebar({
  section,
  onSelectSection,
  counts,
  isOwner,
  hidePrivate = false,
}: SidebarProps) {
  const primaryItems: Array<{
    id: GallerySection;
    label: string;
    icon: typeof ImageIcon;
    count?: number;
  }> = [
    { id: 'search', label: 'поиск', icon: Search },
    { id: 'all', label: 'фото', icon: ImageIcon, count: counts.all },
    { id: 'albums', label: 'альбомы', icon: FolderOpen, count: counts.albums },
    { id: 'map', label: 'карта', icon: MapPin, count: counts.map > 0 ? counts.map : undefined },
    { id: 'favorites', label: 'избранное', icon: Heart, count: counts.favorites },
  ];

  const ownerItems: Array<{
    id: GallerySection;
    label: string;
    icon: typeof Lock;
    count?: number;
  }> = [
    ...(!hidePrivate
      ? [{ id: 'private' as GallerySection, label: 'скрытое', icon: Lock, count: counts.private ?? 0 }]
      : []),
    { id: 'shares', label: 'ссылки', icon: Link2, count: counts.shares ?? 0 },
    { id: 'trash', label: 'корзина', icon: Trash2, count: counts.trash ?? 0 },
  ];

  function handleNavClick(e: React.MouseEvent, id: GallerySection) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSelectSection(id);
  }

  const renderLink = (item: { id: GallerySection; label: string; icon: typeof Search; count?: number }) => {
    const Icon = item.icon;
    const active = section === item.id;
    return (
      <a
        key={item.id}
        href={SECTION_PATHS[item.id]}
        onClick={(e) => handleNavClick(e, item.id)}
        className={`w-full flex items-center justify-between gap-2.5 pl-5 pr-4 py-2.5 rounded-r-full rounded-l-none text-[13.5px] transition-colors cursor-pointer ${
          active
            ? 'border-y border-r border-l-0 font-semibold'
            : 'border-y border-r border-l-0 border-transparent hover:bg-[var(--surface-hover)]'
        }`}
        style={
          active
            ? {
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text)',
              }
            : {
                backgroundColor: 'transparent',
                color: 'var(--text-2)',
              }
        }
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className="w-4 h-4 shrink-0"
            style={{ color: active ? 'var(--accent)' : 'var(--muted)' }}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {typeof item.count === 'number' && item.count > 0 && (
          <span
            className="text-[11px] font-mono tabular-nums"
            style={{ color: active ? 'var(--accent)' : 'var(--muted)' }}
          >
            {item.count}
          </span>
        )}
      </a>
    );
  };

  return (
    <>
      {/* Desktop Left-Edge Flush Sidebar */}
      <aside
        className="hidden md:flex flex-col w-52 shrink-0 border-r sticky top-14 h-[calc(100vh-3.5rem)] pl-0 pr-3 py-4 gap-1 overflow-y-auto select-none"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--bg)',
        }}
      >
        <nav className="space-y-1" aria-label="Разделы галереи">
          {primaryItems.map(renderLink)}
        </nav>

        {isOwner && ownerItems.length > 0 && (
          <>
            <div className="my-3 h-px ml-4 mr-1" style={{ backgroundColor: 'var(--border)' }} />
            <nav className="space-y-1" aria-label="Разделы владельца">
              {ownerItems.map(renderLink)}
            </nav>
          </>
        )}
      </aside>

      {/* Mobile Bottom Nav */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t backdrop-blur-xl px-2 flex items-center justify-around"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
        aria-label="Мобильная навигация галереи"
      >
        {[
          { id: 'search' as GallerySection, label: 'поиск', icon: Search },
          { id: 'all' as GallerySection, label: 'фото', icon: ImageIcon },
          { id: 'albums' as GallerySection, label: 'альбомы', icon: FolderOpen },
          { id: 'map' as GallerySection, label: 'карта', icon: MapPin },
          isOwner
            ? { id: 'trash' as GallerySection, label: 'корзина', icon: Trash2 }
            : { id: 'favorites' as GallerySection, label: 'избранное', icon: Heart },
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <a
              key={item.id}
              href={SECTION_PATHS[item.id]}
              onClick={(e) => handleNavClick(e, item.id)}
              className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10px] cursor-pointer"
              style={{
                color: active ? 'var(--accent)' : 'var(--muted)',
                fontWeight: active ? 600 : 400,
              }}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>
    </>
  );
}
