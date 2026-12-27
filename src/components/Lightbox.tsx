import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link2Off, Loader2, Lock, MapPin, Pencil, Plus, Image as ImageIcon, X } from 'lucide-react';
import { api } from '../api';
import { Icon, type IconName } from './m3/Icon';
import { Shape, type ShapeName } from './m3/shapes';
import { reducedMotion } from './m3/motion';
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

/** Параметры съёмки в макете лежат на фигурах разного цвета. */
const EXIF_LOOK: Array<{ shape: ShapeName; hover: ShapeName; style: CSSProperties }> = [
  { shape: 'flower', hover: 'cookie9', style: { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' } },
  { shape: 'sunny', hover: 'verySunny', style: { background: 'var(--md-tertiary)', color: 'var(--md-surface)' } },
  { shape: 'oval', hover: 'circle', style: { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' } },
  { shape: 'cookie4', hover: 'clover', style: { background: 'var(--md-surface-container-highest)', color: 'var(--md-on-surface)' } },
];
const FACE_SHAPES: Array<[ShapeName, ShapeName]> = [
  ['cookie9', 'heart'],
  ['cookie12', 'sunny'],
  ['cookie4', 'cookie7'],
  ['circle', 'flower'],
];

export function Lightbox({
  photos,
  currentPhoto,
  albums,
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
  const [infoPopVisible, setInfoPopVisible] = useState(false);
  useEffect(() => {
    if (infoOpen) {
      setInfoPopVisible(true);
      return;
    }
    const t = window.setTimeout(() => setInfoPopVisible(false), 440);
    return () => window.clearTimeout(t);
  }, [infoOpen]);
  const infoPopIn = infoOpen || infoPopVisible;
  // Одним нажатием по снимку управление прячется, и фото растёт на весь экран
  const [chromeHidden, setChromeHidden] = useState(false);
  const clickTimer = useRef<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [detectedSubjects, setDetectedSubjects] = useState<PhotoSubjectDetection[]>([]);
  const [hoveredSubjectId, setHoveredSubjectId] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  // Размытый фон: прошлый снимок держим под новым, чтобы цвета перетекали
  const [backdrops, setBackdrops] = useState<Photo[]>([]);
  const travel = useRef<{ id: string | null; index: number; dir: number }>({ id: null, index: -1, dir: 0 });
  if (travel.current.id !== (photo?.id ?? null)) {
    const step = photo && travel.current.id ? Math.sign(index - travel.current.index) : 0;
    travel.current = { id: photo?.id ?? null, index, dir: step };
  }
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
  const swipeRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number; axis: 'x' | 'y' | null } | null>(null);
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
      setOffset((prev) => {
        const next = clampOffset(prev.x, prev.y, scale);
        return next.x === prev.x && next.y === prev.y ? prev : next;
      });
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [photo, scale, infoOpen, clampOffset]);

  useLayoutEffect(() => {
    setBackdrops((prev) => (photo ? [...prev.filter((p) => p.id !== photo.id).slice(-1), photo] : []));
    swipeRef.current?.style.removeProperty('transform');
  }, [photo?.id]);

  useEffect(() => {
    if (!photo) return;
    setImgNatSize({ w: 0, h: 0 });
    setLoadedOriginalUrl(null);
    setLoadingOriginalUrl(null);
    setEditing(false);
    setMobileMenuOpen(false);
    setCreatingAlbum(false);
    setEditMapOpen(false);
    setMapOpen(false);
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
      setChromeHidden(false);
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
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        setMobileMenuOpen(false);
        setChromeHidden((v) => !v);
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
  const exifTiles = [
    photo.focalLength ? { label: 'Фокусное', value: photo.focalLength } : null,
    photo.aperture ? { label: 'Диафрагма', value: photo.aperture } : null,
    photo.shutterSpeed ? { label: 'Выдержка', value: photo.shutterSpeed } : null,
    photo.iso ? { label: 'ISO', value: String(photo.iso) } : null,
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  const ratio =
    imgNatSize.w && imgNatSize.h ? imgNatSize.w / imgNatSize.h : photo.width && photo.height ? photo.width / photo.height : 1.5;

  function openAlbum(id: string) {
    window.history.pushState(null, '', `/albums/${encodeURIComponent(id)}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }

  /** Снимок не долистали и не смахнули: пружинит на место. */
  function settleSwipe() {
    const el = swipeRef.current;
    if (!el?.style.transform) return;
    const from = el.style.transform;
    el.style.removeProperty('transform');
    if (!reducedMotion()) {
      el.animate([{ transform: from }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' });
    }
  }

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

  const iconButton = (
    icon: IconName,
    label: string,
    onClick: () => void,
    extra: { pressed?: boolean; className?: string } = {}
  ) => (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={extra.pressed}
      className={`${extra.className || 'w-10 h-10 hover:bg-white/15'} shrink-0 rounded-full flex items-center justify-center cursor-pointer`}
    >
      <Icon name={icon} />
    </button>
  );

  const actions = (
    <>
      {onToggleLike &&
        iconButton(photo.likedByMe ? 'likeFill' : 'like', 'Нравится', () => onToggleLike(photo), {
          pressed: photo.likedByMe,
        })}
      {isOwner &&
        iconButton(
          photo.isFavorite ? 'heartFill' : 'heart',
          photo.isFavorite ? 'Убрать из избранного' : 'В избранное',
          () => void onUpdatePhoto(photo.id, { isFavorite: !photo.isFavorite }),
          { pressed: photo.isFavorite }
        )}
      {iconButton('share', 'Поделиться', () => void onSharePhoto(photo))}
      {allowDownload && (
        <a
          href={photo.originalUrl}
          download={`${photo.title}.jpg`}
          title="Скачать"
          aria-label="Скачать"
          className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center hover:bg-white/15"
        >
          <Icon name="download" />
        </a>
      )}
      <button
        type="button"
        disabled={!photo.albumId}
        onClick={() => photo.albumId && openAlbum(photo.albumId)}
        title={photo.albumName ? `Альбом «${photo.albumName}»` : 'Без альбома'}
        aria-label={photo.albumName ? `Открыть альбом ${photo.albumName}` : 'Без альбома'}
        className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center enabled:cursor-pointer enabled:hover:bg-white/15 disabled:opacity-35"
      >
        <Icon name="folder" />
      </button>
    </>
  );

  const infoButton = allowMetadata && (
    <button
      type="button"
      onClick={() => {
        setMobileMenuOpen(false);
        setInfoOpen((v) => !v);
      }}
      aria-pressed={infoOpen}
      className="h-10 px-3.5 md:px-4 mx-0.5 shrink-0 text-sm font-medium cursor-pointer whitespace-nowrap"
      style={{
        borderRadius: infoOpen ? 12 : 20,
        ...(infoOpen
          ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
          : { background: 'rgba(255, 255, 255, 0.18)', color: '#ffffff' }),
      }}
    >
      О снимке
    </button>
  );

  const menuItem = (icon: IconName, label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={() => {
        setMobileMenuOpen(false);
        onClick();
      }}
      className="w-full flex items-center gap-3 h-12 px-3 rounded-xl text-sm text-left cursor-pointer hover:bg-white/10"
    >
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </button>
  );

  const infoRow = (icon: IconName, text: ReactNode, onClick?: () => void, expanded?: boolean) => {
    const body = (
      <>
        <span style={{ color: 'var(--md-on-surface-variant)' }}>
          <Icon name={icon} />
        </span>
        <span className="flex-1 min-w-0 text-base break-words">{text}</span>
        {onClick && (
          <span className="fx-chevron inline-flex">
            <Icon name={expanded === undefined ? 'right' : 'down'} />
          </span>
        )}
      </>
    );
    const row = 'w-full min-h-12 flex items-center gap-4 text-left';
    return onClick ? (
      <button type="button" onClick={onClick} aria-expanded={expanded} className={`${row} px-2 -mx-2 !w-[calc(100%+16px)] rounded-2xl cursor-pointer hover:bg-white/10`}>
        {body}
      </button>
    ) : (
      <div className={row}>{body}</div>
    );
  };

  const chromeClass = `fyr-viewer-chrome ${chromeHidden ? 'opacity-0 pointer-events-none invisible' : 'opacity-100'}`;
  const chromeInteractive = chromeHidden ? 'pointer-events-none' : 'pointer-events-auto';
  const chromePill =
    'rounded-full bg-black/48 backdrop-blur-md border border-white/12 shadow-[0_4px_20px_rgba(0,0,0,0.38)] text-white';

  // Лента миниатюр: окно вокруг текущего снимка, чтобы не рисовать весь архив
  const stripStart = Math.max(0, index - 14);
  const strip = index >= 0 ? photos.slice(stripStart, index + 15) : [];

  return (
    <div
      className="dark fyr-viewer fixed inset-0 z-50 bg-black flex overflow-hidden"
      style={{ color: 'var(--md-on-surface)' }}
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
    >
      {/* Поля залиты цветами самого снимка */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {(backdrops.length ? backdrops : [photo]).map((p) => (
          <img key={p.id} src={p.thumbUrl} alt="" className="fyr-viewer-bg" />
        ))}
      </div>

      <div className="flex-1 relative flex flex-col min-w-0 min-h-0">
        {/* Мягкие градиентные подложки, чтобы плавающие кнопки читались поверх светлых снимков */}
        <div
          aria-hidden="true"
          className={`fyr-viewer-topscrim pointer-events-none absolute top-0 inset-x-0 z-20 h-24 ${chromeClass}`}
          style={{ background: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.52) 0%, rgba(0, 0, 0, 0.18) 55%, transparent 100%)' }}
        />
        <div
          aria-hidden="true"
          className={`fyr-viewer-bottomscrim md:hidden pointer-events-none absolute bottom-0 inset-x-0 z-20 h-28 ${chromeClass}`}
          style={{ background: 'linear-gradient(to top, rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0.22) 55%, transparent 100%)' }}
        />

        <div className={`fyr-viewer-topbar pointer-events-none absolute top-0 inset-x-0 z-30 h-16 px-2.5 md:px-4 flex items-center justify-between gap-2 ${chromeClass} ${chromeHidden ? '-translate-y-6' : ''}`}>
          <div className={`${chromeInteractive} ${chromePill} flex items-center gap-1 p-1 ${index >= 0 || isZoomed ? 'pr-3.5' : ''} min-w-0`}>
            {iconButton('arrowBack', 'Назад', onClose)}
            {index >= 0 && (
              <span className="text-sm font-medium tabular-nums whitespace-nowrap pl-1">
                {index + 1} из {photos.length}
              </span>
            )}
            {isZoomed && (
              <button type="button" onClick={resetZoom} title="Сбросить масштаб" className="ml-1 px-2.5 h-8 rounded-full bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer">
                {Math.round(scale * 100)}%
              </button>
            )}
          </div>

          <div className={`${chromeInteractive} ${chromePill} flex items-center gap-0.5 p-1 shrink-0 relative`}>
            <div className="hidden md:flex items-center gap-0.5">
              {actions}
              {infoButton}
            </div>
            {iconButton('more', 'Ещё действия', () => setMobileMenuOpen((v) => !v), { pressed: mobileMenuOpen })}

            {mobileMenuOpen && (
              <div
                className="fyr-pop absolute right-0 top-14 w-64 rounded-2xl p-2 shadow-2xl z-50 border border-white/10"
                style={{ background: 'var(--md-surface-container-high)', color: 'var(--md-on-surface)' }}
              >
                {menuItem('copy', 'Копировать снимок', () => void onCopyPhoto(photo))}
                {onFindSimilar && menuItem('sparkle', 'Найти похожие', () => onFindSimilar(photo))}
                {isOwner && (
                  <>
                    {menuItem(
                      photo.isPrivate ? 'globe' : 'lock',
                      photo.isPrivate ? 'Сделать публичным' : 'Перенести в скрытое',
                      () => void onUpdatePhoto(photo.id, { isPrivate: !photo.isPrivate })
                    )}
                    {menuItem('trash', 'Переместить в корзину', () => void handleDelete())}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Действия на телефоне — внизу */}
        <div className={`fyr-viewer-bottombar md:hidden pointer-events-none absolute bottom-0 inset-x-0 z-30 px-2 pt-2 pb-safe-4 flex items-center justify-center ${chromeClass} ${chromeHidden ? 'translate-y-6' : ''}`}>
          <div className={`${chromeInteractive} ${chromePill} max-w-full flex items-center justify-around gap-0.5 p-1`}>
            {actions}
            {infoButton}
          </div>
        </div>

        {/* Узкая лента слева, на телефоне её нет */}
        {strip.length > 1 && (
          <div className={`fyr-viewer-strip hidden md:flex absolute left-0 top-16 bottom-4 w-[88px] z-20 flex-col items-center gap-2 ${chromeClass} ${chromeHidden ? '-translate-x-6' : ''}`}>
            <button
              type="button"
              aria-label="Предыдущее фото"
              disabled={!hasPrev}
              onClick={() => onNavigate(photos[index - 1].id)}
              className="w-10 h-10 shrink-0 rounded-full bg-black/48 backdrop-blur-md border border-white/12 text-white flex items-center justify-center cursor-pointer hover:bg-black/68 disabled:opacity-30"
            >
              <Icon name="up" />
            </button>
            <div className="relative flex-1 w-full overflow-hidden">
              <div
                className="absolute left-0 w-full flex flex-col items-center gap-1"
                style={{
                  top: '50%',
                  transform: `translateY(${-((index - stripStart) * 48 + 22)}px)`,
                  transition: 'transform 520ms var(--spring-soft)',
                }}
              >
                {strip.map((p) => {
                  const active = p.id === photo.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-label={p.title}
                      aria-current={active}
                      onClick={() => onNavigate(p.id)}
                      className={`fyr-viewer-thumb h-11 shrink-0 rounded-lg overflow-hidden cursor-pointer shadow-md ${active ? 'ring-2 ring-white' : ''}`}
                    >
                      <img src={p.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              aria-label="Следующее фото"
              disabled={!hasNext}
              onClick={() => onNavigate(photos[index + 1].id)}
              className="w-10 h-10 shrink-0 rounded-full bg-black/48 backdrop-blur-md border border-white/12 text-white flex items-center justify-center cursor-pointer hover:bg-black/68 disabled:opacity-30"
            >
              <Icon name="down" />
            </button>
          </div>
        )}

        <div
          className={`relative flex-1 min-h-0 py-0 ${
            chromeHidden || strip.length <= 1 ? 'px-0' : 'px-0 md:pl-[88px]'
          }`}
          style={{ transition: 'padding 320ms var(--ease-emphasized)' }}
        >
        {/* Full-Area Interactive Photo Canvas */}
        <div
          ref={stageRef}
          className="fyr-viewer-stage w-full h-full relative flex items-center justify-center overflow-hidden select-none touch-none"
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
              touchStart.current = null;
              settleSwipe();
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
            touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, axis: null };
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchStartRef.current) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy) || 1;
              const nextScale = pinchStartRef.current.scale * (dist / pinchStartRef.current.dist);
              zoomToPoint(nextScale, pinchStartRef.current.midX, pinchStartRef.current.midY);
              return;
            }
            // Снимок едет за пальцем: вбок листает, вниз закрывает
            const start = touchStart.current;
            const el = swipeRef.current;
            if (!start || !el || isZoomed) return;
            const dx = e.touches[0].clientX - start.x;
            const dy = e.touches[0].clientY - start.y;
            if (!start.axis) {
              if (Math.hypot(dx, dy) < 8) return;
              start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            }
            if (start.axis === 'x') {
              const stuck = dx > 0 ? !hasPrev : !hasNext;
              el.style.transform = `translateX(${stuck ? dx * 0.25 : dx}px)`;
            } else {
              const down = Math.max(0, dy);
              el.style.transform = `translate(${dx * 0.4}px, ${down}px) scale(${1 - Math.min(0.3, down / 1200)})`;
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pinchStartRef.current = null;
            }
            const start = touchStart.current;
            touchStart.current = null;
            if (!start || isZoomed) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (start.axis === 'x' && dx > 55 && hasPrev) onNavigate(photos[index - 1].id);
            else if (start.axis === 'x' && dx < -55 && hasNext) onNavigate(photos[index + 1].id);
            else if (start.axis === 'y' && dy > 110) onClose();
            else settleSwipe();
          }}
        >
          {!mediumLoaded && (
            <div
              role="status"
              aria-label="Загрузка фото"
              className={`fyr-viewer-spinner pointer-events-none absolute right-4 ${chromeHidden ? 'bottom-4' : 'bottom-20 md:bottom-4'} z-20 w-10 h-10 rounded-full bg-black/60 flex items-center justify-center text-white`}
            >
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          )}

          {/* Subtle badge when upgrading to full original resolution on zoom */}
          {mediumLoaded && isLoadingOriginal && (
            <div
              role="status"
              aria-label="Загрузка оригинала"
              className={`pointer-events-none absolute ${chromeHidden ? 'bottom-5' : 'bottom-20 md:bottom-5'} left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs text-zinc-100 shadow-lg`}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Загрузка оригинала…</span>
            </div>
          )}

          <div ref={swipeRef} className="w-full h-full flex items-center justify-center pointer-events-none">
          <div
            key={photo.id}
            data-dir={travel.current.dir}
            className="fyr-viewer-photo pointer-events-auto"
            style={{ '--ratio': ratio } as CSSProperties}
          >
          <div
            className="absolute inset-0 will-change-transform"
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: isDragging ? 'none' : 'transform 160ms cubic-bezier(0.2, 0, 0, 1)',
            }}
          >
          {/* Миниатюра уже в памяти, поэтому снимок виден сразу и дальше становится чётче */}
          <img src={photo.thumbUrl} alt="" aria-hidden="true" draggable={false} decoding="sync" className="pointer-events-none absolute inset-0 w-full h-full" />
          <img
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
            onClick={(e) => {
              e.stopPropagation();
              if (movedDuringDrag.current || isZoomed) {
                movedDuringDrag.current = false;
                return;
              }
              if (clickTimer.current) window.clearTimeout(clickTimer.current);
              clickTimer.current = window.setTimeout(() => {
                setMobileMenuOpen(false);
                setChromeHidden((v) => !v);
              }, 240);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (clickTimer.current) window.clearTimeout(clickTimer.current);
              if (isZoomed) resetZoom();
              else zoomToPoint(2.4, e.clientX, e.clientY);
            }}
            className={`relative w-full h-full object-contain transition-opacity duration-200 ${
              mediumLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Detected Face / Fursuit Head Bounding Box Overlay (synced with rendered image + zoom/pan) */}
          {mediumLoaded && detectedSubjects.length > 0 && (
            <div className="absolute inset-0 pointer-events-none z-10">
              {detectedSubjects.map((sub) => {
                  const isActive = hoveredSubjectId === sub.id;
                  const anotherActive = hoveredSubjectId !== null && !isActive;
                  const reticleState = isActive
                    ? 'active'
                    : infoOpen
                      ? anotherActive
                        ? 'dimmed'
                        : 'idle'
                      : 'hidden';
                  const name = sub.clusterName?.trim() || '';
                  const label = name || 'страницу персонажа';
                  const canOpen = Boolean(sub.clusterId && onOpenSubject);
                  const canPlaceBelow = sub.box.y + sub.box.h <= 0.78;
                  const canPlaceAbove = sub.box.y >= 0.18;
                  const tooltipPos = canPlaceBelow
                    ? 'top-full mt-2.5'
                    : canPlaceAbove
                      ? 'bottom-full mb-2.5'
                      : chromeHidden
                        ? 'bottom-3'
                        : 'bottom-20 md:bottom-4';
                  const chipDy = canPlaceBelow ? '-6px' : '6px';
                  const centerX = sub.box.x + sub.box.w / 2;
                  const horizAlign =
                    centerX < 0.25 ? 'left-0' : centerX > 0.75 ? 'right-0' : 'left-1/2 -translate-x-1/2';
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
                      className={`fyr-face-box ${isActive ? 'z-20' : 'z-10'} ${
                        isZoomed
                          ? 'pointer-events-none'
                          : canOpen
                            ? 'pointer-events-auto cursor-pointer'
                            : 'pointer-events-auto cursor-default'
                      }`}
                      style={{
                        left: `${sub.box.x * 100}%`,
                        top: `${sub.box.y * 100}%`,
                        width: `${sub.box.w * 100}%`,
                        height: `${sub.box.h * 100}%`,
                      }}
                    >
                      <span aria-hidden="true" data-state={reticleState} className="fyr-face-reticle">
                        <span className="fyr-face-corner fyr-face-corner-tl" />
                        <span className="fyr-face-corner fyr-face-corner-tr" />
                        <span className="fyr-face-corner fyr-face-corner-bl" />
                        <span className="fyr-face-corner fyr-face-corner-br" />
                      </span>
                      {isActive && (
                        <span className={`pointer-events-none absolute ${horizAlign} ${tooltipPos} z-30`}>
                          <span
                            className={`fyr-face-chip inline-flex items-center gap-2 p-1 ${
                              canOpen ? 'pr-1.5' : 'pr-3'
                            } max-w-[min(232px,72vw)] rounded-full text-[13px] font-medium leading-none whitespace-nowrap`}
                            style={{ '--chip-dy': chipDy } as CSSProperties}
                          >
                            {sub.cropUrl ? (
                              <img
                                src={sub.cropUrl}
                                alt=""
                                className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-white/15"
                              />
                            ) : (
                              <span
                                className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center"
                                style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
                              >
                                <Icon name="person" size={16} />
                              </span>
                            )}
                            <span
                              className="truncate"
                              style={{ color: name ? 'var(--md-on-surface)' : 'var(--md-on-surface-variant)' }}
                            >
                              {name || 'Персонаж'}
                            </span>
                            {canOpen && (
                              <span
                                className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center"
                                style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
                              >
                                <Icon name="arrowOutward" size={15} />
                              </span>
                            )}
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          )}
          </div>
          </div>
          </div>
        </div>
        </div>
      </div>

      {/* Rich Structured Photo Info & Owner Edit Panel */}
      {allowMetadata && (
        <>
          <div
            aria-hidden="true"
            data-open={infoOpen}
            onClick={() => setInfoOpen(false)}
            className="md:hidden fyr-viewer-info-scrim fixed inset-0 z-[35] bg-black/48"
          />
          <div
            data-open={infoOpen}
            aria-hidden={!infoOpen}
            inert={!infoOpen}
            className="fyr-viewer-info-slot"
          >
            <aside
              aria-label="О снимке"
              className="fyr-viewer-info-panel rounded-t-[28px] md:rounded-none px-5 pb-safe-5 md:pt-3 overflow-y-auto max-h-[72vh] md:max-h-none"
            >
          <button
            type="button"
            aria-label="Скрыть панель"
            onClick={() => setInfoOpen(false)}
            className="md:hidden w-full h-8 flex items-center justify-center cursor-pointer"
          >
            <span className="w-8 h-1 rounded-full" style={{ background: 'var(--md-outline)' }} />
          </button>
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-brand text-[23px]">О снимке</h2>
            <div className="flex items-center -mr-2">
              {isOwner && !editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  title="Править"
                  aria-label="Править"
                  className="w-12 h-12 rounded-full flex items-center justify-center cursor-pointer hover:bg-white/10"
                >
                  <Pencil className="w-5 h-5" />
                </button>
              )}
              {iconButton('close', 'Скрыть панель', () => setInfoOpen(false), { className: 'w-12 h-12 hover:bg-white/10' })}
            </div>
          </div>

          {editing && isOwner ? (
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--md-on-surface-variant)]">Название</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs text-white focus:outline-none focus:border-zinc-400"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--md-on-surface-variant)]">Описание</span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs text-white focus:outline-none focus:border-zinc-400 resize-none"
                />
              </label>

              {/* Album selector + inline new album */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--md-on-surface-variant)]">Альбом</span>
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
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs text-white focus:outline-none focus:border-zinc-400"
                    />
                    <button
                      type="button"
                      onClick={() => setNewAlbumPrivate((v) => !v)}
                      title="Приватный"
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${
                        newAlbumPrivate
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                          : 'bg-[var(--md-surface-container-high)] border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!newAlbumName.trim()}
                      onClick={() => void handleQuickCreateAlbum()}
                      className="px-2.5 py-1.5 rounded-xl bg-[var(--md-primary)] text-[var(--md-on-primary)] text-xs font-medium cursor-pointer disabled:opacity-45"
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
                  <span className="text-[11px] text-[var(--md-on-surface-variant)]">Место съёмки</span>
                  <div className="flex items-center gap-2">
                    {coords && (
                      <button
                        type="button"
                        onClick={() => setCoords(null)}
                        className="text-[11px] font-mono text-[var(--md-on-surface-variant)] hover:text-white cursor-pointer"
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
                  className="w-full px-3 py-2 rounded-xl bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs text-white focus:outline-none focus:border-zinc-400"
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
                  className="px-3 py-1.5 rounded-xl text-xs text-[var(--md-on-surface-variant)] hover:text-white cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-xl bg-[var(--md-primary)] text-[var(--md-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Сохраняю...' : 'Сохранить'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {photo.description && <p className="text-base leading-relaxed">{photo.description}</p>}

              {detectedSubjects.length > 0 && (
                <section>
                  <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--md-on-surface-variant)' }}>
                    В кадре
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    {detectedSubjects.map((sub, i) => {
                      const [shape, hover] = FACE_SHAPES[i % FACE_SHAPES.length];
                      return (
                        <div
                          key={sub.id}
                          className="relative w-[76px]"
                          onMouseEnter={() => setHoveredSubjectId(sub.id)}
                          onMouseLeave={() => setHoveredSubjectId((cur) => (cur === sub.id ? null : cur))}
                        >
                          <button
                            type="button"
                            aria-label={sub.clusterName || 'Открыть персонажа'}
                            onFocus={() => setHoveredSubjectId(sub.id)}
                            onBlur={() => setHoveredSubjectId((cur) => (cur === sub.id ? null : cur))}
                            onClick={() => {
                              if (sub.clusterId && onOpenSubject) onOpenSubject(sub.clusterId);
                            }}
                            className="group w-full cursor-pointer"
                          >
                            <span data-in={infoPopIn ? '' : undefined} className="fx-pop block w-[76px] h-[76px]" style={{ '--i': i } as CSSProperties}>
                              <Shape shape={shape} hover={hover} className="w-full h-full">
                                <img src={sub.cropUrl} alt="" />
                              </Shape>
                            </span>
                            {sub.clusterName && <span className="block mt-1.5 text-sm truncate">{sub.clusterName}</span>}
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              title="Удалить этот кроп"
                              aria-label="Удалить этот кроп"
                              onClick={() => {
                                void api
                                  .deleteDetection(sub.id)
                                  .then(() => {
                                    setDetectedSubjects((prev) => prev.filter((item) => item.id !== sub.id));
                                    setHoveredSubjectId((cur) => (cur === sub.id ? null : cur));
                                  })
                                  .catch(() => undefined);
                              }}
                              className="absolute -right-1 -top-1 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer bg-[var(--md-surface-container-highest)] hover:text-red-400"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {onFindSimilar && (
                <button
                  type="button"
                  onClick={() => onFindSimilar(photo)}
                  className="w-full h-12 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium cursor-pointer"
                  style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                >
                  <Icon name="sparkle" size={20} />
                  Найти похожие
                </button>
              )}

              {(photo.camera || photo.lens) && (
                <div className="rounded-[28px] p-5 flex items-center gap-4" style={{ background: 'var(--md-surface-container-highest)' }}>
                  <Icon name="camera" />
                  <div className="min-w-0">
                    {photo.camera && (
                      <div className="text-base font-medium break-words">{photo.camera.replace(/^NIKON CORPORATION\s+/i, '')}</div>
                    )}
                    {photo.lens && (
                      <div className="text-sm break-words" style={{ color: 'var(--md-on-surface-variant)' }}>
                        {photo.lens}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {exifTiles.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {exifTiles.map((tile, i) => {
                    const look = EXIF_LOOK[i];
                    return (
                      <div key={tile.label} data-in={infoPopIn ? '' : undefined} className="group fx-pop aspect-square" style={{ '--i': i } as CSSProperties}>
                        <Shape shape={look.shape} hover={look.hover} className="w-full h-full" style={look.style}>
                          <span className="w-full h-full flex flex-col items-center justify-center text-center">
                            <span className="font-brand text-[20px]">{tile.value}</span>
                            <span className="text-xs font-medium mt-0.5">{tile.label}</span>
                          </span>
                        </Shape>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1">
                {infoRow('event', formatDate(photo.takenAt || photo.createdAt))}
                {infoRow('folder', photo.albumName || 'Без альбома', photo.albumId ? () => openAlbum(photo.albumId!) : undefined)}
                {infoRow('image', `${photo.width} × ${photo.height}${megapixels ? `, ${megapixels} Мп` : ''}`)}
                {isOwner && infoRow(photo.isPrivate ? 'lock' : 'globe', photo.isPrivate ? 'Скрытый снимок' : 'Виден всем')}
                {(photo.place || (photo.lat !== null && photo.lng !== null)) &&
                  infoRow(
                    'pin',
                    photo.place || `${photo.lat!.toFixed(4)}, ${photo.lng!.toFixed(4)}`,
                    photo.lat !== null && photo.lng !== null ? () => setMapOpen((v) => !v) : undefined,
                    mapOpen
                  )}
                {mapOpen && photo.lat !== null && photo.lng !== null && (
                  <div className="fx-swap rounded-[20px] overflow-hidden" style={{ animationDelay: '0ms' }}>
                    <MapPicker lat={photo.lat} lng={photo.lng} theme="dark" readOnly heightClass="h-44" />
                  </div>
                )}
              </div>

              {isOwner && photo.albumId && (
                <button
                  type="button"
                  onClick={() => void onSetAlbumCover(photo.albumId!, photo.id)}
                  className="w-full h-12 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium cursor-pointer"
                  style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                >
                  <ImageIcon className="w-4 h-4" />
                  Сделать обложкой альбома
                </button>
              )}
              {isOwner && photo.isPrivate && photo.shareToken && (
                <button
                  type="button"
                  onClick={() => void onRevokeShare(photo)}
                  className="w-full h-12 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium cursor-pointer"
                  style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                >
                  <Link2Off className="w-4 h-4" />
                  Отозвать ссылку доступа
                </button>
              )}
            </div>
          )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
