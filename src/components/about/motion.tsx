// Движение страниц «Обо мне» и персонажа: появление при прокрутке, счёт чисел,
// кнопка с меню. Анимируются только transform и opacity.
import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { ChevronDown, type GlyphComponent } from './glyphs';
import { filled } from './ui';
import './about.css';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Срабатывает один раз, когда блок показался на экране. */
export function useSeen(): [(el: Element | null) => void, boolean] {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  const observer = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((el: Element | null) => {
    observer.current?.disconnect();
    if (!el || typeof IntersectionObserver === 'undefined') return;
    observer.current = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setSeen(true);
        observer.current?.disconnect();
      },
      { rootMargin: '0px 0px -6% 0px' }
    );
    observer.current.observe(el);
  }, []);
  return [ref, seen];
}

interface RevealProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article';
  /** Задержка в мс, чтобы соседние блоки появлялись волной. */
  delay?: number;
  children?: ReactNode;
}

export function Reveal({ as = 'div', delay = 0, className = '', style, children, ...rest }: RevealProps) {
  const [ref, seen] = useSeen();
  return createElement(
    as,
    {
      ...rest,
      ref,
      className: `fyr-reveal ${seen ? 'is-in' : ''} ${className}`,
      style: { ...style, '--reveal-delay': `${delay}ms` } as CSSProperties,
    },
    children
  );
}

/** Число набегает от нуля, когда попадает на экран. */
export function CountUp({ value }: { value: string }) {
  const target = /^\d+$/.test(value) ? Number(value) : null;
  const [ref, seen] = useSeen();
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    if (!seen || target === null || target < 2 || reducedMotion()) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      setShown(t < 1 ? Math.round(target * (1 - (1 - t) ** 4)) : null);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seen, target]);

  return (
    <span ref={ref} className="tabular-nums" aria-label={value}>
      {shown ?? value}
    </span>
  );
}

export interface MenuAction {
  label: string;
  Icon: GlyphComponent;
  onSelect: () => void;
}

/** Split button из Material 3: основное действие и меню рядом. */
export function SplitButton({
  label,
  Icon,
  onClick,
  menu,
  large = false,
  disabled = false,
}: {
  label: string;
  Icon: GlyphComponent;
  onClick: () => void;
  menu: MenuAction[];
  large?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  const size = large ? 'h-14 text-base' : 'h-11 text-sm';
  return (
    <div ref={root} className="relative inline-flex gap-0.5">
      <button
        type="button"
        onClick={() => !disabled && onClick()}
        className={`${size} ${large ? 'pl-6 pr-5' : 'pl-4 pr-3'} inline-flex items-center gap-2 rounded-l-full rounded-r-[4px] font-medium whitespace-nowrap cursor-pointer`}
        style={filled}
      >
        <Icon className={large ? 'w-6 h-6' : 'w-5 h-5'} />
        {label}
      </button>
      <button
        type="button"
        aria-label="Ещё действия"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`${size} ${large ? 'w-14' : 'w-12'} inline-flex items-center justify-center cursor-pointer ${open ? 'rounded-full' : 'rounded-r-full rounded-l-[4px]'}`}
        style={filled}
      >
        <ChevronDown className={`w-6 h-6 fyr-chevron ${open ? 'is-open' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className="fyr-menu absolute z-30 left-0 bottom-full mb-2 min-w-full w-max max-w-[260px] rounded-[20px] p-2 shadow-2xl"
          style={{ background: 'var(--md-surface-container-high)', color: 'var(--md-on-surface)' }}
        >
          {menu.map((m) => (
            <button
              key={m.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                m.onSelect();
              }}
              className="w-full h-12 px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-left cursor-pointer hover:bg-[var(--surface-hover)]"
            >
              <m.Icon className="w-5 h-5" />
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
