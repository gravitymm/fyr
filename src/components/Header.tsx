import { useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  LogOut,
  Moon,
  Plus,
  Settings,
  SlidersHorizontal,
  Sun,
  User,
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
}

const ABOUT_SUB_ITEMS: Array<{ id: AboutSubTab; label: string; path: string }> = [
  { id: 'overview', label: 'Обзор', path: '/about' },
  { id: 'fursuit', label: 'Персонаж', path: '/about/fursuit' },
  { id: 'photos', label: 'Фото со мной', path: '/about/photos' },
  { id: 'events', label: 'Ивенты', path: '/about/events' },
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
}: HeaderProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const logoClickCount = useRef(0);
  const logoTimer = useRef<number | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setAccountMenuOpen(false);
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

  return (
    <div className="sticky top-0 z-40 px-3 md:px-4 pt-2.5 pb-1 shrink-0 pointer-events-none">
      <div className="pointer-events-auto">
        <header
          className="h-12 px-3 md:px-4 rounded-2xl border backdrop-blur-xl flex items-center justify-between gap-2 shadow-sm"
          style={{
            backgroundColor: 'var(--header-bg)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Left: Brand + Segmented Nav + About sub-nav */}
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/"
              onClick={handleLogoClick}
              className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight cursor-pointer select-none pl-1 shrink-0"
              style={{ color: 'var(--text)' }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span>{siteName}</span>
            </a>

            <nav
              className="inline-flex items-center p-0.5 rounded-full border shrink-0"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--border)',
              }}
              aria-label="Навигация по сайту"
            >
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="px-3 py-1 rounded-full text-xs transition-all cursor-pointer"
                style={
                  activeTab === 'gallery'
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)', fontWeight: 600 }
                    : { color: 'var(--text-secondary)' }
                }
              >
                Галерея
              </a>
              <a
                href="/about"
                onClick={(e) => handleLinkClick(e, '/about')}
                className="px-3 py-1 rounded-full text-xs transition-all cursor-pointer"
                style={
                  activeTab === 'about'
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)', fontWeight: 600 }
                    : { color: 'var(--text-secondary)' }
                }
              >
                Обо мне
              </a>
            </nav>

            {/* Desktop About sub-navigation directly right of "О себе" */}
            {activeTab === 'about' && (
              <div
                className="hidden md:flex items-center gap-0.5 pl-2.5 border-l"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                {ABOUT_SUB_ITEMS.map((sub) => {
                  const active = aboutSubTab === sub.id;
                  const showBadge = sub.id === 'photos' && isOwner && pendingWithMeCount > 0;
                  return (
                    <a
                      key={sub.id}
                      href={sub.path}
                      onClick={(e) => handleLinkClick(e, sub.path)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                              fontWeight: 500,
                            }
                          : { color: 'var(--muted)' }
                      }
                    >
                      <span>{sub.label}</span>
                      {showBadge && (
                        <span
                          className="px-1.5 rounded-full text-[10px] font-mono"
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

          {/* Right: sleek icon cluster */}
          <div className="flex items-center gap-1 shrink-0">
            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={onToggleHidePrivate}
                  title={hidePrivate ? 'Показать личные фото' : 'Скрыть личные фото'}
                  aria-label={hidePrivate ? 'Показать личные фото' : 'Скрыть личные фото'}
                  className="hidden sm:flex w-8 h-8 rounded-xl items-center justify-center transition-colors cursor-pointer"
                  style={
                    hidePrivate
                      ? {
                          backgroundColor: 'var(--private-bg)',
                          color: 'var(--private-text)',
                        }
                      : { color: 'var(--text-secondary)' }
                  }
                  onMouseEnter={(e) => {
                    if (!hidePrivate) e.currentTarget.style.backgroundColor = 'var(--surface-2)';
                  }}
                  onMouseLeave={(e) => {
                    if (!hidePrivate) e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  {hidePrivate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={onOpenUpload}
                  title="Загрузить фото"
                  aria-label="Загрузить фото"
                  className="inline-flex items-center justify-center gap-1 h-8 px-2.5 sm:px-3 rounded-full text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span className="hidden sm:inline">Загрузить</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Сменить тему"
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              className="w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-2)')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Settings button (no login link inside) */}
            <div className="relative" ref={settingsRef}>
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-label="Настройки"
                aria-expanded={settingsOpen}
                className="w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
                style={{
                  backgroundColor: settingsOpen ? 'var(--accent-soft)' : 'transparent',
                  color: settingsOpen ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                onMouseEnter={(e) => {
                  if (!settingsOpen) e.currentTarget.style.backgroundColor = 'var(--surface-2)';
                }}
                onMouseLeave={(e) => {
                  if (!settingsOpen) e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <Settings className="w-4 h-4" />
              </button>

              {settingsOpen && (
                <div
                  className="animate-fade-in absolute right-0 mt-2 w-56 rounded-2xl border p-2 shadow-2xl z-50 space-y-1"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                >
                  <button
                    type="button"
                    onClick={onToggleExifOverlay}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer"
                    style={{ color: 'var(--text)' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-2)')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      <span>EXIF на карточках</span>
                    </span>
                    <span style={{ color: showExifOverlay ? 'var(--accent)' : 'var(--muted)' }}>
                      {showExifOverlay ? 'Вкл' : 'Выкл'}
                    </span>
                  </button>

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleHidePrivate();
                        setSettingsOpen(false);
                      }}
                      className="sm:hidden w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer"
                      style={{ color: 'var(--text)' }}
                    >
                      <span className="flex items-center gap-2">
                        {hidePrivate ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>Личные фото</span>
                      </span>
                      <span style={{ color: 'var(--muted)' }}>{hidePrivate ? 'Скрыты' : 'Видны'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Owner Account Chip */}
            {isOwner && (
              <div className="relative" ref={accountRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  title={ownerName}
                  aria-expanded={accountMenuOpen}
                  className="w-8 h-8 rounded-full border overflow-hidden flex items-center justify-center relative cursor-pointer transition-colors"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={ownerName} className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-4 h-4" />
                  )}
                </button>

                {accountMenuOpen && (
                  <div
                    className="animate-fade-in absolute right-0 mt-2 w-48 rounded-2xl border p-2 shadow-2xl z-50 space-y-1"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    <div className="px-3 py-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
                      <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                        {ownerName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors"
                      style={{ color: 'var(--private-text)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--private-bg)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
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
          <div className="md:hidden pt-1.5 px-1 flex items-center gap-1 overflow-x-auto" aria-label="Разделы Обо мне">
            {ABOUT_SUB_ITEMS.map((sub) => {
              const active = aboutSubTab === sub.id;
              const showBadge = sub.id === 'photos' && isOwner && pendingWithMeCount > 0;
              return (
                <a
                  key={sub.id}
                  href={sub.path}
                  onClick={(e) => handleLinkClick(e, sub.path)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs whitespace-nowrap transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent)',
                          fontWeight: 500,
                        }
                      : {
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <span>{sub.label}</span>
                  {showBadge && (
                    <span
                      className="px-1.5 rounded-full text-[10px] font-mono"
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
    </div>
  );
}
