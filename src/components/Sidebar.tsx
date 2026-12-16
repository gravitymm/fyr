import { useState } from 'react';
import {
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Link2,
  Lock,
  MapPin,
  MoreHorizontal,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSlidingIndicator } from '../utils/useSlidingIndicator';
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
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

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

  const mobileSheetItems: Array<{
    id: GallerySection;
    label: string;
    icon: typeof Heart;
    count?: number;
  }> = [
    { id: 'favorites', label: 'избранное', icon: Heart, count: counts.favorites },
    ...ownerItems,
  ];

  const isMobileMoreActive =
    isOwner && (section === 'favorites' || section === 'private' || section === 'shares' || section === 'trash');

  const desktopNav = useSlidingIndicator(section, [isOwner, hidePrivate]);
  const mobileActiveKey = isMobileMoreActive || mobileMoreOpen ? '__more__' : section;
  const mobileNav = useSlidingIndicator(mobileActiveKey, [isOwner]);

  function handleNavClick(e: React.MouseEvent, id: GallerySection) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setMobileMoreOpen(false);
    onSelectSection(id);
  }

  const renderLink = (item: { id: GallerySection; label: string; icon: typeof Search; count?: number }) => {
    const Icon = item.icon;
    const active = section === item.id;
    return (
      <a
        key={item.id}
        ref={desktopNav.registerItem(item.id)}
        href={SECTION_PATHS[item.id]}
        onClick={(e) => handleNavClick(e, item.id)}
        className={`relative z-10 w-full flex items-center justify-between gap-2.5 pl-5 pr-4 py-2.5 rounded-r-full rounded-l-none text-[13.5px] transition-colors cursor-pointer border-y border-r border-l-0 border-transparent ${
          active ? 'font-semibold' : 'hover:bg-[var(--surface-hover)]'
        }`}
        style={{
          color: active ? 'var(--text)' : 'var(--text-2)',
        }}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className="w-4 h-4 shrink-0 transition-colors"
            style={{ color: active ? 'var(--accent)' : 'var(--muted)' }}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {typeof item.count === 'number' && item.count > 0 && (
          <span
            className="text-[11px] font-mono tabular-nums transition-colors"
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
      {/* Desktop Left-Edge Flush Sidebar with sliding active pill */}
      <aside
        className="hidden md:flex flex-col w-52 shrink-0 border-r sticky top-14 h-[calc(100vh-3.5rem)] pl-0 pr-3 py-4 gap-1 overflow-y-auto select-none"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--bg)',
        }}
      >
        <div ref={desktopNav.containerRef} className="relative flex flex-col">
          {desktopNav.rect.ready && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 rounded-r-full rounded-l-none border-y border-r border-l-0"
              style={{
                transform: `translate3d(${desktopNav.rect.x}px, ${desktopNav.rect.y}px, 0)`,
                width: `${desktopNav.rect.width}px`,
                height: `${desktopNav.rect.height}px`,
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                transition: desktopNav.rect.animated
                  ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), height 240ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'none',
              }}
            />
          )}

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
        </div>
      </aside>

      {/* Mobile "Ещё" Bottom Sheet (gives owner 1-tap access to избранное, скрытое, ссылки, корзина) */}
      {mobileMoreOpen && isOwner && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl border-t p-4 pb-safe-4 space-y-2 animate-fade-in shadow-2xl"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex items-center justify-between px-1 pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
              <span className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                Разделы галереи
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Закрыть меню"
                className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 pb-2">
              {mobileSheetItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <a
                    key={item.id}
                    href={SECTION_PATHS[item.id]}
                    onClick={(e) => handleNavClick(e, item.id)}
                    className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl border text-xs font-medium transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent)',
                          }
                        : {
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text)',
                          }
                    }
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="text-[11px] font-mono tabular-nums opacity-75">{item.count}</span>
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-xl px-1 pt-1 pb-safe-1"
        style={{
          backgroundColor: 'var(--header-bg)',
          borderColor: 'var(--border)',
        }}
        aria-label="Мобильная навигация галереи"
      >
        <div ref={mobileNav.containerRef} className="relative h-14 flex items-center justify-around">
          {mobileNav.rect.ready && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 rounded-full"
              style={{
                transform: `translate3d(${mobileNav.rect.x}px, ${mobileNav.rect.y}px, 0)`,
                width: `${mobileNav.rect.width}px`,
                height: `${mobileNav.rect.height}px`,
                backgroundColor: 'var(--accent-soft)',
                transition: mobileNav.rect.animated
                  ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'none',
              }}
            />
          )}
          {[
            { id: 'search' as GallerySection, label: 'поиск', icon: Search },
            { id: 'all' as GallerySection, label: 'фото', icon: ImageIcon },
            { id: 'albums' as GallerySection, label: 'альбомы', icon: FolderOpen },
            { id: 'map' as GallerySection, label: 'карта', icon: MapPin },
            ...(!isOwner ? [{ id: 'favorites' as GallerySection, label: 'избранное', icon: Heart }] : []),
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <a
                key={item.id}
                href={SECTION_PATHS[item.id]}
                onClick={(e) => handleNavClick(e, item.id)}
                className="relative z-10 flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10.5px] cursor-pointer transition-colors"
                style={{
                  color: active ? 'var(--accent)' : 'var(--muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                <span ref={mobileNav.registerItem(item.id)} className="px-3 py-1 rounded-full">
                  <Icon className="w-4 h-4" />
                </span>
                <span>{item.label}</span>
              </a>
            );
          })}

          {isOwner && (
            <button
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              aria-label="Ещё разделы"
              aria-expanded={mobileMoreOpen}
              className="relative z-10 flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10.5px] cursor-pointer transition-colors"
              style={{
                color: isMobileMoreActive || mobileMoreOpen ? 'var(--accent)' : 'var(--muted)',
                fontWeight: isMobileMoreActive || mobileMoreOpen ? 600 : 400,
              }}
            >
              <span ref={mobileNav.registerItem('__more__')} className="px-3 py-1 rounded-full">
                <MoreHorizontal className="w-4 h-4" />
              </span>
              <span>ещё</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
