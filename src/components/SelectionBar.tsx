import { useEffect, useState } from 'react';
import { plural } from './albums/shared';
import { Icon, type IconName } from './m3/Icon';
import { PEOPLE_SHAPES, Shape } from './m3/shapes';
import { OutlinedField, SwitchRow } from './owner/AccessUi';
import { cameraLabel } from './search/gearNames';
import { MapPicker } from './MapPicker';
import { useConfirm } from './ConfirmDialog';
import type { Album, Photo } from '../../shared/types';

const filled = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
const tonal = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
const popover = { background: 'var(--md-surface-container-high)', color: 'var(--md-on-surface)', transformOrigin: 'bottom center' };
const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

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

  const count = selectedPhotos.length;
  const dates = new Set(selectedPhotos.map((p) => dayMonth.format(new Date(p.takenAt || p.createdAt))));
  const camera = selectedPhotos[0].camera;
  const sameCamera = camera && selectedPhotos.every((p) => p.camera === camera);
  const meta = [
    dates.size === 1 ? [...dates][0] : `${dates.size} ${plural(dates.size, 'день', 'дня', 'дней')}`,
    sameCamera ? cameraLabel(camera) : '',
  ].filter(Boolean);

  const toggle = (next: 'more' | 'album') => {
    setPlaceOpen(false);
    setAlbumMenuOpen(next === 'album' && !albumMenuOpen);
    setMoreMenuOpen(next === 'more' && !moreMenuOpen);
  };

  async function moveToTrash() {
    setMoreMenuOpen(false);
    const ok = await confirm({
      title: `Переместить в корзину (${count} шт.)?`,
      description: 'Фотографии будут храниться в корзине 30 дней, после чего удалятся автоматически.',
      confirmLabel: 'В корзину',
    });
    if (ok) await onBatchAction({ action: 'delete' });
  }

  const tool = (icon: IconName, label: string, onClick: () => void, on = false) => (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={on || undefined}
      className="w-12 h-12 flex items-center justify-center cursor-pointer hover:bg-white/10 disabled:opacity-50"
      style={{
        borderRadius: on ? 14 : 24,
        ...(on ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' } : null),
      }}
    >
      <Icon name={icon} />
    </button>
  );
  const row = (icon: IconName, label: string, onClick: () => void) => (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="w-full min-h-12 px-3 flex items-center gap-3 rounded-xl text-sm font-medium text-left cursor-pointer hover:bg-[var(--surface-hover)]"
    >
      <Icon name={icon} size={20} />
      {label}
    </button>
  );
  const textButton = 'h-10 px-3 rounded-full text-sm font-medium cursor-pointer hover:bg-[var(--accent-soft)]';

  return (
    <>
      {/* Шапка выбора закрывает верхнюю строку, поэтому лента под ней не сдвигается */}
      <div
        className="fyr-pop fixed z-40 inset-x-0 top-0 md:left-24 md:right-4 md:top-4 md:rounded-t-[28px] pt-[env(safe-area-inset-top,0px)] shadow-lg"
        style={{ background: 'var(--md-surface-container-highest)', color: 'var(--md-on-surface)', transformOrigin: 'top center' }}
        role="region"
        aria-label="Выбор фото"
      >
        <div className="flex flex-wrap items-center gap-x-3 px-2 md:px-4 py-2 md:min-h-[72px]">
          <button
            type="button"
            onClick={onClear}
            title="Снять выделение"
            aria-label="Закончить выбор"
            className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          >
            <Icon name="close" />
          </button>
          <h2 className="font-brand text-[20px] md:text-[26px] tabular-nums whitespace-nowrap" aria-live="polite">
            Выбрано {count}
          </h2>
          <div className="hidden lg:flex items-center gap-2 ml-4" aria-hidden="true">
            {selectedPhotos.slice(0, 5).map((p, i) => {
              const [shape, hover] = PEOPLE_SHAPES[i % PEOPLE_SHAPES.length];
              return (
                <Shape key={p.id} shape={shape} hover={hover} className="w-12 h-12">
                  <img src={p.thumbUrl} alt="" className="w-full h-full object-cover" />
                </Shape>
              );
            })}
          </div>
          <div className="hidden xl:block min-w-0 ml-2">
            <div className="text-base font-medium truncate">{meta[0]}</div>
            {meta[1] && (
              <div className="text-sm truncate" style={{ color: 'var(--text-2)' }}>
                {meta[1]}
              </div>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1">
            {!allSelected && (
              <button
                type="button"
                onClick={onSelectAll}
                className="h-10 px-4 rounded-full text-sm font-medium cursor-pointer whitespace-nowrap"
                style={tonal}
              >
                Выбрать все
              </button>
            )}
            <button
              type="button"
              onClick={onClear}
              className={`${textButton} whitespace-nowrap ${allSelected ? '' : 'max-md:hidden'}`}
              style={{ color: 'var(--md-primary)' }}
            >
              Снять выделение
            </button>
          </div>
        </div>
      </div>

      <div className="fixed z-50 inset-x-0 md:left-24 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] md:bottom-8 px-3 flex flex-col items-center gap-3 pointer-events-none">
        {albumMenuOpen && (
          <div className="fx-menu pointer-events-auto w-full max-w-80 rounded-[28px] p-4 shadow-2xl" style={popover}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="font-brand text-[17px]">В альбом</span>
              <button
                type="button"
                onClick={() => setCreatingAlbum((v) => !v)}
                className={`${textButton} -mr-2 inline-flex items-center gap-1.5`}
                style={{ color: 'var(--md-primary)' }}
              >
                {!creatingAlbum && <Icon name="add" size={20} />}
                {creatingAlbum ? 'К списку' : 'Новый альбом'}
              </button>
            </div>

            {creatingAlbum ? (
              <form onSubmit={(e) => void handleCreateAndMove(e)} className="flex flex-col gap-2">
                <OutlinedField
                  label="Название"
                  autoFocus
                  value={newAlbumName}
                  onChange={(e) => setNewAlbumName(e.target.value)}
                  placeholder="Зимняя прогулка"
                />
                <SwitchRow label="Скрытый альбом" checked={newAlbumPrivate} onChange={setNewAlbumPrivate} className="px-1" />
                <button
                  type="submit"
                  disabled={!newAlbumName.trim() || busy}
                  className="h-12 rounded-full text-sm font-medium cursor-pointer disabled:opacity-45"
                  style={filled}
                >
                  Создать и добавить
                </button>
              </form>
            ) : (
              <div className="max-h-[min(320px,45dvh)] overflow-y-auto no-scrollbar -mx-1">
                {row('close', 'Без альбома', () => {
                  setAlbumMenuOpen(false);
                  void onBatchAction({ action: 'album', albumId: null });
                })}
                {albums.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setAlbumMenuOpen(false);
                      void onBatchAction({ action: 'album', albumId: a.id });
                    }}
                    className="w-full min-h-12 px-3 flex items-center gap-3 rounded-xl text-sm font-medium text-left cursor-pointer hover:bg-[var(--surface-hover)]"
                  >
                    <Icon name="folder" size={20} />
                    <span className="flex-1 min-w-0 truncate">{a.name}</span>
                    {a.isPrivate && <Icon name="lock" size={18} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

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
            className="fx-menu pointer-events-auto w-full max-w-[420px] rounded-[28px] p-4 shadow-2xl flex flex-col gap-3"
            style={popover}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-brand text-[17px]">Место съёмки</span>
              <button
                type="button"
                onClick={() => setMapVisible((v) => !v)}
                className={`${textButton} -mr-2 inline-flex items-center gap-1.5`}
                style={{ color: 'var(--md-primary)' }}
              >
                <Icon name="pin" size={20} />
                {mapVisible ? 'Скрыть карту' : 'На карте'}
              </button>
            </div>
            <OutlinedField
              label="Город или локация"
              autoFocus
              value={placeValue}
              onChange={(e) => setPlaceValue(e.target.value)}
              placeholder="Например, Коптево"
            />
            {mapVisible && (
              <MapPicker
                lat={coords?.lat ?? null}
                lng={coords?.lng ?? null}
                theme={theme}
                heightClass="h-44"
                onChange={(next) => setCoords(next)}
              />
            )}
            <div className="flex items-center justify-between gap-2">
              {coords ? (
                <button
                  type="button"
                  onClick={() => setCoords(null)}
                  title="Убрать точку"
                  className="h-10 pl-3 pr-2 rounded-full border text-sm tabular-nums inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--md-outline-variant)' }}
                >
                  {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}
                  <Icon name="close" size={18} />
                </button>
              ) : (
                <span />
              )}
              <span className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setPlaceOpen(false)}
                  className="h-12 px-4 rounded-full text-sm font-medium cursor-pointer hover:bg-[var(--accent-soft)]"
                  style={{ color: 'var(--md-primary)' }}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={busy || (!placeValue.trim() && !coords)}
                  className="h-12 px-6 rounded-full text-sm font-medium cursor-pointer disabled:opacity-45"
                  style={filled}
                >
                  Сохранить
                </button>
              </span>
            </div>
          </form>
        )}

        {moreMenuOpen && (
          <div className="fx-menu pointer-events-auto w-72 rounded-2xl p-2 shadow-2xl" style={popover}>
            {row(allPrivate ? 'globe' : 'lock', allPrivate ? 'Сделать публичными' : 'Скрыть в приватные', () => {
              setMoreMenuOpen(false);
              void onBatchAction({ action: 'private', value: !allPrivate });
            })}
            {row('pin', 'Указать место на карте', () => {
              setMoreMenuOpen(false);
              setPlaceOpen(true);
            })}
          </div>
        )}

        <div
          className="fx-bar pointer-events-auto h-16 p-2 flex gap-0.5 sm:gap-1 rounded-[32px] shadow-xl"
          role="toolbar"
          aria-label="Действия с выбранными"
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          {canShare && tool('share', 'Поделиться', () => void onShareSelected())}
          {isOwner &&
            tool(
              allFavorite ? 'heartFill' : 'heart',
              allFavorite ? 'Убрать из избранного' : 'В избранное',
              () => void onBatchAction({ action: 'favorite', value: !allFavorite })
            )}
          {isOwner && tool('folder', 'В альбом', () => toggle('album'), albumMenuOpen)}
          {allowDownload && tool('download', 'Скачать выбранные', onDownloadSelected)}
          {isOwner && tool('trash', 'Переместить в корзину', () => void moveToTrash())}
          {isOwner && tool('more', 'Ещё действия', () => toggle('more'), moreMenuOpen)}
        </div>
      </div>
    </>
  );
}
