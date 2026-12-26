import { useEffect, useState, type CSSProperties } from 'react';
import edit from '@material-symbols/svg-400/rounded/edit.svg?raw';
import linkOff from '@material-symbols/svg-400/rounded/link_off.svg?raw';
import type { Album, Photo } from '../../../shared/types';
import './albums.css';

export const COVER_TRANSITION = 'fyr-album-cover';

export const pill =
  'inline-flex items-center justify-center gap-2 h-14 px-6 rounded-full text-base font-medium cursor-pointer';
export const tonal: CSSProperties = {
  background: 'var(--md-secondary-container)',
  color: 'var(--md-on-secondary-container)',
};
export const filled: CSSProperties = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };

export const mediumUrl = (url: string) => url.replace('/api/media/thumb/', '/api/media/medium/');

export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

const NAME_DATE = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\s+/;

/** Дата прогулки: самый поздний снимок альбома, а пока снимков нет, дата из начала названия. 0, если даты нет. */
export function albumDate(album: Album, photos: Photo[]) {
  const latest = photos.reduce((max, p) => Math.max(max, Date.parse(p.takenAt || p.createdAt) || 0), 0);
  if (latest) return latest;
  const [, day, month, year] = NAME_DATE.exec(album.name) ?? [];
  if (!year) return 0;
  return new Date(year.length === 2 ? 2000 + Number(year) : Number(year), Number(month) - 1, Number(day), 12).getTime() || 0;
}

/** Дата уже есть в подписи, поэтому из начала названия её убираем. */
export function albumTitle(album: Album, date: number) {
  return (date && album.name.replace(NAME_DATE, '')) || album.name;
}

/** Снимки из разных мест альбома: соседние кадры часто почти одинаковые. */
export function spread(photos: Photo[], count: number, skipId?: string | null) {
  const list = photos.filter((p) => p.id !== skipId);
  if (list.length <= count) return list;
  return Array.from({ length: count }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / count)]);
}

/** Значение, которое само сбрасывается, когда переход между страницами закончился. */
export function useTransient<T>(initial: T | null) {
  const [value, setValue] = useState<T | null>(initial);
  useEffect(() => {
    if (value === null) return;
    const t = window.setTimeout(() => setValue(null), 700);
    return () => window.clearTimeout(t);
  }, [value]);
  return [value, setValue] as const;
}

const LOCAL_ICONS = { edit, linkOff };

/** Значки Material Symbols, которых пока нет в общем наборе m3/Icon. */
export function AlbumIcon({ name, size = 24 }: { name: keyof typeof LOCAL_ICONS; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="m3-icon"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: LOCAL_ICONS[name] }}
    />
  );
}

const VERTICES = 144;

function cookie(sides: number, depth: number) {
  const points = Array.from({ length: VERTICES }, (_, i) => {
    const a = (i / VERTICES) * Math.PI * 2;
    const r = 50 * (1 - depth + depth * Math.cos(sides * a));
    return `${(50 + r * Math.sin(a)).toFixed(2)}% ${(50 - r * Math.cos(a)).toFixed(2)}%`;
  });
  return `polygon(${points.join(',')})`;
}

export const SHAPES = {
  circle: cookie(1, 0),
  cookie4: cookie(4, 0.08),
  cookie7: cookie(7, 0.05),
  cookie9: cookie(9, 0.045),
  cookie12: cookie(12, 0.04),
  clover: cookie(8, 0.07),
  sunny: cookie(8, 0.1),
  burst: cookie(10, 0.12),
};

export type ShapeName = keyof typeof SHAPES;

export function shapeStyle(shape: ShapeName, hover: ShapeName = shape) {
  return { '--shape': SHAPES[shape], '--shape-hover': SHAPES[hover] } as CSSProperties;
}

/** Счётчик снимков на фигуре «солнце». */
export function CountBadge({ count, size, className = '' }: { count: number; size: number; className?: string }) {
  return (
    <span
      className={`fyr-shape pointer-events-none flex flex-col items-center justify-center ${className}`}
      style={{
        ...shapeStyle('sunny', 'cookie12'),
        width: size,
        height: size,
        background: 'var(--md-tertiary)',
        color: 'var(--md-surface)',
      }}
    >
      <span className="font-brand" style={{ fontSize: Math.round(size * 0.19) }}>
        {count}
      </span>
      <span className="text-sm font-medium">фото</span>
    </span>
  );
}

export function SegmentedSwitch<T extends string>({
  value,
  items,
  label,
  onChange,
}: {
  value: T;
  items: Array<{ id: T; label: string; short?: string }>;
  label: string;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex gap-0.5 w-full sm:w-auto" role="group" aria-label={label}>
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={`flex-1 sm:flex-none sm:min-w-[140px] h-10 px-2 sm:px-6 text-sm font-medium whitespace-nowrap cursor-pointer ${
              active ? 'rounded-full' : 'rounded-lg first:rounded-l-full last:rounded-r-full'
            }`}
            style={
              active
                ? { background: 'var(--md-on-secondary-container)', color: 'var(--md-secondary-container)' }
                : tonal
            }
          >
            <span className={item.short ? 'hidden sm:inline' : ''}>{item.label}</span>
            {item.short && <span className="sm:hidden">{item.short}</span>}
          </button>
        );
      })}
    </div>
  );
}
