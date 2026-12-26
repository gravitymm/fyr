import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Прямые дети появляются пружинкой, когда доходят до экрана.
 * Попавшие в кадр вместе идут друг за другом, поэтому длинный список не ждёт.
 */
export function Reveal({ className = '', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries
          .filter((e) => e.isIntersecting)
          .forEach((e, i) => {
            const el = e.target as HTMLElement;
            el.style.setProperty('--fs-delay', `${Math.min(i, 12) * 55}ms`);
            el.dataset.in = '';
            io.unobserve(el);
          });
      },
      { rootMargin: '0px 0px -24px 0px' }
    );
    const watch = () => {
      for (const el of Array.from(root.children)) {
        if (!(el as HTMLElement).hasAttribute('data-in')) io.observe(el);
      }
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className={`fs-reveal ${className}`}>
      {children}
    </div>
  );
}

/** Число добегает до значения, когда появляется на экране. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const [text, setText] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shown.current = value;
      setText(value);
      return;
    }
    let frame = 0;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const from = shown.current;
      const start = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, Math.max(0, (now - start) / 700));
        shown.current = Math.round(from + (value - from) * (1 - (1 - k) ** 4));
        setText(shown.current);
        if (k < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);

  return (
    <span ref={ref} className="tabular-nums">
      {text}
    </span>
  );
}
