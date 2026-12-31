import type { YearRecapPayload } from '../../shared/types';

const W = 1080;
const H = 1920;
const MONTHS_SHORT = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'];
const DISPLAY_FONT = "'Unbounded Variable', 'Roboto Variable', system-ui, sans-serif";
const BODY_FONT = "'Roboto Variable', system-ui, sans-serif";

function fmtNum(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(n)));
}

function truncateChars(str: string, max: number): string {
  const chars = Array.from((str || '').trim());
  if (chars.length <= max) return chars.join('');
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

async function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = new window.Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('image decode failed'));
        img.src = objUrl;
      });
      return img;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

export async function renderYearRecapCanvasBlob(data: YearRecapPayload): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  const [heroImg, ...charImgs] = await Promise.all([
    loadImage(data.heroPhotoUrl),
    ...data.topCharacters.slice(0, 5).map((c) => loadImage(c.coverCropUrl)),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');

  // Base background
  ctx.fillStyle = '#0e1513';
  ctx.fillRect(0, 0, W, H);

  // Subtle blurred hero backdrop at top
  if (heroImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, 860);
    ctx.clip();
    ctx.filter = 'blur(28px) brightness(0.38) saturate(0.85)';
    drawCoverImage(ctx, heroImg, -40, -40, W + 80, 920);
    ctx.restore();
  }

  // Vertical fade scrim
  const topFade = ctx.createLinearGradient(0, 0, 0, H);
  topFade.addColorStop(0, 'rgba(14, 21, 19, 0.30)');
  topFade.addColorStop(0.42, 'rgba(14, 21, 19, 0.94)');
  topFade.addColorStop(1, 'rgba(14, 21, 19, 1)');
  ctx.fillStyle = topFade;
  ctx.fillRect(0, 0, W, H);

  // Top Pill + Brand
  drawRoundedRect(ctx, 64, 72, 326, 60, 30);
  ctx.fillStyle = '#82d5c7';
  ctx.fill();

  ctx.fillStyle = '#003731';
  ctx.font = `700 23px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ИТОГИ ГОДА', 64 + 326 / 2, 72 + 31);

  ctx.fillStyle = '#9db3ac';
  ctx.font = `700 28px ${DISPLAY_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText((data.siteName || 'фыр').toUpperCase(), 1016, 103);

  // Big Year Display
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e6efec';
  ctx.font = `700 132px ${DISPLAY_FONT}`;
  ctx.fillText(String(data.year), 64, 266);

  const gearLine = [data.topCamera, data.topLens].filter(Boolean).join(' · ') || 'Фотоархив';
  ctx.fillStyle = '#a3b5af';
  ctx.font = `500 30px ${BODY_FONT}`;
  ctx.fillText(`${truncateChars(data.displayName, 26)} · ${truncateChars(gearLine, 42)}`, 64, 322);

  // 2x2 KPI Cards
  const cards: Array<{ x: number; y: number; value: string; label: string; accent?: boolean }> = [
    { x: 64, y: 374, value: fmtNum(data.totalPhotos), label: 'снимков в архиве', accent: true },
    { x: 552, y: 374, value: fmtNum(data.albumsCount), label: 'прогулок и альбомов' },
    { x: 64, y: 530, value: fmtNum(data.charactersCount), label: 'персонажей в кадре' },
    {
      x: 552,
      y: 530,
      value: fmtNum(data.totalLikes > 0 ? data.totalLikes : data.eventsCount),
      label: data.totalLikes > 0 ? 'лайков от гостей' : 'ивентов за год',
    },
  ];

  for (const c of cards) {
    drawRoundedRect(ctx, c.x, c.y, 464, 136, 34);
    if (c.accent) {
      const grad = ctx.createLinearGradient(c.x, c.y, c.x + 464, c.y + 136);
      grad.addColorStop(0, '#0c4f46');
      grad.addColorStop(1, '#12332e');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#2d7a6e';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#18211f';
      ctx.fill();
      ctx.strokeStyle = '#2a3734';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = c.accent ? '#82d5c7' : '#e6efec';
    ctx.font = `700 54px ${DISPLAY_FONT}`;
    ctx.fillText(c.value, c.x + 34, c.y + 72);

    ctx.fillStyle = c.accent ? '#d2ebe5' : '#9db3ac';
    ctx.font = `500 24px ${BODY_FONT}`;
    ctx.fillText(c.label, c.x + 34, c.y + 110);
  }

  // Hero Photo Card
  drawRoundedRect(ctx, 64, 692, 952, 356, 40);
  ctx.fillStyle = '#18211f';
  ctx.fill();
  ctx.strokeStyle = '#2a3734';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (heroImg) {
    ctx.save();
    drawRoundedRect(ctx, 78, 706, 924, 328, 30);
    ctx.clip();
    drawCoverImage(ctx, heroImg, 78, 706, 924, 328);
    ctx.restore();

    const badgeText =
      data.heroPhotoLikes > 0 ? `КАДР ГОДА · ${data.heroPhotoLikes} ЛАЙК.` : 'КАДР ГОДА';
    ctx.font = `700 20px ${DISPLAY_FONT}`;
    const badgeW = Math.min(540, Math.max(210, Math.ceil(ctx.measureText(badgeText).width + 52)));
    drawRoundedRect(ctx, 98, 726, badgeW, 50, 25);
    ctx.fillStyle = 'rgba(14, 21, 19, 0.80)';
    ctx.fill();

    ctx.fillStyle = '#82d5c7';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 98 + 26, 726 + 26);
    ctx.textBaseline = 'alphabetic';
  } else {
    ctx.fillStyle = '#9db3ac';
    ctx.font = `500 28px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`За ${data.year} год снято ${fmtNum(data.totalPhotos)} кадров`, W / 2, 878);
    ctx.textAlign = 'left';
  }

  // Top Characters Card
  const charCardTop = 1076;
  drawRoundedRect(ctx, 64, charCardTop, 952, 326, 40);
  ctx.fillStyle = '#18211f';
  ctx.fill();
  ctx.strokeStyle = '#2a3734';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#9db3ac';
  ctx.font = `700 22px ${DISPLAY_FONT}`;
  ctx.fillText('ЧАЩЕ ВСЕГО В КАДРЕ', 98, charCardTop + 50);

  const chars = data.topCharacters.slice(0, 5);
  if (chars.length > 0) {
    const slotW = Math.floor(904 / chars.length);
    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const cx = Math.round(88 + i * slotW + slotW / 2);
      const cy = charCardTop + 144;
      const r = 64;

      // Avatar circle backdrop + ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = '#24322f';
      ctx.fill();
      const img = charImgs[i];
      if (img) {
        ctx.clip();
        drawCoverImage(ctx, img, cx - r, cy - r, r * 2, r * 2);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#82d5c7';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#e6efec';
      ctx.font = `700 22px ${BODY_FONT}`;
      ctx.fillText(truncateChars(ch.name, 13), cx, charCardTop + 248);

      ctx.fillStyle = '#9db3ac';
      ctx.font = `500 19px ${BODY_FONT}`;
      ctx.fillText(`${ch.photoCount} фото`, cx, charCardTop + 278);
    }
    ctx.textAlign = 'left';
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9db3ac';
    ctx.font = `500 25px ${BODY_FONT}`;
    ctx.fillText(`Пока без отмеченных персонажей за ${data.year}`, W / 2, charCardTop + 186);
    ctx.textAlign = 'left';
  }

  // Monthly Shooting Rhythm Card
  const chartCardTop = 1430;
  drawRoundedRect(ctx, 64, chartCardTop, 952, 296, 40);
  ctx.fillStyle = '#18211f';
  ctx.fill();
  ctx.strokeStyle = '#2a3734';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#9db3ac';
  ctx.font = `700 22px ${DISPLAY_FONT}`;
  ctx.fillText('РИТМ СЪЁМОК ПО МЕСЯЦАМ', 98, chartCardTop + 50);

  const counts = data.monthlyCounts.length === 12 ? data.monthlyCounts : Array.from({ length: 12 }, () => 0);
  const maxMonth = Math.max(1, ...counts);
  const chartX = 94;
  const chartBottom = chartCardTop + 234;
  const chartMaxH = 142;
  const barGap = 14;
  const barW = Math.floor((892 - barGap * 11) / 12);

  for (let i = 0; i < 12; i += 1) {
    const cnt = counts[i] || 0;
    const bh = cnt > 0 ? Math.max(14, Math.round((cnt / maxMonth) * chartMaxH)) : 8;
    const bx = chartX + i * (barW + barGap);
    const by = chartBottom - bh;

    drawRoundedRect(ctx, bx, by, barW, bh, 12);
    ctx.fillStyle = cnt > 0 ? '#82d5c7' : '#25312e';
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9db3ac';
    ctx.font = `600 21px ${BODY_FONT}`;
    ctx.fillText(MONTHS_SHORT[i], bx + barW / 2, chartCardTop + 270);
  }
  ctx.textAlign = 'left';

  // Footer
  ctx.fillStyle = '#82d5c7';
  ctx.font = `700 28px ${DISPLAY_FONT}`;
  ctx.fillText(window.location.host || 'fyr.vtp.sh', 64, 1826);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#7f948e';
  ctx.font = `500 24px ${BODY_FONT}`;
  ctx.fillText(data.topLens ? truncateChars(data.topLens, 34) : 'Личный фотоархив', 1016, 1826);

  return await new Promise<Blob>((resolve, reject) => {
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
