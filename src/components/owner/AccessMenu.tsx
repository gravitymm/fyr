import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { AboutProfile, Album, GalleryCounts } from '../../../shared/types';
import { Icon, type IconName } from '../m3/Icon';
import { Shape, type ShapeName } from '../m3/shapes';
import { ZipDownloadButton } from '../ZipDownloadButton';
import { AccessDialog, AccessIcon, CloseButton, PhotoFan, SegmentGroup, SwitchRow, btn, filled, mediumUrl, primaryTone, tonal } from './AccessUi';

interface AccessMenuProps {
  counts: GalleryCounts;
  hidePrivate: boolean;
  theme: 'dark' | 'light';
  showExifOverlay: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onToggleHidePrivate: () => void;
  onToggleTheme: () => void;
  onToggleExifOverlay: () => void;
  onOpenUpload: () => void;
  onOpenShortcuts: () => void;
  onLogout: () => void;
}

// Последние данные живут между открытиями, чтобы меню не мигало пустым
let cache: { about: AboutProfile; albums: Album[] } | null = null;

/** Меню владельца: карточка у левого края на компьютере, лист снизу на телефоне. */
export function AccessMenu(props: AccessMenuProps) {
  const { counts, hidePrivate, onClose } = props;
  const [data, setData] = useState(cache);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getAbout(), api.getAlbums(hidePrivate)])
      .then(([about, albums]) => {
        cache = { about, albums };
        if (!cancelled) setData(cache);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hidePrivate]);

  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  /** Открыть страницу и попросить её сразу показать нужное окно. */
  const openWith = (path: string, event: string) =>
    run(() => {
      props.onNavigate(path);
      window.setTimeout(() => window.dispatchEvent(new Event(event)), 420);
    });

  const covers = (data?.albums ?? []).flatMap((a) => (a.coverUrl && !a.isPrivate ? [mediumUrl(a.coverUrl)] : []));
  const tilePhoto = covers[3] ?? covers[0];
  const avatar = data?.about.avatarUrl;

  const sections: Array<{ label: string; icon: IconName; path: string; count?: number; shape: ShapeName; hover: ShapeName; blue?: boolean }> = [
    { label: 'Избранное', icon: 'heart', path: '/favorites', count: counts.favorites, shape: 'burst', hover: 'heart' },
    ...(hidePrivate
      ? []
      : [{ label: 'Скрытое', icon: 'person', path: '/private', count: counts.private, shape: 'arch', hover: 'cookie4' } as const]),
    { label: 'Ссылки', icon: 'link', path: '/shares', count: counts.shares, shape: 'clover', hover: 'cookie12' },
    { label: 'Корзина', icon: 'trash', path: '/trash', count: counts.trash, shape: 'verySunny', hover: 'sunny', blue: true },
  ];

  return (
    <AccessDialog
      label="Меню владельца"
      onClose={onClose}
      align="md:items-start md:justify-start md:pl-[104px] md:pt-4 md:pr-4"
      className="md:max-w-[720px] md:!max-h-[calc(100dvh-32px)] bg-[var(--surface)]"
      style={{ transformOrigin: 'top left' }}
    >
      <div className="px-4 pt-4 pb-safe-4 md:px-6 md:pt-3 md:pb-6">
        <div className="hidden md:flex items-center justify-between -mr-2">
          <h2 className="font-brand text-[17px]" style={{ color: 'var(--text-2)' }}>
            Меню владельца
          </h2>
          <CloseButton onClick={onClose} />
        </div>

        <div className="group flex items-center gap-3 md:gap-5 md:mt-3">
          <span className="block w-[72px] h-[72px] md:w-[84px] md:h-[84px] shrink-0">
            <Shape shape="cookie12" hover="heart" idle="sway" className="w-full h-full" style={tonal}>
              {avatar ? (
                <img src={avatar} alt="" />
              ) : (
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="person" size={32} />
                </span>
              )}
            </Shape>
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-brand text-[17px] md:text-[23px] truncate">{data?.about.displayName ?? 'Фыр Фыр'}</div>
            <div className="text-base font-medium" style={{ color: 'var(--text-2)' }}>
              {counts.all} фото<span className="hidden md:inline"> в архиве</span>
            </div>
          </div>
          <button type="button" onClick={openWith('/about', 'fyr:edit-profile')} aria-label="Править профиль" className={btn} style={tonal}>
            <AccessIcon name="edit" />
            <span className="md:hidden">Править</span>
            <span className="hidden md:inline">Править профиль</span>
          </button>
        </div>

        <div className="grid grid-cols-[224fr_140fr] md:grid-cols-[408fr_248fr] gap-4 mt-5">
          <div
            className="group fyr-rise relative h-[208px] md:h-[232px] rounded-[28px] overflow-hidden p-4 md:p-6 flex flex-col justify-end items-start"
            style={primaryTone}
          >
            <PhotoFan
              urls={covers.slice(0, 3)}
              ringColor="var(--md-primary-container)"
              className="!absolute right-1/2 translate-x-1/2 md:translate-x-0 md:right-4 top-3 md:top-6 w-[132px] h-[76px] md:w-[180px] md:h-[112px] [--fan-l:-22%] [--fan-r:22%]"
              sideClass="w-[92px] h-[68px] md:w-[132px] md:h-[96px] rounded-2xl"
              mainClass="w-[92px] h-[76px] md:w-[132px] md:h-[112px] rounded-2xl"
            />
            <div className="relative font-brand text-[17px]">Новые снимки</div>
            <div className="relative hidden md:block text-base font-medium mt-1">Фото или архив целиком</div>
            <button type="button" onClick={run(props.onOpenUpload)} aria-label="Загрузить фото" className={`${btn} relative mt-4 md:mt-5`} style={filled}>
              <Icon name="upload" size={20} />
              Загрузить
            </button>
          </div>

          <button
            type="button"
            onClick={openWith('/albums', 'fyr:new-album')}
            className="group fyr-rise relative h-[208px] md:h-[232px] rounded-[28px] overflow-hidden cursor-pointer text-left"
            style={{ ...tonal, animationDelay: '50ms' }}
          >
            {tilePhoto && <img src={tilePhoto} alt="" className="fx-zoom absolute inset-0 w-full h-full object-cover" />}
            <span className="absolute left-4 top-4 w-11 h-11 md:w-14 md:h-14">
              <Shape shape="cookie12" hover="sunny" className="w-full h-full" style={filled}>
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="add" />
                </span>
              </Shape>
            </span>
            <span
              className="absolute left-2 md:left-3 bottom-3 rounded-2xl px-3 md:px-4 h-9 md:h-11 inline-flex items-center text-sm md:text-base font-medium whitespace-nowrap"
              style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
            >
              Новый альбом
            </span>
          </button>
        </div>

        <div className="grid grid-flow-col auto-cols-fr gap-2 md:gap-4 mt-4">
          {sections.map((s, i) => (
            <button
              key={s.path}
              type="button"
              onClick={run(() => props.onNavigate(s.path))}
              className="group fx-card fyr-rise relative h-[108px] md:h-[136px] rounded-[20px] md:rounded-[28px] flex flex-col items-center justify-center gap-2 md:gap-3 min-w-0 cursor-pointer"
              style={{ background: 'var(--surface-2)', animationDelay: `${100 + i * 50}ms` }}
            >
              <span className="relative block w-12 h-12 md:w-[60px] md:h-[60px]">
                <Shape
                  shape={s.shape}
                  hover={s.hover}
                  className="w-full h-full"
                  style={s.blue ? { background: 'color-mix(in srgb, var(--md-tertiary) 34%, var(--surface-2))' } : tonal}
                >
                  <span className="w-full h-full flex items-center justify-center">
                    <Icon name={s.icon} />
                  </span>
                </Shape>
                {Boolean(s.count) && (
                  <span
                    className="absolute -right-2.5 -top-1.5 min-w-5 h-5 px-1.5 rounded-full text-[11px] font-medium flex items-center justify-center tabular-nums"
                    style={filled}
                  >
                    {s.count}
                  </span>
                )}
              </span>
              <span className="text-sm md:text-base font-medium">{s.label}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 md:grid md:grid-cols-[284fr_372fr] md:gap-4 max-md:rounded-[28px] max-md:p-4 max-md:bg-[var(--surface-2)]">
          <div className="md:rounded-[28px] md:p-5 md:bg-[var(--surface-2)] flex flex-col justify-between">
            <div className="hidden md:block text-[22px]">Тема сайта</div>
            <SegmentGroup
              label="Тема сайта"
              value={props.theme}
              onChange={(next) => next !== props.theme && props.onToggleTheme()}
              items={[
                { id: 'dark', label: 'Тёмная', icon: <Icon name="dark" size={20} /> },
                { id: 'light', label: 'Светлая', icon: <Icon name="light" size={20} /> },
              ]}
            />
          </div>
          <div className="max-md:mt-3 md:rounded-[28px] md:px-5 md:py-3.5 md:bg-[var(--surface-2)] space-y-3">
            <SwitchRow label="Прятать скрытые фото" hint="Не показывать в ленте" checked={hidePrivate} onChange={props.onToggleHidePrivate} />
            <SwitchRow label="EXIF на фото" hint="Камера, объектив, выдержка" checked={props.showExifOverlay} onChange={props.onToggleExifOverlay} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 mt-3 -mx-2 md:mx-0" style={{ color: 'var(--md-primary)' }}>
          {counts.all > 0 && (
            <ZipDownloadButton
              originalUrl={`/api/photos/zip?quality=original${hidePrivate ? '&hidePrivate=1' : ''}`}
              webUrl={`/api/photos/zip?quality=web${hidePrivate ? '&hidePrivate=1' : ''}`}
              count={counts.all}
              label="Скачать все"
              placement="top-left"
              onStartDownload={() => onClose()}
            />
          )}
          <button type="button" onClick={run(() => props.onNavigate('/stats'))} className={`${btn} max-md:!px-3 hover:bg-[var(--accent-soft)]`}>
            <Icon name="barChart" size={20} />
            Статистика
          </button>
          <button type="button" onClick={run(props.onOpenShortcuts)} className={`${btn} max-md:!px-3 hover:bg-[var(--accent-soft)]`}>
            <Icon name="keyboard" size={20} />
            Горячие клавиши
          </button>
          <button type="button" onClick={run(() => props.onNavigate('/map'))} className={`${btn} max-md:!px-3 hover:bg-[var(--accent-soft)]`}>
            <Icon name="pin" size={20} />
            Карта{counts.map ? `, ${counts.map}` : ''}
          </button>
          <button type="button" onClick={run(props.onLogout)} className={`${btn} max-md:!px-3 ml-auto hover:bg-[var(--accent-soft)]`}>
            Выйти
          </button>
        </div>
        <div className="md:hidden text-sm font-medium px-1 mt-1" style={{ color: 'var(--text-2)' }}>
          Ты вошёл как владелец
        </div>
      </div>
    </AccessDialog>
  );
}
