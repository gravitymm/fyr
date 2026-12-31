import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { config } from './config.js';
import { getYearRecapData } from './db.js';

const W = 1080;
const H = 1920;
const MONTHS_SHORT = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'];

function sanitizeXmlText(str: string): string {
  // Strip XML-illegal control chars & lone UTF-16 surrogates so librsvg never throws xmlParseError
  return String(str || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
}

function escapeXml(str: string): string {
  return sanitizeXmlText(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(str: string, max: number): string {
  const chars = Array.from(sanitizeXmlText(str).trim());
  if (chars.length <= max) return chars.join('');
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(n)));
}

async function makeCircularCrop(filePath: string, size: number): Promise<Buffer | null> {
  if (!fs.existsSync(filePath)) return null;
  try {
    const mask = Buffer.from(
      `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`
    );
    return await sharp(filePath)
      .rotate()
      .resize(size, size, { fit: 'cover', position: 'attention' })
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

async function makeRoundedHero(filePath: string, width: number, height: number, radius: number): Promise<Buffer | null> {
  if (!fs.existsSync(filePath)) return null;
  try {
    const mask = Buffer.from(
      `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="#fff"/></svg>`
    );
    return await sharp(filePath)
      .rotate()
      .resize(width, height, { fit: 'cover', position: 'attention' })
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

export async function renderYearRecapPng(year: number): Promise<Buffer> {
  const data = getYearRecapData(year);

  const overlays: OverlayOptions[] = [];

  // Optional subtle blurred hero photo backdrop at top
  let heroPath: string | null = null;
  if (data.heroPhotoId) {
    const medium = path.join(config.mediumDir, `${data.heroPhotoId}.webp`);
    const thumb = path.join(config.thumbsDir, `${data.heroPhotoId}.webp`);
    if (fs.existsSync(medium)) heroPath = medium;
    else if (fs.existsSync(thumb)) heroPath = thumb;
  }

  if (heroPath) {
    try {
      const bgBuf = await sharp(heroPath)
        .rotate()
        .resize(W, 840, { fit: 'cover', position: 'attention' })
        .blur(26)
        .modulate({ brightness: 0.34, saturation: 0.8 })
        .png()
        .toBuffer();
      overlays.push({ input: bgBuf, top: 0, left: 0 });
    } catch {
      // ignore backdrop failure
    }
  }

  // Monthly activity bar chart SVG snippet
  const maxMonth = Math.max(1, ...data.monthlyCounts);
  const chartX = 88;
  const chartY = 1496;
  const chartW = 904;
  const chartH = 176;
  const barGap = 14;
  const barW = Math.floor((chartW - barGap * 11) / 12);
  const barsSvg = data.monthlyCounts
    .map((cnt, i) => {
      const h = cnt > 0 ? Math.max(14, Math.round((cnt / maxMonth) * (chartH - 36))) : 8;
      const x = chartX + i * (barW + barGap);
      const y = chartY + (chartH - 36) - h;
      const fill = cnt > 0 ? '#97d4b3' : '#25312a';
      return `
        <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="12" fill="${fill}" />
        <text x="${x + barW / 2}" y="${chartY + chartH}" text-anchor="middle" fill="#9fb2a7" font-size="22" font-family="DejaVu Sans, Arial, sans-serif" font-weight="600">${MONTHS_SHORT[i]}</text>
      `;
    })
    .join('');

  // Top characters slots (up to 5)
  const chars = data.topCharacters.slice(0, 5);
  const charCardTop = 1096;
  const charSlotW = chars.length > 0 ? Math.floor(904 / Math.max(1, chars.length)) : 180;

  const charLabelsSvg = chars
    .map((ch, idx) => {
      const cx = 88 + idx * charSlotW + charSlotW / 2;
      const name = escapeXml(truncateText(ch.name, 13));
      const countText = `${ch.photoCount} фото`;
      return `
        <circle cx="${cx}" cy="${charCardTop + 132}" r="66" fill="#24312a" stroke="#97d4b3" stroke-width="3" />
        <text x="${cx}" y="${charCardTop + 234}" text-anchor="middle" fill="#e6f0ea" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700">${name}</text>
        <text x="${cx}" y="${charCardTop + 266}" text-anchor="middle" fill="#9fb2a7" font-size="20" font-family="DejaVu Sans, Arial, sans-serif">${countText}</text>
      `;
    })
    .join('');

  const gearLine = [data.topCamera, data.topLens].filter(Boolean).join(' · ') || 'Фотоархив';

  const heroCardSvg = heroPath
    ? `
      <rect x="64" y="692" width="952" height="356" rx="40" fill="#18201c" stroke="#2c3a32" stroke-width="2" />
    `
    : `
      <rect x="64" y="692" width="952" height="356" rx="40" fill="#18201c" stroke="#2c3a32" stroke-width="2" />
      <text x="540" y="882" text-anchor="middle" fill="#9fb2a7" font-size="30" font-family="DejaVu Sans, Arial, sans-serif">За ${year} год снято ${formatNumber(data.totalPhotos)} кадров</text>
    `;

  const svg = `
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0f1512" stop-opacity="0.32" />
        <stop offset="45%" stop-color="#0f1512" stop-opacity="0.92" />
        <stop offset="100%" stop-color="#0f1512" stop-opacity="1" />
      </linearGradient>
      <linearGradient id="accentCard" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1d3b2c" />
        <stop offset="100%" stop-color="#14261e" />
      </linearGradient>
    </defs>

    <!-- Scrim over blurred backdrop -->
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#topFade)" />

    <!-- Header Pill + Brand -->
    <rect x="64" y="72" width="320" height="58" rx="29" fill="#97d4b3" />
    <text x="224" y="110" text-anchor="middle" fill="#0d2016" font-size="25" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">ИТОГИ ГОДА</text>
    <text x="1016" y="110" text-anchor="end" fill="#9fb2a7" font-size="28" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700">${escapeXml(data.siteName.toUpperCase())}</text>

    <!-- Big Year Display -->
    <text x="64" y="268" fill="#eaf3ee" font-size="146" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">${year}</text>
    <text x="64" y="324" fill="#9fb2a7" font-size="32" font-family="DejaVu Sans, Arial, sans-serif" font-weight="500">${escapeXml(truncateText(data.displayName, 28))} · ${escapeXml(truncateText(gearLine, 44))}</text>

    <!-- 2x2 Stat Grid -->
    <rect x="64" y="376" width="464" height="136" rx="34" fill="url(#accentCard)" stroke="#355d48" stroke-width="2" />
    <text x="98" y="446" fill="#97d4b3" font-size="60" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">${formatNumber(data.totalPhotos)}</text>
    <text x="98" y="486" fill="#cfe2d7" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="600">снимков в архиве</text>

    <rect x="552" y="376" width="464" height="136" rx="34" fill="#18201c" stroke="#2a3830" stroke-width="2" />
    <text x="586" y="446" fill="#eaf3ee" font-size="60" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">${formatNumber(data.albumsCount)}</text>
    <text x="586" y="486" fill="#9fb2a7" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="600">прогулок и альбомов</text>

    <rect x="64" y="532" width="464" height="136" rx="34" fill="#18201c" stroke="#2a3830" stroke-width="2" />
    <text x="98" y="602" fill="#eaf3ee" font-size="60" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">${formatNumber(data.charactersCount)}</text>
    <text x="98" y="642" fill="#9fb2a7" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="600">персонажей в кадре</text>

    <rect x="552" y="532" width="464" height="136" rx="34" fill="#18201c" stroke="#2a3830" stroke-width="2" />
    <text x="586" y="602" fill="#eaf3ee" font-size="60" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">${formatNumber(data.totalLikes > 0 ? data.totalLikes : data.eventsCount)}</text>
    <text x="586" y="642" fill="#9fb2a7" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="600">${data.totalLikes > 0 ? 'лайков от гостей' : 'ивентов за год'}</text>

    <!-- Hero Frame container -->
    ${heroCardSvg}

    <!-- Top Characters Block -->
    <rect x="64" y="${charCardTop}" width="952" height="310" rx="40" fill="#18201c" stroke="#2a3830" stroke-width="2" />
    <text x="98" y="${charCardTop + 48}" fill="#9fb2a7" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700">ЧАЩЕ ВСЕГО В КАДРЕ</text>
    ${chars.length > 0 ? charLabelsSvg : `<text x="540" y="${charCardTop + 172}" text-anchor="middle" fill="#9fb2a7" font-size="26" font-family="DejaVu Sans, Arial, sans-serif">Пока без отмеченных персонажей за ${year}</text>`}

    <!-- Monthly Shooting Rhythm -->
    <rect x="64" y="1430" width="952" height="296" rx="40" fill="#18201c" stroke="#2a3830" stroke-width="2" />
    <text x="98" y="1478" fill="#9fb2a7" font-size="24" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700">РИТМ СЪЁМОК ПО МЕСЯЦАМ</text>
    ${barsSvg}

    <!-- Footer -->
    <text x="64" y="1826" fill="#97d4b3" font-size="30" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800">fyr.vtp.sh</text>
    <text x="1016" y="1826" text-anchor="end" fill="#7c8f85" font-size="24" font-family="DejaVu Sans, Arial, sans-serif">${data.topLens ? escapeXml(truncateText(data.topLens, 34)) : 'Личный фотоархив'}</text>
  </svg>
  `;

  overlays.push({ input: Buffer.from(svg), top: 0, left: 0 });

  // Composite rounded hero photo into the hero frame
  if (heroPath) {
    const heroBuf = await makeRoundedHero(heroPath, 924, 328, 30);
    if (heroBuf) {
      overlays.push({ input: heroBuf, top: 706, left: 78 });
      const badgeText =
        data.heroPhotoLikes > 0
          ? `КАДР ГОДА · ${data.heroPhotoLikes} ЛАЙК.`
          : 'КАДР ГОДА';
      const badgeSvg = Buffer.from(
        `<svg width="420" height="52" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="380" height="48" rx="24" fill="#0f1512" fill-opacity="0.78" />
          <text x="24" y="32" fill="#97d4b3" font-size="21" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700">${escapeXml(badgeText)}</text>
        </svg>`
      );
      overlays.push({ input: badgeSvg, top: 726, left: 98 });
    }
  }

  // Composite circular character crops
  for (let idx = 0; idx < chars.length; idx += 1) {
    const ch = chars[idx];
    if (!ch.cropFilename) continue;
    const cropPath = path.join(config.cropsDir, ch.cropFilename);
    const circle = await makeCircularCrop(cropPath, 124);
    if (!circle) continue;
    const cx = Math.round(88 + idx * charSlotW + charSlotW / 2);
    const left = Math.round(cx - 62);
    const top = Math.round(charCardTop + 132 - 62);
    overlays.push({ input: circle, top, left });
  }

  return await sharp({
    create: {
      width: W,
      height: H,
      channels: 4,
      background: { r: 15, g: 21, b: 18, alpha: 1 },
    },
  })
    .composite(overlays)
    .png({ compressionLevel: 8 })
    .toBuffer();
}
