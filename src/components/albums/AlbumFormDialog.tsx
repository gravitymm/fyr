import { useState } from 'react';
import type { Album } from '../../../shared/types';
import { Icon } from '../m3/Icon';
import { filled, pill } from './shared';

export interface AlbumFormValues {
  name: string;
  description: string;
  isPrivate: boolean;
}

export function AlbumFormDialog({
  album,
  onSubmit,
  onClose,
}: {
  /** Редактируемый альбом, null для нового */
  album: Album | null;
  onSubmit: (values: AlbumFormValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(album?.name ?? '');
  const [description, setDescription] = useState(album?.description ?? '');
  const [isPrivate, setIsPrivate] = useState(album?.isPrivate ?? false);
  const [saving, setSaving] = useState(false);
  const heading = album ? 'Редактировать альбом' : 'Новый альбом';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), isPrivate });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const field =
    'w-full px-4 pt-2 pb-2 rounded-t-xl border-b-2 text-base focus:outline-none border-[var(--md-outline)] focus:border-[var(--md-primary)] transition-colors';
  const fieldStyle = { background: 'var(--surface-hover)', color: 'var(--text)' };

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="fyr-rise w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-6 pb-safe-5 sm:pb-6 space-y-5 shadow-2xl"
        style={{ background: 'var(--surface-2)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-brand text-[23px]">{heading}</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]">
            <Icon name="close" />
          </button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm" style={{ color: 'var(--text-2)' }}>
            Название
          </span>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Ночной город" className={`${field} h-14`} style={fieldStyle} />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm" style={{ color: 'var(--text-2)' }}>
            Описание
          </span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Короткая заметка о серии" className={`${field} resize-none`} style={fieldStyle} />
        </label>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-base">Скрытый альбом</span>
          <input type="checkbox" role="switch" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="peer sr-only" />
          <span
            aria-hidden="true"
            className="relative w-[52px] h-8 rounded-full border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--md-primary)]"
            style={{
              background: isPrivate ? 'var(--md-primary)' : 'var(--surface-hover)',
              borderColor: isPrivate ? 'var(--md-primary)' : 'var(--md-outline)',
            }}
          >
            <span
              className="absolute top-1/2 left-0 w-6 h-6 rounded-full"
              style={{
                background: isPrivate ? 'var(--md-on-primary)' : 'var(--md-outline)',
                transform: `translate(${isPrivate ? 22 : 2}px, -50%) scale(${isPrivate ? 1 : 0.67})`,
                transition: 'transform 320ms var(--ease-spring), background-color 200ms',
              }}
            />
          </span>
        </label>

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={`${pill} !h-10 !px-4 !text-sm hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
            Отмена
          </button>
          <button type="submit" disabled={saving || !name.trim()} className={`${pill} !h-10 !text-sm disabled:opacity-50`} style={filled}>
            {saving ? 'Сохраняю...' : album ? 'Сохранить' : 'Создать'}
          </button>
        </div>
      </form>
    </div>
  );
}
