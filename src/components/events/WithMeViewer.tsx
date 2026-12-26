import { useEffect, useRef, useState } from 'react';
import { useConfirm } from '../ConfirmDialog';
import { CustomSelect } from '../CustomSelect';
import { isEditableTarget } from '../../utils/keyboard';
import { Icon } from '../m3/Icon';
import type { EventItem, PhotoWithMe } from '../../../shared/types';
import { authorUrl, shownName, useEscape } from './lib';
import { btn, danger, EventIcon, Field, filled, iconBtn, inputClass, tonal, variantText } from './ui';

export type WithMePatch = Partial<{
  photographer: string;
  photographerLink: string;
  eventId: string | null;
  caption: string;
  takenAt: string | null;
}>;

interface WithMeViewerProps {
  list: PhotoWithMe[];
  startIndex: number;
  startEditing?: boolean;
  onClose: () => void;
  onCopySuccess?: (msg: string) => void;
  onSelectEvent?: (eventId: string) => void;
  /** Действия владельца; без них просмотр только для чтения. */
  owner?: {
    events: EventItem[];
    onApprove: (id: string) => Promise<void>;
    onUpdate: (id: string, patch: WithMePatch) => Promise<PhotoWithMe>;
    onDelete: (id: string) => Promise<void>;
  };
}

const DATE = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export function photoDate(photo: PhotoWithMe): string {
  const d = new Date(photo.takenAt || photo.createdAt);
  return Number.isNaN(d.getTime()) ? '' : DATE.format(d);
}

function EditForm({
  photo,
  events,
  onSave,
  onDone,
}: {
  photo: PhotoWithMe;
  events: EventItem[];
  onSave: (patch: WithMePatch) => Promise<unknown>;
  onDone: () => void;
}) {
  const [photographer, setPhotographer] = useState(photo.photographer || '');
  const [link, setLink] = useState(photo.photographerLink || '');
  const [eventId, setEventId] = useState(photo.eventId || '');
  const [caption, setCaption] = useState(photo.caption || '');
  const [date, setDate] = useState(photo.takenAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '');
  const [saving, setSaving] = useState(false);

  useEscape(!saving, onDone);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        photographer: photographer.trim(),
        photographerLink: link.trim(),
        eventId: eventId || null,
        caption: caption.trim(),
        takenAt: date ? `${date}T12:00:00.000Z` : null,
      });
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="fyrev-swap space-y-3">
      <h2 className="font-brand text-[17px]">Изменить фото</h2>
      <Field label="Автор">
        <input value={photographer} onChange={(e) => setPhotographer(e.target.value)} placeholder="Имя или @ник" className={inputClass} />
      </Field>
      <Field label="Ссылка автора">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="@username или https://..." className={inputClass} />
      </Field>
      <div className="space-y-1.5">
        <span className="text-xs font-medium" style={variantText}>
          Ивент
        </span>
        <CustomSelect
          variant="field"
          fullWidth
          className="!h-12 !text-sm"
          value={eventId}
          onChange={setEventId}
          ariaLabel="Ивент"
          options={[
            { value: '', label: 'Без ивента' },
            ...events.map((ev) => ({ value: ev.id, label: `${ev.startDate}, ${ev.title}` })),
          ]}
        />
      </div>
      <Field label="Дата съёмки">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Описание">
        <textarea
          rows={3}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Кто на фото или заметка"
          className={`${inputClass} !h-auto py-3 resize-y`}
        />
      </Field>
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={saving} className={`${btn} flex-1`} style={filled}>
          {saving ? 'Сохраняю...' : 'Сохранить'}
        </button>
        <button type="button" disabled={saving} onClick={onDone} className={btn} style={tonal}>
          Отмена
        </button>
      </div>
    </form>
  );
}

/** Просмотр снимков «Фото со мной» во весь экран. */
export function WithMeViewer({
  list,
  startIndex,
  startEditing = false,
  onClose,
  onCopySuccess,
  onSelectEvent,
  owner,
}: WithMeViewerProps) {
  const confirm = useConfirm();
  const [index, setIndex] = useState(startIndex);
  const [editing, setEditing] = useState(startEditing && Boolean(owner));
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const activeThumb = useRef<HTMLButtonElement>(null);
  const direction = useRef(0);
  const touchX = useRef<number | null>(null);

  const photo = list[index];
  const last = list.length - 1;

  function go(next: number) {
    if (next < 0 || next > last || next === index) return;
    direction.current = next > index ? 1 : -1;
    setEditing(false);
    setCopied(false);
    setIndex(next);
  }

  useEscape(!editing, onClose);

  useEffect(() => {
    activeThumb.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [index]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editing || isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      let next: number;
      if (e.key === 'ArrowLeft' || e.code === 'KeyA') next = index - 1;
      else if (e.key === 'ArrowRight' || e.code === 'KeyD') next = index + 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = last;
      else return;
      e.preventDefault();
      go(next);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!photo) return null;

  async function copyLink() {
    const path = window.location.pathname.replace(/\/about(\/.*)?$/, '/about/photos');
    const url = `${window.location.origin}${path}?photo=${encodeURIComponent(photo.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onCopySuccess?.('Ссылка на фото скопирована');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopySuccess?.(url);
    }
  }

  const author = authorUrl(photo.photographerLink);
  const loaded = loadedUrl === photo.mediumUrl;
  const fact = (label: string, value: React.ReactNode) => (
    <div>
      <div className="text-xs font-medium" style={variantText}>
        {label}
      </div>
      <div className="text-base mt-0.5 whitespace-pre-line break-words">{value}</div>
    </div>
  );
  const arrow = (direction: -1 | 1) => (
    <button
      type="button"
      onClick={() => go(index + direction)}
      aria-label={direction < 0 ? 'Предыдущее фото' : 'Следующее фото'}
      className={`fyrev-btn absolute top-1/2 -translate-y-1/2 z-20 w-12 h-12 flex items-center justify-center cursor-pointer ${
        direction < 0 ? 'left-0' : 'right-0'
      }`}
      style={tonal}
    >
      <Icon name={direction < 0 ? 'left' : 'right'} />
    </button>
  );

  return (
    <div
      className="fyrev-scrim fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр фото"
      onClick={() => !editing && onClose()}
    >
      <div className="h-16 px-3 md:px-6 flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} title="Закрыть (Esc)" aria-label="Закрыть" className={iconBtn}>
          <Icon name="close" />
        </button>
        <span className="text-sm font-medium tabular-nums mr-auto pl-1" style={variantText}>
          {index + 1} из {list.length}
        </span>
        <button type="button" onClick={() => void copyLink()} title="Скопировать ссылку" aria-label="Скопировать ссылку на фото" className={iconBtn}>
          {copied ? <EventIcon name="check" size={24} /> : <Icon name="link" />}
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row items-stretch gap-4 md:gap-6 px-3 md:px-6 overflow-y-auto md:overflow-hidden">
        <div
          className="relative shrink-0 md:shrink md:flex-1 min-w-0 h-[54vh] md:h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => {
            touchX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const start = touchX.current;
            touchX.current = null;
            if (start === null || editing) return;
            const delta = (e.changedTouches[0]?.clientX ?? start) - start;
            if (Math.abs(delta) > 50) go(index + (delta > 0 ? -1 : 1));
          }}
        >
          {index > 0 && arrow(-1)}
          {!loaded && (
            <span role="status" aria-label="Загрузка фото" className="absolute" style={{ color: 'var(--md-primary)' }}>
              <EventIcon name="spinner" size={40} className="animate-spin" />
            </span>
          )}
          <img
            key={photo.id}
            ref={(el) => {
              if (el?.complete && el.naturalWidth > 0 && !loaded) setLoadedUrl(photo.mediumUrl);
            }}
            src={photo.mediumUrl}
            alt={photo.caption || photo.photographer || ''}
            onLoad={() => setLoadedUrl(photo.mediumUrl)}
            onError={() => setLoadedUrl(photo.mediumUrl)}
            className="fyrev-slide max-w-full max-h-full rounded-[28px] object-contain"
            style={{
              '--dir': direction.current,
              opacity: loaded ? 1 : 0,
              scale: loaded ? '1' : '0.96',
              transition: 'opacity 320ms var(--ease-emphasized), scale 420ms var(--ease-emphasized)',
            } as React.CSSProperties}
          />
          {index < last && arrow(1)}
        </div>

        <aside
          onClick={(e) => e.stopPropagation()}
          className="w-full md:w-[340px] shrink-0 md:self-center rounded-[28px] p-6 md:max-h-full md:overflow-y-auto"
          style={{ background: 'var(--surface-2)' }}
        >
          {editing && owner ? (
            <EditForm
              key={photo.id}
              photo={photo}
              events={owner.events}
              onSave={(patch) => owner.onUpdate(photo.id, patch)}
              onDone={() => setEditing(false)}
            />
          ) : (
            <div key={photo.id} className="fyrev-swap space-y-4">
              <h2 className="font-brand text-[23px] break-words">{photo.eventTitle || 'Фото со мной'}</h2>
              {photo.status === 'pending' && (
                <span className="inline-flex h-8 px-3 items-center rounded-lg text-sm font-medium" style={tonal}>
                  На проверке
                </span>
              )}
              {photo.caption && fact('Описание', photo.caption)}
              {fact(
                'Автор',
                author ? (
                  <a href={author} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--md-primary)' }}>
                    {shownName(photo.photographer) || photo.photographerLink}
                    <EventIcon name="external" size={18} />
                  </a>
                ) : (
                  photo.photographer || 'Не указан'
                )
              )}
              {fact('Снято', photoDate(photo) || 'Дата не указана')}
              {photo.width > 0 && photo.height > 0 && fact('Размер', `${photo.width} × ${photo.height}`)}

              <div className="flex flex-wrap gap-2">
                <a href={photo.originalUrl} download={`with-me-${photo.id}.jpg`} className={`${btn} flex-1`} style={filled}>
                  <Icon name="download" size={20} />
                  Скачать
                </a>
                <button type="button" onClick={() => void copyLink()} className={`${btn} flex-1`} style={tonal}>
                  {copied ? <EventIcon name="check" /> : <Icon name="share" size={20} />}
                  {copied ? 'Готово' : 'Поделиться'}
                </button>
                {photo.eventId && onSelectEvent && (
                  <button type="button" onClick={() => onSelectEvent(photo.eventId!)} className={`${btn} w-full`} style={tonal}>
                    <Icon name="event" size={20} />
                    Все фото с ивента
                  </button>
                )}
              </div>

              {owner && (
                <div className="flex flex-wrap gap-2 pt-4 border-t" style={{ borderColor: 'var(--md-outline-variant)' }}>
                  {photo.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => void owner.onApprove(photo.id).then(onClose)}
                      className={`${btn} w-full`}
                      style={filled}
                    >
                      <EventIcon name="check" />
                      Принять
                    </button>
                  )}
                  <button type="button" onClick={() => setEditing(true)} className={`${btn} flex-1`} style={tonal}>
                    <EventIcon name="edit" />
                    Изменить
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void (async () => {
                        const ok = await confirm({ title: 'Удалить это фото?', confirmLabel: 'Удалить', danger: true });
                        if (!ok) return;
                        await owner.onDelete(photo.id);
                        onClose();
                      })();
                    }}
                    className={btn}
                    style={danger}
                  >
                    <Icon name="trash" size={20} />
                    Удалить
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      <div className="px-3 md:px-6 py-3 pb-safe-4 shrink-0 flex gap-2 overflow-x-auto no-scrollbar" onClick={(e) => e.stopPropagation()}>
        {list.map((p, i) => (
          <button
            key={p.id}
            ref={i === index ? activeThumb : undefined}
            type="button"
            aria-label={`Фото ${i + 1}`}
            onClick={() => go(i)}
            className="h-14 shrink-0 overflow-hidden cursor-pointer"
            style={{
              width: i === index ? 84 : 48,
              opacity: i === index ? 1 : 0.6,
              borderRadius: i === index ? 20 : 12,
              transition:
                'width 420ms var(--ease-spring), border-radius 420ms var(--ease-emphasized), opacity 200ms var(--ease-emphasized)',
            }}
          >
            <img src={p.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}
