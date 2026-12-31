import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { config } from './config.js';
import {
  attachAuth,
  claimApprovedAuthRequest,
  clearSession,
  consumeMagicLoginCode,
  createPushAuthRequest,
  createSession,
  getAuthRequest,
  requireOwner,
} from './auth.js';
import {
  approveSubjectSuggestion,
  approveWithMeBatch,
  approveWithMePhoto,
  attachPhotoLikes,
  attachSinglePhotoLikes,
  bulkDeletePhotoRows,
  bulkRestorePhotos,
  bulkSoftDeletePhotos,
  bulkUpdatePhotosField,
  cleanupEmptyClusters,
  closeDatabaseGracefully,
  createAlbum,
  createCollectionShare,
  createEvent,
  createShareLink,
  createSubjectReport,
  createSubjectSuggestion,
  deleteAlbum,
  deleteEvent,
  deletePhotoDetectionsInCluster,
  deleteShareLink,
  deleteSubjectCluster,
  deleteSubjectDetection,
  deleteWithMePhotoRow,
  detachPhotoFromSubjectCluster,
  ensureAlbumShareToken,
  ensurePhotoShareToken,
  findExistingFileHashes,
  getAboutProfile,
  getCharacterRecapYears,
  getCharacterYearRecap,
  getCounts,
  getDbHealth,
  getDetectionForAccess,
  getHomePayload,
  getPhotoById,
  getPhotoByShareToken,
  getPhotoRowForAccess,
  getPublicRecapYears,
  getSearchFacets,
  getShareRow,
  getSharedCollection,
  getSiteStats,
  getSubjectReportDetails,
  getYearRecapData,
  getWithMeBatchRows,
  getWithMeRowForAccess,
  isShareExpired,
  listAlbumPhotoFilesForZip,
  listAllPhotoFilesForZip,
  listAlbums,
  listAllTrashedPhotoRows,
  listClusterDetections,
  listClusterPhotoFilesForZip,
  listEvents,
  listExpiredTrashedPhotoRows,
  listPhotoDetections,
  listPhotoFilesByIdsForZip,
  listPhotos,
  listPhotosByCluster,
  listPendingSubjectReports,
  listPendingSubjectSuggestions,
  listSharePhotoFilesForZip,
  listShares,
  listSimilarSubjectClusters,
  listSqliteBackups,
  listSubjectClusters,
  listWithMePhotos,
  listYearRecapCharacters,
  mergeMultipleSubjectClusters,
  mergeSubjectClusters,
  recordStatEvent,
  rejectSubjectSuggestion,
  rejectWithMeBatchRows,
  repairInfoZipEncodedTitles,
  resolveSubjectReport,
  restoreAllTrashedPhotos,
  restorePhoto,
  revokeAlbumShareToken,
  revokePhotoShareToken,
  runSqliteBackup,
  saveAboutProfile,
  softDeletePhoto,
  togglePhotoLike,
  updateAlbum,
  updateEvent,
  updatePhoto,
  updatePhotos,
  updateSubjectCluster,
  updateWithMePhoto,
  verifySharePasswordAsync,
  type ZipPhotoRow,
} from './db.js';
import { aiSearch } from './ai.js';
import { renderHtmlWithOg, renderOgPreviewImage } from './og.js';
import { renderYearRecapPng } from './recap.js';
import { sanitizeZipSegment, streamZipToResponse, type ZipFileEntry } from './zip.js';
import {
  backfillMissingPhotoHashes,
  DuplicatePhotoError,
  processAndSavePhoto,
  processAndSaveWithMePhoto,
  removeAvatarImage,
  removeEventCoverImage,
  removePhotoFiles,
  removeRefSheetImage,
  removeSuitPhotoImage,
  removeWithMePhotoFiles,
  resolveMediaFile,
  resolveWithMeMediaFile,
  saveAvatarImage,
  saveEventCoverImage,
  saveRefSheetImage,
  saveSuitPhotoImage,
} from './media.js';
import { getPortraitFile, removeCropFiles } from './portraits.js';
import {
  sendLoginApprovalRequest,
  sendSubjectReportNotification,
  sendSubjectSuggestionNotification,
  sendWithMeSubmissionNotification,
  startTelegramBot,
  stopTelegramBot,
} from './telegram.js';
import {
  getArchiveJob,
  isSupportedArchiveName,
  startArchiveImportJob,
} from './archive.js';
import {
  abortChunkedUpload,
  appendUploadChunk,
  consumeChunkedUpload,
  initChunkedUpload,
} from './chunkedUpload.js';
import type { AboutProfile, AuthStatus, BatchPhotoPatch } from '../shared/types.js';

const app = express();
app.disable('x-powered-by');
const trustProxyRaw = process.env.TRUST_PROXY;
app.set('trust proxy', trustProxyRaw === 'false' || trustProxyRaw === '0' ? false : trustProxyRaw ? Number(trustProxyRaw) || 1 : 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(attachAuth);

// Basic CSRF Origin guard for authenticated state-changing browser requests
app.use((req, res, next) => {
  if (!req.isOwner || req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const origin = req.get('origin');
  if (!origin) {
    next();
    return;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const reqHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim().toLowerCase();
    if (reqHost && originHost !== reqHost) {
      res.status(403).json({ error: 'Запрос отклонён проверкой Origin' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Некорректный заголовок Origin' });
    return;
  }
  next();
});

// Reusable in-memory sliding-window rate limiter for public write / CPU-heavy endpoints
function createRateLimiter(opts: {
  windowMs: number;
  max: number;
  message: string;
  skipOwner?: boolean;
}): express.RequestHandler {
  const buckets = new Map<string, number[]>();
  const cleanup = setInterval(() => {
    const cutoff = Date.now() - opts.windowMs;
    for (const [k, arr] of buckets) {
      const fresh = arr.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, fresh);
    }
  }, Math.max(60_000, opts.windowMs));
  cleanup.unref();

  return (req, res, next) => {
    if (opts.skipOwner !== false && req.isOwner) {
      next();
      return;
    }
    const key = getClientIp(req);
    const now = Date.now();
    const cutoff = now - opts.windowMs;
    const recent = (buckets.get(key) || []).filter((t) => t > cutoff);
    if (recent.length >= opts.max) {
      const retryAfter = Math.max(1, Math.ceil((recent[0] + opts.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: opts.message });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}

const withMeUploadRateLimit = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 60,
  message: 'Слишком много загрузок, попробуйте через пару минут',
});
const searchByImageRateLimit = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 20,
  message: 'Слишком много поисков по фото, подождите пару минут',
});
const createShareCollectionRateLimit = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 20,
  message: 'Слишком много созданных подборок, попробуйте позже',
});
const shareUnlockRateLimit = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 12,
  message: 'Слишком много попыток ввода пароля, попробуйте через 15 минут',
  skipOwner: false,
});

// Progressive anti-spam cooldown & rate limit for auth login push requests
const AUTH_WINDOW_MS = 15 * 60_000; // 15 minutes
const AUTH_BASE_COOLDOWN_MS = 30_000; // 30s between requests
const AUTH_GLOBAL_COOLDOWN_MS = 20_000; // 20s minimum gap across all IPs
const AUTH_MAX_PER_IP_WINDOW = 6;
const AUTH_MAX_GLOBAL_WINDOW = 10;

const authHitsByIp = new Map<string, number[]>();
let authGlobalHits: number[] = [];

function getClientIp(req: express.Request): string {
  const cf = req.get('cf-connecting-ip');
  const real = req.get('x-real-ip');
  const xff = req.get('x-forwarded-for');
  const candidate = (cf || real || (xff ? xff.split(',')[0] : '') || req.ip || 'local').trim();
  return candidate.replace(/^::ffff:/i, '');
}

function checkAuthCooldown(ip: string): { ok: true; attemptCount: number } | { ok: false; retryAfterSec: number; reason: string } {
  const now = Date.now();
  const recentIp = (authHitsByIp.get(ip) || []).filter((ts) => now - ts < AUTH_WINDOW_MS);
  authGlobalHits = authGlobalHits.filter((ts) => now - ts < AUTH_WINDOW_MS);

  // Per-IP progressive cooldown: 30s -> 60s (after 3 attempts) -> 5 min (after 5 attempts)
  const lastIpHit = recentIp[recentIp.length - 1] || 0;
  if (lastIpHit > 0) {
    const requiredCooldownMs =
      recentIp.length >= 5
        ? 5 * 60_000
        : recentIp.length >= 3
          ? 60_000
          : AUTH_BASE_COOLDOWN_MS;
    const elapsed = now - lastIpHit;
    if (elapsed < requiredCooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((requiredCooldownMs - elapsed) / 1000));
      return {
        ok: false,
        retryAfterSec,
        reason: `Подождите ${retryAfterSec} сек. перед повторным запросом входа.`,
      };
    }
  }

  if (recentIp.length >= AUTH_MAX_PER_IP_WINDOW) {
    const oldest = recentIp[0];
    const retryAfterSec = Math.max(1, Math.ceil((AUTH_WINDOW_MS - (now - oldest)) / 1000));
    return {
      ok: false,
      retryAfterSec,
      reason: `Слишком много попыток входа. Повторите через ${Math.ceil(retryAfterSec / 60)} мин.`,
    };
  }

  // Global anti-flood guard across different IPs
  const lastGlobalHit = authGlobalHits[authGlobalHits.length - 1] || 0;
  if (lastGlobalHit > 0 && now - lastGlobalHit < AUTH_GLOBAL_COOLDOWN_MS) {
    const retryAfterSec = Math.max(1, Math.ceil((AUTH_GLOBAL_COOLDOWN_MS - (now - lastGlobalHit)) / 1000));
    return {
      ok: false,
      retryAfterSec,
      reason: `Слишком частые запросы входа. Подождите ${retryAfterSec} сек.`,
    };
  }
  if (authGlobalHits.length >= AUTH_MAX_GLOBAL_WINDOW) {
    const oldest = authGlobalHits[0];
    const retryAfterSec = Math.max(1, Math.ceil((AUTH_WINDOW_MS - (now - oldest)) / 1000));
    return {
      ok: false,
      retryAfterSec,
      reason: `Временно достигнут лимит запросов входа. Повторите через ${Math.ceil(retryAfterSec / 60)} мин.`,
    };
  }

  recentIp.push(now);
  authHitsByIp.set(ip, recentIp);
  authGlobalHits.push(now);
  return { ok: true, attemptCount: recentIp.length };
}

function parseUserAgentSummary(ua: string, chPlatform?: string, chMobile?: string): string {
  const s = (ua || '').trim();
  if (!s) return 'Неизвестный клиент';

  // Device type
  let device = 'ПК';
  if (/iPad|Tablet|PlayBook|Silk|(?:Android(?!.*Mobile))/i.test(s)) {
    device = 'Планшет';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(s) || chMobile === '?1') {
    device = 'Телефон';
  }

  // OS detection
  let osName = '';
  const cleanPlatform = (chPlatform || '').replace(/^"|"$/g, '').trim();
  if (/Windows NT 10\.0/i.test(s)) osName = 'Windows 10/11';
  else if (/Windows NT 6\.3/i.test(s)) osName = 'Windows 8.1';
  else if (/Windows NT 6\.1/i.test(s)) osName = 'Windows 7';
  else if (/Windows/i.test(s)) osName = 'Windows';
  else if (/iPhone/i.test(s)) {
    const v = s.match(/OS (\d+[_.\d]*)/i);
    osName = v ? `iOS ${v[1].replace(/_/g, '.')} (iPhone)` : 'iOS (iPhone)';
  } else if (/iPad/i.test(s)) {
    const v = s.match(/OS (\d+[_.\d]*)/i);
    osName = v ? `iPadOS ${v[1].replace(/_/g, '.')}` : 'iPadOS';
  } else if (/Android/i.test(s)) {
    const v = s.match(/Android\s+([\d.]+)/i);
    osName = v ? `Android ${v[1]}` : 'Android';
  } else if (/Mac OS X/i.test(s)) {
    const v = s.match(/Mac OS X\s+([\d_]+)/i);
    osName = v ? `macOS ${v[1].replace(/_/g, '.')}` : 'macOS';
  } else if (/CrOS/i.test(s)) osName = 'ChromeOS';
  else if (/Linux/i.test(s)) osName = 'Linux';
  else if (cleanPlatform) osName = cleanPlatform;

  // Browser detection
  let browser = '';
  const ya = s.match(/YaBrowser\/([\d.]+)/i);
  const edg = s.match(/EdgA?\/([\d.]+)/i);
  const opr = s.match(/(?:OPR|Opera)\/([\d.]+)/i);
  const vivaldi = s.match(/Vivaldi\/([\d.]+)/i);
  const ff = s.match(/(?:Firefox|FxiOS)\/([\d.]+)/i);
  const tg = /Telegram/i.test(s);
  const chrome = s.match(/(?:Chrome|CriOS)\/([\d.]+)/i);
  const safari = s.match(/Version\/([\d.]+).*Safari/i);

  if (ya) browser = `Яндекс.Браузер ${ya[1].split('.')[0]}`;
  else if (edg) browser = `Edge ${edg[1].split('.')[0]}`;
  else if (opr) browser = `Opera ${opr[1].split('.')[0]}`;
  else if (vivaldi) browser = `Vivaldi ${vivaldi[1].split('.')[0]}`;
  else if (ff) browser = `Firefox ${ff[1].split('.')[0]}`;
  else if (tg) browser = 'Telegram WebView';
  else if (chrome) browser = `Chrome ${chrome[1].split('.')[0]}`;
  else if (safari) browser = `Safari ${safari[1].split('.')[0]}`;

  if (!osName && !browser) {
    return s.slice(0, 80);
  }
  return [device, osName, browser].filter(Boolean).join(' · ');
}

function isPrivateOrLocalIp(ip: string): boolean {
  const s = ip.trim().toLowerCase();
  if (!s || s === 'local' || s === 'localhost' || s === '::1' || s === '127.0.0.1') return true;
  if (s.startsWith('127.') || s.startsWith('10.') || s.startsWith('192.168.') || s.startsWith('169.254.')) return true;
  if (s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80:')) return true;
  const m172 = s.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

async function lookupIpGeo(ip: string): Promise<{ location: string; isProxyOrHosting: boolean } | null> {
  if (isPrivateOrLocalIp(ip)) {
    return { location: 'Локальная сеть', isProxyOrHosting: false };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,isp,org,proxy,hosting&lang=ru`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      country?: string;
      regionName?: string;
      city?: string;
      isp?: string;
      org?: string;
      proxy?: boolean;
      hosting?: boolean;
    };
    if (data.status !== 'success') return null;
    const placeParts = [data.country, data.city || data.regionName].filter(Boolean);
    const provider = data.isp || data.org || '';
    const location = placeParts.length > 0
      ? provider
        ? `${placeParts.join(', ')} (${provider})`
        : placeParts.join(', ')
      : provider;
    return {
      location,
      isProxyOrHosting: Boolean(data.proxy || data.hosting),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function decodeUploadFilename(raw: string): string {
  // Only re-decode latin1 -> utf8 when all code units are <= 0xFF and contain high bytes (>= 0x80)
  if (!raw || /[^\x00-\xff]/.test(raw) || !/[\x80-\xff]/.test(raw)) return raw;
  const decoded = Buffer.from(raw, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? raw : decoded;
}

const onnxUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.tmpDir),
    filename: (_req, _file, cb) => {
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.onnx`);
    },
  }),
  limits: { fileSize: 350 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.onnx')) {
      cb(new Error('Поддерживаются только файлы моделей .onnx'));
      return;
    }
    cb(null, true);
  },
});

const archiveUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.tmpDir),
    filename: (_req, file, cb) => {
      const lower = file.originalname.toLowerCase();
      const ext = lower.endsWith('.tar.gz') ? '.tar.gz' : path.extname(lower) || '.zip';
      cb(null, `arch-${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const decoded = decodeUploadFilename(file.originalname);
    if (!isSupportedArchiveName(decoded)) {
      cb(new Error('Поддерживаются архивы .zip, .7z, .rar, .tar, .tgz'));
      return;
    }
    cb(null, true);
  },
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.tmpDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.img';
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 50 },
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|jpg|png|webp|avif)$/i.test(file.mimetype);
    if (!ok) {
      cb(new Error('Поддерживаются только изображения JPEG, PNG, WebP и AVIF'));
      return;
    }
    cb(null, true);
  },
});

// ---- Auth Routes ----
app.get('/api/auth/status', (req, res) => {
  const about = getAboutProfile();
  const payload: AuthStatus = {
    isOwner: req.isOwner,
    telegramConfigured: config.telegramConfigured,
    devAuthEnabled: config.devAuthEnabled,
    ownerName: about.displayName,
  };
  res.json(payload);
});

// Magic link entry from Telegram bot: /auth/tg?code=...
app.get('/auth/tg', (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code || !consumeMagicLoginCode(code)) {
    res.status(400).send('Ссылка для входа недействительна или устарела. Запросите новую команду /login у бота.');
    return;
  }
  createSession(res, req.get('user-agent') || '');
  res.redirect('/');
});

// Push login request from hidden modal -> sends inline confirmation to owner's TG bot
app.post('/api/auth/request', async (req, res) => {
  const ip = getClientIp(req);
  const limit = checkAuthCooldown(ip);
  if (!limit.ok) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({ error: limit.reason, retryAfterSec: limit.retryAfterSec });
    return;
  }
  if (!config.telegramConfigured) {
    res.status(400).json({ error: 'Telegram-бот ещё не настроен в .env' });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawUa = (req.get('user-agent') || '').trim();
  const deviceSummary = parseUserAgentSummary(
    rawUa,
    req.get('sec-ch-ua-platform') || undefined,
    req.get('sec-ch-ua-mobile') || undefined
  );
  const acceptLang = (req.get('accept-language') || '')
    .split(',')
    .map((x) => x.split(';')[0].trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');
  const screen = typeof body.screen === 'string' ? body.screen.trim().slice(0, 32) : '';
  const timezone = typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 64) : '';
  const pageUrl =
    (typeof body.pageUrl === 'string' ? body.pageUrl.trim() : req.get('referer') || req.get('origin') || '').slice(
      0,
      180
    );

  const geo = await lookupIpGeo(ip);
  const authReq = createPushAuthRequest();
  const sent = await sendLoginApprovalRequest(authReq.id, {
    deviceSummary,
    rawUserAgent: deviceSummary.includes('·') ? undefined : rawUa,
    ip,
    location: geo?.location,
    isProxyOrHosting: geo?.isProxyOrHosting,
    screen: screen || undefined,
    timezone: timezone || undefined,
    language: acceptLang || undefined,
    pageUrl: pageUrl || undefined,
    attemptCount: limit.attemptCount,
  });
  if (!sent) {
    res.status(502).json({ error: 'Не удалось отправить запрос в Telegram. Проверьте токен бота и TELEGRAM_OWNER_ID.' });
    return;
  }
  res.json({
    id: authReq.id,
    status: authReq.status,
    expiresAt: authReq.expires_at,
    cooldownSec: Math.ceil(AUTH_BASE_COOLDOWN_MS / 1000),
  });
});

app.get('/api/auth/request/:id', (req, res) => {
  const authReq = getAuthRequest(req.params.id);
  if (!authReq) {
    res.status(404).json({ error: 'Запрос не найден' });
    return;
  }
  res.json({ id: authReq.id, status: authReq.status });
});

app.post('/api/auth/request/:id/claim', (req, res) => {
  const ok = claimApprovedAuthRequest(req.params.id);
  if (!ok) {
    res.status(403).json({ error: 'Запрос не подтверждён или уже использован' });
    return;
  }
  createSession(res, req.get('user-agent') || '');
  res.json({ ok: true });
});

// Local development login fallback (strictly controlled by DEV_AUTH_ENABLED)
app.post('/api/auth/dev-login', (req, res) => {
  if (!config.devAuthEnabled) {
    res.status(403).json({ error: 'Локальный dev-вход отключён' });
    return;
  }
  createSession(res, req.get('user-agent') || '');
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  clearSession(req, res);
  res.json({ ok: true });
});

// Signed cookie helper for password-unlocked share links
const SHARE_UNLOCK_COOKIE = 'fyr_unlocked_shares';

function signShareList(tokens: string[]): string {
  const payload = Buffer.from(JSON.stringify(tokens), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function getUnlockedShareTokens(req: express.Request): Set<string> {
  const raw = req.cookies?.[SHARE_UNLOCK_COOKIE];
  if (typeof raw !== 'string') return new Set();
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return new Set();
  const expected = crypto.createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return new Set();
  }
  try {
    const arr = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function addUnlockedShareToken(req: express.Request, res: express.Response, token: string): void {
  const current = getUnlockedShareTokens(req);
  current.add(token);
  res.cookie(SHARE_UNLOCK_COOKIE, signShareList(Array.from(current).slice(-30)), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isSecureCookie,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

// Signed anonymous visitor token for guest photo likes (no registration needed)
const VISITOR_COOKIE = 'fyr_visitor';

function signVisitorId(id: string): string {
  const sig = crypto.createHmac('sha256', config.sessionSecret).update(id).digest('base64url');
  return `${id}.${sig}`;
}

function getVisitorId(req: express.Request): string | null {
  const raw = req.cookies?.[VISITOR_COOKIE];
  if (typeof raw !== 'string') return null;
  const [id, sig] = raw.split('.');
  if (!id || !sig || id.length > 64) return null;
  const expected = crypto.createHmac('sha256', config.sessionSecret).update(id).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  return id;
}

function ensureVisitorId(req: express.Request, res: express.Response): string {
  const existing = getVisitorId(req);
  if (existing) return existing;
  const created = crypto.randomBytes(16).toString('hex');
  res.cookie(VISITOR_COOKIE, signVisitorId(created), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isSecureCookie,
    maxAge: 365 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  return created;
}

function buildZipEntriesFromPhotoRows(
  files: ZipPhotoRow[],
  quality: 'original' | 'web',
  groupByAlbum = false
): ZipFileEntry[] {
  const entries: ZipFileEntry[] = [];
  for (const f of files) {
    const resolved = resolveMediaFile(quality === 'web' ? 'medium' : 'original', f.id, f.filename);
    if (!resolved) continue;
    const ext = quality === 'web' ? '.webp' : path.extname(f.filename) || '.jpg';
    const base = sanitizeZipSegment(f.title || path.basename(f.original_name || f.filename, path.extname(f.original_name || f.filename)), f.id);
    const fileEntry = `${base}${ext}`;
    const entryName = groupByAlbum
      ? `${sanitizeZipSegment(f.album_name || (f.is_private ? 'Скрытые' : 'Без альбома'), 'Без альбома')}/${fileEntry}`
      : fileEntry;
    entries.push({
      filePath: resolved.filePath,
      entryName,
    });
  }
  return entries;
}

// ---- Avatar & With-Me Media Serving ----
app.get('/api/media/avatar', (_req, res) => {
  if (!fs.existsSync(config.avatarPath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.type('image/webp');
  res.sendFile(path.basename(config.avatarPath), {
    root: path.dirname(config.avatarPath),
    dotfiles: 'allow',
  });
});

app.get('/api/media/refsheet', (_req, res) => {
  if (!fs.existsSync(config.refSheetPath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.type('image/webp');
  res.sendFile(path.basename(config.refSheetPath), {
    root: path.dirname(config.refSheetPath),
    dotfiles: 'allow',
  });
});

app.get('/api/media/suit-photos/:id', (req, res) => {
  const safeId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) {
    res.status(404).end();
    return;
  }
  const filePath = path.join(config.suitPhotosDir, `${safeId}.webp`);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.type('image/webp');
  res.sendFile(path.basename(filePath), {
    root: path.dirname(filePath),
    dotfiles: 'allow',
  });
});

app.get('/api/media/event-covers/:id', (req, res) => {
  const safeId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) {
    res.status(404).end();
    return;
  }
  const filePath = path.join(config.eventCoversDir, `${safeId}.webp`);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.type('image/webp');
  res.sendFile(path.basename(filePath), {
    root: path.dirname(filePath),
    dotfiles: 'allow',
  });
});

app.get('/api/media/crops/:id', (req, res) => {
  const det = getDetectionForAccess(String(req.params.id), req.isOwner);
  if (!det) {
    res.status(404).end();
    return;
  }
  const filePath = path.join(config.cropsDir, det.cropFilename);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', req.isOwner ? 'private, max-age=3600' : 'public, max-age=86400');
  res.type('image/webp');
  res.sendFile(path.basename(filePath), {
    root: path.dirname(filePath),
    dotfiles: 'allow',
  });
});

app.get('/api/media/portraits/:id', async (req, res) => {
  const id = String(req.params.id);
  const det = getDetectionForAccess(id, req.isOwner);
  if (!det) {
    res.status(404).end();
    return;
  }
  const size = req.query.size === 'l' ? 'l' : 'm';
  const filePath =
    (await getPortraitFile({ ...det, detectionId: id }, size)) ?? path.join(config.cropsDir, det.cropFilename);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', req.isOwner ? 'private, max-age=3600' : 'public, max-age=86400');
  res.type('image/webp');
  res.sendFile(path.basename(filePath), {
    root: path.dirname(filePath),
    dotfiles: 'allow',
  });
});

app.get('/api/media/with-me/:variant/:id', (req, res) => {
  const { variant, id } = req.params;
  const row = getWithMeRowForAccess(id, req.isOwner);
  if (!row) {
    res.status(404).end();
    return;
  }
  const resolved = resolveWithMeMediaFile(variant, row.id, row.filename);
  if (!resolved || !fs.existsSync(resolved.filePath)) {
    res.status(404).end();
    return;
  }
  if (row.status === 'pending') {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  if (resolved.contentType) res.type(resolved.contentType);
  else res.type(row.mime_type);
  res.sendFile(path.basename(resolved.filePath), {
    root: path.dirname(resolved.filePath),
    dotfiles: 'allow',
  });
});

// ---- Protected Media Serving ----
app.get('/api/media/:variant/:id', (req, res) => {
  const { variant, id } = req.params;
  const shareToken = typeof req.query.share === 'string' ? req.query.share : undefined;
  const shareColToken = typeof req.query.shareCol === 'string' ? req.query.shareCol : undefined;
  const unlocked = shareColToken ? getUnlockedShareTokens(req) : undefined;
  const row = getPhotoRowForAccess(id, req.isOwner, shareToken, shareColToken, unlocked, variant);
  if (!row) {
    res.status(404).end();
    return;
  }

  const resolved = resolveMediaFile(variant, row.id, row.filename);
  if (!resolved || !fs.existsSync(resolved.filePath)) {
    res.status(404).end();
    return;
  }

  const isPrivate = Boolean(row.is_private) || Boolean(row.album_is_private);
  if (isPrivate) {
    res.setHeader('Cache-Control', 'private, max-age=300, must-revalidate');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }

  if (variant === 'original' && !req.isOwner) {
    recordStatEvent('download_original', row.id);
  }

  if (resolved.contentType) {
    res.type(resolved.contentType);
  } else {
    res.type(row.mime_type);
  }
  // Pass filename + root dir so dot-segments in parent paths (e.g. .gemini) never trigger Express 5 dotfile 400
  res.sendFile(path.basename(resolved.filePath), {
    root: path.dirname(resolved.filePath),
    dotfiles: 'allow',
  });
});

// ---- Gallery API ----
app.get('/api/counts', (req, res) => {
  const includePrivate = req.isOwner && req.query.hidePrivate !== '1';
  res.json(getCounts(req.isOwner, includePrivate));
});

function sendJsonCompressed(req: express.Request, res: express.Response, data: unknown) {
  const json = JSON.stringify(data);
  const etag = `W/"${crypto.createHash('sha1').update(json).digest('base64url').slice(0, 18)}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', req.isOwner ? 'private, no-cache' : 'public, max-age=0, must-revalidate');
  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (json.length > 4096 && /\bgzip\b/i.test(acceptEncoding)) {
    zlib.gzip(Buffer.from(json, 'utf8'), { level: 4 }, (err, compressed) => {
      if (err) {
        res.type('application/json; charset=utf-8').send(json);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.type('application/json; charset=utf-8').send(compressed);
    });
    return;
  }
  res.type('application/json; charset=utf-8').send(json);
}

app.get('/api/health', (_req, res) => {
  const dbHealth = getDbHealth();
  const mem = process.memoryUsage();
  res.status(dbHealth.ok ? 200 : 503).json({
    ok: dbHealth.ok,
    uptimeSec: Math.round(process.uptime()),
    memoryMB: {
      rss: Math.round(mem.rss / 1e6),
      heapUsed: Math.round(mem.heapUsed / 1e6),
    },
    db: dbHealth,
    ai: {
      modelsReady: aiSearch.getStatus().modelsReady,
      isIndexing: aiSearch.getStatus().isIndexing,
    },
  });
});

app.get('/api/home', (req, res) => {
  const includePrivate = req.isOwner && req.query.hidePrivate !== '1';
  sendJsonCompressed(
    req,
    res,
    getHomePayload({
      isOwner: req.isOwner,
      includePrivate,
      visitorId: getVisitorId(req) ?? undefined,
    })
  );
});

app.get('/api/photos', (req, res) => {
  const includePrivate = req.isOwner && req.query.hidePrivate !== '1';
  const section = typeof req.query.section === 'string' ? req.query.section : 'all';
  const albumId = typeof req.query.albumId === 'string' ? req.query.albumId : undefined;
  const search = typeof req.query.q === 'string' ? req.query.q : undefined;
  const sort =
    req.query.sort === 'oldest' ? 'oldest' : req.query.sort === 'popular' ? 'popular' : 'newest';

  if (albumId && !req.isOwner) {
    recordStatEvent('album_view', albumId);
  }

  sendJsonCompressed(
    req,
    res,
    listPhotos({
      isOwner: req.isOwner,
      includePrivate,
      section,
      albumId,
      search,
      sort,
      visitorId: getVisitorId(req),
    })
  );
});

app.get('/api/photos/zip', requireOwner, async (req, res) => {
  const quality = req.query.quality === 'web' ? 'web' : 'original';
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  const files = listAllPhotoFilesForZip({ hidePrivate });
  if (files.length === 0) {
    res.status(404).json({ error: 'Фотографии не найдены' });
    return;
  }
  const entries = buildZipEntriesFromPhotoRows(files, quality, true);
  if (entries.length === 0) {
    res.status(404).json({ error: 'Файлы не найдены' });
    return;
  }
  req.setTimeout(0);
  res.setTimeout(0);
  const stamp = new Date().toISOString().slice(0, 10);
  const archiveName = `fyr-all-photos-${stamp}${quality === 'web' ? '-web' : ''}`;
  recordStatEvent('download_zip_all', quality);
  await streamZipToResponse(res, archiveName, entries);
});

app.post('/api/photos/zip', requireOwner, express.urlencoded({ extended: false, limit: '4mb' }), async (req, res) => {
  const quality = req.body?.quality === 'web' ? 'web' : 'original';
  let rawIds = req.body?.photoIds;
  let photoIds: string[] = [];
  if (Array.isArray(rawIds)) {
    photoIds = rawIds.map((v) => String(v || '').trim()).filter(Boolean);
  } else if (typeof rawIds === 'string' && rawIds.trim()) {
    try {
      const parsed = JSON.parse(rawIds);
      if (Array.isArray(parsed)) {
        photoIds = parsed.map((v) => String(v || '').trim()).filter(Boolean);
      }
    } catch {
      photoIds = rawIds
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
    }
  }
  if (photoIds.length === 0) {
    res.status(400).json({ error: 'Не выбраны фотографии для архива' });
    return;
  }
  const files = listPhotoFilesByIdsForZip(photoIds);
  if (files.length === 0) {
    res.status(404).json({ error: 'Фотографии не найдены' });
    return;
  }
  const entries = buildZipEntriesFromPhotoRows(files, quality, false);
  if (entries.length === 0) {
    res.status(404).json({ error: 'Файлы не найдены' });
    return;
  }
  req.setTimeout(0);
  res.setTimeout(0);
  const stamp = new Date().toISOString().slice(0, 10);
  const archiveName = `fyr-selected-${entries.length}-${stamp}${quality === 'web' ? '-web' : ''}`;
  recordStatEvent('download_zip_all', `selected-${quality}`);
  await streamZipToResponse(res, archiveName, entries);
});

app.get('/api/photos/:id', (req, res) => {
  const photo = attachSinglePhotoLikes(getPhotoById(req.params.id, req.isOwner), getVisitorId(req));
  if (!photo) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  if (!req.isOwner) {
    recordStatEvent('photo_view', photo.id);
  }
  res.json(photo);
});

// Guest & owner photo likes (no login required, persisted via signed visitor cookie)
app.post('/api/photos/:id/like', (req, res) => {
  const id = String(req.params.id || '');
  const shareToken = typeof req.body?.shareToken === 'string' ? req.body.shareToken : undefined;
  const shareColToken = typeof req.body?.shareColToken === 'string' ? req.body.shareColToken : undefined;
  const unlocked = shareColToken ? getUnlockedShareTokens(req) : undefined;
  const row = getPhotoRowForAccess(id, req.isOwner, shareToken, shareColToken, unlocked);
  if (!row || row.deleted_at) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  const visitorId = ensureVisitorId(req, res);
  const result = togglePhotoLike(row.id, visitorId);
  res.json(result);
});

// Public/private photo share link lookup
app.get('/api/share/:token', (req, res) => {
  const photo = attachSinglePhotoLikes(getPhotoByShareToken(String(req.params.token)), getVisitorId(req));
  if (!photo) {
    res.status(404).json({ error: 'Ссылка недействительна или фото удалено' });
    return;
  }
  res.json(photo);
});

// Create share link (owner can share private or public; guests get direct public /photo/:id link)
app.post('/api/photos/:id/share', (req, res) => {
  const id = String(req.params.id);
  const photo = getPhotoById(id, req.isOwner);
  if (!photo) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  if (!photo.isPrivate) {
    res.json({ path: `/photo/${photo.id}`, token: null });
    return;
  }
  if (!req.isOwner) {
    res.status(403).json({ error: 'Нет доступа' });
    return;
  }
  const token = ensurePhotoShareToken(id);
  if (!token) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  res.json({ path: `/s/${token}`, token });
});

app.delete('/api/photos/:id/share', requireOwner, (req, res) => {
  revokePhotoShareToken(String(req.params.id));
  res.json({ ok: true });
});

function scheduleBackgroundFileCleanup(
  photos: Array<{ id: string; filename: string }>,
  cropFilenames: string[]
): void {
  if (photos.length === 0 && cropFilenames.length === 0) return;
  void (async () => {
    const batchSize = 32;
    for (let i = 0; i < photos.length; i += batchSize) {
      const slice = photos.slice(i, i + batchSize);
      await Promise.allSettled(slice.map((p) => removePhotoFiles(p.id, p.filename)));
    }
    for (let i = 0; i < cropFilenames.length; i += 64) {
      const slice = cropFilenames.slice(i, i + 64);
      await Promise.allSettled(
        slice.map((fn) => removeCropFiles(fn))
      );
    }
  })();
}

async function permanentlyDeletePhotoById(id: string): Promise<boolean> {
  const removed = bulkDeletePhotoRows([id]);
  if (removed.photos.length === 0) return false;
  aiSearch.invalidateVectorCache();
  scheduleBackgroundFileCleanup(removed.photos, removed.cropFilenames);
  return true;
}

async function purgeExpiredTrash(retentionDays = 30): Promise<number> {
  const expired = listExpiredTrashedPhotoRows(retentionDays);
  if (expired.length === 0) return 0;
  const removed = bulkDeletePhotoRows(expired.map((r) => r.id));
  if (removed.photos.length > 0) {
    cleanupEmptyClusters();
    scheduleBackgroundFileCleanup(removed.photos, removed.cropFilenames);
  }
  return removed.photos.length;
}

// Batch actions for selected photos (owner only)
app.post('/api/photos/batch', requireOwner, async (req, res) => {
  const body = req.body || {};
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === 'string') : [];
  const action = typeof body.action === 'string' ? body.action : '';

  if (ids.length === 0) {
    res.status(400).json({ error: 'Не выбрано ни одной фотографии' });
    return;
  }

  let affected = 0;
  if (action === 'delete') {
    affected = bulkSoftDeletePhotos(ids);
  } else if (action === 'restore') {
    affected = bulkRestorePhotos(ids);
  } else if (action === 'purge') {
    const removed = bulkDeletePhotoRows(ids);
    affected = removed.photos.length;
    if (affected > 0) {
      cleanupEmptyClusters();
      scheduleBackgroundFileCleanup(removed.photos, removed.cropFilenames);
    }
  } else if (action === 'favorite') {
    affected = bulkUpdatePhotosField(ids, { isFavorite: Boolean(body.value) });
  } else if (action === 'private') {
    affected = bulkUpdatePhotosField(ids, { isPrivate: Boolean(body.value) });
  } else if (action === 'album') {
    const albumId = typeof body.albumId === 'string' && body.albumId ? body.albumId : null;
    affected = bulkUpdatePhotosField(ids, { albumId });
  } else if (action === 'place') {
    const place = typeof body.place === 'string' ? body.place.trim() : undefined;
    const lat = body.lat === null || typeof body.lat === 'number' ? body.lat : undefined;
    const lng = body.lng === null || typeof body.lng === 'number' ? body.lng : undefined;
    affected = bulkUpdatePhotosField(ids, { place, lat, lng });
  } else if (action === 'edit') {
    const raw = body.patch && typeof body.patch === 'object' ? body.patch : {};
    const text = (v: unknown) => (typeof v === 'string' ? v.trim() : undefined);
    const coord = (v: unknown) => (v === null || (typeof v === 'number' && Number.isFinite(v)) ? v : undefined);
    const patch: BatchPhotoPatch = {
      title: text(raw.title) || undefined,
      description: text(raw.description),
      place: text(raw.place),
      lat: coord(raw.lat),
      lng: coord(raw.lng),
      albumId: raw.albumId === null || typeof raw.albumId === 'string' ? raw.albumId || null : undefined,
      isPrivate: typeof raw.isPrivate === 'boolean' ? raw.isPrivate : undefined,
    };
    if (raw.takenAt && typeof raw.takenAt === 'object') {
      const dates = Object.entries(raw.takenAt as Record<string, unknown>);
      if (dates.some(([, v]) => typeof v !== 'string' || Number.isNaN(Date.parse(v)))) {
        res.status(400).json({ error: 'Некорректная дата съёмки' });
        return;
      }
      patch.takenAt = Object.fromEntries(dates.map(([id, v]) => [id, new Date(v as string).toISOString()]));
    }
    if (patch.albumId && !listAlbums(true, true).some((a) => a.id === patch.albumId)) {
      res.status(400).json({ error: 'Альбом не найден' });
      return;
    }
    if (Object.values(patch).every((v) => v === undefined)) {
      res.status(400).json({ error: 'Нечего менять' });
      return;
    }
    affected = updatePhotos(ids, patch);
  } else {
    res.status(400).json({ error: 'Неизвестное действие' });
    return;
  }

  res.json({ ok: true, affected });
});

// Shared links management (owner) & public viewing
app.get('/api/shares', requireOwner, (_req, res) => {
  res.json(listShares());
});

app.post('/api/shares', requireOwner, (req, res) => {
  try {
    const body = req.body || {};
    const kind = body.kind;
    if (kind !== 'photo' && kind !== 'album' && kind !== 'collection') {
      res.status(400).json({ error: 'Некорректный тип ссылки' });
      return;
    }
    const { token } = createShareLink({
      kind,
      albumId: typeof body.albumId === 'string' ? body.albumId : null,
      photoIds: Array.isArray(body.photoIds) ? body.photoIds.filter((x: unknown) => typeof x === 'string') : [],
      customSlug: typeof body.customSlug === 'string' ? body.customSlug : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      expiresAt: typeof body.expiresAt === 'string' ? body.expiresAt : null,
      showMetadata: body.showMetadata !== false,
      allowDownload: body.allowDownload !== false,
    });
    res.status(201).json({ token, path: `/share/${token}` });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Не удалось создать ссылку' });
  }
});

app.delete('/api/shares/:token', requireOwner, (req, res) => {
  const ok = deleteShareLink(String(req.params.token));
  if (!ok) {
    res.status(404).json({ error: 'Ссылка не найдена' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/shares/:token', (req, res) => {
  const token = String(req.params.token);
  const unlocked = getUnlockedShareTokens(req).has(token);
  const result = getSharedCollection(token, { isOwner: req.isOwner, unlocked });
  if (result.status === 'not_found') {
    res.status(404).json({ error: 'Ссылка не найдена или удалена' });
    return;
  }
  if (result.status === 'expired') {
    res.status(410).json({ error: 'Срок действия ссылки истёк' });
    return;
  }
  if (!req.isOwner) {
    recordStatEvent('share_view', token);
  }
  res.json({
    ...result.data,
    photos: attachPhotoLikes(result.data.photos, getVisitorId(req)),
  });
});

app.get('/api/shares/:token/zip', async (req, res) => {
  const token = String(req.params.token || '');
  const quality = req.query.quality === 'web' ? 'web' : 'original';
  const unlocked = getUnlockedShareTokens(req);
  if (req.isOwner) unlocked.add(token);
  const bundle = listSharePhotoFilesForZip(token, unlocked);
  if (!bundle || bundle.files.length === 0) {
    res.status(404).json({ error: 'Подборка не найдена или скачивание отключено' });
    return;
  }
  const entries = buildZipEntriesFromPhotoRows(bundle.files, quality);
  if (entries.length === 0) {
    res.status(404).json({ error: 'Файлы не найдены' });
    return;
  }
  if (!req.isOwner) {
    recordStatEvent('download_zip_share', token);
  }
  await streamZipToResponse(res, `${bundle.title}${quality === 'web' ? '-web' : ''}`, entries);
});

app.post('/api/shares/:token/unlock', shareUnlockRateLimit, async (req, res) => {
  const token = String(req.params.token);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const share = getShareRow(token);
  if (!share) {
    res.status(404).json({ error: 'Ссылка не найдена' });
    return;
  }
  if (isShareExpired(share)) {
    res.status(410).json({ error: 'Срок действия ссылки истёк' });
    return;
  }
  if (share.password_hash && !(await verifySharePasswordAsync(password, share.password_hash))) {
    res.status(403).json({ error: 'Неверный пароль' });
    return;
  }
  addUnlockedShareToken(req, res, token);
  const result = getSharedCollection(token, { isOwner: req.isOwner, unlocked: true });
  if (result.status !== 'ok') {
    res.status(404).json({ error: 'Ссылка не найдена' });
    return;
  }
  res.json(result.data);
});

app.post('/api/shares/collection', createShareCollectionRateLimit, (req, res) => {
  const rawIds: string[] = Array.isArray(req.body?.ids)
    ? req.body.ids.filter((x: unknown) => typeof x === 'string')
    : [];
  const uniqueIds = Array.from(new Set(rawIds)).slice(0, 200);
  // Strictly enforce visibility: guests can ONLY share public photos
  const allowedIds = req.isOwner
    ? uniqueIds.filter((id) => Boolean(getPhotoRowForAccess(id, true)))
    : uniqueIds.filter((id) => Boolean(getPhotoRowForAccess(id, false)));

  if (allowedIds.length === 0) {
    res.status(400).json({ error: 'Выберите хотя бы одно доступное фото' });
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
  const { token } = createCollectionShare(allowedIds, title);
  res.status(201).json({ path: `/share/${token}`, token });
});

app.get('/api/albums/:id/zip', async (req, res) => {
  const id = String(req.params.id || '');
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  const quality = req.query.quality === 'web' ? 'web' : 'original';
  const bundle = listAlbumPhotoFilesForZip(id, { isOwner: req.isOwner, hidePrivate });
  if (!bundle || bundle.files.length === 0) {
    res.status(404).json({ error: 'Альбом не найден или пуст' });
    return;
  }
  const entries = buildZipEntriesFromPhotoRows(bundle.files, quality);
  if (entries.length === 0) {
    res.status(404).json({ error: 'Файлы альбома не найдены' });
    return;
  }
  if (!req.isOwner) {
    recordStatEvent('download_zip_album', id);
  }
  await streamZipToResponse(res, `${bundle.albumName}${quality === 'web' ? '-web' : ''}`, entries);
});

app.post('/api/albums/:id/share', (req, res) => {
  const id = String(req.params.id);
  const all = listAlbums(req.isOwner, req.isOwner);
  const album = all.find((a) => a.id === id);
  if (!album) {
    res.status(404).json({ error: 'Альбом не найден' });
    return;
  }
  if (!album.isPrivate) {
    res.json({ path: `/albums/${album.id}`, token: null });
    return;
  }
  if (!req.isOwner) {
    res.status(403).json({ error: 'Нет доступа' });
    return;
  }
  const token = ensureAlbumShareToken(album.id);
  if (!token) {
    res.status(404).json({ error: 'Альбом не найден' });
    return;
  }
  res.json({ path: `/share/${token}`, token });
});

app.delete('/api/albums/:id/share', requireOwner, (req, res) => {
  revokeAlbumShareToken(String(req.params.id));
  res.json({ ok: true });
});

app.post('/api/photos/upload', requireOwner, upload.array('files'), async (req, res) => {
  try {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Выберите хотя бы одно изображение' });
      return;
    }

    const albumId = typeof req.body.albumId === 'string' && req.body.albumId ? req.body.albumId : null;
    const isPrivate = req.body.isPrivate === 'true' || req.body.isPrivate === '1';
    const isFavorite = req.body.isFavorite === 'true' || req.body.isFavorite === '1';
    const place = typeof req.body.place === 'string' ? req.body.place.trim() : '';
    const customTitle = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const latRaw = typeof req.body.lat === 'string' && req.body.lat.trim() !== '' ? Number(req.body.lat) : null;
    const lngRaw = typeof req.body.lng === 'string' && req.body.lng.trim() !== '' ? Number(req.body.lng) : null;
    const hasCustomCoords =
      latRaw !== null && lngRaw !== null && Number.isFinite(latRaw) && Number.isFinite(lngRaw);

    const deferIndex = req.body.deferIndex === 'true' || req.body.deferIndex === '1';

    const saved = [];
    const duplicates: Array<{ originalName: string; existingId: string; existingTitle: string }> = [];
    for (const file of files) {
      // Safely decode filename without corrupting already-UTF-8 Cyrillic
      const decodedName = decodeUploadFilename(file.originalname);
      try {
        const photo = await processAndSavePhoto(file.path, decodedName, file.mimetype, {
          title: files.length === 1 && customTitle ? customTitle : undefined,
          albumId,
          place,
          isPrivate,
          isFavorite,
          overrideExif: hasCustomCoords ? { lat: Number(latRaw.toFixed(6)), lng: Number(lngRaw.toFixed(6)) } : undefined,
        });
        saved.push(photo);
        if (!deferIndex) {
          aiSearch.enqueuePhoto(photo.id);
        }
      } catch (err) {
        if (err instanceof DuplicatePhotoError) {
          duplicates.push({
            originalName: decodedName,
            existingId: err.existingId,
            existingTitle: err.existingTitle,
          });
          continue;
        }
        throw err;
      }
    }

    if (saved.length === 0 && duplicates.length > 0) {
      res.status(409).json({
        duplicate: true,
        existingId: duplicates[0].existingId,
        existingTitle: duplicates[0].existingTitle,
        error: 'Уже есть в галерее (дубликат)',
      });
      return;
    }

    res.status(201).json(saved);
  } catch (err) {
    // Cleanup any remaining temp files on failure
    const files = (req.files as Express.Multer.File[]) || [];
    for (const file of files) {
      if (file.path) fs.unlink(file.path, () => undefined);
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки' });
  }
});

// Owner-only batch SHA-256 pre-check so duplicate photos skip network upload completely
app.post('/api/photos/check-duplicates', requireOwner, (req, res) => {
  const hashes = Array.isArray(req.body?.hashes)
    ? req.body.hashes.filter((x: unknown) => typeof x === 'string')
    : [];
  const existing = findExistingFileHashes(hashes);
  res.json({ existing });
});

// Owner-only archive upload (.zip, .7z, .rar, .tar, .tgz) -> background extraction + photo import
app.post('/api/photos/upload-archive', requireOwner, archiveUpload.single('archive'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Выберите файл архива (.zip, .7z, .rar, .tar, .tgz)' });
      return;
    }
    const decodedName = decodeUploadFilename(req.file.originalname);
    const albumId = typeof req.body.albumId === 'string' && req.body.albumId ? req.body.albumId : null;
    const isPrivate = req.body.isPrivate === 'true' || req.body.isPrivate === '1';
    const isFavorite = req.body.isFavorite === 'true' || req.body.isFavorite === '1';
    const place = typeof req.body.place === 'string' ? req.body.place.trim() : '';
    const latRaw = typeof req.body.lat === 'string' && req.body.lat.trim() !== '' ? Number(req.body.lat) : null;
    const lngRaw = typeof req.body.lng === 'string' && req.body.lng.trim() !== '' ? Number(req.body.lng) : null;
    const hasCustomCoords =
      latRaw !== null && lngRaw !== null && Number.isFinite(latRaw) && Number.isFinite(lngRaw);

    const deferIndex = req.body.deferIndex === 'true' || req.body.deferIndex === '1';

    const job = startArchiveImportJob(req.file.path, decodedName, {
      albumId,
      place,
      isPrivate,
      isFavorite,
      overrideExif: hasCustomCoords ? { lat: Number(latRaw.toFixed(6)), lng: Number(lngRaw.toFixed(6)) } : undefined,
      deferIndex,
    });
    res.status(202).json(job);
  } catch (err) {
    if (req.file?.path) fs.unlink(req.file.path, () => undefined);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки архива' });
  }
});

app.get('/api/photos/archive-jobs/:jobId', requireOwner, (req, res) => {
  const job = getArchiveJob(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Задача импорта архива не найдена' });
    return;
  }
  res.json(job);
});

// ---- Owner-Only Chunked Uploads (bypasses 100 MB proxy / Cloudflare request limits) ----
const rawChunkParser = express.raw({
  type: 'application/octet-stream',
  limit: '25mb',
});

app.post('/api/uploads/init', requireOwner, async (req, res) => {
  try {
    const kind = req.body?.kind === 'model' || req.body?.kind === 'archive' ? req.body.kind : null;
    const filename = typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
    const totalSize = Number(req.body?.totalSize);
    if (!kind || !filename) {
      res.status(400).json({ error: 'Некорректные параметры загрузки' });
      return;
    }
    if (kind === 'model' && !filename.toLowerCase().endsWith('.onnx')) {
      res.status(400).json({ error: 'Поддерживаются только файлы моделей .onnx' });
      return;
    }
    if (kind === 'archive' && !isSupportedArchiveName(filename)) {
      res.status(400).json({ error: 'Поддерживаются архивы .zip, .7z, .rar, .tar, .tgz' });
      return;
    }
    const maxSize = kind === 'model' ? 400 * 1024 * 1024 : 50 * 1024 * 1024 * 1024;
    const result = await initChunkedUpload(kind, filename, totalSize, maxSize);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка инициализации загрузки' });
  }
});

app.post('/api/uploads/:id/chunk', requireOwner, rawChunkParser, async (req, res) => {
  try {
    const id = String(req.params.id || '');
    const offset = Number(req.query.offset ?? -1);
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (body.length === 0) {
      res.status(400).json({ error: 'Пустой фрагмент файла' });
      return;
    }
    const progress = await appendUploadChunk(id, offset, body);
    res.json(progress);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка приёма фрагмента' });
  }
});

app.delete('/api/uploads/:id', requireOwner, async (req, res) => {
  await abortChunkedUpload(String(req.params.id || ''));
  res.json({ ok: true });
});

app.post('/api/photos/upload-archive/from-upload', requireOwner, (req, res) => {
  let filePath: string | null = null;
  try {
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
    const consumed = consumeChunkedUpload(uploadId, 'archive');
    filePath = consumed.filePath;

    const albumId = typeof req.body.albumId === 'string' && req.body.albumId ? req.body.albumId : null;
    const isPrivate = Boolean(req.body.isPrivate);
    const isFavorite = Boolean(req.body.isFavorite);
    const place = typeof req.body.place === 'string' ? req.body.place.trim() : '';
    const latRaw = typeof req.body.lat === 'number' ? req.body.lat : null;
    const lngRaw = typeof req.body.lng === 'number' ? req.body.lng : null;
    const hasCustomCoords =
      latRaw !== null && lngRaw !== null && Number.isFinite(latRaw) && Number.isFinite(lngRaw);

    const deferIndex = Boolean(req.body.deferIndex);

    const job = startArchiveImportJob(consumed.filePath, consumed.originalName, {
      albumId,
      place,
      isPrivate,
      isFavorite,
      overrideExif: hasCustomCoords ? { lat: Number(latRaw.toFixed(6)), lng: Number(lngRaw.toFixed(6)) } : undefined,
      deferIndex,
    });
    res.status(202).json(job);
  } catch (err) {
    if (filePath) fs.unlink(filePath, () => undefined);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка запуска импорта архива' });
  }
});

app.patch('/api/photos/:id', requireOwner, (req, res) => {
  const body = req.body || {};
  const id = String(req.params.id);
  const updated = updatePhoto(id, {
    title: typeof body.title === 'string' ? body.title : undefined,
    description: typeof body.description === 'string' ? body.description : undefined,
    albumId: body.albumId === null || typeof body.albumId === 'string' ? body.albumId : undefined,
    place: typeof body.place === 'string' ? body.place : undefined,
    isFavorite: typeof body.isFavorite === 'boolean' ? body.isFavorite : undefined,
    isPrivate: typeof body.isPrivate === 'boolean' ? body.isPrivate : undefined,
    lat: body.lat === null || typeof body.lat === 'number' ? body.lat : undefined,
    lng: body.lng === null || typeof body.lng === 'number' ? body.lng : undefined,
    takenAt: body.takenAt === null || typeof body.takenAt === 'string' ? body.takenAt : undefined,
  });

  if (!updated) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  res.json(updated);
});

app.delete('/api/photos/:id', requireOwner, async (req, res) => {
  const id = String(req.params.id);
  const permanent = req.query.permanent === '1';
  if (permanent) {
    const ok = await permanentlyDeletePhotoById(id);
    if (!ok) {
      res.status(404).json({ error: 'Фото не найдено' });
      return;
    }
    cleanupEmptyClusters();
    res.json({ ok: true, permanent: true });
    return;
  }
  if (!softDeletePhoto(id)) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  res.json({ ok: true, permanent: false });
});

app.post('/api/photos/:id/restore', requireOwner, (req, res) => {
  const id = String(req.params.id);
  if (!restorePhoto(id)) {
    res.status(404).json({ error: 'Фото не найдено в корзине' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/trash/restore-all', requireOwner, (_req, res) => {
  const restored = restoreAllTrashedPhotos();
  res.json({ ok: true, restored });
});

app.delete('/api/trash', requireOwner, async (_req, res) => {
  const rows = listAllTrashedPhotoRows();
  if (rows.length === 0) {
    res.json({ ok: true, deleted: 0 });
    return;
  }
  const removed = bulkDeletePhotoRows(rows.map((r) => r.id));
  if (removed.photos.length > 0) {
    cleanupEmptyClusters();
    scheduleBackgroundFileCleanup(removed.photos, removed.cropFilenames);
  }
  res.json({ ok: true, deleted: removed.photos.length });
});

// ---- Albums API ----
app.get('/api/albums', (req, res) => {
  const includePrivate = req.isOwner && req.query.hidePrivate !== '1';
  sendJsonCompressed(req, res, listAlbums(req.isOwner, includePrivate));
});

app.post('/api/albums', requireOwner, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'Введите название альбома' });
    return;
  }
  const album = createAlbum({
    name,
    description: typeof req.body?.description === 'string' ? req.body.description : '',
    isPrivate: Boolean(req.body?.isPrivate),
  });
  res.status(201).json(album);
});

app.patch('/api/albums/:id', requireOwner, (req, res) => {
  const body = req.body || {};
  const id = String(req.params.id);
  const updated = updateAlbum(id, {
    name: typeof body.name === 'string' ? body.name : undefined,
    description: typeof body.description === 'string' ? body.description : undefined,
    isPrivate: typeof body.isPrivate === 'boolean' ? body.isPrivate : undefined,
    coverPhotoId: body.coverPhotoId === null || typeof body.coverPhotoId === 'string' ? body.coverPhotoId : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Альбом не найден' });
    return;
  }
  res.json(updated);
});

app.delete('/api/albums/:id', requireOwner, (req, res) => {
  const id = String(req.params.id);
  if (!deleteAlbum(id)) {
    res.status(404).json({ error: 'Альбом не найден' });
    return;
  }
  res.json({ ok: true });
});

// ---- About Profile, Avatar & Refsheet API ----
app.get('/api/about', (_req, res) => {
  const profile = getAboutProfile();
  if (profile.avatarUrl && !fs.existsSync(config.avatarPath)) {
    profile.avatarUrl = null;
  }
  if (profile.fursuiter.refSheetUrl?.startsWith('/api/media/refsheet') && !fs.existsSync(config.refSheetPath)) {
    profile.fursuiter.refSheetUrl = null;
  }
  profile.fursuiter.suitPhotos = profile.fursuiter.suitPhotos.filter((u) => {
    const m = u.match(/^\/api\/media\/suit-photos\/([a-zA-Z0-9_-]+)$/);
    if (!m) return true;
    return fs.existsSync(path.join(config.suitPhotosDir, `${m[1]}.webp`));
  });
  res.json(profile);
});

app.put('/api/about', requireOwner, (req, res) => {
  const body = req.body as Partial<AboutProfile>;
  const current = getAboutProfile();
  const inF = body.fursuiter;
  const cleanStringList = (arr: unknown, fallback: string[]) =>
    Array.isArray(arr)
      ? arr
          .filter((x): x is string => typeof x === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 40)
      : fallback;

  const next: AboutProfile = {
    siteName: typeof body.siteName === 'string' && body.siteName.trim() ? body.siteName.trim() : current.siteName,
    displayName:
      typeof body.displayName === 'string' && body.displayName.trim() ? body.displayName.trim() : current.displayName,
    tagline: typeof body.tagline === 'string' ? body.tagline.trim() : current.tagline,
    bio: typeof body.bio === 'string' ? body.bio.trim() : current.bio,
    avatarUrl: current.avatarUrl,
    telegramHandle:
      typeof body.telegramHandle === 'string' && body.telegramHandle.trim()
        ? body.telegramHandle.trim()
        : current.telegramHandle,
    discordTag: typeof body.discordTag === 'string' ? body.discordTag.trim() : current.discordTag,
    gear: Array.isArray(body.gear) ? body.gear : current.gear,
    fursuiter: {
      characterName:
        typeof inF?.characterName === 'string' ? inF.characterName.trim() : current.fursuiter.characterName,
      species: typeof inF?.species === 'string' ? inF.species.trim() : current.fursuiter.species,
      suitType: typeof inF?.suitType === 'string' ? inF.suitType.trim() : current.fursuiter.suitType,
      maker: typeof inF?.maker === 'string' ? inF.maker.trim() : current.fursuiter.maker,
      makerUrl: typeof inF?.makerUrl === 'string' ? inF.makerUrl.trim() : current.fursuiter.makerUrl,
      refSheetUrl: current.fursuiter.refSheetUrl,
      suitPhotos: current.fursuiter.suitPhotos,
      palette: Array.isArray(inF?.palette)
        ? inF.palette
            .filter((x): x is string => typeof x === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(x.trim()))
            .map((x) => x.trim())
            .slice(0, 12)
        : current.fursuiter.palette,
      allowedRules: cleanStringList(inF?.allowedRules, current.fursuiter.allowedRules),
      forbiddenRules: cleanStringList(inF?.forbiddenRules, current.fursuiter.forbiddenRules),
      talksInSuit:
        inF?.talksInSuit === 'yes' ||
        inF?.talksInSuit === 'quiet' ||
        inF?.talksInSuit === 'no' ||
        inF?.talksInSuit === 'hidden'
          ? inF.talksInSuit
          : current.fursuiter.talksInSuit,
      note: typeof inF?.note === 'string' ? inF.note.trim() : current.fursuiter.note,
    },
    bentoTiles: Array.isArray(body.bentoTiles) ? body.bentoTiles : current.bentoTiles,
  };
  res.json(saveAboutProfile(next));
});

app.post('/api/about/avatar', requireOwner, upload.single('avatar'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Выберите изображение для аватарки' });
      return;
    }
    const avatarUrl = await saveAvatarImage(req.file.path);
    const current = getAboutProfile();
    const saved = saveAboutProfile({ ...current, avatarUrl });
    res.json(saved);
  } catch (err) {
    if (req.file?.path) fs.unlink(req.file.path, () => undefined);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки аватарки' });
  }
});

app.delete('/api/about/avatar', requireOwner, async (_req, res) => {
  await removeAvatarImage();
  const current = getAboutProfile();
  const saved = saveAboutProfile({ ...current, avatarUrl: null });
  res.json(saved);
});

app.post('/api/about/refsheet', requireOwner, upload.single('refsheet'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Выберите изображение референса' });
      return;
    }
    const refSheetUrl = await saveRefSheetImage(req.file.path);
    const current = getAboutProfile();
    const saved = saveAboutProfile({
      ...current,
      fursuiter: { ...current.fursuiter, refSheetUrl },
    });
    res.json(saved);
  } catch (err) {
    if (req.file?.path) fs.unlink(req.file.path, () => undefined);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки референса' });
  }
});

app.delete('/api/about/refsheet', requireOwner, async (_req, res) => {
  await removeRefSheetImage();
  const current = getAboutProfile();
  const saved = saveAboutProfile({
    ...current,
    fursuiter: { ...current.fursuiter, refSheetUrl: null },
  });
  res.json(saved);
});

app.post('/api/about/suit-photos', requireOwner, upload.array('photos', 20), async (req, res) => {
  const files = (req.files as Express.Multer.File[]) || [];
  try {
    if (files.length === 0) {
      res.status(400).json({ error: 'Выберите хотя бы одно изображение' });
      return;
    }
    const addedUrls: string[] = [];
    for (const file of files) {
      const url = await saveSuitPhotoImage(file.path);
      addedUrls.push(url);
    }
    const current = getAboutProfile();
    const saved = saveAboutProfile({
      ...current,
      fursuiter: {
        ...current.fursuiter,
        suitPhotos: [...current.fursuiter.suitPhotos, ...addedUrls],
      },
    });
    res.json(saved);
  } catch (err) {
    for (const file of files) {
      if (file.path) fs.unlink(file.path, () => undefined);
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки фото в сьюте' });
  }
});

app.delete('/api/about/suit-photos/:id', requireOwner, async (req, res) => {
  const safeId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) {
    res.status(400).json({ error: 'Некорректный ID фото' });
    return;
  }
  await removeSuitPhotoImage(safeId);
  const targetUrl = `/api/media/suit-photos/${safeId}`;
  const current = getAboutProfile();
  const saved = saveAboutProfile({
    ...current,
    fursuiter: {
      ...current.fursuiter,
      suitPhotos: current.fursuiter.suitPhotos.filter((u) => u !== targetUrl),
    },
  });
  res.json(saved);
});

// ---- Events API ("Где встретить" / "Где был") ----
app.get('/api/events', (req, res) => {
  res.json(listEvents(req.isOwner));
});

app.post('/api/events', requireOwner, (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : '';
  if (!title || !startDate) {
    res.status(400).json({ error: 'Укажите название и дату ивента' });
    return;
  }
  const item = createEvent({
    title,
    location: typeof req.body?.location === 'string' ? req.body.location : '',
    startDate,
    endDate: typeof req.body?.endDate === 'string' ? req.body.endDate : null,
    statusNote: typeof req.body?.statusNote === 'string' ? req.body.statusNote : '',
    url: typeof req.body?.url === 'string' ? req.body.url : '',
    role: req.body?.role,
    albumId: typeof req.body?.albumId === 'string' ? req.body.albumId : null,
    lat: typeof req.body?.lat === 'number' ? req.body.lat : null,
    lng: typeof req.body?.lng === 'number' ? req.body.lng : null,
  });
  res.status(201).json(item);
});

app.patch('/api/events/:id', requireOwner, (req, res) => {
  const id = String(req.params.id);
  const body = req.body || {};
  const updated = updateEvent(id, {
    title: typeof body.title === 'string' ? body.title : undefined,
    location: typeof body.location === 'string' ? body.location : undefined,
    startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
    endDate: body.endDate === null || typeof body.endDate === 'string' ? body.endDate : undefined,
    statusNote: typeof body.statusNote === 'string' ? body.statusNote : undefined,
    url: typeof body.url === 'string' ? body.url : undefined,
    role: typeof body.role === 'string' ? body.role : undefined,
    albumId: body.albumId === null || typeof body.albumId === 'string' ? body.albumId : undefined,
    lat: body.lat === null || typeof body.lat === 'number' ? body.lat : undefined,
    lng: body.lng === null || typeof body.lng === 'number' ? body.lng : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Ивент не найден' });
    return;
  }
  res.json(updated);
});

app.post('/api/events/:id/cover', requireOwner, upload.single('cover'), async (req, res) => {
  const id = String(req.params.id);
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Выберите изображение для обложки' });
      return;
    }
    const coverUrl = await saveEventCoverImage(id, req.file.path);
    const updated = updateEvent(id, { coverUrl });
    if (!updated) {
      await removeEventCoverImage(id);
      res.status(404).json({ error: 'Ивент не найден' });
      return;
    }
    res.json(updated);
  } catch (err) {
    if (req.file?.path) fs.unlink(req.file.path, () => undefined);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки обложки' });
  }
});

app.delete('/api/events/:id/cover', requireOwner, async (req, res) => {
  const id = String(req.params.id);
  await removeEventCoverImage(id);
  const updated = updateEvent(id, { coverUrl: null });
  if (!updated) {
    res.status(404).json({ error: 'Ивент не найден' });
    return;
  }
  res.json(updated);
});

app.delete('/api/events/:id', requireOwner, async (req, res) => {
  const id = String(req.params.id);
  if (!deleteEvent(id)) {
    res.status(404).json({ error: 'Ивент не найден' });
    return;
  }
  await removeEventCoverImage(id);
  res.json({ ok: true });
});

// ---- Photos With Me API ("Фото со мной" + гостевая отправка до 50 фото + модерация) ----
const guestBatchNotified = new Set<string>();

app.get('/api/with-me', (req, res) => {
  const status = req.query.status === 'pending' ? 'pending' : 'approved';
  const eventId = typeof req.query.eventId === 'string' && req.query.eventId ? req.query.eventId : undefined;
  res.json(listWithMePhotos({ isOwner: req.isOwner, status, eventId }));
});

app.post('/api/with-me/upload', withMeUploadRateLimit, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Выберите изображение' });
      return;
    }
    const batchId =
      typeof req.body?.batchId === 'string' && req.body.batchId.trim()
        ? req.body.batchId.trim().slice(0, 64)
        : crypto.randomUUID().slice(0, 16);

    // Enforce 50-photo limit per guest submission batch
    if (!req.isOwner) {
      const existingInBatch = getWithMeBatchRows(batchId).length;
      if (existingInBatch >= 50) {
        fs.unlink(req.file.path, () => undefined);
        res.status(400).json({ error: 'Максимум 50 фото за одну отправку' });
        return;
      }
    }

    const photographer = typeof req.body?.photographer === 'string' ? req.body.photographer.trim() : '';
    const photographerLink =
      typeof req.body?.photographerLink === 'string' ? req.body.photographerLink.trim() : '';
    const eventId = typeof req.body?.eventId === 'string' && req.body.eventId.trim() ? req.body.eventId.trim() : null;
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
    const stripGeo = req.body?.stripGeo !== 'false' && req.body?.stripGeo !== '0';

    const decodedName = decodeUploadFilename(req.file.originalname);
    const saved = await processAndSaveWithMePhoto(req.file.path, decodedName, req.file.mimetype, {
      batchId,
      photographer,
      photographerLink,
      eventId,
      caption,
      stripGeo,
      status: req.isOwner ? 'approved' : 'pending',
    });

    res.status(201).json(saved);
  } catch (err) {
    if (req.file?.path) fs.unlink(req.file.path, () => undefined);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка загрузки' });
  }
});

app.post('/api/with-me/batches/:batchId/notify', async (req, res) => {
  const batchId = String(req.params.batchId);
  if (req.isOwner) {
    res.json({ ok: true, notified: false });
    return;
  }
  if (guestBatchNotified.has(batchId)) {
    res.json({ ok: true, notified: true });
    return;
  }
  guestBatchNotified.add(batchId);
  const notified = await sendWithMeSubmissionNotification(batchId);
  res.json({ ok: true, notified });
});

app.post('/api/with-me/:id/approve', requireOwner, (req, res) => {
  const approved = approveWithMePhoto(String(req.params.id));
  if (!approved) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  res.json(approved);
});

app.patch('/api/with-me/:id', requireOwner, (req, res) => {
  const body = req.body || {};
  const updated = updateWithMePhoto(String(req.params.id), {
    photographer: typeof body.photographer === 'string' ? body.photographer : undefined,
    photographerLink: typeof body.photographerLink === 'string' ? body.photographerLink : undefined,
    eventId: body.eventId === null || typeof body.eventId === 'string' ? body.eventId : undefined,
    caption: typeof body.caption === 'string' ? body.caption : undefined,
    takenAt: body.takenAt === null || typeof body.takenAt === 'string' ? body.takenAt : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  res.json(updated);
});

app.post('/api/with-me/batches/:batchId/approve', requireOwner, (req, res) => {
  const count = approveWithMeBatch(String(req.params.batchId));
  res.json({ ok: true, count });
});

app.post('/api/with-me/batches/:batchId/reject', requireOwner, async (req, res) => {
  const removed = rejectWithMeBatchRows(String(req.params.batchId));
  await Promise.all(removed.map((r) => removeWithMePhotoFiles(r.id, r.filename)));
  res.json({ ok: true, count: removed.length });
});

app.delete('/api/with-me/:id', requireOwner, async (req, res) => {
  const deleted = deleteWithMePhotoRow(String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Фото не найдено' });
    return;
  }
  await removeWithMePhotoFiles(deleted.id, deleted.filename);
  res.json({ ok: true });
});

// ---- AI Smart Search, Visual Search ("Найти по фото") & Fursuit/People Clusters ----
app.get('/api/search/status', (_req, res) => {
  res.json(aiSearch.getStatus());
});

app.get('/api/search/facets', (req, res) => {
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  res.json(getSearchFacets({ isOwner: req.isOwner, hidePrivate }));
});

app.get('/api/search/query', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const modeRaw = typeof req.query.mode === 'string' ? req.query.mode : 'auto';
    const mode = modeRaw === 'text' || modeRaw === 'semantic' ? modeRaw : 'auto';
    const albumId = typeof req.query.albumId === 'string' && req.query.albumId ? req.query.albumId : undefined;
    const camera = typeof req.query.camera === 'string' && req.query.camera ? req.query.camera : undefined;
    const lens = typeof req.query.lens === 'string' && req.query.lens ? req.query.lens : undefined;
    const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';

    const items = await aiSearch.searchSmartText(q, {
      isOwner: req.isOwner,
      hidePrivate,
      mode,
      albumId,
      camera,
      lens,
    });
    const likedPhotos = attachPhotoLikes(
      items.map((i) => i.photo),
      getVisitorId(req)
    );
    res.json(items.map((item, idx) => ({ ...item, photo: likedPhotos[idx] })));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка поиска' });
  }
});

app.post('/api/search/by-image', searchByImageRateLimit, upload.single('image'), async (req, res) => {
  const filePath = req.file?.path;
  try {
    if (!filePath) {
      res.status(400).json({ error: 'Выберите изображение для поиска' });
      return;
    }
    const hidePrivate = req.body?.hidePrivate === '1' || req.body?.hidePrivate === 'true';
    const items = await aiSearch.searchByImageFile(filePath, {
      isOwner: req.isOwner,
      hidePrivate,
    });
    const likedPhotos = attachPhotoLikes(
      items.map((i) => i.photo),
      getVisitorId(req)
    );
    res.json(items.map((item, idx) => ({ ...item, photo: likedPhotos[idx] })));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка поиска по фото' });
  } finally {
    if (filePath) fs.unlink(filePath, () => undefined);
  }
});

app.get('/api/search/similar/:photoId', async (req, res) => {
  try {
    const photoId = String(req.params.photoId);
    if (!getPhotoRowForAccess(photoId, req.isOwner)) {
      res.status(404).json({ error: 'Фото не найдено' });
      return;
    }
    const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
    const items = await aiSearch.findSimilarToPhoto(photoId, {
      isOwner: req.isOwner,
      hidePrivate,
    });
    const likedPhotos = attachPhotoLikes(
      items.map((i) => i.photo),
      getVisitorId(req)
    );
    res.json(items.map((item, idx) => ({ ...item, photo: likedPhotos[idx] })));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка поиска похожих фото' });
  }
});

app.get('/api/subjects', (req, res) => {
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  const includeHidden = req.isOwner && (req.query.includeHidden === '1' || req.query.includeHidden === 'true');
  sendJsonCompressed(req, res, listSubjectClusters({ isOwner: req.isOwner, hidePrivate, includeHidden }));
});

const suggestionRateMap = new Map<string, { count: number; resetAt: number }>();
function checkSuggestionRateLimit(ip: string): boolean {
  const now = Date.now();
  const cur = suggestionRateMap.get(ip);
  if (!cur || now > cur.resetAt) {
    suggestionRateMap.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (cur.count >= 15) return false;
  cur.count += 1;
  return true;
}

app.get('/api/subjects/suggestions', requireOwner, (_req, res) => {
  res.json(listPendingSubjectSuggestions());
});

app.post('/api/subjects/suggestions/:id/approve', requireOwner, (req, res) => {
  const approved = approveSubjectSuggestion(String(req.params.id || ''));
  if (!approved) {
    res.status(404).json({ error: 'Заявка не найдена или уже обработана' });
    return;
  }
  res.json({ ok: true, cluster: approved.cluster });
});

app.post('/api/subjects/suggestions/:id/reject', requireOwner, (req, res) => {
  if (!rejectSubjectSuggestion(String(req.params.id || ''))) {
    res.status(404).json({ error: 'Заявка не найдена или уже обработана' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/subjects/:id/suggest', async (req, res) => {
  if (!req.isOwner && !checkSuggestionRateLimit(req.ip || 'local')) {
    res.status(429).json({ error: 'Слишком много отправок, попробуйте чуть позже' });
    return;
  }
  const clusterId = String(req.params.id || '');
  const suggestedName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const suggestedLink = typeof req.body?.link === 'string' ? req.body.link.trim() : '';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (!suggestedName && !suggestedLink) {
    res.status(400).json({ error: 'Укажите имя или ссылку на профиль' });
    return;
  }
  const created = createSubjectSuggestion({
    clusterId,
    suggestedName,
    suggestedLink,
    note,
  });
  if (!created) {
    res.status(404).json({ error: 'Персонаж не найден' });
    return;
  }
  void sendSubjectSuggestionNotification(created.id).catch(() => undefined);
  res.status(201).json(created);
});

app.get('/api/subjects/reports', requireOwner, (_req, res) => {
  res.json(listPendingSubjectReports());
});

app.post('/api/subjects/:id/report', async (req, res) => {
  if (!req.isOwner && !checkSuggestionRateLimit(req.ip || 'local')) {
    res.status(429).json({ error: 'Слишком много отправок, попробуйте чуть позже' });
    return;
  }
  const clusterId = String(req.params.id || '');
  const kind = req.body?.kind;
  if (kind !== 'wrong_merge' && kind !== 'duplicate_group' && kind !== 'bad_detection') {
    res.status(400).json({ error: 'Выберите тип проблемы' });
    return;
  }
  const targetClusterId = typeof req.body?.targetClusterId === 'string' ? req.body.targetClusterId.trim() : null;
  const photoIds = Array.isArray(req.body?.photoIds)
    ? req.body.photoIds.filter((x: unknown): x is string => typeof x === 'string')
    : [];
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

  const created = createSubjectReport({
    clusterId,
    kind,
    targetClusterId,
    photoIds,
    note,
  });
  if (!created) {
    res.status(404).json({ error: 'Группа не найдена' });
    return;
  }
  void sendSubjectReportNotification(created.id).catch(() => undefined);
  res.status(201).json(created);
});

app.post('/api/subjects/reports/:id/resolve', requireOwner, (req, res) => {
  const reportId = String(req.params.id || '');
  const details = getSubjectReportDetails(reportId);
  if (!details || details.report.status !== 'pending') {
    res.status(404).json({ error: 'Репорт не найден или уже обработан' });
    return;
  }
  const { report } = details;
  const action = typeof req.body?.action === 'string' ? req.body.action : 'resolve';

  if (action === 'dismiss') {
    resolveSubjectReport(reportId, 'dismissed');
    res.json({ ok: true });
    return;
  }

  let targetId: string | null = null;
  if (action === 'merge') {
    if (!report.targetClusterId) {
      res.status(400).json({ error: 'В репорте не указана вторая группа для объединения' });
      return;
    }
    targetId = mergeSubjectClusters(report.clusterId, report.targetClusterId);
  } else if (action === 'detach') {
    for (const pid of report.photoIds) {
      detachPhotoFromSubjectCluster(report.clusterId, pid);
    }
  } else if (action === 'hide') {
    updateSubjectCluster(report.clusterId, { isHidden: true });
  } else if (action === 'delete') {
    const removed = deleteSubjectCluster(report.clusterId);
    if (removed) {
      for (const fn of removed.cropFilenames) {
        void removeCropFiles(fn);
      }
    }
  }

  resolveSubjectReport(reportId, 'resolved');
  res.json({ ok: true, targetId });
});

app.get('/api/subjects/:id/photos', (req, res) => {
  const id = String(req.params.id);
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  const list = listPhotosByCluster(id, { isOwner: req.isOwner, hidePrivate });
  if (!req.isOwner && list.length > 0) {
    recordStatEvent('subject_view', id);
  }
  res.json(attachPhotoLikes(list, getVisitorId(req)));
});

app.get('/api/subjects/:id/zip', async (req, res) => {
  const id = String(req.params.id || '');
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  const quality = req.query.quality === 'web' ? 'web' : 'original';
  const bundle = listClusterPhotoFilesForZip(id, { isOwner: req.isOwner, hidePrivate });
  if (!bundle || bundle.files.length === 0) {
    res.status(404).json({ error: 'Группа не найдена или пуста' });
    return;
  }
  const entries = buildZipEntriesFromPhotoRows(bundle.files, quality);
  if (entries.length === 0) {
    res.status(404).json({ error: 'Файлы не найдены' });
    return;
  }
  if (!req.isOwner) {
    recordStatEvent('download_zip_subject', id);
  }
  await streamZipToResponse(res, `${bundle.clusterName}${quality === 'web' ? '-web' : ''}`, entries);
});

app.get('/api/subjects/:id/detections', (req, res) => {
  const hidePrivate = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  res.json(listClusterDetections(String(req.params.id), { isOwner: req.isOwner, hidePrivate }));
});

// Public Character Year-in-Review endpoints (no requireOwner; private/hidden strictly gated by req.isOwner)
app.get('/api/recap/years', (req, res) => {
  let includePrivate = false;
  if (req.isOwner) {
    if (req.query.includePrivate === '1' || req.query.includePrivate === 'true') {
      includePrivate = true;
    } else if (req.query.hidePrivate === '0' || req.query.hidePrivate === 'false') {
      includePrivate = true;
    }
  }
  const years = getPublicRecapYears({ includePrivate });
  res.setHeader('Cache-Control', 'private, no-cache');
  res.json({ years });
});

app.get('/api/subjects/:id/recap', (req, res) => {
  const clusterId = String(req.params.id || '');
  const hidePrivateParam = req.query.hidePrivate === '1' || req.query.hidePrivate === 'true';
  const includePrivate = req.isOwner ? !hidePrivateParam : false;
  const includeHidden = req.isOwner;

  const rawYearStr = typeof req.query.year === 'string' ? req.query.year.trim() : '';
  const parsedYear = rawYearStr ? Math.trunc(Number(rawYearStr)) : NaN;
  let year: number;
  if (rawYearStr && Number.isFinite(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100) {
    year = parsedYear;
  } else {
    const years = getCharacterRecapYears(clusterId, { includePrivate, includeHidden });
    year = years[0] ?? new Date().getFullYear();
  }

  const payload = getCharacterYearRecap(year, clusterId, {
    includePrivate,
    includeHidden,
    allowEmpty: true,
  });
  if (!payload) {
    res.status(404).json({ error: 'Персонаж не найден' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-cache');
  res.json(payload);
});

app.get('/api/photos/:id/subjects', (req, res) => {
  res.json(listPhotoDetections(String(req.params.id), req.isOwner));
});

app.patch('/api/subjects/:id', requireOwner, (req, res) => {
  const rawCategory = req.body?.category;
  const updated = updateSubjectCluster(String(req.params.id), {
    name: typeof req.body?.name === 'string' ? req.body.name : undefined,
    link: typeof req.body?.link === 'string' ? req.body.link : undefined,
    category: rawCategory === 'person' || rawCategory === 'animal' || rawCategory === 'other' ? rawCategory : undefined,
    isHidden: typeof req.body?.isHidden === 'boolean' ? req.body.isHidden : undefined,
    coverDetectionId: typeof req.body?.coverDetectionId === 'string' ? req.body.coverDetectionId : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Персонаж не найден' });
    return;
  }
  res.json(updated);
});

app.get('/api/subjects/:id/similar', requireOwner, (req, res) => {
  const hidePrivate = req.query.hidePrivate === '1';
  const includeHidden = req.query.includeHidden === '1';
  res.json(
    listSimilarSubjectClusters(String(req.params.id || ''), {
      isOwner: true,
      hidePrivate,
      includeHidden,
    })
  );
});

app.post('/api/subjects/merge', requireOwner, (req, res) => {
  const rawList = Array.isArray(req.body?.clusterIds)
    ? req.body.clusterIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim() !== '')
    : null;
  let keptId: string | null = null;
  if (rawList && rawList.length >= 2) {
    keptId = mergeMultipleSubjectClusters(rawList);
  } else {
    const sourceId = typeof req.body?.sourceId === 'string' ? req.body.sourceId : '';
    const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId : '';
    keptId = mergeSubjectClusters(sourceId, targetId);
  }
  if (!keptId) {
    res.status(400).json({ error: 'Выберите минимум 2 группы для объединения' });
    return;
  }
  aiSearch.invalidateVectorCache();
  res.json({ ok: true, targetId: keptId });
});

app.delete('/api/subjects/:id/photos/:photoId', requireOwner, (req, res) => {
  const clusterId = String(req.params.id || '');
  const photoId = String(req.params.photoId || '');
  const result = detachPhotoFromSubjectCluster(clusterId, photoId);
  if (!result) {
    res.status(404).json({ error: 'Фото не найдено в этой группе' });
    return;
  }
  aiSearch.invalidateVectorCache();
  res.json({ ok: true, ...result });
});

app.delete('/api/subjects/:id/photos/:photoId/crop', requireOwner, (req, res) => {
  const clusterId = String(req.params.id || '');
  const photoId = String(req.params.photoId || '');
  const removed = deletePhotoDetectionsInCluster(clusterId, photoId);
  if (removed.deletedCount === 0) {
    res.status(404).json({ error: 'Кроп не найден в этой группе' });
    return;
  }
  for (const fn of removed.cropFilenames) {
    void removeCropFiles(fn);
  }
  aiSearch.invalidateVectorCache();
  res.json({ ok: true, deletedCount: removed.deletedCount });
});

app.delete('/api/subjects/:id', requireOwner, (req, res) => {
  const clusterId = String(req.params.id || '');
  const removed = deleteSubjectCluster(clusterId);
  if (!removed) {
    res.status(404).json({ error: 'Группа не найдена' });
    return;
  }
  for (const fn of removed.cropFilenames) {
    void removeCropFiles(fn);
  }
  aiSearch.invalidateVectorCache();
  res.json({ ok: true, deletedCount: removed.deletedCount });
});

app.delete('/api/detections/:id', requireOwner, (req, res) => {
  const detectionId = String(req.params.id || '');
  const removed = deleteSubjectDetection(detectionId);
  if (!removed) {
    res.status(404).json({ error: 'Кроп не найден' });
    return;
  }
  void removeCropFiles(removed.cropFilename);
  aiSearch.invalidateVectorCache();
  res.json({ ok: true });
});

app.post('/api/search/reindex', requireOwner, async (req, res) => {
  const rawMode = typeof req.body?.mode === 'string' ? req.body.mode : '';
  const mode: 'missing' | 'subjects' | 'reid' | 'full' =
    rawMode === 'subjects' || rawMode === 'reid' || rawMode === 'full' || rawMode === 'missing'
      ? rawMode
      : req.body?.full
        ? 'full'
        : 'missing';

  let queued = 0;
  if (mode === 'full') queued = await aiSearch.triggerFullReindex();
  else if (mode === 'subjects') queued = await aiSearch.triggerSubjectsReindex();
  else if (mode === 'reid') queued = await aiSearch.triggerReidRefresh();
  else queued = aiSearch.enqueueAllUnindexed();

  res.json({ ok: true, mode, queued, status: aiSearch.getStatus() });
});

app.post('/api/search/recluster', requireOwner, (req, res) => {
  const thresholdRaw = typeof req.body?.threshold === 'number' ? req.body.threshold : undefined;
  const threshold =
    thresholdRaw !== undefined && Number.isFinite(thresholdRaw)
      ? Math.min(0.85, Math.max(0.25, thresholdRaw))
      : undefined;
  const result = aiSearch.recluster(threshold);
  res.json({ ok: true, ...result });
});

app.get('/api/search/models', requireOwner, (_req, res) => {
  res.json(aiSearch.getCustomModelsStatus());
});

app.post('/api/search/models/:slot', requireOwner, onnxUpload.single('model'), async (req, res) => {
  const filePath = req.file?.path;
  try {
    const slot = String(req.params.slot || '');
    if (slot !== 'yolo' && slot !== 'reid_adapter' && slot !== 'mega') {
      res.status(400).json({ error: 'Некорректный слот модели (yolo | reid_adapter | mega)' });
      return;
    }
    if (!filePath) {
      res.status(400).json({ error: 'Выберите .onnx файл модели' });
      return;
    }
    const status = await aiSearch.installCustomModel(slot, filePath);
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка установки модели' });
  } finally {
    if (filePath) fs.unlink(filePath, () => undefined);
  }
});

app.post('/api/search/models/:slot/from-upload', requireOwner, async (req, res) => {
  let filePath: string | null = null;
  try {
    const slot = String(req.params.slot || '');
    if (slot !== 'yolo' && slot !== 'reid_adapter' && slot !== 'mega') {
      res.status(400).json({ error: 'Некорректный слот модели (yolo | reid_adapter | mega)' });
      return;
    }
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
    const consumed = consumeChunkedUpload(uploadId, 'model');
    filePath = consumed.filePath;
    const status = await aiSearch.installCustomModel(slot, filePath);
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка установки модели' });
  } finally {
    if (filePath) fs.unlink(filePath, () => undefined);
  }
});

app.delete('/api/search/models/:slot', requireOwner, async (req, res) => {
  const slot = String(req.params.slot || '');
  if (slot !== 'yolo' && slot !== 'reid_adapter' && slot !== 'mega') {
    res.status(400).json({ error: 'Некорректный слот модели' });
    return;
  }
  const status = await aiSearch.removeCustomModel(slot);
  res.json(status);
});

// ---- Owner-only Analytics (/stats) & Year-in-Review PNG/JSON ----
app.get('/api/stats', requireOwner, (_req, res) => {
  res.json(getSiteStats());
});

app.get('/api/stats/recap/:year.json', requireOwner, (req, res) => {
  const rawYear = Number(req.params.year);
  const year = Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
  const includePrivate = req.query.includePrivate === '1' || req.query.includePrivate === 'true';
  const data = getYearRecapData(year, { includePrivate });
  res.setHeader('Cache-Control', 'private, no-cache');
  res.json({
    year: data.year,
    siteName: data.siteName,
    displayName: data.displayName,
    totalPhotos: data.totalPhotos,
    albumsCount: data.albumsCount,
    walksCount: data.walksCount,
    shootingDays: data.shootingDays,
    eventsCount: data.eventsCount,
    charactersCount: data.charactersCount,
    totalLikes: data.totalLikes,
    totalViews: data.totalViews,
    totalDownloads: data.totalDownloads,
    gigapixels: data.gigapixels,
    totalShutterSec: data.totalShutterSec,
    maxPhotosInDay: data.maxPhotosInDay,
    maxIso: data.maxIso,
    fastestShutter: data.fastestShutter,
    topCamera: data.topCamera,
    topLens: data.topLens,
    topAperture: data.topAperture,
    topCharacters: data.topCharacters.map((c) => ({
      id: c.id,
      name: c.name,
      photoCount: c.photoCount,
      coverCropUrl: c.coverDetId ? `/api/media/crops/${encodeURIComponent(c.coverDetId)}` : null,
    })),
    topDuo: data.topDuo
      ? {
          nameA: data.topDuo.nameA,
          nameB: data.topDuo.nameB,
          sharedCount: data.topDuo.sharedCount,
          photoUrl: data.topDuo.photoId ? `/api/media/medium/${encodeURIComponent(data.topDuo.photoId)}` : null,
          cropA: data.topDuo.detA ? `/api/media/crops/${encodeURIComponent(data.topDuo.detA)}` : null,
          cropB: data.topDuo.detB ? `/api/media/crops/${encodeURIComponent(data.topDuo.detB)}` : null,
        }
      : null,
    crowdPhoto: data.crowdPhoto
      ? {
          photoId: data.crowdPhoto.photoId,
          photoUrl: `/api/media/medium/${encodeURIComponent(data.crowdPhoto.photoId)}`,
          count: data.crowdPhoto.count,
        }
      : null,
    heroPhotoUrl: data.heroPhotoId ? `/api/media/medium/${encodeURIComponent(data.heroPhotoId)}` : null,
    heroPhotoTitle: data.heroPhotoTitle,
    heroPhotoLikes: data.heroPhotoLikes,
    monthlyCounts: data.monthlyCounts,
    candidatePhotos: data.candidatePhotos,
  });
});

app.get('/api/stats/recap/:year/characters.json', requireOwner, (req, res) => {
  const rawYear = Number(req.params.year);
  const year = Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
  const includePrivate = req.query.includePrivate === '1' || req.query.includePrivate === 'true';
  res.setHeader('Cache-Control', 'private, no-cache');
  res.json(listYearRecapCharacters(year, { includePrivate }));
});

app.get('/api/stats/recap/:year/character/:clusterId.json', requireOwner, (req, res) => {
  const rawYear = Number(req.params.year);
  const year = Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
  const clusterId = String(req.params.clusterId || '');
  const includePrivate = req.query.includePrivate === '1' || req.query.includePrivate === 'true';
  const payload = getCharacterYearRecap(year, clusterId, { includePrivate, includeHidden: true });
  if (!payload) {
    res.status(404).json({ error: 'Персонаж за выбранный год не найден' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-cache');
  res.json(payload);
});

app.get('/api/stats/recap/:year.png', requireOwner, async (req, res) => {
  const rawYear = Number(req.params.year);
  const year = Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
  try {
    const png = await renderYearRecapPng(year);
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('Content-Disposition', `inline; filename="fyr-recap-${year}.png"`);
    res.type('image/png').send(png);
  } catch (err) {
    console.error('[recap] PNG generation failed:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Не удалось сгенерировать карточку' });
  }
});

// Dynamic 1200x630 OpenGraph collage previews for Telegram / Discord
app.get('/api/og/preview/home', async (_req, res) => {
  try {
    const buf = await renderOgPreviewImage('home');
    if (!buf) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.type('image/jpeg').send(buf);
  } catch {
    res.status(500).end();
  }
});

app.get('/api/og/preview/:kind/:id', async (req, res) => {
  const kind = String(req.params.kind || '');
  const id = String(req.params.id || '');
  if (kind !== 'share' && kind !== 'album' && kind !== 'subject' && kind !== 'photo' && kind !== 's') {
    res.status(404).end();
    return;
  }
  try {
    const buf = await renderOgPreviewImage(kind, id);
    if (!buf) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('image/jpeg').send(buf);
  } catch {
    res.status(500).end();
  }
});

// Error handler (including multer file size/type errors)
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.setHeader('Cache-Control', 'no-store');
  const message = err instanceof Error ? err.message : 'Внутренняя ошибка сервера';
  res.status(400).json({ error: message });
});

// Serve built client in production with dynamic OpenGraph tags for Telegram / Discord previews
if (fs.existsSync(config.clientDistDir)) {
  const assetsDir = path.join(config.clientDistDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    app.use('/assets', express.static(assetsDir, { dotfiles: 'allow', maxAge: '1y', immutable: true }));
  }
  app.use(express.static(config.clientDistDir, { dotfiles: 'allow', index: false }));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
      next();
      return;
    }
    const html = renderHtmlWithOg(req);
    if (html) {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('text/html; charset=utf-8').send(html);
      return;
    }
    res.sendFile('index.html', { root: config.clientDistDir, dotfiles: 'allow' });
  });
}

const server = app.listen(config.port, () => {
  console.log(`[fyr] Server listening on http://localhost:${config.port}`);
  startTelegramBot();
  // Clean up any orphaned chunk/archive temp files left behind by a previous container restart
  void fs.promises
    .readdir(config.tmpDir)
    .then((entries) =>
      Promise.all(
        entries
          .filter((name) => name.startsWith('chunk-') || name.startsWith('arch-'))
          .map((name) => fs.promises.rm(path.join(config.tmpDir, name), { recursive: true, force: true }).catch(() => undefined))
      )
    )
    .catch(() => undefined);
  // Auto-purge trashed photos older than 30 days on startup & periodically
  void purgeExpiredTrash(30)
    .then((count) => {
      if (count > 0) console.log(`[trash] Permanently purged ${count} expired photo(s) (>30 days)`);
    })
    .catch(() => undefined);
  const trashTimer = setInterval(() => {
    void purgeExpiredTrash(30).catch(() => undefined);
  }, 6 * 60 * 60 * 1000);
  trashTimer.unref();

  // Auto-repair any #Uxxxx Info-ZIP escaped titles from earlier archive imports
  const repaired = repairInfoZipEncodedTitles();
  if (repaired > 0) {
    console.log(`[db] Repaired ${repaired} #Uxxxx-encoded photo title(s)`);
  }
  // Backfill SHA-256 hashes for existing photos so duplicates are caught immediately
  void backfillMissingPhotoHashes()
    .then((count) => {
      if (count > 0) console.log(`[media] Computed SHA-256 hashes for ${count} existing photo(s)`);
    })
    .catch((err) => {
      console.error('[media] Hash backfill error:', err instanceof Error ? err.message : err);
    });
  // Kick off background indexing of any unindexed photos cleanly after server boot
  setTimeout(() => {
    const queued = aiSearch.enqueueAllUnindexed();
    if (queued > 0) {
      console.log(`[ai] Queued ${queued} unindexed photo(s) for background indexing`);
    }
  }, 1500);

  // Automatic daily SQLite hot backup via VACUUM INTO (keeps last 10)
  const ensureDailyBackup = () => {
    try {
      const todayPrefix = `fyr-${new Date().toISOString().slice(0, 10)}`;
      const existing = listSqliteBackups();
      if (!existing.some((b) => b.filename.startsWith(todayPrefix))) {
        const res = runSqliteBackup(10);
        console.log(`[backup] Created daily SQLite backup: ${res.filename} (${(res.sizeBytes / 1e6).toFixed(2)} MB)`);
      }
    } catch (err) {
      console.error('[backup] Daily SQLite backup failed:', err instanceof Error ? err.message : err);
    }
  };
  setTimeout(ensureDailyBackup, 8000).unref();
  const backupTimer = setInterval(ensureDailyBackup, 12 * 60 * 60 * 1000);
  backupTimer.unref();
});

let shuttingDown = false;
function gracefulShutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[fyr] Received ${signal}, shutting down cleanly...`);
  stopTelegramBot();
  const forceExit = setTimeout(() => {
    closeDatabaseGracefully();
    process.exit(0);
  }, 6000);
  forceExit.unref();
  server.close(() => {
    void aiSearch
      .reloadWorker()
      .catch(() => undefined)
      .finally(() => {
        closeDatabaseGracefully();
        process.exit(0);
      });
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
