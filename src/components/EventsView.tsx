import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowUpRight,
  Calendar,
  Camera,
  Crosshair,
  FolderOpen,
  ImagePlus,
  Images,
  LayoutGrid,
  Loader2,
  Map as MapIcon,
  MapPin,
  Minus,
  PawPrint,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import { hasOpenModalDialog, isEditableTarget } from '../utils/keyboard';
import type { Album, EventItem, EventRole } from '../../shared/types';

export interface EventSavePayload {
  title: string;
  location: string;
  startDate: string;
  endDate: string | null;
  statusNote: string;
  url: string;
  role: EventRole;
  albumId: string | null;
  lat: number | null;
  lng: number | null;
}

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
}

type FilterTab = 'all' | 'upcoming' | 'past';
type ViewMode = 'list' | 'map';

const ROLE_OPTIONS: Array<{ value: EventRole; label: string }> = [
  { value: '', label: 'Без роли' },
  { value: 'suit', label: 'В сьюте' },
  { value: 'camera', label: 'С камерой' },
  { value: 'both', label: 'Сьют + камера' },
  { value: 'guest', label: 'Гость' },
];

const FMT_FULL = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const FMT_MONTH_YEAR = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });
const FMT_SHORT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const FMT_MONTH_SHORT = new Intl.DateTimeFormat('ru-RU', { month: 'short' });

function getRoleMeta(role: EventRole): { label: string; icon: typeof PawPrint } | null {
  if (role === 'suit') return { label: 'В сьюте', icon: PawPrint };
  if (role === 'camera') return { label: 'С камерой', icon: Camera };
  if (role === 'both') return { label: 'Сьют + камера', icon: Sparkles };
  if (role === 'guest') return { label: 'Гость', icon: User };
  return null;
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const rem = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (rem > 1 && rem < 5) return few;
  if (rem === 1) return one;
  return many;
}

function parseYmdLocal(ymd: string): Date | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function getDateBadgeParts(ev: EventItem): { day: string; month: string; year: string } | null {
  const start = parseYmdLocal(ev.startDate);
  if (!start) return null;
  const end = ev.endDate && ev.endDate !== ev.startDate ? parseYmdLocal(ev.endDate) : null;
  const sameMonth = end && start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return {
    day: sameMonth ? `${start.getDate()}–${end!.getDate()}` : String(start.getDate()),
    month: FMT_MONTH_SHORT.format(start).replace(/\.$/, '').toUpperCase(),
    year: String(start.getFullYear()),
  };
}

function formatDateRange(ev: EventItem): string {
  const start = parseYmdLocal(ev.startDate);
  if (!start) return ev.startDate;
  const end = ev.endDate && ev.endDate !== ev.startDate ? parseYmdLocal(ev.endDate) : null;

  if (!end) return FMT_FULL.format(start);

  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${FMT_MONTH_YEAR.format(end)}`;
  }
  return `${FMT_SHORT.format(start)} — ${FMT_SHORT.format(end)}`;
}

function isEventPastLocal(ev: EventItem): boolean {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  const end = parseYmdLocal(ev.endDate || ev.startDate);
  if (!end) return ev.isPast;
  return end.getTime() < today.getTime();
}

function getCountdownLabel(ev: EventItem): { text: string; live: boolean } | null {
  if (isEventPastLocal(ev)) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  const start = parseYmdLocal(ev.startDate);
  if (!start) return null;
  const end = ev.endDate ? parseYmdLocal(ev.endDate) : start;

  const diffStart = Math.round((start.getTime() - today.getTime()) / 86400000);
  const diffEnd = end ? Math.round((end.getTime() - today.getTime()) / 86400000) : diffStart;

  if (diffEnd < 0) return null;
  if (diffStart <= 0 && diffEnd >= 0) {
    return { text: diffStart === 0 && diffEnd === 0 ? 'Сегодня' : 'Идёт сейчас', live: true };
  }
  if (diffStart === 1) return { text: 'Завтра', live: true };
  if (diffStart > 1 && diffStart <= 31) {
    return { text: `Через ${diffStart} ${pluralRu(diffStart, 'день', 'дня', 'дней')}`, live: false };
  }
  const months = Math.round(diffStart / 30);
  if (months >= 1 && months < 12) {
    return { text: `Через ${months} ${pluralRu(months, 'месяц', 'месяца', 'месяцев')}`, live: false };
  }
  if (diffStart > 0) {
    return { text: `Через ${diffStart} дн.`, live: false };
  }
  return null;
}

function normalizeExternalUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('@')) return `https://t.me/${s.slice(1)}`;
  return `https://${s}`;
}

function EventsMapPanel({
  events,
  theme,
  onOpenEventPhotos,
  onOpenAlbum,
  onSubmitEventPhotos,
  isOwner,
}: {
  events: EventItem[];
  theme: 'dark' | 'light';
  onOpenEventPhotos: (eventId: string) => void;
  onOpenAlbum: (albumId: string) => void;
  onSubmitEventPhotos: (eventId: string) => void;
  isOwner: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFittedRef = useRef(false);

  const mappedEvents = useMemo(
    () => events.filter((e) => typeof e.lat === 'number' && typeof e.lng === 'number'),
    [events]
  );

  const [selectedId, setSelectedId] = useState<string | null>(mappedEvents[0]?.id ?? null);
  const selectedEvent = useMemo(
    () => mappedEvents.find((e) => e.id === selectedId) || mappedEvents[0] || null,
    [mappedEvents, selectedId]
  );

  const fitAll = useCallback(
    (animate = false) => {
      const map = mapRef.current;
      if (!map || mappedEvents.length === 0) return;
      if (mappedEvents.length === 1) {
        map.setView([mappedEvents[0].lat!, mappedEvents[0].lng!], 11, { animate });
      } else {
        const bounds = L.latLngBounds(mappedEvents.map((e) => [e.lat!, e.lng!] as [number, number]));
        if (bounds.isValid()) {
          map.fitBounds(bounds.pad(0.22), { maxZoom: 12, animate });
        }
      }
    },
    [mappedEvents]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [56.5, 38.5],
      zoom: 4,
      zoomControl: false,
      attributionControl: false,
    });
    const tileGroup = L.layerGroup().addTo(map);
    const markersGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    markersLayerRef.current = markersGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markersLayerRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const group = tileGroupRef.current;
    if (!group) return;
    group.clearLayers();
    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', {
      subdomains: '0123',
      maxZoom: 18,
    }).addTo(group);
  }, [theme]);

  // Fit bounds once when mapped events load
  useEffect(() => {
    if (mappedEvents.length === 0 || hasFittedRef.current) return;
    hasFittedRef.current = true;
    fitAll(false);
  }, [mappedEvents, fitAll]);

  // Render event pins (never jumps the map when clicking a pin)
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (mappedEvents.length === 0) return;

    for (const ev of mappedEvents) {
      if (ev.lat === null || ev.lng === null) continue;
      const isSelected = selectedEvent?.id === ev.id;
      const thumb = ev.coverUrl || ev.previewUrls[0] || null;
      const size = isSelected ? 48 : 38;
      const border = isSelected ? '#ffffff' : isEventPastLocal(ev) ? 'rgba(255,255,255,0.65)' : '#5e8eff';

      const icon = L.divIcon({
        className: 'fyr-event-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: thumb
          ? `<div style="width:${size}px;height:${size}px;border-radius:14px;overflow:hidden;border:2px solid ${border};box-shadow:0 4px 12px rgba(0,0,0,0.45);background:#14161b;transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};transition:transform 150ms ease;"><img src="${thumb}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : `<div style="width:${size}px;height:${size}px;border-radius:14px;display:flex;align-items:center;justify-content:center;border:2px solid ${border};box-shadow:0 4px 12px rgba(0,0,0,0.45);background:${isEventPastLocal(ev) ? '#1b1e25' : '#3868e8'};color:#ffffff;font-weight:700;font-size:13px;font-family:Inter,sans-serif;transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};transition:transform 150ms ease;">${(ev.title || '?').slice(0, 1).toUpperCase()}</div>`,
      });

      const marker = L.marker([ev.lat, ev.lng], {
        icon,
        zIndexOffset: isSelected ? 500 : isEventPastLocal(ev) ? 100 : 250,
      });
      marker.on('click', () => {
        setSelectedId(ev.id);
        map.panTo([ev.lat!, ev.lng!], { animate: true });
      });
      marker.addTo(layer);
    }
  }, [mappedEvents, selectedEvent?.id]);

  if (mappedEvents.length === 0) {
    return (
      <div
        className="rounded-[24px] border border-dashed py-16 px-6 flex flex-col items-center text-center gap-3"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        <span
          className="w-12 h-12 rounded-2xl flex items-center justify-center"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <MapIcon className="w-5 h-5" />
        </span>
        <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
          На карте пока нет отмеченных ивентов
        </div>
        <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--muted)' }}>
          {isOwner
            ? 'Открой редактирование любого ивента и нажми «На карту» рядом с городом, чтобы он появился здесь.'
            : 'Координаты городов появятся, как только владелец добавит их к ивентам.'}
        </p>
      </div>
    );
  }

  const roleMeta = selectedEvent ? getRoleMeta(selectedEvent.role) : null;
  const countdown = selectedEvent ? getCountdownLabel(selectedEvent) : null;

  return (
    <div className="space-y-3">
      <div
        className="fyr-dark-map relative isolate w-full h-[460px] md:h-[540px] rounded-[24px] overflow-hidden border"
        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
      >
        <div ref={containerRef} className="w-full h-full z-0" />

        {/* Map Zoom & Fit controls */}
        <div className="absolute top-3 right-3 z-[450] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="Приблизить"
            aria-label="Приблизить"
            className="w-8 h-8 rounded-xl bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-black/85 transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="Отдалить"
            aria-label="Отдалить"
            className="w-8 h-8 rounded-xl bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-black/85 transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fitAll(true)}
            title="Показать все ивенты"
            aria-label="Показать все ивенты"
            className="w-8 h-8 rounded-xl bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-black/85 transition-colors"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        </div>

        {selectedEvent && (
          <div
            className="absolute left-3 right-3 sm:right-auto sm:w-[370px] bottom-3 z-[450] rounded-2xl border p-4 shadow-2xl space-y-3 backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div className="flex items-start gap-3">
              {(selectedEvent.coverUrl || selectedEvent.previewUrls[0]) && (
                <img
                  src={selectedEvent.coverUrl || selectedEvent.previewUrls[0]}
                  alt={selectedEvent.title}
                  className="w-16 h-16 rounded-xl object-cover shrink-0 border"
                  style={{ borderColor: 'var(--border)' }}
                />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {countdown && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      {countdown.text}
                    </span>
                  )}
                  {roleMeta && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium border"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-2)',
                      }}
                    >
                      {roleMeta.label}
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold leading-snug truncate" style={{ color: 'var(--text)' }}>
                  {selectedEvent.title}
                </div>
                <div className="text-[11px] flex flex-wrap items-center gap-x-2 gap-y-0.5" style={{ color: 'var(--muted)' }}>
                  <span>{formatDateRange(selectedEvent)}</span>
                  {selectedEvent.location && <span>· {selectedEvent.location}</span>}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {selectedEvent.albumId && selectedEvent.albumName && (
                <button
                  type="button"
                  onClick={() => onOpenAlbum(selectedEvent.albumId!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Альбом ({selectedEvent.albumPhotoCount})</span>
                </button>
              )}
              {selectedEvent.photoCount > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenEventPhotos(selectedEvent.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  <Images className="w-3.5 h-3.5" />
                  <span>Фото со мной ({selectedEvent.photoCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSubmitEventPhotos(selectedEvent.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-2)',
                }}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{isOwner ? 'Добавить фото' : 'Прислать фото'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick event pills below map */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {mappedEvents.map((ev) => {
          const active = selectedEvent?.id === ev.id;
          return (
            <button
              key={ev.id}
              type="button"
              onClick={() => {
                setSelectedId(ev.id);
                if (ev.lat !== null && ev.lng !== null) {
                  mapRef.current?.flyTo([ev.lat, ev.lng], 11, { duration: 0.55 });
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs whitespace-nowrap cursor-pointer transition-colors shrink-0"
              style={
                active
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }
                  : {
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-2)',
                    }
              }
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span>{ev.title}</span>
              {ev.location && <span className="opacity-65">· {ev.location}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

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
}: EventsViewProps) {
  const confirm = useConfirm();
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  // Create/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [url, setUrl] = useState('');
  const [role, setRole] = useState<EventRole>('');
  const [albumId, setAlbumId] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [removeCoverFlag, setRemoveCoverFlag] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) setModalOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, saving]);

  useEffect(() => {
    if (modalOpen) return;
    function onKey(e: KeyboardEvent) {
      if (isEditableTarget(e.target) || hasOpenModalDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM') {
        e.preventDefault();
        setViewMode((v) => (v === 'list' ? 'map' : 'list'));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl && coverPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(coverPreviewUrl);
      }
    };
  }, [coverPreviewUrl]);

  const matchesSearch = useCallback(
    (ev: EventItem) => {
      const q = searchQuery.trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
      if (!q) return true;
      const hay = [ev.title, ev.location, ev.statusNote, ev.albumName || '', ev.startDate]
        .join(' ')
        .toLocaleLowerCase('ru-RU')
        .replace(/ё/g, 'е');
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    },
    [searchQuery]
  );

  const upcomingAll = useMemo(
    () => events.filter((e) => !isEventPastLocal(e)).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [events]
  );

  const pastAll = useMemo(
    () => events.filter((e) => isEventPastLocal(e)).sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [events]
  );

  const upcoming = useMemo(() => upcomingAll.filter(matchesSearch), [upcomingAll, matchesSearch]);
  const past = useMemo(() => pastAll.filter(matchesSearch), [pastAll, matchesSearch]);

  const uniqueCitiesCount = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) {
      const clean = e.location.trim().toLocaleLowerCase('ru-RU');
      if (clean) set.add(clean);
    }
    return set.size;
  }, [events]);

  const totalEventPhotos = useMemo(
    () => events.reduce((acc, e) => acc + (e.photoCount || 0) + (e.albumPhotoCount || 0), 0),
    [events]
  );

  const mappedEventsCount = useMemo(
    () => events.filter((e) => typeof e.lat === 'number' && typeof e.lng === 'number').length,
    [events]
  );

  const pastYears = useMemo(() => {
    const set = new Set<string>();
    for (const e of pastAll) {
      const y = e.startDate.slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [pastAll]);

  const filteredPast = useMemo(() => {
    if (!selectedYear) return past;
    return past.filter((e) => e.startDate.startsWith(selectedYear));
  }, [past, selectedYear]);

  const pastByYear = useMemo(() => {
    const map = new Map<string, EventItem[]>();
    for (const ev of filteredPast) {
      const y = /^\d{4}/.test(ev.startDate) ? ev.startDate.slice(0, 4) : 'Архив';
      const arr = map.get(y) || [];
      arr.push(ev);
      map.set(y, arr);
    }
    return Array.from(map.entries());
  }, [filteredPast]);

  const heroAmbient = useMemo(() => {
    const first = upcomingAll[0] || pastAll[0];
    return first?.coverUrl || first?.previewUrls[0] || null;
  }, [upcomingAll, pastAll]);

  function resetCoverPreview(nextUrl: string | null) {
    if (coverPreviewUrl && coverPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(coverPreviewUrl);
    }
    setCoverPreviewUrl(nextUrl);
  }

  function openCreate() {
    setEditing(null);
    setTitle('');
    setLocation('');
    const now = new Date();
    const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setStartDate(ymd);
    setEndDate('');
    setStatusNote('');
    setUrl('');
    setRole('');
    setAlbumId('');
    setLat(null);
    setLng(null);
    setGeoError('');
    setCoverFile(null);
    setRemoveCoverFlag(false);
    resetCoverPreview(null);
    setModalOpen(true);
  }

  function openEdit(ev: EventItem) {
    setEditing(ev);
    setTitle(ev.title);
    setLocation(ev.location);
    setStartDate(ev.startDate);
    setEndDate(ev.endDate || '');
    setStatusNote(ev.statusNote);
    setUrl(ev.url);
    setRole(ev.role || '');
    setAlbumId(ev.albumId || '');
    setLat(ev.lat);
    setLng(ev.lng);
    setGeoError('');
    setCoverFile(null);
    setRemoveCoverFlag(false);
    resetCoverPreview(ev.coverUrl);
    setModalOpen(true);
  }

  async function handleGeocodeLocation() {
    const q = location.trim();
    if (!q || geocoding) return;
    setGeocoding(true);
    setGeoError('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Сервис геокодинга недоступен');
      const items = (await res.json()) as Array<{ lat: string; lon: string }>;
      if (!items || items.length === 0) {
        setGeoError('Город не найден — попробуй уточнить название');
        return;
      }
      const parsedLat = Number(items[0].lat);
      const parsedLng = Number(items[0].lon);
      if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
        setLat(Number(parsedLat.toFixed(5)));
        setLng(Number(parsedLng.toFixed(5)));
      }
    } catch {
      setGeoError('Не удалось определить координаты');
    } finally {
      setGeocoding(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startDate.trim() || saving) return;
    setSaving(true);
    try {
      const payload: EventSavePayload = {
        title: title.trim(),
        location: location.trim(),
        startDate: startDate.trim(),
        endDate: endDate.trim() || null,
        statusNote: statusNote.trim(),
        url: url.trim(),
        role,
        albumId: albumId || null,
        lat,
        lng,
      };
      if (editing) {
        await onUpdateEvent(editing.id, payload, {
          upload: coverFile,
          remove: removeCoverFlag && !coverFile,
        });
      } else {
        await onCreateEvent(payload, coverFile);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  function renderRoleBadge(r: EventRole, inverted = false) {
    const meta = getRoleMeta(r);
    if (!meta) return null;
    const Icon = meta.icon;
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border backdrop-blur-md"
        style={
          inverted
            ? {
                backgroundColor: 'rgba(0,0,0,0.52)',
                borderColor: 'rgba(255,255,255,0.2)',
                color: '#ffffff',
              }
            : {
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
              }
        }
      >
        <Icon className="w-3 h-3 shrink-0" />
        <span>{meta.label}</span>
      </span>
    );
  }

  function renderOwnerActions(ev: EventItem, inverted = false) {
    if (!isOwner) return null;
    const btnStyle = inverted
      ? {
          backgroundColor: 'rgba(0,0,0,0.58)',
          borderColor: 'rgba(255,255,255,0.2)',
          color: '#ffffff',
        }
      : {
          backgroundColor: 'var(--surface-2)',
          borderColor: 'var(--border)',
          color: 'var(--text-secondary)',
        };
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openEdit(ev);
          }}
          title="Редактировать ивент"
          aria-label="Редактировать"
          className="w-7 h-7 rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors hover:border-[var(--accent-border)]"
          style={btnStyle}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void (async () => {
              const ok = await confirm({
                title: `Удалить ивент «${ev.title}»?`,
                confirmLabel: 'Удалить',
                danger: true,
              });
              if (ok) await onDeleteEvent(ev);
            })();
          }}
          title="Удалить ивент"
          aria-label="Удалить"
          className="w-7 h-7 rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors hover:bg-rose-600 hover:text-white"
          style={
            inverted
              ? {
                  backgroundColor: 'rgba(220,53,69,0.45)',
                  borderColor: 'rgba(244,92,108,0.45)',
                  color: '#ffe4e6',
                }
              : {
                  backgroundColor: 'var(--private-bg)',
                  borderColor: 'var(--private-border)',
                  color: 'var(--private-text)',
                }
          }
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Featured Next Upcoming Event Poster
  function renderHeroUpcoming(ev: EventItem) {
    const countdown = getCountdownLabel(ev);
    const extUrl = normalizeExternalUrl(ev.url);
    const hasCover = Boolean(ev.coverUrl);
    const badge = getDateBadgeParts(ev);

    return (
      <article
        className="group relative rounded-[24px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--accent-border)',
        }}
      >
        {hasCover ? (
          <>
            <img
              src={ev.coverUrl!}
              alt={ev.title}
              className="absolute inset-0 w-full h-full object-cover block transition-transform duration-700 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/88 via-black/68 to-black/35" />
          </>
        ) : (
          <div
            className="pointer-events-none absolute -top-20 -right-20 w-96 h-96 rounded-full opacity-20 blur-3xl"
            style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 70%)' }}
          />
        )}

        <div className="relative z-10 p-5 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 md:gap-5 min-w-0">
            {/* Ticket-style Date Calendar Block */}
            {badge && (
              <div
                className="w-16 sm:w-20 rounded-2xl border px-2 py-2.5 flex flex-col items-center justify-center text-center shrink-0 backdrop-blur-md"
                style={
                  hasCover
                    ? {
                        backgroundColor: 'rgba(0,0,0,0.52)',
                        borderColor: 'rgba(255,255,255,0.2)',
                        color: '#ffffff',
                      }
                    : {
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text)',
                      }
                }
              >
                <span
                  className="text-[10px] font-bold tracking-wider"
                  style={{ color: hasCover ? '#93c5fd' : 'var(--accent)' }}
                >
                  {badge.month}
                </span>
                <span className="text-xl sm:text-2xl font-bold font-mono leading-tight mt-0.5">{badge.day}</span>
                <span className="text-[10px] font-mono opacity-65">{badge.year}</span>
              </div>
            )}

            <div className="space-y-2.5 min-w-0 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: hasCover ? 'rgba(255,255,255,0.75)' : 'var(--accent)' }}
                >
                  Ближайший ивент
                </span>

                {countdown && (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {countdown.live && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                    <span>{countdown.text}</span>
                  </span>
                )}

                {renderRoleBadge(ev.role, hasCover)}

                {ev.statusNote && (
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] border backdrop-blur-md"
                    style={
                      hasCover
                        ? {
                            backgroundColor: 'rgba(255,255,255,0.12)',
                            borderColor: 'rgba(255,255,255,0.2)',
                            color: '#f3f4f6',
                          }
                        : {
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {ev.statusNote}
                  </span>
                )}
              </div>

              <h2
                className="text-xl sm:text-2xl md:text-[28px] font-bold tracking-tight leading-tight"
                style={{ color: hasCover ? '#ffffff' : 'var(--text)' }}
              >
                {ev.title}
              </h2>

              <div
                className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs md:text-[13px]"
                style={{ color: hasCover ? 'rgba(255,255,255,0.84)' : 'var(--text-2)' }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 opacity-80" />
                  <span>{formatDateRange(ev)}</span>
                </span>
                {ev.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 opacity-80" />
                    <span>{ev.location}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {extUrl && (
              <a
                href={extUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-semibold transition-colors backdrop-blur-md"
                style={
                  hasCover
                    ? {
                        backgroundColor: 'rgba(255,255,255,0.16)',
                        borderColor: 'rgba(255,255,255,0.28)',
                        color: '#ffffff',
                      }
                    : {
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }
                }
              >
                <span>Подробнее</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}

            {ev.photoCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenEventPhotos(ev.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-medium cursor-pointer backdrop-blur-md"
                style={
                  hasCover
                    ? {
                        backgroundColor: 'rgba(255,255,255,0.16)',
                        borderColor: 'rgba(255,255,255,0.28)',
                        color: '#ffffff',
                      }
                    : {
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }
                }
              >
                <Images className="w-3.5 h-3.5" />
                <span>{ev.photoCount} фото</span>
              </button>
            )}

            {renderOwnerActions(ev, hasCover)}
          </div>
        </div>
      </article>
    );
  }

  // Secondary Upcoming Event Card
  function renderUpcomingCard(ev: EventItem) {
    const countdown = getCountdownLabel(ev);
    const extUrl = normalizeExternalUrl(ev.url);
    const badge = getDateBadgeParts(ev);

    return (
      <article
        key={ev.id}
        className="group rounded-[20px] border overflow-hidden flex flex-col justify-between transition-all hover:border-[var(--accent-border)]"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {ev.coverUrl && (
          <div className="relative h-36 overflow-hidden">
            <img
              src={ev.coverUrl}
              alt={ev.title}
              className="w-full h-full object-cover block transition-transform duration-500 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              {renderOwnerActions(ev, true)}
            </div>
            {countdown && (
              <span
                className="absolute bottom-2.5 left-3 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {countdown.text}
              </span>
            )}
          </div>
        )}

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            {badge && (
              <div
                className="w-12 rounded-xl border px-1.5 py-2 flex flex-col items-center justify-center text-center shrink-0"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              >
                <span className="text-[9px] font-bold tracking-wider" style={{ color: 'var(--accent)' }}>
                  {badge.month}
                </span>
                <span className="text-sm font-bold font-mono leading-tight mt-0.5">{badge.day}</span>
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {!ev.coverUrl && countdown && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {countdown.text}
                    </span>
                  )}
                  {renderRoleBadge(ev.role)}
                  {ev.statusNote && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[11px] border"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {ev.statusNote}
                    </span>
                  )}
                </div>
                {!ev.coverUrl && renderOwnerActions(ev)}
              </div>

              <h3 className="text-[15px] font-semibold tracking-tight leading-snug" style={{ color: 'var(--text)' }}>
                {ev.title}
              </h3>

              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                <span>{formatDateRange(ev)}</span>
                {ev.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span>{ev.location}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {extUrl && (
            <div className="pt-2.5 border-t flex items-center justify-end" style={{ borderColor: 'var(--border)' }}>
              <a
                href={extUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                <span>Сайт / инфо</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      </article>
    );
  }

  // Modern Poster Grid Card for Past Events (with live cover / photo collage!)
  function renderPastPosterCard(ev: EventItem) {
    const extUrl = normalizeExternalUrl(ev.url);
    const badge = getDateBadgeParts(ev);
    const hasCover = Boolean(ev.coverUrl);
    const previews = ev.previewUrls || [];
    const hasHeroMedia = hasCover || previews.length > 0;
    const extraPhotosCount = Math.max(0, (ev.photoCount || 0) + (ev.albumPhotoCount || 0));

    function handleMediaClick() {
      if (ev.albumId) onOpenAlbum(ev.albumId);
      else if (ev.photoCount > 0) onOpenEventPhotos(ev.id);
    }

    return (
      <article
        key={ev.id}
        className="group rounded-[22px] border overflow-hidden flex flex-col justify-between transition-all duration-200 hover:border-[var(--accent-border)]"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {/* Top Visual Header (Cover OR Live Photo Collage from Event) */}
        {hasHeroMedia && (
          <div
            role={ev.albumId || ev.photoCount > 0 ? 'button' : undefined}
            tabIndex={ev.albumId || ev.photoCount > 0 ? 0 : undefined}
            onClick={handleMediaClick}
            onKeyDown={(e) => {
              if ((ev.albumId || ev.photoCount > 0) && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                handleMediaClick();
              }
            }}
            className={`relative h-48 overflow-hidden ${ev.albumId || ev.photoCount > 0 ? 'cursor-pointer' : ''}`}
            style={{ backgroundColor: 'var(--surface-2)' }}
          >
            {hasCover ? (
              <img
                src={ev.coverUrl!}
                alt={ev.title}
                loading="lazy"
                className="w-full h-full object-cover block transition-transform duration-500 group-hover:scale-[1.04]"
              />
            ) : previews.length === 1 ? (
              <img
                src={previews[0]}
                alt={ev.title}
                loading="lazy"
                className="w-full h-full object-cover block transition-transform duration-500 group-hover:scale-[1.04]"
              />
            ) : previews.length === 2 ? (
              <div className="grid grid-cols-2 gap-1 w-full h-full">
                {previews.slice(0, 2).map((src, i) => (
                  <img
                    key={`${ev.id}-c-${i}`}
                    src={src}
                    alt=""
                    loading="lazy"
                    className="w-full h-full object-cover block transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 grid-rows-2 gap-1 w-full h-full">
                <img
                  src={previews[0]}
                  alt=""
                  loading="lazy"
                  className="col-span-2 row-span-2 w-full h-full object-cover block transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <img
                  src={previews[1]}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover block"
                />
                <div className="relative w-full h-full overflow-hidden">
                  <img src={previews[2]} alt="" loading="lazy" className="w-full h-full object-cover block" />
                  {extraPhotosCount > 3 && (
                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-xs font-mono font-bold text-white">
                      +{extraPhotosCount - 3}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

            {/* Top-left date pill + role */}
            <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 max-w-[72%]">
              {badge && (
                <span className="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] font-mono font-semibold text-white">
                  {badge.day} {badge.month}
                </span>
              )}
              {renderRoleBadge(ev.role, true)}
            </div>

            {/* Top-right owner + external link */}
            <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
              {extUrl && (
                <a
                  href={extUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title="Открыть ссылку"
                  aria-label="Ссылка на ивент"
                  className="w-7 h-7 rounded-full bg-black/58 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:border-white/45 transition-colors"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
              {renderOwnerActions(ev, true)}
            </div>

            {/* Bottom title overlay on media */}
            <div className="pointer-events-none absolute inset-x-3.5 bottom-3 z-10">
              <h3 className="text-base font-bold tracking-tight text-white truncate drop-shadow">{ev.title}</h3>
              <div className="flex items-center gap-2.5 text-[11px] text-white/80 mt-0.5 truncate drop-shadow">
                {ev.location && (
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{ev.location}</span>
                  </span>
                )}
                <span className="shrink-0 opacity-85">{formatDateRange(ev)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Card Body */}
        <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
          {!hasHeroMedia ? (
            <div className="flex items-start gap-3">
              {badge && (
                <div
                  className="w-12 rounded-xl border px-1.5 py-2 flex flex-col items-center justify-center text-center shrink-0"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  <span className="text-[9px] font-bold tracking-wider" style={{ color: 'var(--accent)' }}>
                    {badge.month}
                  </span>
                  <span className="text-sm font-bold font-mono leading-tight mt-0.5">{badge.day}</span>
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {renderRoleBadge(ev.role)}
                    {ev.statusNote && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] border"
                        style={{
                          backgroundColor: 'var(--surface-2)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {ev.statusNote}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {extUrl && (
                      <a
                        href={extUrl}
                        target="_blank"
                        rel="noreferrer"
                        title="Открыть ссылку"
                        aria-label="Ссылка на ивент"
                        className="w-7 h-7 rounded-full border flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--surface-2)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {renderOwnerActions(ev)}
                  </div>
                </div>
                <h3 className="text-base font-bold tracking-tight leading-snug" style={{ color: 'var(--text)' }}>
                  {ev.title}
                </h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                  <span>{formatDateRange(ev)}</span>
                  {ev.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>{ev.location}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ev.statusNote && (
                <p className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--text-2)' }}>
                  {ev.statusNote}
                </p>
              )}

              {/* When event has BOTH custom cover AND gallery previews, show a mini 4-thumb strip */}
              {hasCover && previews.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5">
                  {previews.slice(0, 4).map((src, idx) => (
                    <button
                      key={`${ev.id}-strip-${idx}`}
                      type="button"
                      onClick={handleMediaClick}
                      className="relative aspect-[4/3] rounded-lg overflow-hidden border cursor-pointer"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <img src={src} alt="" loading="lazy" className="w-full h-full object-cover block" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Action Footer */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {ev.albumId && ev.albumName && (
              <button
                type="button"
                onClick={() => onOpenAlbum(ev.albumId!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span className="truncate max-w-[140px]">{ev.albumName}</span>
                <span className="font-mono text-[10px] opacity-85">{ev.albumPhotoCount}</span>
              </button>
            )}

            {ev.photoCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenEventPhotos(ev.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:border-[var(--accent-border)]"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                <Images className="w-3.5 h-3.5" />
                <span>Фото со мной</span>
                <span className="font-mono text-[10px] opacity-75">{ev.photoCount}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSubmitEventPhotos(ev.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs cursor-pointer transition-colors hover:border-[var(--accent-border)] ml-auto"
              style={{
                backgroundColor: 'transparent',
                borderColor: 'var(--border)',
                color: 'var(--text-2)',
              }}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{isOwner ? 'Добавить' : 'Прислать фото'}</span>
            </button>
          </div>
        </div>
      </article>
    );
  }

  const showUpcomingSection = filterTab === 'all' || filterTab === 'upcoming';
  const showPastSection = filterTab === 'all' || filterTab === 'past';

  return (
    <div className="w-full px-4 md:px-8 py-5 pb-20 md:pb-16 space-y-6 animate-fade-in">
      {/* 1. Atmospheric Header Card (unified with Photos With Me & About) */}
      <section
        className="relative rounded-[24px] border overflow-hidden p-5 md:p-7"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {heroAmbient && (
          <>
            <img
              src={heroAmbient}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-[0.13]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(105deg, var(--surface) 20%, transparent 65%, var(--surface) 100%)',
              }}
            />
          </>
        )}

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              Ивенты и встречи
            </h1>
            <p className="text-xs sm:text-[13px] leading-relaxed max-w-xl" style={{ color: 'var(--text-2)' }}>
              Ближайшие планы и архив прошедших фестивалей, сходок и прогулок с привязанными альбомами и фото.
            </p>

            {/* Live Stats Chips */}
            <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
              >
                <Calendar className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                  {events.length}
                </span>
                <span style={{ color: 'var(--muted)' }}>
                  {pluralRu(events.length, 'ивент', 'ивента', 'ивентов')}
                </span>
              </span>

              {upcomingAll.length > 0 && (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                  style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                >
                  <Sparkles className="w-3 h-3" />
                  <span className="font-mono font-semibold">{upcomingAll.length}</span>
                  <span>в планах</span>
                </span>
              )}

              {uniqueCitiesCount > 0 && (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
                >
                  <MapPin className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                    {uniqueCitiesCount}
                  </span>
                  <span style={{ color: 'var(--muted)' }}>
                    {pluralRu(uniqueCitiesCount, 'город', 'города', 'городов')}
                  </span>
                </span>
              )}

              {totalEventPhotos > 0 && (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
                >
                  <Images className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                    {totalEventPhotos}
                  </span>
                  <span style={{ color: 'var(--muted)' }}>фото</span>
                </span>
              )}
            </div>
          </div>

          {/* Right Controls: View Mode + Owner Add */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(mappedEventsCount > 0 || isOwner) && events.length > 0 && (
              <div
                className="inline-flex p-1 rounded-full border text-xs"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                role="group"
                aria-label="Режим отображения"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full cursor-pointer transition-colors"
                  style={
                    viewMode === 'list'
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                      : { color: 'var(--text-2)' }
                  }
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Карточки</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full cursor-pointer transition-colors"
                  style={
                    viewMode === 'map'
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                      : { color: 'var(--text-2)' }
                  }
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>На карте</span>
                  {mappedEventsCount > 0 && (
                    <span className="text-[10px] font-mono opacity-80">{mappedEventsCount}</span>
                  )}
                </button>
              </div>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить ивент</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Search + Filter Bar (List view) */}
      {viewMode === 'list' && events.length > 0 && (
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {events.length >= 3 && (
            <div
              className="flex-1 flex items-center gap-2 h-10 px-4 rounded-full border transition-colors"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: searchQuery ? 'var(--accent-border)' : 'var(--border)',
              }}
            >
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по названию, городу или заметке..."
                className="w-full bg-transparent text-xs focus:outline-none"
                style={{ color: 'var(--text)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Очистить поиск"
                  className="cursor-pointer"
                  style={{ color: 'var(--muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="inline-flex p-1 rounded-full border text-xs"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              role="group"
              aria-label="Фильтр ивентов"
            >
              {(
                [
                  { id: 'all', label: 'Все', count: events.length },
                  { id: 'upcoming', label: 'Скоро', count: upcomingAll.length },
                  { id: 'past', label: 'Архив', count: pastAll.length },
                ] as const
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                        : { color: 'var(--text-2)' }
                    }
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && <span className="text-[10px] font-mono opacity-75">{tab.count}</span>}
                  </button>
                );
              })}
            </div>

            {showPastSection && pastYears.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedYear('')}
                  className="px-3 py-1.5 rounded-full text-xs border cursor-pointer transition-colors whitespace-nowrap"
                  style={
                    selectedYear === ''
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent)',
                        }
                      : {
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-2)',
                        }
                  }
                >
                  Все годы
                </button>
                {pastYears.map((y) => {
                  const active = selectedYear === y;
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() => setSelectedYear(active ? '' : y)}
                      className="px-3 py-1.5 rounded-full text-xs font-mono border cursor-pointer transition-colors whitespace-nowrap"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-border)',
                              color: 'var(--accent)',
                            }
                          : {
                              backgroundColor: 'var(--surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-2)',
                            }
                      }
                    >
                      {y}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Main Content */}
      {loading ? (
        <div className="space-y-4">
          <div
            className="h-40 rounded-[24px] border animate-pulse"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-64 rounded-[22px] border animate-pulse"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              />
            ))}
          </div>
        </div>
      ) : events.length === 0 ? (
        <div
          className="rounded-[24px] border py-16 px-6 flex flex-col items-center text-center gap-3.5"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
        >
          <span
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Calendar className="w-5 h-5" />
          </span>
          <div className="space-y-1">
            <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Ивентов пока нет
            </div>
            <p className="text-xs max-w-md" style={{ color: 'var(--muted)' }}>
              {isOwner
                ? 'Добавь ближайшие планы или прошедшие фестивали — к каждому можно привязать альбом и точку на карте.'
                : 'Скоро здесь появятся прошедшие и запланированные мероприятия.'}
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-1 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить первый ивент</span>
            </button>
          )}
        </div>
      ) : viewMode === 'map' ? (
        <EventsMapPanel
          events={events}
          theme={theme}
          isOwner={isOwner}
          onOpenEventPhotos={onOpenEventPhotos}
          onOpenAlbum={onOpenAlbum}
          onSubmitEventPhotos={onSubmitEventPhotos}
        />
      ) : (
        <div className="space-y-8">
          {/* Upcoming Section: Featured Poster + Responsive Cards */}
          {showUpcomingSection && upcoming.length > 0 && (
            <section className="space-y-4">
              {renderHeroUpcoming(upcoming[0])}

              {upcoming.length > 1 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {upcoming.slice(1).map(renderUpcomingCard)}
                </div>
              )}
            </section>
          )}

          {filterTab === 'upcoming' && upcoming.length === 0 && (
            <div
              className="rounded-[24px] border border-dashed py-14 px-6 flex flex-col items-center text-center gap-2"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
            >
              <Calendar className="w-5 h-5" style={{ color: 'var(--muted)' }} />
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                {searchQuery ? 'Ничего не нашлось среди ближайших ивентов' : 'Запланированных ивентов пока нет'}
              </div>
            </div>
          )}

          {/* Past Events: Clean Responsive Poster Grid Grouped by Year */}
          {showPastSection && filteredPast.length > 0 && (
            <section className="space-y-7">
              {pastByYear.map(([year, list]) => (
                <div key={year} className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <span
                      className="text-base font-bold font-mono tracking-tight"
                      style={{ color: 'var(--text)' }}
                    >
                      {year}
                    </span>
                    <div className="h-px flex-1" style={{ backgroundColor: 'var(--border)' }} />
                    <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                      {list.length} {pluralRu(list.length, 'ивент', 'ивента', 'ивентов')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {list.map(renderPastPosterCard)}
                  </div>
                </div>
              ))}
            </section>
          )}

          {((filterTab === 'past' && filteredPast.length === 0) ||
            (filterTab === 'all' && upcoming.length === 0 && filteredPast.length === 0)) && (
            <div
              className="rounded-[24px] border border-dashed py-14 px-6 flex flex-col items-center text-center gap-2.5"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
            >
              <Calendar className="w-5 h-5" style={{ color: 'var(--muted)' }} />
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                {searchQuery || selectedYear ? 'По этому фильтру ничего не нашлось' : 'Прошедших ивентов пока нет'}
              </div>
              {(searchQuery || selectedYear) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedYear('');
                  }}
                  className="px-3.5 py-1.5 rounded-full border text-xs cursor-pointer"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  Сбросить фильтры
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Event Modal (bottom-sheet on mobile) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Редактировать ивент' : 'Новый ивент'}
          onClick={() => !saving && setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto pb-safe"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {editing ? 'Редактировать ивент' : 'Новый ивент'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                aria-label="Закрыть"
                className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Cover Upload */}
              <div className="space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Обложка (необязательно)
                </span>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) {
                      setCoverFile(f);
                      setRemoveCoverFlag(false);
                      resetCoverPreview(URL.createObjectURL(f));
                    }
                  }}
                />
                {coverPreviewUrl ? (
                  <div
                    className="relative h-28 rounded-xl overflow-hidden border"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <img src={coverPreviewUrl} alt="" className="w-full h-full object-cover block" />
                    <div className="absolute top-2 right-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => coverInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Заменить
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCoverFile(null);
                          setRemoveCoverFlag(true);
                          resetCoverPreview(null);
                        }}
                        aria-label="Убрать обложку"
                        className="w-7 h-7 rounded-full bg-black/70 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="w-full py-3 px-4 rounded-xl border border-dashed inline-flex items-center justify-center gap-2 text-xs cursor-pointer transition-colors hover:border-[var(--accent-border)]"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--muted)',
                    }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Загрузить постер или обложку</span>
                  </button>
                )}
              </div>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Название</span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Название ивента или сходки"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              {/* Location + Geocode button */}
              <div className="space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Город / место</span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      setGeoError('');
                    }}
                    placeholder="Москва"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                  <button
                    type="button"
                    disabled={!location.trim() || geocoding}
                    onClick={() => void handleGeocodeLocation()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer disabled:opacity-45 shrink-0"
                    style={{
                      backgroundColor: lat !== null ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: lat !== null ? 'var(--accent-border)' : 'var(--border)',
                      color: lat !== null ? 'var(--accent)' : 'var(--text-2)',
                    }}
                  >
                    {geocoding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                    <span>На карту</span>
                  </button>
                </div>
                {lat !== null && lng !== null && (
                  <div className="flex items-center justify-between text-[11px] pt-0.5" style={{ color: 'var(--muted)' }}>
                    <span className="font-mono">
                      Координаты: {lat.toFixed(4)}, {lng.toFixed(4)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLat(null);
                        setLng(null);
                      }}
                      className="underline cursor-pointer"
                    >
                      Убрать с карты
                    </button>
                  </div>
                )}
                {geoError && (
                  <div className="text-[11px]" style={{ color: 'var(--private-text)' }}>
                    {geoError}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Дата начала</span>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Дата окончания</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
              </div>

              {/* Role selector pills */}
              <div className="space-y-1.5">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Формат участия</span>
                <div className="flex flex-wrap gap-1.5">
                  {ROLE_OPTIONS.map((opt) => {
                    const active = role === opt.value;
                    return (
                      <button
                        key={opt.value || 'none'}
                        type="button"
                        onClick={() => setRole(opt.value)}
                        className="px-3 py-1.5 rounded-full border text-xs cursor-pointer transition-colors"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                borderColor: 'var(--accent-border)',
                                color: 'var(--accent)',
                                fontWeight: 500,
                              }
                            : {
                                backgroundColor: 'var(--surface-2)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-2)',
                              }
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Заметка / статус</span>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Билет куплен / буду в субботу"
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Альбом в галерее</span>
                  <select
                    value={albumId}
                    onChange={(e) => setAlbumId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    <option value="">Не привязан</option>
                    {albums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.photoCount})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ссылка на ивент</span>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://... или @channel"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim() || !startDate.trim()}
                className="px-4 py-2 rounded-full text-xs font-medium cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {saving ? 'Сохраняю...' : editing ? 'Сохранить' : 'Добавить'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
