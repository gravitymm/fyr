// Шапка страницы персонажа по макету. Используется и для персонажа Фыра,
// и для любого персонажа из архива (раздел поиска).
import type { CSSProperties, ReactNode } from 'react';
import type { SubjectCluster } from '../../../shared/types';
import { Copy, Download, Link2, Share2, Sparkles } from './glyphs';
import { CountUp, Reveal, SplitButton } from './motion';
import { FACE_SHAPES, Shape } from './shapes';
import { filled, heroShade, heroTone, panel, pill, pillLarge, plural, sub, tonal } from './ui';
import './about.css';
import { portraitUrl } from '../portrait';

interface CharacterHeroProps {
  name: string;
  subtitle?: ReactNode;
  image: string | null;
  /** Средняя часть: место в рейтинге или факты. */
  middle?: ReactNode;
  actions?: ReactNode;
}

export function CharacterHero({ name, subtitle, image, middle, actions }: CharacterHeroProps) {
  return (
    <Reveal as="section" className="group relative rounded-[28px] overflow-hidden lg:h-[480px]" style={heroTone}>
      <Shape
        shape="verySunny"
        className="fyr-shape-spin absolute left-1/2 -ml-[245px] top-[-70px] w-[490px] h-[490px] lg:ml-0 lg:left-auto lg:right-[-15%] lg:top-[-23%] lg:w-[700px] lg:h-[700px]"
        style={{ background: heroShade }}
      />
      <div className="fyr-shape-in relative mx-auto -mt-2 w-[380px] max-w-full aspect-square lg:absolute lg:right-0 lg:top-1/2 lg:mt-[-240px] lg:mx-0 lg:w-[480px] lg:max-w-[57%] lg:h-auto">
       <Shape shape="cookie9" className="fyr-roll w-full h-full" style={{ background: heroShade }}>
        {image ? (
          <img src={image} alt={name} className="w-full h-full object-cover block" />
        ) : (
          <span className="w-full h-full flex items-center justify-center font-brand text-[72px]">{name.slice(0, 1).toUpperCase()}</span>
        )}
       </Shape>
      </div>
      <div className="relative p-6 lg:p-8 lg:h-full lg:w-[46%] flex flex-col items-start gap-4">
        <div className="fyr-step max-w-full">
          <h1 className="font-brand text-[46px] lg:text-[36px] xl:text-[46px] break-words">{name}</h1>
          {subtitle && <div className="text-[22px] leading-7 mt-1">{subtitle}</div>}
        </div>
        {middle && <div className="fyr-step lg:my-auto max-w-full" style={{ '--i': 2 } as CSSProperties}>{middle}</div>}
        {actions && <div className="fyr-step flex flex-wrap items-center gap-2 lg:mt-auto max-w-full" style={{ '--i': 4 } as CSSProperties}>{actions}</div>}
      </div>
    </Reveal>
  );
}

/** Крупное число в звёздчатой фигуре. */
export function NumberShape({ value, label, onClick }: { value: string; label: string; onClick?: () => void }) {
  return (
    <Reveal delay={80}>
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={`group fyr-lift relative w-full h-full min-h-[182px] flex items-center justify-center ${onClick ? 'cursor-pointer' : 'cursor-default'}`}
    >
      <Shape shape="verySunny" hover="cookie12" className="fyr-shape-in absolute inset-0 m-auto w-[176px] h-[176px] lg:w-[190px] lg:h-[190px]" style={{ background: 'var(--md-tertiary)' }} />
      <span className="relative text-center" style={{ color: 'var(--md-on-tertiary, var(--md-surface))' }}>
        <span className="block font-brand text-[29px]"><CountUp value={value} /></span>
        <span className="block text-sm font-medium">{label}</span>
      </span>
    </button>
    </Reveal>
  );
}

export interface CharacterOverviewProps {
  cluster: SubjectCluster;
  photoCount: number;
  /** Сколько всего снимков в архиве; без него карточка с долей скрыта. */
  archiveTotal?: number;
  /** Все персонажи: из них считаются место и «Часто в кадре». */
  subjects: SubjectCluster[];
  profileHref: string | null;
  profileLabel: string;
  /** Архив со всеми кадрами. */
  zip?: { originalUrl: string; webUrl: string };
  onSuggest?: () => void;
  onReport?: () => void;
  onOpenRecap?: () => void;
  onOpenSubject: (subject: SubjectCluster) => void;
  onOpenAll: () => void;
  onToast: (msg: string) => void;
}

export function CharacterOverview({
  cluster,
  photoCount,
  archiveTotal,
  subjects,
  profileHref,
  profileLabel,
  zip,
  onSuggest,
  onReport,
  onOpenRecap,
  onOpenSubject,
  onOpenAll,
  onToast,
}: CharacterOverviewProps) {
  const known = Boolean(cluster.name.trim());
  const name = cluster.name.trim() || 'Без имени';
  const ranked = subjects
    .filter((s) => s.name.trim() && !s.isHidden && s.category !== 'other')
    .sort((a, b) => b.photoCount - a.photoCount);
  const place = ranked.findIndex((s) => s.id === cluster.id) + 1;
  const others = ranked.filter((s) => s.id !== cluster.id).slice(0, 6);
  const share = archiveTotal && photoCount > 0 ? Math.max(1, Math.round(archiveTotal / photoCount)) : 0;

  const url = `${window.location.origin}/search/person/${encodeURIComponent(cluster.id)}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      onToast('Ссылка скопирована');
    } catch {
      onToast('Не удалось скопировать ссылку');
    }
  }

  async function handleShare() {
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await copyLink();
  }

  return (
    <div className="space-y-9">
      <div className="grid lg:grid-cols-[2fr_1fr] gap-4">
        <CharacterHero
          name={name}
          subtitle={
            <>
              {photoCount} фото
              {place > 0 && place <= 10 && (
                <span className="lg:hidden">{place === 1 ? ', чаще всех в кадре' : `, ${place}-е место в кадре`}</span>
              )}
            </>
          }
          image={portraitUrl(cluster.coverCropUrl, 'l') || null}
          middle={
            place > 0 && place <= 10 ? (
              <div className="group hidden lg:flex items-center gap-4">
                <Shape shape="verySunny" hover="cookie12" className="fyr-shape-in w-[72px] h-[72px] lg:w-[88px] lg:h-[88px] shrink-0" style={filled}>
                  <span className="w-full h-full flex items-center justify-center font-brand text-[26px]">{place}</span>
                </Shape>
                <div>
                  <div className="text-[22px] leading-7">{place === 1 ? 'Чаще всех' : `${place}-е место`}</div>
                  <div className="text-base font-medium">в кадре у Фыра</div>
                </div>
              </div>
            ) : undefined
          }
          actions={
            <>
              <SplitButton
                large
                label="Поделиться"
                Icon={Share2}
                onClick={() => void handleShare()}
                menu={[
                  { label: 'Скопировать ссылку', Icon: Copy, onSelect: () => void copyLink() },
                  ...(zip ? [{ label: 'ZIP для веба', Icon: Download, onSelect: () => window.location.assign(zip.webUrl) }] : []),
                ]}
              />
              {onOpenRecap && (
                <button
                  type="button"
                  onClick={onOpenRecap}
                  title="Карточка итогов года для этого персонажа"
                  className={`fs-press ${pillLarge}`}
                  style={tonal}
                >
                  <Sparkles className="w-6 h-6" />
                  <span>Итоги года</span>
                </button>
              )}
              {zip && (
                <a href={zip.originalUrl} download title="Скачать оригиналы одним архивом" className={pillLarge} style={tonal}>
                  <Download className="hidden lg:inline-flex w-6 h-6" />
                  ZIP
                </a>
              )}
            </>
          }
        />

        <div className="flex flex-col gap-4">
          <div className={`grid gap-4 ${share > 1 ? 'grid-cols-[0.82fr_1fr]' : 'grid-cols-1'}`}>
            <NumberShape value={String(photoCount)} label={plural(photoCount, 'снимок', 'снимка', 'снимков')} />
            {share > 1 && (
              <Reveal delay={150} className="fyr-lift rounded-[28px] p-5 min-h-[182px] lg:min-h-[202px] flex flex-col justify-end" style={panel}>
                <div className="font-brand text-[23px] xl:text-[29px]">1 из {share}</div>
                <div className="text-base font-medium" style={sub}>
                  {known ? `кадров архива с ${name}` : 'кадров архива'}
                </div>
              </Reveal>
            )}
          </div>
          <Reveal delay={220} className="group rounded-[28px] p-6 flex-1 flex flex-col gap-5" style={panel}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-brand text-[17px] break-words">
                  {cluster.link ? 'Профиль' : known ? `Знаешь ${name}?` : 'Узнаёшь персонажа?'}
                </h2>
                <p className="text-base font-medium mt-1.5 break-words" style={sub}>
                  {cluster.link
                    ? profileLabel || cluster.link
                    : known
                      ? 'Предложи ссылку на профиль. Она появится здесь, когда Фыр её проверит.'
                      : 'Предложи имя и ссылку. Они появятся здесь, когда Фыр их проверит.'}
                </p>
              </div>
              <Shape shape="flower" hover="cookie9" className="fyr-shape-in w-[72px] h-[72px] shrink-0" style={tonal}>
                <span className="w-full h-full flex items-center justify-center">
                  <Link2 />
                </span>
              </Shape>
            </div>
            <div className="flex flex-wrap gap-2 mt-auto">
              {profileHref && (
                <a href={profileHref} target="_blank" rel="noreferrer" className={pill} style={tonal}>
                  Открыть профиль
                </a>
              )}
              {onSuggest && (!known || !cluster.link) && (
                <button type="button" onClick={onSuggest} className={pill} style={tonal}>
                  {known ? 'Добавить ссылку' : 'Предложить имя'}
                </button>
              )}
              {onReport && (
                <button type="button" onClick={onReport} className={`${pill} hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
                  Ошибка в группе
                </button>
              )}
            </div>
          </Reveal>
        </div>
      </div>

      {others.length > 0 && (
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-brand text-[20px] sm:text-[23px] md:text-[26px]">Часто в кадре</h2>
            <button type="button" onClick={onOpenAll} className={`${pill} max-sm:px-2! shrink-0 whitespace-nowrap hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
              Все персонажи
            </button>
          </div>
          <div className="grid grid-cols-3 lg:grid-cols-6 gap-4">
            {others.map((s, i) => (
              <Reveal key={s.id} delay={i * 80} className="min-w-0">
              <button type="button" onClick={() => onOpenSubject(s)} className="group fyr-lift w-full flex flex-col items-center gap-2 min-w-0 cursor-pointer">
                <Shape shape={FACE_SHAPES[i % FACE_SHAPES.length]} hover="verySunny" className="fyr-shape-in w-full max-w-[112px] lg:max-w-[176px] aspect-square">
                  <img src={portraitUrl(s.coverCropUrl)} alt="" loading="lazy" className="w-full h-full object-cover block" />
                </Shape>
                <span className="text-center max-w-full">
                  <span className="block text-base font-medium truncate">{s.name}</span>
                  <span className="block text-sm font-medium" style={sub}>
                    {s.photoCount} фото
                  </span>
                </span>
              </button>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-brand text-[23px] md:text-[26px] min-w-0 break-words">{known ? `Кадры с ${name}` : 'Кадры'}</h2>
        <span className="text-base font-medium shrink-0" style={sub}>
          {photoCount} фото
        </span>
      </div>
    </div>
  );
}
