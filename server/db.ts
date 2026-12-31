import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { config } from './config.js';
import type {
  AboutProfile,
  Album,
  EventItem,
  EventLlmProvider,
  EventRole,
  GalleryCounts,
  Photo,
  PhotoSubjectDetection,
  PhotoWithMe,
  PlaceCard,
  SharedCollection,
  ShareSummary,
  SubjectCategory,
  SubjectCluster,
  SubjectReport,
  SubjectReportKind,
  SubjectSuggestion,
  BatchPhotoPatch,
} from '../shared/types.js';

export const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 10000;
  PRAGMA cache_size = -32000;
  PRAGMA temp_store = MEMORY;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS albums (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_private INTEGER NOT NULL DEFAULT 0,
    cover_photo_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    album_id TEXT REFERENCES albums(id) ON DELETE SET NULL,
    place TEXT NOT NULL DEFAULT '',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    is_private INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    camera TEXT,
    lens TEXT,
    focal_length TEXT,
    aperture TEXT,
    shutter_speed TEXT,
    iso INTEGER,
    taken_at TEXT,
    lat REAL,
    lng REAL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_photos_private_created ON photos(is_private, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_photos_album ON photos(album_id);
  CREATE INDEX IF NOT EXISTS idx_photos_favorite ON photos(is_favorite);

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS auth_requests (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    tg_message_id INTEGER
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Safe migration: add share_token, file_hash & deleted_at columns to photos if missing
const photoCols = db.prepare('PRAGMA table_info(photos)').all() as Array<{ name: string }>;
if (!photoCols.some((c) => c.name === 'share_token')) {
  db.exec('ALTER TABLE photos ADD COLUMN share_token TEXT');
}
if (!photoCols.some((c) => c.name === 'file_hash')) {
  db.exec('ALTER TABLE photos ADD COLUMN file_hash TEXT');
}
if (!photoCols.some((c) => c.name === 'deleted_at')) {
  db.exec('ALTER TABLE photos ADD COLUMN deleted_at TEXT');
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_photos_share_token ON photos(share_token) WHERE share_token IS NOT NULL');
db.exec('CREATE INDEX IF NOT EXISTS idx_photos_file_hash ON photos(file_hash) WHERE file_hash IS NOT NULL');
db.exec('CREATE INDEX IF NOT EXISTS idx_photos_deleted_at ON photos(deleted_at) WHERE deleted_at IS NOT NULL');

// Safe migration: shares table for photos, albums & multi-photo collections
db.exec(`
  CREATE TABLE IF NOT EXISTS shares (
    token TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    album_id TEXT REFERENCES albums(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    photo_ids TEXT NOT NULL DEFAULT '[]',
    password_hash TEXT,
    expires_at TEXT,
    show_metadata INTEGER NOT NULL DEFAULT 1,
    allow_download INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_shares_album ON shares(album_id);
`);

const shareCols = db.prepare('PRAGMA table_info(shares)').all() as Array<{ name: string }>;
const ensureShareCol = (name: string, def: string) => {
  if (!shareCols.some((c) => c.name === name)) {
    db.exec(`ALTER TABLE shares ADD COLUMN ${name} ${def}`);
  }
};
ensureShareCol('description', "TEXT NOT NULL DEFAULT ''");
ensureShareCol('password_hash', 'TEXT');
ensureShareCol('expires_at', 'TEXT');
ensureShareCol('show_metadata', 'INTEGER NOT NULL DEFAULT 1');
ensureShareCol('allow_download', 'INTEGER NOT NULL DEFAULT 1');

// Events ("Где встретить" / "Где был") & Photos With Me ("Фото со мной")
db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    start_date TEXT NOT NULL,
    end_date TEXT,
    status_note TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS photos_with_me (
    id TEXT PRIMARY KEY,
    batch_id TEXT,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    photographer TEXT NOT NULL DEFAULT '',
    photographer_link TEXT NOT NULL DEFAULT '',
    event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
    caption TEXT NOT NULL DEFAULT '',
    strip_geo INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'approved',
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    taken_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_with_me_status_created ON photos_with_me(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_with_me_batch ON photos_with_me(batch_id);
  CREATE INDEX IF NOT EXISTS idx_with_me_event ON photos_with_me(event_id);

  -- AI Search: photo semantic/visual embeddings + detected fursuits/people clusters
  CREATE TABLE IF NOT EXISTS photo_embeddings (
    photo_id TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
    model_version TEXT NOT NULL,
    semantic_vec BLOB,
    visual_vec BLOB,
    indexed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subject_clusters (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    is_hidden INTEGER NOT NULL DEFAULT 0,
    cover_detection_id TEXT,
    centroid_vec BLOB,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subject_detections (
    id TEXT PRIMARY KEY,
    photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    cluster_id TEXT REFERENCES subject_clusters(id) ON DELETE SET NULL,
    crop_filename TEXT NOT NULL,
    box_x REAL NOT NULL,
    box_y REAL NOT NULL,
    box_w REAL NOT NULL,
    box_h REAL NOT NULL,
    score REAL NOT NULL,
    embedding BLOB NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_detections_photo ON subject_detections(photo_id);
  CREATE INDEX IF NOT EXISTS idx_detections_cluster ON subject_detections(cluster_id);

  -- Preserved curated character anchors across full / subjects reindexing (geometry + backup crops)
  CREATE TABLE IF NOT EXISTS subject_reindex_anchors (
    id TEXT PRIMARY KEY,
    cluster_id TEXT NOT NULL REFERENCES subject_clusters(id) ON DELETE CASCADE,
    photo_id TEXT NOT NULL,
    box_x REAL NOT NULL,
    box_y REAL NOT NULL,
    box_w REAL NOT NULL,
    box_h REAL NOT NULL,
    is_cover INTEGER NOT NULL DEFAULT 0,
    crop_filename TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_reindex_anchors_photo ON subject_reindex_anchors(photo_id);
  CREATE INDEX IF NOT EXISTS idx_reindex_anchors_cluster ON subject_reindex_anchors(cluster_id);

  -- Lightweight cookie-less daily analytics aggregates (views & downloads)
  CREATE TABLE IF NOT EXISTS site_stats_daily (
    day TEXT NOT NULL,
    metric TEXT NOT NULL,
    target_id TEXT NOT NULL DEFAULT '',
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, metric, target_id)
  );
  CREATE INDEX IF NOT EXISTS idx_stats_metric_day ON site_stats_daily(metric, day);
`);

// Schema migrations for events
const eventCols = new Set(
  (db.prepare('PRAGMA table_info(events)').all() as unknown as Array<{ name: string }>).map((c) => c.name)
);
const ensureEventCol = (name: string, def: string) => {
  if (!eventCols.has(name)) {
    db.exec(`ALTER TABLE events ADD COLUMN ${name} ${def}`);
  }
};
ensureEventCol('role', "TEXT NOT NULL DEFAULT ''");
ensureEventCol('album_id', 'TEXT REFERENCES albums(id) ON DELETE SET NULL');
ensureEventCol('cover_url', 'TEXT');
ensureEventCol('lat', 'REAL');
ensureEventCol('lng', 'REAL');

// Schema migrations for subject_clusters (profile link) & guest name/link suggestions
const subjectClusterCols = new Set(
  (db.prepare('PRAGMA table_info(subject_clusters)').all() as unknown as Array<{ name: string }>).map((c) => c.name)
);
if (!subjectClusterCols.has('link')) {
  db.exec("ALTER TABLE subject_clusters ADD COLUMN link TEXT NOT NULL DEFAULT ''");
}
if (!subjectClusterCols.has('cover_locked')) {
  db.exec('ALTER TABLE subject_clusters ADD COLUMN cover_locked INTEGER NOT NULL DEFAULT 0');
}
if (!subjectClusterCols.has('category')) {
  db.exec("ALTER TABLE subject_clusters ADD COLUMN category TEXT NOT NULL DEFAULT 'person'");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS subject_suggestions (
    id TEXT PRIMARY KEY,
    cluster_id TEXT NOT NULL REFERENCES subject_clusters(id) ON DELETE CASCADE,
    suggested_name TEXT NOT NULL DEFAULT '',
    suggested_link TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_subject_suggestions_status ON subject_suggestions(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_subject_suggestions_cluster ON subject_suggestions(cluster_id, status);

  CREATE TABLE IF NOT EXISTS subject_reports (
    id TEXT PRIMARY KEY,
    cluster_id TEXT NOT NULL REFERENCES subject_clusters(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    target_cluster_id TEXT REFERENCES subject_clusters(id) ON DELETE SET NULL,
    photo_ids_json TEXT NOT NULL DEFAULT '[]',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_subject_reports_status ON subject_reports(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_subject_reports_cluster ON subject_reports(cluster_id, status);

  CREATE TABLE IF NOT EXISTS photo_likes (
    photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    visitor_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (photo_id, visitor_id)
  );

  CREATE INDEX IF NOT EXISTS idx_photo_likes_photo ON photo_likes(photo_id);
  CREATE INDEX IF NOT EXISTS idx_photo_likes_visitor ON photo_likes(visitor_id);
`);

export const DEFAULT_FURSUITER: AboutProfile['fursuiter'] = {
  characterName: 'Фыр Фыр',
  species: '',
  suitType: '',
  maker: '',
  makerUrl: '',
  refSheetUrl: null,
  suitPhotos: [],
  palette: ['#1b1e25', '#5e8eff', '#f3f4f6', '#f59e0b'],
  allowedRules: ['Обнимашки', 'Фото со мной', 'Дай пять'],
  forbiddenRules: ['Тянуть за хвост и уши', 'Подходить со спины', 'Вспышка в глаза'],
  talksInSuit: 'quiet',
  note: '',
};

export const DEFAULT_ABOUT: AboutProfile = {
  siteName: 'фыр',
  displayName: 'Фыр Фыр',
  tagline: 'Личный фотоархив и заметки о съёмках',
  bio: 'Снимаю город, свет, дорогу и случайные моменты. Этот сайт — моя личная галерея для публичных серий и закрытого архива.',
  avatarUrl: null,
  telegramHandle: '@dverka13',
  discordTag: 'fyrfyr_tag',
  gear: [
    {
      id: 'g1',
      category: 'Камера',
      name: 'Основная камера',
      detail: 'Повседневная и репортажная съёмка',
    },
    {
      id: 'g2',
      category: 'Объектив',
      name: '35mm f/1.8',
      detail: 'Улица, вечерний свет и повседневные кадры',
    },
    {
      id: 'g3',
      category: 'Объектив',
      name: '85mm f/2.0',
      detail: 'Портреты и детали с дистанции',
    },
  ],
  fursuiter: DEFAULT_FURSUITER,
};

interface PhotoRow {
  id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  title: string;
  description: string;
  album_id: string | null;
  album_name: string | null;
  album_is_private: number | null;
  place: string;
  is_favorite: number;
  is_private: number;
  share_token: string | null;
  width: number;
  height: number;
  camera: string | null;
  lens: string | null;
  focal_length: string | null;
  aperture: string | null;
  shutter_speed: string | null;
  iso: number | null;
  taken_at: string | null;
  lat: number | null;
  lng: number | null;
  created_at: string;
  deleted_at?: string | null;
}

function mapPhoto(
  row: PhotoRow,
  includeShareToken = false,
  shareQuery?: { param: 'share' | 'shareCol'; token: string }
): Photo {
  const effectivePrivate = Boolean(row.is_private) || Boolean(row.album_is_private);
  const shareSuffix = shareQuery ? `?${shareQuery.param}=${encodeURIComponent(shareQuery.token)}` : '';
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    albumId: row.album_id,
    albumName: row.album_name,
    place: row.place,
    isFavorite: Boolean(row.is_favorite),
    isPrivate: effectivePrivate,
    likesCount: 0,
    likedByMe: false,
    shareToken: includeShareToken ? row.share_token : null,
    width: row.width,
    height: row.height,
    camera: row.camera,
    lens: row.lens,
    focalLength: row.focal_length,
    aperture: row.aperture,
    shutterSpeed: row.shutter_speed,
    iso: row.iso,
    takenAt: row.taken_at,
    lat: row.lat,
    lng: row.lng,
    createdAt: row.created_at,
    deletedAt: row.deleted_at ?? null,
    thumbUrl: `/api/media/thumb/${row.id}${shareSuffix}`,
    mediumUrl: `/api/media/medium/${row.id}${shareSuffix}`,
    originalUrl: `/api/media/original/${row.id}${shareSuffix}`,
  };
}

const ACTIVE_PHOTO_FILTER = 'p.deleted_at IS NULL';
const PUBLIC_PHOTO_FILTER = '(p.deleted_at IS NULL AND p.is_private = 0 AND (a.is_private IS NULL OR a.is_private = 0))';

function normalizeSearchText(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
}

export function attachPhotoLikes(photos: Photo[], visitorId?: string | null): Photo[] {
  if (photos.length === 0) return photos;
  const countRows = db
    .prepare('SELECT photo_id, COUNT(*) AS cnt FROM photo_likes GROUP BY photo_id')
    .all() as unknown as Array<{ photo_id: string; cnt: number }>;
  const countMap = new Map<string, number>();
  for (const r of countRows) countMap.set(r.photo_id, Number(r.cnt) || 0);

  const likedSet = new Set<string>();
  if (visitorId) {
    const myRows = db
      .prepare('SELECT photo_id FROM photo_likes WHERE visitor_id = ?')
      .all(visitorId) as unknown as Array<{ photo_id: string }>;
    for (const r of myRows) likedSet.add(r.photo_id);
  }

  return photos.map((p) => ({
    ...p,
    likesCount: countMap.get(p.id) || 0,
    likedByMe: likedSet.has(p.id),
  }));
}

export function attachSinglePhotoLikes(photo: Photo | null, visitorId?: string | null): Photo | null {
  if (!photo) return null;
  const cntRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM photo_likes WHERE photo_id = ?')
    .get(photo.id) as { cnt: number } | undefined;
  const likedRow = visitorId
    ? db.prepare('SELECT 1 FROM photo_likes WHERE photo_id = ? AND visitor_id = ?').get(photo.id, visitorId)
    : undefined;
  return {
    ...photo,
    likesCount: Number(cntRow?.cnt) || 0,
    likedByMe: Boolean(likedRow),
  };
}

export function togglePhotoLike(photoId: string, visitorId: string): { liked: boolean; likesCount: number } {
  const existing = db
    .prepare('SELECT 1 FROM photo_likes WHERE photo_id = ? AND visitor_id = ?')
    .get(photoId, visitorId);
  let liked: boolean;
  if (existing) {
    db.prepare('DELETE FROM photo_likes WHERE photo_id = ? AND visitor_id = ?').run(photoId, visitorId);
    liked = false;
  } else {
    db.prepare('INSERT OR IGNORE INTO photo_likes (photo_id, visitor_id, created_at) VALUES (?, ?, ?)').run(
      photoId,
      visitorId,
      new Date().toISOString()
    );
    liked = true;
  }
  const cntRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM photo_likes WHERE photo_id = ?')
    .get(photoId) as { cnt: number } | undefined;
  return { liked, likesCount: Number(cntRow?.cnt) || 0 };
}

export function listPhotos(opts: {
  isOwner: boolean;
  includePrivate: boolean;
  section?: string;
  albumId?: string;
  search?: string;
  sort?: 'newest' | 'oldest' | 'popular';
  visitorId?: string | null;
}): Photo[] {
  if (opts.section === 'trash') {
    if (!opts.isOwner) return [];
    const rows = db.prepare(`
      SELECT
        p.*,
        a.name AS album_name,
        a.is_private AS album_is_private
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE p.deleted_at IS NOT NULL
      ORDER BY p.deleted_at DESC, p.created_at DESC
    `).all() as unknown as PhotoRow[];
    return rows.map((row) => mapPhoto(row, true));
  }

  const allowPrivate = opts.isOwner && opts.includePrivate;
  const conditions: string[] = [ACTIVE_PHOTO_FILTER];
  const params: Array<string | number> = [];

  if (!allowPrivate) {
    conditions.push(PUBLIC_PHOTO_FILTER);
  }

  if (opts.section === 'favorites') {
    conditions.push('p.is_favorite = 1');
  } else if (opts.section === 'private') {
    if (!opts.isOwner) return [];
    conditions.push('(p.is_private = 1 OR a.is_private = 1)');
  } else if (opts.section === 'map') {
    conditions.push('p.lat IS NOT NULL AND p.lng IS NOT NULL');
  }

  if (opts.albumId) {
    conditions.push('p.album_id = ?');
    params.push(opts.albumId);
  }

  const orderDir = opts.sort === 'oldest' ? 'ASC' : 'DESC';
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
    SELECT
      p.*,
      a.name AS album_name,
      a.is_private AS album_is_private
    FROM photos p
    LEFT JOIN albums a ON a.id = p.album_id
    ${where}
    ORDER BY COALESCE(p.taken_at, p.created_at) ${orderDir}, p.created_at ${orderDir}
  `;

  const rows = db.prepare(sql).all(...params) as unknown as PhotoRow[];
  let mapped = attachPhotoLikes(
    rows.map((row) => mapPhoto(row, opts.isOwner)),
    opts.visitorId
  );

  if (opts.sort === 'popular') {
    mapped = [...mapped].sort((a, b) => {
      if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
      const da = a.takenAt || a.createdAt;
      const dbStr = b.takenAt || b.createdAt;
      return dbStr.localeCompare(da);
    });
  }

  // Unicode-safe Cyrillic + multi-word search (SQLite built-in LOWER() is ASCII-only)
  if (opts.search && opts.search.trim()) {
    const tokens = normalizeSearchText(opts.search)
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length > 0) {
      return mapped.filter((p) => {
        const haystack = normalizeSearchText(
          [
            p.title,
            p.description,
            p.place,
            p.albumName || '',
            p.camera || '',
            p.lens || '',
            p.focalLength || '',
            p.aperture || '',
            p.iso ? `iso ${p.iso}` : '',
            p.takenAt ? p.takenAt.slice(0, 10) : '',
          ].join(' ')
        );
        return tokens.every((tok) => haystack.includes(tok));
      });
    }
  }

  return mapped;
}

export interface ShareRow {
  token: string;
  kind: 'photo' | 'album' | 'collection';
  album_id: string | null;
  title: string;
  description: string;
  photo_ids: string;
  password_hash: string | null;
  expires_at: string | null;
  show_metadata: number;
  allow_download: number;
  created_at: string;
}

export function hashSharePassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifySharePassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function verifySharePasswordAsync(password: string, stored: string): Promise<boolean> {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return Promise.resolve(false);
  const expected = Buffer.from(expectedHex, 'hex');
  return new Promise((resolve) => {
    crypto.scrypt(password, salt, 32, (err, actual) => {
      if (err || actual.length !== expected.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(actual, expected));
    });
  });
}

export function isShareExpired(share: ShareRow): boolean {
  return Boolean(share.expires_at && new Date(share.expires_at).getTime() <= Date.now());
}

export function getShareRow(token: string): ShareRow | null {
  const row = db.prepare('SELECT * FROM shares WHERE token = ?').get(token) as unknown as ShareRow | undefined;
  return row || null;
}

export function isPhotoInShare(photoRow: PhotoRow, share: ShareRow): boolean {
  if (isShareExpired(share)) return false;
  if (share.kind === 'album' && share.album_id) {
    return photoRow.album_id === share.album_id;
  }
  try {
    const ids = JSON.parse(share.photo_ids) as string[];
    return Array.isArray(ids) && ids.includes(photoRow.id);
  } catch {
    return false;
  }
}

export function getPhotoRowForAccess(
  id: string,
  isOwner: boolean,
  shareToken?: string,
  shareColToken?: string,
  unlockedShareTokens?: Set<string>,
  variant?: string
): PhotoRow | null {
  const row = db.prepare(`
    SELECT
      p.*,
      a.name AS album_name,
      a.is_private AS album_is_private
    FROM photos p
    LEFT JOIN albums a ON a.id = p.album_id
    WHERE p.id = ?
  `).get(id) as unknown as PhotoRow | undefined;

  if (!row) return null;
  if (row.deleted_at && !isOwner) return null;

  // Enforce download restriction on share links even for public photos when accessed via shareCol
  if (!isOwner && shareColToken) {
    const share = getShareRow(shareColToken);
    if (!share || !isPhotoInShare(row, share)) return null;
    if (share.password_hash && !unlockedShareTokens?.has(share.token)) return null;
    if (variant === 'original' && !share.allow_download) return null;
    return row;
  }

  const isPrivate = Boolean(row.is_private) || Boolean(row.album_is_private);
  if (isPrivate && !isOwner) {
    if (shareToken && row.share_token && shareToken === row.share_token) {
      return row;
    }
    return null;
  }
  return row;
}

export function getPhotoById(id: string, isOwner: boolean): Photo | null {
  const row = getPhotoRowForAccess(id, isOwner);
  return row ? mapPhoto(row, isOwner) : null;
}

export function getPhotoByShareToken(token: string): Photo | null {
  const row = db.prepare(`
    SELECT
      p.*,
      a.name AS album_name,
      a.is_private AS album_is_private
    FROM photos p
    LEFT JOIN albums a ON a.id = p.album_id
    WHERE p.share_token = ? AND p.deleted_at IS NULL
  `).get(token) as unknown as PhotoRow | undefined;
  if (!row) return null;
  return mapPhoto(row, false, { param: 'share', token });
}

export function createShareLink(input: {
  kind: 'photo' | 'album' | 'collection';
  albumId?: string | null;
  photoIds?: string[];
  customSlug?: string;
  password?: string;
  description?: string;
  expiresAt?: string | null;
  showMetadata?: boolean;
  allowDownload?: boolean;
}): { token: string } {
  let token = '';
  if (input.customSlug && input.customSlug.trim()) {
    const slug = input.customSlug.trim();
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(slug)) {
      throw new Error('URL может содержать только латиницу, цифры, «-» и «_» (от 2 до 64 символов)');
    }
    const exists = db.prepare('SELECT token FROM shares WHERE token = ?').get(slug);
    if (exists) {
      throw new Error('Такой URL-адрес уже занят');
    }
    token = slug;
  } else {
    token = crypto.randomBytes(9).toString('base64url');
  }

  let title = '';
  let photoIdsJson = '[]';
  let albumId: string | null = null;

  if (input.kind === 'album') {
    if (!input.albumId) throw new Error('Не указан альбом');
    const album = db.prepare('SELECT id, name FROM albums WHERE id = ?').get(input.albumId) as
      | { id: string; name: string }
      | undefined;
    if (!album) throw new Error('Альбом не найден');
    albumId = album.id;
    title = album.name;
  } else {
    const uniqueIds = Array.from(new Set(input.photoIds || []));
    if (uniqueIds.length === 0) throw new Error('Не выбрано ни одного фото');
    photoIdsJson = JSON.stringify(uniqueIds);
    if (uniqueIds.length === 1) {
      const p = db.prepare('SELECT title FROM photos WHERE id = ?').get(uniqueIds[0]) as
        | { title: string }
        | undefined;
      title = p?.title || 'Фотография';
    } else {
      title = `Подборка (${uniqueIds.length})`;
    }
  }

  const passwordHash = input.password && input.password.trim() ? hashSharePassword(input.password.trim()) : null;
  const expiresAt = input.expiresAt && input.expiresAt.trim() ? input.expiresAt.trim() : null;
  const showMetadata = input.showMetadata !== false ? 1 : 0;
  const allowDownload = input.allowDownload !== false ? 1 : 0;

  db.prepare(`
    INSERT INTO shares (
      token, kind, album_id, title, description, photo_ids,
      password_hash, expires_at, show_metadata, allow_download, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    token,
    input.kind,
    albumId,
    title,
    (input.description || '').trim(),
    photoIdsJson,
    passwordHash,
    expiresAt,
    showMetadata,
    allowDownload,
    new Date().toISOString()
  );

  return { token };
}

export function deleteShareLink(token: string): boolean {
  const res = db.prepare('DELETE FROM shares WHERE token = ?').run(token);
  return Number(res.changes) > 0;
}

export function listShares(): ShareSummary[] {
  const rows = db
    .prepare(`
      SELECT
        s.*,
        a.name AS album_name,
        a.cover_photo_id AS album_cover_photo_id,
        CASE WHEN s.kind = 'album' AND s.album_id IS NOT NULL
          THEN (SELECT COUNT(*) FROM photos p WHERE p.album_id = s.album_id AND p.deleted_at IS NULL)
          ELSE 0
        END AS album_photo_count,
        CASE WHEN s.kind = 'album' AND s.album_id IS NOT NULL
          THEN COALESCE(
            (SELECT p.id FROM photos p WHERE p.id = a.cover_photo_id AND p.album_id = s.album_id AND p.deleted_at IS NULL LIMIT 1),
            (SELECT p.id FROM photos p WHERE p.album_id = s.album_id AND p.deleted_at IS NULL ORDER BY COALESCE(p.taken_at, p.created_at) DESC LIMIT 1)
          )
          ELSE NULL
        END AS resolved_album_cover_id
      FROM shares s
      LEFT JOIN albums a ON a.id = s.album_id
      ORDER BY s.created_at DESC
    `)
    .all() as unknown as Array<
    ShareRow & {
      album_name: string | null;
      album_cover_photo_id: string | null;
      album_photo_count: number;
      resolved_album_cover_id: string | null;
    }
  >;

  return rows.map((share) => {
    let photoCount = 0;
    let coverId: string | null = null;
    let title = share.title;

    if (share.kind === 'album' && share.album_id) {
      if (share.album_name) title = share.album_name;
      photoCount = share.album_photo_count || 0;
      coverId = share.resolved_album_cover_id || null;
    } else {
      let ids: string[] = [];
      try {
        ids = JSON.parse(share.photo_ids) as string[];
      } catch {
        ids = [];
      }
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(', ');
        const existing = db
          .prepare(
            `SELECT id FROM photos WHERE id IN (${placeholders}) AND deleted_at IS NULL ORDER BY COALESCE(taken_at, created_at) DESC`
          )
          .all(...ids) as Array<{ id: string }>;
        photoCount = existing.length;
        coverId = existing[0]?.id || null;
      }
    }

    return {
      token: share.token,
      kind: share.kind,
      title: title || (share.kind === 'photo' ? 'Фотография' : 'Подборка'),
      description: share.description || '',
      photoCount,
      coverUrl: coverId ? `/api/media/thumb/${coverId}` : null,
      hasPassword: Boolean(share.password_hash),
      expiresAt: share.expires_at,
      isExpired: isShareExpired(share),
      showMetadata: Boolean(share.show_metadata),
      allowDownload: Boolean(share.allow_download),
      createdAt: share.created_at,
    };
  });
}

function stripMetadataIfHidden(photo: Photo, showMetadata: boolean): Photo {
  if (showMetadata) return photo;
  return {
    ...photo,
    place: '',
    camera: null,
    lens: null,
    focalLength: null,
    aperture: null,
    shutterSpeed: null,
    iso: null,
    takenAt: null,
    lat: null,
    lng: null,
  };
}

export function getSharedCollection(
  token: string,
  opts: { isOwner?: boolean; unlocked?: boolean } = {}
): { status: 'ok'; data: SharedCollection } | { status: 'not_found' } | { status: 'expired' } {
  const share = getShareRow(token);
  if (!share) return { status: 'not_found' };
  if (isShareExpired(share) && !opts.isOwner) return { status: 'expired' };

  const showMetadata = Boolean(share.show_metadata);
  const allowDownload = Boolean(share.allow_download);

  // Require password if set and neither owner nor unlocked
  if (share.password_hash && !opts.isOwner && !opts.unlocked) {
    return {
      status: 'ok',
      data: {
        token: share.token,
        kind: share.kind,
        title: share.title || 'Общий доступ',
        description: share.description || '',
        requiresPassword: true,
        showMetadata,
        allowDownload,
        expiresAt: share.expires_at,
        photos: [],
        createdAt: share.created_at,
      },
    };
  }

  let rows: PhotoRow[] = [];
  let title = share.title;
  let description = share.description || '';
  let coverPhotoId: string | null = null;

  if (share.kind === 'album' && share.album_id) {
    const album = db.prepare('SELECT * FROM albums WHERE id = ?').get(share.album_id) as unknown as
      | AlbumRow
      | undefined;
    if (!album) return { status: 'not_found' };
    title = album.name;
    coverPhotoId = album.cover_photo_id;
    if (!description) description = album.description;
    rows = db.prepare(`
      SELECT p.*, a.name AS album_name, a.is_private AS album_is_private
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE p.album_id = ? AND p.deleted_at IS NULL
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `).all(album.id) as unknown as PhotoRow[];
  } else {
    let ids: string[] = [];
    try {
      ids = JSON.parse(share.photo_ids) as string[];
    } catch {
      ids = [];
    }
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(', ');
      rows = db.prepare(`
        SELECT p.*, a.name AS album_name, a.is_private AS album_is_private
        FROM photos p
        LEFT JOIN albums a ON a.id = p.album_id
        WHERE p.id IN (${placeholders}) AND p.deleted_at IS NULL
        ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
      `).all(...ids) as unknown as PhotoRow[];
    }
  }

  const photos = rows.map((r) =>
    stripMetadataIfHidden(mapPhoto(r, false, { param: 'shareCol', token: share.token }), showMetadata)
  );

  return {
    status: 'ok',
    data: {
      token: share.token,
      kind: share.kind,
      title: title || (share.kind === 'photo' ? photos[0]?.title || 'Фотография' : `Подборка (${photos.length})`),
      description,
      requiresPassword: false,
      showMetadata,
      allowDownload,
      expiresAt: share.expires_at,
      coverPhotoId: photos.some((p) => p.id === coverPhotoId) ? coverPhotoId : null,
      photos,
      createdAt: share.created_at,
    },
  };
}

export function ensureAlbumShareToken(albumId: string): string | null {
  const existing = db
    .prepare("SELECT token FROM shares WHERE kind = 'album' AND album_id = ? LIMIT 1")
    .get(albumId) as { token: string } | undefined;
  if (existing) return existing.token;
  try {
    return createShareLink({ kind: 'album', albumId }).token;
  } catch {
    return null;
  }
}

export function revokeAlbumShareToken(albumId: string): boolean {
  const res = db.prepare("DELETE FROM shares WHERE kind = 'album' AND album_id = ?").run(albumId);
  return Number(res.changes) > 0;
}

export function createCollectionShare(photoIds: string[], title = ''): { token: string } {
  return createShareLink({ kind: 'collection', photoIds, description: title });
}

export function ensurePhotoShareToken(id: string): string | null {
  const row = getPhotoRowForAccess(id, true);
  if (!row) return null;
  if (row.share_token) return row.share_token;
  const token = crypto.randomBytes(12).toString('base64url');
  db.prepare('UPDATE photos SET share_token = ? WHERE id = ?').run(token, id);
  return token;
}

export function revokePhotoShareToken(id: string): boolean {
  const res = db.prepare('UPDATE photos SET share_token = NULL WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function getCounts(isOwner: boolean, includePrivate: boolean): GalleryCounts {
  const allowPrivate = isOwner && includePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const photoStats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN p.is_favorite = 1 THEN 1 ELSE 0 END) AS favorites,
      SUM(CASE WHEN p.lat IS NOT NULL AND p.lng IS NOT NULL THEN 1 ELSE 0 END) AS mapped
    FROM photos p
    LEFT JOIN albums a ON a.id = p.album_id
    WHERE ${visibilitySql}
  `).get() as unknown as { total: number; favorites: number | null; mapped: number | null };

  const albumCountRow = db.prepare(
    allowPrivate
      ? 'SELECT COUNT(*) AS cnt FROM albums'
      : 'SELECT COUNT(*) AS cnt FROM albums WHERE is_private = 0'
  ).get() as unknown as { cnt: number };

  const peopleCountRow = db.prepare(`
    SELECT COUNT(DISTINCT c.id) AS cnt
    FROM subject_clusters c
    INNER JOIN subject_detections d ON d.cluster_id = c.id
    INNER JOIN photos p ON p.id = d.photo_id
    LEFT JOIN albums a ON a.id = p.album_id
    WHERE c.is_hidden = 0 AND ${visibilitySql}
  `).get() as unknown as { cnt: number };

  const result: GalleryCounts = {
    all: photoStats.total || 0,
    favorites: photoStats.favorites || 0,
    albums: albumCountRow.cnt || 0,
    map: photoStats.mapped || 0,
    people: peopleCountRow.cnt || 0,
  };

  if (isOwner) {
    const privRow = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE p.deleted_at IS NULL AND (p.is_private = 1 OR a.is_private = 1)
    `).get() as unknown as { cnt: number };
    const shareCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM shares').get() as unknown as { cnt: number };
    const trashCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM photos WHERE deleted_at IS NOT NULL')
      .get() as unknown as { cnt: number };
    const pendingWithMeRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM photos_with_me WHERE status = 'pending'")
      .get() as unknown as { cnt: number };
    result.private = privRow.cnt || 0;
    result.shares = shareCountRow.cnt || 0;
    result.trash = trashCountRow.cnt || 0;
    result.pendingWithMe = pendingWithMeRow.cnt || 0;
  }

  return result;
}

export function insertPhoto(data: {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  title: string;
  description?: string;
  albumId?: string | null;
  place?: string;
  isFavorite?: boolean;
  isPrivate?: boolean;
  width: number;
  height: number;
  camera?: string | null;
  lens?: string | null;
  focalLength?: string | null;
  aperture?: string | null;
  shutterSpeed?: string | null;
  iso?: number | null;
  takenAt?: string | null;
  lat?: number | null;
  lng?: number | null;
  fileHash?: string | null;
  createdAt?: string;
}): Photo {
  const createdAt = data.createdAt || new Date().toISOString();
  db.prepare(`
    INSERT INTO photos (
      id, filename, original_name, mime_type, title, description,
      album_id, place, is_favorite, is_private, width, height,
      camera, lens, focal_length, aperture, shutter_speed, iso,
      taken_at, lat, lng, file_hash, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.id,
    data.filename,
    data.originalName,
    data.mimeType,
    data.title,
    data.description || '',
    data.albumId || null,
    data.place || '',
    data.isFavorite ? 1 : 0,
    data.isPrivate ? 1 : 0,
    data.width,
    data.height,
    data.camera ?? null,
    data.lens ?? null,
    data.focalLength ?? null,
    data.aperture ?? null,
    data.shutterSpeed ?? null,
    data.iso ?? null,
    data.takenAt ?? null,
    data.lat ?? null,
    data.lng ?? null,
    data.fileHash ?? null,
    createdAt
  );
  return getPhotoById(data.id, true)!;
}

export function findPhotoByFileHash(
  fileHash: string
): { id: string; title: string; filename: string } | null {
  if (!fileHash) return null;
  const row = db
    .prepare('SELECT id, title, filename FROM photos WHERE file_hash = ? AND deleted_at IS NULL LIMIT 1')
    .get(fileHash) as { id: string; title: string; filename: string } | undefined;
  return row ?? null;
}

export function findExistingFileHashes(hashes: string[]): string[] {
  const clean = Array.from(
    new Set(hashes.filter((h) => typeof h === 'string' && /^[a-f0-9]{64}$/i.test(h)).map((h) => h.toLowerCase()))
  ).slice(0, 2000);
  if (clean.length === 0) return [];
  const existing: string[] = [];
  const stmt = db.prepare('SELECT 1 FROM photos WHERE file_hash = ? AND deleted_at IS NULL LIMIT 1');
  for (const h of clean) {
    if (stmt.get(h)) existing.push(h);
  }
  return existing;
}

export function listPhotosWithoutFileHash(): Array<{ id: string; filename: string }> {
  return db
    .prepare("SELECT id, filename FROM photos WHERE file_hash IS NULL OR file_hash = ''")
    .all() as unknown as Array<{ id: string; filename: string }>;
}

export function setPhotoFileHash(id: string, fileHash: string): void {
  db.prepare('UPDATE photos SET file_hash = ? WHERE id = ?').run(fileHash, id);
}

function decodeInfoZipEscapes(str: string): string {
  return str.replace(/#U([0-9a-fA-F]{4})/g, (_m, hex: string) =>
    String.fromCharCode(parseInt(hex, 16))
  );
}

export function repairInfoZipEncodedTitles(): number {
  const rows = db
    .prepare("SELECT id, title, original_name FROM photos WHERE title LIKE '%#U%' OR original_name LIKE '%#U%'")
    .all() as unknown as Array<{ id: string; title: string; original_name: string }>;
  if (rows.length === 0) return 0;

  const stmt = db.prepare('UPDATE photos SET title = ?, original_name = ? WHERE id = ?');
  let fixed = 0;
  for (const r of rows) {
    const nextTitle = decodeInfoZipEscapes(r.title);
    const nextOrig = decodeInfoZipEscapes(r.original_name);
    if (nextTitle !== r.title || nextOrig !== r.original_name) {
      stmt.run(nextTitle, nextOrig, r.id);
      fixed += 1;
    }
  }
  return fixed;
}

export function updatePhoto(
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
    takenAt: string | null;
  }>
): Photo | null {
  const existing = getPhotoRowForAccess(id, true);
  if (!existing) return null;

  const updates: string[] = [];
  const params: Array<string | number | null> = [];

  if (patch.title !== undefined) {
    updates.push('title = ?');
    params.push(patch.title.trim() || existing.title);
  }
  if (patch.description !== undefined) {
    updates.push('description = ?');
    params.push(patch.description);
  }
  if (patch.albumId !== undefined) {
    updates.push('album_id = ?');
    params.push(patch.albumId || null);
  }
  if (patch.place !== undefined) {
    updates.push('place = ?');
    params.push(patch.place);
  }
  if (patch.isFavorite !== undefined) {
    updates.push('is_favorite = ?');
    params.push(patch.isFavorite ? 1 : 0);
  }
  if (patch.isPrivate !== undefined) {
    updates.push('is_private = ?');
    params.push(patch.isPrivate ? 1 : 0);
  }
  if (patch.lat !== undefined) {
    updates.push('lat = ?');
    params.push(patch.lat);
  }
  if (patch.lng !== undefined) {
    updates.push('lng = ?');
    params.push(patch.lng);
  }
  if (patch.takenAt !== undefined) {
    updates.push('taken_at = ?');
    params.push(patch.takenAt);
  }

  if (updates.length > 0) {
    params.push(id);
    db.prepare(`UPDATE photos SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }

  return getPhotoById(id, true);
}

/** Одна правка на много фото: либо меняются все, либо ни одно. */
export function updatePhotos(ids: string[], patch: BatchPhotoPatch): number {
  const { takenAt, ...same } = patch;
  let affected = 0;
  db.exec('BEGIN');
  try {
    for (const id of new Set(ids)) {
      const date = takenAt && Object.hasOwn(takenAt, id) ? takenAt[id] : undefined;
      if (updatePhoto(id, { ...same, takenAt: date })) affected += 1;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return affected;
}

export function softDeletePhoto(id: string): boolean {
  const existing = getPhotoRowForAccess(id, true);
  if (!existing || existing.deleted_at) return false;
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE albums SET cover_photo_id = NULL WHERE cover_photo_id = ?').run(id);
    const res = db.prepare('UPDATE photos SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, id);
    db.exec('COMMIT');
    return Number(res.changes) > 0;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function bulkSoftDeletePhotos(ids: string[]): number {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;
  const now = new Date().toISOString();
  let affected = 0;
  db.exec('BEGIN');
  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const ph = chunk.map(() => '?').join(',');
      db.prepare(`UPDATE albums SET cover_photo_id = NULL WHERE cover_photo_id IN (${ph})`).run(...chunk);
      const res = db
        .prepare(`UPDATE photos SET deleted_at = ? WHERE id IN (${ph}) AND deleted_at IS NULL`)
        .run(now, ...chunk);
      affected += Number(res.changes) || 0;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return affected;
}

export function restorePhoto(id: string): boolean {
  const res = db.prepare('UPDATE photos SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL').run(id);
  return Number(res.changes) > 0;
}

export function bulkRestorePhotos(ids: string[]): number {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;
  let affected = 0;
  db.exec('BEGIN');
  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const ph = chunk.map(() => '?').join(',');
      const res = db
        .prepare(`UPDATE photos SET deleted_at = NULL WHERE id IN (${ph}) AND deleted_at IS NOT NULL`)
        .run(...chunk);
      affected += Number(res.changes) || 0;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return affected;
}

export function bulkUpdatePhotosField(
  ids: string[],
  patch: Partial<{
    isFavorite: boolean;
    isPrivate: boolean;
    albumId: string | null;
    place: string;
    lat: number | null;
    lng: number | null;
  }>
): number {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const sets: string[] = [];
  const params: Array<string | number | null> = [];
  if (patch.isFavorite !== undefined) {
    sets.push('is_favorite = ?');
    params.push(patch.isFavorite ? 1 : 0);
  }
  if (patch.isPrivate !== undefined) {
    sets.push('is_private = ?');
    params.push(patch.isPrivate ? 1 : 0);
  }
  if (patch.albumId !== undefined) {
    sets.push('album_id = ?');
    params.push(patch.albumId || null);
  }
  if (patch.place !== undefined) {
    sets.push('place = ?');
    params.push(patch.place);
  }
  if (patch.lat !== undefined) {
    sets.push('lat = ?');
    params.push(patch.lat);
  }
  if (patch.lng !== undefined) {
    sets.push('lng = ?');
    params.push(patch.lng);
  }
  if (sets.length === 0) return 0;

  let affected = 0;
  db.exec('BEGIN');
  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const ph = chunk.map(() => '?').join(',');
      const res = db
        .prepare(`UPDATE photos SET ${sets.join(', ')} WHERE id IN (${ph}) AND deleted_at IS NULL`)
        .run(...params, ...chunk);
      affected += Number(res.changes) || 0;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return affected;
}

export function bulkDeletePhotoRows(ids: string[]): {
  photos: Array<{ id: string; filename: string }>;
  cropFilenames: string[];
} {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return { photos: [], cropFilenames: [] };

  const photos: Array<{ id: string; filename: string }> = [];
  const cropFilenames: string[] = [];

  db.exec('BEGIN');
  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const ph = chunk.map(() => '?').join(',');
      const found = db
        .prepare(`SELECT id, filename FROM photos WHERE id IN (${ph})`)
        .all(...chunk) as unknown as Array<{ id: string; filename: string }>;
      photos.push(...found);

      const crops = db
        .prepare(`SELECT crop_filename FROM subject_detections WHERE photo_id IN (${ph})`)
        .all(...chunk) as unknown as Array<{ crop_filename: string }>;
      for (const c of crops) {
        if (c.crop_filename) cropFilenames.push(c.crop_filename);
      }

      db.prepare(`UPDATE albums SET cover_photo_id = NULL WHERE cover_photo_id IN (${ph})`).run(...chunk);
      db.prepare(`DELETE FROM photos WHERE id IN (${ph})`).run(...chunk);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { photos, cropFilenames };
}

export function restoreAllTrashedPhotos(): number {
  const res = db.prepare('UPDATE photos SET deleted_at = NULL WHERE deleted_at IS NOT NULL').run();
  return Number(res.changes) || 0;
}

export function listAllTrashedPhotoRows(): Array<{ id: string; filename: string }> {
  return db
    .prepare('SELECT id, filename FROM photos WHERE deleted_at IS NOT NULL')
    .all() as unknown as Array<{ id: string; filename: string }>;
}

export function listExpiredTrashedPhotoRows(retentionDays = 30): Array<{ id: string; filename: string }> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  return db
    .prepare('SELECT id, filename FROM photos WHERE deleted_at IS NOT NULL AND deleted_at < ?')
    .all(cutoff) as unknown as Array<{ id: string; filename: string }>;
}

export function deletePhotoRow(id: string): PhotoRow | null {
  const existing = getPhotoRowForAccess(id, true);
  if (!existing) return null;
  db.prepare('UPDATE albums SET cover_photo_id = NULL WHERE cover_photo_id = ?').run(id);
  db.prepare('DELETE FROM photos WHERE id = ?').run(id);
  return existing;
}

interface AlbumRow {
  id: string;
  name: string;
  description: string;
  is_private: number;
  cover_photo_id: string | null;
  created_at: string;
}

export function listAlbums(isOwner: boolean, includePrivate: boolean): Album[] {
  const allowPrivate = isOwner && includePrivate;
  const photoCond = allowPrivate
    ? 'p.album_id = a.id AND p.deleted_at IS NULL'
    : 'p.album_id = a.id AND p.is_private = 0 AND p.deleted_at IS NULL';
  const albumWhere = allowPrivate ? '' : 'WHERE a.is_private = 0';
  const shareSelect = isOwner
    ? "(SELECT s.token FROM shares s WHERE s.kind = 'album' AND s.album_id = a.id LIMIT 1)"
    : 'NULL';

  const rows = db
    .prepare(`
      SELECT
        a.*,
        (SELECT COUNT(*) FROM photos p WHERE ${photoCond}) AS photo_count,
        COALESCE(
          (SELECT p.id FROM photos p WHERE p.id = a.cover_photo_id AND ${photoCond} LIMIT 1),
          (SELECT p.id FROM photos p WHERE ${photoCond} ORDER BY COALESCE(p.taken_at, p.created_at) DESC LIMIT 1)
        ) AS resolved_cover_id,
        ${shareSelect} AS share_token
      FROM albums a
      ${albumWhere}
      ORDER BY a.created_at DESC
    `)
    .all() as unknown as Array<
    AlbumRow & { photo_count: number; resolved_cover_id: string | null; share_token: string | null }
  >;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    isPrivate: Boolean(row.is_private),
    shareToken: row.share_token ?? null,
    coverPhotoId: row.resolved_cover_id || null,
    coverUrl: row.resolved_cover_id ? `/api/media/thumb/${row.resolved_cover_id}` : null,
    photoCount: row.photo_count || 0,
    createdAt: row.created_at,
  }));
}

export function createAlbum(data: { name: string; description?: string; isPrivate?: boolean }): Album {
  const id = crypto.randomUUID().slice(0, 12);
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO albums (id, name, description, is_private, cover_photo_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
  ).run(id, data.name.trim(), (data.description || '').trim(), data.isPrivate ? 1 : 0, createdAt);
  return listAlbums(true, true).find((a) => a.id === id)!;
}

export function updateAlbum(
  id: string,
  patch: Partial<{ name: string; description: string; isPrivate: boolean; coverPhotoId: string | null }>
): Album | null {
  const existing = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as AlbumRow | undefined;
  if (!existing) return null;

  const updates: string[] = [];
  const params: Array<string | number | null> = [];

  if (patch.name !== undefined) {
    updates.push('name = ?');
    params.push(patch.name.trim() || existing.name);
  }
  if (patch.description !== undefined) {
    updates.push('description = ?');
    params.push(patch.description);
  }
  if (patch.isPrivate !== undefined) {
    updates.push('is_private = ?');
    params.push(patch.isPrivate ? 1 : 0);
  }
  if (patch.coverPhotoId !== undefined) {
    updates.push('cover_photo_id = ?');
    params.push(patch.coverPhotoId);
  }

  if (updates.length > 0) {
    params.push(id);
    db.prepare(`UPDATE albums SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }
  return listAlbums(true, true).find((a) => a.id === id) || null;
}

export function deleteAlbum(id: string): boolean {
  const res = db.prepare('DELETE FROM albums WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function getAboutProfile(): AboutProfile {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('about_profile') as
    | { value: string }
    | undefined;
  if (!row) {
    saveAboutProfile(DEFAULT_ABOUT);
    return DEFAULT_ABOUT;
  }
  try {
    const parsed = JSON.parse(row.value) as Partial<AboutProfile> & {
      fursuiter?: Partial<AboutProfile['fursuiter']> & {
        interactions?: { talksInSuit?: 'yes' | 'quiet' | 'no' };
      };
    };
    const rawF = parsed.fursuiter;
    const talksRaw = rawF?.talksInSuit ?? rawF?.interactions?.talksInSuit;
    const talksInSuit =
      talksRaw === 'yes' || talksRaw === 'quiet' || talksRaw === 'no' || talksRaw === 'hidden'
        ? talksRaw
        : DEFAULT_FURSUITER.talksInSuit;
    return {
      siteName: parsed.siteName || DEFAULT_ABOUT.siteName,
      displayName: parsed.displayName || DEFAULT_ABOUT.displayName,
      tagline: parsed.tagline ?? DEFAULT_ABOUT.tagline,
      bio: parsed.bio ?? DEFAULT_ABOUT.bio,
      avatarUrl: parsed.avatarUrl ?? null,
      telegramHandle: parsed.telegramHandle || DEFAULT_ABOUT.telegramHandle,
      discordTag: parsed.discordTag ?? DEFAULT_ABOUT.discordTag,
      gear: Array.isArray(parsed.gear)
        ? parsed.gear.map((g) =>
            g && g.detail === 'Заглушка — можно отредактировать в режиме владельца'
              ? { ...g, detail: 'Повседневная и репортажная съёмка' }
              : g
          )
        : DEFAULT_ABOUT.gear,
      fursuiter: {
        characterName: rawF?.characterName ?? DEFAULT_FURSUITER.characterName,
        species: rawF?.species ?? DEFAULT_FURSUITER.species,
        suitType: rawF?.suitType ?? DEFAULT_FURSUITER.suitType,
        maker: rawF?.maker ?? DEFAULT_FURSUITER.maker,
        makerUrl: rawF?.makerUrl ?? DEFAULT_FURSUITER.makerUrl,
        refSheetUrl: rawF?.refSheetUrl ?? null,
        suitPhotos: Array.isArray(rawF?.suitPhotos)
          ? rawF.suitPhotos.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
          : [],
        palette: Array.isArray(rawF?.palette)
          ? rawF.palette
              .filter((x): x is string => typeof x === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(x.trim()))
              .slice(0, 12)
          : DEFAULT_FURSUITER.palette,
        allowedRules: Array.isArray(rawF?.allowedRules)
          ? rawF.allowedRules.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
          : DEFAULT_FURSUITER.allowedRules,
        forbiddenRules: Array.isArray(rawF?.forbiddenRules)
          ? rawF.forbiddenRules.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
          : DEFAULT_FURSUITER.forbiddenRules,
        talksInSuit,
        note: rawF?.note ?? DEFAULT_FURSUITER.note,
      },
      bentoTiles: Array.isArray(parsed.bentoTiles) ? parsed.bentoTiles : undefined,
    };
  } catch {
    return DEFAULT_ABOUT;
  }
}

export function saveAboutProfile(profile: AboutProfile): AboutProfile {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run('about_profile', JSON.stringify(profile));
  return profile;
}

export interface StoredEventLlmSettings {
  provider: EventLlmProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

interface PersistedEventLlmRow {
  provider?: string;
  encryptedApiKey?: string;
  baseUrl?: string;
  model?: string;
}

function deriveEventLlmCipherKey(): Buffer {
  return crypto.createHash('sha256').update(`${config.sessionSecret}:fyr-event-llm-v1`).digest();
}

export function encryptEventLlmSecret(plain: string): string {
  const key = deriveEventLlmCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${ct.toString('hex')}`;
}

export function decryptEventLlmSecret(encoded: string): string | null {
  const parts = encoded.split(':');
  if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') return null;
  try {
    const iv = Buffer.from(parts[2], 'hex');
    const tag = Buffer.from(parts[3], 'hex');
    const ct = Buffer.from(parts[4], 'hex');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const key = deriveEventLlmCipherKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8').trim();
    return plain || null;
  } catch {
    return null;
  }
}

function sanitizeEventLlmProvider(raw: unknown): EventLlmProvider {
  if (raw === 'deepseek' || raw === 'openrouter' || raw === 'gemini' || raw === 'openai' || raw === 'custom') {
    return raw;
  }
  return 'deepseek';
}

export function getStoredEventLlmSettings(): StoredEventLlmSettings | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('event_llm_settings') as
    | { value: string }
    | undefined;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as PersistedEventLlmRow;
    if (typeof parsed.encryptedApiKey !== 'string') return null;
    const apiKey = decryptEventLlmSecret(parsed.encryptedApiKey);
    if (!apiKey) return null;
    return {
      provider: sanitizeEventLlmProvider(parsed.provider),
      apiKey,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim().replace(/\/+$/, '') : '',
      model: typeof parsed.model === 'string' ? parsed.model.trim() : '',
    };
  } catch {
    return null;
  }
}

export function saveStoredEventLlmSettings(settings: StoredEventLlmSettings): StoredEventLlmSettings {
  const clean: StoredEventLlmSettings = {
    provider: sanitizeEventLlmProvider(settings.provider),
    apiKey: settings.apiKey.trim(),
    baseUrl: settings.baseUrl.trim().replace(/\/+$/, ''),
    model: settings.model.trim(),
  };
  const persisted: PersistedEventLlmRow = {
    provider: clean.provider,
    encryptedApiKey: encryptEventLlmSecret(clean.apiKey),
    baseUrl: clean.baseUrl,
    model: clean.model,
  };
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run('event_llm_settings', JSON.stringify(persisted));
  return clean;
}

export function clearStoredEventLlmSettings(): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run('event_llm_settings');
}

// ---- Events ("Где встретить" / "Где был") ----
interface EventRow {
  id: string;
  title: string;
  location: string;
  start_date: string;
  end_date: string | null;
  status_note: string;
  url: string;
  role: string;
  album_id: string | null;
  cover_url: string | null;
  lat: number | null;
  lng: number | null;
  created_at: string;
}

function sanitizeEventRole(raw: unknown): EventRole {
  if (raw === 'suit' || raw === 'camera' || raw === 'both' || raw === 'guest') return raw;
  return '';
}

function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function mapEvent(row: EventRow, isOwner = false): EventItem {
  const compareDate = row.end_date || row.start_date;
  const isPast = compareDate < todayYmd();
  const cntRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM photos_with_me WHERE event_id = ? AND status = 'approved'")
    .get(row.id) as { cnt: number };

  const withMeThumbRows = db
    .prepare(
      "SELECT id FROM photos_with_me WHERE event_id = ? AND status = 'approved' ORDER BY COALESCE(taken_at, created_at) DESC LIMIT 5"
    )
    .all(row.id) as unknown as Array<{ id: string }>;
  const previewUrls: string[] = withMeThumbRows.map((r) => `/api/media/with-me/thumb/${r.id}`);

  let albumId: string | null = null;
  let albumName: string | null = null;
  let albumPhotoCount = 0;

  if (row.album_id) {
    const alb = db
      .prepare('SELECT id, name, is_private FROM albums WHERE id = ?')
      .get(row.album_id) as unknown as { id: string; name: string; is_private: number } | undefined;
    if (alb && (isOwner || alb.is_private === 0)) {
      albumId = alb.id;
      albumName = alb.name;
      const albPhotosFilter = isOwner ? 'deleted_at IS NULL' : 'deleted_at IS NULL AND is_private = 0';
      const albCnt = db
        .prepare(`SELECT COUNT(*) AS cnt FROM photos WHERE album_id = ? AND ${albPhotosFilter}`)
        .get(alb.id) as { cnt: number };
      albumPhotoCount = albCnt.cnt || 0;

      if (previewUrls.length < 5) {
        const needed = 5 - previewUrls.length;
        const albPhotos = db
          .prepare(
            `SELECT id FROM photos WHERE album_id = ? AND ${albPhotosFilter} ORDER BY COALESCE(taken_at, created_at) DESC LIMIT ?`
          )
          .all(alb.id, needed) as unknown as Array<{ id: string }>;
        for (const p of albPhotos) {
          previewUrls.push(`/api/media/thumb/${p.id}`);
        }
      }
    }
  }

  let coverUrl: string | null = null;
  if (row.cover_url) {
    const safeId = row.id.replace(/[^a-zA-Z0-9_-]/g, '');
    if (fs.existsSync(path.join(config.eventCoversDir, `${safeId}.webp`))) {
      coverUrl = row.cover_url;
    }
  }

  return {
    id: row.id,
    title: row.title,
    location: row.location,
    startDate: row.start_date,
    endDate: row.end_date,
    statusNote: row.status_note,
    url: row.url,
    role: sanitizeEventRole(row.role),
    albumId,
    albumName,
    albumPhotoCount,
    coverUrl,
    previewUrls,
    lat: typeof row.lat === 'number' && Number.isFinite(row.lat) ? row.lat : null,
    lng: typeof row.lng === 'number' && Number.isFinite(row.lng) ? row.lng : null,
    isPast,
    photoCount: cntRow.cnt || 0,
    createdAt: row.created_at,
  };
}

export function listEvents(isOwner = false): EventItem[] {
  const rows = db.prepare('SELECT * FROM events ORDER BY start_date DESC, created_at DESC').all() as unknown as EventRow[];
  return rows.map((r) => mapEvent(r, isOwner));
}

export function getEventById(id: string, isOwner = false): EventItem | null {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as unknown as EventRow | undefined;
  return row ? mapEvent(row, isOwner) : null;
}

function isCameraEventRole(role: EventRole): boolean {
  return role === 'camera' || role === 'both';
}

function formatEventAlbumName(startDate: string, title: string): string {
  const cleanTitle = title.trim();
  const m = startDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return cleanTitle || 'Ивент';
  const shortDate = `${m[3]}.${m[2]}.${m[1].slice(2)}`;
  const fullDate = `${m[3]}.${m[2]}.${m[1]}`;
  if (cleanTitle.startsWith(shortDate) || cleanTitle.startsWith(fullDate)) {
    return cleanTitle.slice(0, 96);
  }
  return `${shortDate} ${cleanTitle}`.trim().slice(0, 96);
}

function eventDateToCreatedAt(startDate: string): string {
  const m = startDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const dt = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00.000Z`);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  return new Date().toISOString();
}

function ensureAlbumForCameraEvent(startDate: string, title: string, location: string): string {
  const albumName = formatEventAlbumName(startDate, title);
  const existing = db
    .prepare('SELECT id FROM albums WHERE LOWER(TRIM(name)) = LOWER(?) LIMIT 1')
    .get(albumName) as { id: string } | undefined;
  if (existing) return existing.id;

  const id = crypto.randomUUID().slice(0, 12);
  const createdAt = eventDateToCreatedAt(startDate);
  db.prepare(
    'INSERT INTO albums (id, name, description, is_private, cover_photo_id, created_at) VALUES (?, ?, ?, 0, NULL, ?)'
  ).run(id, albumName, location.trim(), createdAt);
  return id;
}

export function createEvent(data: {
  title: string;
  location?: string;
  startDate: string;
  endDate?: string | null;
  statusNote?: string;
  url?: string;
  role?: EventRole;
  albumId?: string | null;
  lat?: number | null;
  lng?: number | null;
}): EventItem {
  const id = crypto.randomUUID().slice(0, 12);
  const lat = typeof data.lat === 'number' && Number.isFinite(data.lat) ? data.lat : null;
  const lng = typeof data.lng === 'number' && Number.isFinite(data.lng) ? data.lng : null;
  const role = sanitizeEventRole(data.role);
  const title = data.title.trim();
  const location = (data.location || '').trim();
  const startDate = data.startDate.trim();

  let albumId = data.albumId && data.albumId.trim() ? data.albumId.trim() : null;
  if (!albumId && isCameraEventRole(role)) {
    albumId = ensureAlbumForCameraEvent(startDate, title, location);
  }

  db.prepare(`
    INSERT INTO events (id, title, location, start_date, end_date, status_note, url, role, album_id, lat, lng, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    title,
    location,
    startDate,
    data.endDate && data.endDate.trim() ? data.endDate.trim() : null,
    (data.statusNote || '').trim(),
    (data.url || '').trim(),
    role,
    albumId,
    lat,
    lng,
    new Date().toISOString()
  );
  return getEventById(id, true)!;
}

export function updateEvent(
  id: string,
  patch: Partial<{
    title: string;
    location: string;
    startDate: string;
    endDate: string | null;
    statusNote: string;
    url: string;
    role: EventRole;
    albumId: string | null;
    coverUrl: string | null;
    lat: number | null;
    lng: number | null;
  }>
): EventItem | null {
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as unknown as EventRow | undefined;
  if (!existing) return null;

  const updates: string[] = [];
  const params: Array<string | number | null> = [];

  if (patch.title !== undefined) {
    updates.push('title = ?');
    params.push(patch.title.trim() || existing.title);
  }
  if (patch.location !== undefined) {
    updates.push('location = ?');
    params.push(patch.location.trim());
  }
  if (patch.startDate !== undefined && patch.startDate.trim()) {
    updates.push('start_date = ?');
    params.push(patch.startDate.trim());
  }
  if (patch.endDate !== undefined) {
    updates.push('end_date = ?');
    params.push(patch.endDate && patch.endDate.trim() ? patch.endDate.trim() : null);
  }
  if (patch.statusNote !== undefined) {
    updates.push('status_note = ?');
    params.push(patch.statusNote.trim());
  }
  if (patch.url !== undefined) {
    updates.push('url = ?');
    params.push(patch.url.trim());
  }
  const prevRole = sanitizeEventRole(existing.role);
  const nextTitle = patch.title !== undefined ? patch.title.trim() || existing.title : existing.title;
  const nextLocation = patch.location !== undefined ? patch.location.trim() : existing.location;
  const nextStartDate = patch.startDate !== undefined && patch.startDate.trim() ? patch.startDate.trim() : existing.start_date;
  const nextRole = patch.role !== undefined ? sanitizeEventRole(patch.role) : prevRole;
  const becameCamera = !isCameraEventRole(prevRole) && isCameraEventRole(nextRole);

  if (patch.role !== undefined) {
    updates.push('role = ?');
    params.push(nextRole);
  }

  const explicitAlbumId =
    patch.albumId !== undefined && patch.albumId && patch.albumId.trim() ? patch.albumId.trim() : null;
  const clearedExistingAlbum = patch.albumId === null && Boolean(existing.album_id);

  if (explicitAlbumId) {
    updates.push('album_id = ?');
    params.push(explicitAlbumId);
  } else if (clearedExistingAlbum) {
    updates.push('album_id = ?');
    params.push(null);
  } else if (becameCamera && !existing.album_id) {
    const autoAlbumId = ensureAlbumForCameraEvent(nextStartDate, nextTitle, nextLocation);
    updates.push('album_id = ?');
    params.push(autoAlbumId);
  } else if (patch.albumId !== undefined) {
    updates.push('album_id = ?');
    params.push(null);
  }
  if (patch.coverUrl !== undefined) {
    updates.push('cover_url = ?');
    params.push(patch.coverUrl);
  }
  if (patch.lat !== undefined) {
    updates.push('lat = ?');
    params.push(typeof patch.lat === 'number' && Number.isFinite(patch.lat) ? patch.lat : null);
  }
  if (patch.lng !== undefined) {
    updates.push('lng = ?');
    params.push(typeof patch.lng === 'number' && Number.isFinite(patch.lng) ? patch.lng : null);
  }

  if (updates.length > 0) {
    params.push(id);
    db.prepare(`UPDATE events SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }
  return getEventById(id, true);
}

export function deleteEvent(id: string): boolean {
  const res = db.prepare('DELETE FROM events WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

// ---- Photos With Me ("Фото со мной") ----
export interface WithMeRow {
  id: string;
  batch_id: string | null;
  filename: string;
  original_name: string;
  mime_type: string;
  photographer: string;
  photographer_link: string;
  event_id: string | null;
  event_title: string | null;
  caption: string;
  strip_geo: number;
  status: 'pending' | 'approved';
  width: number;
  height: number;
  taken_at: string | null;
  created_at: string;
}

function mapWithMe(row: WithMeRow): PhotoWithMe {
  return {
    id: row.id,
    batchId: row.batch_id,
    photographer: row.photographer,
    photographerLink: row.photographer_link,
    eventId: row.event_id,
    eventTitle: row.event_title,
    caption: row.caption,
    stripGeo: Boolean(row.strip_geo),
    status: row.status,
    width: row.width,
    height: row.height,
    takenAt: row.taken_at,
    createdAt: row.created_at,
    thumbUrl: `/api/media/with-me/thumb/${row.id}`,
    mediumUrl: `/api/media/with-me/medium/${row.id}`,
    originalUrl: `/api/media/with-me/original/${row.id}`,
  };
}

export function listWithMePhotos(opts: {
  isOwner: boolean;
  status?: 'approved' | 'pending';
  eventId?: string;
}): PhotoWithMe[] {
  const targetStatus = opts.status === 'pending' ? (opts.isOwner ? 'pending' : null) : 'approved';
  if (!targetStatus) return [];

  const conditions: string[] = ['w.status = ?'];
  const params: string[] = [targetStatus];

  if (opts.eventId) {
    conditions.push('w.event_id = ?');
    params.push(opts.eventId);
  }

  const rows = db.prepare(`
    SELECT w.*, e.title AS event_title
    FROM photos_with_me w
    LEFT JOIN events e ON e.id = w.event_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY COALESCE(w.taken_at, w.created_at) DESC, w.created_at DESC
  `).all(...params) as unknown as WithMeRow[];

  return rows.map(mapWithMe);
}

export function getWithMeRowForAccess(id: string, isOwner: boolean): WithMeRow | null {
  const row = db.prepare(`
    SELECT w.*, e.title AS event_title
    FROM photos_with_me w
    LEFT JOIN events e ON e.id = w.event_id
    WHERE w.id = ?
  `).get(id) as unknown as WithMeRow | undefined;
  if (!row) return null;
  if (row.status !== 'approved' && !isOwner) return null;
  return row;
}

export function insertWithMePhoto(data: {
  id: string;
  batchId?: string | null;
  filename: string;
  originalName: string;
  mimeType: string;
  photographer: string;
  photographerLink?: string;
  eventId?: string | null;
  caption?: string;
  stripGeo: boolean;
  status: 'pending' | 'approved';
  width: number;
  height: number;
  takenAt?: string | null;
}): PhotoWithMe {
  db.prepare(`
    INSERT INTO photos_with_me (
      id, batch_id, filename, original_name, mime_type,
      photographer, photographer_link, event_id, caption,
      strip_geo, status, width, height, taken_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.id,
    data.batchId || null,
    data.filename,
    data.originalName,
    data.mimeType,
    data.photographer.trim(),
    (data.photographerLink || '').trim(),
    data.eventId || null,
    (data.caption || '').trim(),
    data.stripGeo ? 1 : 0,
    data.status,
    data.width,
    data.height,
    data.takenAt ?? null,
    new Date().toISOString()
  );
  return mapWithMe(getWithMeRowForAccess(data.id, true)!);
}

export function getWithMeBatchRows(batchId: string): WithMeRow[] {
  return db.prepare(`
    SELECT w.*, e.title AS event_title
    FROM photos_with_me w
    LEFT JOIN events e ON e.id = w.event_id
    WHERE w.batch_id = ?
    ORDER BY w.created_at ASC
  `).all(batchId) as unknown as WithMeRow[];
}

export function approveWithMePhoto(id: string): PhotoWithMe | null {
  const res = db.prepare("UPDATE photos_with_me SET status = 'approved' WHERE id = ?").run(id);
  if (Number(res.changes) === 0) return null;
  const row = getWithMeRowForAccess(id, true);
  return row ? mapWithMe(row) : null;
}

export function approveWithMeBatch(batchId: string): number {
  const res = db.prepare("UPDATE photos_with_me SET status = 'approved' WHERE batch_id = ? AND status = 'pending'").run(batchId);
  return Number(res.changes);
}

export function deleteWithMePhotoRow(id: string): WithMeRow | null {
  const existing = getWithMeRowForAccess(id, true);
  if (!existing) return null;
  db.prepare('DELETE FROM photos_with_me WHERE id = ?').run(id);
  return existing;
}

export function rejectWithMeBatchRows(batchId: string): WithMeRow[] {
  const rows = db.prepare("SELECT * FROM photos_with_me WHERE batch_id = ? AND status = 'pending'").all(batchId) as unknown as WithMeRow[];
  if (rows.length > 0) {
    db.prepare("DELETE FROM photos_with_me WHERE batch_id = ? AND status = 'pending'").run(batchId);
  }
  return rows;
}

export function listPendingWithMeRows(batchId?: string): WithMeRow[] {
  if (batchId) {
    return db.prepare(`
      SELECT w.*, e.title AS event_title
      FROM photos_with_me w
      LEFT JOIN events e ON e.id = w.event_id
      WHERE w.status = 'pending' AND w.batch_id = ?
      ORDER BY w.created_at ASC
    `).all(batchId) as unknown as WithMeRow[];
  }
  return db.prepare(`
    SELECT w.*, e.title AS event_title
    FROM photos_with_me w
    LEFT JOIN events e ON e.id = w.event_id
    WHERE w.status = 'pending'
    ORDER BY w.created_at ASC
  `).all() as unknown as WithMeRow[];
}

export function approveAllPendingWithMe(): number {
  const res = db.prepare("UPDATE photos_with_me SET status = 'approved' WHERE status = 'pending'").run();
  return Number(res.changes);
}

export function rejectAllPendingWithMeRows(): WithMeRow[] {
  const rows = db.prepare("SELECT * FROM photos_with_me WHERE status = 'pending'").all() as unknown as WithMeRow[];
  if (rows.length > 0) {
    db.prepare("DELETE FROM photos_with_me WHERE status = 'pending'").run();
  }
  return rows;
}

export interface WithMeMetadataPatch {
  photographer?: string;
  photographerLink?: string;
  eventId?: string | null;
  caption?: string;
  appendCaption?: string;
  takenAt?: string | null;
}

export function updateWithMePhoto(id: string, patch: WithMeMetadataPatch): PhotoWithMe | null {
  const existing = getWithMeRowForAccess(id, true);
  if (!existing) return null;

  const updates: string[] = [];
  const params: Array<string | null> = [];

  if (patch.photographer !== undefined) {
    updates.push('photographer = ?');
    params.push(patch.photographer.trim());
  }
  if (patch.photographerLink !== undefined) {
    updates.push('photographer_link = ?');
    params.push(patch.photographerLink.trim());
  }
  if (patch.eventId !== undefined) {
    updates.push('event_id = ?');
    params.push(patch.eventId && patch.eventId.trim() ? patch.eventId.trim() : null);
  }
  if (patch.caption !== undefined) {
    updates.push('caption = ?');
    params.push(patch.caption.trim());
  } else if (patch.appendCaption !== undefined && patch.appendCaption.trim()) {
    const cur = (existing.caption || '').trim();
    const extra = patch.appendCaption.trim();
    updates.push('caption = ?');
    params.push(cur ? `${cur}\n${extra}` : extra);
  }
  if (patch.takenAt !== undefined) {
    updates.push('taken_at = ?');
    params.push(patch.takenAt && patch.takenAt.trim() ? patch.takenAt.trim() : null);
  }

  if (updates.length > 0) {
    params.push(id);
    db.prepare(`UPDATE photos_with_me SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }
  const updated = getWithMeRowForAccess(id, true);
  return updated ? mapWithMe(updated) : null;
}

export function updateWithMePendingBatch(batchId: string, patch: WithMeMetadataPatch): number {
  const rows = listPendingWithMeRows(batchId);
  if (rows.length === 0) return 0;

  let changed = 0;
  for (const row of rows) {
    if (updateWithMePhoto(row.id, patch)) {
      changed += 1;
    }
  }
  return changed;
}

export function listRecentWithMePhotographers(
  limit = 6
): Array<{ photographer: string; photographerLink: string }> {
  const rows = db.prepare(`
    SELECT photographer, photographer_link, MAX(created_at) AS last_at
    FROM photos_with_me
    WHERE TRIM(photographer) != ''
    GROUP BY LOWER(TRIM(photographer))
    ORDER BY last_at DESC
    LIMIT ?
  `).all(limit) as unknown as Array<{ photographer: string; photographer_link: string }>;

  return rows.map((r) => ({
    photographer: r.photographer.trim(),
    photographerLink: (r.photographer_link || '').trim(),
  }));
}

// =========================================================================
// AI Search: Embeddings + Detected Fursuits/People Clusters
// =========================================================================

export const AI_MODEL_VERSION = 'v7-gdino-mega-sscd-so400m';
export const DEFAULT_SUBJECT_THRESHOLD = 0.45;

const HEAD_REID_DIM = 1280; // 768d MegaDescriptor-T-224 + 512d SSCD-disc-mixup

export interface ProjectedHead {
  vec: Float32Array;
  mega: Float32Array;
  sscd: Float32Array;
}

// MegaDescriptor (ArcFace) + SSCD already live on an isotropic Re-ID hypersphere (no dataset mean-centering needed)
export function projectHeadEmbedding(raw: Float32Array): ProjectedHead {
  const vec = normalizeVector(raw);
  if (vec.length === HEAD_REID_DIM) {
    return {
      vec,
      mega: normalizeVector(vec.subarray(0, 768)),
      sscd: normalizeVector(vec.subarray(768, 1280)),
    };
  }
  return { vec, mega: vec, sscd: vec };
}

export function float32ToBlob(vec: Float32Array): Uint8Array {
  return new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function blobToFloat32(blob: unknown): Float32Array | null {
  if (!blob) return null;
  if (blob instanceof Uint8Array) {
    if (blob.byteLength === 0 || blob.byteLength % 4 !== 0) return null;
    const copy = new Uint8Array(blob.byteLength);
    copy.set(blob);
    return new Float32Array(copy.buffer);
  }
  return null;
}

export function normalizeVector(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i += 1) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum);
  if (!Number.isFinite(norm) || norm <= 1e-12) return vec;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) out[i] = vec[i] / norm;
  return out;
}

export function dotProduct(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) sum += a[i] * b[i];
  return sum;
}

export function getUnindexedPhotos(limit = 500): Array<{ id: string; filename: string }> {
  return db
    .prepare(`
      SELECT p.id, p.filename
      FROM photos p
      LEFT JOIN photo_embeddings e ON e.photo_id = p.id AND e.model_version = ?
      WHERE e.photo_id IS NULL AND p.deleted_at IS NULL
      ORDER BY p.created_at DESC
      LIMIT ?
    `)
    .all(AI_MODEL_VERSION, limit) as unknown as Array<{ id: string; filename: string }>;
}

export function getAiIndexCounts(): {
  totalPhotos: number;
  indexedPhotos: number;
  clustersCount: number;
  detectionsCount: number;
} {
  const totalRow = db.prepare('SELECT COUNT(*) AS cnt FROM photos WHERE deleted_at IS NULL').get() as { cnt: number };
  const idxRow = db
    .prepare(`
      SELECT COUNT(*) AS cnt
      FROM photo_embeddings e
      INNER JOIN photos p ON p.id = e.photo_id
      WHERE e.model_version = ? AND p.deleted_at IS NULL
    `)
    .get(AI_MODEL_VERSION) as { cnt: number };
  const clRow = db.prepare('SELECT COUNT(*) AS cnt FROM subject_clusters WHERE is_hidden = 0').get() as { cnt: number };
  const detRow = db.prepare('SELECT COUNT(*) AS cnt FROM subject_detections').get() as { cnt: number };
  return {
    totalPhotos: totalRow.cnt || 0,
    indexedPhotos: idxRow.cnt || 0,
    clustersCount: clRow.cnt || 0,
    detectionsCount: detRow.cnt || 0,
  };
}

export function savePhotoEmbedding(photoId: string, semanticVec: Float32Array, visualVec: Float32Array): void {
  const sNorm = normalizeVector(semanticVec);
  const vNorm = normalizeVector(visualVec);
  db.prepare(`
    INSERT INTO photo_embeddings (photo_id, model_version, semantic_vec, visual_vec, indexed_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(photo_id) DO UPDATE SET
      model_version = excluded.model_version,
      semantic_vec = excluded.semantic_vec,
      visual_vec = excluded.visual_vec,
      indexed_at = excluded.indexed_at
  `).run(photoId, AI_MODEL_VERSION, float32ToBlob(sNorm), float32ToBlob(vNorm), new Date().toISOString());
}

export function clearPhotoDetections(photoId: string): string[] {
  const rows = db
    .prepare('SELECT crop_filename FROM subject_detections WHERE photo_id = ?')
    .all(photoId) as unknown as Array<{ crop_filename: string }>;
  db.prepare('DELETE FROM subject_detections WHERE photo_id = ?').run(photoId);
  cleanupEmptyClusters();
  return rows.map((r) => r.crop_filename);
}

export function getPhotoCropFilenames(photoId: string): string[] {
  const rows = db
    .prepare('SELECT crop_filename FROM subject_detections WHERE photo_id = ?')
    .all(photoId) as unknown as Array<{ crop_filename: string }>;
  return rows.map((r) => r.crop_filename);
}

export function cleanupEmptyClusters(): void {
  db.prepare(`
    DELETE FROM subject_clusters
    WHERE id NOT IN (
      SELECT DISTINCT cluster_id FROM subject_detections WHERE cluster_id IS NOT NULL
    )
    AND id NOT IN (
      SELECT DISTINCT cluster_id FROM subject_reindex_anchors
    )
  `).run();
}

function calcBoxIoU(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const areaA = Math.max(0, a.w) * Math.max(0, a.h);
  const areaB = Math.max(0, b.w) * Math.max(0, b.h);
  const union = areaA + areaB - inter;
  return union > 1e-9 ? inter / union : 0;
}

export function recomputeClusterCentroid(clusterId: string): void {
  const rows = db
    .prepare(`
      SELECT id, embedding, box_w, box_h, score
      FROM subject_detections
      WHERE cluster_id = ?
    `)
    .all(clusterId) as unknown as Array<{
    id: string;
    embedding: Uint8Array;
    box_w: number;
    box_h: number;
    score: number;
  }>;

  if (rows.length === 0) {
    db.prepare('DELETE FROM subject_clusters WHERE id = ?').run(clusterId);
    return;
  }

  let acc: Float32Array | null = null;
  let bestCoverId = rows[0].id;
  let bestCoverRank = -1;

  for (const r of rows) {
    const vec = blobToFloat32(r.embedding);
    if (vec) {
      if (!acc) acc = new Float32Array(vec.length);
      for (let i = 0; i < Math.min(acc.length, vec.length); i += 1) {
        acc[i] += vec[i];
      }
    }
    const rank = r.score * Math.sqrt(Math.max(0.001, r.box_w * r.box_h));
    if (rank > bestCoverRank) {
      bestCoverRank = rank;
      bestCoverId = r.id;
    }
  }

  const centroid = acc ? normalizeVector(acc) : null;
  const cur = db
    .prepare('SELECT cover_detection_id, cover_locked FROM subject_clusters WHERE id = ?')
    .get(clusterId) as { cover_detection_id: string | null; cover_locked: number } | undefined;

  const hasExistingCover =
    Boolean(cur?.cover_detection_id) &&
    rows.some((r) => r.id === cur!.cover_detection_id);

  const finalCoverId = hasExistingCover ? cur!.cover_detection_id! : bestCoverId;
  const finalLocked = hasExistingCover && Boolean(cur?.cover_locked) ? 1 : 0;

  db.prepare(`
    UPDATE subject_clusters
    SET centroid_vec = ?, cover_detection_id = ?, cover_locked = ?
    WHERE id = ?
  `).run(centroid ? float32ToBlob(centroid) : null, finalCoverId, finalLocked, clusterId);
}

function findBestMatchingClusterForEmbedding(
  storedEmb: Float32Array,
  excludeClusterIds: Set<string>,
  threshold = DEFAULT_SUBJECT_THRESHOLD
): { clusterId: string; clusterName: string; score: number } | null {
  const minMemberThreshold = Math.max(0.25, threshold - 0.15);
  const isDualHead = storedEmb.length === HEAD_REID_DIM;
  const queryMega = isDualHead ? normalizeVector(storedEmb.subarray(0, 768)) : storedEmb;
  const querySscd = isDualHead ? normalizeVector(storedEmb.subarray(768, 1280)) : storedEmb;

  const clusters = db
    .prepare('SELECT id, name FROM subject_clusters')
    .all() as unknown as Array<{ id: string; name: string }>;

  let bestClusterId: string | null = null;
  let bestClusterName = '';
  let bestScore = threshold;

  for (const cl of clusters) {
    if (excludeClusterIds.has(cl.id)) continue;
    const memberRows = db
      .prepare('SELECT embedding FROM subject_detections WHERE cluster_id = ?')
      .all(cl.id) as unknown as Array<{ embedding: Uint8Array }>;
    if (memberRows.length === 0) continue;

    let sumSim = 0;
    let sumMega = 0;
    let sumSscd = 0;
    let validCount = 0;
    let minSim = 1;
    let minSscd = 1;
    let maxSim = -1;
    const centAcc = new Float32Array(storedEmb.length);

    for (const mr of memberRows) {
      const mVec = blobToFloat32(mr.embedding);
      if (!mVec || mVec.length !== storedEmb.length) continue;
      const nv = normalizeVector(mVec);
      const s = dotProduct(storedEmb, nv);
      sumSim += s;
      validCount += 1;
      if (s < minSim) minSim = s;
      if (s > maxSim) maxSim = s;
      for (let i = 0; i < storedEmb.length; i += 1) centAcc[i] += nv[i];

      if (isDualHead) {
        const mMega = normalizeVector(nv.subarray(0, 768));
        const mSscd = normalizeVector(nv.subarray(768, 1280));
        const ms = dotProduct(queryMega, mMega);
        const ss = dotProduct(querySscd, mSscd);
        sumMega += ms;
        sumSscd += ss;
        if (ss < minSscd) minSscd = ss;
      }
    }
    if (validCount === 0) continue;

    const avgSim = sumSim / validCount;
    const avgMega = isDualHead ? sumMega / validCount : avgSim;
    const avgSscd = isDualHead ? sumSscd / validCount : avgSim;
    const centVec = normalizeVector(centAcc);
    const centSim = dotProduct(storedEmb, centVec);
    const centMega = isDualHead ? dotProduct(queryMega, normalizeVector(centVec.subarray(0, 768))) : centSim;
    const centSscd = isDualHead ? dotProduct(querySscd, normalizeVector(centVec.subarray(768, 1280))) : centSim;

    // 1. Direct match against all members (dual Mega + SSCD agreement for Re-ID embeddings)
    const directOk =
      avgSim >= threshold &&
      minSim >= minMemberThreshold &&
      (!isDualHead || (avgMega >= 0.48 && avgSscd >= 0.34 && minSscd >= 0.22));

    // 2. Centroid match for larger existing groups (>= 3 crops) so one unusual angle never blocks a clear new crop
    const centroidOk =
      validCount >= 3 &&
      centSim >= Math.min(0.8, threshold + 0.11) &&
      avgSim >= Math.max(0.42, threshold - 0.04) &&
      maxSim >= Math.max(0.55, threshold + 0.06) &&
      (!isDualHead || (centMega >= 0.54 && centSscd >= 0.38));

    if (!directOk && !centroidOk) continue;

    const rankScore = directOk ? avgSim : centSim * 0.92;
    if (rankScore >= bestScore) {
      bestScore = rankScore;
      bestClusterId = cl.id;
      bestClusterName = cl.name || '';
    }
  }

  return bestClusterId ? { clusterId: bestClusterId, clusterName: bestClusterName, score: bestScore } : null;
}

export function insertSubjectDetectionAndAssign(data: {
  id: string;
  photoId: string;
  cropFilename: string;
  box: { x: number; y: number; w: number; h: number };
  score: number;
  embedding: Float32Array;
  matchThreshold?: number;
}): { clusterId: string } {
  const storedEmb = normalizeVector(data.embedding);
  const threshold = data.matchThreshold ?? DEFAULT_SUBJECT_THRESHOLD;

  // Match against existing clusters (excluding any cluster already present on this exact same photo)
  const usedOnPhoto = new Set(
    (
      db
        .prepare('SELECT cluster_id FROM subject_detections WHERE photo_id = ? AND cluster_id IS NOT NULL')
        .all(data.photoId) as unknown as Array<{ cluster_id: string }>
    ).map((r) => r.cluster_id)
  );

  // 1. First try exact geometric anchor matching for preserved curated characters (immune to model / vector shifts!)
  let bestClusterId: string | null = null;
  let matchedAnchorIsCover = false;
  const photoAnchors = db
    .prepare(`
      SELECT id, cluster_id, box_x, box_y, box_w, box_h, is_cover
      FROM subject_reindex_anchors
      WHERE photo_id = ?
    `)
    .all(data.photoId) as unknown as Array<{
    id: string;
    cluster_id: string;
    box_x: number;
    box_y: number;
    box_w: number;
    box_h: number;
    is_cover: number;
  }>;

  if (photoAnchors.length > 0) {
    let bestAnchor: (typeof photoAnchors)[number] | null = null;
    let bestIou = 0.38;
    for (const anc of photoAnchors) {
      if (usedOnPhoto.has(anc.cluster_id)) continue;
      const iou = calcBoxIoU(data.box, {
        x: anc.box_x,
        y: anc.box_y,
        w: anc.box_w,
        h: anc.box_h,
      });
      if (iou >= bestIou) {
        bestIou = iou;
        bestAnchor = anc;
      }
    }
    if (bestAnchor) {
      const exists = db
        .prepare('SELECT id FROM subject_clusters WHERE id = ?')
        .get(bestAnchor.cluster_id) as { id: string } | undefined;
      if (exists) {
        bestClusterId = bestAnchor.cluster_id;
        matchedAnchorIsCover = Boolean(bestAnchor.is_cover);
        // Mark anchor consumed while preserving crop_filename until finalizeReindexAnchors() cleans up backup files
        db.prepare("UPDATE subject_reindex_anchors SET photo_id = '__matched__' WHERE id = ?").run(bestAnchor.id);
      }
    }
  }

  // 2. Otherwise match by Re-ID embedding against existing clusters
  if (!bestClusterId) {
    const match = findBestMatchingClusterForEmbedding(storedEmb, usedOnPhoto, threshold);
    bestClusterId = match?.clusterId ?? null;
  }

  const now = new Date().toISOString();
  if (!bestClusterId) {
    bestClusterId = `sub_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    db.prepare(`
      INSERT INTO subject_clusters (id, name, is_hidden, cover_detection_id, centroid_vec, created_at)
      VALUES (?, '', 0, ?, ?, ?)
    `).run(bestClusterId, data.id, float32ToBlob(storedEmb), now);
  }

  db.prepare(`
    INSERT INTO subject_detections (
      id, photo_id, cluster_id, crop_filename, box_x, box_y, box_w, box_h, score, embedding, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.id,
    data.photoId,
    bestClusterId,
    data.cropFilename,
    data.box.x,
    data.box.y,
    data.box.w,
    data.box.h,
    data.score,
    float32ToBlob(storedEmb),
    now
  );

  if (matchedAnchorIsCover) {
    db.prepare('UPDATE subject_clusters SET cover_detection_id = ?, cover_locked = 1 WHERE id = ?').run(
      data.id,
      bestClusterId
    );
  }

  recomputeClusterCentroid(bestClusterId);
  return { clusterId: bestClusterId };
}

export function reclusterUnnamedSubjects(threshold = DEFAULT_SUBJECT_THRESHOLD): { clusters: number } {
  const stage1Threshold = Math.max(threshold, 0.49);
  const stage1MinMember = Math.max(0.35, stage1Threshold - 0.12); // ~0.37
  const stage2CentThreshold = Math.min(0.8, stage1Threshold + 0.12); // ~0.61
  const stage2AvgFloor = Math.max(0.42, stage1Threshold - 0.03); // ~0.46
  const stage2MinMember = Math.max(0.32, stage1Threshold - 0.15); // ~0.34

  // Never break apart already-created groups:
  // Keep every existing multi-crop group (>= 2 detections) AND every owner-curated group
  // (named, linked, hidden, custom-cover-locked, sorted into animal/other, or with pending guest suggestions) as fixed anchors
  const fixedClusters = db
    .prepare(`
      SELECT c.id FROM subject_clusters c
      WHERE c.name != ''
         OR c.link != ''
         OR c.is_hidden = 1
         OR c.cover_locked = 1
         OR c.category != 'person'
         OR c.id IN (SELECT DISTINCT cluster_id FROM subject_suggestions WHERE status = 'pending')
         OR c.id IN (SELECT DISTINCT cluster_id FROM subject_reports WHERE status = 'pending')
         OR (SELECT COUNT(*) FROM subject_detections d WHERE d.cluster_id = c.id) >= 2
    `)
    .all() as unknown as Array<{ id: string }>;
  const fixedIds = new Set(fixedClusters.map((c) => c.id));

  // Only untouched single-crop clusters (<= 1 detection) can be absorbed into existing groups or combined with each other
  const singletonClusters = db
    .prepare(`
      SELECT c.id FROM subject_clusters c
      WHERE c.name = ''
        AND c.link = ''
        AND c.is_hidden = 0
        AND c.cover_locked = 0
        AND c.category = 'person'
        AND c.id NOT IN (SELECT DISTINCT cluster_id FROM subject_suggestions WHERE status = 'pending')
        AND c.id NOT IN (SELECT DISTINCT cluster_id FROM subject_reports WHERE status = 'pending')
        AND (SELECT COUNT(*) FROM subject_detections d WHERE d.cluster_id = c.id) <= 1
    `)
    .all() as unknown as Array<{ id: string }>;
  for (const cl of singletonClusters) {
    db.prepare('UPDATE subject_detections SET cluster_id = NULL WHERE cluster_id = ?').run(cl.id);
    db.prepare('DELETE FROM subject_clusters WHERE id = ?').run(cl.id);
  }

  const unassignedRows = db
    .prepare(`
      SELECT id, photo_id, embedding, box_w, box_h, score
      FROM subject_detections
      WHERE cluster_id IS NULL
      ORDER BY (score * box_w * box_h) DESC
    `)
    .all() as unknown as Array<{
    id: string;
    photo_id: string;
    embedding: Uint8Array;
    box_w: number;
    box_h: number;
    score: number;
  }>;

  type ClusterGroup = {
    fixedId: string | null;
    detIds: string[];
    photoIds: Set<string>;
    vecs: Float32Array[];
    megaVecs: Float32Array[];
    sscdVecs: Float32Array[];
    rawFirstEmb: Uint8Array | null;
  };

  const splitMod = (v: Float32Array): { mega: Float32Array; sscd: Float32Array } => {
    if (v.length === HEAD_REID_DIM) {
      return {
        mega: normalizeVector(v.subarray(0, 768)),
        sscd: normalizeVector(v.subarray(768, 1280)),
      };
    }
    return { mega: v, sscd: v };
  };

  const centroidOf = (arr: Float32Array[]): Float32Array => {
    const dim = arr[0].length;
    const acc = new Float32Array(dim);
    for (const v of arr) {
      if (v.length !== dim) continue;
      for (let i = 0; i < dim; i += 1) acc[i] += v[i];
    }
    return normalizeVector(acc);
  };

  const groups: ClusterGroup[] = [];
  for (const fc of fixedClusters) {
    const pRows = db
      .prepare('SELECT id, photo_id, embedding FROM subject_detections WHERE cluster_id = ?')
      .all(fc.id) as unknown as Array<{ id: string; photo_id: string; embedding: Uint8Array }>;
    const vecs: Float32Array[] = [];
    const megaVecs: Float32Array[] = [];
    const sscdVecs: Float32Array[] = [];
    for (const r of pRows) {
      const raw = blobToFloat32(r.embedding);
      if (raw && raw.length === HEAD_REID_DIM) {
        const nv = normalizeVector(raw);
        const sp = splitMod(nv);
        vecs.push(nv);
        megaVecs.push(sp.mega);
        sscdVecs.push(sp.sscd);
      }
    }
    if (vecs.length === 0) continue;
    groups.push({
      fixedId: fc.id,
      detIds: pRows.map((p) => p.id),
      photoIds: new Set(pRows.map((p) => p.photo_id)),
      vecs,
      megaVecs,
      sscdVecs,
      rawFirstEmb: pRows[0]?.embedding || null,
    });
  }

  const unassignedItems: Array<{
    id: string;
    photoId: string;
    rawBlob: Uint8Array;
    vec: Float32Array;
    mega: Float32Array;
    sscd: Float32Array;
  }> = [];
  for (const det of unassignedRows) {
    const raw = blobToFloat32(det.embedding);
    if (!raw) continue;
    const nv = normalizeVector(raw);
    const sp = splitMod(nv);
    unassignedItems.push({
      id: det.id,
      photoId: det.photo_id,
      rawBlob: det.embedding,
      vec: nv,
      mega: sp.mega,
      sscd: sp.sscd,
    });
  }

  const sharesPhoto = (a: Set<string>, b: Set<string>): boolean => {
    for (const pid of a) if (b.has(pid)) return true;
    return false;
  };

  const mergeGroupsAt = (keepIdx: number, dropIdx: number) => {
    groups[keepIdx].detIds.push(...groups[dropIdx].detIds);
    for (const pid of groups[dropIdx].photoIds) groups[keepIdx].photoIds.add(pid);
    groups[keepIdx].vecs.push(...groups[dropIdx].vecs);
    groups[keepIdx].megaVecs.push(...groups[dropIdx].megaVecs);
    groups[keepIdx].sscdVecs.push(...groups[dropIdx].sscdVecs);
    groups.splice(dropIdx, 1);
  };

  if (unassignedItems.length <= 1500) {
    for (const it of unassignedItems) {
      groups.push({
        fixedId: null,
        detIds: [it.id],
        photoIds: new Set([it.photoId]),
        vecs: [it.vec],
        megaVecs: [it.mega],
        sscdVecs: [it.sscd],
        rawFirstEmb: it.rawBlob,
      });
    }

    // STAGE 1: Ultra-pure MegaDescriptor + SSCD cores (strict dual-signal agreement blocks cross-character merges)
    while (true) {
      let bestI = -1;
      let bestJ = -1;
      let bestAvg = stage1Threshold;

      for (let i = 0; i < groups.length; i += 1) {
        for (let j = i + 1; j < groups.length; j += 1) {
          if (groups[i].fixedId && groups[j].fixedId) continue;
          if (sharesPhoto(groups[i].photoIds, groups[j].photoIds)) continue;

          let sum = 0;
          let sscdSum = 0;
          let megaSum = 0;
          let count = 0;
          let minS = 1;
          let minSscd = 1;
          for (let ai = 0; ai < groups[i].vecs.length; ai += 1) {
            const va = groups[i].vecs[ai];
            const sa = groups[i].sscdVecs[ai];
            const ma = groups[i].megaVecs[ai];
            for (let bi = 0; bi < groups[j].vecs.length; bi += 1) {
              const vb = groups[j].vecs[bi];
              if (va.length !== vb.length) continue;
              const s = dotProduct(va, vb);
              const ss = dotProduct(sa, groups[j].sscdVecs[bi]);
              const mm = dotProduct(ma, groups[j].megaVecs[bi]);
              sum += s;
              sscdSum += ss;
              megaSum += mm;
              count += 1;
              if (s < minS) minS = s;
              if (ss < minSscd) minSscd = ss;
            }
          }
          if (count === 0) continue;
          const avg = sum / count;
          const avgSscd = sscdSum / count;
          const avgMega = megaSum / count;
          if (avg >= bestAvg && minS >= stage1MinMember && avgSscd >= 0.34 && avgMega >= 0.48 && minSscd >= 0.22) {
            bestAvg = avg;
            bestI = i;
            bestJ = j;
          }
        }
      }

      if (bestI === -1 || bestJ === -1) break;
      const keepIdx = groups[bestJ].fixedId && !groups[bestI].fixedId ? bestJ : bestI;
      const dropIdx = keepIdx === bestI ? bestJ : bestI;
      mergeGroupsAt(keepIdx, dropIdx);
    }

    // STAGE 2: Strict centroid bridge between split sub-clusters of the same character (requires strong Mega + SSCD agreement)
    while (true) {
      const vecCents = groups.map((g) => centroidOf(g.vecs));
      const megaCents = groups.map((g) => centroidOf(g.megaVecs));
      const sscdCents = groups.map((g) => centroidOf(g.sscdVecs));

      let bestI = -1;
      let bestJ = -1;
      let bestScore = stage2CentThreshold;

      for (let i = 0; i < groups.length; i += 1) {
        for (let j = i + 1; j < groups.length; j += 1) {
          if (groups[i].fixedId && groups[j].fixedId) continue;
          if (sharesPhoto(groups[i].photoIds, groups[j].photoIds)) continue;
          if (vecCents[i].length !== vecCents[j].length) continue;

          const cSim = dotProduct(vecCents[i], vecCents[j]);
          if (cSim < bestScore) continue;
          if (dotProduct(sscdCents[i], sscdCents[j]) < 0.46) continue;
          if (dotProduct(megaCents[i], megaCents[j]) < 0.56) continue;

          let sum = 0;
          let count = 0;
          let minS = 1;
          let maxS = -1;
          for (const va of groups[i].vecs) {
            for (const vb of groups[j].vecs) {
              if (va.length !== vb.length) continue;
              const s = dotProduct(va, vb);
              sum += s;
              count += 1;
              if (s < minS) minS = s;
              if (s > maxS) maxS = s;
            }
          }
          if (count === 0) continue;
          if (sum / count >= stage2AvgFloor && minS >= stage2MinMember && maxS >= 0.52) {
            bestScore = cSim;
            bestI = i;
            bestJ = j;
          }
        }
      }

      if (bestI === -1 || bestJ === -1) break;
      const keepIdx = groups[bestJ].fixedId && !groups[bestI].fixedId ? bestJ : bestI;
      const dropIdx = keepIdx === bestI ? bestJ : bestI;
      mergeGroupsAt(keepIdx, dropIdx);
    }

    // STAGE 3: Multi-pose (Top-K + Centroid) dual-signal margin-gated rescue of stranded singletons & pairs into undisputed home clusters
    for (let iter = 0; iter < 4; iter += 1) {
      const vecCents = groups.map((g) => centroidOf(g.vecs));
      const megaCents = groups.map((g) => centroidOf(g.megaVecs));
      const sscdCents = groups.map((g) => centroidOf(g.sscdVecs));
      const homeIdxs = groups
        .map((g, idx) => ({ g, idx }))
        .filter((x) => x.g.vecs.length >= 3)
        .map((x) => x.idx);

      const rescues: Array<{ src: number; dst: number; score: number }> = [];
      for (let i = 0; i < groups.length; i += 1) {
        if (groups[i].fixedId || groups[i].vecs.length > 2) continue;

        const scored: Array<{
          hIdx: number;
          rankScore: number;
          cSim: number;
          mSim: number;
          sSim: number;
          top3: number;
          top3M: number;
          top3S: number;
          maxC: number;
          p10S: number;
          homeSize: number;
        }> = [];

        for (const hIdx of homeIdxs) {
          if (hIdx === i || sharesPhoto(groups[i].photoIds, groups[hIdx].photoIds)) continue;
          if (vecCents[i].length !== vecCents[hIdx].length) continue;

          const cSim = dotProduct(vecCents[i], vecCents[hIdx]);
          const mSim = dotProduct(megaCents[i], megaCents[hIdx]);
          const sSim = dotProduct(sscdCents[i], sscdCents[hIdx]);

          const pairAll: Array<{ c: number; m: number; s: number }> = [];
          for (let ai = 0; ai < groups[i].vecs.length; ai += 1) {
            const va = groups[i].vecs[ai];
            const ma = groups[i].megaVecs[ai];
            const sa = groups[i].sscdVecs[ai];
            for (let bi = 0; bi < groups[hIdx].vecs.length; bi += 1) {
              const vb = groups[hIdx].vecs[bi];
              if (va.length !== vb.length) continue;
              pairAll.push({
                c: dotProduct(va, vb),
                m: dotProduct(ma, groups[hIdx].megaVecs[bi]),
                s: dotProduct(sa, groups[hIdx].sscdVecs[bi]),
              });
            }
          }
          if (pairAll.length === 0) continue;
          pairAll.sort((a, b) => b.c - a.c);
          const kTop = Math.min(3, pairAll.length);
          let top3Sum = 0;
          let top3MSum = 0;
          let top3SSum = 0;
          for (let t = 0; t < kTop; t += 1) {
            top3Sum += pairAll[t].c;
            top3MSum += pairAll[t].m;
            top3SSum += pairAll[t].s;
          }
          const top3 = top3Sum / kTop;
          const p10Idx = Math.min(pairAll.length - 1, Math.floor(pairAll.length * 0.9));
          scored.push({
            hIdx,
            rankScore: top3 * 0.55 + cSim * 0.45,
            cSim,
            mSim,
            sSim,
            top3,
            top3M: top3MSum / kTop,
            top3S: top3SSum / kTop,
            maxC: pairAll[0].c,
            p10S: pairAll[p10Idx].c,
            homeSize: groups[hIdx].vecs.length,
          });
        }

        scored.sort((a, b) => b.rankScore - a.rankScore);
        if (scored.length === 0) continue;
        const t1 = scored[0];
        const rMargin = t1.rankScore - (scored[1]?.rankScore ?? 0);
        const cMargin = t1.cSim - (scored[1]?.cSim ?? 0);

        const minC = t1.homeSize >= 5 ? 0.44 : 0.49;
        const minS = t1.homeSize >= 5 ? 0.36 : 0.42;
        const pathA =
          t1.cSim >= minC &&
          t1.mSim >= 0.47 &&
          t1.sSim >= minS &&
          t1.top3 >= 0.4 &&
          t1.maxC >= 0.43 &&
          t1.p10S >= 0.19 &&
          (rMargin >= 0.045 || (t1.cSim >= 0.52 && t1.sSim >= 0.42));

        // Multi-pose profile match (side-angle crop matches 3 existing side-angle crops in a large cluster with decisive margin)
        const pathB =
          t1.homeSize >= 6 &&
          t1.top3 >= 0.44 &&
          t1.maxC >= 0.48 &&
          t1.top3M >= 0.55 &&
          t1.sSim >= 0.34 &&
          t1.cSim >= 0.4 &&
          t1.p10S >= 0.19 &&
          rMargin >= 0.075 &&
          cMargin >= 0.045;

        // Very strong MegaDescriptor side-profile match with decisive margin
        const pathC =
          t1.homeSize >= 5 &&
          t1.mSim >= 0.6 &&
          t1.cSim >= 0.48 &&
          t1.sSim >= 0.27 &&
          t1.top3 >= 0.42 &&
          t1.maxC >= 0.45 &&
          t1.p10S >= 0.25 &&
          rMargin >= 0.07;

        if (pathA || pathB || pathC) {
          rescues.push({ src: i, dst: t1.hIdx, score: t1.rankScore });
        }
      }

      if (rescues.length === 0) break;
      rescues.sort((a, b) => b.score - a.score);
      const dropped = new Set<number>();
      let moved = 0;
      for (const r of rescues) {
        if (dropped.has(r.src) || dropped.has(r.dst)) continue;
        if (sharesPhoto(groups[r.src].photoIds, groups[r.dst].photoIds)) continue;
        groups[r.dst].detIds.push(...groups[r.src].detIds);
        for (const pid of groups[r.src].photoIds) groups[r.dst].photoIds.add(pid);
        groups[r.dst].vecs.push(...groups[r.src].vecs);
        groups[r.dst].megaVecs.push(...groups[r.src].megaVecs);
        groups[r.dst].sscdVecs.push(...groups[r.src].sscdVecs);
        dropped.add(r.src);
        moved += 1;
      }
      if (moved === 0) break;
      for (let i = groups.length - 1; i >= 0; i -= 1) {
        if (dropped.has(i)) groups.splice(i, 1);
      }
    }
  } else {
    // Scalable O(N * C) centroid assignment for very large libraries (> 1500 detections)
    const centroids = groups.map((g) => centroidOf(g.vecs));
    for (const it of unassignedItems) {
      let bestIdx = -1;
      let bestSim = stage1Threshold;
      for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
        const g = groups[gIdx];
        if (g.photoIds.has(it.photoId)) continue;
        if (centroids[gIdx].length !== it.vec.length) continue;
        const sim = dotProduct(it.vec, centroids[gIdx]);
        if (sim < bestSim) continue;
        let ok = true;
        for (const m of g.vecs) {
          if (dotProduct(it.vec, m) < stage1MinMember) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        bestSim = sim;
        bestIdx = gIdx;
      }

      if (bestIdx >= 0) {
        const g = groups[bestIdx];
        g.detIds.push(it.id);
        g.photoIds.add(it.photoId);
        g.vecs.push(it.vec);
        g.megaVecs.push(it.mega);
        g.sscdVecs.push(it.sscd);
        centroids[bestIdx] = centroidOf(g.vecs);
      } else {
        groups.push({
          fixedId: null,
          detIds: [it.id],
          photoIds: new Set([it.photoId]),
          vecs: [it.vec],
          megaVecs: [it.mega],
          sscdVecs: [it.sscd],
          rawFirstEmb: it.rawBlob,
        });
        centroids.push(it.vec);
      }
    }
  }

  const now = new Date().toISOString();
  const touched = new Set<string>(fixedIds);
  const updateStmt = db.prepare('UPDATE subject_detections SET cluster_id = ? WHERE id = ?');
  const insertStmt = db.prepare(`
    INSERT INTO subject_clusters (id, name, is_hidden, cover_detection_id, centroid_vec, created_at)
    VALUES (?, '', 0, ?, ?, ?)
  `);

  for (const g of groups) {
    let clusterId = g.fixedId;
    if (!clusterId) {
      clusterId = `sub_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      insertStmt.run(clusterId, g.detIds[0], g.rawFirstEmb, now);
    }
    for (const detId of g.detIds) {
      updateStmt.run(clusterId, detId);
    }
    touched.add(clusterId);
  }

  for (const id of touched) recomputeClusterCentroid(id);
  cleanupEmptyClusters();
  const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM subject_clusters WHERE is_hidden = 0').get() as { cnt: number };
  return { clusters: cnt.cnt || 0 };
}

export function listSimilarSubjectClusters(
  clusterId: string,
  options: { isOwner: boolean; hidePrivate: boolean; includeHidden?: boolean; limit?: number }
): Array<SubjectCluster & { similarity: number }> {
  const all = listSubjectClusters(options).filter((c) => c.id !== clusterId);
  if (all.length === 0) return [];

  const getCentroid = (cid: string): Float32Array | null => {
    const rows = db
      .prepare('SELECT embedding FROM subject_detections WHERE cluster_id = ?')
      .all(cid) as unknown as Array<{ embedding: Uint8Array }>;
    const vecs: Float32Array[] = [];
    for (const r of rows) {
      const raw = blobToFloat32(r.embedding);
      if (raw) vecs.push(normalizeVector(raw));
    }
    if (vecs.length === 0) return null;
    const acc = new Float32Array(vecs[0].length);
    for (const v of vecs) {
      if (v.length !== acc.length) continue;
      for (let i = 0; i < acc.length; i += 1) acc[i] += v[i];
    }
    return normalizeVector(acc);
  };

  const base = getCentroid(clusterId);
  if (!base) return all.slice(0, options.limit ?? 30).map((c) => ({ ...c, similarity: 0 }));

  const scored = all.map((c) => {
    const other = getCentroid(c.id);
    if (!other || other.length !== base.length) return { ...c, similarity: 0 };
    const sim = Math.max(0, Math.min(0.99, dotProduct(base, other)));
    return { ...c, similarity: Number(sim.toFixed(3)) };
  });

  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, options.limit ?? 40);
}

function normalizeSubjectCategory(raw: unknown): SubjectCategory {
  return raw === 'animal' || raw === 'other' ? raw : 'person';
}

export function listSubjectClusters(options: {
  isOwner: boolean;
  hidePrivate: boolean;
  includeHidden?: boolean;
}): SubjectCluster[] {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const hiddenSql = options.isOwner && options.includeHidden ? '1 = 1' : 'c.is_hidden = 0';

  const rows = db
    .prepare(`
      SELECT
        c.id,
        c.name,
        c.link,
        c.category,
        c.is_hidden,
        c.cover_detection_id,
        c.created_at,
        COUNT(DISTINCT d.photo_id) AS photo_count,
        COALESCE(
          (
            SELECT d2.id
            FROM subject_detections d2
            INNER JOIN photos p2 ON p2.id = d2.photo_id
            LEFT JOIN albums a2 ON a2.id = p2.album_id
            WHERE d2.id = c.cover_detection_id
              AND ${allowPrivate ? 'p2.deleted_at IS NULL' : 'p2.deleted_at IS NULL AND p2.is_private = 0 AND (a2.id IS NULL OR a2.is_private = 0)'}
            LIMIT 1
          ),
          (
            SELECT d3.id
            FROM subject_detections d3
            INNER JOIN photos p3 ON p3.id = d3.photo_id
            LEFT JOIN albums a3 ON a3.id = p3.album_id
            WHERE d3.cluster_id = c.id
              AND ${allowPrivate ? 'p3.deleted_at IS NULL' : 'p3.deleted_at IS NULL AND p3.is_private = 0 AND (a3.id IS NULL OR a3.is_private = 0)'}
            ORDER BY (d3.score * d3.box_w * d3.box_h) DESC
            LIMIT 1
          )
        ) AS resolved_cover_id
      FROM subject_clusters c
      INNER JOIN subject_detections d ON d.cluster_id = c.id
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql} AND ${hiddenSql}
      GROUP BY c.id
      HAVING photo_count > 0
      ORDER BY (CASE WHEN c.name != '' THEN 0 ELSE 1 END) ASC, photo_count DESC, c.created_at DESC
    `)
    .all() as unknown as Array<{
    id: string;
    name: string;
    link: string;
    category: string;
    is_hidden: number;
    cover_detection_id: string | null;
    created_at: string;
    photo_count: number;
    resolved_cover_id: string | null;
  }>;

  const result: SubjectCluster[] = [];
  for (const r of rows) {
    if (!r.resolved_cover_id) continue;
    result.push({
      id: r.id,
      name: r.name,
      link: r.link || '',
      category: normalizeSubjectCategory(r.category),
      isHidden: Boolean(r.is_hidden),
      coverCropUrl: `/api/media/crops/${r.resolved_cover_id}`,
      photoCount: r.photo_count,
      createdAt: r.created_at,
    });
  }
  return result;
}

export function listPhotosByCluster(
  clusterId: string,
  options: { isOwner: boolean; hidePrivate: boolean }
): Photo[] {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const rows = db
    .prepare(`
      SELECT DISTINCT
        p.*,
        a.name AS album_name,
        a.is_private AS album_is_private
      FROM subject_detections d
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE d.cluster_id = ? AND ${visibilitySql}
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `)
    .all(clusterId) as unknown as PhotoRow[];

  return rows.map((r) => mapPhoto(r, options.isOwner));
}

export function listClusterDetections(
  clusterId: string,
  options: { isOwner: boolean; hidePrivate: boolean }
): Array<PhotoSubjectDetection & { photoTitle: string; photoThumbUrl: string }> {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const rows = db
    .prepare(`
      SELECT
        d.id,
        d.photo_id,
        d.cluster_id,
        d.box_x,
        d.box_y,
        d.box_w,
        d.box_h,
        d.score,
        COALESCE(c.name, '') AS cluster_name,
        p.title AS photo_title
      FROM subject_detections d
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      LEFT JOIN subject_clusters c ON c.id = d.cluster_id
      WHERE d.cluster_id = ? AND ${visibilitySql}
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `)
    .all(clusterId) as unknown as Array<{
    id: string;
    photo_id: string;
    cluster_id: string | null;
    box_x: number;
    box_y: number;
    box_w: number;
    box_h: number;
    score: number;
    cluster_name: string;
    photo_title: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    photoId: r.photo_id,
    clusterId: r.cluster_id,
    clusterName: r.cluster_name,
    cropUrl: `/api/media/crops/${r.id}`,
    box: { x: r.box_x, y: r.box_y, w: r.box_w, h: r.box_h },
    score: r.score,
    photoTitle: r.photo_title || '',
    photoThumbUrl: `/api/media/thumb/${r.photo_id}`,
  }));
}

export function listPhotoDetections(photoId: string, isOwner: boolean): PhotoSubjectDetection[] {
  const photoRow = getPhotoRowForAccess(photoId, isOwner);
  if (!photoRow) return [];

  const rows = db
    .prepare(`
      SELECT
        d.id,
        d.photo_id,
        d.cluster_id,
        d.box_x,
        d.box_y,
        d.box_w,
        d.box_h,
        d.score,
        COALESCE(c.name, '') AS cluster_name,
        COALESCE(c.is_hidden, 0) AS cluster_hidden
      FROM subject_detections d
      LEFT JOIN subject_clusters c ON c.id = d.cluster_id
      WHERE d.photo_id = ?
      ORDER BY (d.box_w * d.box_h) DESC
    `)
    .all(photoId) as unknown as Array<{
    id: string;
    photo_id: string;
    cluster_id: string | null;
    box_x: number;
    box_y: number;
    box_w: number;
    box_h: number;
    score: number;
    cluster_name: string;
    cluster_hidden: number;
  }>;

  return rows
    .filter((r) => isOwner || !r.cluster_hidden)
    .map((r) => ({
      id: r.id,
      photoId: r.photo_id,
      clusterId: r.cluster_id,
      clusterName: r.cluster_name,
      cropUrl: `/api/media/crops/${r.id}`,
      box: { x: r.box_x, y: r.box_y, w: r.box_w, h: r.box_h },
      score: r.score,
    }));
}

export function getDetectionForAccess(
  detectionId: string,
  isOwner: boolean
): { cropFilename: string; photoId: string; filename: string; box: { x: number; y: number; w: number; h: number } } | null {
  const row = db
    .prepare('SELECT photo_id, crop_filename, box_x, box_y, box_w, box_h FROM subject_detections WHERE id = ?')
    .get(detectionId) as
    | { photo_id: string; crop_filename: string; box_x: number; box_y: number; box_w: number; box_h: number }
    | undefined;
  if (!row) return null;
  const photo = getPhotoRowForAccess(row.photo_id, isOwner);
  if (!photo) return null;
  return {
    cropFilename: row.crop_filename,
    photoId: row.photo_id,
    filename: photo.filename,
    box: { x: row.box_x, y: row.box_y, w: row.box_w, h: row.box_h },
  };
}

export function updateSubjectCluster(
  id: string,
  patch: { name?: string; link?: string; category?: SubjectCategory; isHidden?: boolean; coverDetectionId?: string }
): SubjectCluster | null {
  const existing = db.prepare('SELECT id FROM subject_clusters WHERE id = ?').get(id);
  if (!existing) return null;

  const updates: string[] = [];
  const params: Array<string | number> = [];
  if (patch.name !== undefined) {
    updates.push('name = ?');
    params.push(patch.name.trim().slice(0, 80));
  }
  if (patch.link !== undefined) {
    updates.push('link = ?');
    params.push(patch.link.trim().slice(0, 240));
  }
  if (patch.category !== undefined) {
    updates.push('category = ?');
    params.push(normalizeSubjectCategory(patch.category));
  }
  if (patch.isHidden !== undefined) {
    updates.push('is_hidden = ?');
    params.push(patch.isHidden ? 1 : 0);
  }
  if (patch.coverDetectionId !== undefined) {
    const det = db
      .prepare('SELECT id FROM subject_detections WHERE id = ? AND cluster_id = ?')
      .get(patch.coverDetectionId, id) as { id: string } | undefined;
    if (det) {
      updates.push('cover_detection_id = ?', 'cover_locked = 1');
      params.push(det.id);
    }
  }
  if (updates.length > 0) {
    params.push(id);
    db.prepare(`UPDATE subject_clusters SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }
  const all = listSubjectClusters({ isOwner: true, hidePrivate: false, includeHidden: true });
  return all.find((c) => c.id === id) || null;
}

export function mergeMultipleSubjectClusters(clusterIds: string[]): string | null {
  const uniqueIds = Array.from(new Set(clusterIds.map((s) => s.trim()).filter(Boolean)));
  if (uniqueIds.length < 2) return null;

  const existing: Array<{
    id: string;
    name: string;
    link: string;
    category: SubjectCategory;
    coverDetectionId: string | null;
    coverLocked: boolean;
    photoCount: number;
  }> = [];
  const getClusterStmt = db.prepare(
    'SELECT id, name, link, category, cover_detection_id, cover_locked FROM subject_clusters WHERE id = ?'
  );
  const countStmt = db.prepare('SELECT COUNT(DISTINCT photo_id) AS cnt FROM subject_detections WHERE cluster_id = ?');

  for (const cid of uniqueIds) {
    const row = getClusterStmt.get(cid) as
      | {
          id: string;
          name: string;
          link: string;
          category: string;
          cover_detection_id: string | null;
          cover_locked: number;
        }
      | undefined;
    if (!row) continue;
    const cntRow = countStmt.get(cid) as { cnt: number };
    existing.push({
      id: row.id,
      name: row.name || '',
      link: row.link || '',
      category: normalizeSubjectCategory(row.category),
      coverDetectionId: row.cover_detection_id || null,
      coverLocked: Boolean(row.cover_locked),
      photoCount: cntRow.cnt || 0,
    });
  }
  if (existing.length < 2) return null;

  // Always merge all smaller groups into the single largest group (tie-break: named, then linked)
  existing.sort((a, b) => {
    if (b.photoCount !== a.photoCount) return b.photoCount - a.photoCount;
    if (Boolean(b.name) !== Boolean(a.name)) return b.name ? 1 : -1;
    if (Boolean(b.link) !== Boolean(a.link)) return b.link ? 1 : -1;
    return 0;
  });

  const keep = existing[0];
  const absorbed = existing.slice(1);
  let finalName = keep.name;
  let finalLink = keep.link;
  let finalCategory = keep.category;
  let finalCoverId = keep.coverLocked ? keep.coverDetectionId : null;
  let finalCoverLocked = keep.coverLocked;

  const moveDetStmt = db.prepare('UPDATE subject_detections SET cluster_id = ? WHERE cluster_id = ?');
  const moveSugStmt = db.prepare('UPDATE subject_suggestions SET cluster_id = ? WHERE cluster_id = ?');
  const moveRepStmt = db.prepare('UPDATE subject_reports SET cluster_id = ? WHERE cluster_id = ?');
  const moveRepTargetStmt = db.prepare('UPDATE subject_reports SET target_cluster_id = ? WHERE target_cluster_id = ?');
  const delStmt = db.prepare('DELETE FROM subject_clusters WHERE id = ?');

  db.exec('BEGIN');
  try {
    for (const drop of absorbed) {
      moveDetStmt.run(keep.id, drop.id);
      moveSugStmt.run(keep.id, drop.id);
      moveRepStmt.run(keep.id, drop.id);
      moveRepTargetStmt.run(keep.id, drop.id);
      if (!finalName && drop.name) finalName = drop.name;
      if (!finalLink && drop.link) finalLink = drop.link;
      if (finalCategory === 'person' && drop.category !== 'person') finalCategory = drop.category;
      if (!finalCoverLocked && drop.coverLocked && drop.coverDetectionId) {
        finalCoverId = drop.coverDetectionId;
        finalCoverLocked = true;
      }
      delStmt.run(drop.id);
    }
    db.prepare('UPDATE subject_reports SET target_cluster_id = NULL WHERE cluster_id = target_cluster_id').run();

    if (
      finalName !== keep.name ||
      finalLink !== keep.link ||
      finalCategory !== keep.category ||
      finalCoverLocked !== keep.coverLocked
    ) {
      if (finalCoverLocked && finalCoverId) {
        db.prepare(
          'UPDATE subject_clusters SET name = ?, link = ?, category = ?, cover_detection_id = ?, cover_locked = 1 WHERE id = ?'
        ).run(finalName, finalLink, finalCategory, finalCoverId, keep.id);
      } else {
        db.prepare('UPDATE subject_clusters SET name = ?, link = ?, category = ? WHERE id = ?').run(
          finalName,
          finalLink,
          finalCategory,
          keep.id
        );
      }
    }

    recomputeClusterCentroid(keep.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return keep.id;
}

export function mergeSubjectClusters(sourceId: string, targetId: string): string | null {
  return mergeMultipleSubjectClusters([sourceId, targetId]);
}

// ---- Guest Name & Link Suggestions for Subject Clusters (Moderation Queue) ----
export function createSubjectSuggestion(data: {
  clusterId: string;
  suggestedName?: string;
  suggestedLink?: string;
  note?: string;
}): SubjectSuggestion | null {
  const cluster = db
    .prepare('SELECT id, name, link, is_hidden FROM subject_clusters WHERE id = ?')
    .get(data.clusterId) as { id: string; name: string; link: string; is_hidden: number } | undefined;
  if (!cluster || cluster.is_hidden) return null;
  if (cluster.name.trim() && cluster.link.trim()) return null;

  const suggestedName = (data.suggestedName || '').trim().slice(0, 80);
  const suggestedLink = (data.suggestedLink || '').trim().slice(0, 240);
  const note = (data.note || '').trim().slice(0, 300);
  if (!suggestedName && !suggestedLink) return null;

  const id = `sn_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO subject_suggestions (id, cluster_id, suggested_name, suggested_link, note, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(id, cluster.id, suggestedName, suggestedLink, note, now);

  const details = getSubjectSuggestionDetails(id);
  return details ? details.suggestion : null;
}

export function getSubjectSuggestionDetails(
  id: string
): { suggestion: SubjectSuggestion; coverCropFilename: string | null } | null {
  const row = db
    .prepare(`
      SELECT
        s.id,
        s.cluster_id,
        s.suggested_name,
        s.suggested_link,
        s.note,
        s.status,
        s.created_at,
        c.name AS current_name,
        c.link AS current_link,
        c.cover_detection_id
      FROM subject_suggestions s
      INNER JOIN subject_clusters c ON c.id = s.cluster_id
      WHERE s.id = ?
    `)
    .get(id) as
    | {
        id: string;
        cluster_id: string;
        suggested_name: string;
        suggested_link: string;
        note: string;
        status: 'pending' | 'approved' | 'rejected';
        created_at: string;
        current_name: string;
        current_link: string;
        cover_detection_id: string | null;
      }
    | undefined;
  if (!row) return null;

  let det: { id: string; crop_filename: string } | undefined;
  if (row.cover_detection_id) {
    det = db
      .prepare('SELECT id, crop_filename FROM subject_detections WHERE id = ?')
      .get(row.cover_detection_id) as { id: string; crop_filename: string } | undefined;
  }
  if (!det) {
    det = db
      .prepare('SELECT id, crop_filename FROM subject_detections WHERE cluster_id = ? LIMIT 1')
      .get(row.cluster_id) as { id: string; crop_filename: string } | undefined;
  }
  const cntRow = db
    .prepare('SELECT COUNT(DISTINCT photo_id) AS cnt FROM subject_detections WHERE cluster_id = ?')
    .get(row.cluster_id) as { cnt: number };

  return {
    suggestion: {
      id: row.id,
      clusterId: row.cluster_id,
      currentName: row.current_name || '',
      currentLink: row.current_link || '',
      coverCropUrl: det ? `/api/media/crops/${det.id}` : '',
      photoCount: cntRow.cnt || 0,
      suggestedName: row.suggested_name || '',
      suggestedLink: row.suggested_link || '',
      note: row.note || '',
      status: row.status,
      createdAt: row.created_at,
    },
    coverCropFilename: det?.crop_filename || null,
  };
}

export function listPendingSubjectSuggestions(): SubjectSuggestion[] {
  const rows = db
    .prepare(`
      SELECT id
      FROM subject_suggestions
      WHERE status = 'pending'
      ORDER BY created_at DESC
    `)
    .all() as unknown as Array<{ id: string }>;

  const out: SubjectSuggestion[] = [];
  for (const r of rows) {
    const details = getSubjectSuggestionDetails(r.id);
    if (details && details.suggestion.photoCount > 0) {
      out.push(details.suggestion);
    }
  }
  return out;
}

export function approveSubjectSuggestion(
  id: string
): { suggestion: SubjectSuggestion; cluster: SubjectCluster } | null {
  const details = getSubjectSuggestionDetails(id);
  if (!details || details.suggestion.status !== 'pending') return null;

  const { suggestion } = details;
  const patch: { name?: string; link?: string } = {};
  if (suggestion.suggestedName) patch.name = suggestion.suggestedName;
  if (suggestion.suggestedLink) patch.link = suggestion.suggestedLink;

  const updatedCluster = updateSubjectCluster(suggestion.clusterId, patch);
  if (!updatedCluster) return null;

  db.prepare("UPDATE subject_suggestions SET status = 'approved' WHERE id = ?").run(id);
  return {
    suggestion: { ...suggestion, status: 'approved' },
    cluster: updatedCluster,
  };
}

export function rejectSubjectSuggestion(id: string): boolean {
  const res = db
    .prepare("UPDATE subject_suggestions SET status = 'rejected' WHERE id = ? AND status = 'pending'")
    .run(id);
  return Number(res.changes) > 0;
}

// ---- Guest Error Reports for Subject Detection & Merging (Moderation Queue) ----
function normalizeReportKind(raw: unknown): SubjectReportKind | null {
  if (raw === 'wrong_merge' || raw === 'duplicate_group' || raw === 'bad_detection') return raw;
  return null;
}

export function createSubjectReport(data: {
  clusterId: string;
  kind: SubjectReportKind;
  targetClusterId?: string | null;
  photoIds?: string[];
  note?: string;
}): SubjectReport | null {
  const kind = normalizeReportKind(data.kind);
  if (!kind) return null;

  const cluster = db
    .prepare('SELECT id, is_hidden FROM subject_clusters WHERE id = ?')
    .get(data.clusterId) as { id: string; is_hidden: number } | undefined;
  if (!cluster || cluster.is_hidden) return null;

  let targetClusterId: string | null = null;
  if (kind === 'duplicate_group' && data.targetClusterId && data.targetClusterId !== cluster.id) {
    const target = db
      .prepare('SELECT id, is_hidden FROM subject_clusters WHERE id = ?')
      .get(data.targetClusterId) as { id: string; is_hidden: number } | undefined;
    if (target && !target.is_hidden) {
      targetClusterId = target.id;
    }
  }

  const validPhotoIds: string[] = [];
  if (Array.isArray(data.photoIds) && data.photoIds.length > 0) {
    const unique = Array.from(new Set(data.photoIds.filter((x) => typeof x === 'string' && x.trim()))).slice(0, 30);
    const checkStmt = db.prepare('SELECT 1 FROM subject_detections WHERE cluster_id = ? AND photo_id = ? LIMIT 1');
    for (const pid of unique) {
      if (checkStmt.get(cluster.id, pid)) validPhotoIds.push(pid);
    }
  }

  const note = (data.note || '').trim().slice(0, 400);
  const id = `sr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO subject_reports (id, cluster_id, kind, target_cluster_id, photo_ids_json, note, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(id, cluster.id, kind, targetClusterId, JSON.stringify(validPhotoIds), note, now);

  const details = getSubjectReportDetails(id);
  return details ? details.report : null;
}

function getClusterCoverInfo(clusterId: string): { id: string; cropFilename: string } | null {
  const cl = db
    .prepare('SELECT cover_detection_id FROM subject_clusters WHERE id = ?')
    .get(clusterId) as { cover_detection_id: string | null } | undefined;
  if (cl?.cover_detection_id) {
    const det = db
      .prepare('SELECT id, crop_filename FROM subject_detections WHERE id = ?')
      .get(cl.cover_detection_id) as { id: string; crop_filename: string } | undefined;
    if (det) return { id: det.id, cropFilename: det.crop_filename };
  }
  const fallback = db
    .prepare('SELECT id, crop_filename FROM subject_detections WHERE cluster_id = ? LIMIT 1')
    .get(clusterId) as { id: string; crop_filename: string } | undefined;
  return fallback ? { id: fallback.id, cropFilename: fallback.crop_filename } : null;
}

export function getSubjectReportDetails(
  id: string
): { report: SubjectReport; coverCropFilename: string | null } | null {
  const row = db
    .prepare(`
      SELECT
        r.id,
        r.cluster_id,
        r.kind,
        r.target_cluster_id,
        r.photo_ids_json,
        r.note,
        r.status,
        r.created_at,
        c.name AS cluster_name,
        t.name AS target_cluster_name
      FROM subject_reports r
      INNER JOIN subject_clusters c ON c.id = r.cluster_id
      LEFT JOIN subject_clusters t ON t.id = r.target_cluster_id
      WHERE r.id = ?
    `)
    .get(id) as
    | {
        id: string;
        cluster_id: string;
        kind: SubjectReportKind;
        target_cluster_id: string | null;
        photo_ids_json: string;
        note: string;
        status: 'pending' | 'resolved' | 'dismissed';
        created_at: string;
        cluster_name: string;
        target_cluster_name: string | null;
      }
    | undefined;
  if (!row) return null;

  const cover = getClusterCoverInfo(row.cluster_id);
  const targetCover = row.target_cluster_id ? getClusterCoverInfo(row.target_cluster_id) : null;
  const cntRow = db
    .prepare('SELECT COUNT(DISTINCT photo_id) AS cnt FROM subject_detections WHERE cluster_id = ?')
    .get(row.cluster_id) as { cnt: number };

  let photoIds: string[] = [];
  try {
    const parsed = JSON.parse(row.photo_ids_json || '[]');
    if (Array.isArray(parsed)) photoIds = parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    photoIds = [];
  }

  const photoThumbs: Array<{ id: string; thumbUrl: string; title: string }> = [];
  if (photoIds.length > 0) {
    const pStmt = db.prepare('SELECT id, title FROM photos WHERE id = ? AND deleted_at IS NULL');
    for (const pid of photoIds.slice(0, 12)) {
      const p = pStmt.get(pid) as { id: string; title: string } | undefined;
      if (p) {
        photoThumbs.push({
          id: p.id,
          thumbUrl: `/api/media/thumb/${p.id}`,
          title: p.title || '',
        });
      }
    }
  }

  return {
    report: {
      id: row.id,
      clusterId: row.cluster_id,
      clusterName: row.cluster_name || '',
      clusterCoverUrl: cover ? `/api/media/crops/${cover.id}` : '',
      clusterPhotoCount: cntRow.cnt || 0,
      kind: row.kind,
      targetClusterId: row.target_cluster_id || null,
      targetClusterName: row.target_cluster_name || '',
      targetClusterCoverUrl: targetCover ? `/api/media/crops/${targetCover.id}` : '',
      photoIds,
      photoThumbs,
      note: row.note || '',
      status: row.status,
      createdAt: row.created_at,
    },
    coverCropFilename: cover?.cropFilename || null,
  };
}

export function listPendingSubjectReports(): SubjectReport[] {
  const rows = db
    .prepare(`
      SELECT id
      FROM subject_reports
      WHERE status = 'pending'
      ORDER BY created_at DESC
    `)
    .all() as unknown as Array<{ id: string }>;

  const out: SubjectReport[] = [];
  for (const r of rows) {
    const details = getSubjectReportDetails(r.id);
    if (details) out.push(details.report);
  }
  return out;
}

export function resolveSubjectReport(id: string, status: 'resolved' | 'dismissed'): boolean {
  const res = db
    .prepare("UPDATE subject_reports SET status = ? WHERE id = ? AND status = 'pending'")
    .run(status, id);
  return Number(res.changes) > 0;
}

export interface DetachPhotoResult {
  detachedCount: number;
  reassignedTo: Array<{
    clusterId: string;
    clusterName: string;
    createdNew: boolean;
  }>;
}

export function detachPhotoFromSubjectCluster(clusterId: string, photoId: string): DetachPhotoResult | null {
  const dets = db
    .prepare('SELECT id, embedding FROM subject_detections WHERE cluster_id = ? AND photo_id = ?')
    .all(clusterId, photoId) as unknown as Array<{ id: string; embedding: Uint8Array }>;
  if (dets.length === 0) return null;

  // Exclude the original cluster and any other clusters already assigned to other faces on this photo
  const excluded = new Set<string>([clusterId]);
  const otherOnPhoto = db
    .prepare(
      'SELECT cluster_id FROM subject_detections WHERE photo_id = ? AND cluster_id IS NOT NULL AND cluster_id != ?'
    )
    .all(photoId, clusterId) as unknown as Array<{ cluster_id: string }>;
  for (const row of otherOnPhoto) {
    excluded.add(row.cluster_id);
  }

  const now = new Date().toISOString();
  const touchedClusters = new Set<string>([clusterId]);
  const reassignedTo: DetachPhotoResult['reassignedTo'] = [];

  for (const det of dets) {
    const rawVec = blobToFloat32(det.embedding);
    const normVec = rawVec && rawVec.length > 0 ? normalizeVector(rawVec) : null;
    const match = normVec ? findBestMatchingClusterForEmbedding(normVec, excluded) : null;

    if (match) {
      db.prepare('UPDATE subject_detections SET cluster_id = ? WHERE id = ?').run(match.clusterId, det.id);
      excluded.add(match.clusterId);
      touchedClusters.add(match.clusterId);
      reassignedTo.push({
        clusterId: match.clusterId,
        clusterName: match.clusterName,
        createdNew: false,
      });
    } else {
      const newClusterId = `sub_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      db.prepare(`
        INSERT INTO subject_clusters (id, name, is_hidden, cover_detection_id, centroid_vec, created_at)
        VALUES (?, '', 0, ?, ?, ?)
      `).run(newClusterId, det.id, det.embedding, now);
      db.prepare('UPDATE subject_detections SET cluster_id = ? WHERE id = ?').run(newClusterId, det.id);
      excluded.add(newClusterId);
      touchedClusters.add(newClusterId);
      reassignedTo.push({
        clusterId: newClusterId,
        clusterName: '',
        createdNew: true,
      });
    }
  }

  for (const cid of touchedClusters) {
    recomputeClusterCentroid(cid);
  }
  cleanupEmptyClusters();
  return {
    detachedCount: dets.length,
    reassignedTo,
  };
}

export function deleteSubjectDetection(
  detectionId: string
): { cropFilename: string; clusterId: string | null } | null {
  const row = db
    .prepare('SELECT crop_filename, cluster_id FROM subject_detections WHERE id = ?')
    .get(detectionId) as { crop_filename: string; cluster_id: string | null } | undefined;
  if (!row) return null;

  db.prepare('DELETE FROM subject_detections WHERE id = ?').run(detectionId);
  if (row.cluster_id) {
    recomputeClusterCentroid(row.cluster_id);
  }
  cleanupEmptyClusters();
  return { cropFilename: row.crop_filename, clusterId: row.cluster_id };
}

export function deletePhotoDetectionsInCluster(
  clusterId: string,
  photoId: string
): { cropFilenames: string[]; deletedCount: number } {
  const rows = db
    .prepare('SELECT crop_filename FROM subject_detections WHERE cluster_id = ? AND photo_id = ?')
    .all(clusterId, photoId) as unknown as Array<{ crop_filename: string }>;
  if (rows.length === 0) return { cropFilenames: [], deletedCount: 0 };

  db.prepare('DELETE FROM subject_detections WHERE cluster_id = ? AND photo_id = ?').run(
    clusterId,
    photoId
  );
  recomputeClusterCentroid(clusterId);
  cleanupEmptyClusters();
  return {
    cropFilenames: rows.map((r) => r.crop_filename),
    deletedCount: rows.length,
  };
}

export function deleteSubjectCluster(
  clusterId: string
): { cropFilenames: string[]; deletedCount: number } | null {
  const exists = db
    .prepare('SELECT id FROM subject_clusters WHERE id = ?')
    .get(clusterId) as { id: string } | undefined;
  if (!exists) return null;

  const rows = db
    .prepare('SELECT crop_filename FROM subject_detections WHERE cluster_id = ?')
    .all(clusterId) as unknown as Array<{ crop_filename: string }>;

  db.prepare('DELETE FROM subject_detections WHERE cluster_id = ?').run(clusterId);
  db.prepare('DELETE FROM subject_clusters WHERE id = ?').run(clusterId);
  return {
    cropFilenames: rows.map((r) => r.crop_filename),
    deletedCount: rows.length,
  };
}

export function getAccessibleEmbeddings(options: {
  isOwner: boolean;
  hidePrivate: boolean;
}): Array<{ photoId: string; semanticVec: Float32Array | null; visualVec: Float32Array | null }> {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const rows = db
    .prepare(`
      SELECT e.photo_id, e.semantic_vec, e.visual_vec
      FROM photo_embeddings e
      INNER JOIN photos p ON p.id = e.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE e.model_version = ? AND ${visibilitySql}
    `)
    .all(AI_MODEL_VERSION) as unknown as Array<{
    photo_id: string;
    semantic_vec: Uint8Array | null;
    visual_vec: Uint8Array | null;
  }>;

  return rows.map((r) => ({
    photoId: r.photo_id,
    semanticVec: blobToFloat32(r.semantic_vec),
    visualVec: blobToFloat32(r.visual_vec),
  }));
}

export function getAccessibleDetectionEmbeddings(options: {
  isOwner: boolean;
  hidePrivate: boolean;
}): Array<{ detectionId: string; photoId: string; clusterId: string | null; embedding: Float32Array }> {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const rows = db
    .prepare(`
      SELECT d.id, d.photo_id, d.cluster_id, d.embedding
      FROM subject_detections d
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql}
    `)
    .all() as unknown as Array<{
    id: string;
    photo_id: string;
    cluster_id: string | null;
    embedding: Uint8Array;
  }>;

  const out: Array<{ detectionId: string; photoId: string; clusterId: string | null; embedding: Float32Array }> = [];
  for (const r of rows) {
    const vec = blobToFloat32(r.embedding);
    if (vec) {
      out.push({ detectionId: r.id, photoId: r.photo_id, clusterId: r.cluster_id, embedding: vec });
    }
  }
  return out;
}

export function getPhotoEmbedding(
  photoId: string
): { semanticVec: Float32Array | null; visualVec: Float32Array | null } | null {
  const row = db
    .prepare('SELECT semantic_vec, visual_vec FROM photo_embeddings WHERE photo_id = ?')
    .get(photoId) as { semantic_vec: Uint8Array | null; visual_vec: Uint8Array | null } | undefined;
  if (!row) return null;
  return {
    semanticVec: blobToFloat32(row.semantic_vec),
    visualVec: blobToFloat32(row.visual_vec),
  };
}

export function getPhotosMapByIds(
  ids: string[],
  options: { isOwner: boolean; hidePrivate: boolean }
): Map<string, Photo> {
  const map = new Map<string, Photo>();
  if (ids.length === 0) return map;
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .prepare(`
      SELECT p.*, a.name AS album_name, a.is_private AS album_is_private
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE p.id IN (${placeholders}) AND ${visibilitySql}
    `)
    .all(...ids) as unknown as PhotoRow[];
  for (const r of rows) {
    map.set(r.id, mapPhoto(r, options.isOwner));
  }
  return map;
}

export function getSearchFacets(options: { isOwner: boolean; hidePrivate: boolean }): {
  cameras: string[];
  lenses: string[];
  places: string[];
  placeCards: PlaceCard[];
} {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const rows = db
    .prepare(`
      SELECT p.id, p.camera, p.lens, p.place
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql}
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `)
    .all() as unknown as Array<{ id: string; camera: string | null; lens: string | null; place: string }>;

  const cameras = new Set<string>();
  const lenses = new Set<string>();
  const places = new Set<string>();
  const placeMap = new Map<string, PlaceCard>();
  for (const r of rows) {
    if (r.camera?.trim()) cameras.add(r.camera.trim());
    if (r.lens?.trim()) lenses.add(r.lens.trim());
    const cleanPlace = r.place?.trim();
    if (cleanPlace) {
      places.add(cleanPlace);
      const existing = placeMap.get(cleanPlace);
      if (existing) {
        existing.count += 1;
      } else {
        placeMap.set(cleanPlace, {
          name: cleanPlace,
          count: 1,
          coverUrl: `/api/media/thumb/${r.id}`,
        });
      }
    }
  }
  const placeCards = Array.from(placeMap.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru-RU'));
  return {
    cameras: Array.from(cameras).sort(),
    lenses: Array.from(lenses).sort(),
    places: Array.from(places).sort(),
    placeCards,
  };
}

const CURATED_CLUSTER_WHERE_SQL = `
  TRIM(name) != ''
  OR TRIM(link) != ''
  OR is_hidden = 1
  OR cover_locked = 1
  OR category != 'person'
  OR id IN (SELECT DISTINCT cluster_id FROM subject_suggestions WHERE status = 'pending')
  OR id IN (SELECT DISTINCT cluster_id FROM subject_reports WHERE status = 'pending')
`;

function snapshotCuratedClustersAndClearSubjects(): {
  cropsToDelete: string[];
  preservedClusters: number;
} {
  const allDetCrops = (
    db.prepare('SELECT crop_filename FROM subject_detections').all() as unknown as Array<{ crop_filename: string }>
  ).map((r) => r.crop_filename);

  const curatedClusters = db
    .prepare(`SELECT id, cover_detection_id, cover_locked FROM subject_clusters WHERE ${CURATED_CLUSTER_WHERE_SQL}`)
    .all() as unknown as Array<{ id: string; cover_detection_id: string | null; cover_locked: number }>;

  const keptCropFilenames = new Set<string>();

  db.exec('BEGIN');
  try {
    const insertAnchor = db.prepare(`
      INSERT INTO subject_reindex_anchors (
        id, cluster_id, photo_id, box_x, box_y, box_w, box_h, is_cover, crop_filename
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const cl of curatedClusters) {
      const dets = db
        .prepare(`
          SELECT id, photo_id, crop_filename, box_x, box_y, box_w, box_h, score
          FROM subject_detections
          WHERE cluster_id = ?
          ORDER BY (CASE WHEN id = ? THEN 1 ELSE 0 END) DESC, (score * box_w * box_h) DESC
        `)
        .all(cl.id, cl.cover_detection_id || '') as unknown as Array<{
        id: string;
        photo_id: string;
        crop_filename: string;
        box_x: number;
        box_y: number;
        box_w: number;
        box_h: number;
        score: number;
      }>;

      if (dets.length > 0) {
        // Fresh snapshot replaces any older anchors for this cluster
        db.prepare('DELETE FROM subject_reindex_anchors WHERE cluster_id = ?').run(cl.id);
        dets.forEach((d, idx) => {
          const isCover = cl.cover_locked && cl.cover_detection_id === d.id ? 1 : 0;
          // Spare up to 3 top crop files per curated cluster as fallback if geometric IoU misses
          const backupCrop = idx < 3 && d.crop_filename ? d.crop_filename : null;
          if (backupCrop) keptCropFilenames.add(backupCrop);
          insertAnchor.run(
            `anc_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
            cl.id,
            d.photo_id,
            d.box_x,
            d.box_y,
            d.box_w,
            d.box_h,
            isCover,
            backupCrop
          );
        });
      } else {
        // Keep any existing pending anchors (e.g., if user restarted reindex mid-way)
        const existingCrops = db
          .prepare('SELECT crop_filename FROM subject_reindex_anchors WHERE cluster_id = ? AND crop_filename IS NOT NULL')
          .all(cl.id) as unknown as Array<{ crop_filename: string }>;
        for (const ec of existingCrops) {
          if (ec.crop_filename) keptCropFilenames.add(ec.crop_filename);
        }
      }
    }

    db.prepare('DELETE FROM subject_detections').run();

    // Remove only non-curated clusters; reset vectors/covers on curated ones so they rebuild cleanly in the new space
    db.prepare(`DELETE FROM subject_clusters WHERE NOT (${CURATED_CLUSTER_WHERE_SQL})`).run();
    db.prepare(`
      UPDATE subject_clusters
      SET centroid_vec = NULL, cover_detection_id = NULL
      WHERE ${CURATED_CLUSTER_WHERE_SQL}
    `).run();

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const cropsToDelete = allDetCrops.filter((fn) => fn && !keptCropFilenames.has(fn));
  return { cropsToDelete, preservedClusters: curatedClusters.length };
}

export function clearAllAiIndex(): string[] {
  const { cropsToDelete } = snapshotCuratedClustersAndClearSubjects();
  db.exec('DELETE FROM photo_embeddings;');
  return cropsToDelete;
}

export function clearSubjectsIndexOnly(): { cropsToDelete: string[]; preservedClusters: number } {
  return snapshotCuratedClustersAndClearSubjects();
}

export function listAllActivePhotoIds(): string[] {
  const rows = db
    .prepare('SELECT id FROM photos WHERE deleted_at IS NULL ORDER BY created_at DESC')
    .all() as unknown as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

export function listAllDetectionsForReidRefresh(): Array<{ id: string; cropFilename: string }> {
  const rows = db
    .prepare('SELECT id, crop_filename FROM subject_detections ORDER BY created_at ASC')
    .all() as unknown as Array<{ id: string; crop_filename: string }>;
  return rows.map((r) => ({ id: r.id, cropFilename: r.crop_filename }));
}

export function updateDetectionEmbeddingsBatch(
  updates: Array<{ id: string; embedding: Float32Array }>
): void {
  if (updates.length === 0) return;
  const stmt = db.prepare('UPDATE subject_detections SET embedding = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    for (const u of updates) {
      stmt.run(float32ToBlob(normalizeVector(u.embedding)), u.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function recomputeAllClusterCentroids(): void {
  const rows = db.prepare('SELECT id FROM subject_clusters').all() as unknown as Array<{ id: string }>;
  for (const r of rows) {
    recomputeClusterCentroid(r.id);
  }
}

export function getUnmatchedCuratedAnchorCrops(): Array<{ clusterId: string; cropFilenames: string[] }> {
  const rows = db
    .prepare(`
      SELECT a.cluster_id, a.crop_filename
      FROM subject_reindex_anchors a
      INNER JOIN subject_clusters c ON c.id = a.cluster_id
      WHERE a.crop_filename IS NOT NULL
        AND a.cluster_id NOT IN (
          SELECT DISTINCT cluster_id FROM subject_detections WHERE cluster_id IS NOT NULL
        )
    `)
    .all() as unknown as Array<{ cluster_id: string; crop_filename: string }>;

  const map = new Map<string, string[]>();
  for (const r of rows) {
    const arr = map.get(r.cluster_id) || [];
    if (!arr.includes(r.crop_filename)) arr.push(r.crop_filename);
    map.set(r.cluster_id, arr);
  }
  return Array.from(map.entries()).map(([clusterId, cropFilenames]) => ({ clusterId, cropFilenames }));
}

export function assignUnmatchedCuratedClusterFallback(
  clusterId: string,
  refCentroid: Float32Array,
  minSim = 0.56
): number {
  const normRef = normalizeVector(refCentroid);
  const candidates = db
    .prepare(`
      SELECT d.id, d.photo_id, d.cluster_id, d.embedding
      FROM subject_detections d
      LEFT JOIN subject_clusters c ON c.id = d.cluster_id
      WHERE d.cluster_id IS NULL
         OR (
           TRIM(COALESCE(c.name, '')) = ''
           AND TRIM(COALESCE(c.link, '')) = ''
           AND COALESCE(c.is_hidden, 0) = 0
           AND COALESCE(c.cover_locked, 0) = 0
           AND COALESCE(c.category, 'person') = 'person'
         )
    `)
    .all() as unknown as Array<{ id: string; photo_id: string; cluster_id: string | null; embedding: Uint8Array }>;

  const scored: Array<{ id: string; photoId: string; oldClusterId: string | null; sim: number }> = [];
  for (const row of candidates) {
    const v = blobToFloat32(row.embedding);
    if (!v || v.length !== normRef.length) continue;
    const sim = dotProduct(normRef, normalizeVector(v));
    if (sim >= minSim) {
      scored.push({ id: row.id, photoId: row.photo_id, oldClusterId: row.cluster_id, sim });
    }
  }
  if (scored.length === 0) return 0;

  scored.sort((a, b) => b.sim - a.sim);
  const usedPhotos = new Set<string>();
  const touchedOld = new Set<string>();
  let assigned = 0;

  db.exec('BEGIN');
  try {
    const upd = db.prepare('UPDATE subject_detections SET cluster_id = ? WHERE id = ?');
    for (const item of scored) {
      if (usedPhotos.has(item.photoId)) continue;
      usedPhotos.add(item.photoId);
      upd.run(clusterId, item.id);
      if (item.oldClusterId) touchedOld.add(item.oldClusterId);
      assigned += 1;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recomputeClusterCentroid(clusterId);
  for (const cid of touchedOld) recomputeClusterCentroid(cid);
  return assigned;
}

export function finalizeReindexAnchors(): string[] {
  const anchorCrops = (
    db
      .prepare('SELECT DISTINCT crop_filename FROM subject_reindex_anchors WHERE crop_filename IS NOT NULL')
      .all() as unknown as Array<{ crop_filename: string }>
  ).map((r) => r.crop_filename);

  const activeCrops = new Set(
    (
      db.prepare('SELECT crop_filename FROM subject_detections').all() as unknown as Array<{ crop_filename: string }>
    ).map((r) => r.crop_filename)
  );

  db.prepare('DELETE FROM subject_reindex_anchors').run();
  cleanupEmptyClusters();
  return anchorCrops.filter((fn) => fn && !activeCrops.has(fn));
}

export interface ZipPhotoRow {
  id: string;
  title: string;
  filename: string;
  original_name: string;
  album_name?: string | null;
  is_private?: number;
}

export function listAllPhotoFilesForZip(options: { hidePrivate: boolean }): ZipPhotoRow[] {
  const visibilitySql = options.hidePrivate ? PUBLIC_PHOTO_FILTER : ACTIVE_PHOTO_FILTER;
  return db
    .prepare(`
      SELECT p.id, p.title, p.filename, p.original_name, a.name AS album_name, p.is_private
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql}
      ORDER BY COALESCE(a.name, ''), COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `)
    .all() as unknown as ZipPhotoRow[];
}

export function listPhotoFilesByIdsForZip(photoIds: string[]): ZipPhotoRow[] {
  const uniqueIds = Array.from(new Set(photoIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return [];
  const rows: ZipPhotoRow[] = [];
  const chunkSize = 400;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const part = db
      .prepare(`
        SELECT p.id, p.title, p.filename, p.original_name, a.name AS album_name, p.is_private
        FROM photos p
        LEFT JOIN albums a ON a.id = p.album_id
        WHERE p.id IN (${placeholders}) AND p.deleted_at IS NULL
        ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
      `)
      .all(...chunk) as unknown as ZipPhotoRow[];
    rows.push(...part);
  }
  return rows;
}

export function listAlbumPhotoFilesForZip(
  albumId: string,
  options: { isOwner: boolean; hidePrivate: boolean }
): { albumName: string; files: ZipPhotoRow[] } | null {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const album = db
    .prepare('SELECT id, name, is_private FROM albums WHERE id = ?')
    .get(albumId) as { id: string; name: string; is_private: number } | undefined;
  if (!album) return null;
  if (album.is_private && !allowPrivate) return null;

  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const files = db
    .prepare(`
      SELECT p.id, p.title, p.filename, p.original_name
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE p.album_id = ? AND ${visibilitySql}
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `)
    .all(albumId) as unknown as ZipPhotoRow[];

  return { albumName: album.name || 'album', files };
}

export function listClusterPhotoFilesForZip(
  clusterId: string,
  options: { isOwner: boolean; hidePrivate: boolean }
): { clusterName: string; files: ZipPhotoRow[] } | null {
  const allowPrivate = options.isOwner && !options.hidePrivate;
  const cluster = db
    .prepare('SELECT id, name, is_hidden FROM subject_clusters WHERE id = ?')
    .get(clusterId) as { id: string; name: string; is_hidden: number } | undefined;
  if (!cluster) return null;
  if (cluster.is_hidden && !options.isOwner) return null;

  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const files = db
    .prepare(`
      SELECT DISTINCT p.id, p.title, p.filename, p.original_name
      FROM subject_detections d
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE d.cluster_id = ? AND ${visibilitySql}
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
    `)
    .all(clusterId) as unknown as ZipPhotoRow[];

  return { clusterName: cluster.name || 'person', files };
}

export function listSharePhotoFilesForZip(
  token: string,
  unlockedTokens: Set<string>
): { title: string; files: ZipPhotoRow[] } | null {
  const share = getShareRow(token);
  if (!share || isShareExpired(share)) return null;
  if (share.allow_download === 0) return null;
  if (share.password_hash && !unlockedTokens.has(token)) return null;

  let title = share.title || 'fyr-share';
  let files: ZipPhotoRow[] = [];

  if (share.kind === 'album' && share.album_id) {
    const album = db
      .prepare('SELECT id, name FROM albums WHERE id = ?')
      .get(share.album_id) as { id: string; name: string } | undefined;
    if (!album) return null;
    title = album.name || title;
    files = db
      .prepare(`
        SELECT id, title, filename, original_name
        FROM photos
        WHERE album_id = ? AND deleted_at IS NULL
        ORDER BY COALESCE(taken_at, created_at) DESC, created_at DESC
      `)
      .all(album.id) as unknown as ZipPhotoRow[];
  } else {
    let ids: string[] = [];
    try {
      ids = JSON.parse(share.photo_ids) as string[];
    } catch {
      ids = [];
    }
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(', ');
      files = db
        .prepare(`
          SELECT id, title, filename, original_name
          FROM photos
          WHERE id IN (${placeholders}) AND deleted_at IS NULL
          ORDER BY COALESCE(taken_at, created_at) DESC, created_at DESC
        `)
        .all(...ids) as unknown as ZipPhotoRow[];
    }
  }

  return { title, files };
}

// ---- Lightweight Analytics (/stats) & Year-in-Review Data ----

export type StatMetric =
  | 'album_view'
  | 'subject_view'
  | 'share_view'
  | 'photo_view'
  | 'download_original'
  | 'download_zip_album'
  | 'download_zip_subject'
  | 'download_zip_share'
  | 'download_zip_all';

const statUpsertStmt = db.prepare(`
  INSERT INTO site_stats_daily (day, metric, target_id, count)
  VALUES (?, ?, ?, 1)
  ON CONFLICT(day, metric, target_id) DO UPDATE SET count = count + 1
`);

export function recordStatEvent(metric: StatMetric, targetId = ''): void {
  try {
    const day = new Date().toISOString().slice(0, 10);
    statUpsertStmt.run(day, metric, (targetId || '').slice(0, 128));
  } catch {
    // Non-blocking analytics — never fail a request
  }
}

export interface YearRecapData {
  year: number;
  siteName: string;
  displayName: string;
  totalPhotos: number;
  albumsCount: number;
  walksCount: number;
  shootingDays: number;
  eventsCount: number;
  charactersCount: number;
  totalLikes: number;
  totalViews: number;
  totalDownloads: number;
  gigapixels: number;
  totalShutterSec: number;
  maxPhotosInDay: number;
  maxIso: number | null;
  fastestShutter: string | null;
  topCamera: string | null;
  topLens: string | null;
  topAperture: string | null;
  topCharacters: Array<{
    id: string;
    name: string;
    photoCount: number;
    coverDetId: string | null;
    cropFilename: string | null;
  }>;
  topDuo: {
    nameA: string;
    nameB: string;
    sharedCount: number;
    photoId: string | null;
    detA: string | null;
    detB: string | null;
  } | null;
  crowdPhoto: {
    photoId: string;
    count: number;
  } | null;
  heroPhotoId: string | null;
  heroPhotoTitle: string;
  heroPhotoLikes: number;
  monthlyCounts: number[]; // length 12 (Jan..Dec)
  candidatePhotos: import('../shared/types.js').RecapPhotoCandidate[];
}

function parseShutterSeconds(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase().replace(/s$|с$/i, '').trim();
  if (!s) return null;
  const frac = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
    return null;
  }
  const n = Number(s.replace(',', '.'));
  if (Number.isFinite(n) && n > 0 && n < 3600) return n;
  return null;
}

function countPhotoSessions(timestamps: string[]): number {
  const times = timestamps
    .map((t) => Date.parse(t))
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);
  if (times.length === 0) return 0;
  let sessions = 1;
  const gapMs = 2 * 60 * 60 * 1000; // 2 hours gap = new walk/session
  for (let i = 1; i < times.length; i += 1) {
    if (times[i] - times[i - 1] > gapMs) sessions += 1;
  }
  return sessions;
}

const STATS_RU_WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] as const;
const STATS_RU_MONTHS_GEN_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;
const STATS_RU_MONTHS_NOM_SHORT = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
] as const;
const STATS_RU_MONTHS_NOM_FULL = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

function formatStatsRuWeekday(ymd: string): string {
  const [yStr, mStr, dStr] = ymd.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ymd;
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return STATS_RU_WEEKDAYS_SHORT[wd] || ymd;
}

function formatStatsRuDayMonth(ymd: string): string {
  const [, mStr, dStr] = ymd.split('-');
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(m) || m < 1 || m > 12 || !Number.isFinite(d)) return ymd;
  return `${d} ${STATS_RU_MONTHS_GEN_SHORT[m - 1]}`;
}

function formatStatsRuMonthShort(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const m = Number(mStr);
  if (!yStr || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  return `${STATS_RU_MONTHS_NOM_SHORT[m - 1]} ${yStr.slice(-2)}`;
}

function formatStatsRuMonthFull(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const m = Number(mStr);
  if (!yStr || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  return `${STATS_RU_MONTHS_NOM_FULL[m - 1]} ${yStr}`;
}

interface MetricBucketAccumulator {
  photo_view: number;
  album_view: number;
  subject_view: number;
  share_view: number;
  download_original: number;
  download_zip_album: number;
  download_zip_subject: number;
  download_zip_share: number;
  download_zip_all: number;
}

function createEmptyMetricBucket(): MetricBucketAccumulator {
  return {
    photo_view: 0,
    album_view: 0,
    subject_view: 0,
    share_view: 0,
    download_original: 0,
    download_zip_album: 0,
    download_zip_subject: 0,
    download_zip_share: 0,
    download_zip_all: 0,
  };
}

function addMetricToBucket(bucket: MetricBucketAccumulator, metric: string, count: number): void {
  if (metric in bucket) {
    bucket[metric as keyof MetricBucketAccumulator] += count;
  }
}

function bucketToBreakdowns(b: MetricBucketAccumulator) {
  const viewsByKind = {
    photos: b.photo_view,
    albums: b.album_view,
    characters: b.subject_view,
    shares: b.share_view,
  };
  const downloadsByKind = {
    originals: b.download_original,
    albumZips: b.download_zip_album,
    characterZips: b.download_zip_subject,
    shareZips: b.download_zip_share,
    allZips: b.download_zip_all,
  };
  const views = viewsByKind.photos + viewsByKind.albums + viewsByKind.characters + viewsByKind.shares;
  const downloads =
    downloadsByKind.originals +
    downloadsByKind.albumZips +
    downloadsByKind.characterZips +
    downloadsByKind.shareZips +
    downloadsByKind.allZips;
  return { views, viewsByKind, downloads, downloadsByKind };
}

export function getSiteStats(): import('../shared/types.js').SiteStatsResponse {
  type StatsPeriodKey = import('../shared/types.js').StatsPeriodKey;
  type StatsPeriodSlice = import('../shared/types.js').StatsPeriodSlice;
  type StatsTimelinePoint = import('../shared/types.js').StatsTimelinePoint;
  type StatsAlbumLeaderItem = import('../shared/types.js').StatsAlbumLeaderItem;
  type StatsCharacterLeaderItem = import('../shared/types.js').StatsCharacterLeaderItem;
  type StatsPhotoLeaderItem = import('../shared/types.js').StatsPhotoLeaderItem;
  type StatsShareLeaderItem = import('../shared/types.js').StatsShareLeaderItem;

  const now = new Date();
  // Match recordStatEvent()'s `new Date().toISOString().slice(0, 10)` (UTC YYYY-MM-DD) 100%
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const utcDay = (daysAgo: number): string =>
    new Date(todayUtcMs - daysAgo * 86_400_000).toISOString().slice(0, 10);

  const today = utcDay(0);
  const yesterday = utcDay(1);
  const since7 = utcDay(6);
  const prevWeekEnd = utcDay(7);
  const prevWeekStart = utcDay(13);
  const since30 = utcDay(29);
  const prevMonthEnd = utcDay(30);
  const prevMonthStart = utcDay(59);

  const curUtcYear = now.getUTCFullYear();
  const curUtcMonth0 = now.getUTCMonth();
  const months18: string[] = [];
  for (let i = 17; i >= 0; i -= 1) {
    const dt = new Date(Date.UTC(curUtcYear, curUtcMonth0 - i, 1));
    months18.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const firstMonthYm = months18[0];
  const currentMonthYm = months18[months18.length - 1];
  const firstMonthDay = `${firstMonthYm}-01`;

  const photoSummary = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN p.is_private = 0 AND (a.id IS NULL OR a.is_private = 0) THEN 1 ELSE 0 END) AS pub,
        SUM(CASE WHEN p.is_private = 1 OR (a.id IS NOT NULL AND a.is_private = 1) THEN 1 ELSE 0 END) AS priv,
        SUM(CASE WHEN p.is_favorite = 1 THEN 1 ELSE 0 END) AS fav
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE p.deleted_at IS NULL
    `)
    .get() as { total: number; pub: number | null; priv: number | null; fav: number | null };

  const totalPhotosAll = Number(photoSummary.total) || 0;

  const totalLikes =
    Number(
      (
        db
          .prepare(`
            SELECT COUNT(*) AS c
            FROM photo_likes l
            INNER JOIN photos p ON p.id = l.photo_id
            WHERE p.deleted_at IS NULL
          `)
          .get() as { c: number }
      ).c
    ) || 0;

  const totalAlbums = Number((db.prepare('SELECT COUNT(*) AS c FROM albums').get() as { c: number }).c) || 0;
  const totalEvents = Number((db.prepare('SELECT COUNT(*) AS c FROM events').get() as { c: number }).c) || 0;

  const charSummary = db
    .prepare(`
      SELECT
        COUNT(DISTINCT sc.id) AS total,
        SUM(CASE WHEN TRIM(sc.name) != '' THEN 1 ELSE 0 END) AS named
      FROM subject_clusters sc
      WHERE EXISTS (
        SELECT 1 FROM subject_detections d
        INNER JOIN photos p ON p.id = d.photo_id
        WHERE d.cluster_id = sc.id AND p.deleted_at IS NULL
      )
    `)
    .get() as { total: number; named: number | null };

  const viewMetricsSql = "('album_view', 'subject_view', 'share_view', 'photo_view')";
  const dlMetricsSql =
    "('download_original', 'download_zip_album', 'download_zip_subject', 'download_zip_share', 'download_zip_all')";

  // 1) Batched 60-day daily metrics (covers day, week, month + previous equal windows + daily timelines)
  const dailyMetricRows = db
    .prepare(`
      SELECT day, metric, SUM(count) AS cnt
      FROM site_stats_daily
      WHERE day >= ? AND day <= ?
      GROUP BY day, metric
    `)
    .all(prevMonthStart, today) as unknown as Array<{ day: string; metric: string; cnt: number }>;

  const dayBucketMap = new Map<string, MetricBucketAccumulator>();
  const bucketDay = createEmptyMetricBucket();
  const bucketPrevDay = createEmptyMetricBucket();
  const bucketWeek = createEmptyMetricBucket();
  const bucketPrevWeek = createEmptyMetricBucket();
  const bucketMonth = createEmptyMetricBucket();
  const bucketPrevMonth = createEmptyMetricBucket();

  for (const r of dailyMetricRows) {
    const cnt = Number(r.cnt) || 0;
    if (cnt <= 0) continue;
    let dbucket = dayBucketMap.get(r.day);
    if (!dbucket) {
      dbucket = createEmptyMetricBucket();
      dayBucketMap.set(r.day, dbucket);
    }
    addMetricToBucket(dbucket, r.metric, cnt);

    if (r.day === today) addMetricToBucket(bucketDay, r.metric, cnt);
    if (r.day === yesterday) addMetricToBucket(bucketPrevDay, r.metric, cnt);
    if (r.day >= since7 && r.day <= today) addMetricToBucket(bucketWeek, r.metric, cnt);
    if (r.day >= prevWeekStart && r.day <= prevWeekEnd) addMetricToBucket(bucketPrevWeek, r.metric, cnt);
    if (r.day >= since30 && r.day <= today) addMetricToBucket(bucketMonth, r.metric, cnt);
    if (r.day >= prevMonthStart && r.day <= prevMonthEnd) addMetricToBucket(bucketPrevMonth, r.metric, cnt);
  }

  // 2) Batched all-time metric totals
  const allMetricRows = db
    .prepare(`
      SELECT metric, SUM(count) AS cnt
      FROM site_stats_daily
      GROUP BY metric
    `)
    .all() as unknown as Array<{ metric: string; cnt: number }>;

  const bucketAll = createEmptyMetricBucket();
  for (const r of allMetricRows) {
    addMetricToBucket(bucketAll, r.metric, Number(r.cnt) || 0);
  }

  const bdDay = bucketToBreakdowns(bucketDay);
  const bdPrevDay = bucketToBreakdowns(bucketPrevDay);
  const bdWeek = bucketToBreakdowns(bucketWeek);
  const bdPrevWeek = bucketToBreakdowns(bucketPrevWeek);
  const bdMonth = bucketToBreakdowns(bucketMonth);
  const bdPrevMonth = bucketToBreakdowns(bucketPrevMonth);
  const bdAll = bucketToBreakdowns(bucketAll);

  // Build legacy dense 30-day timeline
  const dailyActivity: Array<{ day: string; views: number; downloads: number }> = [];
  for (let i = 29; i >= 0; i -= 1) {
    const d = utcDay(i);
    const dbucket = dayBucketMap.get(d);
    const bd = dbucket ? bucketToBreakdowns(dbucket) : { views: 0, downloads: 0 };
    dailyActivity.push({ day: d, views: bd.views, downloads: bd.downloads });
  }

  // 3) Batched 60-day daily likes + 30-day uploaded & taken photo counts
  const dailyLikesRows = db
    .prepare(`
      SELECT substr(l.created_at, 1, 10) AS day, COUNT(*) AS cnt
      FROM photo_likes l
      INNER JOIN photos p ON p.id = l.photo_id
      WHERE p.deleted_at IS NULL
        AND substr(l.created_at, 1, 10) >= ?
        AND substr(l.created_at, 1, 10) <= ?
      GROUP BY day
    `)
    .all(prevMonthStart, today) as unknown as Array<{ day: string; cnt: number }>;
  const likesByDay = new Map<string, number>();
  for (const r of dailyLikesRows) {
    likesByDay.set(r.day, Number(r.cnt) || 0);
  }

  const dailyUploadedRows = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS cnt
      FROM photos
      WHERE deleted_at IS NULL
        AND substr(created_at, 1, 10) >= ?
        AND substr(created_at, 1, 10) <= ?
      GROUP BY day
    `)
    .all(since30, today) as unknown as Array<{ day: string; cnt: number }>;
  const uploadedByDay = new Map<string, number>();
  for (const r of dailyUploadedRows) {
    uploadedByDay.set(r.day, Number(r.cnt) || 0);
  }

  const dailyTakenRows = db
    .prepare(`
      SELECT substr(COALESCE(taken_at, created_at), 1, 10) AS day, COUNT(*) AS cnt
      FROM photos
      WHERE deleted_at IS NULL
        AND substr(COALESCE(taken_at, created_at), 1, 10) >= ?
        AND substr(COALESCE(taken_at, created_at), 1, 10) <= ?
      GROUP BY day
    `)
    .all(since30, today) as unknown as Array<{ day: string; cnt: number }>;
  const takenByDay = new Map<string, number>();
  for (const r of dailyTakenRows) {
    takenByDay.set(r.day, Number(r.cnt) || 0);
  }

  const sumMapDays = (map: Map<string, number>, fromDaysAgo: number, toDaysAgo: number): number => {
    let acc = 0;
    for (let i = fromDaysAgo; i >= toDaysAgo; i -= 1) {
      acc += map.get(utcDay(i)) || 0;
    }
    return acc;
  };

  const computeWindowPulse = (daysCount: number) => {
    let activeDays = 0;
    let peakDay: { day: string; views: number; downloads: number } | null = null;
    for (let i = daysCount - 1; i >= 0; i -= 1) {
      const d = utcDay(i);
      const dbucket = dayBucketMap.get(d);
      const views = dbucket ? bucketToBreakdowns(dbucket).views : 0;
      const downloads = dbucket ? bucketToBreakdowns(dbucket).downloads : 0;
      const uploads = uploadedByDay.get(d) || 0;
      if (views > 0 || downloads > 0 || uploads > 0) {
        activeDays += 1;
      }
      const traffic = views + downloads;
      if (traffic > 0) {
        if (
          !peakDay ||
          traffic > peakDay.views + peakDay.downloads ||
          (traffic === peakDay.views + peakDay.downloads && (views > peakDay.views || d > peakDay.day))
        ) {
          peakDay = { day: d, views, downloads };
        }
      }
    }
    return { activeDays, peakDay };
  };

  const pulseDay = computeWindowPulse(1);
  const pulseWeek = computeWindowPulse(7);
  const pulseMonth = computeWindowPulse(30);

  const allActiveDays =
    Number(
      (
        db
          .prepare(`
            SELECT COUNT(*) AS c FROM (
              SELECT day AS d
              FROM site_stats_daily
              WHERE count > 0
                AND (metric IN ${viewMetricsSql} OR metric IN ${dlMetricsSql})
              GROUP BY day
              HAVING SUM(count) > 0
              UNION
              SELECT substr(created_at, 1, 10) AS d
              FROM photos
              WHERE deleted_at IS NULL AND created_at IS NOT NULL AND length(created_at) >= 10
            )
          `)
          .get() as { c: number }
      ).c
    ) || 0;

  const allPeakRow = db
    .prepare(`
      SELECT
        day,
        SUM(CASE WHEN metric IN ${viewMetricsSql} THEN count ELSE 0 END) AS views,
        SUM(CASE WHEN metric IN ${dlMetricsSql} THEN count ELSE 0 END) AS downloads
      FROM site_stats_daily
      GROUP BY day
      HAVING (views + downloads) > 0
      ORDER BY (views + downloads) DESC, views DESC, day DESC
      LIMIT 1
    `)
    .get() as { day: string; views: number; downloads: number } | undefined;

  const allPeakDay = allPeakRow
    ? {
        day: allPeakRow.day,
        views: Number(allPeakRow.views) || 0,
        downloads: Number(allPeakRow.downloads) || 0,
      }
    : null;

  // 4) 18-month monthly aggregates for `periods.all.timeline`
  const monthlyStatsRows = db
    .prepare(`
      SELECT
        substr(day, 1, 7) AS ym,
        SUM(CASE WHEN metric IN ${viewMetricsSql} THEN count ELSE 0 END) AS views,
        SUM(CASE WHEN metric IN ${dlMetricsSql} THEN count ELSE 0 END) AS downloads
      FROM site_stats_daily
      WHERE day >= ? AND day <= ?
      GROUP BY ym
    `)
    .all(firstMonthDay, today) as unknown as Array<{ ym: string; views: number; downloads: number }>;
  const monthlyTrafficMap = new Map<string, { views: number; downloads: number }>();
  for (const r of monthlyStatsRows) {
    monthlyTrafficMap.set(r.ym, {
      views: Number(r.views) || 0,
      downloads: Number(r.downloads) || 0,
    });
  }

  const monthlyLikesRows = db
    .prepare(`
      SELECT substr(l.created_at, 1, 7) AS ym, COUNT(*) AS cnt
      FROM photo_likes l
      INNER JOIN photos p ON p.id = l.photo_id
      WHERE p.deleted_at IS NULL
        AND substr(l.created_at, 1, 7) >= ?
        AND substr(l.created_at, 1, 7) <= ?
      GROUP BY ym
    `)
    .all(firstMonthYm, currentMonthYm) as unknown as Array<{ ym: string; cnt: number }>;
  const monthlyLikesMap = new Map<string, number>();
  for (const r of monthlyLikesRows) {
    monthlyLikesMap.set(r.ym, Number(r.cnt) || 0);
  }

  const monthlyPhotos18Rows = db
    .prepare(`
      SELECT substr(COALESCE(taken_at, created_at), 1, 7) AS ym, COUNT(*) AS cnt
      FROM photos
      WHERE deleted_at IS NULL
        AND substr(COALESCE(taken_at, created_at), 1, 7) >= ?
        AND substr(COALESCE(taken_at, created_at), 1, 7) <= ?
      GROUP BY ym
    `)
    .all(firstMonthYm, currentMonthYm) as unknown as Array<{ ym: string; cnt: number }>;
  const monthlyPhotos18Map = new Map<string, number>();
  for (const r of monthlyPhotos18Rows) {
    monthlyPhotos18Map.set(r.ym, Number(r.cnt) || 0);
  }

  const buildDailyPoint = (daysAgo: number, mode: 'day' | 'week' | 'month'): StatsTimelinePoint => {
    const d = utcDay(daysAgo);
    const dbucket = dayBucketMap.get(d);
    const bd = dbucket ? bucketToBreakdowns(dbucket) : { views: 0, downloads: 0 };
    const wd = formatStatsRuWeekday(d);
    const dm = formatStatsRuDayMonth(d);
    let label = dm;
    let sublabel = wd;
    if (mode === 'day') {
      label = daysAgo === 0 ? 'Сегодня' : daysAgo === 1 ? 'Вчера' : wd;
      sublabel = dm;
    } else if (mode === 'week') {
      label = wd;
      sublabel = dm;
    }
    return {
      key: d,
      label,
      sublabel,
      views: bd.views,
      downloads: bd.downloads,
      likes: likesByDay.get(d) || 0,
      photos: uploadedByDay.get(d) || 0,
      isCurrent: daysAgo === 0,
    };
  };

  const dayTimeline: StatsTimelinePoint[] = [];
  const weekTimeline: StatsTimelinePoint[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    dayTimeline.push(buildDailyPoint(i, 'day'));
    weekTimeline.push(buildDailyPoint(i, 'week'));
  }

  const monthTimeline: StatsTimelinePoint[] = [];
  for (let i = 29; i >= 0; i -= 1) {
    monthTimeline.push(buildDailyPoint(i, 'month'));
  }

  const allTimeline: StatsTimelinePoint[] = months18.map((ym, idx) => {
    const tr = monthlyTrafficMap.get(ym);
    return {
      key: ym,
      label: formatStatsRuMonthShort(ym),
      sublabel: formatStatsRuMonthFull(ym),
      views: tr?.views || 0,
      downloads: tr?.downloads || 0,
      likes: monthlyLikesMap.get(ym) || 0,
      photos: monthlyPhotos18Map.get(ym) || 0,
      isCurrent: idx === months18.length - 1,
    };
  });

  // Available years from photos
  const yearRows = db
    .prepare(`
      SELECT DISTINCT substr(COALESCE(taken_at, created_at), 1, 4) AS y
      FROM photos
      WHERE deleted_at IS NULL AND COALESCE(taken_at, created_at) IS NOT NULL
      ORDER BY y DESC
    `)
    .all() as unknown as Array<{ y: string }>;
  const availableYears = yearRows
    .map((r) => Number(r.y))
    .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2100);
  const currentYear = now.getUTCFullYear();
  if (!availableYears.includes(currentYear)) {
    availableYears.unshift(currentYear);
  }

  // 5) Single batched target stats pass across day / week / month / all for albums, characters, and shares
  type WindowQuad = { day: number; week: number; month: number; all: number };
  const emptyQuad = (): WindowQuad => ({ day: 0, week: 0, month: 0, all: 0 });
  type TargetTraffic = { views: WindowQuad; downloads: WindowQuad };

  const albumTraffic = new Map<string, TargetTraffic>();
  const charTraffic = new Map<string, TargetTraffic>();
  const shareTraffic = new Map<string, TargetTraffic>();

  const ensureTraffic = (map: Map<string, TargetTraffic>, id: string): TargetTraffic => {
    let entry = map.get(id);
    if (!entry) {
      entry = { views: emptyQuad(), downloads: emptyQuad() };
      map.set(id, entry);
    }
    return entry;
  };

  const targetMetricRows = db
    .prepare(`
      SELECT
        metric,
        target_id,
        SUM(CASE WHEN day = ? THEN count ELSE 0 END) AS cDay,
        SUM(CASE WHEN day >= ? AND day <= ? THEN count ELSE 0 END) AS cWeek,
        SUM(CASE WHEN day >= ? AND day <= ? THEN count ELSE 0 END) AS cMonth,
        SUM(count) AS cAll
      FROM site_stats_daily
      WHERE target_id != ''
        AND metric IN (
          'album_view', 'download_zip_album',
          'subject_view', 'download_zip_subject',
          'share_view', 'download_zip_share'
        )
      GROUP BY metric, target_id
    `)
    .all(today, since7, today, since30, today) as unknown as Array<{
    metric: string;
    target_id: string;
    cDay: number;
    cWeek: number;
    cMonth: number;
    cAll: number;
  }>;

  for (const r of targetMetricRows) {
    const q: WindowQuad = {
      day: Number(r.cDay) || 0,
      week: Number(r.cWeek) || 0,
      month: Number(r.cMonth) || 0,
      all: Number(r.cAll) || 0,
    };
    if (r.metric === 'album_view') {
      ensureTraffic(albumTraffic, r.target_id).views = q;
    } else if (r.metric === 'download_zip_album') {
      ensureTraffic(albumTraffic, r.target_id).downloads = q;
    } else if (r.metric === 'subject_view') {
      ensureTraffic(charTraffic, r.target_id).views = q;
    } else if (r.metric === 'download_zip_subject') {
      ensureTraffic(charTraffic, r.target_id).downloads = q;
    } else if (r.metric === 'share_view') {
      ensureTraffic(shareTraffic, r.target_id).views = q;
    } else if (r.metric === 'download_zip_share') {
      ensureTraffic(shareTraffic, r.target_id).downloads = q;
    }
  }

  // Albums base metadata (single query, fixed /api/media/thumb/:id URLs)
  const albumMetaRows = db
    .prepare(`
      SELECT
        a.id,
        a.name,
        (SELECT COUNT(*) FROM photos p WHERE p.album_id = a.id AND p.deleted_at IS NULL) AS photoCount,
        COALESCE(
          (SELECT p.id FROM photos p WHERE p.id = a.cover_photo_id AND p.deleted_at IS NULL LIMIT 1),
          (
            SELECT p.id FROM photos p WHERE p.album_id = a.id AND p.deleted_at IS NULL
            ORDER BY COALESCE(p.taken_at, p.created_at) DESC LIMIT 1
          )
        ) AS coverPhotoId
      FROM albums a
    `)
    .all() as unknown as Array<{
    id: string;
    name: string;
    photoCount: number;
    coverPhotoId: string | null;
  }>;

  const rankAlbumsForPeriod = (period: StatsPeriodKey, limit: number): StatsAlbumLeaderItem[] => {
    const requireActivity = period !== 'all';
    const items: StatsAlbumLeaderItem[] = [];
    for (const a of albumMetaRows) {
      const tr = albumTraffic.get(a.id);
      const views = tr ? tr.views[period] : 0;
      const downloads = tr ? tr.downloads[period] : 0;
      if (requireActivity && views + downloads <= 0) continue;
      items.push({
        id: a.id,
        name: a.name,
        photoCount: Number(a.photoCount) || 0,
        views,
        downloads,
        coverUrl: a.coverPhotoId ? `/api/media/thumb/${encodeURIComponent(a.coverPhotoId)}` : null,
      });
    }
    items.sort((x, y) => {
      const scoreDiff = y.views + y.downloads * 3 - (x.views + x.downloads * 3);
      if (scoreDiff !== 0) return scoreDiff;
      return y.photoCount - x.photoCount;
    });
    return items.slice(0, limit);
  };

  const topAlbumsLegacy = rankAlbumsForPeriod('all', 10);

  // Characters base metadata (single query, visible clusters only)
  const charMetaRows = db
    .prepare(`
      SELECT
        sc.id,
        sc.name,
        COUNT(DISTINCT d.photo_id) AS photoCount,
        COALESCE(
          (
            SELECT d2.id
            FROM subject_detections d2
            INNER JOIN photos p2 ON p2.id = d2.photo_id
            WHERE d2.id = sc.cover_detection_id AND p2.deleted_at IS NULL
            LIMIT 1
          ),
          MIN(d.id)
        ) AS coverDetId
      FROM subject_clusters sc
      INNER JOIN subject_detections d ON d.cluster_id = sc.id
      INNER JOIN photos p ON p.id = d.photo_id AND p.deleted_at IS NULL
      WHERE sc.is_hidden = 0
      GROUP BY sc.id
    `)
    .all() as unknown as Array<{
    id: string;
    name: string;
    photoCount: number;
    coverDetId: string | null;
  }>;

  const rankCharactersForPeriod = (period: StatsPeriodKey, limit: number): StatsCharacterLeaderItem[] => {
    const requireActivity = period !== 'all';
    const items: StatsCharacterLeaderItem[] = [];
    for (const c of charMetaRows) {
      const tr = charTraffic.get(c.id);
      const views = tr ? tr.views[period] : 0;
      const downloads = tr ? tr.downloads[period] : 0;
      if (requireActivity && views + downloads <= 0) continue;
      items.push({
        id: c.id,
        name: c.name?.trim() || 'Без имени',
        photoCount: Number(c.photoCount) || 0,
        views,
        downloads,
        coverCropUrl: c.coverDetId ? `/api/media/crops/${encodeURIComponent(c.coverDetId)}` : '',
      });
    }
    items.sort((x, y) => {
      const scoreDiff = y.views + y.downloads * 3 - (x.views + x.downloads * 3);
      if (scoreDiff !== 0) return scoreDiff;
      return y.photoCount - x.photoCount;
    });
    return items.slice(0, limit);
  };

  const topCharactersAll12 = rankCharactersForPeriod('all', 12);

  // Shares base metadata (single query)
  const shareMetaRows = db
    .prepare(`
      SELECT token, title, kind, created_at
      FROM shares
    `)
    .all() as unknown as Array<{
    token: string;
    title: string;
    kind: string;
    created_at: string;
  }>;

  const rankSharesForPeriod = (period: StatsPeriodKey, limit: number): StatsShareLeaderItem[] => {
    const requireActivity = period !== 'all';
    const items: Array<StatsShareLeaderItem & { createdAt: string }> = [];
    for (const sh of shareMetaRows) {
      const tr = shareTraffic.get(sh.token);
      const views = tr ? tr.views[period] : 0;
      const downloads = tr ? tr.downloads[period] : 0;
      if (requireActivity && views + downloads <= 0) continue;
      items.push({
        token: sh.token,
        title: sh.title,
        kind: sh.kind,
        views,
        downloads,
        createdAt: sh.created_at || '',
      });
    }
    items.sort((x, y) => {
      const scoreDiff = y.views + y.downloads * 3 - (x.views + x.downloads * 3);
      if (scoreDiff !== 0) return scoreDiff;
      return y.createdAt.localeCompare(x.createdAt);
    });
    return items.slice(0, limit).map(({ token, title, kind, views, downloads }) => ({
      token,
      title,
      kind,
      views,
      downloads,
    }));
  };

  const topSharesLegacy = rankSharesForPeriod('all', 8);

  // 6) Batched top photos across day / week / month / all (combining photo_view, download_original, and photo_likes)
  interface PhotoCandidateEntry {
    id: string;
    title: string;
    createdAt: string;
    isFavorite: number;
    views: WindowQuad;
    downloads: WindowQuad;
    likes: WindowQuad;
  }

  const photoCandMap = new Map<string, PhotoCandidateEntry>();
  const ensurePhotoCand = (
    id: string,
    title: string,
    createdAt: string,
    isFavorite = 0
  ): PhotoCandidateEntry => {
    let entry = photoCandMap.get(id);
    if (!entry) {
      entry = {
        id,
        title: title?.trim() || 'Без названия',
        createdAt: createdAt || '',
        isFavorite,
        views: emptyQuad(),
        downloads: emptyQuad(),
        likes: emptyQuad(),
      };
      photoCandMap.set(id, entry);
    }
    return entry;
  };

  const photoStatRows = db
    .prepare(`
      SELECT
        p.id,
        p.title,
        p.created_at,
        p.is_favorite,
        SUM(CASE WHEN s.metric = 'photo_view' AND s.day = ? THEN s.count ELSE 0 END) AS vDay,
        SUM(CASE WHEN s.metric = 'download_original' AND s.day = ? THEN s.count ELSE 0 END) AS dDay,
        SUM(CASE WHEN s.metric = 'photo_view' AND s.day >= ? AND s.day <= ? THEN s.count ELSE 0 END) AS vWeek,
        SUM(CASE WHEN s.metric = 'download_original' AND s.day >= ? AND s.day <= ? THEN s.count ELSE 0 END) AS dWeek,
        SUM(CASE WHEN s.metric = 'photo_view' AND s.day >= ? AND s.day <= ? THEN s.count ELSE 0 END) AS vMonth,
        SUM(CASE WHEN s.metric = 'download_original' AND s.day >= ? AND s.day <= ? THEN s.count ELSE 0 END) AS dMonth,
        SUM(CASE WHEN s.metric = 'photo_view' THEN s.count ELSE 0 END) AS vAll,
        SUM(CASE WHEN s.metric = 'download_original' THEN s.count ELSE 0 END) AS dAll
      FROM site_stats_daily s
      INNER JOIN photos p ON p.id = s.target_id
      WHERE s.metric IN ('photo_view', 'download_original')
        AND s.target_id != ''
        AND p.deleted_at IS NULL
      GROUP BY p.id
    `)
    .all(today, today, since7, today, since7, today, since30, today, since30, today) as unknown as Array<{
    id: string;
    title: string;
    created_at: string;
    is_favorite: number;
    vDay: number;
    dDay: number;
    vWeek: number;
    dWeek: number;
    vMonth: number;
    dMonth: number;
    vAll: number;
    dAll: number;
  }>;

  for (const r of photoStatRows) {
    const entry = ensurePhotoCand(r.id, r.title, r.created_at, Number(r.is_favorite) || 0);
    entry.views = {
      day: Number(r.vDay) || 0,
      week: Number(r.vWeek) || 0,
      month: Number(r.vMonth) || 0,
      all: Number(r.vAll) || 0,
    };
    entry.downloads = {
      day: Number(r.dDay) || 0,
      week: Number(r.dWeek) || 0,
      month: Number(r.dMonth) || 0,
      all: Number(r.dAll) || 0,
    };
  }

  const photoLikeStatRows = db
    .prepare(`
      SELECT
        p.id,
        p.title,
        p.created_at,
        p.is_favorite,
        SUM(CASE WHEN substr(l.created_at, 1, 10) = ? THEN 1 ELSE 0 END) AS lDay,
        SUM(CASE WHEN substr(l.created_at, 1, 10) >= ? AND substr(l.created_at, 1, 10) <= ? THEN 1 ELSE 0 END) AS lWeek,
        SUM(CASE WHEN substr(l.created_at, 1, 10) >= ? AND substr(l.created_at, 1, 10) <= ? THEN 1 ELSE 0 END) AS lMonth,
        COUNT(*) AS lAll
      FROM photo_likes l
      INNER JOIN photos p ON p.id = l.photo_id
      WHERE p.deleted_at IS NULL
      GROUP BY p.id
    `)
    .all(today, since7, today, since30, today) as unknown as Array<{
    id: string;
    title: string;
    created_at: string;
    is_favorite: number;
    lDay: number;
    lWeek: number;
    lMonth: number;
    lAll: number;
  }>;

  for (const r of photoLikeStatRows) {
    const entry = ensurePhotoCand(r.id, r.title, r.created_at, Number(r.is_favorite) || 0);
    entry.likes = {
      day: Number(r.lDay) || 0,
      week: Number(r.lWeek) || 0,
      month: Number(r.lMonth) || 0,
      all: Number(r.lAll) || 0,
    };
  }

  if (photoCandMap.size < 8) {
    const fallbackPhotoRows = db
      .prepare(`
        SELECT id, title, created_at, is_favorite
        FROM photos
        WHERE deleted_at IS NULL
        ORDER BY is_favorite DESC, created_at DESC
        LIMIT 16
      `)
      .all() as unknown as Array<{ id: string; title: string; created_at: string; is_favorite: number }>;
    for (const r of fallbackPhotoRows) {
      ensurePhotoCand(r.id, r.title, r.created_at, Number(r.is_favorite) || 0);
    }
  }

  const rankPhotosForPeriod = (period: StatsPeriodKey, limit: number): StatsPhotoLeaderItem[] => {
    const requireActivity = period !== 'all';
    const scored: Array<{
      item: StatsPhotoLeaderItem;
      score: number;
      isFavorite: number;
      createdAt: string;
    }> = [];
    for (const entry of photoCandMap.values()) {
      const views = entry.views[period];
      const downloads = entry.downloads[period];
      const likes = entry.likes[period];
      if (requireActivity && views + downloads + likes <= 0) continue;
      const score = views + downloads * 3 + likes * 2;
      scored.push({
        item: {
          id: entry.id,
          title: entry.title,
          thumbUrl: `/api/media/thumb/${encodeURIComponent(entry.id)}`,
          views,
          downloads,
          likes,
        },
        score,
        isFavorite: entry.isFavorite,
        createdAt: entry.createdAt,
      });
    }
    scored.sort((x, y) => {
      if (y.score !== x.score) return y.score - x.score;
      if (y.item.likes !== x.item.likes) return y.item.likes - x.item.likes;
      if (y.item.views !== x.item.views) return y.item.views - x.item.views;
      if (y.isFavorite !== x.isFavorite) return y.isFavorite - x.isFavorite;
      return y.createdAt.localeCompare(x.createdAt);
    });
    return scored.slice(0, limit).map((s) => s.item);
  };

  // Legacy topLikedPhotos (fixed /api/media/thumb/:id URLs)
  const topLikedPhotos = [...photoLikeStatRows]
    .sort((a, b) => {
      const diff = (Number(b.lAll) || 0) - (Number(a.lAll) || 0);
      if (diff !== 0) return diff;
      return (b.created_at || '').localeCompare(a.created_at || '');
    })
    .slice(0, 10)
    .map((r) => ({
      id: r.id,
      title: r.title?.trim() || 'Без названия',
      likesCount: Number(r.lAll) || 0,
      thumbUrl: `/api/media/thumb/${encodeURIComponent(r.id)}`,
    }));

  // EXIF breakdowns
  const cameras = db
    .prepare(`
      SELECT TRIM(camera) AS name, COUNT(*) AS count
      FROM photos
      WHERE deleted_at IS NULL AND camera IS NOT NULL AND TRIM(camera) != ''
      GROUP BY TRIM(camera)
      ORDER BY count DESC
      LIMIT 8
    `)
    .all() as unknown as Array<{ name: string; count: number }>;

  const lenses = db
    .prepare(`
      SELECT TRIM(lens) AS name, COUNT(*) AS count
      FROM photos
      WHERE deleted_at IS NULL AND lens IS NOT NULL AND TRIM(lens) != ''
      GROUP BY TRIM(lens)
      ORDER BY count DESC
      LIMIT 10
    `)
    .all() as unknown as Array<{ name: string; count: number }>;

  const focalLengths = db
    .prepare(`
      SELECT TRIM(focal_length) AS label, COUNT(*) AS count
      FROM photos
      WHERE deleted_at IS NULL AND focal_length IS NOT NULL AND TRIM(focal_length) != ''
      GROUP BY TRIM(focal_length)
      ORDER BY count DESC
      LIMIT 10
    `)
    .all() as unknown as Array<{ label: string; count: number }>;

  const isoRows = db
    .prepare(`
      SELECT
        CASE
          WHEN iso <= 200 THEN 'ISO ≤ 200'
          WHEN iso <= 800 THEN 'ISO 201–800'
          WHEN iso <= 3200 THEN 'ISO 801–3200'
          WHEN iso <= 6400 THEN 'ISO 3201–6400'
          ELSE 'ISO 6400+'
        END AS label,
        CASE
          WHEN iso <= 200 THEN 1
          WHEN iso <= 800 THEN 2
          WHEN iso <= 3200 THEN 3
          WHEN iso <= 6400 THEN 4
          ELSE 5
        END AS ord,
        COUNT(*) AS count
      FROM photos
      WHERE deleted_at IS NULL AND iso IS NOT NULL AND iso > 0
      GROUP BY label, ord
      ORDER BY ord ASC
    `)
    .all() as unknown as Array<{ label: string; count: number }>;

  const monthlyPhotos = (
    db
      .prepare(`
        SELECT substr(COALESCE(taken_at, created_at), 1, 7) AS month, COUNT(*) AS count
        FROM photos
        WHERE deleted_at IS NULL AND COALESCE(taken_at, created_at) IS NOT NULL
        GROUP BY month
        ORDER BY month DESC
        LIMIT 18
      `)
      .all() as unknown as Array<{ month: string; count: number }>
  ).reverse();

  const periods: Record<StatsPeriodKey, StatsPeriodSlice> = {
    day: {
      period: 'day',
      views: bdDay.views,
      prevViews: bdPrevDay.views,
      viewsByKind: bdDay.viewsByKind,
      downloads: bdDay.downloads,
      prevDownloads: bdPrevDay.downloads,
      downloadsByKind: bdDay.downloadsByKind,
      likes: likesByDay.get(today) || 0,
      prevLikes: likesByDay.get(yesterday) || 0,
      uploadedPhotos: uploadedByDay.get(today) || 0,
      takenPhotos: takenByDay.get(today) || 0,
      activeDays: pulseDay.activeDays,
      peakDay: pulseDay.peakDay,
      timeline: dayTimeline,
      topAlbums: rankAlbumsForPeriod('day', 8),
      topCharacters: rankCharactersForPeriod('day', 10),
      topPhotos: rankPhotosForPeriod('day', 8),
      topShares: rankSharesForPeriod('day', 6),
    },
    week: {
      period: 'week',
      views: bdWeek.views,
      prevViews: bdPrevWeek.views,
      viewsByKind: bdWeek.viewsByKind,
      downloads: bdWeek.downloads,
      prevDownloads: bdPrevWeek.downloads,
      downloadsByKind: bdWeek.downloadsByKind,
      likes: sumMapDays(likesByDay, 6, 0),
      prevLikes: sumMapDays(likesByDay, 13, 7),
      uploadedPhotos: sumMapDays(uploadedByDay, 6, 0),
      takenPhotos: sumMapDays(takenByDay, 6, 0),
      activeDays: pulseWeek.activeDays,
      peakDay: pulseWeek.peakDay,
      timeline: weekTimeline,
      topAlbums: rankAlbumsForPeriod('week', 8),
      topCharacters: rankCharactersForPeriod('week', 10),
      topPhotos: rankPhotosForPeriod('week', 8),
      topShares: rankSharesForPeriod('week', 6),
    },
    month: {
      period: 'month',
      views: bdMonth.views,
      prevViews: bdPrevMonth.views,
      viewsByKind: bdMonth.viewsByKind,
      downloads: bdMonth.downloads,
      prevDownloads: bdPrevMonth.downloads,
      downloadsByKind: bdMonth.downloadsByKind,
      likes: sumMapDays(likesByDay, 29, 0),
      prevLikes: sumMapDays(likesByDay, 59, 30),
      uploadedPhotos: sumMapDays(uploadedByDay, 29, 0),
      takenPhotos: sumMapDays(takenByDay, 29, 0),
      activeDays: pulseMonth.activeDays,
      peakDay: pulseMonth.peakDay,
      timeline: monthTimeline,
      topAlbums: rankAlbumsForPeriod('month', 8),
      topCharacters: rankCharactersForPeriod('month', 10),
      topPhotos: rankPhotosForPeriod('month', 8),
      topShares: rankSharesForPeriod('month', 6),
    },
    all: {
      period: 'all',
      views: bdAll.views,
      prevViews: null,
      viewsByKind: bdAll.viewsByKind,
      downloads: bdAll.downloads,
      prevDownloads: null,
      downloadsByKind: bdAll.downloadsByKind,
      likes: totalLikes,
      prevLikes: null,
      uploadedPhotos: totalPhotosAll,
      takenPhotos: totalPhotosAll,
      activeDays: allActiveDays,
      peakDay: allPeakDay,
      timeline: allTimeline,
      topAlbums: topAlbumsLegacy.slice(0, 8),
      topCharacters: topCharactersAll12,
      topPhotos: rankPhotosForPeriod('all', 8),
      topShares: topSharesLegacy.slice(0, 6),
    },
  };

  return {
    generatedAt: now.toISOString(),
    summary: {
      totalPhotos: totalPhotosAll,
      publicPhotos: Number(photoSummary.pub) || 0,
      privatePhotos: Number(photoSummary.priv) || 0,
      favoritePhotos: Number(photoSummary.fav) || 0,
      totalLikes,
      totalAlbums,
      totalCharacters: Number(charSummary.total) || 0,
      namedCharacters: Number(charSummary.named) || 0,
      totalEvents,
      totalViews30d: bdMonth.views,
      totalViewsAll: bdAll.views,
      totalDownloads30d: bdMonth.downloads,
      totalDownloadsAll: bdAll.downloads,
    },
    availableYears,
    dailyActivity,
    topAlbums: topAlbumsLegacy,
    topCharacters: topCharactersAll12,
    topShares: topSharesLegacy,
    exif: {
      cameras,
      lenses,
      focalLengths,
      isoBuckets: isoRows.map(({ label, count }) => ({ label, count })),
    },
    monthlyPhotos,
    topLikedPhotos,
    periods,
  };
}

export function getYearRecapData(year: number, opts: { includePrivate?: boolean } = {}): YearRecapData {
  const about = getAboutProfile();
  const likePrefix = `${year}-%`;
  const visSql = opts.includePrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const basePhotoRows = db
    .prepare(`
      SELECT
        p.id, p.title, p.album_id, p.width, p.height,
        p.camera, p.lens, p.focal_length, p.aperture, p.shutter_speed, p.iso,
        p.taken_at, p.created_at, p.is_favorite,
        (SELECT COUNT(DISTINCT d.cluster_id) FROM subject_detections d WHERE d.photo_id = p.id) AS subject_count
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC
    `)
    .all(likePrefix) as unknown as Array<{
    id: string;
    title: string;
    album_id: string | null;
    width: number;
    height: number;
    camera: string | null;
    lens: string | null;
    focal_length: string | null;
    aperture: string | null;
    shutter_speed: string | null;
    iso: number | null;
    taken_at: string | null;
    created_at: string;
    is_favorite: number;
    subject_count: number;
  }>;

  const totalPhotos = basePhotoRows.length;
  const distinctAlbumIds = new Set<string>();
  const dayCounts = new Map<string, number>();
  const cameraCounts = new Map<string, number>();
  const lensCounts = new Map<string, number>();
  const apertureCounts = new Map<string, number>();
  const timestamps: string[] = [];
  let totalPixels = 0;
  let totalShutterSec = 0;
  let maxIso: number | null = null;
  let fastestShutterSec = Infinity;
  let fastestShutter: string | null = null;
  const monthlyCounts = Array.from({ length: 12 }, () => 0);

  for (const r of basePhotoRows) {
    if (r.album_id) distinctAlbumIds.add(r.album_id);
    const ts = r.taken_at || r.created_at;
    if (ts) {
      timestamps.push(ts);
      const day = ts.slice(0, 10);
      dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
      const mIdx = Number(ts.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) monthlyCounts[mIdx] += 1;
    }
    if (r.width > 0 && r.height > 0) totalPixels += r.width * r.height;
    if (r.camera?.trim()) cameraCounts.set(r.camera.trim(), (cameraCounts.get(r.camera.trim()) || 0) + 1);
    if (r.lens?.trim()) lensCounts.set(r.lens.trim(), (lensCounts.get(r.lens.trim()) || 0) + 1);
    if (r.aperture?.trim()) apertureCounts.set(r.aperture.trim(), (apertureCounts.get(r.aperture.trim()) || 0) + 1);
    if (typeof r.iso === 'number' && r.iso > 0) {
      if (maxIso === null || r.iso > maxIso) maxIso = r.iso;
    }
    const sec = parseShutterSeconds(r.shutter_speed);
    if (sec !== null) {
      totalShutterSec += sec;
      if (sec < fastestShutterSec) {
        fastestShutterSec = sec;
        fastestShutter = r.shutter_speed!.trim();
      }
    }
  }

  const topOf = (map: Map<string, number>): string | null => {
    let best: string | null = null;
    let bestC = 0;
    for (const [k, c] of map) {
      if (c > bestC) {
        best = k;
        bestC = c;
      }
    }
    return best;
  };

  const albumsCount = distinctAlbumIds.size;
  const sessionWalks = countPhotoSessions(timestamps);
  const walksCount = Math.max(albumsCount, sessionWalks);
  let maxPhotosInDay = 0;
  for (const c of dayCounts.values()) {
    if (c > maxPhotosInDay) maxPhotosInDay = c;
  }

  const eventsCount = (
    db.prepare('SELECT COUNT(*) AS c FROM events WHERE start_date LIKE ?').get(likePrefix) as { c: number }
  ).c;

  const namedCharactersCount = (
    db
      .prepare(`
        SELECT COUNT(DISTINCT d.cluster_id) AS c
        FROM subject_detections d
        INNER JOIN subject_clusters sc ON sc.id = d.cluster_id
        INNER JOIN photos p ON p.id = d.photo_id
        LEFT JOIN albums a ON a.id = p.album_id
        WHERE ${visSql} AND sc.is_hidden = 0 AND TRIM(sc.name) != '' AND COALESCE(p.taken_at, p.created_at) LIKE ?
      `)
      .get(likePrefix) as { c: number }
  ).c;

  // Prefer named characters so random 1-photo unnamed background detections don't inflate the count;
  // fall back to multi-photo clusters (>= 2 photos) if fewer than 3 characters are named
  const charactersCount =
    namedCharactersCount >= 3
      ? namedCharactersCount
      : (
          db
            .prepare(`
              SELECT COUNT(*) AS c FROM (
                SELECT d.cluster_id
                FROM subject_detections d
                INNER JOIN subject_clusters sc ON sc.id = d.cluster_id
                INNER JOIN photos p ON p.id = d.photo_id
                LEFT JOIN albums a ON a.id = p.album_id
                WHERE ${visSql} AND sc.is_hidden = 0 AND COALESCE(p.taken_at, p.created_at) LIKE ?
                GROUP BY d.cluster_id
                HAVING COUNT(DISTINCT d.photo_id) >= 2
              )
            `)
            .get(likePrefix) as { c: number }
        ).c;

  const totalLikes = (
    db
      .prepare(`
        SELECT COUNT(*) AS c
        FROM photo_likes l
        INNER JOIN photos p ON p.id = l.photo_id
        LEFT JOIN albums a ON a.id = p.album_id
        WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      `)
      .get(likePrefix) as { c: number }
  ).c;

  const viewMetricsSql = "('album_view', 'subject_view', 'share_view', 'photo_view')";
  const dlMetricsSql =
    "('download_original', 'download_zip_album', 'download_zip_subject', 'download_zip_share', 'download_zip_all')";

  const statsRow = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN metric IN ${viewMetricsSql} THEN count ELSE 0 END), 0) AS views,
        COALESCE(SUM(CASE WHEN metric IN ${dlMetricsSql} THEN count ELSE 0 END), 0) AS downloads
      FROM site_stats_daily
      WHERE day LIKE ?
    `)
    .get(likePrefix) as { views: number; downloads: number };

  const topCharRows = db
    .prepare(`
      SELECT
        sc.id,
        sc.name,
        COUNT(DISTINCT d.photo_id) AS photoCount,
        COALESCE(sc.cover_detection_id, MIN(d.id)) AS coverDetId
      FROM subject_detections d
      INNER JOIN subject_clusters sc ON sc.id = d.cluster_id
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND sc.is_hidden = 0 AND COALESCE(p.taken_at, p.created_at) LIKE ?
      GROUP BY sc.id
      ORDER BY (CASE WHEN TRIM(sc.name) != '' THEN 1 ELSE 0 END) DESC, photoCount DESC
      LIMIT 5
    `)
    .all(likePrefix) as unknown as Array<{
    id: string;
    name: string;
    photoCount: number;
    coverDetId: string | null;
  }>;

  const cropLookupStmt = db.prepare('SELECT crop_filename FROM subject_detections WHERE id = ? LIMIT 1');
  const resolvedTopChars = topCharRows.map((r) => {
    const det = r.coverDetId
      ? (cropLookupStmt.get(r.coverDetId) as { crop_filename: string } | undefined)
      : undefined;
    return {
      id: r.id,
      name: r.name?.trim() || 'Персонаж',
      photoCount: r.photoCount,
      coverDetId: r.coverDetId || null,
      cropFilename: det?.crop_filename || null,
    };
  });

  // Top duo of the year (2 distinct visible clusters appearing together on the most photos)
  const duoRow = db
    .prepare(`
      SELECT
        d1.cluster_id AS c1,
        d2.cluster_id AS c2,
        sc1.name AS name1,
        sc2.name AS name2,
        COALESCE(sc1.cover_detection_id, MIN(d1.id)) AS det1,
        COALESCE(sc2.cover_detection_id, MIN(d2.id)) AS det2,
        COUNT(DISTINCT d1.photo_id) AS sharedCount,
        MIN(d1.photo_id) AS samplePhotoId
      FROM subject_detections d1
      INNER JOIN subject_detections d2 ON d1.photo_id = d2.photo_id AND d1.cluster_id < d2.cluster_id
      INNER JOIN subject_clusters sc1 ON sc1.id = d1.cluster_id AND sc1.is_hidden = 0
      INNER JOIN subject_clusters sc2 ON sc2.id = d2.cluster_id AND sc2.is_hidden = 0
      INNER JOIN photos p ON p.id = d1.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      GROUP BY d1.cluster_id, d2.cluster_id
      HAVING sharedCount >= 2
      ORDER BY (CASE WHEN TRIM(sc1.name) != '' AND TRIM(sc2.name) != '' THEN 1 ELSE 0 END) DESC, sharedCount DESC
      LIMIT 1
    `)
    .get(likePrefix) as
    | {
        c1: string;
        c2: string;
        name1: string;
        name2: string;
        det1: string | null;
        det2: string | null;
        sharedCount: number;
        samplePhotoId: string | null;
      }
    | undefined;

  const topDuo = duoRow
    ? {
        nameA: duoRow.name1?.trim() || 'Персонаж 1',
        nameB: duoRow.name2?.trim() || 'Персонаж 2',
        sharedCount: duoRow.sharedCount,
        photoId: duoRow.samplePhotoId || null,
        detA: duoRow.det1 || null,
        detB: duoRow.det2 || null,
      }
    : null;

  // Most crowded photo (max distinct characters in one frame)
  const crowdRow = db
    .prepare(`
      SELECT d.photo_id AS photoId, COUNT(DISTINCT d.cluster_id) AS cnt
      FROM subject_detections d
      INNER JOIN subject_clusters sc ON sc.id = d.cluster_id AND sc.is_hidden = 0
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      GROUP BY d.photo_id
      HAVING cnt >= 2
      ORDER BY cnt DESC
      LIMIT 1
    `)
    .get(likePrefix) as { photoId: string; cnt: number } | undefined;

  const heroRow = db
    .prepare(`
      SELECT
        p.id,
        p.title,
        (SELECT COUNT(*) FROM photo_likes l WHERE l.photo_id = p.id) AS likesCount
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      ORDER BY likesCount DESC, p.is_favorite DESC, COALESCE(p.taken_at, p.created_at) DESC
      LIMIT 1
    `)
    .get(likePrefix) as { id: string; title: string; likesCount: number } | undefined;

  // Include ALL photos of the year so the user can pick or shuffle from the entire archive
  const candidatePool: typeof basePhotoRows = [];
  const seenCand = new Set<string>();
  const addCand = (row: (typeof basePhotoRows)[number] | undefined) => {
    if (!row || seenCand.has(row.id)) return;
    seenCand.add(row.id);
    candidatePool.push(row);
  };
  if (heroRow) addCand(basePhotoRows.find((r) => r.id === heroRow.id));
  if (crowdRow) addCand(basePhotoRows.find((r) => r.id === crowdRow.photoId));
  if (duoRow?.samplePhotoId) addCand(basePhotoRows.find((r) => r.id === duoRow.samplePhotoId));
  for (const row of basePhotoRows) {
    addCand(row);
  }

  const candidatePhotos: import('../shared/types.js').RecapPhotoCandidate[] = candidatePool.map((r) => ({
    id: r.id,
    title: r.title || '',
    mediumUrl: `/api/media/medium/${encodeURIComponent(r.id)}`,
    thumbUrl: `/api/media/thumb/${encodeURIComponent(r.id)}`,
    width: r.width,
    height: r.height,
    camera: r.camera,
    lens: r.lens,
    focalLength: r.focal_length,
    aperture: r.aperture,
    shutterSpeed: r.shutter_speed,
    iso: r.iso,
    takenAt: r.taken_at,
    subjectCount: r.subject_count || 0,
  }));

  return {
    year,
    siteName: about.siteName || 'фыр',
    displayName: about.displayName || 'Фыр Фыр',
    totalPhotos,
    albumsCount,
    walksCount,
    shootingDays: dayCounts.size,
    eventsCount,
    charactersCount,
    totalLikes,
    totalViews: statsRow?.views || 0,
    totalDownloads: statsRow?.downloads || 0,
    gigapixels: Number((totalPixels / 1e9).toFixed(1)),
    totalShutterSec: Number(totalShutterSec.toFixed(2)),
    maxPhotosInDay,
    maxIso,
    fastestShutter,
    topCamera: topOf(cameraCounts),
    topLens: topOf(lensCounts),
    topAperture: topOf(apertureCounts),
    topCharacters: resolvedTopChars,
    topDuo,
    crowdPhoto: crowdRow ? { photoId: crowdRow.photoId, count: crowdRow.cnt } : null,
    heroPhotoId: heroRow?.id || null,
    heroPhotoTitle: heroRow?.title || '',
    heroPhotoLikes: heroRow?.likesCount || 0,
    monthlyCounts,
    candidatePhotos,
  };
}

export function listYearRecapCharacters(
  year: number,
  opts: { includePrivate?: boolean } = {}
): import('../shared/types.js').CharacterYearSummary[] {
  const likePrefix = `${year}-%`;
  const visSql = opts.includePrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const rows = db
    .prepare(`
      SELECT
        sc.id,
        sc.name,
        COUNT(DISTINCT d.photo_id) AS photoCount,
        COALESCE(sc.cover_detection_id, MIN(d.id)) AS coverDetId
      FROM subject_detections d
      INNER JOIN subject_clusters sc ON sc.id = d.cluster_id
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND sc.is_hidden = 0 AND COALESCE(p.taken_at, p.created_at) LIKE ?
      GROUP BY sc.id
      HAVING photoCount >= 1
      ORDER BY (CASE WHEN TRIM(sc.name) != '' THEN 1 ELSE 0 END) DESC, photoCount DESC
      LIMIT 120
    `)
    .all(likePrefix) as unknown as Array<{
    id: string;
    name: string;
    photoCount: number;
    coverDetId: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name?.trim() || 'Без имени',
    photoCount: r.photoCount,
    coverCropUrl: r.coverDetId ? `/api/media/crops/${encodeURIComponent(r.coverDetId)}` : null,
  }));
}

export function getPublicRecapYears(opts: { includePrivate?: boolean } = {}): number[] {
  const visSql = opts.includePrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const rows = db
    .prepare(`
      SELECT DISTINCT substr(COALESCE(p.taken_at, p.created_at), 1, 4) AS y
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) IS NOT NULL
      ORDER BY y DESC
    `)
    .all() as unknown as Array<{ y: string }>;

  return rows
    .map((r) => Number(r.y))
    .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2100)
    .sort((a, b) => b - a);
}

export function getCharacterRecapYears(
  clusterId: string,
  opts: { includePrivate?: boolean; includeHidden?: boolean } = {}
): number[] {
  const cluster = db
    .prepare('SELECT id, is_hidden FROM subject_clusters WHERE id = ?')
    .get(clusterId) as { id: string; is_hidden: number } | undefined;
  if (!cluster) return [];
  if (!opts.includeHidden && cluster.is_hidden === 1) return [];

  const visSql = opts.includePrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const rows = db
    .prepare(`
      SELECT DISTINCT substr(COALESCE(p.taken_at, p.created_at), 1, 4) AS y
      FROM subject_detections d
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE d.cluster_id = ? AND ${visSql} AND COALESCE(p.taken_at, p.created_at) IS NOT NULL
      ORDER BY y DESC
    `)
    .all(clusterId) as unknown as Array<{ y: string }>;

  return rows
    .map((r) => Number(r.y))
    .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2100)
    .sort((a, b) => b - a);
}

export function getCharacterYearRecap(
  year: number,
  clusterId: string,
  opts: { includePrivate?: boolean; includeHidden?: boolean; allowEmpty?: boolean } = {}
): import('../shared/types.js').CharacterYearRecapPayload | null {
  const about = getAboutProfile();
  const likePrefix = `${year}-%`;
  const includePrivate = Boolean(opts.includePrivate);
  const includeHidden = Boolean(opts.includeHidden);
  const visSql = includePrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;
  const visPhotoSubSql = includePrivate
    ? 'p2.deleted_at IS NULL'
    : 'p2.deleted_at IS NULL AND p2.is_private = 0 AND (a2.is_private IS NULL OR a2.is_private = 0)';
  const visPartnerCoverSql = includePrivate
    ? 'pc.deleted_at IS NULL'
    : 'pc.deleted_at IS NULL AND pc.is_private = 0 AND (ac.is_private IS NULL OR ac.is_private = 0)';

  const cluster = db
    .prepare('SELECT id, name, is_hidden, cover_detection_id FROM subject_clusters WHERE id = ?')
    .get(clusterId) as
    | { id: string; name: string; is_hidden: number; cover_detection_id: string | null }
    | undefined;
  if (!cluster) return null;
  if (!includeHidden && cluster.is_hidden === 1) return null;

  const availableYears = getCharacterRecapYears(clusterId, {
    includePrivate,
    includeHidden,
  });

  const namedRanked = db
    .prepare(`
      SELECT sc.id, COUNT(DISTINCT d.photo_id) AS cnt
      FROM subject_detections d
      INNER JOIN subject_clusters sc ON sc.id = d.cluster_id
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visSql} AND sc.is_hidden = 0 AND (TRIM(sc.name) != '' OR sc.id = ?) AND COALESCE(p.taken_at, p.created_at) LIKE ?
      GROUP BY sc.id
      ORDER BY cnt DESC
    `)
    .all(clusterId, likePrefix) as unknown as Array<{ id: string; cnt: number }>;

  const ranked =
    namedRanked.length >= 3
      ? namedRanked
      : (db
          .prepare(`
            SELECT sc.id, COUNT(DISTINCT d.photo_id) AS cnt
            FROM subject_detections d
            INNER JOIN subject_clusters sc ON sc.id = d.cluster_id
            INNER JOIN photos p ON p.id = d.photo_id
            LEFT JOIN albums a ON a.id = p.album_id
            WHERE ${visSql} AND sc.is_hidden = 0 AND COALESCE(p.taken_at, p.created_at) LIKE ?
            GROUP BY sc.id
            HAVING cnt >= 2 OR sc.id = ?
            ORDER BY cnt DESC
          `)
          .all(likePrefix, clusterId) as unknown as Array<{ id: string; cnt: number }>);

  const totalCharacters = ranked.length;
  const rankIdx = ranked.findIndex((r) => r.id === clusterId);
  const rank = rankIdx >= 0 ? rankIdx + 1 : totalCharacters + 1;

  const totalYearPhotos = (
    db
      .prepare(`
        SELECT COUNT(*) AS c
        FROM photos p
        LEFT JOIN albums a ON a.id = p.album_id
        WHERE ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      `)
      .get(likePrefix) as { c: number }
  ).c;

  // Cover crop strictly resolved against visible photos so private/deleted crops never leak
  const detRow =
    (cluster.cover_detection_id
      ? (db
          .prepare(`
            SELECT d2.id
            FROM subject_detections d2
            INNER JOIN photos p2 ON p2.id = d2.photo_id
            LEFT JOIN albums a2 ON a2.id = p2.album_id
            WHERE d2.id = ? AND ${visPhotoSubSql}
            LIMIT 1
          `)
          .get(cluster.cover_detection_id) as { id: string } | undefined)
      : undefined) ||
    (db
      .prepare(`
        SELECT d2.id
        FROM subject_detections d2
        INNER JOIN photos p2 ON p2.id = d2.photo_id
        LEFT JOIN albums a2 ON a2.id = p2.album_id
        WHERE d2.cluster_id = ? AND ${visPhotoSubSql}
        ORDER BY (d2.score * d2.box_w * d2.box_h) DESC
        LIMIT 1
      `)
      .get(clusterId) as { id: string } | undefined);

  const photoRows = db
    .prepare(`
      SELECT DISTINCT
        p.id, p.title, p.album_id, p.width, p.height,
        p.camera, p.lens, p.focal_length, p.aperture, p.shutter_speed, p.iso,
        p.taken_at, p.created_at,
        (
          SELECT COUNT(DISTINCT d2.cluster_id)
          FROM subject_detections d2
          INNER JOIN subject_clusters sc_cnt ON sc_cnt.id = d2.cluster_id
          WHERE d2.photo_id = p.id ${includeHidden ? '' : 'AND sc_cnt.is_hidden = 0'}
        ) AS subject_count
      FROM subject_detections d
      INNER JOIN photos p ON p.id = d.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE d.cluster_id = ? AND ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC
    `)
    .all(clusterId, likePrefix) as unknown as Array<{
    id: string;
    title: string;
    album_id: string | null;
    width: number;
    height: number;
    camera: string | null;
    lens: string | null;
    focal_length: string | null;
    aperture: string | null;
    shutter_speed: string | null;
    iso: number | null;
    taken_at: string | null;
    created_at: string;
    subject_count: number;
  }>;

  if (photoRows.length === 0) {
    if (!opts.allowEmpty) return null;
    return {
      year,
      availableYears,
      siteName: about.siteName || 'фыр',
      clusterId: cluster.id,
      name: cluster.name?.trim() || 'Персонаж',
      rank: 0,
      totalCharacters,
      photoCount: 0,
      totalYearPhotos,
      walksCount: 0,
      maxPhotosInDay: 0,
      peakMonth: null,
      likesCount: 0,
      sharePercent: 0,
      firstDate: null,
      lastDate: null,
      topLens: null,
      topFocal: null,
      topAperture: null,
      uniqueNeighbors: 0,
      coverCropUrl: detRow ? `/api/media/crops/${encodeURIComponent(detRow.id)}` : null,
      topPartner: null,
      candidatePhotos: [],
    };
  }

  const albumIds = new Set<string>();
  const timestamps: string[] = [];
  const dayCounts = new Map<string, number>();
  const monthCounts = Array.from({ length: 12 }, () => 0);
  const lensCounts = new Map<string, number>();
  const focalCounts = new Map<string, number>();
  const apertureCounts = new Map<string, number>();

  for (const r of photoRows) {
    if (r.album_id) albumIds.add(r.album_id);
    const ts = r.taken_at || r.created_at;
    if (ts) {
      timestamps.push(ts);
      const day = ts.slice(0, 10);
      dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
      const mIdx = Number(ts.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) monthCounts[mIdx] += 1;
    }
    if (r.lens?.trim()) lensCounts.set(r.lens.trim(), (lensCounts.get(r.lens.trim()) || 0) + 1);
    if (r.focal_length?.trim())
      focalCounts.set(r.focal_length.trim(), (focalCounts.get(r.focal_length.trim()) || 0) + 1);
    if (r.aperture?.trim()) apertureCounts.set(r.aperture.trim(), (apertureCounts.get(r.aperture.trim()) || 0) + 1);
  }

  let maxPhotosInDay = 0;
  for (const c of dayCounts.values()) {
    if (c > maxPhotosInDay) maxPhotosInDay = c;
  }
  let peakMonth: number | null = null;
  let peakMonthCnt = 0;
  for (let i = 0; i < 12; i += 1) {
    if (monthCounts[i] > peakMonthCnt) {
      peakMonthCnt = monthCounts[i];
      peakMonth = i;
    }
  }

  const likesCount = (
    db
      .prepare(`
        SELECT COUNT(*) AS c
        FROM photo_likes l
        WHERE l.photo_id IN (
          SELECT DISTINCT d.photo_id
          FROM subject_detections d
          INNER JOIN photos p ON p.id = d.photo_id
          LEFT JOIN albums a ON a.id = p.album_id
          WHERE d.cluster_id = ? AND ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
        )
      `)
      .get(clusterId, likePrefix) as { c: number }
  ).c;

  const sharePercent =
    totalYearPhotos > 0 ? Math.round((photoRows.length / totalYearPhotos) * 1000) / 10 : 0;

  const topOf = (map: Map<string, number>): string | null => {
    let best: string | null = null;
    let bestC = 0;
    for (const [k, c] of map) {
      if (c > bestC) {
        best = k;
        bestC = c;
      }
    }
    return best;
  };

  const sortedTs = [...timestamps].sort();
  const walksCount = Math.max(albumIds.size, countPhotoSessions(timestamps));

  // Co-appearances (prefer named neighbors so unnamed background clusters don't clutter partner/count)
  const namedPartnerRows = db
    .prepare(`
      SELECT
        d2.cluster_id AS partnerId,
        sc2.name AS partnerName,
        COALESCE(
          (
            SELECT dc.id
            FROM subject_detections dc
            INNER JOIN photos pc ON pc.id = dc.photo_id
            LEFT JOIN albums ac ON ac.id = pc.album_id
            WHERE dc.id = sc2.cover_detection_id AND ${visPartnerCoverSql}
            LIMIT 1
          ),
          MIN(d2.id)
        ) AS partnerDetId,
        COUNT(DISTINCT d1.photo_id) AS sharedCount
      FROM subject_detections d1
      INNER JOIN subject_detections d2 ON d1.photo_id = d2.photo_id AND d2.cluster_id != d1.cluster_id
      INNER JOIN subject_clusters sc2 ON sc2.id = d2.cluster_id AND sc2.is_hidden = 0 AND TRIM(sc2.name) != ''
      INNER JOIN photos p ON p.id = d1.photo_id
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE d1.cluster_id = ? AND ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
      GROUP BY d2.cluster_id
      ORDER BY sharedCount DESC
    `)
    .all(clusterId, likePrefix) as unknown as Array<{
    partnerId: string;
    partnerName: string;
    partnerDetId: string | null;
    sharedCount: number;
  }>;

  const partnerRows =
    namedPartnerRows.length > 0
      ? namedPartnerRows
      : (db
          .prepare(`
            SELECT
              d2.cluster_id AS partnerId,
              sc2.name AS partnerName,
              COALESCE(
                (
                  SELECT dc.id
                  FROM subject_detections dc
                  INNER JOIN photos pc ON pc.id = dc.photo_id
                  LEFT JOIN albums ac ON ac.id = pc.album_id
                  WHERE dc.id = sc2.cover_detection_id AND ${visPartnerCoverSql}
                  LIMIT 1
                ),
                MIN(d2.id)
              ) AS partnerDetId,
              COUNT(DISTINCT d1.photo_id) AS sharedCount
            FROM subject_detections d1
            INNER JOIN subject_detections d2 ON d1.photo_id = d2.photo_id AND d2.cluster_id != d1.cluster_id
            INNER JOIN subject_clusters sc2 ON sc2.id = d2.cluster_id AND sc2.is_hidden = 0
            INNER JOIN photos p ON p.id = d1.photo_id
            LEFT JOIN albums a ON a.id = p.album_id
            WHERE d1.cluster_id = ? AND ${visSql} AND COALESCE(p.taken_at, p.created_at) LIKE ?
            GROUP BY d2.cluster_id
            HAVING sharedCount >= 2
            ORDER BY sharedCount DESC
          `)
          .all(clusterId, likePrefix) as unknown as Array<{
          partnerId: string;
          partnerName: string;
          partnerDetId: string | null;
          sharedCount: number;
        }>);

  const uniqueNeighbors = partnerRows.length;
  const bestPartner = partnerRows[0];

  const candidatePhotos: import('../shared/types.js').RecapPhotoCandidate[] = photoRows.map((r) => ({
    id: r.id,
    title: r.title || '',
    mediumUrl: `/api/media/medium/${encodeURIComponent(r.id)}`,
    thumbUrl: `/api/media/thumb/${encodeURIComponent(r.id)}`,
    width: r.width,
    height: r.height,
    camera: r.camera,
    lens: r.lens,
    focalLength: r.focal_length,
    aperture: r.aperture,
    shutterSpeed: r.shutter_speed,
    iso: r.iso,
    takenAt: r.taken_at,
    subjectCount: r.subject_count || 0,
  }));

  return {
    year,
    availableYears,
    siteName: about.siteName || 'фыр',
    clusterId: cluster.id,
    name: cluster.name?.trim() || 'Персонаж',
    rank,
    totalCharacters,
    photoCount: photoRows.length,
    totalYearPhotos,
    walksCount,
    maxPhotosInDay,
    peakMonth,
    likesCount,
    sharePercent,
    firstDate: sortedTs[0] || null,
    lastDate: sortedTs[sortedTs.length - 1] || null,
    topLens: topOf(lensCounts),
    topFocal: topOf(focalCounts),
    topAperture: topOf(apertureCounts),
    uniqueNeighbors,
    coverCropUrl: detRow ? `/api/media/crops/${encodeURIComponent(detRow.id)}` : null,
    topPartner: bestPartner
      ? {
          id: bestPartner.partnerId,
          name: bestPartner.partnerName?.trim() || 'Персонаж',
          sharedCount: bestPartner.sharedCount,
          coverCropUrl: bestPartner.partnerDetId
            ? `/api/media/crops/${encodeURIComponent(bestPartner.partnerDetId)}`
            : null,
        }
      : null,
    candidatePhotos,
  };
}

// ---- Lightweight Home Payload (avoids fetching all 3,000+ photos on /) ----

export function getHomePayload(opts: {
  isOwner: boolean;
  includePrivate: boolean;
  visitorId?: string;
}): import('../shared/types.js').HomePayload {
  const allowPrivate = opts.isOwner && opts.includePrivate;
  const visibilitySql = allowPrivate ? ACTIVE_PHOTO_FILTER : PUBLIC_PHOTO_FILTER;

  const recentRows = db
    .prepare(`
      SELECT p.*, a.name AS album_name, a.is_private AS album_is_private
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql}
      ORDER BY COALESCE(p.taken_at, p.created_at) DESC, p.created_at DESC
      LIMIT 32
    `)
    .all() as unknown as PhotoRow[];

  const randomRows = db
    .prepare(`
      SELECT p.*, a.name AS album_name, a.is_private AS album_is_private
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql}
      ORDER BY RANDOM()
      LIMIT 24
    `)
    .all() as unknown as PhotoRow[];

  const cameras = db
    .prepare(`
      SELECT TRIM(p.camera) AS name, COUNT(*) AS count
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql} AND p.camera IS NOT NULL AND TRIM(p.camera) != ''
      GROUP BY TRIM(p.camera)
      ORDER BY count DESC
      LIMIT 6
    `)
    .all() as unknown as Array<{ name: string; count: number }>;

  const lenses = db
    .prepare(`
      SELECT TRIM(p.lens) AS name, COUNT(*) AS count
      FROM photos p
      LEFT JOIN albums a ON a.id = p.album_id
      WHERE ${visibilitySql} AND p.lens IS NOT NULL AND TRIM(p.lens) != ''
      GROUP BY TRIM(p.lens)
      ORDER BY count DESC
      LIMIT 8
    `)
    .all() as unknown as Array<{ name: string; count: number }>;

  const photos = attachPhotoLikes(
    recentRows.map((r) => mapPhoto(r, opts.isOwner)),
    opts.visitorId
  );
  const randomPhotos = attachPhotoLikes(
    randomRows.map((r) => mapPhoto(r, opts.isOwner)),
    opts.visitorId
  );

  return {
    photos,
    randomPhotos,
    albums: listAlbums(opts.isOwner, opts.includePrivate),
    counts: getCounts(opts.isOwner, opts.includePrivate),
    cameras,
    lenses,
  };
}

// ---- SQLite Hot Backups (VACUUM INTO) & Health / Graceful Shutdown ----

export interface SqliteBackupResult {
  filePath: string;
  filename: string;
  sizeBytes: number;
  keptCount: number;
}

export function getBackupsDir(): string {
  return path.join(config.dataDir, 'backups');
}

export function listSqliteBackups(): Array<{ filename: string; sizeBytes: number; mtimeIso: string }> {
  const dir = getBackupsDir();
  if (!fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => /^fyr-.*\.sqlite$/i.test(f))
      .map((filename) => {
        const st = fs.statSync(path.join(dir, filename));
        return { filename, sizeBytes: st.size, mtimeIso: st.mtime.toISOString() };
      })
      .sort((a, b) => b.filename.localeCompare(a.filename));
  } catch {
    return [];
  }
}

export function runSqliteBackup(keepLast = 10): SqliteBackupResult {
  const dir = getBackupsDir();
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const filename = `fyr-${stamp}.sqlite`;
  const filePath = path.join(dir, filename);
  const escaped = filePath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  const st = fs.statSync(filePath);

  // Rotate older backups
  const all = listSqliteBackups();
  if (all.length > keepLast) {
    for (const old of all.slice(keepLast)) {
      try {
        fs.unlinkSync(path.join(dir, old.filename));
      } catch {
        // ignore
      }
    }
  }
  const keptCount = Math.min(all.length, keepLast);
  return { filePath, filename, sizeBytes: st.size, keptCount };
}

export function getDbHealth(): {
  ok: boolean;
  dbSizeBytes: number;
  walSizeBytes: number;
  backupsCount: number;
  lastBackup: string | null;
} {
  try {
    db.prepare('SELECT 1').get();
    const dbSizeBytes = fs.existsSync(config.dbPath) ? fs.statSync(config.dbPath).size : 0;
    const walPath = `${config.dbPath}-wal`;
    const walSizeBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
    const backups = listSqliteBackups();
    return {
      ok: true,
      dbSizeBytes,
      walSizeBytes,
      backupsCount: backups.length,
      lastBackup: backups[0]?.filename ?? null,
    };
  } catch {
    return { ok: false, dbSizeBytes: 0, walSizeBytes: 0, backupsCount: 0, lastBackup: null };
  }
}

export function closeDatabaseGracefully(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch {
    // ignore
  }
  try {
    db.close();
  } catch {
    // ignore
  }
}
