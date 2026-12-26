import { useEffect, useRef, useState } from 'react';

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let observer: IntersectionObserver | null = null;

/** Ref для блоков с классом fx-rise / fx-pop: появляются, когда доходят до экрана. */
export function reveal(el: HTMLElement | null) {
  if (!el || el.dataset.in !== undefined) return;
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // Уже пролистанное сверху показываем сразу
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
        (entry.target as HTMLElement).dataset.in = '';
        observer!.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -4% 0px' }
  );
  observer.observe(el);
}

/** Число, которое добегает до значения. */
export function useCountUp(value: number): number {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (!value || reducedMotion() || document.hidden) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const base = from.current;
    let raf = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / 1100);
      const next = Math.round(base + (value - base) * (1 - Math.pow(1 - t, 4)));
      from.current = next;
      setShown(next);
      if (t < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

/** Прокрутка к месту в длинной ленте: далёкий путь срезаем, последний экран едет плавно. */
export function glideTo(top: number) {
  const target = Math.max(0, top);
  const reach = window.innerHeight * 1.5;
  const distance = target - window.scrollY;
  if (Math.abs(distance) > reach) {
    window.scrollTo({ top: target - Math.sign(distance) * reach, behavior: 'instant' as ScrollBehavior });
  }
  window.scrollTo({ top: target, behavior: reducedMotion() ? ('instant' as ScrollBehavior) : 'smooth' });
}
