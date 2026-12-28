import type { ReactNode } from 'react';
import type { SubjectCluster } from '../../../shared/types';
import { portraitUrl } from '../portrait';
import { Reveal } from './motion';
import { SpinPortrait } from './shapes';
import { hero } from './ui';

/** Крупная карточка персонажа над снимками и «Ещё персонажи» рядом. */
export function CharacterHero({
  cover,
  onCover,
  corner,
  title,
  titleKey,
  subtitle,
  actions,
  others,
  onOpenOther,
}: {
  cover: string;
  onCover?: () => void;
  corner?: ReactNode;
  title: ReactNode;
  /** Меняется вместе с персонажем, чтобы имя появлялось заново */
  titleKey: string;
  subtitle: ReactNode;
  actions?: ReactNode;
  others: SubjectCluster[];
  onOpenOther: (s: SubjectCluster) => void;
}) {
  const portrait = cover && (
    <span key={cover} className="fs-in block" style={{ animationDelay: '120ms' }}>
      <SpinPortrait src={portraitUrl(cover, 'l')} shape="cookie12" className="w-[230px] h-[230px] md:w-[270px] md:h-[270px] xl:w-[300px] xl:h-[300px]" />
    </span>
  );
  return (
    <div className={`grid gap-4 ${others.length > 0 ? 'lg:grid-cols-[2fr_1fr]' : ''}`}>
      <section
        className="fs-expand relative rounded-[28px] p-7 pt-3 md:py-3 min-h-[380px] md:min-h-[324px] flex flex-col md:flex-row-reverse md:items-center justify-between gap-4"
        style={hero}
      >
        {corner && <div className="absolute left-4 top-4 z-10">{corner}</div>}
        {portrait && (
          <div className="self-end md:self-center shrink-0 -mr-7 -mt-6 md:mt-0 md:mr-4">
            {onCover ? (
              <button type="button" onClick={onCover} title="Выбрать другую рамку для обложки" className="block cursor-pointer">
                {portrait}
              </button>
            ) : (
              portrait
            )}
          </div>
        )}
        <div className="min-w-0 flex-1 md:self-end mt-auto md:mb-4">
          <div key={titleKey} className="fs-text" style={{ animationDelay: '80ms' }}>
            {title}
          </div>
          <div className="fs-text text-base font-medium md:font-normal md:text-[22px] md:leading-7 mt-1 md:mt-2" style={{ animationDelay: '150ms' }}>{subtitle}</div>
          {actions && <div className="fs-text flex flex-wrap items-center gap-2 mt-5" style={{ animationDelay: '220ms' }}>{actions}</div>}
        </div>
      </section>
      {others.length > 0 && (
        <aside className="hidden lg:flex flex-col gap-4 min-w-0">
          <h2 className="font-brand text-[17px] h-9 flex items-center">Ещё персонажи</h2>
          <Reveal className="flex-1 flex flex-col gap-4">
          {others.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onOpenOther(s)}
              className="group fs-press flex-1 min-h-20 flex items-center rounded-xl overflow-hidden text-left cursor-pointer"
              style={{ background: 'var(--surface-hover)' }}
            >
              <span className="flex-1 min-w-0 px-4">
                <span className="block text-base font-medium truncate">{s.name}</span>
                <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                  {s.photoCount} фото
                </span>
              </span>
              <span className="w-20 h-20 shrink-0 overflow-hidden">
                <img
                  src={portraitUrl(s.coverCropUrl)}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </span>
            </button>
          ))}
          </Reveal>
        </aside>
      )}
    </div>
  );
}
