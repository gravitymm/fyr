import { useState } from 'react';
import { FolderOpen, Pencil, Plus, Share2, Trash2, X } from 'lucide-react';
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
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
          Альбомы
        </h1>

        {isOwner && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Новый альбом</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-56 rounded-2xl border animate-pulse"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            />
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {albums.map((album) => (
            <article
              key={album.id}
              onClick={() => onOpenAlbum(album)}
              className={`group rounded-2xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 cursor-pointer flex flex-col ${
                album.isPrivate ? 'border-2' : 'border'
              }`}
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: album.isPrivate ? 'var(--private-border)' : 'var(--border)',
              }}
            >
              <div
                className="relative h-44 overflow-hidden flex items-center justify-center"
                style={{ backgroundColor: 'var(--surface-2)' }}
              >
                {album.coverUrl ? (
                  <img
                    src={album.coverUrl}
                    alt={album.name}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <FolderOpen className="w-8 h-8 opacity-40" style={{ color: 'var(--muted)' }} />
                )}

                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onShareAlbum(album);
                    }}
                    title="Поделиться альбомом"
                    aria-label="Поделиться альбомом"
                    className="w-7 h-7 rounded-full bg-black/70 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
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
                        className="w-7 h-7 rounded-full bg-black/70 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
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
                        className="w-7 h-7 rounded-full bg-black/70 text-rose-300 hover:text-rose-200 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="p-3.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                    {album.name}
                  </div>
                  {album.description && (
                    <div className="text-xs truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                      {album.description}
                    </div>
                  )}
                </div>
                <span
                  className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text-secondary)' }}
                >
                  {album.photoCount}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Album Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Редактировать альбом' : 'Новый альбом'}
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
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

              <label className="flex items-center justify-between px-3 py-2.5 rounded-xl border cursor-pointer" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                  Приватный альбом
                </span>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="w-4 h-4 accent-zinc-500 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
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
