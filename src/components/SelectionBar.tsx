import { useState } from 'react';
import {
  CheckSquare,
  Download,
  FolderInput,
  Globe,
  Heart,
  Lock,
  MapPin,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { MapPicker } from './MapPicker';
import { useConfirm } from './ConfirmDialog';
import type { Album, Photo } from '../../shared/types';

interface SelectionBarProps {
  selectedPhotos: Photo[];
  totalCount: number;
  albums: Album[];
  theme: 'dark' | 'light';
  isOwner: boolean;
  canShare?: boolean;
  allowDownload?: boolean;
  busy: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onDownloadSelected: () => void;
  onShareSelected: () => Promise<void>;
  onCreateAlbum: (payload: { name: string; description: string; isPrivate: boolean }) => Promise<Album>;
  onBatchAction: (payload: {
    action: 'delete' | 'favorite' | 'private' | 'album' | 'place';
    value?: boolean;
    albumId?: string | null;
    place?: string;
    lat?: number | null;
    lng?: number | null;
  }) => Promise<void>;
}

export function SelectionBar({
  selectedPhotos,
  totalCount,
  albums,
  theme,
  isOwner,
  canShare = true,
  allowDownload = true,
  busy,
  onSelectAll,
  onClear,
  onDownloadSelected,
  onShareSelected,
  onCreateAlbum,
  onBatchAction,
}: SelectionBarProps) {
  const confirm = useConfirm();
  const [albumMenuOpen, setAlbumMenuOpen] = useState(false);
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumPrivate, setNewAlbumPrivate] = useState(false);

  const [placeOpen, setPlaceOpen] = useState(false);
  const [placeValue, setPlaceValue] = useState('');
  const [mapVisible, setMapVisible] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  if (selectedPhotos.length === 0) return null;

  const allFavorite = selectedPhotos.every((p) => p.isFavorite);
  const allPrivate = selectedPhotos.every((p) => p.isPrivate);

  async function handleCreateAndMove(e: React.FormEvent) {
    e.preventDefault();
    if (!newAlbumName.trim() || busy) return;
    const created = await onCreateAlbum({
      name: newAlbumName.trim(),
      description: '',
      isPrivate: newAlbumPrivate,
    });
    setNewAlbumName('');
    setNewAlbumPrivate(false);
    setCreatingAlbum(false);
    setAlbumMenuOpen(false);
    await onBatchAction({ action: 'album', albumId: created.id });
  }

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] animate-fade-in">
      {/* Album picker + inline new album */}
      {albumMenuOpen && (
        <div
          className="mb-2 mx-auto w-72 rounded-2xl border p-2.5 shadow-2xl space-y-1.5"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
        >
          <div className="flex items-center justify-between px-1.5 pb-1">
            <span className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
              Альбом
            </span>
            <button
              type="button"
              onClick={() => setCreatingAlbum((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <Plus className="w-3 h-3" />
              <span>{creatingAlbum ? 'Список' : 'Новый альбом'}</span>
            </button>
          </div>

          {creatingAlbum ? (
            <form onSubmit={(e) => void handleCreateAndMove(e)} className="space-y-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newAlbumName}
                  onChange={(e) => setNewAlbumName(e.target.value)}
                  placeholder="Название альбома"
                  className="flex-1 px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setNewAlbumPrivate((v) => !v)}
                  title="Приватный"
                  className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer"
                  style={
                    newAlbumPrivate
                      ? {
                          backgroundColor: 'var(--private-bg)',
                          borderColor: 'var(--private-border)',
                          color: 'var(--private-text)',
                        }
                      : {
                          backgroundColor: 'var(--surface-2)',
                          borderColor: 'var(--border)',
                          color: 'var(--muted)',
                        }
                  }
                >
                  <Lock className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="submit"
                disabled={!newAlbumName.trim() || busy}
                className="w-full py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Создать и добавить
              </button>
            </form>
          ) : (
            <div className="max-h-52 overflow-y-auto space-y-0.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setAlbumMenuOpen(false);
                  void onBatchAction({ action: 'album', albumId: null });
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-colors"
                style={{ color: 'var(--text-secondary)' }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-2)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                Без альбома
              </button>
              {albums.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAlbumMenuOpen(false);
                    void onBatchAction({ action: 'album', albumId: a.id });
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-colors"
                  style={{ color: 'var(--text)' }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-2)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <span className="truncate">{a.name}</span>
                  {a.isPrivate && (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: 'var(--private-border)' }} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Batch place + MapPicker popover */}
      {placeOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPlaceOpen(false);
            setMapVisible(false);
            void onBatchAction({
              action: 'place',
              place: placeValue.trim() !== '' ? placeValue.trim() : undefined,
              lat: coords ? coords.lat : undefined,
              lng: coords ? coords.lng : undefined,
            });
            setPlaceValue('');
            setCoords(null);
          }}
          className="mb-2 mx-auto w-80 sm:w-96 rounded-2xl border p-3 shadow-2xl space-y-2.5"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
              Место съёмки
            </span>
            <div className="flex items-center gap-2">
              {coords && (
                <button
                  type="button"
                  onClick={() => setCoords(null)}
                  className="text-[11px] font-mono cursor-pointer opacity-75 hover:opacity-100"
                  style={{ color: 'var(--muted)' }}
                >
                  {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)} ×
                </button>
              )}
              <button
                type="button"
                onClick={() => setMapVisible((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <MapPin className="w-3 h-3" />
                <span>{mapVisible ? 'Скрыть карту' : 'На карте'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              autoFocus
              value={placeValue}
              onChange={(e) => setPlaceValue(e.target.value)}
              placeholder="Город или локация"
              className="flex-1 px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            />
            <button
              type="submit"
              disabled={busy || (!placeValue.trim() && !coords)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-45"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              Ок
            </button>
          </div>

          {mapVisible && (
            <MapPicker
              lat={coords?.lat ?? null}
              lng={coords?.lng ?? null}
              theme={theme}
              heightClass="h-44"
              onChange={(next) => setCoords(next)}
            />
          )}
        </form>
      )}

      {/* Main Floating Bar */}
      <div
        className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 rounded-2xl border shadow-2xl backdrop-blur-md"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-center gap-1.5 pr-2 border-r" style={{ borderColor: 'var(--border)' }}>
          <span
            className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {selectedPhotos.length}
          </span>
          {selectedPhotos.length < totalCount && (
            <button
              type="button"
              onClick={onSelectAll}
              title="Выбрать все"
              aria-label="Выбрать все"
              className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-opacity hover:opacity-100 opacity-80"
              style={{ color: 'var(--text-secondary)' }}
            >
              <CheckSquare className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Download Selected (Guest + Owner) */}
        {allowDownload && (
          <button
            type="button"
            disabled={busy}
            onClick={onDownloadSelected}
            title="Скачать выбранные"
            aria-label="Скачать выбранные"
            className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Download className="w-4 h-4" />
          </button>
        )}

        {/* Share Selected Group (Guest + Owner on public gallery) */}
        {canShare && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onShareSelected()}
            title="Поделиться подборкой"
            aria-label="Поделиться подборкой"
            className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Share2 className="w-4 h-4" />
          </button>
        )}

        {isOwner && (
          <>
            {/* Toggle Like */}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onBatchAction({ action: 'favorite', value: !allFavorite })}
              title={allFavorite ? 'Убрать лайк' : 'Лайк'}
              aria-label={allFavorite ? 'Убрать лайк' : 'Лайк'}
              className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--surface-2)', color: allFavorite ? '#f43f5e' : 'var(--text)' }}
            >
              <Heart className="w-4 h-4" fill={allFavorite ? 'currentColor' : 'none'} />
            </button>

            {/* Toggle Private / Public */}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onBatchAction({ action: 'private', value: !allPrivate })}
              title={allPrivate ? 'Сделать публичными' : 'Сделать приватными'}
              aria-label={allPrivate ? 'Сделать публичными' : 'Сделать приватными'}
              className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
              style={
                allPrivate
                  ? { backgroundColor: 'var(--surface-2)', color: 'var(--text)' }
                  : { backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }
              }
            >
              {allPrivate ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </button>

            {/* Move to Album */}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPlaceOpen(false);
                setAlbumMenuOpen((v) => !v);
              }}
              title="Альбом"
              aria-label="Альбом"
              className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
              style={{
                backgroundColor: albumMenuOpen ? 'var(--accent-soft)' : 'var(--surface-2)',
                color: albumMenuOpen ? 'var(--accent)' : 'var(--text)',
              }}
            >
              <FolderInput className="w-4 h-4" />
            </button>

            {/* Set Place */}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAlbumMenuOpen(false);
                setPlaceOpen((v) => !v);
              }}
              title="Место"
              aria-label="Место"
              className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
              style={{
                backgroundColor: placeOpen ? 'var(--accent-soft)' : 'var(--surface-2)',
                color: placeOpen ? 'var(--accent)' : 'var(--text)',
              }}
            >
              <MapPin className="w-4 h-4" />
            </button>

            {/* Delete */}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void (async () => {
                  const ok = await confirm({
                    title: `Удалить выбранные фото (${selectedPhotos.length} шт.)?`,
                    description: 'Фотографии будут удалены без возможности восстановления.',
                    confirmLabel: 'Удалить',
                  });
                  if (ok) await onBatchAction({ action: 'delete' });
                })();
              }}
              title="Удалить"
              aria-label="Удалить"
              className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Clear selection */}
        <button
          type="button"
          onClick={onClear}
          title="Снять выделение"
          aria-label="Снять выделение"
          className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
          style={{ color: 'var(--muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
