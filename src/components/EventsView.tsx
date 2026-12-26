import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useConfirm } from './ConfirmDialog';
import { hasOpenModalDialog, isEditableTarget } from '../utils/keyboard';
import { Icon, type IconName } from './m3/Icon';
import { EventForm } from './events/EventForm';
import { EventPage } from './events/EventPage';
import { EventsMap } from './events/EventsMap';
import { useReveal } from './events/useReveal';
import {
  countdown,
  eventDate,
  eventDayNumber,
  eventDays,
  eventPhotoTotal,
  eventPictures,
  hasPoint,
  isPastEvent,
  medium,
  plural,
  ROLE_LABEL,
  type EventSavePayload,
} from './events/lib';
import {
  btn,
  btnLarge,
  CountUp,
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
} from './events/ui';
import type { Album, EventItem, Photo, PhotoWithMe } from '../../shared/types';

export type { EventSavePayload };

interface EventsViewProps {
  events: EventItem[];
  albums: Album[];
  theme: 'dark' | 'light';
  loading: boolean;
  isOwner: boolean;
  onCreateEvent: (payload: EventSavePayload, coverFile?: File | null) => Promise<void>;
  onUpdateEvent: (
    id: string,
    payload: EventSavePayload,
    coverAction?: { upload?: File | null; remove?: boolean }
  ) => Promise<void>;
  onDeleteEvent: (ev: EventItem) => Promise<void>;
  onOpenEventPhotos: (eventId: string) => void;
  onOpenAlbum: (albumId: string) => void;
  onSubmitEventPhotos: (eventId: string) => void;
  /** Открытый ивент из адреса. Без onOpenEvent страница ивента живёт внутри списка. */
  eventId?: string | null;
  onOpenEvent?: (eventId: string | null) => void;
  onOpenPhoto?: (photo: Photo) => void;
  hidePrivate?: boolean;
}

type FilterTab = 'all' | 'upcoming' | 'past';

export function EventsView({
  events,
  albums,
  theme,
  loading,
  isOwner,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
  onOpenEventPhotos,
  onOpenAlbum,
  onSubmitEventPhotos,
  eventId = null,
  onOpenEvent,
  onOpenPhoto,
  hidePrivate = false,
}: EventsViewProps) {
  const confirm = useConfirm();
  const pastRef = useRef<HTMLElement>(null);

  const [filter, setFilter] = useState<FilterTab>('all');
  const [mapOpen, setMapOpen] = useState(false);
  const [mapFocusId, setMapFocusId] = useState<string | null>(null);
  const [form, setForm] = useState<{ event: EventItem | null } | null>(null);
  const [withMe, setWithMe] = useState<PhotoWithMe[]>([]);

  const [localId, setLocalId] = useState<string | null>(null);
  const listScroll = useRef(0);
  const openId = onOpenEvent ? eventId : localId;
  const opened = events.find((e) => e.id === openId) || null;

  function openEvent(id: string | null) {
    if (onOpenEvent) {
      onOpenEvent(id);
      return;
    }
    if (id && !localId) listScroll.current = window.scrollY;
    setLocalId(id);
  }

  const shownId = useRef(localId);
  useLayoutEffect(() => {
    if (shownId.current === localId) return;
    shownId.current = localId;
    window.scrollTo({ top: localId ? 0 : listScroll.current, behavior: 'instant' as ScrollBehavior });
  }, [localId]);

  useEffect(() => {
    void api.getWithMePhotos({ status: 'approved' }).then(setWithMe).catch(() => undefined);
  }, [events]);

  const listActive = !opened && !form;
  useEffect(() => {
    if (!listActive) return;
    function onKey(e: KeyboardEvent) {
      if (isEditableTarget(e.target) || hasOpenModalDialog() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code !== 'KeyM') return;
      e.preventDefault();
      setMapFocusId(null);
      setMapOpen((v) => !v);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listActive]);

  const upcoming = useMemo(
    () => events.filter((e) => !isPastEvent(e)).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [events]
  );
  const past = useMemo(
    () => events.filter(isPastEvent).sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [events]
  );

  function openMap(focus: string | null) {
    setMapFocusId(focus);
    setMapOpen(true);
    listScroll.current = 0;
    if (openId) openEvent(null);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function remove(ev: EventItem) {
    const ok = await confirm({ title: `Удалить ивент «${ev.title}»?`, confirmLabel: 'Удалить', danger: true });
    if (!ok) return;
    await onDeleteEvent(ev);
    if (openId === ev.id) openEvent(null);
  }

  const formModal = form && (
    <EventForm
      event={form.event}
      albums={albums}
      onClose={() => setForm(null)}
      onSave={(payload, cover) =>
        form.event
          ? onUpdateEvent(form.event.id, payload, { upload: cover.file, remove: cover.remove })
          : onCreateEvent(payload, cover.file)
      }
    />
  );

  if (opened) {
    return (
      <>
        <EventPage
          key={opened.id}
          event={opened}
          isOwner={isOwner}
          hidePrivate={hidePrivate}
          onBack={() => openEvent(null)}
          onEdit={() => setForm({ event: opened })}
          onDelete={() => void remove(opened)}
          onOpenMap={() => openMap(opened.id)}
          onOpenPhoto={onOpenPhoto}
          onOpenAlbum={onOpenAlbum}
          onOpenEventPhotos={onOpenEventPhotos}
          onSubmitPhotos={() => onSubmitEventPhotos(opened.id)}
        />
        {formModal}
      </>
    );
  }

  return (
    <>
      <EventsList
        events={events}
        upcoming={upcoming}
        past={past}
        withMe={withMe}
        loading={loading}
        isOwner={isOwner}
        filter={filter}
        onFilter={setFilter}
        pastRef={pastRef}
        map={
          mapOpen ? (
            <EventsMap
              events={events}
              theme={theme}
              isOwner={isOwner}
              focusId={mapFocusId}
              onOpenEvent={openEvent}
              onOpenEventPhotos={onOpenEventPhotos}
              onOpenAlbum={onOpenAlbum}
              onSubmitEventPhotos={onSubmitEventPhotos}
            />
          ) : null
        }
        onOpenMap={openMap}
        onCloseMap={() => {
          setMapOpen(false);
          setMapFocusId(null);
        }}
        onOpen={openEvent}
        onEdit={(ev) => setForm({ event: ev })}
        onRemove={(ev) => void remove(ev)}
        onSubmit={onSubmitEventPhotos}
        onOpenWithMe={() => onOpenEventPhotos('')}
      />
      {formModal}
    </>
  );
}

interface EventsListProps {
  events: EventItem[];
  upcoming: EventItem[];
  past: EventItem[];
  withMe: PhotoWithMe[];
  loading: boolean;
  isOwner: boolean;
  filter: FilterTab;
  onFilter: (next: FilterTab) => void;
  pastRef: React.RefObject<HTMLElement | null>;
  map: React.ReactNode;
  onOpenMap: (focus: string | null) => void;
  onCloseMap: () => void;
  onOpen: (id: string) => void;
  onEdit: (ev: EventItem | null) => void;
  onRemove: (ev: EventItem) => void;
  onSubmit: (id: string) => void;
  onOpenWithMe: () => void;
}

const textBtn = `${btn} hover:bg-[var(--accent-soft)]`;

function EventsList({
  events,
  upcoming,
  past,
  withMe,
  loading,
  isOwner,
  filter,
  onFilter,
  pastRef,
  map,
  onOpenMap,
  onCloseMap,
  onOpen,
  onEdit,
  onRemove,
  onSubmit,
  onOpenWithMe,
}: EventsListProps) {
  const revealRef = useReveal<HTMLDivElement>();
  const totalPhotos = events.reduce((sum, e) => sum + eventPhotoTotal(e), 0);
  const lastMapped = [...past, ...upcoming].find(hasPoint);
  const showUpcoming = filter !== 'past';
  const showPast = filter !== 'upcoming';
  const next = upcoming[0];

  const pictures = [...past, ...upcoming].flatMap(eventPictures).map(medium);
  const portrait = withMe.find((p) => p.height >= p.width) || withMe[0];
  const wide = withMe.find((p) => p.width > p.height) || withMe[0];
  const heroPhoto = (next && eventPictures(next).map(medium)[0]) || portrait?.mediumUrl || pictures[0];
  const submitLabel = isOwner ? 'Добавить фото' : 'Прислать фото';

  const ownerTools = (ev: EventItem) =>
    isOwner && (
      <div className="absolute top-3 right-3 z-10 flex gap-1 rounded-full" style={{ background: 'var(--md-surface)' }}>
        <button type="button" onClick={() => onEdit(ev)} title="Изменить" aria-label={`Изменить «${ev.title}»`} className={iconBtn}>
          <EventIcon name="edit" />
        </button>
        <button
          type="button"
          onClick={() => onRemove(ev)}
          title="Удалить"
          aria-label={`Удалить «${ev.title}»`}
          className={iconBtn}
          style={{ color: 'var(--danger)' }}
        >
          <Icon name="trash" size={20} />
        </button>
      </div>
    );

  const facts = (ev: EventItem) => {
    const total = eventPhotoTotal(ev);
    const list: Array<[IconName, string]> = [];
    if (ev.location) list.push(['pin', ev.location]);
    if (ev.role) list.push([ev.role === 'camera' ? 'camera' : 'person', ROLE_LABEL[ev.role]]);
    if (total > 0) list.push(['image', `${total} фото`]);
    if (list.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {list.map(([icon, text]) => (
          <span key={icon} className="inline-flex items-center gap-1.5 text-sm font-medium min-w-0">
            <span style={{ color: 'var(--md-primary)' }} className="inline-flex">
              <Icon name={icon} size={20} />
            </span>
            {text}
          </span>
        ))}
      </div>
    );
  };

  const name = (ev: EventItem, className: string) => {
    const soon = countdown(ev);
    return (
      <button type="button" onClick={() => onOpen(ev.id)} className="block text-left min-w-0 max-w-full cursor-pointer">
        <span className="block text-[22px] leading-7" style={{ color: 'var(--md-primary)' }}>
          {eventDate(ev)}
          {soon ? `, ${soon.toLowerCase()}` : ''}
        </span>
        <span className={`block font-brand break-words mt-0.5 ${className}`}>{ev.title}</span>
      </button>
    );
  };

  /** Ивент со снимками. */
  const wideCard = (ev: EventItem, order: number, full: boolean) => {
    const [first, second] = eventPictures(ev).map(medium);
    const rest = eventPhotoTotal(ev) - (second ? 2 : 1);
    const column = Boolean(second) || rest > 0;
    return (
      <article
        key={ev.id}
        className={`group fyrev-card fyrev-in relative grid md:grid-cols-[1.24fr_1fr] gap-4 md:gap-7 p-4 md:p-5 ${full ? 'lg:col-span-3' : 'lg:col-span-2'}`}
        style={{ background: 'var(--surface-2)', animationDelay: `${(order % 3) * 90}ms` }}
      >
        {ownerTools(ev)}
        <button
          type="button"
          onClick={() => onOpen(ev.id)}
          aria-label={`Открыть «${ev.title}»`}
          className={`grid ${column ? 'grid-cols-[1.45fr_1fr]' : 'grid-cols-1'} gap-2 md:gap-3 h-[290px] md:h-[400px] min-w-0 cursor-pointer`}
        >
          <span className="rounded-[28px] overflow-hidden min-h-0">
            <img src={first} alt="" loading="lazy" className="fyrev-zoom w-full h-full object-cover" />
          </span>
          {column && (
            <span className="flex flex-col items-center justify-center gap-2 md:gap-3 min-h-0 min-w-0">
              {second && (
                <span className="w-full flex-1 min-h-0 rounded-[89px] overflow-hidden">
                  <img src={second} alt="" loading="lazy" className="fyrev-zoom w-full h-full object-cover" />
                </span>
              )}
              {rest > 0 && (
                <Shape
                  name="cookie9"
                  color="var(--md-secondary-container)"
                  className="w-[102px] h-[102px] md:w-[136px] md:h-[136px]"
                  style={{ color: 'var(--md-on-secondary-container)' }}
                >
                  <span className="font-brand text-[17px] md:text-[23px]">
                    +<CountUp value={rest} />
                  </span>
                </Shape>
              )}
            </span>
          )}
        </button>
        <div className="flex flex-col items-start justify-end gap-3 min-w-0 px-2 pb-2 md:p-3 md:pl-0">
          {name(ev, 'text-[29px] xl:text-[36px]')}
          {facts(ev)}
          {ev.statusNote && (
            <p className="text-base font-medium" style={variantText}>
              {ev.statusNote}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" onClick={() => onOpen(ev.id)} className={btnLarge} style={filled}>
              Открыть
            </button>
            <button type="button" onClick={() => onSubmit(ev.id)} className={`${btnLarge} hover:bg-[var(--accent-soft)]`} style={textual}>
              {submitLabel}
            </button>
          </div>
        </div>
      </article>
    );
  };

  /** Ивент, у которого снимков ещё нет. */
  const narrowCard = (ev: EventItem, order: number) => {
    const day = eventDayNumber(ev);
    return (
      <article
        key={ev.id}
        className="group fyrev-card fyrev-in relative flex flex-col items-start justify-between gap-6 p-7 lg:min-h-[440px]"
        style={{ background: 'var(--surface)', animationDelay: `${(order % 3) * 90}ms` }}
      >
        {ownerTools(ev)}
        <Shape
          name="puffy"
          color="var(--md-surface-container-highest)"
          className="w-[140px] h-[140px] md:w-[150px] md:h-[150px]"
          style={{ color: 'var(--md-primary)' }}
        >
          <span className={`font-brand ${day.length > 2 ? 'text-[23px]' : 'text-[36px]'}`}>{day}</span>
        </Shape>
        <div className="flex flex-col items-start gap-3 min-w-0 max-w-full">
          {name(ev, 'text-[26px] xl:text-[29px]')}
          {facts(ev)}
          <p className="text-base font-medium" style={variantText}>
            {ev.statusNote || (isPastEvent(ev) ? 'Фото с этого ивента пока нет. Есть свои? Присылай' : 'Фото появятся после ивента')}
          </p>
          <button type="button" onClick={() => onSubmit(ev.id)} className={btn} style={tonal}>
            <Icon name="upload" size={20} />
            {submitLabel}
          </button>
        </div>
      </article>
    );
  };

  /** Широкая карточка встаёт рядом с узкой; без пары занимает весь ряд. */
  const bento = (list: EventItem[]) => {
    const narrowCount = list.filter((e) => eventPictures(e).length === 0).length;
    let wideSeen = 0;
    return (
      <div className="grid lg:grid-cols-3 gap-4" style={{ gridAutoFlow: 'dense' }}>
        {list.map((ev, i) => {
          if (eventPictures(ev).length === 0) return narrowCard(ev, i);
          wideSeen += 1;
          return wideCard(ev, i, wideSeen > narrowCount);
        })}
      </div>
    );
  };

  const filters = (
    <Segmented<FilterTab>
      label="Фильтр ивентов"
      value={filter}
      onChange={onFilter}
      items={[
        { id: 'all', label: `Все ${events.length}` },
        { id: 'upcoming', label: `Скоро ${upcoming.length}` },
        { id: 'past', label: `Архив ${past.length}` },
      ]}
    />
  );

  /** Клевер, фото в печенье, значок и сердце. */
  const collage = (
    <div className="relative w-[260px] h-[236px] md:w-full md:h-[304px] max-w-[340px] mx-auto">
      <Shape
        name="clover"
        color="var(--md-secondary-container)"
        className="!absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[226px] h-[226px] md:w-[290px] md:h-[290px]"
      >
        <Shape
          name="cookie12"
          src={heroPhoto}
          color="var(--md-primary)"
          className="w-[156px] h-[156px] md:w-[200px] md:h-[200px]"
          style={{ color: 'var(--md-on-primary)' }}
        >
          {heroPhoto ? null : <Icon name="event" size={56} />}
        </Shape>
      </Shape>
      <Shape
        name="verySunny"
        color="var(--md-tertiary)"
        className="!absolute right-0 top-0 w-[72px] h-[72px] md:w-[92px] md:h-[92px]"
        style={{ color: 'var(--md-surface)' }}
      >
        {next ? (
          <span className="font-brand text-[14px] md:text-[20px]">{eventDayNumber(next)}</span>
        ) : (
          <Icon name="eventFill" size={32} />
        )}
      </Shape>
      <Shape
        name="heart"
        color="var(--md-primary)"
        className="!absolute left-0 bottom-0 w-14 h-14 md:w-[72px] md:h-[72px]"
        style={{ color: 'var(--md-on-primary)' }}
      >
        <Icon name="heart" size={24} />
      </Shape>
    </div>
  );

  return (
    <div ref={revealRef} className="px-3 md:px-6 py-2 md:py-3 space-y-8 md:space-y-10">
      <PageTitle title={map ? 'Ивенты на карте' : 'Ивенты'} onBack={map ? onCloseMap : undefined}>
        {isOwner && (
          <button type="button" onClick={() => onEdit(null)} className={btn} style={filled}>
            <Icon name="add" size={20} />
            Добавить
          </button>
        )}
      </PageTitle>

      {loading && events.length === 0 ? (
        <div className="!mt-2 grid lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-[360px] rounded-[28px] animate-pulse" style={{ background: 'var(--surface-2)' }} />
          <div className="h-[360px] rounded-[28px] animate-pulse" style={{ background: 'var(--surface)' }} />
        </div>
      ) : map ? (
        <div className="!mt-2">{map}</div>
      ) : (
        <>
          {showUpcoming && (
            <section key={`soon-${filter}`} className="!mt-2">
              <SectionTitle title="Скоро">{events.length > 0 && filters}</SectionTitle>
              <div className="grid lg:grid-cols-3 gap-4">
                <div
                  className="group fyrev-card fyrev-in relative lg:col-span-2 grid md:grid-cols-[minmax(0,340px)_1fr] items-center gap-3 md:gap-6 p-6 md:p-7 lg:min-h-[360px]"
                  style={{ background: 'var(--surface-2)' }}
                >
                  {next && ownerTools(next)}
                  {collage}
                  {next ? (
                    <div className="flex flex-col items-start gap-3 min-w-0">
                      {name(next, 'text-[29px] xl:text-[36px]')}
                      {facts(next)}
                      {next.statusNote && (
                        <p className="text-base font-medium" style={variantText}>
                          {next.statusNote}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button type="button" onClick={() => onOpen(next.id)} className={btn} style={filled}>
                          Подробнее
                        </button>
                        {hasPoint(next) && (
                          <button type="button" onClick={() => onOpenMap(next.id)} className={textBtn} style={textual}>
                            <Icon name="pin" size={20} />
                            Карта
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <h3 className="font-brand text-[29px] md:text-[36px]">Пока тихо</h3>
                      <p className="text-base font-medium md:font-normal md:text-[22px] md:leading-7 mt-2" style={variantText}>
                        Ничего не запланировано. Как только появится прогулка, она будет здесь
                      </p>
                      <div className="flex flex-wrap gap-2 pt-5">
                        {past.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (showPast) pastRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              else onFilter('past');
                            }}
                            className={btn}
                            style={tonal}
                          >
                            <span className="md:hidden">Прошедшие</span>
                            <span className="hidden md:inline">Смотреть прошедшие</span>
                          </button>
                        )}
                        {(lastMapped || isOwner) && (
                          <button type="button" onClick={() => onOpenMap(null)} className={textBtn} style={textual}>
                            <Icon name="pin" size={20} />
                            Карта
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onOpenWithMe}
                  className="group fyrev-card fyrev-in relative min-h-[240px] p-7 flex flex-col items-start justify-end text-left cursor-pointer"
                  style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)', animationDelay: '90ms' }}
                >
                  {pictures[0] && (
                    <span
                      className="fyrev-arch absolute right-6 top-6 lg:right-7 lg:top-7 w-[150px] h-[150px] lg:w-[210px] lg:h-[210px]"
                      style={{ '--arch': '50%' } as React.CSSProperties}
                    >
                      <img src={pictures[0]} alt="" loading="lazy" className="fyrev-zoom w-full h-full object-cover" />
                    </span>
                  )}
                  <span className="font-brand text-[46px] relative">
                    <CountUp value={totalPhotos} />
                  </span>
                  <span className="text-[22px] leading-7 relative">фото с ивентов</span>
                </button>
              </div>
              {upcoming.length > 1 && <div className="mt-4">{bento(upcoming.slice(1))}</div>}
            </section>
          )}

          {showPast && (past.length > 0 || !showUpcoming) && (
            <section key={`past-${filter}`} ref={pastRef} className={`scroll-mt-24 ${showUpcoming ? '' : '!mt-2'}`}>
              <SectionTitle title="Прошедшие">{!showUpcoming && filters}</SectionTitle>
              {past.length > 0 ? (
                bento(past)
              ) : (
                <p className="text-base font-medium" style={variantText}>
                  Прошедших ивентов пока нет
                </p>
              )}
            </section>
          )}

          {(lastMapped || wide) && (
            <section className={`grid gap-4 ${lastMapped && wide ? 'md:grid-cols-2' : ''}`}>
              {lastMapped && (
                <div
                  className="group fyrev-card fyrev-in flex items-center justify-between gap-4 p-7 min-h-[200px] md:min-h-[240px]"
                  style={{ background: 'var(--surface)' }}
                >
                  <div className="min-w-0">
                    <h3 className="font-brand text-[17px] md:text-[23px]">На карте</h3>
                    <p className="text-base font-medium mt-1" style={variantText}>
                      {lastMapped.location || lastMapped.title}, {eventDays(lastMapped)}
                    </p>
                    <button type="button" onClick={() => onOpenMap(null)} className={`${btn} mt-4`} style={tonal}>
                      Открыть карту
                    </button>
                  </div>
                  <Shape name="clover" color="var(--md-secondary-container)" className="w-[130px] h-[130px] lg:w-[200px] lg:h-[200px]">
                    <Shape
                      name="sunny"
                      color="var(--md-primary)"
                      className="w-[60px] h-[60px] lg:w-[88px] lg:h-[88px]"
                      style={{ color: 'var(--md-on-primary)' }}
                    >
                      <Icon name="pin" size={32} />
                    </Shape>
                  </Shape>
                </div>
              )}
              {wide && (
                <button
                  type="button"
                  onClick={onOpenWithMe}
                  className="group fyrev-card fyrev-in relative min-h-[240px] cursor-pointer"
                  style={{ background: 'var(--surface)', animationDelay: '90ms' }}
                >
                  <img src={wide.mediumUrl} alt="" loading="lazy" className="fyrev-zoom absolute inset-0 w-full h-full object-cover" />
                  <PhotoLabel
                    title="Фото со мной"
                    sub={`Уже ${withMe.length} ${plural(withMe.length, 'кадр', 'кадра', 'кадров')}`}
                  />
                </button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
