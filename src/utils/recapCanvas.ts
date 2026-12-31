import type {
  CharacterYearRecapPayload,
  RecapPhotoCandidate,
  YearRecapPayload,
} from '../../shared/types';

export type WideRecapTemplate = 'backdrop' | 'strip';
export type RecapTheme = 'dark' | 'light';

const DISPLAY_FONT = "'Unbounded Variable', 'Roboto Variable', system-ui, sans-serif";
const BODY_FONT = "'Roboto Variable', system-ui, sans-serif";
const MONTHS_SHORT = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'];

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

// In-memory LRU image cache so switching/shuffling photos renders in <80ms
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
    document.fonts.load(`700 48px 'Unbounded Variable'`),
    document.fonts.load(`500 24px 'Roboto Variable'`),
    document.fonts.load(`700 24px 'Roboto Variable'`),
    document.fonts.ready,
  ]);
}

function fmtNum(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(n)));
}

function fmtShutter(sec: number): string {
  if (sec <= 0) return '—';
  if (sec < 1) return `${sec.toFixed(2)} с`;
  if (sec < 60) return `${sec.toFixed(1)} с`;
  return `${(sec / 60).toFixed(1)} мин`;
}

function truncateChars(str: string, max: number): string {
  const chars = Array.from((str || '').trim());
  if (chars.length <= max) return chars.join('');
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod100 = Math.abs(n) % 100;
  const mod10 = mod100 % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function formatMonthYearRu(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return `${months[d.getMonth()]} ${d.getFullYear()}`;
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

function photoCaption(p: RecapPhotoCandidate | undefined): string {
  if (!p) return '';
  if (p.subjectCount >= 4) return `${p.subjectCount} в кадре`;
  const parts = [p.focalLength, p.aperture].filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  if (p.iso) return `ISO ${p.iso}`;
  return p.title ? truncateChars(p.title, 18) : '';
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

  // Base fill
  ctx.fillStyle = isLight ? '#dcefe9' : '#0e1513';
  ctx.fillRect(0, 0, W, H);

  // Full-bleed hero photo
  if (heroImg) {
    drawCoverImage(ctx, heroImg, 0, 0, W, H, 0.34);
  }

  // Scrim for crisp readability over any photo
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

  // Top-left pill + giant year + subtitle
  const topLabel = `ИТОГИ ГОДА · ${(data.displayName || 'ФЫР').toUpperCase()}`;
  ctx.font = `700 18px ${DISPLAY_FONT}`;
  const pillW = Math.min(620, Math.ceil(ctx.measureText(topLabel).width + 44));
  drawRoundedRect(ctx, pad, pad, pillW, 46, 23);
  ctx.fillStyle = '#82d5c7';
  ctx.fill();
  ctx.fillStyle = '#003731';
  ctx.textBaseline = 'middle';
  ctx.fillText(topLabel, pad + 22, pad + 24);

  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 144px ${DISPLAY_FONT}`;
  ctx.fillText(String(data.year), pad, pad + 184);
  ctx.restore();

  const subtitleParts = [
    data.topCamera,
    data.topLens ? truncateChars(data.topLens, 30) : null,
    data.gigapixels > 0 ? `${data.gigapixels} гигапикселей` : null,
  ].filter(Boolean);
  ctx.fillStyle = '#eaf4f0';
  ctx.font = `500 25px ${BODY_FONT}`;
  ctx.fillText(subtitleParts.join(' · ') || 'Личный фотоархив', pad + 4, pad + 228);

  // Top-right verySunny stamp + domain pill
  const stampCx = W - pad - 82;
  const stampCy = pad + 82;
  ctx.save();
  traceShapePath(ctx, 'verySunny', stampCx, stampCy, 162);
  ctx.fillStyle = '#82d5c7';
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#003731';
  ctx.font = `700 36px ${DISPLAY_FONT}`;
  ctx.fillText(fmtNum(data.totalPhotos), stampCx, stampCy + 6);
  ctx.font = `700 16px ${BODY_FONT}`;
  ctx.fillText(pluralRu(data.totalPhotos, 'КАДР', 'КАДРА', 'КАДРОВ'), stampCx, stampCy + 30);

  const host = window.location.host || 'fyr.vtp.sh';
  ctx.font = `700 18px ${DISPLAY_FONT}`;
  const domW = Math.ceil(ctx.measureText(host).width + 36);
  drawRoundedRect(ctx, W - pad - domW, stampCy + 96, domW, 40, 20);
  ctx.fillStyle = 'rgba(14, 21, 19, 0.80)';
  ctx.fill();
  ctx.fillStyle = '#82d5c7';
  ctx.textBaseline = 'middle';
  ctx.fillText(host, W - pad - domW / 2, stampCy + 116);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Bottom HUD Dock (4 M3 islands)
  const dockH = 266;
  const dockY = H - pad - dockH;
  const gap = 18;
  const dockW = W - pad * 2;
  const w1 = Math.round(dockW * 0.235);
  const w2 = Math.round(dockW * 0.305);
  const w3 = Math.round(dockW * 0.23);
  const w4 = dockW - w1 - w2 - w3 - gap * 3;

  const islBg = isLight ? 'rgba(251, 254, 253, 0.93)' : 'rgba(20, 28, 26, 0.90)';
  const islAccentBg = isLight ? 'rgba(0, 107, 95, 0.95)' : 'rgba(0, 107, 95, 0.93)';
  const labelColor = isLight ? '#3f4946' : '#9db3ac';
  const textColor = isLight ? '#161d1b' : '#eef5f2';
  const accentText = isLight ? '#006b5f' : '#82d5c7';
  const barInactive = isLight ? '#cce4dc' : 'rgba(255, 255, 255, 0.18)';

  // Island 1: Scale KPIs
  const x1 = pad;
  drawRoundedRect(ctx, x1, dockY, w1, dockH, 34);
  ctx.fillStyle = islAccentBg;
  ctx.fill();
  ctx.fillStyle = '#d2ebe5';
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('МАСШТАБ ГОДА', x1 + 26, dockY + 38);

  const kpis: Array<[string, string]> = [
    [fmtNum(data.walksCount || data.albumsCount), pluralRu(data.walksCount || data.albumsCount, 'прогулка', 'прогулки', 'прогулок')],
    [fmtNum(data.charactersCount), pluralRu(data.charactersCount, 'персонаж', 'персонажа', 'персонажей')],
    [fmtShutter(data.totalShutterSec), 'затвора'],
    [fmtNum(data.maxPhotosInDay), 'макс / день'],
  ];
  kpis.forEach(([val, lbl], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const kx = x1 + 26 + col * ((w1 - 52) / 2);
    const ky = dockY + 104 + row * 92;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 32px ${DISPLAY_FONT}`;
    ctx.fillText(val, kx, ky);
    ctx.fillStyle = '#cfe2dc';
    ctx.font = `500 16px ${BODY_FONT}`;
    ctx.fillText(lbl, kx, ky + 26);
  });

  // Island 2: Top Characters in M3 Shapes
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
      ctx.fillText(truncateChars(ch.name, 10), cx, dockY + 206);
      ctx.fillStyle = accentText;
      ctx.font = `700 15px ${BODY_FONT}`;
      ctx.fillText(`${ch.photoCount} фото`, cx, dockY + 230);
    });
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = labelColor;
    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillText('Пока нет отмеченных персонажей', x2 + 26, dockY + 145);
  }

  // Island 3: Duo & Crowd
  const x3 = x2 + w2 + gap;
  drawRoundedRect(ctx, x3, dockY, w3, dockH, 34);
  ctx.fillStyle = islBg;
  ctx.fill();
  ctx.fillStyle = isLight ? '#436278' : '#accae5';
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText(data.topDuo ? 'ДУЭТ И МАССОВКА' : 'РЕКОРДЫ ГОДА', x3 + 26, dockY + 38);

  if (data.topDuo) {
    const thumbSize = 104;
    const tx = x3 + 26;
    const ty = dockY + 78;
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
    ctx.font = `700 20px ${DISPLAY_FONT}`;
    ctx.fillText(truncateChars(`${data.topDuo.nameA} +`, 12), textX, ty + 30, maxW);
    ctx.fillText(truncateChars(data.topDuo.nameB, 12), textX, ty + 58, maxW);
    ctx.fillStyle = labelColor;
    ctx.font = `500 16px ${BODY_FONT}`;
    ctx.fillText(`${data.topDuo.sharedCount} общих кадров`, textX, ty + 90, maxW);

    if (data.crowdPhoto) {
      ctx.fillStyle = accentText;
      ctx.font = `700 17px ${BODY_FONT}`;
      ctx.fillText(`Рекорд: ${data.crowdPhoto.count} в одном кадре`, x3 + 26, dockY + 228);
    }
  } else {
    ctx.fillStyle = textColor;
    ctx.font = `700 30px ${DISPLAY_FONT}`;
    ctx.fillText(data.crowdPhoto ? `${data.crowdPhoto.count} в кадре` : `${data.gigapixels} ГП`, x3 + 26, dockY + 126);
    ctx.fillStyle = labelColor;
    ctx.font = `500 17px ${BODY_FONT}`;
    ctx.fillText(data.crowdPhoto ? 'Самый плотный снимок года' : 'Суммарный объём архива', x3 + 26, dockY + 162);
    if (data.fastestShutter) {
      ctx.fillStyle = accentText;
      ctx.font = `700 17px ${BODY_FONT}`;
      ctx.fillText(`Выдержка до ${data.fastestShutter}`, x3 + 26, dockY + 222);
    }
  }

  // Island 4: Monthly Rhythm & Optics
  const x4 = x3 + w3 + gap;
  drawRoundedRect(ctx, x4, dockY, w4, dockH, 34);
  ctx.fillStyle = islBg;
  ctx.fill();
  ctx.fillStyle = labelColor;
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('РИТМ И ОПТИКА', x4 + 26, dockY + 38);

  const counts = data.monthlyCounts.length === 12 ? data.monthlyCounts : Array.from({ length: 12 }, () => 0);
  const maxMonth = Math.max(1, ...counts);
  const chartX = x4 + 26;
  const chartW = w4 - 52;
  const barGap = 7;
  const barW = Math.floor((chartW - barGap * 11) / 12);
  const chartBottom = dockY + 190;
  const chartMaxH = 114;

  counts.forEach((cnt, i) => {
    const bh = cnt > 0 ? Math.max(12, Math.round((cnt / maxMonth) * chartMaxH)) : 8;
    const bx = chartX + i * (barW + barGap);
    const by = chartBottom - bh;
    const isPeak = cnt > 0 && cnt === maxMonth;
    drawRoundedRect(ctx, bx, by, barW, bh, 7);
    ctx.fillStyle = isPeak ? accentText : cnt > 0 ? (isLight ? '#8fdfcf' : '#35544c') : barInactive;
    ctx.fill();
  });

  const opticsLeft = [data.topAperture, data.fastestShutter].filter(Boolean).join(' · ') || 'EXIF';
  const opticsRight = data.maxIso ? `ISO max ${data.maxIso}` : `${data.gigapixels} ГП`;
  ctx.fillStyle = labelColor;
  ctx.font = `600 16px ${BODY_FONT}`;
  ctx.fillText(opticsLeft, x4 + 26, dockY + 232);
  ctx.textAlign = 'right';
  ctx.fillStyle = accentText;
  ctx.font = `700 16px ${BODY_FONT}`;
  ctx.fillText(opticsRight, x4 + w4 - 26, dockY + 232);
  ctx.textAlign = 'left';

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

  // Theme tokens matching src/index.css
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

  // Top 4-photo strip with rhythm weights [1.45, 1, 1.15, 0.95]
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
      // Year title M3 card anchored bottom-left of first wide frame
      const bx = curX + 24;
      const bw = 376;
      const bh = 200;
      const by = pad + stripH - bh - 24;
      drawRoundedRect(ctx, bx, by, bw, bh, 30);
      ctx.fillStyle = 'rgba(0, 107, 95, 0.94)';
      ctx.fill();

      drawRoundedRect(ctx, bx + 24, by + 22, 166, 36, 18);
      ctx.fillStyle = '#82d5c7';
      ctx.fill();
      ctx.fillStyle = '#003731';
      ctx.font = `700 14px ${DISPLAY_FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText('ИТОГИ ГОДА', bx + 42, by + 40);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 84px ${DISPLAY_FONT}`;
      ctx.fillText(String(data.year), bx + 24, by + 144);

      const host = window.location.host || 'fyr.vtp.sh';
      ctx.fillStyle = '#d2ebe5';
      ctx.font = `500 19px ${BODY_FONT}`;
      ctx.fillText(`${truncateChars(data.displayName, 16)} · ${host}`, bx + 26, by + 178);
    } else {
      const cap = photoCaption(slots[i] || undefined);
      if (cap) {
        ctx.font = `700 16px ${BODY_FONT}`;
        const cw = Math.ceil(ctx.measureText(cap).width + 32);
        const cx = curX + sw - cw - 16;
        const cy = pad + stripH - 52;
        drawRoundedRect(ctx, cx, cy, cw, 38, 19);
        ctx.fillStyle = isLight ? 'rgba(251, 254, 253, 0.90)' : 'rgba(14, 21, 19, 0.86)';
        ctx.fill();
        ctx.fillStyle = textColor;
        ctx.textBaseline = 'middle';
        ctx.fillText(cap, cx + 16, cy + 20);
        ctx.textBaseline = 'alphabetic';
      }
    }

    curX += sw + gap;
  }

  // Bottom Unified Info Strip (3 panels)
  const infoY = pad + stripH + 22;
  const infoH = H - infoY - pad;
  const col1W = Math.round(innerW * 0.285);
  const col2W = Math.round(innerW * 0.415);
  const col3W = innerW - col1W - col2W - gap * 2;

  // Panel 1: 2x2 KPI Grid
  const kpiGap = 14;
  const kw = Math.floor((col1W - kpiGap) / 2);
  const kh = Math.floor((infoH - kpiGap) / 2);
  const kpiItems: Array<{ v: string; l: string; primary?: boolean }> = [
    { v: fmtNum(data.totalPhotos), l: pluralRu(data.totalPhotos, 'снимок', 'снимка', 'снимков'), primary: true },
    { v: fmtNum(data.charactersCount), l: pluralRu(data.charactersCount, 'персонаж', 'персонажа', 'персонажей') },
    { v: `${data.gigapixels} ГП`, l: 'объём архива' },
    { v: fmtShutter(data.totalShutterSec), l: 'затвора' },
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
    ctx.font = `700 40px ${DISPLAY_FONT}`;
    ctx.fillText(it.v, kx + 24, ky + kh / 2 + 4);

    ctx.fillStyle = it.primary ? '#d2ebe5' : mutedColor;
    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillText(it.l, kx + 24, ky + kh / 2 + 34);
  });

  // Panel 2: Top 5 Characters in M3 Shapes
  const p2x = pad + col1W + gap;
  drawRoundedRect(ctx, p2x, infoY, col2W, infoH, 32);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.fillStyle = mutedColor;
  ctx.font = `700 16px ${BODY_FONT}`;
  ctx.fillText('ГЛАВНЫЕ ГЕРОИ ГОДА', p2x + 28, infoY + 42);
  if (data.topDuo) {
    ctx.textAlign = 'right';
    ctx.fillStyle = primaryText;
    ctx.font = `700 16px ${BODY_FONT}`;
    ctx.fillText(`Дуэт: ${data.topDuo.sharedCount} общих фото`, p2x + col2W - 28, infoY + 42);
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
      ctx.fillText(truncateChars(ch.name, 11), cx, infoY + 266);
      ctx.fillStyle = primaryText;
      ctx.font = `700 17px ${BODY_FONT}`;
      ctx.fillText(`${ch.photoCount}`, cx, infoY + 294);
    });
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = mutedColor;
    ctx.font = `500 20px ${BODY_FONT}`;
    ctx.fillText('Пока нет отмеченных персонажей за этот год', p2x + 28, infoY + infoH / 2);
  }

  // Panel 3: Monthly Rhythm & Gear
  const p3x = p2x + col2W + gap;
  drawRoundedRect(ctx, p3x, infoY, col3W, infoH, 32);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.fillStyle = mutedColor;
  ctx.font = `700 16px ${BODY_FONT}`;
  ctx.fillText('РИТМ И ТЕХНИКА', p3x + 28, infoY + 42);
  if (data.topCamera) {
    ctx.textAlign = 'right';
    ctx.fillStyle = primaryText;
    ctx.font = `700 16px ${BODY_FONT}`;
    ctx.fillText(truncateChars(data.topCamera, 20), p3x + col3W - 28, infoY + 42);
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

  ctx.fillStyle = textColor;
  ctx.font = `600 17px ${BODY_FONT}`;
  ctx.fillText(data.topLens ? truncateChars(data.topLens, 24) : 'Фотоархив', p3x + 28, infoY + infoH - 28);
  ctx.textAlign = 'right';
  ctx.fillStyle = primaryText;
  ctx.font = `700 17px ${BODY_FONT}`;
  const rightFact = data.maxPhotosInDay > 0 ? `${data.maxPhotosInDay} кадра / день` : `${data.walksCount} прогулок`;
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

  const slots = [0, 1, 2].map((i) => opts.fanPhotos[i] || data.candidatePhotos[i % Math.max(1, data.candidatePhotos.length)] || null);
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

  // Header
  ctx.fillStyle = accent;
  ctx.font = `700 22px ${BODY_FONT}`;
  ctx.fillText(`${data.year} · В ОБЪЕКТИВЕ ФЫРА`, pad, pad + 26);

  ctx.textAlign = 'right';
  ctx.font = `700 26px ${DISPLAY_FONT}`;
  ctx.fillText((data.siteName || 'фыр').toUpperCase(), W - pad, pad + 28);
  ctx.textAlign = 'left';

  // Character Hero Row (Shaped Portrait + Rank Badge + Name)
  const avatarSize = 250;
  const avatarCx = pad + avatarSize / 2;
  const avatarCy = pad + 82 + avatarSize / 2;
  const shapeName = CHAR_SHAPES[(Math.max(1, data.rank) - 1) % CHAR_SHAPES.length];
  drawShapedAvatar(ctx, shapeName, avatarCx, avatarCy, avatarSize, avatarImg, cardBg);

  // Rank verySunny badge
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
  ctx.fillStyle = textColor;
  ctx.font = `700 54px ${DISPLAY_FONT}`;
  ctx.fillText(truncateChars(data.name, 16), infoX, avatarCy - 18, maxNameW);

  const shareN = data.photoCount > 0 ? Math.max(1, Math.round(data.totalYearPhotos / data.photoCount)) : 0;
  const dateRange =
    data.firstDate && data.lastDate
      ? formatMonthYearRu(data.firstDate) === formatMonthYearRu(data.lastDate)
        ? `Встречались · ${formatMonthYearRu(data.firstDate)}`
        : `${formatMonthYearRu(data.firstDate)} — ${formatMonthYearRu(data.lastDate)}`
      : '';
  const subLine = shareN > 0 && shareN <= 50 ? `В каждом ${shareN}-м кадре года` : dateRange || `В архиве за ${data.year} год`;
  ctx.fillStyle = mutedColor;
  ctx.font = `500 26px ${BODY_FONT}`;
  ctx.fillText(subLine, infoX, avatarCy + 28, maxNameW);

  const pillLabel =
    data.uniqueNeighbors >= 2
      ? `Топ-${data.rank} из ${data.totalCharacters} · ${data.uniqueNeighbors} соседей по кадру`
      : `Топ-${data.rank} из ${data.totalCharacters} персонажей`;
  ctx.font = `600 22px ${BODY_FONT}`;
  const pw = Math.min(maxNameW, Math.ceil(ctx.measureText(pillLabel).width + 38));
  drawRoundedRect(ctx, infoX, avatarCy + 52, pw, 46, 23);
  ctx.fillStyle = pillBg;
  ctx.fill();
  ctx.fillStyle = pillText;
  ctx.textBaseline = 'middle';
  ctx.fillText(pillLabel, infoX + 19, avatarCy + 76, pw - 38);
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

  // 3 Tonal Stat Chips
  const chipY = 950;
  const chipH = 158;
  const chipGap = 20;
  const chipW = Math.floor((W - pad * 2 - chipGap * 2) / 3);
  const thirdStat: [string, string] = data.topFocal
    ? [data.topFocal, 'главный план']
    : data.topAperture
      ? [data.topAperture, 'диафрагма']
      : [fmtNum(data.uniqueNeighbors), 'вместе в кадре'];

  const chips: Array<[string, string]> = [
    [fmtNum(data.photoCount), pluralRu(data.photoCount, 'кадр за год', 'кадра за год', 'кадров за год')],
    [fmtNum(Math.max(1, data.walksCount)), pluralRu(Math.max(1, data.walksCount), 'прогулка', 'прогулки', 'прогулок')],
    thirdStat,
  ];

  chips.forEach(([val, lbl], idx) => {
    const cx = pad + idx * (chipW + chipGap);
    drawRoundedRect(ctx, cx, chipY, chipW, chipH, 34);
    ctx.fillStyle = cardBg;
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.font = `700 46px ${DISPLAY_FONT}`;
    ctx.fillText(val, cx + 28, chipY + 84, chipW - 56);

    ctx.fillStyle = mutedColor;
    ctx.font = `500 22px ${BODY_FONT}`;
    ctx.fillText(lbl, cx + 28, chipY + 124, chipW - 56);
  });

  // Footer Partner Card
  const footY = 1142;
  const footH = 154;
  drawRoundedRect(ctx, pad, footY, W - pad * 2, footH, 36);
  ctx.fillStyle = partnerBg;
  ctx.fill();

  if (data.topPartner) {
    drawShapedAvatar(ctx, 'flower', pad + 72, footY + footH / 2, 96, partnerImg, cardBg);
    ctx.fillStyle = accent;
    ctx.font = `700 18px ${BODY_FONT}`;
    ctx.fillText('ЧАЩЕ ВСЕГО РЯДОМ В КАДРЕ', pad + 140, footY + 62);
    ctx.fillStyle = textColor;
    ctx.font = `700 28px ${BODY_FONT}`;
    ctx.fillText(
      `${truncateChars(data.topPartner.name, 18)} · ${data.topPartner.sharedCount} ${pluralRu(data.topPartner.sharedCount, 'общее фото', 'общих фото', 'общих фото')}`,
      pad + 140,
      footY + 104
    );
  } else {
    ctx.fillStyle = accent;
    ctx.font = `700 18px ${BODY_FONT}`;
    ctx.fillText('ЛИЧНЫЙ АРХИВ ГОДА', pad + 34, footY + 62);
    ctx.fillStyle = textColor;
    ctx.font = `600 26px ${BODY_FONT}`;
    ctx.fillText(dateRange || `Все кадры за ${data.year} год`, pad + 34, footY + 104);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = mutedColor;
  ctx.font = `700 22px ${DISPLAY_FONT}`;
  ctx.fillText(window.location.host || 'fyr.vtp.sh', W - pad - 32, footY + footH / 2 + 8);
  ctx.textAlign = 'left';

  return await canvasToPngBlob(canvas);
}
