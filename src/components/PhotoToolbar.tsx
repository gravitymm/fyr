import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './m3/Icon';
import type { Photo, SubjectCluster } from '../../shared/types';

export type PhotoOrder = 'new' | 'random' | 'date';

export interface PhotoFilters {
  subjectId: string;
  place: string;
  camera: string;
  lens: string;
}

export const NO_FILTERS: PhotoFilters = { subjectId: '', place: '', camera: '', lens: '' };

/** Особое значение фильтра мест: все снимки с координатами. */
const ON_MAP = '@map';

export function matchesFilters(p: Photo, filters: PhotoFilters): boolean {
  return (
    (!filters.place || (filters.place === ON_MAP ? p.lat !== null && p.lng !== null : p.place === filters.place)) &&
    (!filters.camera || p.camera === filters.camera) &&
    (!filters.lens || p.lens === filters.lens)
  );
}

export function OrderSwitch({
  value,
  onChange,
}: {
  value: PhotoOrder;
  onChange: (next: PhotoOrder) => void;
}) {
  const items: Array<[PhotoOrder, string]> = [
    ['new', 'Новые'],
    ['random', 'Случайные'],
    ['date', 'По датам'],
  ];
  return (
    <div className="flex gap-0.5 w-full sm:w-[400px]" role="group" aria-label="Порядок снимков">
      {items.map(([id, label]) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`fx-seg basis-0 min-w-0 h-10 text-sm font-medium cursor-pointer whitespace-nowrap ${active ? 'fyr-seg-on' : ''}`}
            style={
              active
                ? undefined
                : { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
            }
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Значения поля с числом снимков, частые первыми. */
function tally(photos: Photo[], key: 'place' | 'camera' | 'lens'): Array<{ value: string; count: number }> {
  const map = new Map<string, number>();
  for (const p of photos) {
    const v = p[key];
    if (v) map.set(v, (map.get(v) || 0) + 1);
  }
  return Array.from(map, ([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
}

const cameraLabel = (v: string) => v.replace(/^NIKON CORPORATION\s+/i, '');

function lensLabel(v: string): string {
  const mm = v.match(/\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*mm/i);
  return mm ? `${mm[0].replace(/\s+/g, '')}${/\bart\b/i.test(v) ? ' Art' : ''}` : v;
}

const chip = 'fx-chip h-8 px-3 shrink-0 inline-flex items-center gap-1 text-sm font-medium border cursor-pointer whitespace-nowrap';
const chipStyle = (on: boolean) =>
  on
    ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)', borderColor: 'transparent' }
    : { borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' };

interface Option {
  value: string;
  label: string;
  count?: number;
}

/** Чип-фильтр с меню: при выборе меняет форму и цвет. */
function FilterChip({
  icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: IconName;
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  // Меню не должно вылезать за правый край телефона
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return;
    const over = rootRef.current!.getBoundingClientRect().left + menu.offsetWidth + 12 - document.documentElement.clientWidth;
    menu.style.left = `${Math.min(0, -over)}px`;
  }, [open]);

  if (options.length === 0) return null;
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  const row = 'w-full min-h-12 px-3 flex items-center gap-2 rounded-xl text-sm text-left cursor-pointer hover:bg-[var(--accent-soft)]';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-on={Boolean(selected)}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={`${chip} !pr-1.5`}
        style={chipStyle(Boolean(selected))}
      >
        {selected ? (
          <span className="fx-chip-check">
            <Icon name="check" size={18} />
          </span>
        ) : (
          <Icon name={icon} size={18} className="max-[400px]:hidden" />
        )}
        <span className="max-w-40 truncate">{selected?.label || label}</span>
        <span className="fx-chevron inline-flex">
          <Icon name="dropDown" size={20} />
        </span>
      </button>
      {open && (
        <div
          ref={menuRef}
          role="listbox"
          aria-label={label}
          className="fx-menu absolute left-0 top-10 z-20 w-72 max-w-[calc(100vw-24px)] max-h-80 overflow-y-auto rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--md-surface-container-highest)', transformOrigin: 'top left' }}
        >
          {selected && (
            <button type="button" role="option" aria-selected={false} onClick={() => pick('')} className={row} style={{ color: 'var(--md-primary)' }}>
              <Icon name="close" size={20} />
              Сбросить
            </button>
          )}
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} onClick={() => pick(o.value)} className={row}>
              <span className="flex-1 min-w-0 truncate">{o.label}</span>
              {o.value === value ? (
                <Icon name="check" size={20} />
              ) : (
                o.count !== undefined && <span style={{ color: 'var(--text-2)' }}>{o.count}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FilterRow({
  photos,
  people,
  filters,
  onChange,
}: {
  photos: Photo[];
  people: SubjectCluster[];
  filters: PhotoFilters;
  onChange: (next: PhotoFilters) => void;
}) {
  const places = useMemo(() => {
    const onMap = photos.filter((p) => p.lat !== null && p.lng !== null).length;
    return [
      ...(onMap ? [{ value: ON_MAP, label: 'С местом на карте', count: onMap }] : []),
      ...tally(photos, 'place').map((v) => ({ ...v, label: v.value })),
    ];
  }, [photos]);
  const cameras = useMemo(() => tally(photos, 'camera').map((v) => ({ value: v.value, label: cameraLabel(v.value), count: v.count })), [photos]);
  const allLenses = useMemo(() => tally(photos, 'lens').map((v) => ({ value: v.value, label: lensLabel(v.value), count: v.count })), [photos]);
  const lenses = useMemo(() => allLenses.slice(0, 3), [allLenses]);
  const characters = useMemo(
    () =>
      people
        .filter((s) => s.name.trim() && !s.isHidden)
        .sort((a, b) => b.photoCount - a.photoCount)
        .map((s) => ({ value: s.id, label: s.name, count: s.photoCount })),
    [people]
  );
  const set = (key: keyof PhotoFilters) => (value: string) => onChange({ ...filters, [key]: value });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterChip icon="person" label="Персонажи" value={filters.subjectId} options={characters} onChange={set('subjectId')} />
      <FilterChip icon="pin" label="Места" value={filters.place} options={places} onChange={set('place')} />
      <FilterChip icon="camera" label="Камеры" value={filters.camera} options={cameras} onChange={set('camera')} />
      <div className="lg:hidden">
        <FilterChip icon="camera" label="Объективы" value={filters.lens} options={allLenses} onChange={set('lens')} />
      </div>
      {lenses.map((l) => {
        const on = filters.lens === l.value;
        return (
          <button
            key={l.value}
            type="button"
            data-on={on}
            aria-pressed={on}
            title={l.value}
            onClick={() => set('lens')(on ? '' : l.value)}
            className={`${chip} max-lg:hidden`}
            style={chipStyle(on)}
          >
            <span className="fx-chip-check">
              <Icon name="check" size={18} />
            </span>
            {l.label}
          </button>
        );
      })}
    </div>
  );
}
