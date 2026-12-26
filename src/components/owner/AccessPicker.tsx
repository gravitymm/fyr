import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { Album, Photo } from '../../../shared/types';
import { Icon } from '../m3/Icon';
import { AccessDialog, CloseButton, SegmentGroup, btn, filled, tonal } from './AccessUi';

/** Что открывает новая ссылка: целый альбом или отдельные снимки. */
export type LinkSource = { album: Album } | { photos: Photo[] };

const PAGE = 60;

export function AccessPicker({
  initial,
  onPick,
  onClose,
}: {
  initial: LinkSource | null;
  onPick: (source: LinkSource) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'albums' | 'photos'>(initial && 'photos' in initial ? 'photos' : 'albums');
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [picked, setPicked] = useState<Photo[]>(initial && 'photos' in initial ? initial.photos : []);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState('');

  useEffect(() => {
    if (tab === 'albums' ? albums : photos) return;
    let cancelled = false;
    setError('');
    const load =
      tab === 'albums'
        ? api.getAlbums(false).then((list) => !cancelled && setAlbums(list))
        : api.getPhotos({ section: 'all', sort: 'newest' }).then((list) => !cancelled && setPhotos(list));
    load.catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Не удалось загрузить список'));
    return () => {
      cancelled = true;
    };
  }, [tab, albums, photos]);

  const list = tab === 'albums' ? albums : photos;
  const toggle = (photo: Photo) =>
    setPicked((prev) => (prev.some((p) => p.id === photo.id) ? prev.filter((p) => p.id !== photo.id) : [...prev, photo]));

  return (
    <AccessDialog label="Что открыть по ссылке" onClose={onClose} className="md:max-w-[720px] bg-[var(--surface-2)]">
      <div className="sticky top-0 z-10 px-4 md:px-6 pt-3 md:pt-5 pb-3" style={{ background: 'var(--surface-2)' }}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="font-brand text-[20px] md:text-[23px]">Что открыть по ссылке</h2>
          <CloseButton onClick={onClose} />
        </div>
        <SegmentGroup
          label="Что открыть"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'albums', label: 'Альбом' },
            { id: 'photos', label: 'Отдельные фото' },
          ]}
        />
      </div>

      <div className="px-4 md:px-6 pb-4 min-h-[320px]">
        {error ? (
          <p role="alert" className="py-10 text-center" style={{ color: 'var(--private-text)' }}>
            {error}
          </p>
        ) : !list ? (
          <div className="grid grid-cols-3 md:grid-cols-4 gap-2">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="aspect-square rounded-[20px] animate-pulse" style={{ background: 'var(--surface-hover)' }} />
            ))}
          </div>
        ) : list.length === 0 ? (
          <p className="py-10 text-center" style={{ color: 'var(--text-2)' }}>
            {tab === 'albums' ? 'Альбомов пока нет' : 'Фото пока нет'}
          </p>
        ) : tab === 'albums' ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {albums!.map((album, i) => (
              <button
                key={album.id}
                type="button"
                onClick={() => onPick({ album })}
                className="group fyr-rise min-w-0 text-left cursor-pointer"
                style={{ animationDelay: `${Math.min(i, 9) * 40}ms` }}
              >
                <span className="fyr-morph flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[20px]" style={tonal}>
                  {album.coverUrl ? (
                    <img src={album.coverUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                  ) : (
                    <Icon name="folder" />
                  )}
                </span>
                <span className="block mt-2 text-base font-medium truncate">{album.name}</span>
                <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                  {album.photoCount} фото{album.isPrivate ? ', скрытый' : ''}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 md:grid-cols-4 gap-2">
              {photos!.slice(0, limit).map((photo, i) => {
                const on = picked.some((p) => p.id === photo.id);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    aria-pressed={on}
                    aria-label={photo.title}
                    onClick={() => toggle(photo)}
                    className="fyr-rise relative aspect-square rounded-[20px] overflow-hidden cursor-pointer"
                    style={{ background: 'var(--md-secondary-container)', animationDelay: `${(i % PAGE) * 15}ms` }}
                  >
                    <img
                      src={photo.thumbUrl}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover"
                      style={{ scale: on ? '0.86' : '1', borderRadius: on ? 24 : 0, transition: 'scale 480ms var(--spring), border-radius 320ms' }}
                    />
                    {on && (
                      <span className="fx-check absolute left-2 top-2 w-7 h-7 rounded-full flex items-center justify-center" style={filled}>
                        <Icon name="check" size={18} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {photos!.length > limit && (
              <div className="flex justify-center mt-4">
                <button type="button" onClick={() => setLimit((n) => n + PAGE)} className={btn} style={tonal}>
                  Показать ещё
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {tab === 'photos' && (
        <div className="sticky bottom-0 flex items-center justify-between gap-3 px-4 md:px-6 pt-3 pb-safe-4" style={{ background: 'var(--surface-2)' }}>
          <span className="text-base font-medium">Выбрано: {picked.length}</span>
          <button type="button" disabled={picked.length === 0} onClick={() => onPick({ photos: picked })} className={btn} style={filled}>
            <Icon name="check" size={20} />
            Готово
          </button>
        </div>
      )}
    </AccessDialog>
  );
}
