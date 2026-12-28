// Плитки, где главное снимок: витрина, случайный кадр и своя плитка.
import { useRef, useState, type CSSProperties } from 'react';
import type { BentoCustomBlock, BentoPhotoFocus, BentoTile, Photo } from '../../../shared/types';
import { ArrowUpRight, Heart, HeartFilled, Image as ImageIcon, Layers, Shuffle } from '../about/glyphs';
import { Shape } from '../about/shapes';
import { albumDate, albumTitle } from '../albums/shared';
import { resolveHref, type BentoDataset } from './bentoGrid12';
import { Brand, EmptyTile, FitBox, Ghost, TileBox } from './fit';
import { PanBadge, panCls, type StartPan } from './tiles';

const cover = 'w-full h-full object-cover block';
const surface = { background: 'var(--md-surface)', color: 'var(--md-on-surface)' };

/** Имя файла с камеры («2Y3A9263», «IMG_1234») названием не считаем. */
const isFileName = (s: string) => !/\s/.test(s) && /\d{3,}/.test(s) && !/[а-яё]/i.test(s);

function caption(photo: Photo, data: BentoDataset): string {
  const title = photo.title.trim();
  if (title && !isFileName(title)) return title;
  const album = photo.albumId ? data.albums.find((a) => a.id === photo.albumId) : undefined;
  if (album) return albumTitle(album, albumDate(album, [photo]));
  return photo.place || photo.camera || 'Без названия';
}

export function ShowcaseTile({ tile, data, isMobile, isOwner, interactive, focusOf, panningKey, onPan, onOpen }: { tile: BentoTile; data: BentoDataset; isMobile: boolean; isOwner: boolean; interactive: boolean; focusOf: (key: string) => BentoPhotoFocus; panningKey: string | null; onPan?: StartPan; onOpen: (id: string) => void }) {
  const byId = new Map(data.photos.map((p) => [p.id, p]));
  const picked = (tile.photoIds || []).map((id) => byId.get(id)).filter((p): p is Photo => Boolean(p));
  const max = !isMobile && tile.w <= 3 ? 1 : !isMobile && tile.h <= 2 && tile.w <= 6 ? 2 : 4;
  const shown = (picked.length > 0 ? picked : data.photos).slice(0, max);

  return (
    <TileBox tile={tile}>
      {(box) => {
        if (shown.length === 0) {
          return <EmptyTile box={box} Icon={ImageIcon} title={tile.title || 'Витрина'} text="Скоро здесь появятся лучшие кадры" hint="Выбери фото в настройках плитки" isOwner={isOwner} />;
        }
        const one = shown.length === 1;
        const strip = box.w / box.h > 2.3 || shown.length === 2;
        const frame = (photo: Photo, i: number, size?: 'l' | 'm') => {
          const f = focusOf(photo.id);
          return (
            <button
              key={photo.id}
              type="button"
              data-size={size}
              aria-label={`Открыть фото: ${caption(photo, data)}`}
              onClick={() => interactive && !onPan && onOpen(photo.id)}
              onPointerDown={onPan ? (e) => onPan(e, photo.id) : undefined}
              className={`group fyr-step relative overflow-hidden h-full w-full ${one ? '' : 'rounded-[22px]'} ${onPan ? panCls : interactive ? 'cursor-pointer' : 'cursor-default'}`}
              style={{ background: 'var(--t-chip)', '--i': i } as CSSProperties}
            >
              <img src={size === 'l' || box.w > 500 ? photo.mediumUrl : photo.thumbUrl} alt="" loading="lazy" decoding="async" draggable={false} className={`${cover} ${onPan ? '' : 'bt-zoom'}`} style={{ objectPosition: `${f.x}% ${f.y}%` }} />
              {onPan && <PanBadge active={panningKey === photo.id} focus={f} idle={one ? 'Тяни' : `#${i + 1}`} className="right-3 bottom-3" />}
            </button>
          );
        };
        const live = interactive && !onPan ? '' : undefined;
        const [a, b, c, d] = shown;
        return (
          <>
            {one ? (
              frame(a, 0, 'l')
            ) : strip ? (
              <div className="bt-car gap-2 h-full p-2" data-live={live} style={{ '--lead': 2 } as CSSProperties}>
                {shown.map((p, i) => frame(p, i, i === 0 ? 'l' : i === 1 && shown.length > 2 ? 'm' : undefined))}
              </div>
            ) : (
              <div className="bt-car gap-2 h-full p-2" data-live={live} style={{ '--lead': 1.5 } as CSSProperties}>
                {frame(a, 0, 'l')}
                <div className="bt-car flex-col gap-2 h-full" data-live={live} style={{ '--lead': 1.5 } as CSSProperties}>
                  {frame(b, 1, 'l')}
                  {d ? (
                    <div className="bt-car gap-2" data-live={live} style={{ '--lead': 1.5 } as CSSProperties}>
                      {frame(c, 2)}
                      {frame(d, 3)}
                    </div>
                  ) : (
                    c && frame(c, 2)
                  )}
                </div>
              </div>
            )}
            {tile.title && (
              <div className="fyr-step pointer-events-none absolute left-4 bottom-4 max-w-[calc(100%-32px)] rounded-[20px] px-4 py-2.5" style={surface}>
                <Brand as="h2" text={tile.title} w={Math.min(box.w - 64, 420)} h={52} max={box.w > 500 ? 26 : 19} min={14} />
              </div>
            )}
          </>
        );
      }}
    </TileBox>
  );
}

export function RandomTile({ tile, data, isOwner, interactive, focusOf, panning, onPan, onOpen, onToggleFavorite }: { tile: BentoTile; data: BentoDataset; isOwner: boolean; interactive: boolean; focusOf: (key: string) => BentoPhotoFocus; panning: boolean; onPan?: StartPan; onOpen: (id: string) => void; onToggleFavorite: (photo: Photo) => Promise<void> }) {
  const photos = data.photos;
  const [idx, setIdx] = useState(() => (photos.length > 0 ? Math.floor(Math.random() * photos.length) : 0));
  const [prev, setPrev] = useState<Photo | null>(null);
  const [turns, setTurns] = useState(0);
  const loading = useRef(0);
  const photo = photos.length > 0 ? photos[idx % photos.length] : null;

  function shuffle() {
    if (!interactive || photos.length <= 1 || !photo) return;
    let next = Math.floor(Math.random() * photos.length);
    if (next === idx % photos.length) next = (next + 1) % photos.length;
    setTurns((t) => t + 1);
    const turn = ++loading.current;
    const show = () => {
      if (turn !== loading.current) return;
      setPrev(photo);
      setIdx(next);
    };
    // Новый кадр раскрывается, только когда уже загружен
    const img = new Image();
    img.onload = show;
    img.onerror = show;
    img.src = photos[next].mediumUrl;
  }

  return (
    <TileBox tile={tile}>
      {(box) => {
        if (!photo) {
          return <EmptyTile box={box} Icon={Shuffle} title={tile.title || 'Случайный кадр'} text="Кадры скоро появятся" hint="Загрузи фото, и плитка начнёт их тасовать" isOwner={isOwner} />;
        }
        const f = focusOf(photo.id);
        const text = caption(photo, data);
        const btn = box.w > 400 && box.h > 260 ? 88 : 64;
        const lw = box.w - btn - 72;
        return (
          <>
            {prev && <img src={prev.mediumUrl} alt="" className={`${cover} absolute inset-0`} style={{ objectPosition: `${focusOf(prev.id).x}% ${focusOf(prev.id).y}%` }} />}
            <button
              key={photo.id}
              type="button"
              aria-label={`Открыть фото: ${text}`}
              onClick={() => interactive && !onPan && onOpen(photo.id)}
              onPointerDown={onPan ? (e) => onPan(e, photo.id) : undefined}
              className={`absolute inset-0 w-full h-full overflow-hidden ${prev ? 'bt-iris' : ''} ${onPan ? panCls : interactive ? 'cursor-pointer' : 'cursor-default'}`}
              style={{ '--x': `calc(100% - ${btn / 2 + 16}px)`, '--y': `calc(100% - ${btn / 2 + 16}px)`, scale: '1' } as CSSProperties}
            >
              <img src={photo.mediumUrl} alt="" decoding="async" draggable={false} className={`${cover} ${onPan ? '' : 'bt-zoom'}`} style={{ objectPosition: `${f.x}% ${f.y}%` }} />
            </button>
            {onPan && <PanBadge active={panning} focus={f} idle="Тяни" className="left-4 top-4" />}
            {interactive && isOwner && (
              <button type="button" onClick={() => void onToggleFavorite(photo)} aria-label="Избранное" aria-pressed={photo.isFavorite} className="absolute top-3 left-3 w-11 h-11 rounded-full flex items-center justify-center cursor-pointer" style={{ ...surface, color: photo.isFavorite ? 'var(--danger)' : 'var(--md-on-surface)' }}>
                {photo.isFavorite ? <HeartFilled className="w-5 h-5" /> : <Heart className="w-5 h-5" />}
              </button>
            )}
            <div className="fyr-step pointer-events-none absolute left-4 bottom-4 rounded-[20px] px-4 py-2.5" style={{ ...surface, maxWidth: lw + 32 }}>
              {tile.title && <Brand as="h2" text={tile.title} w={lw} h={box.h > 240 ? 52 : 24} max={box.w > 500 ? 23 : 17} min={13} />}
              <div key={photo.id} className="text-sm leading-5 truncate" style={{ color: 'var(--md-on-surface-variant)' }}>{text}</div>
            </div>
            <button type="button" onClick={shuffle} disabled={!interactive} title="Другой кадр" aria-label="Другой кадр" className="group fyr-step absolute right-4 bottom-4 cursor-pointer rounded-full" style={{ width: btn, height: btn }}>
              <Shape shape="cookie9" hover="verySunny" className="w-full h-full" style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)', rotate: `${turns * 120}deg` }}>
                <span className="w-full h-full flex items-center justify-center" style={{ rotate: `${turns * -120}deg`, transition: 'rotate 700ms var(--ease-spring)' }}>
                  <Shuffle className="" style={{ width: btn * 0.36, height: btn * 0.36 }} />
                </span>
              </Shape>
            </button>
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Своя плитка ---------- */

const IMAGE_H = { sm: 96, md: 144, lg: 208 };

export function CustomTile({ tile, data, isMobile, isOwner, interactive, onOpenPhotoById, onNavigatePath }: { tile: BentoTile; data: BentoDataset; isMobile: boolean; isOwner: boolean; interactive: boolean; onOpenPhotoById: (id: string) => void; onNavigatePath: (p: string) => void }) {
  const blocks = tile.customBlocks || [];
  const dark = Boolean(tile.customBgUrl) || tile.tone === 'photo';

  const view = (b: BentoCustomBlock, i: number) => {
    const center = b.align === 'center';
    if (b.type === 'heading') {
      return b.size === 'sm' ? (
        <h3 className={`text-sm font-medium leading-5 ${center ? 'text-center' : ''}`} style={{ color: 'var(--t-mark)' }}>{b.text || 'Заголовок'}</h3>
      ) : (
        <h2 className={`bt-brand ${b.size === 'lg' ? 'text-[32px]' : 'text-[22px]'} ${center ? 'text-center' : i === 0 ? 'pr-12' : ''}`}>{b.text || 'Заголовок'}</h2>
      );
    }
    if (b.type === 'text') {
      return <p className={`text-base leading-6 whitespace-pre-line break-words ${center ? 'text-center' : ''}`} style={{ color: 'var(--t-sub)' }}>{b.text}</p>;
    }
    if (b.type === 'image') {
      const photo = b.photoId ? data.photos.find((p) => p.id === b.photoId) : undefined;
      const src = b.imageUrl || photo?.mediumUrl || photo?.thumbUrl;
      const height = IMAGE_H[b.height || 'md'] ?? IMAGE_H.md;
      if (!src) {
        return isOwner ? (
          <div className="rounded-[20px] flex items-center justify-center gap-2 text-sm" style={{ height, background: 'var(--t-chip)', color: 'var(--t-sub)' }}>
            <ImageIcon className="w-6 h-6" />
            Фото не выбрано
          </div>
        ) : null;
      }
      const open = interactive && b.photoId ? () => onOpenPhotoById(b.photoId!) : undefined;
      const img = <img src={src} alt={b.caption || ''} loading="lazy" className={`${cover} ${open ? 'bt-zoom' : ''}`} />;
      return (
        <figure>
          {open ? (
            <button type="button" onClick={open} aria-label={b.caption || 'Открыть фото'} className="group block w-full rounded-[20px] overflow-hidden cursor-pointer" style={{ height }}>{img}</button>
          ) : (
            <div className="rounded-[20px] overflow-hidden" style={{ height }}>{img}</div>
          )}
          {b.caption?.trim() && <figcaption className="text-sm mt-1.5 truncate" style={{ color: 'var(--t-sub)' }}>{b.caption}</figcaption>}
        </figure>
      );
    }
    if (b.type === 'button') {
      const href = resolveHref(b.url || '');
      const main = b.variant !== 'subtle';
      const cls = 'h-11 pl-5 pr-4 rounded-full inline-flex items-center gap-2 text-sm font-medium max-w-full';
      const style = main ? { background: 'var(--t-mark)', color: 'var(--t-on-mark)' } : { background: 'var(--t-soft)', color: 'var(--t-on-soft)' };
      const inner = (
        <>
          <span className="truncate">{b.label || 'Открыть'}</span>
          <ArrowUpRight className="bt-go w-5 h-5" />
        </>
      );
      return (
        <div className={`flex ${center ? 'justify-center' : ''}`}>
          {!interactive || !href ? (
            <span className={cls} style={style}>{inner}</span>
          ) : href.startsWith('/') ? (
            <button type="button" onClick={() => onNavigatePath(href)} className={`bt-head cursor-pointer ${cls}`} style={style}>{inner}</button>
          ) : (
            <a href={href} target="_blank" rel="noreferrer" className={`bt-head ${cls}`} style={style}>{inner}</a>
          )}
        </div>
      );
    }
    if (b.type === 'badges') {
      const tags = (b.tags || []).map((t) => t.trim()).filter(Boolean);
      return tags.length === 0 ? null : (
        <div className={`flex flex-wrap gap-2 ${center ? 'justify-center' : ''}`}>
          {tags.map((t, k) => (
            <span key={`${t}-${k}`} className={`min-h-9 px-4 py-1.5 text-sm font-medium flex items-center ${k % 2 ? 'rounded-[10px]' : 'rounded-full'}`} style={k % 3 === 0 ? { background: 'var(--t-soft)', color: 'var(--t-on-soft)' } : { background: 'var(--t-chip)' }}>{t}</span>
          ))}
        </div>
      );
    }
    if (b.type === 'kv') {
      return (
        <div className="bt-row rounded-[16px] px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-sm min-w-0 truncate" style={{ color: 'var(--t-sub)' }}>{b.keyLabel || 'Параметр'}</span>
          <span className="bt-brand text-[16px] text-right">{b.valText}</span>
        </div>
      );
    }
    if (b.type === 'divider') {
      return (
        <svg className="block w-full h-2" aria-hidden="true" style={{ color: 'var(--t-mark)', opacity: 0.6 }}>
          <defs>
            <pattern id={`w-${b.id}`} width="24" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 4q6-5 12 0t12 0" fill="none" stroke="currentColor" strokeWidth="2" />
            </pattern>
          </defs>
          <rect width="100%" height="8" fill={`url(#w-${b.id})`} />
        </svg>
      );
    }
    return null;
  };

  const list = (
    <div className="flex flex-col gap-3">
      {blocks.map((b, i) => (
        <div key={b.id} className="fyr-step empty:hidden min-w-0" style={{ '--i': i } as CSSProperties}>{view(b, i)}</div>
      ))}
    </div>
  );

  if (blocks.length === 0) {
    return (
      <TileBox tile={tile} dark={dark} height={isMobile ? 200 : undefined}>
        {(box) => <EmptyTile box={box} Icon={Layers} title={tile.title || 'Своя плитка'} text="Здесь скоро что-то появится" hint="Пустая плитка: добавь блоки в конструкторе" isOwner={isOwner} />}
      </TileBox>
    );
  }
  const ghost = !tile.customBgUrl && <Ghost shape="clover" style={{ width: 220, height: 220, right: -84, top: -92 }} />;
  if (isMobile) {
    return (
      <div data-tone={dark ? 'photo' : tile.tone} className="bt relative overflow-hidden p-6">
        {ghost}
        <div className="relative">{list}</div>
      </div>
    );
  }
  return (
    <TileBox tile={tile} dark={dark}>
      {(box) => (
        <>
          {ghost}
          <FitBox depsKey={JSON.stringify(blocks) + tile.w + tile.h} max={1.3} center={!tile.customBgUrl} className={`relative h-full ${box.w < 340 ? 'px-5' : 'px-6'}`}>
            <div className={tile.customBgUrl ? 'py-5 mt-auto' : 'py-5'}>{list}</div>
          </FitBox>
        </>
      )}
    </TileBox>
  );
}
