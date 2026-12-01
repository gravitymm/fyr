import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Heart, ImageOff, MapPin } from 'lucide-react';
import type { Photo } from '../../shared/types';

export type GroupMode = 'day' | 'month' | 'flat';

interface PhotoGridProps {
  photos: Photo[];
  loading: boolean;
  isOwner: boolean;
  canSelect?: boolean;
  showExifOverlay: boolean;
  groupMode: GroupMode;
  selectedIds: Set<string>;
  selectionMode: boolean;
  onOpenPhoto: (photo: Photo) => void;
  onToggleSelect: (photo: Photo, shiftKey: boolean) => void;
  onToggleSelectGroup?: (groupPhotos: Photo[]) => void;
  onToggleFavorite: (photo: Photo) => void;
  emptyTitle: string;
  emptySubtitle: string;
}

interface LayoutRow {
  height: number;
  items: Array<{ photo: Photo; width: number; height: number }>;
}

const GAP = 4;

function getPhotoAspect(photo: Photo): number {
  if (photo.width > 0 && photo.height > 0) {
    return Math.min(3, Math.max(0.45, photo.width / photo.height));
  }
  return 4 / 3;
}

function buildJustifiedRows(list: Photo[], containerWidth: number): LayoutRow[] {
  if (list.length === 0) return [];
  const safeWidth = Math.max(220, Math.floor(containerWidth));
  const isMobile = safeWidth < 520;
  const targetHeight = isMobile ? 156 : safeWidth < 900 ? 205 : 250;
  const minComfortHeight = isMobile ? 105 : 135;
  const maxItemsPerRow = isMobile ? 3 : safeWidth < 900 ? 4 : 7;

  const rows: LayoutRow[] = [];
  let current: Array<{ photo: Photo; aspect: number }> = [];
  let aspectSum = 0;

  function flushRow(entries: Array<{ photo: Photo; aspect: number }>, sumAspect: number, justify: boolean) {
    const totalGap = GAP * (entries.length - 1);
    const available = Math.max(1, safeWidth - totalGap);
    const exactHeight = available / sumAspect;

    if (justify) {
      // Never clamp UP above exactHeight — guarantees row width <= safeWidth!
      const height = Math.round(Math.min(targetHeight * 1.45, exactHeight));
      const rawWidths = entries.map((e) => e.aspect * (available / sumAspect));
      const floored = rawWidths.map((w) => Math.max(1, Math.floor(w)));
      let rem = available - floored.reduce((acc, w) => acc + w, 0);
      for (let i = 0; i < floored.length && rem > 0; i += 1) {
        floored[i] += 1;
        rem -= 1;
      }
      rows.push({
        height,
        items: entries.map((entry, idx) => ({
          photo: entry.photo,
          width: floored[idx],
          height,
        })),
      });
    } else {
      const height = Math.round(Math.min(targetHeight, exactHeight));
      const widths = entries.map((e) => Math.max(1, Math.floor(e.aspect * height)));
      const used = widths.reduce((acc, w) => acc + w, 0);
      // Guard against any rounding overflow on narrow screens
      if (used > available && widths.length > 0) {
        widths[widths.length - 1] = Math.max(1, widths[widths.length - 1] - (used - available));
      }
      rows.push({
        height,
        items: entries.map((entry, idx) => ({
          photo: entry.photo,
          width: widths[idx],
          height,
        })),
      });
    }
  }

  for (const photo of list) {
    const aspect = getPhotoAspect(photo);

    if (current.length > 0) {
      const nextCount = current.length + 1;
      const nextGap = GAP * (nextCount - 1);
      const nextHeight = (safeWidth - nextGap) / (aspectSum + aspect);
      const curFill = (aspectSum * targetHeight + GAP * (current.length - 1)) / safeWidth;

      if (current.length >= maxItemsPerRow || (nextHeight < minComfortHeight && curFill >= 0.58)) {
        flushRow(current, aspectSum, true);
        current = [];
        aspectSum = 0;
      }
    }

    current.push({ photo, aspect });
    aspectSum += aspect;

    const totalGap = GAP * (current.length - 1);
    if (aspectSum * targetHeight + totalGap >= safeWidth) {
      flushRow(current, aspectSum, true);
      current = [];
      aspectSum = 0;
    }
  }

  if (current.length > 0) {
    const totalGap = GAP * (current.length - 1);
    const fillRatio = (aspectSum * targetHeight + totalGap) / safeWidth;
    flushRow(current, aspectSum, fillRatio > 0.72);
  }

  return rows;
}

function formatGroupLabel(iso: string | null, mode: GroupMode): string {
  if (mode === 'flat') return '';
  if (!iso) return 'Без даты';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Без даты';

  if (mode === 'day') {
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d);
  }

  const label = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(d);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function PhotoGrid({
  photos,
  loading,
  isOwner,
  canSelect = true,
  showExifOverlay,
  groupMode,
  selectedIds,
  selectionMode,
  onOpenPhoto,
  onToggleSelect,
  onToggleSelectGroup,
  onToggleFavorite,
  emptyTitle,
  emptySubtitle,
}: PhotoGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(220, window.innerWidth - 32) : 1120
  );

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setContainerWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, photos.length]);

  const groups = useMemo(() => {
    if (groupMode === 'flat') {
      return [['', photos] as [string, Photo[]]];
    }
    const map = new Map<string, Photo[]>();
    for (const photo of photos) {
      const key = formatGroupLabel(photo.takenAt || photo.createdAt, groupMode);
      const list = map.get(key) || [];
      list.push(photo);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [photos, groupMode]);

  const laidOutGroups = useMemo(
    () =>
      groups.map(([label, list]) => ({
        label,
        list,
        count: list.length,
        rows: buildJustifiedRows(list, containerWidth),
      })),
    [groups, containerWidth]
  );

  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="h-52 rounded-xl border animate-pulse"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
            }}
          />
        ))}
      </div>
    );
  }

  if (photos.length === 0) {
    return (
      <div
        className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center justify-center text-center gap-2.5"
        style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
      >
        <div
          className="w-11 h-11 rounded-2xl border flex items-center justify-center"
          style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
        >
          <ImageOff className="w-5 h-5" style={{ color: 'var(--muted)' }} />
        </div>
        <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
          {emptyTitle}
        </div>
        {emptySubtitle && (
          <div className="text-xs max-w-sm" style={{ color: 'var(--muted)' }}>
            {emptySubtitle}
          </div>
        )}
      </div>
    );
  }

  const anySelected = selectionMode || selectedIds.size > 0;

  return (
    <div ref={containerRef} className="space-y-6 w-full min-w-0 overflow-x-hidden">
      {laidOutGroups.map(({ label, list, count, rows }) => {
        const allInGroupSelected = list.length > 0 && list.every((p) => selectedIds.has(p.id));
        const someInGroupSelected = !allInGroupSelected && list.some((p) => selectedIds.has(p.id));

        return (
          <section key={label || 'all'} className="space-y-2.5 group/section">
            {label && (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {canSelect && onToggleSelectGroup && (
                    <button
                      type="button"
                      onClick={() => onToggleSelectGroup(list)}
                      aria-label={allInGroupSelected ? `Снять выделение за ${label}` : `Выбрать все за ${label}`}
                      aria-pressed={allInGroupSelected}
                      title={allInGroupSelected ? 'Снять выделение за день' : 'Выбрать все за день'}
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
                        allInGroupSelected || someInGroupSelected || anySelected
                          ? 'opacity-100'
                          : 'opacity-45 hover:opacity-100 group-hover/section:opacity-100'
                      }`}
                      style={
                        allInGroupSelected
                          ? {
                              backgroundColor: 'var(--accent)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent-fg)',
                            }
                          : {
                              backgroundColor: someInGroupSelected ? 'var(--accent-soft)' : 'transparent',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text)',
                            }
                      }
                    >
                      {allInGroupSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                      {someInGroupSelected && (
                        <span className="w-2 h-0.5 rounded-full" style={{ backgroundColor: 'var(--text)' }} />
                      )}
                    </button>
                  )}
                  <h2 className="text-xs font-medium tracking-wide" style={{ color: 'var(--text-secondary)' }}>
                    {label}
                  </h2>
                </div>
                <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                  {count}
                </span>
              </div>
            )}

            <div className="flex flex-col" style={{ gap: `${GAP}px` }}>
              {rows.map((row, rowIdx) => (
                <div key={rowIdx} className="flex items-stretch" style={{ gap: `${GAP}px` }}>
                  {row.items.map(({ photo, width, height }) => {
                    const exifBits = [photo.focalLength, photo.aperture, photo.iso ? `ISO ${photo.iso}` : null].filter(
                      Boolean
                    );
                    const isSelected = selectedIds.has(photo.id);

                    return (
                      <article
                        key={photo.id}
                        className={`group relative rounded-xl overflow-hidden transition-all duration-200 cursor-pointer shrink-0 ${
                          photo.isPrivate ? 'border-2' : 'border'
                        }`}
                        style={{
                          width: `${width}px`,
                          height: `${height}px`,
                          backgroundColor: 'var(--surface)',
                          borderColor: isSelected
                            ? 'var(--accent)'
                            : photo.isPrivate
                              ? 'var(--private-border)'
                              : 'var(--border)',
                          boxShadow: isSelected ? '0 0 0 2px var(--accent-soft)' : undefined,
                        }}
                        onClick={(e) => {
                          if (canSelect && (anySelected || e.shiftKey || e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            onToggleSelect(photo, e.shiftKey);
                          } else {
                            onOpenPhoto(photo);
                          }
                        }}
                      >
                        <img
                          src={photo.thumbUrl}
                          alt={photo.title}
                          loading="lazy"
                          decoding="async"
                          className={`w-full h-full object-cover block transition-transform duration-300 ${
                            isSelected ? 'scale-[0.96] rounded-lg' : 'group-hover:scale-[1.02]'
                          }`}
                        />

                        {/* Top overlay controls */}
                        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                          {canSelect ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSelect(photo, e.shiftKey);
                              }}
                              aria-label={isSelected ? 'Снять выделение' : 'Выбрать фото'}
                              aria-pressed={isSelected}
                              className={`pointer-events-auto w-6 h-6 rounded-full border flex items-center justify-center transition-opacity cursor-pointer ${
                                isSelected || anySelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: 'var(--accent)',
                                      borderColor: 'var(--accent)',
                                      color: 'var(--accent-fg)',
                                    }
                                  : {
                                      backgroundColor: 'rgba(11, 15, 23, 0.72)',
                                      borderColor: 'rgba(255, 255, 255, 0.55)',
                                      color: '#ffffff',
                                    }
                              }
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                            </button>
                          ) : (
                            <span />
                          )}

                          {isOwner ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFavorite(photo);
                              }}
                              title={photo.isFavorite ? 'Убрать лайк' : 'Лайк'}
                              className={`pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                                photo.isFavorite ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              }`}
                              style={{
                                backgroundColor: 'rgba(12, 12, 14, 0.72)',
                                color: photo.isFavorite ? '#f43f5e' : '#d4d4d8',
                              }}
                            >
                              <Heart className="w-3.5 h-3.5" fill={photo.isFavorite ? 'currentColor' : 'none'} />
                            </button>
                          ) : photo.isFavorite ? (
                            <span
                              className="w-6 h-6 rounded-full flex items-center justify-center"
                              style={{ backgroundColor: 'rgba(12, 12, 14, 0.68)', color: '#f43f5e' }}
                            >
                              <Heart className="w-3 h-3" fill="currentColor" />
                            </span>
                          ) : null}
                        </div>

                        {/* Bottom gradient metadata */}
                        <div
                          className={`absolute inset-x-0 bottom-0 px-2.5 py-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent transition-opacity duration-200 ${
                            showExifOverlay ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <div className="flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-white truncate">{photo.title}</div>
                              {(photo.place || photo.albumName) && (
                                <div className="flex items-center gap-1.5 text-[11px] text-zinc-300 truncate mt-0.5">
                                  {photo.place && (
                                    <span className="inline-flex items-center gap-0.5 truncate">
                                      <MapPin className="w-2.5 h-2.5 shrink-0" />
                                      {photo.place}
                                    </span>
                                  )}
                                  {photo.place && photo.albumName && <span className="opacity-50">/</span>}
                                  {photo.albumName && <span className="truncate">{photo.albumName}</span>}
                                </div>
                              )}
                            </div>
                            {exifBits.length > 0 && (
                              <div className="text-[10px] font-mono text-zinc-300 shrink-0 text-right">
                                {exifBits.slice(0, 2).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
