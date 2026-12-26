import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical } from 'lucide-react';

export interface TimelineStop {
  key: string;
  label: string;
  shortLabel: string;
  year: string;
  monthKey: string;
  /** ГГГГ-ММ-ДД, если лента разбита по дням */
  day?: string;
  /** Offset in px relative to top of the PhotoGrid container */
  topOffset: number;
  height: number;
  count: number;
}

interface TimelineScrubberProps {
  stops: TimelineStop[];
  totalGridHeight: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isDateGrouped: boolean;
  totalPhotos: number;
  /** Только ручка на телефоне: на компьютере рядом стоит панель месяцев */
  mobileOnly?: boolean;
}

let hideNativeScrollbarUsers = 0;

export function TimelineScrubber({
  stops,
  totalGridHeight,
  containerRef,
  isDateGrouped,
  totalPhotos,
  mobileOnly = false,
}: TimelineScrubberProps) {
  const desktopRailRef = useRef<HTMLDivElement>(null);
  const mobileRailRef = useRef<HTMLDivElement>(null);

  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  const [progress, setProgress] = useState(0); // 0..1
  const [activeLabel, setActiveLabel] = useState('');
  const [activeYear, setActiveYear] = useState('');

  // Desktop hover & drag state
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [draggingDesktop, setDraggingDesktop] = useState(false);

  // Mobile floating handle visibility & drag state
  const [mobileAwake, setMobileAwake] = useState(false);
  const [draggingMobile, setDraggingMobile] = useState(false);
  const mobileHideTimer = useRef<number | null>(null);

  const draggingRef = useRef(false);
  draggingRef.current = draggingDesktop || draggingMobile;

  const getScrollBounds = useCallback(() => {
    const el = containerRef.current;
    const gridTop = el ? el.getBoundingClientRect().top + window.scrollY : 0;
    const docMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const minY = Math.max(0, gridTop - 76);
    const maxY = Math.max(minY, docMax);
    return { gridTop, minY, maxY, span: Math.max(1, maxY - minY) };
  }, [containerRef]);

  const stopForRatio = useCallback(
    (ratio: number): { label: string; shortLabel: string; year: string; count: number } => {
      const clamped = Math.max(0, Math.min(1, ratio));
      if (stops.length === 0) {
        const idx = Math.max(1, Math.min(totalPhotos, Math.round(clamped * (totalPhotos - 1)) + 1));
        return { label: `Кадр ${idx} из ${totalPhotos}`, shortLabel: `${idx}/${totalPhotos}`, year: '', count: totalPhotos };
      }
      if (!isDateGrouped) {
        const idx = Math.max(1, Math.min(totalPhotos, Math.round(clamped * (totalPhotos - 1)) + 1));
        return {
          label: `#${idx} из ${totalPhotos}`,
          shortLabel: `#${idx}`,
          year: '',
          count: totalPhotos,
        };
      }
      const targetPx = clamped * Math.max(1, totalGridHeight);
      let matched = stops[0];
      for (const s of stops) {
        if (s.topOffset <= targetPx + 48) {
          matched = s;
        } else {
          break;
        }
      }
      return {
        label: matched.label,
        shortLabel: matched.shortLabel,
        year: matched.year,
        count: matched.count,
      };
    },
    [stops, totalGridHeight, isDateGrouped, totalPhotos]
  );

  // Build year markers at the BOTTOM of each year's photo span (photos for the year first, then the year label — earliest year sits at the very bottom!)
  const railMarkers = useMemo(() => {
    if (!isDateGrouped || stops.length === 0 || totalGridHeight <= 0) {
      return { years: [] as Array<{ year: string; ratio: number }>, months: [] as Array<{ key: string; ratio: number }> };
    }
    const yearEndMap = new Map<string, number>();
    const yearOrder: string[] = [];
    const months: Array<{ key: string; ratio: number }> = [];
    const seenMonths = new Set<string>();

    for (const s of stops) {
      const startRatio = Math.max(0, Math.min(1, s.topOffset / Math.max(1, totalGridHeight)));
      const endRatio = Math.max(0, Math.min(1, (s.topOffset + s.height) / Math.max(1, totalGridHeight)));
      if (s.year) {
        if (!yearEndMap.has(s.year)) yearOrder.push(s.year);
        yearEndMap.set(s.year, Math.max(yearEndMap.get(s.year) ?? 0, endRatio));
      }
      if (s.monthKey && !seenMonths.has(s.monthKey)) {
        const prevM = months[months.length - 1];
        if (!prevM || startRatio - prevM.ratio >= 0.018) {
          seenMonths.add(s.monthKey);
          months.push({ key: s.monthKey, ratio: startRatio });
        }
      }
    }

    // Deduplicate overlapping year labels while always preserving the earliest year at the very bottom
    const rawYears = yearOrder.map((year) => ({ year, ratio: yearEndMap.get(year) ?? 1 }));
    const years: Array<{ year: string; ratio: number }> = [];
    for (let i = 0; i < rawYears.length; i += 1) {
      const item = rawYears[i];
      const isLast = i === rawYears.length - 1;
      const prev = years[years.length - 1];
      if (!prev) {
        years.push(item);
      } else if (item.ratio - prev.ratio >= 0.045) {
        years.push(item);
      } else if (isLast) {
        // Keep the earliest year anchored at the very bottom
        years[years.length - 1] = item;
      }
    }
    return { years, months };
  }, [stops, totalGridHeight, isDateGrouped]);

  const wakeMobileHandle = useCallback(() => {
    setMobileAwake(true);
    if (mobileHideTimer.current) window.clearTimeout(mobileHideTimer.current);
    mobileHideTimer.current = window.setTimeout(() => {
      if (!draggingRef.current) setMobileAwake(false);
    }, 1500);
  }, []);

  // Collapse native browser scrollbar unconditionally while mounted (never toggled by scroll height so viewport width cannot oscillate)
  useEffect(() => {
    if (mobileOnly && window.matchMedia('(min-width: 768px)').matches) return;
    hideNativeScrollbarUsers += 1;
    document.documentElement.classList.add('fyr-hide-native-scrollbar');
    document.body.classList.add('fyr-hide-native-scrollbar');
    return () => {
      hideNativeScrollbarUsers = Math.max(0, hideNativeScrollbarUsers - 1);
      if (hideNativeScrollbarUsers === 0) {
        document.documentElement.classList.remove('fyr-hide-native-scrollbar');
        document.body.classList.remove('fyr-hide-native-scrollbar');
      }
    };
  }, [mobileOnly]);

  // Sync scroll progress & visibility with window scroll and resize (with hysteresis so threshold never flickers)
  useEffect(() => {
    const sync = (fromScroll = false) => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const curVisible = visibleRef.current;
      let nextVisible = curVisible;
      if (!curVisible) {
        if (totalGridHeight > window.innerHeight * 1.35 && scrollable > 260) nextVisible = true;
      } else {
        if (totalGridHeight < window.innerHeight * 1.15 || scrollable < 140) nextVisible = false;
      }
      if (nextVisible !== curVisible) {
        visibleRef.current = nextVisible;
        setVisible(nextVisible);
      }
      if (!nextVisible) return;

      const { minY, span } = getScrollBounds();
      const r = Math.max(0, Math.min(1, (window.scrollY - minY) / span));
      if (!draggingRef.current) {
        setProgress(r);
      }
      const info = stopForRatio(r);
      setActiveLabel(info.label);
      setActiveYear(info.year);

      if (fromScroll) {
        wakeMobileHandle();
      }
    };

    sync(false);
    const onScroll = () => sync(true);
    const onResize = () => sync(false);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (mobileHideTimer.current) window.clearTimeout(mobileHideTimer.current);
    };
  }, [totalGridHeight, getScrollBounds, stopForRatio, wakeMobileHandle]);

  const scrubToRatio = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      setProgress(clamped);
      const { minY, span } = getScrollBounds();
      const targetY = Math.round(minY + clamped * span);
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
      const info = stopForRatio(clamped);
      setActiveLabel(info.label);
      setActiveYear(info.year);
    },
    [getScrollBounds, stopForRatio]
  );

  const ratioFromClientY = (railEl: HTMLDivElement | null, clientY: number): number => {
    if (!railEl) return 0;
    const rect = railEl.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    return Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  };

  if (!visible) return null;

  const desktopPointerRatio = draggingDesktop ? progress : hoverRatio;
  const desktopTooltip = desktopPointerRatio !== null ? stopForRatio(desktopPointerRatio) : null;
  const mobileTooltip = stopForRatio(progress);
  const desktopEngaged = draggingDesktop || hoverRatio !== null;

  return createPortal(
    <>
      {/* Desktop Timeline Scrollbar — portaled to body so it's ALWAYS flush to viewport right edge */}
      <div
        ref={desktopRailRef}
        role="slider"
        aria-label="Шкала времени галереи"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-valuetext={activeLabel}
        tabIndex={-1}
        onPointerMove={(e) => {
          const r = ratioFromClientY(desktopRailRef.current, e.clientY);
          setHoverRatio(r);
          if (draggingDesktop) {
            scrubToRatio(r);
          }
        }}
        onPointerLeave={() => {
          if (!draggingDesktop) setHoverRatio(null);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDraggingDesktop(true);
          const r = ratioFromClientY(desktopRailRef.current, e.clientY);
          setHoverRatio(r);
          scrubToRatio(r);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setDraggingDesktop(false);
        }}
        onPointerCancel={() => {
          setDraggingDesktop(false);
          setHoverRatio(null);
        }}
        style={{ top: '56px', bottom: 0, height: 'calc(100dvh - 56px)' }}
        className={`hidden ${mobileOnly ? '' : 'md:block'} fixed right-0 w-7 z-30 select-none touch-none ${
          draggingDesktop ? 'cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        {/* Full-height flush-right timeline track */}
        <div
          className="pointer-events-none absolute right-0 top-0 bottom-0 transition-[width,background-color] duration-150 border-l"
          style={{
            width: desktopEngaged ? '24px' : '20px',
            backgroundColor: desktopEngaged ? 'var(--surface)' : 'var(--surface-2)',
            borderColor: desktopEngaged ? 'var(--border-strong)' : 'var(--border)',
            opacity: desktopEngaged ? 0.96 : 0.78,
          }}
        />

        {/* Month notch ticks inside the track */}
        {railMarkers.months.map((m) => (
          <span
            key={m.key}
            className="pointer-events-none absolute right-1 -translate-y-1/2 h-[1px] rounded-full transition-all duration-150"
            style={{
              top: `calc(4px + ${m.ratio} * (100% - 8px))`,
              width: desktopEngaged ? '10px' : '7px',
              backgroundColor: 'var(--muted)',
              opacity: desktopEngaged ? 0.55 : 0.35,
            }}
          />
        ))}

        {/* Year major ticks & clean side labels (visible on hover/drag or for active year) */}
        {railMarkers.years.map((y) => {
          const isCurrentYear = activeYear === y.year;
          return (
            <div
              key={y.year}
              className="pointer-events-none absolute right-0 -translate-y-1/2 flex items-center"
              style={{ top: `calc(10px + ${y.ratio} * (100% - 20px))` }}
            >
              {(desktopEngaged || isCurrentYear) && (
                <span
                  className="mr-1.5 px-1.5 py-0.5 rounded-md border text-[10px] font-mono tabular-nums transition-all duration-150 shadow-sm backdrop-blur-md"
                  style={{
                    color: isCurrentYear ? 'var(--accent)' : 'var(--text-2)',
                    backgroundColor: 'var(--surface)',
                    borderColor: isCurrentYear ? 'var(--accent-border)' : 'var(--border)',
                    fontWeight: isCurrentYear ? 600 : 500,
                    opacity: desktopEngaged ? 1 : 0.85,
                  }}
                >
                  {y.year}
                </span>
              )}
              <span
                className="h-[1.5px] rounded-l-full shrink-0 transition-all duration-150"
                style={{
                  width: desktopEngaged ? '24px' : '20px',
                  backgroundColor: isCurrentYear ? 'var(--accent)' : 'var(--border-strong)',
                  opacity: isCurrentYear ? 0.9 : 0.7,
                }}
              />
            </div>
          );
        })}

        {/* Active horizontal timeline playhead line (reaches full top-to-floor) */}
        <div
          className="pointer-events-none absolute right-0 -translate-y-1/2 rounded-l-full transition-[width,height] duration-100"
          style={{
            top: `calc(2px + ${progress} * (100% - 4px))`,
            width: desktopEngaged ? '28px' : '22px',
            height: draggingDesktop ? '4px' : '3px',
            backgroundColor: 'var(--accent)',
            boxShadow: '0 0 8px var(--accent)',
          }}
        />

        {/* Subtle hover preview tick (only when hovering at a different spot, never duplicates the active line) */}
        {hoverRatio !== null && !draggingDesktop && Math.abs(hoverRatio - progress) > 0.012 && (
          <div
            className="pointer-events-none absolute right-0 -translate-y-1/2 rounded-l-full"
            style={{
              top: `calc(2px + ${hoverRatio} * (100% - 4px))`,
              width: '24px',
              height: '2px',
              backgroundColor: 'var(--text)',
              opacity: 0.45,
            }}
          />
        )}

        {/* Hover / Drag floating date pill cleanly aligned with the single line */}
        {desktopPointerRatio !== null && desktopTooltip && (
          <div
            className="pointer-events-none absolute right-[30px] -translate-y-1/2"
            style={{
              top: `clamp(20px, calc(2px + ${desktopPointerRatio} * (100% - 4px)), calc(100% - 20px))`,
            }}
          >
            <div
              className="px-3 py-1.5 rounded-full border shadow-xl backdrop-blur-xl whitespace-nowrap flex items-center gap-2"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: draggingDesktop ? 'var(--accent)' : 'var(--border-strong)',
                color: 'var(--text)',
              }}
            >
              <span className="text-xs font-semibold">{desktopTooltip.label}</span>
              {isDateGrouped && desktopTooltip.count > 0 && (
                <span className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                  {desktopTooltip.count}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Touch Thumb Scrubber — always visible along right edge, comfortable thumb grip + date bubble */}
      <div
        ref={mobileRailRef}
        className="md:hidden fixed right-0 top-[72px] bottom-[76px] w-10 z-30 pointer-events-none select-none"
      >
        {/* Subtle full-height edge track so scroll position is always clear */}
        <div
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-[5px] border-l transition-opacity duration-200"
          style={{
            backgroundColor: 'var(--surface-2)',
            borderColor: 'var(--border)',
            opacity: draggingMobile || mobileAwake ? 0.85 : 0.45,
          }}
        />

        {/* Active touch grip handle (always visible & grabbable) */}
        <div
          role="slider"
          aria-label="Быстрая прокрутка галереи"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={mobileTooltip.shortLabel}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDraggingMobile(true);
            setMobileAwake(true);
            if (mobileHideTimer.current) window.clearTimeout(mobileHideTimer.current);
            const r = ratioFromClientY(mobileRailRef.current, e.clientY);
            scrubToRatio(r);
          }}
          onPointerMove={(e) => {
            if (!draggingMobile) return;
            const r = ratioFromClientY(mobileRailRef.current, e.clientY);
            scrubToRatio(r);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            setDraggingMobile(false);
            wakeMobileHandle();
          }}
          onPointerCancel={() => {
            setDraggingMobile(false);
            wakeMobileHandle();
          }}
          className="pointer-events-auto touch-none absolute right-0 -translate-y-1/2 w-7 h-11 rounded-l-2xl border border-r-0 shadow-lg backdrop-blur-xl flex items-center justify-center cursor-grab active:cursor-grabbing transition-[opacity,background-color,border-color,width] duration-150"
          style={{
            top: `clamp(22px, ${progress * 100}%, calc(100% - 22px))`,
            width: draggingMobile ? '34px' : '28px',
            // В самом верху ручка легла бы на кнопки шапки; она появляется с началом прокрутки
            opacity: draggingMobile || mobileAwake ? 1 : progress < 0.005 ? 0 : 0.72,
            pointerEvents: !draggingMobile && !mobileAwake && progress < 0.005 ? 'none' : undefined,
            backgroundColor: draggingMobile ? 'var(--accent)' : 'var(--surface)',
            borderColor: draggingMobile ? 'var(--accent)' : 'var(--border-strong)',
            color: draggingMobile ? 'var(--accent-fg)' : 'var(--text-2)',
          }}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </div>

        {/* Readable date bubble to the left of the thumb while scrubbing */}
        {draggingMobile && (
          <div
            className="pointer-events-none absolute right-10 -translate-y-1/2 px-3.5 py-2 rounded-2xl border shadow-2xl backdrop-blur-xl whitespace-nowrap"
            style={{
              top: `clamp(24px, ${progress * 100}%, calc(100% - 24px))`,
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--accent)',
              color: 'var(--text)',
            }}
          >
            <div className="text-xs font-semibold leading-tight">{mobileTooltip.shortLabel}</div>
            {isDateGrouped && mobileTooltip.count > 0 && (
              <div className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--muted)' }}>
                {mobileTooltip.count} фото
              </div>
            )}
          </div>
        )}
      </div>
    </>,
    document.body
  );
}
