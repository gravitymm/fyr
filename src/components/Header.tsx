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

  const pillActiveStyle = {
    backgroundColor: 'var(--nav-pill)',
    borderColor: 'var(--nav-pill-border)',
    color: 'var(--text)',
  };

  const pillIdleStyle = {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    color: 'var(--muted)',
  };

  return (
    <div className="sticky top-0 z-40 shrink-0">
      <header
        className="h-14 border-b backdrop-blur-xl px-3 sm:px-4 md:px-5 flex items-center justify-between gap-2 sm:gap-3"
        style={{
          backgroundColor: 'var(--header-bg)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Left: Brand + pill tabs (+ inline About sub-tabs on desktop) */}
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <a
            href="/"
            onClick={handleLogoClick}
            className="text-base sm:text-lg font-bold tracking-tight px-1.5 sm:px-2 py-1 rounded-lg mr-1 sm:mr-2 shrink-0 cursor-pointer select-none transition-opacity hover:opacity-80"
            style={{ color: 'var(--text)' }}
          >
            {siteName || 'фыр'}
          </a>

          <nav className="flex items-center gap-0.5 sm:gap-1 shrink-0" aria-label="Навигация по сайту">
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition-all cursor-pointer border"
              style={activeTab === 'gallery' ? pillActiveStyle : pillIdleStyle}
            >
              галерея
            </a>

            <a
              href="/about"
              onClick={(e) => handleLinkClick(e, '/about')}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition-all cursor-pointer border"
              style={activeTab === 'about' ? pillActiveStyle : pillIdleStyle}
            >
              обо мне
            </a>
          </nav>

          {activeTab === 'about' && (
            <>
              <div
                className="hidden md:block h-5 w-px mx-2 shrink-0"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
              <div className="hidden md:flex items-center gap-1 shrink-0 animate-fade">
                {ABOUT_SUB_ITEMS.map((sub) => {
                  const active = aboutSubTab === sub.id;
                  const showBadge = sub.id === 'photos' && isOwner && pendingWithMeCount > 0;
                  return (
                    <a
                      key={sub.id}
                      href={sub.path}
                      onClick={(e) => handleLinkClick(e, sub.path)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition-all cursor-pointer border"
                      style={active ? pillActiveStyle : pillIdleStyle}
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
        <div className="flex items-center gap-1.5 shrink-0">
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
                className="inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-3.5 rounded-full text-xs font-medium border transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">загрузить</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Сменить тему"
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            className="w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-2)',
            }}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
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
              className="relative w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: settingsMenuOpen ? 'var(--accent-soft)' : 'var(--surface)',
                borderColor: settingsMenuOpen ? 'var(--accent-border)' : 'var(--border)',
                color: settingsMenuOpen ? 'var(--accent)' : 'var(--text-2)',
              }}
            >
              <Settings
                className={`w-4 h-4 transition-transform duration-200 ${settingsMenuOpen ? 'rotate-45' : ''}`}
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
                className="fyr-modal-panel absolute right-0 mt-2 w-60 rounded-2xl border p-2 shadow-2xl z-50 space-y-1 backdrop-blur-xl"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
              >
                <div className="px-3 py-1.5 border-b text-[11px] font-semibold uppercase tracking-wider" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  Настройки
                </div>

                <button
                  type="button"
                  onClick={onToggleExifOverlay}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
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
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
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
                className="relative w-8 h-8 rounded-full border overflow-hidden flex items-center justify-center cursor-pointer transition-all"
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
                  className="animate-fade-in absolute right-0 mt-2 w-52 rounded-2xl border p-2 shadow-2xl z-50 space-y-1"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                >
                  <div className="px-3 py-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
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
                    className="sm:hidden w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--surface-hover)]"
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
                    className="sm:hidden w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--surface-hover)]"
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
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors hover:bg-[var(--danger-soft)]"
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
          className="md:hidden border-b px-3 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar backdrop-blur-xl"
          style={{ backgroundColor: 'var(--header-bg)', borderColor: 'var(--border)' }}
          aria-label="Разделы Обо мне"
        >
          {ABOUT_SUB_ITEMS.map((sub) => {
            const active = aboutSubTab === sub.id;
            const showBadge = sub.id === 'photos' && isOwner && pendingWithMeCount > 0;
            return (
              <a
                key={sub.id}
                href={sub.path}
                onClick={(e) => handleLinkClick(e, sub.path)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap transition-colors"
                style={active ? pillActiveStyle : pillIdleStyle}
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
