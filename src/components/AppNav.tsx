import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './m3/Icon';
import { reducedMotion } from './m3/motion';
import { AccessMenu } from './owner/AccessMenu';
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
  | 'trash'
  | 'stats';

type NavId = 'home' | 'photos' | 'albums' | 'characters' | 'map' | 'events' | 'fyr';

// Состав меню: порядок на компьютере и на телефоне меняется здесь.
const NAV: Record<NavId, { label: string; path: string; icon: IconName; iconActive: IconName }> = {
  home: { label: 'Главная', path: '/', icon: 'home', iconActive: 'homeFill' },
  photos: { label: 'Фото', path: '/photos', icon: 'image', iconActive: 'imageFill' },
  albums: { label: 'Альбомы', path: '/albums', icon: 'folder', iconActive: 'folderFill' },
  characters: { label: 'Персонажи', path: '/search', icon: 'groupSearch', iconActive: 'groupSearchFill' },
  map: { label: 'Карта', path: '/map', icon: 'pin', iconActive: 'pinFill' },
  events: { label: 'Ивенты', path: '/about/events', icon: 'event', iconActive: 'eventFill' },
  fyr: { label: 'Фыр', path: '/about', icon: 'person', iconActive: 'personFill' },
};
const DESKTOP_NAV: NavId[] = ['home', 'photos', 'albums', 'characters', 'map', 'events', 'fyr'];
const MOBILE_NAV: NavId[] = ['home', 'photos', 'albums', 'characters', 'fyr'];

const ABOUT_TABS: Array<{ id: AboutSubTab; label: string; path: string }> = [
  { id: 'overview', label: 'Обзор', path: '/about' },
  { id: 'fursuit', label: 'Персонаж', path: '/about/fursuit' },
  { id: 'photos', label: 'Фото со мной', path: '/about/photos' },
  { id: 'events', label: 'Ивенты', path: '/about/events' },
];

function activeNav(tab: MainTab, sub: AboutSubTab, section: GallerySection, mobile: boolean): NavId | null {
  if (tab === 'about') return mobile ? 'fyr' : sub === 'events' ? 'events' : 'fyr';
  if (section === 'home') return 'home';
  if (section === 'albums') return 'albums';
  if (section === 'search') return 'characters';
  if (section === 'map') return mobile ? 'photos' : 'map';
  if (section === 'all' || section === 'favorites' || section === 'private') return 'photos';
  if (section === 'shares' || section === 'trash' || section === 'stats') return 'fyr';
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

/** Подсветка пункта меню: вытягивается из прошлого пункта и перетекает в новый. */
function NavPill({ last }: { last: React.MutableRefObject<DOMRect | null> }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const to = el.getBoundingClientRect();
    const from = last.current;
    last.current = to;
    if (!from || !to.width || !from.width || reducedMotion()) return;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (!dx && !dy) return;
    const box = (left: number, top: number, right: number, bottom: number) => ({
      left: `${left}px`,
      top: `${top}px`,
      right: `${right}px`,
      bottom: `${bottom}px`,
    });
    el.animate(
      [
        { ...box(dx, dy, -dx, -dy), easing: 'cubic-bezier(0.3, 0, 0.8, 0.4)' },
        {
          ...box(Math.min(0, dx), Math.min(0, dy), Math.min(0, -dx), Math.min(0, -dy)),
          offset: 0.42,
          easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.25)',
        },
        box(0, 0, 0, 0),
      ],
      { duration: 520 }
    );
  }, [last]);
  return (
    <span ref={ref} className="absolute inset-0 -z-10 rounded-full" style={{ background: 'var(--md-secondary-container)' }} />
  );
}

/** Плавающая кнопка с быстрыми действиями: главная на телефоне. */
function QuickActions({ items }: { items: Array<{ icon: IconName; label: string; onClick: () => void }> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div
      ref={ref}
      className="fx-bar md:hidden fixed right-4 z-30 flex flex-col items-end gap-1 pointer-events-none"
      style={{ bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}
    >
      {open &&
        items.map((item, i) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              setOpen(false);
              item.onClick();
            }}
            className="fx-fab-item pointer-events-auto h-14 px-6 rounded-full inline-flex items-center gap-2 text-base font-medium cursor-pointer shadow-lg"
            style={
              {
                '--i': items.length - 1 - i,
                background: 'var(--md-primary-container)',
                color: 'var(--md-on-primary-container)',
              } as React.CSSProperties
            }
          >
            <Icon name={item.icon} />
            {item.label}
          </button>
        ))}
      <button
        type="button"
        aria-label={open ? 'Закрыть быстрые действия' : 'Быстрые действия'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="fx-fab pointer-events-auto mt-1 w-14 h-14 flex items-center justify-center cursor-pointer shadow-lg"
        style={
          open
            ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
            : { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }
        }
      >
        <Icon name="add" />
      </button>
    </div>
  );
}

/** Вкладка, на которой мы сейчас, видна целиком, даже если ряд не помещается на телефоне. */
const showWholeTab = (el: HTMLElement | null) => {
  const row = el?.parentElement;
  if (!el || !row) return;
  const right = el.offsetLeft - row.offsetLeft + el.offsetWidth + 12;
  if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
};

export function AppNav(props: AppNavProps) {
  const { tab, aboutSubTab, section, counts, isOwner, hidePrivate, onNavigate } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const railPill = useRef<DOMRect | null>(null);
  const bottomPill = useRef<DOMRect | null>(null);
  const isHome = tab === 'gallery' && section === 'home';
  // У поиска и карты своя шапка: общую показываем только на телефоне ради меню
  const ownHeader = tab === 'gallery' && (section === 'search' || section === 'map');
  const back = tab === 'about' && aboutSubTab === 'fursuit' ? '/about' : tab === 'gallery' && (section === 'shares' || section === 'trash') ? '/' : null;
  // Скрытый вход владельца: три нажатия подряд по «Главная» или по строке меню.
  const secretClicks = useRef(0);
  const secretTimer = useRef<number | null>(null);

  useEffect(() => {
    // У меню владельца своё окно с затемнением
    if (!menuOpen || isOwner) return;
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
  }, [menuOpen, isOwner]);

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
        className={`fyr-nav-item group flex flex-col items-center gap-1 ${mobile ? 'flex-1 min-w-0 py-1.5' : 'w-full h-16 shrink-0 justify-center'}`}
      >
        <span
          className={`relative h-8 w-14 rounded-full flex items-center justify-center ${
            active ? '' : 'group-hover:bg-[var(--surface-2)]'
          }`}
          style={{ color: active ? 'var(--md-on-secondary-container)' : 'var(--md-on-surface-variant)' }}
        >
          {active && <NavPill last={mobile ? bottomPill : railPill} />}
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
        className="fyr-rail hidden md:flex fixed left-0 inset-y-0 w-24 z-40 flex-col items-center gap-1 pt-[min(44px,5vh)] px-2 overflow-y-auto no-scrollbar"
        style={{ background: 'var(--md-surface-container)' }}
      >
        <button
          type="button"
          data-menu-toggle
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Меню"
          aria-expanded={menuOpen}
          className="w-14 h-14 mb-9 [@media(max-height:760px)]:mb-3 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          style={{ color: 'var(--text-2)' }}
        >
          <Icon name="menu" />
        </button>
        {DESKTOP_NAV.map((id) => renderItem(id, false))}
      </nav>

      {/* Верхняя строка: поиск и главные действия */}
      <header
        className={`fyr-topbar sticky top-0 z-[35] ${ownHeader ? 'md:hidden' : ''} px-3 md:px-6 ${isHome ? 'py-2 md:pt-6 md:pb-4' : 'py-1 md:pt-4 md:pb-1'}`}
        style={{ background: 'var(--bg)' }}
      >
        <div className="max-w-[1280px] mx-auto flex items-center gap-2">
          {isHome ? (
            <div className="flex-1 md:max-w-[720px] h-14 rounded-full flex items-center px-1 md:pl-4 min-w-0" style={{ background: 'var(--surface-2)' }}>
              <button
                type="button"
                data-menu-toggle
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Меню"
                aria-expanded={menuOpen}
                className="md:hidden w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              >
                <Icon name="menu" />
              </button>
              <button
                type="button"
                onClick={props.onOpenSearch}
                className="flex-1 min-w-0 h-full flex items-center justify-between gap-2 pl-2 pr-3 cursor-text text-base active:!scale-100"
                style={{ color: 'var(--text-2)' }}
              >
                <span className="truncate">
                  <span className="md:hidden">Поиск по фото</span>
                  <span className="hidden md:inline">Поиск по фото, местам, камерам, сьютам</span>
                </span>
                <Icon name="search" />
              </button>
            </div>
          ) : (
            <>
              {back && roundButton('arrowBack', 'Назад', () => onNavigate(back))}
              <button
                type="button"
                data-menu-toggle
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Меню"
                aria-expanded={menuOpen}
                className="md:hidden w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--text-2)' }}
              >
                <Icon name="menu" />
              </button>
            </>
          )}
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
            {isHome ? (
              <button
                type="button"
                onClick={props.onOpenSearch}
                className="hidden lg:flex h-14 px-6 rounded-full items-center text-base font-medium cursor-pointer"
                style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
              >
                Найти себя по фото
              </button>
            ) : (
              !ownHeader && roundButton('search', 'Поиск', props.onOpenSearch)
            )}
          </div>
        </div>
      </header>

      {tab === 'about' && (
        <div className="w-full max-w-[1328px] mx-auto px-3 md:px-6 pb-2 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
          {ABOUT_TABS.map((item) => {
            const active = aboutSubTab === item.id;
            return (
              <a
                key={item.id}
                href={item.path}
                onClick={(e) => go(e, item.path)}
                ref={active ? showWholeTab : undefined}
                data-on={active}
                aria-current={active ? 'page' : undefined}
                className={`fx-chip h-8 px-4 shrink-0 inline-flex items-center gap-2 text-sm font-medium border ${active ? 'border-transparent' : ''}`}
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

      {menuOpen && isOwner && (
        <AccessMenu
          counts={counts}
          hidePrivate={hidePrivate}
          theme={props.theme}
          showExifOverlay={props.showExifOverlay}
          onClose={() => setMenuOpen(false)}
          onNavigate={onNavigate}
          onToggleHidePrivate={props.onToggleHidePrivate}
          onToggleTheme={props.onToggleTheme}
          onToggleExifOverlay={props.onToggleExifOverlay}
          onOpenUpload={props.onOpenUpload}
          onOpenShortcuts={props.onOpenShortcuts}
          onLogout={props.onLogout}
        />
      )}

      {menuOpen && !isOwner && (
        <div
          ref={menuRef}
          className="fyr-pop fixed z-50 left-3 md:left-24 top-[72px] md:top-4 w-72 max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--surface-2)', transformOrigin: 'top left' }}
        >
          {menuRow('heart', 'Избранное', () => onNavigate('/favorites'), counts.favorites || null)}
          {menuRow('groupSearch', 'Персонажи', () => onNavigate('/search'))}
          {menuRow('pin', 'Карта', () => onNavigate('/map'), counts.map || null)}
          <div className="my-1 h-px" style={{ background: 'var(--md-outline-variant)' }} />
          {menuRow(
            props.theme === 'dark' ? 'light' : 'dark',
            props.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема',
            props.onToggleTheme
          )}
          {menuRow('camera', 'Параметры на снимках', props.onToggleExifOverlay, props.showExifOverlay ? 'вкл' : 'выкл')}
          {menuRow('keyboard', 'Горячие клавиши', props.onOpenShortcuts)}
        </div>
      )}

      {isHome && (
        <QuickActions
          items={[
            { icon: 'search', label: 'Найти себя', onClick: props.onOpenSearch },
            { icon: 'event', label: 'Ближайший ивент', onClick: () => onNavigate('/about/events') },
          ]}
        />
      )}

      {/* Нижнее меню телефона */}
      <nav
        aria-label="Разделы сайта"
        className="fyr-bottomnav md:hidden fixed bottom-0 inset-x-0 z-40 flex px-1 pt-1.5 pb-safe-1"
        style={{ background: 'var(--md-surface-container)' }}
      >
        {MOBILE_NAV.map((id) => renderItem(id, true))}
      </nav>
    </>
  );
}
