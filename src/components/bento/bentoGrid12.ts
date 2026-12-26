import {
  BarChart3,
  Calendar,
  Camera,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  MapPin,
  PawPrint,
  Radio,
  Shuffle,
  Sparkles,
  User,
  Users,
} from '../about/glyphs';
import type {
  AboutProfile,
  Album,
  BentoTile,
  BentoTileType,
  EventItem,
  Photo,
  PhotoWithMe,
  SubjectCluster,
} from '../../../shared/types';
import { createDefaultCustomBlock } from '../CustomTileBuilderModal';

export const COLS_12 = 12;
// Четыре ряда дают высоту героя из макета: 4 * 103 + 3 * 16 = 460
export const ROW_H_12 = 103;
export const GAP_12 = 16;

/**
 * Отметка новой раскладки. Хранится прямо в плитках (сервер сохраняет их как есть).
 * Сохранения без отметки сделаны до редизайна и при показе раскладываются по макету.
 */
const LAYOUT_REV = 2;
type RevTile = BentoTile & { layoutRev?: number };
const stamp = (t: BentoTile): RevTile => ({ ...t, layoutRev: LAYOUT_REV });

export interface BentoDataset {
  photos: Photo[];
  albums: Album[];
  photosWithMe: PhotoWithMe[];
  subjects: SubjectCluster[];
  albumsCount: number;
  peopleCount: number;
  photosCount: number;
  mapCount: number;
  topPlaces: string[];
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

export interface BentoCatalogItem12 {
  type: BentoTileType;
  label: string;
  desc: string;
  icon: typeof User;
  defaultW: number;
  defaultH: number;
  minW: number;
  minH: number;
}

export const BENTO_CATALOG_12: BentoCatalogItem12[] = [
  { type: 'profile', label: 'Профиль', desc: 'Аватар, имя, описание и быстрые контакты', icon: User, defaultW: 12, defaultH: 2, minW: 4, minH: 1 },
  { type: 'showcase', label: 'Витрина фото', desc: 'От 1 до 4 избранных кадров с фокусом кадра', icon: ImageIcon, defaultW: 6, defaultH: 4, minW: 2, minH: 2 },
  { type: 'random', label: 'Случайный кадр', desc: 'Интерактивный кадр с перемешиванием', icon: Shuffle, defaultW: 6, defaultH: 3, minW: 3, minH: 2 },
  { type: 'links', label: 'Ссылки', desc: 'Telegram, Discord, VK, Boosty, FA и другие', icon: Link2, defaultW: 4, defaultH: 2, minW: 3, minH: 1 },
  { type: 'status', label: 'Статус', desc: 'Текущий статус, город и индикатор', icon: Radio, defaultW: 4, defaultH: 1, minW: 3, minH: 1 },
  { type: 'people', label: 'Люди / Сьюты', desc: 'Подборка персонажей из поиска с переходом', icon: Users, defaultW: 6, defaultH: 2, minW: 4, minH: 2 },
  { type: 'map', label: 'Мини-карта', desc: 'Точки съёмок и переход на карту', icon: MapPin, defaultW: 4, defaultH: 2, minW: 3, minH: 2 },
  { type: 'stats', label: 'Статистика', desc: 'Живые счётчики галереи с переходами', icon: BarChart3, defaultW: 6, defaultH: 2, minW: 3, minH: 1 },
  { type: 'character', label: 'Персонаж', desc: 'Карточка сьюта, палитра и референс', icon: PawPrint, defaultW: 6, defaultH: 2, minW: 3, minH: 2 },
  { type: 'with-me', label: 'Фото со мной', desc: 'Последние кадры от друзей + кнопка прислать', icon: Sparkles, defaultW: 6, defaultH: 2, minW: 4, minH: 2 },
  { type: 'events', label: 'Ивенты', desc: 'Ближайшие и прошлые мероприятия', icon: Calendar, defaultW: 4, defaultH: 2, minW: 3, minH: 2 },
  { type: 'albums', label: 'Альбомы', desc: 'Живой список альбомов с обложками', icon: FolderOpen, defaultW: 6, defaultH: 2, minW: 3, minH: 2 },
  { type: 'gear', label: 'Техника', desc: 'Камеры, объективы или любой список', icon: Camera, defaultW: 6, defaultH: 4, minW: 3, minH: 2 },
  { type: 'text', label: 'Заметка', desc: 'Заголовок, абзац и опциональная кнопка', icon: FileText, defaultW: 4, defaultH: 2, minW: 3, minH: 1 },
  { type: 'custom', label: 'Своя плитка', desc: 'Конструктор: текст, фото, кнопки, теги и блоки', icon: Layers, defaultW: 6, defaultH: 3, minW: 3, minH: 2 },
];

export function getCatalogItem12(type: BentoTileType): BentoCatalogItem12 {
  return BENTO_CATALOG_12.find((c) => c.type === type) || BENTO_CATALOG_12[0];
}

export interface GridRect {
  col: number;
  row: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return a.col < b.col + b.w && a.col + a.w > b.col && a.row < b.row + b.h && a.row + a.h > b.row;
}

export function hasCollision(tiles: BentoTile[], ignoreId: string, rect: GridRect): boolean {
  for (const t of tiles) {
    if (t.id === ignoreId) continue;
    if (rectsOverlap(rect, t)) return true;
  }
  return false;
}

export function findFirstFreeSpot(tiles: BentoTile[], w: number, h: number): { col: number; row: number } {
  const safeW = Math.max(2, Math.min(COLS_12, w));
  const safeH = Math.max(1, Math.min(6, h));
  for (let row = 1; row <= 60; row += 1) {
    for (let col = 1; col <= COLS_12 - safeW + 1; col += 1) {
      if (!hasCollision(tiles, '', { col, row, w: safeW, h: safeH })) {
        return { col, row };
      }
    }
  }
  return { col: 1, row: 1 };
}

/** Sort tiles strictly in visual desktop order (top-to-bottom, left-to-right) */
export function sortTilesVisual(tiles: BentoTile[]): BentoTile[] {
  return [...tiles].sort((a, b) => {
    const dr = (a.row || 1) - (b.row || 1);
    if (dr !== 0) return dr;
    // На телефоне по макету «Фото со мной» идёт раньше контактов из того же ряда
    if (a.type === 'with-me' && b.type === 'links') return -1;
    if (a.type === 'links' && b.type === 'with-me') return 1;
    return (a.col || 1) - (b.col || 1);
  });
}

/** Для просмотра: ряд плиток одной высоты растягивается на все 12 колонок, чтобы не было дыр. Раскладка владельца не меняется. */
export function fillRows(tiles: BentoTile[]): BentoTile[] {
  const patched = new Map<string, BentoTile>();
  for (const first of tiles) {
    if (patched.has(first.id)) continue;
    const row = tiles.filter((t) => t.row < first.row + first.h && t.row + t.h > first.row);
    if (row.some((t) => t.row !== first.row || t.h !== first.h)) continue;
    row.sort((a, b) => a.col - b.col);
    const used = row.reduce((n, t) => n + t.w, 0);
    if (used >= COLS_12) continue;
    let col = 1;
    let before = 0;
    for (const t of row) {
      before += t.w;
      const end = Math.round((before / used) * COLS_12);
      patched.set(t.id, { ...t, col, w: end - col + 1 });
      col = end + 1;
    }
  }
  return patched.size > 0 ? tiles.map((t) => patched.get(t.id) ?? t) : tiles;
}

/**
 * Smart live collision resolution (zero "Занято" dead-ends!):
 * - When moving a tile onto another single tile and their old spot fits the displaced tile cleanly, swaps them!
 * - Otherwise places the active tile at targetRect and cascades colliding neighbors downward cleanly.
 */
export function resolveLayoutWithPush(
  tiles: BentoTile[],
  activeId: string,
  targetRect: GridRect,
  mode: 'move' | 'resize'
): BentoTile[] {
  const activeOrig = tiles.find((t) => t.id === activeId);
  if (!activeOrig) return tiles;

  const clampedW = Math.max(2, Math.min(COLS_12, Math.round(targetRect.w)));
  const clampedH = Math.max(1, Math.min(6, Math.round(targetRect.h)));
  const clampedCol = Math.max(1, Math.min(COLS_12 - clampedW + 1, Math.round(targetRect.col)));
  const clampedRow = Math.max(1, Math.min(50, Math.round(targetRect.row)));
  const finalRect: GridRect = { col: clampedCol, row: clampedRow, w: clampedW, h: clampedH };

  // Quick check: if no collisions at all, just update the active tile
  if (!hasCollision(tiles, activeId, finalRect)) {
    return tiles.map((t) => (t.id === activeId ? { ...t, ...finalRect } : t));
  }

  // Check for clean 1-to-1 swap when moving
  if (mode === 'move') {
    const colliding = tiles.filter((t) => t.id !== activeId && rectsOverlap(finalRect, t));
    if (colliding.length === 1) {
      const other = colliding[0];
      const swapRect: GridRect = {
        col: Math.max(1, Math.min(COLS_12 - other.w + 1, activeOrig.col)),
        row: activeOrig.row,
        w: other.w,
        h: other.h,
      };
      const withoutBoth = tiles.filter((t) => t.id !== activeId && t.id !== other.id);
      if (
        !rectsOverlap(finalRect, swapRect) &&
        !hasCollision(withoutBoth, '', swapRect)
      ) {
        return tiles.map((t) => {
          if (t.id === activeId) return { ...t, ...finalRect };
          if (t.id === other.id) return { ...t, col: swapRect.col, row: swapRect.row };
          return t;
        });
      }
    }
  }

  // Cascade push-down resolution
  const next = tiles.map((t) => (t.id === activeId ? { ...t, ...finalRect } : { ...t }));
  const queue: string[] = [activeId];
  let guard = 0;

  while (queue.length > 0 && guard < 200) {
    guard += 1;
    const pusherId = queue.shift()!;
    const pusher = next.find((t) => t.id === pusherId);
    if (!pusher) continue;

    // Sort other tiles top-to-bottom so pushes cascade cleanly in visual order
    const others = next
      .filter((t) => t.id !== pusherId && t.id !== activeId && rectsOverlap(pusher, t))
      .sort((a, b) => a.row - b.row || a.col - b.col);

    for (const victim of others) {
      const pushedRow = pusher.row + pusher.h;
      if (victim.row < pushedRow) {
        victim.row = pushedRow;
        queue.push(victim.id);
      }
    }
  }

  return next;
}

/** Pulls every tile as high up as possible (keeping its col, w, h) to eliminate empty vertical gaps */
export function compactTilesUp(tiles: BentoTile[]): BentoTile[] {
  const ordered = sortTilesVisual(tiles).map((t) => ({ ...t }));
  const placed: BentoTile[] = [];

  for (const tile of ordered) {
    let targetRow = 1;
    while (
      placed.some((p) =>
        rectsOverlap({ col: tile.col, row: targetRow, w: tile.w, h: tile.h }, p)
      )
    ) {
      targetRow += 1;
    }
    tile.row = targetRow;
    placed.push(tile);
  }

  // Preserve original array order while applying updated row values
  const rowById = new Map(placed.map((t) => [t.id, t.row]));
  return tiles.map((t) => ({ ...t, row: rowById.get(t.id) ?? t.row }));
}

const LEGACY_SIZE_MAP: Record<string, { w: number; h: number }> = {
  '4x1': { w: 12, h: 2 },
  '4x2': { w: 12, h: 4 },
  '2x2': { w: 6, h: 4 },
  '2x1': { w: 6, h: 2 },
  '1x1': { w: 3, h: 2 },
};

/**
 * Ensures incoming tiles (including any saved in the older 12-col or 4-col Bento versions)
 * have valid non-overlapping 12-col rects while preserving 100% of every tile's user content.
 */
export function sanitizeTiles12(raw: BentoTile[] | undefined, data: BentoDataset): BentoTile[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildPresetTiles12('redesign', data);
  }

  const looksLikePureFourCol =
    raw.length > 0 &&
    raw.every((t) => Math.round(t.col || 1) + Math.round(t.w || 1) - 1 <= 4);

  // Detect f46a47e saves (which wrote `size` + naive overlapping row=Math.floor(i/2)+1)
  const hasAnyLegacySize = raw.some((t) => Boolean(t.size && LEGACY_SIZE_MAP[t.size]));
  let rawHasOverlap = false;
  if (hasAnyLegacySize && !looksLikePureFourCol) {
    for (let i = 0; i < raw.length && !rawHasOverlap; i += 1) {
      for (let j = i + 1; j < raw.length; j += 1) {
        const a = { col: raw[i].col || 1, row: raw[i].row || 1, w: raw[i].w || 6, h: raw[i].h || 2 };
        const b = { col: raw[j].col || 1, row: raw[j].row || 1, w: raw[j].w || 6, h: raw[j].h || 2 };
        if (rectsOverlap(a, b)) {
          rawHasOverlap = true;
          break;
        }
      }
    }
  }
  const migrateFromPresetSizes = hasAnyLegacySize && rawHasOverlap;

  const placed: BentoTile[] = [];
  for (const orig of raw) {
    const cat = getCatalogItem12(orig.type);
    const sizeSpec = orig.size ? LEGACY_SIZE_MAP[orig.size] : undefined;
    const rawW = Math.round(orig.w || cat.defaultW);
    const rawH = Math.round(orig.h || cat.defaultH);
    const rawCol = Math.round(orig.col || 1);
    const rawRow = Math.round(orig.row || 1);

    let w: number;
    let h: number;
    let col: number;
    let row: number;

    if (looksLikePureFourCol) {
      w = Math.max(2, Math.min(COLS_12, rawW * 3));
      h = Math.max(1, Math.min(6, rawH * 2));
      col = Math.max(1, Math.min(COLS_12 - w + 1, (rawCol - 1) * 3 + 1));
      row = Math.max(1, (rawRow - 1) * 2 + 1);
    } else if (migrateFromPresetSizes && sizeSpec) {
      w = sizeSpec.w;
      h = sizeSpec.h;
      const spot = findFirstFreeSpot(placed, w, h);
      col = spot.col;
      row = spot.row;
    } else {
      w = Math.max(2, Math.min(COLS_12, rawW));
      h = Math.max(1, Math.min(6, rawH));
      col = Math.max(1, Math.min(COLS_12 - w + 1, rawCol));
      row = Math.max(1, rawRow);
    }

    if (hasCollision(placed, '', { col, row, w, h })) {
      const spot = findFirstFreeSpot(placed, w, h);
      col = spot.col;
      row = spot.row;
    }
    placed.push({ ...orig, col, row, w, h });
  }
  if (raw.some((t) => (t as RevTile).layoutRev === LAYOUT_REV)) return placed;
  // Недостающим плиткам даём постоянный id, чтобы они не пересоздавались при обновлении данных
  const known = new Set(placed.map((t) => t.id));
  return buildPresetTiles12('redesign', data, placed).map((t) => (known.has(t.id) ? t : { ...t, id: `tile-${t.type}-r${LAYOUT_REV}` }));
}

export function formatEventDateShort(ev: EventItem): string {
  const d = new Date(`${ev.startDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ev.startDate;
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function buildDataset12(
  profile: AboutProfile,
  photos: Photo[],
  albums: Album[],
  photosWithMe: PhotoWithMe[],
  subjects: SubjectCluster[],
  counts: { all: number; albums: number; people?: number; map?: number },
  events: EventItem[]
): BentoDataset {
  const placeCounts = new Map<string, number>();
  for (const p of photos) {
    const pl = (p.place || '').trim();
    if (!pl) continue;
    placeCounts.set(pl, (placeCounts.get(pl) || 0) + 1);
  }
  const topPlaces = Array.from(placeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name]) => name);

  return {
    photos,
    albums,
    photosWithMe,
    subjects,
    albumsCount: counts.albums,
    peopleCount: counts.people ?? subjects.length,
    photosCount: counts.all || photos.length,
    mapCount: counts.map ?? photos.filter((p) => p.lat !== null && p.lng !== null).length,
    topPlaces,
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

export function createTile12(
  type: BentoTileType,
  data: BentoDataset,
  rect?: Partial<GridRect>,
  existingTiles: BentoTile[] = []
): BentoTile {
  const cat = getCatalogItem12(type);
  let w = rect?.w ?? cat.defaultW;
  let h = rect?.h ?? cat.defaultH;
  let col = rect?.col ?? 1;
  let row = rect?.row ?? 1;

  if (rect?.col !== undefined && rect?.row !== undefined) {
    const availW = Math.max(cat.minW, COLS_12 - rect.col + 1);
    w = Math.min(w, availW);
    if (hasCollision(existingTiles, '', { col: rect.col, row: rect.row, w, h })) {
      const spot = findFirstFreeSpot(existingTiles, cat.defaultW, cat.defaultH);
      w = cat.defaultW;
      h = cat.defaultH;
      col = spot.col;
      row = spot.row;
    }
  } else if (existingTiles.length > 0) {
    const spot = findFirstFreeSpot(existingTiles, w, h);
    col = spot.col;
    row = spot.row;
  }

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
    col,
    row,
    w,
    h,
    tone: 'default',
    imagePosition: 'center',
    ...(type === 'profile'
      ? {
          displayName: data.about.displayName || 'Фыр Фыр',
          tagline: data.about.tagline || '',
          bio:
            data.about.bio ||
            'Снимаю город, свет, дорогу и случайные моменты. Этот сайт — моя личная галерея для публичных серий и закрытого архива.',
          avatarDataUrl: data.about.avatarUrl,
          contactsTitle: 'Контакты',
          showContacts: defaultLinks.length > 0,
          links: defaultLinks,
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
          title: 'Чем снимаю',
          items:
            gearItems.length > 0
              ? gearItems
              : [{ id: 'g1', label: 'Основная камера', value: 'Камера', sub: 'Повседневная и репортажная съёмка' }],
        }
      : {}),
    ...(type === 'links'
      ? {
          title: 'Контакты',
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
            // Ключ people сохранён ради старых плиток, показывает точки на карте
            { id: 's3', label: 'На карте', value: String(data.mapCount), autoKey: 'people' as const },
          ],
        }
      : {}),
    ...(type === 'showcase'
      ? {
          title: '',
          photoIds: data.photos.slice(0, 4).map((p) => p.id),
        }
      : {}),
    ...(type === 'random' ? { title: 'Случайный кадр' } : {}),
    ...(type === 'albums' ? { title: 'Альбомы' } : {}),
    ...(type === 'people' ? { title: 'Часто в кадре', subjectIds: [] } : {}),
    ...(type === 'map' ? { title: 'Карта съёмок', text: 'География кадров из архива' } : {}),
    ...(type === 'status'
      ? {
          title: 'Статус',
          statusText: 'Открыт к съёмкам',
          statusLocation: '',
          statusColor: 'green' as const,
          text: '',
        }
      : {}),
    ...(type === 'with-me' ? { title: 'Фото со мной', buttonLabel: 'Прислать фото' } : {}),
    ...(type === 'character'
      ? {
          title: data.about.fursuiter?.characterName || 'Персонаж',
          text: data.about.fursuiter?.species || 'Вид, мастер и референс',
          buttonLabel: 'Открыть персонажа',
          customImageUrl: data.about.suitPhotos[0] || data.about.refSheetUrl || data.about.avatarUrl,
        }
      : {}),
    ...(type === 'events' ? { title: 'Ивенты' } : {}),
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

export type BentoPreset12Id = 'redesign' | 'compact' | 'photographer' | 'full';

export const BENTO_PRESETS_12: Array<{ id: BentoPreset12Id; label: string; desc: string }> = [
  { id: 'redesign', label: 'Новый дизайн', desc: 'Герой, числа, контакты, фото со мной и «Чем снимаю». Остальные плитки останутся ниже' },
  { id: 'compact', label: 'Компактный', desc: 'Профиль, техника и витрина избранных кадров' },
  { id: 'photographer', label: 'Фотограф', desc: 'Профиль, техника, витрина, ссылки, статус и статистика' },
  { id: 'full', label: 'Полная витрина', desc: 'Профиль, витрина, персонаж, люди, карта, ивенты, фото со мной и ссылки' },
];

function mergeExistingContent(fresh: BentoTile, existingTiles?: BentoTile[]): BentoTile {
  if (!existingTiles || existingTiles.length === 0) return fresh;
  const prev = existingTiles.find((t) => t.type === fresh.type);
  if (!prev) return fresh;
  return {
    ...prev,
    id: prev.id || fresh.id,
    col: fresh.col,
    row: fresh.row,
    w: fresh.w,
    h: fresh.h,
  };
}

/** Раскладка из макета. Ничего не удаляет: лишние плитки уходят под основные. */
function buildRedesignTiles(mk: (type: BentoTileType, rect: GridRect) => BentoTile, existing: BentoTile[]): BentoTile[] {
  const profile = mk('profile', { col: 1, row: 1, w: 8, h: 4 });
  const stats = mk('stats', { col: 9, row: 1, w: 4, h: 4 });
  const contacts = mk('links', { col: 1, row: 5, w: 5, h: 4 });
  const withMe = mk('with-me', { col: 6, row: 5, w: 7, h: 4 });
  const gear = mk('gear', { col: 1, row: 9, w: 12, h: 4 });

  const key = (l: { label: string; value: string; url: string }) => (l.url && l.url !== '#' ? l.url : `${l.label}:${l.value}`);
  const had = existing.some((t) => t.type === 'links');
  const profileLinks = profile.links || [];
  // Контакты профиля переезжают в свою плитку, в герое остаётся одна кнопка
  if (profileLinks.length > 0 && profile.showContacts !== false) {
    const own = had ? contacts.links || [] : [];
    const seen = new Set(own.map(key));
    contacts.links = [...own, ...profileLinks.filter((l) => !seen.has(key(l)))];
    const main = profileLinks.find((l) => /t\.me|telegram/i.test(`${l.url} ${l.label}`)) || profileLinks[0];
    profile.links = [main];
  } else if (profileLinks.length === 0 && profile.showContacts !== false) {
    const main = (contacts.links || []).find((l) => /t\.me|telegram/i.test(`${l.url} ${l.label}`));
    if (main) profile.links = [main];
  }
  // Стандартные заголовки прежних версий заменяем на новые, свои не трогаем
  if (gear.title === 'Техника') gear.title = 'Чем снимаю';
  if (contacts.title === 'Ссылки') contacts.title = 'Контакты';
  gear.gearLayout = 'grid';

  const main = [profile, stats, contacts, withMe, gear];
  const used = new Set(main.map((t) => t.id));
  const placed = [...main];
  for (const t of sortTilesVisual(existing.filter((x) => !used.has(x.id)))) {
    let row = 13;
    while (hasCollision(placed, '', { col: t.col, row, w: t.w, h: t.h })) row += 1;
    placed.push({ ...t, row });
  }
  return placed;
}

export function buildPresetTiles12(
  preset: BentoPreset12Id,
  data: BentoDataset,
  existingTiles?: BentoTile[]
): BentoTile[] {
  const mk = (type: BentoTileType, rect: GridRect) =>
    stamp(mergeExistingContent(createTile12(type, data, rect), existingTiles));

  if (preset === 'redesign') return buildRedesignTiles(mk, existingTiles || []).map(stamp);
  if (preset === 'compact') {
    return [
      mk('profile', { col: 1, row: 1, w: 12, h: 2 }),
      mk('gear', { col: 1, row: 3, w: 6, h: 4 }),
      mk('showcase', { col: 7, row: 3, w: 6, h: 4 }),
    ];
  }
  if (preset === 'full') {
    return [
      mk('profile', { col: 1, row: 1, w: 8, h: 2 }),
      mk('status', { col: 9, row: 1, w: 4, h: 1 }),
      mk('links', { col: 9, row: 2, w: 4, h: 2 }),
      mk('showcase', { col: 1, row: 3, w: 8, h: 3 }),
      mk('map', { col: 9, row: 4, w: 4, h: 2 }),
      mk('character', { col: 1, row: 6, w: 6, h: 2 }),
      mk('people', { col: 7, row: 6, w: 6, h: 2 }),
      mk('with-me', { col: 1, row: 8, w: 6, h: 2 }),
      mk('events', { col: 7, row: 8, w: 6, h: 2 }),
      mk('gear', { col: 1, row: 10, w: 6, h: 4 }),
      mk('stats', { col: 7, row: 10, w: 6, h: 2 }),
    ];
  }
  // 'photographer'
  return [
    mk('profile', { col: 1, row: 1, w: 12, h: 2 }),
    mk('gear', { col: 1, row: 3, w: 6, h: 4 }),
    mk('showcase', { col: 7, row: 3, w: 6, h: 4 }),
    mk('links', { col: 1, row: 7, w: 6, h: 2 }),
    mk('stats', { col: 7, row: 7, w: 6, h: 2 }),
  ];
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

export function fileToResizedDataUrl(file: File, maxDim = 640): Promise<string> {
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
