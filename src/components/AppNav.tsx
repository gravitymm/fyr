import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './m3/Icon';
import type { GalleryCounts } from '../../shared/types';

export type MainTab = 'gallery' | 'about';
export type AboutSubTab = 'overview' | 'fursuit' | 'photos' | 'events';
export type GallerySection =
  | 'home'
  | 'all'
  | 'favorites'
  | 'albums'
  | 'map'
  | 'search'
  | 'private'
  | 'shares'
  | 'trash';

type NavId = 'home' | 'photos' | 'albums' | 'map' | 'events' | 'fyr';

// Состав меню: порядок на компьютере и на телефоне меняется здесь.
const NAV: Record<NavId, { label: string; path: string; icon: IconName; iconActive: IconName }> = {
  home: { label: 'Главная', path: '/', icon: 'home', iconActive: 'homeFill' },
  photos: { label: 'Фото', path: '/photos', icon: 'image', iconActive: 'imageFill' },
  albums: { label: 'Альбомы', path: '/albums', icon: 'folder', iconActive: 'folderFill' },
  map: { label: 'Карта', path: '/map', icon: 'pin', iconActive: 'pinFill' },
  events: { label: 'Ивенты', path: '/about/events', icon: 'event', iconActive: 'eventFill' },
  fyr: { label: 'Фыр', path: '/about', icon: 'person', iconActive: 'personFill' },
};
const DESKTOP_NAV: NavId[] = ['home', 'photos', 'albums', 'map', 'events', 'fyr'];
const MOBILE_NAV: NavId[] = ['home', 'photos', 'albums', 'events', 'fyr'];

const ABOUT_TABS: Array<{ id: AboutSubTab; label: string; path: string }> = [
  { id: 'overview', label: 'Обзор', path: '/about' },
  { id: 'fursuit', label: 'Персонаж', path: '/about/fursuit' },
  { id: 'photos', label: 'Фото со мной', path: '/about/photos' },
  { id: 'events', label: 'Ивенты', path: '/about/events' },
];

function activeNav(tab: MainTab, sub: AboutSubTab, section: GallerySection, mobile: boolean): NavId | null {
  if (tab === 'about') return sub === 'events' ? 'events' : 'fyr';
  if (section === 'home') return 'home';
  if (section === 'albums') return 'albums';
  if (section === 'map') return mobile ? 'photos' : 'map';
  if (section === 'all' || section === 'favorites' || section === 'private') return 'photos';
  return null;
}

interface AppNavProps {
  tab: MainTab;
  aboutSubTab: AboutSubTab;
  section: GallerySection;
  counts: GalleryCounts;
  pendingWithMeCount: number;
  onNavigate: (path: string) => void;
  isOwner: boolean;
  hidePrivate: boolean;
  onToggleHidePrivate: () => void;
  onOpenUpload: () => void;
  onOpenHiddenAuth: () => void;
  onLogout: () => void;
  onOpenSearch: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  showExifOverlay: boolean;
  onToggleExifOverlay: () => void;
  onOpenShortcuts: () => void;
}

function plainClick(e: React.MouseEvent): boolean {
  return !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);
}

export function AppNav(props: AppNavProps) {
  const { tab, aboutSubTab, section, counts, isOwner, hidePrivate, onNavigate } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // Скрытый вход владельца: три нажатия подряд по «Главная» или по строке меню.
  const secretClicks = useRef(0);
  const secretTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function outside(e: PointerEvent) {
      const target = e.target as Element;
      if (menuRef.current?.contains(target) || target.closest?.('[data-menu-toggle]')) return;
      setMenuOpen(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', key);
    };
  }, [menuOpen]);

  function go(e: React.MouseEvent, path: string) {
    if (!plainClick(e)) return;
    e.preventDefault();
    setMenuOpen(false);
    onNavigate(path);
    if (path !== '/' || isOwner) return;
    secretClicks.current += 1;
    if (secretTimer.current) window.clearTimeout(secretTimer.current);
    if (secretClicks.current >= 3) {
      secretClicks.current = 0;
      props.onOpenHiddenAuth();
      return;
    }
    secretTimer.current = window.setTimeout(() => (secretClicks.current = 0), 900);
  }

  const renderItem = (id: NavId, mobile: boolean) => {
    const item = NAV[id];
    const active = activeNav(tab, aboutSubTab, section, mobile) === id;
    return (
      <a
        key={id}
        href={item.path}
        onClick={(e) => go(e, item.path)}
        aria-current={active ? 'page' : undefined}
        className={`group flex flex-col items-center gap-1 ${mobile ? 'flex-1 py-1.5' : 'w-full py-1.5'}`}
      >
        <span
          className={`relative h-8 w-14 rounded-full flex items-center justify-center ${
            active ? '' : 'group-hover:bg-[var(--surface-2)]'
          }`}
          style={{ color: active ? 'var(--md-on-secondary-container)' : 'var(--md-on-surface-variant)' }}
        >
          {active && (
            <span
              className="absolute inset-0 rounded-full"
              style={{
                background: 'var(--md-secondary-container)',
                viewTransitionName: mobile ? 'fyr-nav-pill-mobile' : 'fyr-nav-pill',
              }}
            />
          )}
          <span className="relative">
            <Icon name={active ? item.iconActive : item.icon} />
          </span>
        </span>
        <span
          className="text-xs font-medium tracking-wide"
          style={{ color: active ? 'var(--md-on-surface)' : 'var(--md-on-surface-variant)' }}
        >
          {item.label}
        </span>
      </a>
    );
  };

  const menuRow = (icon: IconName, label: string, onClick: () => void, trailing?: React.ReactNode) => (
    <button
      type="button"
      onClick={() => {
        setMenuOpen(false);
        onClick();
      }}
      className="w-full flex items-center gap-3 h-12 px-3 rounded-xl text-sm text-left cursor-pointer hover:bg-[var(--surface-hover)]"
      style={{ color: 'var(--text)' }}
    >
      <Icon name={icon} size={20} />
      <span className="flex-1 truncate">{label}</span>
      <span className="text-xs" style={{ color: 'var(--text-2)' }}>
        {trailing}
      </span>
    </button>
  );

  const roundButton = (icon: IconName, label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
      style={{ color: 'var(--text-2)' }}
    >
      <Icon name={icon} />
    </button>
  );

  return (
    <>
      {/* Боковая полоса на компьютере */}
      <nav
        aria-label="Разделы сайта"
        className="hidden md:flex fixed left-0 inset-y-0 w-24 z-40 flex-col items-center gap-1 pt-4 px-2 overflow-y-auto no-scrollbar"
        style={{ background: 'var(--md-surface-container)' }}
      >
        <button
          type="button"
          data-menu-toggle
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Меню"
          aria-expanded={menuOpen}
          className="w-12 h-12 mb-4 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          style={{ color: 'var(--text-2)' }}
        >
          <Icon name="menu" />
        </button>
        {DESKTOP_NAV.map((id) => renderItem(id, false))}
      </nav>

      {/* Верхняя строка: поиск и главные действия */}
      <header
        className="fyr-topbar sticky top-0 z-30 md:ml-24 flex items-center gap-2 px-3 md:px-6 py-2 md:py-3 backdrop-blur-xl"
        style={{ background: 'var(--header-bg)', viewTransitionName: 'fyr-topbar' }}
      >
        <div
          className="flex-1 md:max-w-[720px] h-14 rounded-full flex items-center px-1 min-w-0"
          style={{ background: 'var(--surface-2)' }}
        >
          <button
            type="button"
            data-menu-toggle
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Меню"
            aria-expanded={menuOpen}
            className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer"
          >
            <Icon name="menu" />
          </button>
          <button
            type="button"
            onClick={props.onOpenSearch}
            className="flex-1 min-w-0 h-full flex items-center justify-between gap-2 pl-2 pr-3 cursor-text text-base"
            style={{ color: 'var(--text-2)' }}
          >
            <span className="truncate">
              <span className="md:hidden">Поиск по фото</span>
              <span className="hidden md:inline">Поиск по фото, местам, камерам, сьютам</span>
            </span>
            <Icon name="search" />
          </button>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {section === 'all' && tab === 'gallery' && (
            <span className="md:hidden">{roundButton('pin', 'Карта', () => onNavigate('/map'))}</span>
          )}
          {isOwner && (
            <button
              type="button"
              onClick={props.onOpenUpload}
              aria-label="Загрузить фото"
              className="h-12 w-12 md:w-auto md:px-5 rounded-full flex items-center justify-center gap-2 text-sm font-medium cursor-pointer"
              style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
            >
              <Icon name="add" size={20} />
              <span className="hidden md:inline">Загрузить</span>
            </button>
          )}
          <button
            type="button"
            onClick={props.onOpenSearch}
            className="hidden lg:flex h-14 px-6 rounded-full items-center text-base font-medium cursor-pointer"
            style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
          >
            Найти себя по фото
          </button>
        </div>
      </header>

      {tab === 'about' && (
        <div className="md:ml-24 px-3 md:px-6 pb-2 flex gap-2 overflow-x-auto no-scrollbar">
          {ABOUT_TABS.map((item) => {
            const active = aboutSubTab === item.id;
            return (
              <a
                key={item.id}
                href={item.path}
                onClick={(e) => go(e, item.path)}
                className={`h-8 px-4 shrink-0 inline-flex items-center gap-2 text-sm font-medium border ${
                  active ? 'rounded-full border-transparent' : 'rounded-lg'
                }`}
                style={
                  active
                    ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
                    : { borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }
                }
              >
                {item.label}
                {item.id === 'photos' && isOwner && props.pendingWithMeCount > 0 && (
                  <span
                    className="px-1.5 rounded-full text-[11px]"
                    style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
                  >
                    {props.pendingWithMeCount}
                  </span>
                )}
              </a>
            );
          })}
        </div>
      )}

      {menuOpen && (
        <div
          ref={menuRef}
          className="fyr-pop fixed z-50 left-3 md:left-24 top-[72px] md:top-4 w-72 max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--surface-2)', transformOrigin: 'top left' }}
        >
          {menuRow('heart', 'Избранное', () => onNavigate('/favorites'), counts.favorites || null)}
          {menuRow('pin', 'Карта', () => onNavigate('/map'), counts.map || null)}
          {isOwner && (
            <>
              {!hidePrivate && menuRow('lock', 'Скрытое', () => onNavigate('/private'), counts.private || null)}
              {menuRow('link', 'Ссылки', () => onNavigate('/shares'), counts.shares || null)}
              {menuRow('trash', 'Корзина', () => onNavigate('/trash'), counts.trash || null)}
              {menuRow(
                hidePrivate ? 'eyeOff' : 'eye',
                'Скрытые фото',
                props.onToggleHidePrivate,
                hidePrivate ? 'спрятаны' : 'видны'
              )}
            </>
          )}
          <div className="my-1 h-px" style={{ background: 'var(--md-outline-variant)' }} />
          {menuRow(
            props.theme === 'dark' ? 'light' : 'dark',
            props.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема',
            props.onToggleTheme
          )}
          {menuRow('camera', 'Параметры на снимках', props.onToggleExifOverlay, props.showExifOverlay ? 'вкл' : 'выкл')}
          {menuRow('keyboard', 'Горячие клавиши', props.onOpenShortcuts)}
          {isOwner && menuRow('logout', 'Выйти', props.onLogout)}
        </div>
      )}

      {/* Нижнее меню телефона */}
      <nav
        aria-label="Разделы сайта"
        className="fyr-bottomnav md:hidden fixed bottom-0 inset-x-0 z-40 flex px-1 pt-1.5 pb-safe-1"
        style={{ background: 'var(--md-surface-container)', viewTransitionName: 'fyr-bottomnav' }}
      >
        {MOBILE_NAV.map((id) => renderItem(id, true))}
      </nav>
    </>
  );
}
