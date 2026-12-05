import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { config } from './config.js';
import {
  getAboutProfile,
  getPhotoById,
  getPhotoByShareToken,
  getSharedCollection,
  listAlbums,
  listPhotos,
  listSubjectClusters,
} from './db.js';

interface OgMeta {
  title: string;
  description: string;
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  url: string;
  siteName: string;
  cardType?: 'summary' | 'summary_large_image';
}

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
  return parts.join(' · ') || 'Фотография из галереи';
}

function pluralPhotos(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} фото`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} фото`;
  return `${n} фото`;
}

function resolveDefaultPreviewImage(origin: string): string | undefined {
  if (fs.existsSync(config.avatarPath)) {
    return `${origin}/api/media/avatar`;
  }
  const latest = listPhotos({ isOwner: false, includePrivate: false, section: 'all', sort: 'newest' })[0];
  if (latest) {
    return `${origin}${latest.mediumUrl}`;
  }
  return undefined;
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
      return {
        title: `${photo.title} — ${siteName}`,
        description: formatPhotoMetaDescription(photo),
        image: `${origin}${photo.mediumUrl}`,
        imageWidth: photo.width || undefined,
        imageHeight: photo.height || undefined,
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
      return {
        title: `${photo.title} — ${siteName}`,
        description: formatPhotoMetaDescription(photo),
        image: `${origin}${photo.mediumUrl}`,
        imageWidth: photo.width || undefined,
        imageHeight: photo.height || undefined,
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
      const descParts = [album.description?.trim(), pluralPhotos(album.photoCount)].filter(Boolean);
      return {
        title: `${album.name} — ${siteName}`,
        description: descParts.join(' · '),
        image: album.coverPhotoId ? `${origin}/api/media/medium/${album.coverPhotoId}` : resolveDefaultPreviewImage(origin),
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
        return {
          title: `${resolved.data.title || 'Закрытая подборка'} — ${siteName}`,
          description: 'Доступ по паролю',
          url: fullUrl,
          siteName,
          cardType: 'summary',
        };
      }
      const firstPhoto = resolved.data.photos[0];
      const descParts = [resolved.data.description?.trim(), pluralPhotos(resolved.data.photos.length)].filter(Boolean);
      return {
        title: `${resolved.data.title} — ${siteName}`,
        description: descParts.join(' · '),
        image: firstPhoto ? `${origin}${firstPhoto.mediumUrl}` : undefined,
        imageWidth: firstPhoto?.width || undefined,
        imageHeight: firstPhoto?.height || undefined,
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
      return {
        title: `${cluster.name || fallbackTitle} — ${siteName}`,
        description: `${pluralPhotos(cluster.photoCount)} в галерее ${siteName}`,
        image: `${origin}${cluster.coverCropUrl}`,
        url: fullUrl,
        siteName,
        cardType: 'summary_large_image',
      };
    }
  }

  // 6. Standard sections
  const sectionTitles: Record<string, string> = {
    '/': `${siteName} — фотогалерея`,
    '/albums': `Альбомы — ${siteName}`,
    '/map': `Карта съёмок — ${siteName}`,
    '/search': `Поиск и люди — ${siteName}`,
    '/about': `О себе — ${siteName}`,
    '/about/fursuit': `Персонаж — ${siteName}`,
    '/about/photos': `Фото со мной — ${siteName}`,
    '/about/events': `Мероприятия — ${siteName}`,
  };

  return {
    title: sectionTitles[cleanPath] || `${siteName} — фотогалерея`,
    description: defaultDesc,
    image: resolveDefaultPreviewImage(origin),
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
    if (meta.imageWidth && meta.imageHeight) {
      tags.push(`<meta property="og:image:width" content="${meta.imageWidth}" />`);
      tags.push(`<meta property="og:image:height" content="${meta.imageHeight}" />`);
    }
  }

  const withTitle = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  return withTitle.replace(/<\/head>/i, `    ${tags.join('\n    ')}\n  </head>`);
}
