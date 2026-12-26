import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Icon } from './m3/Icon';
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

interface Walk {
  album: Album;
  date: number;
  photos: Photo[];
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
const tonal = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
const filled = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
const pill = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full text-sm font-medium cursor-pointer';

function SectionTitle({ title, action, onAction }: { title: string; action: string; onAction: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4 md:mb-5">
      <h2 className="font-brand text-[23px] md:text-[26px]">{title}</h2>
      <button type="button" onClick={onAction} className={`${pill} hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
        {action}
      </button>
    </div>
  );
}

/** Широкий слайдер из последних прогулок. */
function Hero({ walks, about, total, onNavigate }: { walks: Walk[]; about: AboutProfile; total: number; onNavigate: (p: string) => void }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = walks.length;
  const current = walks[Math.min(index, count - 1)];

  useEffect(() => {
    if (paused || count < 2) return;
    const t = window.setTimeout(() => setIndex((i) => (i + 1) % count), 5000);
    return () => window.clearTimeout(t);
  }, [index, paused, count]);

  const open = () => current && onNavigate(`/albums/${current.album.id}`);
  const caption = current
    ? `${current.date ? `${dayMonth.format(current.date)}, ` : ''}${current.album.photoCount} фото`
    : '';

  const owner = (
    <>
      {about.avatarUrl && (
        <img src={about.avatarUrl} alt="" className="fyr-morph w-20 h-20 md:w-28 md:h-28 rounded-[40%] object-cover shrink-0" />
      )}
      <div className="flex flex-col items-start md:items-center gap-1 min-w-0">
        <div className="font-brand text-[23px] md:text-[29px]">{about.displayName}</div>
        <div className="text-sm md:text-base font-medium opacity-80">
          {total} фото в архиве
        </div>
        <button type="button" onClick={() => onNavigate('/about')} className={`${pill} mt-2`} style={filled}>
          Кто такой Фыр
        </button>
      </div>
    </>
  );

  return (
    <section className="fyr-rise">
      <div
        className="relative h-[260px] sm:h-[360px] lg:h-[560px] rounded-[28px] overflow-hidden"
        style={panel}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {walks.map((w, i) => (
          <img
            key={w.album.id}
            src={medium(w.album.coverUrl!)}
            alt={w.album.name}
            onClick={open}
            loading={i === 0 ? 'eager' : 'lazy'}
            className="absolute inset-0 w-full h-full object-cover cursor-pointer"
            style={{
              opacity: i === index ? 1 : 0,
              transform: i === index ? 'none' : `translateX(${i < index ? '-6%' : '6%'})`,
              transition: 'opacity 600ms var(--ease-emphasized), transform 600ms var(--ease-emphasized)',
              pointerEvents: i === index ? 'auto' : 'none',
            }}
          />
        ))}
        {current && (
          <div
            key={current.album.id}
            className="fyr-rise hidden lg:block absolute left-6 top-6 rounded-[28px] px-6 pt-[18px] pb-5 max-w-sm"
            style={{ background: 'var(--md-surface)' }}
          >
            <div className="font-brand text-[17px]">{current.album.name}</div>
            <div className="text-sm font-medium mt-1" style={{ color: 'var(--text-2)' }}>
              {caption}
            </div>
            <button type="button" onClick={open} className={`${pill} mt-3`} style={filled}>
              Смотреть
            </button>
          </div>
        )}
        {count > 1 && (
          <div className="hidden lg:flex absolute left-1/2 -translate-x-1/2 bottom-6 items-center gap-3 p-1.5 rounded-full" style={{ background: 'var(--md-surface)' }}>
            <button type="button" aria-label="Назад" onClick={() => setIndex((index - 1 + count) % count)} className="w-12 h-12 rounded-full flex items-center justify-center cursor-pointer" style={tonal}>
              <Icon name="left" />
            </button>
            <div className="flex gap-2">
              {walks.map((w, i) => (
                <button
                  key={w.album.id}
                  type="button"
                  aria-label={w.album.name}
                  onClick={() => setIndex(i)}
                  className="h-2 rounded-full cursor-pointer"
                  style={{
                    width: i === index ? 24 : 8,
                    background: i === index ? 'var(--md-primary)' : 'var(--md-on-surface-variant)',
                    transition: 'width 320ms var(--ease-spring)',
                  }}
                />
              ))}
            </div>
            <button type="button" aria-label="Вперёд" onClick={() => setIndex((index + 1) % count)} className="w-12 h-12 rounded-full flex items-center justify-center cursor-pointer" style={tonal}>
              <Icon name="right" />
            </button>
          </div>
        )}
        <div
          className="hidden lg:flex absolute right-6 bottom-6 w-[276px] flex-col items-center gap-2 p-5 rounded-[28px] text-center group"
          style={{ background: 'var(--md-surface)' }}
        >
          {owner}
        </div>
      </div>

      {current && (
        <div className="lg:hidden flex items-center justify-between gap-3 mt-3">
          <div className="min-w-0">
            <div className="font-brand text-[17px] truncate">{current.album.name}</div>
            <div className="text-sm" style={{ color: 'var(--text-2)' }}>
              {caption}
            </div>
          </div>
          <button type="button" onClick={open} className={pill} style={filled}>
            Смотреть
          </button>
        </div>
      )}
      <div
        className="lg:hidden flex items-center gap-4 p-4 mt-4 rounded-[28px] group"
        style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
      >
        {owner}
      </div>
    </section>
  );
}

/** «Кто в кадре»: трое самых снятых крупно, остальные кружками. */
function People({ people, onNavigate }: { people: SubjectCluster[]; onNavigate: (p: string) => void }) {
  const [first, ...rest] = people;
  const podium = rest.slice(0, 2);
  const others = rest.slice(2, 10);
  const open = (s: SubjectCluster) => onNavigate(`/search/person/${encodeURIComponent(s.id)}`);
  const count = (n: number) => `${n} фото`;

  return (
    <section>
      <SectionTitle title="Кто в кадре" action="Все персонажи" onAction={() => onNavigate('/search')} />
      <div className="grid grid-cols-2 lg:grid-cols-[1.63fr_1fr_1fr] gap-3">
        <button
          type="button"
          onClick={() => open(first)}
          className="group fyr-rise relative col-span-2 lg:col-span-1 flex items-center justify-center gap-6 min-h-[180px] lg:min-h-[320px] p-6 rounded-[28px] text-left cursor-pointer"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <span className="absolute right-4 top-4 w-12 h-12 rounded-[35%] flex items-center justify-center font-brand" style={filled}>
            1
          </span>
          <img src={first.coverCropUrl} alt="" loading="lazy" className="fyr-morph w-32 h-32 lg:w-40 lg:h-40 xl:w-56 xl:h-56 rounded-[40%] object-cover" />
          <span className="min-w-0">
            <span className="block font-brand text-[23px] xl:text-[36px] break-words">{first.name}</span>
            <span className="block text-base lg:text-xl mt-1">{count(first.photoCount)}</span>
          </span>
        </button>
        {podium.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => open(s)}
            className="group fyr-rise relative flex flex-col items-center justify-center gap-3 min-h-[180px] p-4 rounded-[28px] cursor-pointer min-w-0"
            style={{ ...panel, animationDelay: `${(i + 1) * 70}ms` }}
          >
            <span className="absolute left-4 top-4 w-10 h-10 rounded-full flex items-center justify-center font-brand text-sm" style={tonal}>
              {i + 2}
            </span>
            <img src={s.coverCropUrl} alt="" loading="lazy" className="fyr-morph w-24 h-24 lg:w-40 lg:h-40 rounded-[45%] object-cover" />
            <span className="text-center max-w-full">
              <span className="block font-brand text-[17px] truncate">{s.name}</span>
              <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                {count(s.photoCount)}
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-3 mt-4">
        {others.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => open(s)}
            className={`group flex-col items-center gap-2 cursor-pointer min-w-0 ${i > 2 ? 'hidden sm:flex' : 'flex'}`}
          >
            <img src={s.coverCropUrl} alt="" loading="lazy" className="fyr-morph w-20 h-20 lg:w-28 lg:h-28 rounded-full object-cover" />
            <span className="text-center max-w-full">
              <span className="block text-sm font-medium truncate">{s.name}</span>
              <span className="block text-xs" style={{ color: 'var(--text-2)' }}>
                {count(s.photoCount)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Walks({ walks, onNavigate }: { walks: Walk[]; onNavigate: (p: string) => void }) {
  const [main, ...rest] = walks;
  const open = (w: Walk) => onNavigate(`/albums/${w.album.id}`);
  const caption = (w: Walk) => `${w.date ? `${dayMonth.format(w.date)}, ` : ''}${w.album.photoCount} фото`;
  const fan = main.photos.filter((p) => medium(main.album.coverUrl!) !== p.mediumUrl).slice(0, 2);
  const [second, third, fourth] = rest;
  const tile = (w: Walk, shape: string) => (
    <button key={w.album.id} type="button" onClick={() => open(w)} className={`group relative overflow-hidden cursor-pointer min-h-[180px] flex-1 ${shape}`}>
      <img src={medium(w.album.coverUrl!)} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
      <span className="absolute left-3 bottom-3 right-3 sm:right-auto rounded-2xl px-4 py-2 text-left" style={{ background: 'var(--md-surface)' }}>
        <span className="block text-sm font-medium truncate">{w.album.name}</span>
        <span className="block text-xs" style={{ color: 'var(--text-2)' }}>
          {caption(w)}
        </span>
      </span>
    </button>
  );

  return (
    <section>
      <SectionTitle title="Прогулки" action="Все альбомы" onAction={() => onNavigate('/albums')} />
      <div className="grid grid-cols-2 lg:grid-cols-[2.15fr_1fr_1fr] gap-3">
        <button type="button" onClick={() => open(main)} className="group col-span-2 lg:col-span-1 flex flex-col rounded-[28px] p-5 overflow-hidden text-left cursor-pointer" style={panel}>
          <span className="fyr-fan relative h-52 sm:h-64 flex-1 flex items-center justify-center">
            {fan[0] && <img src={fan[0].thumbUrl} alt="" loading="lazy" className="fyr-fan-left absolute h-[80%] aspect-[3/4] rounded-3xl object-cover" />}
            {fan[1] && <img src={fan[1].thumbUrl} alt="" loading="lazy" className="fyr-fan-right absolute h-[80%] aspect-[3/4] rounded-3xl object-cover" />}
            <img src={medium(main.album.coverUrl!)} alt="" className="relative h-full aspect-square rounded-3xl object-cover shadow-2xl" />
          </span>
          <span className="flex items-center justify-between gap-3 mt-5">
            <span className="min-w-0">
              <span className="block font-brand text-[20px] md:text-[23px] truncate">{main.album.name}</span>
              <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                {caption(main)}
              </span>
            </span>
            <span className={`${pill} !h-14 !px-6 shrink-0`} style={filled}>
              Смотреть
            </span>
          </span>
        </button>
        {second && <div className="flex flex-col">{tile(second, 'rounded-xl')}</div>}
        {third && (
          <div className="flex flex-col gap-3">
            {tile(third, 'rounded-[50%]')}
            {fourth && tile(fourth, 'rounded-[28px]')}
          </div>
        )}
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

  const walks = useMemo(() => {
    const byAlbum = new Map<string, Photo[]>();
    for (const p of photos) {
      if (!p.albumId) continue;
      const list = byAlbum.get(p.albumId);
      if (list) list.push(p);
      else byAlbum.set(p.albumId, [p]);
    }
    return albums
      .filter((a) => a.coverUrl && !a.isPrivate && a.photoCount > 0)
      .map((raw): Walk => {
        // Дата уже есть в подписи, из названия альбома её убираем
        const album = { ...raw, name: raw.name.replace(/^\d{1,2}\.\d{1,2}(\.\d{2,4})?\s+/, '') };
        const list = byAlbum.get(album.id) || [];
        const date = list.reduce((max, p) => Math.max(max, Date.parse(p.takenAt || p.createdAt) || 0), 0);
        return { album, date, photos: list };
      })
      .sort((a, b) => b.date - a.date);
  }, [albums, photos]);

  const nextEvents = useMemo(() => {
    const upcoming = events.filter((e) => !e.isPast).sort((a, b) => a.startDate.localeCompare(b.startDate));
    const past = events.filter((e) => e.isPast).sort((a, b) => b.startDate.localeCompare(a.startDate));
    return [...upcoming, ...past].slice(0, 2);
  }, [events]);

  return (
    <div className="space-y-10">
      <Hero walks={walks.slice(0, 4)} about={about} total={counts.all} onNavigate={onNavigate} />
      {top.length >= 3 && <People people={top} onNavigate={onNavigate} />}
      {walks.length > 0 && <Walks walks={walks.slice(0, 4)} onNavigate={onNavigate} />}

      <section className="grid md:grid-cols-3 gap-3">
        <div className="relative rounded-[28px] p-5 min-h-[260px] flex flex-col items-start overflow-hidden" style={panel}>
          <h3 className="font-brand text-[17px]">Карта</h3>
          <p className="text-sm font-medium mt-1" style={{ color: 'var(--text-2)' }}>
            {counts.map} {plural(counts.map, 'снимок', 'снимка', 'снимков')} с местом
          </p>
          <div className="absolute right-6 top-20 w-32 h-32 rounded-[45%]" style={tonal} />
          <div className="absolute right-[52px] top-[108px] w-[72px] h-[72px] rounded-[35%] flex items-center justify-center" style={filled}>
            <Icon name="pinFill" size={32} />
          </div>
          <button type="button" onClick={() => onNavigate('/map')} className={`${pill} mt-auto relative`} style={tonal}>
            <Icon name="pin" size={20} />
            Открыть карту
          </button>
        </div>

        <div className="rounded-[28px] p-5 min-h-[260px] flex flex-col items-start" style={panel}>
          <h3 className="font-brand text-[17px]">Ивенты</h3>
          <div className="w-full mt-3 space-y-1">
            {nextEvents.map((e) => (
              <button key={e.id} type="button" onClick={() => onNavigate('/about/events')} className="w-full flex items-center gap-3 py-2 rounded-xl text-left cursor-pointer hover:bg-[var(--surface-hover)]">
                <Icon name="event" size={20} />
                <span className="flex-1 min-w-0">
                  <span className="block text-xs" style={{ color: 'var(--text-2)' }}>
                    {dayMonth.format(new Date(`${e.startDate}T00:00:00`))}
                  </span>
                  <span className="block text-base truncate">{e.title}</span>
                  <span className="block text-sm truncate" style={{ color: 'var(--text-2)' }}>
                    {e.location || (e.photoCount ? `${e.photoCount} фото с ивентов` : '')}
                  </span>
                </span>
                <Icon name="arrowRight" />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => onNavigate('/about/events')} className={`${pill} mt-auto`} style={tonal}>
            Все ивенты
          </button>
        </div>

        <div className="relative rounded-[28px] p-4 min-h-[300px] md:min-h-[260px] flex flex-col justify-end items-start overflow-hidden" style={panel}>
          {withMe[0] && (
            <img
              src={withMe[0].mediumUrl}
              alt=""
              loading="lazy"
              onClick={() => onNavigate('/about/photos')}
              className="absolute inset-0 w-full h-full object-cover cursor-pointer"
            />
          )}
          <div className="relative rounded-2xl px-4 py-2 mb-2" style={{ background: 'var(--md-surface)' }}>
            <div className="text-base font-medium">Сфоткали Фыра?</div>
            {withMe.length > 0 && (
              <div className="text-xs" style={{ color: 'var(--text-2)' }}>
                Уже {withMe.length} {plural(withMe.length, 'такой кадр', 'таких кадра', 'таких кадров')}
              </div>
            )}
          </div>
          <button type="button" onClick={onSubmitWithMe} className={`${pill} relative`} style={filled}>
            <Icon name="upload" size={20} />
            Прислать фото
          </button>
        </div>
      </section>
    </div>
  );
}
