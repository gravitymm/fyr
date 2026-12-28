import { useLayoutEffect, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import type { Photo, SharedCollection } from '../../../shared/types';
import type { AboutSubTab, MainTab } from '../AppNav';
import { PhotoGrid } from '../PhotoGrid';
import { SiteFooter } from '../SiteFooter';
import { useCoverHue } from '../albums/coverHue';
import { filled, pill, tonal } from '../albums/shared';
import { Icon, type IconName } from '../m3/Icon';
import { OutlinedField } from '../owner/AccessUi';
import { HeroSkeleton, SharedHero, StageScreen, pickCover } from './SharedHero';

const ABOUT_TABS: Array<{ id: AboutSubTab; label: string; suffix: string }> = [
  { id: 'overview', label: 'Обзор', suffix: '/about' },
  { id: 'fursuit', label: 'Персонаж', suffix: '/about/fursuit' },
  { id: 'photos', label: 'Фото со мной', suffix: '/about/photos' },
  { id: 'events', label: 'Ивенты', suffix: '/about/events' },
];

const TABS: Array<{ id: MainTab; label: string; suffix: string; icon: IconName; iconActive: IconName }> = [
  { id: 'gallery', label: 'Галерея', suffix: '', icon: 'image', iconActive: 'imageFill' },
  { id: 'about', label: 'Обо мне', suffix: '/about', icon: 'person', iconActive: 'personFill' },
];

/** Пока цвет обложки не посчитан, страница в основном цвете сайта. */
const SITE_HUE = '182';

function useSharedHue(coverUrl: string | null, isAlbum: boolean) {
  useLayoutEffect(() => {
    // У альбома с почти серой обложкой цвет тот же, что на его странице
    if (isAlbum) return;
    const root = document.documentElement;
    root.style.transition = 'none';
    root.style.setProperty('--album-hue', SITE_HUE);
    getComputedStyle(root).getPropertyValue('--album-hue');
    root.style.transition = '';
    return () => {
      root.style.removeProperty('--album-hue');
    };
  }, [coverUrl, isAlbum]);
  useCoverHue(coverUrl);
}

interface SharedPageProps {
  token: string;
  tab: MainTab;
  aboutSubTab: AboutSubTab;
  siteName: string;
  author: string;
  /** null, пока ссылка загружается */
  shared: SharedCollection | null;
  /** Почему ссылка не открылась */
  error: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
  password: string;
  passwordError: string;
  unlocking: boolean;
  onPasswordChange: (value: string) => void;
  onUnlock: (e: FormEvent) => void;
  showExifOverlay: boolean;
  selectedIds: Set<string>;
  selectionMode: boolean;
  onToggleSelectionMode: () => void;
  onToggleSelect: (photo: Photo, shiftKey: boolean) => void;
  onOpenPhoto: (photo: Photo) => void;
  onStartDownload: () => void;
  /** Содержимое вкладки «Обо мне» */
  children: ReactNode;
}

export function SharedPage(props: SharedPageProps) {
  const { token, tab, shared, error, theme, onNavigate } = props;
  const base = `/share/${encodeURIComponent(token)}`;
  const open = shared && !shared.requiresPassword ? shared : null;
  const cover = open ? pickCover(open) : null;
  useSharedHue(cover?.thumbUrl ?? null, open?.kind === 'album');

  const link = (path: string) => ({
    href: path,
    onClick: (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      onNavigate(path);
    },
  });
  const canSelect = Boolean(open?.allowDownload);

  function renderGallery() {
    if (error) return <DeadLink error={error} onHome={() => onNavigate('/')} />;
    if (!shared) return <HeroSkeleton />;
    if (shared.requiresPassword) {
      return (
        <StageScreen icon="lock" title="Доступ по паролю">
          {shared.description && <p className="text-base whitespace-pre-line break-words">{shared.description}</p>}
          <form onSubmit={props.onUnlock} className="flex flex-col gap-4">
            <OutlinedField
              label="Пароль"
              password
              autoFocus
              value={props.password}
              onChange={(e) => props.onPasswordChange(e.target.value)}
              aria-invalid={Boolean(props.passwordError)}
            />
            {props.passwordError && (
              <div className="text-sm" role="alert" style={{ color: 'var(--danger)' }}>
                {props.passwordError}
              </div>
            )}
            <button type="submit" disabled={props.unlocking || !props.password.trim()} className={`${pill} disabled:opacity-45`} style={filled}>
              {props.unlocking ? 'Проверяю...' : 'Открыть'}
            </button>
          </form>
        </StageScreen>
      );
    }
    if (shared.photos.length === 0) {
      return (
        <StageScreen icon="image" title="Здесь пока нет снимков">
          <p className="text-base" style={{ color: 'var(--text-2)' }}>
            Загляни позже или посмотри другие фото на сайте.
          </p>
          <button type="button" onClick={() => onNavigate('/')} className={`${pill} self-start`} style={filled}>
            На сайт
          </button>
        </StageScreen>
      );
    }
    return (
      <div className="space-y-8 md:space-y-10">
        <SharedHero
          shared={shared}
          cover={cover}
          author={props.author}
          onOpenPhoto={props.onOpenPhoto}
          onOpenAbout={() => onNavigate(`${base}/about`)}
          onStartDownload={props.onStartDownload}
        />
        {/* Единственный снимок уже стоит на обложке */}
        {shared.photos.length > 1 && (
          <section>
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-brand text-[23px] md:text-[26px]">Снимки</h2>
              {canSelect && (
                <button
                  type="button"
                  aria-pressed={props.selectionMode}
                  onClick={props.onToggleSelectionMode}
                  className="h-11 px-5 inline-flex items-center gap-2 rounded-full text-sm font-medium cursor-pointer"
                  style={props.selectionMode ? filled : tonal}
                >
                  <Icon name={props.selectionMode ? 'close' : 'check'} size={20} />
                  {props.selectionMode ? 'Отменить' : 'Выбрать'}
                </button>
              )}
            </div>
            <PhotoGrid
              photos={shared.photos}
              loading={false}
              isOwner={false}
              canSelect={canSelect}
              showExifOverlay={props.showExifOverlay && shared.showMetadata}
              groupMode="flat"
              selectedIds={props.selectedIds}
              selectionMode={props.selectionMode}
              onOpenPhoto={props.onOpenPhoto}
              onToggleSelect={props.onToggleSelect}
              onToggleFavorite={() => undefined}
              emptyTitle="Фотографий нет"
              emptySubtitle=""
              scrubber={false}
            />
          </section>
        )}
      </div>
    );
  }

  return (
    <div className={`flex-1 flex flex-col min-w-0 ${error ? '' : 'pb-20 md:pb-0'}`}>
      <header className="fyr-topbar sticky top-0 z-40 shrink-0" style={{ background: 'var(--bg)' }}>
        <div className="max-w-[1328px] mx-auto h-16 px-3 md:px-6 flex items-center gap-2 md:gap-6">
          <a
            {...link('/')}
            title="Открыть основной сайт"
            className="font-brand text-[23px] h-12 inline-flex items-center min-w-0 max-md:mr-auto"
          >
            <span className="truncate">{props.siteName || 'фыр'}</span>
          </a>
          {!error && (
            <nav className="hidden md:flex items-center gap-1 mr-auto" aria-label="Навигация">
              {TABS.map((item) => {
                const active = tab === item.id;
                return (
                  <a
                    key={item.id}
                    {...link(base + item.suffix)}
                    aria-current={active ? 'page' : undefined}
                    className={`fx-chip h-11 px-5 inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap ${
                      active ? '' : 'hover:bg-[var(--surface-hover)]'
                    }`}
                    data-on={active}
                    style={active ? tonal : { color: 'var(--text-2)' }}
                  >
                    <Icon name={active ? item.iconActive : item.icon} size={20} />
                    {item.label}
                  </a>
                );
              })}
            </nav>
          )}
          <a
            {...link('/')}
            title="Открыть основной сайт"
            className={`h-11 px-5 shrink-0 inline-flex items-center gap-2 rounded-full text-sm font-medium whitespace-nowrap ${error ? 'md:ml-auto' : ''}`}
            style={tonal}
          >
            На сайт
            <Icon name="arrowOutward" size={20} />
          </a>
          <button
            type="button"
            onClick={props.onToggleTheme}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            aria-label="Сменить тему"
            className="w-12 h-12 -mr-2 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          >
            <Icon name={theme === 'dark' ? 'light' : 'dark'} />
          </button>
        </div>

        {tab === 'about' && !error && (
          <div className="max-w-[1328px] mx-auto px-3 md:px-6 pb-2 flex gap-2 overflow-x-auto no-scrollbar">
            {ABOUT_TABS.map((item) => {
              const active = props.aboutSubTab === item.id;
              return (
                <a
                  key={item.id}
                  {...link(base + item.suffix)}
                  data-on={active}
                  aria-current={active ? 'page' : undefined}
                  className={`fx-chip h-11 md:h-9 px-4 shrink-0 inline-flex items-center text-sm font-medium whitespace-nowrap border ${active ? 'border-transparent' : ''}`}
                  style={active ? tonal : { borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        )}
      </header>

      {tab === 'about' && !error ? (
        <main className="flex-1 w-full max-w-[1328px] mx-auto">{props.children}</main>
      ) : (
        <main className="flex-1 w-full max-w-[1328px] mx-auto px-3 md:px-6 py-2 md:py-3">{renderGallery()}</main>
      )}
      <SiteFooter />

      {/* Нижнее меню телефона: только эта ссылка и автор, без разделов архива */}
      {!error && (
        <nav
          aria-label="Навигация"
          className="fyr-bottomnav md:hidden fixed bottom-0 inset-x-0 z-40 flex px-1 pt-1.5 pb-safe-1"
          style={{ background: 'var(--md-surface-container)' }}
        >
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <a
                key={item.id}
                {...link(base + item.suffix)}
                aria-current={active ? 'page' : undefined}
                className="fyr-nav-item group flex-1 min-w-0 py-1.5 flex flex-col items-center gap-1"
              >
                <span
                  className="h-8 w-16 rounded-full flex items-center justify-center"
                  style={active ? tonal : { color: 'var(--md-on-surface-variant)' }}
                >
                  <Icon name={active ? item.iconActive : item.icon} />
                </span>
                <span
                  className="text-xs font-medium tracking-wide"
                  style={{ color: active ? 'var(--md-on-surface)' : 'var(--md-on-surface-variant)' }}
                >
                  {item.label}
                </span>
              </a>
            );
          })}
        </nav>
      )}
    </div>
  );
}

function DeadLink({ error, onHome }: { error: string; onHome: () => void }) {
  const expired = /истёк/.test(error);
  const missing = /не найден/.test(error);
  const gone = expired || missing;
  return (
    <StageScreen
      icon={expired ? 'calendar' : 'link'}
      title={expired ? 'Срок ссылки истёк' : missing ? 'Такой ссылки нет' : 'Не получилось открыть'}
    >
      <p className="text-base" style={{ color: 'var(--text-2)' }}>
        {gone ? 'Попроси у автора новую ссылку или посмотри другие фото на сайте.' : 'Проверь интернет и попробуй ещё раз.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {!gone && (
          <button type="button" onClick={() => window.location.reload()} className={pill} style={filled}>
            Попробовать снова
          </button>
        )}
        <button type="button" onClick={onHome} className={pill} style={gone ? filled : tonal}>
          На сайт
        </button>
      </div>
    </StageScreen>
  );
}
