import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Album, Photo } from '../../shared/types';
import { AlbumFormDialog, type AlbumFormValues } from './albums/AlbumFormDialog';
import { AlbumTile, CreateTile, type AlbumEntry, type TileKind } from './albums/AlbumTiles';
import { SegmentedSwitch, albumDate, albumTitle, pill, plural, spread, useTransient } from './albums/shared';
import { useConfirm } from './ConfirmDialog';
import { Icon } from './m3/Icon';

interface AlbumsViewProps {
  albums: Album[];
  loading: boolean;
  isOwner: boolean;
  hidePrivate?: boolean;
  onOpenAlbum: (album: Album) => void;
  onShareAlbum: (album: Album) => Promise<void>;
  onCreateAlbum: (payload: AlbumFormValues) => Promise<unknown>;
  onUpdateAlbum: (id: string, payload: AlbumFormValues) => Promise<void>;
  onDeleteAlbum: (album: Album) => Promise<void>;
}

type AlbumSort = 'new' | 'name' | 'size';

// Живут дольше страницы: при возврате из альбома список сразу на месте
let photosCache: { key: string; photos: Photo[] } | null = null;
let lastOpenedId: string | null = null;
let lastSort: AlbumSort = 'new';
// Растёт после правки состава: число снимков могло не измениться, а сами снимки другие
let photosRevision = 0;

type Tile = { kind: TileKind; entry: AlbumEntry; span: number } | { kind: 'create'; span: number };

/** Раскладка по 12 колонкам: первый ряд крупный, дальше чередуются ряды по три. */
function buildLayout(entries: AlbumEntry[], withCreate: boolean): Tile[] {
  const [first, second, ...others] = entries;
  if (!first) return withCreate ? [{ kind: 'create', span: 12 }] : [];
  if (!second) {
    const single: Tile = { kind: 'featured', entry: first, span: withCreate ? 7 : 12 };
    return withCreate ? [single, { kind: 'create', span: 5 }] : [single];
  }
  const tiles: Tile[] = [
    { kind: 'featured', entry: first, span: 7 },
    { kind: 'circle', entry: second, span: 5 },
  ];
  const rest: Array<AlbumEntry | null> = [...others];
  if (withCreate) rest.splice(2, 0, null);
  for (let i = 0; i < rest.length; i += 3) {
    const row = rest.slice(i, i + 3);
    const even = (i / 3) % 2 === 0;
    const spans = row.length === 1 ? [12] : row.length === 2 ? [5, 7] : even ? [3, 6, 3] : [5, 3, 4];
    const kinds: TileKind[] =
      row.length === 1 ? ['photo'] : row.length === 2 || even ? ['card', 'photo', 'photo'] : ['photo', 'card', 'circle'];
    row.forEach((entry, j) => {
      tiles.push(entry ? { kind: kinds[j], entry, span: spans[j] } : { kind: 'create', span: spans[j] });
    });
  }
  return tiles;
}

export function AlbumsView({
  albums,
  loading,
  isOwner,
  hidePrivate = false,
  onOpenAlbum,
  onShareAlbum,
  onCreateAlbum,
  onUpdateAlbum,
  onDeleteAlbum,
}: AlbumsViewProps) {
  const confirm = useConfirm();
  const [form, setForm] = useState<{ album: Album | null } | null>(null);
  const [sort, setSort] = useState<AlbumSort>(lastSort);
  // При возврате из альбома обложки уже в памяти: рисуем их сразу, без пустого кадра
  const [returning] = useState(lastOpenedId !== null);
  const [morphingId, setMorphingId] = useTransient<string>(lastOpenedId);

  // Снимки нужны для дат и веера; состав альбомов входит в ключ, чтобы не показать устаревшее
  const total = albums.reduce((sum, a) => sum + a.photoCount, 0);
  const [revision, setRevision] = useState(photosRevision);
  const access = `${isOwner ? 1 : 0}|${hidePrivate ? 1 : 0}|`;
  const photosKey = `${access}${revision}|${albums.map((a) => `${a.id}:${a.photoCount}`).join(',')}`;
  const [loaded, setLoaded] = useState(photosCache);
  // Пока подгружается новый состав, показываем прежний, но только с теми же правами доступа
  const photos = loaded?.key.startsWith(access) ? loaded.photos : null;

  useEffect(() => {
    if (total === 0 || photosCache?.key === photosKey) return;
    let cancelled = false;
    api
      .getPhotos({ section: 'all', hidePrivate, sort: 'newest' })
      .then((list) => {
        photosCache = { key: photosKey, photos: list };
        if (!cancelled) setLoaded(photosCache);
      })
      .catch(() => {
        // Без снимков список всё равно работает, просто без дат и веера
        if (!cancelled) setLoaded({ key: photosKey, photos: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [photosKey, total, hidePrivate]);

  const entries = useMemo(() => {
    const byAlbum = new Map<string, Photo[]>();
    for (const p of photos ?? []) {
      if (!p.albumId) continue;
      const list = byAlbum.get(p.albumId);
      if (list) list.push(p);
      else byAlbum.set(p.albumId, [p]);
    }
    const list = albums.map((album): AlbumEntry => {
      const own = byAlbum.get(album.id) ?? [];
      const date = albumDate(album, own);
      return { album, date, photos: own, title: albumTitle(album, date) };
    });
    const when = (e: AlbumEntry) => e.date || Date.parse(e.album.createdAt) || 0;
    return list.sort((a, b) => {
      if (sort === 'name') return a.title.localeCompare(b.title, 'ru', { numeric: true }) || when(b) - when(a);
      if (sort === 'size') return b.album.photoCount - a.album.photoCount || when(b) - when(a);
      return when(b) - when(a);
    });
  }, [albums, photos, sort]);

  const years = new Set(entries.filter((e) => e.date).map((e) => new Date(e.date).getFullYear()));
  const summary = `${albums.length} ${plural(albums.length, 'альбом', 'альбома', 'альбомов')} и ${total} фото${
    years.size === 1 && entries.every((e) => e.date) ? ` за ${[...years][0]} год` : ''
  }`;
  const pending = (loading && albums.length === 0) || (total > 0 && !photos);
  const createPhoto = entries.flatMap((e) => (e.album.isPrivate ? [] : spread(e.photos, 1, e.album.coverPhotoId)))[0]?.thumbUrl ?? null;

  // Меню владельца может открыть создание альбома с любой страницы альбомов
  useEffect(() => {
    if (!isOwner) return;
    const create = () => setForm({ album: null });
    window.addEventListener('fyr:new-album', create);
    return () => window.removeEventListener('fyr:new-album', create);
  }, [isOwner]);

  async function submitForm(album: Album | null, values: AlbumFormValues) {
    try {
      await (album ? onUpdateAlbum(album.id, values) : onCreateAlbum(values));
    } finally {
      setRevision(++photosRevision);
    }
  }

  function open(album: Album) {
    lastOpenedId = album.id;
    setMorphingId(album.id);
    onOpenAlbum(album);
  }

  async function remove(album: Album) {
    const ok = await confirm({
      title: `Удалить альбом «${album.name}»?`,
      description: 'Фотографии останутся в общей ленте.',
      confirmLabel: 'Удалить',
    });
    if (ok) await onDeleteAlbum(album);
  }

  return (
    <div>
      <h1 className="font-brand text-[29px] md:text-[36px]">Альбомы</h1>
      {albums.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 mt-2 mb-5 md:mb-6">
          <p className="text-base md:text-[22px] md:leading-7" style={{ color: 'var(--text-2)' }}>
            {summary}
          </p>
          <SegmentedSwitch
            value={sort}
            label="Порядок альбомов"
            onChange={(next) => {
              lastSort = next;
              setSort(next);
            }}
            items={[
              { id: 'new', label: 'Новые' },
              { id: 'name', label: 'По названию', short: 'Название' },
              { id: 'size', label: 'Больше фото', short: 'Размер' },
            ]}
          />
        </div>
      )}

      {pending ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-4 mt-5" aria-busy="true">
          <div className="sm:col-span-2 xl:col-span-7 h-[460px] xl:h-[500px] rounded-[28px] animate-pulse" style={{ background: 'var(--surface-2)' }} />
          <div className="xl:col-span-5 h-[340px] xl:h-[500px] rounded-[250px] animate-pulse" style={{ background: 'var(--surface-2)' }} />
        </div>
      ) : (
        <>
          {albums.length === 0 && (
            <div className="fyr-rise rounded-[28px] mt-5 mb-4 py-16 px-6 flex flex-col items-center text-center gap-3" style={{ background: 'var(--surface-2)' }}>
              <Icon name="folder" size={48} />
              <div className="font-brand text-[17px]">Альбомов пока нет</div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-4">
            {buildLayout(entries, isOwner).map((tile, i) =>
              tile.kind === 'create' ? (
                <CreateTile key="create" span={tile.span} index={i} photoUrl={createPhoto} onCreate={() => setForm({ album: null })} />
              ) : (
                <AlbumTile
                  key={`${sort}-${tile.entry.album.id}`}
                  entry={tile.entry}
                  kind={tile.kind}
                  span={tile.span}
                  index={i}
                  instant={returning}
                  morphing={morphingId === tile.entry.album.id}
                  onOpen={() => open(tile.entry.album)}
                  actions={{
                    isOwner,
                    onShare: () => void onShareAlbum(tile.entry.album),
                    onEdit: () => setForm({ album: tile.entry.album }),
                    onDelete: () => void remove(tile.entry.album),
                  }}
                />
              )
            )}
          </div>
        </>
      )}

      {isOwner && (
        <button
          type="button"
          onClick={() => setForm({ album: null })}
          className={`${pill} md:hidden fixed z-30 right-4 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] !rounded-2xl !px-5 shadow-lg`}
          style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
        >
          <Icon name="add" />
          Новый альбом
        </button>
      )}

      {form && (
        <AlbumFormDialog
          album={form.album}
          onClose={() => setForm(null)}
          hidePrivate={hidePrivate}
          initialPhotos={photos}
          onSubmit={(values) => submitForm(form.album, values)}
        />
      )}
    </div>
  );
}
