import {
  BarChart3,
  Calendar,
  Camera,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  PawPrint,
  Shuffle,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  AboutProfile,
  Album,
  BentoTile,
  BentoTileSize,
  BentoTileType,
  EventItem,
  Photo,
  PhotoWithMe,
} from '../../../shared/types';
import { createDefaultCustomBlock } from '../CustomTileBuilderModal';

export interface BentoDataset {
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

export interface BentoSizeSpec {
  id: BentoTileSize;
  label: string;
  desktopCols: 1 | 2 | 4;
  desktopRows: 1 | 2;
  mobileCols: 1 | 2;
  mobileRows: 1 | 2;
}

export const BENTO_SIZE_SPECS: Record<BentoTileSize, BentoSizeSpec> = {
  '1x1': { id: '1x1', label: '1×1', desktopCols: 1, desktopRows: 1, mobileCols: 1, mobileRows: 1 },
  '2x1': { id: '2x1', label: '2×1', desktopCols: 2, desktopRows: 1, mobileCols: 2, mobileRows: 1 },
  '2x2': { id: '2x2', label: '2×2', desktopCols: 2, desktopRows: 2, mobileCols: 2, mobileRows: 2 },
  '4x1': { id: '4x1', label: '4×1', desktopCols: 4, desktopRows: 1, mobileCols: 2, mobileRows: 1 },
  '4x2': { id: '4x2', label: '4×2', desktopCols: 4, desktopRows: 2, mobileCols: 2, mobileRows: 2 },
};

export interface BentoCatalogItem {
  type: BentoTileType;
  label: string;
  desc: string;
  icon: typeof User;
  defaultSize: BentoTileSize;
  allowedSizes: BentoTileSize[];
}

export const BENTO_CATALOG: BentoCatalogItem[] = [
  {
    type: 'profile',
    label: 'Профиль',
    desc: 'Аватар, имя, описание и быстрые контакты',
    icon: User,
    defaultSize: '4x1',
    allowedSizes: ['4x1', '2x2', '2x1'],
  },
  {
    type: 'showcase',
    label: 'Витрина фото',
    desc: 'От 1 до 4 избранных кадров из галереи',
    icon: ImageIcon,
    defaultSize: '2x2',
    allowedSizes: ['2x2', '2x1', '4x1', '1x1'],
  },
  {
    type: 'random',
    label: 'Случайный кадр',
    desc: 'Интерактивный кадр с перемешиванием',
    icon: Shuffle,
    defaultSize: '2x2',
    allowedSizes: ['2x2', '2x1', '1x1'],
  },
  {
    type: 'links',
    label: 'Ссылки',
    desc: 'Telegram, Discord и внешние профили',
    icon: Link2,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '2x2', '1x1'],
  },
  {
    type: 'stats',
    label: 'Статистика',
    desc: 'Живые счётчики фото, альбомов, людей и ивентов',
    icon: BarChart3,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '4x1', '2x2', '1x1'],
  },
  {
    type: 'character',
    label: 'Персонаж',
    desc: 'Карточка сьюта, вид и палитра цветов',
    icon: PawPrint,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '2x2', '1x1'],
  },
  {
    type: 'with-me',
    label: 'Фото со мной',
    desc: 'Последние кадры от друзей + кнопка прислать',
    icon: Sparkles,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '2x2', '4x1'],
  },
  {
    type: 'events',
    label: 'Ивенты',
    desc: 'Ближайшие и прошлые мероприятия',
    icon: Calendar,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '2x2', '1x1'],
  },
  {
    type: 'albums',
    label: 'Альбомы',
    desc: 'Список альбомов с мини-обложками',
    icon: FolderOpen,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '2x2', '4x1'],
  },
  {
    type: 'gear',
    label: 'Техника',
    desc: 'Камеры, объективы или любой список',
    icon: Camera,
    defaultSize: '2x2',
    allowedSizes: ['2x2', '2x1', '1x1'],
  },
  {
    type: 'text',
    label: 'Заметка',
    desc: 'Заголовок, абзац и опциональная кнопка',
    icon: FileText,
    defaultSize: '2x1',
    allowedSizes: ['2x1', '2x2', '1x1', '4x1'],
  },
  {
    type: 'custom',
    label: 'Своя плитка',
    desc: 'Конструктор: текст, фото, кнопки, теги и блоки',
    icon: Layers,
    defaultSize: '2x2',
    allowedSizes: ['2x2', '2x1', '1x1', '4x1'],
  },
];

export function getCatalogItem(type: BentoTileType): BentoCatalogItem {
  return BENTO_CATALOG.find((c) => c.type === type) || BENTO_CATALOG[0];
}

export function inferSizeFromLegacy(tile: BentoTile): BentoTileSize {
  if (tile.size && BENTO_SIZE_SPECS[tile.size]) {
    return tile.size;
  }
  const allowed = getCatalogItem(tile.type).allowedSizes;
  const w = tile.w || 6;
  const h = tile.h || 2;
  let candidate: BentoTileSize;
  if (w >= 9) {
    candidate = h >= 3 ? '4x2' : '4x1';
  } else if (w >= 5) {
    candidate = h >= 3 ? '2x2' : '2x1';
  } else {
    candidate = h >= 3 ? '2x2' : w <= 3 && h <= 2 ? '1x1' : '2x1';
  }
  if (allowed.includes(candidate)) return candidate;
  if (candidate === '4x2' && allowed.includes('4x1')) return '4x1';
  return getCatalogItem(tile.type).defaultSize;
}

export function getTileSize(tile: BentoTile): BentoTileSize {
  return inferSizeFromLegacy(tile);
}

/** Sync legacy col/row/w/h fields cleanly alongside size so older snapshots stay coherent */
export function syncTileGeometry(tiles: BentoTile[]): BentoTile[] {
  return tiles.map((t, index) => {
    const size = getTileSize(t);
    const spec = BENTO_SIZE_SPECS[size];
    return {
      ...t,
      size,
      w: spec.desktopCols * 3,
      h: spec.desktopRows === 2 ? 3 : 2,
      row: Math.floor(index / 2) + 1,
      col: (index % 2) * 6 + 1,
    };
  });
}

/** Migrate legacy 12-col positioned tiles into visual row->col order with clean Bento 2.0 preset sizes */
export function normalizeBentoTiles(raw: BentoTile[] | undefined, data: BentoDataset): BentoTile[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildPresetTiles('photographer', data);
  }
  const hasAnySize = raw.some((t) => Boolean(t.size));
  const ordered = hasAnySize
    ? raw
    : [...raw].sort((a, b) => {
        const dr = (a.row || 1) - (b.row || 1);
        if (dr !== 0) return dr;
        return (a.col || 1) - (b.col || 1);
      });
  return ordered.map((t) => ({
    ...t,
    size: inferSizeFromLegacy(t),
  }));
}

export function formatEventDateShort(ev: EventItem): string {
  const d = new Date(`${ev.startDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ev.startDate;
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function buildDataset(
  profile: AboutProfile,
  photos: Photo[],
  albums: Album[],
  photosWithMe: PhotoWithMe[],
  counts: { all: number; albums: number; people?: number },
  events: EventItem[]
): BentoDataset {
  return {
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
  };
}

export function buildDefaultLinks(about: BentoDataset['about']) {
  return [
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
}

export function createTileOfType(
  type: BentoTileType,
  data: BentoDataset,
  sizeOverride?: BentoTileSize
): BentoTile {
  const cat = getCatalogItem(type);
  const size = sizeOverride && cat.allowedSizes.includes(sizeOverride) ? sizeOverride : cat.defaultSize;
  const spec = BENTO_SIZE_SPECS[size];
  const id = `tile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const defaultLinks = buildDefaultLinks(data.about);
  const gearItems = (data.about.gear || []).map((g) => ({
    id: g.id,
    label: g.name,
    value: g.category,
    sub: g.detail,
  }));

  return {
    id,
    type,
    title: cat.label,
    size,
    col: 1,
    row: 1,
    w: spec.desktopCols * 3,
    h: spec.desktopRows === 2 ? 3 : 2,
    tone: 'default',
    ...(type === 'profile'
      ? {
          displayName: data.about.displayName || 'Фыр Фыр',
          tagline: data.about.tagline || '',
          bio:
            data.about.bio ||
            'Снимаю город, свет, дорогу и случайные моменты. Этот сайт — моя личная фотогалерея.',
          avatarDataUrl: data.about.avatarUrl,
          contactsTitle: 'Контакты',
          showContacts: defaultLinks.length > 0,
          links: defaultLinks,
        }
      : {}),
    ...(type === 'text'
      ? {
          title: 'Заметка',
          text: 'Напиши сюда пару слов о себе, статус съёмок или любую важную заметку.',
          buttonLabel: '',
          buttonUrl: '',
        }
      : {}),
    ...(type === 'gear'
      ? {
          title: 'Техника',
          items:
            gearItems.length > 0
              ? gearItems
              : [{ id: 'g1', label: 'Основная камера', value: 'Камера', sub: 'Повседневная и репортажная съёмка' }],
        }
      : {}),
    ...(type === 'links'
      ? {
          title: 'Ссылки',
          links:
            defaultLinks.length > 0
              ? defaultLinks
              : [
                  { id: 'l1', label: 'Telegram', value: '@username', url: 'https://t.me/' },
                  { id: 'l2', label: 'Discord', value: 'username', url: '#' },
                ],
        }
      : {}),
    ...(type === 'stats'
      ? {
          title: 'Статистика',
          statsItems: [
            { id: 's1', label: 'Фото', value: String(data.photosCount), autoKey: 'photos' as const },
            { id: 's2', label: 'Альбомы', value: String(data.albumsCount), autoKey: 'albums' as const },
            { id: 's3', label: 'Люди', value: String(data.peopleCount), autoKey: 'people' as const },
            { id: 's4', label: 'Ивенты', value: String(data.events.length), autoKey: 'events' as const },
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
}

export type BentoPresetId = 'compact' | 'photographer' | 'full';

export const BENTO_PRESETS: Array<{ id: BentoPresetId; label: string; desc: string }> = [
  { id: 'compact', label: 'Компактный', desc: 'Профиль, контакты, статистика и витрина кадров' },
  { id: 'photographer', label: 'Фотограф', desc: 'Профиль, техника, витрина 2×2, ссылки и статистика' },
  { id: 'full', label: 'Полная витрина', desc: 'Профиль, витрина, персонаж, фото со мной, ивенты, техника и ссылки' },
];

export function buildPresetTiles(preset: BentoPresetId, data: BentoDataset): BentoTile[] {
  if (preset === 'compact') {
    return syncTileGeometry([
      createTileOfType('profile', data, '4x1'),
      createTileOfType('showcase', data, '2x2'),
      createTileOfType('links', data, '2x1'),
      createTileOfType('stats', data, '2x1'),
    ]);
  }
  if (preset === 'full') {
    return syncTileGeometry([
      createTileOfType('profile', data, '4x1'),
      createTileOfType('showcase', data, '2x2'),
      createTileOfType('character', data, '2x1'),
      createTileOfType('links', data, '2x1'),
      createTileOfType('gear', data, '2x2'),
      createTileOfType('with-me', data, '2x1'),
      createTileOfType('events', data, '2x1'),
      createTileOfType('stats', data, '4x1'),
    ]);
  }
  // 'photographer'
  return syncTileGeometry([
    createTileOfType('profile', data, '4x1'),
    createTileOfType('gear', data, '2x2'),
    createTileOfType('showcase', data, '2x2'),
    createTileOfType('links', data, '2x1'),
    createTileOfType('stats', data, '2x1'),
  ]);
}

export function resolveHref(raw: string): string | null {
  const s = (raw || '').trim();
  if (!s || s === '#') return null;
  if (s.startsWith('/') || /^https?:\/\//i.test(s) || /^mailto:/i.test(s)) return s;
  if (s.startsWith('@') && s.length > 1) {
    return `https://t.me/${s.slice(1).replace(/[^a-zA-Z0-9_]/g, '')}`;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return null;
}

export function fileToResizedDataUrl(file: File, maxDim = 480): Promise<string> {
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
