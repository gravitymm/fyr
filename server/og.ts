import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import type express from 'express';
import type { Photo } from '../shared/types.js';
import { config } from './config.js';
import {
  getAboutProfile,
  getPhotoById,
  getPhotoByShareToken,
  getSharedCollection,
  listAlbums,
  listPhotos,
  listPhotosByCluster,
  listSubjectClusters,
} from './db.js';

interface OgMeta {
  title: string;
  pageTitle?: string;
  description: string;
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageType?: string;
  url: string;
  siteName: string;
  cardType?: 'summary' | 'summary_large_image';
}

const OG_W = 1200;
const OG_H = 630;
const OG_GUTTER = 6;
const OG_BG = { r: 12, g: 13, b: 16, alpha: 1 };
const OG_CACHE_MAX = 48;
const OG_CACHE_TTL_MS = 15 * 60 * 1000;

const ogImageCache = new Map<string, { buf: Buffer; ts: number }>();

let cachedHtml: { mtimeMs: number; content: string } | null = null;

function readIndexHtml(): string | null {
  const htmlPath = path.join(config.clientDistDir, 'index.html');
  try {
    const stat = fs.statSync(htmlPath);
    if (!cachedHtml || cachedHtml.mtimeMs !== stat.mtimeMs) {
      cachedHtml = { mtimeMs: stat.mtimeMs, content: fs.readFileSync(htmlPath, 'utf8') };
    }
    return cachedHtml.content;
  } catch {
    return null;
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getRequestOrigin(req: express.Request): string {
  const xfProto = req.get('x-forwarded-proto');
  const proto = (xfProto ? xfProto.split(',')[0].trim() : req.protocol) || 'http';
  const xfHost = req.get('x-forwarded-host');
  const host = (xfHost ? xfHost.split(',')[0].trim() : req.get('host')) || `localhost:${config.port}`;
  return `${proto}://${host}`;
}

function formatPhotoMetaDescription(photo: {
  description?: string;
  camera?: string | null;
  lens?: string | null;
  focalLength?: string | null;
  place?: string;
  takenAt?: string | null;
}): string {
  const parts: string[] = [];
  if (photo.description?.trim()) parts.push(photo.description.trim().slice(0, 120));
  const gear = [photo.camera, photo.lens || photo.focalLength].filter(Boolean).join(' · ');
  if (gear) parts.push(gear);
  if (photo.place?.trim()) parts.push(photo.place.trim());
  if (photo.takenAt) {
    const d = new Date(photo.takenAt);
    if (!Number.isNaN(d.getTime())) {
      parts.push(
        new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
      );
    }
  }
  return parts.join(' · ') || 'Фотография';
}

function pluralPhotos(n: number): string {
  return `${n} фото`;
}

function formatDateSpan(photos: Photo[]): string {
  const dates: Date[] = [];
  for (const p of photos) {
    const iso = p.takenAt || p.createdAt;
    if (!iso) continue;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) dates.push(d);
  }
  if (dates.length === 0) return '';
  dates.sort((a, b) => a.getTime() - b.getTime());
  const first = dates[0];
  const last = dates[dates.length - 1];

  const sameYear = first.getFullYear() === last.getFullYear();
  const sameMonth = sameYear && first.getMonth() === last.getMonth();
  const sameDay = sameMonth && first.getDate() === last.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(first);
  }
  if (sameMonth) {
    const label = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(first);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  if (sameYear) {
    const m1 = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(first);
    const m2 = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(last);
    return `${m1} – ${m2} ${first.getFullYear()}`;
  }
  return `${first.getFullYear()} – ${last.getFullYear()}`;
}

function cleanShareTitle(rawTitle: string | undefined, kind: 'album' | 'collection' | 'photo', count: number): string {
  const trimmed = (rawTitle || '').trim();
  if (!trimmed || /^Подборка\s*\(\d+\)$/i.test(trimmed)) {
    return kind === 'photo' && count === 1 ? 'Фотография' : 'Подборка фото';
  }
  return trimmed;
}

function resolvePhotoFilePath(photo: Photo): string | null {
  const mediumPath = path.join(config.mediumDir, `${photo.id}.webp`);
  if (fs.existsSync(mediumPath)) return mediumPath;
  const thumbPath = path.join(config.thumbsDir, `${photo.id}.webp`);
  if (fs.existsSync(thumbPath)) return thumbPath;
  return null;
}

function pickCollagePhotos(photos: Photo[]): Array<{ photo: Photo; filePath: string }> {
  const available: Array<{ photo: Photo; filePath: string }> = [];
  const total = photos.length;
  if (total === 0) return [];

  const preferredIndices =
    total >= 3 ? [0, Math.floor(total / 3), Math.floor((2 * total) / 3)] : total === 2 ? [0, 1] : [0];
  const seen = new Set<number>();

  for (const idx of preferredIndices) {
    if (seen.has(idx) || idx < 0 || idx >= total) continue;
    seen.add(idx);
    const fp = resolvePhotoFilePath(photos[idx]);
    if (fp) available.push({ photo: photos[idx], filePath: fp });
  }

  if (available.length < Math.min(3, total)) {
    for (let i = 0; i < total && available.length < 3; i += 1) {
      if (seen.has(i)) continue;
      seen.add(i);
      const fp = resolvePhotoFilePath(photos[i]);
      if (fp) available.push({ photo: photos[i], filePath: fp });
    }
  }

  // For 3-photo asymmetric editorial grid (left 732x630 ~1.16, right 462x312 ~1.48),
  // put the photo with aspect ratio closest to 1.16 (or portrait) in the taller left hero slot.
  if (available.length === 3) {
    const aspectOf = (p: Photo) => (p.width > 0 && p.height > 0 ? p.width / p.height : 1.33);
    let bestLeftIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < 3; i += 1) {
      const dist = Math.abs(aspectOf(available[i].photo) - 1.05);
      if (dist < bestDist) {
        bestDist = dist;
        bestLeftIdx = i;
      }
    }
    if (bestLeftIdx !== 0) {
      const [hero] = available.splice(bestLeftIdx, 1);
      available.unshift(hero);
    }
  }

  return available;
}

function computePreviewSig(photos: Photo[], totalCount: number): string {
  const picked = pickCollagePhotos(photos);
  const raw = `${totalCount}:${picked.map((x) => x.photo.id).join(',')}`;
  return crypto.createHash('sha1').update(raw).digest('hex').slice(0, 8);
}

function buildMoreBadgeSvg(extraCount: number): Buffer {
  const text = `+${extraCount}`;
  const width = Math.max(66, 26 + text.length * 16);
  const height = 38;
  const svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${height / 2}" fill="rgba(12,13,16,0.78)" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#f3f4f6" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="18" font-weight="700">${escapeHtml(text)}</text>
  </svg>`;
  return Buffer.from(svg, 'utf8');
}

async function renderSingleCard(filePath: string, photo: Photo): Promise<Buffer> {
  const isPortrait = photo.width > 0 && photo.height > 0 && photo.height > photo.width * 1.05;
  if (!isPortrait) {
    return sharp(filePath)
      .rotate()
      .resize(OG_W, OG_H, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  }

  // For portrait single photos: full-bleed blurred dark backdrop + uncropped centered foreground
  const [backdrop, foreground] = await Promise.all([
    sharp(filePath)
      .rotate()
      .resize(OG_W, OG_H, { fit: 'cover', position: 'centre' })
      .blur(26)
      .modulate({ brightness: 0.42, saturation: 0.85 })
      .toBuffer(),
    sharp(filePath)
      .rotate()
      .resize(OG_W - 80, OG_H - 28, { fit: 'inside', withoutEnlargement: false })
      .toBuffer({ resolveWithObject: true }),
  ]);

  const left = Math.round((OG_W - foreground.info.width) / 2);
  const top = Math.round((OG_H - foreground.info.height) / 2);

  return sharp(backdrop)
    .composite([{ input: foreground.data, left, top }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}

async function renderCollageFromPhotos(photos: Photo[], totalCount: number): Promise<Buffer | null> {
  const picked = pickCollagePhotos(photos);
  if (picked.length === 0) return null;

  if (picked.length === 1) {
    return renderSingleCard(picked[0].filePath, picked[0].photo);
  }

  if (picked.length === 2) {
    const halfW = Math.floor((OG_W - OG_GUTTER) / 2);
    const rightW = OG_W - halfW - OG_GUTTER;
    const [leftBuf, rightBuf] = await Promise.all([
      sharp(picked[0].filePath).rotate().resize(halfW, OG_H, { fit: 'cover', position: 'attention' }).toBuffer(),
      sharp(picked[1].filePath).rotate().resize(rightW, OG_H, { fit: 'cover', position: 'attention' }).toBuffer(),
    ]);
    return sharp({
      create: { width: OG_W, height: OG_H, channels: 4, background: OG_BG },
    })
      .composite([
        { input: leftBuf, left: 0, top: 0 },
        { input: rightBuf, left: halfW + OG_GUTTER, top: 0 },
      ])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  }

  // 3+ photos: asymmetric editorial collage (1 large hero left + 2 stacked right)
  const leftW = 732;
  const rightW = OG_W - leftW - OG_GUTTER;
  const topH = Math.floor((OG_H - OG_GUTTER) / 2);
  const bottomH = OG_H - topH - OG_GUTTER;

  const [heroBuf, topRightBuf, bottomRightBuf] = await Promise.all([
    sharp(picked[0].filePath).rotate().resize(leftW, OG_H, { fit: 'cover', position: 'attention' }).toBuffer(),
    sharp(picked[1].filePath).rotate().resize(rightW, topH, { fit: 'cover', position: 'attention' }).toBuffer(),
    sharp(picked[2].filePath).rotate().resize(rightW, bottomH, { fit: 'cover', position: 'attention' }).toBuffer(),
  ]);

  const composites: OverlayOptions[] = [
    { input: heroBuf, left: 0, top: 0 },
    { input: topRightBuf, left: leftW + OG_GUTTER, top: 0 },
    { input: bottomRightBuf, left: leftW + OG_GUTTER, top: topH + OG_GUTTER },
  ];

  const extra = totalCount - 3;
  if (extra > 0) {
    const badgeSvg = buildMoreBadgeSvg(extra);
    const badgeW = Math.max(66, 26 + `+${extra}`.length * 16);
    composites.push({
      input: badgeSvg,
      left: OG_W - badgeW - 18,
      top: OG_H - 38 - 18,
    });
  }

  return sharp({
    create: { width: OG_W, height: OG_H, channels: 4, background: OG_BG },
  })
    .composite(composites)
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}

export async function renderOgPreviewImage(
  kind: 'share' | 'album' | 'subject' | 'home' | 'photo' | 's',
  id?: string
): Promise<Buffer | null> {
  let photos: Photo[] = [];
  let totalCount = 0;

  if (kind === 'share') {
    if (!id) return null;
    const resolved = getSharedCollection(id, { isOwner: false, unlocked: false });
    if (resolved.status !== 'ok' || resolved.data.requiresPassword) return null;
    photos = resolved.data.photos;
    totalCount = photos.length;
  } else if (kind === 'album') {
    if (!id) return null;
    const album = listAlbums(false, false).find((a) => a.id === id);
    if (!album) return null;
    photos = listPhotos({ isOwner: false, includePrivate: false, albumId: id, sort: 'newest' });
    totalCount = album.photoCount || photos.length;
  } else if (kind === 'subject') {
    if (!id) return null;
    const cluster = listSubjectClusters({ isOwner: false, hidePrivate: true, includeHidden: false }).find(
      (c) => c.id === id
    );
    if (!cluster) return null;
    photos = listPhotosByCluster(id, { isOwner: false, hidePrivate: true });
    totalCount = cluster.photoCount || photos.length;
  } else if (kind === 'photo') {
    if (!id) return null;
    const photo = getPhotoById(id, false);
    if (!photo) return null;
    photos = [photo];
    totalCount = 1;
  } else if (kind === 's') {
    if (!id) return null;
    const photo = getPhotoByShareToken(id);
    if (!photo) return null;
    photos = [photo];
    totalCount = 1;
  } else if (kind === 'home') {
    photos = listPhotos({ isOwner: false, includePrivate: false, section: 'all', sort: 'newest' }).slice(0, 12);
    totalCount = photos.length;
  }

  if (photos.length === 0) return null;

  const sig = computePreviewSig(photos, totalCount);
  const cacheKey = `${kind}:${id || 'root'}:${sig}`;
  const cached = ogImageCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.ts < OG_CACHE_TTL_MS) {
    return cached.buf;
  }

  const buf = await renderCollageFromPhotos(photos, totalCount);
  if (!buf) return null;

  if (ogImageCache.size >= OG_CACHE_MAX) {
    const oldestKey = ogImageCache.keys().next().value;
    if (oldestKey) ogImageCache.delete(oldestKey);
  }
  ogImageCache.set(cacheKey, { buf, ts: now });
  return buf;
}

function resolveDefaultPreviewImage(origin: string): { url?: string; width?: number; height?: number; type?: string } {
  const latest = listPhotos({ isOwner: false, includePrivate: false, section: 'all', sort: 'newest' }).slice(0, 12);
  if (latest.length > 0) {
    const sig = computePreviewSig(latest, latest.length);
    return {
      url: `${origin}/api/og/preview/home?v=${sig}`,
      width: OG_W,
      height: OG_H,
      type: 'image/jpeg',
    };
  }
  if (fs.existsSync(config.avatarPath)) {
    return { url: `${origin}/api/media/avatar` };
  }
  return {};
}

function resolveOgMeta(req: express.Request): OgMeta {
  const origin = getRequestOrigin(req);
  const cleanPath = req.path.replace(/\/+$/, '') || '/';
  const fullUrl = `${origin}${req.originalUrl || cleanPath}`;
  const about = getAboutProfile();
  const siteName = about.siteName?.trim() || 'фыр';
  const defaultDesc = (about.bio || about.tagline || 'Личная фотогалерея').trim().slice(0, 200);

  // 1. Direct public photo: /photo/:id
  const photoMatch = cleanPath.match(/^\/photo\/([^/]+)$/);
  if (photoMatch) {
    const id = decodeURIComponent(photoMatch[1]);
    const photo = getPhotoById(id, false);
    if (photo) {
      const isPortrait = photo.width > 0 && photo.height > 0 && photo.height > photo.width * 1.05;
      return {
        title: photo.title,
        pageTitle: `${photo.title} — ${siteName}`,
        description: formatPhotoMetaDescription(photo),
        image: isPortrait
          ? `${origin}/api/og/preview/photo/${encodeURIComponent(photo.id)}?v=1`
          : `${origin}${photo.mediumUrl}`,
        imageWidth: isPortrait ? OG_W : photo.width || undefined,
        imageHeight: isPortrait ? OG_H : photo.height || undefined,
        imageType: isPortrait ? 'image/jpeg' : undefined,
        url: fullUrl,
        siteName,
        cardType: 'summary_large_image',
      };
    }
  }

  // 2. Shared single photo token: /s/:token
  const singleShareMatch = cleanPath.match(/^\/s\/([^/]+)$/);
  if (singleShareMatch) {
    const token = decodeURIComponent(singleShareMatch[1]);
    const photo = getPhotoByShareToken(token);
    if (photo) {
      const isPortrait = photo.width > 0 && photo.height > 0 && photo.height > photo.width * 1.05;
      return {
        title: photo.title,
        pageTitle: `${photo.title} — ${siteName}`,
        description: formatPhotoMetaDescription(photo),
        image: isPortrait
          ? `${origin}/api/og/preview/s/${encodeURIComponent(token)}?v=1`
          : `${origin}${photo.mediumUrl}`,
        imageWidth: isPortrait ? OG_W : photo.width || undefined,
        imageHeight: isPortrait ? OG_H : photo.height || undefined,
        imageType: isPortrait ? 'image/jpeg' : undefined,
        url: fullUrl,
        siteName,
        cardType: 'summary_large_image',
      };
    }
  }

  // 3. Public album: /albums/:id
  const albumMatch = cleanPath.match(/^\/albums\/([^/]+)$/);
  if (albumMatch) {
    const id = decodeURIComponent(albumMatch[1]);
    const album = listAlbums(false, false).find((a) => a.id === id);
    if (album) {
      const albumPhotos = listPhotos({ isOwner: false, includePrivate: false, albumId: id, sort: 'newest' });
      const dateSpan = formatDateSpan(albumPhotos);
      const descParts = [album.description?.trim(), pluralPhotos(album.photoCount), dateSpan].filter(Boolean);
      const sig = computePreviewSig(albumPhotos, album.photoCount);
      return {
        title: album.name,
        pageTitle: `${album.name} — ${siteName}`,
        description: descParts.join(' · '),
        image:
          albumPhotos.length > 0
            ? `${origin}/api/og/preview/album/${encodeURIComponent(album.id)}?v=${sig}`
            : resolveDefaultPreviewImage(origin).url,
        imageWidth: albumPhotos.length > 0 ? OG_W : undefined,
        imageHeight: albumPhotos.length > 0 ? OG_H : undefined,
        imageType: albumPhotos.length > 0 ? 'image/jpeg' : undefined,
        url: fullUrl,
        siteName,
        cardType: 'summary_large_image',
      };
    }
  }

  // 4. Shared collection / album link: /share/:token
  const shareColMatch = cleanPath.match(/^\/share\/([^/]+)$/);
  if (shareColMatch) {
    const token = decodeURIComponent(shareColMatch[1]);
    const resolved = getSharedCollection(token, { isOwner: false, unlocked: false });
    if (resolved.status === 'ok') {
      if (resolved.data.requiresPassword) {
        const title = cleanShareTitle(resolved.data.title, resolved.data.kind, 0) || 'Закрытая подборка';
        return {
          title,
          pageTitle: `${title} — ${siteName}`,
          description: 'Доступ по паролю',
          url: fullUrl,
          siteName,
          cardType: 'summary',
        };
      }
      const list = resolved.data.photos;
      const title = cleanShareTitle(resolved.data.title, resolved.data.kind, list.length);
      const dateSpan = formatDateSpan(list);
      const descParts =
        list.length === 1
          ? [resolved.data.description?.trim(), formatPhotoMetaDescription(list[0])].filter(Boolean)
          : [resolved.data.description?.trim(), pluralPhotos(list.length), dateSpan].filter(Boolean);
      const sig = computePreviewSig(list, list.length);
      return {
        title,
        pageTitle: `${title} — ${siteName}`,
        description: descParts.join(' · '),
        image: list.length > 0 ? `${origin}/api/og/preview/share/${encodeURIComponent(token)}?v=${sig}` : undefined,
        imageWidth: list.length > 0 ? OG_W : undefined,
        imageHeight: list.length > 0 ? OG_H : undefined,
        imageType: list.length > 0 ? 'image/jpeg' : undefined,
        url: fullUrl,
        siteName,
        cardType: 'summary_large_image',
      };
    }
  }

  // 5. Public person / animal / subject page: /search/person/:id
  const personMatch = cleanPath.match(/^\/search\/person\/([^/]+)$/);
  if (personMatch) {
    const id = decodeURIComponent(personMatch[1]);
    const cluster = listSubjectClusters({ isOwner: false, hidePrivate: true, includeHidden: false }).find(
      (c) => c.id === id
    );
    if (cluster) {
      const fallbackTitle =
        cluster.category === 'animal' ? 'Животное' : cluster.category === 'other' ? 'Объект' : 'Персонаж';
      const title = cluster.name || fallbackTitle;
      const clusterPhotos = listPhotosByCluster(id, { isOwner: false, hidePrivate: true });
      const sig = computePreviewSig(clusterPhotos, cluster.photoCount);
      return {
        title,
        pageTitle: `${title} — ${siteName}`,
        description: pluralPhotos(cluster.photoCount),
        image:
          clusterPhotos.length > 0
            ? `${origin}/api/og/preview/subject/${encodeURIComponent(cluster.id)}?v=${sig}`
            : `${origin}${cluster.coverCropUrl}`,
        imageWidth: clusterPhotos.length > 0 ? OG_W : undefined,
        imageHeight: clusterPhotos.length > 0 ? OG_H : undefined,
        imageType: clusterPhotos.length > 0 ? 'image/jpeg' : undefined,
        url: fullUrl,
        siteName,
        cardType: 'summary_large_image',
      };
    }
  }

  // 6. Standard sections
  const sectionTitles: Record<string, string> = {
    '/': siteName,
    '/albums': 'Альбомы',
    '/map': 'Карта съёмок',
    '/search': 'Поиск и люди',
    '/about': 'О себе',
    '/about/fursuit': 'Персонаж',
    '/about/photos': 'Фото со мной',
    '/about/events': 'Мероприятия',
  };

  const title = sectionTitles[cleanPath] || siteName;
  const defImg = resolveDefaultPreviewImage(origin);
  return {
    title,
    pageTitle: title === siteName ? siteName : `${title} — ${siteName}`,
    description: defaultDesc,
    image: defImg.url,
    imageWidth: defImg.width,
    imageHeight: defImg.height,
    imageType: defImg.type,
    url: fullUrl,
    siteName,
    cardType: 'summary_large_image',
  };
}

export function renderHtmlWithOg(req: express.Request): string | null {
  const html = readIndexHtml();
  if (!html) return null;

  let meta: OgMeta;
  try {
    meta = resolveOgMeta(req);
  } catch {
    return html;
  }

  const tags: string[] = [
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(meta.siteName)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    `<meta name="twitter:card" content="${meta.cardType || 'summary_large_image'}" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
  ];

  if (meta.image) {
    tags.push(`<meta property="og:image" content="${escapeHtml(meta.image)}" />`);
    tags.push(`<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`);
    if (meta.imageType) {
      tags.push(`<meta property="og:image:type" content="${escapeHtml(meta.imageType)}" />`);
    }
    if (meta.imageWidth && meta.imageHeight) {
      tags.push(`<meta property="og:image:width" content="${meta.imageWidth}" />`);
      tags.push(`<meta property="og:image:height" content="${meta.imageHeight}" />`);
    }
  }

  const htmlTitle = meta.pageTitle || meta.title;
  const withTitle = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(htmlTitle)}</title>`);
  return withTitle.replace(/<\/head>/i, `    ${tags.join('\n    ')}\n  </head>`);
}
