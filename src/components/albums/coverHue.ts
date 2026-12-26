import { useLayoutEffect } from 'react';

const hues = new Map<string, number | null>();

/** Главный цвет картинки: оттенок, которого больше всего среди насыщенных точек. null, если картинка почти серая. */
function dominantHue(img: HTMLImageElement): number | null {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const lin = (v: number) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const BINS = 24;
  const bins = Array.from({ length: BINS }, () => ({ weight: 0, a: 0, b: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const r = lin(data[i]);
    const g = lin(data[i + 1]);
    const bl = lin(data[i + 2]);
    // Перевод в OKLab
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * bl);
    const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * bl);
    const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * bl);
    const a = 1.978 * l - 2.4286 * m + 0.4506 * s;
    const b = 0.0259 * l + 0.7828 * m - 0.8087 * s;
    const chroma = Math.hypot(a, b);
    // Снег, небо и тени цвета странице не дают
    if (chroma < 0.05) continue;
    const hue = (Math.atan2(b, a) * 180) / Math.PI;
    const bin = bins[Math.floor((((hue + 360) % 360) / 360) * BINS) % BINS];
    bin.weight += chroma;
    bin.a += a;
    bin.b += b;
  }
  // Соседние корзины складываем, чтобы цвет на границе не проигрывал
  let best = { weight: 0, a: 0, b: 0 };
  bins.forEach((bin, i) => {
    const around = [bins[(i + BINS - 1) % BINS], bin, bins[(i + 1) % BINS]];
    const sum = around.reduce((n, x) => ({ weight: n.weight + x.weight, a: n.a + x.a, b: n.b + x.b }));
    if (sum.weight > best.weight) best = sum;
  });
  if (best.weight < 2) return null;
  return Math.round(((Math.atan2(best.b, best.a) * 180) / Math.PI + 360) % 360);
}

/** Считает цвет обложки заранее, чтобы альбом раскрылся сразу в своём цвете. */
export function rememberHue(coverUrl: string | null, img: HTMLImageElement) {
  if (!coverUrl) return null;
  let hue = hues.get(coverUrl);
  if (hue === undefined) {
    try {
      hue = dominantHue(img);
    } catch {
      // Без доступа к точкам остаётся обычная палитра
      hue = null;
    }
    hues.set(coverUrl, hue);
  }
  return hue;
}

/** Красит страницу альбома в цвет обложки: ставит --album-hue, остальное считает albums.css. */
export function useCoverHue(coverUrl: string | null) {
  useLayoutEffect(() => {
    if (!coverUrl) return;
    const root = document.documentElement;
    const paint = (hue: number | null) => {
      if (hue !== null) root.style.setProperty('--album-hue', String(hue));
    };
    let img: HTMLImageElement | null = null;
    const known = hues.get(coverUrl);
    if (known !== undefined) {
      root.style.transition = 'none';
      paint(known);
      getComputedStyle(root).getPropertyValue('--album-hue');
      root.style.transition = '';
    } else {
      const loading = (img = new Image());
      loading.onload = () => paint(rememberHue(coverUrl, loading));
      loading.src = coverUrl;
    }
    return () => {
      if (img) img.onload = null;
      root.style.removeProperty('--album-hue');
    };
  }, [coverUrl]);
}
