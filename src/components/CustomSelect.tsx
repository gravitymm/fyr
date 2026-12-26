import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './m3/Icon';

export interface CustomSelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  variant?: 'pill' | 'field';
  active?: boolean;
  fullWidth?: boolean;
  className?: string;
  maxWidthClass?: string;
  darkSurface?: boolean;
  disabled?: boolean;
}

export function CustomSelect({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  variant = 'pill',
  active = false,
  fullWidth = false,
  className = '',
  maxWidthClass = '',
  darkSurface = false,
  disabled = false,
}: CustomSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; maxHeight: number } | null>(null);

  const selected = options.find((o) => o.value === value);
  const displayLabel = selected?.label ?? placeholder ?? options[0]?.label ?? '';

  useLayoutEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minW = Math.max(rect.width, 190);
      const maxMenuH = 344;
      const spaceBelow = vh - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(120, Math.min(maxMenuH, openUp ? spaceAbove : spaceBelow));
      const estH = Math.min(maxHeight, options.length * 48 + 16);
      const top = openUp ? Math.max(8, rect.top - estH - 6) : Math.min(vh - estH - 8, rect.bottom + 6);
      const left = Math.max(8, Math.min(rect.left, vw - minW - 8));
      setPos({ top, left, minWidth: minW, maxHeight });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = Math.max(
          0,
          options.findIndex((o) => o.value === value)
        );
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const next = options[(curIdx + delta + options.length) % options.length];
        if (next) onChange(next.value);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, options, value, onChange]);

  const isPill = variant === 'pill';

  const triggerStyle = active
    ? { background: 'var(--md-secondary-container)', borderColor: 'transparent', color: 'var(--md-on-secondary-container)' }
    : {
        background: 'transparent',
        borderColor: open ? 'var(--md-primary)' : darkSurface ? 'rgba(255,255,255,0.3)' : 'var(--md-outline-variant)',
        color: darkSurface ? '#f4f4f5' : 'var(--text)',
      };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((v) => !v);
        }}
        className={`inline-flex items-center justify-between gap-2 border text-sm cursor-pointer disabled:opacity-50 disabled:cursor-default transition-colors focus:outline-none ${
          isPill ? 'h-10 px-4 rounded-full' : 'h-12 px-4 rounded-2xl'
        } ${fullWidth ? 'w-full' : ''} ${maxWidthClass} ${className}`}
        style={triggerStyle}
      >
        <span className="truncate font-medium">{displayLabel}</span>
        <Icon name="dropDown" className={`shrink-0 -mr-1.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            onClick={(e) => e.stopPropagation()}
            className="fx-menu fixed z-[100] rounded-2xl p-2 shadow-2xl overflow-y-auto"
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              minWidth: `${pos.minWidth}px`,
              maxWidth: 'min(340px, calc(100vw - 16px))',
              maxHeight: `${pos.maxHeight}px`,
              background: 'var(--md-surface-container-high)',
              color: 'var(--md-on-surface)',
              transformOrigin: 'top center',
            }}
          >
            <div className="space-y-0.5">
              {options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value || '__empty__'}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-3 min-h-11 px-3 py-2 rounded-xl text-left text-sm font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={
                      isSelected
                        ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
                        : undefined
                    }
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Icon name="check" size={20} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
