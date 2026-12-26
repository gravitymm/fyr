import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import { hasOpenModalDialog, isEditableTarget } from '../../utils/keyboard';
import { Icon } from '../m3/Icon';
import type { EventItem, Photo, PhotoWithMe } from '../../../shared/types';
import { aspectOf, buildJustifiedRows, GAP } from './justified';
import {
  countdown,
  eventDate,
  eventDayNumber,
  eventPhotoTotal,
  eventPictures,
  eventWeekday,
  externalUrl,
  hasPoint,
  medium,
  ROLE_LABEL,
  shownName,
} from './lib';
import {
  btn,
  btnLarge,
  danger,
  EventIcon,
  filled,
  iconBtn,
  PageTitle,
  PhotoLabel,
  SectionTitle,
  Segmented,
  Shape,
  textual,
  tonal,
  variantText,
} from './ui';
import { useReveal } from './useReveal';
import { useWidth } from './useWidth';
import { WithMeViewer } from './WithMeViewer';

interface EventPageProps {
  event: EventItem;
  isOwner: boolean;
  hidePrivate: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenMap: () => void;
  onOpenPhoto?: (photo: Photo) => void;
  onOpenAlbum: (albumId: string) => void;
  onOpenEventPhotos: (eventId: string) => void;
  onSubmitPhotos: () => void;
}

type Shot =
  | { kind: 'album'; id: string; width: number; height: number; photo: Photo }
  | { kind: 'withMe'; id: string; width: number; height: number; photo: PhotoWithMe };
type ShotFilter = 'all' | 'album' | 'withMe';

const PHONE_PREVIEW = 7;

function useEventShots(event: EventItem, hidePrivate: boolean) {
  const [album, setAlbum] = useState<Photo[]>([]);
  const [withMe, setWithMe] = useState<PhotoWithMe[]>([]);
  const [loading, setLoading] = useState(true);
  const { id, albumId, albumPhotoCount, photoCount } = event;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      albumId ? api.getPhotos({ section: 'all', albumId, hidePrivate, sort: 'newest' }).catch(() => []) : [],
      photoCount > 0 ? api.getWithMePhotos({ status: 'approved', eventId: id }).catch(() => []) : [],
    ]).then(([a, w]) => {
      if (cancelled) return;
      setAlbum(a);
      setWithMe(w);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id, albumId, albumPhotoCount, photoCount, hidePrivate]);

  return { album, withMe, loading };
}

/** Страница одного ивента в сиреневой палитре. */
export function EventPage({
  event,
  isOwner,
  hidePrivate,
  onBack,
  onEdit,
  onDelete,
  onOpenMap,
  onOpenPhoto,
  onOpenAlbum,
  onOpenEventPhotos,
  onSubmitPhotos,
}: EventPageProps) {
  const { album, withMe, loading } = useEventShots(event, hidePrivate);
  const [filter, setFilter] = useState<ShotFilter>('all');
  const [expanded, setExpanded] = useState(false);
  const [viewer, setViewer] = useState<{ list: PhotoWithMe[]; index: number } | null>(null);
  const photosRef = useRef<HTMLElement>(null);
  const [gridRef, width] = useWidth<HTMLDivElement>();

  const revealRef = useReveal<HTMLDivElement>();

  const backRef = useRef(onBack);
  backRef.current = onBack;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || isEditableTarget(e.target) || hasOpenModalDialog()) return;
      if (document.querySelector('[role="alertdialog"], [role="listbox"]')) return;
      e.preventDefault();
      e.stopPropagation();
      backRef.current();
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const shots = useMemo<Shot[]>(() => {
    const a = album.map((photo): Shot => ({ kind: 'album', id: photo.id, width: photo.width, height: photo.height, photo }));
    const w = withMe.map((photo): Shot => ({ kind: 'withMe', id: photo.id, width: photo.width, height: photo.height, photo }));
    return filter === 'album' ? a : filter === 'withMe' ? w : [...a, ...w];
  }, [album, withMe, filter]);

  const authors = useMemo(() => {
    const map = new Map<string, PhotoWithMe[]>();
    for (const p of withMe) {
      const name = shownName(p.photographer);
      if (name) map.set(name, [...(map.get(name) || []), p]);
    }
    return Array.from(map).sort((a, b) => b[1].length - a[1].length);
  }, [withMe]);

  const total = loading ? eventPhotoTotal(event) : album.length + withMe.length;
  // Пока снимки грузятся, герой берёт превью ивента; потом портрет с Фыром встаёт в арку.
  const fyr = withMe.find((p) => p.height >= p.width) || withMe[0];
  const pictures = eventPictures(event).map(medium);
  const main = pictures.find((u) => u !== fyr?.mediumUrl);
  const link = externalUrl(event.url);
  const soon = countdown(event);
  const day = eventDayNumber(event);

  function openShot(shot: Shot) {
    if (shot.kind === 'withMe') setViewer({ list: withMe, index: withMe.findIndex((p) => p.id === shot.id) });
    else if (onOpenPhoto) onOpenPhoto(shot.photo);
    else if (event.albumId) onOpenAlbum(event.albumId);
  }

  const tile = (shot: Shot, order: number, style: React.CSSProperties) => (
    <button
      key={shot.id}
      type="button"
      onClick={() => openShot(shot)}
      aria-label={(shot.kind === 'withMe' ? shot.photo.caption : shot.photo.title) || 'Открыть фото'}
      className="group fyrev-tile fyrev-in block shrink-0 cursor-pointer"
      style={{ ...style, animationDelay: `${Math.min(order, 8) * 45}ms` }}
    >
      <img src={shot.photo.mediumUrl} alt="" loading="lazy" decoding="async" className="fyrev-zoom w-full h-full object-cover" />
    </button>
  );

  const phone = width < 640;
  const rows = phone ? [] : buildJustifiedRows(shots, width);
  const visibleRows = expanded ? rows : rows.slice(0, 2);
  const phoneShots = expanded ? shots : shots.slice(0, PHONE_PREVIEW);
  const hasMore = !expanded && (phone ? shots.length > PHONE_PREVIEW : rows.length > 2);

  const columns: Array<Array<{ shot: Shot; order: number }>> = [[], []];
  if (phone) {
    const heights = [0, 0];
    phoneShots.forEach((shot, order) => {
      const c = heights[0] <= heights[1] ? 0 : 1;
      columns[c].push({ shot, order });
      heights[c] += 1 / aspectOf(shot);
    });
  }

  return (
    <div ref={revealRef} className="fyr-purple min-h-full px-3 md:px-6 py-2 md:py-3 pb-10 space-y-8 md:space-y-10">
      <PageTitle title={event.title} onBack={onBack}>
        {link && (
          <a href={link} target="_blank" rel="noreferrer" title="Страница ивента" aria-label="Страница ивента" className={iconBtn}>
            <EventIcon name="external" size={24} />
          </a>
        )}
        {isOwner && (
          <>
            <button type="button" onClick={onEdit} title="Изменить" aria-label="Изменить ивент" className={iconBtn}>
              <EventIcon name="edit" size={24} />
            </button>
            <button type="button" onClick={onDelete} title="Удалить" aria-label="Удалить ивент" className={iconBtn} style={{ color: danger.color }}>
              <Icon name="trash" />
            </button>
          </>
        )}
      </PageTitle>

      <section
        className={`!mt-2 grid grid-cols-2 gap-2 md:gap-4 ${
          main && fyr ? 'lg:grid-cols-[1.25fr_1fr_1fr]' : main || fyr ? 'lg:grid-cols-[1.25fr_1fr]' : 'lg:grid-cols-1'
        }`}
      >
        <div
          className="group fyrev-card fyrev-in order-last lg:order-none col-span-2 lg:col-span-1 min-h-[320px] lg:h-[480px] mt-2 md:mt-0 p-6 md:p-8 flex flex-col items-start"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <Shape
            name="cookie12"
            color="var(--md-tertiary)"
            className="self-end w-32 h-32 md:w-[200px] md:h-[200px]"
            style={{ color: 'var(--md-surface)' }}
          >
            <span className={`font-brand ${day.length > 2 ? 'text-[23px] md:text-[36px]' : 'text-[36px] md:text-[46px]'}`}>{day}</span>
          </Shape>
          <div className="mt-auto pt-4 min-w-0 max-w-full">
            <h2 className={`font-brand break-words ${event.title.length > 12 ? 'text-[26px] xl:text-[36px]' : 'text-[36px] xl:text-[46px]'}`}>{event.title}</h2>
            <p className="text-base md:text-[22px] md:leading-7 mt-1">
              {eventDate(event)}
              {total > 0 ? `, ${total} фото с ивента` : ''}
              {soon ? `. ${soon}` : ''}
            </p>
            {event.statusNote && <p className="text-sm md:text-base mt-2 opacity-85">{event.statusNote}</p>}
          </div>
          <div className="flex flex-wrap gap-2 mt-5">
            {total > 0 && (
              <button
                type="button"
                onClick={() => photosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className={btnLarge}
                style={filled}
              >
                Смотреть фото
              </button>
            )}
            <button type="button" onClick={onSubmitPhotos} className={btnLarge} style={total > 0 ? tonal : filled}>
              {isOwner ? 'Добавить' : 'Прислать'}
            </button>
          </div>
        </div>
        {main && (
          <div
            className={`group fyrev-card fyrev-in h-[330px] lg:h-[480px] ${fyr ? '' : 'col-span-2 lg:col-span-1'}`}
            style={{ animationDelay: '70ms' }}
          >
            <img src={main} alt="" className="fyrev-zoom fyrev-drift w-full h-full object-cover" />
          </div>
        )}
        {fyr && (
          <button
            type="button"
            onClick={() => setViewer({ list: withMe, index: withMe.indexOf(fyr) })}
            className={`group fyrev-arch fyrev-in relative h-[330px] lg:h-[480px] cursor-pointer ${
              main ? '' : 'col-span-2 lg:col-span-1'
            }`}
            style={{ animationDelay: '140ms' }}
          >
            <img src={fyr.mediumUrl} alt="" className="fyrev-zoom fyrev-drift absolute inset-0 w-full h-full object-cover" />
            <span className="hidden sm:block">
              <PhotoLabel title="Фыр в кадре" sub={fyr.photographer ? `Фото: ${shownName(fyr.photographer)}` : undefined} />
            </span>
          </button>
        )}
      </section>

      <section className="flex flex-wrap gap-3 md:gap-4">
        <div className="group fyrev-card fyrev-in flex-1 basis-[300px] min-h-[176px] lg:min-h-[216px] flex items-center gap-5 p-6" style={{ background: 'var(--surface-2)' }}>
          <Shape
            name="cookie9"
            color="var(--md-secondary-container)"
            className="w-24 h-24 xl:w-[120px] xl:h-[120px]"
            style={{ color: 'var(--md-on-secondary-container)' }}
          >
            <Icon name="eventFill" size={40} />
          </Shape>
          <div className="min-w-0">
            <div className="text-base font-medium" style={variantText}>
              Когда
            </div>
            <div className="font-brand text-[20px] xl:text-[23px]">{eventDate(event)}</div>
            <div className="text-base font-medium" style={variantText}>
              {eventWeekday(event)}
            </div>
          </div>
        </div>

        {event.location && (
          <div
            className="group fyrev-card fyrev-in relative flex-[1.16] basis-[320px] min-h-[200px] lg:min-h-[216px] flex flex-col items-start justify-between gap-4 p-6"
            style={{ background: 'var(--surface)', animationDelay: '70ms' }}
          >
            <Shape
              name="clover"
              color="var(--md-surface-container-highest)"
              className="!absolute -right-5 top-1/2 -translate-y-1/2 w-[180px] h-[180px] lg:w-[230px] lg:h-[230px]"
            >
              <Shape name="sunny" color="var(--md-primary)" className="w-20 h-20 lg:w-[92px] lg:h-[92px]" style={{ color: 'var(--md-on-primary)' }}>
                <Icon name="pin" size={36} />
              </Shape>
            </Shape>
            <div className="relative max-w-[58%]">
              <div className="text-base font-medium" style={variantText}>
                Где
              </div>
              <div className="font-brand text-[17px] xl:text-[23px] break-words">{event.location}</div>
            </div>
            {hasPoint(event) && (
              <button type="button" onClick={onOpenMap} className={`${btn} relative`} style={tonal}>
                Открыть карту
              </button>
            )}
          </div>
        )}

        {event.role && (
          <div
            className="group fyrev-card fyrev-in flex-1 basis-[300px] min-h-[136px] lg:min-h-[216px] flex items-center justify-between gap-4 p-6"
            style={{ background: 'var(--surface-2)', animationDelay: '140ms' }}
          >
            <div className="min-w-0">
              <div className="text-base font-medium" style={variantText}>
                Как был Фыр
              </div>
              <div className="font-brand text-[17px] mt-0.5">{ROLE_LABEL[event.role]}</div>
            </div>
            <Shape
              name="puffy"
              src={fyr?.mediumUrl}
              color="var(--md-secondary-container)"
              className="w-28 h-28 xl:w-[140px] xl:h-[140px]"
              style={{ color: 'var(--md-on-secondary-container)' }}
            >
              {fyr ? null : <Icon name={event.role === 'camera' ? 'camera' : 'person'} size={36} />}
            </Shape>
          </div>
        )}
      </section>

      {authors.length > 0 && (
        <section>
          <SectionTitle title="Кто снимал Фыра">
            <button type="button" onClick={() => onOpenEventPhotos(event.id)} className={`${btn} hover:bg-[var(--accent-soft)]`} style={textual}>
              Все кадры с Фыром
            </button>
          </SectionTitle>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
            {authors.map(([name, list], i) => (
              <button
                key={name}
                type="button"
                onClick={() => setViewer({ list, index: 0 })}
                className="group fyrev-tile fyrev-in h-20 flex items-center text-left cursor-pointer"
                style={{ background: 'var(--md-surface-container-highest)', animationDelay: `${i * 60}ms` }}
              >
                <span className="flex-1 min-w-0 px-4">
                  <span className="block text-base font-medium truncate">{name}</span>
                  <span className="block text-sm mt-0.5" style={variantText}>
                    {list.length} фото
                  </span>
                </span>
                <span className="w-20 h-20 overflow-hidden shrink-0">
                  <img src={list[0].thumbUrl} alt="" loading="lazy" className="fyrev-zoom w-full h-full object-cover" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section ref={photosRef} className="scroll-mt-24">
        <SectionTitle
          title={
            <>
              Фото<span className="hidden md:inline"> с ивента</span>
            </>
          }
        >
          {album.length > 0 && withMe.length > 0 && (
            <Segmented<ShotFilter>
              label="Какие фото показать"
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setExpanded(false);
              }}
              items={[
                { id: 'all', label: `Все ${album.length + withMe.length}` },
                { id: 'album', label: `Альбом ${album.length}` },
                { id: 'withMe', label: `С Фыром ${withMe.length}` },
              ]}
            />
          )}
        </SectionTitle>
        <div ref={gridRef}>
          {loading ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="fyrev-tile h-[220px] lg:h-[300px] animate-pulse" />
              ))}
            </div>
          ) : shots.length === 0 ? (
            <div className="fyrev-in rounded-[28px] p-6 flex flex-col items-start gap-4" style={{ background: 'var(--surface)' }}>
              <p className="text-base font-medium" style={variantText}>
                Фото с этого ивента пока нет. Есть свои? Присылай
              </p>
              <button type="button" onClick={onSubmitPhotos} className={btn} style={tonal}>
                <Icon name="upload" size={20} />
                {isOwner ? 'Добавить фото' : 'Прислать фото'}
              </button>
            </div>
          ) : phone ? (
            <div key={filter} className="grid grid-cols-2 gap-2 items-start">
              {columns.map((column, c) => (
                <div key={c} className="flex flex-col gap-2">
                  {column.map(({ shot, order }) => tile(shot, order, { width: '100%', aspectRatio: aspectOf(shot) }))}
                </div>
              ))}
            </div>
          ) : (
            <div key={filter} className="flex flex-col" style={{ gap: GAP }}>
              {visibleRows.map((row) => (
                <div key={row.items[0].item.id} className="flex" style={{ gap: GAP }}>
                  {row.items.map(({ item, index, width: w }) => tile(item, index, { width: w, height: row.height }))}
                </div>
              ))}
            </div>
          )}
        </div>
        {!loading && (hasMore || event.albumId) && (
          <div className="flex flex-wrap justify-center gap-2 mt-4">
            {hasMore && (
              <button type="button" onClick={() => setExpanded(true)} className={btnLarge} style={tonal}>
                Показать все {shots.length}
              </button>
            )}
            {event.albumId && (
              <button type="button" onClick={() => onOpenAlbum(event.albumId!)} className={btnLarge} style={textual}>
                <Icon name="folder" size={20} />
                Открыть альбом
              </button>
            )}
          </div>
        )}
      </section>

      {viewer && <WithMeViewer list={viewer.list} startIndex={viewer.index} onClose={() => setViewer(null)} />}
    </div>
  );
}
