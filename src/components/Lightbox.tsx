import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  Info,
  Link2Off,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  MoreHorizontal,
  PawPrint,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { CustomSelect } from './CustomSelect';
import { MapPicker } from './MapPicker';
import { useConfirm } from './ConfirmDialog';
import { isEditableTarget } from '../utils/keyboard';
import type { Album, Photo, PhotoSubjectDetection } from '../../shared/types';

interface LightboxProps {
  photos: Photo[];
  currentPhoto: Photo | null;
  albums: Album[];
  theme: 'dark' | 'light';
  isOwner: boolean;
  allowDownload?: boolean;
  allowMetadata?: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onSharePhoto: (photo: Photo) => Promise<void>;
  onRevokeShare: (photo: Photo) => Promise<void>;
  onCopyPhoto: (photo: Photo) => Promise<void>;
  onCreateAlbum: (payload: { name: string; description: string; isPrivate: boolean }) => Promise<Album>;
  onUpdatePhoto: (
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      albumId: string | null;
      place: string;
      isFavorite: boolean;
      isPrivate: boolean;
      lat: number | null;
      lng: number | null;
    }>
  ) => Promise<void>;
  onSetAlbumCover: (albumId: string, photoId: string) => Promise<void>;
  onDeletePhoto: (id: string) => Promise<void>;
  onToggleLike?: (photo: Photo) => void;
  onFindSimilar?: (photo: Photo) => void;
  onOpenSubject?: (clusterId: string) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 5;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Без даты';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Без даты';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatAspect(w: number, h: number): string {
  if (!w || !h) return '';
  const r = w / h;
  const known: Array<[number, string]> = [
    [16 / 9, '16:9'],
    [3 / 2, '3:2'],
    [4 / 3, '4:3'],
    [5 / 4, '5:4'],
    [1, '1:1'],
    [4 / 5, '4:5'],
    [3 / 4, '3:4'],
    [2 / 3, '2:3'],
    [9 / 16, '9:16'],
  ];
  for (const [val, label] of known) {
    if (Math.abs(r - val) < 0.04) return label;
  }
  return r >= 1 ? `${r.toFixed(2)}:1` : `1:${(1 / r).toFixed(2)}`;
}

export function Lightbox({
  photos,
  currentPhoto,
  albums,
  theme,
  isOwner,
  allowDownload = true,
  allowMetadata = true,
  onClose,
  onNavigate,
  onSharePhoto,
  onRevokeShare,
  onCopyPhoto,
  onCreateAlbum,
  onUpdatePhoto,
  onSetAlbumCover,
  onDeletePhoto,
  onToggleLike,
  onFindSimilar,
  onOpenSubject,
}: LightboxProps) {
  const confirm = useConfirm();
  const index = currentPhoto ? photos.findIndex((p) => p.id === currentPhoto.id) : -1;
  const photo = currentPhoto;

  const [infoOpen, setInfoOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [detectedSubjects, setDetectedSubjects] = useState<PhotoSubjectDetection[]>([]);
  const [hoveredSubjectId, setHoveredSubjectId] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [imgNatSize, setImgNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Inline album creation inside edit form
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumPrivate, setNewAlbumPrivate] = useState(false);

  // Map picker visibility inside edit form
  const [editMapOpen, setEditMapOpen] = useState(false);

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [loadedMediumUrl, setLoadedMediumUrl] = useState<string | null>(null);
  const [loadedOriginalUrl, setLoadedOriginalUrl] = useState<string | null>(null);
  const [loadingOriginalUrl, setLoadingOriginalUrl] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const movedDuringDrag = useRef(false);
  const touchStartX = useRef<number | null>(null);
  const pinchStartRef = useRef<{ dist: number; scale: number; midX: number; midY: number } | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [place, setPlace] = useState('');
  const [albumId, setAlbumId] = useState<string>('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  const clampOffset = useCallback(
    (x: number, y: number, targetScale: number): { x: number; y: number } => {
      if (targetScale <= 1.001) return { x: 0, y: 0 };
      const stage = stageRef.current;
      if (!stage) return { x: 0, y: 0 };

      const stageW = stage.clientWidth;
      const stageH = stage.clientHeight;
      if (stageW <= 0 || stageH <= 0) return { x: 0, y: 0 };

      const natW = imgRef.current?.naturalWidth || photo?.width || stageW;
      const natH = imgRef.current?.naturalHeight || photo?.height || stageH;
      const imgRatio = natW / natH;
      const stageRatio = stageW / stageH;

      let baseW: number;
      let baseH: number;
      if (imgRatio > stageRatio) {
        baseW = stageW;
        baseH = stageW / imgRatio;
      } else {
        baseH = stageH;
        baseW = stageH * imgRatio;
      }

      const maxX = Math.max(0, (baseW * targetScale - stageW) / 2);
      const maxY = Math.max(0, (baseH * targetScale - stageH) / 2);

      return {
        x: clamp(x, -maxX, maxX),
        y: clamp(y, -maxY, maxY),
      };
    },
    [photo?.width, photo?.height]
  );

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const zoomToPoint = useCallback(
    (nextScaleRaw: number, clientX?: number, clientY?: number) => {
      const nextScale = Number(clamp(nextScaleRaw, MIN_SCALE, MAX_SCALE).toFixed(3));
      if (nextScale <= 1.001) {
        setScale(1);
        setOffset({ x: 0, y: 0 });
        return;
      }

      const stage = stageRef.current;
      setScale((prevScale) => {
        if (stage && clientX !== undefined && clientY !== undefined) {
          const rect = stage.getBoundingClientRect();
          const cx = clientX - (rect.left + rect.width / 2);
          const cy = clientY - (rect.top + rect.height / 2);
          const ratio = nextScale / prevScale;
          setOffset((prev) =>
            clampOffset(cx - (cx - prev.x) * ratio, cy - (cy - prev.y) * ratio, nextScale)
          );
        } else {
          setOffset((prev) => clampOffset(prev.x, prev.y, nextScale));
        }
        return nextScale;
      });
    },
    [clampOffset]
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !photo) return;
    const syncSize = () => {
      setStageSize({ w: stage.clientWidth, h: stage.clientHeight });
      setOffset((prev) => clampOffset(prev.x, prev.y, scale));
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [photo, scale, infoOpen, clampOffset]);

  const renderedRect = useMemo(() => {
    if (!photo || stageSize.w <= 0 || stageSize.h <= 0) return null;
    const natW = imgNatSize.w || photo.width || stageSize.w;
    const natH = imgNatSize.h || photo.height || stageSize.h;
    if (natW <= 0 || natH <= 0) return null;
    const imgRatio = natW / natH;
    const stageRatio = stageSize.w / stageSize.h;
    if (imgRatio > stageRatio) {
      return { w: stageSize.w, h: stageSize.w / imgRatio };
    }
    return { w: stageSize.h * imgRatio, h: stageSize.h };
  }, [photo, stageSize.w, stageSize.h, imgNatSize.w, imgNatSize.h]);

  useEffect(() => {
    if (!photo) return;
    setImgNatSize({ w: 0, h: 0 });
    setLoadedOriginalUrl(null);
    setLoadingOriginalUrl(null);
    setEditing(false);
    setMobileMenuOpen(false);
    setCreatingAlbum(false);
    setEditMapOpen(false);
    resetZoom();
    setTitle(photo.title);
    setDescription(photo.description);
    setPlace(photo.place);
    setAlbumId(photo.albumId || '');
    setCoords(photo.lat !== null && photo.lng !== null ? { lat: photo.lat, lng: photo.lng } : null);

    if (index >= 0) {
      const preloadUrls = [photos[index - 1]?.mediumUrl, photos[index + 1]?.mediumUrl].filter(Boolean) as string[];
      for (const url of preloadUrls) {
        const img = new window.Image();
        img.src = url;
      }
    }
  }, [photo?.id, index, photos, resetZoom]);

  useEffect(() => {
    if (!currentPhoto) {
      setInfoOpen(false);
      resetZoom();
      return;
    }
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevOverflow;
    };
  }, [currentPhoto, resetZoom]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !photo) return;

    function handleWheel(e: WheelEvent) {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0016);
      setScale((prevScale) => {
        const nextScale = Number(clamp(prevScale * factor, MIN_SCALE, MAX_SCALE).toFixed(3));
        if (nextScale <= 1.001) {
          setOffset({ x: 0, y: 0 });
          return 1;
        }
        const rect = el!.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        const ratio = nextScale / prevScale;
        setOffset((prev) =>
          clampOffset(cx - (cx - prev.x) * ratio, cy - (cy - prev.y) * ratio, nextScale)
        );
        return nextScale;
      });
    }

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [photo, clampOffset]);

  useEffect(() => {
    if (!photo) return;
    function onKeyDown(e: KeyboardEvent) {
      // If another modal (e.g. ConfirmDialog, ShareModal, ShortcutsModal) is open above Lightbox, let it handle keys
      if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;

      const inInput = isEditableTarget(e.target);

      if (e.key === 'Escape') {
        e.preventDefault();
        if (editing) {
          setEditing(false);
        } else if (scale > 1) {
          resetZoom();
        } else if (infoOpen) {
          setInfoOpen(false);
        } else {
          onClose();
        }
        return;
      }
      if (inInput) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const zoomed = scale > 1.01;
      const panStep = 120;

      if (zoomed) {
        if (e.key === 'ArrowLeft' || e.code === 'KeyA') {
          e.preventDefault();
          setOffset((prev) => clampOffset(prev.x + panStep, prev.y, scale));
          return;
        }
        if (e.key === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault();
          setOffset((prev) => clampOffset(prev.x - panStep, prev.y, scale));
          return;
        }
        if (e.key === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          setOffset((prev) => clampOffset(prev.x, prev.y + panStep, scale));
          return;
        }
        if (e.key === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          setOffset((prev) => clampOffset(prev.x, prev.y - panStep, scale));
          return;
        }
      }

      if ((e.key === 'ArrowLeft' || e.code === 'KeyA') && index > 0) {
        e.preventDefault();
        onNavigate(photos[index - 1].id);
      } else if ((e.key === 'ArrowRight' || e.code === 'KeyD') && index >= 0 && index < photos.length - 1) {
        e.preventDefault();
        onNavigate(photos[index + 1].id);
      } else if (e.key === 'Home' && photos.length > 0 && index > 0) {
        e.preventDefault();
        onNavigate(photos[0].id);
      } else if (e.key === 'End' && photos.length > 0 && index >= 0 && index < photos.length - 1) {
        e.preventDefault();
        onNavigate(photos[photos.length - 1].id);
      } else if (e.code === 'KeyI' && allowMetadata) {
        e.preventDefault();
        setInfoOpen((v) => !v);
      } else if (e.code === 'KeyZ' || e.code === 'Space') {
        e.preventDefault();
        if (scale > 1) resetZoom();
        else zoomToPoint(2.2);
      } else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault();
        zoomToPoint(scale * 1.3);
      } else if (e.key === '-' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        zoomToPoint(scale / 1.3);
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault();
        resetZoom();
      } else if (e.code === 'KeyL' && onToggleLike && photo) {
        e.preventDefault();
        onToggleLike(photo);
      } else if (e.code === 'KeyC' && photo) {
        e.preventDefault();
        void onCopyPhoto(photo);
      } else if (e.code === 'KeyS' && photo) {
        e.preventDefault();
        void onSharePhoto(photo);
      } else if (e.code === 'KeyF' && isOwner && photo) {
        e.preventDefault();
        void onUpdatePhoto(photo.id, { isFavorite: !photo.isFavorite });
      } else if (e.code === 'KeyB' && isOwner && photo) {
        e.preventDefault();
        void onUpdatePhoto(photo.id, { isPrivate: !photo.isPrivate });
      } else if (e.code === 'KeyE' && isOwner && allowMetadata && photo) {
        e.preventDefault();
        setInfoOpen(true);
        setEditing(true);
      } else if (e.key === 'Delete' && isOwner && photo) {
        e.preventDefault();
        void (async () => {
          const ok = await confirm({
            title: `Переместить «${photo.title}» в корзину?`,
            description: 'Фотография будет храниться в корзине 30 дней, после чего удалится автоматически.',
            confirmLabel: 'В корзину',
          });
          if (!ok) return;
          const nextId =
            index >= 0 && index < photos.length - 1
              ? photos[index + 1].id
              : index > 0
                ? photos[index - 1].id
                : null;
          await onDeletePhoto(photo.id);
          if (nextId) onNavigate(nextId);
          else onClose();
        })();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    photo,
    index,
    photos,
    editing,
    scale,
    infoOpen,
    isOwner,
    allowMetadata,
    onClose,
    onNavigate,
    onUpdatePhoto,
    onDeletePhoto,
    onToggleLike,
    onCopyPhoto,
    onSharePhoto,
    confirm,
    clampOffset,
    resetZoom,
    zoomToPoint,
  ]);

  useEffect(() => {
    if (!photo || !allowMetadata) {
      setDetectedSubjects([]);
      setHoveredSubjectId(null);
      return;
    }
    let cancelled = false;
    setHoveredSubjectId(null);
    api
      .getPhotoSubjects(photo.id)
      .then((list) => {
        if (!cancelled) setDetectedSubjects(list);
      })
      .catch(() => {
        if (!cancelled) setDetectedSubjects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [photo?.id, allowMetadata]);

  const wantOriginal = Boolean(photo && scale > 1.01 && allowDownload);

  // Seamlessly preload full-resolution original when zoomed in without blanking the current view
  useEffect(() => {
    if (!photo || !wantOriginal) {
      setLoadingOriginalUrl(null);
      return;
    }
    if (loadedOriginalUrl === photo.originalUrl) {
      setLoadingOriginalUrl(null);
      return;
    }
    let cancelled = false;
    setLoadingOriginalUrl(photo.originalUrl);
    const img = new window.Image();
    img.onload = () => {
      if (cancelled) return;
      setLoadedOriginalUrl(photo.originalUrl);
      setLoadingOriginalUrl(null);
    };
    img.onerror = () => {
      if (cancelled) return;
      setLoadingOriginalUrl(null);
    };
    img.src = photo.originalUrl;
    return () => {
      cancelled = true;
    };
  }, [photo?.id, photo?.originalUrl, wantOriginal, loadedOriginalUrl]);

  if (!photo) return null;

  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < photos.length - 1;
  const isZoomed = scale > 1.01;
  const mediumLoaded = loadedMediumUrl === photo.mediumUrl;
  const originalReady = wantOriginal && loadedOriginalUrl === photo.originalUrl;
  const displaySrc = originalReady ? photo.originalUrl : photo.mediumUrl;
  const isLoadingOriginal = wantOriginal && !originalReady && loadingOriginalUrl === photo.originalUrl;
  const megapixels = photo.width && photo.height ? ((photo.width * photo.height) / 1_000_000).toFixed(1) : null;
  const aspectLabel = formatAspect(photo.width, photo.height);

  const exifTiles = [
    photo.focalLength ? { label: 'Фокусное', value: photo.focalLength } : null,
    photo.aperture ? { label: 'Диафрагма', value: photo.aperture } : null,
    photo.shutterSpeed ? { label: 'Выдержка', value: photo.shutterSpeed } : null,
    photo.iso ? { label: 'ISO', value: String(photo.iso) } : null,
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  async function handleQuickCreateAlbum() {
    if (!newAlbumName.trim()) return;
    const created = await onCreateAlbum({
      name: newAlbumName.trim(),
      description: '',
      isPrivate: newAlbumPrivate,
    });
    setAlbumId(created.id);
    setNewAlbumName('');
    setNewAlbumPrivate(false);
    setCreatingAlbum(false);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!photo || saving) return;
    setSaving(true);
    try {
      await onUpdatePhoto(photo.id, {
        title: title.trim() || photo.title,
        description: description.trim(),
        place: place.trim(),
        albumId: albumId || null,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!photo) return;
    const ok = await confirm({
      title: `Переместить «${photo.title}» в корзину?`,
      description: 'Фотография будет храниться в корзине 30 дней, после чего удалится автоматически.',
      confirmLabel: 'В корзину',
    });
    if (!ok) return;
    const nextTarget = hasNext ? photos[index + 1].id : hasPrev ? photos[index - 1].id : null;
    await onDeletePhoto(photo.id);
    if (nextTarget) onNavigate(nextTarget);
    else onClose();
  }

  function handlePointerDown(e: React.PointerEvent) {
    if (!isZoomed || e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    movedDuringDrag.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    setIsDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      movedDuringDrag.current = true;
    }
    setOffset(clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy, scale));
  }

  function handlePointerUp() {
    dragStartRef.current = null;
    setIsDragging(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black flex text-zinc-100 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
    >
      {/* Full-Viewport Photo Stage */}
      <div className="flex-1 relative flex flex-col min-w-0 min-h-0">
        {/* Top Floating Controls */}
        <div className="absolute top-0 inset-x-0 z-30 h-14 px-3.5 md:px-4 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-none">
          <div className="flex items-center gap-2.5 min-w-0 pointer-events-auto">
            <button
              type="button"
              onClick={onClose}
              aria-label="Назад"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-xs font-medium text-white cursor-pointer transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Назад</span>
            </button>
            <span className="text-sm font-medium text-white truncate drop-shadow">{photo.title}</span>
            {isZoomed && (
              <button
                type="button"
                onClick={resetZoom}
                title="Сбросить масштаб"
                className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-mono text-white cursor-pointer shrink-0 transition-colors"
              >
                {Math.round(scale * 100)}%
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto shrink-0 relative">
            {/* Guest & owner like button with live counter */}
            {onToggleLike && (
              <button
                type="button"
                onClick={() => onToggleLike(photo)}
                title={photo.likedByMe ? 'Убрать лайк' : 'Нравится'}
                aria-label="Нравится"
                aria-pressed={photo.likedByMe}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full backdrop-blur-md border text-xs font-medium cursor-pointer transition-colors"
                style={
                  photo.likedByMe
                    ? {
                        backgroundColor: 'var(--accent)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }
                    : {
                        backgroundColor: 'rgba(0, 0, 0, 0.55)',
                        borderColor: 'rgba(255, 255, 255, 0.15)',
                        color: '#e4e4e7',
                      }
                }
              >
                <ThumbsUp className="w-3.5 h-3.5" fill={photo.likedByMe ? 'currentColor' : 'none'} />
                {photo.likesCount > 0 && <span className="tabular-nums">{photo.likesCount}</span>}
              </button>
            )}

            {/* Desktop full action bar */}
            <button
              type="button"
              onClick={() => void onSharePhoto(photo)}
              title="Поделиться"
              aria-label="Поделиться"
              className="hidden sm:flex w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 items-center justify-center text-zinc-200 cursor-pointer transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void onCopyPhoto(photo)}
              title="Копировать"
              aria-label="Копировать"
              className="hidden sm:flex w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 items-center justify-center text-zinc-200 cursor-pointer transition-colors"
            >
              <Copy className="w-4 h-4" />
            </button>

            {allowDownload && (
              <a
                href={photo.originalUrl}
                download={`${photo.title}.jpg`}
                title="Скачать"
                aria-label="Скачать"
                className="hidden sm:flex w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 items-center justify-center text-zinc-200 transition-colors"
              >
                <Download className="w-4 h-4" />
              </a>
            )}

            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={() => void onUpdatePhoto(photo.id, { isFavorite: !photo.isFavorite })}
                  title={photo.isFavorite ? 'Убрать из избранного' : 'В избранное'}
                  aria-label="Избранное"
                  className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer transition-colors"
                  style={{ color: photo.isFavorite ? '#f43f5e' : '#e4e4e7' }}
                >
                  <Heart className="w-4 h-4" fill={photo.isFavorite ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  onClick={() => void onUpdatePhoto(photo.id, { isPrivate: !photo.isPrivate })}
                  title={photo.isPrivate ? 'Сделать публичным' : 'Перенести в скрытое'}
                  aria-label={photo.isPrivate ? 'Сделать публичным' : 'Перенести в скрытое'}
                  className="hidden sm:flex w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 items-center justify-center cursor-pointer transition-colors"
                  style={{ color: photo.isPrivate ? '#fda4af' : '#e4e4e7' }}
                >
                  {photo.isPrivate ? <Lock className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                </button>
              </>
            )}

            {onFindSimilar && (
              <button
                type="button"
                onClick={() => onFindSimilar(photo)}
                title="Найти похожие фото и сьюты"
                aria-label="Найти похожие"
                className="hidden sm:flex w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 items-center justify-center text-zinc-200 cursor-pointer transition-colors"
              >
                <Sparkles className="w-4 h-4" />
              </button>
            )}

            {allowMetadata && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setInfoOpen((v) => !v);
                }}
                title="Информация"
                aria-label="Информация о фото"
                aria-pressed={infoOpen}
                className={`w-9 h-9 rounded-full backdrop-blur-md border flex items-center justify-center cursor-pointer transition-colors ${
                  infoOpen
                    ? 'bg-white text-black border-white'
                    : 'bg-black/55 hover:bg-black/80 text-zinc-200 border-white/15'
                }`}
              >
                <Info className="w-4 h-4" />
              </button>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                title="В корзину"
                aria-label="Переместить в корзину"
                className="hidden sm:flex w-9 h-9 rounded-full bg-black/55 hover:bg-rose-950/90 backdrop-blur-md border border-rose-500/35 items-center justify-center text-rose-300 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            {/* Mobile overflow menu button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Ещё действия"
              aria-expanded={mobileMenuOpen}
              className="sm:hidden w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center text-zinc-200 cursor-pointer transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {mobileMenuOpen && (
              <div className="sm:hidden absolute right-0 top-11 w-56 rounded-2xl border border-white/15 bg-[#14161b]/95 backdrop-blur-xl p-1.5 shadow-2xl z-50 space-y-0.5 animate-fade-in">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void onSharePhoto(photo);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs text-zinc-100 hover:bg-white/10 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-zinc-400" />
                  <span>Поделиться</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void onCopyPhoto(photo);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs text-zinc-100 hover:bg-white/10 cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-zinc-400" />
                  <span>Копировать</span>
                </button>
                {allowDownload && (
                  <a
                    href={photo.originalUrl}
                    download={`${photo.title}.jpg`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs text-zinc-100 hover:bg-white/10"
                  >
                    <Download className="w-4 h-4 text-zinc-400" />
                    <span>Скачать оригинал</span>
                  </a>
                )}
                {onFindSimilar && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onFindSimilar(photo);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs text-zinc-100 hover:bg-white/10 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-zinc-400" />
                    <span>Найти похожие</span>
                  </button>
                )}
                {isOwner && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void onUpdatePhoto(photo.id, { isPrivate: !photo.isPrivate });
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs text-zinc-100 hover:bg-white/10 cursor-pointer"
                    >
                      {photo.isPrivate ? (
                        <Globe className="w-4 h-4 text-zinc-400" />
                      ) : (
                        <Lock className="w-4 h-4 text-zinc-400" />
                      )}
                      <span>{photo.isPrivate ? 'Сделать публичным' : 'Перенести в скрытое'}</span>
                    </button>
                    <div className="my-1 h-px bg-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void handleDelete();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Переместить в корзину</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Full-Area Interactive Photo Canvas */}
        <div
          ref={stageRef}
          className="w-full h-full relative flex items-center justify-center overflow-hidden select-none touch-none"
          style={{ cursor: isZoomed ? (isDragging ? 'grabbing' : 'grab') : 'default' }}
          onClick={(e) => {
            if (movedDuringDrag.current) {
              movedDuringDrag.current = false;
              return;
            }
            if (e.target === stageRef.current && !isZoomed) {
              onClose();
            }
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              touchStartX.current = null;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pinchStartRef.current = {
                dist: Math.hypot(dx, dy) || 1,
                scale,
                midX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
                midY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
              };
              return;
            }
            if (isZoomed) return;
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchStartRef.current) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy) || 1;
              const nextScale = pinchStartRef.current.scale * (dist / pinchStartRef.current.dist);
              zoomToPoint(nextScale, pinchStartRef.current.midX, pinchStartRef.current.midY);
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pinchStartRef.current = null;
            }
            if (touchStartX.current === null || isZoomed) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
            const dx = endX - touchStartX.current;
            touchStartX.current = null;
            if (dx > 55 && hasPrev) onNavigate(photos[index - 1].id);
            else if (dx < -55 && hasNext) onNavigate(photos[index + 1].id);
          }}
        >
          {hasPrev && !isZoomed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate(photos[index - 1].id);
              }}
              aria-label="Предыдущее фото"
              className="absolute left-3 md:left-5 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          {/* Instant cached thumbnail backdrop while medium image loads */}
          {!mediumLoaded && photo.thumbUrl && (
            <img
              src={photo.thumbUrl}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="pointer-events-none absolute inset-0 w-full h-full object-contain blur-[6px] opacity-60 scale-[1.01]"
            />
          )}

          {/* Centered loading spinner while main photo loads */}
          {!mediumLoaded && (
            <div
              role="status"
              aria-label="Загрузка фото"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
            >
              <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-md border border-white/15 shadow-2xl flex items-center justify-center text-white">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            </div>
          )}

          {/* Subtle badge when upgrading to full original resolution on zoom */}
          {mediumLoaded && isLoadingOriginal && (
            <div
              role="status"
              aria-label="Загрузка оригинала"
              className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs text-zinc-100 shadow-lg"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Загрузка оригинала…</span>
            </div>
          )}

          <img
            key={photo.id}
            ref={(el) => {
              imgRef.current = el;
              if (el && el.complete && el.naturalWidth > 0 && loadedMediumUrl !== photo.mediumUrl) {
                setLoadedMediumUrl(photo.mediumUrl);
              }
            }}
            src={displaySrc}
            alt={photo.title}
            draggable={false}
            onLoad={(e) => {
              const el = e.currentTarget;
              setLoadedMediumUrl(photo.mediumUrl);
              if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                setImgNatSize({ w: el.naturalWidth, h: el.naturalHeight });
              }
            }}
            onError={() => {
              setLoadedMediumUrl(photo.mediumUrl);
            }}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (isZoomed) resetZoom();
              else zoomToPoint(2.4, e.clientX, e.clientY);
            }}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: isDragging ? 'none' : 'transform 120ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms ease-out',
            }}
            className={`w-full h-full object-contain will-change-transform ${
              mediumLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Detected Face / Fursuit Head Bounding Box Overlay (synced with rendered image + zoom/pan) */}
          {mediumLoaded && detectedSubjects.length > 0 && renderedRect && (
            <div
              className="absolute pointer-events-none z-10 will-change-transform"
              style={{
                width: renderedRect.w,
                height: renderedRect.h,
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                transition: isDragging ? 'none' : 'transform 120ms cubic-bezier(0.2, 0, 0, 1)',
              }}
            >
              {detectedSubjects
                .filter((sub) => infoOpen || Boolean(sub.clusterId && sub.clusterName?.trim()))
                .map((sub) => {
                  const isActive = hoveredSubjectId === sub.id;
                  const anotherActive = hoveredSubjectId !== null && !isActive;
                  const label = sub.clusterName?.trim() || 'Персонаж';
                  const canOpen = Boolean(sub.clusterId && onOpenSubject);
                  const placeAbove = sub.box.y + sub.box.h > 0.84;
                  const centerX = sub.box.x + sub.box.w / 2;
                  const horizAlign =
                    centerX < 0.16 ? 'left-0' : centerX > 0.84 ? 'right-0' : 'left-1/2 -translate-x-1/2';
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      aria-label={canOpen ? `Открыть ${label}` : label}
                      onMouseEnter={() => setHoveredSubjectId(sub.id)}
                      onMouseLeave={() => setHoveredSubjectId((cur) => (cur === sub.id ? null : cur))}
                      onFocus={() => setHoveredSubjectId(sub.id)}
                      onBlur={() => setHoveredSubjectId((cur) => (cur === sub.id ? null : cur))}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (sub.clusterId && onOpenSubject) {
                          onOpenSubject(sub.clusterId);
                        }
                      }}
                      className={`absolute rounded-xl transition-all duration-150 focus:outline-none ${
                        isZoomed
                          ? 'pointer-events-none'
                          : canOpen
                            ? 'pointer-events-auto cursor-pointer'
                            : 'pointer-events-auto cursor-default'
                      } ${
                        isActive
                          ? 'border-2 border-sky-400/95 bg-sky-400/10 shadow-[0_0_22px_rgba(56,189,248,0.45)] z-20'
                          : infoOpen
                            ? anotherActive
                              ? 'border border-white/25 opacity-25'
                              : 'border border-white/45 shadow-[0_0_0_1px_rgba(0,0,0,0.4)] hover:border-sky-400'
                            : 'border-2 border-transparent bg-transparent'
                      }`}
                      style={{
                        left: `${sub.box.x * 100}%`,
                        top: `${sub.box.y * 100}%`,
                        width: `${sub.box.w * 100}%`,
                        height: `${sub.box.h * 100}%`,
                      }}
                    >
                      {isActive && (
                        <span
                          className={`absolute ${horizAlign} ${
                            placeAbove ? 'bottom-full mb-2' : 'top-full mt-2'
                          } inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-zinc-950/90 text-white border border-sky-400/50 backdrop-blur-md shadow-xl`}
                        >
                          {sub.cropUrl && (
                            <img
                              src={sub.cropUrl}
                              alt=""
                              className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-white/20"
                            />
                          )}
                          <span className={sub.cropUrl ? '' : 'pl-1.5'}>{label}</span>
                          {canOpen && <ArrowUpRight className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          )}

          {hasNext && !isZoomed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate(photos[index + 1].id);
              }}
              aria-label="Следующее фото"
              className="absolute right-3 md:right-5 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Rich Structured Photo Info & Owner Edit Panel */}
      {infoOpen && allowMetadata && (
        <aside className="fyr-drawer-right fixed inset-x-0 bottom-0 md:static md:w-96 shrink-0 z-40 rounded-t-3xl md:rounded-none border-t md:border-t-0 md:border-l border-zinc-800 bg-[#14161b]/98 backdrop-blur-xl p-5 pb-safe overflow-y-auto space-y-4 max-h-[68vh] md:max-h-none shadow-2xl md:shadow-none">
          <div className="md:hidden w-10 h-1 rounded-full bg-white/20 mx-auto -mt-1 mb-1" />
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white leading-snug break-words">{photo.title}</h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {photo.albumName && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-800/90 text-[11px] text-zinc-300">
                    <FolderOpen className="w-3 h-3 text-zinc-400" />
                    <span>{photo.albumName}</span>
                  </span>
                )}
                {isOwner && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] ${
                      photo.isPrivate ? 'bg-rose-500/15 text-rose-300' : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {photo.isPrivate ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                    <span>{photo.isPrivate ? 'Приватное' : 'Публичное'}</span>
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {isOwner && !editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Править</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                aria-label="Скрыть панель информации"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {editing && isOwner ? (
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Название</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-zinc-400"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Описание</span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-zinc-400 resize-none"
                />
              </label>

              {/* Album selector + inline new album */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-400">Альбом</span>
                  <button
                    type="button"
                    onClick={() => setCreatingAlbum((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{creatingAlbum ? 'Список' : 'Новый альбом'}</span>
                  </button>
                </div>

                {creatingAlbum ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={newAlbumName}
                      onChange={(e) => setNewAlbumName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleQuickCreateAlbum();
                        }
                      }}
                      placeholder="Название альбома"
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-zinc-400"
                    />
                    <button
                      type="button"
                      onClick={() => setNewAlbumPrivate((v) => !v)}
                      title="Приватный"
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${
                        newAlbumPrivate
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!newAlbumName.trim()}
                      onClick={() => void handleQuickCreateAlbum()}
                      className="px-2.5 py-1.5 rounded-xl bg-white text-black text-xs font-medium cursor-pointer disabled:opacity-45"
                    >
                      Ок
                    </button>
                  </div>
                ) : (
                  <CustomSelect
                    value={albumId}
                    onChange={setAlbumId}
                    variant="field"
                    fullWidth
                    darkSurface
                    ariaLabel="Альбом"
                    options={[
                      { value: '', label: 'Без альбома' },
                      ...albums.map((a) => ({
                        value: a.id,
                        label: `${a.name}${a.isPrivate ? ' (приватный)' : ''}`,
                      })),
                    ]}
                  />
                )}
              </div>

              {/* Place + Interactive Map Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-400">Место съёмки</span>
                  <div className="flex items-center gap-2">
                    {coords && (
                      <button
                        type="button"
                        onClick={() => setCoords(null)}
                        className="text-[11px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)} ×
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditMapOpen((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>{editMapOpen ? 'Скрыть карту' : 'На карте'}</span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Город или локация"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-zinc-400"
                />
                {editMapOpen && (
                  <MapPicker
                    lat={coords?.lat ?? null}
                    lng={coords?.lng ?? null}
                    theme="dark"
                    heightClass="h-44"
                    onChange={(next) => setCoords(next)}
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3 py-1.5 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Сохраняю...' : 'Сохранить'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3.5">
              {photo.description && (
                <p className="text-xs text-zinc-300 leading-relaxed">{photo.description}</p>
              )}

              {/* Camera & EXIF Visual Card */}
              {(photo.camera || photo.lens || exifTiles.length > 0) && (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/65 p-3.5 space-y-3">
                  {(photo.camera || photo.lens) && (
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-zinc-800 flex items-center justify-center shrink-0">
                        <Camera className="w-4 h-4 text-zinc-300" />
                      </div>
                      <div className="min-w-0">
                        {photo.camera && (
                          <div className="text-xs font-semibold text-white truncate">{photo.camera}</div>
                        )}
                        {photo.lens && (
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5">{photo.lens}</div>
                        )}
                      </div>
                    </div>
                  )}

                  {exifTiles.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {exifTiles.map((tile) => (
                        <div
                          key={tile.label}
                          className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 px-2.5 py-2"
                        >
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                            {tile.label}
                          </div>
                          <div className="text-xs font-mono font-medium text-zinc-100 mt-0.5">
                            {tile.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Detected Fursuits / People on this photo */}
              {detectedSubjects.length > 0 && (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/65 p-3 space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                    <PawPrint className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>На фото</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detectedSubjects.map((sub) => {
                      const isActive = hoveredSubjectId === sub.id;
                      return (
                        <div
                          key={sub.id}
                          onMouseEnter={() => setHoveredSubjectId(sub.id)}
                          onMouseLeave={() => setHoveredSubjectId((cur) => (cur === sub.id ? null : cur))}
                          className={`inline-flex items-center gap-1 rounded-full border transition-colors ${
                            isActive
                              ? 'border-sky-400/80 bg-sky-500/15 text-white'
                              : 'border-zinc-800 bg-zinc-950/75 hover:border-zinc-600'
                          }`}
                        >
                          <button
                            type="button"
                            onFocus={() => setHoveredSubjectId(sub.id)}
                            onBlur={() => setHoveredSubjectId((cur) => (cur === sub.id ? null : cur))}
                            onClick={() => {
                              if (sub.clusterId && onOpenSubject) {
                                onOpenSubject(sub.clusterId);
                              }
                            }}
                            className={`inline-flex items-center gap-2 pl-1 py-1 cursor-pointer ${
                              isOwner ? 'pr-1' : 'pr-2.5'
                            }`}
                          >
                            <img src={sub.cropUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                            <span className="text-xs text-zinc-200 max-w-[120px] truncate">
                              {sub.clusterName || 'Персонаж'}
                            </span>
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              title="Удалить этот кроп"
                              aria-label="Удалить этот кроп"
                              onClick={(e) => {
                                e.stopPropagation();
                                void (async () => {
                                  try {
                                    await api.deleteDetection(sub.id);
                                    setDetectedSubjects((prev) => prev.filter((item) => item.id !== sub.id));
                                    setHoveredSubjectId((cur) => (cur === sub.id ? null : cur));
                                  } catch {
                                    // ignore
                                  }
                                })();
                              }}
                              className="w-6 h-6 mr-1 rounded-full flex items-center justify-center text-zinc-400 hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Location + Embedded Mini-Map */}
              {(photo.place || (photo.lat !== null && photo.lng !== null)) && (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/65 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 text-xs text-zinc-200">
                      <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate font-medium">{photo.place || 'Координаты съёмки'}</span>
                    </div>
                    {photo.lat !== null && photo.lng !== null && (
                      <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                        {photo.lat.toFixed(4)}, {photo.lng.toFixed(4)}
                      </span>
                    )}
                  </div>
                  {photo.lat !== null && photo.lng !== null && (
                    <MapPicker
                      lat={photo.lat}
                      lng={photo.lng}
                      theme={theme === 'light' ? 'dark' : 'dark'}
                      readOnly
                      heightClass="h-36"
                    />
                  )}
                </div>
              )}

              {/* Date & Image Dimensions */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/65 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 text-zinc-300">
                  <span className="inline-flex items-center gap-2 text-zinc-400">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Дата</span>
                  </span>
                  <span className="text-right text-zinc-100">{formatDate(photo.takenAt || photo.createdAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-zinc-300">
                  <span className="inline-flex items-center gap-2 text-zinc-400">
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Размер</span>
                  </span>
                  <span className="font-mono text-[11px] text-zinc-100">
                    {photo.width} × {photo.height}
                    {megapixels ? ` · ${megapixels} МП` : ''}
                    {aspectLabel ? ` · ${aspectLabel}` : ''}
                  </span>
                </div>
              </div>

              {isOwner && (
                <div className="space-y-2 pt-1">
                  {photo.albumId && (
                    <button
                      type="button"
                      onClick={() => void onSetAlbumCover(photo.albumId!, photo.id)}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-700 bg-zinc-800/70 hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Сделать обложкой альбома</span>
                    </button>
                  )}
                  {photo.isPrivate && photo.shareToken && (
                    <button
                      type="button"
                      onClick={() => void onRevokeShare(photo)}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-700 bg-zinc-800/70 hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                      <span>Отозвать ссылку доступа</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
