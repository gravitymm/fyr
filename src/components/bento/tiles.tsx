// Плитки «Обо мне»: ивенты, альбомы, люди, персонаж, статус, заметка и малые виды остальных.
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import type { Album, BentoListItem, BentoStatusColor, BentoTile, EventItem, SubjectCluster } from '../../../shared/types';
import { ArrowRight, ArrowUpRight, Calendar, Camera, Copy, FileText, FolderOpen, Image as ImageIcon, Layers, Link2, MapPin, Move, PawPrint, Radio, Upload, Users } from '../about/glyphs';
import { isCameraItem, isLensItem, resolveStats } from '../about/AboutTiles';
import { resolveLink, type LinkActionContext } from '../about/links';
import { Shape, type ShapeName } from '../about/shapes';
import { plural } from '../about/ui';
import { albumDate, albumTitle, mediumUrl } from '../albums/shared';
import { countdown, eventDate, eventDayNumber, eventPhotoTotal, eventPictures, eventWeekday, isPastEvent, medium, shownName } from '../events/lib';
import { portraitUrl } from '../portrait';
import { lensLabel } from '../search/gearNames';
import type { BentoPhotoFocus } from '../../../shared/types';
import { resolveHref, type BentoDataset } from './bentoGrid12';
import { Brand, EmptyTile, FitBox, Ghost, Mark, TileBox, type Box } from './fit';

const vars = (v: Record<string, string | number>) => v as CSSProperties;
const pad = (box: Box) => (box.h < 150 ? 14 : box.w < 340 ? 18 : 22);
const photosWord = (n: number) => `${n} фото`;
const cover = 'w-full h-full object-cover block';

export type StartPan = (e: PointerEvent<HTMLElement>, key: string) => void;
export const panCls = 'cursor-grab active:cursor-grabbing select-none touch-none';

export function PanBadge({ active, focus, idle, className = 'left-3 bottom-3' }: { active: boolean; focus: BentoPhotoFocus; idle: string; className?: string }) {
  return (
    <span className={`pointer-events-none absolute z-10 h-7 px-2.5 rounded-full bg-black/70 text-xs font-medium tabular-nums text-white inline-flex items-center gap-1 ${className}`}>
      <Move className="w-3.5 h-3.5" />
      {active ? `${focus.x}% · ${focus.y}%` : idle}
    </span>
  );
}

/** Строка заголовка плитки. */
function Head({ title, w, right, onClick }: { title: string; w: number; right?: ReactNode; onClick?: () => void }) {
  const text = <Brand as="h2" text={title} w={w - (right ? 52 : 0)} h={26} max={21} min={15} />;
  return (
    <div className="flex items-center justify-between gap-3 shrink-0 h-9">
      {onClick ? (
        <button type="button" onClick={onClick} className="bt-head bt-hit min-w-0 text-left cursor-pointer inline-flex items-center gap-2">
          {text}
          <ArrowUpRight className="bt-go w-5 h-5" style={{ color: 'var(--t-mark)' }} />
        </button>
      ) : (
        text
      )}
      {right}
    </div>
  );
}

const Go = ({ size = 36 }: { size?: number }) => (
  <span className="bt-go rounded-full flex items-center justify-center shrink-0" style={{ width: size, height: size, background: 'var(--t-soft)', color: 'var(--t-on-soft)' }}>
    <ArrowUpRight className="w-5 h-5" />
  </span>
);

/* ---------- Ивенты ---------- */

const monthShort = (ev: EventItem) => {
  const d = new Date(`${ev.startDate}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(d).replace('.', '');
};

function DateShape({ ev, size, shape = 'verySunny', strong = true, delay = 0 }: { ev: EventItem; size: number; shape?: ShapeName; strong?: boolean; delay?: number }) {
  const day = eventDayNumber(ev);
  const month = size >= 64;
  return (
    <Shape
      shape={shape}
      hover={strong ? 'cookie12' : 'sunny'}
      className="fyr-shape-in shrink-0"
      style={vars({ width: `${size}px`, height: `${size}px`, background: strong ? 'var(--t-mark)' : 'var(--t-soft)', color: strong ? 'var(--t-on-mark)' : 'var(--t-on-soft)', '--i': delay })}
    >
      <span className="w-full h-full flex flex-col items-center justify-center leading-none">
        <span className="bt-brand" style={{ fontSize: Math.round(size * (day.length > 3 ? 0.21 : month ? 0.36 : 0.38)), lineHeight: 1 }}>{day || <Calendar />}</span>
        {month && <span className="font-medium" style={{ fontSize: Math.max(12, Math.round(size * 0.125)), marginTop: size * 0.03 }}>{monthShort(ev)}</span>}
      </span>
    </Shape>
  );
}

const PIC_SHAPES: ShapeName[] = ['cookie9', 'arch', 'circle'];

function EventLead({ ev, w, h }: { ev: EventItem; w: number; h: number }) {
  const pics = eventPictures(ev);
  const total = eventPhotoTotal(ev);
  const soon = countdown(ev);
  const side = w / h > 1.45;
  const alone = !side && pics.length === 0;
  const size = Math.round(side ? Math.min(h, w * 0.36, 230) : Math.min(w * 0.52, h * (h > 260 ? 0.56 : 0.52), 280));
  const place = ev.location.trim();
  const textW = side ? w - size - 18 : w;
  const textH = side ? h : h - size - 12;
  const roomy = textH >= 96 && !alone;
  const metaH = (roomy ? 24 : 20) * (place && total && textW < 300 && textH >= 104 ? 2 : 1) + (roomy ? 22 : 0);
  const max = textW > 420 ? 52 : textW > 280 ? 36 : 26;
  // Снимки ложатся рядом с датой внахлёст
  const picSize = Math.round(size * 0.86);
  const freeW = side ? 0 : w - size;
  const shown = side ? [] : pics.slice(0, Math.min(3, Math.floor((freeW + picSize * 0.12) / (picSize * 0.8))));
  const when = soon ?? eventDate(ev);
  return (
    <div className={`flex min-w-0 ${side ? 'items-center gap-[18px]' : 'flex-col justify-between'}`} style={{ height: h }}>
      <div className="flex items-center shrink-0">
        <span className="relative z-[4]">
          <DateShape ev={ev} size={size} />
        </span>
        {shown.map((src, i) => (
          <Shape key={src} shape={PIC_SHAPES[i]} hover="cookie12" className="fyr-shape-in shrink-0 relative" style={vars({ width: `${picSize}px`, height: `${picSize}px`, marginLeft: `${-picSize * 0.14}px`, zIndex: 3 - i, '--i': i + 1 })}>
            <img src={picSize > 200 ? medium(src) : src} alt="" loading="lazy" className={cover} />
          </Shape>
        ))}
        {alone && (
          <span className="min-w-0 flex-1 pl-4 fyr-step">
            <Brand text={soon ?? eventWeekday(ev).split(',')[0]} w={w - size - 18} h={44} max={23} min={12} />
            <span className="block text-sm leading-5 mt-0.5 truncate" style={{ color: 'var(--t-sub)' }}>{soon ? eventDate(ev) : total > 0 ? photosWord(total) : 'В архиве'}</span>
          </span>
        )}
      </div>
      <div className="min-w-0 fyr-step" style={{ width: textW }}>
        {roomy && (
          <div className="text-sm font-medium h-[22px] truncate" style={{ color: 'var(--t-mark)' }}>
            {when}
          </div>
        )}
        <Brand text={shownName(ev.title)} w={textW} h={textH - metaH} max={max} min={12} />
        <div className={`flex flex-wrap gap-x-3 mt-0.5 overflow-hidden ${roomy ? 'text-base leading-6' : 'text-sm leading-5'}`} style={{ color: 'var(--t-sub)', maxHeight: metaH }}>
          {place ? <span className="truncate max-w-full" title={place}>{place}</span> : !roomy && <span>{when}</span>}
          {total > 0 && <span>{photosWord(total)}</span>}
        </div>
      </div>
    </div>
  );
}

function EventRow({ ev, w, h, i, plain }: { ev: EventItem; w: number; h: number; i: number; plain?: boolean }) {
  const pics = plain ? [] : eventPictures(ev).slice(0, w > 420 ? 3 : w > 340 ? 2 : w > 250 ? 1 : 0);
  const total = eventPhotoTotal(ev);
  const s = Math.min(h - 10, 60);
  const soon = countdown(ev);
  return (
    <div className="bt-row fyr-step rounded-[20px] flex items-center gap-3 pl-[5px] pr-3 min-w-0" style={vars({ height: `${h}px`, '--i': i + 1 })}>
      <DateShape ev={ev} size={s} shape={(['cookie9', 'sunny', 'cookie12'] as const)[i % 3]} strong={false} delay={i + 1} />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium leading-5 truncate" title={shownName(ev.title)}>{shownName(ev.title)}</span>
        <span className="block text-sm leading-5 truncate" style={{ color: 'var(--t-sub)' }}>
          {[soon ?? eventDate(ev), total > 0 ? photosWord(total) : ev.location].filter(Boolean).join(', ')}
        </span>
      </span>
      {pics.length > 0 && (
        <span className="flex shrink-0">
          {pics.map((src, k) => (
            <img key={src} src={src} alt="" loading="lazy" className="rounded-full object-cover" style={{ width: s - 10, height: s - 10, marginLeft: k ? -(s * 0.26) : 0, zIndex: 3 - k }} />
          ))}
        </span>
      )}
    </div>
  );
}

function Collage({ pics, w, h }: { pics: string[]; w: number; h: number }) {
  const n = Math.min(pics.length, w > h * 1.25 ? 3 : 2);
  return (
    <div className="bt-car gap-2 fyr-step" style={vars({ width: `${w}px`, height: `${h}px`, '--lead': 1.7 })}>
      {pics.slice(0, n).map((src, i) => (
        <span key={src} data-size={i === 0 ? 'l' : undefined} className={`relative overflow-hidden ${i === 1 ? 'rounded-full' : 'rounded-[24px]'}`}>
          <img src={medium(src)} alt="" loading="lazy" className={`${cover} bt-zoom`} />
        </span>
      ))}
    </div>
  );
}

export function EventsTile({ tile, data, isMobile, isOwner, interactive, onOpen }: { tile: BentoTile; data: BentoDataset; isMobile: boolean; isOwner: boolean; interactive: boolean; onOpen: () => void }) {
  const all = data.events.map((e) => e.item);
  const soon = all.filter((e) => !isPastEvent(e)).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = all.filter(isPastEvent).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const [lead, ...rest] = [...soon, ...past];
  const title = tile.title || 'Ивенты';
  const phone = lead ? 336 + Math.min(rest.length, 3) * 72 : 300;

  return (
    <TileBox tile={tile} family="hero" height={isMobile ? phone : undefined} onPress={interactive ? onOpen : undefined} pressLabel={`${title}: открыть все ивенты`}>
      {(box) => {
        const p = pad(box);
        const w = box.w - p * 2;
        const h = box.h - p * 2;
        if (!lead) {
          return (
            <EmptyTile box={box} Icon={Calendar} title="Пока тихо" text="Как только появится прогулка, она будет здесь" hint="Добавь ивент на странице «Ивенты», и он появится здесь" isOwner={isOwner} />
          );
        }
        const bodyH = h - 44;
        const wide = w >= 520;
        const pics = eventPictures(lead);
        const sideW = Math.round(w * (w > 900 ? 0.5 : 0.46));
        let body: ReactNode;
        if (wide && (rest.length > 0 || pics.length > 0)) {
          const leadW = w - sideW - 20;
          const maxRows = Math.max(1, Math.floor((bodyH + 8) / 64));
          const showPics = pics.length > 0 && (rest.length === 0 || bodyH >= 250);
          const rows = rest.slice(0, showPics ? Math.max(1, Math.floor((bodyH * 0.45 + 8) / 64)) : maxRows);
          const rowH = Math.min(showPics ? 64 : 92, (bodyH - 8 * (rows.length - 1)) / Math.max(1, rows.length));
          const rowsH = rows.length ? rows.length * (rowH + 8) - 8 : 0;
          const picsH = bodyH - (rowsH ? rowsH + 12 : 0);
          // Если снимков у главного нет, а строка одна, под ней встают её снимки
          const extra = !showPics && bodyH - rowsH > 110 ? rows.flatMap(eventPictures) : [];
          body = (
            <div className="flex gap-5" style={{ height: bodyH }}>
              <EventLead ev={lead} w={leadW} h={bodyH} />
              <div className={`flex flex-col gap-2 shrink-0 ${extra.length ? '' : 'justify-center'}`} style={{ width: sideW }}>
                {showPics && <Collage pics={pics} w={sideW} h={picsH} />}
                {rows.map((ev, i) => (
                  <EventRow key={ev.id} ev={ev} w={sideW} h={rowH} i={i} plain={extra.length > 0} />
                ))}
                {extra.length > 0 && <Collage pics={extra} w={sideW} h={bodyH - rowsH - 8} />}
              </div>
            </div>
          );
        } else {
          const rowH = bodyH < 170 ? 48 : 60;
          const leadMin = bodyH < 170 ? 78 : 170;
          const n = Math.min(rest.length, Math.max(0, Math.floor((bodyH - leadMin) / (rowH + 8))));
          const leadH = bodyH - n * (rowH + 8);
          body = (
            <>
              <EventLead ev={lead} w={w} h={leadH} />
              {rest.slice(0, n).map((ev, i) => (
                <div key={ev.id} className="mt-2">
                  <EventRow ev={ev} w={w} h={rowH} i={i} />
                </div>
              ))}
            </>
          );
        }
        return (
          <>
            <Ghost shape="verySunny" style={{ width: box.h * 1.1, height: box.h * 1.1, right: -box.h * 0.42, top: -box.h * 0.42 }} />
            <div className="relative h-full" style={{ padding: p }}>
              <Head title={title} w={w} right={<Go />} />
              <div className="h-2" />
              {body}
            </div>
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Альбомы ---------- */

const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

function AlbumCard({ album, date, size, i, interactive, onOpen, big }: { album: Album; date: number; size?: 'l' | 'm'; i: number; interactive: boolean; onOpen: () => void; big?: boolean }) {
  const name = albumTitle(album, date);
  return (
    <button
      type="button"
      data-size={size}
      onClick={() => interactive && onOpen()}
      aria-label={`${name}, ${photosWord(album.photoCount)}`}
      title={name}
      className="bt-card fyr-step relative rounded-[24px] overflow-hidden text-left cursor-pointer h-full"
      style={vars({ background: 'var(--t-chip)', color: 'var(--md-on-surface)', '--i': i })}
    >
      {album.coverUrl ? (
        <img src={big ? mediumUrl(album.coverUrl) : album.coverUrl} alt="" loading="lazy" className={`${cover} bt-zoom absolute inset-0`} />
      ) : (
        <span className="absolute inset-0 flex items-start justify-end p-3">
          <Mark Icon={FolderOpen} shape={(['clover', 'cookie9', 'sunny', 'puffy'] as const)[i % 4]} size={size === 'l' ? 88 : 52} />
        </span>
      )}
      <span className="bt-label absolute left-2 bottom-2 max-w-[calc(100%-16px)] rounded-2xl px-3 py-2" style={{ background: 'var(--md-surface)' }}>
        <span className={`bt-name bt-brand bt-clamp ${size === 'l' ? 'text-[16px]' : 'text-[14px]'}`}>{name}</span>
        <span className="block text-sm truncate" style={{ color: 'var(--md-on-surface-variant)' }}>
          {[date && dayMonth.format(date), photosWord(album.photoCount)].filter(Boolean).join(', ')}
        </span>
      </span>
      <span className="bt-count absolute inset-x-0 bottom-2 flex justify-center">
        <span className="h-7 min-w-9 px-2 rounded-full bt-brand text-[13px] flex items-center justify-center" style={{ background: 'var(--md-surface)' }}>{album.photoCount}</span>
      </span>
    </button>
  );
}

function AlbumFan({ album, date, pics, w, h, interactive, onOpen }: { album: Album; date: number; pics: string[]; w: number; h: number; interactive: boolean; onOpen: () => void }) {
  const name = albumTitle(album, date);
  const text = h > 300 ? 62 : 26;
  // Снимки занимают всё место над названием: в высокой карточке они портретные
  const ch = Math.round((h - text - 60) * 0.88);
  const cw = Math.round(Math.min(ch * 1.05, w * (h > 300 ? 0.62 : 0.5)));
  return (
    <button type="button" onClick={() => interactive && onOpen()} className="group fyr-step relative rounded-[28px] overflow-hidden text-left cursor-pointer shrink-0" style={{ width: w, height: h, background: 'var(--t-chip)' }}>
      <span className="bt-fan absolute left-1/2" style={{ top: 16, width: cw, height: ch, marginLeft: -cw / 2 }}>
        {[-2, 2, -1, 1, 0].map((k) => {
          const src = pics[(k + 5) % 5];
          return src ? (
            <span key={k} data-fan={k} className="absolute inset-0 rounded-[24px] overflow-hidden" style={{ boxShadow: '0 0 0 6px var(--fan-ring)' }}>
              <img src={k === 0 ? mediumUrl(src) : src} alt="" loading="lazy" className={cover} />
            </span>
          ) : null;
        })}
      </span>
      <span className="absolute left-5 right-5 bottom-4">
        <Brand text={name} w={w - 40} h={text} max={26} min={15} />
        <span className="block text-sm sm:text-base truncate" style={{ color: 'var(--t-sub)' }}>
          {[date && dayMonth.format(date), photosWord(album.photoCount)].filter(Boolean).join(', ')}
        </span>
      </span>
    </button>
  );
}

export function AlbumsTile({ tile, data, isMobile, isOwner, interactive, onOpenAll, onOpenAlbum }: { tile: BentoTile; data: BentoDataset; isMobile: boolean; isOwner: boolean; interactive: boolean; onOpenAll: () => void; onOpenAlbum: (id: string) => void }) {
  const albums = data.albums;
  const title = tile.title || 'Альбомы';
  return (
    <TileBox tile={tile} height={isMobile ? (albums.length > 1 ? 440 : 340) : undefined}>
      {(box) => {
        if (albums.length === 0) {
          return <EmptyTile box={box} Icon={FolderOpen} title="Альбомов пока нет" text="Скоро здесь появятся прогулки" hint="Создай альбом, и он встанет сюда с обложкой" isOwner={isOwner} />;
        }
        const p = pad(box);
        const w = box.w - p * 2;
        const h = box.h - p * 2 - 44;
        const card = (a: Album, i: number, size?: 'l' | 'm', big = false) => (
          <AlbumCard key={a.id} album={a} date={albumDate(a, data.photos.filter((x) => x.albumId === a.id))} size={size} i={i} interactive={interactive} onOpen={() => onOpenAlbum(a.id)} big={big} />
        );
        const lead = albums[0];
        const own = data.photos.filter((x) => x.albumId === lead.id && x.id !== lead.coverPhotoId);
        const pics = [lead.coverUrl, ...own.filter((_, i) => i % Math.max(1, Math.floor(own.length / 4)) === 0).map((x) => x.thumbUrl)].filter((x): x is string => Boolean(x)).slice(0, 5);
        const live = interactive ? '' : undefined;
        const row = (list: Album[], height: number, first = 0, leadGrow = 2.6) => (
          <div className="bt-car gap-2" data-live={live} style={vars({ height: `${height}px`, '--lead': leadGrow })}>
            {list.map((a, i) => card(a, first + i, i === 0 ? 'l' : i === 1 && list.length > 3 ? 'm' : undefined, i === 0 && height > 200))}
          </div>
        );
        let body: ReactNode;
        const fan = pics.length >= 3 && h >= 220;
        if (fan && (w >= 560 || albums.length === 1)) {
          const others = albums.slice(1, w > 900 ? 6 : 5);
          const fw = others.length ? Math.round(w * (w > 900 ? 0.44 : 0.52)) : w;
          const half = others.length > 2 ? Math.ceil(others.length / 2) : others.length;
          body = (
            <div className="flex gap-2">
              <AlbumFan album={lead} date={albumDate(lead, own)} pics={pics} w={fw} h={h} interactive={interactive} onOpen={() => onOpenAlbum(lead.id)} />
              {others.length > 0 && (
                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  {others.length > 2 ? (
                    <>
                      {row(others.slice(0, half), (h - 8) / 2, 1, 1.7)}
                      {row(others.slice(half), (h - 8) / 2, 1 + half, 1.7)}
                    </>
                  ) : (
                    others.map((a, i) => <div key={a.id} className="min-h-0 flex-1 flex [&>*]:w-full">{card(a, i + 1, 'l', true)}</div>)
                  )}
                </div>
              )}
            </div>
          );
        } else if (h >= 220 && albums.length > 2) {
          const top = Math.round(h * 0.58);
          const n = w < 340 ? 4 : 5;
          body = (
            <div className="flex flex-col gap-2">
              {row(albums.slice(0, 1), top)}
              {row(albums.slice(1, n), h - top - 8, 1, 1.7)}
            </div>
          );
        } else {
          const n = Math.max(1, Math.min(albums.length, w < 340 ? 3 : w < 480 ? 4 : w < 760 ? 5 : 7));
          body = row(albums.slice(0, n), h);
        }
        return (
          <div className="h-full" style={vars({ padding: `${p}px`, '--fan-ring': tile.tone === 'default' ? 'var(--md-surface-container-highest)' : 'var(--md-surface)' })}>
            <Head
              title={title}
              w={w}
              onClick={() => interactive && onOpenAll()}
              right={
                <Shape shape="sunny" hover="cookie12" className="fyr-shape-in w-10 h-10 shrink-0" style={{ background: 'var(--t-mark)', color: 'var(--t-on-mark)' }}>
                  <span className="bt-brand w-full h-full flex items-center justify-center text-[14px]" aria-label={`Всего альбомов: ${data.albumsCount}`}>{data.albumsCount}</span>
                </Shape>
              }
            />
            <div className="h-2" />
            {body}
          </div>
        );
      }}
    </TileBox>
  );
}

/* ---------- Люди ---------- */

const FACES: ShapeName[] = ['cookie9', 'puffy', 'cookie4', 'sunny', 'circle', 'cookie12', 'gem', 'arch'];

export function PeopleTile({ tile, data, isMobile, isOwner, interactive, onOpenAll, onOpen }: { tile: BentoTile; data: BentoDataset; isMobile: boolean; isOwner: boolean; interactive: boolean; onOpenAll: () => void; onOpen: (id: string) => void }) {
  const byId = new Map(data.subjects.map((s) => [s.id, s]));
  const picked = (tile.subjectIds || []).map((id) => byId.get(id)).filter((s): s is SubjectCluster => Boolean(s));
  const list = picked.length > 0 ? picked : data.subjects.filter((s) => (s.category || 'person') === 'person');
  const title = tile.title || 'Часто в кадре';
  const phone = list.length === 0 ? 260 : list.length === 1 ? 300 : list.length <= 5 ? 392 : 488;

  const face = (s: SubjectCluster, size: number, shape: ShapeName, i: number) => (
    <Shape shape={shape} hover={shape === 'flower' ? 'cookie12' : 'flower'} className="fyr-shape-in shrink-0" style={vars({ width: `${size}px`, height: `${size}px`, background: 'var(--t-chip)', color: 'var(--t-sub)', '--i': i })}>
      {s.coverCropUrl ? (
        <img src={portraitUrl(s.coverCropUrl, size > 200 ? 'l' : 'm')} alt="" loading="lazy" className={cover} />
      ) : (
        <span className="w-full h-full flex items-center justify-center"><PawPrint /></span>
      )}
    </Shape>
  );

  return (
    <TileBox tile={tile} height={isMobile ? phone : undefined}>
      {(box) => {
        if (list.length === 0) {
          return <EmptyTile box={box} Icon={Users} title="Пока никого" text="Скоро здесь появятся те, кто чаще в кадре" hint="Выбери, кого показать, в настройках плитки" isOwner={isOwner} />;
        }
        const p = pad(box);
        const w = box.w - p * 2;
        const h = box.h - p * 2 - 44;
        const [lead, ...others] = list;
        const hero = w >= 520 && h >= 250 && others.length > 2;
        const side = hero || w / h > 1.75;
        const big = Math.round(hero ? Math.min(w * 0.42, h - 78) : side ? Math.min(h, w * (others.length ? 0.27 : 0.4)) : Math.min(others.length ? h * 0.46 : h * 0.6, w * 0.5));
        const nameW = hero ? Math.max(big, w * 0.4) : side ? Math.min(w - big - 16, others.length ? Math.max(118, w * 0.25) : w) : w - big - 16;
        const gridW = hero ? w - nameW - 20 : side ? w - big - nameW - 32 : w;
        const gridH = side ? h : h - big - 14;
        // Сколько лиц встаёт в ряд и сколько рядов
        const cell = hero ? 96 : gridH >= 200 ? 104 : gridW < 150 ? 48 : gridW < 260 ? 60 : 84;
        const cols = Math.max(1, Math.min(others.length, hero ? 6 : 99, Math.floor((gridW + 8) / (cell + 8))));
        const maxRows = hero && gridW / gridH > 1.7 ? 2 : Math.max(1, Math.floor((gridH + 6) / (cell < 80 ? 66 : 112)));
        const cap = Math.min(others.length, Math.max(3, (picked.length || 13) - 1), 12, cols * maxRows);
        const rows = Math.max(1, Math.ceil(cap / cols));
        const shownOthers = gridW > 50 ? others.slice(0, rows > 1 ? Math.max(cols, Math.floor(cap / cols) * cols || cap) : cap) : [];
        const colW = (gridW - 8 * (cols - 1)) / cols;
        const rowH = gridH / Math.max(1, Math.ceil(shownOthers.length / cols));
        const names = rowH >= 92 && colW >= 58;
        const fs = Math.max(34, Math.min(colW, rowH - (names ? 44 : 6), 150));
        return (
          <>
            <Ghost shape="flower" style={{ background: 'color-mix(in srgb, var(--t-mark) 13%, transparent)', width: big * 1.7, height: big * 1.7, left: p - big * 0.35, top: p + 44 - big * 0.35 }} />
            <div className="relative h-full" style={{ padding: p }}>
              <Head title={title} w={w} onClick={() => interactive && onOpenAll()} />
              <div className="h-2" />
              <div className={`flex ${side ? 'gap-4 items-center' : 'flex-col gap-3.5'}`} style={{ height: h }}>
                <button type="button" onClick={() => interactive && onOpen(lead.id)} className={`group flex gap-x-4 gap-y-3 text-left cursor-pointer min-w-0 shrink-0 ${hero ? 'flex-col' : 'items-center'}`}>
                  {face(lead, big, 'cookie9', 0)}
                  <span className="min-w-0 fyr-step" style={{ width: nameW }}>
                    <Brand text={shownName(lead.name) || 'Без имени'} w={nameW} h={hero ? 42 : Math.min(big - 26, 84)} max={36} min={15} />
                    <span className="block text-base mt-0.5" style={{ color: 'var(--t-sub)' }}>{photosWord(lead.photoCount)}</span>
                  </span>
                </button>
                {shownOthers.length > 0 && (
                  <div className="grid gap-x-2 min-w-0 flex-1 content-center w-full" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {shownOthers.map((s, i) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => interactive && onOpen(s.id)}
                        title={`${shownName(s.name) || 'Без имени'}, ${photosWord(s.photoCount)}`}
                        aria-label={`${shownName(s.name) || 'Без имени'}, ${photosWord(s.photoCount)}`}
                        className="group flex flex-col items-center justify-center min-w-0 min-h-11 cursor-pointer"
                        style={{ height: rowH }}
                      >
                        {face(s, fs, FACES[(i + 1) % FACES.length], i + 1)}
                        {names && (
                          <span className="block w-full text-center mt-1">
                            <span className="block text-sm font-medium leading-5 truncate">{shownName(s.name) || 'Без имени'}</span>
                            <span className="block text-xs leading-4 truncate" style={{ color: 'var(--t-sub)' }}>{photosWord(s.photoCount)}</span>
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Персонаж ---------- */

export function CharacterTile({ tile, data, isMobile, isOwner, interactive, focus, panning, onPan, onOpen }: { tile: BentoTile; data: BentoDataset; isMobile: boolean; isOwner: boolean; interactive: boolean; focus: BentoPhotoFocus; panning: boolean; onPan?: StartPan; onOpen: () => void }) {
  const img = tile.customImageUrl || data.about.suitPhotos[0] || data.about.refSheetUrl || data.about.avatarUrl;
  const name = tile.title || data.about.fursuiter?.characterName || 'Персонаж';
  const sub = tile.text || data.about.fursuiter?.species || data.about.fursuiter?.maker || '';
  const palette = (data.about.palette || []).slice(0, 5);
  return (
    <TileBox tile={tile} family="hero" height={isMobile ? 420 : undefined} onPress={interactive && !onPan ? onOpen : undefined} pressLabel={`${name}: открыть персонажа`}>
      {(box) => {
        const p = pad(box) + 2;
        const side = box.w / box.h > 1.15;
        const d = Math.round(side ? Math.min(box.h * 1.02, box.w * 0.56) : Math.min(box.w * 0.96, box.h * 0.64));
        const tw = side ? box.w - d - p * 0.6 : box.w - p * 2;
        const th = side ? box.h - p * 2 : box.h - d - p + 6;
        const dots = palette.length > 0 && th >= 110;
        const dot = side && th > 200 ? 44 : 26;
        const nameH = th - (sub ? 44 : 0) - (dots ? dot + 12 : 0) - (side && th > 200 && !dots ? 56 : 0);
        return (
          <>
            <Shape shape="verySunny" className="fyr-shape-spin absolute" style={{ background: 'var(--t-chip)', width: d * 1.32, height: d * 1.32, ...(side ? { right: -d * 0.24, top: box.h / 2 - d * 0.66 } : { left: box.w / 2 - d * 0.66, top: -d * 0.2 }) }} />
            <span className="fyr-shape-in absolute" style={{ width: d, height: d, ...(side ? { right: -d * 0.06, top: (box.h - d) / 2 } : { left: (box.w - d) / 2, top: 8 }) }}>
              <Shape shape="cookie12" className="fyr-roll w-full h-full" style={{ background: 'var(--t-chip)' }}>
                {img ? (
                  <img src={img} alt={name} draggable={false} onPointerDown={onPan ? (e) => onPan(e, 'main') : undefined} className={`${cover} ${onPan ? panCls : ''}`} style={{ objectPosition: `${focus.x}% ${focus.y}%` }} />
                ) : (
                  <span className="w-full h-full flex items-center justify-center" style={{ color: 'var(--t-fg)' }}>
                    <PawPrint className="" style={{ width: d * 0.36, height: d * 0.36 }} />
                  </span>
                )}
              </Shape>
            </span>
            <div className={`absolute flex flex-col pointer-events-none ${side ? 'justify-between' : 'justify-end'}`} style={{ left: p, top: side ? p : undefined, bottom: p, width: tw }}>
              <div className="fyr-step">
                <Brand as="h2" text={name} w={tw} h={Math.max(24, nameH)} max={side ? 57 : 36} min={15} />
                {(sub || (!img && isOwner)) && (
                  <p className="text-base leading-[22px] mt-1 bt-clamp" title={sub} style={{ color: 'var(--t-sub)', WebkitLineClamp: th < 120 ? 1 : 2 }}>
                    {sub || 'Добавь портрет в настройках'}
                  </p>
                )}
              </div>
              <div className={`flex items-center gap-3 ${side ? '' : 'mt-3'}`}>
                {dots && (
                  <span className="flex" aria-label="Палитра">
                    {palette.map((hex, i) => (
                      <Shape key={`${hex}-${i}`} shape={(['cookie9', 'sunny', 'circle', 'cookie12', 'clover'] as const)[i]} hover="cookie12" className="fyr-shape-in" style={vars({ width: `${dot}px`, height: `${dot}px`, background: hex, marginLeft: i ? '-4px' : 0, '--i': i + 2 })} />
                    ))}
                  </span>
                )}
                {side && th > 200 && <Go size={44} />}
              </div>
            </div>
            {onPan && img && <PanBadge active={panning} focus={focus} idle="Тяни" className="right-3 bottom-3" />}
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Статус ---------- */

export const STATUS_COLORS: Record<BentoStatusColor, string> = {
  green: '#22c55e',
  amber: '#f59e0b',
  blue: '#5e8eff',
  rose: '#f43f5e',
  gray: '#94a3b8',
};

export function StatusTile({ tile, isMobile }: { tile: BentoTile; isMobile: boolean }) {
  const color = STATUS_COLORS[tile.statusColor || 'green'] || STATUS_COLORS.green;
  const text = tile.statusText || 'Открыт к съёмкам';
  const label = tile.title || 'Статус';
  const calm = tile.statusColor === 'gray';
  const place = tile.statusLocation;
  return (
    <TileBox tile={tile} height={isMobile ? (tile.text ? 236 : 176) : undefined}>
      {(box) => {
        const p = pad(box);
        const low = box.h < 150;
        const wide = low || box.w / box.h > 1.6;
        const s = Math.round(low ? Math.min(60, box.h - 28) : wide ? Math.min(box.h * 0.56, box.w * 0.26) : Math.min(box.w * 0.36, box.h * 0.32));
        // Во всю ширину место съёмок уходит вправо отдельной карточкой
        const rightW = wide && box.w > 720 && place ? Math.min(420, box.w * 0.32) : 0;
        const tw = wide ? box.w - s - p * 2 - (low ? 18 : 30) - (low ? 4 : 12) - (rightW ? rightW + 16 : 0) : box.w - p * 2;
        const th = wide ? box.h - p * 2 : box.h - p * 2 - s - 20;
        const metaH = low ? 0 : (place && !rightW ? 32 : 0) + (tile.text ? (th > 170 ? 66 : 24) : 0) + 24;
        const sun = (
          <span className="relative shrink-0" style={{ width: s, height: s, margin: low ? 2 : 8 }}>
            {!calm && <Shape shape="sunny" className="bt-wave absolute inset-0" style={{ background: color }} />}
            <Shape shape="sunny" hover="cookie12" className={`fyr-shape-in relative w-full h-full ${calm ? '' : 'bt-beat'}`} style={{ background: color, color: '#0b1310' }}>
              <span className="w-full h-full flex items-center justify-center">
                <Radio className="" style={{ width: s * 0.44, height: s * 0.44 }} />
              </span>
            </Shape>
          </span>
        );
        const line = low && !rightW ? [label, place].filter(Boolean).join(', ') : label;
        return (
          <>
            {(!low || box.w > 560) && <Shape shape="verySunny" className="fyr-shape-spin absolute" style={{ width: Math.max(box.h * 1.15, box.w * 0.3), height: Math.max(box.h * 1.15, box.w * 0.3), right: rightW ? rightW * 0.7 : -box.h * 0.4, bottom: -Math.max(box.h * 0.5, box.w * 0.13), background: `color-mix(in srgb, ${color} 16%, transparent)` }} />}
            <div className={`relative h-full flex ${wide ? `items-center ${low ? 'gap-3.5' : 'gap-5'}` : 'flex-col justify-between'}`} style={{ padding: p }}>
              {sun}
              <div className="min-w-0 fyr-step" style={{ width: tw }}>
                <div className="text-sm font-medium leading-5 truncate" style={{ color: 'var(--t-sub)' }}>{line}</div>
                <Brand text={text} w={tw} h={low ? th - 22 : th - metaH} max={low ? 23 : 46} min={15} />
                {!low && place && !rightW && (
                  <div className="flex items-center gap-1.5 text-base mt-2 min-w-0">
                    <MapPin className="w-5 h-5" />
                    <span className="truncate">{place}</span>
                  </div>
                )}
                {!low && tile.text && (
                  <p className="text-sm leading-5 mt-1.5 bt-clamp" style={{ color: 'var(--t-sub)', WebkitLineClamp: th > 170 ? 3 : 1 }}>{tile.text}</p>
                )}
              </div>
              {rightW > 0 && place && (
                <div className="fyr-step shrink-0 h-full ml-auto rounded-[22px] flex items-center gap-4 px-4 overflow-hidden" style={vars({ width: `${rightW}px`, background: `color-mix(in srgb, ${color} 22%, var(--md-surface))`, '--i': 2 })}>
                  <Mark Icon={MapPin} shape="clover" hover="sunny" size={Math.min(box.h - p * 2 - 16, 96)} bg={color} fg="#0b1310" delay={2} />
                  <Brand text={place} w={rightW - Math.min(box.h - p * 2 - 16, 96) - 52} h={Math.min(box.h - p * 2 - 8, 90)} max={36} min={14} />
                </div>
              )}
            </div>
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Заметка ---------- */

export function TextTile({ tile, isMobile, isOwner, interactive, onNavigatePath }: { tile: BentoTile; isMobile: boolean; isOwner: boolean; interactive: boolean; onNavigatePath: (p: string) => void }) {
  const href = resolveHref(tile.buttonUrl || '');
  const inner = href?.startsWith('/');
  const link = (round: boolean) => tile.buttonLabel && href && (
    <a
      href={href}
      target={inner ? undefined : '_blank'}
      rel={inner ? undefined : 'noreferrer'}
      onClick={(e) => {
        if (!interactive) return e.preventDefault();
        if (inner) {
          e.preventDefault();
          onNavigatePath(href);
        }
      }}
      title={tile.buttonLabel}
      aria-label={tile.buttonLabel}
      className={`bt-head rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium shrink-0 max-w-full cursor-pointer ${round ? 'w-14 h-14' : 'h-11 pl-5 pr-4'}`}
      style={{ background: 'var(--t-mark)', color: 'var(--t-on-mark)' }}
    >
      {!round && <span className="truncate">{tile.buttonLabel}</span>}
      <ArrowUpRight className={`bt-go ${round ? 'w-6 h-6' : 'w-5 h-5'}`} />
    </a>
  );
  const deps = `${tile.title}|${tile.text}|${tile.w}x${tile.h}|${tile.buttonLabel}`;
  if (!tile.title && !tile.text && !link(false)) {
    return (
      <TileBox tile={tile} height={isMobile ? 200 : undefined}>
        {(box) => <EmptyTile box={box} Icon={FileText} title="Заметка" text="Здесь скоро появится заметка" hint="Напиши пару слов в настройках плитки" isOwner={isOwner} />}
      </TileBox>
    );
  }
  if (isMobile) {
    return (
      <div data-tone={tile.tone} className="bt group relative overflow-hidden p-6">
        <Ghost shape="flower" style={{ width: 190, height: 190, right: -62, top: -70 }} />
        <div className="relative">
          {tile.title && <h2 className="bt-brand text-[26px] pr-14">{tile.title}</h2>}
          {tile.text && <p className="text-base leading-6 whitespace-pre-line break-words mt-2.5" style={{ color: 'var(--t-sub)' }}>{tile.text}</p>}
          {link(false) && <div className="mt-4 flex">{link(false)}</div>}
        </div>
      </div>
    );
  }
  return (
    <TileBox tile={tile}>
      {(box) => {
        const p = pad(box);
        const low = box.h < 150;
        const round = low && box.w < 560;
        const w = box.w - p * 2 - (low && link(false) ? (round ? 72 : 220) : 0);
        return (
          <>
            <Ghost shape="flower" style={{ width: box.h * 0.86, height: box.h * 0.86, right: -box.h * 0.26, top: -box.h * 0.3 }} />
            <div className={`relative h-full flex ${low ? 'items-center gap-4' : 'flex-col gap-3'}`} style={{ padding: p }}>
              <div className="min-w-0 flex-1 min-h-0 flex flex-col justify-center" style={{ justifyContent: low ? 'center' : 'flex-start' }}>
                {tile.title && <Brand as="h2" text={tile.title} w={w - (low ? 0 : box.h * 0.2)} h={low ? 24 : Math.min(box.h * 0.32, 96)} max={low ? 19 : 40} min={15} className="shrink-0 fyr-step" />}
                {tile.text && low && (
                  <p className="text-sm leading-5 bt-clamp mt-0.5" title={tile.text} style={{ color: 'var(--t-sub)', WebkitLineClamp: tile.title ? 2 : 3 }}>{tile.text}</p>
                )}
                {tile.text && !low && (
                  <FitBox depsKey={deps} max={1.45} min={0.88} className="flex-1 mt-2.5">
                    <p className="text-base leading-6 whitespace-pre-line break-words" style={{ color: 'var(--t-sub)' }}>{tile.text}</p>
                  </FitBox>
                )}
              </div>
              {link(round) && <div className="shrink-0 flex max-w-full">{link(round)}</div>}
            </div>
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Ссылки: малые виды ---------- */

export function LinksTile({ tile, isOwner, ...ctx }: LinkActionContext & { tile: BentoTile; isOwner: boolean }) {
  const links = tile.links || [];
  return (
    <TileBox tile={tile}>
      {(box) => {
        if (links.length === 0) {
          return <EmptyTile box={box} Icon={Link2} title={tile.title || 'Контакты'} text="Ссылки скоро появятся" hint="Добавь ссылки в настройках плитки" isOwner={isOwner} />;
        }
        const p = pad(box);
        const low = box.h < 150;
        const headW = low && tile.title && box.w > 560 ? 150 : 0;
        const w = box.w - p * 2 - headW;
        const h = box.h - p * 2 - (low || !tile.title ? 0 : 44);
        const cols = low ? links.length : w < 240 || (w < 400 && h > 260 && links.length <= 5) ? 1 : w > 700 ? 3 : 2;
        const cw = (w - 8 * (cols - 1)) / cols;
        const icons = low && cw < 128;
        const rows = Math.ceil(links.length / cols);
        const rh = Math.max(56, (h - 8 * (rows - 1)) / rows);
        const s = Math.min(low ? 48 : 64, rh - 14, cw * (cw < 160 ? 0.28 : 0.34));
        return (
          <div className={`h-full ${low ? 'flex items-center gap-3' : ''}`} style={{ padding: p }}>
            {low ? headW > 0 && <Brand as="h2" text={tile.title} w={headW - 12} h={46} max={19} min={14} className="shrink-0" style={{ width: headW - 12 }} /> : tile.title && <><Head title={tile.title} w={w} /><div className="h-2" /></>}
            <div className={icons ? 'flex-1 flex justify-around items-center overflow-x-auto no-scrollbar' : 'flex-1 min-w-0 grid gap-2 overflow-auto no-scrollbar'} style={icons ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: rh, height: low ? undefined : h }}>
              {links.map((link, i) => {
                const l = resolveLink(link, ctx);
                const name = l.value ? `${l.label}: ${l.value}` : l.label;
                if (icons) {
                  return (
                    <a key={link.id} {...l.anchorProps} title={name} aria-label={name} className="group cursor-pointer shrink-0 rounded-full">
                      <Mark Icon={l.visual.Icon} shape={l.visual.shape} size={Math.max(48, Math.min(66, box.h - 32, w / links.length - 6))} delay={i} />
                    </a>
                  );
                }
                return (
                  <a key={link.id} {...l.anchorProps} title={name} className="bt-row group fyr-step rounded-[20px] pl-2 pr-2 flex items-center gap-2 min-w-0 cursor-pointer" style={vars({ '--i': i })}>
                    <Mark Icon={l.visual.Icon} shape={l.visual.shape} size={s} delay={i} />
                    <span className="min-w-0 flex-1">
                      <span className={`block font-medium leading-5 truncate ${cw < 160 ? 'text-sm' : 'text-base'}`}>{l.label}</span>
                      {l.value && cw >= 150 && <span className="block text-sm leading-5 truncate" style={{ color: 'var(--t-sub)' }}>{l.value}</span>}
                    </span>
                    {cw >= 220 && (l.isCopy ? <Copy className="w-5 h-5 opacity-70" /> : <ArrowRight className="w-6 h-6 opacity-70" />)}
                  </a>
                );
              })}
            </div>
          </div>
        );
      }}
    </TileBox>
  );
}

/* ---------- Числа: малые виды ---------- */

export function StatsTile({ tile, data, isOwner, interactive, onNavigatePath }: { tile: BentoTile; data: BentoDataset; isOwner: boolean; interactive: boolean; onNavigatePath: (p: string) => void }) {
  const items = resolveStats(tile, data).slice(0, 4);
  const looks = [
    { bg: 'var(--md-primary-container)', fg: 'var(--md-on-primary-container)', shape: 'verySunny' },
    { bg: 'var(--t-chip)', fg: 'var(--t-fg)', shape: 'cookie12' },
    { bg: 'var(--md-tertiary)', fg: 'var(--md-surface)', shape: 'clover' },
    { bg: 'var(--t-soft)', fg: 'var(--t-on-soft)', shape: 'flower' },
  ] as const;
  const icons = { photos: ImageIcon, albums: FolderOpen, map: MapPin, events: Calendar, custom: PawPrint };
  return (
    <TileBox tile={tile}>
      {(box) => {
        if (items.length === 0) {
          return <EmptyTile box={box} Icon={ImageIcon} title={tile.title || 'Статистика'} text="Числа скоро появятся" hint="Добавь счётчики в настройках плитки" isOwner={isOwner} />;
        }
        const low = box.h < 150;
        const p = low ? 10 : pad(box);
        const head = tile.title && !low;
        const w = box.w - p * 2;
        const h = box.h - p * 2 - (head ? 40 : 0);
        const split = !low && items.length > 2 && w / items.length < 130;
        const cell = (it: (typeof items)[number], i: number, cw: number, ch: number) => {
          const look = looks[i];
          const Icon = icons[it.kind];
          const px = cw < 110 ? 10 : 16;
          const labelH = ch < 96 ? 16 : 20;
          const deco = Math.min(ch * 0.95, cw * 0.6);
          return (
            <button
              key={it.id}
              type="button"
              disabled={!interactive || !it.path}
              onClick={() => it.path && onNavigatePath(it.path)}
              className={`group fyr-lift fyr-step relative overflow-hidden rounded-[22px] text-left flex flex-col justify-end min-w-0 ${interactive && it.path ? 'cursor-pointer' : 'cursor-default'}`}
              style={vars({ width: `${cw}px`, height: `${ch}px`, padding: `${ch < 96 ? 8 : 12}px ${px}px`, background: look.bg, color: look.fg, '--i': i })}
            >
              {cw >= 120 && ch >= 60 && (
                <Shape shape={look.shape} hover="cookie12" className="fyr-shape-in absolute" style={vars({ width: `${deco}px`, height: `${deco}px`, right: `${-deco * 0.16}px`, top: `${-deco * 0.16}px`, background: 'color-mix(in srgb, currentColor 15%, transparent)', '--i': i + 1 })}>
                  <span className="w-full h-full flex items-center justify-center"><Icon className="" style={{ width: deco * 0.32, height: deco * 0.32 }} /></span>
                </Shape>
              )}
              <Brand text={it.value} w={cw - px * 2} h={ch - labelH * 2 - (ch < 96 ? 14 : 22)} max={i === 0 ? 52 : 40} min={16} className="relative tabular-nums" />
              <span className="relative bt-clamp font-medium" style={{ fontSize: ch < 96 ? 12 : 14, lineHeight: `${labelH}px`, WebkitLineClamp: cw < 160 ? 2 : 1 }} title={it.label}>{it.label}</span>
            </button>
          );
        };
        const rest = items.slice(1);
        const topH = Math.round((h - 8) * 0.5);
        const unit = (w - 8 * (items.length - 1)) / (items.length + (items.length > 1 && !low ? 0.5 : 0));
        return (
          <div className="h-full flex flex-col" style={{ padding: p }}>
            {head && <><Head title={tile.title} w={w} /><div className="h-1" /></>}
            {split ? (
              <div className="flex flex-col gap-2">
                {cell(items[0], 0, w, topH)}
                <div className="flex gap-2">{rest.map((it, i) => cell(it, i + 1, (w - 8 * (rest.length - 1)) / rest.length, h - 8 - topH))}</div>
              </div>
            ) : (
              <div className="flex gap-2">{items.map((it, i) => cell(it, i, i === 0 && items.length > 1 && !low ? unit * 1.5 : unit, h))}</div>
            )}
          </div>
        );
      }}
    </TileBox>
  );
}

/* ---------- Фото со мной: низкий вид ---------- */

export function WithMeTile({ tile, data, isOwner, interactive, focusOf, panningKey, onPan, onOpenAll, onSubmit }: { tile: BentoTile; data: BentoDataset; isOwner: boolean; interactive: boolean; focusOf: (key: string) => BentoPhotoFocus; panningKey: string | null; onPan?: StartPan; onOpenAll: () => void; onSubmit: () => void }) {
  const n = data.photosWithMe.length;
  const title = tile.title || 'Фото со мной';
  const shapes: ShapeName[] = ['cookie12', 'arch', 'flower', 'circle', 'cookie4', 'puffy'];
  return (
    <TileBox tile={tile}>
      {(box) => {
        const p = pad(box);
        const h = box.h - p * 2;
        const tw = Math.min(230, Math.max(166, box.w * 0.34));
        const rw = box.w - p * 2 - tw - 12;
        const big = Math.min(h, rw);
        // Малые фигуры растягиваем так, чтобы ряд занял всё место
        const more = Math.max(0, Math.min(n - 1, 5, Math.round((rw - big) / (h * 0.66 - 14))));
        const small = more ? Math.min(h * 0.86, (rw - big) / more + 14) : 0;
        const count = Math.min(n, 1 + more);
        const list = data.photosWithMe.slice(0, count);
        return (
          <>
            <Ghost shape="sunny" style={{ width: box.h * 1.5, height: box.h * 1.5, right: -box.h * 0.5, top: -box.h * 0.25 }} />
            <div className="relative h-full flex items-stretch gap-3" style={{ padding: p }}>
              <div className="flex flex-col justify-between items-start shrink-0" style={{ width: tw }}>
                <button type="button" onClick={() => interactive && onOpenAll()} className="text-left cursor-pointer fyr-step max-w-full">
                  <Brand as="h2" text={title} w={tw} h={h - 92} max={29} min={15} />
                  <span className="block text-sm mt-1" style={{ color: 'var(--t-sub)' }}>
                    {n > 0 ? `Уже ${n} ${plural(n, 'такой кадр', 'таких кадра', 'таких кадров')}` : isOwner ? 'Гости присылают свои кадры отсюда' : 'Можно прислать первый'}
                  </span>
                </button>
                <button type="button" onClick={() => interactive && onSubmit()} className="h-11 pl-4 pr-5 rounded-full inline-flex items-center gap-2 text-sm font-medium cursor-pointer max-w-full" style={{ background: 'var(--t-mark)', color: 'var(--t-on-mark)' }}>
                  <Upload className="w-5 h-5" />
                  <span className="truncate">{tile.buttonLabel || 'Прислать'}</span>
                </button>
              </div>
              <div className="flex-1 min-w-0 flex justify-end">
                {list.length === 0 && <Mark Icon={Camera} shape="flower" size={Math.min(h, rw)} />}
                {list.map((photo, i) => {
                  const f = focusOf(photo.id);
                  const s = i === 0 ? big : small;
                  return (
                    <span key={photo.id} className={`relative shrink-0 ${i === 0 ? '' : i % 2 ? 'self-end' : 'self-start'}`} style={{ width: s, height: s, marginLeft: i ? -14 : 0, zIndex: 6 - i }}>
                      <span
                        className={`block w-full h-full ${onPan ? panCls : interactive ? 'cursor-pointer' : ''}`}
                        onPointerDown={onPan ? (e) => onPan(e, photo.id) : undefined}
                        onClick={() => interactive && !onPan && onOpenAll()}
                      >
                        <Shape shape={shapes[i]} hover="cookie9" className="fyr-shape-in w-full h-full" style={vars({ background: 'var(--t-chip)', '--i': i })}>
                          <img src={i === 0 ? photo.mediumUrl || photo.thumbUrl : photo.thumbUrl} alt="" loading="lazy" draggable={false} className={cover} style={{ objectPosition: `${f.x}% ${f.y}%` }} />
                        </Shape>
                      </span>
                      {onPan && <PanBadge active={panningKey === photo.id} focus={f} idle={`#${i + 1}`} className="left-1/2 -translate-x-1/2 bottom-2" />}
                    </span>
                  );
                })}
              </div>
            </div>
          </>
        );
      }}
    </TileBox>
  );
}

/* ---------- Техника: малые виды ---------- */

function GearMark({ item, i, size }: { item: BentoListItem; i: number; size: number }) {
  const shape = (['cookie9', 'sunny', 'cookie12'] as const)[i % 3];
  const m = isLensItem(item) && !isCameraItem(item) ? item.label.match(/(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?/) : null;
  if (!m) {
    return isCameraItem(item) ? (
      <Mark Icon={Camera} shape="cookie12" hover="sunny" size={size} bg="var(--t-mark)" fg="var(--t-on-mark)" delay={i} />
    ) : (
      <Mark Icon={Layers} shape="clover" hover="sunny" size={size} delay={i} />
    );
  }
  const text = m[2] ? `${m[1]}–${m[2]}` : m[1];
  return (
    <Shape shape={shape} hover="verySunny" className="fyr-shape-in shrink-0 relative" style={vars({ width: `${size}px`, height: `${size}px`, background: 'var(--t-soft)', color: 'var(--t-on-soft)', '--i': i })}>
      {size >= 72 && <span className="absolute inset-[14%] rounded-full border-2" style={{ borderColor: 'var(--t-chip)' }} />}
      <span className="bt-brand absolute inset-0 flex items-center justify-center" style={{ fontSize: size * (m[2] ? (size < 72 ? 0.24 : 0.15) : 0.28), lineHeight: 1.05, textAlign: 'center' }}>
        {m[2] && size < 72 ? <>{m[1]}<br />{m[2]}</> : <span className="whitespace-nowrap">{text}</span>}
      </span>
    </Shape>
  );
}

export function GearTile({ tile, isMobile, isOwner }: { tile: BentoTile; isMobile: boolean; isOwner: boolean }) {
  const items = tile.items || [];
  const title = tile.title || 'Чем снимаю';
  const grid = (tile.gearLayout ?? 'grid') === 'grid' && (isMobile || tile.w >= 4);
  return (
    <TileBox tile={tile} height={isMobile ? (items.length ? 92 + items.length * 84 : 200) : undefined}>
      {(box) => {
        if (items.length === 0) {
          return <EmptyTile box={box} Icon={Camera} title={title} text="Список скоро появится" hint="Добавь камеру и объективы в настройках" isOwner={isOwner} />;
        }
        const p = pad(box);
        const w = box.w - p * 2;
        const h = box.h - p * 2 - 44;
        let cols = grid ? (w >= 760 ? 3 : w >= 560 ? 2 : 1) : 1;
        if (cols > items.length) cols = items.length;
        const rows = Math.ceil(items.length / cols);
        // Не влезло: строки ниже, край следующей виден и тает
        const line = cols === 1 && w >= 420;
        const over = !isMobile && (h - 8 * (rows - 1)) / rows < (line ? 42 : 58);
        const rh = over ? 56 : (h - 8 * (rows - 1)) / rows;
        // Невысокая строка: пояснение встаёт справа от названия
        const flat = line && rh < 58;
        const cw = (w - 8 * (cols - 1)) / cols;
        const stack = grid && rh >= 150;
        const s = Math.round(stack ? Math.min(rh - 96, cw * 0.5, 170) : Math.min(rh - (flat ? 8 : 14), grid ? 84 : 72, cw * 0.32));
        return (
          <div className="h-full" style={{ padding: p }}>
            <Head
              title={title}
              w={w}
              right={<span className="bt-brand h-8 min-w-10 px-3 rounded-full text-[14px] flex items-center justify-center" style={{ background: 'var(--t-soft)', color: 'var(--t-on-soft)' }}>{items.length}</span>}
            />
            <div className="h-2" />
            <div className={`grid gap-2 rounded-[20px] ${over ? 'overflow-y-auto bt-fade pb-6 pr-1' : ''}`} style={{ height: h + (over ? p : 0), gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: rh }}>
              {items.map((it, i) => {
                const last = i === items.length - 1 && items.length % cols === 1 && cols > 1;
                const iw = last ? w : cw;
                const name = isLensItem(it) ? lensLabel(it.label) : it.label;
                const meta = [it.value, it.sub].filter(Boolean).join(', ');
                const tw = stack && !last ? iw - 32 : iw - s - 38;
                return (
                  <div key={it.id} className={`bt-row group fyr-step rounded-[20px] flex min-w-0 overflow-hidden ${stack && !last ? 'flex-col justify-between p-4' : 'items-center gap-3 pl-2 pr-4'}`} style={vars({ gridColumn: last ? '1 / -1' : 'auto', '--i': i })}>
                    <GearMark item={it} i={i} size={s} />
                    <div className={`min-w-0 ${flat ? 'flex-1 flex items-center justify-between gap-4' : ''}`} title={[it.label, meta].filter(Boolean).join(', ')}>
                      <Brand text={name} w={flat ? tw * 0.6 : tw} h={rh >= 88 ? 46 : 24} className={flat ? 'shrink-0' : ''} max={stack ? 21 : 19} min={14} />
                      {meta && <div className="text-sm leading-5 bt-clamp" style={{ color: 'var(--t-sub)', WebkitLineClamp: rh >= 112 && !stack ? 2 : 1 }}>{meta}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }}
    </TileBox>
  );
}
