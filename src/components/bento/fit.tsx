// Плитка узнаёт свой настоящий размер и подбирает под него крупность текста.
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import type { BentoTile } from '../../../shared/types';
import { Shape, type ShapeName } from '../about/shapes';
import type { GlyphComponent } from '../about/glyphs';
import './bento.css';

export interface Box {
  w: number;
  h: number;
}

export function useBox(): [(el: HTMLElement | null) => void, Box] {
  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect();
    if (!el) return;
    const read = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read();
    ro.current = new ResizeObserver(read);
    ro.current.observe(el);
  }, []);
  return [ref, box];
}

interface TileBoxProps {
  tile: BentoTile;
  /** hero: цветная карточка целиком, иначе нейтральная подложка */
  family?: 'hero';
  /** На телефоне у плитки своя высота, на компьютере её задаёт сетка */
  height?: number;
  dark?: boolean;
  onPress?: () => void;
  pressLabel?: string;
  className?: string;
  children: (box: Box) => ReactNode;
}

/** Корень плитки: цвета тона, размер и нажатие с клавиатуры. */
export function TileBox({ tile, family, height, dark, onPress, pressLabel, className = '', children }: TileBoxProps) {
  const [ref, box] = useBox();
  const press = onPress && {
    role: 'button',
    tabIndex: 0,
    'aria-label': pressLabel,
    onClick: onPress,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onPress();
      }
    },
  };
  return (
    <div
      ref={ref}
      data-tone={dark ? 'photo' : tile.tone}
      data-family={family}
      className={`bt group relative z-10 w-full overflow-hidden rounded-[inherit] ${onPress ? 'cursor-pointer' : ''} ${className}`}
      style={{ height: height ?? '100%' }}
      {...press}
    >
      {box.w > 0 && children(box)}
    </div>
  );
}

const SIZES = [76, 64, 57, 52, 46, 40, 36, 32, 29, 26, 23, 21, 19, 17, 16, 15, 14, 13];
/** Ширина букв Unbounded в долях кегля, с небольшим запасом. */
const WIDTHS: Array<[string, number]> = [
  ['.,:;!|\'ijlI', 0.36], ['1/-–()гrftт', 0.66], ['зхьжxz«»веёксчэяacesvkкFLTГ7', 0.78], ['ДюШЫw', 1.18], ['жшmщМФMфЮ', 1.32], ['ЖЩШWЫ', 1.48], ['мыИЙЛЦАНОПСЭACDGHNOQV0', 1.02],
];
const WIDTH = new Map(WIDTHS.flatMap(([chars, w]) => [...chars].map((c) => [c, w] as const)));
const charW = (c: string) => WIDTH.get(c) ?? 0.92;
const wordW = (s: string) => [...s].reduce((n, c) => n + charW(c), 0);

/** Самый крупный размер Unbounded, при котором текст встаёт в прямоугольник. */
export function fitBrand(text: string, w: number, h: number, max = 46, min = 13): { fontSize: number; lines: number } {
  const words = text.split(/\s+/).filter(Boolean).map(wordW);
  for (const size of SIZES) {
    if (size > max) continue;
    if (size < min) break;
    let lines = 1;
    let x = 0;
    let ok = true;
    for (const word of words) {
      const ww = word * size;
      if (ww > w) ok = false;
      if (x > 0 && x + 0.27 * size + ww > w) {
        lines += 1;
        x = ww;
      } else x += (x > 0 ? 0.27 * size : 0) + ww;
    }
    if (ok && lines * size * 1.17 <= h) return { fontSize: size, lines };
  }
  return { fontSize: min, lines: Math.max(1, Math.floor(h / (min * 1.17))) };
}

/** Заголовок, который сам подбирает размер. */
export function Brand({ text, w, h, max, min, as: As = 'div', className = '', style }: { text: string; w: number; h: number; max?: number; min?: number; as?: 'div' | 'h2'; className?: string; style?: CSSProperties }) {
  const { fontSize, lines } = fitBrand(text, w, h, max, min);
  return (
    <As className={`bt-brand bt-clamp ${className}`} title={text} style={{ fontSize, WebkitLineClamp: lines, ...style }}>
      {text}
    </As>
  );
}

/** Содержимое занимает плитку: чуть растёт, если места много, сжимается, если мало, а дальше прокручивается. */
export function FitBox({ depsKey, max = 1.35, min = 0.8, center = false, className = '', children }: { depsKey: string; max?: number; min?: number; center?: boolean; className?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      let best = min;
      for (let z = max; z >= min - 0.001; z -= 0.05) {
        i.style.setProperty('zoom', String(z));
        best = z;
        if (o.scrollHeight <= o.clientHeight + 1) break;
      }
      i.style.setProperty('zoom', best.toFixed(2));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [depsKey, max, min]);
  return (
    <div ref={outer} className={`min-h-0 overflow-y-auto no-scrollbar flex flex-col ${className}`}>
      <div ref={inner} className={center ? 'my-auto' : ''}>{children}</div>
    </div>
  );
}

/** Значок в фигуре. */
export function Mark({ Icon, shape, hover = 'cookie12', size, bg = 'var(--t-soft)', fg = 'var(--t-on-soft)', className = '', delay = 0 }: { Icon: GlyphComponent; shape: ShapeName; hover?: ShapeName; size: number; bg?: string; fg?: string; className?: string; delay?: number }) {
  const icon = Math.round(size * 0.42);
  return (
    <Shape shape={shape} hover={hover} className={`fyr-shape-in shrink-0 ${className}`} style={{ width: size, height: size, background: bg, color: fg, '--i': delay } as CSSProperties}>
      <span className="w-full h-full flex items-center justify-center">
        <Icon className="" style={{ width: icon, height: icon }} />
      </span>
    </Shape>
  );
}

/** Большая бледная фигура за содержимым. */
export function Ghost({ shape, style }: { shape: ShapeName; style: CSSProperties }) {
  return <Shape shape={shape} className="fyr-shape-spin pointer-events-none absolute" style={{ background: 'var(--t-chip)', ...style }} />;
}

/** Пустая плитка: гостю спокойная фраза, владельцу подсказка, что сделать. */
export function EmptyTile({ box, Icon, title, text, hint, isOwner }: { box: Box; Icon: GlyphComponent; title: string; text: string; hint: string; isOwner: boolean }) {
  const low = box.h < 150;
  const row = low || box.w / box.h > 1.5;
  const size = Math.round(low ? 56 : row ? Math.min(box.h * 0.56, box.w * 0.32) : Math.min(box.w * 0.46, box.h * 0.4));
  const tw = row ? box.w - size - 58 : box.w - 40;
  return (
    <div className={`h-full p-5 flex gap-4 ${row ? 'items-center' : 'flex-col justify-between'}`}>
      <span className="relative shrink-0" style={{ width: size, height: size }}>
        <Shape shape="verySunny" className="fyr-shape-spin absolute inset-[-22%]" style={{ background: 'var(--t-chip)' }} />
        <Mark Icon={Icon} shape="cookie12" hover="flower" size={size} bg="var(--t-mark)" fg="var(--t-on-mark)" className="relative" />
      </span>
      <div className="min-w-0 relative">
        <Brand text={title} w={tw} h={low ? 24 : 64} max={29} min={15} />
        <p className={`mt-1 ${low ? 'text-sm bt-clamp' : 'text-sm sm:text-base'}`} style={{ color: 'var(--t-sub)', WebkitLineClamp: 2 }}>
          {isOwner ? hint : text}
        </p>
      </div>
    </div>
  );
}
