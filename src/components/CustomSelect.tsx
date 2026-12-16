import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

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
      const maxMenuH = 280;
      const spaceBelow = vh - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(120, Math.min(maxMenuH, openUp ? spaceAbove : spaceBelow));
      const estH = Math.min(maxHeight, options.length * 34 + 14);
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

  const triggerStyle = darkSurface
    ? {
        backgroundColor: active ? 'rgba(56, 104, 232, 0.22)' : 'rgba(24, 24, 27, 0.9)',
        borderColor: active || open ? 'rgba(94, 142, 255, 0.55)' : 'rgba(63, 63, 70, 0.9)',
        color: '#f4f4f5',
      }
    : active
      ? {
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-border)',
          color: 'var(--accent)',
        }
      : {
          backgroundColor: isPill ? 'var(--surface-2)' : 'var(--surface-2)',
          borderColor: open ? 'var(--accent-border)' : 'var(--border)',
          color: isPill ? 'var(--text-secondary)' : 'var(--text)',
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
        className={`inline-flex items-center justify-between gap-2 border text-xs cursor-pointer disabled:opacity-50 disabled:cursor-default transition-colors focus:outline-none ${
          isPill ? 'h-8 px-3 rounded-full' : 'h-9 px-3 rounded-xl'
        } ${fullWidth ? 'w-full' : ''} ${maxWidthClass} ${className}`}
        style={triggerStyle}
      >
        <span className="truncate font-medium">{displayLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in fixed z-[100] rounded-[18px] border p-1.5 shadow-2xl overflow-y-auto backdrop-blur-xl"
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              minWidth: `${pos.minWidth}px`,
              maxWidth: 'min(340px, calc(100vw - 16px))',
              maxHeight: `${pos.maxHeight}px`,
              backgroundColor: darkSurface ? '#181a20' : 'var(--surface)',
              borderColor: darkSurface ? 'rgba(255,255,255,0.14)' : 'var(--border-strong)',
              color: darkSurface ? '#f4f4f5' : 'var(--text)',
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
                    className="w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-[12px] text-left text-xs cursor-pointer transition-colors"
                    style={
                      isSelected
                        ? {
                            backgroundColor: darkSurface ? 'rgba(94, 142, 255, 0.18)' : 'var(--accent-soft)',
                            color: darkSurface ? '#93c5fd' : 'var(--accent)',
                            fontWeight: 500,
                          }
                        : {
                            color: darkSurface ? '#e4e4e7' : 'var(--text)',
                          }
                    }
                    onMouseEnter={(e) => {
                      if (!isSelected) {
                        e.currentTarget.style.backgroundColor = darkSurface
                          ? 'rgba(255,255,255,0.07)'
                          : 'var(--surface-hover)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) {
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }
                    }}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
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
