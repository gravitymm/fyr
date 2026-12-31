import type {
  CharacterYearRecapPayload,
  RecapPhotoCandidate,
  YearRecapPayload,
} from '../../shared/types';

export type WideRecapTemplate = 'backdrop' | 'strip';
export type RecapTheme = 'dark' | 'light';

const DISPLAY_FONT = "'Unbounded Variable', 'Roboto Variable', system-ui, sans-serif";
const BODY_FONT = "'Roboto Variable', system-ui, sans-serif";
const FONT_SAMPLE = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя0123456789';

const MONTHS_SHORT = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'];
const MONTHS_NOM = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];
const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];
const MONTHS_PREP = [
  'январе', 'феврале', 'марте', 'апреле', 'мае', 'июне',
  'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре',
];

// Exact 96-point Material 3 Expressive parametric radii from src/components/m3/shapes.tsx
const POINTS = 96;
function wave(lobes: number, depth: number, turn = 0): number[] {
  return Array.from({ length: POINTS }, (_, i) => {
    const a = (i / POINTS) * Math.PI * 2 - turn;
    return 500 * (1 - depth + depth * Math.cos(lobes * a));
  });
}

const SHAPE_RADII = {
  cookie9: [494,492,485,474,460,453,453,462,477,488,494,497,495,488,477,463,458,460,470,485,496,502,503,500,492,480,468,465,469,483,497,506,510,509,504,493,479,471,471,480,495,506,512,514,510,502,489,476,472,476,489,502,510,514,512,506,495,480,471,471,479,493,504,509,510,506,497,483,469,465,468,480,492,500,503,502,496,485,470,460,458,463,477,488,495,497,494,488,477,462,453,453,460,474,485,492],
  cookie12: [500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496,500,496,482,464,458,464,482,496],
  verySunny: [500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495,500,495,477,444,415,397,392,397,415,444,477,495],
  flower: [500,492,469,438,403,370,339,370,403,438,469,492,500,492,469,438,403,370,340,370,404,438,469,492,500,492,469,438,403,370,339,370,403,438,469,492,500,492,469,438,403,370,340,370,404,438,469,492,500,492,469,438,404,370,340,370,403,438,469,492,500,492,469,438,404,370,339,370,403,438,469,492,500,492,469,438,404,370,340,370,403,438,469,492,500,492,469,438,403,370,340,370,404,438,469,492],
  cookie4: wave(4, 0.09, Math.PI / 4).map((r) => r * 1.14),
  cookie7: wave(7, 0.05),
};
type CanvasShape = keyof typeof SHAPE_RADII;
const CHAR_SHAPES: CanvasShape[] = ['cookie9', 'cookie12', 'flower', 'cookie4', 'cookie7'];

// In-memory LRU image cache so switching/shuffling photos renders fast
const imgCache = new Map<string, HTMLImageElement>();

async function loadImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const cached = imgCache.get(url);
  if (cached) return cached;
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = new window.Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('decode failed'));
        img.src = objUrl;
      });
      if (imgCache.size > 90) {
        const first = imgCache.keys().next().value;
        if (first) imgCache.delete(first);
      }
      imgCache.set(url, img);
      return img;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

async function ensureFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.allSettled([
    document.fonts.load(`700 48px 'Unbounded Variable'`, FONT_SAMPLE),
    document.fonts.load(`500 24px 'Roboto Variable'`, FONT_SAMPLE),
    document.fonts.load(`600 24px 'Roboto Variable'`, FONT_SAMPLE),
    document.fonts.load(`700 24px 'Roboto Variable'`, FONT_SAMPLE),
    document.fonts.ready,
  ]);
}

function fmtNum(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(n)));
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod100 = Math.abs(Math.round(n)) % 100;
  const mod10 = mod100 % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/** Never use Canvas fillText 4th maxWidth arg (it squishes letters horizontally) — truncate cleanly by measured width. */
function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxW) return clean;
  const chars = Array.from(clean);
  while (chars.length > 1) {
    chars.pop();
    const cand = `${chars.join('').trimEnd()}…`;
    if (ctx.measureText(cand).width <= maxW) return cand;
  }
  return '…';
}

/** Shrinks font size smoothly in 2px steps before truncating so headings never distort or overflow. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  family: string,
  weight: number,
  maxPx: number,
  minPx: number
): string {
  for (let px = maxPx; px >= minPx; px -= 2) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW) return text;
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
  return truncateToWidth(ctx, text, maxW);
}

function formatCameraShort(raw: string | null | undefined): string {
  if (!raw) return '';
  let s = raw.trim().replace(/\s+/g, ' ');
  s = s.replace(/^(NIKON CORPORATION)\s+NIKON\b/i, 'Nikon');
  s = s.replace(/^(Canon|Sony|Nikon|Fujifilm|Panasonic|Olympus|Leica)\s+\1\b/i, '$1');
  s = s.replace(/^FUJIFILM\b/i, 'Fujifilm');
  const sonyMap: Array<[RegExp, string]> = [
    [/ILCE-7RM5/i, 'Sony A7R V'],
    [/ILCE-7RM4/i, 'Sony A7R IV'],
    [/ILCE-7RM3/i, 'Sony A7R III'],
    [/ILCE-7M4/i, 'Sony A7 IV'],
    [/ILCE-7M3/i, 'Sony A7 III'],
    [/ILCE-7C2/i, 'Sony A7C II'],
    [/ILCE-7C\b/i, 'Sony A7C'],
    [/ILCE-6(\d{3})/i, 'Sony A6$1'],
  ];
  for (const [re, label] of sonyMap) {
    if (re.test(s)) return label;
  }
  return s;
}

function formatLensShort(raw: string | null | undefined): string {
  if (!raw) return '';
  const s = raw.trim();
  if (!s) return '';

  let brand = '';
  const explicit = s.match(
    /\b(Sigma|Sony|Canon|Nikon|Nikkor|Tamron|Fujinon|Samyang|Viltrox|Tokina|Zeiss|Leica|Lumix)\b/i
  );
  if (explicit) {
    brand = explicit[1].toLowerCase() === 'nikkor' ? 'Nikon' : explicit[1].charAt(0).toUpperCase() + explicit[1].slice(1).toLowerCase();
  } else if (/DG\s+HSM|DG\s+DN|\|\s*(Art|Contemporary|Sports)/i.test(s)) {
    brand = 'Sigma';
  } else if (/^FE\s|^E\s.*(GM|OSS|ZA)/i.test(s)) {
    brand = 'Sony';
  } else if (/^(RF|EF)\b/i.test(s)) {
    brand = 'Canon';
  } else if (/Di\s+III|Di\s+II|VXD|VC\s+USD/i.test(s)) {
    brand = 'Tamron';
  }

  const focalMatch = s.match(/(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)\s*mm/i);
  const focal = focalMatch ? `${focalMatch[1].replace(/\s+/g, '')}mm` : '';

  const apMatch = s.match(/f\s*\/?\s*(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)/i);
  const aperture = apMatch ? `f/${apMatch[1].replace(/\s+/g, '')}` : '';

  const built = [brand, focal, aperture].filter(Boolean).join(' ');
  if (built && focal) return built;

  return s
    .replace(/\|.*$/g, '')
    .replace(/\b(DG|DN|HSM|USM|STM|IS|OS|VR|OSS|VXD|Di\s+III|Di\s+II|Art|01\d)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function traceShapePath(
  ctx: CanvasRenderingContext2D,
  shape: CanvasShape,
  cx: number,
  cy: number,
  size: number
): void {
  const radii = SHAPE_RADII[shape];
  const scale = size / 1000;
  ctx.beginPath();
  for (let i = 0; i < radii.length; i += 1) {
    const a = (i / POINTS) * Math.PI * 2;
    const r = radii[i] * scale;
    const px = cx + r * Math.sin(a);
    const py = cy - r * Math.cos(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  focusY = 0.5
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) * focusY;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawShapedAvatar(
  ctx: CanvasRenderingContext2D,
  shape: CanvasShape,
  cx: number,
  cy: number,
  size: number,
  img: HTMLImageElement | null,
  fallbackBg: string
): void {
  ctx.save();
  traceShapePath(ctx, shape, cx, cy, size);
  ctx.fillStyle = fallbackBg;
  ctx.fill();
  if (img) {
    ctx.clip();
    drawCoverImage(ctx, img, cx - size / 2, cy - size / 2, size, size, 0.42);
  }
  ctx.restore();
}

function drawLinkPill(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  topY: number,
  host: string,
  height = 42,
  fontSize = 17
): void {
  ctx.font = `600 ${fontSize}px ${BODY_FONT}`;
  const w = Math.ceil(ctx.measureText(host).width + 36);
  const x = rightX - w;
  drawRoundedRect(ctx, x, topY, w, height, height / 2);
  ctx.fillStyle = 'rgba(14, 21, 19, 0.76)';
  ctx.fill();
  ctx.fillStyle = '#82d5c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(host, x + w / 2, topY + height / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Не удалось сформировать PNG'));
      },
      'image/png',
      1
    );
  });
}

// ============================================================================
// 1. WIDE B: Full-Bleed Widescreen Photo + Floating M3 HUD Islands (1920x1080)
// ============================================================================
export async function renderWideBackdropRecap(
  data: YearRecapPayload,
  opts: {
    theme: RecapTheme;
    heroPhoto?: RecapPhotoCandidate | null;
  }
): Promise<Blob> {
  await ensureFontsReady();
  const W = 1920;
  const H = 1080;
  const isLight = opts.theme === 'light';
  const host = window.location.host || 'fyr.vtp.sh';

  const heroUrl = opts.heroPhoto?.mediumUrl || data.heroPhotoUrl;
  const chars = data.topCharacters.slice(0, 4);
  const [heroImg, duoImg, ...charImgs] = await Promise.all([
    loadImage(heroUrl),
    loadImage(data.topDuo?.photoUrl),
    ...chars.map((c) => loadImage(c.coverCropUrl)),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');

  ctx.fillStyle = isLight ? '#dcefe9' : '#0e1513';
  ctx.fillRect(0, 0, W, H);

  if (heroImg) {
    drawCoverImage(ctx, heroImg, 0, 0, W, H, 0.34);
  }

  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  if (isLight) {
    scrim.addColorStop(0, 'rgba(10, 22, 19, 0.56)');
    scrim.addColorStop(0.38, 'rgba(10, 22, 19, 0.08)');
    scrim.addColorStop(0.68, 'rgba(10, 22, 19, 0.25)');
    scrim.addColorStop(1, 'rgba(10, 22, 19, 0.78)');
  } else {
    scrim.addColorStop(0, 'rgba(10, 16, 14, 0.68)');
    scrim.addColorStop(0.4, 'rgba(10, 16, 14, 0.14)');
    scrim.addColorStop(0.7, 'rgba(10, 16, 14, 0.42)');
    scrim.addColorStop(1, 'rgba(10, 16, 14, 0.88)');
  }
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  const pad = 44;

  // Top-left pill (Roboto bold, never squished)
  const topLabel = `ИТОГИ ГОДА · ${(data.displayName || 'ФЫР').toUpperCase()}`;
  ctx.font = `700 17px ${BODY_FONT}`;
  const pillW = Math.min(620, Math.ceil(ctx.measureText(topLabel).width + 40));
  drawRoundedRect(ctx, pad, pad, pillW, 44, 22);
  ctx.fillStyle = '#82d5c7';
  ctx.fill();
  ctx.fillStyle = '#003731';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateToWidth(ctx, topLabel, pillW - 40), pad + 20, pad + 23);

  // Giant Year (Unbounded numerals)
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 144px ${DISPLAY_FONT}`;
  ctx.fillText(String(data.year), pad, pad + 184);
  ctx.restore();

  // Clean subtitle (short camera + lens, no gigapixels)
  const camShort = formatCameraShort(data.topCamera);
  const lensShort = formatLensShort(data.topLens);
  const subtitleText =
    [camShort, lensShort].filter(Boolean).join(' · ') ||
    `${fmtNum(data.shootingDays)} ${pluralRu(data.shootingDays, 'день', 'дня', 'дней')} с камерой`;
  ctx.fillStyle = '#eaf4f0';
  ctx.font = `500 24px ${BODY_FONT}`;
  ctx.fillText(truncateToWidth(ctx, subtitleText, 920), pad + 4, pad + 226);

  // Top-right: ONLY clean link pill (no stamp)
  drawLinkPill(ctx, W - pad, pad, host, 44, 18);

  // Bottom HUD Dock (4 M3 islands)
  const dockH = 268;
  const dockY = H - pad - dockH;
  const gap = 18;
  const dockW = W - pad * 2;
  const w1 = Math.round(dockW * 0.245);
  const w2 = Math.round(dockW * 0.295);
  const w3 = Math.round(dockW * 0.23);
  const w4 = dockW - w1 - w2 - w3 - gap * 3;

  const islBg = isLight ? 'rgba(251, 254, 253, 0.93)' : 'rgba(20, 28, 26, 0.90)';
  const islAccentBg = isLight ? 'rgba(0, 107, 95, 0.95)' : 'rgba(0, 107, 95, 0.93)';
  const labelColor = isLight ? '#3f4946' : '#9db3ac';
  const textColor = isLight ? '#161d1b' : '#eef5f2';
  const accentText = isLight ? '#006b5f' : '#82d5c7';
  const barInactive = isLight ? '#cce4dc' : 'rgba(255, 255, 255, 0.18)';

  // Island 1: Year in numbers (clean numerals in Unbounded, labels in Roboto)
  const x1 = pad;
  drawRoundedRect(ctx, x1, dockY, w1, dockH, 34);
  ctx.fillStyle = islAccentBg;
  ctx.fill();
  ctx.fillStyle = '#d2ebe5';
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('ГОД В ЦИФРАХ', x1 + 26, dockY + 38);

  const kpiColW = Math.floor((w1 - 64) / 2);
  const kpis: Array<[string, string]> = [
    [fmtNum(data.totalPhotos), pluralRu(data.totalPhotos, 'кадр', 'кадра', 'кадров')],
    [fmtNum(data.charactersCount), pluralRu(data.charactersCount, 'герой', 'героя', 'героев')],
    [fmtNum(data.walksCount || data.albumsCount), pluralRu(data.walksCount || data.albumsCount, 'прогулка', 'прогулки', 'прогулок')],
    [fmtNum(data.maxPhotosInDay), 'рекорд за день'],
  ];
  kpis.forEach(([val, lbl], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const kx = x1 + 26 + col * (kpiColW + 12);
    const ky = dockY + 104 + row * 92;
    ctx.fillStyle = '#ffffff';
    const fitted = fitText(ctx, val, kpiColW, DISPLAY_FONT, 700, 32, 22);
    ctx.fillText(fitted, kx, ky);
    ctx.fillStyle = '#cfe2dc';
    ctx.font = `500 16px ${BODY_FONT}`;
    ctx.fillText(truncateToWidth(ctx, lbl, kpiColW), kx, ky + 26);
  });

  // Island 2: Top 4 Characters in M3 Shapes
  const x2 = x1 + w1 + gap;
  drawRoundedRect(ctx, x2, dockY, w2, dockH, 34);
  ctx.fillStyle = islBg;
  ctx.fill();
  ctx.fillStyle = labelColor;
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('ГЛАВНЫЕ ГЕРОИ ГОДА', x2 + 26, dockY + 38);

  if (chars.length > 0) {
    const slotW = (w2 - 44) / chars.length;
    chars.forEach((ch, idx) => {
      const cx = x2 + 22 + idx * slotW + slotW / 2;
      const cy = dockY + 124;
      drawShapedAvatar(ctx, CHAR_SHAPES[idx % CHAR_SHAPES.length], cx, cy, 102, charImgs[idx], isLight ? '#d0e8e1' : '#25312d');
      ctx.textAlign = 'center';
      ctx.fillStyle = textColor;
      ctx.font = `700 16px ${BODY_FONT}`;
      ctx.fillText(truncateToWidth(ctx, ch.name, slotW - 10), cx, dockY + 208);
      ctx.fillStyle = accentText;
      ctx.font = `600 15px ${BODY_FONT}`;
      ctx.fillText(`${ch.photoCount} фото`, cx, dockY + 232);
    });
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = labelColor;
    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillText('Пока нет отмеченных героев', x2 + 26, dockY + 145);
  }

  // Island 3: Duo of the Year (Roboto names, clean pluralization, no maxWidth squish)
  const x3 = x2 + w2 + gap;
  drawRoundedRect(ctx, x3, dockY, w3, dockH, 34);
  ctx.fillStyle = islBg;
  ctx.fill();
  ctx.fillStyle = isLight ? '#436278' : '#accae5';
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText(data.topDuo ? 'ДУЭТ ГОДА' : 'РЕКОРД ГОДА', x3 + 26, dockY + 38);

  if (data.topDuo) {
    const thumbSize = 104;
    const tx = x3 + 26;
    const ty = dockY + 76;
    ctx.save();
    drawRoundedRect(ctx, tx, ty, thumbSize, thumbSize, 22);
    ctx.fillStyle = isLight ? '#d0e8e1' : '#25312d';
    ctx.fill();
    if (duoImg) {
      ctx.clip();
      drawCoverImage(ctx, duoImg, tx, ty, thumbSize, thumbSize);
    }
    ctx.restore();

    const textX = tx + thumbSize + 18;
    const maxW = w3 - (thumbSize + 66);
    ctx.fillStyle = textColor;
    ctx.font = `700 21px ${BODY_FONT}`;
    ctx.fillText(truncateToWidth(ctx, data.topDuo.nameA, maxW), textX, ty + 28);
    ctx.fillText(truncateToWidth(ctx, `и ${data.topDuo.nameB}`, maxW), textX, ty + 56);
    ctx.fillStyle = labelColor;
    ctx.font = `500 16px ${BODY_FONT}`;
    const duoLine = `${data.topDuo.sharedCount} ${pluralRu(data.topDuo.sharedCount, 'общий кадр', 'общих кадра', 'общих кадров')}`;
    ctx.fillText(truncateToWidth(ctx, duoLine, maxW), textX, ty + 88);

    if (data.crowdPhoto) {
      ctx.fillStyle = accentText;
      ctx.font = `600 16px ${BODY_FONT}`;
      const crowdLine = `Максимум в кадре: ${data.crowdPhoto.count} ${pluralRu(data.crowdPhoto.count, 'герой', 'героя', 'героев')}`;
      ctx.fillText(truncateToWidth(ctx, crowdLine, w3 - 52), x3 + 26, dockY + 230);
    }
  } else {
    ctx.fillStyle = textColor;
    const mainVal = data.crowdPhoto ? fmtNum(data.crowdPhoto.count) : fmtNum(data.shootingDays);
    const fitted = fitText(ctx, mainVal, w3 - 52, DISPLAY_FONT, 700, 44, 28);
    ctx.fillText(fitted, x3 + 26, dockY + 132);
    ctx.fillStyle = labelColor;
    ctx.font = `500 18px ${BODY_FONT}`;
    const sub = data.crowdPhoto
      ? `${pluralRu(data.crowdPhoto.count, 'герой', 'героя', 'героев')} на одном фото`
      : `${pluralRu(data.shootingDays, 'день', 'дня', 'дней')} с камерой за год`;
    ctx.fillText(truncateToWidth(ctx, sub, w3 - 52), x3 + 26, dockY + 168);
  }

  // Island 4: By Months (bars + month labels + peak month)
  const x4 = x3 + w3 + gap;
  drawRoundedRect(ctx, x4, dockY, w4, dockH, 34);
  ctx.fillStyle = islBg;
  ctx.fill();
  ctx.fillStyle = labelColor;
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('ПО МЕСЯЦАМ', x4 + 26, dockY + 38);

  const counts = data.monthlyCounts.length === 12 ? data.monthlyCounts : Array.from({ length: 12 }, () => 0);
  let peakIdx = 0;
  let peakCount = 0;
  counts.forEach((c, i) => {
    if (c > peakCount) {
      peakCount = c;
      peakIdx = i;
    }
  });
  const maxMonth = Math.max(1, peakCount);
  const chartX = x4 + 26;
  const chartW = w4 - 52;
  const barGap = 7;
  const barW = Math.floor((chartW - barGap * 11) / 12);
  const chartBottom = dockY + 174;
  const chartMaxH = 104;

  counts.forEach((cnt, i) => {
    const bh = cnt > 0 ? Math.max(12, Math.round((cnt / maxMonth) * chartMaxH)) : 8;
    const bx = chartX + i * (barW + barGap);
    const by = chartBottom - bh;
    const isPeak = cnt > 0 && cnt === maxMonth;
    drawRoundedRect(ctx, bx, by, barW, bh, 7);
    ctx.fillStyle = isPeak ? accentText : cnt > 0 ? (isLight ? '#8fdfcf' : '#35544c') : barInactive;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = labelColor;
    ctx.font = `600 13px ${BODY_FONT}`;
    ctx.fillText(MONTHS_SHORT[i], bx + barW / 2, chartBottom + 20);
  });
  ctx.textAlign = 'left';

  if (peakCount > 0) {
    ctx.fillStyle = labelColor;
    ctx.font = `600 16px ${BODY_FONT}`;
    ctx.fillText(`Пик: ${MONTHS_NOM[peakIdx]}`, x4 + 26, dockY + 234);
    ctx.textAlign = 'right';
    ctx.fillStyle = accentText;
    ctx.font = `700 16px ${BODY_FONT}`;
    ctx.fillText(`${fmtNum(peakCount)} ${pluralRu(peakCount, 'кадр', 'кадра', 'кадров')}`, x4 + w4 - 26, dockY + 234);
    ctx.textAlign = 'left';
  }

  return await canvasToPngBlob(canvas);
}

// ============================================================================
// 2. WIDE D: Widescreen 4-Photo Strip Top + Info Panel Bottom (1920x1080)
// ============================================================================
export async function renderWideStripRecap(
  data: YearRecapPayload,
  opts: {
    theme: RecapTheme;
    stripPhotos: Array<RecapPhotoCandidate | null>;
  }
): Promise<Blob> {
  await ensureFontsReady();
  const W = 1920;
  const H = 1080;
  const isLight = opts.theme === 'light';
  const host = window.location.host || 'fyr.vtp.sh';

  const slots = [0, 1, 2, 3].map((i) => opts.stripPhotos[i] || data.candidatePhotos[i] || null);
  const chars = data.topCharacters.slice(0, 5);
  const [stripImgs, charImgs] = await Promise.all([
    Promise.all(slots.map((s) => loadImage(s?.mediumUrl))),
    Promise.all(chars.map((c) => loadImage(c.coverCropUrl))),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');

  const bg = isLight ? '#fbfefd' : '#0e1513';
  const cardBg = isLight ? '#e6f3ef' : '#1a211f';
  const primaryBg = '#006b5f';
  const primaryText = isLight ? '#006b5f' : '#82d5c7';
  const textColor = isLight ? '#161d1b' : '#eef5f2';
  const mutedColor = isLight ? '#3f4946' : '#9db3ac';
  const barBg = isLight ? '#c8e3db' : '#2b3835';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 32;
  const gap = 18;
  const innerW = W - pad * 2;
  const stripH = 612;

  const weights = [1.45, 1, 1.15, 0.95];
  const sumW = weights.reduce((a, b) => a + b, 0);
  const availW = innerW - gap * 3;
  const slotWidths = weights.map((w) => Math.round((availW * w) / sumW));
  slotWidths[3] = availW - slotWidths[0] - slotWidths[1] - slotWidths[2];

  let curX = pad;
  for (let i = 0; i < 4; i += 1) {
    const sw = slotWidths[i];
    const img = stripImgs[i];
    ctx.save();
    drawRoundedRect(ctx, curX, pad, sw, stripH, 34);
    ctx.fillStyle = cardBg;
    ctx.fill();
    if (img) {
      ctx.clip();
      drawCoverImage(ctx, img, curX, pad, sw, stripH, 0.4);
    }
    ctx.restore();

    if (i === 0) {
      const bx = curX + 24;
      const bw = 360;
      const bh = 196;
      const by = pad + stripH - bh - 24;
      drawRoundedRect(ctx, bx, by, bw, bh, 30);
      ctx.fillStyle = 'rgba(0, 107, 95, 0.94)';
      ctx.fill();

      drawRoundedRect(ctx, bx + 24, by + 22, 142, 34, 17);
      ctx.fillStyle = '#82d5c7';
      ctx.fill();
      ctx.fillStyle = '#003731';
      ctx.font = `700 14px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ИТОГИ ГОДА', bx + 24 + 71, by + 40);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 84px ${DISPLAY_FONT}`;
      ctx.fillText(String(data.year), bx + 24, by + 140);

      ctx.fillStyle = '#d2ebe5';
      ctx.font = `500 19px ${BODY_FONT}`;
      ctx.fillText(truncateToWidth(ctx, data.displayName || 'Фыр Фыр', bw - 52), bx + 26, by + 174);
    }

    // Top-right corner of 4th photo: clean link pill (photos 2, 3, 4 have zero EXIF clutter)
    if (i === 3) {
      drawLinkPill(ctx, curX + sw - 18, pad + 18, host, 40, 17);
    }

    curX += sw + gap;
  }

  // Bottom Unified Info Strip (3 panels)
  const infoY = pad + stripH + 22;
  const infoH = H - infoY - pad;
  const col1W = Math.round(innerW * 0.285);
  const col2W = Math.round(innerW * 0.415);
  const col3W = innerW - col1W - col2W - gap * 2;

  // Panel 1: 2x2 KPI Grid (pure numerals in Unbounded, clean Russian labels in Roboto)
  const kpiGap = 14;
  const kw = Math.floor((col1W - kpiGap) / 2);
  const kh = Math.floor((infoH - kpiGap) / 2);
  const walksVal = data.walksCount || data.albumsCount;
  const kpiItems: Array<{ v: string; l: string; primary?: boolean }> = [
    { v: fmtNum(data.totalPhotos), l: pluralRu(data.totalPhotos, 'кадр', 'кадра', 'кадров'), primary: true },
    { v: fmtNum(data.charactersCount), l: pluralRu(data.charactersCount, 'герой', 'героя', 'героев') },
    { v: fmtNum(walksVal), l: pluralRu(walksVal, 'прогулка', 'прогулки', 'прогулок') },
    { v: fmtNum(data.shootingDays), l: pluralRu(data.shootingDays, 'день съёмок', 'дня съёмок', 'дней съёмок') },
  ];

  kpiItems.forEach((it, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const kx = pad + col * (kw + kpiGap);
    const ky = infoY + row * (kh + kpiGap);
    drawRoundedRect(ctx, kx, ky, kw, kh, 28);
    ctx.fillStyle = it.primary ? primaryBg : cardBg;
    ctx.fill();

    ctx.fillStyle = it.primary ? '#ffffff' : textColor;
    const fittedVal = fitText(ctx, it.v, kw - 44, DISPLAY_FONT, 700, 40, 26);
    ctx.fillText(fittedVal, kx + 24, ky + kh / 2 + 4);

    ctx.fillStyle = it.primary ? '#d2ebe5' : mutedColor;
    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillText(truncateToWidth(ctx, it.l, kw - 44), kx + 24, ky + kh / 2 + 34);
  });

  // Panel 2: Top 5 Characters in M3 Shapes + named duo in header
  const p2x = pad + col1W + gap;
  drawRoundedRect(ctx, p2x, infoY, col2W, infoH, 32);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.fillStyle = mutedColor;
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('ГЛАВНЫЕ ГЕРОИ ГОДА', p2x + 28, infoY + 42);
  if (data.topDuo) {
    ctx.textAlign = 'right';
    ctx.fillStyle = primaryText;
    ctx.font = `600 15px ${BODY_FONT}`;
    const duoLabel = `Дуэт: ${data.topDuo.nameA} и ${data.topDuo.nameB} · ${data.topDuo.sharedCount} фото`;
    ctx.fillText(truncateToWidth(ctx, duoLabel, col2W - 270), p2x + col2W - 28, infoY + 42);
    ctx.textAlign = 'left';
  }

  if (chars.length > 0) {
    const slotW = (col2W - 48) / chars.length;
    chars.forEach((ch, idx) => {
      const cx = p2x + 24 + idx * slotW + slotW / 2;
      const cy = infoY + 162;
      drawShapedAvatar(ctx, CHAR_SHAPES[idx % CHAR_SHAPES.length], cx, cy, 126, charImgs[idx], isLight ? '#cde5de' : '#25312d');
      ctx.textAlign = 'center';
      ctx.fillStyle = textColor;
      ctx.font = `700 18px ${BODY_FONT}`;
      ctx.fillText(truncateToWidth(ctx, ch.name, slotW - 10), cx, infoY + 266);
      ctx.fillStyle = primaryText;
      ctx.font = `600 16px ${BODY_FONT}`;
      ctx.fillText(`${ch.photoCount} фото`, cx, infoY + 292);
    });
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = mutedColor;
    ctx.font = `500 20px ${BODY_FONT}`;
    ctx.fillText('Пока нет отмеченных героев за этот год', p2x + 28, infoY + infoH / 2);
  }

  // Panel 3: By Months + clean camera/lens + fixed pluralization on record day
  const p3x = p2x + col2W + gap;
  drawRoundedRect(ctx, p3x, infoY, col3W, infoH, 32);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.fillStyle = mutedColor;
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('ПО МЕСЯЦАМ', p3x + 28, infoY + 42);
  const camShort = formatCameraShort(data.topCamera);
  if (camShort) {
    ctx.textAlign = 'right';
    ctx.fillStyle = primaryText;
    ctx.font = `600 15px ${BODY_FONT}`;
    ctx.fillText(truncateToWidth(ctx, camShort, col3W - 190), p3x + col3W - 28, infoY + 42);
    ctx.textAlign = 'left';
  }

  const counts = data.monthlyCounts.length === 12 ? data.monthlyCounts : Array.from({ length: 12 }, () => 0);
  const maxMonth = Math.max(1, ...counts);
  const chartX = p3x + 28;
  const chartW = col3W - 56;
  const barGap = 8;
  const barW = Math.floor((chartW - barGap * 11) / 12);
  const chartBottom = infoY + infoH - 96;
  const chartMaxH = infoH - 180;

  counts.forEach((cnt, i) => {
    const bh = cnt > 0 ? Math.max(14, Math.round((cnt / maxMonth) * chartMaxH)) : 10;
    const bx = chartX + i * (barW + barGap);
    const by = chartBottom - bh;
    const isPeak = cnt > 0 && cnt === maxMonth;
    drawRoundedRect(ctx, bx, by, barW, bh, 8);
    ctx.fillStyle = isPeak ? primaryText : cnt > 0 ? (isLight ? '#8fdfcf' : '#35544c') : barBg;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = mutedColor;
    ctx.font = `600 14px ${BODY_FONT}`;
    ctx.fillText(MONTHS_SHORT[i], bx + barW / 2, chartBottom + 24);
  });
  ctx.textAlign = 'left';

  const lensShort = formatLensShort(data.topLens) || 'Фотоархив';
  const rightFact =
    data.maxPhotosInDay > 0
      ? `Рекорд дня: ${fmtNum(data.maxPhotosInDay)} ${pluralRu(data.maxPhotosInDay, 'кадр', 'кадра', 'кадров')}`
      : `${fmtNum(walksVal)} ${pluralRu(walksVal, 'прогулка', 'прогулки', 'прогулок')}`;

  ctx.font = `600 16px ${BODY_FONT}`;
  const rightW = ctx.measureText(rightFact).width;
  const leftMaxW = Math.max(120, col3W - 56 - rightW - 18);

  ctx.fillStyle = textColor;
  ctx.fillText(truncateToWidth(ctx, lensShort, leftMaxW), p3x + 28, infoY + infoH - 28);
  ctx.textAlign = 'right';
  ctx.fillStyle = primaryText;
  ctx.font = `700 16px ${BODY_FONT}`;
  ctx.fillText(rightFact, p3x + col3W - 28, infoY + infoH - 28);
  ctx.textAlign = 'left';

  return await canvasToPngBlob(canvas);
}

// ============================================================================
// 3. VARIANT 2: Personal Character Year Card (1080x1350, 4:5)
// ============================================================================
export async function renderCharacterRecap(
  data: CharacterYearRecapPayload,
  opts: {
    theme: RecapTheme;
    fanPhotos: Array<RecapPhotoCandidate | null>;
  }
): Promise<Blob> {
  await ensureFontsReady();
  const W = 1080;
  const H = 1350;
  const isLight = opts.theme === 'light';
  const host = window.location.host || 'fyr.vtp.sh';

  const slots = [0, 1, 2].map(
    (i) => opts.fanPhotos[i] || data.candidatePhotos[i % Math.max(1, data.candidatePhotos.length)] || null
  );
  const [avatarImg, partnerImg, ...fanImgs] = await Promise.all([
    loadImage(data.coverCropUrl),
    loadImage(data.topPartner?.coverCropUrl),
    ...slots.map((s) => loadImage(s?.mediumUrl)),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');

  const bg = isLight ? '#fbfefd' : '#121a18';
  const cardBg = isLight ? '#e6f3ef' : '#1d2724';
  const partnerBg = isLight ? '#dcefe9' : '#1d2724';
  const textColor = isLight ? '#161d1b' : '#eef5f2';
  const mutedColor = isLight ? '#3f4946' : '#9db3ac';
  const accent = isLight ? '#006b5f' : '#82d5c7';
  const accentOn = isLight ? '#ffffff' : '#003731';
  const pillBg = isLight ? '#d0e8e1' : '#23332f';
  const pillText = isLight ? '#05201c' : '#82d5c7';
  const ringColor = isLight ? '#fbfefd' : '#121a18';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 54;

  // Header: year on left, link in top-right (replaces old "ФЫР")
  ctx.fillStyle = accent;
  ctx.font = `700 22px ${BODY_FONT}`;
  ctx.fillText(`${data.year} · ИТОГИ ГОДА`, pad, pad + 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = mutedColor;
  ctx.font = `600 22px ${BODY_FONT}`;
  ctx.fillText(host, W - pad, pad + 26);
  ctx.textAlign = 'left';

  // Character Hero Row (Shaped Portrait + Rank Badge + Name)
  const avatarSize = 250;
  const avatarCx = pad + avatarSize / 2;
  const avatarCy = pad + 82 + avatarSize / 2;
  const shapeName = CHAR_SHAPES[(Math.max(1, data.rank) - 1) % CHAR_SHAPES.length];
  drawShapedAvatar(ctx, shapeName, avatarCx, avatarCy, avatarSize, avatarImg, cardBg);

  const badgeCx = avatarCx + avatarSize * 0.37;
  const badgeCy = avatarCy + avatarSize * 0.36;
  ctx.save();
  traceShapePath(ctx, 'verySunny', badgeCx, badgeCy, 92);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accentOn;
  ctx.font = `700 28px ${DISPLAY_FONT}`;
  ctx.fillText(`#${data.rank}`, badgeCx, badgeCy + 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const infoX = pad + avatarSize + 40;
  const maxNameW = W - infoX - pad;

  // Fit character name smoothly without horizontal squishing
  ctx.fillStyle = textColor;
  const fittedName = fitText(ctx, data.name, maxNameW, DISPLAY_FONT, 700, 52, 32);
  ctx.fillText(fittedName, infoX, avatarCy - 18);

  // Human-readable date range subtitle
  let subLine = `В архиве за ${data.year} год`;
  if (data.firstDate && data.lastDate) {
    const d1 = new Date(data.firstDate);
    const d2 = new Date(data.lastDate);
    if (!Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())) {
      const m1 = d1.getMonth();
      const m2 = d2.getMonth();
      if (m1 === m2) subLine = `В кадре в ${MONTHS_PREP[m1]} ${data.year}`;
      else subLine = `В кадре с ${MONTHS_GEN[m1]} по ${MONTHS_NOM[m2]}`;
    }
  }
  ctx.fillStyle = mutedColor;
  ctx.font = `500 26px ${BODY_FONT}`;
  ctx.fillText(truncateToWidth(ctx, subLine, maxNameW), infoX, avatarCy + 28);

  // Clean, un-squished pill under subtitle
  let pillLabel: string;
  if (data.rank <= 3 && data.peakMonth !== null) {
    pillLabel = `Топ-${data.rank} года · пик в ${MONTHS_PREP[data.peakMonth]}`;
  } else if (data.rank <= 10) {
    pillLabel = `Топ-${data.rank} года`;
  } else if (data.peakMonth !== null) {
    pillLabel = `#${data.rank} из ${data.totalCharacters} · пик в ${MONTHS_PREP[data.peakMonth]}`;
  } else {
    pillLabel = `#${data.rank} из ${data.totalCharacters} героев`;
  }

  ctx.font = `600 21px ${BODY_FONT}`;
  const fittedPill = truncateToWidth(ctx, pillLabel, maxNameW - 40);
  const pw = Math.ceil(ctx.measureText(fittedPill).width + 40);
  drawRoundedRect(ctx, infoX, avatarCy + 52, pw, 46, 23);
  ctx.fillStyle = pillBg;
  ctx.fill();
  ctx.fillStyle = pillText;
  ctx.textBaseline = 'middle';
  ctx.fillText(fittedPill, infoX + 20, avatarCy + 76);
  ctx.textBaseline = 'alphabetic';

  // 3-Photo Tilted Fan (fx-fan style)
  const fanCy = 668;
  const drawFanPhoto = (
    img: HTMLImageElement | null,
    cx: number,
    cy: number,
    w: number,
    h: number,
    deg: number
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.shadowColor = isLight ? 'rgba(0, 40, 35, 0.18)' : 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 38);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.shadowColor = 'transparent';

    if (img) {
      ctx.save();
      drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 38);
      ctx.clip();
      drawCoverImage(ctx, img, -w / 2, -h / 2, w, h, 0.35);
      ctx.restore();
    }

    drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 38);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.restore();
  };

  drawFanPhoto(fanImgs[0], W / 2 - 230, fanCy + 12, 330, 370, -7);
  drawFanPhoto(fanImgs[2], W / 2 + 230, fanCy + 12, 330, 370, 7);
  drawFanPhoto(fanImgs[1] || fanImgs[0], W / 2, fanCy - 8, 396, 424, 0);

  // 3 Tonal Stat Chips (replaced useless focal length with meaningful personal stat!)
  const chipY = 950;
  const chipH = 158;
  const chipGap = 20;
  const chipW = Math.floor((W - pad * 2 - chipGap * 2) / 3);

  let thirdStat: [string, string];
  if (data.uniqueNeighbors >= 2) {
    thirdStat = [
      fmtNum(data.uniqueNeighbors),
      pluralRu(data.uniqueNeighbors, 'герой рядом', 'героя рядом', 'героев рядом'),
    ];
  } else if (data.likesCount >= 3) {
    thirdStat = [fmtNum(data.likesCount), pluralRu(data.likesCount, 'лайк', 'лайка', 'лайков')];
  } else if (data.maxPhotosInDay >= 2) {
    thirdStat = [fmtNum(data.maxPhotosInDay), 'рекорд за день'];
  } else {
    thirdStat = [`${data.sharePercent}%`, 'всех кадров'];
  }

  const walksNum = Math.max(1, data.walksCount);
  const chips: Array<[string, string]> = [
    [fmtNum(data.photoCount), pluralRu(data.photoCount, 'кадр за год', 'кадра за год', 'кадров за год')],
    [fmtNum(walksNum), pluralRu(walksNum, 'встреча', 'встречи', 'встреч')],
    thirdStat,
  ];

  chips.forEach(([val, lbl], idx) => {
    const cx = pad + idx * (chipW + chipGap);
    drawRoundedRect(ctx, cx, chipY, chipW, chipH, 34);
    ctx.fillStyle = cardBg;
    ctx.fill();

    ctx.fillStyle = accent;
    const fittedVal = fitText(ctx, val, chipW - 56, DISPLAY_FONT, 700, 46, 30);
    ctx.fillText(fittedVal, cx + 28, chipY + 84);

    ctx.fillStyle = mutedColor;
    ctx.font = `500 22px ${BODY_FONT}`;
    ctx.fillText(truncateToWidth(ctx, lbl, chipW - 56), cx + 28, chipY + 124);
  });

  // Footer Partner Card (clean full width — link moved to top-right!)
  const footY = 1142;
  const footH = 154;
  drawRoundedRect(ctx, pad, footY, W - pad * 2, footH, 36);
  ctx.fillStyle = partnerBg;
  ctx.fill();

  if (data.topPartner) {
    drawShapedAvatar(ctx, 'flower', pad + 76, footY + footH / 2, 98, partnerImg, cardBg);

    const countText = fmtNum(data.topPartner.sharedCount);
    const countSub = pluralRu(data.topPartner.sharedCount, 'общий кадр', 'общих кадра', 'общих кадров');
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = `700 38px ${DISPLAY_FONT}`;
    ctx.fillText(countText, W - pad - 34, footY + 76);
    ctx.fillStyle = mutedColor;
    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillText(countSub, W - pad - 34, footY + 110);
    ctx.textAlign = 'left';

    const leftTextX = pad + 148;
    const maxPartnerW = W - pad * 2 - 148 - 220;
    ctx.fillStyle = accent;
    ctx.font = `700 17px ${BODY_FONT}`;
    ctx.fillText('ЧАЩЕ ВСЕГО РЯДОМ', leftTextX, footY + 60);
    ctx.fillStyle = textColor;
    ctx.font = `700 30px ${BODY_FONT}`;
    ctx.fillText(truncateToWidth(ctx, data.topPartner.name, maxPartnerW), leftTextX, footY + 104);
  } else {
    ctx.fillStyle = accent;
    ctx.font = `700 18px ${BODY_FONT}`;
    ctx.fillText('ЛИЧНЫЙ АРХИВ', pad + 36, footY + 60);
    ctx.fillStyle = textColor;
    ctx.font = `600 26px ${BODY_FONT}`;
    const fallbackText =
      data.peakMonth !== null
        ? `Больше всего кадров — в ${MONTHS_PREP[data.peakMonth]} ${data.year}`
        : `Все кадры за ${data.year} год`;
    ctx.fillText(truncateToWidth(ctx, fallbackText, W - pad * 2 - 72), pad + 36, footY + 104);
  }

  return await canvasToPngBlob(canvas);
}
