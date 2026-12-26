import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import './events.css';
import { SHAPE_PATHS } from './shapePaths';
import { Icon } from '../m3/Icon';
import check from '@material-symbols/svg-400/rounded/check.svg?raw';
import edit from '@material-symbols/svg-400/rounded/edit.svg?raw';
import external from '@material-symbols/svg-400/rounded/open_in_new.svg?raw';
import locate from '@material-symbols/svg-400/rounded/my_location.svg?raw';
import minus from '@material-symbols/svg-400/rounded/remove.svg?raw';
import spinner from '@material-symbols/svg-400/rounded/progress_activity.svg?raw';

export const tonal: CSSProperties = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
export const filled: CSSProperties = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
export const textual: CSSProperties = { color: 'var(--md-primary)' };
export const danger: CSSProperties = { background: 'var(--danger-soft)', color: 'var(--danger)' };
export const variantText: CSSProperties = { color: 'var(--md-on-surface-variant)' };

export const btn =
  'fyrev-btn inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-default';
export const btnLarge =
  'fyrev-btn inline-flex items-center justify-center gap-2 h-12 px-5 md:h-14 md:px-6 text-sm md:text-base font-medium cursor-pointer whitespace-nowrap';
export const iconBtn =
  'fyrev-btn w-10 h-10 shrink-0 inline-flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]';

// Значки, которых нет в общем наборе m3/Icon.
const EXTRA = { check, edit, external, locate, minus, spinner };

export function EventIcon({ name, size = 20, className = '' }: { name: keyof typeof EXTRA; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`m3-icon ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: EXTRA[name] }}
    />
  );
}

export type ShapeName = keyof typeof SHAPE_PATHS;

const MASKS = Object.fromEntries(
  Object.entries(SHAPE_PATHS).map(([name, { w, h, d }]) => [
    name,
    `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'><path d='${d}'/></svg>`
    )}")`,
  ])
) as Record<ShapeName, string>;

// Во что фигура перетекает при наведении и на сколько градусов её можно
// провернуть, чтобы она совпала сама с собой (незаметный бесконечный шаг).
const MOTION: Record<ShapeName, { morph?: ShapeName; step?: number }> = {
  cookie9: { morph: 'sunny', step: 40 },
  cookie12: { morph: 'verySunny', step: 30 },
  clover: { morph: 'cookie12', step: 90 },
  sunny: { morph: 'cookie9', step: 45 },
  verySunny: { morph: 'flower', step: 45 },
  flower: { morph: 'verySunny', step: 45 },
  burst: { morph: 'cookie12' },
  puffy: { morph: 'clover' },
  heart: {},
};

/**
 * Фигура Material 3: цветная или с фотографией внутри. Цветная сама
 * проворачивается на лепесток, а при наведении на карточку меняет форму.
 */
export function Shape({
  name,
  src,
  color,
  className = '',
  style,
  children,
}: {
  name: ShapeName;
  src?: string;
  color?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const { morph, step } = MOTION[name];
  const mask = (shape: ShapeName): CSSProperties => ({
    maskImage: MASKS[shape],
    WebkitMaskImage: MASKS[shape],
    background: src ? undefined : color,
  });
  const idle = src ? '' : step ? 'fyrev-shape-tick' : name === 'heart' ? 'fyrev-shape-beat' : 'fyrev-shape-sway';
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`} style={style}>
      <span className={`fyrev-shape-pop absolute inset-0 ${idle}`} style={{ '--step': `${step ?? 0}deg` } as CSSProperties}>
        <span className={`fyrev-shape ${!src && morph ? 'fyrev-shape-from' : ''}`} style={mask(name)}>
          {src && <img src={src} alt="" loading="lazy" className="fyrev-shape-photo w-full h-full object-cover" />}
        </span>
        {!src && morph && <span className="fyrev-shape fyrev-shape-to" style={mask(morph)} />}
      </span>
      {children != null && <span className="relative inline-flex">{children}</span>}
    </span>
  );
}

/** Число, которое досчитывает до значения, когда появляется на экране. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || value < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 900);
        el.textContent = String(Math.round(value * (1 - (1 - t) ** 4)));
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      el.textContent = String(value);
    };
  }, [value]);
  return (
    <span ref={ref} className="tabular-nums">
      {value}
    </span>
  );
}

/** Connected button group. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: Array<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="flex gap-0.5 w-full sm:w-auto min-w-0" role="group" aria-label={label}>
      {items.map((item, i) => {
        const active = value === item.id;
        const left = active || i === 0 ? 20 : 8;
        const right = active || i === items.length - 1 ? 20 : 8;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className="flex-1 sm:flex-none sm:min-w-[128px] min-w-0 h-10 px-3 text-sm font-medium cursor-pointer"
            style={{
              borderRadius: `${left}px ${right}px ${right}px ${left}px`,
              background: active ? 'var(--md-on-secondary-container)' : 'var(--md-secondary-container)',
              color: active ? 'var(--md-secondary-container)' : 'var(--md-on-secondary-container)',
            }}
          >
            <span className="block truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SectionTitle({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <h2 className="font-brand text-[23px] md:text-[26px]">{title}</h2>
      {children}
    </div>
  );
}

export function PageTitle({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 min-h-12">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Назад" className={`${iconBtn} -ml-2`}>
          <Icon name="arrowBack" />
        </button>
      )}
      <h1 className="font-brand text-[23px] min-w-0 truncate mr-auto">{title}</h1>
      {children}
    </div>
  );
}

/** Подпись поверх фотографии. */
export function PhotoLabel({ title, sub }: { title: string; sub?: string }) {
  return (
    <span
      className="absolute left-4 bottom-4 max-w-[calc(100%-32px)] rounded-[20px] px-4 py-2.5 text-left"
      style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
    >
      <span className="block text-base font-medium truncate">{title}</span>
      {sub && (
        <span className="block text-sm truncate" style={variantText}>
          {sub}
        </span>
      )}
    </span>
  );
}

export const inputClass = 'fyrev-field w-full h-12 px-4 rounded-xl text-base md:text-sm';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium" style={variantText}>
        {label}
      </span>
      {children}
    </label>
  );
}
