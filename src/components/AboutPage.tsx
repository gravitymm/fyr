import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Camera,
  Check,
  Copy,
  FileText,
  FolderOpen,
  Globe,
  GripHorizontal,
  Heart,
  Image as ImageIcon,
  Images,
  Layers,
  Link2,
  Mail,
  MessageCircle,
  PawPrint,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  AboutProfile,
  Album,
  BentoTile,
  BentoTileType,
  BentoTone,
  EventItem,
  GalleryCounts,
  Photo,
  PhotoWithMe,
} from '../../shared/types';
import {
  CustomTileBuilderModal,
  CustomTileContent,
  createDefaultCustomBlock,
} from './CustomTileBuilderModal';

type AboutNavTarget = 'overview' | 'character' | 'with-me' | 'events';

interface BentoDataset {
  photos: Photo[];
  albums: Album[];
  photosWithMe: PhotoWithMe[];
  albumsCount: number;
  peopleCount: number;
  photosCount: number;
  events: Array<{ id: string; title: string; location: string; dateLabel: string; isPast: boolean }>;
  about: {
    siteName: string;
    displayName: string;
    tagline: string;
    bio: string;
    telegramHandle?: string;
    discordTag?: string;
    avatarUrl: string | null;
    refSheetUrl: string | null;
    suitPhotos: string[];
    palette: string[];
    gear?: Array<{ id: string; category: string; name: string; detail: string }>;
    fursuiter?: {
      characterName?: string;
      species?: string;
      maker?: string;
    };
  };
}

const COLS = 12;
const ROW_H = 110;
const GAP = 14;

interface AboutPageProps {
  profile: AboutProfile;
  photos: Photo[];
  albums: Album[];
  photosWithMe: PhotoWithMe[];
  counts: GalleryCounts;
  events: EventItem[];
  isOwner: boolean;
  onSaveBentoTiles: (tiles: BentoTile[]) => Promise<void>;
  onUploadAvatar: (file: File) => Promise<void>;
  onDeleteAvatar: () => Promise<void>;
  onToggleFavorite: (photo: Photo) => Promise<void>;
  onOpenFursuitPage: () => void;
  onOpenAboutPhotos: () => void;
  onOpenAboutEvents: () => void;
  onOpenSubmitWithMe: () => void;
  onOpenPhotoById: (id: string) => void;
  onOpenAlbumById: (id: string) => void;
  onNavigatePath: (path: string) => void;
  onCopySuccess: (msg: string) => void;
}

function formatEventDateShort(ev: EventItem): string {
  const d = new Date(`${ev.startDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ev.startDate;
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(d);
}

function fileToResizedDataUrl(file: File, maxDim = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.85));
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const TILE_CATALOG: Array<{
  type: BentoTileType;
  label: string;
  desc: string;
  icon: typeof User;
  defaultW: number;
  defaultH: number;
}> = [
  { type: 'custom', label: 'Своя плитка', desc: 'Конструктор: текст, фото, кнопки, теги и блоки', icon: Layers, defaultW: 6, defaultH: 3 },
  { type: 'random', label: 'Случайный кадр', desc: 'Интерактивный кадр с перемешиванием и лайком', icon: Shuffle, defaultW: 6, defaultH: 3 },
  { type: 'showcase', label: 'Витрина фото', desc: 'От 1 до 4 избранных кадров из галереи', icon: ImageIcon, defaultW: 6, defaultH: 3 },
  { type: 'albums', label: 'Альбомы', desc: 'Живой список альбомов с обложками', icon: FolderOpen, defaultW: 6, defaultH: 2 },
  { type: 'stats', label: 'Статистика', desc: 'Живые счётчики галереи с переходами', icon: BarChart3, defaultW: 6, defaultH: 2 },
  { type: 'with-me', label: 'Фото со мной', desc: 'Последние кадры от друзей + кнопка прислать', icon: Sparkles, defaultW: 6, defaultH: 2 },
  { type: 'character', label: 'Персонаж', desc: 'Карточка персонажа, палитра и сьют', icon: PawPrint, defaultW: 6, defaultH: 2 },
  { type: 'events', label: 'Ивенты', desc: 'Живой список предстоящих и прошлых событий', icon: Calendar, defaultW: 4, defaultH: 2 },
  { type: 'gear', label: 'Техника', desc: 'Камеры, объективы или любой список', icon: Camera, defaultW: 6, defaultH: 3 },
  { type: 'links', label: 'Контакты / Ссылки', desc: 'Соцсети и внешние ссылки', icon: Link2, defaultW: 4, defaultH: 2 },
  { type: 'text', label: 'Заметка', desc: 'Заголовок, абзац и кнопка', icon: FileText, defaultW: 4, defaultH: 2 },
  { type: 'profile', label: 'Профиль', desc: 'Аватар, имя, описание и контакты', icon: User, defaultW: 12, defaultH: 2 },
];

function rectsOverlap(
  a: { col: number; row: number; w: number; h: number },
  b: { col: number; row: number; w: number; h: number }
): boolean {
  return (
    a.col < b.col + b.w &&
    a.col + a.w > b.col &&
    a.row < b.row + b.h &&
    a.row + a.h > b.row
  );
}

function hasCollision(
  tiles: BentoTile[],
  ignoreId: string,
  rect: { col: number; row: number; w: number; h: number }
): boolean {
  for (const t of tiles) {
    if (t.id === ignoreId) continue;
    if (rectsOverlap(rect, t)) return true;
  }
  return false;
}

function findFirstFreeSpot(
  tiles: BentoTile[],
  w: number,
  h: number
): { col: number; row: number } {
  for (let row = 1; row <= 40; row++) {
    for (let col = 1; col <= COLS - w + 1; col++) {
      if (!hasCollision(tiles, '', { col, row, w, h })) {
        return { col, row };
      }
    }
  }
  return { col: 1, row: 1 };
}

function buildDefaultTiles(data: BentoDataset): BentoTile[] {
  const about = data.about;
  const gearItems = (about.gear || []).map((g) => ({
    id: g.id,
    label: g.name,
    value: g.category,
    sub: g.detail,
  }));

  const defaultLinks = [
    ...(about.telegramHandle
      ? [
          {
            id: 'l1',
            label: 'Telegram',
            value: about.telegramHandle,
            url: `https://t.me/${about.telegramHandle.replace(/^@/, '')}`,
          },
        ]
      : []),
    ...(about.discordTag
      ? [
          {
            id: 'l2',
            label: 'Discord',
            value: about.discordTag,
            url: '#',
          },
        ]
      : []),
  ];

  return [
    {
      id: 'tile-profile',
      type: 'profile',
      title: 'Профиль',
      col: 1,
      row: 1,
      w: 12,
      h: 2,
      tone: 'default',
      displayName: about.displayName || 'Фыр Фыр',
      tagline: '',
      bio:
        about.bio ||
        'Снимаю город, свет, дорогу и случайные моменты. Этот сайт — моя личная галерея для публичных серий и закрытого архива.',
      contactsTitle: 'Контакты',
      showContacts: defaultLinks.length > 0,
      links: defaultLinks,
    },
    {
      id: 'tile-gear',
      type: 'gear',
      title: 'Техника',
      col: 1,
      row: 3,
      w: 6,
      h: 3,
      tone: 'default',
      items:
        gearItems.length > 0
          ? gearItems
          : [
              { id: 'g1', label: 'Основная камера', value: 'Камера', sub: 'Повседневная и репортажная съёмка' },
            ],
    },
    {
      id: 'tile-showcase',
      type: 'showcase',
      title: 'Избранные кадры',
      col: 7,
      row: 3,
      w: 6,
      h: 3,
      tone: 'default',
      photoIds: data.photos.slice(0, 4).map((p) => p.id),
    },
  ];
}

export function AboutPage({
  profile,
  photos,
  albums,
  photosWithMe,
  counts,
  events,
  isOwner,
  onSaveBentoTiles,
  onUploadAvatar,
  onDeleteAvatar,
  onToggleFavorite,
  onOpenFursuitPage,
  onOpenAboutPhotos,
  onOpenAboutEvents,
  onOpenSubmitWithMe,
  onOpenPhotoById,
  onOpenAlbumById,
  onNavigatePath,
  onCopySuccess,
}: AboutPageProps) {
  const gridRef = useRef<HTMLDivElement>(null);

  const data = useMemo<BentoDataset>(
    () => ({
      photos,
      albums,
      photosWithMe,
      albumsCount: counts.albums,
      peopleCount: counts.people ?? 0,
      photosCount: counts.all || photos.length,
      events: events.map((e) => ({
        id: e.id,
        title: e.title,
        location: e.location,
        dateLabel: formatEventDateShort(e),
        isPast: e.isPast,
      })),
      about: {
        siteName: profile.siteName,
        displayName: profile.displayName,
        tagline: profile.tagline,
        bio: profile.bio,
        telegramHandle: profile.telegramHandle,
        discordTag: profile.discordTag,
        avatarUrl: profile.avatarUrl,
        refSheetUrl: profile.fursuiter.refSheetUrl,
        suitPhotos: profile.fursuiter.suitPhotos,
        palette: profile.fursuiter.palette || ['#1b1e25', '#5e8eff', '#f3f4f6', '#f59e0b'],
        gear: profile.gear,
        fursuiter: {
          characterName: profile.fursuiter.characterName,
          species: profile.fursuiter.species,
          maker: profile.fursuiter.maker,
        },
      },
    }),
    [profile, photos, albums, photosWithMe, counts.albums, counts.people, counts.all, events]
  );

  const onToast = onCopySuccess;
  const onNavigateAboutTab = (tab: AboutNavTarget) => {
    if (tab === 'character') onOpenFursuitPage();
    else if (tab === 'with-me') onOpenAboutPhotos();
    else if (tab === 'events') onOpenAboutEvents();
  };

  const [tiles, setTiles] = useState<BentoTile[]>(() => {
    if (Array.isArray(profile.bentoTiles) && profile.bentoTiles.length > 0) {
      return profile.bentoTiles;
    }
    return buildDefaultTiles(data);
  });

  const [editMode, setEditMode] = useState(false);
  const [activeTileId, setActiveTileId] = useState<string | null>(null);
  const [pickerTileId, setPickerTileId] = useState<string | null>(null);
  const [customBuilderTileId, setCustomBuilderTileId] = useState<string | null>(null);
  const [addTargetCell, setAddTargetCell] = useState<{ col: number; row: number } | 'top' | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const [ghost, setGhost] = useState<{
    tileId: string;
    mode: 'move' | 'resize';
    col: number;
    row: number;
    w: number;
    h: number;
    valid: boolean;
  } | null>(null);

  // Sync from backend when profile loads (unless user has unsaved local edits)
  useEffect(() => {
    if (editMode || activeTileId || dirtyRef.current) return;
    if (Array.isArray(profile.bentoTiles) && profile.bentoTiles.length > 0) {
      setTiles(profile.bentoTiles);
    } else {
      setTiles(buildDefaultTiles(data));
    }
  }, [profile.bentoTiles, profile.displayName, profile.bio, profile.avatarUrl, photos.length]);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const persistTiles = (nextTiles: BentoTile[], immediate = false) => {
    if (!isOwner) return;
    dirtyRef.current = true;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const run = () => {
      void onSaveBentoTiles(nextTiles)
        .then(() => {
          dirtyRef.current = false;
        })
        .catch(() => {
          // keep dirty so next edit retries
        });
    };
    if (immediate) {
      run();
    } else {
      saveTimerRef.current = window.setTimeout(run, 650);
    }
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const maxRow = useMemo(() => {
    let m = 5;
    for (const t of tiles) {
      m = Math.max(m, t.row + t.h - 1);
    }
    if (ghost) {
      m = Math.max(m, ghost.row + ghost.h - 1);
    }
    return editMode ? m + 2 : m;
  }, [tiles, ghost, editMode]);

  function updateTile(id: string, patch: Partial<BentoTile>) {
    setTiles((prev) => {
      const next = prev.map((t) => (t.id === id ? { ...t, ...patch } : t));
      persistTiles(next);
      return next;
    });
  }

  function removeTile(id: string) {
    setTiles((prev) => {
      const next = prev.filter((t) => t.id !== id);
      persistTiles(next, true);
      return next;
    });
    if (activeTileId === id) setActiveTileId(null);
    if (pickerTileId === id) setPickerTileId(null);
  }

  function moveTileOrder(id: string, dir: -1 | 1) {
    setTiles((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      persistTiles(next, true);
      return next;
    });
  }

  function addTile(type: BentoTileType, preferredCell?: { col: number; row: number }) {
    const preset = TILE_CATALOG.find((d) => d.type === type)!;
    let w = preset.defaultW;
    let h = preset.defaultH;
    let col = 1;
    let row = 1;

    if (preferredCell) {
      // Fit neatly starting at the clicked empty cell (shrink width if near right edge)
      const availW = Math.max(2, COLS - preferredCell.col + 1);
      w = Math.min(w, availW);
      if (!hasCollision(tiles, '', { col: preferredCell.col, row: preferredCell.row, w, h })) {
        col = preferredCell.col;
        row = preferredCell.row;
      } else if (!hasCollision(tiles, '', { col: preferredCell.col, row: preferredCell.row, w: Math.min(w, 3), h: 1 })) {
        w = Math.min(w, 3);
        h = 1;
        col = preferredCell.col;
        row = preferredCell.row;
      } else {
        const spot = findFirstFreeSpot(tiles, preset.defaultW, preset.defaultH);
        w = preset.defaultW;
        h = preset.defaultH;
        col = spot.col;
        row = spot.row;
      }
    } else {
      const spot = findFirstFreeSpot(tiles, w, h);
      col = spot.col;
      row = spot.row;
    }

    const id = `tile-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const next: BentoTile = {
      id,
      type,
      title: preset.label,
      col,
      row,
      w,
      h,
      tone: 'default',
      ...(type === 'profile'
        ? {
            displayName: data.about.displayName || 'Фыр Фыр',
            tagline: '',
            bio: data.about.bio || 'Короткое описание о себе.',
            avatarDataUrl: data.about.avatarUrl,
            contactsTitle: 'Контакты',
            showContacts: true,
            links: [
              { id: 'l1', label: 'Telegram', value: data.about.telegramHandle || '@dverka13', url: 'https://t.me/' },
              { id: 'l2', label: 'Discord', value: data.about.discordTag || 'fyrfyr_tag', url: '#' },
            ],
          }
        : {}),
      ...(type === 'text'
        ? {
            title: 'Заметка',
            text: 'Напиши сюда любой текст — правила съёмок, пару слов о себе или статус заказов.',
            buttonLabel: '',
            buttonUrl: '',
          }
        : {}),
      ...(type === 'gear'
        ? {
            title: 'Техника',
            items: [
              { id: 'g1', label: 'Камера', value: 'Тушка', sub: 'Основная камера' },
              { id: 'g2', label: 'Объектив 50mm', value: 'Фикс', sub: 'Для портретов' },
            ],
          }
        : {}),
      ...(type === 'links'
        ? {
            title: 'Ссылки',
            links: [
              { id: 'l1', label: 'Telegram', value: data.about.telegramHandle || '@dverka13', url: 'https://t.me/' },
              { id: 'l2', label: 'Discord', value: data.about.discordTag || 'fyrfyr_tag', url: '#' },
            ],
          }
        : {}),
      ...(type === 'stats'
        ? {
            title: 'Статистика',
            statsItems: [
              { id: 's1', label: 'Фото', value: String(data.photosCount), autoKey: 'photos' },
              { id: 's2', label: 'Альбомы', value: String(data.albumsCount), autoKey: 'albums' },
              { id: 's3', label: 'Люди', value: String(data.peopleCount), autoKey: 'people' },
              { id: 's4', label: 'Ивенты', value: String(data.events.length), autoKey: 'events' },
            ],
          }
        : {}),
      ...(type === 'showcase'
        ? {
            title: 'Избранные кадры',
            photoIds: data.photos.slice(0, 4).map((p) => p.id),
          }
        : {}),
      ...(type === 'random'
        ? {
            title: 'Случайный кадр',
          }
        : {}),
      ...(type === 'albums'
        ? {
            title: 'Альбомы',
          }
        : {}),
      ...(type === 'with-me'
        ? {
            title: 'Фото со мной',
            buttonLabel: 'Прислать фото',
          }
        : {}),
      ...(type === 'character'
        ? {
            title: data.about.fursuiter?.characterName || 'Персонаж',
            text: data.about.fursuiter?.species || 'Вид, мастер и референс',
            buttonLabel: 'Открыть персонажа',
            customImageUrl: data.about.suitPhotos[0] || data.about.refSheetUrl || data.about.avatarUrl,
          }
        : {}),
      ...(type === 'events'
        ? {
            title: 'Ивенты',
          }
        : {}),
      ...(type === 'custom'
        ? {
            title: 'Своя плитка',
            customBlocks: [
              { ...createDefaultCustomBlock('heading'), text: 'Своя плитка', size: 'md' },
              {
                ...createDefaultCustomBlock('text'),
                text: 'Собери внутри любые блоки: текст, фото, кнопки, теги и параметры.',
              },
              { ...createDefaultCustomBlock('badges'), tags: ['Фотография', 'Сьюты'] },
            ],
            customBgUrl: null,
          }
        : {}),
    };

    setTiles((prev) => {
      const nextList = [...prev, next];
      persistTiles(nextList, true);
      return nextList;
    });
    setActiveTileId(id);
    if (type === 'custom') {
      setCustomBuilderTileId(id);
    }
    setAddTargetCell(null);
  }

  function startPointerMove(e: React.PointerEvent, tile: BentoTile) {
    if (!isDesktop) return;
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const rect = gridEl.getBoundingClientRect();
    const colStep = (rect.width + GAP) / COLS;
    const rowStep = ROW_H + GAP;
    const startX = e.clientX;
    const startY = e.clientY;
    const startCol = tile.col;
    const startRow = tile.row;

    let latest = { col: startCol, row: startRow, valid: true };
    setGhost({
      tileId: tile.id,
      mode: 'move',
      col: startCol,
      row: startRow,
      w: tile.w,
      h: tile.h,
      valid: true,
    });

    function onMove(ev: PointerEvent) {
      const nextCol = Math.max(1, Math.min(COLS - tile.w + 1, Math.round(startCol + (ev.clientX - startX) / colStep)));
      const nextRow = Math.max(1, Math.min(30, Math.round(startRow + (ev.clientY - startY) / rowStep)));
      const valid = !hasCollision(tiles, tile.id, { col: nextCol, row: nextRow, w: tile.w, h: tile.h });
      latest = { col: nextCol, row: nextRow, valid };
      setGhost({
        tileId: tile.id,
        mode: 'move',
        col: nextCol,
        row: nextRow,
        w: tile.w,
        h: tile.h,
        valid,
      });
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latest.valid) {
        updateTile(tile.id, { col: latest.col, row: latest.row });
      }
      setGhost(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startPointerResize(e: React.PointerEvent, tile: BentoTile) {
    if (!isDesktop) return;
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const rect = gridEl.getBoundingClientRect();
    const colStep = (rect.width + GAP) / COLS;
    const rowStep = ROW_H + GAP;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = tile.w;
    const startH = tile.h;

    setGhost({
      tileId: tile.id,
      mode: 'resize',
      col: tile.col,
      row: tile.row,
      w: startW,
      h: startH,
      valid: true,
    });

    function onMove(ev: PointerEvent) {
      const nextW = Math.max(2, Math.min(COLS - tile.col + 1, Math.round(startW + (ev.clientX - startX) / colStep)));
      const nextH = Math.max(1, Math.min(6, Math.round(startH + (ev.clientY - startY) / rowStep)));
      const valid = !hasCollision(tiles, tile.id, { col: tile.col, row: tile.row, w: nextW, h: nextH });
      setGhost({
        tileId: tile.id,
        mode: 'resize',
        col: tile.col,
        row: tile.row,
        w: nextW,
        h: nextH,
        valid,
      });
      if (valid) {
        updateTile(tile.id, { w: nextW, h: nextH });
      }
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setGhost(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function cycleTone(tile: BentoTile) {
    const order: BentoTone[] = ['default', 'accent', 'photo'];
    const next = order[(order.indexOf(tile.tone) + 1) % order.length];
    updateTile(tile.id, { tone: next });
  }

  const pickerTile = tiles.find((t) => t.id === pickerTileId) || null;
  const customBuilderTile = tiles.find((t) => t.id === customBuilderTileId) || null;

  return (
    <div
      className="w-full min-h-[calc(100vh-3.5rem)] px-4 md:px-8 py-5 pb-20 md:pb-16 animate-fade"
      onClick={() => {
        setAddTargetCell(null);
        if (!editMode && activeTileId) setActiveTileId(null);
      }}
    >
      {/* Clean Top Toolbar */}
      {isOwner && (
        <div className="relative flex items-center justify-end gap-2 mb-3.5 flex-wrap">
          {editMode && (
            <span className="hidden md:inline text-xs mr-auto" style={{ color: 'var(--muted)' }}>
              Кликни пустую ячейку «+» или кнопку «Добавить» · тяни за ручку для переноса · тяни угол для размера
            </span>
          )}
          {editMode && (
            <span className="md:hidden text-xs mr-auto" style={{ color: 'var(--muted)' }}>
              Меняй порядок стрелками и правь текст прямо в карточках
            </span>
          )}

          {editMode && (
            <>
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setAddTargetCell((cur) => (cur === 'top' ? null : 'top'))}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent-border)]"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                >
                  <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Добавить плитку</span>
                </button>

                {addTargetCell === 'top' && (
                  <div
                    className="absolute right-0 mt-2 w-72 rounded-2xl border p-1.5 shadow-2xl z-50 animate-fade"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    {TILE_CATALOG.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => addTile(item.type)}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left cursor-pointer hover:bg-[var(--surface-hover)]"
                        >
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-medium">{item.label}</div>
                            <div className="text-[10px] truncate" style={{ color: 'var(--muted)' }}>
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const def = buildDefaultTiles(data);
                  setTiles(def);
                  persistTiles(def, true);
                  onToast('Сетка сброшена по умолчанию');
                }}
                title="Сбросить сетку"
                className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAddTargetCell(null);
              if (editMode) {
                setActiveTileId(null);
                setEditMode(false);
                if (dirtyRef.current) persistTiles(tiles, true);
              } else {
                setEditMode(true);
              }
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0"
            style={
              editMode
                ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }
            }
          >
            {editMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
            <span>{editMode ? 'Готово' : 'Редактировать'}</span>
          </button>
        </div>
      )}

      {/* TRUE 2D 12-Column Fixed-Row-Height Bento Canvas (Desktop) + Adaptive Stack (Mobile) */}
      <div
        ref={gridRef}
        className="relative grid grid-cols-1 md:grid-cols-12"
        style={{
          gap: `${GAP}px`,
          gridAutoRows: isDesktop ? `${ROW_H}px` : 'auto',
        }}
      >
        {/* Interactive empty grid cells in edit mode: click any empty cell to add a tile right there! */}
        {isOwner && editMode && isDesktop &&
          Array.from({ length: maxRow * COLS }).map((_, i) => {
            const r = Math.floor(i / COLS) + 1;
            const c = (i % COLS) + 1;
            const occupied = hasCollision(tiles, '', { col: c, row: r, w: 1, h: 1 });
            if (occupied) return null;
            return (
              <button
                key={`cell-${r}-${c}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAddTargetCell({ col: c, row: r });
                }}
                title={`Добавить плитку в ячейку (${c}, ${r})`}
                style={{
                  gridColumn: `${c} / span 1`,
                  gridRow: `${r} / span 1`,
                  borderColor: 'var(--border)',
                }}
                className="group/cell rounded-2xl border border-dashed opacity-45 hover:opacity-100 hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 opacity-0 group-hover/cell:opacity-100" style={{ color: 'var(--accent)' }} />
              </button>
            );
          })}

        {/* Live Move/Resize Drop Ghost */}
        {ghost && isDesktop && (
          <div
            style={{
              gridColumn: `${ghost.col} / span ${ghost.w}`,
              gridRow: `${ghost.row} / span ${ghost.h}`,
              backgroundColor: ghost.valid ? 'var(--accent-soft)' : 'var(--danger-soft)',
              borderColor: ghost.valid ? 'var(--accent)' : 'var(--danger)',
            }}
            className="pointer-events-none z-40 rounded-[20px] border-2 border-dashed flex items-center justify-center"
          >
            <span
              className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold shadow-lg"
              style={{
                backgroundColor: ghost.valid ? 'var(--accent)' : 'var(--danger)',
                color: '#fff',
              }}
            >
              {ghost.valid ? `${ghost.w}×${ghost.h}` : 'Занято'}
            </span>
          </div>
        )}

        {/* Tiles */}
        {tiles.map((tile, idx) => {
          const tileEditing = isOwner && (editMode || activeTileId === tile.id);
          const isBeingMoved = ghost?.tileId === tile.id && ghost.mode === 'move';
          const isFullBleedShowcase = tile.type === 'showcase' || tile.type === 'random';
          const isCompactH = isDesktop && tile.h === 1;

          const toneStyle =
            tile.tone === 'accent'
              ? {
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: tileEditing ? 'var(--accent)' : 'var(--accent-border)',
                }
              : {
                  backgroundColor: 'var(--surface)',
                  borderColor: tileEditing ? 'var(--border-strong)' : 'var(--border)',
                };

          return (
            <article
              key={tile.id}
              onClick={(e) => e.stopPropagation()}
              className={`group relative rounded-[20px] border flex flex-col justify-start overflow-hidden h-full ${
                isFullBleedShowcase
                  ? isDesktop
                    ? 'p-0'
                    : 'p-0 min-h-[260px]'
                  : isCompactH
                    ? 'p-3.5'
                    : tile.type === 'gear' && isDesktop && (tile.h <= 2 || tile.w <= 3)
                      ? 'p-4'
                      : 'p-5'
              } ${isBeingMoved ? 'opacity-35' : ''}`}
              style={{
                ...toneStyle,
                ...(isDesktop
                  ? {
                      gridColumn: `${tile.col} / span ${tile.w}`,
                      gridRow: `${tile.row} / span ${tile.h}`,
                    }
                  : {}),
                zIndex: tileEditing ? 20 : 10,
              }}
            >
              {/* Custom tile background image */}
              {tile.type === 'custom' && tile.customBgUrl && (
                <>
                  <img
                    src={tile.customBgUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/40" />
                </>
              )}

              {/* Photo backdrop tone */}
              {tile.tone === 'photo' &&
                !(tile.type === 'custom' && tile.customBgUrl) &&
                !isFullBleedShowcase &&
                data.photos[idx % Math.max(1, data.photos.length)] && (
                <>
                  <img
                    src={data.photos[idx % data.photos.length].mediumUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
                </>
              )}

              {/* Subtle corner pencil in normal view */}
              {isOwner && !tileEditing && (
                <button
                  type="button"
                  onClick={() => setActiveTileId(tile.id)}
                  title="Изменить плитку"
                  className="absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-full border flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer backdrop-blur-md"
                  style={{
                    backgroundColor: 'rgba(20, 22, 27, 0.72)',
                    borderColor: 'var(--border-strong)',
                    color: '#fff',
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Compact edit controls on top-right */}
              {tileEditing && (
                <div
                  className="absolute top-2 right-2 z-30 flex items-center gap-1 px-1.5 py-0.5 rounded-full border backdrop-blur-xl shadow-lg"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  {isDesktop ? (
                    <button
                      type="button"
                      onPointerDown={(e) => startPointerMove(e, tile)}
                      title="Перетащи в любое место сетки"
                      className="inline-flex items-center gap-1 px-1.5 h-6 rounded-full cursor-grab active:cursor-grabbing hover:bg-[var(--surface-hover)]"
                      style={{ color: 'var(--text-2)' }}
                    >
                      <GripHorizontal className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-mono">
                        {tile.w}×{tile.h}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTileOrder(tile.id, -1)}
                        title="Выше"
                        aria-label="Переместить выше"
                        className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                        style={{ color: 'var(--text-2)' }}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === tiles.length - 1}
                        onClick={() => moveTileOrder(tile.id, 1)}
                        title="Ниже"
                        aria-label="Переместить ниже"
                        className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                        style={{ color: 'var(--text-2)' }}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {tile.type === 'showcase' && (
                    <button
                      type="button"
                      onClick={() => setPickerTileId(tile.id)}
                      className="inline-flex items-center gap-1 px-2 h-6 rounded-full text-[11px] font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Images className="w-3 h-3" />
                      <span>Фото</span>
                    </button>
                  )}

                  {tile.type === 'custom' && (
                    <button
                      type="button"
                      onClick={() => setCustomBuilderTileId(tile.id)}
                      className="inline-flex items-center gap-1 px-2.5 h-6 rounded-full text-[11px] font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Layers className="w-3 h-3" />
                      <span>Блоки</span>
                    </button>
                  )}

                  {!isFullBleedShowcase && (
                    <button
                      type="button"
                      onClick={() => cycleTone(tile)}
                      title={`Фон: ${tile.tone === 'default' ? 'обычный' : tile.tone === 'accent' ? 'акцент' : 'фото'}`}
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                    >
                      <span
                        className="w-3 h-3 rounded-full border"
                        style={{
                          backgroundColor:
                            tile.tone === 'accent'
                              ? 'var(--accent)'
                              : tile.tone === 'photo'
                                ? '#f59e0b'
                                : 'var(--surface-2)',
                          borderColor: 'var(--border-strong)',
                        }}
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => removeTile(tile.id)}
                    title="Удалить плитку"
                    className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--danger-soft)]"
                    style={{ color: 'var(--danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  {!editMode && (
                    <button
                      type="button"
                      onClick={() => setActiveTileId(null)}
                      title="Готово"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Bottom-Right Free 2D Resize Handle */}
              {tileEditing && isDesktop && (
                <div
                  onPointerDown={(e) => startPointerResize(e, tile)}
                  title="Тяни угол для любого размера"
                  className="absolute bottom-1.5 right-1.5 z-30 w-6 h-6 rounded-lg flex items-end justify-end p-1 cursor-nwse-resize opacity-85 hover:opacity-100"
                  style={{
                    color: ghost?.tileId === tile.id ? 'var(--accent)' : 'var(--text-2)',
                    backgroundColor: isFullBleedShowcase ? 'rgba(0,0,0,0.5)' : 'transparent',
                  }}
                >
                  <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                    <path d="M10 1L1 10M10 5.5L5.5 10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </div>
              )}

              {/* Tile Body: top-aligned (justify-start), zero scroll in view mode (adaptive compact!) */}
              <div
                className={`relative z-10 flex-1 flex flex-col justify-start min-h-0 ${
                  tileEditing ? 'overflow-y-auto no-scrollbar' : 'overflow-hidden'
                } ${tileEditing && !isFullBleedShowcase ? 'pt-6' : ''} ${
                  tile.tone === 'photo' ? 'text-white' : ''
                }`}
              >
                <TileContent
                  tile={tile}
                  data={data}
                  isOwner={isOwner}
                  isDesktop={isDesktop}
                  editing={tileEditing}
                  onUpdate={(patch) => updateTile(tile.id, patch)}
                  onUploadAvatar={onUploadAvatar}
                  onDeleteAvatar={onDeleteAvatar}
                  onToggleFavorite={onToggleFavorite}
                  onNavigateAboutTab={onNavigateAboutTab}
                  onOpenSubmitWithMe={onOpenSubmitWithMe}
                  onOpenPhotoById={onOpenPhotoById}
                  onOpenAlbumById={onOpenAlbumById}
                  onNavigatePath={onNavigatePath}
                  onOpenCustomBuilder={() => setCustomBuilderTileId(tile.id)}
                  onToast={onToast}
                />
              </div>
            </article>
          );
        })}
      </div>

      {/* Cell-targeted Add Tile Modal when clicking an empty "+" cell on the grid */}
      {addTargetCell && addTargetCell !== 'top' && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAddTargetCell(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border p-5 space-y-3 shadow-2xl animate-fade"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">
                Добавить плитку в ячейку ({addTargetCell.col}, {addTargetCell.row})
              </span>
              <button
                type="button"
                onClick={() => setAddTargetCell(null)}
                className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {TILE_CATALOG.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addTile(item.type, addTargetCell)}
                    className="p-3 rounded-2xl border text-left flex items-start gap-2.5 cursor-pointer hover:border-[var(--accent-border)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{item.label}</div>
                      <div className="text-[10px] leading-snug mt-0.5" style={{ color: 'var(--muted)' }}>
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Showcase Photo Picker Modal */}
      {pickerTile && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPickerTileId(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[82vh] rounded-3xl border p-5 flex flex-col gap-4 shadow-2xl animate-fade"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <input
                type="text"
                value={pickerTile.title}
                onChange={(e) => updateTile(pickerTile.id, { title: e.target.value })}
                placeholder="Подпись витрины (можно оставить пустой)"
                className="flex-1 px-3 py-1.5 rounded-xl border text-xs font-medium"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
              <button
                type="button"
                onClick={() => setPickerTileId(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              Выбери от 1 до 4 фото для витрины ({(pickerTile.photoIds || []).length} / 4):
            </div>

            <div className="overflow-y-auto grid grid-cols-3 sm:grid-cols-5 auto-rows-max gap-2 pr-1">
              {data.photos.slice(0, 35).map((p) => {
                const selected = (pickerTile.photoIds || []).includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      const cur = pickerTile.photoIds || [];
                      if (selected) updateTile(pickerTile.id, { photoIds: cur.filter((x) => x !== p.id) });
                      else if (cur.length < 4) updateTile(pickerTile.id, { photoIds: [...cur, p.id] });
                    }}
                    className="relative w-full aspect-square rounded-xl overflow-hidden border-2 cursor-pointer block"
                    style={{
                      borderColor: selected ? 'var(--accent)' : 'transparent',
                      backgroundColor: 'var(--surface-2)',
                    }}
                  >
                    <img src={p.thumbUrl} alt="" className="w-full h-full object-cover block" />
                    {selected && (
                      <span
                        className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-white shadow"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <button
                type="button"
                onClick={() => setPickerTileId(null)}
                className="px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Modular Tile Block Builder Modal */}
      <CustomTileBuilderModal
        tile={customBuilderTile}
        photos={data.photos}
        onChange={(patch) => {
          if (customBuilderTile) updateTile(customBuilderTile.id, patch);
        }}
        onClose={() => setCustomBuilderTileId(null)}
      />
    </div>
  );
}

function TileContent({
  tile,
  data,
  isOwner,
  isDesktop,
  editing,
  onUpdate,
  onUploadAvatar,
  onDeleteAvatar,
  onToggleFavorite,
  onNavigateAboutTab,
  onOpenSubmitWithMe,
  onOpenPhotoById,
  onOpenAlbumById,
  onNavigatePath,
  onOpenCustomBuilder,
  onToast,
}: {
  tile: BentoTile;
  data: BentoDataset;
  isOwner: boolean;
  isDesktop: boolean;
  editing: boolean;
  onUpdate: (patch: Partial<BentoTile>) => void;
  onUploadAvatar: (file: File) => Promise<void>;
  onDeleteAvatar: () => Promise<void>;
  onToggleFavorite: (photo: Photo) => Promise<void>;
  onNavigateAboutTab: (tab: AboutNavTarget) => void;
  onOpenSubmitWithMe: () => void;
  onOpenPhotoById: (id: string) => void;
  onOpenAlbumById: (id: string) => void;
  onNavigatePath: (path: string) => void;
  onOpenCustomBuilder: () => void;
  onToast: (msg: string) => void;
}) {
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const charImgInputRef = useRef<HTMLInputElement>(null);
  const [randomIdx, setRandomIdx] = useState(() =>
    data.photos.length > 0 ? Math.floor(Math.random() * data.photos.length) : 0
  );

  const isPhotoTone = tile.tone === 'photo';
  const mutedColor = isPhotoTone ? 'rgba(255,255,255,0.72)' : 'var(--muted)';
  const text2Color = isPhotoTone ? 'rgba(255,255,255,0.88)' : 'var(--text-2)';
  const compact = isDesktop && tile.h === 1;
  const narrow = isDesktop && tile.w <= 4;

  const fieldStyle = {
    backgroundColor: isPhotoTone ? 'rgba(0,0,0,0.3)' : 'var(--surface-2)',
    borderColor: 'var(--border)',
    color: isPhotoTone ? '#fff' : 'var(--text)',
  };

  // 0. CUSTOM MODULAR TILE (mini page-builder inside a single Bento tile!)
  if (tile.type === 'custom') {
    return (
      <div className="w-full h-full flex flex-col justify-between gap-2.5">
        <CustomTileContent
          tile={tile}
          photos={data.photos}
          interactive={!editing}
          onOpenPhotoById={onOpenPhotoById}
          onNavigatePath={onNavigatePath}
        />
        {editing && (
          <div className="pt-1 flex items-center justify-start">
            <button
              type="button"
              onClick={onOpenCustomBuilder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer shadow-sm"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Настроить блоки ({(tile.customBlocks || []).length})</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // 1. PROFILE + CONTACTS (100% editable: avatar, name, optional tagline, bio, contacts title/toggle, links + URLs!)
  if (tile.type === 'profile') {
    const isWide = tile.w >= 8;
    const showContacts = tile.showContacts !== false;
    const avatarSrc = tile.avatarDataUrl !== undefined ? tile.avatarDataUrl : data.about.avatarUrl;
    const visibleLinks = compact ? (tile.links || []).slice(0, 2) : tile.links || [];

    return (
      <div className={`flex flex-col ${isWide ? 'md:flex-row md:items-start md:justify-between' : ''} gap-4 w-full`}>
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) {
              void onUploadAvatar(f).then(() => onUpdate({ avatarDataUrl: undefined }));
            }
          }}
        />

        <div className="flex items-start gap-4 min-w-0 flex-1">
          {/* Editable Avatar */}
          <div className="relative shrink-0">
            <div
              onClick={() => editing && avatarInputRef.current?.click()}
              title={editing ? 'Нажми, чтобы сменить аватар' : undefined}
              className={`${compact ? 'w-14 h-14 rounded-2xl' : 'w-24 h-24 rounded-[20px]'} overflow-hidden flex items-center justify-center relative ${
                editing ? 'cursor-pointer ring-2 ring-dashed ring-[var(--accent-border)]' : ''
              }`}
              style={{ backgroundColor: 'var(--surface-2)' }}
            >
              {avatarSrc ? (
                <img src={avatarSrc} alt="" className="w-full h-full object-cover" />
              ) : (
                <User className={compact ? 'w-6 h-6 opacity-40' : 'w-9 h-9 opacity-35'} />
              )}
              {editing && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white opacity-80 hover:opacity-100">
                  <Upload className="w-4 h-4" />
                </div>
              )}
            </div>
            {editing && avatarSrc && (
              <button
                type="button"
                onClick={() => {
                  void onDeleteAvatar().then(() => onUpdate({ avatarDataUrl: null }));
                }}
                title="Убрать аватар"
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            {editing ? (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={tile.displayName || ''}
                  onChange={(e) => onUpdate({ displayName: e.target.value })}
                  placeholder="Имя"
                  className="w-full px-2.5 py-1 rounded-lg border text-sm font-bold"
                  style={fieldStyle}
                />
                <input
                  type="text"
                  value={tile.tagline || ''}
                  onChange={(e) => onUpdate({ tagline: e.target.value })}
                  placeholder="Подзаголовок (пусто = скрыт)"
                  className="w-full px-2.5 py-1 rounded-lg border text-xs"
                  style={fieldStyle}
                />
                <textarea
                  rows={2}
                  value={tile.bio || ''}
                  onChange={(e) => onUpdate({ bio: e.target.value })}
                  placeholder="Описание о себе"
                  className="w-full px-2.5 py-1 rounded-lg border text-xs leading-relaxed resize-none"
                  style={fieldStyle}
                />
                <button
                  type="button"
                  onClick={() => onUpdate({ showContacts: !showContacts })}
                  className="text-[11px] cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  {showContacts ? 'Скрыть блок контактов' : '+ Показать блок контактов'}
                </button>
              </div>
            ) : (
              <>
                <h1 className={`${compact ? 'text-base' : 'text-2xl'} font-bold tracking-tight truncate`}>
                  {tile.displayName || data.about.displayName}
                </h1>
                {!compact && tile.tagline && tile.tagline.trim() !== '' && (
                  <div className="text-xs font-medium truncate" style={{ color: 'var(--accent)' }}>
                    {tile.tagline}
                  </div>
                )}
                <p
                  className={`${
                    compact
                      ? 'text-xs line-clamp-1'
                      : isDesktop
                        ? 'text-[13.5px] line-clamp-3'
                        : 'text-[13.5px]'
                  } leading-relaxed max-w-2xl`}
                  style={{ color: text2Color }}
                >
                  {tile.bio}
                </p>
              </>
            )}
          </div>
        </div>

        {/* Right Contacts (fully editable heading, labels, values, URLs!) */}
        {showContacts && (
          <div
            className={`${isWide ? 'md:w-80 lg:w-96 shrink-0 md:border-l md:pl-6' : 'pt-3 border-t'} space-y-1.5`}
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              {editing ? (
                <input
                  type="text"
                  value={tile.contactsTitle ?? 'Контакты'}
                  onChange={(e) => onUpdate({ contactsTitle: e.target.value })}
                  placeholder="Заголовок контактов"
                  className="w-36 px-2 py-0.5 rounded border text-[11px] font-semibold uppercase"
                  style={fieldStyle}
                />
              ) : (
                !compact && (
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: mutedColor }}>
                    {tile.contactsTitle ?? 'Контакты'}
                  </span>
                )
              )}
              {editing && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      links: [
                        ...(tile.links || []),
                        { id: `l-${Date.now()}`, label: 'Соцсеть', value: '@ник', url: 'https://' },
                      ],
                    })
                  }
                  className="text-[11px] inline-flex items-center gap-0.5 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3 h-3" />
                  <span>добавить</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {(editing ? tile.links || [] : visibleLinks).map((link, i) =>
                editing ? (
                  <div key={link.id} className="flex items-start gap-1 min-w-0">
                    <div className="min-w-0 flex-1 space-y-1">
                      <input
                        type="text"
                        value={link.label}
                        placeholder="Подпись"
                        onChange={(e) => {
                          const next = [...(tile.links || [])];
                          next[i] = { ...link, label: e.target.value };
                          onUpdate({ links: next });
                        }}
                        className="w-full px-1.5 py-0.5 rounded border text-[10px]"
                        style={fieldStyle}
                      />
                      <input
                        type="text"
                        value={link.value}
                        placeholder="Ник"
                        onChange={(e) => {
                          const next = [...(tile.links || [])];
                          next[i] = { ...link, value: e.target.value };
                          onUpdate({ links: next });
                        }}
                        className="w-full px-1.5 py-0.5 rounded border text-xs font-medium"
                        style={fieldStyle}
                      />
                      <input
                        type="text"
                        value={link.url}
                        placeholder="URL"
                        onChange={(e) => {
                          const next = [...(tile.links || [])];
                          next[i] = { ...link, url: e.target.value };
                          onUpdate({ links: next });
                        }}
                        className="w-full px-1.5 py-0.5 rounded border text-[10px] font-mono"
                        style={fieldStyle}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdate({ links: (tile.links || []).filter((x) => x.id !== link.id) })}
                      className="w-5 h-5 flex items-center justify-center shrink-0 cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <a
                    key={link.id}
                    href={link.url || '#'}
                    target={link.url?.startsWith('http') ? '_blank' : undefined}
                    rel="noreferrer"
                    onClick={(e) => {
                      if (!link.url || link.url === '#') {
                        e.preventDefault();
                        onToast(`Скопировано: ${link.value}`);
                      }
                    }}
                    className="group/link flex items-center justify-between gap-1.5 py-1 px-2 -mx-2 rounded-xl transition-colors hover:bg-[var(--surface-hover)] min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] truncate" style={{ color: mutedColor }}>
                        {link.label}
                      </div>
                      <div className="text-xs font-medium truncate">{link.value}</div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-0 group-hover/link:opacity-70 transition-opacity" />
                  </a>
                )
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. FULL-BLEED PHOTO SHOWCASE (adaptive layout when compact!)
  if (tile.type === 'showcase') {
    const picks = (
      tile.photoIds && tile.photoIds.length > 0
        ? tile.photoIds.map((id) => data.photos.find((p) => p.id === id)).filter(Boolean)
        : data.photos.slice(0, 4)
    ) as Photo[];

    const maxVisible = compact ? (tile.w <= 4 ? 1 : tile.w <= 8 ? 2 : 4) : 4;
    const shown = picks.slice(0, maxVisible);
    const count = shown.length;
    const gridClass =
      count <= 1
        ? 'grid-cols-1 grid-rows-1'
        : count === 2
          ? 'grid-cols-2 grid-rows-1'
          : count === 3
            ? 'grid-cols-3 grid-rows-1'
            : compact
              ? 'grid-cols-4 grid-rows-1'
              : 'grid-cols-2 grid-rows-2';

    return (
      <div className="relative w-full h-full">
        {tile.title && (
          <div className="pointer-events-none absolute top-3 left-3 z-10 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-xs font-medium text-white">
            {tile.title}
          </div>
        )}
        <div className={`grid ${gridClass} gap-1 w-full h-full`}>
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => !editing && onOpenPhotoById(p.id)}
              className="relative overflow-hidden w-full h-full cursor-pointer group/pic"
              style={{ backgroundColor: 'var(--surface-2)' }}
            >
              <img
                src={p.thumbUrl}
                alt={p.title}
                className="w-full h-full object-cover block transition-transform duration-300 group-hover/pic:scale-105"
              />
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 3. GEAR / LIST (top-aligned + fits 4 items cleanly in 2x3 / 3x2 + compact truncation!)
  if (tile.type === 'gear') {
    const allItems = tile.items || [];
    const denseGear = isDesktop && (tile.h === 2 || tile.w <= 3);
    const veryNarrow = isDesktop && tile.w <= 2;
    const maxItems = compact ? 1 : tile.h === 2 ? 4 : allItems.length;
    const shownItems = editing ? allItems : allItems.slice(0, maxItems);
    const hiddenCount = !editing ? Math.max(0, allItems.length - shownItems.length) : 0;

    return (
      <div className={`${denseGear ? 'space-y-1.5' : 'space-y-2'} w-full`}>
        {editing ? (
          <input
            type="text"
            value={tile.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold"
            style={fieldStyle}
          />
        ) : (
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold truncate">{tile.title}</h2>
            {hiddenCount > 0 && (
              <span className="text-[11px] font-mono shrink-0" style={{ color: mutedColor }}>
                +{hiddenCount}
              </span>
            )}
          </div>
        )}

        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {shownItems.map((it, i) => (
            <div
              key={it.id}
              className={`${
                compact ? 'py-1' : denseGear ? 'py-1.5' : 'py-2'
              } first:pt-0 last:pb-0 flex items-center justify-between gap-2`}
              style={{ borderColor: 'var(--border)' }}
            >
              {editing ? (
                <div className="flex items-start gap-1.5 w-full min-w-0">
                  <div className="flex-1 min-w-0 space-y-1">
                    <input
                      type="text"
                      value={it.label}
                      placeholder="Название"
                      onChange={(e) => {
                        const next = [...allItems];
                        next[i] = { ...it, label: e.target.value };
                        onUpdate({ items: next });
                      }}
                      className="w-full px-2 py-1 rounded border text-xs font-medium"
                      style={fieldStyle}
                    />
                    <input
                      type="text"
                      value={it.sub || ''}
                      placeholder="Описание"
                      onChange={(e) => {
                        const next = [...allItems];
                        next[i] = { ...it, sub: e.target.value };
                        onUpdate({ items: next });
                      }}
                      className="w-full px-2 py-0.5 rounded border text-[11px]"
                      style={fieldStyle}
                    />
                  </div>
                  <input
                    type="text"
                    value={it.value}
                    placeholder="Тип"
                    onChange={(e) => {
                      const next = [...allItems];
                      next[i] = { ...it, value: e.target.value };
                      onUpdate({ items: next });
                    }}
                    className="w-24 shrink-0 px-2 py-1 rounded border text-[11px] font-mono"
                    style={fieldStyle}
                  />
                  <button
                    type="button"
                    onClick={() => onUpdate({ items: allItems.filter((x) => x.id !== it.id) })}
                    className="w-6 h-6 flex items-center justify-center shrink-0 cursor-pointer mt-0.5"
                    style={{ color: 'var(--danger)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`${
                        compact ? 'text-xs' : denseGear ? 'text-[12.5px] leading-tight' : 'text-[13px]'
                      } font-medium truncate`}
                    >
                      {it.label}
                    </div>
                    {!compact && it.sub && (
                      <div
                        className={`${
                          denseGear ? 'text-[11px] leading-tight mt-0.5' : 'text-xs mt-0.5'
                        } truncate`}
                        style={{ color: mutedColor }}
                      >
                        {it.sub}
                      </div>
                    )}
                  </div>
                  {!veryNarrow && it.value && (
                    <span
                      className={`${
                        denseGear ? 'text-[10px] max-w-[68px]' : 'text-[11px]'
                      } font-mono shrink-0 truncate`}
                      style={{ color: mutedColor }}
                    >
                      {it.value}
                    </span>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        {editing && (
          <button
            type="button"
            onClick={() =>
              onUpdate({
                items: [
                  ...allItems,
                  { id: `g-${Date.now()}`, label: 'Новый предмет', value: 'Оптика', sub: '' },
                ],
              })
            }
            className="text-xs inline-flex items-center gap-1 cursor-pointer pt-1"
            style={{ color: 'var(--accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить пункт</span>
          </button>
        )}
      </div>
    );
  }

  // 4. TEXT NOTE (with optional editable button/link + compact line-clamp!)
  if (tile.type === 'text') {
    return (
      <div className="space-y-2 w-full">
        {editing ? (
          <div className="space-y-1.5">
            <input
              type="text"
              value={tile.title}
              placeholder="Заголовок"
              onChange={(e) => onUpdate({ title: e.target.value })}
              className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold"
              style={fieldStyle}
            />
            <textarea
              rows={3}
              value={tile.text || ''}
              placeholder="Текст"
              onChange={(e) => onUpdate({ text: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border text-xs leading-relaxed resize-none"
              style={fieldStyle}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={tile.buttonLabel || ''}
                placeholder="Кнопка (необяз.)"
                onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
                className="px-2 py-1 rounded border text-[11px]"
                style={fieldStyle}
              />
              <input
                type="text"
                value={tile.buttonUrl || ''}
                placeholder="Ссылка URL"
                onChange={(e) => onUpdate({ buttonUrl: e.target.value })}
                className="px-2 py-1 rounded border text-[11px] font-mono"
                style={fieldStyle}
              />
            </div>
          </div>
        ) : (
          <>
            {tile.title && <h2 className="text-sm font-semibold truncate pr-6">{tile.title}</h2>}
            <p
              className={`${compact ? 'text-xs line-clamp-2' : tile.h === 2 ? 'text-[13px] line-clamp-5' : 'text-[13.5px]'} leading-relaxed whitespace-pre-line`}
              style={{ color: text2Color }}
            >
              {tile.text}
            </p>
            {!compact && tile.buttonLabel && (
              <a
                href={tile.buttonUrl || '#'}
                target={tile.buttonUrl?.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium pt-1"
                style={{ color: 'var(--accent)' }}
              >
                <span>{tile.buttonLabel}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}
          </>
        )}
      </div>
    );
  }

  // 5. LINKS (modern interactive mini-tiles with service icons, titles & copy/open!)
  if (tile.type === 'links') {
    const allLinks = tile.links || [];
    const colsClass =
      tile.w <= 3 ? 'grid-cols-1' : tile.w >= 7 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2';
    const maxShown = compact
      ? tile.w <= 3
        ? 1
        : 2
      : tile.h === 2
        ? tile.w <= 3
          ? 2
          : tile.w >= 7
            ? 6
            : 4
        : allLinks.length;
    const shownLinks = editing ? allLinks : allLinks.slice(0, maxShown);

    const resolveLinkVisual = (label: string, value: string, url: string) => {
      const hay = `${label} ${value} ${url}`.toLowerCase();
      if (hay.includes('telegram') || hay.includes('t.me') || hay.includes('тг')) {
        return { Icon: Send, bg: 'rgba(56, 189, 248, 0.14)', color: '#38bdf8' };
      }
      if (hay.includes('discord') || hay.includes('дискорд')) {
        return { Icon: MessageCircle, bg: 'rgba(129, 140, 248, 0.16)', color: '#818cf8' };
      }
      if (hay.includes('mail') || hay.includes('почт') || hay.includes('mailto:')) {
        return { Icon: Mail, bg: 'rgba(251, 191, 36, 0.15)', color: '#f59e0b' };
      }
      if (hay.includes('youtube') || hay.includes('youtu.be') || hay.includes('twitch')) {
        return { Icon: Play, bg: 'rgba(244, 63, 94, 0.15)', color: '#f43f5e' };
      }
      if (hay.includes('фото') || hay.includes('instagram') || hay.includes('камер') || hay.includes('канал')) {
        return { Icon: Camera, bg: 'rgba(168, 85, 247, 0.15)', color: '#a855f7' };
      }
      if (hay.includes('http://') || hay.includes('https://') || hay.includes('.ru') || hay.includes('.com')) {
        return { Icon: Globe, bg: 'var(--accent-soft)', color: 'var(--accent)' };
      }
      return { Icon: Link2, bg: 'var(--accent-soft)', color: 'var(--accent)' };
    };

    const resolveHref = (rawUrl: string, rawVal: string): string | null => {
      const u = (rawUrl || '').trim();
      if (u && u !== '#' && u !== 'https://') {
        if (/^(https?:\/\/|mailto:)/i.test(u)) return u;
        if (u.startsWith('@') && u.length > 1) return `https://t.me/${u.slice(1)}`;
        if (/^t\.me\//i.test(u)) return `https://${u}`;
        if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(u)) return `https://${u}`;
      }
      const v = (rawVal || '').trim();
      if (/^t\.me\//i.test(v)) return `https://${v}`;
      if (/^https?:\/\//i.test(v)) return v;
      return null;
    };

    const isAccentTone = tile.tone === 'accent';

    return (
      <div className="flex flex-col h-full w-full gap-2.5">
        {editing ? (
          <input
            type="text"
            value={tile.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold shrink-0"
            style={fieldStyle}
          />
        ) : (
          tile.title && <h2 className="text-sm font-semibold truncate pr-6 shrink-0">{tile.title}</h2>
        )}

        {editing ? (
          <div className="space-y-1.5 w-full overflow-y-auto pr-0.5">
            {shownLinks.map((link, i) => (
              <div
                key={link.id}
                className="flex items-center gap-1.5 p-1.5 rounded-xl border w-full min-w-0"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <input
                  type="text"
                  value={link.label}
                  placeholder="Название"
                  onChange={(e) => {
                    const next = [...allLinks];
                    next[i] = { ...link, label: e.target.value };
                    onUpdate({ links: next });
                  }}
                  className="w-24 shrink-0 px-2 py-1 rounded-lg border text-xs font-medium"
                  style={fieldStyle}
                />
                <input
                  type="text"
                  value={link.value}
                  placeholder="Ник / подпись"
                  onChange={(e) => {
                    const next = [...allLinks];
                    next[i] = { ...link, value: e.target.value };
                    onUpdate({ links: next });
                  }}
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg border text-xs"
                  style={fieldStyle}
                />
                <input
                  type="text"
                  value={link.url}
                  placeholder="URL"
                  onChange={(e) => {
                    const next = [...allLinks];
                    next[i] = { ...link, url: e.target.value };
                    onUpdate({ links: next });
                  }}
                  className="w-24 shrink-0 px-2 py-1 rounded-lg border text-[10px] font-mono"
                  style={fieldStyle}
                />
                <button
                  type="button"
                  onClick={() => onUpdate({ links: allLinks.filter((x) => x.id !== link.id) })}
                  className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 cursor-pointer hover:bg-rose-500/15"
                  style={{ color: 'var(--danger)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className={`grid ${colsClass} gap-2 flex-1 min-h-0 content-start`}>
            {shownLinks.map((link) => {
              const href = resolveHref(link.url, link.value);
              const { Icon, bg, color } = resolveLinkVisual(link.label, link.value, link.url);
              const handleCopy = () => {
                const text = link.value || link.label;
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(text).catch(() => undefined);
                }
                onToast(`Скопировано: ${text}`);
              };

              const cardStyle: React.CSSProperties = isAccentTone
                ? {
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: '#ffffff',
                  }
                : {
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  };

              const innerContent = compact ? (
                <>
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={
                      isAccentTone
                        ? { backgroundColor: 'rgba(255,255,255,0.18)', color: '#fff' }
                        : { backgroundColor: bg, color }
                    }
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate leading-tight">{link.label || link.value}</div>
                    {link.value && link.label && (
                      <div
                        className="text-[10.5px] truncate leading-tight mt-0.5"
                        style={{ color: isAccentTone ? 'rgba(255,255,255,0.75)' : 'var(--muted)' }}
                      >
                        {link.value}
                      </div>
                    )}
                  </div>
                  {href ? (
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover/lt:opacity-100 transition-opacity" />
                  ) : (
                    <Copy className="w-3 h-3 shrink-0 opacity-45 group-hover/lt:opacity-95 transition-opacity" />
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={
                        isAccentTone
                          ? { backgroundColor: 'rgba(255,255,255,0.18)', color: '#fff' }
                          : { backgroundColor: bg, color }
                      }
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    {href ? (
                      <ArrowUpRight
                        className="w-3.5 h-3.5 shrink-0 opacity-45 group-hover/lt:opacity-100 group-hover/lt:translate-x-0.5 group-hover/lt:-translate-y-0.5 transition-all"
                        style={{ color: isAccentTone ? '#fff' : 'var(--muted)' }}
                      />
                    ) : (
                      <Copy
                        className="w-3.5 h-3.5 shrink-0 opacity-45 group-hover/lt:opacity-100 transition-opacity"
                        style={{ color: isAccentTone ? '#fff' : 'var(--muted)' }}
                      />
                    )}
                  </div>

                  <div className="min-w-0 w-full mt-2">
                    <div className="text-[12.5px] font-semibold truncate leading-snug">
                      {link.label || link.value}
                    </div>
                    {link.value && link.label && (
                      <div
                        className="text-[11px] truncate leading-snug mt-0.5"
                        style={{ color: isAccentTone ? 'rgba(255,255,255,0.75)' : 'var(--muted)' }}
                      >
                        {link.value}
                      </div>
                    )}
                  </div>
                </>
              );

              if (href) {
                return (
                  <a
                    key={link.id}
                    href={href}
                    target={href.startsWith('http') ? '_blank' : undefined}
                    rel="noreferrer"
                    className={`group/lt rounded-2xl border transition-all duration-150 hover:border-[var(--accent-border)] hover:-translate-y-0.5 ${
                      compact
                        ? 'px-2.5 py-2 flex items-center gap-2'
                        : 'p-3 flex flex-col justify-between min-h-[78px]'
                    }`}
                    style={cardStyle}
                  >
                    {innerContent}
                  </a>
                );
              }

              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={handleCopy}
                  className={`group/lt rounded-2xl border text-left cursor-pointer transition-all duration-150 hover:border-[var(--accent-border)] hover:-translate-y-0.5 ${
                    compact
                      ? 'px-2.5 py-2 flex items-center gap-2'
                      : 'p-3 flex flex-col justify-between min-h-[78px]'
                  }`}
                  style={cardStyle}
                >
                  {innerContent}
                </button>
              );
            })}
          </div>
        )}

        {editing && (
          <button
            type="button"
            onClick={() =>
              onUpdate({
                links: [
                  ...allLinks,
                  { id: `l-${Date.now()}`, label: 'Telegram', value: '@handle', url: '' },
                ],
              })
            }
            className="text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
            style={{ color: 'var(--accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить ссылку</span>
          </button>
        )}
      </div>
    );
  }

  // 6. STATS (LIVE backend counts + clickable navigation + 100% editable!)
  if (tile.type === 'stats') {
    const resolveAutoVal = (key?: 'photos' | 'albums' | 'people' | 'events') => {
      if (key === 'photos') return String(data.photosCount);
      if (key === 'albums') return String(data.albumsCount);
      if (key === 'people') return String(data.peopleCount);
      if (key === 'events') return String(data.events.length);
      return null;
    };

    const resolveAutoRoute = (key?: 'photos' | 'albums' | 'people' | 'events'): string | null => {
      if (key === 'photos') return '/photos';
      if (key === 'albums') return '/albums';
      if (key === 'people') return '/search';
      if (key === 'events') return '/about/events';
      return null;
    };

    const statItems =
      tile.statsItems && tile.statsItems.length > 0
        ? tile.statsItems
        : [
            { id: 's1', label: 'Фото', value: String(data.photosCount), autoKey: 'photos' as const },
            { id: 's2', label: 'Альбомы', value: String(data.albumsCount), autoKey: 'albums' as const },
            { id: 's3', label: 'Люди', value: String(data.peopleCount), autoKey: 'people' as const },
            { id: 's4', label: 'Ивенты', value: String(data.events.length), autoKey: 'events' as const },
          ];

    const shownStats = editing ? statItems : compact ? statItems.slice(0, narrow ? 2 : 4) : statItems;
    const colsClass =
      compact && !narrow
        ? 'grid-cols-4'
        : isDesktop && tile.w >= 8
          ? 'grid-cols-4'
          : isDesktop && tile.w <= 2
            ? 'grid-cols-1'
            : 'grid-cols-2';

    return (
      <div className="space-y-3 w-full">
        {editing ? (
          <input
            type="text"
            value={tile.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold"
            style={fieldStyle}
          />
        ) : (
          <h2 className="text-sm font-semibold truncate pr-6">{tile.title}</h2>
        )}

        {editing ? (
          <div className="space-y-1.5">
            {statItems.map((st, i) => (
              <div key={st.id} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={resolveAutoVal(st.autoKey) ?? st.value}
                  placeholder="Значение"
                  onChange={(e) => {
                    const next = [...statItems];
                    next[i] = { ...st, value: e.target.value, autoKey: undefined };
                    onUpdate({ statsItems: next });
                  }}
                  className="w-20 px-2 py-1 rounded border text-xs font-mono font-bold"
                  style={fieldStyle}
                />
                <input
                  type="text"
                  value={st.label}
                  placeholder="Подпись"
                  onChange={(e) => {
                    const next = [...statItems];
                    next[i] = { ...st, label: e.target.value };
                    onUpdate({ statsItems: next });
                  }}
                  className="flex-1 min-w-0 px-2 py-1 rounded border text-xs"
                  style={fieldStyle}
                />
                <button
                  type="button"
                  onClick={() => onUpdate({ statsItems: statItems.filter((x) => x.id !== st.id) })}
                  className="w-5 h-5 flex items-center justify-center shrink-0 cursor-pointer"
                  style={{ color: 'var(--danger)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  statsItems: [...statItems, { id: `st-${Date.now()}`, label: 'Показатель', value: '10' }],
                })
              }
              className="text-xs inline-flex items-center gap-1 cursor-pointer pt-1"
              style={{ color: 'var(--accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить показатель</span>
            </button>
          </div>
        ) : (
          <div className={`grid gap-2.5 ${colsClass}`}>
            {shownStats.map((st) => {
              const displayVal = resolveAutoVal(st.autoKey) ?? st.value;
              const targetRoute = resolveAutoRoute(st.autoKey);
              if (targetRoute) {
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onNavigatePath(targetRoute)}
                    className="group/stat min-w-0 text-left px-2.5 py-1.5 -mx-2.5 -my-1.5 rounded-xl transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    <div className={`${compact ? 'text-lg' : 'text-2xl'} font-bold font-mono tabular-nums truncate group-hover/stat:text-[var(--accent)] transition-colors`}>
                      {displayVal}
                    </div>
                    <div className={`${compact ? 'text-[10px]' : 'text-xs'} truncate flex items-center gap-1`} style={{ color: mutedColor }}>
                      <span className="truncate">{st.label}</span>
                      <ArrowUpRight className="w-3 h-3 opacity-0 group-hover/stat:opacity-100 transition-opacity shrink-0" />
                    </div>
                  </button>
                );
              }
              return (
                <div key={st.id} className="min-w-0">
                  <div className={`${compact ? 'text-lg' : 'text-2xl'} font-bold font-mono tabular-nums truncate`}>
                    {displayVal}
                  </div>
                  <div className={`${compact ? 'text-[10px]' : 'text-xs'} truncate`} style={{ color: mutedColor }}>
                    {st.label}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 7. RANDOM SPOTLIGHT PHOTO (interactive shuffle + live owner favorite + EXIF + click to open!)
  if (tile.type === 'random') {
    const safeIdx = data.photos.length > 0 ? randomIdx % data.photos.length : 0;
    const photo = data.photos[safeIdx] || null;
    const exif = photo
      ? [photo.focalLength, photo.aperture, photo.iso ? `ISO ${photo.iso}` : null].filter(Boolean).join(' · ')
      : '';

    const handleShuffle = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (data.photos.length <= 1) return;
      let next = Math.floor(Math.random() * data.photos.length);
      if (next === safeIdx) next = (safeIdx + 1) % data.photos.length;
      setRandomIdx(next);
    };

    return (
      <div className="relative w-full h-full min-h-[220px]">
        {photo ? (
          <>
            <img
              src={photo.mediumUrl}
              alt={photo.title}
              onClick={() => !editing && onOpenPhotoById(photo.id)}
              className="w-full h-full object-cover block cursor-pointer transition-transform duration-500 hover:scale-[1.03]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/35" />

            {/* Top bar: title + interactive shuffle & favorite buttons */}
            <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2">
              {editing ? (
                <input
                  type="text"
                  value={tile.title}
                  onChange={(e) => onUpdate({ title: e.target.value })}
                  className="px-2.5 py-1 rounded-full bg-black/70 border border-white/20 text-xs text-white max-w-[160px]"
                />
              ) : (
                <span className="px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-xs font-medium text-white truncate">
                  {tile.title || 'Случайный кадр'}
                </span>
              )}

              {!editing && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {isOwner && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onToggleFavorite(photo);
                      }}
                      title={photo.isFavorite ? 'Убрать из избранного' : 'В избранное'}
                      aria-label="Избранное"
                      className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                      style={{ color: photo.isFavorite ? '#f43f5e' : '#ffffff' }}
                    >
                      <Heart className="w-4 h-4" fill={photo.isFavorite ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleShuffle}
                    title="Другой случайный кадр"
                    aria-label="Следующий случайный кадр"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-xs font-medium text-white cursor-pointer transition-transform active:scale-95"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">ещё</span>
                  </button>
                </div>
              )}
            </div>

            {/* Bottom info & click-through */}
            <button
              type="button"
              onClick={() => !editing && onOpenPhotoById(photo.id)}
              className="absolute bottom-3 left-3 right-3 z-10 flex items-end justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate drop-shadow">{photo.title}</div>
                {(exif || photo.place) && (
                  <div className="text-[10px] font-mono text-white/75 truncate">
                    {[photo.place, exif].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
              <span className="w-7 h-7 rounded-full bg-white/15 backdrop-blur-md text-white flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs p-6" style={{ color: mutedColor }}>
            <Shuffle className="w-5 h-5 opacity-50" />
            <span>Нет фото в галерее</span>
          </div>
        )}
      </div>
    );
  }

  // 8. LIVE ALBUMS TILE (interactive clickable real albums from backend!)
  if (tile.type === 'albums') {
    const shownAlbums = data.albums.slice(0, compact ? 2 : tile.h >= 3 ? 6 : 4);
    return (
      <div className="space-y-3 w-full">
        <div className="flex items-center justify-between gap-2 pr-6">
          {editing ? (
            <input
              type="text"
              value={tile.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold"
              style={fieldStyle}
            />
          ) : (
            <h2 className="text-sm font-semibold truncate">{tile.title || 'Альбомы'}</h2>
          )}
          {!editing && (
            <button
              type="button"
              onClick={() => onNavigatePath('/albums')}
              className="text-xs cursor-pointer shrink-0"
              style={{ color: 'var(--accent)' }}
            >
              все
            </button>
          )}
        </div>

        {shownAlbums.length === 0 ? (
          <div className="text-xs py-3" style={{ color: mutedColor }}>
            Альбомов пока нет
          </div>
        ) : (
          <div className={`grid gap-2.5 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-2'}`}>
            {shownAlbums.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => !editing && onOpenAlbumById(alb.id)}
                className="group/alb flex items-center gap-2.5 p-1.5 -m-1 rounded-xl text-left transition-colors hover:bg-[var(--surface-hover)] cursor-pointer min-w-0"
              >
                <div
                  className="w-11 h-11 rounded-xl overflow-hidden border shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  {alb.coverUrl ? (
                    <img
                      src={alb.coverUrl}
                      alt={alb.name}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover/alb:scale-105"
                    />
                  ) : (
                    <FolderOpen className="w-4 h-4 opacity-50" style={{ color: mutedColor }} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate group-hover/alb:text-[var(--accent)] transition-colors">
                    {alb.name}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums" style={{ color: mutedColor }}>
                    {alb.photoCount} фото
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 9. LIVE PHOTOS-WITH-ME TILE (live mosaic + interactive "Прислать фото" CTA!)
  if (tile.type === 'with-me') {
    const recent = data.photosWithMe.slice(0, compact ? 3 : 4);
    return (
      <div className="space-y-3 w-full">
        <div className="flex items-center justify-between gap-2 pr-6">
          {editing ? (
            <input
              type="text"
              value={tile.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold"
              style={fieldStyle}
            />
          ) : (
            <h2 className="text-sm font-semibold truncate">{tile.title || 'Фото со мной'}</h2>
          )}
          {!editing && (
            <button
              type="button"
              onClick={() => onNavigateAboutTab('with-me')}
              className="text-xs cursor-pointer shrink-0"
              style={{ color: 'var(--accent)' }}
            >
              все ({data.photosWithMe.length})
            </button>
          )}
        </div>

        {recent.length > 0 ? (
          <div className="grid grid-cols-4 gap-1.5">
            {recent.map((wm) => (
              <button
                key={wm.id}
                type="button"
                onClick={() => !editing && onNavigateAboutTab('with-me')}
                className="aspect-square rounded-xl overflow-hidden border cursor-pointer group/wm"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <img
                  src={wm.thumbUrl}
                  alt={wm.caption || wm.photographer || ''}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover/wm:scale-105"
                />
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs leading-relaxed" style={{ color: mutedColor }}>
            Снимал меня на ивенте или прогулке? Закинь кадры — после проверки они появятся в галерее.
          </p>
        )}

        {editing ? (
          <input
            type="text"
            value={tile.buttonLabel ?? 'Прислать фото со мной'}
            placeholder="Текст кнопки"
            onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
            className="w-full px-2.5 py-1 rounded-lg border text-xs"
            style={fieldStyle}
          />
        ) : (
          <button
            type="button"
            onClick={onOpenSubmitWithMe}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{tile.buttonLabel || 'Прислать фото со мной'}</span>
          </button>
        )}
      </div>
    );
  }

  // 10. CHARACTER (live palette chips + editable title, desc, button, preview photo!)
  if (tile.type === 'character') {
    const cover =
      tile.customImageUrl !== undefined
        ? tile.customImageUrl
        : data.about.suitPhotos[0] || data.about.refSheetUrl || data.about.avatarUrl;
    const palette = data.about.palette || [];

    return (
      <div className="flex items-start justify-between gap-4 w-full">
        <input
          ref={charImgInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) {
              void fileToResizedDataUrl(f).then((url) => onUpdate({ customImageUrl: url }));
            }
          }}
        />
        <div className="space-y-2 min-w-0 flex-1">
          {editing ? (
            <div className="space-y-1.5">
              <input
                type="text"
                value={tile.title}
                placeholder="Имя персонажа"
                onChange={(e) => onUpdate({ title: e.target.value })}
                className="w-full px-2.5 py-1 rounded-lg border text-sm font-bold"
                style={fieldStyle}
              />
              <textarea
                rows={2}
                value={tile.text || ''}
                placeholder="Описание"
                onChange={(e) => onUpdate({ text: e.target.value })}
                className="w-full px-2.5 py-1 rounded-lg border text-xs resize-none"
                style={fieldStyle}
              />
              <input
                type="text"
                value={tile.buttonLabel ?? 'Открыть персонажа'}
                placeholder="Текст ссылки"
                onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
                className="w-full px-2.5 py-1 rounded-lg border text-xs"
                style={fieldStyle}
              />
            </div>
          ) : (
            <>
              <div>
                <h2 className={`${compact ? 'text-sm' : 'text-base'} font-bold truncate`}>
                  {tile.title || data.about.fursuiter?.characterName || 'Персонаж'}
                </h2>
                <p className={`${compact ? 'text-[11px] line-clamp-1' : 'text-xs line-clamp-2'} leading-relaxed mt-0.5`} style={{ color: mutedColor }}>
                  {tile.text || data.about.fursuiter?.species || 'Референс, палитра и фото сьюта'}
                </p>
              </div>
              {!compact && palette.length > 0 && (
                <div className="flex items-center flex-wrap gap-1.5">
                  {palette.slice(0, 6).map((hex, i) => (
                    <button
                      key={`${hex}-${i}`}
                      type="button"
                      title={`Скопировать ${hex}`}
                      onClick={() => {
                        void navigator.clipboard?.writeText(hex).catch(() => undefined);
                        onToast(`Цвет ${hex} скопирован`);
                      }}
                      className="w-5 h-5 rounded-full border cursor-pointer transition-transform hover:scale-110"
                      style={{ backgroundColor: hex, borderColor: 'var(--border-strong)' }}
                    />
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => onNavigateAboutTab('character')}
                className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <span className="truncate">{tile.buttonLabel || 'Открыть персонажа'}</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </>
          )}
        </div>
        {(cover || editing) && !narrow && (
          <div
            onClick={() => editing && charImgInputRef.current?.click()}
            className={`${compact ? 'w-14 h-16 rounded-xl' : 'w-20 h-24 rounded-2xl'} overflow-hidden shrink-0 relative flex items-center justify-center ${
              editing ? 'cursor-pointer ring-2 ring-dashed ring-[var(--accent-border)]' : ''
            }`}
            style={{ backgroundColor: 'var(--surface-2)' }}
          >
            {cover ? <img src={cover} alt="" className="w-full h-full object-cover" /> : <PawPrint className="w-5 h-5 opacity-40" />}
            {editing && (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white">
                <Upload className="w-4 h-4" />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 11. EVENTS (LIVE synced with /api/events + upcoming badge + optional custom items!)
  const hasCustomEvents = Boolean(tile.eventItems && tile.eventItems.length > 0);
  const evList: Array<{ id: string; title: string; location: string; dateLabel: string; isPast?: boolean }> =
    hasCustomEvents
      ? tile.eventItems!
      : data.events.slice(0, 5).map((e) => ({
          id: e.id,
          title: e.title,
          location: e.location,
          dateLabel: e.dateLabel,
          isPast: e.isPast,
        }));
  const shownEv = editing ? evList : evList.slice(0, compact ? 1 : tile.h === 2 ? 3 : evList.length);

  return (
    <div className="space-y-2 w-full">
      <div className="flex items-center justify-between gap-2 pr-6">
        {editing ? (
          <input
            type="text"
            value={tile.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            className="w-full px-2.5 py-1 rounded-lg border text-sm font-semibold"
            style={fieldStyle}
          />
        ) : (
          <h2 className="text-sm font-semibold truncate">{tile.title || 'Ивенты'}</h2>
        )}
        {!editing && (
          <button
            type="button"
            onClick={() => onNavigateAboutTab('events')}
            className="text-xs cursor-pointer shrink-0"
            style={{ color: 'var(--accent)' }}
          >
            все
          </button>
        )}
      </div>

      {shownEv.length === 0 && !editing ? (
        <div className="text-xs py-2" style={{ color: mutedColor }}>
          Предстоящих событий пока нет
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {shownEv.map((ev, i) => (
            <div
              key={ev.id}
              onClick={() => !editing && onNavigateAboutTab('events')}
              className={`${compact ? 'py-1' : 'py-1.5'} first:pt-0 last:pb-0 flex items-center justify-between gap-2 ${
                !editing ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''
              }`}
              style={{ borderColor: 'var(--border)' }}
            >
              {editing ? (
                <div className="flex items-center gap-1 w-full min-w-0">
                  <input
                    type="text"
                    value={ev.title}
                    placeholder="Название"
                    onChange={(e) => {
                      const next = evList.map((x) => ({ id: x.id, title: x.title, location: x.location, dateLabel: x.dateLabel }));
                      next[i] = { ...next[i], title: e.target.value };
                      onUpdate({ eventItems: next });
                    }}
                    className="flex-1 min-w-0 px-1.5 py-0.5 rounded border text-xs font-medium"
                    style={fieldStyle}
                  />
                  <input
                    type="text"
                    value={ev.location}
                    placeholder="Город"
                    onChange={(e) => {
                      const next = evList.map((x) => ({ id: x.id, title: x.title, location: x.location, dateLabel: x.dateLabel }));
                      next[i] = { ...next[i], location: e.target.value };
                      onUpdate({ eventItems: next });
                    }}
                    className="w-20 shrink-0 px-1.5 py-0.5 rounded border text-[11px]"
                    style={fieldStyle}
                  />
                  <input
                    type="text"
                    value={ev.dateLabel}
                    placeholder="Дата"
                    onChange={(e) => {
                      const next = evList.map((x) => ({ id: x.id, title: x.title, location: x.location, dateLabel: x.dateLabel }));
                      next[i] = { ...next[i], dateLabel: e.target.value };
                      onUpdate({ eventItems: next });
                    }}
                    className="w-16 shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-mono"
                    style={fieldStyle}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        eventItems: evList
                          .filter((x) => x.id !== ev.id)
                          .map((x) => ({ id: x.id, title: x.title, location: x.location, dateLabel: x.dateLabel })),
                      })
                    }
                    className="w-5 h-5 flex items-center justify-center shrink-0 cursor-pointer"
                    style={{ color: 'var(--danger)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium truncate">{ev.title}</span>
                      {ev.isPast === false && (
                        <span
                          className="px-1.5 py-0.2 rounded-full text-[9px] font-semibold shrink-0"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          скоро
                        </span>
                      )}
                    </div>
                    {!compact && ev.location && (
                      <div className="text-[11px] truncate" style={{ color: mutedColor }}>
                        {ev.location}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] font-mono shrink-0" style={{ color: mutedColor }}>
                    {ev.dateLabel}
                  </span>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() =>
              onUpdate({
                eventItems: [
                  ...evList.map((x) => ({ id: x.id, title: x.title, location: x.location, dateLabel: x.dateLabel })),
                  { id: `ev-${Date.now()}`, title: 'Новое событие', location: 'Москва', dateLabel: '2026' },
                ],
              })
            }
            className="text-xs inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить</span>
          </button>
          {hasCustomEvents && (
            <button
              type="button"
              onClick={() => onUpdate({ eventItems: [] })}
              className="text-[11px] cursor-pointer hover:underline"
              style={{ color: mutedColor }}
            >
              Синхронизировать с разделом «Ивенты»
            </button>
          )}
        </div>
      )}
    </div>
  );
}
