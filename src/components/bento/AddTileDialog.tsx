// Окно «Добавить плитку»: у каждого вида свой маленький живой пример.
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import type { BentoTileType } from '../../../shared/types';
import { Camera, FileText, Heart, Image as ImageIcon, MapPin, PawPrint, Plus, Radio, Send, Shuffle, Upload, X, Link2, MessageCircle, type GlyphComponent } from '../about/glyphs';
import { Shape, type ShapeName } from '../about/shapes';
import { eventDayNumber } from '../events/lib';
import { portraitUrl } from '../portrait';
import { BENTO_CATALOG_12, type BentoDataset } from './bentoGrid12';
import './bento.css';

const primary = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
const soft = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };
const deep = { background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' };
const blue = { background: 'var(--md-tertiary)', color: 'var(--md-surface)' };
const veil = { background: 'color-mix(in srgb, currentColor 13%, transparent)' };
const img = 'w-full h-full object-cover block';

function S({ shape, s, x, y, style, children, move }: { shape: ShapeName; s: number; x: string; y: string; style?: CSSProperties; children?: ReactNode; move?: boolean }) {
  return (
    <Shape shape={shape} className={`absolute ${move ? 'bt-art-move' : ''}`} style={{ width: s, height: s, left: `calc(${x} - ${s / 2}px)`, top: `calc(${y} - ${s / 2}px)`, ...style }}>
      <span className="w-full h-full flex items-center justify-center">{children}</span>
    </Shape>
  );
}
const ico = (Icon: GlyphComponent, s = 20) => <Icon className="" style={{ width: s, height: s }} />;

function art(type: BentoTileType, data: BentoDataset): { theme?: string; bg: CSSProperties; node: ReactNode } {
  const photos = data.photos.slice(0, 5).map((p) => p.thumbUrl);
  const faces = data.subjects.filter((s) => s.coverCropUrl && !s.isHidden).slice(0, 5).map((s) => portraitUrl(s.coverCropUrl));
  const covers = data.albums.map((a) => a.coverUrl).filter((u): u is string => Boolean(u)).slice(0, 3);
  const pic = (src?: string | null, icon: GlyphComponent = ImageIcon) => (src ? <img src={src} alt="" loading="lazy" className={img} /> : ico(icon));
  const plain = { background: 'var(--md-surface-container-highest)' };
  const box = (cls: string, src?: string, style: CSSProperties = soft) => (
    <span className={`absolute overflow-hidden flex items-center justify-center ${cls}`} style={style}>{pic(src)}</span>
  );

  switch (type) {
    case 'profile':
      return { bg: deep, node: (
        <>
          <S shape="verySunny" s={150} x="76%" y="52%" style={veil} move />
          <S shape="cookie12" s={92} x="76%" y="52%" style={primary}>{pic(data.about.avatarUrl, PawPrint)}</S>
          <span className="absolute left-4 top-4 bt-brand text-[19px]">Фыр</span>
          <span className="absolute left-4 bottom-4 w-14 h-6 rounded-full" style={primary} />
        </>
      ) };
    case 'showcase':
      return { bg: plain, node: (
        <>
          {box('left-2 top-2 bottom-2 w-[54%] rounded-2xl', photos[0])}
          {box('right-2 top-2 h-[calc(50%-11px)] left-[calc(54%+14px)] rounded-2xl', photos[1])}
          {box('right-2 bottom-2 h-[calc(50%-11px)] left-[calc(54%+14px)] rounded-2xl', photos[2])}
        </>
      ) };
    case 'random':
      return { bg: soft, node: (
        <>
          {photos[3] && <span className="absolute inset-0"><img src={photos[3]} alt="" loading="lazy" className={img} /></span>}
          <S shape="cookie9" s={64} x="calc(100% - 42px)" y="calc(100% - 42px)" style={primary} move>{ico(Shuffle, 26)}</S>
        </>
      ) };
    case 'links':
      return { bg: plain, node: (
        <>
          <S shape="cookie9" s={58} x="22%" y="36%" style={primary} move>{ico(Send, 24)}</S>
          <S shape="flower" s={58} x="50%" y="64%" style={soft}>{ico(MessageCircle, 24)}</S>
          <S shape="clover" s={58} x="78%" y="36%" style={blue} move>{ico(Link2, 24)}</S>
        </>
      ) };
    case 'status':
      return { bg: { background: 'color-mix(in srgb, #22c55e 22%, var(--md-surface-container-highest))' }, node: (
        <>
          <S shape="sunny" s={104} x="28%" y="50%" style={{ background: 'color-mix(in srgb, #22c55e 28%, transparent)' }} move />
          <S shape="sunny" s={64} x="28%" y="50%" style={{ background: '#22c55e', color: '#0b1310' }}>{ico(Radio, 28)}</S>
          <span className="absolute left-[54%] right-3 top-1/2 -translate-y-1/2 bt-brand text-[17px]">На связи</span>
        </>
      ) };
    case 'people':
      return { theme: 'fyr-blue', bg: { background: 'var(--md-surface-container-highest)' }, node: (
        <>
          <S shape="cookie9" s={88} x="29%" y="50%" style={deep}>{pic(faces[0], PawPrint)}</S>
          <S shape="puffy" s={50} x="62%" y="30%" style={soft} move>{pic(faces[1], PawPrint)}</S>
          <S shape="flower" s={50} x="85%" y="42%" style={primary} move>{pic(faces[2], PawPrint)}</S>
          <S shape="circle" s={46} x="70%" y="75%" style={blue}>{pic(faces[3], PawPrint)}</S>
        </>
      ) };
    case 'map':
      return { bg: plain, node: (
        <>
          <svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full" fill="none" stroke="var(--md-surface)" aria-hidden="true">
            <path d="M-10 84c40 34 48-42 86-26s34 50 66 26 34-40 70-30" strokeWidth="11" />
            <path d="M0 20l200 70M60-10l30 140M150-10l-24 140" strokeWidth="2" opacity=".7" />
          </svg>
          <S shape="clover" s={92} x="38%" y="54%" style={soft} />
          <S shape="sunny" s={56} x="38%" y="54%" style={primary} move><span className="bt-brand text-[15px]">{data.mapCount || <MapPin />}</span></S>
          <S shape="cookie12" s={38} x="80%" y="32%" style={blue}>{ico(MapPin, 20)}</S>
        </>
      ) };
    case 'stats':
      return { bg: plain, node: (
        <>
          <span className="absolute left-4 bottom-4 bt-brand text-[30px]">{data.photosCount}</span>
          <S shape="verySunny" s={74} x="50%" y="32%" style={soft} move><span className="bt-brand text-[19px]">{data.albumsCount}</span></S>
          <S shape="clover" s={52} x="84%" y="62%" style={blue}>{ico(ImageIcon, 22)}</S>
        </>
      ) };
    case 'character':
      return { theme: 'fyr-blue', bg: deep, node: (
        <>
          <S shape="verySunny" s={156} x="68%" y="58%" style={veil} move />
          <S shape="cookie12" s={96} x="68%" y="58%" style={primary}>{pic(data.about.suitPhotos[0] || data.about.avatarUrl, PawPrint)}</S>
          {['var(--md-primary)', '#fff', 'var(--md-tertiary)'].map((c, i) => <S key={c} shape="cookie9" s={24} x="24px" y={`${30 + i * 26}px`} style={{ background: c }} />)}
        </>
      ) };
    case 'with-me':
      return { bg: soft, node: (
        <>
          <S shape="cookie12" s={94} x="34%" y="50%" style={deep}>{pic(data.photosWithMe[0]?.thumbUrl, Camera)}</S>
          <S shape="arch" s={64} x="70%" y="40%" style={blue}>{pic(data.photosWithMe[1]?.thumbUrl, PawPrint)}</S>
          <S shape="cookie9" s={42} x="84%" y="74%" style={primary} move>{ico(Upload, 20)}</S>
        </>
      ) };
    case 'events':
      return { theme: 'fyr-purple', bg: deep, node: (
        <>
          <S shape="verySunny" s={104} x="33%" y="50%" style={primary} move />
          <span className="absolute bt-brand text-[32px] -translate-x-1/2 -translate-y-1/2" style={{ left: '33%', top: '50%', color: 'var(--md-on-primary)' }}>{data.events[0] ? eventDayNumber(data.events[0].item).split('–')[0] : 5}</span>
          <span className="absolute left-[63%] right-3 top-[28%] h-7 rounded-full" style={veil} />
          <span className="absolute left-[63%] right-7 top-[56%] h-7 rounded-full" style={veil} />
        </>
      ) };
    case 'albums':
      return { theme: 'fyr-album-theme', bg: { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }, node: (
        <span className="bt-fan absolute left-1/2 top-[14%] w-[82px] h-[86px] -ml-[41px]">
          {[-1, 1, 0].map((k) => (
            <span key={k} data-fan={k} className="absolute inset-0 rounded-2xl overflow-hidden flex items-center justify-center" style={{ ...(k ? deep : primary), boxShadow: '0 0 0 4px var(--md-secondary-container)' }}>
              {pic(covers[(k + 3) % 3], Heart)}
            </span>
          ))}
        </span>
      ) };
    case 'gear':
      return { bg: plain, node: (
        <>
          <span className="absolute left-[16%] right-[16%] top-[28%] bottom-[18%] rounded-[22px]" style={soft} />
          <span className="absolute left-[38%] w-[24%] top-[17%] h-[20%] rounded-xl" style={soft} />
          <S shape="cookie12" s={64} x="50%" y="55%" style={{ background: 'var(--md-surface)' }} move />
          <S shape="circle" s={46} x="50%" y="55%" style={deep} />
          <S shape="circle" s={22} x="50%" y="55%" style={primary} />
        </>
      ) };
    case 'text':
      return { bg: plain, node: (
        <>
          <S shape="flower" s={96} x="86%" y="18%" style={soft} move>{ico(FileText, 26)}</S>
          <span className="absolute left-4 top-4 bt-brand text-[26px]">Аа</span>
          {['68%', '78%', '46%'].map((w, i) => <span key={w} className="absolute left-4 h-2 rounded-full" style={{ width: `calc(${w} - 16px)`, bottom: 48 - i * 16, background: 'var(--md-outline-variant)' }} />)}
        </>
      ) };
    default:
      return { bg: soft, node: (
        <>
          <span className="absolute left-3 top-3 w-[46%] bottom-3 rounded-2xl" style={deep} />
          <S shape="clover" s={56} x="74%" y="34%" style={primary} move>{ico(Plus, 28)}</S>
          <span className="absolute left-[calc(46%+20px)] right-3 bottom-3 h-7 rounded-full" style={blue} />
        </>
      ) };
  }
}

export function AddTileDialog({ data, cell, onPick, onClose }: { data: BentoDataset; cell?: { col: number; row: number }; onPick: (type: BentoTileType) => void; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  // Фокус ходит по кругу внутри окна, стрелки переходят между видами
  function onKeyDown(e: KeyboardEvent) {
    const all = [...(root.current?.querySelectorAll<HTMLElement>('button') || [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Tab') {
      if (e.shiftKey ? at <= 0 : at === all.length - 1) {
        e.preventDefault();
        all[e.shiftKey ? all.length - 1 : 0]?.focus();
      }
      return;
    }
    const grid = root.current?.querySelector<HTMLElement>('[data-kinds]');
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!step) return;
    e.preventDefault();
    all[at < 1 ? 1 : Math.max(1, Math.min(all.length - 1, at + step))]?.focus();
  }

  return (
    <div className="bt-scrim fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6" style={{ background: 'rgb(0 0 0 / 0.6)' }} onClick={onClose}>
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-tile-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="bt-dialog outline-none w-full sm:max-w-[920px] max-h-[92dvh] sm:max-h-[min(860px,88dvh)] rounded-t-[32px] sm:rounded-[32px] flex flex-col overflow-hidden"
        style={{ background: 'var(--md-surface-container)', color: 'var(--md-on-surface)' }}
      >
        <span className="sm:hidden w-9 h-1 rounded-full mx-auto mt-3 shrink-0" style={{ background: 'var(--md-outline)' }} aria-hidden="true" />
        <div className="pl-5 sm:pl-7 pr-3 sm:pr-5 pt-2 sm:pt-5 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="add-tile-title" className="font-brand text-[22px] sm:text-[29px]">Добавить плитку</h2>
            {cell && <p className="text-sm" style={{ color: 'var(--md-on-surface-variant)' }}>В ячейку ({cell.col}, {cell.row})</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style={soft}>
            <X className="w-6 h-6" />
          </button>
        </div>
        <div data-kinds className="px-3 sm:px-5 pt-1 pb-[calc(20px+env(safe-area-inset-bottom,0px))] overflow-y-auto overscroll-contain grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-3">
          {BENTO_CATALOG_12.map((item, i) => {
            const a = art(item.type, data);
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => onPick(item.type)}
                className={`bt-kind group rounded-[24px] p-2 text-left cursor-pointer flex flex-col min-w-0 ${i === BENTO_CATALOG_12.length - 1 ? 'col-span-2 md:col-span-1' : ''}`}
                style={{ background: 'var(--md-surface-container-high)', '--i': i } as CSSProperties}
              >
                <span aria-hidden="true" className={`bt-art relative block h-[116px] sm:h-[124px] rounded-[18px] overflow-hidden shrink-0 ${a.theme || ''}`} style={a.bg}>{a.node}</span>
                <span className="block px-2 pt-2.5 pb-1.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="bt-brand text-[14px] sm:text-[16px]">{item.label}</span>
                    <span className="text-xs font-medium tabular-nums shrink-0" style={{ color: 'var(--md-on-surface-variant)' }}>{item.defaultW}×{item.defaultH}</span>
                  </span>
                  <span className="block text-sm leading-[18px] mt-1" style={{ color: 'var(--md-on-surface-variant)' }}>{item.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
