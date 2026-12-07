import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GripVertical,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AboutProfile,
  Album,
  BentoTile,
  BentoTileSize,
  BentoTileType,
  EventItem,
  GalleryCounts,
  Photo,
  PhotoWithMe,
} from '../../shared/types';
import { CustomTileBuilderModal } from './CustomTileBuilderModal';
import { BentoEditorDrawer } from './bento/BentoEditorDrawer';
import { BentoTileRenderer } from './bento/BentoTileRenderer';
import {
  BENTO_CATALOG,
  BENTO_PRESETS,
  BENTO_SIZE_SPECS,
  type BentoPresetId,
  buildDataset,
  buildPresetTiles,
  createTileOfType,
  getCatalogItem,
  getTileSize,
  normalizeBentoTiles,
  syncTileGeometry,
} from './bento/bentoUtils';

interface AboutPageProps {
  profile: AboutProfile;
  photos: Photo[];
  albums: Album[];
  photosWithMe: PhotoWithMe[];
  counts: GalleryCounts;
  events: EventItem[];
  isOwner: boolean;
  onSaveBentoTiles: (tiles: BentoTile[]) => Promise<void>;
  onUploadAvatar: (file: File) => Promise<void>;
  onDeleteAvatar: () => Promise<void>;
  onToggleFavorite: (photo: Photo) => Promise<void>;
  onOpenFursuitPage: () => void;
  onOpenAboutPhotos: () => void;
  onOpenAboutEvents: () => void;
  onOpenSubmitWithMe: () => void;
  onOpenPhotoById: (id: string) => void;
  onOpenAlbumById: (id: string) => void;
  onNavigatePath: (path: string) => void;
  onCopySuccess: (msg: string) => void;
}

const GRID_GAP = 14;

export function AboutPage({
  profile,
  photos,
  albums,
  photosWithMe,
  counts,
  events,
  isOwner,
  onSaveBentoTiles,
  onUploadAvatar,
  onDeleteAvatar,
  onToggleFavorite,
  onOpenFursuitPage,
  onOpenAboutPhotos,
  onOpenAboutEvents,
  onOpenSubmitWithMe,
  onOpenPhotoById,
  onOpenAlbumById,
  onNavigatePath,
  onCopySuccess,
}: AboutPageProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(1160, Math.max(320, window.innerWidth - 32)) : 1080
  );
  const isDesktop = gridWidth >= 720;

  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setGridWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const data = useMemo(
    () => buildDataset(profile, photos, albums, photosWithMe, counts, events),
    [profile, photos, albums, photosWithMe, counts, events]
  );

  const [tiles, setTiles] = useState<BentoTile[]>(() => normalizeBentoTiles(profile.bentoTiles, data));
  const [editMode, setEditMode] = useState(false);
  const [editingTileId, setEditingTileId] = useState<string | null>(null);
  const [customBuilderTileId, setCustomBuilderTileId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Sync incoming profile tiles when not actively editing
  useEffect(() => {
    if (editMode || editingTileId || dirtyRef.current) return;
    setTiles(normalizeBentoTiles(profile.bentoTiles, data));
  }, [profile.bentoTiles, profile.displayName, profile.bio, profile.avatarUrl, photos.length]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!editingTileId && !addModalOpen && !presetsOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (addModalOpen) {
        setAddModalOpen(false);
      } else if (editingTileId) {
        setEditingTileId(null);
        if (dirtyRef.current) persistTiles(tiles, true);
      } else if (presetsOpen) {
        setPresetsOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingTileId, addModalOpen, presetsOpen, tiles]);

  const persistTiles = (nextTiles: BentoTile[], immediate = false) => {
    if (!isOwner) return;
    const synced = syncTileGeometry(nextTiles);
    dirtyRef.current = true;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const run = () => {
      void onSaveBentoTiles(synced)
        .then(() => {
          dirtyRef.current = false;
        })
        .catch(() => {
          // keep dirty flag so next edit retries
        });
    };
    if (immediate) {
      run();
    } else {
      saveTimerRef.current = window.setTimeout(run, 550);
    }
  };

  function updateTile(id: string, patch: Partial<BentoTile>, immediate = false) {
    setTiles((prev) => {
      const next = prev.map((t) => (t.id === id ? { ...t, ...patch } : t));
      persistTiles(next, immediate);
      return next;
    });
  }

  function removeTile(id: string) {
    setTiles((prev) => {
      const next = prev.filter((t) => t.id !== id);
      persistTiles(next, true);
      return next;
    });
    if (editingTileId === id) setEditingTileId(null);
    if (customBuilderTileId === id) setCustomBuilderTileId(null);
  }

  function addTile(type: BentoTileType) {
    const created = createTileOfType(type, data);
    setTiles((prev) => {
      const next = [...prev, created];
      persistTiles(next, true);
      return next;
    });
    setAddModalOpen(false);
    if (type === 'custom') {
      setCustomBuilderTileId(created.id);
    } else {
      setEditingTileId(created.id);
    }
  }

  function applyPreset(presetId: BentoPresetId) {
    const next = buildPresetTiles(presetId, data);
    setTiles(next);
    persistTiles(next, true);
    setPresetsOpen(false);
    setEditingTileId(null);
    onCopySuccess('Шаблон раскладки применён');
  }

  function moveTileBy(id: string, delta: -1 | 1) {
    setTiles((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      persistTiles(next, true);
      return next;
    });
  }

  function reorderTileTo(fromId: string, toId: string) {
    if (fromId === toId) return;
    setTiles((prev) => {
      const fromIdx = prev.findIndex((t) => t.id === fromId);
      const toIdx = prev.findIndex((t) => t.id === toId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      persistTiles(next, true);
      return next;
    });
  }

  // Fluid proportional row height: clean square-ish Bento cells on every screen width
  const colCount = isDesktop ? 4 : 2;
  const colWidth = Math.max(120, (gridWidth - GRID_GAP * (colCount - 1)) / colCount);
  const rowHeight = isDesktop
    ? Math.round(Math.max(168, Math.min(224, colWidth * 0.82)))
    : Math.round(Math.max(148, Math.min(186, colWidth * 0.94)));

  const editingTile = editingTileId ? tiles.find((t) => t.id === editingTileId) || null : null;
  const customBuilderTile = customBuilderTileId ? tiles.find((t) => t.id === customBuilderTileId) || null : null;

  return (
    <div
      className="w-full max-w-[1180px] mx-auto px-4 md:px-7 py-5 md:py-6 pb-20 md:pb-16"
      onClick={() => {
        if (presetsOpen) setPresetsOpen(false);
      }}
    >
      {/* Clean Owner Toolbar */}
      {isOwner && (
        <div className="flex items-center justify-end gap-2 mb-4 flex-wrap">
          {editMode && (
            <span className="hidden md:inline text-xs mr-auto" style={{ color: 'var(--muted)' }}>
              Перетаскивай плитки для смены порядка · выбирай размер в один клик · жми на карандаш для настроек
            </span>
          )}

          {editMode && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPresetsOpen(false);
                  setAddModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent-border)] transition-colors"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
              >
                <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Добавить плитку</span>
              </button>

              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setPresetsOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent-border)] transition-colors"
                  style={{
                    backgroundColor: presetsOpen ? 'var(--accent-soft)' : 'var(--surface)',
                    borderColor: presetsOpen ? 'var(--accent-border)' : 'var(--border)',
                    color: presetsOpen ? 'var(--accent)' : 'var(--text-2)',
                  }}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Шаблоны</span>
                </button>

                {presetsOpen && (
                  <div
                    className="animate-fade-in absolute right-0 mt-2 w-64 rounded-2xl border p-1.5 shadow-2xl z-40 space-y-1"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    {BENTO_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className="w-full text-left px-3 py-2 rounded-xl transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                          {p.label}
                        </div>
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                          {p.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPresetsOpen(false);
              if (editMode) {
                setEditMode(false);
                setEditingTileId(null);
                if (dirtyRef.current) persistTiles(tiles, true);
              } else {
                setEditMode(true);
              }
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0"
            style={
              editMode
                ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }
            }
          >
            {editMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
            <span>{editMode ? 'Готово' : 'Редактировать'}</span>
          </button>
        </div>
      )}

      {/* 4-Column Desktop / 2-Column Mobile Dense Bento Grid */}
      <div
        ref={gridRef}
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
          gridAutoRows: isDesktop ? `${rowHeight}px` : `minmax(${rowHeight}px, auto)`,
          gridAutoFlow: 'dense',
          gap: `${GRID_GAP}px`,
        }}
      >
        {tiles.map((tile, idx) => {
          const size = getTileSize(tile);
          const spec = BENTO_SIZE_SPECS[size];
          const catalogItem = getCatalogItem(tile.type);
          const colSpan = isDesktop ? spec.desktopCols : spec.mobileCols;
          const rowSpan = isDesktop ? spec.desktopRows : spec.mobileRows;
          const isFullBleed = tile.type === 'showcase' || tile.type === 'random' || (tile.type === 'character' && size === '1x1');
          const isBeingDragged = draggingId === tile.id;
          const isDropTarget = dragOverId === tile.id && draggingId !== null && draggingId !== tile.id;
          const isEditingThis = editingTileId === tile.id;

          const tileBgStyle =
            tile.tone === 'accent'
              ? {
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: isDropTarget || isEditingThis ? 'var(--accent)' : 'var(--accent-border)',
                }
              : {
                  backgroundColor: 'var(--surface)',
                  borderColor: isDropTarget || isEditingThis ? 'var(--accent)' : 'var(--border)',
                };

          return (
            <article
              key={tile.id}
              draggable={isOwner && editMode}
              onDragStart={(e) => {
                if (!isOwner || !editMode) return;
                setDraggingId(tile.id);
                e.dataTransfer.effectAllowed = 'move';
                try {
                  e.dataTransfer.setData('text/plain', tile.id);
                } catch {
                  // ignore
                }
              }}
              onDragOver={(e) => {
                if (!isOwner || !editMode || !draggingId || draggingId === tile.id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== tile.id) setDragOverId(tile.id);
              }}
              onDragLeave={() => {
                if (dragOverId === tile.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                if (!isOwner || !editMode || !draggingId) return;
                e.preventDefault();
                reorderTileTo(draggingId, tile.id);
                setDraggingId(null);
                setDragOverId(null);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setDragOverId(null);
              }}
              className={`group relative rounded-[22px] border overflow-hidden transition-[opacity,border-color,box-shadow] duration-150 ${
                isFullBleed ? 'p-0' : size === '1x1' ? 'p-3.5' : 'p-4 sm:p-5'
              } ${isBeingDragged ? 'opacity-40' : 'opacity-100'} ${
                isOwner && editMode ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
              style={{
                ...tileBgStyle,
                gridColumn: `span ${colSpan} / span ${colSpan}`,
                gridRow: `span ${rowSpan} / span ${rowSpan}`,
                height: !isDesktop && isFullBleed ? `${rowSpan * rowHeight + (rowSpan - 1) * GRID_GAP}px` : undefined,
                boxShadow: isDropTarget ? '0 0 0 2px var(--accent)' : undefined,
              }}
            >
              {/* Custom tile background photo */}
              {tile.type === 'custom' && tile.customBgUrl && (
                <>
                  <img
                    src={tile.customBgUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/35" />
                </>
              )}

              {/* Optional Photo Backdrop Tone */}
              {tile.tone === 'photo' &&
                !(tile.type === 'custom' && tile.customBgUrl) &&
                !isFullBleed &&
                data.photos[idx % Math.max(1, data.photos.length)] && (
                  <>
                    <img
                      src={data.photos[idx % data.photos.length].mediumUrl}
                      alt=""
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
                  </>
                )}

              {/* Quick subtle corner edit button in view mode (owner only) */}
              {isOwner && !editMode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (tile.type === 'custom') setCustomBuilderTileId(tile.id);
                    else setEditingTileId(tile.id);
                  }}
                  title="Настроить плитку"
                  aria-label="Настроить плитку"
                  className="absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-full border flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer backdrop-blur-md"
                  style={{
                    backgroundColor: 'rgba(20, 22, 27, 0.72)',
                    borderColor: 'rgba(255,255,255,0.18)',
                    color: '#fff',
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Edit Mode Floating Controls Bar */}
              {isOwner && editMode && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute top-2 inset-x-2 z-30 flex items-center justify-between gap-1 pointer-events-none"
                >
                  {/* Left: drag indicator + prev/next order buttons */}
                  <div
                    className="pointer-events-auto inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full border backdrop-blur-xl shadow-lg"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    <span className="w-5 h-6 flex items-center justify-center" style={{ color: 'var(--muted)' }}>
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveTileBy(tile.id, -1)}
                      title="Передвинуть раньше"
                      aria-label="Передвинуть раньше"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                      style={{ color: 'var(--text-2)' }}
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tiles.length - 1}
                      onClick={() => moveTileBy(tile.id, 1)}
                      title="Передвинуть позже"
                      aria-label="Передвинуть позже"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                      style={{ color: 'var(--text-2)' }}
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Right: 1-click size pills + edit + delete */}
                  <div
                    className="pointer-events-auto inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full border backdrop-blur-xl shadow-lg"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    <div className="hidden sm:inline-flex items-center gap-0.5 mr-0.5">
                      {catalogItem.allowedSizes.map((sz: BentoTileSize) => {
                        const active = size === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => updateTile(tile.id, { size: sz }, true)}
                            className="px-1.5 h-6 rounded-full text-[10px] font-mono font-medium cursor-pointer transition-colors"
                            style={
                              active
                                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                                : { color: 'var(--muted)' }
                            }
                          >
                            {BENTO_SIZE_SPECS[sz].label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (tile.type === 'custom') setCustomBuilderTileId(tile.id);
                        else setEditingTileId(tile.id);
                      }}
                      title="Настроить содержимое"
                      aria-label="Настроить плитку"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                      style={{ color: 'var(--text)' }}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => removeTile(tile.id)}
                      title="Удалить плитку"
                      aria-label="Удалить плитку"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--danger-soft)]"
                      style={{ color: 'var(--danger)' }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              {/* Clean Tile Content (identical in view & edit mode — never distorted by inline forms!) */}
              <div className={`w-full h-full ${isOwner && editMode ? 'pointer-events-none select-none' : ''}`}>
                <BentoTileRenderer
                  tile={tile}
                  data={data}
                  isOwner={isOwner}
                  interactive={!editMode}
                  onOpenPhotoById={onOpenPhotoById}
                  onOpenAlbumById={onOpenAlbumById}
                  onNavigatePath={onNavigatePath}
                  onOpenFursuitPage={onOpenFursuitPage}
                  onOpenAboutPhotos={onOpenAboutPhotos}
                  onOpenAboutEvents={onOpenAboutEvents}
                  onOpenSubmitWithMe={onOpenSubmitWithMe}
                  onToggleFavorite={onToggleFavorite}
                  onCopySuccess={onCopySuccess}
                />
              </div>
            </article>
          );
        })}

        {/* Empty state for owner if all tiles removed */}
        {tiles.length === 0 && isOwner && (
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="col-span-full rounded-3xl border-2 border-dashed py-14 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-[var(--accent)]"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
          >
            <Plus className="w-6 h-6" style={{ color: 'var(--accent)' }} />
            <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
              Добавить первую плитку
            </span>
          </button>
        )}
      </div>

      {/* Add Tile Catalog Modal */}
      {addModalOpen && isOwner && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Добавить плитку"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full sm:max-w-xl max-h-[85vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden pb-safe"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Добавить плитку
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Закрыть"
                className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BENTO_CATALOG.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addTile(item.type)}
                    className="rounded-xl border p-3 flex items-start gap-3 text-left cursor-pointer transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--surface-hover)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                          {item.label}
                        </span>
                        <span
                          className="text-[10px] font-mono px-1.5 py-0.2 rounded"
                          style={{ backgroundColor: 'var(--surface)', color: 'var(--muted)' }}
                        >
                          {BENTO_SIZE_SPECS[item.defaultSize].label}
                        </span>
                      </span>
                      <span className="block text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--muted)' }}>
                        {item.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Right Slide Editor Drawer */}
      {editingTile && isOwner && (
        <BentoEditorDrawer
          tile={editingTile}
          data={data}
          onUpdate={(patch) => updateTile(editingTile.id, patch)}
          onDelete={() => removeTile(editingTile.id)}
          onClose={() => {
            setEditingTileId(null);
            if (dirtyRef.current) persistTiles(tiles, true);
          }}
          onOpenCustomBuilder={() => {
            setEditingTileId(null);
            setCustomBuilderTileId(editingTile.id);
          }}
          onUploadAvatar={onUploadAvatar}
          onDeleteAvatar={onDeleteAvatar}
          onToast={onCopySuccess}
        />
      )}

      {/* Custom Modular Tile Builder Modal */}
      {customBuilderTile && isOwner && (
        <CustomTileBuilderModal
          tile={customBuilderTile}
          photos={data.photos}
          onChange={(patch) => updateTile(customBuilderTile.id, patch)}
          onClose={() => {
            setCustomBuilderTileId(null);
            if (dirtyRef.current) persistTiles(tiles, true);
          }}
        />
      )}
    </div>
  );
}
