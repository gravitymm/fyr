import type { CSSProperties, ReactNode } from 'react';

// Фигуры Material 3 («печенье», «солнце», «клевер») как clip-path.
// У всех одинаковое число точек, поэтому фигуры плавно перетекают друг в друга.
const STEPS = 96;

function polar(radius: (t: number) => number): string {
  const points: string[] = [];
  for (let i = 0; i < STEPS; i += 1) {
    const t = (i / STEPS) * Math.PI * 2;
    const r = 50 * radius(t);
    points.push(`${(50 + r * Math.sin(t)).toFixed(1)}% ${(50 - r * Math.cos(t)).toFixed(1)}%`);
  }
  return `polygon(${points.join(',')})`;
}

/** Волна по кругу: печенье и солнце. */
const wave = (lobes: number, depth: number, turn = 0) =>
  polar((t) => 1 - depth / 2 + (depth / 2) * Math.cos(lobes * (t - turn)));
/** Круглые лепестки с острыми впадинами: клевер, пуфик, цветок. */
const petals = (n: number, depth: number, power = 0.6) =>
  polar((t) => 1 - depth + depth * Math.abs(Math.cos((n * t) / 2)) ** power);
/** Квадрат с круглым верхом. */
const arch = polar((t) => {
  const power = Math.cos(t) >= 0 ? 2.2 : 7;
  return (Math.abs(Math.cos(t)) ** power + Math.abs(Math.sin(t)) ** power) ** (-1 / power);
});

const SHAPES = {
  cookie12: wave(12, 0.1),
  cookie9: wave(9, 0.12),
  cookie7: wave(7, 0.13),
  cookie4: wave(4, 0.22, Math.PI / 4),
  sunny: wave(8, 0.17),
  flower: petals(8, 0.42, 0.9),
  puffy: petals(10, 0.16),
  clover8: petals(8, 0.16),
  clover: polar((t) => 0.74 + 0.26 * Math.abs(Math.sin(2 * t)) ** 0.7),
  circle: wave(1, 0),
  soft: wave(4, 0.1, Math.PI / 4),
  arch,
} as const;

export type ShapeName = keyof typeof SHAPES;

// Настоящая пружина с одним лёгким отскоком
const SPRING =
  'linear(0,.009,.035 2.1%,.141,.281 6.7%,.723 12.9%,.938 16.7%,1.017,1.077,1.121,1.149 24.3%,1.159,1.163,1.161,1.154 29.9%,1.129 32.8%,1.051 39.6%,1.017 43.1%,.991,.977 51%,.974 53.8%,.975 57.1%,.997 69.8%,1.003 76.9%,1.004 83.8%,1)';

const CSS = `
:root{--fs-spring:cubic-bezier(.34,1.56,.64,1)}
@supports (animation-timing-function:linear(0,1)){:root{--fs-spring:${SPRING}}}
${Object.entries(SHAPES)
  .map(([name, path]) => `.fs-${name}{clip-path:${path}}`)
  .join('\n')}

/* Появление при прокрутке: см. Reveal */
@keyframes fsRise{from{opacity:0;transform:translateY(36px) scale(.92)}40%{opacity:1}}
.fs-reveal>:not([data-in]){opacity:0}
.fs-reveal>[data-in]{animation:fsRise 760ms var(--fs-spring) var(--fs-delay,0ms) backwards}
.fs-reveal>:not([data-in]) :is(.fs-in,.fs-bar){animation:none}

/* Фигуры: вылет, медленное вращение, перетекание, нажатие */
@keyframes fsShapeIn{from{opacity:0;transform:scale(.3) rotate(-70deg)}35%{opacity:1}}
.fs-in{animation:fsShapeIn 900ms var(--fs-spring) backwards}
@keyframes fsSpin{to{transform:rotate(360deg)}}
.fs-spin{animation:fsSpin 48s linear infinite}
.fs-unspin{animation:fsSpin 48s linear infinite reverse}
@keyframes fsFloat{50%{transform:translateY(-8px)}}
.fs-float{animation:fsFloat 5s ease-in-out infinite}
.fs-morph{transition:clip-path 460ms var(--ease-emphasized),scale 560ms var(--fs-spring),rotate 760ms var(--fs-spring)}
.fs-press{transition:scale 480ms var(--fs-spring),translate 480ms var(--fs-spring)}
@media (hover:hover){
.group:hover .fs-morph{clip-path:${SHAPES.soft};scale:1.1}
.group:hover .fs-turn{rotate:45deg;scale:1.08}
.group:hover .fs-lift{translate:0 -6px}
.fs-press:hover{scale:1.02}
}
.fs-lift{transition:translate 480ms var(--fs-spring)}
.group:active .fs-morph,.group:active .fs-turn{scale:.88}
.fs-press:active{scale:.95}

/* Переключатели, подписи, полосы */
@keyframes fsPop{from{transform:scale(.86,.92)}}
.fs-pop{animation:fsPop 560ms var(--fs-spring)}
@keyframes fsExpand{from{opacity:0;transform:translateY(-12px) scale(.96)}}
.fs-expand{animation:fsExpand 480ms var(--fs-spring) backwards;transform-origin:top}
@keyframes fsBar{from{transform:translateX(-102%)}}
.fs-bar{animation:fsBar 900ms var(--ease-emphasized) backwards}
@keyframes fsText{from{opacity:0;transform:translateY(18px)}}
.fs-text{animation:fsText 620ms var(--fs-spring) backwards}

/* Снимки в выдаче */
@keyframes fsTile{from{opacity:0;transform:translateY(22px) scale(.94)}}
.fs-results .fyr-photo-tile{animation:fsTile 520ms var(--ease-emphasized) backwards}
.fs-results .fyr-photo-tile:nth-child(2){animation-delay:50ms}
.fs-results .fyr-photo-tile:nth-child(3){animation-delay:100ms}
.fs-results .fyr-photo-tile:nth-child(n+4){animation-delay:150ms}

/* Карта */
@keyframes fsSheet{from{opacity:0;transform:translateY(60%)}}
@keyframes fsSheetUp{from{transform:translateY(40%)}}
@keyframes fsSide{from{opacity:0;transform:translateX(80px)}}
.fs-sheet{animation:fsSheet 520ms var(--ease-emphasized) backwards}
.fs-sheet-up{animation:fsSheetUp 480ms var(--ease-emphasized) backwards}
@media (min-width:768px){.fs-sheet{animation-name:fsSide}.fs-sheet-up{animation:none}}
.fs-pin{position:relative;cursor:pointer}
.fs-pin-body{position:absolute;inset:0;transition:scale 480ms var(--fs-spring)}
.fs-pin:hover .fs-pin-body{scale:1.14}
.fs-pin:active .fs-pin-body{scale:.9}
.fs-pin-new{animation:fsShapeIn 820ms var(--fs-spring) backwards}
@keyframes fsHalo{from{opacity:0;transform:scale(.4)}}
.fs-halo{animation:fsHalo 620ms var(--fs-spring) backwards}
.fyr-dark-map.fs-map .leaflet-tile-pane{filter:saturate(45%) sepia(14%) hue-rotate(105deg)}
.dark .fyr-dark-map.fs-map .leaflet-tile-pane{filter:invert(94%) hue-rotate(180deg) brightness(84%) contrast(84%) saturate(35%) sepia(16%) hue-rotate(110deg)}

@media (prefers-reduced-motion:reduce){
.fs-spin,.fs-unspin,.fs-float{animation:none!important}
.fs-reveal>:not([data-in]){opacity:1}
}
`;

/** Стили фигур и движения; React 19 сам поднимает их в head и не дублирует. */
export function ShapeStyles() {
  return (
    <style href="fyr-m3-expressive" precedence="default">
      {CSS}
    </style>
  );
}

/** Фигура-подложка с неподвижной подписью: при наведении поворачивается только фон. */
export function Badge({
  shape,
  className = '',
  style,
  children,
}: {
  shape: ShapeName;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  return (
    <span className={`relative flex items-center justify-center shrink-0 ${className}`} style={{ color: style?.color }}>
      <span className={`fs-${shape} fs-morph fs-turn absolute inset-0`} style={{ background: style?.background }} />
      <span className="relative">{children}</span>
    </span>
  );
}

/** Портрет в фигуре, которая медленно вращается, а сам снимок стоит ровно. */
export function SpinPortrait({ src, shape, className = '' }: { src: string; shape: ShapeName; className?: string }) {
  return (
    <span className={`fs-${shape} fs-spin block overflow-hidden ${className}`}>
      <img src={src} alt="" className="fs-unspin block w-full h-full object-cover" />
    </span>
  );
}
