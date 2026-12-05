import { useState } from 'react';
import { FolderOpen, Lock, Pencil, Plus, Share2, Trash2, X } from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import type { Album } from '../../shared/types';

interface AlbumsViewProps {
  albums: Album[];
  loading: boolean;
  isOwner: boolean;
  onOpenAlbum: (album: Album) => void;
  onShareAlbum: (album: Album) => Promise<void>;
  onCreateAlbum: (payload: { name: string; description: string; isPrivate: boolean }) => Promise<unknown>;
  onUpdateAlbum: (id: string, payload: { name: string; description: string; isPrivate: boolean }) => Promise<void>;
  onDeleteAlbum: (album: Album) => Promise<void>;
}

export function AlbumsView({
  albums,
  loading,
  isOwner,
  onOpenAlbum,
  onShareAlbum,
  onCreateAlbum,
  onUpdateAlbum,
  onDeleteAlbum,
}: AlbumsViewProps) {
  const confirm = useConfirm();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Album | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setName('');
    setDescription('');
    setIsPrivate(false);
    setModalOpen(true);
  }

  function openEdit(album: Album) {
    setEditing(album);
    setName(album.name);
    setDescription(album.description);
    setIsPrivate(album.isPrivate);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      if (editing) {
        await onUpdateAlbum(editing.id, { name: name.trim(), description: description.trim(), isPrivate });
      } else {
        await onCreateAlbum({ name: name.trim(), description: description.trim(), isPrivate });
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
            альбомы
          </h1>
          <span
            className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
            style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
          >
            {albums.length}
          </span>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer hover:border-[var(--accent-border)]"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--text)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>новый альбом</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div
                className="aspect-square rounded-2xl border animate-pulse"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              />
              <div className="h-3.5 w-2/3 rounded-md animate-pulse" style={{ backgroundColor: 'var(--surface-2)' }} />
            </div>
          ))}
        </div>
      ) : albums.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center text-center gap-2"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
        >
          <FolderOpen className="w-6 h-6" style={{ color: 'var(--muted)' }} />
          <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            Альбомов пока нет
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {albums.map((album, idx) => (
            <article
              key={album.id}
              onClick={() => onOpenAlbum(album)}
              style={{ animationDelay: `${Math.min(idx, 12) * 24}ms` }}
              className="fyr-card-in group text-left space-y-2 cursor-pointer"
            >
              <div
                className="fyr-card-hover relative aspect-square rounded-2xl overflow-hidden border group-hover:border-[var(--accent-border)]"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: album.isPrivate ? 'var(--private-border)' : 'var(--border)',
                }}
              >
                {album.coverUrl ? (
                  <img
                    src={album.coverUrl}
                    alt={album.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--muted)' }}>
                    <FolderOpen className="w-8 h-8 opacity-40" />
                  </div>
                )}

                {album.isPrivate && (
                  <span className="absolute top-2.5 left-2.5 w-6 h-6 rounded-full bg-black/65 backdrop-blur-sm text-white flex items-center justify-center">
                    <Lock className="w-3 h-3" />
                  </span>
                )}

                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onShareAlbum(album);
                    }}
                    title="Поделиться альбомом"
                    aria-label="Поделиться альбомом"
                    className="w-7 h-7 rounded-full bg-black/70 backdrop-blur-sm text-zinc-100 hover:bg-black flex items-center justify-center cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  {isOwner && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(album);
                        }}
                        title="Редактировать альбом"
                        aria-label="Редактировать альбом"
                        className="w-7 h-7 rounded-full bg-black/70 backdrop-blur-sm text-zinc-100 hover:bg-black flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void (async () => {
                            const ok = await confirm({
                              title: `Удалить альбом «${album.name}»?`,
                              description: 'Фотографии останутся в общей ленте.',
                              confirmLabel: 'Удалить',
                            });
                            if (ok) await onDeleteAlbum(album);
                          })();
                        }}
                        title="Удалить альбом"
                        aria-label="Удалить альбом"
                        className="w-7 h-7 rounded-full bg-black/70 backdrop-blur-sm text-rose-300 hover:bg-rose-600 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="px-0.5 space-y-0.5">
                <div className="text-[13.5px] font-medium truncate" style={{ color: 'var(--text)' }}>
                  {album.name}
                </div>
                <div className="text-[11px] font-mono tabular-nums truncate" style={{ color: 'var(--muted)' }}>
                  {album.photoCount} фото{album.description ? ` · ${album.description}` : ''}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Album Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Редактировать альбом' : 'Новый альбом'}
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {editing ? 'Редактировать альбом' : 'Новый альбом'}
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
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Название
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Например: Ночной город"
                  className="w-full px-3 py-2 rounded-xl border text-sm focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Описание
                </span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Короткая заметка о серии"
                  className="w-full px-3 py-2 rounded-xl border text-sm focus:outline-none resize-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                  }}
                />
              </label>

              <label
                className="flex items-center justify-between px-3 py-2.5 rounded-xl border cursor-pointer"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                  Скрытый альбом
                </span>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-2 rounded-full text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="px-4 py-2 rounded-full text-xs font-medium cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {saving ? 'Сохраняю...' : editing ? 'Сохранить' : 'Создать'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
