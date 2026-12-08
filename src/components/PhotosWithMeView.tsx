import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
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

type SortMode = 'newest' | 'taken';
type GroupMode = 'masonry' | 'events';

const DATE_FMT_LONG = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const DATE_FMT_SHORT = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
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

function formatDate(iso: string | null, short = false): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return (short ? DATE_FMT_SHORT : DATE_FMT_LONG).format(d);
}

function toInputYmd(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function getColumnCount(width: number): number {
  if (width >= 1520) return 5;
  if (width >= 1120) return 4;
  if (width >= 768) return 3;
  if (width >= 440) return 2;
  return 1;
}

function distributeMasonry(
  list: PhotoWithMe[],
  colCount: number
): Array<Array<{ photo: PhotoWithMe; index: number }>> {
  const cols: Array<Array<{ photo: PhotoWithMe; index: number }>> = Array.from({ length: colCount }, () => []);
  const heights = new Array<number>(colCount).fill(0);

  list.forEach((photo, index) => {
    let target = 0;
    for (let c = 1; c < colCount; c += 1) {
      if (heights[c] < heights[target]) target = c;
    }
    const aspect =
      photo.width > 0 && photo.height > 0 ? Math.min(2.2, Math.max(0.55, photo.width / photo.height)) : 4 / 3;
    cols[target].push({ photo, index });
    heights[target] += 1 / aspect + (photo.caption ? 0.22 : 0.06);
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
  const touchStartXRef = useRef<number | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 48) : 1200
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAuthor, setSelectedAuthor] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [groupMode, setGroupMode] = useState<GroupMode>('masonry');
  const [draggingOverUpload, setDraggingOverUpload] = useState(false);

  // Inline card editor (owner)
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardPhotographer, setCardPhotographer] = useState('');
  const [cardLink, setCardLink] = useState('');
  const [cardEventId, setCardEventId] = useState('');
  const [cardCaption, setCardCaption] = useState('');
  const [savingCard, setSavingCard] = useState(false);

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

  const photographers = useMemo(() => {
    const map = new Map<string, { name: string; count: number; link: string }>();
    for (const p of photos) {
      const name = (p.photographer || '').trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase('ru-RU');
      const cur = map.get(key);
      if (cur) {
        cur.count += 1;
        if (!cur.link && p.photographerLink) cur.link = p.photographerLink;
      } else {
        map.set(key, { name, count: 1, link: p.photographerLink || '' });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    let list = [...photos];
    if (selectedEventId) {
      list = list.filter((p) => p.eventId === selectedEventId);
    }
    if (selectedAuthor) {
      const target = selectedAuthor.toLocaleLowerCase('ru-RU');
      list = list.filter((p) => (p.photographer || '').trim().toLocaleLowerCase('ru-RU') === target);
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
    if (sortMode === 'taken') {
      list.sort((a, b) => (b.takenAt || b.createdAt).localeCompare(a.takenAt || a.createdAt));
    } else {
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return list;
  }, [photos, selectedEventId, selectedAuthor, searchQuery, sortMode]);

  const colCount = useMemo(() => getColumnCount(containerWidth), [containerWidth]);
  const masonryColumns = useMemo(
    () => distributeMasonry(filteredPhotos, colCount),
    [filteredPhotos, colCount]
  );

  const groupedByEvent = useMemo(() => {
    if (groupMode !== 'events') return [];
    const byKey = new Map<string, { key: string; title: string; dateLabel: string; items: PhotoWithMe[] }>();
    const eventById = new Map(events.map((e) => [e.id, e]));

    for (const p of filteredPhotos) {
      const key = p.eventId || '__other__';
      let bucket = byKey.get(key);
      if (!bucket) {
        const ev = p.eventId ? eventById.get(p.eventId) : undefined;
        bucket = {
          key,
          title: p.eventTitle || ev?.title || 'Без привязки к ивенту',
          dateLabel: ev?.startDate ? formatDate(`${ev.startDate}T12:00:00`, true) : '',
          items: [],
        };
        byKey.set(key, bucket);
      }
      bucket.items.push(p);
    }
    return Array.from(byKey.values());
  }, [filteredPhotos, groupMode, events]);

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

  const heroBackdrop = photos[0]?.mediumUrl || photos[0]?.thumbUrl || null;
  const heroMosaic = photos.slice(0, 4);
  const hasActiveFilters = Boolean(searchQuery.trim() || selectedEventId || selectedAuthor);

  function startInlineEdit(photo: PhotoWithMe) {
    setEditingCardId(photo.id);
    setCardPhotographer(photo.photographer || '');
    setCardLink(photo.photographerLink || '');
    setCardEventId(photo.eventId || '');
    setCardCaption(photo.caption || '');
  }

  async function saveInlineEdit(photo: PhotoWithMe) {
    if (savingCard) return;
    setSavingCard(true);
    try {
      await onUpdateOne(photo.id, {
        photographer: cardPhotographer.trim(),
        photographerLink: cardLink.trim(),
        eventId: cardEventId || null,
        caption: cardCaption.trim(),
      });
      setEditingCardId(null);
    } finally {
      setSavingCard(false);
    }
  }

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
    setDraggingOverUpload(false);
    const types = Array.from(e.dataTransfer.types || []);
    if (types.includes('text/uri-list') || types.includes('text/html')) return;
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    onOpenSubmit(files.length > 0 ? files : undefined);
  }

  function renderPhotoCard(photo: PhotoWithMe, listForViewer: PhotoWithMe[], idxInList: number) {
    const isEd = isOwner && editingCardId === photo.id;
    const authorHref = normalizeUrl(photo.photographerLink);
    const authorLabel = photo.photographer || (authorHref ? photo.photographerLink : '');
    const dateLabel = formatDate(photo.takenAt || photo.createdAt, true);
    const ratio =
      photo.width > 0 && photo.height > 0 ? `${photo.width} / ${photo.height}` : undefined;

    return (
      <article
        key={photo.id}
        className="group relative rounded-[20px] overflow-hidden border transition-all duration-200 hover:border-[var(--accent-border)]"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: isEd ? 'var(--accent)' : 'var(--border)',
        }}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => openViewer(listForViewer, idxInList)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openViewer(listForViewer, idxInList);
            }
          }}
          className="relative cursor-pointer overflow-hidden"
          style={{ backgroundColor: 'var(--surface-2)', aspectRatio: ratio }}
        >
          <img
            src={photo.mediumUrl}
            alt={photo.caption || photo.photographer || 'Фото со мной'}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover block transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />

          {/* Subtle bottom gradient for clean readable author/date metadata */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/30 to-transparent opacity-85 group-hover:opacity-100 transition-opacity" />

          {/* Top-left Event Pill */}
          {photo.eventTitle && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (photo.eventId) onSelectEventId(selectedEventId === photo.eventId ? '' : photo.eventId);
              }}
              className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[11px] font-medium text-white/95 max-w-[65%] hover:bg-black/75 transition-colors cursor-pointer"
            >
              <Calendar className="w-3 h-3 shrink-0 text-sky-300" />
              <span className="truncate">{photo.eventTitle}</span>
            </button>
          )}

          {/* Top-right Quick Actions (Hover / Touch-focus) */}
          {!isEd && (
            <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
              <a
                href={photo.originalUrl}
                download={`with-me-${photo.id}.jpg`}
                onClick={(e) => e.stopPropagation()}
                title="Скачать оригинал"
                aria-label="Скачать оригинал"
                className="w-7 h-7 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/90 flex items-center justify-center transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopyPhotoLink(photo);
                }}
                title="Скопировать ссылку"
                aria-label="Скопировать ссылку"
                className="w-7 h-7 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/90 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startInlineEdit(photo);
                    }}
                    title="Редактировать"
                    aria-label="Редактировать"
                    className="w-7 h-7 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/90 flex items-center justify-center cursor-pointer transition-colors"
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
                    className="w-7 h-7 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}

          {/* Bottom-left Author + Bottom-right Date overlaid directly on the photo */}
          <div className="absolute inset-x-3 bottom-2.5 z-10 flex items-end justify-between gap-2 text-[11px]">
            {authorHref ? (
              <a
                href={authorHref}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-medium text-white/95 hover:text-white hover:underline min-w-0 drop-shadow"
              >
                <Camera className="w-3 h-3 shrink-0 opacity-80" />
                <span className="truncate">{authorLabel}</span>
                <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75" />
              </a>
            ) : authorLabel ? (
              <span className="inline-flex items-center gap-1 font-medium text-white/90 min-w-0 drop-shadow">
                <Camera className="w-3 h-3 shrink-0 opacity-75" />
                <span className="truncate">{authorLabel}</span>
              </span>
            ) : (
              <span />
            )}

            {dateLabel && (
              <span className="text-[10px] font-mono text-white/70 shrink-0 drop-shadow">
                {dateLabel}
              </span>
            )}
          </div>
        </div>

        {/* Clean optional caption footer OR owner inline edit form */}
        {(isEd || photo.caption) && (
          <div className="p-3 border-t" style={{ borderColor: 'var(--border)' }}>
            {isEd ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveInlineEdit(photo);
                }}
                className="space-y-1.5"
              >
                <input
                  type="text"
                  value={cardPhotographer}
                  placeholder="Фотограф"
                  onChange={(e) => setCardPhotographer(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                />
                <input
                  type="text"
                  value={cardLink}
                  placeholder="Ссылка (@ник или https://...)"
                  onChange={(e) => setCardLink(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                />
                <select
                  value={cardEventId}
                  onChange={(e) => setCardEventId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  <option value="">Без ивента</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={cardCaption}
                  placeholder="Подпись"
                  onChange={(e) => setCardCaption(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                />
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="submit"
                    disabled={savingCard}
                    className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {savingCard ? '...' : 'Сохранить'}
                  </button>
                  <button
                    type="button"
                    disabled={savingCard}
                    onClick={() => setEditingCardId(null)}
                    className="px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-2)',
                    }}
                  >
                    Отмена
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--text-2)' }}>
                {photo.caption}
              </p>
            )}
          </div>
        )}
      </article>
    );
  }

  return (
    <div
      className="w-full px-4 md:px-8 py-5 pb-20 md:pb-16 space-y-6 animate-fade-in"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          setDraggingOverUpload(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingOverUpload(false);
      }}
      onDrop={handleDropzoneDrop}
    >
      {/* 1. Atmospheric Gallery Hero Banner */}
      <section
        className="relative rounded-[24px] border overflow-hidden p-5 md:p-7"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: draggingOverUpload ? 'var(--accent)' : 'var(--border)',
        }}
      >
        {/* Soft blurred ambient backdrop from latest photo */}
        {heroBackdrop && (
          <>
            <img
              src={heroBackdrop}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-[0.14]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(105deg, var(--surface) 18%, transparent 65%, var(--surface) 100%)',
              }}
            />
          </>
        )}

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            {/* Mini 2x2 photo stack preview on desktop */}
            {heroMosaic.length > 0 && (
              <div
                className="hidden sm:grid grid-cols-2 grid-rows-2 gap-0.5 w-20 h-20 rounded-2xl overflow-hidden border shrink-0 shadow-lg"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border-strong)' }}
              >
                {heroMosaic.map((p, i) => (
                  <img
                    key={p.id}
                    src={p.thumbUrl}
                    alt=""
                    className={`w-full h-full object-cover block ${
                      heroMosaic.length === 1
                        ? 'col-span-2 row-span-2'
                        : heroMosaic.length === 2
                          ? 'row-span-2'
                          : heroMosaic.length === 3 && i === 0
                            ? 'col-span-2'
                            : ''
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
                  Фото со мной
                </h1>
                {isOwner && pendingPhotos.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <span>На проверке: {pendingPhotos.length}</span>
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-[13px] leading-relaxed max-w-xl" style={{ color: 'var(--text-2)' }}>
                {isOwner
                  ? 'Архив кадров от фотографов и друзей с прогулок и фестивалей. Твои загрузки публикуются сразу без проверки.'
                  : 'Кадры, снятые друзьями и фотографами на ивентах и прогулках. Если у тебя есть фото со мной — присылай, я с радостью добавлю их сюда.'}
              </p>

              {/* Live stats chips */}
              <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
                >
                  <ImageIcon className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                    {photos.length}
                  </span>
                  <span style={{ color: 'var(--muted)' }}>
                    {plural(photos.length, 'кадр', 'кадра', 'кадров')}
                  </span>
                </span>

                {photographers.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
                  >
                    <Users className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                    <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                      {photographers.length}
                    </span>
                    <span style={{ color: 'var(--muted)' }}>
                      {plural(photographers.length, 'фотограф', 'фотографа', 'фотографов')}
                    </span>
                  </span>
                )}

                {eventsWithCounts.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
                  >
                    <Calendar className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                    <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                      {eventsWithCounts.length}
                    </span>
                    <span style={{ color: 'var(--muted)' }}>
                      {plural(eventsWithCounts.length, 'ивент', 'ивента', 'ивентов')}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Upload CTA + Dropzone */}
          <button
            type="button"
            onClick={() => onOpenSubmit()}
            className="group/up relative rounded-2xl border-2 border-dashed px-5 py-4 flex items-center gap-3.5 text-left cursor-pointer transition-all hover:border-[var(--accent)] shrink-0 lg:max-w-[340px]"
            style={{
              backgroundColor: draggingOverUpload ? 'var(--accent-soft)' : 'var(--surface-2)',
              borderColor: draggingOverUpload ? 'var(--accent)' : 'var(--border-strong)',
            }}
          >
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover/up:scale-105"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Upload className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold" style={{ color: 'var(--text)' }}>
                {draggingOverUpload
                  ? 'Отпусти файлы для загрузки'
                  : isOwner
                    ? 'Добавить фото со мной'
                    : 'Прислать фото со мной'}
              </span>
              <span className="block text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--muted)' }}>
                {isOwner
                  ? 'Нажми или перетащи кадры прямо на страницу'
                  : 'Нажми или перетащи кадры — с указанием автора'}
              </span>
            </span>
          </button>
        </div>
      </section>

      {/* 2. Owner Moderation Queue */}
      {isOwner && pendingBatches.length > 0 && (
        <section
          className="relative rounded-[20px] border p-4 md:p-5 space-y-4 overflow-hidden"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
              <span>Ожидают проверки</span>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-mono"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {pendingPhotos.length}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {pendingBatches.map(([batchId, batchPhotos]) => {
              const first = batchPhotos[0];
              const authorHref = normalizeUrl(first.photographerLink);
              return (
                <div
                  key={batchId}
                  className="rounded-2xl border p-3.5 space-y-3"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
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
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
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

      {/* 3. Filter & Controls Bar */}
      {photos.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
            {/* Search */}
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
                placeholder="Поиск по фотографу, событию, дате или подписи..."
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

            {/* Sort & Grouping Toggles */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <div
                className="inline-flex items-center p-1 rounded-full border"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <button
                  type="button"
                  onClick={() => setSortMode('newest')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                  style={
                    sortMode === 'newest'
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--muted)' }
                  }
                >
                  <Clock className="w-3 h-3" />
                  <span>Новые</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('taken')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                  style={
                    sortMode === 'taken'
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--muted)' }
                  }
                >
                  <Calendar className="w-3 h-3" />
                  <span>По съёмке</span>
                </button>
              </div>

              {eventsWithCounts.length > 0 && (
                <div
                  className="inline-flex items-center p-1 rounded-full border"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => setGroupMode('masonry')}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                    style={
                      groupMode === 'masonry'
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { color: 'var(--muted)' }
                    }
                  >
                    <LayoutGrid className="w-3 h-3" />
                    <span>Сетка</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupMode('events')}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                    style={
                      groupMode === 'events'
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { color: 'var(--muted)' }
                    }
                  >
                    <Layers className="w-3 h-3" />
                    <span>По ивентам</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Event & Photographer Filter Chips */}
          {(eventsWithCounts.length > 0 || photographers.length >= 2) && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {eventsWithCounts.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectEventId('')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border whitespace-nowrap cursor-pointer transition-colors"
                    style={
                      selectedEventId === ''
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
                    <span>Все события</span>
                    <span className="text-[10px] font-mono opacity-75">{photos.length}</span>
                  </button>

                  {eventsWithCounts.map(({ event, count }) => {
                    const active = selectedEventId === event.id;
                    return (
                      <button
                        key={event.id}
                        type="button"
                        onClick={() => onSelectEventId(active ? '' : event.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border whitespace-nowrap cursor-pointer transition-colors"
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
                        <Calendar className="w-3 h-3 opacity-70" />
                        <span>{event.title}</span>
                        <span className="text-[10px] font-mono opacity-75">{count}</span>
                      </button>
                    );
                  })}
                </>
              )}

              {eventsWithCounts.length > 0 && photographers.length >= 2 && (
                <span className="w-px h-5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />
              )}

              {photographers.length >= 2 &&
                photographers.slice(0, 12).map((auth) => {
                  const active = selectedAuthor.toLocaleLowerCase('ru-RU') === auth.name.toLocaleLowerCase('ru-RU');
                  return (
                    <button
                      key={auth.name}
                      type="button"
                      onClick={() => setSelectedAuthor(active ? '' : auth.name)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border whitespace-nowrap cursor-pointer transition-colors"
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
                      <Camera className="w-3 h-3 opacity-70" />
                      <span>{auth.name}</span>
                      <span className="text-[10px] font-mono opacity-75">{auth.count}</span>
                    </button>
                  );
                })}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    onSelectEventId('');
                    setSelectedAuthor('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs whitespace-nowrap cursor-pointer hover:underline"
                  style={{ color: 'var(--muted)' }}
                >
                  <X className="w-3 h-3" />
                  <span>Сбросить</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. Gallery Grid / Grouped By Events / Empty State */}
      <div ref={gridWrapRef} className="w-full">
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-[20px] border animate-pulse"
                style={{
                  height: i % 3 === 0 ? '260px' : i % 3 === 1 ? '340px' : '290px',
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                }}
              />
            ))}
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div
            className="rounded-[24px] border py-16 px-6 flex flex-col items-center text-center gap-3.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <span
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {hasActiveFilters ? 'По этим фильтрам ничего не нашлось' : 'Пока здесь нет фотографий'}
              </div>
              <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--muted)' }}>
                {hasActiveFilters
                  ? 'Попробуй очистить поиск или выбрать другое событие и фотографа.'
                  : isOwner
                    ? 'Перетащи сюда кадры с собой или нажми кнопку ниже — они сразу появятся в галерее.'
                    : 'Если ты снимал меня на прогулке или ивенте — закинь кадры сюда, я обязательно укажу тебя как автора.'}
              </p>
            </div>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  onSelectEventId('');
                  setSelectedAuthor('');
                }}
                className="px-4 py-2 rounded-full border text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              >
                Сбросить фильтры
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenSubmit()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isOwner ? 'Добавить первые фото' : 'Прислать первое фото'}</span>
              </button>
            )}
          </div>
        ) : groupMode === 'events' ? (
          <div className="space-y-8">
            {groupedByEvent.map((group) => {
              const cols = distributeMasonry(group.items, colCount);
              return (
                <section key={group.key} className="space-y-3.5">
                  <div className="flex items-baseline justify-between gap-3 border-b pb-2.5" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                      <h2 className="text-sm sm:text-base font-semibold truncate" style={{ color: 'var(--text)' }}>
                        {group.title}
                      </h2>
                      {group.dateLabel && (
                        <span className="text-xs hidden sm:inline shrink-0" style={{ color: 'var(--muted)' }}>
                          · {group.dateLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-mono shrink-0" style={{ color: 'var(--muted)' }}>
                      {group.items.length} {plural(group.items.length, 'кадр', 'кадра', 'кадров')}
                    </span>
                  </div>
                  <div
                    className="grid gap-3.5 items-start"
                    style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
                  >
                    {cols.map((col, colIdx) => (
                      <div key={colIdx} className="space-y-3.5 min-w-0">
                        {col.map(({ photo, index }) => renderPhotoCard(photo, group.items, index))}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div
            className="grid gap-3.5 items-start"
            style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          >
            {masonryColumns.map((col, colIdx) => (
              <div key={colIdx} className="space-y-3.5 min-w-0">
                {col.map(({ photo, index }) => renderPhotoCard(photo, filteredPhotos, index))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Lightbox Viewer (with mobile touch swipe + keyboard + owner edit) */}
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
                if (delta > 50 && viewerIdx > 0) {
                  setViewerIdx((i) => i - 1);
                } else if (delta < -50 && viewerIdx < viewerList.length - 1) {
                  setViewerIdx((i) => i + 1);
                }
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
