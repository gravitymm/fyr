import { useLayoutEffect, useRef } from 'react';

/**
 * Блоки с классом fyrev-in внутри корня появляются, когда доходят до экрана.
 * Новые блоки (смена фильтра, «Показать все») подхватываются сами.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Уже пролистанное сверху показываем сразу
          if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
          (entry.target as HTMLElement).dataset.shown = '';
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px' }
    );
    const scan = (node: ParentNode) =>
      node.querySelectorAll<HTMLElement>('.fyrev-in:not([data-shown])').forEach((el) => io.observe(el));
    scan(root);
    const mo = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          if (node.matches('.fyrev-in:not([data-shown])')) io.observe(node);
          scan(node);
        });
      }
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, []);
  return ref;
}
