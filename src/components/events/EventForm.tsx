import { useEffect, useRef, useState } from 'react';
import { CustomSelect } from '../CustomSelect';
import { Icon } from '../m3/Icon';
import type { Album, EventItem, EventRole } from '../../../shared/types';
import { ROLE_LABEL, useEscape, type EventSavePayload } from './lib';
import { btn, danger, EventIcon, Field, filled, iconBtn, inputClass, tonal, variantText } from './ui';

export interface CoverChange {
  file: File | null;
  remove: boolean;
}

const ROLES: EventRole[] = ['', 'suit', 'camera', 'both', 'guest'];

function todayYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Окно создания и правки ивента. */
export function EventForm({
  event,
  albums,
  onSave,
  onClose,
}: {
  event: EventItem | null;
  albums: Album[];
  onSave: (payload: EventSavePayload, cover: CoverChange) => Promise<void>;
  onClose: () => void;
}) {
  const coverInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(event?.title ?? '');
  const [location, setLocation] = useState(event?.location ?? '');
  const [startDate, setStartDate] = useState(event?.startDate ?? todayYmd());
  const [endDate, setEndDate] = useState(event?.endDate ?? '');
  const [statusNote, setStatusNote] = useState(event?.statusNote ?? '');
  const [url, setUrl] = useState(event?.url ?? '');
  const [role, setRole] = useState<EventRole>(event?.role ?? '');
  const [albumId, setAlbumId] = useState(event?.albumId ?? '');
  const [point, setPoint] = useState<{ lat: number | null; lng: number | null }>({
    lat: event?.lat ?? null,
    lng: event?.lng ?? null,
  });
  const [geocoding, setGeocoding] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(event?.coverUrl ?? null);
  const [removeCover, setRemoveCover] = useState(false);
  const [saving, setSaving] = useState(false);

  useEscape(!saving, onClose);

  useEffect(
    () => () => {
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl);
    },
    [coverUrl]
  );

  async function geocode() {
    const q = location.trim();
    if (!q || geocoding) return;
    setGeocoding(true);
    setGeoError('');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('geocoder');
      const [first] = (await res.json()) as Array<{ lat: string; lon: string }>;
      if (!first) {
        setGeoError('Место не найдено, попробуй уточнить название');
        return;
      }
      const lat = Number(first.lat);
      const lng = Number(first.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        setPoint({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) });
      }
    } catch {
      setGeoError('Не удалось определить координаты');
    } finally {
      setGeocoding(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startDate || saving) return;
    setSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          location: location.trim(),
          startDate,
          endDate: endDate || null,
          statusNote: statusNote.trim(),
          url: url.trim(),
          role,
          albumId: albumId || null,
          ...point,
        },
        { file: coverFile, remove: removeCover && !coverFile }
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const heading = event ? 'Изменить ивент' : 'Новый ивент';
  return (
    <div
      className="fyrev-scrim fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={(e) => void submit(e)}
        onClick={(e) => e.stopPropagation()}
        className="fyrev-sheet w-full sm:max-w-xl rounded-t-[28px] sm:rounded-[28px] p-5 sm:p-6 space-y-5 max-h-[92dvh] overflow-y-auto pb-safe-5"
        style={{ background: 'var(--surface-2)', color: 'var(--text)' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-brand text-[23px]">{heading}</h2>
          <button type="button" disabled={saving} onClick={onClose} aria-label="Закрыть" className={iconBtn}>
            <Icon name="close" />
          </button>
        </div>

        <input
          ref={coverInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setCoverFile(f);
            setRemoveCover(false);
            setCoverUrl(URL.createObjectURL(f));
          }}
        />
        {coverUrl ? (
          <div className="fyrev-swap relative h-40 rounded-[20px] overflow-hidden">
            <img src={coverUrl} alt="" className="w-full h-full object-cover" />
            <div className="absolute bottom-3 right-3 flex gap-2">
              <button type="button" onClick={() => coverInput.current?.click()} className={btn} style={tonal}>
                Заменить
              </button>
              <button
                type="button"
                onClick={() => {
                  setCoverFile(null);
                  setRemoveCover(true);
                  setCoverUrl(null);
                }}
                aria-label="Убрать обложку"
                className="fyrev-btn w-10 h-10 flex items-center justify-center cursor-pointer"
                style={tonal}
              >
                <Icon name="trash" size={20} />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => coverInput.current?.click()}
            className="w-full h-20 rounded-[20px] flex items-center justify-center gap-2 text-sm font-medium cursor-pointer"
            style={tonal}
          >
            <Icon name="upload" size={20} />
            Загрузить обложку
          </button>
        )}

        <Field label="Название">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ивент или сходка" className={inputClass} />
        </Field>

        <div className="space-y-1.5">
          <span className="text-xs font-medium" style={variantText}>
            Где
          </span>
          <div className="flex gap-2">
            <input
              aria-label="Где"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setGeoError('');
              }}
              placeholder="Москва"
              className={`${inputClass} min-w-0`}
            />
            <button
              type="button"
              disabled={!location.trim() || geocoding}
              onClick={() => void geocode()}
              className={`${btn} !h-12`}
              style={point.lat !== null ? filled : tonal}
            >
              {geocoding ? <EventIcon name="spinner" className="animate-spin" /> : <Icon name="pin" size={20} />}
              На карту
            </button>
          </div>
          {point.lat !== null && point.lng !== null && (
            <div className="flex items-center justify-between text-xs" style={variantText}>
              <span>
                {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
              </span>
              <button
                type="button"
                onClick={() => setPoint({ lat: null, lng: null })}
                className="h-8 px-2 font-medium cursor-pointer"
                style={{ color: 'var(--md-primary)' }}
              >
                Убрать с карты
              </button>
            </div>
          )}
          {geoError && (
            <div className="text-xs" style={{ color: danger.color }}>
              {geoError}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Начало">
            <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Окончание">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
          </Field>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium" style={variantText}>
            Как участвовал
          </span>
          <div className="flex flex-wrap gap-2">
            {ROLES.map((value) => {
              const active = role === value;
              return (
                <button
                  key={value || 'none'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRole(value)}
                  className="h-10 px-4 text-sm font-medium cursor-pointer"
                  style={{ borderRadius: active ? 20 : 8, ...(active ? filled : tonal) }}
                >
                  {ROLE_LABEL[value] || 'Без роли'}
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Заметка">
          <input value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder="Билет куплен или как прошло" className={inputClass} />
        </Field>
        <div className="space-y-1.5">
          <span className="text-xs font-medium" style={variantText}>
            Альбом в галерее
          </span>
          <CustomSelect
            variant="field"
            fullWidth
            className="!h-12 !text-sm"
            value={albumId}
            onChange={setAlbumId}
            ariaLabel="Альбом в галерее"
            options={[
              { value: '', label: 'Не привязан' },
              ...albums.map((a) => ({ value: a.id, label: `${a.name} (${a.photoCount})` })),
            ]}
          />
        </div>
        <Field label="Ссылка на ивент">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://... или @channel" className={inputClass} />
        </Field>

        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className={btn} style={{ color: 'var(--md-primary)' }}>
            Отмена
          </button>
          <button type="submit" disabled={saving || !title.trim() || !startDate} className={btn} style={filled}>
            {saving ? 'Сохраняю...' : event ? 'Сохранить' : 'Добавить'}
          </button>
        </div>
      </form>
    </div>
  );
}
