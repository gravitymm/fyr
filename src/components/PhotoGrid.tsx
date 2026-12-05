import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Heart, ImageOff, Loader2, Lock, ThumbsUp } from 'lucide-react';
import { hasOpenModalDialog, isEditableTarget } from '../utils/keyboard';
import { TimelineScrubber, type TimelineStop } from './TimelineScrubber';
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
  onToggleLike?: (photo: Photo) => void;
  emptyTitle: string;
  emptySubtitle: string;
}

interface LayoutRow {
  height: number;
  items: Array<{ photo: Photo; width: number; height: number }>;
}

const GAP = 6;

function getPhotoAspect(photo: Photo): number {
  if (photo.width > 0 && photo.height > 0) {
    return Math.min(2.8, Math.max(0.45, photo.width / photo.height));
  }
  return 4 / 3;
}

function buildJustifiedRows(list: Photo[], containerWidth: number): LayoutRow[] {
  if (list.length === 0) return [];
  const safeWidth = Math.max(220, Math.floor(containerWidth));
  const isMobile = safeWidth < 520;
  const targetHeight = isMobile ? 156 : safeWidth < 900 ? 198 : 230;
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
      const height = Math.round(Math.min(targetHeight * 1.4, exactHeight));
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

interface PhotoTileProps {
  photo: Photo;
  width: number;
  height: number;
  isSelected: boolean;
  isFocused: boolean;
  isOwner: boolean;
  canSelect: boolean;
  showExifOverlay: boolean;
  anySelectedRef: React.MutableRefObject<boolean>;
  onOpenPhoto: (photo: Photo) => void;
  onToggleSelect: (photo: Photo, shiftKey: boolean) => void;
  onToggleFavorite: (photo: Photo) => void;
  onToggleLike?: (photo: Photo) => void;
}

const PhotoTile = memo(function PhotoTile({
  photo,
  width,
  height,
  isSelected,
  isFocused,
  isOwner,
  canSelect,
  showExifOverlay,
  anySelectedRef,
  onOpenPhoto,
  onToggleSelect,
  onToggleFavorite,
  onToggleLike,
}: PhotoTileProps) {
  const [loaded, setLoaded] = useState(false);

  const exifText = showExifOverlay
    ? [
        photo.focalLength,
        photo.aperture,
        photo.shutterSpeed,
        photo.iso ? `ISO ${photo.iso}` : null,
      ]
        .filter(Boolean)
        .join(' · ') || photo.camera || ''
    : '';

  return (
    <article
      data-photo-id={photo.id}
      className={`fyr-photo-tile group/tile relative rounded-[6px] overflow-hidden select-none cursor-pointer shrink-0 transition-[padding,box-shadow] duration-150 ${
        isSelected ? 'p-[7px]' : 'p-0'
      }`}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface-2)',
        boxShadow: isFocused
          ? '0 0 0 2.5px var(--accent), 0 0 18px var(--accent-soft)'
          : isSelected
            ? 'inset 0 0 0 2px var(--accent)'
            : photo.isPrivate
              ? 'inset 0 0 0 1.5px var(--private-border)'
              : undefined,
        zIndex: isFocused ? 5 : undefined,
      }}
      onClick={(e) => {
        if (canSelect && (anySelectedRef.current || e.shiftKey || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          onToggleSelect(photo, e.shiftKey);
        } else {
          onOpenPhoto(photo);
        }
      }}
    >
      {!loaded && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <Loader2
            className="w-5 h-5 animate-spin opacity-55"
            style={{ color: 'var(--muted)' }}
          />
        </div>
      )}

      <img
        ref={(el) => {
          if (el && el.complete && el.naturalWidth > 0 && !loaded) {
            setLoaded(true);
          }
        }}
        src={photo.thumbUrl}
        alt={photo.title}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={`w-full h-full object-cover block transition-[transform,opacity,filter] duration-300 ease-out ${
          loaded ? 'opacity-100' : 'opacity-0'
        } ${isSelected ? 'rounded-[4px]' : 'group-hover/tile:scale-[1.03] group-hover/tile:brightness-[1.04]'}`}
      />

      {/* Top subtle scrim on hover / selection (CSS-driven via .fyr-selecting so 0 sibling re-renders!) */}
      <div
        className={`fyr-sel-scrim pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/45 to-transparent transition-opacity duration-100 ${
          isSelected ? 'opacity-100' : 'opacity-0 group-hover/tile:opacity-100'
        }`}
      />

      {/* Top-left selection circle */}
      {canSelect && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(photo, e.shiftKey);
          }}
          aria-label={isSelected ? 'Снять выделение' : 'Выбрать фото'}
          aria-pressed={isSelected}
          className={`fyr-sel-circle absolute top-2.5 left-2.5 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-opacity duration-100 cursor-pointer ${
            isSelected
              ? 'opacity-100 scale-100'
              : 'opacity-0 scale-90 group-hover/tile:opacity-100 group-hover/tile:scale-100'
          }`}
          style={
            isSelected
              ? {
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: '#fff',
                }
              : {
                  backgroundColor: 'rgba(0, 0, 0, 0.28)',
                  borderColor: 'rgba(255, 255, 255, 0.88)',
                  color: '#ffffff',
                }
          }
        >
          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </button>
      )}

      {/* Top-right indicators: private lock + clean larger heart (no circle) */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
        {photo.isPrivate && (
          <Lock className="w-4 h-4 text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
        )}

        {isOwner ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(photo);
            }}
            title={photo.isFavorite ? 'Убрать из избранного' : 'В избранное'}
            aria-label="Избранное"
            className={`flex items-center justify-center transition-opacity duration-100 cursor-pointer hover:scale-110 ${
              photo.isFavorite
                ? 'opacity-100 text-rose-500'
                : 'opacity-0 group-hover/tile:opacity-100 text-white/95 hover:text-rose-400'
            }`}
          >
            <Heart
              className="w-5 h-5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
              fill={photo.isFavorite ? 'currentColor' : 'none'}
            />
          </button>
        ) : photo.isFavorite ? (
          <Heart
            className="w-5 h-5 text-rose-500 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
            fill="currentColor"
          />
        ) : null}
      </div>

      {/* Bottom-right guest/community like pill */}
      {onToggleLike && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleLike(photo);
          }}
          title={photo.likedByMe ? 'Убрать лайк' : 'Нравится'}
          aria-label="Нравится"
          aria-pressed={photo.likedByMe}
          className={`absolute right-2 ${
            exifText ? 'bottom-7' : 'bottom-2'
          } inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium backdrop-blur-md border transition-all duration-150 cursor-pointer ${
            photo.likedByMe || photo.likesCount > 0
              ? 'opacity-100'
              : 'opacity-0 group-hover/tile:opacity-100 focus:opacity-100'
          }`}
          style={
            photo.likedByMe
              ? {
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }
              : {
                  backgroundColor: 'rgba(0, 0, 0, 0.56)',
                  borderColor: 'rgba(255, 255, 255, 0.16)',
                  color: '#ffffff',
                }
          }
        >
          <ThumbsUp
            key={photo.likedByMe ? 'liked' : 'idle'}
            className={`w-3 h-3 ${photo.likedByMe ? 'fyr-pop' : ''}`}
            fill={photo.likedByMe ? 'currentColor' : 'none'}
          />
          {photo.likesCount > 0 && <span className="tabular-nums leading-none">{photo.likesCount}</span>}
        </button>
      )}

      {exifText && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent text-[10px] font-mono text-white/90 truncate">
          {exifText}
        </div>
      )}
    </article>
  );
});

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
  onToggleLike,
  emptyTitle,
  emptySubtitle,
}: PhotoGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(220, window.innerWidth - 32) : 1120
  );

  const anySelected = selectionMode || selectedIds.size > 0;
  const anySelectedRef = useRef(anySelected);
  anySelectedRef.current = anySelected;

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
        rows: buildJustifiedRows(list, containerWidth),
      })),
    [groups, containerWidth]
  );

  // Exact timeline stops computed deterministically from justified row heights (works even with content-visibility: auto!)
  const { timelineStops, totalGridHeight } = useMemo(() => {
    const stops: TimelineStop[] = [];
    let y = 0;
    const SECTION_GAP = 28; // space-y-7
    const HEADER_H = 34; // date heading + space-y-2.5

    for (let gi = 0; gi < laidOutGroups.length; gi += 1) {
      const g = laidOutGroups[gi];
      const rowsHeight = g.rows.reduce((acc, r, ri) => acc + r.height + (ri > 0 ? GAP : 0), 0);
      const sectionHeight = (g.label ? HEADER_H : 0) + rowsHeight;

      const sampleIso = g.list[0]?.takenAt || g.list[0]?.createdAt || null;
      const sampleDate = sampleIso ? new Date(sampleIso) : null;
      const validDate = sampleDate && !Number.isNaN(sampleDate.getTime()) ? sampleDate : null;
      const year = validDate ? String(validDate.getFullYear()) : '';
      const monthKey = validDate
        ? `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, '0')}`
        : '';
      const shortLabel = validDate
        ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(validDate)
        : g.label || 'Без даты';

      stops.push({
        key: `${gi}-${g.label}`,
        label: g.label || shortLabel,
        shortLabel,
        year,
        monthKey,
        topOffset: y,
        height: sectionHeight,
        count: g.list.length,
      });

      y += sectionHeight + (gi < laidOutGroups.length - 1 ? SECTION_GAP : 0);
    }

    return { timelineStops: stops, totalGridHeight: y };
  }, [laidOutGroups]);

  // Keyboard cursor navigation across justified rows (Arrows, Enter, Space, L, F)
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const flatRows = useMemo(() => {
    const out: Array<Array<{ photo: Photo; centerX: number }>> = [];
    for (const g of laidOutGroups) {
      for (const r of g.rows) {
        let x = 0;
        const rowCells: Array<{ photo: Photo; centerX: number }> = [];
        for (const item of r.items) {
          rowCells.push({ photo: item.photo, centerX: x + item.width / 2 });
          x += item.width + GAP;
        }
        if (rowCells.length > 0) out.push(rowCells);
      }
    }
    return out;
  }, [laidOutGroups]);

  useEffect(() => {
    if (!focusedId) return;
    if (!photos.some((p) => p.id === focusedId)) {
      setFocusedId(null);
    }
  }, [photos, focusedId]);

  useEffect(() => {
    if (!focusedId) return;
    const el = containerRef.current?.querySelector(`[data-photo-id="${CSS.escape(focusedId)}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [focusedId]);

  useEffect(() => {
    if (loading || photos.length === 0) return;

    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target) || hasOpenModalDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const isNavKey =
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown';

      if (isNavKey) {
        if (flatRows.length === 0) return;
        e.preventDefault();

        if (!focusedId) {
          setFocusedId(flatRows[0][0].photo.id);
          return;
        }

        let rIdx = -1;
        let cIdx = -1;
        for (let r = 0; r < flatRows.length; r += 1) {
          const idx = flatRows[r].findIndex((cell) => cell.photo.id === focusedId);
          if (idx >= 0) {
            rIdx = r;
            cIdx = idx;
            break;
          }
        }
        if (rIdx < 0) {
          setFocusedId(flatRows[0][0].photo.id);
          return;
        }

        if (e.key === 'ArrowRight') {
          if (cIdx + 1 < flatRows[rIdx].length) {
            setFocusedId(flatRows[rIdx][cIdx + 1].photo.id);
          } else if (rIdx + 1 < flatRows.length) {
            setFocusedId(flatRows[rIdx + 1][0].photo.id);
          }
        } else if (e.key === 'ArrowLeft') {
          if (cIdx > 0) {
            setFocusedId(flatRows[rIdx][cIdx - 1].photo.id);
          } else if (rIdx > 0) {
            const prevRow = flatRows[rIdx - 1];
            setFocusedId(prevRow[prevRow.length - 1].photo.id);
          }
        } else if (e.key === 'ArrowDown' && rIdx + 1 < flatRows.length) {
          const curX = flatRows[rIdx][cIdx].centerX;
          const nextRow = flatRows[rIdx + 1];
          let best = nextRow[0];
          let bestDist = Math.abs(best.centerX - curX);
          for (const cell of nextRow) {
            const d = Math.abs(cell.centerX - curX);
            if (d < bestDist) {
              bestDist = d;
              best = cell;
            }
          }
          setFocusedId(best.photo.id);
        } else if (e.key === 'ArrowUp' && rIdx > 0) {
          const curX = flatRows[rIdx][cIdx].centerX;
          const prevRow = flatRows[rIdx - 1];
          let best = prevRow[0];
          let bestDist = Math.abs(best.centerX - curX);
          for (const cell of prevRow) {
            const d = Math.abs(cell.centerX - curX);
            if (d < bestDist) {
              bestDist = d;
              best = cell;
            }
          }
          setFocusedId(best.photo.id);
        }
        return;
      }

      if (!focusedId) return;
      const focusedPhoto = photos.find((p) => p.id === focusedId);
      if (!focusedPhoto) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        onOpenPhoto(focusedPhoto);
      } else if (e.code === 'Space' && canSelect) {
        e.preventDefault();
        onToggleSelect(focusedPhoto, e.shiftKey);
      } else if (e.code === 'KeyL' && onToggleLike) {
        e.preventDefault();
        onToggleLike(focusedPhoto);
      } else if (e.code === 'KeyF' && isOwner) {
        e.preventDefault();
        onToggleFavorite(focusedPhoto);
      } else if (e.key === 'Escape') {
        setFocusedId(null);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loading, photos, flatRows, focusedId, canSelect, isOwner, onOpenPhoto, onToggleSelect, onToggleLike, onToggleFavorite]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="h-52 rounded-xl border fyr-shimmer"
            style={{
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

  return (
    <div className="w-full min-w-0 md:pr-2">
      <div
        ref={containerRef}
        onPointerDown={() => {
          if (focusedId) setFocusedId(null);
        }}
        className={`space-y-7 w-full min-w-0 overflow-x-hidden ${anySelected ? 'fyr-selecting' : ''}`}
      >
      {laidOutGroups.map(({ label, list, rows }) => {
        const allInGroupSelected = list.length > 0 && list.every((p) => selectedIds.has(p.id));
        const someInGroupSelected = !allInGroupSelected && list.some((p) => selectedIds.has(p.id));
        const showCircle = allInGroupSelected || someInGroupSelected || anySelected;

        return (
          <section key={label || 'all'} className="space-y-2.5">
            {label && (
              <div className="flex items-center select-none">
                {canSelect && onToggleSelectGroup ? (
                  <button
                    type="button"
                    onClick={() => onToggleSelectGroup(list)}
                    aria-label={allInGroupSelected ? `Снять выделение за ${label}` : `Выбрать все за ${label}`}
                    aria-pressed={allInGroupSelected}
                    title={allInGroupSelected ? 'Снять выделение за эту дату' : 'Выбрать все фото за эту дату'}
                    className="group/datebtn inline-flex items-center py-0.5 pr-3 rounded-lg transition-colors cursor-pointer"
                  >
                    <span
                      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 transition-all duration-150 ${
                        showCircle
                          ? 'w-[18px] h-[18px] mr-2 opacity-100 scale-100 border-2'
                          : 'w-0 h-[18px] mr-0 opacity-0 scale-75 border-0 group-hover/datebtn:w-[18px] group-hover/datebtn:mr-2 group-hover/datebtn:opacity-100 group-hover/datebtn:scale-100 group-hover/datebtn:border-2'
                      }`}
                      style={{
                        backgroundColor: allInGroupSelected ? 'var(--accent)' : 'transparent',
                        borderColor:
                          allInGroupSelected || someInGroupSelected ? 'var(--accent)' : 'var(--border-strong)',
                        color: '#fff',
                      }}
                    >
                      {allInGroupSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      {someInGroupSelected && (
                        <span className="w-2 h-0.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                      )}
                    </span>

                    <h2
                      className="text-[14px] font-semibold tracking-tight transition-colors group-hover/datebtn:text-[var(--accent)]"
                      style={{ color: allInGroupSelected ? 'var(--accent)' : 'var(--text)' }}
                    >
                      {label}
                    </h2>
                  </button>
                ) : (
                  <h2 className="text-[14px] font-semibold tracking-tight py-0.5" style={{ color: 'var(--text)' }}>
                    {label}
                  </h2>
                )}
              </div>
            )}

            <div className="flex flex-col" style={{ gap: `${GAP}px` }}>
              {rows.map((row, rowIdx) => (
                <div
                  key={rowIdx}
                  className="fyr-photo-row flex items-stretch"
                  style={{ gap: `${GAP}px`, containIntrinsicSize: `auto ${row.height}px` }}
                >
                  {row.items.map(({ photo, width, height }) => (
                    <PhotoTile
                      key={photo.id}
                      photo={photo}
                      width={width}
                      height={height}
                      isSelected={selectedIds.has(photo.id)}
                      isFocused={focusedId === photo.id}
                      isOwner={isOwner}
                      canSelect={canSelect}
                      showExifOverlay={showExifOverlay}
                      anySelectedRef={anySelectedRef}
                      onOpenPhoto={onOpenPhoto}
                      onToggleSelect={onToggleSelect}
                      onToggleFavorite={onToggleFavorite}
                      onToggleLike={onToggleLike}
                    />
                  ))}
                </div>
              ))}
            </div>
          </section>
        );
      })}

      <TimelineScrubber
        stops={timelineStops}
        totalGridHeight={totalGridHeight}
        containerRef={containerRef}
        isDateGrouped={groupMode !== 'flat'}
        totalPhotos={photos.length}
      />
      </div>
    </div>
  );
}
