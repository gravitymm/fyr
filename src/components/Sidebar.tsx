import {
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Link2,
  Lock,
  MapPin,
  Search,
} from 'lucide-react';
import type { GalleryCounts } from '../../shared/types';

export type GallerySection = 'all' | 'favorites' | 'albums' | 'map' | 'search' | 'private' | 'shares';

const SECTION_PATHS: Record<GallerySection, string> = {
  all: '/photos',
  favorites: '/favorites',
  albums: '/albums',
  map: '/map',
  search: '/search',
  private: '/private',
  shares: '/shares',
};

interface SidebarProps {
  section: GallerySection;
  onSelectSection: (section: GallerySection) => void;
  counts: GalleryCounts;
  isOwner: boolean;
}

export function Sidebar({
  section,
  onSelectSection,
  counts,
  isOwner,
}: SidebarProps) {
  const navItems: Array<{
    id: GallerySection;
    label: string;
    icon: typeof ImageIcon;
    count?: number;
  }> = [
    { id: 'search', label: 'Поиск', icon: Search },
    { id: 'albums', label: 'Альбомы', icon: FolderOpen, count: counts.albums },
    { id: 'all', label: 'Все фото', icon: ImageIcon, count: counts.all },
    { id: 'favorites', label: 'Избранное', icon: Heart, count: counts.favorites },
    { id: 'map', label: 'Карта', icon: MapPin, count: counts.map },
  ];

  function handleNavClick(e: React.MouseEvent, id: GallerySection) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSelectSection(id);
  }

  return (
    <>
      {/* Desktop Floating Left Sidebar Rail */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col pl-4 pr-1 py-3 select-none sticky top-16 h-[calc(100vh-4rem)]">
        <div
          className="rounded-2xl border p-2.5 flex flex-col gap-2 shadow-sm"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          {/* Public Gallery Sections */}
          <nav className="space-y-0.5" aria-label="Разделы галереи">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <a
                  key={item.id}
                  href={SECTION_PATHS[item.id]}
                  onClick={(e) => handleNavClick(e, item.id)}
                  className="group relative w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--text)',
                          fontWeight: 500,
                        }
                      : { color: 'var(--text-secondary)' }
                  }
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.backgroundColor = 'var(--surface-2)';
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                  <span className="flex items-center gap-2.5 pl-1">
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={{ color: active ? 'var(--accent)' : 'var(--muted)' }}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md"
                      style={
                        active
                          ? { color: 'var(--accent)' }
                          : { color: 'var(--muted)' }
                      }
                    >
                      {item.count}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>

          {/* Owner-Only Section */}
          {isOwner && (
            <div className="pt-2 border-t space-y-0.5" style={{ borderColor: 'var(--border)' }}>
              <a
                href="/private"
                onClick={(e) => handleNavClick(e, 'private')}
                className="relative w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer"
                style={
                  section === 'private'
                    ? {
                        backgroundColor: 'var(--private-bg)',
                        color: 'var(--private-text)',
                        fontWeight: 500,
                      }
                    : { color: 'var(--text-secondary)' }
                }
                onMouseEnter={(e) => {
                  if (section !== 'private') e.currentTarget.style.backgroundColor = 'var(--surface-2)';
                }}
                onMouseLeave={(e) => {
                  if (section !== 'private') e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                {section === 'private' && (
                  <span
                    className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r-full"
                    style={{ backgroundColor: 'var(--private-border)' }}
                  />
                )}
                <span className="flex items-center gap-2.5 pl-1">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Приватные</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums px-1.5" style={{ color: 'var(--muted)' }}>
                  {counts.private ?? 0}
                </span>
              </a>

              <a
                href="/shares"
                onClick={(e) => handleNavClick(e, 'shares')}
                className="relative w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer"
                style={
                  section === 'shares'
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--text)',
                        fontWeight: 500,
                      }
                    : { color: 'var(--text-secondary)' }
                }
                onMouseEnter={(e) => {
                  if (section !== 'shares') e.currentTarget.style.backgroundColor = 'var(--surface-2)';
                }}
                onMouseLeave={(e) => {
                  if (section !== 'shares') e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                {section === 'shares' && (
                  <span
                    className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
                <span className="flex items-center gap-2.5 pl-1">
                  <Link2
                    className="w-4 h-4 shrink-0"
                    style={{ color: section === 'shares' ? 'var(--accent)' : 'var(--muted)' }}
                  />
                  <span>Ссылки</span>
                </span>
                <span
                  className="text-[11px] font-mono tabular-nums px-1.5"
                  style={{ color: section === 'shares' ? 'var(--accent)' : 'var(--muted)' }}
                >
                  {counts.shares ?? 0}
                </span>
              </a>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Floating Glass Bottom Dock */}
      <nav
        className="md:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl border px-1 py-1.5 flex items-center justify-around backdrop-blur-xl shadow-2xl"
        style={{ backgroundColor: 'var(--header-bg)', borderColor: 'var(--border-strong)' }}
        aria-label="Мобильная навигация галереи"
      >
        {[
          { id: 'albums' as GallerySection, label: 'Альбомы', icon: FolderOpen },
          { id: 'all' as GallerySection, label: 'Фото', icon: ImageIcon },
          { id: 'search' as GallerySection, label: 'Поиск', icon: Search },
          { id: 'map' as GallerySection, label: 'Карта', icon: MapPin },
          isOwner
            ? { id: 'private' as GallerySection, label: 'Личное', icon: Lock }
            : { id: 'favorites' as GallerySection, label: 'Лайки', icon: Heart },
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <a
              key={item.id}
              href={SECTION_PATHS[item.id]}
              onClick={(e) => handleNavClick(e, item.id)}
              className="flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl text-[10px] cursor-pointer transition-colors"
              style={{
                color: active ? 'var(--accent)' : 'var(--muted)',
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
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
