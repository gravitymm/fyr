export const pill =
  'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full text-sm font-medium cursor-pointer whitespace-nowrap';
export const pillLarge =
  'inline-flex items-center justify-center gap-2.5 h-14 px-6 rounded-full text-base font-medium cursor-pointer whitespace-nowrap';

export const filled = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
export const tonal = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
export const heroTone = { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' };
export const panel = { background: 'var(--md-surface-container-high)' };
export const panelInner = { background: 'var(--md-surface-container-highest)' };
export const sub = { color: 'var(--md-on-surface-variant)' };
/** Фоновые фигуры в цветной карточке. */
export const heroShade = 'var(--hero-shade, color-mix(in srgb, var(--md-on-primary-container) 12%, transparent))';

export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}
