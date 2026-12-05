import { useLayoutEffect, useRef, useState } from 'react';

export interface IndicatorRect {
  x: number;
  y: number;
  width: number;
  height: number;
  ready: boolean;
  animated: boolean;
}

/**
 * Measures the active tab element inside a `position: relative` container
 * and returns GPU-friendly coordinates for a smooth sliding highlight pill.
 */
export function useSlidingIndicator(activeKey: string | null, deps: ReadonlyArray<unknown> = []) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<Map<string, HTMLElement>>(new Map());
  const hasMeasuredRef = useRef(false);
  const [rect, setRect] = useState<IndicatorRect>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    ready: false,
    animated: false,
  });

  const registerItem = (key: string) => (el: HTMLElement | null) => {
    if (el) itemsRef.current.set(key, el);
    else itemsRef.current.delete(key);
  };

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !activeKey) {
      setRect((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const measure = () => {
      const el = itemsRef.current.get(activeKey);
      if (!el || !container) {
        setRect((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return;
      }
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      if (eRect.width === 0 && eRect.height === 0) return;

      const x = eRect.left - cRect.left + container.scrollLeft;
      const y = eRect.top - cRect.top + container.scrollTop;
      const shouldAnimate = hasMeasuredRef.current;
      hasMeasuredRef.current = true;

      setRect({
        x,
        y,
        width: eRect.width,
        height: eRect.height,
        ready: true,
        animated: shouldAnimate,
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    const activeEl = itemsRef.current.get(activeKey);
    if (activeEl) ro.observe(activeEl);

    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, ...deps]);

  return { containerRef, registerItem, rect };
}
