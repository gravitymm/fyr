import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import external from '@material-symbols/svg-400/rounded/open_in_new.svg?raw';
import send from '@material-symbols/svg-400/rounded/send.svg?raw';
import spinner from '@material-symbols/svg-400/rounded/progress_activity.svg?raw';
import edit from '@material-symbols/svg-400/rounded/edit.svg?raw';
import { Icon } from '../m3/Icon';
import { Shape, type ShapeName } from '../m3/shapes';
import './Access.css';

export const tonal: CSSProperties = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
export const filled: CSSProperties = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
export const primaryTone: CSSProperties = { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' };
export const errorTone: CSSProperties = { background: 'var(--private-bg)', color: 'var(--private-text)' };
export const btn =
  'fyra-btn inline-flex items-center justify-center gap-2 h-11 px-4 text-sm font-medium whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-default';
export const btnLarge =
  'fyra-btn inline-flex items-center justify-center gap-2 h-14 px-6 text-base font-medium whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-default';
export const iconBtn = 'fyra-btn w-11 h-11 shrink-0 inline-flex items-center justify-center cursor-pointer';

const EXTRA = { external, send, spinner, edit };

export function AccessIcon({ name, size = 20, className = '' }: { name: keyof typeof EXTRA; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`m3-icon ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: EXTRA[name] }}
    />
  );
}

export const mediumUrl = (url: string) => url.replace('/api/media/thumb/', '/api/media/medium/');

const escapeStack: Array<{ current: () => void }> = [];

/** Escape закрывает только верхнее окно и не доходит до страницы под ним. */
export function useEscape(active: boolean, onEscape: () => void) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!active) return;
    escapeStack.push(latest);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || escapeStack[escapeStack.length - 1] !== latest) return;
      if (document.querySelector('[role="alertdialog"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      latest.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      escapeStack.splice(escapeStack.indexOf(latest), 1);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [active]);
}

/** Окно на компьютере, лист снизу на телефоне. */
export function AccessDialog({
  label,
  onClose,
  className = '',
  style,
  align = 'md:items-center md:justify-center md:p-4',
  children,
}: {
  label: string;
  onClose: () => void;
  className?: string;
  style?: CSSProperties;
  align?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEscape(true, onClose);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <div
      className={`fyra-scrim fixed inset-0 z-[60] bg-black/60 flex items-end justify-center ${align}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`fx-sheet w-full max-h-[94dvh] overflow-y-auto overscroll-contain outline-none rounded-t-[28px] md:rounded-[28px] shadow-2xl ${className}`}
        style={{ color: 'var(--text)', ...style }}
      >
        <span
          aria-hidden="true"
          className="md:hidden block w-8 h-1 mx-auto mt-4 rounded-full"
          style={{ background: 'var(--md-outline)' }}
        />
        {children}
      </div>
    </div>
  );
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Закрыть" className={`${iconBtn} hover:bg-[var(--surface-hover)]`}>
      <Icon name="close" />
    </button>
  );
}

/** Поле с обводкой и подписью внутри, как в Material 3. */
export function OutlinedField({
  label,
  icon,
  prefix,
  password = false,
  ...input
}: {
  label: string;
  icon?: ReactNode;
  prefix?: string;
  password?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix'>) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="fyra-field flex items-center gap-4 h-14 pl-4 pr-1.5">
      {icon}
      <div className="flex-1 min-w-0">
        <label htmlFor={id} className="block text-[11px] leading-4 font-medium tracking-wide" style={{ color: 'var(--text-2)' }}>
          {label}
        </label>
        <div className="flex items-center text-base leading-6">
          {prefix && <span>{prefix}</span>}
          <input
            id={id}
            type="text"
            {...input}
            {...(password ? { type: shown ? 'text' : 'password', autoComplete: 'new-password' } : null)}
            className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-[var(--md-on-surface-variant)] placeholder:opacity-80"
          />
        </div>
      </div>
      {password && (
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}
          className={`${iconBtn} hover:bg-[var(--surface-hover)]`}
          style={{ color: 'var(--text-2)' }}
        >
          <Icon name={shown ? 'eyeOff' : 'eye'} size={20} />
        </button>
      )}
    </div>
  );
}

/** Строка с переключателем: нажимается целиком. */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  className = '',
  style,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`w-full min-h-11 flex items-center justify-between gap-3 text-left cursor-pointer active:!scale-100 ${className}`}
      style={style}
    >
      <span className="min-w-0">
        <span className="block text-base font-medium">{label}</span>
        {hint && (
          <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
            {hint}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="relative w-[52px] h-8 shrink-0 rounded-full border-2 transition-colors"
        style={{
          background: checked ? 'var(--md-primary)' : 'var(--surface-hover)',
          borderColor: checked ? 'var(--md-primary)' : 'var(--md-outline)',
        }}
      >
        <span
          className="fyra-knob absolute top-1/2 left-0 w-6 h-6 rounded-full flex items-center justify-center"
          style={{
            background: checked ? 'var(--md-on-primary)' : 'var(--md-outline)',
            color: 'var(--md-primary)',
            transform: `translate(${checked ? 22 : 2}px, -50%) scale(${checked ? 1 : 0.67})`,
          }}
        >
          <span className="inline-flex" style={{ opacity: checked ? 1 : 0 }}>
            <Icon name="check" size={16} />
          </span>
        </span>
      </span>
    </button>
  );
}

export function SegmentGroup<T extends string>({
  value,
  items,
  label,
  onChange,
  className = '',
}: {
  value: T | null;
  items: Array<{ id: T; label: string; icon?: ReactNode }>;
  label: string;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div className={`flex gap-0.5 ${className}`} role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className="fx-seg basis-0 min-w-0 h-11 px-2 inline-flex items-center justify-center gap-2 text-sm font-medium whitespace-nowrap cursor-pointer"
          style={
            value === item.id
              ? { background: 'var(--md-on-secondary-container)', color: 'var(--md-secondary-container)' }
              : tonal
          }
        >
          {item.icon}
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** Фото в фигуре с кантом цвета подложки. */
export function RingPhoto({
  src,
  shape,
  hover,
  ring = 10,
  ringColor = 'var(--md-primary-container)',
  idle,
  className = '',
}: {
  src: string;
  shape: ShapeName;
  hover?: ShapeName;
  ring?: number;
  ringColor?: string;
  idle?: 'sway';
  className?: string;
}) {
  if (shape === 'arch') {
    return (
      <span className={`block ${className}`}>
        <span className="fyra-arch w-full h-full" style={{ boxShadow: `0 0 0 ${ring}px ${ringColor}` }}>
          <img src={src} alt="" />
        </span>
      </span>
    );
  }
  return (
    <span className={`block ${className}`}>
      <span className="relative block w-full h-full">
        <span className="absolute" style={{ inset: -ring }}>
          <Shape shape={shape} hover={hover} idle={idle} className="w-full h-full" style={{ background: ringColor }} />
        </span>
        <Shape shape={shape} hover={hover} idle={idle} className="w-full h-full">
          <img src={src} alt="" />
        </Shape>
      </span>
    </span>
  );
}

/** Три кадра веером: средний в фигуре или прямоугольником. */
export function PhotoFan({
  urls,
  shape,
  ringColor,
  sideClass,
  mainClass,
  className = '',
}: {
  urls: string[];
  shape?: ShapeName;
  ringColor: string;
  sideClass: string;
  mainClass: string;
  className?: string;
}) {
  const [main, left, right] = urls;
  if (!main) return null;
  return (
    <span className={`fyra-fan relative flex items-center justify-center ${className}`} aria-hidden="true">
      {left && <img data-side="left" src={left} alt="" className={`absolute object-cover ${sideClass}`} />}
      {right && <img data-side="right" src={right} alt="" className={`absolute object-cover ${sideClass}`} />}
      {shape ? (
        <RingPhoto src={main} shape={shape} hover="sunny" ringColor={ringColor} className={`relative ${mainClass}`} />
      ) : (
        <img src={main} alt="" className={`relative object-cover ${mainClass}`} style={{ boxShadow: `0 0 0 6px ${ringColor}` }} />
      )}
    </span>
  );
}

/** Конец выбранного дня по местному времени, как ждёт сервер. */
export function endOfDayIso(date: string): string | null {
  const end = new Date(`${date}T23:59:59`);
  return date && !Number.isNaN(end.getTime()) ? end.toISOString() : null;
}

export function dateAfter(step: { days?: number; months?: number; years?: number }): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + (step.years ?? 0), d.getMonth() + (step.months ?? 0), d.getDate() + (step.days ?? 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) })
    .format(d)
    .replace(/\s*г\.$/, '');
}
