import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './m3/Icon';
import { glideTo, reveal } from './m3/motion';
import type { TimelineStop } from './TimelineScrubber';
import type { Walk } from './walks';

const medium = (url: string) => url.replace('/api/media/thumb/', '/api/media/medium/');
const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_FULL = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

/** Место в ленте под верхней строкой, куда прокручиваем к дате. */
function scrollToStop(container: HTMLElement | null, stop: TimelineStop) {
  if (!container) return;
  glideTo(container.getBoundingClientRect().top + window.scrollY + stop.topOffset - 76);
}

/** «Шкала времени»: месяцы с объёмом съёмок, текущий подсвечен. */
export function MonthPanel({
  stops,
  containerRef,
}: {
  stops: TimelineStop[];
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const months = useMemo(() => {
    const map = new Map<string, { stop: TimelineStop; count: number }>();
    for (const stop of stops) {
      if (!stop.monthKey) continue;
      const entry = map.get(stop.monthKey);
      if (entry) entry.count += stop.count;
      else map.set(stop.monthKey, { stop, count: stop.count });
    }
    return Array.from(map.entries()).map(([key, value]) => ({ key, ...value }));
  }, [stops]);
  const [active, setActive] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...months.map((m) => m.count));

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = containerRef.current;
      if (!el) return;
      const y = 140 - el.getBoundingClientRect().top;
      let key = months[0]?.key || '';
      for (const m of months) {
        if (m.stop.topOffset > y) break;
        key = m.key;
      }
      setActive(key);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
    };
  }, [months, containerRef]);

  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>(`[data-month="${active}"]`);
    if (list && item) list.scrollTo({ top: item.offsetTop - list.clientHeight / 2, behavior: 'smooth' });
  }, [active]);

  return (
    <aside
      ref={reveal}
      aria-label="Шкала времени"
      className="fx-rise hidden md:block w-24 shrink-0 sticky top-[72px] self-start rounded-[28px] overflow-hidden"
      style={{ background: 'var(--surface-2)' }}
    >
      <div ref={listRef} className="relative max-h-[calc(100vh-108px)] overflow-y-auto no-scrollbar p-2 py-3">
        {months.map((m, i) => {
          const isActive = m.key === active;
          const [year, month] = m.key.split('-');
          return (
            <div key={m.key} data-month={m.key}>
              {months[i - 1]?.key.slice(0, 4) !== year && (
                <div className="font-brand text-sm text-center py-2">{year}</div>
              )}
              <button
                type="button"
                aria-label={`${MONTHS_FULL[Number(month) - 1]} ${year}, ${m.count} фото`}
                aria-current={isActive}
                onClick={() => scrollToStop(containerRef.current, m.stop)}
                className={`w-full h-12 flex flex-col items-center justify-center gap-1.5 cursor-pointer ${isActive ? '' : 'hover:bg-[var(--surface-hover)]'}`}
                style={{
                  borderRadius: isActive ? 24 : 12,
                  background: isActive ? 'var(--md-primary)' : undefined,
                  color: isActive ? 'var(--md-on-primary)' : 'var(--text)',
                }}
              >
                <span className="text-sm font-medium leading-none">{MONTHS[Number(month) - 1]}</span>
                <span
                  className="h-1 rounded-full"
                  style={{ width: 8 + 44 * Math.sqrt(m.count / max), background: isActive ? 'currentColor' : 'var(--md-outline)' }}
                />
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

/** Календарь: дни со снимками выделены, нажатие прокручивает ленту к этому дню. */
export function DayPicker({
  stops,
  current,
  containerRef,
  onClose,
}: {
  stops: TimelineStop[];
  /** Дата, на которой открыт календарь */
  current: Date;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const byDay = useMemo(() => new Map(stops.filter((s) => s.day).map((s) => [s.day!, s])), [stops]);
  const monthKeys = useMemo(() => Array.from(new Set(stops.map((s) => s.monthKey).filter(Boolean))).sort(), [stops]);
  const [month, setMonth] = useState(`${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`);
  const at = monthKeys.indexOf(month);
  const [year, m] = month.split('-').map(Number);
  const lead = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const total = new Date(year, m, 0).getDate();

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      } else if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.('[data-day-toggle]')) onClose();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [onClose]);

  const arrow = (icon: IconName, label: string, target: string | undefined) => (
    <button
      type="button"
      aria-label={label}
      disabled={!target}
      onClick={() => target && setMonth(target)}
      className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
    >
      <Icon name={icon} />
    </button>
  );

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Выбор дня"
      className="fx-menu absolute left-0 top-[72px] z-30 w-[328px] max-w-full rounded-[28px] p-4 shadow-2xl"
      style={{ background: 'var(--md-surface-container-highest)', transformOrigin: '28px 0' }}
    >
      <div className="flex items-center justify-between mb-2">
        {arrow('left', 'Раньше', monthKeys[at - 1])}
        <span className="font-brand text-base">
          {MONTHS_FULL[m - 1]} {year}
        </span>
        {arrow('right', 'Позже', monthKeys[at + 1])}
      </div>
      <div key={month} className="fx-swap grid grid-cols-7 gap-1 text-center" style={{ animationDelay: '0ms' }}>
        {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((d) => (
          <span key={d} className="text-xs h-6" style={{ color: 'var(--text-2)' }}>
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: total }, (_, i) => {
          const stop = byDay.get(`${month}-${String(i + 1).padStart(2, '0')}`);
          const chosen = current.getFullYear() === year && current.getMonth() === m - 1 && current.getDate() === i + 1;
          return (
            <button
              key={i}
              type="button"
              disabled={!stop}
              title={stop ? `${stop.count} фото` : undefined}
              onClick={() => {
                onClose();
                if (stop) scrollToStop(containerRef.current, stop);
              }}
              className="h-10 text-sm font-medium enabled:cursor-pointer disabled:opacity-35 enabled:hover:!rounded-[10px]"
              style={{
                borderRadius: 20,
                background: chosen ? 'var(--md-primary)' : stop ? 'var(--md-secondary-container)' : undefined,
                color: chosen ? 'var(--md-on-primary)' : stop ? 'var(--md-on-secondary-container)' : undefined,
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const GROW = [1, 1, 2.25, 2.25];

/** «Раньше, по прогулкам»: карточка под курсором растёт, соседние уступают место. */
export function EarlierWalks({ walks, onOpen }: { walks: Walk[]; onOpen: (path: string) => void }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <section className="py-2">
      <h2 className="font-brand text-[23px] md:text-[26px] mb-4">Раньше, по прогулкам</h2>
      <div className="grid grid-cols-2 md:flex gap-3 md:gap-4" onMouseLeave={() => setActive(null)}>
        {walks.slice(0, 4).map((w, i) => (
          <button
            key={w.album.id}
            ref={reveal}
            type="button"
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={(e) => {
              e.currentTarget
                .querySelector<HTMLElement>('[data-cover]')
                ?.style.setProperty('view-transition-name', 'fyr-album-cover');
              onOpen(`/albums/${w.album.id}`);
            }}
            className="group fx-rise fx-card min-w-0 basis-0 text-left cursor-pointer active:!rounded-none"
            style={
              {
                flexGrow: active === null ? GROW[i] : active === i ? 3.2 : 1.1,
                '--i': i,
              } as React.CSSProperties
            }
          >
            <span
              className={`block overflow-hidden md:h-[257px] ${i < 2 ? 'h-[200px]' : 'h-[120px]'}`}
              style={{
                borderRadius: i === 1 && active !== 1 ? 130 : 28,
                transition: 'border-radius 560ms var(--ease-emphasized)',
              }}
            >
              <img
                data-cover
                src={medium(w.album.coverUrl!)}
                alt=""
                loading="lazy"
                className="fx-zoom w-full h-full object-cover"
              />
            </span>
            <span className="block mt-3 text-[17px] md:text-[22px] truncate">
              {w.date ? dayMonth.format(w.date) : w.album.name}
            </span>
            <span className="block text-sm md:text-base truncate" style={{ color: 'var(--text-2)' }}>
              {w.date ? `${w.album.name}, ` : ''}
              {w.album.photoCount} фото
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Плавающая панель страницы «Фото»: прячется, пока листаешь вниз. */
export function FloatingToolbar({
  items,
  hidden,
}: {
  items: Array<{ icon: IconName; label: string; pressed?: boolean; onClick: () => void }>;
  hidden: boolean;
}) {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setDown(y > last && y > 200);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const away = hidden || down;
  return (
    <div className="fixed z-30 inset-x-0 md:left-24 bottom-[calc(84px+env(safe-area-inset-bottom,0px))] md:bottom-8 flex justify-center pointer-events-none">
      <div
        className="fx-bar pointer-events-auto h-16 p-2 flex gap-1 rounded-[32px] shadow-xl"
        data-hidden={away}
        inert={away}
        role="toolbar"
        aria-label="Действия с лентой"
        style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            title={item.label}
            aria-label={item.label}
            aria-pressed={item.pressed}
            onClick={item.onClick}
            className="w-12 h-12 flex items-center justify-center cursor-pointer hover:bg-white/10"
            style={{
              borderRadius: item.pressed ? 14 : 24,
              ...(item.pressed ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' } : null),
            }}
          >
            <Icon name={item.icon} />
          </button>
        ))}
      </div>
    </div>
  );
}
