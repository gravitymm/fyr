import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { removeCropFiles } from './portraits.js';
import {
  createMagicLoginCode,
  setAuthRequestMessageId,
  setAuthRequestStatus,
} from './auth.js';
import {
  approveAllPendingWithMe,
  approveSubjectSuggestion,
  approveWithMeBatch,
  approveWithMePhoto,
  clearStoredEventLlmSettings,
  createAlbum,
  createEvent,
  deleteAlbum,
  deleteEvent,
  deletePhotoRow,
  deleteWithMePhotoRow,
  ensureAlbumShareToken,
  getCounts,
  getEventById,
  getPhotoById,
  getPhotoCropFilenames,
  getStoredEventLlmSettings,
  getSubjectReportDetails,
  getSubjectSuggestionDetails,
  getWithMeBatchRows,
  getWithMeRowForAccess,
  listAlbums,
  listEvents,
  listPendingWithMeRows,
  listRecentWithMePhotographers,
  rejectAllPendingWithMeRows,
  rejectSubjectSuggestion,
  rejectWithMeBatchRows,
  resolveSubjectReport,
  revokeAlbumShareToken,
  runSqliteBackup,
  saveStoredEventLlmSettings,
  updateAlbum,
  updateEvent,
  updatePhoto,
  updateWithMePendingBatch,
  updateWithMePhoto,
  type WithMeMetadataPatch,
  type WithMeRow,
} from './db.js';
import type { EventLlmProvider, EventRole } from '../shared/types.js';
import {
  DuplicatePhotoError,
  processAndSavePhoto,
  removeEventCoverImage,
  removePhotoFiles,
  removeWithMePhotoFiles,
  saveEventCoverImage,
} from './media.js';
import { aiSearch } from './ai.js';
import {
  extractDatesFromText,
  geocodeLocationSoft,
  getEventLlmStatus,
  parseEventPostSmart,
  testEventLlmConnection,
  type TelegramEntityLike,
} from './event-parser.js';

export interface TelegramPhotoSize {
  file_id: string;
  file_unique_id?: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TelegramDocument {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramForwardOrigin {
  type: string;
  date?: number;
  chat?: { id: number; username?: string; title?: string; type?: string };
  message_id?: number;
}

export interface TelegramMessage {
  message_id: number;
  from?: { id: number; username?: string };
  chat: { id: number };
  text?: string;
  caption?: string;
  entities?: TelegramEntityLike[];
  caption_entities?: TelegramEntityLike[];
  photo?: TelegramPhotoSize[];
  document?: TelegramDocument;
  media_group_id?: string;
  forward_date?: number;
  forward_from_chat?: { id: number; username?: string; title?: string; type?: string };
  forward_from_message_id?: number;
  forward_origin?: TelegramForwardOrigin;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: {
    id: string;
    from: { id: number; username?: string };
    message?: {
      message_id: number;
      chat: { id: number };
      text?: string;
      caption?: string;
      photo?: TelegramPhotoSize[];
    };
    data?: string;
  };
}

interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

interface UploadPreferences {
  albumId: string | null;
  isPrivate: boolean;
}

type WithMeEditField = 'ph' | 'ln' | 'cp' | 'ca' | 'dt';
type PhotoEditField = 'ti' | 'ds' | 'da' | 'pl' | 'dt';
type EventEditField = 'ti' | 'dt' | 'lc' | 'nt' | 'ur' | 'cv';

interface PendingEventDraft {
  title: string;
  location: string;
  statusNote: string;
  url: string;
  coverFileId?: string;
  coverExt?: string;
}

interface RecentAutoEventPhoto {
  eventId: string;
  fileId: string;
  fileSize: number;
  originalName: string;
  mimeType: string;
  caption?: string;
}

interface WithMeEditContext {
  photoId: string;
  scopeKey: string;
  idx: number;
  applyToBatch: boolean;
  cardMessageId?: number;
  cardIsMedia?: boolean;
  recentAuthors?: Array<{ photographer: string; photographerLink: string }>;
}

interface PhotoEditContext {
  photoId: string;
  cardMessageId?: number;
}

type AwaitingInputState =
  | { kind: 'new_album' }
  | { kind: 'new_event' }
  | { kind: 'new_event_date'; draft: PendingEventDraft }
  | { kind: 'ev_edit'; field: EventEditField; eventId: string }
  | { kind: 'llm_key'; provider: EventLlmProvider }
  | { kind: 'llm_model' }
  | { kind: 'llm_url' }
  | { kind: 'find_query' }
  | { kind: 'wm_edit'; field: WithMeEditField; ctx: WithMeEditContext }
  | { kind: 'photo_edit'; field: PhotoEditField; ctx: PhotoEditContext }
  | null;

interface MediaGroupBucket {
  chatId: number;
  savedIds: string[];
  failed: number;
  albumName: string | null;
  isPrivate: boolean;
  timer: ReturnType<typeof setTimeout>;
}

const MAX_TG_FILE_BYTES = 20 * 1024 * 1024; // Telegram Bot API getFile hard limit
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif']);

let pollingActive = false;
let pollOffset = 0;

// Per-owner runtime preferences for Telegram uploads & interactive prompts
const uploadPrefs: UploadPreferences = {
  albumId: null,
  isPrivate: false,
};
let awaitingInput: AwaitingInputState = null;
let activeWithMeEdit: WithMeEditContext | null = null;
let activePhotoEdit: PhotoEditContext | null = null;

// Compact scope-key registry so callback_data always stays well below Telegram's 64-byte limit
const batchKeyToId = new Map<string, string>();
const mediaGroupBuckets = new Map<string, MediaGroupBucket>();
const handledEventMediaGroups = new Map<string, ReturnType<typeof setTimeout>>();
let recentAutoEventPhoto: RecentAutoEventPhoto | null = null;
let selectedEventLlmProvider: EventLlmProvider = 'deepseek';

function isLocalhostUrl(url: string): boolean {
  return url.includes('localhost') || url.includes('127.0.0.1');
}

function isOwnerTgId(userId?: number): boolean {
  return Boolean(userId && String(userId) === config.telegramOwnerId);
}

function isOwnerChat(chatId?: number): boolean {
  return Boolean(chatId !== undefined && String(chatId) === config.telegramOwnerId);
}

function batchHashKey(batchId: string): string {
  return `b_${crypto.createHash('sha256').update(batchId).digest('hex').slice(0, 12)}`;
}

function registerBatchKey(batchId: string | null): string {
  if (!batchId) return 'all';
  if (batchId.length <= 16 && /^[a-zA-Z0-9_-]+$/.test(batchId) && batchId !== 'all') {
    batchKeyToId.set(batchId, batchId);
    return batchId;
  }
  const key = batchHashKey(batchId);
  batchKeyToId.set(key, batchId);
  return key;
}

function resolveBatchKey(scopeKey: string): string | undefined {
  if (!scopeKey || scopeKey === 'all') return undefined;
  const cached = batchKeyToId.get(scopeKey);
  if (cached) return cached;
  const pending = listPendingWithMeRows();
  for (const row of pending) {
    if (!row.batch_id) continue;
    if (row.batch_id === scopeKey || batchHashKey(row.batch_id) === scopeKey) {
      batchKeyToId.set(scopeKey, row.batch_id);
      return row.batch_id;
    }
  }
  return scopeKey;
}

function getPendingForScope(scopeKey: string): { rows: WithMeRow[]; batchId?: string } {
  if (!scopeKey || scopeKey === 'all') {
    return { rows: listPendingWithMeRows() };
  }
  const batchId = resolveBatchKey(scopeKey);
  if (!batchId) return { rows: [] };
  return { rows: listPendingWithMeRows(batchId), batchId };
}

function truncateText(value: string, maxLen: number): string {
  const clean = value.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 3))}...`;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : iso.slice(0, 10);
}

function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const [, y, m, d] = iso;
    const dt = new Date(`${y}-${m}-${d}T12:00:00.000Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(`${y}-${m}-${d}`)) {
      return dt.toISOString();
    }
    return null;
  }
  const ru = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (ru) {
    const d = ru[1].padStart(2, '0');
    const m = ru[2].padStart(2, '0');
    const y = ru[3];
    const dt = new Date(`${y}-${m}-${d}T12:00:00.000Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(`${y}-${m}-${d}`)) {
      return dt.toISOString();
    }
    return null;
  }
  return null;
}

function normalizeAuthorLink(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.startsWith('@') && s.length > 1) {
    return `https://t.me/${s.slice(1).replace(/[^a-zA-Z0-9_]/g, '')}`;
  }
  if (/^t\.me\//i.test(s)) {
    return `https://${s}`;
  }
  if (/^https?:\/\//i.test(s)) {
    return s;
  }
  if (/^[a-zA-Z0-9_]{3,32}$/.test(s)) {
    return `https://t.me/${s}`;
  }
  return s;
}

function parsePhotographerInput(raw: string): { photographer: string; inferredLink?: string } {
  const clean = raw.trim();
  if (!clean) return { photographer: '' };

  // Extract inline URL if provided alongside name
  const urlMatch = clean.match(/(https?:\/\/\S+|t\.me\/[a-zA-Z0-9_]+)/i);
  if (urlMatch) {
    const urlStr = normalizeAuthorLink(urlMatch[1]);
    const name = clean.replace(urlMatch[0], '').trim();
    return { photographer: name || urlMatch[1], inferredLink: urlStr };
  }

  // Extract @username if provided alongside name or alone
  const handleMatch = clean.match(/@([a-zA-Z0-9_]{3,32})/);
  if (handleMatch) {
    const link = `https://t.me/${handleMatch[1]}`;
    const nameOnly = clean.replace(handleMatch[0], '').trim();
    return {
      photographer: nameOnly || `@${handleMatch[1]}`,
      inferredLink: link,
    };
  }

  return { photographer: clean };
}

async function tgApi<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T | null> {
  if (!config.telegramConfigured) return null;
  const url = `https://api.telegram.org/bot${config.telegramBotToken}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) {
    console.warn(`[telegram] ${method} failed:`, data.description);
    return null;
  }
  return data.result ?? null;
}

async function tgFormApi<T = unknown>(method: string, form: FormData): Promise<T | null> {
  if (!config.telegramConfigured) return null;
  const url = `https://api.telegram.org/bot${config.telegramBotToken}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    body: form,
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) {
    console.warn(`[telegram] ${method} (multipart) failed:`, data.description);
    return null;
  }
  return data.result ?? null;
}

async function renderJpegPreview(primaryPath: string, fallbackPath?: string, maxDim = 1280): Promise<Buffer | null> {
  const candidates = fallbackPath ? [primaryPath, fallbackPath] : [primaryPath];
  for (const fp of candidates) {
    let rawBuf: Buffer;
    try {
      rawBuf = await fs.readFile(fp);
    } catch {
      continue;
    }
    try {
      return await sharp(rawBuf, { failOn: 'none' })
        .rotate()
        .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 84 })
        .toBuffer();
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function sendOrEditText(
  chatId: number,
  text: string,
  keyboard?: InlineButton[][],
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<number | null> {
  const replyMarkup = keyboard ? { inline_keyboard: keyboard } : undefined;
  if (editMessage && !editMessage.isMedia) {
    const edited = await tgApi<{ message_id?: number }>('editMessageText', {
      chat_id: chatId,
      message_id: editMessage.message_id,
      text,
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    if (edited) return editMessage.message_id;
  }
  const sent = await tgApi<{ message_id: number }>('sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  return sent?.message_id ?? null;
}

async function registerBotCommands(): Promise<void> {
  await tgApi('setMyCommands', {
    commands: [
      { command: 'menu', description: 'Главное меню управления сайтом' },
      { command: 'pending', description: 'Приёмка фото («Фото со мной»)' },
      { command: 'status', description: 'Статус галереи, AI и моделей' },
      { command: 'upload', description: 'Настройки загрузки фото из TG' },
      { command: 'albums', description: 'Управление альбомами' },
      { command: 'event', description: 'Добавить ивент из поста / переслать анонс' },
      { command: 'events', description: 'Ивенты («Где встретить»)' },
      { command: 'ai', description: 'AI-индекс, кластеры и модели' },
      { command: 'find', description: 'Умный поиск фото (/find запрос)' },
      { command: 'backup', description: 'Создать бэкап базы данных SQLite' },
      { command: 'login', description: 'Одноразовая ссылка для входа' },
      { command: 'help', description: 'Справка по командам' },
    ],
  });
}

// ---- Login Approval ----

export interface LoginClientInfo {
  deviceSummary: string;
  rawUserAgent?: string;
  ip: string;
  location?: string;
  isProxyOrHosting?: boolean;
  screen?: string;
  timezone?: string;
  language?: string;
  pageUrl?: string;
  attemptCount?: number;
}

export async function sendLoginApprovalRequest(
  requestId: string,
  client: string | LoginClientInfo
): Promise<boolean> {
  if (!config.telegramConfigured) return false;

  const nowStr = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date());

  let lines: string[];
  if (typeof client === 'string') {
    lines = [
      'Запрос на вход в «фыр»',
      client ? `Устройство: ${client}` : '',
      `Время: ${nowStr}`,
      '',
      'Подтвердить вход владельца?',
    ];
  } else {
    const ipLine = client.ip
      ? `IP: ${client.ip}${client.isProxyOrHosting ? ' [VPN / Proxy / Сервер]' : ''}`
      : '';
    const screenTz = [
      client.screen ? `Экран: ${client.screen}` : '',
      client.timezone ? `Часовой пояс: ${client.timezone}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    lines = [
      'Запрос на вход в «фыр»',
      '',
      client.deviceSummary ? `Устройство: ${client.deviceSummary}` : '',
      ipLine,
      client.location ? `Локация: ${client.location}` : '',
      screenTz,
      client.language ? `Язык: ${client.language}` : '',
      client.pageUrl ? `Страница: ${client.pageUrl}` : '',
      `Время: ${nowStr}`,
      client.attemptCount && client.attemptCount > 1
        ? `Попытка: ${client.attemptCount} за последние 15 мин`
        : '',
      client.rawUserAgent ? `UA: ${truncateText(client.rawUserAgent, 140)}` : '',
      '',
      'Подтвердить вход владельца?',
    ];
  }

  const text = lines.filter((line, idx, arr) => {
    if (line !== '') return true;
    return idx > 0 && arr[idx - 1] !== '';
  }).join('\n');

  const msg = await tgApi<{ message_id: number }>('sendMessage', {
    chat_id: config.telegramOwnerId,
    text,
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Подтвердить вход', callback_data: `approve:${requestId}` },
          { text: 'Отклонить', callback_data: `deny:${requestId}` },
        ],
      ],
    },
  });

  if (msg?.message_id) {
    setAuthRequestMessageId(requestId, msg.message_id);
    return true;
  }
  return false;
}

async function sendMagicLoginLink(chatId: number): Promise<void> {
  const { code } = createMagicLoginCode();
  const loginUrl = `${config.publicUrl}/auth/tg?code=${encodeURIComponent(code)}`;
  if (isLocalhostUrl(loginUrl)) {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: `Одноразовая ссылка для входа (действует 3 минуты):\n${loginUrl}`,
      disable_web_page_preview: true,
    });
  } else {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: 'Одноразовый вход владельца (ссылка действует 3 минуты):',
      reply_markup: {
        inline_keyboard: [[{ text: 'Войти на сайт «фыр»', url: loginUrl }]],
      },
    });
  }
}

// ---- With-Me Photo Intake, Carousel & Rich Metadata Editor ----

function buildWithMePhotoCaption(row: WithMeRow, index: number, total: number, isAllScope: boolean): string {
  const scopeLabel = isAllScope ? 'вся очередь' : 'подборка';
  const dateInfo = row.taken_at
    ? `Снято: ${formatShortDate(row.taken_at)}`
    : `Отправлено: ${formatShortDate(row.created_at)}`;
  const lines = [
    `Приёмка [${index + 1} / ${total}] (${scopeLabel})`,
    `Автор: ${row.photographer || 'не указано'}`,
    row.photographer_link ? `Ссылка: ${row.photographer_link}` : '',
    `Ивент: ${row.event_title || 'не указан'}`,
    row.caption ? `Описание: ${truncateText(row.caption, 320)}` : 'Описание: нет',
    `${dateInfo} | ${row.width}x${row.height} | Гео: ${row.strip_geo ? 'удалены' : 'сохранены'}`,
  ].filter(Boolean);
  return lines.join('\n').slice(0, 1000);
}

function buildWithMePhotoKeyboard(
  row: WithMeRow,
  scopeKey: string,
  index: number,
  total: number
): InlineButton[][] {
  const batchCount = row.batch_id ? listPendingWithMeRows(row.batch_id).length : 1;

  const rows: InlineButton[][] = [
    [
      { text: 'Принять', callback_data: `wm_ok1:${row.id}:${scopeKey}:${index}` },
      { text: 'Отклонить', callback_data: `wm_no1:${row.id}:${scopeKey}:${index}` },
    ],
    [
      { text: 'Изменить инфо', callback_data: `wm_ed:${row.id}:${scopeKey}:${index}:0` },
      { text: 'Принять + в галерею', callback_data: `wm_og1:${row.id}:${scopeKey}:${index}` },
    ],
  ];

  if (total > 1) {
    const prevIdx = (index - 1 + total) % total;
    const nextIdx = (index + 1) % total;
    rows.push([
      { text: 'Назад', callback_data: `wm_v:${scopeKey}:${prevIdx}` },
      { text: `${index + 1} / ${total}`, callback_data: 'noop' },
      { text: 'Далее', callback_data: `wm_v:${scopeKey}:${nextIdx}` },
    ]);
    const bulkRow: InlineButton[] = [];
    if (batchCount > 1) {
      bulkRow.push({
        text: `Инфо подборки (${batchCount})`,
        callback_data: `wm_ed:${row.id}:${scopeKey}:${index}:1`,
      });
    }
    bulkRow.push({ text: `Принять все (${total})`, callback_data: `wm_all_ok:${scopeKey}` });
    rows.push(bulkRow);
    rows.push([
      { text: 'Отклонить все', callback_data: `wm_all_no_ask:${scopeKey}` },
      { text: 'К очереди', callback_data: 'menu:pending' },
    ]);
  } else {
    rows.push([
      { text: 'К очереди', callback_data: 'menu:pending' },
      { text: 'Меню', callback_data: 'menu:main' },
    ]);
  }

  return rows;
}

function buildWithMeEditorCaption(row: WithMeRow, ctx: WithMeEditContext, batchPendingCount: number): string {
  const scopeText =
    ctx.applyToBatch && batchPendingCount > 1
      ? `вся подборка (${batchPendingCount} фото)`
      : 'только это фото';
  const lines = [
    'Редактирование карточки приёмки',
    `Область правок: ${scopeText}`,
    '',
    `Автор: ${row.photographer || 'не указано'}`,
    `Ссылка: ${row.photographer_link || 'не указана'}`,
    `Ивент: ${row.event_title || 'не указан'}`,
    `Описание: ${row.caption ? truncateText(row.caption, 320) : 'нет'}`,
    `Дата съёмки: ${row.taken_at ? formatShortDate(row.taken_at) : 'не указана'}`,
  ];
  return lines.join('\n').slice(0, 1000);
}

function buildWithMeEditorKeyboard(
  row: WithMeRow,
  ctx: WithMeEditContext,
  batchPendingCount: number
): InlineButton[][] {
  const bf = ctx.applyToBatch && batchPendingCount > 1 ? '1' : '0';
  const tail = `${row.id}:${ctx.scopeKey}:${ctx.idx}:${bf}`;
  const kb: InlineButton[][] = [
    [
      { text: 'Автор (человек)', callback_data: `wme:ph:${tail}` },
      { text: 'Ссылка автора', callback_data: `wme:ln:${tail}` },
    ],
    [
      { text: 'Описание (заменить)', callback_data: `wme:cp:${tail}` },
      { text: 'Дополнить описание', callback_data: `wme:ca:${tail}` },
    ],
    [
      { text: 'Выбрать ивент', callback_data: `wme:ev:${tail}` },
      { text: 'Дата съёмки', callback_data: `wme:dt:${tail}` },
    ],
  ];

  if (batchPendingCount > 1) {
    const nextBf = ctx.applyToBatch ? '0' : '1';
    kb.push([
      {
        text: ctx.applyToBatch
          ? `Переключить на: только это фото`
          : `Применять ко всей подборке (${batchPendingCount})`,
        callback_data: `wm_ed:${row.id}:${ctx.scopeKey}:${ctx.idx}:${nextBf}`,
      },
    ]);
  }

  kb.push([
    { text: 'Принять сейчас', callback_data: `wm_ok1:${row.id}:${ctx.scopeKey}:${ctx.idx}` },
    { text: 'Назад к приёмке', callback_data: `wm_v:${ctx.scopeKey}:${ctx.idx}` },
  ]);

  return kb;
}

async function showWithMeEditorCard(
  chatId: number,
  ctx: WithMeEditContext,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const row = getWithMeRowForAccess(ctx.photoId, true);
  if (!row || row.status !== 'pending') {
    await showWithMeReviewCard(chatId, ctx.scopeKey, ctx.idx, editMessage);
    return;
  }

  const batchPendingCount = row.batch_id ? listPendingWithMeRows(row.batch_id).length : 1;
  const effectiveCtx: WithMeEditContext = {
    ...ctx,
    applyToBatch: ctx.applyToBatch && batchPendingCount > 1,
    cardMessageId: editMessage?.message_id ?? ctx.cardMessageId,
    cardIsMedia: editMessage?.isMedia ?? ctx.cardIsMedia,
  };
  activeWithMeEdit = effectiveCtx;

  const caption = buildWithMeEditorCaption(row, effectiveCtx, batchPendingCount);
  const keyboard = buildWithMeEditorKeyboard(row, effectiveCtx, batchPendingCount);

  if (effectiveCtx.cardMessageId && effectiveCtx.cardIsMedia) {
    const edited = await tgApi('editMessageCaption', {
      chat_id: chatId,
      message_id: effectiveCtx.cardMessageId,
      caption,
      reply_markup: { inline_keyboard: keyboard },
    });
    if (edited) return;
  }

  if (effectiveCtx.cardMessageId && !effectiveCtx.cardIsMedia && editMessage) {
    const edited = await tgApi('editMessageText', {
      chat_id: chatId,
      message_id: effectiveCtx.cardMessageId,
      text: caption,
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: keyboard },
    });
    if (edited) return;
  }

  // Send photo with editor controls when no media card is open yet
  const mediumPath = path.join(config.withMeMediumDir, `${row.id}.webp`);
  const thumbPath = path.join(config.withMeThumbsDir, `${row.id}.webp`);
  const jpgBuf = await renderJpegPreview(mediumPath, thumbPath, 1280);
  if (jpgBuf) {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption);
    form.append('reply_markup', JSON.stringify({ inline_keyboard: keyboard }));
    form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'preview.jpg');
    const sent = await tgFormApi<{ message_id: number }>('sendPhoto', form);
    if (sent?.message_id) {
      activeWithMeEdit = { ...effectiveCtx, cardMessageId: sent.message_id, cardIsMedia: true };
      return;
    }
  }

  const msgId = await sendOrEditText(chatId, caption, keyboard);
  if (msgId) {
    activeWithMeEdit = { ...effectiveCtx, cardMessageId: msgId, cardIsMedia: false };
  }
}

function applyWithMePatch(ctx: WithMeEditContext, patch: WithMeMetadataPatch): { count: number; row: WithMeRow | null } {
  const row = getWithMeRowForAccess(ctx.photoId, true);
  if (!row) return { count: 0, row: null };

  if (ctx.applyToBatch && row.batch_id) {
    const count = updateWithMePendingBatch(row.batch_id, patch);
    return { count, row: getWithMeRowForAccess(ctx.photoId, true) };
  }
  const updated = updateWithMePhoto(ctx.photoId, patch);
  return { count: updated ? 1 : 0, row: getWithMeRowForAccess(ctx.photoId, true) };
}

async function copyWithMePhotoToMainGallery(row: WithMeRow): Promise<{ photoId: string; albumName: string | null }> {
  const originalSrc = path.join(config.withMeOriginalsDir, row.filename);
  const mediumSrc = path.join(config.withMeMediumDir, `${row.id}.webp`);
  const srcExists = await fs
    .access(originalSrc)
    .then(() => true)
    .catch(() => false);
  const srcPath = srcExists ? originalSrc : mediumSrc;
  const ext = path.extname(srcPath) || '.jpg';
  const tmpPath = path.join(config.tmpDir, `tg-wm-${crypto.randomUUID().slice(0, 12)}${ext}`);
  await fs.copyFile(srcPath, tmpPath);

  const descParts = [
    row.caption ? row.caption.trim() : '',
    row.photographer ? `Фотограф: ${row.photographer}` : '',
    row.photographer_link ? row.photographer_link : '',
  ].filter(Boolean);

  const targetAlbum = uploadPrefs.albumId
    ? listAlbums(true, true).find((a) => a.id === uploadPrefs.albumId) || null
    : null;

  const title = row.event_title
    ? row.event_title
    : row.photographer
      ? `Фото от ${row.photographer}`
      : 'Фото со мной';

  try {
    const saved = await processAndSavePhoto(tmpPath, row.original_name || row.filename, row.mime_type || 'image/jpeg', {
      title,
      description: descParts.join('\n'),
      place: row.event_title || '',
      albumId: targetAlbum ? targetAlbum.id : null,
      isPrivate: uploadPrefs.isPrivate,
      overrideExif: row.taken_at ? { takenAt: row.taken_at } : undefined,
    });
    aiSearch.enqueuePhoto(saved.id);
    return { photoId: saved.id, albumName: targetAlbum?.name ?? null };
  } catch (err) {
    if (err instanceof DuplicatePhotoError) {
      return { photoId: err.existingId, albumName: targetAlbum?.name ?? null };
    }
    throw err;
  }
}

async function showWithMeReviewCard(
  chatId: number,
  scopeKey: string,
  requestedIdx: number,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const { rows } = getPendingForScope(scopeKey);
  if (rows.length === 0) {
    const remainingAll = listPendingWithMeRows().length;
    const doneText =
      remainingAll > 0
        ? `Эта подборка разобрана. В общей очереди осталось ещё ${remainingAll} фото.`
        : 'Приёмка завершена. В очереди не осталось неподтверждённых фото.';
    const kb: InlineButton[][] = [];
    if (remainingAll > 0) {
      kb.push([{ text: `Смотреть всю очередь (${remainingAll})`, callback_data: 'wm_v:all:0' }]);
    }
    kb.push([
      { text: 'К очереди', callback_data: 'menu:pending' },
      { text: 'Меню', callback_data: 'menu:main' },
    ]);

    if (editMessage?.isMedia) {
      const editedCap = await tgApi('editMessageCaption', {
        chat_id: chatId,
        message_id: editMessage.message_id,
        caption: doneText,
        reply_markup: { inline_keyboard: kb },
      });
      if (editedCap) return;
    }
    await sendOrEditText(chatId, doneText, kb, editMessage);
    return;
  }

  const idx = Math.max(0, Math.min(requestedIdx, rows.length - 1));
  const row = rows[idx];
  const caption = buildWithMePhotoCaption(row, idx, rows.length, scopeKey === 'all');
  const keyboard = buildWithMePhotoKeyboard(row, scopeKey, idx, rows.length);

  const mediumPath = path.join(config.withMeMediumDir, `${row.id}.webp`);
  const thumbPath = path.join(config.withMeThumbsDir, `${row.id}.webp`);
  const jpgBuf = await renderJpegPreview(mediumPath, thumbPath, 1280);

  if (jpgBuf && editMessage?.isMedia) {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('message_id', String(editMessage.message_id));
    form.append(
      'media',
      JSON.stringify({
        type: 'photo',
        media: 'attach://photo',
        caption,
      })
    );
    form.append('reply_markup', JSON.stringify({ inline_keyboard: keyboard }));
    form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'preview.jpg');
    const edited = await tgFormApi('editMessageMedia', form);
    if (edited) return;
  }

  if (jpgBuf) {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption);
    form.append('reply_markup', JSON.stringify({ inline_keyboard: keyboard }));
    form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'preview.jpg');
    const sent = await tgFormApi('sendPhoto', form);
    if (sent) return;
  }

  await sendOrEditText(chatId, caption, keyboard, editMessage);
}

export async function sendSubjectSuggestionNotification(suggestionId: string): Promise<boolean> {
  if (!config.telegramConfigured) return false;
  const details = getSubjectSuggestionDetails(suggestionId);
  if (!details || details.suggestion.status !== 'pending') return false;

  const { suggestion, coverCropFilename } = details;
  const lines = [
    'Предложено имя для персонажа',
    suggestion.currentName ? `Сейчас: ${suggestion.currentName}` : 'Сейчас: без имени',
    suggestion.suggestedName ? `Имя: ${suggestion.suggestedName}` : '',
    suggestion.suggestedLink ? `Ссылка: ${suggestion.suggestedLink}` : '',
    suggestion.note ? `Комментарий: ${truncateText(suggestion.note, 260)}` : '',
    `Фото в группе: ${suggestion.photoCount}`,
  ].filter(Boolean);

  const summaryText = lines.join('\n');
  const isLocal = isLocalhostUrl(config.publicUrl);
  const personUrl = `${config.publicUrl}/search/person/${encodeURIComponent(suggestion.clusterId)}`;

  const kb: InlineButton[][] = [
    [
      { text: 'Принять', callback_data: `sn_ok:${suggestion.id}` },
      { text: 'Отклонить', callback_data: `sn_no:${suggestion.id}` },
    ],
  ];
  if (!isLocal) {
    kb.push([{ text: 'Открыть на сайте', url: personUrl }]);
  }

  if (coverCropFilename) {
    const cropPath = path.join(config.cropsDir, coverCropFilename);
    const jpgBuf = await renderJpegPreview(cropPath, cropPath, 800);
    if (jpgBuf) {
      const form = new FormData();
      form.append('chat_id', config.telegramOwnerId);
      form.append('caption', summaryText.slice(0, 1000));
      form.append('reply_markup', JSON.stringify({ inline_keyboard: kb }));
      form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'crop.jpg');
      const res = await tgFormApi('sendPhoto', form);
      if (res) return true;
    }
  }

  const fallback = await tgApi('sendMessage', {
    chat_id: config.telegramOwnerId,
    text: `${summaryText}${isLocal ? `\n\nОткрыть на сайте: ${personUrl}` : ''}`,
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: kb },
  });
  return Boolean(fallback);
}

export async function sendSubjectReportNotification(reportId: string): Promise<boolean> {
  if (!config.telegramConfigured) return false;
  const details = getSubjectReportDetails(reportId);
  if (!details || details.report.status !== 'pending') return false;

  const { report, coverCropFilename } = details;
  const kindLabel =
    report.kind === 'wrong_merge'
      ? 'Лишние фото / разные люди в группе'
      : report.kind === 'duplicate_group'
        ? 'Дубликат (группы нужно объединить)'
        : 'Ошибка обнаружения / не персонаж';

  const lines = [
    'Репорт об ошибке распознавания',
    `Тип: ${kindLabel}`,
    `Группа: ${report.clusterName || 'без имени'} (${report.clusterPhotoCount} фото)`,
    report.targetClusterId ? `Похожая группа: ${report.targetClusterName || 'без имени'}` : '',
    report.photoIds.length > 0 ? `Отмечено фото: ${report.photoIds.length}` : '',
    report.note ? `Комментарий: ${truncateText(report.note, 260)}` : '',
  ].filter(Boolean);

  const summaryText = lines.join('\n');
  const isLocal = isLocalhostUrl(config.publicUrl);
  const personUrl = `${config.publicUrl}/search/person/${encodeURIComponent(report.clusterId)}`;

  const kb: InlineButton[][] = [
    [
      { text: 'Решено', callback_data: `sr_ok:${report.id}` },
      { text: 'Отклонить', callback_data: `sr_no:${report.id}` },
    ],
  ];
  if (!isLocal) {
    kb.push([{ text: 'Открыть на сайте', url: personUrl }]);
  }

  if (coverCropFilename) {
    const cropPath = path.join(config.cropsDir, coverCropFilename);
    const jpgBuf = await renderJpegPreview(cropPath, cropPath, 800);
    if (jpgBuf) {
      const form = new FormData();
      form.append('chat_id', config.telegramOwnerId);
      form.append('caption', summaryText.slice(0, 1000));
      form.append('reply_markup', JSON.stringify({ inline_keyboard: kb }));
      form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'crop.jpg');
      const res = await tgFormApi('sendPhoto', form);
      if (res) return true;
    }
  }

  const fallback = await tgApi('sendMessage', {
    chat_id: config.telegramOwnerId,
    text: `${summaryText}${isLocal ? `\n\nОткрыть на сайте: ${personUrl}` : ''}`,
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: kb },
  });
  return Boolean(fallback);
}

export async function sendWithMeSubmissionNotification(batchId: string): Promise<boolean> {
  if (!config.telegramConfigured) return false;
  const rows = getWithMeBatchRows(batchId).filter((r) => r.status === 'pending');
  if (rows.length === 0) return false;

  const scopeKey = registerBatchKey(batchId);
  const first = rows[0];
  const lines = [
    `Новые фото со мной (${rows.length} шт.)`,
    first.photographer ? `Автор: ${first.photographer}` : 'Автор: не указано',
    first.photographer_link ? `Ссылка автора: ${first.photographer_link}` : '',
    first.event_title ? `Ивент: ${first.event_title}` : '',
    first.caption ? `Описание: ${truncateText(first.caption, 280)}` : '',
    `Геоданные: ${first.strip_geo ? 'удалены' : 'сохранены'}`,
  ].filter(Boolean);

  const summaryText = lines.join('\n');
  const isLocal = isLocalhostUrl(config.publicUrl);
  const reviewUrl = `${config.publicUrl}/about/photos`;

  // Single photo: send direct high-res preview with immediate accept/reject/edit/+gallery controls
  if (rows.length === 1) {
    const kb: InlineButton[][] = [
      [
        { text: 'Принять', callback_data: `wm_ok1:${first.id}:${scopeKey}:0` },
        { text: 'Отклонить', callback_data: `wm_no1:${first.id}:${scopeKey}:0` },
      ],
      [
        { text: 'Изменить инфо', callback_data: `wm_ed:${first.id}:${scopeKey}:0:0` },
        { text: 'Принять + в галерею', callback_data: `wm_og1:${first.id}:${scopeKey}:0` },
      ],
    ];
    if (!isLocal) {
      kb.push([{ text: 'Открыть на сайте', url: reviewUrl }]);
    }

    const mediumPath = path.join(config.withMeMediumDir, `${first.id}.webp`);
    const thumbPath = path.join(config.withMeThumbsDir, `${first.id}.webp`);
    const jpgBuf = await renderJpegPreview(mediumPath, thumbPath, 1280);
    if (jpgBuf) {
      const form = new FormData();
      form.append('chat_id', config.telegramOwnerId);
      form.append('caption', summaryText.slice(0, 1000));
      form.append('reply_markup', JSON.stringify({ inline_keyboard: kb }));
      form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'preview.jpg');
      const res = await tgFormApi('sendPhoto', form);
      if (res) return true;
    }

    const fallback = await tgApi('sendMessage', {
      chat_id: config.telegramOwnerId,
      text: `${summaryText}${isLocal ? `\n\nПроверка на сайте: ${reviewUrl}` : ''}`,
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: kb },
    });
    return Boolean(fallback);
  }

  // Multi-photo batch: send up to 6 preview thumbs + control card with per-photo review & batch edit
  const previewRows = rows.slice(0, 6);
  try {
    const form = new FormData();
    form.append('chat_id', config.telegramOwnerId);
    const media: Array<{ type: 'photo'; media: string }> = [];
    for (let i = 0; i < previewRows.length; i++) {
      const thumbPath = path.join(config.withMeThumbsDir, `${previewRows[i].id}.webp`);
      const jpgBuf = await renderJpegPreview(thumbPath, undefined, 960);
      if (!jpgBuf) continue;
      const key = `photo${i}`;
      form.append(key, new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), `${key}.jpg`);
      media.push({ type: 'photo', media: `attach://${key}` });
    }
    if (media.length > 0) {
      form.append('media', JSON.stringify(media));
      await tgFormApi('sendMediaGroup', form);
    }
  } catch (err) {
    console.warn('[telegram] preview send fallback:', err instanceof Error ? err.message : err);
  }

  const inlineKeyboard: InlineButton[][] = [
    [
      { text: `Смотреть поштучно (${rows.length})`, callback_data: `wm_v:${scopeKey}:0` },
      { text: 'Инфо всей подборки', callback_data: `wm_ed:${first.id}:${scopeKey}:0:1` },
    ],
    [
      { text: `Принять все (${rows.length})`, callback_data: `wm_all_ok:${scopeKey}` },
      { text: 'Отклонить все', callback_data: `wm_all_no_ask:${scopeKey}` },
    ],
    [{ text: 'Вся очередь приёмки', callback_data: 'menu:pending' }],
  ];
  if (!isLocal) {
    inlineKeyboard.push([{ text: 'Открыть на сайте', url: reviewUrl }]);
  }

  const msg = await tgApi('sendMessage', {
    chat_id: config.telegramOwnerId,
    text:
      rows.length > 6
        ? `${summaryText}\n\nПоказаны первые 6 превью из ${rows.length}. Можно пролистать поштучно или сразу дополнить автора, ссылку, ивент и описание.`
        : `${summaryText}\n\nМожно разобрать поштучно, дополнить/изменить информацию о фото и авторе или принять всю подборку.`,
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: inlineKeyboard },
  });

  return Boolean(msg);
}

// ---- Site Management Views ----

async function showMainMenu(chatId: number, editMessage?: { message_id: number; isMedia?: boolean }): Promise<void> {
  const counts = getCounts(true, true);
  const ai = aiSearch.getStatus();
  const pendingCount = counts.pendingWithMe ?? 0;

  const lines = [
    'Управление сайтом «фыр»',
    `Фото в галерее: ${counts.all} (приватных: ${counts.private ?? 0}, избранных: ${counts.favorites})`,
    `Альбомы: ${counts.albums} | Приёмка: ${pendingCount}`,
    `AI-индекс: ${ai.indexedPhotos}/${ai.totalPhotos} | Кластеры: ${ai.clustersCount}${ai.isIndexing ? ' (индексация...)' : ''}`,
    '',
    'Отправьте фото или файл в этот чат, чтобы сразу загрузить его в галерею.',
  ];

  const kb: InlineButton[][] = [
    [
      { text: pendingCount > 0 ? `Приёмка (${pendingCount})` : 'Приёмка (0)', callback_data: 'menu:pending' },
      { text: 'Статус сайта', callback_data: 'menu:status' },
    ],
    [
      { text: 'Загрузка из TG', callback_data: 'menu:upload' },
      { text: 'Альбомы', callback_data: 'menu:albums' },
    ],
    [
      { text: 'Ивенты', callback_data: 'menu:events' },
      { text: 'AI и модели', callback_data: 'menu:ai' },
    ],
    [
      { text: 'Поиск фото', callback_data: 'menu:find' },
      { text: 'Войти на сайт', callback_data: 'menu:login' },
    ],
  ];

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showStatusView(chatId: number, editMessage?: { message_id: number; isMedia?: boolean }): Promise<void> {
  const counts = getCounts(true, true);
  const ai = aiSearch.getStatus();
  const models = aiSearch.getCustomModelsStatus();
  const events = listEvents();
  const upcomingCount = events.filter((e) => !e.isPast).length;
  const publicCount = Math.max(0, counts.all - (counts.private ?? 0));

  const lines = [
    'Статус сайта «фыр»',
    '',
    'Галерея:',
    `- Всего фото: ${counts.all} (публичных: ${publicCount}, приватных: ${counts.private ?? 0})`,
    `- Избранное: ${counts.favorites} | С геометкой: ${counts.map}`,
    `- Альбомы: ${counts.albums} | Активных ссылок: ${counts.shares ?? 0}`,
    `- Приёмка «Фото со мной»: ${counts.pendingWithMe ?? 0} в очереди`,
    `- Ивенты: ${events.length} (предстоящих: ${upcomingCount})`,
    '',
    'AI и поиск:',
    `- Проиндексировано: ${ai.indexedPhotos} из ${ai.totalPhotos} (ожидает: ${ai.pendingPhotos})`,
    `- Детекций голов: ${ai.detectionsCount} | Кластеров: ${ai.clustersCount}`,
    `- Состояние: ${ai.isIndexing ? 'идёт индексация' : ai.modelsReady ? 'готов к работе' : 'ожидание (холодный старт)'}`,
    ai.modelProgress ? `- Прогресс: ${ai.modelProgress}` : '',
    ai.lastError ? `- Последняя ошибка: ${truncateText(ai.lastError, 160)}` : '',
    '',
    'Активные модели:',
    ...models.slots.map((s) => `- ${s.slot}: ${s.engineLabel}${s.sizeMB ? ` (${s.sizeMB} MB)` : ''}`),
  ].filter(Boolean);

  const kb: InlineButton[][] = [
    [
      { text: 'Обновить', callback_data: 'menu:status' },
      { text: 'AI управление', callback_data: 'menu:ai' },
    ],
    [{ text: 'Главное меню', callback_data: 'menu:main' }],
  ];

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showPendingQueueView(
  chatId: number,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const pending = listPendingWithMeRows();
  if (pending.length === 0) {
    await sendOrEditText(
      chatId,
      'Очередь приёмки «Фото со мной» пуста.\nКогда кто-то отправит фото через сайт, уведомление сразу придёт сюда.',
      [
        [{ text: 'Обновить', callback_data: 'menu:pending' }],
        [{ text: 'Главное меню', callback_data: 'menu:main' }],
      ],
      editMessage
    );
    return;
  }

  const groups = new Map<string, WithMeRow[]>();
  for (const row of pending) {
    const key = row.batch_id || `single_${row.id}`;
    const list = groups.get(key) || [];
    list.push(row);
    groups.set(key, list);
  }

  const lines = [`Очередь приёмки «Фото со мной»: ${pending.length} фото (${groups.size} отпр.)`, ''];
  const kb: InlineButton[][] = [
    [{ text: `Смотреть всю очередь поштучно (${pending.length})`, callback_data: 'wm_v:all:0' }],
  ];

  let idx = 1;
  for (const [, batchRows] of groups) {
    const first = batchRows[0];
    const author = first.photographer || 'без автора';
    const ev = first.event_title ? ` | ${first.event_title}` : '';
    lines.push(`${idx}. ${author}${ev} — ${batchRows.length} фото (${formatShortDate(first.created_at)})`);
    if (first.batch_id && kb.length < 9) {
      const sk = registerBatchKey(first.batch_id);
      kb.push([
        {
          text: `${idx}. ${truncateText(author, 24)} (${batchRows.length})`,
          callback_data: `wm_v:${sk}:0`,
        },
      ]);
    }
    idx += 1;
  }

  kb.push([
    { text: `Принять всё (${pending.length})`, callback_data: 'wm_all_ok_ask:all' },
    { text: 'Отклонить всё', callback_data: 'wm_all_no_ask:all' },
  ]);
  kb.push([
    { text: 'Обновить', callback_data: 'menu:pending' },
    { text: 'Меню', callback_data: 'menu:main' },
  ]);

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showUploadSettingsView(
  chatId: number,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const albums = listAlbums(true, true);
  const currentAlbum = uploadPrefs.albumId ? albums.find((a) => a.id === uploadPrefs.albumId) || null : null;
  if (uploadPrefs.albumId && !currentAlbum) {
    uploadPrefs.albumId = null;
  }

  const lines = [
    'Загрузка фото прямо из Telegram',
    '',
    'Отправьте сюда фото (обычное или файлом без сжатия до 20 MB) — оно сразу попадёт в галерею «фыр» и встанет в очередь AI.',
    'Подпись к фото станет его названием/описанием. После загрузки можно изменить название, описание, место, альбом и дату.',
    '',
    `Текущий альбом: ${currentAlbum ? `«${currentAlbum.name}»` : 'Без альбома'}`,
    `Видимость: ${uploadPrefs.isPrivate ? 'Приватное' : 'Публичное'}`,
  ];

  const kb: InlineButton[][] = [
    [
      {
        text: uploadPrefs.isPrivate ? 'Переключить на: Публичное' : 'Переключить на: Приватное',
        callback_data: 'up_priv_toggle',
      },
    ],
    [
      {
        text: currentAlbum === null ? '[x] Без альбома' : 'Без альбома',
        callback_data: 'up_alb:none',
      },
    ],
  ];

  for (let i = 0; i < Math.min(albums.length, 10); i += 2) {
    const pair: InlineButton[] = [];
    for (const alb of albums.slice(i, i + 2)) {
      const selected = uploadPrefs.albumId === alb.id;
      const label = `${selected ? '[x] ' : ''}${truncateText(alb.name, 20)}`;
      pair.push({ text: label, callback_data: `up_alb:${alb.id}` });
    }
    kb.push(pair);
  }

  kb.push([
    { text: 'Создать альбом', callback_data: 'alb_new' },
    { text: 'Меню', callback_data: 'menu:main' },
  ]);

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showAlbumsView(
  chatId: number,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const albums = listAlbums(true, true);
  const lines = [`Альбомы (${albums.length})`, ''];
  const kb: InlineButton[][] = [];

  if (albums.length === 0) {
    lines.push('Альбомов пока нет. Создайте первый кнопкой ниже или командой /newalbum Название.');
  } else {
    for (const alb of albums.slice(0, 14)) {
      const flags = [alb.isPrivate ? 'прив.' : 'публ.', alb.shareToken ? 'ссылка' : ''].filter(Boolean).join(', ');
      lines.push(`- ${alb.name} (${alb.photoCount} фото, ${flags})`);
    }
    if (albums.length > 14) {
      lines.push(`... и ещё ${albums.length - 14}`);
    }
    for (let i = 0; i < Math.min(albums.length, 12); i += 2) {
      const row: InlineButton[] = [];
      for (const alb of albums.slice(i, i + 2)) {
        row.push({
          text: `${truncateText(alb.name, 18)} (${alb.photoCount})`,
          callback_data: `alb_v:${alb.id}`,
        });
      }
      kb.push(row);
    }
  }

  kb.push([
    { text: 'Создать альбом', callback_data: 'alb_new' },
    { text: 'Меню', callback_data: 'menu:main' },
  ]);

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showAlbumDetailView(
  chatId: number,
  albumId: string,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const album = listAlbums(true, true).find((a) => a.id === albumId);
  if (!album) {
    await showAlbumsView(chatId, editMessage);
    return;
  }

  const isTarget = uploadPrefs.albumId === album.id;
  const shareUrl = album.shareToken ? `${config.publicUrl}/share/${album.shareToken}` : null;

  const lines = [
    `Альбом: ${album.name}`,
    album.description ? `Описание: ${truncateText(album.description, 200)}` : '',
    `Фото: ${album.photoCount}`,
    `Видимость: ${album.isPrivate ? 'Приватный' : 'Публичный'}`,
    `Загрузка из TG: ${isTarget ? 'активный целевой альбом' : 'не выбран'}`,
    shareUrl ? `Ссылка доступа: ${shareUrl}` : 'Ссылка доступа: не создана',
  ].filter(Boolean);

  const kb: InlineButton[][] = [
    [
      {
        text: album.isPrivate ? 'Сделать публичным' : 'Сделать приватным',
        callback_data: `alb_priv:${album.id}`,
      },
      {
        text: isTarget ? 'Убрать из авто-загрузки' : 'Загружать из TG сюда',
        callback_data: `alb_set_up:${album.id}`,
      },
    ],
    [
      album.shareToken
        ? { text: 'Отозвать ссылку', callback_data: `alb_unsh:${album.id}` }
        : { text: 'Создать ссылку', callback_data: `alb_sh:${album.id}` },
      { text: 'Удалить альбом', callback_data: `alb_del_ask:${album.id}` },
    ],
    [
      { text: 'К альбомам', callback_data: 'menu:albums' },
      { text: 'Меню', callback_data: 'menu:main' },
    ],
  ];

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showEventsView(
  chatId: number,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const events = listEvents();
  const upcoming = events.filter((e) => !e.isPast);
  const past = events.filter((e) => e.isPast);

  const lines = [`Ивенты «Где встретить» (${events.length})`, ''];
  if (upcoming.length > 0) {
    lines.push('Предстоящие:');
    for (const ev of upcoming.slice(0, 8)) {
      const dateStr = ev.endDate ? `${ev.startDate}..${ev.endDate}` : ev.startDate;
      lines.push(`- ${dateStr} | ${ev.title}${ev.location ? ` (${ev.location})` : ''}`);
    }
    lines.push('');
  }
  if (past.length > 0) {
    lines.push('Прошедшие:');
    for (const ev of past.slice(0, 6)) {
      lines.push(`- ${ev.startDate} | ${ev.title} (${ev.photoCount} фото)`);
    }
  }
  if (events.length === 0) {
    lines.push('Ивентов пока нет. Добавьте через кнопку ниже или /addevent ГГГГ-ММ-ДД | Название | Город');
  }

  const kb: InlineButton[][] = [];
  for (const ev of events.slice(0, 8)) {
    kb.push([
      {
        text: `${ev.startDate} ${truncateText(ev.title, 26)}`,
        callback_data: `ev_v:${ev.id}`,
      },
    ]);
  }
  kb.push([
    { text: 'Добавить ивент', callback_data: 'ev_new' },
    { text: 'AI-ключ ивентов', callback_data: 'llm:menu' },
  ]);
  kb.push([{ text: 'Меню', callback_data: 'menu:main' }]);

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

const LLM_PROVIDER_LABELS: Record<EventLlmProvider, string> = {
  deepseek: 'DeepSeek',
  openrouter: 'OpenRouter',
  gemini: 'Gemini',
  openai: 'OpenAI',
  custom: 'Свой URL',
};

const LLM_PROVIDER_DEFAULT_MODELS: Record<EventLlmProvider, string> = {
  deepseek: 'deepseek-chat',
  openrouter: 'deepseek/deepseek-chat',
  gemini: 'gemini-2.5-flash-lite',
  openai: 'gpt-4o-mini',
  custom: 'gpt-4o-mini',
};

async function showEventLlmSettingsView(
  chatId: number,
  editMessage?: { message_id: number; isMedia?: boolean },
  headerNote?: string
): Promise<void> {
  const st = getEventLlmStatus();
  const activeProvider: EventLlmProvider = st.source === 'db' ? st.provider : selectedEventLlmProvider;

  const statusText = st.configured
    ? st.source === 'db'
      ? 'Активен (сохранён в БД в зашифрованном виде AES-256)'
      : 'Активен (из .env)'
    : 'Не настроен (работает встроенный локальный парсер)';

  const lines = [
    headerNote || '',
    'AI-ключ для разбора постов ивентов',
    '',
    `Статус: ${statusText}`,
    `Провайдер: ${LLM_PROVIDER_LABELS[activeProvider]}`,
    `Модель: ${st.configured ? st.model : LLM_PROVIDER_DEFAULT_MODELS[activeProvider]}`,
    st.baseUrl && activeProvider === 'custom' ? `Base URL: ${st.baseUrl}` : '',
    st.maskedKey ? `Ключ: ${st.maskedKey}` : '',
    '',
    'При отправке ключа бот сразу удалит твоё сообщение из истории чата и сохранит ключ в зашифрованном виде.',
  ].filter(Boolean);

  const pBtn = (p: EventLlmProvider): InlineButton => ({
    text: activeProvider === p ? `[${LLM_PROVIDER_LABELS[p]}]` : LLM_PROVIDER_LABELS[p],
    callback_data: `llm:prov:${p}`,
  });

  const kb: InlineButton[][] = [
    [pBtn('deepseek'), pBtn('openrouter'), pBtn('gemini')],
    [pBtn('openai'), pBtn('custom')],
    [
      { text: st.source === 'db' ? 'Сменить API-ключ' : 'Ввести API-ключ', callback_data: 'llm:key' },
      ...(st.configured ? [{ text: 'Проверить ключ', callback_data: 'llm:test' }] : []),
    ],
  ];

  if (st.source === 'db') {
    kb.push([
      { text: 'Сменить модель', callback_data: 'llm:model' },
      { text: 'Сменить Base URL', callback_data: 'llm:url' },
    ]);
    kb.push([{ text: 'Удалить ключ из БД', callback_data: 'llm:del_ask' }]);
  }

  kb.push([
    { text: 'К ивентам', callback_data: 'menu:events' },
    { text: 'К AI', callback_data: 'menu:ai' },
    { text: 'Меню', callback_data: 'menu:main' },
  ]);

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

const EVENT_ROLE_LABELS: Record<EventRole, string> = {
  '': 'Не указана',
  suit: 'В сьюте',
  camera: 'Фотограф',
  both: 'Сьют + фото',
  guest: 'Гость',
};

async function showEventDetailView(
  chatId: number,
  eventId: string,
  editMessage?: { message_id: number; isMedia?: boolean },
  headerNote?: string
): Promise<void> {
  const ev = getEventById(eventId, true);
  if (!ev) {
    await showEventsView(chatId, editMessage);
    return;
  }
  const dateStr = ev.endDate ? `${ev.startDate} — ${ev.endDate}` : ev.startDate;
  const lines = [
    headerNote || '',
    `Ивент: ${ev.title}`,
    `Дата: ${dateStr} (${ev.isPast ? 'прошедший' : 'предстоящий'})`,
    ev.location ? `Место: ${ev.location}${ev.lat !== null && ev.lng !== null ? ' (на карте)' : ''}` : 'Место: не указано',
    `Роль: ${EVENT_ROLE_LABELS[ev.role || '']}`,
    ev.albumName ? `Альбом: ${ev.albumName}` : '',
    ev.statusNote ? `Заметка: ${ev.statusNote}` : '',
    ev.url ? `Ссылка: ${ev.url}` : '',
    ev.coverUrl ? 'Обложка: установлена' : '',
    `Одобренных «Фото со мной»: ${ev.photoCount}`,
  ].filter(Boolean);

  const roleBtn = (r: EventRole, label: string): InlineButton => ({
    text: ev.role === r ? `[${label}]` : label,
    callback_data: `ev_role:${ev.id}:${r || 'none'}`,
  });

  const kb: InlineButton[][] = [
    [roleBtn('suit', 'Сьют'), roleBtn('camera', 'Фото'), roleBtn('both', 'Оба'), roleBtn('guest', 'Гость')],
    [
      { text: 'Название', callback_data: `ev_ed:ti:${ev.id}` },
      { text: 'Дата', callback_data: `ev_ed:dt:${ev.id}` },
      { text: 'Место', callback_data: `ev_ed:lc:${ev.id}` },
    ],
    [
      { text: 'Заметка', callback_data: `ev_ed:nt:${ev.id}` },
      { text: 'Ссылка', callback_data: `ev_ed:ur:${ev.id}` },
      { text: 'Обложка', callback_data: `ev_ed:cv:${ev.id}` },
    ],
  ];

  if (ev.albumId) {
    kb.push([
      { text: 'Открыть альбом', callback_data: `alb_v:${ev.albumId}` },
      { text: 'Загружать TG сюда', callback_data: `alb_set_up:${ev.albumId}` },
    ]);
  }

  if (recentAutoEventPhoto && recentAutoEventPhoto.eventId === ev.id) {
    kb.push([{ text: 'Нет, это фото в галерею', callback_data: `ev_to_gal:${ev.id}` }]);
  }

  kb.push([{ text: 'Удалить ивент', callback_data: `ev_del_ask:${ev.id}` }]);
  kb.push([
    { text: 'К ивентам', callback_data: 'menu:events' },
    { text: 'Меню', callback_data: 'menu:main' },
  ]);

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function showAiView(chatId: number, editMessage?: { message_id: number; isMedia?: boolean }): Promise<void> {
  const ai = aiSearch.getStatus();
  const models = aiSearch.getCustomModelsStatus();

  const lines = [
    'AI-индексация, кластеры и модели',
    '',
    `Проиндексировано: ${ai.indexedPhotos} / ${ai.totalPhotos} (ожидает: ${ai.pendingPhotos})`,
    `Детекций голов: ${ai.detectionsCount} | Кластеров: ${ai.clustersCount}`,
    `Воркер: ${ai.isIndexing ? 'индексирует...' : ai.modelsReady ? 'готов' : 'не запущен'}`,
    ai.modelProgress ? `Этап: ${ai.modelProgress}` : '',
    ai.lastError ? `Ошибка: ${truncateText(ai.lastError, 180)}` : '',
    '',
    'Подключённые модели:',
    ...models.slots.map((s) => `- ${s.slot}: ${s.engineLabel}${s.sizeMB ? ` (${s.sizeMB} MB)` : ''}`),
  ].filter(Boolean);

  const kb: InlineButton[][] = [
    [
      { text: 'Доиндексировать новые', callback_data: 'ai_missing' },
      { text: 'Перегруппировать', callback_data: 'ai_recl' },
    ],
    [
      { text: 'Перезагрузить воркер', callback_data: 'ai_reload' },
      { text: 'Полная переиндексация', callback_data: 'ai_full_ask' },
    ],
    [{ text: 'AI-ключ ивентов (DeepSeek / OpenRouter)', callback_data: 'llm:menu' }],
    [
      { text: 'Обновить', callback_data: 'menu:ai' },
      { text: 'Меню', callback_data: 'menu:main' },
    ],
  ];

  await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
}

async function runTelegramSearch(chatId: number, query: string): Promise<void> {
  const clean = query.trim();
  if (!clean) {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: 'Укажите запрос, например: /find рыжий лис зимой',
    });
    return;
  }

  await tgApi('sendMessage', {
    chat_id: chatId,
    text: `Ищу по запросу «${truncateText(clean, 80)}»...`,
  });

  try {
    const results = await aiSearch.searchSmartText(clean, {
      isOwner: true,
      hidePrivate: false,
      limit: 6,
    });

    if (results.length === 0) {
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: `По запросу «${truncateText(clean, 80)}» ничего не найдено.`,
      });
      return;
    }

    const summaryLines = [
      `Найдено по запросу «${truncateText(clean, 80)}» (показано ${results.length}):`,
      ...results.map((r, i) => {
        const title = r.photo.title || 'Без названия';
        const priv = r.photo.isPrivate ? ' [прив.]' : '';
        return `${i + 1}. ${truncateText(title, 40)}${priv} (${Math.round(r.score * 100)}%)`;
      }),
    ];

    if (results.length === 1) {
      const p = results[0].photo;
      const jpgBuf = await renderJpegPreview(
        path.join(config.mediumDir, `${p.id}.webp`),
        path.join(config.thumbsDir, `${p.id}.webp`),
        1280
      );
      if (jpgBuf) {
        const form = new FormData();
        form.append('chat_id', String(chatId));
        form.append('caption', summaryLines.join('\n').slice(0, 1000));
        form.append('photo', new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), 'result.jpg');
        const sent = await tgFormApi('sendPhoto', form);
        if (sent) return;
      }
    } else {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      const media: Array<{ type: 'photo'; media: string; caption?: string }> = [];
      for (let i = 0; i < results.length; i++) {
        const p = results[i].photo;
        const jpgBuf = await renderJpegPreview(
          path.join(config.thumbsDir, `${p.id}.webp`),
          path.join(config.mediumDir, `${p.id}.webp`),
          960
        );
        if (!jpgBuf) continue;
        const key = `res${i}`;
        form.append(key, new Blob([new Uint8Array(jpgBuf)], { type: 'image/jpeg' }), `${key}.jpg`);
        media.push({
          type: 'photo',
          media: `attach://${key}`,
          ...(i === 0 ? { caption: summaryLines.join('\n').slice(0, 1000) } : {}),
        });
      }
      if (media.length > 0) {
        form.append('media', JSON.stringify(media));
        const sent = await tgFormApi('sendMediaGroup', form);
        if (sent) return;
      }
    }

    await tgApi('sendMessage', {
      chat_id: chatId,
      text: summaryLines.join('\n'),
    });
  } catch (err) {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: `Ошибка поиска: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

// ---- Direct Photo/Document Upload & Metadata Editor (Main Gallery) ----

function buildUploadedPhotoKeyboard(photoId: string, isPrivate: boolean, isFavorite: boolean): InlineButton[][] {
  return [
    [
      { text: isPrivate ? 'Сделать публичным' : 'Сделать приватным', callback_data: `ph_priv:${photoId}` },
      { text: isFavorite ? 'Убрать из избр.' : 'В избранное', callback_data: `ph_fav:${photoId}` },
    ],
    [
      { text: 'Изменить инфо', callback_data: `ph_ed:${photoId}` },
      { text: 'Удалить фото', callback_data: `ph_del_ask:${photoId}` },
    ],
  ];
}

function buildUploadedPhotoSummary(photo: ReturnType<typeof getPhotoById>): string {
  if (!photo) return 'Фото удалено.';
  const lines = [
    `Фото в «фыр»: ${photo.title}`,
    photo.description ? `Описание: ${truncateText(photo.description, 260)}` : '',
    `Альбом: ${photo.albumName || 'Без альбома'}`,
    photo.place ? `Место: ${photo.place}` : '',
    `Видимость: ${photo.isPrivate ? 'Приватное' : 'Публичное'}${photo.isFavorite ? ' | Избранное' : ''}`,
    `Дата: ${photo.takenAt ? formatShortDate(photo.takenAt) : formatShortDate(photo.createdAt)} | ${photo.width}x${photo.height}${photo.camera ? ` | ${photo.camera}` : ''}`,
  ].filter(Boolean);
  return lines.join('\n');
}

async function showPhotoEditorView(
  chatId: number,
  photoId: string,
  editMessage?: { message_id: number; isMedia?: boolean }
): Promise<void> {
  const photo = getPhotoById(photoId, true);
  if (!photo) {
    await sendOrEditText(chatId, 'Фото не найдено или уже удалено.', undefined, editMessage);
    return;
  }

  const lines = [
    'Редактирование фото в галерее',
    '',
    `Название: ${photo.title}`,
    `Описание: ${photo.description ? truncateText(photo.description, 280) : 'нет'}`,
    `Место: ${photo.place || 'не указано'}`,
    `Альбом: ${photo.albumName || 'Без альбома'}`,
    `Дата съёмки: ${photo.takenAt ? formatShortDate(photo.takenAt) : 'не указана'}`,
    `Видимость: ${photo.isPrivate ? 'Приватное' : 'Публичное'}${photo.isFavorite ? ' | Избранное' : ''}`,
  ];

  const kb: InlineButton[][] = [
    [
      { text: 'Название', callback_data: `phe:ti:${photo.id}` },
      { text: 'Описание', callback_data: `phe:ds:${photo.id}` },
    ],
    [
      { text: 'Дополнить описание', callback_data: `phe:da:${photo.id}` },
      { text: 'Место', callback_data: `phe:pl:${photo.id}` },
    ],
    [
      { text: 'Сменить альбом', callback_data: `phe:al:${photo.id}` },
      { text: 'Дата съёмки', callback_data: `phe:dt:${photo.id}` },
    ],
    [{ text: 'Назад к фото', callback_data: `ph_v:${photo.id}` }],
  ];

  const msgId = await sendOrEditText(chatId, lines.join('\n'), kb, editMessage);
  activePhotoEdit = { photoId: photo.id, cardMessageId: msgId ?? editMessage?.message_id };
}

async function downloadTelegramFile(fileId: string, fallbackExt: string): Promise<{ tmpPath: string; fileName: string }> {
  const info = await tgApi<{ file_path?: string; file_size?: number }>('getFile', { file_id: fileId });
  if (!info?.file_path) {
    throw new Error('Telegram не вернул путь к файлу');
  }
  if (info.file_size && info.file_size > MAX_TG_FILE_BYTES) {
    throw new Error('Файл больше 20 MB (лимит Telegram Bot API). Загрузите его через сайт.');
  }

  const fileUrl = `https://api.telegram.org/file/bot${config.telegramBotToken}/${info.file_path}`;
  const res = await fetch(fileUrl);
  if (!res.ok) {
    throw new Error(`Не удалось скачать файл из Telegram (HTTP ${res.status})`);
  }

  const arr = await res.arrayBuffer();
  if (arr.byteLength > MAX_TG_FILE_BYTES) {
    throw new Error('Файл больше 20 MB (лимит Telegram Bot API).');
  }

  const ext = path.extname(info.file_path) || fallbackExt;
  const tmpName = `tg-up-${crypto.randomUUID().slice(0, 12)}${ext}`;
  const tmpPath = path.join(config.tmpDir, tmpName);
  await fs.writeFile(tmpPath, Buffer.from(arr));
  return { tmpPath, fileName: path.basename(info.file_path) || tmpName };
}

function parseCaptionTitleAndDesc(caption?: string): { title?: string; description?: string } {
  const clean = (caption || '').trim();
  if (!clean) return {};
  const lines = clean.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length === 1) {
    return lines[0].length <= 80 ? { title: lines[0] } : { title: lines[0].slice(0, 77) + '...', description: lines[0] };
  }
  return {
    title: lines[0].slice(0, 80),
    description: lines.slice(1).join('\n'),
  };
}

function queueMediaGroupReport(
  groupId: string,
  chatId: number,
  photoId: string | null,
  albumName: string | null,
  isPrivate: boolean
): void {
  let bucket = mediaGroupBuckets.get(groupId);
  if (!bucket) {
    bucket = {
      chatId,
      savedIds: [],
      failed: 0,
      albumName,
      isPrivate,
      timer: setTimeout(() => undefined, 0),
    };
    mediaGroupBuckets.set(groupId, bucket);
  } else {
    clearTimeout(bucket.timer);
  }

  if (photoId) bucket.savedIds.push(photoId);
  else bucket.failed += 1;

  bucket.timer = setTimeout(() => {
    mediaGroupBuckets.delete(groupId);
    const lines = [
      `Загружено фото в «фыр»: ${bucket!.savedIds.length} шт.${bucket!.failed > 0 ? ` (ошибок: ${bucket!.failed})` : ''}`,
      `Альбом: ${bucket!.albumName || 'Без альбома'}`,
      `Видимость: ${bucket!.isPrivate ? 'Приватные' : 'Публичные'}`,
      'Все фото поставлены в очередь AI-индексации.',
    ];
    void tgApi('sendMessage', {
      chat_id: bucket!.chatId,
      text: lines.join('\n'),
      reply_markup: {
        inline_keyboard: [[{ text: 'Настройки загрузки', callback_data: 'menu:upload' }, { text: 'Меню', callback_data: 'menu:main' }]],
      },
    });
  }, 1300);
}

async function handleIncomingOwnerMedia(msg: TelegramMessage): Promise<void> {
  const chatId = msg.chat.id;
  let fileId: string | null = null;
  let originalName = 'telegram.jpg';
  let mimeType = 'image/jpeg';
  let fileSize = 0;

  if (msg.photo && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    fileId = largest.file_id;
    fileSize = largest.file_size || 0;
    originalName = `tg_${msg.message_id}.jpg`;
    mimeType = 'image/jpeg';
  } else if (msg.document) {
    const docMime = (msg.document.mime_type || '').toLowerCase();
    const docName = msg.document.file_name || `tg_${msg.message_id}.jpg`;
    const ext = path.extname(docName).toLowerCase();
    const looksLikeImage =
      ALLOWED_IMAGE_MIMES.has(docMime) || ['.jpg', '.jpeg', '.png', '.webp', '.avif'].includes(ext);
    if (!looksLikeImage) {
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Поддерживается загрузка только изображений (JPG, PNG, WEBP, AVIF).',
      });
      return;
    }
    fileId = msg.document.file_id;
    fileSize = msg.document.file_size || 0;
    originalName = docName;
    mimeType = ALLOWED_IMAGE_MIMES.has(docMime) ? docMime : 'image/jpeg';
  }

  if (!fileId) return;

  if (fileSize > MAX_TG_FILE_BYTES) {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: 'Файл больше 20 MB (лимит Telegram Bot API). Загрузите оригинал через сайт.',
    });
    return;
  }

  const targetAlbum = uploadPrefs.albumId
    ? listAlbums(true, true).find((a) => a.id === uploadPrefs.albumId) || null
    : null;
  if (uploadPrefs.albumId && !targetAlbum) {
    uploadPrefs.albumId = null;
  }

  try {
    const { tmpPath, fileName } = await downloadTelegramFile(fileId, path.extname(originalName) || '.jpg');
    const { title, description } = parseCaptionTitleAndDesc(msg.caption);
    const saved = await processAndSavePhoto(tmpPath, originalName || fileName, mimeType, {
      title,
      description,
      albumId: targetAlbum ? targetAlbum.id : null,
      isPrivate: uploadPrefs.isPrivate,
    });
    aiSearch.enqueuePhoto(saved.id);

    if (msg.media_group_id) {
      queueMediaGroupReport(msg.media_group_id, chatId, saved.id, targetAlbum?.name ?? null, uploadPrefs.isPrivate);
      return;
    }

    await tgApi('sendMessage', {
      chat_id: chatId,
      text: `${buildUploadedPhotoSummary(saved)}\nAI-индексация запущена в фоне.`,
      reply_markup: {
        inline_keyboard: buildUploadedPhotoKeyboard(saved.id, saved.isPrivate, saved.isFavorite),
      },
    });
  } catch (err) {
    if (msg.media_group_id) {
      queueMediaGroupReport(msg.media_group_id, chatId, null, targetAlbum?.name ?? null, uploadPrefs.isPrivate);
      return;
    }
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: `Не удалось загрузить фото: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

// ---- Event Post Parsing & Auto-Creation ----

function isForwardedMessage(msg: TelegramMessage): boolean {
  return Boolean(msg.forward_origin || msg.forward_from_chat || msg.forward_date);
}

function extractForwardedPermalink(msg: TelegramMessage): string | undefined {
  if (msg.forward_origin?.type === 'channel' && msg.forward_origin.chat?.username && msg.forward_origin.message_id) {
    return `https://t.me/${msg.forward_origin.chat.username}/${msg.forward_origin.message_id}`;
  }
  if (msg.forward_from_chat?.username && msg.forward_from_message_id) {
    return `https://t.me/${msg.forward_from_chat.username}/${msg.forward_from_message_id}`;
  }
  return undefined;
}

function extractImageAttachment(
  msg: TelegramMessage
): { fileId: string; fileSize: number; originalName: string; mimeType: string; ext: string } | null {
  if (msg.photo && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    return {
      fileId: largest.file_id,
      fileSize: largest.file_size || 0,
      originalName: `tg_${msg.message_id}.jpg`,
      mimeType: 'image/jpeg',
      ext: '.jpg',
    };
  }
  if (msg.document) {
    const docMime = (msg.document.mime_type || '').toLowerCase();
    const docName = msg.document.file_name || `tg_${msg.message_id}.jpg`;
    const ext = path.extname(docName).toLowerCase() || '.jpg';
    const looksLikeImage =
      ALLOWED_IMAGE_MIMES.has(docMime) || ['.jpg', '.jpeg', '.png', '.webp', '.avif'].includes(ext);
    if (looksLikeImage) {
      return {
        fileId: msg.document.file_id,
        fileSize: msg.document.file_size || 0,
        originalName: docName,
        mimeType: ALLOWED_IMAGE_MIMES.has(docMime) ? docMime : 'image/jpeg',
        ext,
      };
    }
  }
  return null;
}

function markEventMediaGroupHandled(groupId?: string): void {
  if (!groupId) return;
  const old = handledEventMediaGroups.get(groupId);
  if (old) clearTimeout(old);
  const timer = setTimeout(() => {
    handledEventMediaGroups.delete(groupId);
  }, 20_000);
  handledEventMediaGroups.set(groupId, timer);
}

async function attachTelegramCoverToEvent(eventId: string, fileId: string, fallbackExt = '.jpg'): Promise<boolean> {
  try {
    const { tmpPath } = await downloadTelegramFile(fileId, fallbackExt);
    const coverUrl = await saveEventCoverImage(eventId, tmpPath);
    updateEvent(eventId, { coverUrl });
    return true;
  } catch (err) {
    console.warn('[telegram] Failed to save event cover:', err instanceof Error ? err.message : err);
    return false;
  }
}

async function finalizeEventCreation(
  chatId: number,
  data: {
    title: string;
    startDate: string;
    endDate?: string | null;
    location?: string;
    statusNote?: string;
    url?: string;
    coverFileId?: string;
    coverExt?: string;
    parsedBy?: 'llm' | 'local';
    autoDetectedPhoto?: Omit<RecentAutoEventPhoto, 'eventId'>;
  }
): Promise<void> {
  const coords = data.location ? await geocodeLocationSoft(data.location) : null;
  const ev = createEvent({
    title: data.title,
    startDate: data.startDate,
    endDate: data.endDate || null,
    location: data.location || '',
    statusNote: data.statusNote || '',
    url: data.url || '',
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
  });

  if (data.coverFileId) {
    await attachTelegramCoverToEvent(ev.id, data.coverFileId, data.coverExt || '.jpg');
  }

  recentAutoEventPhoto = data.autoDetectedPhoto ? { ...data.autoDetectedPhoto, eventId: ev.id } : null;
  await showEventDetailView(
    chatId,
    ev.id,
    undefined,
    data.parsedBy === 'llm' ? 'Ивент распознан через AI и добавлен на сайт!' : 'Ивент добавлен на сайт!'
  );
}

async function createEventFromTelegramMessage(msg: TelegramMessage, explicitMode: boolean): Promise<boolean> {
  const chatId = msg.chat.id;
  const text = (msg.text || msg.caption || '').trim();
  const entities = msg.entities || msg.caption_entities;
  const fallbackUrl = extractForwardedPermalink(msg);
  const img = extractImageAttachment(msg);

  if (!text) {
    if (explicitMode) {
      awaitingInput = { kind: 'new_event' };
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'В сообщении нет текста с описанием ивента. Перешлите пост с текстом (можно с афишей) или напишите: ГГГГ-ММ-ДД | Название | Город',
        reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
      });
    }
    return false;
  }

  // Only invoke LLM when explicitly requested (/event), forwarded post, or multi-line/long text (skip short casual messages)
  const allowLlm = explicitMode || isForwardedMessage(msg) || text.length >= 45 || text.includes('\n');
  const parsed = await parseEventPostSmart(text, { entities, fallbackUrl, allowLlm });

  if (!explicitMode && !parsed.hasEventSignal) {
    return false;
  }

  markEventMediaGroupHandled(msg.media_group_id);

  if (!parsed.startDate) {
    if (!explicitMode) return false;
    const draft: PendingEventDraft = {
      title: parsed.title,
      location: parsed.location,
      statusNote: parsed.statusNote,
      url: parsed.url,
      coverFileId: img && img.fileSize <= MAX_TG_FILE_BYTES ? img.fileId : undefined,
      coverExt: img?.ext,
    };
    awaitingInput = { kind: 'new_event_date', draft };
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: [
        'Пост разобран, но дату в тексте не нашёл:',
        `Название: ${draft.title}`,
        draft.location ? `Место: ${draft.location}` : '',
        draft.url ? `Ссылка: ${draft.url}` : '',
        draft.coverFileId ? 'Обложка: афиша из поста' : '',
        '',
        'Пришлите дату (например 15.01.2027 или 10-12.07.2027):',
      ]
        .filter(Boolean)
        .join('\n'),
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Сегодня', callback_data: 'ev_draft_today' }],
          [{ text: 'Отмена', callback_data: 'input:cancel' }],
        ],
      },
    });
    return true;
  }

  await finalizeEventCreation(chatId, {
    title: parsed.title,
    startDate: parsed.startDate,
    endDate: parsed.endDate,
    location: parsed.location,
    statusNote: parsed.statusNote,
    url: parsed.url,
    coverFileId: img && img.fileSize <= MAX_TG_FILE_BYTES ? img.fileId : undefined,
    coverExt: img?.ext,
    parsedBy: parsed.parsedBy,
    autoDetectedPhoto:
      !explicitMode && img
        ? {
            fileId: img.fileId,
            fileSize: img.fileSize,
            originalName: img.originalName,
            mimeType: img.mimeType,
            caption: msg.caption,
          }
        : undefined,
  });
  return true;
}

async function handleEventEditTextInput(
  chatId: number,
  field: EventEditField,
  eventId: string,
  text: string
): Promise<void> {
  const existing = getEventById(eventId, true);
  if (!existing) {
    await tgApi('sendMessage', { chat_id: chatId, text: 'Ивент уже удалён.' });
    return;
  }

  if (field === 'ti') {
    updateEvent(eventId, { title: text.slice(0, 120) });
  } else if (field === 'dt') {
    const dates = extractDatesFromText(text);
    if (!dates.startDate) {
      awaitingInput = { kind: 'ev_edit', field, eventId };
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Не удалось распознать дату. Введите например 15.01.2027, 2027-01-15 или 10-12.07.2027:',
        reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
      });
      return;
    }
    updateEvent(eventId, { startDate: dates.startDate, endDate: dates.endDate });
  } else if (field === 'lc') {
    const loc = text === '-' ? '' : text.slice(0, 120);
    const coords = loc ? await geocodeLocationSoft(loc) : null;
    updateEvent(eventId, { location: loc, lat: coords?.lat ?? null, lng: coords?.lng ?? null });
  } else if (field === 'nt') {
    updateEvent(eventId, { statusNote: text === '-' ? '' : text.slice(0, 240) });
  } else if (field === 'ur') {
    updateEvent(eventId, { url: text === '-' ? '' : normalizeAuthorLink(text).slice(0, 300) });
  }

  await showEventDetailView(chatId, eventId, undefined, 'Ивент обновлён.');
}

// ---- Command & Interactive Input Handling ----

function buildHelpText(): string {
  return [
    'Команды бота «фыр»:',
    '/menu — главное меню управления сайтом',
    '/pending — приёмка «Фото со мной» (поштучный просмотр + редактирование автора, ссылки, описания, ивента, даты)',
    '/status — статистика сайта, AI-индекса и моделей',
    '/upload — выбор альбома и приватности для загрузки из Telegram',
    '/albums — список и управление альбомами',
    '/newalbum Название — быстро создать альбом',
    '/event — добавить ивент из поста (перешлите анонс с афишей или текстом)',
    '/events — управление ивентами «Где встретить»',
    '/addevent ГГГГ-ММ-ДД | Название | Город — быстро добавить ивент строкой или текстом поста',
    '/ai — управление AI-индексом и кластерами',
    '/find запрос — умный поиск фото по галерее',
    '/login — одноразовая ссылка для входа владельца',
    '/cancel — отменить текущий ввод',
    '',
    'Ивенты из постов: просто перешлите анонс ивента из канала (с афишей или без) — бот сам извлечёт название, дату, место, ссылку и обложку и добавит на сайт.',
    'Загрузка фото: отправьте своё фото или файл изображения (до 20 MB) в этот чат.',
  ].join('\n');
}

async function handleWithMeTextInput(
  chatId: number,
  field: WithMeEditField,
  ctx: WithMeEditContext,
  text: string
): Promise<void> {
  const patch: WithMeMetadataPatch = {};
  let label = '';

  if (field === 'ph') {
    const parsed = parsePhotographerInput(text);
    patch.photographer = parsed.photographer.slice(0, 120);
    if (parsed.inferredLink) {
      patch.photographerLink = parsed.inferredLink.slice(0, 240);
      label = `Автор обновлён: ${patch.photographer} (${patch.photographerLink})`;
    } else {
      label = `Автор обновлён: ${patch.photographer}`;
    }
  } else if (field === 'ln') {
    patch.photographerLink = normalizeAuthorLink(text).slice(0, 240);
    label = `Ссылка обновлена: ${patch.photographerLink}`;
  } else if (field === 'cp') {
    patch.caption = text.slice(0, 800);
    label = 'Описание обновлено';
  } else if (field === 'ca') {
    patch.appendCaption = text.slice(0, 500);
    label = 'Описание дополнено';
  } else if (field === 'dt') {
    const parsedDate = parseFlexibleDate(text);
    if (!parsedDate) {
      awaitingInput = { kind: 'wm_edit', field, ctx };
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Не удалось распознать дату. Введите в формате ГГГГ-ММ-ДД (например 2026-07-12) или ДД.ММ.ГГГГ (12.07.2026):',
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Сегодня', callback_data: 'wmdt:today' },
              { text: 'Очистить дату', callback_data: 'wmcl:dt' },
            ],
            [{ text: 'Отмена', callback_data: 'input:cancel' }],
          ],
        },
      });
      return;
    }
    patch.takenAt = parsedDate;
    label = `Дата съёмки обновлена: ${formatShortDate(parsedDate)}`;
  }

  const { count } = applyWithMePatch(ctx, patch);
  const scopeNote = count > 1 ? ` (применено к ${count} фото подборки)` : '';

  // Refresh the photo card in place if we know its message id
  await showWithMeEditorCard(chatId, ctx);

  await tgApi('sendMessage', {
    chat_id: chatId,
    text: `${label}${scopeNote}.`,
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: 'Ещё изменить',
            callback_data: `wm_ed:${ctx.photoId}:${ctx.scopeKey}:${ctx.idx}:${ctx.applyToBatch ? '1' : '0'}`,
          },
          { text: 'Принять фото', callback_data: `wm_ok1:${ctx.photoId}:${ctx.scopeKey}:${ctx.idx}` },
        ],
        [{ text: 'К карточке приёмки', callback_data: `wm_v:${ctx.scopeKey}:${ctx.idx}` }],
      ],
    },
  });
}

async function handlePhotoTextInput(
  chatId: number,
  field: PhotoEditField,
  ctx: PhotoEditContext,
  text: string
): Promise<void> {
  const existing = getPhotoById(ctx.photoId, true);
  if (!existing) {
    await tgApi('sendMessage', { chat_id: chatId, text: 'Фото уже удалено.' });
    return;
  }

  if (field === 'ti') {
    updatePhoto(ctx.photoId, { title: text.slice(0, 120) });
  } else if (field === 'ds') {
    updatePhoto(ctx.photoId, { description: text.slice(0, 1000) });
  } else if (field === 'da') {
    const cur = (existing.description || '').trim();
    const next = cur ? `${cur}\n${text.trim()}` : text.trim();
    updatePhoto(ctx.photoId, { description: next.slice(0, 1000) });
  } else if (field === 'pl') {
    updatePhoto(ctx.photoId, { place: text.slice(0, 140) });
  } else if (field === 'dt') {
    const parsedDate = parseFlexibleDate(text);
    if (!parsedDate) {
      awaitingInput = { kind: 'photo_edit', field, ctx };
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Не удалось распознать дату. Введите ГГГГ-ММ-ДД (2026-07-12) или ДД.ММ.ГГГГ (12.07.2026):',
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Сегодня', callback_data: `phdt:today:${ctx.photoId}` },
              { text: 'Очистить дату', callback_data: `phcl:dt:${ctx.photoId}` },
            ],
            [{ text: 'Отмена', callback_data: 'input:cancel' }],
          ],
        },
      });
      return;
    }
    updatePhoto(ctx.photoId, { takenAt: parsedDate });
  }

  await showPhotoEditorView(chatId, ctx.photoId);
}

async function handleOwnerTextMessage(chatId: number, text: string, rawMsg?: TelegramMessage): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return;

  const cmdMatch = trimmed.match(/^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (cmdMatch) {
    awaitingInput = null;
    const cmd = cmdMatch[1].toLowerCase();
    const arg = (cmdMatch[2] || '').trim();

    switch (cmd) {
      case 'start':
      case 'menu':
        await showMainMenu(chatId);
        return;
      case 'login':
        await sendMagicLoginLink(chatId);
        return;
      case 'status':
        await showStatusView(chatId);
        return;
      case 'backup': {
        try {
          const res = runSqliteBackup(10);
          const mb = (res.sizeBytes / 1e6).toFixed(2);
          await tgApi('sendMessage', {
            chat_id: chatId,
            text: `Бэкап SQLite создан:\n${res.filename}\nРазмер: ${mb} МБ\nХранится копий: ${res.keptCount}`,
          });
        } catch (err) {
          await tgApi('sendMessage', {
            chat_id: chatId,
            text: `Не удалось создать бэкап: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
        return;
      }
      case 'pending':
        await showPendingQueueView(chatId);
        return;
      case 'upload':
        await showUploadSettingsView(chatId);
        return;
      case 'albums':
        await showAlbumsView(chatId);
        return;
      case 'newalbum': {
        if (!arg) {
          awaitingInput = { kind: 'new_album' };
          await tgApi('sendMessage', {
            chat_id: chatId,
            text: 'Отправьте название нового альбома (или нажмите «Отмена»).',
            reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
          });
          return;
        }
        const created = createAlbum({ name: arg.slice(0, 80) });
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: `Создан альбом «${created.name}».`,
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Открыть альбом', callback_data: `alb_v:${created.id}` },
                { text: 'Загружать сюда из TG', callback_data: `alb_set_up:${created.id}` },
              ],
            ],
          },
        });
        return;
      }
      case 'events':
        await showEventsView(chatId);
        return;
      case 'event':
      case 'addevent': {
        if (!arg) {
          awaitingInput = { kind: 'new_event' };
          await tgApi('sendMessage', {
            chat_id: chatId,
            text: [
              'Перешлите пост ивента (можно с афишей/фото) или отправьте текст анонса — бот сам распознает название, дату, место, ссылку и обложку.',
              '',
              'Также работает ручной формат:',
              '2026-07-10 | Название | Город',
            ].join('\n'),
            reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
          });
          return;
        }
        const fakeMsg: TelegramMessage = {
          ...(rawMsg || { message_id: 0, chat: { id: chatId } }),
          text: arg,
        };
        await createEventFromTelegramMessage(fakeMsg, true);
        return;
      }
      case 'ai':
        await showAiView(chatId);
        return;
      case 'find': {
        if (!arg) {
          awaitingInput = { kind: 'find_query' };
          await tgApi('sendMessage', {
            chat_id: chatId,
            text: 'Напишите поисковый запрос (например: «лис зимой» или имя персонажа):',
            reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
          });
          return;
        }
        await runTelegramSearch(chatId, arg);
        return;
      }
      case 'cancel':
        await tgApi('sendMessage', { chat_id: chatId, text: 'Ввод отменён.' });
        return;
      case 'help':
      default:
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: buildHelpText(),
          reply_markup: { inline_keyboard: [[{ text: 'Открыть меню', callback_data: 'menu:main' }]] },
        });
        return;
    }
  }

  // Handle interactive text input if awaiting one
  if (awaitingInput) {
    const mode = awaitingInput;
    awaitingInput = null;
    if (mode.kind === 'new_album') {
      const created = createAlbum({ name: trimmed.slice(0, 80) });
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: `Создан альбом «${created.name}».`,
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Открыть альбом', callback_data: `alb_v:${created.id}` },
              { text: 'Загружать сюда из TG', callback_data: `alb_set_up:${created.id}` },
            ],
            [{ text: 'Меню', callback_data: 'menu:main' }],
          ],
        },
      });
      return;
    }
    if (mode.kind === 'new_event') {
      const msgObj: TelegramMessage = rawMsg || { message_id: 0, chat: { id: chatId }, text: trimmed };
      await createEventFromTelegramMessage(msgObj, true);
      return;
    }
    if (mode.kind === 'new_event_date') {
      const dates = extractDatesFromText(trimmed);
      if (!dates.startDate) {
        awaitingInput = mode;
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: 'Не удалось распознать дату. Введите например 15.01.2027, 2027-01-15 или 10-12.07.2027:',
          reply_markup: {
            inline_keyboard: [
              [{ text: 'Сегодня', callback_data: 'ev_draft_today' }],
              [{ text: 'Отмена', callback_data: 'input:cancel' }],
            ],
          },
        });
        return;
      }
      await finalizeEventCreation(chatId, {
        ...mode.draft,
        startDate: dates.startDate,
        endDate: dates.endDate,
      });
      return;
    }
    if (mode.kind === 'ev_edit') {
      if (mode.field === 'cv') {
        awaitingInput = mode;
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: 'Отправьте фотографию для обложки ивента (или нажмите «Отмена»).',
          reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
        });
        return;
      }
      await handleEventEditTextInput(chatId, mode.field, mode.eventId, trimmed);
      return;
    }
    if (mode.kind === 'llm_key') {
      // Immediately delete user's message with the API key so it doesn't linger in chat history
      if (rawMsg?.message_id) {
        await tgApi('deleteMessage', { chat_id: chatId, message_id: rawMsg.message_id });
      }
      const cleanKey = trimmed.replace(/\s+/g, '');
      if (cleanKey.length < 10) {
        awaitingInput = mode;
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: 'Ключ слишком короткий. Отправьте корректный API-ключ (или нажмите «Отмена»):',
          reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
        });
        return;
      }
      let provider = mode.provider;
      if (cleanKey.startsWith('sk-or-')) provider = 'openrouter';
      else if (cleanKey.startsWith('AIza')) provider = 'gemini';
      selectedEventLlmProvider = provider;
      const existing = getStoredEventLlmSettings();
      saveStoredEventLlmSettings({
        provider,
        apiKey: cleanKey,
        baseUrl: provider === 'custom' ? existing?.baseUrl || '' : '',
        model: existing && existing.provider === provider && existing.model ? existing.model : LLM_PROVIDER_DEFAULT_MODELS[provider],
      });
      await showEventLlmSettingsView(
        chatId,
        undefined,
        'API-ключ зашифрован (AES-256) и сохранён. Сообщение с ключом удалено из чата.'
      );
      return;
    }
    if (mode.kind === 'llm_model') {
      const existing = getStoredEventLlmSettings();
      if (!existing) {
        await showEventLlmSettingsView(chatId, undefined, 'Сначала введите API-ключ.');
        return;
      }
      const nextModel = trimmed === '-' ? LLM_PROVIDER_DEFAULT_MODELS[existing.provider] : trimmed.slice(0, 120);
      saveStoredEventLlmSettings({ ...existing, model: nextModel });
      await showEventLlmSettingsView(chatId, undefined, `Модель обновлена: ${nextModel}`);
      return;
    }
    if (mode.kind === 'llm_url') {
      const existing = getStoredEventLlmSettings();
      if (!existing) {
        await showEventLlmSettingsView(chatId, undefined, 'Сначала введите API-ключ.');
        return;
      }
      if (trimmed !== '-' && !/^https?:\/\//i.test(trimmed)) {
        awaitingInput = mode;
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: 'Base URL должен начинаться с https:// (например https://api.proxyapi.ru/openai/v1) или отправьте «-» для сброса:',
          reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
        });
        return;
      }
      const nextUrl = trimmed === '-' ? '' : trimmed.replace(/\/+$/, '');
      saveStoredEventLlmSettings({
        ...existing,
        provider: nextUrl ? 'custom' : existing.provider,
        baseUrl: nextUrl,
      });
      await showEventLlmSettingsView(chatId, undefined, nextUrl ? `Base URL обновлён: ${nextUrl}` : 'Base URL сброшен на стандартный.');
      return;
    }
    if (mode.kind === 'find_query') {
      await runTelegramSearch(chatId, trimmed);
      return;
    }
    if (mode.kind === 'wm_edit') {
      await handleWithMeTextInput(chatId, mode.field, mode.ctx, trimmed);
      return;
    }
    if (mode.kind === 'photo_edit') {
      await handlePhotoTextInput(chatId, mode.field, mode.ctx, trimmed);
      return;
    }
  }

  // Auto-detect forwarded or pasted event announcement posts without requiring /event first
  if (rawMsg) {
    const autoCreated = await createEventFromTelegramMessage(rawMsg, false);
    if (autoCreated) return;
  }

  await tgApi('sendMessage', {
    chat_id: chatId,
    text: 'Используйте /menu для управления сайтом, /event чтобы добавить ивент из поста (или просто перешлите пост с датой), /find <запрос> для поиска или отправьте фото для загрузки.',
    reply_markup: { inline_keyboard: [[{ text: 'Главное меню', callback_data: 'menu:main' }]] },
  });
}

// ---- Callback Query Dispatcher ----

async function answerCb(cbId: string, text?: string, showAlert = false): Promise<void> {
  await tgApi('answerCallbackQuery', {
    callback_query_id: cbId,
    ...(text ? { text: text.slice(0, 190) } : {}),
    ...(showAlert ? { show_alert: true } : {}),
  });
}

async function handleCallbackQuery(cq: NonNullable<TelegramUpdate['callback_query']>): Promise<void> {
  if (!isOwnerTgId(cq.from.id)) {
    await answerCb(cq.id, 'Нет доступа', true);
    return;
  }

  const chatId = cq.message?.chat.id ?? Number(config.telegramOwnerId);
  if (!isOwnerChat(chatId)) {
    await answerCb(cq.id, 'Нет доступа', true);
    return;
  }

  const isMedia = Boolean(cq.message?.photo?.length || cq.message?.caption !== undefined);
  const editCtx = cq.message ? { message_id: cq.message.message_id, isMedia } : undefined;

  const data = cq.data || '';
  if (data === 'noop') {
    await answerCb(cq.id);
    return;
  }

  const parts = data.split(':');
  const action = parts[0];

  // 1. Existing push login approval
  if ((action === 'approve' || action === 'deny') && parts[1]) {
    const ok = setAuthRequestStatus(parts[1], action === 'approve' ? 'approved' : 'denied');
    const statusText = !ok
      ? 'Запрос устарел или уже обработан'
      : action === 'approve'
        ? 'Вход подтверждён'
        : 'Вход отклонён';
    await answerCb(cq.id, statusText);
    if (cq.message) {
      await tgApi('editMessageText', {
        chat_id: chatId,
        message_id: cq.message.message_id,
        text: `Запрос на вход в «фыр» — ${statusText.toLowerCase()}.`,
      });
    }
    return;
  }

  // 1b. Subject name/link suggestion approval / rejection
  if ((action === 'sn_ok' || action === 'sn_no') && parts[1]) {
    const sid = parts[1];
    let resultText = 'Заявка уже обработана или не найдена';
    if (action === 'sn_ok') {
      const approved = approveSubjectSuggestion(sid);
      if (approved) {
        const applied = [
          approved.cluster.name || 'без имени',
          approved.cluster.link || '',
        ]
          .filter(Boolean)
          .join(' · ');
        resultText = `Принято: ${applied}`;
      }
    } else {
      const rejected = rejectSubjectSuggestion(sid);
      if (rejected) resultText = 'Отклонено';
    }
    await answerCb(cq.id, resultText);
    if (cq.message) {
      if (isMedia) {
        await tgApi('editMessageCaption', {
          chat_id: chatId,
          message_id: cq.message.message_id,
          caption: `${cq.message.caption || 'Предложение имени'}\n\nСтатус: ${resultText}`,
          reply_markup: { inline_keyboard: [] },
        });
      } else {
        await tgApi('editMessageText', {
          chat_id: chatId,
          message_id: cq.message.message_id,
          text: `${cq.message.text || 'Предложение имени'}\n\nСтатус: ${resultText}`,
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [] },
        });
      }
    }
    return;
  }

  // 1c. Subject recognition/merge error report resolution
  if ((action === 'sr_ok' || action === 'sr_no') && parts[1]) {
    const rid = parts[1];
    const ok = resolveSubjectReport(rid, action === 'sr_ok' ? 'resolved' : 'dismissed');
    const resultText = ok
      ? action === 'sr_ok'
        ? 'Отмечено как решённое'
        : 'Репорт отклонён'
      : 'Репорт уже обработан или не найден';
    await answerCb(cq.id, resultText);
    if (cq.message) {
      if (isMedia) {
        await tgApi('editMessageCaption', {
          chat_id: chatId,
          message_id: cq.message.message_id,
          caption: `${cq.message.caption || 'Репорт об ошибке'}\n\nСтатус: ${resultText}`,
          reply_markup: { inline_keyboard: [] },
        });
      } else {
        await tgApi('editMessageText', {
          chat_id: chatId,
          message_id: cq.message.message_id,
          text: `${cq.message.text || 'Репорт об ошибке'}\n\nСтатус: ${resultText}`,
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [] },
        });
      }
    }
    return;
  }

  // 2. Main menu navigation
  if (action === 'menu') {
    const sub = parts[1] || 'main';
    awaitingInput = null;
    await answerCb(cq.id);
    if (sub === 'main') await showMainMenu(chatId, editCtx);
    else if (sub === 'status') await showStatusView(chatId, editCtx);
    else if (sub === 'pending') await showPendingQueueView(chatId, editCtx);
    else if (sub === 'upload') await showUploadSettingsView(chatId, editCtx);
    else if (sub === 'albums') await showAlbumsView(chatId, editCtx);
    else if (sub === 'events') await showEventsView(chatId, editCtx);
    else if (sub === 'ai') await showAiView(chatId, editCtx);
    else if (sub === 'login') await sendMagicLoginLink(chatId);
    else if (sub === 'find') {
      awaitingInput = { kind: 'find_query' };
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Напишите поисковый запрос (например: «лис зимой» или имя персонажа):',
        reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
      });
    }
    return;
  }

  if (action === 'input' && parts[1] === 'cancel') {
    const prev = awaitingInput;
    awaitingInput = null;
    await answerCb(cq.id, 'Отменено');
    if (prev?.kind === 'wm_edit') {
      await showWithMeEditorCard(chatId, prev.ctx);
      return;
    }
    if (prev?.kind === 'photo_edit') {
      await showPhotoEditorView(chatId, prev.ctx.photoId, editCtx);
      return;
    }
    await showMainMenu(chatId, editCtx);
    return;
  }

  // 3. Per-photo intake carousel, rich metadata editor & actions
  if (action === 'wm_v') {
    const scopeKey = parts[1] || 'all';
    const idx = Number.parseInt(parts[2] || '0', 10) || 0;
    awaitingInput = null;
    await answerCb(cq.id);
    await showWithMeReviewCard(chatId, scopeKey, idx, editCtx);
    return;
  }

  if (action === 'wm_ed' && parts[1]) {
    const photoId = parts[1];
    const scopeKey = parts[2] || 'all';
    const idx = Number.parseInt(parts[3] || '0', 10) || 0;
    const applyToBatch = parts[4] === '1';
    awaitingInput = null;
    await answerCb(cq.id);
    await showWithMeEditorCard(
      chatId,
      {
        photoId,
        scopeKey,
        idx,
        applyToBatch,
        cardMessageId: editCtx?.isMedia ? editCtx.message_id : activeWithMeEdit?.cardMessageId,
        cardIsMedia: editCtx?.isMedia ? true : activeWithMeEdit?.cardIsMedia,
      },
      editCtx
    );
    return;
  }

  // Field editors inside With-Me intake: wme:<field>:<photoId>:<scopeKey>:<idx>:<batchFlag>
  if (action === 'wme' && parts[1] && parts[2]) {
    const field = parts[1];
    const photoId = parts[2];
    const scopeKey = parts[3] || 'all';
    const idx = Number.parseInt(parts[4] || '0', 10) || 0;
    const applyToBatch = parts[5] === '1';

    const row = getWithMeRowForAccess(photoId, true);
    if (!row) {
      await answerCb(cq.id, 'Фото уже обработано или удалено');
      await showPendingQueueView(chatId, editCtx);
      return;
    }

    const batchPendingCount = row.batch_id ? listPendingWithMeRows(row.batch_id).length : 1;
    const ctx: WithMeEditContext = {
      photoId,
      scopeKey,
      idx,
      applyToBatch: applyToBatch && batchPendingCount > 1,
      cardMessageId: editCtx?.isMedia ? editCtx.message_id : activeWithMeEdit?.cardMessageId,
      cardIsMedia: editCtx?.isMedia ? true : activeWithMeEdit?.cardIsMedia,
    };
    activeWithMeEdit = ctx;

    const scopeSuffix = ctx.applyToBatch ? ` (для всей подборки: ${batchPendingCount} фото)` : '';

    if (field === 'ev') {
      await answerCb(cq.id);
      const events = listEvents();
      const kb: InlineButton[][] = [[{ text: 'Без ивента', callback_data: 'wmev:none' }]];
      for (const ev of events.slice(0, 10)) {
        const mark = row.event_id === ev.id ? '[x] ' : '';
        kb.push([
          {
            text: `${mark}${ev.startDate} ${truncateText(ev.title, 26)}`,
            callback_data: `wmev:${ev.id}`,
          },
        ]);
      }
      kb.push([
        {
          text: 'Назад к редактору',
          callback_data: `wm_ed:${photoId}:${scopeKey}:${idx}:${ctx.applyToBatch ? '1' : '0'}`,
        },
      ]);
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: `Выберите ивент${scopeSuffix}:\nТекущий: ${row.event_title || 'не указан'}`,
        reply_markup: { inline_keyboard: kb },
      });
      return;
    }

    if (field === 'ph') {
      const recent = listRecentWithMePhotographers(4);
      ctx.recentAuthors = recent;
      activeWithMeEdit = ctx;
      awaitingInput = { kind: 'wm_edit', field: 'ph', ctx };
      await answerCb(cq.id);

      const kb: InlineButton[][] = [];
      for (let i = 0; i < recent.length; i += 2) {
        const pair: InlineButton[] = [];
        for (let j = i; j < Math.min(i + 2, recent.length); j++) {
          pair.push({ text: truncateText(recent[j].photographer, 24), callback_data: `wmp:${j}` });
        }
        kb.push(pair);
      }
      kb.push([
        { text: 'Очистить автора', callback_data: 'wmcl:ph' },
        { text: 'Отмена', callback_data: 'input:cancel' },
      ]);

      await tgApi('sendMessage', {
        chat_id: chatId,
        text: [
          `Изменить автора / человека${scopeSuffix}`,
          `Текущее значение: ${row.photographer || 'не указано'}`,
          '',
          'Напишите имя или ник. Можно сразу с контактом, например: «Иван @ivan_photo» — ссылка заполнится автоматически.',
        ].join('\n'),
        reply_markup: { inline_keyboard: kb },
      });
      return;
    }

    if (field === 'ln') {
      awaitingInput = { kind: 'wm_edit', field: 'ln', ctx };
      await answerCb(cq.id);
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: [
          `Ссылка автора${scopeSuffix}`,
          `Текущая: ${row.photographer_link || 'не указана'}`,
          '',
          'Отправьте @username или ссылку (например @photo_nick или https://t.me/photo_nick):',
        ].join('\n'),
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Очистить ссылку', callback_data: 'wmcl:ln' },
              { text: 'Отмена', callback_data: 'input:cancel' },
            ],
          ],
        },
      });
      return;
    }

    if (field === 'cp' || field === 'ca') {
      awaitingInput = { kind: 'wm_edit', field, ctx };
      await answerCb(cq.id);
      const isAppend = field === 'ca';
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: [
          isAppend ? `Дополнить описание${scopeSuffix}` : `Заменить описание${scopeSuffix}`,
          `Текущее описание: ${row.caption ? truncateText(row.caption, 400) : 'нет'}`,
          '',
          isAppend
            ? 'Отправьте текст, который нужно дописать с новой строки (например, кто на фото, название сьюта или заметку):'
            : 'Отправьте новое описание для фото:',
        ].join('\n'),
        reply_markup: {
          inline_keyboard: [
            isAppend
              ? [{ text: 'Отмена', callback_data: 'input:cancel' }]
              : [
                  { text: 'Очистить описание', callback_data: 'wmcl:cp' },
                  { text: 'Отмена', callback_data: 'input:cancel' },
                ],
          ],
        },
      });
      return;
    }

    if (field === 'dt') {
      awaitingInput = { kind: 'wm_edit', field: 'dt', ctx };
      await answerCb(cq.id);
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: [
          `Дата съёмки${scopeSuffix}`,
          `Текущая: ${row.taken_at ? formatShortDate(row.taken_at) : 'не указана'}`,
          '',
          'Отправьте дату в формате ГГГГ-ММ-ДД (2026-07-12) или ДД.ММ.ГГГГ (12.07.2026):',
        ].join('\n'),
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Сегодня', callback_data: 'wmdt:today' },
              { text: 'Очистить дату', callback_data: 'wmcl:dt' },
            ],
            [{ text: 'Отмена', callback_data: 'input:cancel' }],
          ],
        },
      });
      return;
    }
  }

  // Quick-pick recent photographer
  if (action === 'wmp' && parts[1] !== undefined) {
    const ctx = activeWithMeEdit;
    const pickIdx = Number.parseInt(parts[1], 10);
    const chosen = ctx?.recentAuthors?.[pickIdx];
    if (!ctx || !chosen) {
      await answerCb(cq.id, 'Сессия редактирования устарела');
      return;
    }
    awaitingInput = null;
    const { count } = applyWithMePatch(ctx, {
      photographer: chosen.photographer,
      ...(chosen.photographerLink ? { photographerLink: chosen.photographerLink } : {}),
    });
    await answerCb(cq.id, `Автор: ${chosen.photographer}${count > 1 ? ` (${count} фото)` : ''}`);
    await showWithMeEditorCard(chatId, ctx);
    if (editCtx && !editCtx.isMedia) {
      await sendOrEditText(
        chatId,
        `Выбран автор: ${chosen.photographer}${chosen.photographerLink ? ` (${chosen.photographerLink})` : ''}${count > 1 ? ` — применено к ${count} фото` : ''}.`,
        [[{ text: 'К карточке приёмки', callback_data: `wm_v:${ctx.scopeKey}:${ctx.idx}` }]],
        editCtx
      );
    }
    return;
  }

  // Pick event for With-Me photo/batch
  if (action === 'wmev' && parts[1]) {
    const ctx = activeWithMeEdit;
    if (!ctx) {
      await answerCb(cq.id, 'Сессия редактирования устарела');
      return;
    }
    awaitingInput = null;
    const evId = parts[1] === 'none' ? null : parts[1];
    const evObj = evId ? getEventById(evId) : null;
    const { count } = applyWithMePatch(ctx, { eventId: evObj ? evObj.id : null });
    const evLabel = evObj ? evObj.title : 'без ивента';
    await answerCb(cq.id, `Ивент: ${evLabel}${count > 1 ? ` (${count} фото)` : ''}`);
    await showWithMeEditorCard(chatId, ctx);
    if (editCtx && !editCtx.isMedia) {
      await sendOrEditText(
        chatId,
        `Ивент обновлён: ${evLabel}${count > 1 ? ` (применено к ${count} фото)` : ''}.`,
        [[{ text: 'К карточке приёмки', callback_data: `wm_v:${ctx.scopeKey}:${ctx.idx}` }]],
        editCtx
      );
    }
    return;
  }

  // Clear a field on With-Me photo/batch
  if (action === 'wmcl' && parts[1]) {
    const ctx = activeWithMeEdit;
    if (!ctx) {
      await answerCb(cq.id, 'Сессия редактирования устарела');
      return;
    }
    awaitingInput = null;
    const f = parts[1];
    const patch: WithMeMetadataPatch = {};
    let msg = 'Поле очищено';
    if (f === 'ph') {
      patch.photographer = '';
      msg = 'Автор очищен';
    } else if (f === 'ln') {
      patch.photographerLink = '';
      msg = 'Ссылка очищена';
    } else if (f === 'cp') {
      patch.caption = '';
      msg = 'Описание очищено';
    } else if (f === 'dt') {
      patch.takenAt = null;
      msg = 'Дата съёмки очищена';
    }
    const { count } = applyWithMePatch(ctx, patch);
    await answerCb(cq.id, `${msg}${count > 1 ? ` (${count} фото)` : ''}`);
    await showWithMeEditorCard(chatId, ctx);
    if (editCtx && !editCtx.isMedia) {
      await sendOrEditText(
        chatId,
        `${msg}${count > 1 ? ` (применено к ${count} фото)` : ''}.`,
        [[{ text: 'К карточке приёмки', callback_data: `wm_v:${ctx.scopeKey}:${ctx.idx}` }]],
        editCtx
      );
    }
    return;
  }

  // Quick set today's date on With-Me photo/batch
  if (action === 'wmdt' && parts[1] === 'today') {
    const ctx = activeWithMeEdit;
    if (!ctx) {
      await answerCb(cq.id, 'Сессия редактирования устарела');
      return;
    }
    awaitingInput = null;
    const ymd = todayYmd();
    const iso = `${ymd}T12:00:00.000Z`;
    const { count } = applyWithMePatch(ctx, { takenAt: iso });
    await answerCb(cq.id, `Дата: ${ymd}${count > 1 ? ` (${count} фото)` : ''}`);
    await showWithMeEditorCard(chatId, ctx);
    if (editCtx && !editCtx.isMedia) {
      await sendOrEditText(
        chatId,
        `Дата съёмки установлена: ${ymd}${count > 1 ? ` (применено к ${count} фото)` : ''}.`,
        [[{ text: 'К карточке приёмки', callback_data: `wm_v:${ctx.scopeKey}:${ctx.idx}` }]],
        editCtx
      );
    }
    return;
  }

  if ((action === 'wm_ok1' || action === 'wm_no1' || action === 'wm_og1') && parts[1]) {
    const photoId = parts[1];
    const scopeKey = parts[2] || 'all';
    const curIdx = Number.parseInt(parts[3] || '0', 10) || 0;
    awaitingInput = null;

    if (action === 'wm_ok1') {
      const approved = approveWithMePhoto(photoId);
      await answerCb(cq.id, approved ? 'Фото принято в «Фото со мной»' : 'Уже обработано ранее');
    } else if (action === 'wm_og1') {
      const row = getWithMeRowForAccess(photoId, true);
      if (!row) {
        await answerCb(cq.id, 'Фото уже обработано или удалено');
      } else {
        approveWithMePhoto(photoId);
        try {
          const copied = await copyWithMePhotoToMainGallery(row);
          const albInfo = copied.albumName ? ` (альбом «${copied.albumName}»)` : '';
          await answerCb(cq.id, `Принято + добавлено в галерею${albInfo}`);
        } catch (err) {
          await answerCb(
            cq.id,
            `Принято в «Фото со мной», ошибка копии: ${err instanceof Error ? err.message : 'сбой'}`,
            true
          );
        }
      }
    } else {
      const removed = deleteWithMePhotoRow(photoId);
      if (removed) {
        await removeWithMePhotoFiles(removed.id, removed.filename);
        await answerCb(cq.id, 'Фото отклонено и удалено');
      } else {
        await answerCb(cq.id, 'Уже обработано ранее');
      }
    }

    await showWithMeReviewCard(chatId, scopeKey, curIdx, editCtx);
    return;
  }

  // Batch approve/reject (both new scoped callbacks AND legacy wm_approve/wm_reject)
  if (action === 'wm_all_ok_ask') {
    const scopeKey = parts[1] || 'all';
    const { rows } = getPendingForScope(scopeKey);
    await answerCb(cq.id);
    if (rows.length === 0) {
      await showPendingQueueView(chatId, editCtx);
      return;
    }
    await sendOrEditText(
      chatId,
      `Подтвердите массовое принятие: опубликовать все ${rows.length} фото в «Фото со мной»?`,
      [
        [
          { text: `Да, принять (${rows.length})`, callback_data: `wm_all_ok:${scopeKey}` },
          { text: 'Отмена', callback_data: 'menu:pending' },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'wm_all_no_ask') {
    const scopeKey = parts[1] || 'all';
    const { rows } = getPendingForScope(scopeKey);
    await answerCb(cq.id);
    if (rows.length === 0) {
      await showPendingQueueView(chatId, editCtx);
      return;
    }
    await sendOrEditText(
      chatId,
      `Подтвердите удаление: отклонить и безвозвратно удалить ${rows.length} фото из очереди приёмки?`,
      [
        [
          { text: `Да, удалить (${rows.length})`, callback_data: `wm_all_no:${scopeKey}` },
          { text: 'Отмена', callback_data: `wm_v:${scopeKey}:0` },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'wm_all_ok' || action === 'wm_approve') {
    const scopeKey = parts[1] || 'all';
    let count = 0;
    if (scopeKey === 'all') {
      count = approveAllPendingWithMe();
    } else {
      const batchId = action === 'wm_approve' ? scopeKey : resolveBatchKey(scopeKey) || scopeKey;
      count = approveWithMeBatch(batchId);
    }
    const summary =
      count > 0
        ? `Принято (${count} фото) — опубликовано в «Фото со мной».`
        : 'Эта подборка уже была обработана ранее.';
    await answerCb(cq.id, summary);
    await sendOrEditText(
      chatId,
      summary,
      [
        [
          { text: 'Очередь приёмки', callback_data: 'menu:pending' },
          { text: 'Меню', callback_data: 'menu:main' },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'wm_all_no' || action === 'wm_reject') {
    const scopeKey = parts[1] || 'all';
    let removed: WithMeRow[] = [];
    if (scopeKey === 'all') {
      removed = rejectAllPendingWithMeRows();
    } else {
      const batchId = action === 'wm_reject' ? scopeKey : resolveBatchKey(scopeKey) || scopeKey;
      removed = rejectWithMeBatchRows(batchId);
    }
    await Promise.all(removed.map((r) => removeWithMePhotoFiles(r.id, r.filename)));
    const summary =
      removed.length > 0
        ? `Отклонено и удалено (${removed.length} фото).`
        : 'Эта подборка уже была обработана ранее.';
    await answerCb(cq.id, summary);
    await sendOrEditText(
      chatId,
      summary,
      [
        [
          { text: 'Очередь приёмки', callback_data: 'menu:pending' },
          { text: 'Меню', callback_data: 'menu:main' },
        ],
      ],
      editCtx
    );
    return;
  }

  // 4. Upload settings callbacks
  if (action === 'up_priv_toggle') {
    uploadPrefs.isPrivate = !uploadPrefs.isPrivate;
    await answerCb(cq.id, uploadPrefs.isPrivate ? 'Новые фото будут приватными' : 'Новые фото будут публичными');
    await showUploadSettingsView(chatId, editCtx);
    return;
  }

  if (action === 'up_alb' && parts[1]) {
    uploadPrefs.albumId = parts[1] === 'none' ? null : parts[1];
    await answerCb(cq.id, 'Альбом для загрузки обновлён');
    await showUploadSettingsView(chatId, editCtx);
    return;
  }

  // 5. Quick actions & Metadata editor on main-gallery photo uploaded via TG
  if (action === 'ph_v' && parts[1]) {
    const photo = getPhotoById(parts[1], true);
    await answerCb(cq.id);
    if (!photo) {
      await sendOrEditText(chatId, 'Фото не найдено или удалено.', undefined, editCtx);
      return;
    }
    await sendOrEditText(
      chatId,
      buildUploadedPhotoSummary(photo),
      buildUploadedPhotoKeyboard(photo.id, photo.isPrivate, photo.isFavorite),
      editCtx
    );
    return;
  }

  if (action === 'ph_ed' && parts[1]) {
    awaitingInput = null;
    await answerCb(cq.id);
    await showPhotoEditorView(chatId, parts[1], editCtx);
    return;
  }

  if (action === 'phe' && parts[1] && parts[2]) {
    const field = parts[1];
    const photoId = parts[2];
    const photo = getPhotoById(photoId, true);
    if (!photo) {
      await answerCb(cq.id, 'Фото не найдено', true);
      return;
    }

    const pCtx: PhotoEditContext = { photoId, cardMessageId: editCtx?.message_id ?? activePhotoEdit?.cardMessageId };
    activePhotoEdit = pCtx;

    if (field === 'al') {
      await answerCb(cq.id);
      const albums = listAlbums(true, true);
      const kb: InlineButton[][] = [
        [{ text: photo.albumId === null ? '[x] Без альбома' : 'Без альбома', callback_data: `phal:${photoId}:none` }],
      ];
      for (let i = 0; i < Math.min(albums.length, 10); i += 2) {
        const pair: InlineButton[] = [];
        for (const alb of albums.slice(i, i + 2)) {
          const mark = photo.albumId === alb.id ? '[x] ' : '';
          pair.push({ text: `${mark}${truncateText(alb.name, 20)}`, callback_data: `phal:${photoId}:${alb.id}` });
        }
        kb.push(pair);
      }
      kb.push([{ text: 'Назад', callback_data: `ph_ed:${photoId}` }]);
      await sendOrEditText(chatId, `Выберите альбом для «${photo.title}»:`, kb, editCtx);
      return;
    }

    if (field === 'ti' || field === 'ds' || field === 'da' || field === 'pl' || field === 'dt') {
      awaitingInput = { kind: 'photo_edit', field, ctx: pCtx };
      await answerCb(cq.id);
      if (field === 'ti') {
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: `Текущее название: ${photo.title}\nВведите новое название:`,
          reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
        });
      } else if (field === 'ds' || field === 'da') {
        const isAppend = field === 'da';
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: [
            isAppend ? 'Дополнить описание фото' : 'Заменить описание фото',
            `Текущее: ${photo.description ? truncateText(photo.description, 350) : 'нет'}`,
            isAppend ? 'Отправьте текст для добавления:' : 'Отправьте новое описание:',
          ].join('\n'),
          reply_markup: {
            inline_keyboard: [
              isAppend
                ? [{ text: 'Отмена', callback_data: 'input:cancel' }]
                : [
                    { text: 'Очистить описание', callback_data: `phcl:ds:${photoId}` },
                    { text: 'Отмена', callback_data: 'input:cancel' },
                  ],
            ],
          },
        });
      } else if (field === 'pl') {
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: `Текущее место: ${photo.place || 'не указано'}\nВведите место/город/локацию:`,
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Очистить место', callback_data: `phcl:pl:${photoId}` },
                { text: 'Отмена', callback_data: 'input:cancel' },
              ],
            ],
          },
        });
      } else if (field === 'dt') {
        await tgApi('sendMessage', {
          chat_id: chatId,
          text: `Текущая дата съёмки: ${photo.takenAt ? formatShortDate(photo.takenAt) : 'не указана'}\nВведите дату (ГГГГ-ММ-ДД или ДД.ММ.ГГГГ):`,
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Сегодня', callback_data: `phdt:today:${photoId}` },
                { text: 'Очистить дату', callback_data: `phcl:dt:${photoId}` },
              ],
              [{ text: 'Отмена', callback_data: 'input:cancel' }],
            ],
          },
        });
      }
      return;
    }
  }

  if (action === 'phal' && parts[1] && parts[2]) {
    const photoId = parts[1];
    const targetAlb = parts[2] === 'none' ? null : parts[2];
    const updated = updatePhoto(photoId, { albumId: targetAlb });
    await answerCb(cq.id, updated ? 'Альбом обновлён' : 'Фото не найдено', !updated);
    await showPhotoEditorView(chatId, photoId, editCtx);
    return;
  }

  if (action === 'phcl' && parts[1] && parts[2]) {
    const field = parts[1];
    const photoId = parts[2];
    awaitingInput = null;
    if (field === 'ds') updatePhoto(photoId, { description: '' });
    else if (field === 'pl') updatePhoto(photoId, { place: '' });
    else if (field === 'dt') updatePhoto(photoId, { takenAt: null });
    await answerCb(cq.id, 'Поле очищено');
    await showPhotoEditorView(chatId, photoId, editCtx);
    return;
  }

  if (action === 'phdt' && parts[1] === 'today' && parts[2]) {
    const photoId = parts[2];
    awaitingInput = null;
    const ymd = todayYmd();
    updatePhoto(photoId, { takenAt: `${ymd}T12:00:00.000Z` });
    await answerCb(cq.id, `Дата: ${ymd}`);
    await showPhotoEditorView(chatId, photoId, editCtx);
    return;
  }

  if ((action === 'ph_priv' || action === 'ph_fav') && parts[1]) {
    const photoId = parts[1];
    const current = getPhotoById(photoId, true);
    if (!current) {
      await answerCb(cq.id, 'Фото не найдено', true);
      return;
    }
    const updated =
      action === 'ph_priv'
        ? updatePhoto(photoId, { isPrivate: !current.isPrivate })
        : updatePhoto(photoId, { isFavorite: !current.isFavorite });
    if (!updated) {
      await answerCb(cq.id, 'Не удалось обновить фото', true);
      return;
    }
    await answerCb(
      cq.id,
      action === 'ph_priv'
        ? updated.isPrivate
          ? 'Фото сделано приватным'
          : 'Фото сделано публичным'
        : updated.isFavorite
          ? 'Добавлено в избранное'
          : 'Убрано из избранного'
    );
    await sendOrEditText(
      chatId,
      buildUploadedPhotoSummary(updated),
      buildUploadedPhotoKeyboard(updated.id, updated.isPrivate, updated.isFavorite),
      editCtx
    );
    return;
  }

  if (action === 'ph_del_ask' && parts[1]) {
    const photoId = parts[1];
    await answerCb(cq.id);
    await sendOrEditText(
      chatId,
      'Удалить это фото из галереи безвозвратно?',
      [
        [
          { text: 'Да, удалить', callback_data: `ph_del_yes:${photoId}` },
          { text: 'Отмена', callback_data: `ph_del_no:${photoId}` },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'ph_del_no' && parts[1]) {
    const photo = getPhotoById(parts[1], true);
    await answerCb(cq.id, 'Отменено');
    if (photo) {
      await sendOrEditText(
        chatId,
        buildUploadedPhotoSummary(photo),
        buildUploadedPhotoKeyboard(photo.id, photo.isPrivate, photo.isFavorite),
        editCtx
      );
    }
    return;
  }

  if (action === 'ph_del_yes' && parts[1]) {
    const photoId = parts[1];
    const cropFiles = getPhotoCropFilenames(photoId);
    const deleted = deletePhotoRow(photoId);
    if (!deleted) {
      await answerCb(cq.id, 'Фото уже удалено');
      return;
    }
    await removePhotoFiles(deleted.id, deleted.filename);
    await Promise.all(cropFiles.map((fn) => removeCropFiles(fn)));
    await answerCb(cq.id, 'Фото удалено');
    await sendOrEditText(chatId, `Фото «${deleted.title}» удалено из галереи.`, undefined, editCtx);
    return;
  }

  // 6. Albums management
  if (action === 'alb_new') {
    awaitingInput = { kind: 'new_album' };
    await answerCb(cq.id);
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: 'Введите название нового альбома:',
      reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
    });
    return;
  }

  if (action === 'alb_v' && parts[1]) {
    await answerCb(cq.id);
    await showAlbumDetailView(chatId, parts[1], editCtx);
    return;
  }

  if (action === 'alb_priv' && parts[1]) {
    const album = listAlbums(true, true).find((a) => a.id === parts[1]);
    if (!album) {
      await answerCb(cq.id, 'Альбом не найден', true);
      return;
    }
    updateAlbum(album.id, { isPrivate: !album.isPrivate });
    await answerCb(cq.id, !album.isPrivate ? 'Альбом стал приватным' : 'Альбом стал публичным');
    await showAlbumDetailView(chatId, album.id, editCtx);
    return;
  }

  if (action === 'alb_set_up' && parts[1]) {
    const albumId = parts[1];
    uploadPrefs.albumId = uploadPrefs.albumId === albumId ? null : albumId;
    await answerCb(
      cq.id,
      uploadPrefs.albumId === albumId ? 'Фото из TG будут загружаться в этот альбом' : 'Авто-альбом сброшен'
    );
    await showAlbumDetailView(chatId, albumId, editCtx);
    return;
  }

  if (action === 'alb_sh' && parts[1]) {
    const token = ensureAlbumShareToken(parts[1]);
    await answerCb(cq.id, token ? 'Ссылка доступа создана' : 'Не удалось создать ссылку', !token);
    await showAlbumDetailView(chatId, parts[1], editCtx);
    return;
  }

  if (action === 'alb_unsh' && parts[1]) {
    revokeAlbumShareToken(parts[1]);
    await answerCb(cq.id, 'Ссылка доступа отозвана');
    await showAlbumDetailView(chatId, parts[1], editCtx);
    return;
  }

  if (action === 'alb_del_ask' && parts[1]) {
    const album = listAlbums(true, true).find((a) => a.id === parts[1]);
    if (!album) {
      await answerCb(cq.id, 'Альбом не найден');
      return;
    }
    await answerCb(cq.id);
    await sendOrEditText(
      chatId,
      `Удалить альбом «${album.name}»? Фотографии внутри останутся в галерее без альбома.`,
      [
        [
          { text: 'Да, удалить альбом', callback_data: `alb_del_yes:${album.id}` },
          { text: 'Отмена', callback_data: `alb_v:${album.id}` },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'alb_del_yes' && parts[1]) {
    const ok = deleteAlbum(parts[1]);
    if (uploadPrefs.albumId === parts[1]) uploadPrefs.albumId = null;
    await answerCb(cq.id, ok ? 'Альбом удалён' : 'Альбом уже удалён');
    await showAlbumsView(chatId, editCtx);
    return;
  }

  // 7. Events management
  if (action === 'ev_new') {
    awaitingInput = { kind: 'new_event' };
    await answerCb(cq.id);
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: [
        'Перешлите пост ивента (можно с афишей/фото) или отправьте текст анонса — бот сам распознает название, дату, место, ссылку и обложку.',
        '',
        'Также работает ручной формат:',
        '2026-07-10 | Название | Город',
      ].join('\n'),
      reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
    });
    return;
  }

  if (action === 'ev_draft_today') {
    if (awaitingInput?.kind !== 'new_event_date') {
      await answerCb(cq.id, 'Черновик уже закрыт');
      return;
    }
    const draft = awaitingInput.draft;
    awaitingInput = null;
    await answerCb(cq.id, 'Создаю ивент...');
    await finalizeEventCreation(chatId, {
      ...draft,
      startDate: todayYmd(),
      endDate: null,
    });
    return;
  }

  if (action === 'ev_role' && parts[1] && parts[2]) {
    const ev = getEventById(parts[1], true);
    if (!ev) {
      await answerCb(cq.id, 'Ивент не найден');
      return;
    }
    const rawRole = parts[2] === 'none' ? '' : parts[2];
    const nextRole: EventRole =
      ev.role === rawRole
        ? ''
        : rawRole === 'suit' || rawRole === 'camera' || rawRole === 'both' || rawRole === 'guest'
          ? rawRole
          : '';
    const prevAlbumId = ev.albumId;
    const updated = updateEvent(ev.id, { role: nextRole });
    const albumCreatedNote =
      !prevAlbumId && updated?.albumName ? ` · Альбом «${updated.albumName}»` : '';
    await answerCb(cq.id, `Роль: ${EVENT_ROLE_LABELS[nextRole]}${albumCreatedNote}`);
    await showEventDetailView(
      chatId,
      ev.id,
      editCtx,
      !prevAlbumId && updated?.albumName ? `Создан и привязан альбом «${updated.albumName}».` : undefined
    );
    return;
  }

  if (action === 'ev_ed' && parts[1] && parts[2]) {
    const field = parts[1] as EventEditField;
    const ev = getEventById(parts[2], true);
    if (!ev) {
      await answerCb(cq.id, 'Ивент не найден');
      return;
    }
    awaitingInput = { kind: 'ev_edit', field, eventId: ev.id };
    await answerCb(cq.id);
    const prompts: Record<EventEditField, string> = {
      ti: `Введите новое название ивента (сейчас: ${ev.title}):`,
      dt: `Введите дату или диапазон (например 15.01.2027 или 10-12.07.2027; сейчас: ${ev.startDate}${ev.endDate ? `..${ev.endDate}` : ''}):`,
      lc: `Введите место проведения (сейчас: ${ev.location || 'не указано'}; отправьте «-» чтобы очистить):`,
      nt: `Введите заметку (сейчас: ${ev.statusNote || 'пусто'}; отправьте «-» чтобы очистить):`,
      ur: `Введите ссылку на пост/сайт (сейчас: ${ev.url || 'пусто'}; отправьте «-» чтобы очистить):`,
      cv: 'Отправьте фотографию для новой обложки ивента:',
    };
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: prompts[field] || 'Введите новое значение:',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
    });
    return;
  }

  if (action === 'ev_to_gal' && parts[1]) {
    if (!recentAutoEventPhoto || recentAutoEventPhoto.eventId !== parts[1]) {
      await answerCb(cq.id, 'Исходное фото уже недоступно', true);
      return;
    }
    const savedPhotoRef = recentAutoEventPhoto;
    recentAutoEventPhoto = null;
    deleteEvent(savedPhotoRef.eventId);
    await removeEventCoverImage(savedPhotoRef.eventId);
    await answerCb(cq.id, 'Переношу фото в галерею...');
    await handleIncomingOwnerMedia({
      message_id: 0,
      chat: { id: chatId },
      caption: savedPhotoRef.caption,
      photo: [
        {
          file_id: savedPhotoRef.fileId,
          width: 0,
          height: 0,
          file_size: savedPhotoRef.fileSize,
        },
      ],
    });
    return;
  }

  if (action === 'ev_v' && parts[1]) {
    await answerCb(cq.id);
    await showEventDetailView(chatId, parts[1], editCtx);
    return;
  }

  if (action === 'ev_del_ask' && parts[1]) {
    const ev = getEventById(parts[1]);
    if (!ev) {
      await answerCb(cq.id, 'Ивент не найден');
      return;
    }
    await answerCb(cq.id);
    await sendOrEditText(
      chatId,
      `Удалить ивент «${ev.title}» (${ev.startDate})?`,
      [
        [
          { text: 'Да, удалить', callback_data: `ev_del_yes:${ev.id}` },
          { text: 'Отмена', callback_data: `ev_v:${ev.id}` },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'ev_del_yes' && parts[1]) {
    const ok = deleteEvent(parts[1]);
    await removeEventCoverImage(parts[1]);
    if (recentAutoEventPhoto?.eventId === parts[1]) recentAutoEventPhoto = null;
    await answerCb(cq.id, ok ? 'Ивент удалён' : 'Ивент уже удалён');
    await showEventsView(chatId, editCtx);
    return;
  }

  // 8. Event LLM key management
  if (action === 'llm') {
    const sub = parts[1] || 'menu';
    if (sub === 'menu') {
      await answerCb(cq.id);
      await showEventLlmSettingsView(chatId, editCtx);
      return;
    }
    if (sub === 'prov' && parts[2]) {
      const p = parts[2] as EventLlmProvider;
      if (p === 'deepseek' || p === 'openrouter' || p === 'gemini' || p === 'openai' || p === 'custom') {
        selectedEventLlmProvider = p;
        const existing = getStoredEventLlmSettings();
        if (existing) {
          saveStoredEventLlmSettings({
            ...existing,
            provider: p,
            baseUrl: p === 'custom' ? existing.baseUrl : '',
            model: LLM_PROVIDER_DEFAULT_MODELS[p],
          });
        }
        await answerCb(cq.id, `Провайдер: ${LLM_PROVIDER_LABELS[p]}`);
        await showEventLlmSettingsView(chatId, editCtx);
      } else {
        await answerCb(cq.id, 'Неизвестный провайдер');
      }
      return;
    }
    if (sub === 'key') {
      const st = getEventLlmStatus();
      const targetProv: EventLlmProvider = st.source === 'db' ? st.provider : selectedEventLlmProvider;
      awaitingInput = { kind: 'llm_key', provider: targetProv };
      await answerCb(cq.id);
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: `Отправьте API-ключ для ${LLM_PROVIDER_LABELS[targetProv]} (сообщение с ключом сразу удалится из чата, ключ сохранится в БД зашифрованным):`,
        reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
      });
      return;
    }
    if (sub === 'model') {
      awaitingInput = { kind: 'llm_model' };
      await answerCb(cq.id);
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Введите название модели (например deepseek-chat, deepseek/deepseek-chat, openrouter/free, gpt-4o-mini) или «-» для модели по умолчанию:',
        reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
      });
      return;
    }
    if (sub === 'url') {
      awaitingInput = { kind: 'llm_url' };
      await answerCb(cq.id);
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Введите OpenAI-совместимый Base URL (например https://api.proxyapi.ru/openai/v1) или «-» чтобы вернуть стандартный:',
        reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'input:cancel' }]] },
      });
      return;
    }
    if (sub === 'test') {
      await answerCb(cq.id, 'Проверяю ключ...');
      const res = await testEventLlmConnection();
      const note = res.ok
        ? `Проверка OK: ${res.model} ответила за ${res.latencyMs} мс${res.sampleDate ? ` (дата ${res.sampleDate})` : ''}.`
        : `Ошибка проверки: ${res.error || 'не удалось подключиться'}`;
      await showEventLlmSettingsView(chatId, editCtx, note);
      return;
    }
    if (sub === 'del_ask') {
      await answerCb(cq.id);
      await sendOrEditText(
        chatId,
        'Удалить сохранённый в БД API-ключ? (После этого бот перейдёт на ключ из .env или на локальный парсер.)',
        [
          [
            { text: 'Да, удалить', callback_data: 'llm:del_yes' },
            { text: 'Отмена', callback_data: 'llm:menu' },
          ],
        ],
        editCtx
      );
      return;
    }
    if (sub === 'del_yes') {
      clearStoredEventLlmSettings();
      await answerCb(cq.id, 'Ключ удалён из БД');
      await showEventLlmSettingsView(chatId, editCtx, 'Ключ удалён из БД.');
      return;
    }
  }

  // 9. AI management
  if (action === 'ai_missing') {
    const queued = aiSearch.enqueueAllUnindexed();
    await answerCb(
      cq.id,
      queued > 0 ? `Поставлено в очередь индексации: ${queued} фото` : 'Все фото уже проиндексированы'
    );
    await showAiView(chatId, editCtx);
    return;
  }

  if (action === 'ai_recl') {
    const res = aiSearch.recluster();
    await answerCb(cq.id, `Перегруппировка завершена: ${res.clusters} кластеров`);
    await showAiView(chatId, editCtx);
    return;
  }

  if (action === 'ai_reload') {
    await aiSearch.reloadWorker();
    await answerCb(cq.id, 'AI-воркер перезагружен');
    await showAiView(chatId, editCtx);
    return;
  }

  if (action === 'ai_full_ask') {
    await answerCb(cq.id);
    await sendOrEditText(
      chatId,
      'Полная переиндексация сбросит старые эмбеддинги и пересчитает все фото галереи заново (процесс займёт несколько минут). Запустить?',
      [
        [
          { text: 'Да, переиндексировать всё', callback_data: 'ai_full_yes' },
          { text: 'Отмена', callback_data: 'menu:ai' },
        ],
      ],
      editCtx
    );
    return;
  }

  if (action === 'ai_full_yes') {
    const queued = await aiSearch.triggerFullReindex();
    await answerCb(cq.id, `Запущена полная переиндексация (${queued} фото)`);
    await showAiView(chatId, editCtx);
    return;
  }

  await answerCb(cq.id, 'Неизвестное действие');
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  if (update.message) {
    const msg = update.message;
    if (!isOwnerTgId(msg.from?.id) || !isOwnerChat(msg.chat.id)) {
      return;
    }

    if (msg.photo || msg.document) {
      // Ignore extra poster images belonging to an already-imported forwarded event media group
      if (msg.media_group_id && handledEventMediaGroups.has(msg.media_group_id)) {
        return;
      }

      // Explicit event-cover upload
      if (awaitingInput?.kind === 'ev_edit' && awaitingInput.field === 'cv') {
        const eventId = awaitingInput.eventId;
        awaitingInput = null;
        const img = extractImageAttachment(msg);
        if (!img) {
          await tgApi('sendMessage', { chat_id: msg.chat.id, text: 'Нужно отправить изображение для обложки.' });
          return;
        }
        const ok = await attachTelegramCoverToEvent(eventId, img.fileId, img.ext);
        await showEventDetailView(
          msg.chat.id,
          eventId,
          undefined,
          ok ? 'Обложка ивента обновлена.' : 'Не удалось сохранить обложку.'
        );
        return;
      }

      // Explicit /event or "Добавить ивент" mode accepts a photo+caption post directly
      if (awaitingInput?.kind === 'new_event') {
        awaitingInput = null;
        await createEventFromTelegramMessage(msg, true);
        return;
      }

      // Auto-detect forwarded event announcement post with poster image + caption
      if (isForwardedMessage(msg) && msg.caption) {
        const created = await createEventFromTelegramMessage(msg, false);
        if (created) return;
      }

      await handleIncomingOwnerMedia(msg);
      return;
    }

    if (msg.text) {
      await handleOwnerTextMessage(msg.chat.id, msg.text, msg);
    }
    return;
  }

  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
  }
}

export function resetTelegramRuntimeStateForTest(): void {
  uploadPrefs.albumId = null;
  uploadPrefs.isPrivate = false;
  awaitingInput = null;
  activeWithMeEdit = null;
  activePhotoEdit = null;
  recentAutoEventPhoto = null;
  batchKeyToId.clear();
  for (const b of mediaGroupBuckets.values()) clearTimeout(b.timer);
  mediaGroupBuckets.clear();
  for (const t of handledEventMediaGroups.values()) clearTimeout(t);
  handledEventMediaGroups.clear();
}

async function pollLoop(): Promise<void> {
  while (pollingActive) {
    try {
      const updates = await tgApi<TelegramUpdate[]>('getUpdates', {
        offset: pollOffset,
        timeout: 25,
        allowed_updates: ['message', 'callback_query'],
      });
      if (updates && updates.length > 0) {
        for (const u of updates) {
          pollOffset = Math.max(pollOffset, u.update_id + 1);
          await handleTelegramUpdate(u);
        }
      }
    } catch (err) {
      console.warn('[telegram] polling error:', err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

export function startTelegramBot(): void {
  if (!config.telegramConfigured) {
    console.log('[telegram] Bot token or owner ID not configured — running without TG bot');
    return;
  }
  if (pollingActive) return;
  pollingActive = true;
  console.log('[telegram] Owner control & intake bot started (long polling)');
  void registerBotCommands().catch((err) => {
    console.warn('[telegram] setMyCommands failed:', err instanceof Error ? err.message : err);
  });
  void pollLoop();
}

export function stopTelegramBot(): void {
  pollingActive = false;
  for (const b of mediaGroupBuckets.values()) clearTimeout(b.timer);
  mediaGroupBuckets.clear();
}
