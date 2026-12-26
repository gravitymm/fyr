// Фигуры Material 3: контуры с одинаковым числом точек, поэтому одна плавно
// перетекает в другую через transition по clip-path.
import type { CSSProperties, ReactNode } from 'react';

const POINTS = 144;

function scallop(lobes: number, depth: number, phase = 0): string {
  const pts: string[] = [];
  for (let i = 0; i < POINTS; i += 1) {
    const a = (i / POINTS) * Math.PI * 2;
    const r = (50 * (1 + depth * Math.cos(lobes * (a - phase)))) / (1 + depth);
    pts.push(`${(50 + r * Math.sin(a)).toFixed(2)}% ${(50 - r * Math.cos(a)).toFixed(2)}%`);
  }
  return `polygon(${pts.join(',')})`;
}

export const SHAPES = {
  circle: scallop(1, 0),
  cookie9: scallop(9, 0.045),
  cookie12: scallop(12, 0.04),
  sunny: scallop(8, 0.07),
  verySunny: scallop(8, 0.13),
  flower: scallop(8, 0.17),
  clover: scallop(4, 0.17, Math.PI / 4),
  puffy: scallop(10, 0.06),
  gem: scallop(6, 0.06),
} as const;

export type ShapeName = keyof typeof SHAPES;

/** Порядок фигур для рядов с лицами. */
export const FACE_SHAPES: ShapeName[] = ['cookie9', 'puffy', 'circle', 'flower', 'cookie12', 'gem'];

interface ShapeProps {
  shape: ShapeName;
  /** Фигура, в которую перетекает при наведении на родителя с классом group. */
  hover?: ShapeName;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export function Shape({ shape, hover, className = '', style, children }: ShapeProps) {
  return (
    <span
      className={`fyr-shape block ${className}`}
      style={{ '--shape': SHAPES[shape], '--shape-hover': SHAPES[hover ?? shape], ...style } as CSSProperties}
    >
      {children}
    </span>
  );
}
