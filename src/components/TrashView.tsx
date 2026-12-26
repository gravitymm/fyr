import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Photo } from '../../shared/types';
import { SegmentedSwitch, filled, mediumUrl, pill, plural, tonal } from './albums/shared';
import { useConfirm } from './ConfirmDialog';
import { GAP, aspectOf, buildJustifiedRows } from './events/justified';
import { useWidth } from './events/useWidth';
import { Icon } from './m3/Icon';
import { reveal, useCountUp } from './m3/motion';
import { Shape, type ShapeName } from './m3/shapes';
import { ManageIcon, heroStyle, step } from './owner/ManageScreen';

interface TrashViewProps {
  photos: Photo[];
  loading: boolean;
  onRestorePhoto: (id: string) => Promise<void>;
  onRestoreAll: () => Promise<void>;
  onDeletePermanent: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

type TrashSort = 'term' | 'date';

/** Сколько ждать после «Очистить», прежде чем снимки удалятся навсегда. */
const UNDO_MS = 7000;
const PAGE = 60;

function getRemainingDays(deletedAt?: string | null): number {
  if (!deletedAt) return 30;
  const ts = new Date(deletedAt).getTime();
  if (Number.isNaN(ts)) return 30;
  const elapsedDays = Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000));
  return Math.max(0, 30 - elapsedDays);
}

const dayWord = (n: number) => plural(n, 'день', 'дня', 'дней');
const when = (value?: string | null) => (value && Date.parse(value)) || 0;

export function TrashView({ photos, loading, onRestorePhoto, onRestoreAll, onDeletePermanent, onEmptyTrash }: TrashViewProps) {
  const confirm = useConfirm();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [sort, setSort] = useState<TrashSort>('term');
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [emptying, setEmptying] = useState(false);
  const [error, setError] = useState('');
  const total = useCountUp(photos.length);
  const wide = width >= 960;

  // «Очистить» срабатывает с задержкой, чтобы можно было передумать
  const timer = useRef<number | null>(null);
  const emptyRef = useRef(onEmptyTrash);
  emptyRef.current = onEmptyTrash;

  useEffect(
    () => () => {
      // Ушли со страницы раньше срока: удаление уже подтверждено, доводим до конца
      if (timer.current === null) return;
      window.clearTimeout(timer.current);
      timer.current = null;
      void emptyRef.current().catch(() => undefined);
    },
    []
  );

  function cancelEmptying() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setEmptying(false);
  }

  async function run(action: () => Promise<void>) {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось, попробуйте ещё раз');
    }
  }

  async function runFor(id: string, action: () => Promise<void>) {
    setBusy((prev) => new Set(prev).add(id));
    await run(action);
    setBusy((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  async function askEmpty() {
    const ok = await confirm({
      title: `Очистить корзину (${photos.length} шт.)?`,
      description: 'Все фотографии в корзине будут удалены навсегда без возможности восстановления.',
      confirmLabel: 'Очистить навсегда',
    });
    if (!ok) return;
    setError('');
    setEmptying(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void run(() => emptyRef.current()).then(() => setEmptying(false));
    }, UNDO_MS);
  }

  async function askDelete(photo: Photo) {
    const ok = await confirm({
      title: `Удалить «${photo.title}» навсегда?`,
      description: 'Восстановить фотографию после этого будет невозможно.',
      confirmLabel: 'Удалить навсегда',
    });
    if (ok) await runFor(photo.id, () => onDeletePermanent(photo.id));
  }

  const byTerm = useMemo(
    () => [...photos].sort((a, b) => (when(a.deletedAt) || Infinity) - (when(b.deletedAt) || Infinity)),
    [photos]
  );
  const soonest = byTerm[0];
  const side = wide ? byTerm.slice(1, 3) : [];
  const rest = useMemo(() => {
    const list = byTerm.slice(wide ? 3 : 1);
    if (sort === 'date') list.sort((a, b) => when(b.takenAt || b.createdAt) - when(a.takenAt || a.createdAt));
    return list;
  }, [byTerm, wide, sort]);
  const shown = useMemo(() => rest.slice(0, limit), [rest, limit]);

  const more = useRef<HTMLDivElement>(null);
  const hasMore = rest.length > limit;
  useEffect(() => {
    if (!hasMore || !more.current) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setLimit((n) => n + PAGE), {
      rootMargin: '800px',
    });
    io.observe(more.current);
    return () => io.disconnect();
  }, [hasMore, limit]);

  const actions = (photo: Photo, large = false) => (
    <>
      {large ? (
        <button
          type="button"
          disabled={busy.has(photo.id)}
          onClick={() => void runFor(photo.id, () => onRestorePhoto(photo.id))}
          className={`${pill} !h-11 !px-4 !text-sm max-lg:hidden disabled:opacity-50`}
          style={filled}
        >
          <ManageIcon name="undo" size={20} />
          Вернуть
        </button>
      ) : null}
      <button
        type="button"
        disabled={busy.has(photo.id)}
        onClick={() => void runFor(photo.id, () => onRestorePhoto(photo.id))}
        title="Вернуть в архив"
        aria-label={`Вернуть «${photo.title}»`}
        className={`manage-round w-11 h-11 rounded-[22px] shrink-0 inline-flex items-center justify-center cursor-pointer disabled:opacity-50 ${large ? 'lg:hidden' : ''}`}
        style={filled}
      >
        <ManageIcon name="undo" size={22} className="manage-undo" />
      </button>
      <button
        type="button"
        disabled={busy.has(photo.id)}
        onClick={() => void askDelete(photo)}
        title="Удалить навсегда"
        aria-label={`Удалить «${photo.title}» навсегда`}
        className="manage-round w-11 h-11 rounded-[22px] shrink-0 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
        style={tonal}
      >
        <Icon name="trash" />
      </button>
    </>
  );

  const tile = (photo: Photo, style: CSSProperties, index: number, src = photo.thumbUrl) => {
    const days = getRemainingDays(photo.deletedAt);
    // На узком снимке срок не помещается рядом с кнопками, он уходит вниз
    const chipOnTop = wide && !(typeof style.width === 'number' && style.width < 220);
    return (
      <article
        key={photo.id}
        ref={reveal}
        className="fx-rise manage-trash-tile group relative overflow-hidden rounded-[20px]"
        style={{ ...step(index % 6), background: 'var(--surface-2)', ...fading, ...style }}
      >
        <img src={src} alt={photo.title} loading="lazy" decoding="async" className="fx-zoom absolute inset-0 w-full h-full object-cover" />
        <span
          className={`absolute left-3 ${chipOnTop ? 'top-3' : 'bottom-3'} h-9 px-3.5 rounded-full inline-flex items-center text-sm font-medium`}
          style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
        >
          {days === 0 ? 'Сегодня' : `${days} ${dayWord(days)}`}
        </span>
        <div className="absolute top-2 right-2 flex gap-1.5">{actions(photo)}</div>
        {photo.title && chipOnTop && (
          <span
            className="manage-title absolute left-3 bottom-3 max-w-[calc(100%-24px)] h-9 px-3.5 rounded-full inline-flex items-center text-sm"
            style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
          >
            <span className="truncate">{photo.title}</span>
          </span>
        )}
      </article>
    );
  };

  const fading: CSSProperties = emptying ? { opacity: 0.4, filter: 'grayscale(1)' } : {};
  const heroShapes: Array<[ShapeName, ShapeName, string]> = [
    ['cookie9', 'sunny', 'left-1/2 -translate-x-1/2 top-3.5 w-[136px] h-[136px] lg:left-5 lg:translate-x-0 lg:top-7 lg:w-[156px] lg:h-[156px] z-10'],
    ['cookie4', 'cookie7', 'right-4 top-4 w-[122px] h-[122px] lg:right-4 lg:top-5 lg:w-[140px] lg:h-[140px]'],
    ['flower', 'cookie12', 'left-3 top-6 w-[108px] h-[108px] lg:left-auto lg:right-4 lg:top-[126px] lg:w-[116px] lg:h-[116px] lg:z-20'],
  ];

  const masonry = (list: Photo[]) => {
    const columns: Array<{ height: number; items: Array<{ photo: Photo; height: number; index: number }> }> = [
      { height: 0, items: [] },
      { height: 0, items: [] },
    ];
    const w = (width - GAP) / 2;
    list.forEach((photo, index) => {
      const column = columns[0].height <= columns[1].height ? columns[0] : columns[1];
      const height = Math.round(Math.min(w * 1.13, Math.max(w * 0.81, w / aspectOf(photo))));
      column.items.push({ photo, height, index });
      column.height += height + GAP;
    });
    return columns;
  };

  return (
    <div ref={ref} className="manage-hit w-full">
      <h1 className="font-brand text-[23px] mb-3">Корзина</h1>

      {loading && photos.length === 0 ? (
        <div className="grid lg:grid-cols-[320px_minmax(0,1fr)_308px] gap-4" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[360px] lg:h-[420px] rounded-[28px] animate-pulse" style={{ background: 'var(--surface-2)' }} />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <div className="fyr-rise group rounded-[28px] py-16 px-6 flex flex-col items-center text-center" style={{ background: 'var(--surface)' }}>
          <Shape shape="verySunny" hover="cookie12" idle="sway" className="w-28 h-28" style={tonal}>
            <span className="w-full h-full flex items-center justify-center">
              <Icon name="trash" size={40} />
            </span>
          </Shape>
          <div className="font-brand text-[23px] mt-6">Корзина пуста</div>
          <p className="text-base mt-2 max-w-sm" style={{ color: 'var(--text-2)' }}>
            Удалённые фото хранятся здесь 30 дней, потом исчезают насовсем
          </p>
        </div>
      ) : (
        <>
          <div
            className={`grid gap-4 md:grid-cols-[320px_minmax(0,1fr)] ${side.length > 0 ? 'lg:grid-cols-[320px_minmax(0,1fr)_minmax(240px,308px)]' : ''}`}
          >
            <section
              ref={reveal}
              className="fx-rise group relative overflow-hidden rounded-[28px] h-[364px] md:h-[420px] flex flex-col justify-end p-6 lg:p-7"
              style={{ ...heroStyle, ...step(0) }}
            >
              {byTerm.slice(0, 3).map((photo, i) => (
                <span key={photo.id} className={`absolute ${heroShapes[i][2]}`}>
                  <Shape shape={heroShapes[i][0]} hover={heroShapes[i][1]} className="w-full h-full">
                    <img src={photo.thumbUrl} alt="" />
                  </Shape>
                </span>
              ))}
              <div className="relative font-brand text-[36px] leading-tight">{total} фото</div>
              <p className="relative text-base font-medium mt-1 max-w-[290px]">Хранятся 30 дней, потом исчезают насовсем</p>
              <div className="relative flex items-center gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    cancelEmptying();
                    void run(onRestoreAll);
                  }}
                  className={`${pill} md:!h-11 md:!px-4 md:!text-sm`}
                  style={filled}
                >
                  <ManageIcon name="undo" size={20} />
                  Вернуть всё
                </button>
                <button
                  type="button"
                  disabled={emptying}
                  onClick={() => void askEmpty()}
                  aria-label="Очистить корзину"
                  title="Очистить корзину"
                  className="h-14 w-14 md:h-11 md:w-auto md:px-4 rounded-full inline-flex items-center justify-center text-sm font-medium cursor-pointer disabled:opacity-50"
                  style={tonal}
                >
                  <span className="md:hidden inline-flex">
                    <Icon name="trash" />
                  </span>
                  <span className="hidden md:inline">Очистить</span>
                </button>
              </div>
            </section>

            <section
              key={soonest.id}
              ref={reveal}
              aria-label="Скоро исчезнет"
              className="fx-rise manage-trash-tile group relative overflow-hidden rounded-[28px] h-[380px] md:h-[420px]"
              style={{ ...step(1), background: 'var(--surface-2)', ...fading }}
            >
              <img src={mediumUrl(soonest.thumbUrl)} alt={soonest.title} className="fx-zoom absolute inset-0 w-full h-full object-cover" />
              <Shape
                shape="sunny"
                hover="cookie12"
                className="!absolute top-6 right-6 w-[106px] h-[106px] lg:w-[126px] lg:h-[126px]"
                style={{ background: 'var(--md-tertiary)', color: 'var(--md-surface)' }}
              >
                <span className="w-full h-full flex flex-col items-center justify-center text-center">
                  {getRemainingDays(soonest.deletedAt) === 0 ? (
                    <span className="text-base font-medium">сегодня</span>
                  ) : (
                    <>
                      <span className="font-brand text-[36px] leading-none">{getRemainingDays(soonest.deletedAt)}</span>
                      <span className="text-base font-medium leading-5">{dayWord(getRemainingDays(soonest.deletedAt))}</span>
                    </>
                  )}
                </span>
              </Shape>
              <div
                className="absolute left-4 right-4 bottom-4 lg:left-6 lg:right-auto lg:bottom-6 lg:max-w-[calc(100%-48px)] min-h-[72px] rounded-[28px] pl-5 pr-4 py-3 flex items-center gap-2"
                style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
              >
                <div className="min-w-0 mr-auto lg:mr-4">
                  <h2 className="font-brand text-[17px]">Скоро исчезнет</h2>
                  <p className="hidden lg:block text-sm font-medium truncate" style={{ color: 'var(--text-2)' }}>
                    Можно вернуть в архив
                  </p>
                </div>
                {actions(soonest, true)}
              </div>
            </section>

            {side.length > 0 && (
              <div className="flex flex-col gap-4 h-[420px]">
                {side.map((photo, i) => tile(photo, { flex: 1, minHeight: 0 }, i + 2))}
              </div>
            )}
          </div>

          {rest.length > 0 && (
            <section className="mt-9">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <h2 className="font-brand text-[23px] md:text-[26px]">Остальные снимки</h2>
                <SegmentedSwitch
                  value={sort}
                  label="Порядок снимков"
                  onChange={(next) => {
                    setSort(next);
                    setLimit(PAGE);
                  }}
                  items={[
                    { id: 'term', label: 'По сроку' },
                    { id: 'date', label: 'По дате' },
                  ]}
                />
              </div>
              {width >= 640 ? (
                <div className="flex flex-col gap-2" key={sort}>
                  {buildJustifiedRows(shown, width).map((row) => (
                    <div key={row.items[0].item.id} className="flex gap-2" style={{ height: row.height }}>
                      {row.items.map(({ item, index, width: w }) => tile(item, { width: w }, index))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 items-start" key={sort}>
                  {masonry(shown).map((column, c) => (
                    <div key={c} className="flex flex-col gap-2 min-w-0">
                      {column.items.map(({ photo, height, index }) => tile(photo, { height }, index))}
                    </div>
                  ))}
                </div>
              )}
              {hasMore && <div ref={more} className="h-px" />}
            </section>
          )}
        </>
      )}

      {(emptying || error) && (
        <div
          role="status"
          className="manage-snack fixed z-[60] left-4 right-4 md:left-[calc(50%+40px)] md:right-auto md:w-[400px] md:-ml-[200px] bottom-[calc(84px+env(safe-area-inset-bottom,0px))] md:bottom-10 min-h-12 rounded-lg overflow-hidden flex items-center gap-2 pl-4 pr-1 shadow-lg text-sm"
          style={{ background: 'var(--md-on-surface)', color: 'var(--md-surface)' }}
        >
          <span className="flex-1 py-3">
            {error || `${photos.length} фото ${plural(photos.length, 'удалится', 'удалятся', 'удалятся')} навсегда`}
          </span>
          <button
            type="button"
            onClick={() => (error ? setError('') : cancelEmptying())}
            className="h-11 px-4 rounded-full font-medium cursor-pointer"
            style={{ color: 'var(--md-primary-container)' }}
          >
            {error ? 'Понятно' : 'Отменить'}
          </button>
          {!error && (
            <span
              className="manage-snack-time absolute left-0 bottom-0 h-[3px] w-full"
              style={{ background: 'var(--md-primary-container)', '--time': `${UNDO_MS}ms` } as CSSProperties}
            />
          )}
        </div>
      )}
    </div>
  );
}
