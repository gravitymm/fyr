import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Images,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import type { EventItem } from '../../shared/types';

interface EventsViewProps {
  events: EventItem[];
  loading: boolean;
  isOwner: boolean;
  onCreateEvent: (payload: {
    title: string;
    location: string;
    startDate: string;
    endDate: string | null;
    statusNote: string;
    url: string;
  }) => Promise<void>;
  onUpdateEvent: (
    id: string,
    payload: {
      title: string;
      location: string;
      startDate: string;
      endDate: string | null;
      statusNote: string;
      url: string;
    }
  ) => Promise<void>;
  onDeleteEvent: (ev: EventItem) => Promise<void>;
  onOpenEventPhotos: (eventId: string) => void;
}

function formatDateRange(ev: EventItem): string {
  const fmt = (ymd: string) => {
    const d = new Date(`${ymd}T12:00:00`);
    if (Number.isNaN(d.getTime())) return ymd;
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  };
  if (ev.endDate && ev.endDate !== ev.startDate) {
    return `${fmt(ev.startDate)} — ${fmt(ev.endDate)}`;
  }
  return fmt(ev.startDate);
}

export function EventsView({
  events,
  loading,
  isOwner,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
  onOpenEventPhotos,
}: EventsViewProps) {
  const confirm = useConfirm();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) setModalOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, saving]);

  const upcoming = events
    .filter((e) => !e.isPast)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = events
    .filter((e) => e.isPast)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  function openCreate() {
    setEditing(null);
    setTitle('');
    setLocation('');
    const now = new Date();
    const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setStartDate(ymd);
    setEndDate('');
    setStatusNote('');
    setUrl('');
    setModalOpen(true);
  }

  function openEdit(ev: EventItem) {
    setEditing(ev);
    setTitle(ev.title);
    setLocation(ev.location);
    setStartDate(ev.startDate);
    setEndDate(ev.endDate || '');
    setStatusNote(ev.statusNote);
    setUrl(ev.url);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startDate.trim() || saving) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        location: location.trim(),
        startDate: startDate.trim(),
        endDate: endDate.trim() || null,
        statusNote: statusNote.trim(),
        url: url.trim(),
      };
      if (editing) await onUpdateEvent(editing.id, payload);
      else await onCreateEvent(payload);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  function renderEventCard(ev: EventItem) {
    return (
      <article
        key={ev.id}
        className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              {ev.title}
            </h3>
            {ev.statusNote && (
              <span
                className="px-2 py-0.5 rounded-full text-[11px] border"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                {ev.statusNote}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>{formatDateRange(ev)}</span>
            </span>
            {ev.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>{ev.location}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          {ev.photoCount > 0 && (
            <button
              type="button"
              onClick={() => onOpenEventPhotos(ev.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <Images className="w-3.5 h-3.5" />
              <span>{ev.photoCount} фото</span>
            </button>
          )}

          {ev.url && (
            <a
              href={ev.url}
              target="_blank"
              rel="noreferrer"
              aria-label="Ссылка на ивент"
              className="w-8 h-8 rounded-xl border flex items-center justify-center"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <ArrowUpRight className="w-4 h-4" />
            </a>
          )}

          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => openEdit(ev)}
                aria-label="Редактировать"
                className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const ok = await confirm({
                      title: `Удалить ивент «${ev.title}»?`,
                      confirmLabel: 'Удалить',
                    });
                    if (ok) await onDeleteEvent(ev);
                  })();
                }}
                aria-label="Удалить"
                className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--private-bg)',
                  borderColor: 'var(--private-border)',
                  color: 'var(--private-text)',
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="w-full px-4 md:px-8 py-5 pb-20 md:pb-14 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
            ивенты
          </h1>
          <span
            className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
            style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
          >
            {events.length}
          </span>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={openCreate}
            title="Добавить ивент"
            aria-label="Добавить ивент"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить ивент</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-2xl border animate-pulse"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Где встретить
              </h2>
              <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                {upcoming.length}
              </span>
            </div>

            {upcoming.length === 0 ? (
              <div
                className="rounded-2xl border border-dashed py-12 px-4 flex flex-col items-center text-center gap-2"
                style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
              >
                <Calendar className="w-5 h-5" style={{ color: 'var(--muted)' }} />
                <div className="text-xs" style={{ color: 'var(--muted)' }}>
                  Пока пусто
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">{upcoming.map(renderEventCard)}</div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Где был
              </h2>
              <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                {past.length}
              </span>
            </div>

            {past.length === 0 ? (
              <div
                className="rounded-2xl border border-dashed py-12 px-4 flex flex-col items-center text-center gap-2"
                style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
              >
                <Calendar className="w-5 h-5" style={{ color: 'var(--muted)' }} />
                <div className="text-xs" style={{ color: 'var(--muted)' }}>
                  Пока пусто
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">{past.map(renderEventCard)}</div>
            )}
          </section>
        </div>
      )}

      {/* Create / Edit Event Modal (bottom-sheet on mobile) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Редактировать ивент' : 'Новый ивент'}
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {editing ? 'Редактировать ивент' : 'Новый ивент'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Закрыть"
                className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Название</span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Название ивента или сходки"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Город / место</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Москва"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Дата начала</span>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs font-mono"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Дата конца</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs font-mono"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Статус / пометка</span>
                <input
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Например: Буду с камерой"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ссылка</span>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border text-xs font-mono"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim() || !startDate}
                className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {saving ? 'Сохраняю...' : editing ? 'Сохранить' : 'Добавить'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
