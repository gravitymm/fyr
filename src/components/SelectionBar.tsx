import { useEffect, useState } from 'react';
import {
  CheckCheck,
  Download,
  FolderPlus,
  Globe,
  Heart,
  Lock,
  MapPin,
  MoreHorizontal,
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
    action: 'delete' | 'restore' | 'purge' | 'favorite' | 'private' | 'album' | 'place';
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [albumMenuOpen, setAlbumMenuOpen] = useState(false);
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumPrivate, setNewAlbumPrivate] = useState(false);

  const [placeOpen, setPlaceOpen] = useState(false);
  const [placeValue, setPlaceValue] = useState('');
  const [mapVisible, setMapVisible] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (selectedPhotos.length === 0) {
      setMoreMenuOpen(false);
      setAlbumMenuOpen(false);
      setPlaceOpen(false);
    }
  }, [selectedPhotos.length]);

  if (selectedPhotos.length === 0) return null;

  const allFavorite = selectedPhotos.every((p) => p.isFavorite);
  const allPrivate = selectedPhotos.every((p) => p.isPrivate);
  const allSelected = selectedPhotos.length >= totalCount && totalCount > 0;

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
    <div className="fixed bottom-[4.5rem] md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-1rem)] animate-fade-in">
      {/* Album picker + inline new album */}
      {albumMenuOpen && (
        <div
          className="mb-2.5 mx-auto w-72 rounded-2xl border p-2.5 shadow-2xl space-y-1.5 backdrop-blur-xl"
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
                className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-colors hover:bg-[var(--surface-2)]"
                style={{ color: 'var(--text-2)' }}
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
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-colors hover:bg-[var(--surface-2)]"
                  style={{ color: 'var(--text)' }}
                >
                  <span className="truncate">{a.name}</span>
                  {a.isPrivate && (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--private-border)' }}
                    />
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
          className="mb-2.5 mx-auto w-80 sm:w-96 rounded-2xl border p-3 shadow-2xl space-y-2.5 backdrop-blur-xl"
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

      {/* Expandable Labeled "More" Menu */}
      {moreMenuOpen && (
        <div
          className="mb-2.5 ml-auto w-60 rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl animate-fade space-y-0.5"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
        >
          {allowDownload && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMoreMenuOpen(false);
                onDownloadSelected();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors hover:bg-[var(--surface-hover)] cursor-pointer text-left"
              style={{ color: 'var(--text)' }}
            >
              <Download className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
              <span>Скачать выбранные</span>
            </button>
          )}

          {isOwner && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void onBatchAction({ action: 'private', value: !allPrivate });
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors hover:bg-[var(--surface-hover)] cursor-pointer text-left"
                style={{ color: 'var(--text)' }}
              >
                {allPrivate ? (
                  <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                ) : (
                  <Lock className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                )}
                <span>{allPrivate ? 'Сделать публичными' : 'Скрыть в приватные'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMoreMenuOpen(false);
                  setAlbumMenuOpen(false);
                  setPlaceOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors hover:bg-[var(--surface-hover)] cursor-pointer text-left"
                style={{ color: 'var(--text)' }}
              >
                <MapPin className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                <span>Указать место на карте</span>
              </button>

              <div className="my-1 h-px" style={{ backgroundColor: 'var(--border)' }} />

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void (async () => {
                    const ok = await confirm({
                      title: `Переместить в корзину (${selectedPhotos.length} шт.)?`,
                      description: 'Фотографии будут храниться в корзине 30 дней, после чего удалятся автоматически.',
                      confirmLabel: 'В корзину',
                    });
                    if (ok) await onBatchAction({ action: 'delete' });
                  })();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors hover:bg-[var(--danger-soft)] cursor-pointer text-left"
                style={{ color: 'var(--danger)' }}
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Переместить в корзину</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Compact Icon-Only Floating Pill Bar */}
      <div
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-full border shadow-2xl backdrop-blur-xl"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <span
          className="px-2 py-0.5 rounded-full text-xs font-mono font-semibold tabular-nums"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          {selectedPhotos.length}
        </span>

        <div className="h-4 w-px mx-0.5" style={{ backgroundColor: 'var(--border)' }} />

        {/* Select all / deselect all */}
        <button
          type="button"
          onClick={() => (allSelected ? onClear() : onSelectAll())}
          title={allSelected ? 'Снять выделение со всех' : 'Выбрать все'}
          aria-label="Выбрать все"
          className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
          style={{ color: allSelected ? 'var(--accent)' : 'var(--text-2)' }}
        >
          <CheckCheck className="w-4 h-4" />
        </button>

        {/* Share */}
        {canShare && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onShareSelected()}
            title="Поделиться"
            aria-label="Поделиться"
            className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
            style={{ color: 'var(--text-2)' }}
          >
            <Share2 className="w-4 h-4" />
          </button>
        )}

        {/* Favorite (Owner) */}
        {isOwner && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onBatchAction({ action: 'favorite', value: !allFavorite })}
            title={allFavorite ? 'Убрать из избранного' : 'В избранное'}
            aria-label="В избранное"
            className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
            style={{ color: allFavorite ? '#f43f5e' : 'var(--text-2)' }}
          >
            <Heart className="w-4 h-4" fill={allFavorite ? 'currentColor' : 'none'} />
          </button>
        )}

        {/* Album (Owner) */}
        {isOwner && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMoreMenuOpen(false);
              setPlaceOpen(false);
              setAlbumMenuOpen((v) => !v);
            }}
            title="В альбом"
            aria-label="В альбом"
            className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
            style={{
              backgroundColor: albumMenuOpen ? 'var(--accent-soft)' : 'transparent',
              color: albumMenuOpen ? 'var(--accent)' : 'var(--text-2)',
            }}
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        )}

        {/* Download icon directly for guests */}
        {!isOwner && allowDownload && (
          <button
            type="button"
            disabled={busy}
            onClick={onDownloadSelected}
            title="Скачать выбранные"
            aria-label="Скачать выбранные"
            className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            <Download className="w-4 h-4" />
          </button>
        )}

        {/* Expandable More Menu (Owner or when extra actions exist) */}
        {(isOwner || allowDownload) && (
          <button
            type="button"
            onClick={() => {
              setAlbumMenuOpen(false);
              setPlaceOpen(false);
              setMoreMenuOpen((v) => !v);
            }}
            title="Ещё действия"
            aria-label="Ещё действия"
            aria-expanded={moreMenuOpen}
            className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
            style={{
              backgroundColor: moreMenuOpen ? 'var(--accent-soft)' : 'transparent',
              color: moreMenuOpen ? 'var(--accent)' : 'var(--text-2)',
            }}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        )}

        <div className="h-4 w-px mx-0.5" style={{ backgroundColor: 'var(--border)' }} />

        <button
          type="button"
          onClick={onClear}
          title="Снять выделение"
          aria-label="Снять выделение"
          className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
          style={{ color: 'var(--muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
