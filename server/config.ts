import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const rootDir = process.cwd();
const dataDir = path.resolve(rootDir, process.env.DATA_DIR || './data');
const uploadsDir = path.join(dataDir, 'uploads');
const originalsDir = path.join(uploadsDir, 'originals');
const mediumDir = path.join(uploadsDir, 'medium');
const thumbsDir = path.join(uploadsDir, 'thumbs');
const tmpDir = path.join(uploadsDir, 'tmp');
const withMeDir = path.join(uploadsDir, 'with_me');
const withMeOriginalsDir = path.join(withMeDir, 'originals');
const withMeMediumDir = path.join(withMeDir, 'medium');
const withMeThumbsDir = path.join(withMeDir, 'thumbs');
const suitPhotosDir = path.join(uploadsDir, 'suit_photos');
const eventCoversDir = path.join(uploadsDir, 'event_covers');
const cropsDir = path.join(uploadsDir, 'crops');
const modelsDir = path.join(dataDir, 'models');
const customModelsDir = path.join(modelsDir, 'custom');

for (const dir of [
  dataDir,
  uploadsDir,
  originalsDir,
  mediumDir,
  thumbsDir,
  tmpDir,
  withMeDir,
  withMeOriginalsDir,
  withMeMediumDir,
  withMeThumbsDir,
  suitPhotosDir,
  eventCoversDir,
  cropsDir,
  modelsDir,
  customModelsDir,
]) {
  fs.mkdirSync(dir, { recursive: true });
}

const telegramBotToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const telegramOwnerId = (process.env.TELEGRAM_OWNER_ID || '').trim();
const telegramConfigured = Boolean(telegramBotToken && telegramOwnerId);

const isProd = process.env.NODE_ENV === 'production';
const rawDevAuth = (process.env.DEV_AUTH_ENABLED || '').trim().toLowerCase();
const devAuthEnabled = rawDevAuth === 'true'
  ? true
  : rawDevAuth === 'false'
    ? false
    : !isProd && !telegramConfigured;

const publicUrl = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`).replace(/\/+$/, '');

// Persist generated fallback session secret in data dir so sessions survive local restarts
const secretFile = path.join(dataDir, '.session_secret');
let sessionSecret = (process.env.SESSION_SECRET || '').trim();
if (!sessionSecret || sessionSecret === 'change-me-to-a-long-random-secret-string') {
  if (fs.existsSync(secretFile)) {
    sessionSecret = fs.readFileSync(secretFile, 'utf8').trim();
  } else {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, sessionSecret, { mode: 0o600 });
  }
}

export const config = {
  port: Number(process.env.PORT || 3001),
  isProd,
  publicUrl,
  isSecureCookie: publicUrl.startsWith('https://'),
  sessionSecret,
  telegramBotToken,
  telegramOwnerId,
  telegramConfigured,
  devAuthEnabled,
  dataDir,
  dbPath: path.join(dataDir, 'fyr.sqlite'),
  originalsDir,
  mediumDir,
  thumbsDir,
  tmpDir,
  avatarPath: path.join(uploadsDir, 'avatar.webp'),
  refSheetPath: path.join(uploadsDir, 'refsheet.webp'),
  suitPhotosDir,
  eventCoversDir,
  cropsDir,
  modelsDir,
  customModelsDir,
  withMeOriginalsDir,
  withMeMediumDir,
  withMeThumbsDir,
  clientDistDir: path.resolve(rootDir, 'dist/client'),
};
