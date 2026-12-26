import { useEffect, useMemo, useRef, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { CustomSelect } from './CustomSelect';
import { Icon } from './m3/Icon';
import { aspectOf, buildJustifiedRows, GAP } from './events/justified';
import { authorUrl, eventDays, plural, shownName, useEscape } from './events/lib';
import {
  btn,
  btnLarge,
  CountUp,
  danger,
  EventIcon,
  filled,
  PageTitle,
  PhotoLabel,
  SectionTitle,
  Segmented,
  Shape,
  tonal,
  variantText,
} from './events/ui';
import { useReveal } from './events/useReveal';
import { useWidth } from './events/useWidth';
import { photoDate, WithMeViewer, type WithMePatch } from './events/WithMeViewer';
import type { EventItem, PhotoWithMe } from '../../shared/types';

interface PhotosWithMeViewProps {
  photos: PhotoWithMe[];
  pendingPhotos: PhotoWithMe[];
  events: EventItem[];
  selectedEventId: string;
  onSelectEventId: (id: string) => void;
  loading: boolean;
  isOwner: boolean;
  onBack?: () => void;
  onOpenSubmit: (droppedFiles?: File[]) => void;
  onCopySuccess?: (msg: string) => void;
  onApproveOne: (id: string) => Promise<void>;
  onApproveBatch: (batchId: string) => Promise<void>;
  onRejectBatch: (batchId: string) => Promise<void>;
  onUpdateOne: (id: string, patch: WithMePatch) => Promise<PhotoWithMe>;
  onDeleteOne: (id: string) => Promise<void>;
}

const NO_EVENT = '__none__';
const cardStyle = { background: 'var(--surface-2)' };

/** Split button: прислать просто так или сразу к конкретному ивенту. */
function SubmitButton({
  events,
  isOwner,
  onSubmit,
}: {
  events: EventItem[];
  isOwner: boolean;
  onSubmit: (eventId?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const segment = 'h-12 flex items-center justify-center gap-2 text-sm font-medium cursor-pointer';
  return (
    <div ref={ref} className="relative flex gap-0.5">
      <button
        type="button"
        onClick={() => onSubmit()}
        className={`${segment} pl-5 pr-4`}
        style={{ ...filled, borderRadius: events.length ? '24px 4px 4px 24px' : 24 }}
      >
        <Icon name="upload" size={20} />
        {isOwner ? 'Добавить фото' : 'Прислать фото'}
      </button>
      {events.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Выбрать ивент"
          aria-haspopup="menu"
          aria-expanded={open}
          className={`${segment} w-12`}
          style={{ ...filled, borderRadius: open ? 24 : '4px 24px 24px 4px' }}
        >
          <span className="inline-flex" style={{ rotate: open ? '180deg' : '0deg', transition: 'rotate 420ms var(--ease-spring)' }}>
            <Icon name="down" size={22} />
          </span>
        </button>
      )}
      {open && (
        <div
          role="menu"
          className="fyrev-menu absolute left-0 bottom-[calc(100%+8px)] z-20 w-[280px] max-h-60 overflow-y-auto rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--surface-2)', color: 'var(--text)', transformOrigin: 'bottom right' }}
        >
          <div className="px-3 py-2 text-xs font-medium" style={variantText}>
            С какого ивента фото
          </div>
          {events.map((ev) => (
            <button
              key={ev.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSubmit(ev.id);
              }}
              className="w-full px-3 py-2 rounded-xl text-left cursor-pointer hover:bg-[var(--surface-hover)]"
            >
              <span className="block text-sm font-medium truncate">{ev.title}</span>
              <span className="block text-xs" style={variantText}>
                {eventDays(ev)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PhotosWithMeView({
  photos,
  pendingPhotos,
  events,
  selectedEventId,
  onSelectEventId,
  loading,
  isOwner,
  onBack,
  onOpenSubmit,
  onCopySuccess,
  onApproveOne,
  onApproveBatch,
  onRejectBatch,
  onUpdateOne,
  onDeleteOne,
}: PhotosWithMeViewProps) {
  const confirm = useConfirm();
  const revealRef = useReveal<HTMLDivElement>();
  const framesRef = useRef<HTMLElement>(null);
  const [gridRef, width] = useWidth<HTMLDivElement>();

  const [query, setQuery] = useState('');
  const [withoutEvent, setWithoutEvent] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [viewer, setViewer] = useState<{ list: PhotoWithMe[]; index: number; edit: boolean } | null>(null);

  // Ссылка вида ?photo=<id> сразу открывает снимок
  const deepLinkDone = useRef(false);
  useEffect(() => {
    if (deepLinkDone.current || photos.length === 0) return;
    deepLinkDone.current = true;
    const id = new URLSearchParams(window.location.search).get('photo');
    const index = id ? photos.findIndex((p) => p.id === id) : -1;
    if (index >= 0) setViewer({ list: photos, index, edit: false });
  }, [photos]);

  const viewerList = useMemo(() => {
    if (!viewer) return [];
    const fresh = new Map([...photos, ...pendingPhotos].map((p) => [p.id, p]));
    return viewer.list.map((p) => fresh.get(p.id) || p);
  }, [viewer, photos, pendingPhotos]);

  const eventCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of photos) if (p.eventId) counts.set(p.eventId, (counts.get(p.eventId) || 0) + 1);
    return events
      .filter((e) => counts.has(e.id) || e.id === selectedEventId)
      .map((event) => ({ event, count: counts.get(event.id) || 0 }));
  }, [events, photos, selectedEventId]);
  const noEventCount = photos.filter((p) => !p.eventId).length;

  const scope = selectedEventId || (withoutEvent ? NO_EVENT : '');
  function setScope(next: string) {
    setWithoutEvent(next === NO_EVENT);
    onSelectEventId(next === NO_EVENT ? '' : next);
    setExpanded(false);
  }

  const filtered = useMemo(() => {
    const norm = (s: string) => s.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
    const tokens = norm(query.trim()).split(/\s+/).filter(Boolean);
    return photos
      .filter((p) => (scope === NO_EVENT ? !p.eventId : !scope || p.eventId === scope))
      .filter((p) => {
        if (tokens.length === 0) return true;
        const hay = norm([p.photographer, shownName(p.photographer), p.photographerLink, p.eventTitle || '', p.caption, photoDate(p)].join(' '));
        return tokens.every((t) => hay.includes(t));
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [photos, scope, query]);

  const authors = useMemo(() => {
    const map = new Map<string, PhotoWithMe[]>();
    for (const p of photos) {
      const name = shownName(p.photographer);
      if (name) map.set(name, [...(map.get(name) || []), p]);
    }
    return Array.from(map, ([name, list]) => ({ name, list })).sort((a, b) => b.list.length - a.list.length);
  }, [photos]);

  const batches = useMemo(() => {
    const map = new Map<string, PhotoWithMe[]>();
    for (const p of pendingPhotos) {
      const key = p.batchId || p.id;
      map.set(key, [...(map.get(key) || []), p]);
    }
    return Array.from(map);
  }, [pendingPhotos]);

  const landscape = photos.filter((p) => p.width > p.height);
  const hero = landscape.find((p) => p.caption) || landscape[0] || photos[0];
  const badge = photos.find((p) => p !== hero && p.height >= p.width) || photos.find((p) => p !== hero) || hero;

  const open = (list: PhotoWithMe[], photo: PhotoWithMe, edit = false) =>
    setViewer({ list, index: Math.max(0, list.indexOf(photo)), edit });

  function submitTo(eventId?: string) {
    if (eventId !== undefined) setScope(eventId);
    onOpenSubmit();
  }

  async function removeOne(photo: PhotoWithMe) {
    if (await confirm({ title: 'Удалить это фото?', confirmLabel: 'Удалить', danger: true })) await onDeleteOne(photo.id);
  }

  /** «5 фото, Прогулка 5 декабря», если все кадры автора с одного ивента. */
  function authorCaption(list: PhotoWithMe[]): string {
    const ids = new Set(list.map((p) => p.eventId));
    const event = ids.size === 1 ? events.find((e) => e.id === list[0].eventId) : undefined;
    return event ? `${list.length} фото, ${event.title} ${eventDays(event)}` : `${list.length} фото`;
  }

  const tile = (photo: PhotoWithMe, order: number, style: React.CSSProperties, className = '') => {
    const meta = [shownName(photo.photographer), photo.eventTitle].filter(Boolean).join(', ');
    return (
      <div
        key={photo.id}
        className={`group fyrev-tile fyrev-in relative min-w-0 ${className}`}
        style={{ ...style, animationDelay: `${(order % 6) * 60}ms` }}
      >
        <button
          type="button"
          onClick={() => open(filtered, photo)}
          aria-label={photo.caption || meta || 'Открыть фото'}
          className="block w-full h-full cursor-pointer"
        >
          <img src={photo.mediumUrl} alt="" loading="lazy" decoding="async" className="fyrev-zoom w-full h-full object-cover" />
        </button>
        {meta && (
          <span
            className="fyrev-tile-meta pointer-events-none absolute left-2 bottom-2 max-w-[calc(100%-16px)] rounded-xl px-3 py-1.5 text-xs font-medium truncate"
            style={{ background: 'var(--md-surface)' }}
          >
            {meta}
          </span>
        )}
        {isOwner && (
          <div className="fyrev-tile-tools absolute top-2 right-2 flex gap-1">
            <button
              type="button"
              onClick={() => open(filtered, photo, true)}
              title="Изменить"
              aria-label="Изменить"
              className="fyrev-btn w-9 h-9 flex items-center justify-center cursor-pointer"
              style={tonal}
            >
              <EventIcon name="edit" size={18} />
            </button>
            <button
              type="button"
              onClick={() => void removeOne(photo)}
              title="Удалить"
              aria-label="Удалить"
              className="fyrev-btn w-9 h-9 flex items-center justify-center cursor-pointer"
              style={tonal}
            >
              <Icon name="trash" size={18} />
            </button>
          </div>
        )}
      </div>
    );
  };

  const moreCard = (rest: number, className: string, order: number) => (
    <div
      className={`group fyrev-tile fyrev-in flex items-center gap-5 ${className}`}
      style={{ background: 'var(--md-surface-container-highest)', animationDelay: `${order * 60}ms` }}
    >
      <div className="flex flex-col items-start gap-3">
        <span className="font-brand text-[17px]">
          Ещё {rest} {plural(rest, 'кадр', 'кадра', 'кадров')}
        </span>
        <button type="button" onClick={() => setExpanded(true)} className={btn} style={tonal}>
          Показать все
        </button>
      </div>
      <Shape
        name="burst"
        color="var(--md-secondary-container)"
        className="w-[104px] h-[104px] xl:w-[130px] xl:h-[130px]"
        style={{ color: 'var(--md-on-secondary-container)' }}
      >
        <span className="font-brand text-[17px] xl:text-[26px]">
          +<CountUp value={rest} />
        </span>
      </Shape>
    </div>
  );

  function mosaic() {
    const collapsed = !expanded && !query.trim();
    if (collapsed && width >= 860 && filtered.length > 6) {
      // Слева высокий кадр, справа два ряда, последняя ячейка ведёт ко всем
      const tall = filtered.find((p) => p.height > p.width) || filtered[0];
      const rest = filtered.filter((p) => p !== tall);
      const cell = (p: PhotoWithMe, i: number) => tile(p, i + 1, { flex: `${aspectOf(p)} 1 0`, height: 266 });
      return (
        <div className="flex" style={{ gap: GAP }}>
          {tile(tall, 0, { width: '28.1%', height: 540 }, 'shrink-0')}
          <div className="flex-1 min-w-0 flex flex-col" style={{ gap: GAP }}>
            <div className="flex" style={{ gap: GAP }}>
              {rest.slice(0, 3).map(cell)}
            </div>
            <div className="flex" style={{ gap: GAP }}>
              {rest.slice(3, 5).map((p, i) => cell(p, i + 3))}
              {moreCard(filtered.length - 6, 'flex-[1.5_1_0] min-w-[300px] h-[266px] justify-center px-4', 5)}
            </div>
          </div>
        </div>
      );
    }
    if (collapsed && width < 860 && filtered.length > 4) {
      const four = filtered.slice(0, 4);
      const col = (a: PhotoWithMe, b: PhotoWithMe, order: number, tallFirst: boolean) => (
        <div className="flex flex-col gap-2 min-w-0">
          {tile(a, order, { aspectRatio: tallFirst ? '186 / 279' : '186 / 124' })}
          {tile(b, order + 2, { aspectRatio: tallFirst ? '186 / 124' : '186 / 279' })}
        </div>
      );
      const byHeight = [...four].sort((a, b) => aspectOf(a) - aspectOf(b));
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {col(byHeight[0], byHeight[2], 0, true)}
            {col(byHeight[3], byHeight[1], 1, false)}
          </div>
          {moreCard(filtered.length - 4, 'min-h-[136px] justify-between px-5 py-4', 4)}
        </div>
      );
    }
    return (
      <div className="flex flex-col" style={{ gap: GAP }}>
        {buildJustifiedRows(filtered, width).map((row) => (
          <div key={row.items[0].item.id} className="flex" style={{ gap: GAP }}>
            {row.items.map(({ item, index, width: w }) => tile(item, index, { width: w, height: row.height }, 'shrink-0'))}
          </div>
        ))}
      </div>
    );
  }

  const [first, second, ...others] = authors;
  const authorRow = ({ name, list }: { name: string; list: PhotoWithMe[] }, i: number) => (
    <button
      key={name}
      type="button"
      onClick={() => open(list, list[0])}
      className="group fyrev-tile fyrev-in w-full h-20 flex items-center text-left cursor-pointer"
      style={{ background: 'var(--md-surface-container-highest)', animationDelay: `${(i + 2) * 70}ms` }}
    >
      <span className="flex-1 min-w-0 px-4">
        <span className="block text-base font-medium truncate">{name}</span>
        <span className="block text-sm mt-0.5 truncate" style={variantText}>
          {authorCaption(list)}
        </span>
      </span>
      <span className="w-20 h-20 overflow-hidden shrink-0">
        <img src={list[0].thumbUrl} alt="" loading="lazy" className="fyrev-zoom w-full h-full object-cover" />
      </span>
    </button>
  );

  const scopes = [
    { id: '', label: `Все ${photos.length}` },
    ...eventCounts.map(({ event, count }) => ({ id: event.id, label: `${event.title} ${count}` })),
    ...(noEventCount > 0 && eventCounts.length > 0 ? [{ id: NO_EVENT, label: `Без ивента ${noEventCount}` }] : []),
  ];

  return (
    <div
      ref={revealRef}
      className="relative px-3 md:px-6 py-2 md:py-3 space-y-8 md:space-y-10"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(false);
        const types = Array.from(e.dataTransfer.types || []);
        if (types.includes('text/uri-list') || types.includes('text/html')) return;
        const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
        if (files.length > 0) onOpenSubmit(files);
      }}
    >
      {dragging && (
        <div
          className="fyrev-scrim pointer-events-none fixed inset-4 z-50 rounded-[28px] flex flex-col items-center justify-center gap-4"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <Shape name="cookie12" color="var(--md-primary)" className="w-36 h-36" style={{ color: 'var(--md-on-primary)' }}>
            <Icon name="upload" size={56} />
          </Shape>
          <span className="font-brand text-[23px] text-center px-6">Отпусти фото, чтобы загрузить</span>
        </div>
      )}

      <PageTitle title="Фото со мной" onBack={onBack} />

      <section className={`!mt-2 grid gap-8 lg:gap-4 ${hero ? 'lg:grid-cols-[1.77fr_1fr]' : ''}`}>
        {hero && (
          <button
            type="button"
            onClick={() => open(photos, hero)}
            aria-label={hero.caption || 'Открыть фото'}
            className="group fyrev-card fyrev-in relative h-[300px] lg:h-[460px] cursor-pointer"
            style={cardStyle}
          >
            <img src={hero.mediumUrl} alt="" className="fyrev-zoom fyrev-drift absolute inset-0 w-full h-full object-cover" />
            <PhotoLabel
              title={hero.caption || hero.eventTitle || 'Фыр в кадре'}
              sub={hero.photographer ? `Фото: ${shownName(hero.photographer)}` : undefined}
            />
          </button>
        )}
        <div
          className="group fyrev-card fyrev-in relative min-h-[392px] lg:h-[460px] p-6 lg:p-7 flex flex-col items-start justify-end gap-5"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)', animationDelay: '90ms' }}
        >
          <Shape
            name="cookie12"
            src={badge?.mediumUrl}
            color="var(--md-primary)"
            className="!absolute right-0 -top-5 lg:-right-4 lg:-top-6 w-[210px] h-[210px] lg:w-[250px] lg:h-[250px]"
            style={{ color: 'var(--md-on-primary)' }}
          >
            {badge ? null : <Icon name="camera" size={72} />}
          </Shape>
          <div className="relative">
            <h2 className="font-brand text-[26px] xl:text-[29px]">Сфоткали Фыра?</h2>
            <p className="text-base font-medium lg:font-normal xl:text-[22px] xl:leading-7 mt-2">
              {photos.length > 0
                ? `Уже ${photos.length} ${plural(photos.length, 'такой кадр', 'таких кадра', 'таких кадров')}. Пришли свой, он появится здесь после проверки`
                : 'Пришли свой кадр, он появится здесь после проверки'}
            </p>
          </div>
          <SubmitButton events={events} isOwner={isOwner} onSubmit={submitTo} />
        </div>
      </section>

      {isOwner && batches.length > 0 && (
        <section>
          <SectionTitle title={`На проверке ${pendingPhotos.length}`} />
          <div className="space-y-4">
            {batches.map(([batchId, list]) => {
              const author = authorUrl(list[0].photographerLink);
              return (
                <div key={batchId} className="fyrev-card fyrev-in p-5 space-y-4" style={cardStyle}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-base font-medium flex items-center gap-2">
                        {shownName(list[0].photographer) || 'Автор не указан'}
                        {author && (
                          <a href={author} target="_blank" rel="noreferrer" aria-label="Профиль автора" style={{ color: 'var(--md-primary)' }}>
                            <EventIcon name="external" size={18} />
                          </a>
                        )}
                      </div>
                      <div className="text-sm" style={variantText}>
                        {[`${list.length} фото`, list[0].eventTitle].filter(Boolean).join(', ')}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void onApproveBatch(batchId)} className={btn} style={filled}>
                        <EventIcon name="check" />
                        Принять все
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void (async () => {
                            const ok = await confirm({
                              title: `Отклонить ${list.length} фото?`,
                              description: 'Файлы этой отправки будут удалены без публикации.',
                              confirmLabel: 'Отклонить',
                            });
                            if (ok) await onRejectBatch(batchId);
                          })();
                        }}
                        className={btn}
                        style={danger}
                      >
                        <Icon name="trash" size={20} />
                        Отклонить
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2">
                    {list.map((p) => (
                      <div key={p.id} className="space-y-1">
                        <button type="button" onClick={() => open(list, p)} aria-label="Открыть фото" className="group fyrev-tile block w-full aspect-square cursor-pointer">
                          <img src={p.thumbUrl} alt="" className="fyrev-zoom w-full h-full object-cover" />
                        </button>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => void onApproveOne(p.id)}
                            title="Принять"
                            aria-label="Принять"
                            className="fyrev-btn h-10 flex items-center justify-center cursor-pointer"
                            style={tonal}
                          >
                            <EventIcon name="check" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteOne(p.id)}
                            title="Удалить"
                            aria-label="Удалить"
                            className="fyrev-btn h-10 flex items-center justify-center cursor-pointer"
                            style={danger}
                          >
                            <Icon name="close" size={20} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {first && (
        <section>
          <SectionTitle title="Кто снимал" />
          <div className="grid grid-cols-[1.36fr_1fr] lg:grid-cols-[1.3fr_0.82fr_1fr] gap-3 lg:gap-4">
            <button
              type="button"
              onClick={() => open(first.list, first.list[0])}
              className={`group fyrev-card fyrev-in h-[200px] lg:h-[176px] p-5 lg:px-7 flex flex-col lg:flex-row-reverse items-start lg:items-center justify-between gap-3 text-left cursor-pointer min-w-0 ${
                second ? '' : 'col-span-2 lg:col-span-3'
              }`}
              style={cardStyle}
            >
              <Shape
                name="cookie9"
                color="var(--md-secondary-container)"
                className="w-[100px] h-[100px] lg:w-[150px] lg:h-[150px]"
                style={{ color: 'var(--md-on-secondary-container)' }}
              >
                <span className="font-brand text-[26px] lg:text-[36px]">
                  <CountUp value={first.list.length} />
                </span>
              </Shape>
              <span className="block min-w-0 max-w-full">
                <span className="block font-brand text-[17px] lg:text-[29px] truncate">{first.name}</span>
                <span className="block text-sm lg:text-base font-medium" style={variantText}>
                  {first.list.length} фото{second && first.list.length > second.list.length ? ', больше всех' : ''}
                </span>
              </span>
            </button>
            {second && (
              <button
                type="button"
                onClick={() => open(second.list, second.list[0])}
                className={`group fyrev-card fyrev-in h-[200px] lg:h-[176px] p-5 lg:px-6 flex flex-col items-start justify-between text-left cursor-pointer min-w-0 ${
                  others.length ? '' : 'lg:col-span-2'
                }`}
                style={{ background: 'var(--surface)', animationDelay: '70ms' }}
              >
                <Shape name="flower" color="var(--md-tertiary)" className="w-[84px] h-[84px] lg:w-20 lg:h-20" style={{ color: 'var(--md-surface)' }}>
                  <span className="font-brand text-[17px]">{second.list.length}</span>
                </Shape>
                <span className="block min-w-0 max-w-full">
                  <span className="block text-base font-medium lg:font-normal lg:text-[22px] lg:leading-7 truncate">{second.name}</span>
                  <span className="block text-sm font-medium truncate" style={variantText}>
                    <span className="lg:hidden">{second.list.length} фото</span>
                    <span className="hidden lg:inline">{authorCaption(second.list)}</span>
                  </span>
                </span>
              </button>
            )}
            {others.length > 0 && (
              <div className="col-span-2 lg:col-span-1 flex flex-col gap-3 lg:gap-4 min-w-0">{others.slice(0, 2).map(authorRow)}</div>
            )}
          </div>
          {others.length > 2 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4 mt-3 lg:mt-4">{others.slice(2).map(authorRow)}</div>
          )}
        </section>
      )}

      <section ref={framesRef} className="scroll-mt-24">
        <SectionTitle title="Все кадры">
          {eventCounts.length > 0 &&
            (scopes.length <= 3 ? (
              <Segmented label="Фильтр по ивенту" value={scope} onChange={setScope} items={scopes} />
            ) : (
              <CustomSelect
                value={scope}
                onChange={setScope}
                ariaLabel="Фильтр по ивенту"
                active={Boolean(scope)}
                className="!h-10 !px-4 !text-sm"
                maxWidthClass="max-w-[260px]"
                options={scopes.map((s) => ({ value: s.id, label: s.label }))}
              />
            ))}
        </SectionTitle>
        {photos.length > 6 && (
          <div className="fyrev-field flex items-center gap-2 h-12 px-4 rounded-full mb-4 md:max-w-[480px]" style={{ borderRadius: 24 }}>
            <Icon name="search" size={20} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Автор, ивент или подпись"
              aria-label="Поиск по кадрам"
              className="flex-1 min-w-0 bg-transparent text-base md:text-sm outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Очистить поиск" className="inline-flex cursor-pointer">
                <Icon name="close" size={20} />
              </button>
            )}
          </div>
        )}
        <div ref={gridRef}>
          {loading && photos.length === 0 ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="fyrev-tile h-[180px] lg:h-[266px] animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="fyrev-in fyrev-card py-12 px-6 flex flex-col items-center text-center gap-4" style={cardStyle}>
              <Shape name="heart" color="var(--md-secondary-container)" className="w-28 h-28" style={{ color: 'var(--md-on-secondary-container)' }}>
                <Icon name="image" size={36} />
              </Shape>
              <span className="font-brand text-[20px]">{query || scope ? 'Ничего не найдено' : 'Кадров пока нет'}</span>
              {!(query || scope) && (
                <button type="button" onClick={() => onOpenSubmit()} className={btnLarge} style={filled}>
                  <Icon name="upload" size={20} />
                  {isOwner ? 'Добавить фото' : 'Прислать фото'}
                </button>
              )}
            </div>
          ) : (
            <div key={`${scope}-${expanded}`}>{mosaic()}</div>
          )}
        </div>
      </section>

      {viewer && (
        <WithMeViewer
          list={viewerList}
          startIndex={viewer.index}
          startEditing={viewer.edit}
          onClose={() => setViewer(null)}
          onCopySuccess={onCopySuccess}
          onSelectEvent={(id) => {
            setViewer(null);
            setScope(id);
            framesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          owner={isOwner ? { events, onApprove: onApproveOne, onUpdate: onUpdateOne, onDelete: onDeleteOne } : undefined}
        />
      )}
    </div>
  );
}
