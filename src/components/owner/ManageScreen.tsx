// Полноэкранная форма владельца и её части: шапка, поле с рамкой, переключатель, значки.
import { useEffect, useId, useRef, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import block from '@material-symbols/svg-400/rounded/block.svg?raw';
import edit from '@material-symbols/svg-400/rounded/edit.svg?raw';
import pets from '@material-symbols/svg-400/rounded/pets.svg?raw';
import swap from '@material-symbols/svg-400/rounded/swap_horiz.svg?raw';
import undo from '@material-symbols/svg-400/rounded/undo.svg?raw';
import warning from '@material-symbols/svg-400/rounded/warning.svg?raw';
import { Icon } from '../m3/Icon';
import './manage.css';

export const panelStyle: CSSProperties = { background: 'var(--md-surface-container)' };
export const heroStyle: CSSProperties = {
  background: 'var(--md-primary-container)',
  color: 'var(--md-on-primary-container)',
};
export const subStyle: CSSProperties = { color: 'var(--md-on-surface-variant)' };
export const step = (i: number) => ({ '--i': i }) as CSSProperties;

const ICONS = { block, edit, pets, swap, undo, warning };

export function ManageIcon({ name, size = 24, className = '' }: { name: keyof typeof ICONS; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`m3-icon ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}

/**
 * Лист поверх страницы. Боковое меню на компьютере остаётся на виду,
 * нижнее меню телефона остаётся при keepBottomNav.
 */
export function ManageScreen({
  title,
  keepBottomNav = false,
  closeOnEscape = false,
  onClose,
  onLeave,
  onSubmit,
  children,
}: {
  title: string;
  closeOnEscape?: boolean;
  keepBottomNav?: boolean;
  /** Кнопка «Назад» и, если включено, Escape */
  onClose: () => void;
  /** Пользователь ушёл на другую страницу через меню */
  onLeave: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const escapeRef = useRef(closeOnEscape);
  escapeRef.current = closeOnEscape;
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  useEffect(() => {
    const root = document.documentElement;
    const overflow = root.style.overflow;
    const focused = document.activeElement as HTMLElement | null;
    const path = window.location.pathname;
    root.style.overflow = 'hidden';

    const check = () => {
      if (window.location.pathname !== path) leaveRef.current();
    };
    const onClick = () => window.setTimeout(check);
    const onKey = (e: KeyboardEvent) => {
      // Поверх открыт вопрос: Escape относится к нему
      if (e.key !== 'Escape' || !escapeRef.current || document.querySelector('[role="alertdialog"]')) return;
      closeRef.current();
    };
    document.addEventListener('click', onClick);
    window.addEventListener('popstate', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      root.style.overflow = overflow;
      document.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onClick);
      window.removeEventListener('keydown', onKey);
      if (focused?.isConnected) focused.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`manage-scrim fixed inset-0 md:left-24 ${keepBottomNav ? 'z-[35] md:z-[45]' : 'z-[45]'}`}
      style={{ background: 'var(--md-surface-container)', color: 'var(--text)' }}
    >
      <form
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onSubmit();
        }}
        className="manage-sheet manage-hit h-full md:h-[calc(100%-32px)] md:my-4 md:mr-4 md:rounded-[32px] overflow-hidden flex flex-col"
        style={{ background: 'var(--bg)' }}
      >
        <header className="shrink-0 px-1 md:px-1 pt-2 pb-2 md:pb-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Назад"
            className="w-12 h-12 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          >
            <Icon name="arrowBack" />
          </button>
          <h1 className="font-brand text-[23px] px-3">{title}</h1>
        </header>
        {children}
      </form>
    </div>,
    document.body
  );
}

export function ManageField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  multiline = false,
  maxRows = 8,
  required,
  onEnter,
  children,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  hint?: ReactNode;
  multiline?: boolean;
  maxRows?: number;
  required?: boolean;
  onEnter?: () => void;
  /** Кнопки справа внутри рамки */
  children?: ReactNode;
}) {
  const id = useId();
  const cls = 'w-full block px-4 pt-[25px] pb-2 text-base leading-6 tracking-[0.02em]';
  return (
    <div className="min-w-0">
      <div className="manage-field relative flex items-center min-h-14">
        <label htmlFor={id} className="manage-label absolute left-4 right-4 top-2 text-xs leading-4 truncate pointer-events-none" style={subStyle}>
          {label}
        </label>
        {multiline ? (
          <textarea
            id={id}
            rows={1}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            className={`${cls} no-scrollbar`}
            style={{ maxHeight: maxRows * 24 + 33 }}
          />
        ) : (
          <input
            id={id}
            type="text"
            value={value}
            placeholder={placeholder}
            required={required}
            autoComplete="off"
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !onEnter) return;
              e.preventDefault();
              onEnter();
            }}
            className={`${cls} min-w-0 flex-1`}
          />
        )}
        {children && <div className="flex shrink-0 pr-1.5">{children}</div>}
      </div>
      {hint && (
        <div className="text-xs leading-4 px-4 pt-1 break-words" style={subStyle}>
          {hint}
        </div>
      )}
    </div>
  );
}

export function ManageSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 min-h-12 cursor-pointer">
      <span className="text-base font-medium">{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="relative w-[52px] h-8 shrink-0 rounded-full border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--md-primary)]"
        style={{
          background: checked ? 'var(--md-primary)' : 'var(--surface-hover)',
          borderColor: checked ? 'var(--md-primary)' : 'var(--md-outline)',
        }}
      >
        <span
          className="absolute top-1/2 left-0 w-6 h-6 rounded-full flex items-center justify-center"
          style={{
            background: checked ? 'var(--md-on-primary)' : 'var(--md-outline)',
            color: 'var(--md-primary)',
            transform: `translate(${checked ? 22 : 2}px, -50%) scale(${checked ? 1 : 0.67})`,
            transition: 'transform 420ms var(--spring), background-color 200ms',
          }}
        >
          {checked && <Icon name="check" size={16} />}
        </span>
      </span>
    </label>
  );
}

export function ManageError({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div role="alert" className="manage-pop rounded-2xl px-4 py-3 text-sm" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
      {text}
    </div>
  );
}
