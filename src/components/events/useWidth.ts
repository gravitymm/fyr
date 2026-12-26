import { useLayoutEffect, useRef, useState } from 'react';

/** Ширина блока. Дрожание из-за полосы прокрутки (до 24 px туда-обратно) гасится. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(() => Math.max(320, window.innerWidth - 32));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = 0;
    let prev = 0;
    let changedAt = 0;
    let lastWindow = window.innerWidth;
    let locked = false;

    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w <= 0) return;
      if (window.innerWidth !== lastWindow) {
        lastWindow = window.innerWidth;
        locked = false;
        prev = 0;
      }
      if (w === last) return;
      const small = Math.abs(w - last) <= 24;
      if (locked && small) return;
      if (prev > 0 && w === prev && small && performance.now() - changedAt < 400) {
        locked = true;
        last = Math.min(w, last);
        setWidth(last);
        return;
      }
      prev = last;
      last = w;
      changedAt = performance.now();
      setWidth(w);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, width] as const;
}
