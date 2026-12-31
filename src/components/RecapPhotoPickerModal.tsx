import { useEffect, useMemo, useRef, useState } from 'react';
import type { RecapPhotoCandidate } from '../../shared/types';
import { Icon } from './m3/Icon';
import { RefreshCw } from './search/icons';

export interface RecapPickerSlot {
  label: string;
  idx: number;
}

interface RecapPhotoPickerModalProps {
  open: boolean;
  photos: RecapPhotoCandidate[];
  slots: RecapPickerSlot[];
  activeSlotIdx: number;
  onChangeActiveSlot: (slotIdx: number) => void;
  onSelectPhoto: (slotIdx: number, photoIdx: number) => void;
  onClose: () => void;
}

type OrientationFilter = 'all' | 'landscape' | 'portrait';

const MONTHS_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
const MONTHS_SHORT_GEN = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const PAGE_SIZE = 60;

function getPhotoMonth(takenAt: string | null): number | null {
  if (!takenAt || takenAt.length < 7) return null;
  const m = Number(takenAt.slice(5, 7)) - 1;
  return Number.isInteger(m) && m >= 0 && m < 12 ? m : null;
}

function formatShortDate(takenAt: string | null): string | null {
  if (!takenAt || takenAt.length < 10) return null;
  const m = Number(takenAt.slice(5, 7)) - 1;
  const d = Number(takenAt.slice(8, 10));
  if (!Number.isInteger(m) || m < 0 || m > 11 || !Number.isInteger(d) || d < 1 || d > 31) return null;
  return `${d} ${MONTHS_SHORT_GEN[m]}`;
}

export function RecapPhotoPickerModal({
  open,
  photos,
  slots,
  activeSlotIdx,
  onChangeActiveSlot,
  onSelectPhoto,
  onClose,
}: RecapPhotoPickerModalProps) {
  const [orientation, setOrientation] = useState<OrientationFilter>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Reset filters & pagination only when opening fresh or when photo pool changes
  useEffect(() => {
    if (!open) return;
    setOrientation('all');
    setSelectedMonth(null);
    setLimit(PAGE_SIZE);
  }, [open, photos]);

  // Reset pagination & scroll to top when filter changes
  useEffect(() => {
    setLimit(PAGE_SIZE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [orientation, selectedMonth]);

  // Lock body scroll while open (restores previous value cleanly if opened atop another modal)
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Capture Escape before parent modals so only this picker closes
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const { landscapeCount, portraitCount, monthCounts } = useMemo(() => {
    let land = 0;
    let port = 0;
    const months = new Map<number, number>();
    for (const p of photos) {
      if (p.width >= p.height) land += 1;
      else port += 1;
      const m = getPhotoMonth(p.takenAt);
      if (m !== null) months.set(m, (months.get(m) || 0) + 1);
    }
    const sortedMonths = Array.from(months.entries()).sort((a, b) => a[0] - b[0]);
    return { landscapeCount: land, portraitCount: port, monthCounts: sortedMonths };
  }, [photos]);

  const filteredEntries = useMemo(() => {
    const out: Array<{ photo: RecapPhotoCandidate; origIdx: number }> = [];
    for (let i = 0; i < photos.length; i += 1) {
      const p = photos[i];
      if (orientation === 'landscape' && p.width < p.height) continue;
      if (orientation === 'portrait' && p.width >= p.height) continue;
      if (selectedMonth !== null && getPhotoMonth(p.takenAt) !== selectedMonth) continue;
      out.push({ photo: p, origIdx: i });
    }
    return out;
  }, [photos, orientation, selectedMonth]);

  const slotUsageMap = useMemo(() => {
    const map = new Map<number, number[]>();
    slots.forEach((s, slotIdx) => {
      const list = map.get(s.idx);
      if (list) list.push(slotIdx);
      else map.set(s.idx, [slotIdx]);
    });
    return map;
  }, [slots]);

  if (!open) return null;

  const isMultiSlot = slots.length > 1;
  const activeSlot = slots[activeSlotIdx] || slots[0];
  const hasBothOrientations = landscapeCount > 0 && portraitCount > 0;
  const hasMultipleMonths = monthCounts.length >= 2;

  const pillActive = {
    backgroundColor: 'var(--md-primary)',
    color: 'var(--md-on-primary)',
  };
  const pillIdle = {
    backgroundColor: 'var(--md-surface-container-highest)',
    color: 'var(--text)',
  };
  const tonalBtn = {
    backgroundColor: 'var(--md-secondary-container)',
    color: 'var(--md-on-secondary-container)',
  };

  const handlePickRandomFiltered = () => {
    if (filteredEntries.length === 0) return;
    const currentIdx = activeSlot?.idx ?? -1;
    const candidates =
      filteredEntries.length > 1
        ? filteredEntries.filter((e) => e.origIdx !== currentIdx)
        : filteredEntries;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen) {
      onSelectPhoto(activeSlotIdx, chosen.origIdx);
    }
  };

  const handleTileClick = (origIdx: number) => {
    onSelectPhoto(activeSlotIdx, origIdx);
    if (!isMultiSlot) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end md:items-center justify-center p-0 md:p-5 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Выбор кадра для карточки"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[1060px] h-[92dvh] md:h-[86vh] rounded-t-[28px] md:rounded-[28px] shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--md-surface-container-high)',
          color: 'var(--text)',
        }}
      >
        {/* Top Header */}
        <div
          className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <h3 className="font-brand text-[17px] sm:text-[19px] truncate">
              {isMultiSlot ? 'Выбор кадров' : activeSlot?.label || 'Выбор кадра'}
            </h3>
            <p className="text-xs truncate" style={{ color: 'var(--text-2)' }}>
              {isMultiSlot
                ? `Сейчас выбран слот «${activeSlot?.label || ''}» · можно переключать слоты сверху, окно не закроется`
                : `Нажмите на фото, чтобы поставить его на карточку · всего ${photos.length}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={handlePickRandomFiltered}
              className="h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              style={tonalBtn}
            >
              <RefreshCw className="w-4 h-4" />
              <span className="hidden sm:inline">Случайный</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть выбор кадров"
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              style={{ color: 'var(--text-2)' }}
            >
              <Icon name="close" size={20} />
            </button>
          </div>
        </div>

        {/* Multi-Slot Switcher Strip */}
        {isMultiSlot && (
          <div
            className="px-4 sm:px-6 py-2.5 flex gap-2 overflow-x-auto shrink-0 border-b"
            style={{
              backgroundColor: 'var(--md-surface-container)',
              borderColor: 'var(--border)',
            }}
          >
            {slots.map((slot, sIdx) => {
              const p = photos[slot.idx] || photos[0];
              const isActive = sIdx === activeSlotIdx;
              return (
                <button
                  key={`${slot.label}-${sIdx}`}
                  type="button"
                  onClick={() => onChangeActiveSlot(sIdx)}
                  className="shrink-0 flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-2xl text-left cursor-pointer transition-colors"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--md-primary)',
                          color: 'var(--md-on-primary)',
                        }
                      : {
                          backgroundColor: 'var(--md-surface-container-highest)',
                          color: 'var(--text)',
                        }
                  }
                >
                  <span
                    className="w-10 h-10 rounded-xl overflow-hidden shrink-0 relative"
                    style={{ backgroundColor: 'var(--md-surface-container)' }}
                  >
                    {p && <img src={p.thumbUrl} alt="" className="w-full h-full object-cover block" />}
                    <span
                      className="absolute left-1 top-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums"
                      style={{
                        backgroundColor: isActive ? 'var(--md-on-primary)' : 'rgba(14,21,19,0.78)',
                        color: isActive ? 'var(--md-primary)' : '#ffffff',
                      }}
                    >
                      {sIdx + 1}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight whitespace-nowrap">
                      {slot.label}
                    </span>
                    <span className="block text-[11px] opacity-80 tabular-nums mt-0.5">
                      #{slot.idx + 1}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Filter Bar: Orientation + Months */}
        {(hasBothOrientations || hasMultipleMonths) && (
          <div
            className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-2 shrink-0 border-b"
            style={{ borderColor: 'var(--border)' }}
          >
            {hasBothOrientations && (
              <div
                className="inline-flex p-0.5 rounded-full gap-0.5 shrink-0"
                style={{ backgroundColor: 'var(--md-surface-container-highest)' }}
                role="group"
                aria-label="Ориентация кадра"
              >
                {(
                  [
                    ['all', `Все (${photos.length})`],
                    ['landscape', `Горизонтальные (${landscapeCount})`],
                    ['portrait', `Вертикальные (${portraitCount})`],
                  ] as Array<[OrientationFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setOrientation(key)}
                    className="h-8 px-3 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap transition-colors"
                    style={orientation === key ? pillActive : { color: 'var(--text-2)' }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {hasMultipleMonths && (
              <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 flex-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonth(null)}
                  className="shrink-0 h-8 px-3 rounded-full text-xs font-medium cursor-pointer"
                  style={selectedMonth === null ? tonalBtn : pillIdle}
                >
                  Все месяцы
                </button>
                {monthCounts.map(([m, cnt]) => {
                  const active = selectedMonth === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSelectedMonth(active ? null : m)}
                      className="shrink-0 h-8 px-3 rounded-full text-xs font-medium cursor-pointer tabular-nums"
                      style={active ? tonalBtn : pillIdle}
                    >
                      {MONTHS_SHORT[m]} · {cnt}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Large Thumbnail Gallery Grid */}
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (
              limit < filteredEntries.length &&
              el.scrollTop + el.clientHeight >= el.scrollHeight - 280
            ) {
              setLimit((n) => Math.min(filteredEntries.length, n + PAGE_SIZE));
            }
          }}
          className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5"
          style={{ backgroundColor: 'var(--md-surface-container-low)' }}
        >
          {filteredEntries.length === 0 ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center gap-3">
              <div className="text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                Нет кадров по выбранным фильтрам
              </div>
              <button
                type="button"
                onClick={() => {
                  setOrientation('all');
                  setSelectedMonth(null);
                }}
                className="h-9 px-4 rounded-full text-xs font-medium cursor-pointer"
                style={tonalBtn}
              >
                Сбросить фильтры
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
                {filteredEntries.slice(0, limit).map(({ photo, origIdx }) => {
                  const usedInSlots = slotUsageMap.get(origIdx) || [];
                  const isCurrentSlot = usedInSlots.includes(activeSlotIdx);
                  const otherSlots = usedInSlots.filter((s) => s !== activeSlotIdx);
                  const shortDate = formatShortDate(photo.takenAt);
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => handleTileClick(origIdx)}
                      aria-label={`Выбрать кадр #${origIdx + 1}`}
                      className="group relative aspect-[4/3] rounded-2xl overflow-hidden cursor-pointer text-left transition-transform duration-150 active:scale-[0.98]"
                      style={{
                        backgroundColor: 'var(--md-surface-container-highest)',
                        outline: isCurrentSlot
                          ? '3px solid var(--md-primary)'
                          : otherSlots.length > 0
                            ? '2px solid var(--md-secondary)'
                            : 'none',
                        outlineOffset: isCurrentSlot ? '-3px' : '-2px',
                      }}
                    >
                      <img
                        src={photo.thumbUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover object-[50%_30%] block transition-transform duration-300 group-hover:scale-[1.04]"
                      />

                      {/* Subtle bottom gradient for date legibility */}
                      <span
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-10"
                        style={{
                          background:
                            'linear-gradient(to top, rgba(10, 16, 14, 0.72), rgba(10, 16, 14, 0))',
                        }}
                      />

                      {/* Slot badges top-left */}
                      {(isCurrentSlot || otherSlots.length > 0) && (
                        <span className="absolute left-2 top-2 flex flex-wrap gap-1">
                          {isCurrentSlot && (
                            <span
                              className="h-6 px-2 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shadow"
                              style={{
                                backgroundColor: 'var(--md-primary)',
                                color: 'var(--md-on-primary)',
                              }}
                            >
                              <Icon name="check" size={13} />
                              <span>{isMultiSlot ? `Слот ${activeSlotIdx + 1}` : 'Выбрано'}</span>
                            </span>
                          )}
                          {otherSlots.map((s) => (
                            <span
                              key={s}
                              className="h-6 px-2 rounded-full text-[11px] font-semibold inline-flex items-center shadow"
                              style={{
                                backgroundColor: 'rgba(14, 21, 19, 0.82)',
                                color: '#eef5f2',
                              }}
                            >
                              Слот {s + 1}
                            </span>
                          ))}
                        </span>
                      )}

                      {/* Index + date footer inside tile */}
                      <span className="pointer-events-none absolute inset-x-2 bottom-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-white/95 tabular-nums">
                        <span className="opacity-85">#{origIdx + 1}</span>
                        {shortDate && <span>{shortDate}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>

              {limit < filteredEntries.length && (
                <div className="flex justify-center pt-5 pb-2">
                  <button
                    type="button"
                    onClick={() => setLimit((n) => Math.min(filteredEntries.length, n + PAGE_SIZE * 2))}
                    className="h-10 px-5 rounded-full text-xs font-medium cursor-pointer"
                    style={tonalBtn}
                  >
                    Показать ещё ({filteredEntries.length - limit} осталось)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Action Footer */}
        <div
          className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0 border-t"
          style={{
            backgroundColor: 'var(--md-surface-container-high)',
            borderColor: 'var(--border)',
          }}
        >
          <span className="text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
            {filteredEntries.length === photos.length
              ? `Всего кадров: ${photos.length}`
              : `Показано по фильтру: ${filteredEntries.length} из ${photos.length}`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-6 rounded-full text-sm font-medium cursor-pointer"
            style={pillActive}
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}
