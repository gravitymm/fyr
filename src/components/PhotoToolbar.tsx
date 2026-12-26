import { useMemo } from 'react';
import { CustomSelect } from './CustomSelect';
import type { Photo, SubjectCluster } from '../../shared/types';

export type PhotoOrder = 'new' | 'random' | 'date';

export interface PhotoFilters {
  subjectId: string;
  place: string;
  camera: string;
}

export const NO_FILTERS: PhotoFilters = { subjectId: '', place: '', camera: '' };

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
    <div className="flex gap-0.5 w-full sm:w-auto" role="group" aria-label="Порядок снимков">
      {items.map(([id, label]) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`flex-1 sm:flex-none h-10 sm:px-6 text-sm font-medium cursor-pointer ${
              active ? 'rounded-full' : 'rounded-lg first:rounded-l-full last:rounded-r-full'
            }`}
            style={
              active
                ? { background: 'var(--md-on-secondary-container)', color: 'var(--md-secondary-container)' }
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

function unique(values: Array<string | null>): string[] {
  return Array.from(new Set(values.filter((v): v is string => Boolean(v)))).sort((a, b) => a.localeCompare(b, 'ru'));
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
  const places = useMemo(() => unique(photos.map((p) => p.place)), [photos]);
  const cameras = useMemo(() => unique(photos.map((p) => p.camera)), [photos]);
  const select = (key: keyof PhotoFilters, label: string, options: Array<{ value: string; label: string }>) =>
    options.length > 0 && (
      <CustomSelect
        value={filters[key]}
        onChange={(v) => onChange({ ...filters, [key]: v })}
        ariaLabel={label}
        options={[{ value: '', label }, ...options]}
      />
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {select(
        'subjectId',
        'Персонажи',
        people.filter((s) => s.name.trim() && !s.isHidden).map((s) => ({ value: s.id, label: s.name }))
      )}
      {select('place', 'Места', places.map((v) => ({ value: v, label: v })))}
      {select('camera', 'Камеры', cameras.map((v) => ({ value: v, label: v })))}
    </div>
  );
}
