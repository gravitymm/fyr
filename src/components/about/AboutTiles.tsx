// Крупные плитки страницы «Обо мне» по макету: герой, числа, контакты,
// «Фото со мной» и «Чем снимаю». Данные берутся из тех же BentoTile.
import { useEffect, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import type { BentoListItem, BentoPhotoFocus, BentoTile } from '../../../shared/types';
import type { BentoDataset } from '../bento/bentoGrid12';
import { ArrowRight, ArrowUpRight, Calendar, Camera, Copy, FolderOpen, Image as ImageGlyph, MapPin, Images, Upload, User, type GlyphComponent } from './glyphs';
import { mainCity } from '../cities';
import { lensLabel } from '../search/gearNames';
import { CountUp, Reveal, SplitButton } from './motion';
import { resolveLink, type LinkActionContext } from './links';
import { Shape, type ShapeName } from './shapes';
import { filled, heroShade, heroTone, panel, panelInner, pill, pillLarge, plural, sub, tonal } from './ui';
import './about.css';
import { portraitUrl } from '../portrait';

export interface StartPan {
  (e: PointerEvent<HTMLElement>, key: string): void;
}

export const isCameraItem = (it: BentoListItem) => /камер|camera|body|туш/i.test(it.value || '');
export const isLensItem = (it: BentoListItem) => /объект|lens|фикс|зум/i.test(it.value || '');

/* ---------- Герой ---------- */

interface HeroProps extends LinkActionContext {
  tile: BentoTile;
  data: BentoDataset;
  isMobile: boolean;
  focus: BentoPhotoFocus;
  onPan?: StartPan;
}

export function ProfileHero({ tile, data, isMobile, focus, onPan, ...ctx }: HeroProps) {
  const avatar = tile.avatarDataUrl || data.about.avatarUrl;
  const name = tile.displayName || data.about.displayName || 'Фыр Фыр';
  const bio = tile.bio ?? data.about.bio ?? '';
  const links = tile.showContacts === false ? [] : tile.links || [];
  const main = links.find((l) => /t\.me|telegram/i.test(`${l.url} ${l.label}`)) || links[0];
  const others = links.filter((l) => l !== main).slice(0, 4);
  const onPhoto = tile.tone === 'photo';
  const tone = onPhoto ? { color: '#fff' } : heroTone;
  const row = !isMobile && tile.h === 1;
  const low = !isMobile && tile.h === 2;

  const facts: Array<{ key: string; Icon: GlyphComponent; label: string; path?: string }> = (tile.tagline || '')
    .split(/[,·|•]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((label) => ({ key: `t-${label}`, Icon: User, label }));
  const camera = (data.about.gear || []).find((g) => /камер|camera/i.test(g.category));
  if (camera?.name) facts.push({ key: 'camera', Icon: ImageGlyph, label: camera.name });
  const city = data.topPlaces[0] ? null : mainCity(data.photos);
  const place = data.topPlaces[0] || (city && `Снимаю ${city.where}`);
  if (place) facts.push({ key: 'place', Icon: MapPin, label: place, path: '/map' });
  // На широком герое рядом нет плитки с числами, поэтому счётчики живут здесь
  if (tile.showStats !== false && !isMobile && tile.w >= 9) {
    const { photosCount: p, albumsCount: a } = data;
    if (p) facts.push({ key: 'photos', Icon: ImageGlyph, label: `${p} фото`, path: '/photos' });
    if (a) facts.push({ key: 'albums', Icon: FolderOpen, label: `${a} ${plural(a, 'альбом', 'альбома', 'альбомов')}`, path: '/albums' });
  }

  const face = (cls: string) => (
    <span className={`fyr-shape-in block ${cls}`}>
     <Shape shape="cookie12" className="fyr-roll w-full h-full" style={{ background: heroShade }}>
      {avatar ? (
        <img
          src={avatar}
          alt={name}
          draggable={false}
          onPointerDown={onPan ? (e) => onPan(e, 'main') : undefined}
          className={`w-full h-full object-cover block ${onPan ? 'cursor-grab active:cursor-grabbing select-none touch-none' : ''}`}
          style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
        />
      ) : (
        <span className="w-full h-full flex items-center justify-center font-brand text-[46px]">{name.slice(0, 1).toUpperCase()}</span>
      )}
     </Shape>
    </span>
  );

  const chips = facts.map(({ key, Icon, label, path }, i) => (
    <button
      key={key}
      type="button"
      disabled={!ctx.interactive || !path}
      onClick={() => path && ctx.onNavigatePath(path)}
      className={`fyr-step inline-flex items-center gap-2 h-8 pl-2 pr-4 rounded-lg border text-sm font-medium max-w-full ${
        ctx.interactive && path ? 'cursor-pointer hover:bg-[color-mix(in_srgb,currentColor_10%,transparent)]' : 'cursor-default'
      }`}
      style={{ borderColor: 'color-mix(in srgb, currentColor 60%, transparent)', '--i': i + 2 } as CSSProperties}
    >
      <Icon className="w-[18px] h-[18px]" />
      <span className="truncate">{label}</span>
    </button>
  ));

  const actions = main && (
    <>
      {(() => {
        const l = resolveLink(main, ctx);
        const telegram = l.visual.shape === 'cookie9';
        return (
          <a {...l.anchorProps} aria-label={telegram ? 'Написать в Telegram' : l.label} className={low || row ? `${pill} min-h-11 min-w-11` : pillLarge} style={filled}>
            <l.visual.Icon className="w-5 h-5" />
            <span className={row ? 'hidden @xl:inline' : ''}>{telegram ? 'Написать в Telegram' : l.label}</span>
          </a>
        );
      })()}
      {others.map((link) => {
        const l = resolveLink(link, ctx);
        const title = l.value ? `${l.label}: ${l.value}` : l.label;
        return (
          <a
            key={link.id}
            {...l.anchorProps}
            title={title}
            aria-label={title}
            className={`${low || row ? 'w-11 h-11' : 'w-14 h-14'} rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer`}
            style={tonal}
          >
            <l.visual.Icon className="w-5 h-5" />
          </a>
        );
      })}
    </>
  );

  if (row) {
    return (
      <div className="group @container relative z-10 w-full h-full flex items-center gap-4 px-5" style={tone}>
        {face('w-[72px] h-[72px] shrink-0')}
        <div className="min-w-0 flex-1">
          <h1 className="font-brand text-[23px] truncate">{name}</h1>
          {bio && <p className="text-sm truncate opacity-85">{bio}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">{actions}</div>
      </div>
    );
  }

  if (isMobile) {
    return (
      <div className="group relative z-10 w-full overflow-hidden px-6 pb-6" style={tone}>
        <Shape shape="verySunny" className="fyr-shape-spin absolute left-1/2 top-[-70px] w-[500px] h-[500px] -ml-[250px]" style={{ background: heroShade }} />
        {face('relative w-[340px] max-w-full aspect-square mx-auto -mt-3')}
        <h1 className="fyr-step relative font-brand text-[36px] mt-4 break-words">{name}</h1>
        {bio && <p className="fyr-step relative text-[22px] leading-7 mt-1.5 whitespace-pre-line">{bio}</p>}
        {chips.length > 0 && <div className="relative flex flex-wrap gap-2 mt-4">{chips}</div>}
        {actions && <div className="relative flex flex-wrap gap-2 mt-4 fyr-step" style={{ '--i': 4 } as CSSProperties}>{actions}</div>}
      </div>
    );
  }

  return (
    <div className="group @container relative z-10 w-full h-full overflow-hidden" style={tone}>
      {!low && <Shape shape="sunny" className="fyr-shape-spin absolute -left-[70px] top-[33%] w-[190px] h-[190px]" style={{ background: heroShade }} />}
      <Shape
        shape="verySunny"
        className="fyr-shape-spin absolute right-[-12%] top-[-20%] h-[140%] aspect-square"
        style={{ background: heroShade }}
      />
      <div className="absolute right-[-22%] @xl:right-[-1.5%] top-[-2%] h-[104%] aspect-square">{face('w-full h-full')}</div>
      <div className={`relative h-full flex flex-col items-start ${low ? 'p-5 gap-2 w-[68%]' : 'p-8 gap-3 w-[58%] @xl:w-[52%]'}`}>
        <h1 className={`fyr-step font-brand max-w-full break-words ${low ? 'text-[29px] @4xl:text-[46px]' : 'text-[29px] @2xl:text-[46px]'}`}>{name}</h1>
        {bio && (
          <p className={low ? 'text-base @4xl:text-[22px] @4xl:leading-7 line-clamp-1 @xl:line-clamp-2 shrink-0' : 'text-base @2xl:text-[22px] @2xl:leading-7 max-w-[340px] line-clamp-4 whitespace-pre-line'}>
            {bio}
          </p>
        )}
        {!low && chips.length > 0 && <div className="flex flex-wrap gap-2 my-auto max-w-[340px]">{chips}</div>}
        <div className="flex flex-wrap items-center gap-2 fyr-step mt-auto" style={{ '--i': 4 } as CSSProperties}>
          {actions}
          {low && <span className="hidden @xl:contents">{chips}</span>}
        </div>
      </div>
    </div>
  );
}

/* ---------- Числа ---------- */

export interface StatView {
  id: string;
  label: string;
  value: string;
  path: string | null;
  kind: 'photos' | 'albums' | 'map' | 'events' | 'custom';
}

/**
 * Счётчик людей на сайте не показываем: он читается как «персонажи Фыра».
 * Сохранённый пункт «Люди» отображается числом точек на карте.
 */
export function resolveStats(tile: BentoTile, data: BentoDataset): StatView[] {
  return (tile.statsItems || []).map((it): StatView => {
    const own = (it.label || '').trim();
    const named = (defaults: string[], auto: string) => (!own || defaults.includes(own.toLowerCase()) ? auto : own);
    if (it.autoKey === 'photos') {
      return { id: it.id, kind: 'photos', value: String(data.photosCount), path: '/photos', label: named(['фото'], 'фото в архиве') };
    }
    if (it.autoKey === 'albums') {
      const n = data.albumsCount;
      return { id: it.id, kind: 'albums', value: String(n), path: '/albums', label: named(['альбомы', 'альбомов'], plural(n, 'альбом', 'альбома', 'альбомов')) };
    }
    if (it.autoKey === 'people') {
      return { id: it.id, kind: 'map', value: String(data.mapCount), path: '/map', label: 'с точкой на карте' };
    }
    if (it.autoKey === 'events') {
      const n = data.events.length;
      return { id: it.id, kind: 'events', value: String(n), path: '/about/events', label: named(['ивенты', 'ивентов'], plural(n, 'ивент', 'ивента', 'ивентов')) };
    }
    return { id: it.id, kind: 'custom', value: it.value, path: null, label: own };
  });
}

const FACES: Array<{ shape: ShapeName; cls: string }> = [
  { shape: 'flower', cls: 'left-0 top-[3%] w-[44%]' },
  { shape: 'cookie9', cls: 'right-[4%] top-0 w-[56%]' },
  { shape: 'circle', cls: 'left-[17%] bottom-[2%] w-[41%]' },
  { shape: 'puffy', cls: 'right-0 bottom-0 w-[42%]' },
];

export function StatsBento({ items, data, isMobile, interactive, onNavigatePath }: { items: StatView[]; data: BentoDataset; isMobile: boolean; interactive: boolean; onNavigatePath: (p: string) => void }) {
  const [first, ...rest] = items;
  if (!first) return null;
  const faces = data.subjects
    .filter((s) => s.coverCropUrl && !s.isHidden && s.name.trim() && s.category !== 'other')
    .sort((a, b) => b.photoCount - a.photoCount)
    .slice(0, 4);
  const props = (it: StatView) => ({
    type: 'button' as const,
    disabled: !interactive || !it.path,
    onClick: () => it.path && onNavigatePath(it.path),
  });
  const cursor = (it: StatView) => (interactive && it.path ? 'cursor-pointer' : 'cursor-default');

  return (
    <div className="relative z-10 w-full h-full flex flex-col gap-4">
      <button {...props(first)} className={`group fyr-lift relative w-full flex-[1.24] ${isMobile ? 'min-h-[236px]' : 'min-h-0'} rounded-[28px] overflow-hidden text-left ${cursor(first)}`} style={panel}>
        {faces.length === 4 && first.kind === 'photos' && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 h-[92%] max-w-[62%] aspect-[1.17]">
            {faces.map((s, i) => (
              <Shape key={s.id} shape={FACES[i].shape} hover="cookie12" className={`fyr-shape-in absolute aspect-square ${FACES[i].cls}`} style={{ '--i': i } as CSSProperties}>
                <img src={portraitUrl(s.coverCropUrl)} alt="" loading="lazy" className="w-full h-full object-cover block" />
              </Shape>
            ))}
          </span>
        )}
        {faces.length < 4 && first.kind === 'photos' && (
          <Shape shape="cookie12" hover="sunny" className="fyr-shape-in absolute right-6 top-6 h-[58%] aspect-square" style={tonal}>
            <span className="w-full h-full flex items-center justify-center">
              <ImageGlyph className="w-1/3 h-1/3" />
            </span>
          </Shape>
        )}
        <span className="absolute left-6 md:left-7 bottom-6">
          <span className="block font-brand text-[29px] lg:text-[46px]"><CountUp value={first.value} /></span>
          <span className="block text-base font-medium" style={sub}>
            {first.label}
          </span>
        </span>
      </button>
      {rest.length > 0 && (
        <div className={`flex gap-4 flex-1 ${isMobile ? 'min-h-[190px]' : 'min-h-0'}`}>
          {rest.slice(0, 3).map((it, i) =>
            i === 0 ? (
              <button key={it.id} {...props(it)} className={`group relative ${isMobile ? 'min-h-[190px]' : ''} flex-1 min-w-0 fyr-lift flex items-center justify-center [container-type:size] ${cursor(it)}`}>
                <Shape shape="verySunny" hover="cookie12" className="fyr-shape-in absolute inset-0 m-auto w-[min(200px,100cqw,100cqh)] h-[min(200px,100cqw,100cqh)]" style={tonal} />
                <span className="relative text-center px-6" style={{ color: 'var(--md-on-secondary-container)' }}>
                  <span className="block font-brand text-[29px] lg:text-[36px]"><CountUp value={it.value} /></span>
                  <span className="block text-sm font-medium">{it.label}</span>
                </span>
              </button>
            ) : (
              <button key={it.id} {...props(it)} className={`group fyr-lift relative flex-[1.24] min-w-0 rounded-[28px] overflow-hidden text-left p-5 flex flex-col justify-end ${cursor(it)}`} style={panel}>
                <Shape
                  shape="clover"
                  hover="sunny"
                  className="fyr-shape-in absolute right-3 top-3 w-20 h-20 xl:w-24 xl:h-24"
                  style={{ background: 'var(--md-tertiary)', color: 'var(--md-surface)', '--i': 3 } as CSSProperties}
                >
                  <span className="w-full h-full flex items-center justify-center">
                    {it.kind === 'events' ? <Calendar /> : it.kind === 'map' ? <MapPin /> : <ArrowUpRight />}
                  </span>
                </Shape>
                <span className="block font-brand text-[23px] lg:text-[29px]"><CountUp value={it.value} /></span>
                <span className="block text-sm lg:text-base font-medium" style={sub}>
                  {it.label}
                </span>
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Контакты ---------- */

export function ContactsPanel({ tile, isMobile, ...ctx }: LinkActionContext & { tile: BentoTile; isMobile: boolean }) {
  const links = tile.links || [];
  const cards = !isMobile && tile.w >= 4 && tile.h >= 3 && links.length <= 4;
  return (
    <div className="relative z-10 w-full h-full flex flex-col min-h-0">
      {tile.title && <h2 className="font-brand text-[23px] md:text-[26px] px-2 mb-3 shrink-0">{tile.title}</h2>}
      {links.length === 0 && (
        <p className="text-sm px-2" style={sub}>
          Добавь ссылки в настройках
        </p>
      )}
      {cards ? (
        <div className={`grid gap-3 flex-1 min-h-0 auto-rows-fr ${links.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {links.map((link, i) => {
            const l = resolveLink(link, ctx);
            return (
              <a
                key={link.id}
                {...l.anchorProps}
                className="group fyr-lift fyr-step relative rounded-[20px] p-4 flex flex-col justify-between min-w-0 min-h-0 overflow-hidden cursor-pointer"
                style={{ ...panelInner, '--i': i } as CSSProperties}
              >
                <Shape shape={l.visual.shape} hover="cookie12" className="fyr-shape-in w-14 h-14 lg:w-16 lg:h-16 shrink-0" style={{ ...tonal, '--i': i } as CSSProperties}>
                  <span className="w-full h-full flex items-center justify-center">
                    <l.visual.Icon />
                  </span>
                </Shape>
                {l.isCopy && <Copy className="absolute right-4 top-4 w-5 h-5 opacity-60" />}
                <span className="min-w-0">
                  <span className="block text-[22px] leading-7 truncate">{l.label}</span>
                  {l.value && (
                    <span className="block text-base font-medium truncate" style={sub}>
                      {l.value}
                    </span>
                  )}
                </span>
              </a>
            );
          })}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          {links.map((link) => {
            const l = resolveLink(link, ctx);
            return (
              <a key={link.id} {...l.anchorProps} className={`fyr-lift flex items-center gap-3 px-2 rounded-2xl cursor-pointer hover:bg-[var(--surface-hover)] ${isMobile ? 'min-h-16 py-2.5' : 'min-h-12 py-1.5'}`}>
                <l.visual.Icon className="w-5 h-5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-base truncate">{l.label}</span>
                  {l.value && (
                    <span className="block text-sm truncate" style={sub}>
                      {l.value}
                    </span>
                  )}
                </span>
                {l.isCopy ? <Copy className="w-5 h-5 opacity-70" /> : <ArrowRight className="w-6 h-6 opacity-70" />}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Фото со мной ---------- */

interface WithMeProps {
  tile: BentoTile;
  data: BentoDataset;
  interactive: boolean;
  focusOf: (key: string) => BentoPhotoFocus;
  onPan?: StartPan;
  onOpenAll: () => void;
  onOpenEvents: () => void;
  onSubmit: () => void;
}

export function WithMePanel({ tile, data, interactive, focusOf, onPan, onOpenAll, onOpenEvents, onSubmit }: WithMeProps) {
  const photos = data.photosWithMe.slice(0, 5);
  const n = data.photosWithMe.length;
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(1);
  const [paused, setPaused] = useState(false);
  const count = photos.length;
  const current = interactive ? index % Math.max(1, count) : 0;

  // Кадры сменяют друг друга; в редакторе стоит первый, его и двигают
  useEffect(() => {
    if (!interactive || paused || count < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => {
      const to = (index + 1) % count;
      setIndex(to);
      setLoaded((m) => Math.max(m, to + 1));
    }, 5000);
    return () => window.clearTimeout(t);
  }, [index, interactive, paused, count]);

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={panel}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {count === 0 && (
        <Shape shape="verySunny" hover="cookie12" className="fyr-shape-in absolute right-6 top-6 h-[46%] aspect-square" style={tonal}>
          <span className="w-full h-full flex items-center justify-center">
            <Camera className="w-1/3 h-1/3" />
          </span>
        </Shape>
      )}
      {photos.map((photo, i) => {
        // Следующий кадр грузится заранее, остальные ждут своей очереди
        if (i > loaded) return null;
        const focus = focusOf(photo.id);
        return (
          <img
            key={photo.id}
            src={photo.mediumUrl || photo.thumbUrl}
            alt="Фото со мной"
            draggable={false}
            onClick={() => interactive && onOpenAll()}
            onPointerDown={onPan ? (e) => onPan(e, photo.id) : undefined}
            style={{
              objectPosition: `${focus.x}% ${focus.y}%`,
              opacity: i === current ? 1 : 0,
              transform: i === current ? 'none' : 'scale(1.08)',
              transition: 'opacity 700ms var(--ease-emphasized), transform 1200ms var(--ease-emphasized)',
              pointerEvents: i === current ? 'auto' : 'none',
            }}
            className={`absolute inset-0 w-full h-full object-cover ${
              onPan ? 'cursor-grab active:cursor-grabbing select-none touch-none' : 'cursor-pointer'
            }`}
          />
        );
      })}
      <div className="pointer-events-none absolute left-5 right-5 bottom-6 flex flex-col items-start gap-3">
        <div className="fyr-step rounded-2xl px-[18px] py-2.5" style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}>
          <div className="text-base font-medium">{tile.title || 'Фото со мной'}</div>
          <div className="text-sm font-medium" style={sub}>
            {n > 0 ? `Уже ${n} ${plural(n, 'такой кадр', 'таких кадра', 'таких кадров')}` : 'Пока нет кадров, можно прислать первый'}
          </div>
        </div>
        <div className={`fyr-step flex flex-wrap gap-2 ${interactive ? 'pointer-events-auto' : ''}`} style={{ '--i': 2 } as CSSProperties}>
          <SplitButton
            label={tile.buttonLabel || 'Прислать фото'}
            Icon={Upload}
            disabled={!interactive}
            onClick={onSubmit}
            menu={[
              { label: 'Выбрать ивент', Icon: Calendar, onSelect: onOpenEvents },
              { label: 'Все фото со мной', Icon: Images, onSelect: onOpenAll },
            ]}
          />
          {n > 0 && (
            <button type="button" onClick={() => interactive && onOpenAll()} className={`${pill} min-h-11`} style={tonal}>
              Смотреть все
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Чем снимаю ---------- */

function CameraArt() {
  return (
    <span className="fyr-shape-in relative block w-[min(300px,100cqw,166cqh)] aspect-[300/180]">
      <span className="absolute left-[33%] top-0 w-[35%] h-[34%] rounded-[20px]" style={tonal} />
      <span className="absolute inset-x-0 bottom-0 top-[16%] rounded-[36px]" style={tonal} />
      <Shape shape="sunny" hover="flower" className="fyr-turn absolute left-[82%] top-[23%] w-[12%] aspect-square" style={{ background: 'var(--md-primary)' }} />
      <Shape shape="cookie12" hover="cookie9" className="absolute left-1/4 top-[16%] w-1/2 aspect-square" style={{ background: 'var(--md-surface-container-highest)' }}>
        <span className="absolute inset-[13%] rounded-full" style={{ background: 'var(--md-primary-container)' }} />
        <span className="absolute inset-[30%] rounded-full transition-transform duration-500 [transition-timing-function:var(--ease-spring)] group-hover:scale-[0.6] group-active:scale-[0.6]" style={{ background: 'var(--md-primary)' }} />
      </Shape>
    </span>
  );
}

const LENS_SIZES = [150, 172, 200];
const LENS_SHAPES: ShapeName[] = ['cookie9', 'sunny', 'cookie12'];

/** Все объективы в одном приглушённом кольце, отличается только контур. */
function LensArt({ label, index }: { label: string; index: number }) {
  const m = label.match(/(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?/);
  const text = m ? (m[2] ? `${m[1]}–${m[2]}` : m[1]) : '';
  return (
    <Shape shape={LENS_SHAPES[index % LENS_SHAPES.length]} hover="verySunny" className="fyr-shape-in relative w-[min(var(--lens),100cqw,100cqh)] aspect-square" style={{ ...tonal, '--lens': `${LENS_SIZES[index % 3]}px`, '--i': index + 1 } as CSSProperties}>
      <span className="absolute inset-[13%] rounded-full" style={{ background: 'var(--md-surface-container-highest)' }} />
      <span className="absolute inset-[16%] rounded-full border-2" style={{ borderColor: 'var(--md-secondary-container)' }} />
      <span
        className={`absolute inset-0 flex items-center justify-center font-brand ${m?.[2] ? 'text-[14px] lg:text-[17px]' : 'text-[23px] lg:text-[29px]'}`}
        style={{ color: 'var(--md-on-surface)' }}
      >
        {text || <Camera />}
      </span>
    </Shape>
  );
}

export function GearBento({ title, items, isMobile }: { title: string; items: BentoListItem[]; isMobile: boolean }) {
  const lenses = items.filter((it) => isLensItem(it) && !isCameraItem(it));
  const art = (it: BentoListItem): ReactNode => {
    if (isCameraItem(it)) return <CameraArt />;
    if (isLensItem(it)) return <LensArt label={it.label} index={lenses.indexOf(it)} />;
    return (
      <Shape shape="clover" hover="sunny" className="w-24 h-24" style={tonal}>
        <span className="w-full h-full flex items-center justify-center">
          <Camera className="w-8 h-8" />
        </span>
      </Shape>
    );
  };
  // Камеры и зумы занимают больше места, как в макете
  const isBig = (it: BentoListItem) => isCameraItem(it) || /\d\s*[-–—]\s*\d/.test(it.label);
  const smallCount = items.filter((it) => !isBig(it)).length;
  let smallSeen = 0;

  return (
    <div className={`relative z-10 w-full h-full flex flex-col min-h-0 ${isMobile ? '' : 'pt-4'}`}>
      <h2 className="font-brand text-[23px] md:text-[26px] mb-4 pl-1 shrink-0">{title}</h2>
      <div
        className={isMobile ? 'grid grid-flow-dense grid-cols-2 gap-4' : 'grid gap-4 flex-1 min-h-0 auto-rows-fr'}
        style={isMobile ? undefined : { gridTemplateColumns: items.length <= 5 ? items.map((it) => (isBig(it) ? 'minmax(0,1.8fr)' : 'minmax(0,1fr)')).join(' ') : 'repeat(4, minmax(0,1fr))' }}
      >
        {items.map((it, i) => {
          const big = isBig(it);
          if (!big) smallSeen += 1;
          const lonely = !big && smallCount % 2 === 1 && smallSeen === smallCount;
          return (
            <Reveal
              key={it.id}
              delay={i * 90}
              className={`group fyr-lift rounded-[28px] p-4 lg:p-6 flex flex-col min-w-0 min-h-0 overflow-hidden ${isMobile ? `min-h-[280px] ${big || lonely ? 'col-span-2' : ''}` : ''}`}
              style={panel}
            >
              <div className="flex-1 min-h-0 flex items-center justify-center [container-type:size]">{art(it)}</div>
              <div className="font-brand text-[17px] mt-3 break-words" title={it.label}>
                {isLensItem(it) ? lensLabel(it.label) : it.label}
              </div>
              <div className="text-base font-medium" style={sub}>
                {[it.value, it.sub].filter(Boolean).join(', ')}
              </div>
            </Reveal>
          );
        })}
      </div>
    </div>
  );
}
