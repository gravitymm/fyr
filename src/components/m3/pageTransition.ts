import { flushSync } from 'react-dom';
import { reducedMotion } from './motion';

/** page: обычная смена, open/close: снимок летит между сеткой и просмотром, expand: карточка раскрывается в альбом */
type Kind = 'page' | 'open' | 'close' | 'expand';

const CLASSES = ['vt-photo', 'vt-open', 'vt-close', 'vt-expand'];
let lastCard: { rect: DOMRect; at: number } | null = null;
let turn = 0;

if (typeof document !== 'undefined') {
  // Из какой карточки уходим: страница альбома вырастет из неё
  document.addEventListener(
    'click',
    (e) => {
      const card = (e.target as Element).closest?.('button, a, article');
      const tile = card?.closest?.('.fyr-album-tile') || card;
      lastCard = tile ? { rect: tile.getBoundingClientRect(), at: performance.now() } : null;
    },
    true
  );
}

function photoTile(id: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`.fyr-photo-tile[data-photo-id="${CSS.escape(id)}"]`);
  if (!el) return null;
  const { top, bottom } = el.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight ? el : null;
}

/** Плавная смена страницы там, где браузер это умеет. */
export function withPageTransition(apply: () => void, kind: Kind = 'page', photoId?: string) {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  if (!doc.startViewTransition || reducedMotion() || document.hidden) {
    apply();
    return;
  }
  const root = document.documentElement;
  const mine = ++turn;
  root.classList.remove(...CLASSES);
  document.querySelectorAll<HTMLElement>('.fyr-photo-tile').forEach((el) => el.style.removeProperty('view-transition-name'));

  if (kind === 'expand') {
    const card = lastCard && performance.now() - lastCard.at < 1000 ? lastCard.rect : null;
    if (card && card.width > 120 && card.height > 100) {
      root.classList.add('vt-expand');
      root.style.setProperty('--vt-t', `${Math.max(0, card.top)}px`);
      root.style.setProperty('--vt-l', `${Math.max(0, card.left)}px`);
      root.style.setProperty('--vt-r', `${Math.max(0, window.innerWidth - card.right)}px`);
      root.style.setProperty('--vt-b', `${Math.max(0, window.innerHeight - card.bottom)}px`);
    }
  }
  const flies = kind === 'open' || kind === 'close';
  if (flies) root.classList.add('vt-photo', `vt-${kind}`);
  let tile = kind === 'open' && photoId ? photoTile(photoId) : null;
  tile?.style.setProperty('view-transition-name', 'fyr-photo');

  const transition = doc.startViewTransition(() => {
    tile?.style.removeProperty('view-transition-name');
    flushSync(apply);
    if (kind === 'close' && photoId) {
      tile = photoTile(photoId);
      tile?.style.setProperty('view-transition-name', 'fyr-photo');
    }
  });
  const cleanup = () => {
    tile?.style.removeProperty('view-transition-name');
    if (mine === turn) root.classList.remove(...CLASSES);
  };
  transition.finished.then(cleanup, cleanup);
}
