import type { ReactNode } from 'react';
import { X } from './icons';
import { SpinPortrait } from './shapes';

export const panel = { background: 'var(--md-surface-container)' };
export const tonal = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
export const filled = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
export const hero = { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' };
export const pill =
  'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full text-sm font-medium cursor-pointer whitespace-nowrap';
export const iconBtn = 'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0';

export const toMedium = (url: string) => url.replace('/api/media/thumb/', '/api/media/medium/');

export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

/** Connected button group из Material 3. */
export function Segmented<T extends string>({
  value,
  items,
  onChange,
  label,
}: {
  value: T;
  items: ReadonlyArray<{ id: T; label: string }>;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="flex gap-0.5 w-full lg:w-auto shrink-0" role="group" aria-label={label}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={`flex-1 lg:flex-none h-10 px-1 sm:px-5 text-[13px] sm:text-sm font-medium cursor-pointer whitespace-nowrap ${
              active ? 'fs-pop rounded-[20px]' : 'rounded-lg first:rounded-l-[20px] last:rounded-r-[20px]'
            }`}
            style={
              active
                ? { background: 'var(--md-on-secondary-container)', color: 'var(--md-secondary-container)' }
                : tonal
            }
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** Плашка «ищем по этому снимку». */
export function QueryBanner({
  image,
  title,
  subtitle,
  busy,
  onImage,
  onClose,
}: {
  image: string;
  title: string;
  subtitle: string;
  busy: boolean;
  onImage?: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <section className="group fs-expand rounded-[28px] p-5 md:p-7 flex items-center gap-4 md:gap-7" style={hero}>
      <span onClick={onImage} className={`fs-in shrink-0 ${onImage ? 'cursor-pointer' : ''}`}>
        <SpinPortrait key={image} src={image} shape="cookie12" className="w-24 h-24 md:w-40 md:h-40" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-brand text-[20px] md:text-[32px] break-words">{title}</h2>
        <p className={`text-sm md:text-lg mt-1 truncate ${busy ? 'animate-pulse' : ''}`}>{subtitle}</p>
      </div>
      <button type="button" onClick={onClose} aria-label="Сбросить поиск" className={`${iconBtn} self-start`} style={tonal}>
        <X className="w-5 h-5" />
      </button>
    </section>
  );
}
