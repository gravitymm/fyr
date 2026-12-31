import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { api } from '../../api';
import type { Album, Photo, PlaceCard, SubjectCluster } from '../../../shared/types';
import { useWalks } from '../walks';
import { portraitUrl } from '../portrait';
import { cameraLabel, lensLabel } from './gearNames';
import { Sparkles, Upload } from './icons';
import { CountUp, Reveal } from './motion';
import { Badge, SpinPortrait, type ShapeName } from './shapes';
import { filled, hero, panel, pill, plural, tonal, toMedium } from './ui';

// Фигуры и размеры лиц по макету: чем больше кадров, тем крупнее портрет
const FACES: Array<[ShapeName, string]> = [
  ['cookie7', 'w-[94px] h-[94px] xl:w-[108px] xl:h-[108px]'],
  ['circle', 'w-[84px] h-[84px] xl:w-[95px] xl:h-[95px]'],
  ['cookie9', 'w-[87px] h-[87px] xl:w-[101px] xl:h-[101px]'],
  ['clover', 'w-[91px] h-[91px] xl:w-[104px] xl:h-[104px]'],
  ['sunny', 'w-[87px] h-[87px] xl:w-[98px] xl:h-[98px]'],
  ['circle', 'w-20 h-20'],
  ['cookie12', 'w-20 h-20 xl:w-[84px] xl:h-[84px]'],
  ['cookie4', 'w-20 h-20 xl:w-[84px] xl:h-[84px]'],
  ['clover8', 'w-20 h-20 xl:w-[84px] xl:h-[84px]'],
];
const LENSES: Array<[ShapeName, string]> = [
  ['cookie12', 'w-[111px] h-[111px] xl:w-[155px] xl:h-[155px]'],
  ['sunny', 'w-[100px] h-[100px] xl:w-[133px] xl:h-[133px]'],
  ['flower', 'w-[84px] h-[84px] xl:w-[116px] xl:h-[116px]'],
  ['puffy', 'w-[88px] h-[72px] xl:w-[124px] xl:h-[100px]'],
  ['clover8', 'w-20 h-20 xl:w-[106px] xl:h-[106px]'],
];

/** Большая карточка поиска по снимку; сюда же можно бросить файл. */
export function FindByPhoto({
  faces,
  dragging,
  onPick,
}: {
  faces: SubjectCluster[];
  dragging: boolean;
  onPick: () => void;
}) {
  // Левый, средний и правый портреты: место и размер в долях карточки
  const spots: Array<[ShapeName, string]> = [
    ['arch', 'left-[6%] top-[36px] w-[27%]'],
    ['cookie9', 'left-[28%] top-[18px] w-[45.5%] z-10'],
    ['cookie9', 'left-[69%] top-[80px] w-[27.5%] z-20'],
  ];
  return (
    <section
      className="relative isolate overflow-hidden rounded-[28px] p-7 min-h-[380px] lg:min-h-[440px] flex flex-col justify-end"
      style={{
        ...hero,
        outline: dragging ? '3px solid var(--md-primary)' : '3px solid transparent',
        outlineOffset: 3,
        transition: 'outline-color 200ms var(--ease-emphasized)',
      }}
    >
      <div className="absolute inset-x-0 top-0 max-w-[400px] mx-auto h-[210px]">
        {faces.slice(0, 3).map((s, i) => (
          <span key={s.id} className={`absolute ${spots[i][1]}`}>
            <span className="fs-in block" style={{ animationDelay: `${150 + i * 120}ms` }}>
              <span className="fs-float block" style={{ animationDelay: `${i * -1.6}s` }}>
                {spots[i][0] === 'arch' ? (
                  <img src={portraitUrl(s.coverCropUrl)} alt="" className="fs-arch block w-full aspect-square object-cover" />
                ) : (
                  <SpinPortrait src={portraitUrl(s.coverCropUrl)} shape={spots[i][0]} className="w-full aspect-square" />
                )}
              </span>
            </span>
          </span>
        ))}
      </div>
      <div className="relative z-10">
        <h2 className="font-brand text-[23px] md:text-[26px]">Найти себя по фото</h2>
        <p className="text-base font-medium mt-3">Загрузите снимок сьюта или лица, и архив найдёт похожие кадры</p>
        <button type="button" onClick={onPick} className={`fs-press ${pill} !h-14 !px-6 !text-base mt-3`} style={filled}>
          <Upload className="w-6 h-6" />
          {dragging ? 'Отпустите снимок' : 'Выбрать фото'}
        </button>
      </div>
    </section>
  );
}

/** «Кто в кадре»: самые снимаемые и вход в полный список. */
export function PeoplePanel({
  people,
  loading,
  open,
  empty,
  onToggleAll,
  onOpen,
  onOpenRecap,
}: {
  people: SubjectCluster[];
  loading: boolean;
  open: boolean;
  empty: ReactNode;
  onToggleAll: () => void;
  onOpen: (s: SubjectCluster) => void;
  onOpenRecap?: () => void;
}) {
  return (
    <section className="lg:rounded-[28px] lg:p-6 flex flex-col lg:bg-[var(--md-surface-container)]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 lg:mb-2">
        <h2 className="font-brand text-[23px] md:text-[26px]">Кто в кадре</h2>
        {people.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {onOpenRecap && (
              <button
                type="button"
                onClick={onOpenRecap}
                className={`fs-press ${pill} !h-9 !px-3.5`}
                style={tonal}
              >
                <Sparkles className="w-[18px] h-[18px]" />
                <span>Итоги года</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleAll}
              aria-expanded={open}
              className={`${pill} !h-9 !px-3 hover:bg-[var(--accent-soft)]`}
              style={{ color: 'var(--md-primary)' }}
            >
              {open ? 'Свернуть' : 'Все персонажи'}
            </button>
          </div>
        )}
      </div>
      {!loading && people.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 py-10 text-center">{empty}</div>
      ) : (
        <div className="flex-1 rounded-[28px] px-2 py-4 lg:p-0 bg-[var(--md-surface-container)] flex flex-col">
          <Reveal className="flex-1 grid grid-cols-3 sm:grid-cols-5 gap-x-1.5 gap-y-4 content-between items-end">
            {loading
              ? FACES.map(([shape, size], i) => (
                  <span key={`load-${i}`} className={`flex-col items-center pb-14 ${i > 7 ? 'hidden sm:flex' : 'flex'}`}>
                    <span className={`fs-${shape} ${size} animate-pulse`} style={tonal} />
                  </span>
                ))
              : people.slice(0, 9).map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onOpen(s)}
                    className={`group flex-col items-center gap-3 min-w-0 cursor-pointer ${i > 7 ? 'hidden sm:flex' : 'flex'}`}
                  >
                    <span className="fs-in" style={{ animationDelay: `${120 + i * 45}ms` }}>
                      <img
                        src={portraitUrl(s.coverCropUrl)}
                        alt=""
                        loading="lazy"
                        className={`fs-${FACES[i][0]} fs-morph ${FACES[i][1]} object-cover`}
                      />
                    </span>
                    <span className="max-w-full text-center">
                      {s.name && <span className="block text-base font-medium truncate">{s.name}</span>}
                      <span className="block text-sm font-medium mt-1" style={{ color: 'var(--text-2)' }}>
                        <CountUp value={s.photoCount} /> фото
                      </span>
                    </span>
                  </button>
                ))}
            {!loading && (
              <button type="button" onClick={onToggleAll} className="group flex flex-col items-center gap-3 cursor-pointer min-w-0">
                <span className="fs-in" style={{ animationDelay: '520ms' }}>
                  <Badge
                    shape="sunny"
                    className="w-20 h-20 xl:w-[84px] xl:h-[84px] text-sm font-medium"
                    style={{ background: 'var(--md-tertiary)', color: 'var(--md-surface)' }}
                  >
                    Все
                  </Badge>
                </span>
                <span className="text-center">
                  <span className="block text-base font-medium">Персонажи</span>
                  <span className="block text-sm font-medium mt-1" style={{ color: 'var(--text-2)' }}>
                    весь список
                  </span>
                </span>
              </button>
            )}
          </Reveal>
        </div>
      )}
    </section>
  );
}

// Полный список снимков нужен только для подсчётов, держим его между заходами на страницу.
const archiveCache = new Map<string, Photo[]>();

export function useArchive(isOwner: boolean, hidePrivate: boolean, enabled: boolean): Photo[] {
  const key = `${isOwner}|${hidePrivate}`;
  const [loaded, setLoaded] = useState<{ key: string; photos: Photo[] } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api
      .getPhotos({ section: 'all', hidePrivate, sort: 'newest' })
      .then((photos) => {
        archiveCache.set(key, photos);
        if (alive) setLoaded({ key, photos });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, hidePrivate, enabled]);
  return (loaded?.key === key ? loaded.photos : archiveCache.get(key)) || [];
}

/** Если места у снимков не подписаны, собираем их из названий прогулок. */
export function usePlaces(cards: PlaceCard[], albums: Album[], archive: Photo[]) {
  const walks = useWalks(albums, archive);
  return useMemo(() => {
    if (cards.length > 0) return { places: cards, photos: archive };
    const byName = new Map<string, PlaceCard>();
    for (const { album } of walks) {
      const known = byName.get(album.name);
      if (known) known.count += album.photoCount;
      else byName.set(album.name, { name: album.name, count: album.photoCount, coverUrl: album.coverUrl! });
    }
    return {
      places: [...byName.values()].sort((a, b) => b.count - a.count),
      photos: walks.flatMap((w) => w.photos.map((p) => ({ ...p, place: w.album.name }))),
    };
  }, [cards, archive, walks]);
}

export function Places({
  places,
  photos,
  showAll,
  onToggleAll,
  onOpen,
}: {
  places: PlaceCard[];
  photos: Photo[];
  showAll: boolean;
  onToggleAll: () => void;
  onOpen: (p: PlaceCard) => void;
}) {
  const main = places[0];
  const { walks, second } = useMemo(() => {
    const own = photos.filter((p) => p.place?.trim() === main?.name);
    return {
      walks: new Set(own.map((p) => p.albumId).filter(Boolean)).size,
      second: own.find((p) => main && p.thumbUrl !== main.coverUrl && p.height > p.width) || null,
    };
  }, [photos, main]);
  if (!main) return null;

  const tile = (pl: PlaceCard, shape: string) => (
    <button
      key={pl.name}
      type="button"
      onClick={() => onOpen(pl)}
      className={`group fs-press relative h-[200px] md:h-[260px] w-full overflow-hidden cursor-pointer ${shape}`}
      style={panel}
    >
      <img
        src={toMedium(pl.coverUrl)}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <span
        className={`fs-lift absolute bottom-4 max-w-[calc(100%-32px)] rounded-2xl px-4 py-2 text-left ${
          shape.includes('50%') ? 'inset-x-0 mx-auto w-fit !text-center' : 'inset-x-0 mx-auto w-fit md:mx-0 md:left-4 md:right-auto'
        }`}
        style={{ background: 'var(--md-surface)' }}
      >
        <span className="block text-sm md:text-base font-medium truncate">{pl.name}</span>
        <span className="block text-xs md:text-sm" style={{ color: 'var(--text-2)' }}>
          {pl.count} фото
        </span>
      </span>
    </button>
  );

  return (
    <section>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="font-brand text-[23px] md:text-[26px]">Места</h2>
        {places.length > 3 && (
          <button
            type="button"
            onClick={onToggleAll}
            aria-expanded={showAll}
            className={`${pill} hover:bg-[var(--accent-soft)]`}
            style={{ color: 'var(--md-primary)' }}
          >
            {showAll ? 'Свернуть' : 'Все места'}
          </button>
        )}
      </div>
      <Reveal className="grid grid-cols-[1.25fr_1fr] md:grid-cols-[1.75fr_1.15fr_1fr] gap-x-3 gap-y-4 md:gap-4">
        <button
          type="button"
          onClick={() => onOpen(main)}
          className="group fs-press col-span-2 md:col-span-1 h-[200px] md:h-[260px] flex rounded-[28px] overflow-hidden cursor-pointer text-left"
          style={{ background: 'var(--surface-2)' }}
        >
          <span className="flex-1 min-w-0 self-end p-5 md:p-6 md:pr-2">
            <span className="block font-brand text-[17px] md:text-[26px] break-words">{main.name}</span>
            <span className="block text-sm md:text-base mt-1" style={{ color: 'var(--text-2)' }}>
              {walks > 0 && `${walks} ${plural(walks, 'прогулка', 'прогулки', 'прогулок')}, `}
              {main.count} фото
            </span>
          </span>
          <span className="flex gap-2 w-[53%] md:w-[60%] shrink-0">
            {[toMedium(main.coverUrl), second?.mediumUrl].map(
              (src, i) =>
                src && (
                  <span key={src} className={`flex-1 overflow-hidden ${i ? 'hidden lg:block' : ''}`}>
                    <img
                      src={src}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </span>
                )
            )}
          </span>
        </button>
        {places[1] && tile(places[1], 'rounded-[28px]')}
        {places[2] && tile(places[2], 'rounded-[50%]')}
      </Reveal>
      {showAll && (
        <Reveal className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 mt-4">
          {places.slice(3).map((pl) => tile(pl, 'rounded-[28px]'))}
        </Reveal>
      )}
    </section>
  );
}

function tally(values: Array<string | null>, known: string[]) {
  const counts = new Map<string, number>(known.map((name) => [name, 0]));
  for (const v of values) {
    const name = v?.trim();
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

function focal(lens: string): string {
  return (/(\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?)\s*mm/i.exec(lens) || /(\d+(?:-\d+)?)/.exec(lens))?.[1]?.replace(/\.0(?!\d)/g, '') || '';
}

export function Gear({
  photos,
  cameras,
  lenses,
  cameraStats,
  lensStats,
  onCamera,
  onLens,
}: {
  photos: Photo[];
  cameras: string[];
  lenses: string[];
  cameraStats?: Array<{ name: string; count: number }>;
  lensStats?: Array<{ name: string; count: number }>;
  onCamera: (name: string) => void;
  onLens: (name: string) => void;
}) {
  const topCameras = useMemo(
    () => (cameraStats && cameraStats.length > 0 ? cameraStats.slice(0, 4) : tally(photos.map((p) => p.camera), cameras).slice(0, 4)),
    [photos, cameras, cameraStats]
  );
  const topLenses = useMemo(
    () => (lensStats && lensStats.length > 0 ? lensStats.slice(0, 5) : tally(photos.map((p) => p.lens), lenses).slice(0, 5)),
    [photos, lenses, lensStats]
  );
  if (topCameras.length === 0 && topLenses.length === 0) return null;
  const max = topCameras[0]?.count || 1;
  return (
    <section>
      <h2 className="font-brand text-[23px] md:text-[26px] mb-4">Чем снято</h2>
      <Reveal className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.63fr)] gap-4">
        {topCameras.length > 0 && (
          <div className="rounded-[28px] p-6" style={panel}>
            <h3 className="font-brand text-[17px] mb-3">Камеры</h3>
            <div className="space-y-3">
              {topCameras.map((c, i) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => onCamera(c.name)}
                  className="group fs-press block h-14 rounded-full overflow-hidden cursor-pointer min-w-[150px] w-[calc(52%+48%*var(--part))] lg:w-[calc(39%+61%*var(--part))]"
                  style={{ '--part': c.count / max } as CSSProperties}
                >
                  <span
                    className="fs-bar h-full px-5 rounded-full flex items-center justify-between gap-3 text-base font-medium"
                    style={{
                      ...(i === 0 ? tonal : { background: 'var(--surface-hover)' }),
                      animationDelay: `${150 + i * 110}ms`,
                    }}
                  >
                    <span className="truncate" title={c.name}>
                      {cameraLabel(c.name)}
                    </span>
                    {c.count > 0 && (
                      <span className="opacity-80">
                        <CountUp value={c.count} />
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {topLenses.length > 0 && (
          <div className="rounded-[28px] px-4 py-6 md:px-6 flex flex-col" style={panel}>
            <h3 className="font-brand text-[17px] mb-4 px-2 md:px-0">Объективы</h3>
            <div className="flex-1 flex flex-wrap lg:flex-nowrap items-end justify-around gap-y-5 gap-x-1">
              {topLenses.map((l, i) => {
                const mm = focal(l.name);
                return (
                  <button
                    key={l.name}
                    type="button"
                    title={l.name}
                    onClick={() => onLens(l.name)}
                    className={`group flex flex-col items-center gap-3 min-w-0 cursor-pointer lg:basis-1/5 ${
                      i < 2 ? 'basis-[46%] sm:basis-[18%]' : 'basis-[31%] sm:basis-[18%]'
                    }`}
                  >
                    <span className="fs-in" style={{ animationDelay: `${150 + i * 90}ms` }}>
                      <Badge
                        shape={LENSES[i][0]}
                        className={`${LENSES[i][1]} ${mm.length > 3 ? 'text-sm xl:text-base font-medium' : 'font-brand text-[23px] xl:text-[26px]'}`}
                        style={tonal}
                      >
                        {mm}
                      </Badge>
                    </span>
                    <span className="max-w-full text-center">
                      <span className="block text-sm font-medium truncate">{lensLabel(l.name)}</span>
                      {l.count > 0 && (
                        <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                          <CountUp value={l.count} /> фото
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Reveal>
    </section>
  );
}
