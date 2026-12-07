import { useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Layers,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BentoLinkItem,
  BentoListItem,
  BentoStatItem,
  BentoTile,
  BentoTone,
} from '../../../shared/types';
import {
  BENTO_SIZE_SPECS,
  type BentoDataset,
  fileToResizedDataUrl,
  getCatalogItem,
  getTileSize,
} from './bentoUtils';

interface BentoEditorDrawerProps {
  tile: BentoTile;
  data: BentoDataset;
  onUpdate: (patch: Partial<BentoTile>) => void;
  onDelete: () => void;
  onClose: () => void;
  onOpenCustomBuilder: () => void;
  onUploadAvatar: (file: File) => Promise<void>;
  onDeleteAvatar: () => Promise<void>;
  onToast: (msg: string) => void;
}

const TONE_OPTIONS: Array<{ id: BentoTone; label: string }> = [
  { id: 'default', label: 'Обычный' },
  { id: 'accent', label: 'Акцент' },
  { id: 'photo', label: 'Фото-фон' },
];

export function BentoEditorDrawer({
  tile,
  data,
  onUpdate,
  onDelete,
  onClose,
  onOpenCustomBuilder,
  onUploadAvatar,
  onDeleteAvatar,
  onToast,
}: BentoEditorDrawerProps) {
  const catalogItem = getCatalogItem(tile.type);
  const currentSize = getTileSize(tile);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const charImgInputRef = useRef<HTMLInputElement>(null);
  const [photoQuery, setPhotoQuery] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const isPhotoFullBleed = tile.type === 'showcase' || tile.type === 'random';

  function updateLinks(next: BentoLinkItem[]) {
    onUpdate({ links: next });
  }

  function updateGear(next: BentoListItem[]) {
    onUpdate({ items: next });
  }

  function updateStats(next: BentoStatItem[]) {
    onUpdate({ statsItems: next });
  }

  const filteredPhotos = photoQuery.trim()
    ? data.photos.filter((p) => {
        const q = photoQuery.trim().toLowerCase();
        return (
          (p.title || '').toLowerCase().includes(q) ||
          (p.place || '').toLowerCase().includes(q) ||
          (p.albumName || '').toLowerCase().includes(q)
        );
      })
    : data.photos;

  const selectedPhotoIds = tile.photoIds || [];

  function toggleShowcasePhoto(photoId: string) {
    const exists = selectedPhotoIds.includes(photoId);
    if (exists) {
      onUpdate({ photoIds: selectedPhotoIds.filter((id) => id !== photoId) });
      return;
    }
    if (selectedPhotoIds.length >= 4) {
      onToast('Максимум 4 фото для витрины');
      return;
    }
    onUpdate({ photoIds: [...selectedPhotoIds, photoId] });
  }

  async function handleAvatarPick(file: File) {
    setUploadingAvatar(true);
    try {
      await onUploadAvatar(file);
      onUpdate({ avatarDataUrl: null });
      onToast('Аватар обновлён');
    } catch {
      onToast('Не удалось загрузить аватар');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleCharImgPick(file: File) {
    try {
      const dataUrl = await fileToResizedDataUrl(file, 720);
      onUpdate({ customImageUrl: dataUrl });
      onToast('Изображение обновлено');
    } catch {
      onToast('Не удалось загрузить изображение');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Настройка плитки: ${catalogItem.label}`}
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="fyr-drawer-right w-full max-w-md h-full border-l shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        {/* Drawer Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Настройка плитки
            </div>
            <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
              {catalogItem.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель"
            className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Size Preset Picker */}
          <div className="space-y-2">
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Размер плитки
            </div>
            <div className="flex flex-wrap gap-1.5">
              {catalogItem.allowedSizes.map((sz) => {
                const active = currentSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdate({ size: sz })}
                    className="px-3 py-1.5 rounded-xl border text-xs font-mono font-medium cursor-pointer transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent-fg)',
                          }
                        : {
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text)',
                          }
                    }
                  >
                    {BENTO_SIZE_SPECS[sz].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tone Picker */}
          {!isPhotoFullBleed && (
            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Фон карточки
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {TONE_OPTIONS.map((t) => {
                  const active = tile.tone === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdate({ tone: t.id })}
                      className="px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-border)',
                              color: 'var(--accent)',
                            }
                          : {
                              backgroundColor: 'var(--surface-2)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-2)',
                            }
                      }
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Tile Builder Shortcut */}
          {tile.type === 'custom' && (
            <div
              className="rounded-2xl border p-4 space-y-2.5"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            >
              <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                Модульный конструктор блоков
              </div>
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Добавляй заголовки, тексты, фото, кнопки, теги, параметры и фоновую картинку.
              </p>
              <button
                type="button"
                onClick={onOpenCustomBuilder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Открыть конструктор</span>
              </button>
            </div>
          )}

          {/* Common Title field (for most tile types) */}
          {tile.type !== 'profile' && tile.type !== 'custom' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Заголовок{isPhotoFullBleed ? ' (можно оставить пустым)' : ''}
              </span>
              <input
                type="text"
                value={tile.title || ''}
                onChange={(e) => onUpdate({ title: e.target.value })}
                placeholder={catalogItem.label}
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
          )}

          {/* PROFILE CONTROLS */}
          {tile.type === 'profile' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-16 h-16 rounded-2xl overflow-hidden border shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  {tile.avatarDataUrl || data.about.avatarUrl ? (
                    <img
                      src={tile.avatarDataUrl || data.about.avatarUrl || ''}
                      alt=""
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5" style={{ color: 'var(--muted)' }} />
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAvatarPick(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingAvatar ? 'Загружаю...' : 'Загрузить аватар'}</span>
                  </button>
                  {(tile.avatarDataUrl || data.about.avatarUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdate({ avatarDataUrl: null });
                        void onDeleteAvatar();
                      }}
                      className="px-2.5 py-1.5 rounded-xl text-xs cursor-pointer"
                      style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                    >
                      Убрать
                    </button>
                  )}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Имя
                </span>
                <input
                  type="text"
                  value={tile.displayName || ''}
                  onChange={(e) => onUpdate({ displayName: e.target.value })}
                  placeholder="Имя или ник"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Подпись / бейдж (необязательно)
                </span>
                <input
                  type="text"
                  value={tile.tagline || ''}
                  onChange={(e) => onUpdate({ tagline: e.target.value })}
                  placeholder="Фотограф · Москва"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  О себе
                </span>
                <textarea
                  rows={3}
                  value={tile.bio ?? ''}
                  onChange={(e) => onUpdate({ bio: e.target.value })}
                  placeholder="Пара предложений о себе"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none resize-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <div className="space-y-2 pt-1">
                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Показывать кнопки контактов
                  </span>
                  <input
                    type="checkbox"
                    checked={tile.showContacts !== false}
                    onChange={(e) => onUpdate({ showContacts: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                </label>

                {tile.showContacts !== false && (
                  <div className="space-y-2">
                    {(tile.links || []).map((lnk, idx) => (
                      <div
                        key={lnk.id}
                        className="rounded-xl border p-2.5 space-y-1.5"
                        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={lnk.label}
                            onChange={(e) => {
                              const next = [...(tile.links || [])];
                              next[idx] = { ...lnk, label: e.target.value };
                              updateLinks(next);
                            }}
                            placeholder="Название (Telegram)"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                          />
                          <input
                            type="text"
                            value={lnk.value}
                            onChange={(e) => {
                              const next = [...(tile.links || [])];
                              next[idx] = { ...lnk, value: e.target.value };
                              updateLinks(next);
                            }}
                            placeholder="@ник"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                          />
                          <button
                            type="button"
                            onClick={() => updateLinks((tile.links || []).filter((x) => x.id !== lnk.id))}
                            aria-label="Удалить контакт"
                            className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer hover:bg-[var(--danger-soft)]"
                            style={{ color: 'var(--muted)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={lnk.url}
                          onChange={(e) => {
                            const next = [...(tile.links || [])];
                            next[idx] = { ...lnk, url: e.target.value };
                            updateLinks(next);
                          }}
                          placeholder="URL (или # для копирования)"
                          className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateLinks([
                          ...(tile.links || []),
                          { id: `l-${Date.now()}`, label: 'Ссылка', value: '', url: 'https://' },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Добавить контакт</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* LINKS CONTROLS */}
          {tile.type === 'links' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Список ссылок
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateLinks([
                      ...(tile.links || []),
                      { id: `l-${Date.now()}`, label: 'Ссылка', value: '', url: 'https://' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить</span>
                </button>
              </div>
              {(tile.links || []).map((lnk, idx) => (
                <div
                  key={lnk.id}
                  className="rounded-xl border p-2.5 space-y-1.5"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={lnk.label}
                      onChange={(e) => {
                        const next = [...(tile.links || [])];
                        next[idx] = { ...lnk, label: e.target.value };
                        updateLinks(next);
                      }}
                      placeholder="Название"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <input
                      type="text"
                      value={lnk.value}
                      onChange={(e) => {
                        const next = [...(tile.links || [])];
                        next[idx] = { ...lnk, value: e.target.value };
                        updateLinks(next);
                      }}
                      placeholder="@ник / текст"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <button
                      type="button"
                      onClick={() => updateLinks((tile.links || []).filter((x) => x.id !== lnk.id))}
                      aria-label="Удалить ссылку"
                      className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={lnk.url}
                    onChange={(e) => {
                      const next = [...(tile.links || [])];
                      next[idx] = { ...lnk, url: e.target.value };
                      updateLinks(next);
                    }}
                    placeholder="https://... (или # чтобы копировать ник)"
                    className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* GEAR CONTROLS */}
          {tile.type === 'gear' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Позиции списка
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateGear([
                      ...(tile.items || []),
                      { id: `g-${Date.now()}`, label: 'Новая позиция', value: 'Объектив', sub: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить</span>
                </button>
              </div>
              {(tile.items || []).map((it, idx) => (
                <div
                  key={it.id}
                  className="rounded-xl border p-2.5 space-y-1.5"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={it.label}
                      onChange={(e) => {
                        const next = [...(tile.items || [])];
                        next[idx] = { ...it, label: e.target.value };
                        updateGear(next);
                      }}
                      placeholder="Модель (Sony A7 IV)"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <input
                      type="text"
                      value={it.value}
                      onChange={(e) => {
                        const next = [...(tile.items || [])];
                        next[idx] = { ...it, value: e.target.value };
                        updateGear(next);
                      }}
                      placeholder="Категория"
                      className="w-24 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <button
                      type="button"
                      onClick={() => updateGear((tile.items || []).filter((x) => x.id !== it.id))}
                      aria-label="Удалить позицию"
                      className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={it.sub || ''}
                    onChange={(e) => {
                      const next = [...(tile.items || [])];
                      next[idx] = { ...it, sub: e.target.value };
                      updateGear(next);
                    }}
                    placeholder="Короткое описание (необязательно)"
                    className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* STATS CONTROLS */}
          {tile.type === 'stats' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Счётчики (до 4)
                </span>
                {(tile.statsItems || []).length < 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateStats([
                        ...(tile.statsItems || []),
                        { id: `s-${Date.now()}`, label: 'Показатель', value: '0' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить</span>
                  </button>
                )}
              </div>
              {(tile.statsItems || []).map((st, idx) => (
                <div
                  key={st.id}
                  className="rounded-xl border p-2.5 space-y-1.5"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <select
                      value={st.autoKey || 'custom'}
                      onChange={(e) => {
                        const v = e.target.value;
                        const next = [...(tile.statsItems || [])];
                        next[idx] = {
                          ...st,
                          autoKey:
                            v === 'photos' || v === 'albums' || v === 'people' || v === 'events' ? v : undefined,
                        };
                        updateStats(next);
                      }}
                      className="px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    >
                      <option value="photos">Авто: Фото</option>
                      <option value="albums">Авто: Альбомы</option>
                      <option value="people">Авто: Люди</option>
                      <option value="events">Авто: Ивенты</option>
                      <option value="custom">Своё значение</option>
                    </select>
                    <input
                      type="text"
                      value={st.label}
                      onChange={(e) => {
                        const next = [...(tile.statsItems || [])];
                        next[idx] = { ...st, label: e.target.value };
                        updateStats(next);
                      }}
                      placeholder="Подпись"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <button
                      type="button"
                      onClick={() => updateStats((tile.statsItems || []).filter((x) => x.id !== st.id))}
                      aria-label="Удалить счётчик"
                      className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {!st.autoKey && (
                    <input
                      type="text"
                      value={st.value}
                      onChange={(e) => {
                        const next = [...(tile.statsItems || [])];
                        next[idx] = { ...st, value: e.target.value };
                        updateStats(next);
                      }}
                      placeholder="Значение (например: 5 лет)"
                      className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* SHOWCASE PHOTO PICKER */}
          {tile.type === 'showcase' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Фото для витрины ({selectedPhotoIds.length}/4)
                </span>
                {selectedPhotoIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ photoIds: [] })}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--muted)' }}
                  >
                    Сбросить
                  </button>
                )}
              </div>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="text"
                  value={photoQuery}
                  onChange={(e) => setPhotoQuery(e.target.value)}
                  placeholder="Поиск фото по названию или месту…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </div>
              <div
                className="grid grid-cols-4 gap-1.5 max-h-64 overflow-y-auto p-1.5 rounded-xl border"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                {filteredPhotos.slice(0, 80).map((p) => {
                  const orderIdx = selectedPhotoIds.indexOf(p.id);
                  const picked = orderIdx >= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleShowcasePhoto(p.id)}
                      className="relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer"
                      style={{ borderColor: picked ? 'var(--accent)' : 'transparent' }}
                    >
                      <img src={p.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover block" />
                      {picked && (
                        <span
                          className="absolute top-1 right-1 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shadow"
                          style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                        >
                          {orderIdx + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TEXT NOTE CONTROLS */}
          {tile.type === 'text' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Текст
                </span>
                <textarea
                  rows={5}
                  value={tile.text || ''}
                  onChange={(e) => onUpdate({ text: e.target.value })}
                  placeholder="Текст заметки"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none resize-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Кнопка (необязательно)
                </span>
                <input
                  type="text"
                  value={tile.buttonLabel || ''}
                  onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
                  placeholder="Текст кнопки"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Ссылка кнопки
                </span>
                <input
                  type="text"
                  value={tile.buttonUrl || ''}
                  onChange={(e) => onUpdate({ buttonUrl: e.target.value })}
                  placeholder="https://... или /albums"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>
          )}

          {/* CHARACTER CONTROLS */}
          {tile.type === 'character' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Подзаголовок
                </span>
                <input
                  type="text"
                  value={tile.text || ''}
                  onChange={(e) => onUpdate({ text: e.target.value })}
                  placeholder="Вид, мастер или краткая подпись"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
              <div className="space-y-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Обложка карточки
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={charImgInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCharImgPick(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => charImgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Своя картинка</span>
                  </button>
                  {tile.customImageUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdate({ customImageUrl: null })}
                      className="px-2.5 py-1.5 rounded-xl text-xs cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      По умолчанию
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* WITH-ME CONTROLS */}
          {tile.type === 'with-me' && (
            <label className="block space-y-1">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Текст кнопки
              </span>
              <input
                type="text"
                value={tile.buttonLabel || ''}
                onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
                placeholder="Прислать фото"
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
          )}
        </div>

        {/* Drawer Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
        >
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--danger-soft)]"
            style={{ color: 'var(--danger)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Удалить плитку</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Готово</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
