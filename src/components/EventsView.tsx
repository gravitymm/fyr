import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowUpRight,
  Calendar,
  Camera,
  FolderOpen,
  ImagePlus,
  Images,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  PawPrint,
  Pencil,
  Plus,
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

function formatDateRange(ev: EventItem): string {
  const start = parseYmdLocal(ev.startDate);
  if (!start) return ev.startDate;
  const end = ev.endDate && ev.endDate !== ev.startDate ? parseYmdLocal(ev.endDate) : null;

  if (!end) {
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(start);
  }

  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    const monthYear = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(end);
    return `${start.getDate()}–${end.getDate()} ${monthYear}`;
  }

  const fmt = (d: Date) =>
    new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  return `${fmt(start)} — ${fmt(end)}`;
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

  const mappedEvents = useMemo(
    () => events.filter((e) => typeof e.lat === 'number' && typeof e.lng === 'number'),
    [events]
  );

  const [selectedId, setSelectedId] = useState<string | null>(mappedEvents[0]?.id ?? null);
  const selectedEvent = useMemo(
    () => mappedEvents.find((e) => e.id === selectedId) || mappedEvents[0] || null,
    [mappedEvents, selectedId]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [56.5, 38.5],
      zoom: 4,
      zoomControl: true,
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

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (mappedEvents.length === 0) return;

    const bounds = L.latLngBounds([]);

    for (const ev of mappedEvents) {
      if (ev.lat === null || ev.lng === null) continue;
      const isSelected = selectedEvent?.id === ev.id;
      const thumb = ev.coverUrl || ev.previewUrls[0] || null;
      const size = isSelected ? 46 : 38;
      const border = isSelected ? '#ffffff' : ev.isPast ? 'rgba(255,255,255,0.65)' : '#5e8eff';

      const icon = L.divIcon({
        className: 'fyr-event-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: thumb
          ? `<div style="width:${size}px;height:${size}px;border-radius:14px;overflow:hidden;border:2px solid ${border};box-shadow:0 2px 8px rgba(0,0,0,0.36);background:#14161b;transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};transition:transform 150ms ease;"><img src="${thumb}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : `<div style="width:${size}px;height:${size}px;border-radius:14px;display:flex;align-items:center;justify-content:center;border:2px solid ${border};box-shadow:0 2px 8px rgba(0,0,0,0.36);background:${ev.isPast ? '#1b1e25' : '#3868e8'};color:#ffffff;font-weight:700;font-size:13px;font-family:Inter,sans-serif;transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};transition:transform 150ms ease;">${(ev.title || '?').slice(0, 1).toUpperCase()}</div>`,
      });

      const marker = L.marker([ev.lat, ev.lng], {
        icon,
        zIndexOffset: isSelected ? 500 : ev.isPast ? 100 : 250,
      });
      marker.on('click', () => setSelectedId(ev.id));
      marker.addTo(layer);
      bounds.extend([ev.lat, ev.lng]);
    }

    if (bounds.isValid()) {
      if (mappedEvents.length === 1) {
        map.setView([mappedEvents[0].lat!, mappedEvents[0].lng!], 11, { animate: false });
      } else {
        map.fitBounds(bounds.pad(0.22), { maxZoom: 12, animate: false });
      }
    }
  }, [mappedEvents, selectedEvent?.id]);

  if (mappedEvents.length === 0) {
    return (
      <div
        className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center text-center gap-2.5"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        <MapIcon className="w-6 h-6" style={{ color: 'var(--muted)' }} />
        <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
          На карте пока нет отмеченных ивентов
        </div>
        <p className="text-xs max-w-md" style={{ color: 'var(--muted)' }}>
          {isOwner
            ? 'Открой редактирование любого ивента и нажми «Найти на карте» рядом с городом, чтобы он появился здесь.'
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
        className="fyr-dark-map relative w-full h-[440px] md:h-[520px] rounded-[22px] overflow-hidden border"
        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
      >
        <div ref={containerRef} className="w-full h-full z-0" />

        {selectedEvent && (
          <div
            className="absolute left-3 right-3 sm:right-auto sm:w-[360px] bottom-3 z-[450] rounded-2xl border p-4 shadow-2xl space-y-3 backdrop-blur-md"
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
                <div className="text-[11px] flex flex-wrap items-center gap-x-2.5 gap-y-0.5" style={{ color: 'var(--muted)' }}>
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

      {/* Quick city/event pills below map */}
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
                  mapRef.current?.flyTo([ev.lat, ev.lng], 11, { duration: 0.6 });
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

  const upcoming = useMemo(
    () => events.filter((e) => !isEventPastLocal(e)).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [events]
  );

  const past = useMemo(
    () => events.filter((e) => isEventPastLocal(e)).sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [events]
  );

  const uniqueCitiesCount = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) {
      const clean = e.location.trim().toLocaleLowerCase('ru-RU');
      if (clean) set.add(clean);
    }
    return set.size;
  }, [events]);

  const mappedEventsCount = useMemo(
    () => events.filter((e) => typeof e.lat === 'number' && typeof e.lng === 'number').length,
    [events]
  );

  const pastYears = useMemo(() => {
    const set = new Set<string>();
    for (const e of past) {
      const y = e.startDate.slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [past]);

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
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
        style={
          inverted
            ? {
                backgroundColor: 'rgba(255,255,255,0.14)',
                borderColor: 'rgba(255,255,255,0.22)',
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
          backgroundColor: 'rgba(0,0,0,0.45)',
          borderColor: 'rgba(255,255,255,0.18)',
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
          onClick={() => openEdit(ev)}
          title="Редактировать ивент"
          aria-label="Редактировать"
          className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors hover:border-[var(--accent-border)]"
          style={btnStyle}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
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
          className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors"
          style={
            inverted
              ? {
                  backgroundColor: 'rgba(220,53,69,0.35)',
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

  function renderHeroUpcoming(ev: EventItem) {
    const countdown = getCountdownLabel(ev);
    const extUrl = normalizeExternalUrl(ev.url);
    const hasCover = Boolean(ev.coverUrl);

    return (
      <article
        className="relative rounded-[22px] border overflow-hidden"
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
              className="absolute inset-0 w-full h-full object-cover block"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/65 to-black/35" />
          </>
        ) : (
          <div
            className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full opacity-25 blur-3xl"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        )}

        <div className="relative z-10 p-5 md:p-7 flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-3 min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: hasCover ? 'rgba(255,255,255,0.72)' : 'var(--accent)' }}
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
                  className="px-2.5 py-0.5 rounded-full text-[11px] border"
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
              className="text-xl md:text-2xl font-bold tracking-tight"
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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {extUrl && (
              <a
                href={extUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-medium transition-colors"
                style={
                  hasCover
                    ? {
                        backgroundColor: 'rgba(255,255,255,0.16)',
                        borderColor: 'rgba(255,255,255,0.24)',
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-medium cursor-pointer"
                style={
                  hasCover
                    ? {
                        backgroundColor: 'rgba(255,255,255,0.16)',
                        borderColor: 'rgba(255,255,255,0.24)',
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

  function renderUpcomingCard(ev: EventItem) {
    const countdown = getCountdownLabel(ev);
    const extUrl = normalizeExternalUrl(ev.url);

    return (
      <article
        key={ev.id}
        className="rounded-[20px] border overflow-hidden flex flex-col justify-between transition-colors"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {ev.coverUrl && (
          <div className="relative h-28 overflow-hidden">
            <img src={ev.coverUrl} alt={ev.title} className="w-full h-full object-cover block" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
          </div>
        )}

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {countdown && (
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
              {renderOwnerActions(ev)}
            </div>

            <h3 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
              {ev.title}
            </h3>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatDateRange(ev)}</span>
              </span>
              {ev.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{ev.location}</span>
                </span>
              )}
            </div>
          </div>

          {extUrl && (
            <div className="pt-2 border-t flex items-center justify-end" style={{ borderColor: 'var(--border)' }}>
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

  function renderPastTimelineCard(ev: EventItem) {
    const extUrl = normalizeExternalUrl(ev.url);
    const hasPhotos = ev.previewUrls.length > 0;

    return (
      <div key={ev.id} className="relative pl-6 sm:pl-8 pb-5 last:pb-0">
        {/* Timeline dot */}
        <span
          className="absolute -left-[5px] top-5 w-2.5 h-2.5 rounded-full border-2"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: ev.photoCount > 0 || ev.albumId ? 'var(--accent)' : 'var(--border-strong)',
          }}
        />

        <article
          className="rounded-[20px] border overflow-hidden transition-colors"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          {ev.coverUrl && (
            <div className="relative h-32 sm:h-40 overflow-hidden">
              <img src={ev.coverUrl} alt={ev.title} className="w-full h-full object-cover block" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            </div>
          )}

          <div className="p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] sm:text-base font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                    {ev.title}
                  </h3>
                  {renderRoleBadge(ev.role)}
                  {ev.statusNote && (
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] border"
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

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{formatDateRange(ev)}</span>
                  </span>
                  {ev.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{ev.location}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {extUrl && (
                  <a
                    href={extUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Открыть ссылку"
                    aria-label="Ссылка на ивент"
                    className="w-8 h-8 rounded-full border flex items-center justify-center transition-colors hover:border-[var(--accent-border)]"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                )}
                {renderOwnerActions(ev)}
              </div>
            </div>

            {/* Live photo preview strip pulled from Photos With Me + linked gallery album */}
            {hasPhotos && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {ev.previewUrls.slice(0, 5).map((src, idx) => (
                  <button
                    key={`${ev.id}-prev-${idx}`}
                    type="button"
                    onClick={() => {
                      if (ev.photoCount > 0) onOpenEventPhotos(ev.id);
                      else if (ev.albumId) onOpenAlbum(ev.albumId);
                    }}
                    className="group relative aspect-[4/3] rounded-xl overflow-hidden border cursor-pointer"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <img
                      src={src}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover block transition-transform duration-200 group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Action footer row */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {ev.albumId && ev.albumName && (
                <button
                  type="button"
                  onClick={() => onOpenAlbum(ev.albumId!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>
                    {ev.albumName} · {ev.albumPhotoCount}
                  </span>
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
                  <span>Фото со мной · {ev.photoCount}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onSubmitEventPhotos(ev.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs cursor-pointer transition-colors hover:border-[var(--accent-border)]"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--border)',
                  color: 'var(--text-2)',
                }}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{isOwner ? 'Добавить фото' : 'Прислать фото с ивента'}</span>
              </button>
            </div>
          </div>
        </article>
      </div>
    );
  }

  const summaryParts = [
    past.length > 0 ? `${past.length} ${pluralRu(past.length, 'посещён', 'посещено', 'посещено')}` : null,
    uniqueCitiesCount > 0
      ? `${uniqueCitiesCount} ${pluralRu(uniqueCitiesCount, 'город', 'города', 'городов')}`
      : null,
    upcoming.length > 0 ? `${upcoming.length} в планах` : null,
  ].filter(Boolean);

  const showUpcomingSection = filterTab === 'all' || filterTab === 'upcoming';
  const showPastSection = filterTab === 'all' || filterTab === 'past';

  return (
    <div className="w-full px-5 md:px-8 py-6 pb-20 md:pb-14 space-y-6 animate-fade-in">
      {/* 1. Header + Summary + Filters + List/Map Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              ивенты
            </h1>
            {events.length > 0 && (
              <span
                className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
                style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
              >
                {events.length}
              </span>
            )}
          </div>
          {summaryParts.length > 0 && (
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              {summaryParts.join(' · ')}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Filter Segmented Control */}
          {viewMode === 'list' && events.length > 0 && (
            <div
              className="inline-flex p-0.5 rounded-full border text-xs"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              role="group"
              aria-label="Фильтр ивентов"
            >
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'upcoming', label: `Скоро${upcoming.length ? ` (${upcoming.length})` : ''}` },
                  { id: 'past', label: `Архив${past.length ? ` (${past.length})` : ''}` },
                ] as const
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className="px-3 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                        : { color: 'var(--text-2)' }
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* List / Map Toggle */}
          {(mappedEventsCount > 0 || isOwner) && events.length > 0 && (
            <div
              className="inline-flex p-0.5 rounded-full border text-xs"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              role="group"
              aria-label="Режим отображения"
            >
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full cursor-pointer transition-colors"
                style={
                  viewMode === 'list'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                    : { color: 'var(--text-2)' }
                }
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Список</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full cursor-pointer transition-colors"
                style={
                  viewMode === 'map'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                    : { color: 'var(--text-2)' }
                }
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Карта</span>
              </button>
            </div>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Content */}
      {loading ? (
        <div className="space-y-4">
          <div
            className="h-36 rounded-[22px] border animate-pulse"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-[20px] border animate-pulse"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              />
            ))}
          </div>
        </div>
      ) : events.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center text-center gap-2.5"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
        >
          <Calendar className="w-6 h-6" style={{ color: 'var(--muted)' }} />
          <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            Ивентов пока нет
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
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
          {/* Upcoming Section: Hero + Grid */}
          {showUpcomingSection && upcoming.length > 0 && (
            <section className="space-y-3.5">
              {renderHeroUpcoming(upcoming[0])}

              {upcoming.length > 1 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {upcoming.slice(1).map(renderUpcomingCard)}
                </div>
              )}
            </section>
          )}

          {filterTab === 'upcoming' && upcoming.length === 0 && (
            <div
              className="rounded-2xl border border-dashed py-14 px-6 flex flex-col items-center text-center gap-2"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
            >
              <Calendar className="w-5 h-5" style={{ color: 'var(--muted)' }} />
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                Запланированных ивентов пока нет
              </div>
            </div>
          )}

          {/* Past Events: Visual Timeline Grouped by Year */}
          {showPastSection && past.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Где был
                  </h2>
                  <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                    {filteredPast.length}
                  </span>
                </div>

                {pastYears.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setSelectedYear('')}
                      className="px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors"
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
                          className="px-2.5 py-1 rounded-full text-xs font-mono border cursor-pointer transition-colors"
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

              <div className="space-y-7">
                {pastByYear.map(([year, list]) => (
                  <div key={year} className="space-y-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="text-sm font-bold font-mono tracking-tight"
                        style={{ color: 'var(--text)' }}
                      >
                        {year}
                      </span>
                      <div className="h-px flex-1" style={{ backgroundColor: 'var(--border)' }} />
                      <span className="text-[11px] font-mono" style={{ color: 'var(--muted)' }}>
                        {list.length}
                      </span>
                    </div>

                    <div className="ml-1.5 border-l" style={{ borderColor: 'var(--border-strong)' }}>
                      {list.map(renderPastTimelineCard)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {filterTab === 'past' && past.length === 0 && (
            <div
              className="rounded-2xl border border-dashed py-14 px-6 flex flex-col items-center text-center gap-2"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
            >
              <Calendar className="w-5 h-5" style={{ color: 'var(--muted)' }} />
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                Прошедших ивентов пока нет
              </div>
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
