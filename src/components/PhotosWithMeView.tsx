import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  Link2,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import { isEditableTarget } from '../utils/keyboard';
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

const DATE_FMT_LONG = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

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
  return DATE_FMT_LONG.format(d);
}

function toInputYmd(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

interface LayoutRow {
  height: number;
  items: Array<{ photo: PhotoWithMe; index: number; width: number; height: number }>;
}

const GAP = 6;

function getPhotoAspect(photo: PhotoWithMe): number {
  if (photo.width > 0 && photo.height > 0) {
    return Math.min(2.6, Math.max(0.48, photo.width / photo.height));
  }
  return 4 / 3;
}

function buildJustifiedRows(list: PhotoWithMe[], containerWidth: number): LayoutRow[] {
  if (list.length === 0) return [];
  const safeWidth = Math.max(240, Math.floor(containerWidth));
  const isMobile = safeWidth < 520;
  const targetHeight = isMobile ? 168 : safeWidth < 960 ? 220 : 260;
  const minComfortHeight = isMobile ? 112 : 150;
  const maxItemsPerRow = isMobile ? 3 : safeWidth < 960 ? 4 : 6;

  const rows: LayoutRow[] = [];
  let current: Array<{ photo: PhotoWithMe; index: number; aspect: number }> = [];
  let aspectSum = 0;

  function flushRow(
    entries: Array<{ photo: PhotoWithMe; index: number; aspect: number }>,
    sumAspect: number,
    justify: boolean
  ) {
    const totalGap = GAP * (entries.length - 1);
    const available = Math.max(1, safeWidth - totalGap);
    const exactHeight = available / sumAspect;

    if (justify) {
      const height = Math.round(Math.min(targetHeight * 1.4, exactHeight));
      const rawWidths = entries.map((e) => e.aspect * (available / sumAspect));
      const floored = rawWidths.map((w) => Math.max(1, Math.floor(w)));
      let rem = available - floored.reduce((acc, w) => acc + w, 0);
      for (let i = 0; i < floored.length && rem > 0; i += 1) {
        floored[i] += 1;
        rem -= 1;
      }
      rows.push({
        height,
        items: entries.map((entry, idx) => ({
          photo: entry.photo,
          index: entry.index,
          width: floored[idx],
          height,
        })),
      });
    } else {
      const height = Math.round(Math.min(targetHeight, exactHeight));
      const widths = entries.map((e) => Math.max(1, Math.floor(e.aspect * height)));
      const used = widths.reduce((acc, w) => acc + w, 0);
      if (used > available && widths.length > 0) {
        widths[widths.length - 1] = Math.max(1, widths[widths.length - 1] - (used - available));
      }
      rows.push({
        height,
        items: entries.map((entry, idx) => ({
          photo: entry.photo,
          index: entry.index,
          width: widths[idx],
          height,
        })),
      });
    }
  }

  list.forEach((photo, index) => {
    const aspect = getPhotoAspect(photo);

    if (current.length > 0) {
      const nextCount = current.length + 1;
      const nextGap = GAP * (nextCount - 1);
      const nextHeight = (safeWidth - nextGap) / (aspectSum + aspect);
      const curFill = (aspectSum * targetHeight + GAP * (current.length - 1)) / safeWidth;

      if (current.length >= maxItemsPerRow || (nextHeight < minComfortHeight && curFill >= 0.58)) {
        flushRow(current, aspectSum, true);
        current = [];
        aspectSum = 0;
      }
    }

    current.push({ photo, index, aspect });
    aspectSum += aspect;

    const totalGap = GAP * (current.length - 1);
    if (aspectSum * targetHeight + totalGap >= safeWidth) {
      flushRow(current, aspectSum, true);
      current = [];
      aspectSum = 0;
    }
  });

  if (current.length > 0) {
    const fill = (aspectSum * targetHeight + GAP * (current.length - 1)) / safeWidth;
    flushRow(current, aspectSum, fill >= 0.72);
  }

  return rows;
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
  const touchStartXRef = useRef<number | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 32) : 1200
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [draggingFiles, setDraggingFiles] = useState(false);

  // Lightbox viewer
  const [viewerList, setViewerList] = useState<PhotoWithMe[]>([]);
  const [viewerIdx, setViewerIdx] = useState<number>(-1);
  const [loadedViewerUrl, setLoadedViewerUrl] = useState<string | null>(null);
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

    let lastW = 0;
    let prevW = 0;
    let lastWinW = typeof window !== 'undefined' ? window.innerWidth : 0;
    let lastChangeAt = 0;
    let lockedAtMinW = false;

    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w <= 0) return;

      const winW = window.innerWidth;
      const now = performance.now();

      if (winW !== lastWinW) {
        lastWinW = winW;
        lockedAtMinW = false;
        prevW = 0;
      }

      if (w === lastW) return;

      if (prevW > 0 && w === prevW && Math.abs(w - lastW) <= 24 && now - lastChangeAt < 400) {
        const stableW = Math.min(w, lastW);
        lockedAtMinW = true;
        if (stableW !== lastW) {
          lastW = stableW;
          setContainerWidth(stableW);
        }
        return;
      }

      if (lockedAtMinW && Math.abs(w - lastW) <= 24) return;

      prevW = lastW;
      lastW = w;
      lastChangeAt = now;
      setContainerWidth(w);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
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

  useEffect(() => {
    if (viewerIdx >= 0 && activeThumbRef.current) {
      activeThumbRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [viewerIdx]);

  useEffect(() => {
    if (!currentViewerPhoto) return;
    function onKey(e: KeyboardEvent) {
      if (editingInViewer) {
        if (e.key === 'Escape' && !savingEdit) {
          e.preventDefault();
          setEditingInViewer(false);
        }
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setViewerIdx(-1);
      } else if ((e.key === 'ArrowLeft' || e.code === 'KeyA') && viewerIdx > 0) {
        e.preventDefault();
        setViewerIdx((i) => i - 1);
      } else if ((e.key === 'ArrowRight' || e.code === 'KeyD') && viewerIdx < viewerList.length - 1) {
        e.preventDefault();
        setViewerIdx((i) => i + 1);
      } else if (e.key === 'Home' && viewerIdx > 0) {
        e.preventDefault();
        setViewerIdx(0);
      } else if (e.key === 'End' && viewerIdx < viewerList.length - 1) {
        e.preventDefault();
        setViewerIdx(viewerList.length - 1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentViewerPhoto, viewerIdx, viewerList.length, editingInViewer, savingEdit]);

  const eventsWithCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of photos) {
      if (p.eventId) counts.set(p.eventId, (counts.get(p.eventId) || 0) + 1);
    }
    return events
      .filter((e) => (counts.get(e.id) || 0) > 0 || e.id === selectedEventId)
      .map((e) => ({ event: e, count: counts.get(e.id) || 0 }));
  }, [events, photos, selectedEventId]);

  const filteredPhotos = useMemo(() => {
    let list = [...photos];
    if (selectedEventId) {
      list = list.filter((p) => p.eventId === selectedEventId);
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
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list;
  }, [photos, selectedEventId, searchQuery]);

  const justifiedRows = useMemo(
    () => buildJustifiedRows(filteredPhotos, containerWidth),
    [filteredPhotos, containerWidth]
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
    e.stopPropagation();
    setDraggingFiles(false);
    const types = Array.from(e.dataTransfer.types || []);
    if (types.includes('text/uri-list') || types.includes('text/html')) return;
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) onOpenSubmit(files);
  }

  return (
    <div
      className="relative w-full px-3 sm:px-5 md:px-6 py-4 pb-20 md:pb-12 space-y-4 animate-fade-in"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          setDraggingFiles(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingFiles(false);
      }}
      onDrop={handleDropzoneDrop}
    >
      {/* Subtle full-page drop hint when dragging OS files */}
      {draggingFiles && (
        <div
          className="pointer-events-none fixed inset-4 z-40 rounded-3xl border-2 border-dashed flex items-center justify-center backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(15, 17, 22, 0.72)', borderColor: 'var(--accent)' }}
        >
          <div className="flex items-center gap-2.5 px-5 py-3 rounded-full text-sm font-semibold" style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}>
            <Upload className="w-4 h-4" />
            <span>Отпусти фото, чтобы загрузить</span>
          </div>
        </div>
      )}

      {/* 1. Single Slim Top Strip (Search + Optional Event Select + Submit Button) */}
      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
        <div
          className="flex-1 min-w-[180px] flex items-center gap-2 h-9 px-3.5 rounded-full border transition-colors"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: searchQuery ? 'var(--accent-border)' : 'var(--border)',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="поиск по автору, ивенту или подписи..."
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

        {eventsWithCounts.length > 0 && (
          <select
            value={selectedEventId}
            onChange={(e) => onSelectEventId(e.target.value)}
            aria-label="Фильтр по ивенту"
            className="h-9 px-3 rounded-full border text-xs cursor-pointer focus:outline-none max-w-[190px]"
            style={{
              backgroundColor: selectedEventId ? 'var(--accent-soft)' : 'var(--surface)',
              borderColor: selectedEventId ? 'var(--accent-border)' : 'var(--border)',
              color: selectedEventId ? 'var(--accent)' : 'var(--text-2)',
            }}
          >
            <option value="">Все ивенты ({photos.length})</option>
            {eventsWithCounts.map(({ event, count }) => (
              <option key={event.id} value={event.id}>
                {event.title} ({count})
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => onOpenSubmit()}
          className="h-9 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 shrink-0"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{isOwner ? 'Добавить' : 'Прислать'}</span>
        </button>
      </div>

      {/* 2. Compact Owner Moderation Queue (only when there are pending guest uploads) */}
      {isOwner && pendingBatches.length > 0 && (
        <section
          className="rounded-2xl border p-3.5 space-y-3"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
        >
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

          <div className="space-y-2.5">
            {pendingBatches.map(([batchId, batchPhotos]) => {
              const first = batchPhotos[0];
              const authorHref = normalizeUrl(first.photographerLink);
              return (
                <div
                  key={batchId}
                  className="rounded-xl border p-3 space-y-2.5"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                      <span className="font-semibold" style={{ color: 'var(--text)' }}>
                        {first.photographer ? first.photographer : 'Автор не указан'}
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
                        <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                          · {first.eventTitle}
                        </span>
                      )}
                      <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                        · {batchPhotos.length} фото
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onApproveBatch(batchId)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs cursor-pointer"
                        style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Отклонить</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-8 md:grid-cols-10 gap-1.5">
                    {batchPhotos.map((p, idx) => (
                      <div
                        key={p.id}
                        className="rounded-lg overflow-hidden border cursor-pointer flex flex-col"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                        onClick={() => openViewer(batchPhotos, idx)}
                      >
                        <img src={p.thumbUrl} alt="" className="aspect-square w-full object-cover block" />
                        <div className="flex items-center gap-0.5 p-0.5 border-t" style={{ borderColor: 'var(--border)' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onApproveOne(p.id);
                            }}
                            title="Принять"
                            className="flex-1 py-0.5 rounded flex items-center justify-center cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteOne(p.id);
                            }}
                            title="Удалить"
                            className="flex-1 py-0.5 rounded flex items-center justify-center cursor-pointer"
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

      {/* 3. Pure Photo Masonry Grid (just photos, no permanent overlays or footers) */}
      <div ref={gridWrapRef} className="w-full">
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl animate-pulse"
                style={{
                  height: i % 3 === 0 ? '240px' : i % 3 === 1 ? '320px' : '280px',
                  backgroundColor: 'var(--surface)',
                }}
              />
            ))}
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div
            className="rounded-2xl border py-16 px-6 flex flex-col items-center text-center gap-2.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <ImageOff className="w-5 h-5" style={{ color: 'var(--muted)' }} />
            <div className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
              {searchQuery || selectedEventId ? 'Ничего не найдено' : 'Фотографий пока нет'}
            </div>
            {!(searchQuery || selectedEventId) && (
              <button
                type="button"
                onClick={() => onOpenSubmit()}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isOwner ? 'Добавить фото' : 'Прислать фото'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col" style={{ gap: `${GAP}px` }}>
            {justifiedRows.map((row, rowIdx) => (
              <div
                key={`row-${rowIdx}-${row.items[0]?.photo.id || rowIdx}`}
                className="flex items-start"
                style={{ gap: `${GAP}px` }}
              >
                {row.items.map(({ photo, index, width, height }) => {
                  const metaLine = [photo.photographer, photo.eventTitle].filter(Boolean).join(' · ');

                  return (
                    <div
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
                      className="group relative rounded-xl overflow-hidden cursor-pointer shrink-0"
                      style={{
                        width: `${width}px`,
                        height: `${height}px`,
                        backgroundColor: 'var(--surface-2)',
                      }}
                    >
                      <img
                        src={photo.mediumUrl}
                        alt={photo.caption || photo.photographer || 'Фото со мной'}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover block transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                      />

                      {metaLine && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-10 pb-2 px-2.5 bg-gradient-to-t from-black/75 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                          <div className="text-[11px] font-medium text-white/95 truncate drop-shadow">
                            {metaLine}
                          </div>
                        </div>
                      )}

                      {isOwner && (
                        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openViewer(filteredPhotos, index, true);
                            }}
                            title="Редактировать"
                            aria-label="Редактировать"
                            className="w-7 h-7 rounded-full bg-black/65 text-white hover:bg-black flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void (async () => {
                                const ok = await confirm({
                                  title: 'Удалить это фото?',
                                  confirmLabel: 'Удалить',
                                  danger: true,
                                });
                                if (ok) await onDeleteOne(photo.id);
                              })();
                            }}
                            title="Удалить"
                            aria-label="Удалить"
                            className="w-7 h-7 rounded-full bg-black/65 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Lightbox Viewer */}
      {currentViewerPhoto && (
        <div
          className="fixed inset-0 z-50 bg-[#0c0d10]/98 backdrop-blur-md flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!editingInViewer) setViewerIdx(-1);
          }}
        >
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

          <div className="flex-1 min-h-0 flex flex-col md:flex-row items-center justify-center gap-5 md:gap-7 px-4 md:px-8 py-1 overflow-y-auto md:overflow-hidden">
            <div
              className="relative flex-1 min-w-0 w-full h-full max-h-[54vh] md:max-h-full flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => {
                touchStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startX = touchStartXRef.current;
                touchStartXRef.current = null;
                if (startX === null || editingInViewer) return;
                const endX = e.changedTouches[0]?.clientX ?? startX;
                const delta = endX - startX;
                if (delta > 50 && viewerIdx > 0) setViewerIdx((i) => i - 1);
                else if (delta < -50 && viewerIdx < viewerList.length - 1) setViewerIdx((i) => i + 1);
              }}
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

              {loadedViewerUrl !== currentViewerPhoto.mediumUrl && (
                <div
                  role="status"
                  aria-label="Загрузка фото"
                  className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
                >
                  <div className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-md border border-white/15 shadow-2xl flex items-center justify-center text-white">
                    <Loader2 className="w-5 h-5 animate-spin" />
                  </div>
                </div>
              )}

              <img
                key={currentViewerPhoto.id}
                ref={(el) => {
                  if (el && el.complete && el.naturalWidth > 0 && loadedViewerUrl !== currentViewerPhoto.mediumUrl) {
                    setLoadedViewerUrl(currentViewerPhoto.mediumUrl);
                  }
                }}
                src={currentViewerPhoto.mediumUrl}
                alt={currentViewerPhoto.caption || currentViewerPhoto.photographer || ''}
                onLoad={() => setLoadedViewerUrl(currentViewerPhoto.mediumUrl)}
                onError={() => setLoadedViewerUrl(currentViewerPhoto.mediumUrl)}
                className={`max-w-full max-h-full rounded-2xl object-contain shadow-2xl transition-opacity duration-200 ${
                  loadedViewerUrl === currentViewerPhoto.mediumUrl ? 'opacity-100' : 'opacity-0'
                }`}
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
                            danger: true,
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
