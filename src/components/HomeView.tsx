import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api } from '../api';
import { Icon } from './m3/Icon';
import { PEOPLE_SHAPES, Shape } from './m3/shapes';
import { useWalks, type Walk } from './walks';
import { reducedMotion, reveal, useCountUp } from './m3/motion';
import type {
  AboutProfile,
  Album,
  EventItem,
  GalleryCounts,
  Photo,
  PhotoWithMe,
  SubjectCluster,
} from '../../shared/types';

interface HomeViewProps {
  about: AboutProfile;
  albums: Album[];
  photos: Photo[];
  counts: GalleryCounts;
  hidePrivate: boolean;
  onNavigate: (path: string) => void;
  onSubmitWithMe: () => void;
}

const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const medium = (url: string) => url.replace('/api/media/thumb/', '/api/media/medium/');

function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

const panel = { background: 'var(--surface-2)' };
const high = { background: 'var(--md-surface-container-highest)' };
const tonal = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
const filled = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
const primaryTone = { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' };
const tertiaryTone = { background: 'var(--md-tertiary)', color: 'var(--md-surface)' };
const pill = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full text-sm font-medium cursor-pointer';
const pillLarge = 'inline-flex items-center justify-center gap-2 h-14 px-6 rounded-full text-base font-medium';
const step = (i: number) => ({ '--i': i }) as CSSProperties;

function SectionTitle({ title, action, onAction }: { title: string; action: string; onAction: () => void }) {
  return (
    <div ref={reveal} className="fx-rise flex items-center justify-between gap-3 mb-4 md:mb-5">
      <h2 className="font-brand text-[23px] md:text-[26px]">{title}</h2>
      <button
        type="button"
        onClick={onAction}
        aria-label={action}
        className={`group ${pill} hover:bg-[var(--accent-soft)]`}
        style={{ color: 'var(--md-primary)' }}
      >
        <span className="md:hidden">Все</span>
        <span className="hidden md:inline">{action}</span>
      </button>
    </div>
  );
}

const walkCaption = (w: Walk) => `${w.date ? `${dayMonth.format(w.date)}, ` : ''}${w.album.photoCount} фото`;

/** Карусель из последних прогулок: кадры меняют ширину, пока сменяют друг друга. */
function Hero({
  walks,
  about,
  total,
  onNavigate,
}: {
  walks: Walk[];
  about: AboutProfile;
  total: number;
  onNavigate: (p: string) => void;
}) {
  const [slide, setSlide] = useState<{ index: number; prev: number; dir: 'next' | 'prev' }>({
    index: 0,
    prev: -1,
    dir: 'next',
  });
  const [hovered, setHovered] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const swiped = useRef(false);
  const shownTotal = useCountUp(total);
  const count = walks.length;
  const index = Math.min(slide.index, Math.max(0, count - 1));
  const current = walks[index];

  useEffect(() => {
    if (!rootRef.current) return;
    const io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    io.observe(rootRef.current);
    return () => io.disconnect();
  }, []);

  const goTo = (next: number, dir: 'next' | 'prev') => {
    if (count < 2 || next === index) return;
    setSlide({ index: (next + count) % count, prev: index, dir });
  };
  const state = (i: number) => {
    if (i === index) return slide.prev < 0 ? 'on' : `in-${slide.dir}`;
    return i === slide.prev ? `out-${slide.dir}` : undefined;
  };
  const open = () => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    if (current) onNavigate(`/albums/${current.album.id}`);
  };

  const dots = (
    <div className="flex items-center gap-2">
      {walks.map((w, i) => (
        <button
          key={w.album.id}
          type="button"
          aria-label={w.album.name}
          aria-current={i === index}
          onClick={() => goTo(i, i > index ? 'next' : 'prev')}
          className="relative h-2 rounded-full overflow-hidden cursor-pointer"
          style={{
            width: i === index ? 24 : 8,
            background: i === index ? 'var(--md-secondary-container)' : 'var(--md-outline)',
            transition: 'width 520ms var(--spring), background-color 300ms',
          }}
        >
          {i === index && count > 1 && (
            <span
              key={slide.index}
              className="fx-fill absolute inset-0"
              style={{ background: 'var(--md-primary)' }}
              onAnimationEnd={() => {
                if (!reducedMotion()) goTo(index + 1, 'next');
              }}
            />
          )}
        </button>
      ))}
    </div>
  );

  const avatar = (size: string) =>
    about.avatarUrl && (
      <span className={`block shrink-0 ${size}`}>
        <Shape shape="cookie12" hover="heart" idle="sway" className="w-full h-full">
          <img src={about.avatarUrl} alt="" />
        </Shape>
      </span>
    );

  return (
    <section
      ref={rootRef}
      className={hovered || offscreen ? 'fx-paused' : ''}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className="relative h-[252px] sm:h-[360px] lg:h-[560px] rounded-[28px] overflow-hidden"
        style={{ ...panel, touchAction: 'pan-y' }}
        onTouchStart={(e) => {
          touchX.current = e.touches[0].clientX;
          swiped.current = false;
        }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) < 40) return;
          swiped.current = true;
          window.setTimeout(() => (swiped.current = false), 400);
          goTo(dx < 0 ? index + 1 : index - 1, dx < 0 ? 'next' : 'prev');
        }}
      >
        {walks.map((w, i) => (
          <div key={w.album.id} className="fx-slide cursor-pointer" data-state={state(i)} onClick={open}>
            <div className="fx-parallax">
              <img src={medium(w.album.coverUrl!)} alt={w.album.name} draggable={false} />
            </div>
          </div>
        ))}
        {current && (
          <div
            className="hidden lg:block absolute left-6 top-6 rounded-[28px] px-6 pt-[18px] pb-5 max-w-sm"
            style={{ background: 'var(--md-surface)' }}
          >
            <div key={current.album.id} className={slide.prev < 0 ? '' : 'fx-swap'}>
              <div className="font-brand text-[17px]">{current.album.name}</div>
              <div className="text-sm font-medium mt-1" style={{ color: 'var(--text-2)' }}>
                {walkCaption(current)}
              </div>
            </div>
            <button type="button" onClick={open} className={`${pill} mt-3`} style={filled}>
              Смотреть
            </button>
          </div>
        )}
        {count > 1 && (
          <div
            className="hidden lg:flex absolute left-[calc((100%-300px)/2)] -translate-x-1/2 bottom-6 items-center gap-3 h-14 p-1.5 rounded-full"
            style={{ background: 'var(--md-surface)' }}
          >
            <button
              type="button"
              aria-label="Предыдущая прогулка"
              onClick={() => goTo(index - 1, 'prev')}
              className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
              style={tonal}
            >
              <Icon name="left" />
            </button>
            {dots}
            <button
              type="button"
              aria-label="Следующая прогулка"
              onClick={() => goTo(index + 1, 'next')}
              className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
              style={tonal}
            >
              <Icon name="right" />
            </button>
          </div>
        )}
        <div
          className="group hidden lg:flex absolute right-6 bottom-6 w-[276px] flex-col items-center p-5 rounded-[28px] text-center"
          style={{ background: 'var(--md-surface)' }}
        >
          {avatar('w-[136px] h-[136px]')}
          <div className="font-brand text-[29px] mt-2">{about.displayName}</div>
          <div className="text-base font-medium mt-1" style={{ color: 'var(--text-2)' }}>
            {shownTotal} фото в архиве
          </div>
          <button type="button" onClick={() => onNavigate('/about')} className={`${pill} mt-3`} style={filled}>
            Кто такой Фыр
          </button>
        </div>
      </div>

      {current && (
        <div className="lg:hidden mt-3">
          <div className="flex items-center justify-between gap-3">
            <div key={current.album.id} className={`min-w-0 ${slide.prev < 0 ? '' : 'fx-swap'}`}>
              <div className="font-brand text-[17px] truncate">{current.album.name}</div>
              <div className="text-sm" style={{ color: 'var(--text-2)' }}>
                {walkCaption(current)}
              </div>
            </div>
            <button type="button" onClick={open} className={pill} style={filled}>
              Смотреть
            </button>
          </div>
          {count > 1 && <div className="flex justify-center mt-3">{dots}</div>}
        </div>
      )}
      <div
        className="group lg:hidden flex items-center gap-4 min-h-[164px] p-5 mt-5 rounded-[28px]"
        style={primaryTone}
      >
        {avatar('w-[124px] h-[124px]')}
        <div className="flex flex-col items-start min-w-0">
          <div className="font-brand text-[23px]">{about.displayName}</div>
          <div className="text-sm font-medium mt-0.5">{shownTotal} фото в архиве</div>
          <button type="button" onClick={() => onNavigate('/about')} className={`${pill} mt-3`} style={filled}>
            Кто такой Фыр
          </button>
        </div>
      </div>
    </section>
  );
}

/** «Кто в кадре»: трое самых снятых крупно, остальные фигурами. */
function People({ people, onNavigate }: { people: SubjectCluster[]; onNavigate: (p: string) => void }) {
  const [first, ...rest] = people;
  const podium = rest.slice(0, 2);
  const others = rest.slice(2, 10);
  const open = (s: SubjectCluster) => onNavigate(`/search/person/${encodeURIComponent(s.id)}`);
  const firstCount = useCountUp(first.photoCount);
  const face = (s: SubjectCluster, place: number, size: string, idle?: 'sway') => (
    <span ref={reveal} className={`fx-pop block shrink-0 ${size}`} style={step(place % 8)}>
      <Shape shape={PEOPLE_SHAPES[place][0]} hover={PEOPLE_SHAPES[place][1]} idle={idle} className="w-full h-full">
        <img src={s.coverCropUrl} alt="" loading="lazy" />
      </Shape>
    </span>
  );

  return (
    <section>
      <SectionTitle title="Кто в кадре" action="Все персонажи" onAction={() => onNavigate('/search')} />
      <div className="grid grid-cols-2 lg:grid-cols-[560fr_344fr_344fr] gap-3 md:gap-4">
        <div ref={reveal} className="fx-rise col-span-2 lg:col-span-1">
          <button
            type="button"
            onClick={() => open(first)}
            className="group fx-card relative w-full h-[208px] lg:h-[320px] flex items-center gap-5 xl:gap-6 px-5 xl:px-7 rounded-[28px] text-left cursor-pointer overflow-hidden bg-[var(--surface-2)] lg:bg-[var(--md-primary-container)] lg:text-[var(--md-on-primary-container)]"
          >
            <span className="absolute right-4 top-4 w-14 h-14 lg:w-[72px] lg:h-[72px]">
              <Shape shape="verySunny" hover="cookie12" idle="spin" className="w-full h-full" style={filled}>
                <span className="w-full h-full flex items-center justify-center font-brand text-[17px] lg:text-[23px]">1</span>
              </Shape>
            </span>
            {face(first, 0, 'w-[168px] h-[168px] lg:w-[210px] lg:h-[210px] xl:w-[268px] xl:h-[268px]', 'sway')}
            <span className="min-w-0">
              <span className="block font-brand text-[23px] xl:text-[36px] xl:leading-[44px] break-words">{first.name}</span>
              <span className="block text-base xl:text-[22px] mt-1">{firstCount} фото</span>
            </span>
          </button>
        </div>
        {podium.map((s, i) => (
          <div key={s.id} ref={reveal} className="fx-rise min-w-0" style={step(i + 1)}>
            <button
              type="button"
              onClick={() => open(s)}
              className="group fx-card relative w-full h-[216px] lg:h-[320px] flex flex-col items-center justify-center gap-3 p-4 rounded-[28px] cursor-pointer"
              style={panel}
            >
              <span
                className="absolute left-3 top-3 lg:left-4 lg:top-4 z-10 w-10 h-10 lg:w-14 lg:h-14 rounded-full flex items-center justify-center font-brand text-sm lg:text-[17px]"
                style={tonal}
              >
                {i + 2}
              </span>
              {face(s, i + 1, 'w-32 h-32 lg:w-[196px] lg:h-[196px]', 'sway')}
              <span className="text-center max-w-full">
                <span className="block font-brand text-[17px] truncate">{s.name}</span>
                <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                  {s.photoCount} фото
                </span>
              </span>
            </button>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-x-2 gap-y-5 mt-5 md:mt-6">
        {others.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => open(s)}
            className={`group flex-col items-center gap-2 cursor-pointer min-w-0 ${i > 2 ? 'hidden sm:flex' : 'flex'}`}
          >
            {face(s, i + 3, 'w-[108px] h-[108px] xl:w-32 xl:h-32 max-w-full')}
            <span className="text-center max-w-full">
              <span className="block text-base font-medium truncate">{s.name}</span>
              <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                {s.photoCount} фото
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Walks({ walks, onNavigate }: { walks: Walk[]; onNavigate: (p: string) => void }) {
  const [main, second, third, fourth] = walks;
  // Обложка нажатой карточки перелетает на своё место на странице альбома
  const open = (w: Walk, card: HTMLElement) => {
    card.querySelector<HTMLElement>('[data-cover]')?.style.setProperty('view-transition-name', 'fyr-album-cover');
    onNavigate(`/albums/${w.album.id}`);
  };
  // По бокам кадры из разных мест альбома, чтобы не повторять обложку
  const fan = [0.35, 0.75]
    .map((at) => main.photos[Math.floor(main.photos.length * at)])
    .filter((p) => p && p.id !== main.album.coverPhotoId);

  const photoTile = (w: Walk, shape: string, centered: boolean) => (
    <button
      type="button"
      onClick={(e) => open(w, e.currentTarget)}
      className={`group fx-card relative block w-full h-full overflow-hidden cursor-pointer ${shape}`}
      style={panel}
    >
      <img data-cover src={medium(w.album.coverUrl!)} alt="" loading="lazy" className="fx-zoom absolute inset-0 w-full h-full object-cover" />
      <span
        className={`absolute rounded-2xl py-2 max-w-[calc(100%-32px)] ${centered ? 'bottom-14 lg:bottom-4 px-2.5 lg:px-4 left-1/2 -translate-x-1/2 text-center' : 'bottom-4 px-4 left-4 text-left'}`}
        style={{ background: 'var(--md-surface)' }}
      >
        <span className="block text-base font-medium truncate">{w.album.name}</span>
        <span className={`block whitespace-nowrap ${centered ? 'text-xs lg:text-sm' : 'text-sm'}`} style={{ color: 'var(--text-2)' }}>
          {walkCaption(w)}
        </span>
      </span>
    </button>
  );

  return (
    <section>
      <SectionTitle title="Прогулки" action="Все альбомы" onAction={() => onNavigate('/albums')} />
      <div className="grid grid-cols-2 lg:grid-cols-[648fr_300fr_300fr] gap-3 md:gap-4">
        <div ref={reveal} className="fx-rise col-span-2 lg:col-span-1">
          <button
            type="button"
            onClick={(e) => open(main, e.currentTarget)}
            className="group fx-card w-full h-[440px] sm:h-[420px] flex flex-col rounded-[28px] p-5 md:p-6 overflow-hidden text-left cursor-pointer"
            style={high}
          >
            <span className="fx-fan relative flex-1 w-full flex items-center justify-center">
              {fan[0] && <img src={fan[0].thumbUrl} alt="" loading="lazy" className="fx-fan-left absolute w-[200px] h-[214px] sm:w-[241px] sm:h-[257px] rounded-[28px] object-cover" />}
              {fan[1] && <img src={fan[1].thumbUrl} alt="" loading="lazy" className="fx-fan-right absolute w-[200px] h-[214px] sm:w-[241px] sm:h-[257px] rounded-[28px] object-cover" />}
              <img
                data-cover
                src={medium(main.album.coverUrl!)}
                alt=""
                className="fx-fan-main relative w-[224px] h-[224px] sm:w-64 sm:h-64 rounded-[28px] object-cover"
                style={{ boxShadow: '0 0 0 8px var(--md-surface-container-highest)' }}
              />
            </span>
            <span className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-4">
              <span className="min-w-0">
                <span className="block font-brand text-[20px] md:text-[23px] truncate">{main.album.name}</span>
                <span className="block text-base" style={{ color: 'var(--text-2)' }}>
                  {walkCaption(main)}
                </span>
              </span>
              <span className={`${pillLarge} shrink-0`} style={filled}>
                Смотреть
              </span>
            </span>
          </button>
        </div>
        {second && (
          <div ref={reveal} className="fx-rise min-w-0 h-[260px] lg:h-[420px]" style={step(1)}>
            <button
              type="button"
              onClick={(e) => open(second, e.currentTarget)}
              className="group fx-card w-full h-full flex flex-col rounded-[28px] overflow-hidden text-left cursor-pointer"
              style={panel}
            >
              <span className="block w-full flex-1 min-h-0 lg:flex-none lg:h-[272px] overflow-hidden rounded-[28px]">
                <img data-cover src={medium(second.album.coverUrl!)} alt="" loading="lazy" className="fx-zoom w-full h-full object-cover" />
              </span>
              <span className="block w-full p-4 lg:px-5">
                <span className="block text-base lg:font-brand lg:text-[17px] font-medium truncate">{second.album.name}</span>
                <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                  {walkCaption(second)}
                </span>
                <span className={`${pill} !hidden lg:!inline-flex mt-3`} style={tonal}>
                  Открыть
                </span>
              </span>
            </button>
          </div>
        )}
        {third && (
          <div className="flex flex-col gap-3 md:gap-4 min-w-0 h-[260px] lg:h-[420px]">
            <div ref={reveal} className="fx-rise flex-1 min-h-0" style={step(2)}>
              {photoTile(third, 'rounded-[50%]', true)}
            </div>
            {fourth && (
              <div ref={reveal} className="fx-rise hidden lg:block flex-1 min-h-0" style={step(3)}>
                {photoTile(fourth, 'rounded-[28px]', false)}
              </div>
            )}
          </div>
        )}
        {fourth && (
          <div ref={reveal} className="fx-rise lg:hidden col-span-2 h-[180px]" style={step(1)}>
            {photoTile(fourth, 'rounded-[28px]', false)}
          </div>
        )}
      </div>
    </section>
  );
}

/** Сколько снимков в двух самых снимаемых местах: город с окрестностями считаем одним местом, как на общей карте. */
function topPlaces(photos: Photo[]): number[] {
  const spots: Array<{ lat: number; lng: number; n: number }> = [];
  for (const p of photos) {
    if (p.lat === null || p.lng === null) continue;
    const near = spots.find((s) => Math.abs(s.lat - p.lat!) < 2 && Math.abs(s.lng - p.lng!) < 4);
    if (near) near.n += 1;
    else spots.push({ lat: p.lat, lng: p.lng, n: 1 });
  }
  return spots.map((s) => s.n).sort((a, b) => b - a).slice(0, 2);
}

function Discover({
  photos,
  mapCount,
  events,
  withMe,
  onNavigate,
  onSubmitWithMe,
}: {
  photos: Photo[];
  mapCount: number;
  events: EventItem[];
  withMe: PhotoWithMe[];
  onNavigate: (p: string) => void;
  onSubmitWithMe: () => void;
}) {
  const places = useMemo(() => topPlaces(photos), [photos]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuOpen]);

  return (
    <section className="grid md:grid-cols-2 xl:grid-cols-[400fr_448fr_400fr] gap-3 md:gap-4">
      <div ref={reveal} className="fx-rise">
        <div className="group relative h-[320px] xl:h-[336px] rounded-[28px] p-6 flex flex-col items-start overflow-hidden" style={panel}>
          <h3 className="font-brand text-[23px]">Карта</h3>
          <p className="relative z-10 text-base mt-1" style={{ color: 'var(--text-2)' }}>
            {mapCount} {plural(mapCount, 'снимок', 'снимка', 'снимков')} с местом
          </p>
          <span className="absolute -right-6 -bottom-4 xl:-right-3 xl:bottom-6 w-[230px] h-[230px]">
            <Shape shape="clover" hover="cookie4" idle="sway" className="w-full h-full" style={tonal} />
          </span>
          {places[0] && (
            <span className="absolute right-[72px] bottom-[62px] xl:right-[84px] xl:bottom-[98px] w-[100px] h-[100px]">
              <Shape shape="sunny" hover="verySunny" idle="spin" className="w-full h-full" style={filled}>
                <span className="w-full h-full flex items-center justify-center font-brand text-[23px]">{places[0]}</span>
              </Shape>
            </span>
          )}
          {places[1] && (
            <span
              className="fx-float absolute right-5 bottom-5 xl:right-7 xl:bottom-[54px] w-14 h-14 rounded-full flex items-center justify-center font-brand text-[17px]"
              style={tertiaryTone}
            >
              {places[1]}
            </span>
          )}
          <button type="button" onClick={() => onNavigate('/map')} className={`${pill} mt-auto relative`} style={filled}>
            <Icon name="pin" size={20} />
            Открыть карту
          </button>
        </div>
      </div>

      <div ref={reveal} className="fx-rise" style={step(1)}>
        <div className="h-[320px] xl:h-[336px] rounded-[28px] p-6 flex flex-col items-start" style={panel}>
          <h3 className="font-brand text-[23px]">Ивенты</h3>
          <div className="w-full mt-3 -mx-2">
            {events.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => onNavigate(`/about/events/${encodeURIComponent(e.id)}`)}
                className="group w-[calc(100%+16px)] min-h-[72px] flex items-center gap-4 px-2 py-1.5 rounded-2xl text-left cursor-pointer hover:bg-[var(--surface-hover)]"
              >
                <span className="w-12 h-12 shrink-0">
                  <Shape shape="cookie7" hover="sunny" className="w-full h-full" style={tonal}>
                    <span className="w-full h-full flex items-center justify-center font-brand text-[17px]">
                      {Number(e.startDate.slice(8, 10))}
                    </span>
                  </Shape>
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs" style={{ color: 'var(--text-2)' }}>
                    {dayMonth.format(new Date(`${e.startDate}T00:00:00`))}
                  </span>
                  <span className="block text-base truncate">{e.title}</span>
                  <span className="block text-sm truncate" style={{ color: 'var(--text-2)' }}>
                    {e.location || (e.photoCount ? `${e.photoCount} фото с ивента` : '')}
                  </span>
                </span>
                <span className="fx-arrow">
                  <Icon name="right" />
                </span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => onNavigate('/about/events')} className={`${pill} mt-auto`} style={tonal}>
            Все ивенты
          </button>
        </div>
      </div>

      <div ref={reveal} className="fx-rise md:col-span-2 xl:col-span-1" style={step(2)}>
        <div className="group relative h-[340px] xl:h-[336px] rounded-[28px] p-5 flex flex-col justify-end items-start" style={panel}>
          {withMe[0] && (
            <button
              type="button"
              aria-label="Фото со мной"
              onClick={() => onNavigate('/about/photos')}
              className="absolute inset-0 rounded-[28px] overflow-hidden cursor-pointer active:!scale-100"
            >
              <img src={withMe[0].mediumUrl} alt="" loading="lazy" className="fx-zoom w-full h-full object-cover" />
            </button>
          )}
          <div className="relative rounded-2xl px-4 py-2 mb-3 pointer-events-none" style={{ background: 'var(--md-surface)' }}>
            <div className="text-base font-medium">Сфоткали Фыра?</div>
            {withMe.length > 0 && (
              <div className="text-sm" style={{ color: 'var(--text-2)' }}>
                Уже {withMe.length} {plural(withMe.length, 'такой кадр', 'таких кадра', 'таких кадров')}
              </div>
            )}
          </div>
          <div ref={menuRef} className="relative flex gap-0.5">
            <button
              type="button"
              onClick={onSubmitWithMe}
              className="inline-flex items-center gap-2 h-12 pl-5 pr-4 rounded-l-[24px] rounded-r-lg text-sm font-medium cursor-pointer active:rounded-[14px]"
              style={filled}
            >
              <Icon name="upload" size={20} />
              Прислать фото
            </button>
            <button
              type="button"
              aria-label="Ещё про фото со мной"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className={`w-12 h-12 flex items-center justify-center cursor-pointer ${menuOpen ? 'rounded-[24px]' : 'rounded-r-[24px] rounded-l-lg'}`}
              style={filled}
            >
              <span className="fx-chevron inline-flex">
                <Icon name="down" />
              </span>
            </button>
            {menuOpen && (
              <div className="fx-menu absolute left-0 bottom-14 w-64 rounded-2xl p-2 shadow-2xl z-10" style={{ ...high, transformOrigin: 'bottom right' }}>
                {(
                  [
                    ['image', 'Смотреть присланные', () => onNavigate('/about/photos')],
                    ['event', 'Найти свой ивент', () => onNavigate('/about/events')],
                  ] as const
                ).map(([icon, label, action]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      action();
                    }}
                    className="w-full h-12 px-3 flex items-center gap-3 rounded-xl text-sm text-left cursor-pointer hover:bg-[var(--accent-soft)]"
                  >
                    <Icon name={icon} size={20} />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeView({ about, albums, photos, counts, hidePrivate, onNavigate, onSubmitWithMe }: HomeViewProps) {
  const [people, setPeople] = useState<SubjectCluster[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [withMe, setWithMe] = useState<PhotoWithMe[]>([]);

  useEffect(() => {
    void api.getSubjects({ hidePrivate }).then(setPeople).catch(() => undefined);
    void api.getEvents().then(setEvents).catch(() => undefined);
    void api.getWithMePhotos({ status: 'approved' }).then(setWithMe).catch(() => undefined);
  }, [hidePrivate]);

  const top = useMemo(
    () =>
      people
        .filter((s) => s.name.trim() && !s.isHidden && s.category !== 'other')
        .sort((a, b) => b.photoCount - a.photoCount),
    [people]
  );

  const walks = useWalks(albums, photos);

  const nextEvents = useMemo(() => {
    const upcoming = events.filter((e) => !e.isPast).sort((a, b) => a.startDate.localeCompare(b.startDate));
    const past = events.filter((e) => e.isPast).sort((a, b) => b.startDate.localeCompare(a.startDate));
    return [...upcoming, ...past].slice(0, 2);
  }, [events]);

  return (
    <div className="space-y-8 md:space-y-10">
      <Hero walks={walks.slice(0, 4)} about={about} total={counts.all} onNavigate={onNavigate} />
      {top.length >= 3 && <People people={top} onNavigate={onNavigate} />}
      {walks.length > 0 && <Walks walks={walks.slice(0, 4)} onNavigate={onNavigate} />}
      <Discover
        photos={photos}
        mapCount={counts.map}
        events={nextEvents}
        withMe={withMe}
        onNavigate={onNavigate}
        onSubmitWithMe={onSubmitWithMe}
      />
    </div>
  );
}
