import { useEffect, useRef, useState, type CSSProperties, type SyntheticEvent } from 'react';
import type { Album, Photo } from '../../../shared/types';
import { Icon } from '../m3/Icon';
import { rememberHue } from './coverHue';
import { AlbumIcon, COVER_TRANSITION, CountBadge, filled, mediumUrl, pill, shapeStyle, spread } from './shared';

export interface AlbumEntry {
  album: Album;
  title: string;
  date: number;
  photos: Photo[];
}

export type TileKind = 'featured' | 'circle' | 'card' | 'photo';

const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const dayMonthYear = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

function caption({ album, date }: AlbumEntry) {
  const sameYear = new Date(date).getFullYear() === new Date().getFullYear();
  const day = date ? (sameYear ? dayMonth.format(date) : dayMonthYear.format(date).replace(/\s*г\.$/, '')) : '';
  return `${day ? `${day}, ` : ''}${album.photoCount} фото`;
}

interface TileActions {
  isOwner: boolean;
  onShare: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function ActionsMenu({ actions, open, setOpen }: { actions: TileActions; open: boolean; setOpen: (v: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, setOpen]);

  const round = 'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shadow-md';
  const surface: CSSProperties = { background: 'var(--md-surface)', color: 'var(--text)' };
  const item = 'w-full flex items-center gap-3 h-12 px-3 rounded-xl text-base text-left cursor-pointer hover:bg-[var(--surface-hover)]';
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={ref} data-open={open} className="fyr-album-actions absolute z-20 left-3 top-3">
      {actions.isOwner ? (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label="Действия с альбомом"
          aria-haspopup="menu"
          aria-expanded={open}
          className={round}
          style={surface}
        >
          <Icon name="more" />
        </button>
      ) : (
        <button type="button" onClick={actions.onShare} title="Поделиться альбомом" aria-label="Поделиться альбомом" className={round} style={surface}>
          <Icon name="share" size={20} />
        </button>
      )}
      {open && (
        <div role="menu" className="fyr-pop absolute left-0 top-full mt-2 w-56 rounded-2xl p-2 shadow-2xl" style={{ background: 'var(--surface)', transformOrigin: 'top left' }}>
          <button type="button" role="menuitem" onClick={run(actions.onShare)} className={item}>
            <Icon name="share" />
            Поделиться
          </button>
          <button type="button" role="menuitem" onClick={run(actions.onEdit)} className={item}>
            <AlbumIcon name="edit" />
            Редактировать
          </button>
          <button type="button" role="menuitem" onClick={run(actions.onDelete)} className={item} style={{ color: 'var(--danger)' }}>
            <Icon name="trash" />
            Удалить
          </button>
        </div>
      )}
    </div>
  );
}

function Label({ entry, center = false }: { entry: AlbumEntry; center?: boolean }) {
  return (
    <span
      className={`absolute bottom-5 max-w-[calc(100%-2.5rem)] rounded-[20px] px-5 py-2.5 ${
        center ? 'left-1/2 -translate-x-1/2 lg:bottom-9 w-max text-center' : 'left-5 text-left'
      }`}
      style={{ background: 'var(--md-surface)' }}
    >
      <span className="block font-brand text-[17px] truncate">{entry.title}</span>
      <span className="block text-sm font-medium" style={{ color: 'var(--text-2)' }}>
        {caption(entry)}
      </span>
    </span>
  );
}

export function AlbumTile({
  entry,
  kind,
  span,
  index,
  morphing,
  instant,
  actions,
  onOpen,
}: {
  entry: AlbumEntry;
  kind: TileKind;
  /** Ширина на большом экране, из 12 колонок */
  span: number;
  index: number;
  morphing: boolean;
  /** Обложки уже загружены, показать без задержки */
  instant: boolean;
  actions: TileActions;
  onOpen: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { album, title } = entry;
  const cover = album.coverUrl ? mediumUrl(album.coverUrl) : null;
  const learnHue = (e: SyntheticEvent<HTMLImageElement>) => rememberHue(album.coverUrl, e.currentTarget);
  const named: CSSProperties = { viewTransitionName: morphing ? COVER_TRANSITION : undefined };
  const image = (className: string) =>
    cover ? (
      <img src={cover} alt="" decoding={instant ? 'sync' : 'async'} onLoad={learnHue} className={`object-cover ${className}`} />
    ) : (
      <span className={`flex items-center justify-center ${className}`} style={{ background: 'var(--surface-hover)', color: 'var(--muted)' }}>
        <Icon name="folder" size={56} />
      </span>
    );
  const lock = album.isPrivate && (
    <span title="Скрытый альбом" className="absolute z-10 right-4 top-4 w-10 h-10 rounded-full flex items-center justify-center" style={{ background: 'var(--md-surface)' }}>
      <Icon name="lock" size={20} />
    </span>
  );

  let body;
  if (kind === 'featured') {
    const side = spread(entry.photos, 4, album.coverPhotoId);
    const slots = [-1, 1, -2, 2];
    body = (
      <button type="button" onClick={onOpen} className="group w-full h-full flex flex-col rounded-[28px] p-6 md:p-7 overflow-hidden text-left cursor-pointer" style={{ background: 'var(--surface-2)' }}>
        <span className="fyr-album-fan relative w-full h-60 sm:h-[320px] flex items-center justify-center mt-3 md:mt-1">
          {side
            .map((p, i) => ({ p, slot: slots[i] }))
            .reverse()
            .map(({ p, slot }) => (
              <img
                key={p.id}
                data-fan={slot}
                src={p.mediumUrl}
                alt=""
                loading="lazy"
                className={`absolute aspect-[6/7] rounded-[20px] object-cover ${Math.abs(slot) === 2 ? 'hidden sm:block h-[78%]' : 'h-[86%]'}`}
              />
            ))}
          {cover ? (
            <img
              data-fan="0"
              src={cover}
              alt=""
              decoding={instant ? 'sync' : 'async'}
              onLoad={learnHue}
              className="relative h-full aspect-square rounded-[28px] object-cover"
              // Кольцо вокруг снимка в переход не берём, иначе за ним тянется призрачная рамка
              style={{ ...named, boxShadow: morphing ? 'none' : undefined }}
            />
          ) : (
            image('h-full aspect-square rounded-[28px]')
          )}
        </span>
        <span className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-auto pt-8">
          <span className="min-w-0">
            <span className="block font-brand text-[26px] md:text-[29px] break-words line-clamp-2">{title}</span>
            <span className="block text-base font-medium mt-1" style={{ color: 'var(--text-2)' }}>
              {caption(entry)}
            </span>
          </span>
          <span className={`${pill} self-start sm:self-auto shrink-0`} style={filled}>
            Смотреть
          </span>
        </span>
      </button>
    );
  } else if (kind === 'circle') {
    body = (
      <button type="button" onClick={onOpen} className="group relative block w-full h-full cursor-pointer">
        <span className="fyr-morph absolute inset-0 rounded-[250px] overflow-hidden" style={named}>
          {image('w-full h-full')}
        </span>
        <Label entry={entry} center />
        {!album.isPrivate && <CountBadge count={album.photoCount} size={104} className="absolute right-2 top-3 xl:right-5 xl:top-6" />}
      </button>
    );
  } else if (kind === 'card') {
    body = (
      <button type="button" onClick={onOpen} className="group w-full h-full flex flex-col rounded-xl overflow-hidden text-left cursor-pointer" style={{ background: 'var(--surface-hover)' }}>
        <span className="block w-full flex-1 min-h-0 overflow-hidden" style={named}>
          {image('w-full h-full transition-transform duration-500 group-hover:scale-105')}
        </span>
        <span className="w-full p-4 flex flex-col">
          <span className="text-base truncate">{title}</span>
          <span className="text-sm" style={{ color: 'var(--text-2)' }}>
            {caption(entry)}
          </span>
          <span className={`${pill} !h-10 !px-4 !text-sm self-end mt-6`} style={filled}>
            Открыть
          </span>
        </span>
      </button>
    );
  } else {
    body = (
      <button type="button" onClick={onOpen} className="group relative block w-full h-full rounded-[28px] overflow-hidden cursor-pointer">
        <span className="absolute inset-0 overflow-hidden rounded-[28px]" style={named}>
          {image('w-full h-full transition-transform duration-500 group-hover:scale-105')}
        </span>
        <Label entry={entry} />
      </button>
    );
  }

  const height =
    kind === 'featured' ? 'sm:col-span-2 xl:h-[500px]' : kind === 'circle' ? 'h-[340px] sm:h-[420px]' : kind === 'card' ? 'h-[420px]' : 'h-[300px] sm:h-[420px]';

  return (
    <article
      className={`fyr-album-tile relative min-w-0 ${morphing ? '' : 'fyr-rise'} ${height} ${index < 2 ? 'xl:h-[500px]' : 'xl:h-[460px]'} xl:[grid-column:span_var(--span)]`}
      style={{ '--span': span, animationDelay: `${Math.min(index, 8) * 60}ms`, zIndex: menuOpen ? 25 : undefined } as CSSProperties}
    >
      {body}
      {lock}
      <ActionsMenu actions={actions} open={menuOpen} setOpen={setMenuOpen} />
    </article>
  );
}

export function CreateTile({ span, index, photoUrl, onCreate }: { span: number; index: number; photoUrl: string | null; onCreate: () => void }) {
  return (
    <button
      type="button"
      onClick={onCreate}
      className={`group fyr-rise relative hidden md:flex flex-col items-start justify-end gap-4 min-w-0 h-[420px] ${index < 2 ? 'xl:h-[500px]' : 'xl:h-[460px]'} rounded-[28px] p-6 overflow-hidden text-left cursor-pointer xl:[grid-column:span_var(--span)]`}
      style={
        {
          '--span': span,
          animationDelay: `${Math.min(index, 8) * 60}ms`,
          background: 'var(--md-primary-container)',
          color: 'var(--md-on-primary-container)',
        } as CSSProperties
      }
    >
      {photoUrl && (
        <img src={photoUrl} alt="" loading="lazy" className="fyr-shape absolute -right-3 -top-3 w-[200px] h-[200px] object-cover" style={shapeStyle('cookie9', 'cookie4')} />
      )}
      <span className="relative">
        <span className="block font-brand text-[23px]">Новый альбом</span>
        <span className="block text-base font-medium mt-1">Соберите серию фото в одну прогулку</span>
      </span>
      <span className={`${pill} relative`} style={filled}>
        <Icon name="add" />
        Создать
      </span>
    </button>
  );
}
