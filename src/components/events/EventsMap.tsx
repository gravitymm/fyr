import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LightMapFilter } from '../MapPicker';
import { Icon } from '../m3/Icon';
import type { EventItem } from '../../../shared/types';
import { eventDate, eventPictures, hasPoint, isPastEvent } from './lib';
import { btn, EventIcon, filled, Shape, tonal, variantText } from './ui';

interface EventsMapProps {
  events: EventItem[];
  theme: 'dark' | 'light';
  isOwner: boolean;
  focusId: string | null;
  onOpenEvent: (eventId: string) => void;
  onOpenEventPhotos: (eventId: string) => void;
  onOpenAlbum: (albumId: string) => void;
  onSubmitEventPhotos: (eventId: string) => void;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function EventsMap({
  events,
  theme,
  isOwner,
  focusId,
  onOpenEvent,
  onOpenEventPhotos,
  onOpenAlbum,
  onSubmitEventPhotos,
}: EventsMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);

  const mapped = useMemo(() => events.filter(hasPoint), [events]);
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const selected = mapped.find((e) => e.id === selectedId) || mapped[0] || null;

  const fitAll = useCallback(
    (animate: boolean) => {
      const map = mapRef.current;
      if (!map || mapped.length === 0) return;
      if (mapped.length === 1) {
        map.setView([mapped[0].lat, mapped[0].lng], 11, { animate });
        return;
      }
      const bounds = L.latLngBounds(mapped.map((e) => [e.lat, e.lng] as [number, number]));
      if (bounds.isValid()) map.fitBounds(bounds.pad(0.22), { maxZoom: 12, animate });
    },
    [mapped]
  );

  const hasMapped = mapped.length > 0;
  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, {
      center: [56.5, 38.5],
      zoom: 4,
      zoomControl: false,
      attributionControl: false,
    });
    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', { subdomains: '0123', maxZoom: 18 }).addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    fittedRef.current = false;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, [hasMapped]);

  useEffect(() => {
    if (!hasMapped || fittedRef.current) return;
    fittedRef.current = true;
    const focus = mapped.find((e) => e.id === focusId);
    if (focus) mapRef.current?.setView([focus.lat, focus.lng], 13, { animate: false });
    else fitAll(false);
  }, [hasMapped, mapped, focusId, fitAll]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    for (const ev of mapped) {
      const active = selected?.id === ev.id;
      const past = isPastEvent(ev);
      const thumb = eventPictures(ev)[0];
      const size = active ? 56 : 42;
      const box = [
        `width:${size}px;height:${size}px`,
        `border-radius:${active ? 18 : size / 2}px`,
        'overflow:hidden;display:flex;align-items:center;justify-content:center',
        `border:3px solid var(${active ? '--md-primary' : '--md-surface'})`,
        'box-shadow:0 4px 12px rgba(0,0,0,.35)',
        `background:var(${past ? '--md-secondary-container' : '--md-primary'})`,
        `color:var(${past ? '--md-on-secondary-container' : '--md-on-primary'})`,
        'font-weight:700;font-size:16px',
      ].join(';');
      const icon = L.divIcon({
        className: 'fyr-event-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div class="fyr-rise" style="${box}">${
          thumb
            ? `<img src="${escapeHtml(thumb)}" alt="" style="width:100%;height:100%;object-fit:cover" />`
            : escapeHtml((ev.title || '?').slice(0, 1).toUpperCase())
        }</div>`,
      });
      L.marker([ev.lat, ev.lng], { icon, zIndexOffset: active ? 500 : past ? 100 : 250 })
        .on('click', () => {
          setSelectedId(ev.id);
          map.panTo([ev.lat, ev.lng], { animate: true });
        })
        .addTo(layer);
    }
  }, [mapped, selected?.id, theme]);

  if (!hasMapped) {
    return (
      <div className="fyr-rise rounded-[28px] py-14 px-6 flex flex-col items-center text-center gap-3" style={{ background: 'var(--surface-2)' }}>
        <Shape name="clover" color="var(--md-secondary-container)" className="w-28 h-28" style={{ color: 'var(--md-on-secondary-container)' }}>
          <Icon name="pin" size={36} />
        </Shape>
        <h2 className="font-brand text-[23px]">На карте пока пусто</h2>
        <p className="text-base max-w-md" style={variantText}>
          {isOwner
            ? 'Открой редактирование ивента и нажми «На карту» рядом с городом'
            : 'Здесь появятся места, где проходили ивенты'}
        </p>
      </div>
    );
  }

  const control = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="fyrev-btn w-12 h-12 flex items-center justify-center cursor-pointer"
      style={tonal}
    >
      {icon}
    </button>
  );
  const picture = selected && eventPictures(selected)[0];

  return (
    <div className="space-y-3">
      <div
        className="fyr-rise fyr-dark-map relative isolate w-full h-[68dvh] min-h-[460px] rounded-[28px] overflow-hidden"
        style={{ background: 'var(--surface)' }}
      >
        <LightMapFilter />
        <div ref={containerRef} className="w-full h-full z-0" />
        <div className="absolute top-4 right-4 z-[450] flex flex-col gap-2">
          {control('Приблизить', <Icon name="add" />, () => mapRef.current?.zoomIn())}
          {control('Отдалить', <EventIcon name="minus" size={24} />, () => mapRef.current?.zoomOut())}
          {control('Показать все', <EventIcon name="locate" size={24} />, () => fitAll(true))}
        </div>

        {selected && (
          <div
            key={selected.id}
            className="fyr-rise absolute left-3 right-3 sm:left-4 sm:right-auto sm:w-[380px] bottom-3 sm:bottom-4 z-[450] rounded-[28px] p-4 space-y-4"
            style={{ background: 'var(--md-surface)' }}
          >
            <div className="flex items-center gap-4">
              {picture && <img src={picture} alt="" className="w-16 h-16 rounded-[40%] object-cover shrink-0" />}
              <div className="min-w-0">
                <div className="font-brand text-[17px] truncate">{selected.title}</div>
                <div className="text-sm mt-0.5" style={variantText}>
                  {eventDate(selected)}
                  {selected.location ? `, ${selected.location}` : ''}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onOpenEvent(selected.id)} className={btn} style={filled}>
                Открыть
              </button>
              {selected.albumId && (
                <button type="button" onClick={() => onOpenAlbum(selected.albumId!)} className={btn} style={tonal}>
                  <Icon name="folder" size={20} />
                  Альбом {selected.albumPhotoCount}
                </button>
              )}
              {selected.photoCount > 0 && (
                <button type="button" onClick={() => onOpenEventPhotos(selected.id)} className={btn} style={tonal}>
                  <Icon name="image" size={20} />С Фыром {selected.photoCount}
                </button>
              )}
              <button type="button" onClick={() => onSubmitEventPhotos(selected.id)} className={btn} style={tonal}>
                <Icon name="upload" size={20} />
                {isOwner ? 'Добавить' : 'Прислать'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {mapped.map((ev) => {
          const active = selected?.id === ev.id;
          return (
            <button
              key={ev.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setSelectedId(ev.id);
                mapRef.current?.flyTo([ev.lat, ev.lng], 11, { duration: 0.5 });
              }}
              className="h-10 px-4 shrink-0 text-sm font-medium whitespace-nowrap cursor-pointer"
              style={{
                borderRadius: active ? 20 : 8,
                ...(active ? tonal : { background: 'var(--surface-2)', color: 'var(--text-2)' }),
              }}
            >
              {ev.title}
            </button>
          );
        })}
      </div>
    </div>
  );
}
