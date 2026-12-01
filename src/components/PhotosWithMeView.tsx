import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  ImagePlus,
  Link2,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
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
  onUpdateOne: (
    id: string,
    patch: Partial<{
      photographer: string;
      photographerLink: string;
      eventId: string | null;
      caption: string;
      takenAt: string | null;
    }>
  ) => Promise<PhotoWithMe>;
  onDeleteOne: (id: string) => Promise<void>;
}

type SortMode = 'recent' | 'taken_desc' | 'oldest';

function normalizeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('@')) return `https://t.me/${s.slice(1)}`;
  if (/^t\.me\//i.test(s)) return `https://${s}`;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return null;
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

function extractYear(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})/);
  return m ? m[1] : '';
}

function toInputYmd(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function getColumnCount(width: number): number {
  if (width >= 1180) return 4;
  if (width >= 820) return 3;
  if (width >= 500) return 2;
  return 1;
}

function distributeMasonry(list: PhotoWithMe[], colCount: number): Array<Array<{ photo: PhotoWithMe; index: number }>> {
  const cols: Array<Array<{ photo: PhotoWithMe; index: number }>> = Array.from({ length: colCount }, () => []);
  const heights = new Array<number>(colCount).fill(0);

  list.forEach((photo, index) => {
    let target = 0;
    for (let c = 1; c < colCount; c += 1) {
      if (heights[c] < heights[target]) target = c;
    }
    const aspect = photo.width > 0 && photo.height > 0 ? Math.min(2.2, Math.max(0.5, photo.width / photo.height)) : 4 / 3;
    cols[target].push({ photo, index });
    heights[target] += 1 / aspect;
  });

  return cols;
}

export function PhotosWithMeView({
  photos,
  pendingPhotos,
  events,
  selectedEventId,
  onSelectEventId,
  loading,
  isOwner,
  onOpenSubmit,
  onCopySuccess,
  onApproveOne,
  onApproveBatch,
  onRejectBatch,
  onUpdateOne,
  onDeleteOne,
}: PhotosWithMeViewProps) {
  const confirm = useConfirm();
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);

  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 48) : 1200
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhotographer, setSelectedPhotographer] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [draggingOverUpload, setDraggingOverUpload] = useState(false);

  const [viewerList, setViewerList] = useState<PhotoWithMe[]>([]);
  const [viewerIdx, setViewerIdx] = useState<number>(-1);
  const [copiedLink, setCopiedLink] = useState(false);

  // Inline editor inside lightbox floating card
  const [editingInViewer, setEditingInViewer] = useState(false);
  const [editPhotographer, setEditPhotographer] = useState('');
  const [editLink, setEditLink] = useState('');
  const [editEventId, setEditEventId] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editDate, setEditDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useLayoutEffect(() => {
    const el = gridWrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setContainerWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, photos.length]);

  const currentViewerPhoto = viewerIdx >= 0 ? viewerList[viewerIdx] || null : null;

  // Auto-open shared ?photo=<id> query parameter if present
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current || photos.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetId = params.get('photo');
    if (targetId) {
      const idx = photos.findIndex((p) => p.id === targetId);
      if (idx >= 0) {
        deepLinkHandledRef.current = true;
        setViewerList(photos);
        setViewerIdx(idx);
      }
    }
  }, [photos]);

  // Keep viewer list synced when parent state updates
  useEffect(() => {
    if (viewerIdx < 0 || viewerList.length === 0) return;
    const byId = new Map<string, PhotoWithMe>();
    for (const p of photos) byId.set(p.id, p);
    for (const p of pendingPhotos) byId.set(p.id, p);
    setViewerList((prev) => prev.map((item) => byId.get(item.id) || item));
  }, [photos, pendingPhotos]);

  // Scroll active filmstrip thumbnail into view
  useEffect(() => {
    if (viewerIdx >= 0 && activeThumbRef.current) {
      activeThumbRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [viewerIdx]);

  useEffect(() => {
    if (!currentViewerPhoto) return;
    function onKey(e: KeyboardEvent) {
      if (editingInViewer) {
        if (e.key === 'Escape' && !savingEdit) setEditingInViewer(false);
        return;
      }
      if (e.key === 'Escape') {
        setViewerIdx(-1);
      } else if (e.key === 'ArrowLeft' && viewerIdx > 0) {
        setViewerIdx((i) => i - 1);
      } else if (e.key === 'ArrowRight' && viewerIdx < viewerList.length - 1) {
        setViewerIdx((i) => i + 1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentViewerPhoto, viewerIdx, viewerList.length, editingInViewer, savingEdit]);

  // Dynamic filter options
  const photographers = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of photos) {
      const clean = p.photographer.trim();
      if (!clean) continue;
      const key = clean.toLocaleLowerCase('ru-RU');
      if (!map.has(key)) map.set(key, clean);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'ru-RU'));
  }, [photos]);

  const years = useMemo(() => {
    const set = new Set<string>();
    for (const p of photos) {
      const y = extractYear(p.takenAt || p.createdAt);
      if (y) set.add(y);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [photos]);

  const eventsWithCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of photos) {
      if (p.eventId) counts.set(p.eventId, (counts.get(p.eventId) || 0) + 1);
    }
    return events
      .filter((e) => (counts.get(e.id) || 0) > 0)
      .map((e) => ({ event: e, count: counts.get(e.id) || 0 }));
  }, [events, photos]);

  const hasActiveFilters = Boolean(
    selectedEventId || selectedPhotographer || selectedYear || searchQuery.trim()
  );

  function resetAllFilters() {
    onSelectEventId('');
    setSelectedPhotographer('');
    setSelectedYear('');
    setSearchQuery('');
  }

  const filteredPhotos = useMemo(() => {
    let list = [...photos];
    if (selectedEventId) {
      list = list.filter((p) => p.eventId === selectedEventId);
    }
    if (selectedPhotographer) {
      const target = selectedPhotographer.toLocaleLowerCase('ru-RU');
      list = list.filter((p) => p.photographer.trim().toLocaleLowerCase('ru-RU') === target);
    }
    if (selectedYear) {
      list = list.filter((p) => extractYear(p.takenAt || p.createdAt) === selectedYear);
    }
    const norm = (s: string) => s.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
    const tokens = norm(searchQuery.trim()).split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      list = list.filter((p) => {
        const hay = norm(
          [
            p.photographer,
            p.photographerLink,
            p.eventTitle || '',
            p.caption,
            formatDate(p.takenAt || p.createdAt),
          ].join(' ')
        );
        return tokens.every((t) => hay.includes(t));
      });
    }

    if (sortMode === 'recent') {
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (sortMode === 'taken_desc') {
      list.sort((a, b) => (b.takenAt || b.createdAt).localeCompare(a.takenAt || a.createdAt));
    } else if (sortMode === 'oldest') {
      list.sort((a, b) => (a.takenAt || a.createdAt).localeCompare(b.takenAt || b.createdAt));
    }

    return list;
  }, [photos, selectedEventId, selectedPhotographer, selectedYear, searchQuery, sortMode]);

  const colCount = useMemo(() => getColumnCount(containerWidth), [containerWidth]);
  const masonryColumns = useMemo(
    () => distributeMasonry(filteredPhotos, colCount),
    [filteredPhotos, colCount]
  );

  const pendingBatches = useMemo(() => {
    const map = new Map<string, PhotoWithMe[]>();
    for (const p of pendingPhotos) {
      const key = p.batchId || p.id;
      const arr = map.get(key) || [];
      arr.push(p);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [pendingPhotos]);

  function startEditInViewer(photo: PhotoWithMe) {
    setEditPhotographer(photo.photographer || '');
    setEditLink(photo.photographerLink || '');
    setEditEventId(photo.eventId || '');
    setEditCaption(photo.caption || '');
    setEditDate(toInputYmd(photo.takenAt));
    setEditingInViewer(true);
  }

  function openViewer(list: PhotoWithMe[], idx: number, openEdit = false) {
    setViewerList(list);
    setViewerIdx(idx);
    setCopiedLink(false);
    if (openEdit && list[idx]) {
      startEditInViewer(list[idx]);
    } else {
      setEditingInViewer(false);
    }
  }

  async function handleCopyPhotoLink(photo: PhotoWithMe) {
    const url = `${window.location.origin}${window.location.pathname}?photo=${encodeURIComponent(photo.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onCopySuccess?.('Ссылка на фото скопирована');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onCopySuccess?.(url);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!currentViewerPhoto || savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await onUpdateOne(currentViewerPhoto.id, {
        photographer: editPhotographer.trim(),
        photographerLink: editLink.trim(),
        eventId: editEventId || null,
        caption: editCaption.trim(),
        takenAt: editDate ? `${editDate}T12:00:00.000Z` : null,
      });
      setViewerList((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditingInViewer(false);
    } finally {
      setSavingEdit(false);
    }
  }

  function handleDropzoneDrop(e: React.DragEvent) {
    e.preventDefault();
    setDraggingOverUpload(false);
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    onOpenSubmit(files.length > 0 ? files : undefined);
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 md:px-7 py-6 space-y-5 animate-fade-in">
      {/* 1. Clean Editorial Header + Dashed Drag-and-Drop Upload Zone */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
            Фото со мной
          </h1>
          <p className="text-xs md:text-sm" style={{ color: 'var(--text-secondary)' }}>
            Снимки со встреч, ивентов и прогулок от друзей и фотографов.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenSubmit()}
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingOverUpload(true);
          }}
          onDragLeave={() => setDraggingOverUpload(false)}
          onDrop={handleDropzoneDrop}
          className="group flex items-center gap-3.5 px-4 py-3 rounded-2xl border border-dashed text-left cursor-pointer transition-colors shrink-0"
          style={{
            backgroundColor: draggingOverUpload ? 'var(--accent-soft)' : 'var(--surface)',
            borderColor: draggingOverUpload ? 'var(--accent)' : 'var(--border-strong)',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-border)')}
          onMouseLeave={(e) => {
            if (!draggingOverUpload) e.currentTarget.style.borderColor = 'var(--border-strong)';
          }}
        >
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <ImagePlus className="w-4 h-4" />
          </div>
          <div className="min-w-0 pr-1">
            <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
              Загрузить фото
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
              Нажмите или перетащите · до 50 шт.
            </div>
          </div>
        </button>
      </div>

      {/* 2. Full-Width Sleek Pill Search Bar */}
      <div className="relative">
        <Search
          className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: 'var(--muted)' }}
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Поиск: описание, ивент, фотограф..."
          className="w-full pl-11 pr-10 py-2.5 rounded-full border text-sm focus:outline-none transition-colors"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: searchQuery ? 'var(--accent-border)' : 'var(--border)',
            color: 'var(--text)',
          }}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Очистить поиск"
            className="absolute right-3.5 top-1/2 -translate-y-1/2 opacity-70 hover:opacity-100 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 3. Filter Pills (Events) + Compact Dropdown Row (Photographer, Year, Reset, Sort) */}
      <div className="space-y-3">
        {eventsWithCounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectEventId('')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs cursor-pointer transition-colors"
              style={
                selectedEventId === ''
                  ? {
                      backgroundColor: 'var(--accent)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                      fontWeight: 600,
                    }
                  : {
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <span>Все</span>
              <span className="text-[11px] font-mono opacity-80">{photos.length}</span>
            </button>

            {eventsWithCounts.map(({ event, count }) => {
              const active = selectedEventId === event.id;
              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => onSelectEventId(active ? '' : event.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs cursor-pointer transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent-fg)',
                          fontWeight: 600,
                        }
                      : {
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <span>{event.title}</span>
                  <span className="text-[11px] font-mono opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {photographers.length > 0 && (
              <div className="relative">
                <select
                  value={selectedPhotographer}
                  onChange={(e) => setSelectedPhotographer(e.target.value)}
                  aria-label="Фильтр по фотографу"
                  className="appearance-none pl-3.5 pr-8 py-1.5 rounded-xl border text-xs cursor-pointer focus:outline-none transition-colors"
                  style={{
                    backgroundColor: selectedPhotographer ? 'var(--accent-soft)' : 'var(--surface)',
                    borderColor: selectedPhotographer ? 'var(--accent-border)' : 'var(--border)',
                    color: selectedPhotographer ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <option value="">Фотограф</option>
                  {photographers.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: selectedPhotographer ? 'var(--accent)' : 'var(--muted)' }}
                />
              </div>
            )}

            {years.length > 0 && (
              <div className="relative">
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  aria-label="Фильтр по году"
                  className="appearance-none pl-3.5 pr-8 py-1.5 rounded-xl border text-xs cursor-pointer focus:outline-none transition-colors"
                  style={{
                    backgroundColor: selectedYear ? 'var(--accent-soft)' : 'var(--surface)',
                    borderColor: selectedYear ? 'var(--accent-border)' : 'var(--border)',
                    color: selectedYear ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <option value="">Год</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: selectedYear ? 'var(--accent)' : 'var(--muted)' }}
                />
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-2.5 py-1.5 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                Сбросить
              </button>
            )}
          </div>

          <div className="relative ml-auto">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Сортировка"
              className="appearance-none pl-3.5 pr-8 py-1.5 rounded-xl border text-xs cursor-pointer focus:outline-none"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <option value="recent">Недавно добавленные</option>
              <option value="taken_desc">По дате съёмки</option>
              <option value="oldest">Сначала старые</option>
            </select>
            <ChevronDown
              className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--muted)' }}
            />
          </div>
        </div>
      </div>

      {/* Owner Moderation Queue */}
      {isOwner && pendingBatches.length > 0 && (
        <section
          className="relative rounded-2xl border p-4 md:p-5 space-y-4 overflow-hidden"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
        >
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px"
            style={{ background: 'linear-gradient(90deg, transparent, var(--accent), transparent)' }}
          />
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            <span>На проверке</span>
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-mono"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {pendingPhotos.length}
            </span>
          </div>

          <div className="space-y-3">
            {pendingBatches.map(([batchId, batchPhotos]) => {
              const first = batchPhotos[0];
              const authorHref = normalizeUrl(first.photographerLink);
              return (
                <div
                  key={batchId}
                  className="rounded-xl border p-3.5 space-y-3"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold" style={{ color: 'var(--text)' }}>
                          {first.photographer ? `Снимал: ${first.photographer}` : 'Автор не указан'}
                        </span>
                        {authorHref && (
                          <a
                            href={authorHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 hover:underline"
                            style={{ color: 'var(--accent)' }}
                          >
                            <span>профиль</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        )}
                        {first.eventTitle && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px]"
                            style={{ backgroundColor: 'var(--surface)', color: 'var(--text-secondary)' }}
                          >
                            {first.eventTitle}
                          </span>
                        )}
                        <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                          {batchPhotos.length} фото
                        </span>
                      </div>
                      {first.caption && (
                        <p className="text-xs whitespace-pre-line" style={{ color: 'var(--text-secondary)' }}>
                          {first.caption}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onApproveBatch(batchId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Принять все</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void (async () => {
                            const ok = await confirm({
                              title: `Отклонить ${batchPhotos.length} фото?`,
                              description: 'Файлы этой отправки будут удалены без публикации.',
                              confirmLabel: 'Отклонить',
                            });
                            if (ok) await onRejectBatch(batchId);
                          })();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                        style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Отклонить</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2">
                    {batchPhotos.map((p, idx) => (
                      <div
                        key={p.id}
                        className="rounded-xl overflow-hidden border cursor-pointer flex flex-col"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                        onClick={() => openViewer(batchPhotos, idx)}
                      >
                        <img src={p.thumbUrl} alt="" className="aspect-square w-full object-cover block" />
                        <div
                          className="flex items-center gap-0.5 p-1 border-t"
                          style={{ borderColor: 'var(--border)' }}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onApproveOne(p.id);
                            }}
                            title="Принять"
                            className="flex-1 py-1 rounded-md flex items-center justify-center cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openViewer(batchPhotos, idx, true);
                            }}
                            title="Изменить инфо"
                            className="flex-1 py-1 rounded-md flex items-center justify-center cursor-pointer"
                            style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text-secondary)' }}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteOne(p.id);
                            }}
                            title="Удалить"
                            className="flex-1 py-1 rounded-md flex items-center justify-center cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-3 h-3" />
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

      {/* 4. Natural Uncropped Masonry Photo Wall */}
      <div ref={gridWrapRef} className="w-full">
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border animate-pulse"
                style={{
                  height: i % 2 === 0 ? '260px' : '340px',
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                }}
              />
            ))}
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div
            className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center text-center gap-3"
            style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
          >
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <ImageOff className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {hasActiveFilters ? 'Ничего не найдено' : 'Фотографий пока нет'}
              </div>
              <p className="text-xs max-w-md" style={{ color: 'var(--muted)' }}>
                {hasActiveFilters
                  ? 'Попробуйте сбросить фильтры или изменить запрос.'
                  : 'Если у вас есть совместное фото — перетащите его в блок загрузки сверху.'}
              </p>
            </div>
          </div>
        ) : (
          <div
            className="grid gap-3.5 items-start"
            style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          >
            {masonryColumns.map((col, colIdx) => (
              <div key={colIdx} className="space-y-3.5 min-w-0">
                {col.map(({ photo, index }) => {
                  const rawAspect = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
                  const clampedAspect = Math.min(2.2, Math.max(0.5, rawAspect));
                  const primaryLine = photo.eventTitle || photo.caption || '';
                  const metaParts = [
                    photo.photographer || '',
                    photo.eventTitle && photo.caption ? photo.caption : '',
                  ].filter(Boolean);
                  const secondaryLine = metaParts.join(' · ');
                  const hasOverlay = Boolean(primaryLine || secondaryLine);

                  return (
                    <article
                      key={photo.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openViewer(filteredPhotos, index)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openViewer(filteredPhotos, index);
                        }
                      }}
                      className="group relative rounded-2xl overflow-hidden border cursor-pointer transition-colors"
                      style={{
                        aspectRatio: `${clampedAspect}`,
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--border)',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-border)')}
                      onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
                    >
                      <img
                        src={photo.mediumUrl}
                        alt={photo.caption || photo.photographer || 'Фото со мной'}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-[1.02]"
                      />

                      {isOwner && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openViewer(filteredPhotos, index, true);
                          }}
                          title="Редактировать инфо"
                          aria-label="Редактировать инфо"
                          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/60 hover:bg-black/85 backdrop-blur-sm border border-white/15 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {hasOverlay && (
                        <div className="absolute inset-x-0 bottom-0 px-3.5 pb-3 pt-10 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none">
                          {primaryLine && (
                            <div className="text-xs font-semibold text-white leading-snug line-clamp-1 drop-shadow-sm">
                              {primaryLine}
                            </div>
                          )}
                          {secondaryLine && (
                            <div className="text-[11px] text-white/80 leading-snug line-clamp-1 mt-0.5">
                              {secondaryLine}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Floating-Card Lightbox + Bottom Thumbnail Filmstrip (Info ALWAYS Open!) */}
      {currentViewerPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!editingInViewer) setViewerIdx(-1);
          }}
        >
          {/* Floating Top Controls */}
          <div className="h-14 px-4 md:px-6 flex items-center justify-between shrink-0" onClick={(e) => e.stopPropagation()}>
            <div className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-zinc-200">
              {viewerIdx + 1} / {viewerList.length}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyPhotoLink(currentViewerPhoto)}
                title="Скопировать ссылку на фото"
                aria-label="Скопировать ссылку на фото"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-zinc-100 cursor-pointer transition-colors"
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewerIdx(-1);
                  setEditingInViewer(false);
                }}
                title="Закрыть (Esc)"
                aria-label="Закрыть"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-zinc-100 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Center Stage: Rounded Photo + Always-Open Floating Info Card */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row items-center justify-center gap-5 md:gap-7 px-4 md:px-8 py-1 overflow-y-auto md:overflow-hidden">
            {/* Photo Frame with Prev/Next */}
            <div
              className="relative flex-1 min-w-0 w-full h-full max-h-[52vh] md:max-h-full flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              {viewerIdx > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingInViewer(false);
                    setViewerIdx((i) => i - 1);
                  }}
                  aria-label="Предыдущее фото"
                  className="absolute left-2 md:left-3 z-20 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={currentViewerPhoto.mediumUrl}
                alt={currentViewerPhoto.caption || currentViewerPhoto.photographer || ''}
                className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl"
              />

              {viewerIdx < viewerList.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingInViewer(false);
                    setViewerIdx((i) => i + 1);
                  }}
                  aria-label="Следующее фото"
                  className="absolute right-2 md:right-3 z-20 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Always-Open Floating Info Card (in AboutPage / fyr Theme) */}
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-full md:w-[320px] lg:w-[350px] shrink-0 rounded-2xl border p-5 space-y-4 shadow-2xl max-h-full overflow-y-auto"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              {editingInViewer && isOwner ? (
                <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                      Редактировать фото
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingInViewer(false)}
                      className="p-1 cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Фотограф / автор
                    </span>
                    <input
                      type="text"
                      value={editPhotographer}
                      onChange={(e) => setEditPhotographer(e.target.value)}
                      placeholder="Имя или @ник"
                      className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Ссылка автора
                    </span>
                    <input
                      type="text"
                      value={editLink}
                      onChange={(e) => setEditLink(e.target.value)}
                      placeholder="@username или https://..."
                      className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Ивент
                    </span>
                    <select
                      value={editEventId}
                      onChange={(e) => setEditEventId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    >
                      <option value="">Без ивента</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.startDate} — {ev.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Дата съёмки
                    </span>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Описание
                    </span>
                    <textarea
                      rows={3}
                      value={editCaption}
                      onChange={(e) => setEditCaption(e.target.value)}
                      placeholder="Кто на фото или заметка..."
                      className="w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none resize-y"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="flex-1 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      {savingEdit ? 'Сохраняю...' : 'Сохранить'}
                    </button>
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={() => setEditingInViewer(false)}
                      className="px-4 py-2 rounded-full border text-xs cursor-pointer"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Отмена
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {/* Card Title & Tag Pills */}
                  <div className="space-y-2.5">
                    <h2 className="text-base font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                      {currentViewerPhoto.eventTitle || 'Фото со мной'}
                    </h2>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {currentViewerPhoto.eventTitle && (
                        <button
                          type="button"
                          onClick={() => {
                            if (currentViewerPhoto.eventId) {
                              onSelectEventId(currentViewerPhoto.eventId);
                              setViewerIdx(-1);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: 'var(--accent-fg)',
                          }}
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{currentViewerPhoto.eventTitle}</span>
                        </button>
                      )}
                      {currentViewerPhoto.status === 'pending' && (
                        <span
                          className="px-2.5 py-0.5 rounded-full border text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent)',
                          }}
                        >
                          На проверке
                        </span>
                      )}
                      {currentViewerPhoto.width > 0 && currentViewerPhoto.height > 0 && (
                        <span
                          className="px-2.5 py-0.5 rounded-full border text-[11px] font-mono"
                          style={{
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--muted)',
                          }}
                        >
                          {currentViewerPhoto.width} × {currentViewerPhoto.height}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Clean Metadata List */}
                  <div className="pt-3.5 border-t space-y-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                    {currentViewerPhoto.caption && (
                      <div className="space-y-0.5">
                        <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                          Описание
                        </div>
                        <p className="text-sm leading-relaxed whitespace-pre-line" style={{ color: 'var(--text)' }}>
                          {currentViewerPhoto.caption}
                        </p>
                      </div>
                    )}

                    <div className="space-y-0.5">
                      <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                        Фотограф
                      </div>
                      {normalizeUrl(currentViewerPhoto.photographerLink) ? (
                        <a
                          href={normalizeUrl(currentViewerPhoto.photographerLink)!}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          <span>{currentViewerPhoto.photographer || currentViewerPhoto.photographerLink}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                          {currentViewerPhoto.photographer || 'Не указан'}
                        </div>
                      )}
                    </div>

                    <div className="space-y-0.5">
                      <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                        Снято
                      </div>
                      <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                        {formatDate(currentViewerPhoto.takenAt || currentViewerPhoto.createdAt) || 'Дата не указана'}
                      </div>
                    </div>
                  </div>

                  {/* Pill Action Row */}
                  <div className="pt-1 flex items-center gap-2">
                    <a
                      href={currentViewerPhoto.originalUrl}
                      download={`with-me-${currentViewerPhoto.id}.jpg`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-full text-xs font-semibold transition-opacity hover:opacity-90"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Скачать</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleCopyPhotoLink(currentViewerPhoto)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-full border text-xs font-medium cursor-pointer transition-colors"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text)',
                      }}
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Скопировано' : 'Поделиться'}</span>
                    </button>
                  </div>

                  {/* Owner Controls */}
                  {isOwner && (
                    <div
                      className="pt-3 border-t flex items-center gap-2"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      {currentViewerPhoto.status === 'pending' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onApproveOne(currentViewerPhoto.id);
                            setViewerIdx(-1);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-3 rounded-full text-xs font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Принять</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => startEditInViewer(currentViewerPhoto)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full border text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface-2)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Изменить</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Удалить это фото?',
                            confirmLabel: 'Удалить',
                          });
                          if (!ok) return;
                          await onDeleteOne(currentViewerPhoto.id);
                          setViewerIdx(-1);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-medium cursor-pointer"
                        style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Удалить</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </aside>
          </div>

          {/* Bottom Thumbnail Filmstrip + Keyboard Hint */}
          <div
            className="px-4 md:px-6 pb-4 pt-2 flex items-center justify-between gap-4 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 min-w-0">
              {viewerList.map((p, idx) => {
                const active = idx === viewerIdx;
                return (
                  <button
                    key={p.id}
                    ref={active ? activeThumbRef : undefined}
                    type="button"
                    onClick={() => {
                      setEditingInViewer(false);
                      setViewerIdx(idx);
                    }}
                    className={`w-12 h-12 rounded-lg overflow-hidden shrink-0 cursor-pointer transition-all ${
                      active ? 'opacity-100 scale-105' : 'opacity-50 hover:opacity-85'
                    }`}
                    style={{
                      outline: active ? '2px solid var(--accent)' : '1px solid rgba(255,255,255,0.14)',
                      outlineOffset: active ? '1px' : '0px',
                    }}
                  >
                    <img src={p.thumbUrl} alt="" className="w-full h-full object-cover block" />
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:block text-[11px] font-mono text-zinc-400 shrink-0">
              ← → листать · Esc закрыть
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
