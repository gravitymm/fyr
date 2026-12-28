import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Photo, SharedCollection } from '../../../shared/types';
import { api } from '../../api';
import { CountBadge, filled, pill, shapeStyle, spread } from '../albums/shared';
import { Icon, type IconName } from '../m3/Icon';
import { reducedMotion, useCountUp } from '../m3/motion';
import { Shape } from '../m3/shapes';

/** Тональный цвет поверх цветной карточки: виден и в светлой теме. */
const onCard: CSSProperties = {
  background: 'color-mix(in srgb, var(--md-on-primary-container) 14%, transparent)',
  color: 'var(--md-on-primary-container)',
};

const fullDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const trimYear = (text: string) => text.replace(/\s*г\./g, '');

/** Дата или промежуток дат по съёмке. Пусто, если снимки без даты или автор её скрыл. */
function dateLabel({ photos, showMetadata }: SharedCollection) {
  if (!showMetadata) return '';
  const times = photos.map((p) => Date.parse(p.takenAt || '')).filter((t) => t > 0);
  if (times.length === 0) return '';
  const first = times.reduce((a, b) => Math.min(a, b));
  const last = times.reduce((a, b) => Math.max(a, b));
  // Переносим строку только у тире
  return trimYear(fullDate.formatRange(first, last))
    .split(/\s*–\s*/)
    .map((part) => part.replace(/\s/g, '\u00a0'))
    .join('\u00a0– ');
}

const NAME_DATE = /^\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\s+/;
/** Названия, которые сервер и камера придумали сами: показывать их незачем. */
const GENERIC = /^(подборка \(\d+\)|фотография|общий доступ|(dsc|img|pxl|dji|_?mg)[-_]?\d+.*)?$/i;

function describe(shared: SharedCollection, hasDate: boolean) {
  const single = shared.kind !== 'album' && shared.photos.length === 1;
  const kind = shared.kind === 'album' ? 'Альбом' : single ? 'Снимок' : 'Подборка';
  const raw = shared.title.trim();
  const description = shared.description.trim();
  if (shared.kind === 'album') {
    return { kind, title: (hasDate && raw.replace(NAME_DATE, '')) || raw || 'Альбом', description };
  }
  if (!GENERIC.test(raw)) return { kind, title: raw, description };
  // Имя подборки сервер хранит в описании
  if (description && description.length <= 60 && !description.includes('\n')) return { kind, title: description, description: '' };
  return { kind, title: single ? 'Фото для тебя' : 'Снимки для тебя', description };
}

/** Обложка альбома та же, что на сайте. Если автор её не выбрал, берём горизонтальный снимок. */
export function pickCover({ photos, coverPhotoId }: SharedCollection): Photo | null {
  const chosen = coverPhotoId ? photos.find((p) => p.id === coverPhotoId) : undefined;
  return chosen ?? photos.find((p) => p.width >= p.height * 1.2) ?? photos[0] ?? null;
}

/** «Скачать ZIP»: слева сразу оригиналы, справа выбор качества. Как на странице альбома. */
function ZipSplit({ token, count, onStart }: { token: string; count: number; onStart: () => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Не прячем пункты за нижним меню телефона
    menuRef.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    }
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const start = () => {
    setOpen(false);
    onStart();
  };
  const original = api.getShareZipUrl(token, { quality: 'original' });
  const options: Array<{ url: string; title: string; hint: string; icon: IconName }> = [
    { url: original, title: 'Оригиналы', hint: `Полное качество, ${count} фото`, icon: 'download' },
    { url: api.getShareZipUrl(token, { quality: 'web' }), title: 'Для соцсетей', hint: 'Лёгкий WebP, скачается быстрее', icon: 'image' },
  ];

  return (
    <div ref={wrapRef} className="relative inline-flex gap-0.5">
      <a href={original} download onClick={start} className={`${pill} !rounded-r-md !pr-5 whitespace-nowrap`} style={filled}>
        <Icon name="download" />
        Скачать ZIP
      </a>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Выбрать качество архива"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`h-14 w-14 flex items-center justify-center cursor-pointer ${open ? 'rounded-full' : 'rounded-r-full rounded-l-md'}`}
        style={filled}
      >
        <Icon name="down" className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          className="scroll-mb-24 md:scroll-mb-4 fyr-pop absolute z-40 left-0 top-full mt-2 w-72 max-w-[calc(100vw-4.5rem)] rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--surface-2)', color: 'var(--text)', transformOrigin: 'top left' }}
        >
          {options.map((o) => (
            <a
              key={o.title}
              href={o.url}
              download
              role="menuitem"
              onClick={start}
              className="flex items-center gap-3 min-h-14 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)]"
            >
              <Icon name={o.icon} />
              <span className="min-w-0">
                <span className="block text-base">{o.title}</span>
                <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                  {o.hint}
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/** Описание: длинное сворачивается до четырёх строк. */
function Description({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 2);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, open]);

  return (
    <div className="mt-2">
      <p ref={ref} className={`text-base whitespace-pre-line break-words ${open ? '' : 'line-clamp-4'}`}>
        {text}
      </p>
      {(long || open) && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="h-11 -ml-3 px-3 inline-flex items-center gap-1 rounded-full text-sm font-medium cursor-pointer"
          style={{ color: 'var(--md-primary)' }}
        >
          {open ? 'Свернуть' : 'Читать дальше'}
          <Icon name="down" size={20} className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
}

interface SharedHeroProps {
  shared: SharedCollection;
  cover: Photo | null;
  author: string;
  onOpenPhoto: (photo: Photo) => void;
  onOpenAbout: () => void;
  onStartDownload: () => void;
}

export function SharedHero({ shared, cover, author, onOpenPhoto, onOpenAbout, onStartDownload }: SharedHeroProps) {
  const count = shared.photos.length;
  const shownCount = useCountUp(count);
  const date = useMemo(() => dateLabel(shared), [shared]);
  const { kind, title, description } = describe(shared, Boolean(date));
  // Без даты и описания карточка подписана автором
  const subtitle = date || (description ? '' : `Фото: ${author}`);
  const accent = useMemo(
    () => spread(shared.photos, 1, cover?.id).find((p) => p.id !== cover?.id) ?? null,
    [shared.photos, cover]
  );
  const accentPlace =
    'absolute -right-8 bottom-3 w-32 h-32 lg:-right-4 lg:bottom-auto lg:-top-4 lg:w-[220px] lg:h-[220px] xl:w-[248px] xl:h-[248px]';

  return (
    <section>
      <div className="mb-4 lg:mb-3">
        <p className="text-sm font-medium lg:hidden" style={{ color: 'var(--md-primary)' }}>
          {kind}
        </p>
        <h1 className="lg:hidden font-brand text-[23px] leading-8 break-words">{title}</h1>
        <span className="hidden lg:block font-brand text-[23px]">{kind}</span>
      </div>

      <div className="relative z-20 flex flex-col-reverse lg:flex-row gap-3 lg:gap-4 lg:min-h-[560px] xl:min-h-[620px]">
        <div
          className="group fyr-rise relative z-10 lg:w-[380px] xl:w-[440px] shrink-0 rounded-[28px] max-lg:min-h-[204px] p-6 xl:p-8 lg:!pt-[240px] xl:!pt-[264px] flex flex-col justify-end gap-4 lg:gap-5"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <div className="absolute inset-0 rounded-[28px] overflow-hidden pointer-events-none" aria-hidden="true">
            {accent ? (
              <img src={accent.mediumUrl} alt="" className={`fyr-shape object-cover ${accentPlace}`} style={shapeStyle('cookie12', 'cookie7')} />
            ) : (
              <span
                className={`fyr-shape flex items-center justify-center ${accentPlace}`}
                style={{ ...shapeStyle('cookie12', 'sunny'), ...onCard }}
              >
                <Icon name="camera" size={56} />
              </span>
            )}
          </div>
          {(subtitle || description) && (
            <div className="relative max-lg:pr-20 lg:hidden">
              {subtitle && <p className="font-brand text-[17px] pr-6">{subtitle}</p>}
              {description && <Description text={description} />}
            </div>
          )}
          <div className="relative hidden lg:block">
            <h1 className={`font-brand break-words ${title.length > 40 ? 'text-[23px] leading-8' : 'text-[29px] xl:text-[36px]'}`}>{title}</h1>
            {subtitle && <p className="text-[22px] leading-7 mt-1">{subtitle}</p>}
            {description && <Description text={description} />}
          </div>
          <div className="relative z-10 flex flex-wrap items-center gap-2">
            {shared.allowDownload && count > 0 && <ZipSplit token={shared.token} count={count} onStart={onStartDownload} />}
            <button type="button" onClick={onOpenAbout} className={`${pill} fyr-on-card`} style={onCard}>
              <Icon name="person" />
              О фотографе
            </button>
          </div>
          {shared.expiresAt && (
            <p className="relative text-sm max-lg:pr-20">Ссылка работает до {trimYear(fullDate.format(new Date(shared.expiresAt)))}</p>
          )}
        </div>

        <div className="group relative lg:flex-1 min-w-0 h-[88vw] max-h-[480px] lg:h-auto lg:max-h-none">
          {cover ? (
            <button
              type="button"
              onClick={() => onOpenPhoto(cover)}
              aria-label="Открыть снимок"
              className="absolute inset-0 w-full h-full rounded-[28px] overflow-hidden cursor-pointer active:!scale-[0.99]"
              style={{ background: 'var(--surface-2)' }}
            >
              <img
                src={cover.mediumUrl}
                alt={title}
                className="animate-fade w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
              />
            </button>
          ) : (
            <ShapeStage icon="image" className="absolute inset-0" />
          )}
          {count > 1 && (
            <div className="fyr-rise pointer-events-none absolute z-20 right-4 -bottom-14 lg:right-auto lg:bottom-11 lg:-left-[72px]">
              <CountBadge count={shownCount} size={124} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Панель с фигурами вместо обложки: пока снимков нет или их нельзя показать. */
export function ShapeStage({ icon, busy = false, className = '' }: { icon: IconName; busy?: boolean; className?: string }) {
  return (
    <div
      className={`group rounded-[28px] overflow-hidden flex items-center justify-center ${className}`}
      style={{ background: 'var(--md-primary-container)' }}
      aria-hidden="true"
    >
      <div className="relative w-52 h-52 lg:w-80 lg:h-80">
        <Shape shape="cookie12" hover="sunny" idle={busy ? 'spin' : 'sway'} className="absolute inset-0 m-auto w-36 h-36 lg:w-56 lg:h-56" style={filled}>
          <span className="w-full h-full flex items-center justify-center">
            <Icon name={icon} size={56} />
          </span>
        </Shape>
        <Shape shape="sunny" hover="cookie7" idle="spin" className="absolute left-0 bottom-1 w-14 h-14 lg:w-20 lg:h-20" style={{ background: 'var(--md-tertiary)' }} />
        <Shape shape="clover" hover="circle" idle="sway" className="absolute right-0 top-1 w-16 h-16 lg:w-24 lg:h-24" style={onCard} />
      </div>
    </div>
  );
}

/** Экран той же формы, что и шапка с обложкой: пароль, ошибка, пустая ссылка. */
export function StageScreen({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <section className="flex flex-col-reverse lg:flex-row gap-3 lg:gap-4 lg:min-h-[560px]">
      <div
        className="fyr-rise lg:w-[440px] shrink-0 rounded-[28px] p-6 lg:p-8 flex flex-col justify-end gap-5"
        style={{ background: 'var(--surface)' }}
      >
        <h1 className="font-brand text-[23px] leading-8 lg:text-[29px] lg:leading-10 break-words">{title}</h1>
        {children}
      </div>
      <ShapeStage icon={icon} className="h-64 lg:h-auto lg:flex-1" />
    </section>
  );
}

export function HeroSkeleton() {
  return (
    <section aria-busy="true" aria-label="Открываю снимки">
      <div className="h-8 w-40 rounded-full mb-4 lg:mb-3 animate-pulse" style={{ background: 'var(--surface-2)' }} />
      <div className="flex flex-col-reverse lg:flex-row gap-3 lg:gap-4 lg:h-[560px] xl:h-[620px]">
        <div className="h-48 lg:h-auto lg:w-[380px] xl:w-[440px] shrink-0 rounded-[28px] animate-pulse" style={{ background: 'var(--surface)' }} />
        <ShapeStage icon="image" busy className="h-[88vw] max-h-[480px] lg:h-auto lg:max-h-none lg:flex-1" />
      </div>
    </section>
  );
}
