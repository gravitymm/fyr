import { SHAPES, type ShapeName } from '../m3/shapes';

/**
 * Фигуры сетки «Все персонажи» и во что они превращаются при наведении.
 * Девять разных и только полные, чтобы не резать мордочки; похожие стоят не подряд.
 */
const CARD_SHAPES: Array<[ShapeName, ShapeName]> = [
  ['circle', 'flower'],
  ['cookie12', 'burst'],
  ['cookie4', 'sunny'],
  ['sunny', 'heart'],
  ['clover', 'cookie7'],
  ['cookie7', 'verySunny'],
  ['arch', 'cookie9'],
  ['cookie9', 'heart'],
  ['clover8', 'circle'],
];
const COUNT = CARD_SHAPES.length;
/** Больше всего колонок в сетке: на таком расстоянии фигуры ещё не повторяются. */
const MAX_COLUMNS = 7;

const remembered = new Map<string, number>();

/**
 * Номер фигуры для каждой карточки. Персонаж держит свою фигуру, когда список
 * меняется, и уступает, только если рядом (слева или сверху) уже стоит такая же.
 */
export function assignShapes(ids: string[]): number[] {
  const out: number[] = [];
  ids.forEach((id, i) => {
    const near = out.slice(-MAX_COLUMNS);
    let n = remembered.get(id) ?? (i ? out[i - 1] + 1 : 0) % COUNT;
    while (near.includes(n)) n = (n + 1) % COUNT;
    remembered.set(id, n);
    out.push(n);
  });
  return out;
}

// Контуры длинные, а карточек до двух тысяч: пишем их один раз в стили, а не в каждую карточку
const CSS = `
${CARD_SHAPES.map(([shape, hover], i) => `.fp-${i}{--fx-shape:${SHAPES[shape]};--fx-hover:${SHAPES[hover]}}`).join('\n')}
.fp-face{transition:clip-path 620ms var(--spring),scale 620ms var(--spring),transform 420ms var(--spring)}
.fp-picked .fp-face{transform:scale(.88)}
.fp-badge{box-shadow:0 0 0 3px var(--bg)}
`;

export function PeopleShapeStyles() {
  return (
    <style href="fyr-people-shapes" precedence="default">
      {CSS}
    </style>
  );
}
