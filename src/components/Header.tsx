import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Keyboard,
  LogOut,
  Moon,
  Plus,
  Settings,
  Shield,
  Sun,
} from 'lucide-react';
import { useSlidingIndicator } from '../utils/useSlidingIndicator';

export type MainTab = 'gallery' | 'about';
export type AboutSubTab = 'overview' | 'fursuit' | 'photos' | 'events';

interface HeaderProps {
  siteName: string;
  ownerName: string;
  avatarUrl: string | null;
  activeTab: MainTab;
  aboutSubTab: AboutSubTab;
  pendingWithMeCount: number;
  onNavigatePath: (path: string) => void;
  isOwner: boolean;
  hidePrivate: boolean;
  onToggleHidePrivate: () => void;
  onOpenUpload: () => void;
  onOpenHiddenAuth: () => void;
  onLogout: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  showExifOverlay: boolean;
  onToggleExifOverlay: () => void;
  onOpenShortcuts?: () => void;
}

const ABOUT_SUB_ITEMS: Array<{ id: AboutSubTab; label: string; path: string }> = [
  { id: 'overview', label: 'обзор', path: '/about' },
  { id: 'fursuit', label: 'персонаж', path: '/about/fursuit' },
  { id: 'photos', label: 'фото со мной', path: '/about/photos' },
  { id: 'events', label: 'ивенты', path: '/about/events' },
];

export function Header({
  siteName,
  ownerName,
  avatarUrl,
  activeTab,
  aboutSubTab,
  pendingWithMeCount,
  onNavigatePath,
  isOwner,
  hidePrivate,
  onToggleHidePrivate,
  onOpenUpload,
  onOpenHiddenAuth,
  onLogout,
  theme,
  onToggleTheme,
  showExifOverlay,
  onToggleExifOverlay,
  onOpenShortcuts,
}: HeaderProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const logoClickCount = useRef(0);
  const logoTimer = useRef<number | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setSettingsMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  function handleLogoClick(e: React.MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath('/');
    if (isOwner) return;
    logoClickCount.current += 1;
    if (logoTimer.current) window.clearTimeout(logoTimer.current);
    if (logoClickCount.current >= 3) {
      logoClickCount.current = 0;
      onOpenHiddenAuth();
      return;
    }
    logoTimer.current = window.setTimeout(() => {
      logoClickCount.current = 0;
    }, 900);
  }

  function handleLinkClick(e: React.MouseEvent, path: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  }

  const mainNav = useSlidingIndicator(activeTab);
  const aboutDesktopNav = useSlidingIndicator(activeTab === 'about' ? aboutSubTab : null, [
    activeTab,
    pendingWithMeCount,
    isOwner,
  ]);
  const aboutMobileNav = useSlidingIndicator(activeTab === 'about' ? aboutSubTab : null, [
    activeTab,
    pendingWithMeCount,
    isOwner,
  ]);

  const indicatorTransition =
    'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1)';

  return (
    <div className="sticky top-0 z-40 shrink-0">
      <header
        className="h-14 border-b backdrop-blur-xl px-2.5 sm:px-4 md:px-5 flex items-center justify-between gap-1.5 sm:gap-3"
        style={{
          backgroundColor: 'var(--header-bg)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Left: Brand + pill tabs (+ inline About sub-tabs on desktop) */}
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
          <a
            href="/"
            onClick={handleLogoClick}
            className="text-[15px] sm:text-lg font-bold tracking-tight px-1 sm:px-2 py-1 rounded-lg mr-0.5 sm:mr-2 shrink-0 max-w-[72px] sm:max-w-none truncate cursor-pointer select-none transition-opacity hover:opacity-80"
            style={{ color: 'var(--text)' }}
          >
            {siteName || 'фыр'}
          </a>

          <div
            ref={mainNav.containerRef}
            className="relative flex items-center gap-0.5 sm:gap-1 shrink-0"
            role="navigation"
            aria-label="Навигация по сайту"
          >
            {mainNav.rect.ready && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 rounded-xl border"
                style={{
                  transform: `translate3d(${mainNav.rect.x}px, ${mainNav.rect.y}px, 0)`,
                  width: `${mainNav.rect.width}px`,
                  height: `${mainNav.rect.height}px`,
                  backgroundColor: 'var(--nav-pill)',
                  borderColor: 'var(--nav-pill-border)',
                  transition: mainNav.rect.animated ? indicatorTransition : 'none',
                }}
              />
            )}
            <a
              ref={mainNav.registerItem('gallery')}
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="relative z-10 px-2 sm:px-3.5 py-1.5 rounded-xl text-[12.5px] sm:text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer border border-transparent"
              style={{ color: activeTab === 'gallery' ? 'var(--text)' : 'var(--muted)' }}
            >
              галерея
            </a>

            <a
              ref={mainNav.registerItem('about')}
              href="/about"
              onClick={(e) => handleLinkClick(e, '/about')}
              className="relative z-10 px-2 sm:px-3.5 py-1.5 rounded-xl text-[12.5px] sm:text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer border border-transparent"
              style={{ color: activeTab === 'about' ? 'var(--text)' : 'var(--muted)' }}
            >
              обо мне
            </a>
          </div>

          {activeTab === 'about' && (
            <>
              <div
                className="hidden md:block h-5 w-px mx-2 shrink-0"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
              <div
                ref={aboutDesktopNav.containerRef}
                className="relative hidden md:flex items-center gap-1 shrink-0"
              >
                {aboutDesktopNav.rect.ready && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-0 rounded-xl border"
                    style={{
                      transform: `translate3d(${aboutDesktopNav.rect.x}px, ${aboutDesktopNav.rect.y}px, 0)`,
                      width: `${aboutDesktopNav.rect.width}px`,
                      height: `${aboutDesktopNav.rect.height}px`,
                      backgroundColor: 'var(--nav-pill)',
                      borderColor: 'var(--nav-pill-border)',
                      transition: aboutDesktopNav.rect.animated ? indicatorTransition : 'none',
                    }}
                  />
                )}
                {ABOUT_SUB_ITEMS.map((sub) => {
                  const active = aboutSubTab === sub.id;
                  const showBadge = sub.id === 'photos' && isOwner && pendingWithMeCount > 0;
                  return (
                    <a
                      key={sub.id}
                      ref={aboutDesktopNav.registerItem(sub.id)}
                      href={sub.path}
                      onClick={(e) => handleLinkClick(e, sub.path)}
                      className="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer border border-transparent"
                      style={{ color: active ? 'var(--text)' : 'var(--muted)' }}
                    >
                      <span>{sub.label}</span>
                      {showBadge && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                        >
                          {pendingWithMeCount}
                        </span>
                      )}
                    </a>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {isOwner && (
            <>
              <button
                type="button"
                onClick={onToggleHidePrivate}
                title={hidePrivate ? 'Скрытые фото спрятаны — нажми чтобы показать' : 'Спрятать скрытые фото'}
                aria-label={hidePrivate ? 'Показать скрытые фото' : 'Спрятать скрытые фото'}
                className="hidden sm:flex w-8 h-8 rounded-full border items-center justify-center transition-colors cursor-pointer"
                style={{
                  backgroundColor: hidePrivate ? 'var(--accent-soft)' : 'var(--surface)',
                  borderColor: hidePrivate ? 'var(--accent-border)' : 'var(--border)',
                  color: hidePrivate ? 'var(--accent)' : 'var(--text-2)',
                }}
              >
                {hidePrivate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={onOpenUpload}
                title="Загрузить фото"
                aria-label="Загрузить фото"
                className="inline-flex items-center justify-center gap-1.5 h-7 w-7 sm:h-8 sm:w-auto sm:px-3.5 rounded-full text-xs font-medium border transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">загрузить</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Сменить тему"
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-2)',
            }}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>

          {/* Combined Settings Menu (EXIF overlay + Keyboard shortcuts) */}
          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={() => {
                setSettingsMenuOpen((v) => !v);
                setAccountMenuOpen(false);
              }}
              title="Настройки"
              aria-label="Настройки"
              aria-expanded={settingsMenuOpen}
              className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: settingsMenuOpen ? 'var(--accent-soft)' : 'var(--surface)',
                borderColor: settingsMenuOpen ? 'var(--accent-border)' : 'var(--border)',
                color: settingsMenuOpen ? 'var(--accent)' : 'var(--text-2)',
              }}
            >
              <Settings
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200 ${settingsMenuOpen ? 'rotate-45' : ''}`}
              />
              {showExifOverlay && !settingsMenuOpen && (
                <span
                  className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>

            {settingsMenuOpen && (
              <div
                className="animate-fade-in absolute right-0 mt-2 w-60 rounded-[18px] border p-1.5 shadow-2xl z-50 space-y-0.5 backdrop-blur-xl"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
              >
                <div className="px-2.5 py-1.5 border-b text-[11px] font-semibold uppercase tracking-wider" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  Настройки
                </div>

                <button
                  type="button"
                  onClick={onToggleExifOverlay}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[12px] text-xs cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--text)' }}
                >
                  <span className="flex items-center gap-2">
                    <Camera className="w-3.5 h-3.5" style={{ color: showExifOverlay ? 'var(--accent)' : 'var(--muted)' }} />
                    <span>EXIF на фото</span>
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors"
                    style={
                      showExifOverlay
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }
                    }
                  >
                    {showExifOverlay ? 'Вкл' : 'Выкл'}
                  </span>
                </button>

                {onOpenShortcuts && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsMenuOpen(false);
                      onOpenShortcuts();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[12px] text-xs cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
                    style={{ color: 'var(--text)' }}
                  >
                    <span className="flex items-center gap-2">
                      <Keyboard className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                      <span>Горячие клавиши</span>
                    </span>
                    <kbd
                      className="px-1.5 py-0.5 rounded-md border text-[10px] font-mono"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--muted)',
                      }}
                    >
                      ?
                    </kbd>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Owner Account Chip (includes mobile quick toggles for Hide Private & EXIF!) */}
          {isOwner && (
            <div className="relative" ref={accountRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                title={ownerName}
                aria-expanded={accountMenuOpen}
                className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-full border overflow-hidden flex items-center justify-center cursor-pointer transition-all"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent)',
                }}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={ownerName} className="w-full h-full object-cover" />
                ) : (
                  <Shield className="w-4 h-4" />
                )}
                <span
                  className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2"
                  style={{
                    backgroundColor: '#22c55e',
                    borderColor: 'var(--bg)',
                  }}
                />
              </button>

              {accountMenuOpen && (
                <div
                  className="animate-fade-in absolute right-0 mt-2 w-52 rounded-[18px] border p-1.5 shadow-2xl z-50 space-y-0.5"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                >
                  <div className="px-2.5 py-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
                    <div className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>
                      {ownerName}
                    </div>
                  </div>

                  {/* Mobile quick toggles */}
                  <button
                    type="button"
                    onClick={() => {
                      onToggleHidePrivate();
                      setAccountMenuOpen(false);
                    }}
                    className="sm:hidden w-full flex items-center justify-between px-2.5 py-2 rounded-[12px] text-xs cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={{ color: 'var(--text)' }}
                  >
                    <span className="flex items-center gap-2">
                      {hidePrivate ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>Скрытые фото</span>
                    </span>
                    <span className="text-[11px]" style={{ color: hidePrivate ? 'var(--accent)' : 'var(--muted)' }}>
                      {hidePrivate ? 'Спрятаны' : 'Видны'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleExifOverlay();
                      setAccountMenuOpen(false);
                    }}
                    className="sm:hidden w-full flex items-center justify-between px-2.5 py-2 rounded-[12px] text-xs cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={{ color: 'var(--text)' }}
                  >
                    <span className="flex items-center gap-2">
                      <Camera className="w-3.5 h-3.5" />
                      <span>EXIF на фото</span>
                    </span>
                    <span className="text-[11px]" style={{ color: showExifOverlay ? 'var(--accent)' : 'var(--muted)' }}>
                      {showExifOverlay ? 'Вкл' : 'Выкл'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[12px] text-xs cursor-pointer transition-colors hover:bg-[var(--danger-soft)]"
                    style={{ color: 'var(--danger)' }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Выйти</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Mobile About sub-navigation strip */}
      {activeTab === 'about' && (
        <div
          ref={aboutMobileNav.containerRef}
          className="relative md:hidden border-b px-3 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar backdrop-blur-xl"
          style={{ backgroundColor: 'var(--header-bg)', borderColor: 'var(--border)' }}
          aria-label="Разделы Обо мне"
        >
          {aboutMobileNav.rect.ready && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 rounded-xl border"
              style={{
                transform: `translate3d(${aboutMobileNav.rect.x}px, ${aboutMobileNav.rect.y}px, 0)`,
                width: `${aboutMobileNav.rect.width}px`,
                height: `${aboutMobileNav.rect.height}px`,
                backgroundColor: 'var(--nav-pill)',
                borderColor: 'var(--nav-pill-border)',
                transition: aboutMobileNav.rect.animated ? indicatorTransition : 'none',
              }}
            />
          )}
          {ABOUT_SUB_ITEMS.map((sub) => {
            const active = aboutSubTab === sub.id;
            const showBadge = sub.id === 'photos' && isOwner && pendingWithMeCount > 0;
            return (
              <a
                key={sub.id}
                ref={aboutMobileNav.registerItem(sub.id)}
                href={sub.path}
                onClick={(e) => handleLinkClick(e, sub.path)}
                className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-transparent text-xs font-medium whitespace-nowrap transition-colors"
                style={{ color: active ? 'var(--text)' : 'var(--muted)' }}
              >
                <span>{sub.label}</span>
                {showBadge && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {pendingWithMeCount}
                  </span>
                )}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
