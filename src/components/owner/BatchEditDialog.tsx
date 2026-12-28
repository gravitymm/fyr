import { useEffect, useId, useState } from 'react';
import { CustomSelect } from '../CustomSelect';
import { Icon } from '../m3/Icon';
import { MapPicker } from '../MapPicker';
import { AccessDialog, CloseButton, OutlinedField, SegmentGroup } from './AccessUi';
import type { Album, BatchPhotoPatch, Photo } from '../../../shared/types';

interface BatchEditDialogProps {
  photos: Photo[];
  albums: Album[];
  theme: 'dark' | 'light';
  busy: boolean;
  onSave: (patch: BatchPhotoPatch) => Promise<void>;
  onClose: () => void;
}

const MIXED = 'Разные значения';
const NO_ALBUM = 'none';

/** Общее значение всех выбранных фото или null, если они отличаются. */
function common<T>(photos: Photo[], read: (p: Photo) => T): T | null {
  const first = read(photos[0]);
  return photos.every((p) => read(p) === first) ? first : null;
}

const moment = (p: Photo) => new Date(p.takenAt || p.createdAt);
const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (p: Photo) => {
  const d = moment(p);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Новый день, но прежнее время снимка: порядок кадров внутри дня сохраняется. */
function moveToDay(p: Photo, day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const next = moment(p);
  next.setFullYear(y, m - 1, d);
  return next.toISOString();
}

/** Одно окно на все выбранные фото. Меняется только то, что тронули. */
export function BatchEditDialog({ photos, albums, theme, busy, onSave, onClose }: BatchEditDialogProps) {
  const descriptionId = useId();
  const [start] = useState(() => ({
    day: common(photos, localDay),
    title: common(photos, (p) => p.title),
    description: common(photos, (p) => p.description),
    place: common(photos, (p) => p.place),
    album: common(photos, (p) => p.albumId ?? NO_ALBUM),
    hidden: common(photos, (p) => p.isPrivate),
    lat: common(photos, (p) => p.lat),
    lng: common(photos, (p) => p.lng),
  }));
  // undefined: поле не трогали
  const [day, setDay] = useState<string>();
  const [title, setTitle] = useState<string>();
  const [description, setDescription] = useState<string>();
  const [place, setPlace] = useState<string>();
  const [album, setAlbum] = useState<string>();
  const [hidden, setHidden] = useState<boolean>();
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>();
  const [mapOpen, setMapOpen] = useState(false);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const changed: string[] = [];
  const patch: BatchPhotoPatch = {};
  if (day && day !== start.day) {
    patch.takenAt = Object.fromEntries(photos.map((p) => [p.id, moveToDay(p, day)]));
    changed.push('дата');
  }
  if (title?.trim() && title.trim() !== start.title) {
    patch.title = title.trim();
    changed.push('название');
  }
  if (description !== undefined && description.trim() !== start.description) {
    patch.description = description.trim();
    changed.push('описание');
  }
  if (place !== undefined && place.trim() !== start.place) {
    patch.place = place.trim();
    changed.push('место');
  }
  if (point !== undefined) {
    patch.lat = point?.lat ?? null;
    patch.lng = point?.lng ?? null;
    changed.push('точка на карте');
  }
  if (album && album !== start.album) {
    patch.albumId = album === NO_ALBUM ? null : album;
    changed.push('альбом');
  }
  if (hidden !== undefined && hidden !== start.hidden) {
    patch.isPrivate = hidden;
    changed.push('доступ');
  }

  const shownPoint =
    point !== undefined ? point : start.lat !== null && start.lng !== null ? { lat: start.lat, lng: start.lng } : null;
  const hasPoints = photos.some((p) => p.lat !== null);
  const count = photos.length;
  const textButton = 'h-11 px-3 rounded-full text-sm font-medium cursor-pointer hover:bg-[var(--accent-soft)]';

  /** Разные значения можно не только заменить, но и стереть у всех. */
  const erase = (value: string | undefined, initial: string | null, set: (v: string | undefined) => void) =>
    initial === null && !value ? (
      <button
        type="button"
        onClick={() => set(value === undefined ? '' : undefined)}
        className={`${textButton} shrink-0`}
        style={{ color: 'var(--md-primary)' }}
      >
        {value === undefined ? 'Стереть' : 'Вернуть'}
      </button>
    ) : null;
  const hint = (value: string | undefined, initial: string | null, empty: string) =>
    initial === null ? (value === undefined ? MIXED : 'Будет стёрто у всех') : empty;

  return (
    <AccessDialog
      label="Изменить выбранные фото"
      onClose={onClose}
      className="md:max-w-[640px]"
      style={{ background: 'var(--md-surface-container-high)' }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (changed.length > 0 && !busy) void onSave(patch);
        }}
      >
        <div className="p-5 md:p-6 flex flex-col gap-3">
          <div className="flex items-start gap-3 mb-1">
            <div className="flex-1 min-w-0">
              <h2 className="font-brand text-[20px] md:text-[23px]">Изменить {count} фото</h2>
              <p className="text-sm" style={{ color: 'var(--text-2)' }}>
                Поменяется только то, что ты заполнишь
              </p>
            </div>
            <CloseButton onClick={onClose} />
          </div>

          <div>
            <OutlinedField
              label={start.day === null && !day ? 'Дата съёмки, сейчас разная' : 'Дата съёмки'}
              type="date"
              min="1970-01-01"
              max="2100-12-31"
              value={day ?? start.day ?? ''}
              onChange={(e) => setDay(e.target.value || undefined)}
            />
            <p className="text-xs px-4 pt-1" style={{ color: 'var(--text-2)' }}>
              Время у каждого фото останется своим
            </p>
          </div>

          <OutlinedField
            label="Название"
            value={title ?? start.title ?? ''}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={start.title === null ? MIXED : ''}
          />

          <div className="fyra-field flex items-center pl-4 pr-1.5 py-2 min-h-14">
            <div className="flex-1 min-w-0">
              <label
                htmlFor={descriptionId}
                className="block text-[11px] leading-4 font-medium tracking-wide"
                style={{ color: 'var(--text-2)' }}
              >
                Описание
              </label>
              <textarea
                id={descriptionId}
                rows={2}
                value={description ?? start.description ?? ''}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={hint(description, start.description, 'Короткая заметка')}
                className="block w-full bg-transparent outline-none resize-none text-base leading-6 placeholder:text-[var(--md-on-surface-variant)] placeholder:opacity-100 [.dark_&]:placeholder:opacity-70"
              />
            </div>
            {erase(description, start.description, setDescription)}
          </div>

          <div className="flex items-center gap-1">
            <div className="flex-1 min-w-0">
              <OutlinedField
                label="Место съёмки"
                value={place ?? start.place ?? ''}
                onChange={(e) => setPlace(e.target.value)}
                placeholder={hint(place, start.place, 'Например, Коптево')}
              />
            </div>
            {erase(place, start.place, setPlace)}
            <button
              type="button"
              onClick={() => setMapOpen((v) => !v)}
              aria-expanded={mapOpen}
              title={mapOpen ? 'Скрыть карту' : 'Точка на карте'}
              aria-label={mapOpen ? 'Скрыть карту' : 'Точка на карте'}
              className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--accent-soft)]"
              style={{ color: 'var(--md-primary)' }}
            >
              <Icon name={mapOpen ? 'pinFill' : 'pin'} />
            </button>
          </div>
          {mapOpen && (
            <div>
              <MapPicker
                lat={shownPoint?.lat ?? null}
                lng={shownPoint?.lng ?? null}
                theme={theme}
                heightClass="h-52"
                onChange={(next) => setPoint(next)}
              />
              <div className="flex items-center justify-between gap-2 min-h-11 pl-4">
                <span className="text-sm" style={{ color: 'var(--text-2)' }}>
                  {point
                    ? 'Все выбранные фото встанут в эту точку'
                    : point === null
                      ? 'Точка будет убрана у всех'
                      : hasPoints && !shownPoint
                        ? 'Сейчас точки разные. Нажми на карту, чтобы задать одну'
                        : 'Нажми на карту, чтобы поставить точку'}
                </span>
                {(point !== undefined || hasPoints) && (
                  <button
                    type="button"
                    onClick={() => setPoint(point === undefined ? null : undefined)}
                    className={`${textButton} shrink-0`}
                    style={{ color: 'var(--md-primary)' }}
                  >
                    {point === undefined ? 'Убрать точку' : 'Вернуть'}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-base font-medium pl-1">Альбом</span>
            <CustomSelect
              value={album ?? start.album ?? ''}
              onChange={setAlbum}
              variant="field"
              fullWidth
              ariaLabel="Альбом"
              placeholder={MIXED}
              options={[{ value: NO_ALBUM, label: 'Без альбома' }, ...albums.map((a) => ({ value: a.id, label: a.name }))]}
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-base font-medium pl-1">Видят</span>
            <SegmentGroup
              label="Кто видит фото"
              value={(hidden ?? start.hidden) === null ? null : (hidden ?? start.hidden) ? 'owner' : 'all'}
              items={[
                { id: 'all', label: 'Все', icon: <Icon name="globe" size={20} /> },
                { id: 'owner', label: 'Только я', icon: <Icon name="lock" size={20} /> },
              ]}
              onChange={(v) => setHidden(v === 'owner')}
              className="flex-1"
            />
          </div>
        </div>

        <div
          className="sticky bottom-0 px-5 md:px-6 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] flex items-center justify-end gap-2"
          style={{ background: 'var(--md-surface-container-high)' }}
        >
          <span className="flex-1 min-w-0 text-sm leading-5" style={{ color: 'var(--text-2)' }} aria-live="polite">
            {changed.length > 0
              ? `Изменится у ${count} фото: ${changed.join(', ')}`
              : 'Пока ничего не изменено'}
          </span>
          <button
            type="submit"
            disabled={busy || changed.length === 0}
            className="fyra-btn h-12 px-6 shrink-0 text-sm font-medium cursor-pointer disabled:opacity-45"
            style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
          >
            {busy ? 'Сохраняю…' : 'Сохранить'}
          </button>
        </div>
      </form>
    </AccessDialog>
  );
}
