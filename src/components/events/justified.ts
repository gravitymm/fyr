export interface LayoutRow<T> {
  height: number;
  items: Array<{ item: T; index: number; width: number }>;
}

export const GAP = 8;

export function aspectOf(p: { width: number; height: number }): number {
  return p.width > 0 && p.height > 0 ? Math.min(2.6, Math.max(0.48, p.width / p.height)) : 4 / 3;
}

/** Ровные ряды: снимки в ряду одной высоты и занимают всю ширину. */
export function buildJustifiedRows<T extends { width: number; height: number }>(
  list: T[],
  containerWidth: number
): LayoutRow<T>[] {
  const safeWidth = Math.max(240, Math.floor(containerWidth));
  const isMobile = safeWidth < 520;
  const target = isMobile ? 176 : safeWidth < 960 ? 240 : 310;
  const minHeight = isMobile ? 112 : 170;
  const maxItems = isMobile ? 3 : safeWidth < 960 ? 4 : 6;

  const rows: LayoutRow<T>[] = [];
  let current: Array<{ item: T; index: number; aspect: number }> = [];
  let sum = 0;

  function flush(justify: boolean) {
    const available = Math.max(1, safeWidth - GAP * (current.length - 1));
    const exact = available / sum;
    const height = Math.round(Math.min(justify ? target * 1.4 : target, exact));
    const scale = justify ? exact : height;
    rows.push({
      height,
      items: current.map(({ item, index, aspect }) => ({ item, index, width: Math.floor(aspect * scale) })),
    });
    current = [];
    sum = 0;
  }

  list.forEach((item, index) => {
    const aspect = aspectOf(item);
    if (current.length > 0) {
      const nextHeight = (safeWidth - GAP * current.length) / (sum + aspect);
      const fill = (sum * target + GAP * (current.length - 1)) / safeWidth;
      if (current.length >= maxItems || (nextHeight < minHeight && fill >= 0.58)) flush(true);
    }
    current.push({ item, index, aspect });
    sum += aspect;
    if (sum * target + GAP * (current.length - 1) >= safeWidth) flush(true);
  });
  if (current.length > 0) {
    flush((sum * target + GAP * (current.length - 1)) / safeWidth >= 0.72);
  }
  return rows;
}
