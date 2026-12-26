// Выбор снимков для альбома. Рисуются только ряды рядом с экраном, поэтому тысячи снимков не тормозят.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Photo } from '../../../shared/types';
import { SegmentedSwitch, plural } from '../albums/shared';
import { GAP, buildJustifiedRows } from '../events/justified';
import { Icon } from '../m3/Icon';
import { Shape } from '../m3/shapes';
import { subStyle } from './ManageScreen';

type Filter = 'all' | 'favorites' | 'free';
const BUFFER = 600;

const PickTile = memo(function PickTile({
  photo,
  left,
  width,
  selected,
  note,
  onToggle,
}: {
  photo: Photo;
  left: number;
  width: number;
  selected: boolean;
  note: string;
  onToggle: (id: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${photo.title || 'Снимок'}${note ? `, сейчас в альбоме «${note}»` : ''}`}
      title={photo.title}
      onClick={() => onToggle(photo.id)}
      className="manage-pick inset-y-0 cursor-pointer"
      style={{ left, width, backgroundColor: selected ? undefined : 'var(--surface-2)' }}
    >
      <span className="manage-pick-img">
        <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" draggable={false} className="w-full h-full object-cover block" />
      </span>
      {selected && (
        <Shape
          shape="cookie9"
          className="manage-pop !absolute top-4 right-4 w-8 h-8"
          style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
        >
          <span className="w-full h-full flex items-center justify-center">
            <Icon name="check" size={20} />
          </span>
        </Shape>
      )}
      {note && (
        <span
          className={`absolute ${selected ? 'left-5 bottom-5 max-w-[calc(100%-40px)]' : 'left-3 bottom-3 max-w-[calc(100%-24px)]'} h-7 px-3 rounded-full inline-flex items-center gap-1 text-xs font-medium`}
          style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
        >
          <Icon name="folder" size={16} />
          <span className="truncate">{note}</span>
        </span>
      )}
    </button>
  );
});

export function ManagePhotoPicker({
  photos,
  selected,
  failed,
  onRetry,
  onToggle,
}: {
  /** null, пока снимки загружаются */
  photos: Photo[] | null;
  selected: ReadonlySet<string>;
  failed: boolean;
  onRetry: () => void;
  onToggle: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => Math.min(836, window.innerWidth - 32));
  // offsetWidth, а не getBoundingClientRect: лист въезжает с уменьшением, и размер вышел бы меньше
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [range, setRange] = useState<[number, number]>([0, 1600]);

  const list = useMemo(() => {
    const all = photos ?? [];
    if (filter === 'favorites') return all.filter((p) => p.isFavorite);
    if (filter === 'free') return all.filter((p) => !p.albumId);
    return all;
  }, [photos, filter]);

  const { rows, height } = useMemo(() => {
    let top = 0;
    const placed = buildJustifiedRows(list, width).map((row) => {
      const at = top;
      top += row.height + GAP;
      let left = 0;
      const items = row.items.map((it) => {
        const x = left;
        left += it.width + GAP;
        return { photo: it.item, width: it.width, left: x };
      });
      return { top: at, height: row.height, items };
    });
    return { rows: placed, height: Math.max(0, top - GAP) };
  }, [list, width]);

  // Прокручивается либо весь экран, либо колонка: ловим оба случая
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const top = -el.getBoundingClientRect().top;
      const from = Math.floor((top - BUFFER) / 200) * 200;
      const to = from + Math.ceil((window.innerHeight + BUFFER * 2) / 200) * 200 + 200;
      setRange((prev) => (prev[0] === from && prev[1] === to ? prev : [from, to]));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    document.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [height]);

  const moving = useMemo(
    () => (photos ?? []).filter((p) => p.albumId && selected.has(p.id)).length,
    [photos, selected]
  );

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: 'Все' },
    { id: 'favorites', label: 'Избранное' },
    { id: 'free', label: 'Без альбома' },
  ];

  return (
    <section aria-label="Выбор фото">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h2 className="font-brand text-[23px] md:text-[26px]">Выберите фото</h2>
          <p className="text-base font-medium" style={subStyle} aria-live="polite">
            Выбрано {selected.size}
          </p>
        </div>
        <SegmentedSwitch value={filter} label="Какие снимки показать" items={filters} onChange={setFilter} />
        {moving > 0 && (
          <p className="manage-pop w-full rounded-2xl px-4 py-3 text-sm" style={{ background: 'var(--md-surface-container)' }}>
            {moving} {plural(moving, 'снимок переедет', 'снимка переедут', 'снимков переедут')} сюда из других альбомов. Один снимок
            может быть только в одном альбоме.
          </p>
        )}
      </div>

      <div ref={ref} className="relative" style={{ height: photos && list.length > 0 ? height : undefined }}>
        {failed ? (
          <div className="rounded-[28px] py-12 px-6 text-center" style={{ background: 'var(--md-surface-container)' }}>
            <p className="text-base mb-4">Не получилось загрузить снимки</p>
            <button
              type="button"
              onClick={onRetry}
              className="h-11 px-5 rounded-full text-sm font-medium cursor-pointer"
              style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
            >
              Попробовать ещё раз
            </button>
          </div>
        ) : !photos ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-[190px] rounded-2xl animate-pulse" style={{ background: 'var(--surface-2)' }} />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="fyr-rise rounded-[28px] py-12 px-6 flex flex-col items-center gap-3" style={{ background: 'var(--md-surface-container)' }}>
            <Icon name="image" size={40} />
            <p className="font-brand text-[17px]">Здесь пусто</p>
          </div>
        ) : (
          rows
            .filter((r) => r.top + r.height >= range[0] && r.top <= range[1])
            .map((r) => (
              <div key={r.items[0].photo.id} className="absolute inset-x-0" style={{ top: r.top, height: r.height }}>
                {r.items.map(({ photo, left, width: w }) => (
                  <PickTile
                    key={photo.id}
                    photo={photo}
                    left={left}
                    width={w}
                    selected={selected.has(photo.id)}
                    note={photo.albumId ? photo.albumName || 'другой альбом' : ''}
                    onToggle={onToggle}
                  />
                ))}
              </div>
            ))
        )}
      </div>
    </section>
  );
}
