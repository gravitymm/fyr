import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type { Album, Photo } from '../../shared/types';
import { AlbumPeople } from './albums/AlbumPeople';
import { useCoverHue } from './albums/coverHue';
import {
  AlbumIcon,
  COVER_TRANSITION,
  CountBadge,
  SegmentedSwitch,
  albumDate,
  albumTitle,
  filled,
  mediumUrl,
  pill,
  shapeStyle,
  spread,
  tonal,
  useTransient,
} from './albums/shared';
import { Icon } from './m3/Icon';

export type AlbumPhotoOrder = 'date' | 'random';

interface AlbumHeaderProps {
  album: Album;
  /** Текущий список снимков; чужие (ещё не сменившиеся) отсеиваются здесь */
  photos: Photo[];
  isOwner: boolean;
  hidePrivate: boolean;
  order: AlbumPhotoOrder;
  onOrderChange: (next: AlbumPhotoOrder) => void;
  onBack: () => void;
  onShare: (album: Album) => void;
  onRevokeShare: (album: Album) => void;
  onOpenSubject: (id: string) => void;
  onStartDownload: () => void;
}

const fullDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const formatDate = (date: number) => fullDate.format(date).replace(/\s*г\.$/, '');

/** Кнопка «Скачать ZIP»: слева сразу оригиналы, справа выбор качества. */
function ZipSplitButton({ originalUrl, webUrl, count, onStart }: { originalUrl: string; webUrl: string; count: number; onStart: () => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      // Иначе Escape заодно уведёт со страницы альбома
      e.stopPropagation();
      setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const start = () => {
    setOpen(false);
    onStart();
  };
  const options = [
    { url: originalUrl, title: 'Оригиналы', hint: `Полное качество, ${count} фото`, icon: 'download' as const },
    { url: webUrl, title: 'Для соцсетей', hint: 'Лёгкий WebP, скачается быстрее', icon: 'sparkle' as const },
  ];

  return (
    <div ref={wrapRef} className="relative inline-flex gap-0.5">
      <a href={originalUrl} download onClick={start} className={`${pill} !rounded-r-md !pr-5 whitespace-nowrap`} style={filled}>
        <Icon name="download" />
        Скачать ZIP
      </a>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Выбрать качество архива"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`h-14 w-14 flex items-center justify-center cursor-pointer ${open ? 'rounded-full' : 'rounded-r-full rounded-l-md'}`}
        style={filled}
      >
        <Icon name="down" className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className="fyr-pop absolute z-40 left-0 top-full mt-2 w-72 max-w-[calc(100vw-4rem)] rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--surface)', color: 'var(--text)' }}
        >
          {options.map((o) => (
            <a key={o.title} href={o.url} download role="menuitem" onClick={start} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--surface-hover)]">
              <Icon name={o.icon} />
              <span className="min-w-0">
                <span className="block text-base">{o.title}</span>
                <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                  {o.hint}
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function AlbumHeader({
  album,
  photos,
  isOwner,
  hidePrivate,
  order,
  onOrderChange,
  onBack,
  onShare,
  onRevokeShare,
  onOpenSubject,
  onStartDownload,
}: AlbumHeaderProps) {
  // Имя перехода живёт только во время самого перехода, иначе обложка всплывала бы над просмотром фото
  const [morphing, setMorphing] = useTransient<boolean>(true);
  const own = useMemo(() => photos.filter((p) => p.albumId === album.id), [photos, album.id]);
  const date = useMemo(() => albumDate(album, own), [album, own]);
  const title = albumTitle(album, date);
  const cover = album.coverUrl ? mediumUrl(album.coverUrl) : null;
  // Порядок по id, чтобы снимок не менялся вместе с порядком в ленте
  const accent = useMemo(
    () => spread([...own].sort((a, b) => a.id.localeCompare(b.id)), 1, album.coverPhotoId)[0] ?? null,
    [own, album.coverPhotoId]
  );
  useCoverHue(album.coverUrl);
  const count = own.length || album.photoCount;
  const lock = album.isPrivate && (
    <span title="Скрытый альбом" className="inline-flex align-middle ml-2">
      <Icon name="lock" size={22} />
    </span>
  );

  return (
    <div className="space-y-8 md:space-y-10">
      <div>
        <div className="flex items-center gap-1 mb-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setMorphing(true);
              onBack();
            }}
            aria-label="Назад к альбомам"
            className="w-12 h-12 -ml-2 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          >
            <Icon name="arrowBack" />
          </button>
          <h1 className="lg:hidden font-brand text-[23px] min-w-0 break-words">
            {title}
            {lock}
          </h1>
          <span className="hidden lg:block font-brand text-[23px]">Альбом</span>
        </div>

        <div className="relative z-20 flex flex-col-reverse lg:flex-row gap-3 lg:gap-4 lg:h-[560px] xl:h-[620px]">
          <div
            className="group fyr-rise relative z-10 lg:w-[380px] xl:w-[440px] shrink-0 rounded-[28px] p-6 xl:p-8 flex flex-col justify-end gap-4 lg:gap-5"
            style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
          >
            {accent && (
              <div className="absolute inset-0 rounded-[28px] overflow-hidden pointer-events-none" aria-hidden="true">
                <img
                  src={accent.mediumUrl}
                  alt=""
                  className="fyr-shape absolute -right-8 bottom-3 w-32 h-32 lg:-right-4 lg:bottom-auto lg:-top-4 lg:w-[220px] lg:h-[220px] xl:w-[248px] xl:h-[248px] object-cover"
                  style={shapeStyle('cookie12', 'cookie7')}
                />
              </div>
            )}
            <div className="relative">
              <h1 className="hidden lg:block font-brand text-[29px] xl:text-[36px] break-words">
                {title}
                {lock}
              </h1>
              {date > 0 && (
                <>
                  <p className="lg:hidden font-brand text-[17px]">{formatDate(date)}</p>
                  <p className="hidden lg:block text-[22px] leading-7 mt-1">{formatDate(date)}</p>
                </>
              )}
              {album.description && (
                <p className="text-base mt-1 pr-20 lg:pr-0 whitespace-pre-line line-clamp-4">{album.description}</p>
              )}
            </div>
            <div className="relative z-10 flex flex-wrap items-center gap-2">
              {count > 0 && (
                <ZipSplitButton
                  originalUrl={api.getAlbumZipUrl(album.id, { quality: 'original', hidePrivate })}
                  webUrl={api.getAlbumZipUrl(album.id, { quality: 'web', hidePrivate })}
                  count={count}
                  onStart={onStartDownload}
                />
              )}
              <button type="button" onClick={() => onShare(album)} className={`${pill} fyr-on-card`} style={tonal}>
                <Icon name="share" />
                Поделиться
              </button>
              {isOwner && album.isPrivate && album.shareToken && (
                <button
                  type="button"
                  onClick={() => onRevokeShare(album)}
                  title="Отозвать ссылку на альбом"
                  aria-label="Отозвать ссылку на альбом"
                  className="fyr-on-card w-14 h-14 rounded-full flex items-center justify-center cursor-pointer"
                  style={tonal}
                >
                  <AlbumIcon name="linkOff" />
                </button>
              )}
            </div>
          </div>

          <div className="group relative lg:flex-1 min-w-0 h-[88vw] max-h-[480px] lg:h-full lg:max-h-none">
            <div
              className="w-full h-full rounded-[28px] overflow-hidden flex items-center justify-center"
              style={{ background: 'var(--surface-2)', viewTransitionName: morphing ? COVER_TRANSITION : undefined }}
            >
              {cover ? (
                <img src={cover} alt={title} decoding="sync" className="w-full h-full object-cover" />
              ) : (
                <Icon name="folder" size={64} />
              )}
            </div>
            {count > 0 && (
              <div className="fyr-rise absolute z-20 right-4 -bottom-14 lg:right-auto lg:bottom-11 lg:-left-[72px]">
                <CountBadge count={count} size={124} />
              </div>
            )}
          </div>
        </div>
      </div>

      <AlbumPeople key={album.id} photos={own} coverUrl={cover} hidePrivate={hidePrivate} onOpenSubject={onOpenSubject} />

      {own.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-brand text-[23px] md:text-[26px]">Снимки</h2>
          <SegmentedSwitch
            value={order}
            label="Порядок снимков"
            onChange={onOrderChange}
            items={[
              { id: 'date', label: 'По времени' },
              { id: 'random', label: 'Случайные' },
            ]}
          />
        </div>
      )}
    </div>
  );
}
