import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Check,
  Copy,
  GripHorizontal,
  LayoutGrid,
  Monitor,
  Pencil,
  Plus,
  Redo2,
  Smartphone,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  AboutProfile,
  Album,
  BentoTile,
  BentoTileType,
  EventItem,
  GalleryCounts,
  Photo,
  PhotoWithMe,
  SubjectCluster,
} from '../../shared/types';
import { isEditableTarget } from '../utils/keyboard';
import { CustomTileBuilderModal } from './CustomTileBuilderModal';
import { BentoEditorDrawer } from './bento/BentoEditorDrawer';
import { BentoTileRenderer, getImagePosClass } from './bento/BentoTileRenderer';
import {
  BENTO_CATALOG_12,
  BENTO_PRESETS_12,
  COLS_12,
  GAP_12,
  ROW_H_12,
  type BentoPreset12Id,
  buildDataset12,
  buildPresetTiles12,
  compactTilesUp,
  createTile12,
  findFirstFreeSpot,
  getCatalogItem12,
  hasCollision,
  resolveLayoutWithPush,
  sanitizeTiles12,
  sortTilesVisual,
} from './bento/bentoGrid12';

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

const HISTORY_LIMIT = 40;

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
  const [subjects, setSubjects] = useState<SubjectCluster[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .getSubjects({ hidePrivate: true })
      .then((list) => {
        if (!cancelled) setSubjects(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const data = useMemo(
    () => buildDataset12(profile, photos, albums, photosWithMe, subjects, counts, events),
    [profile, photos, albums, photosWithMe, subjects, counts, events]
  );

  const [tiles, setTiles] = useState<BentoTile[]>(() => sanitizeTiles12(profile.bentoTiles, data));
  const [previewTiles, setPreviewTiles] = useState<BentoTile[] | null>(null);
  const [activeDrag, setActiveDrag] = useState<{
    tileId: string;
    mode: 'move' | 'resize';
    col: number;
    row: number;
    w: number;
    h: number;
  } | null>(null);

  const [editMode, setEditMode] = useState(false);
  const [mobilePreview, setMobilePreview] = useState(false);
  const [editingTileId, setEditingTileId] = useState<string | null>(null);
  const [customBuilderTileId, setCustomBuilderTileId] = useState<string | null>(null);
  const [addTargetCell, setAddTargetCell] = useState<{ col: number; row: number } | 'top' | null>(null);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [windowDesktop, setWindowDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [gridWidth, setGridWidth] = useState(1280);

  // Undo / Redo history stacks
  const [undoStack, setUndoStack] = useState<BentoTile[][]>([]);
  const [redoStack, setRedoStack] = useState<BentoTile[][]>([]);

  const tilesRef = useRef<BentoTile[]>(tiles);
  tilesRef.current = tiles;
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const isDesktopGrid = windowDesktop && !mobilePreview;

  useEffect(() => {
    const onResize = () => {
      setWindowDesktop(window.innerWidth >= 768);
      if (gridRef.current?.clientWidth) setGridWidth(gridRef.current.clientWidth);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync from backend when not actively editing
  useEffect(() => {
    if (editMode || editingTileId || dirtyRef.current) return;
    setTiles(sanitizeTiles12(profile.bentoTiles, data));
  }, [profile.bentoTiles, profile.displayName, profile.bio, profile.avatarUrl, photos.length]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistTiles = useCallback(
    (nextTiles: BentoTile[], immediate = false) => {
      if (!isOwner) return;
      dirtyRef.current = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const run = () => {
        void onSaveBentoTiles(nextTiles)
          .then(() => {
            dirtyRef.current = false;
          })
          .catch(() => {
            // keep dirty so next edit retries
          });
      };
      if (immediate) {
        run();
      } else {
        saveTimerRef.current = window.setTimeout(run, 550);
      }
    },
    [isOwner, onSaveBentoTiles]
  );

  const commitTiles = useCallback(
    (nextTiles: BentoTile[], opts?: { recordHistory?: boolean; immediate?: boolean }) => {
      const recordHistory = opts?.recordHistory !== false;
      if (recordHistory) {
        setUndoStack((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), tilesRef.current]);
        setRedoStack([]);
      }
      setTiles(nextTiles);
      persistTiles(nextTiles, opts?.immediate ?? false);
    },
    [persistTiles]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-(HISTORY_LIMIT - 1)), tilesRef.current]);
      setTiles(previous);
      persistTiles(previous, true);
      onCopySuccess('Отменено');
      return prev.slice(0, -1);
    });
  }, [persistTiles, onCopySuccess]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-(HISTORY_LIMIT - 1)), tilesRef.current]);
      setTiles(next);
      persistTiles(next, true);
      onCopySuccess('Повторено');
      return prev.slice(0, -1);
    });
  }, [persistTiles, onCopySuccess]);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Y / Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (addTargetCell) {
          setAddTargetCell(null);
          return;
        }
        if (presetsOpen) {
          setPresetsOpen(false);
          return;
        }
        if (editingTileId) {
          setEditingTileId(null);
          if (dirtyRef.current) persistTiles(tilesRef.current, true);
          return;
        }
        return;
      }
      if (!isOwner || !editMode || isEditableTarget(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
        e.preventDefault();
        handleRedo();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOwner, editMode, addTargetCell, presetsOpen, editingTileId, handleUndo, handleRedo, persistTiles]);

  const displayedTiles = previewTiles ?? tiles;
  const visualOrderedTiles = useMemo(() => sortTilesVisual(displayedTiles), [displayedTiles]);

  const maxRow = useMemo(() => {
    let m = 5;
    for (const t of displayedTiles) {
      m = Math.max(m, t.row + t.h - 1);
    }
    if (activeDrag) {
      m = Math.max(m, activeDrag.row + activeDrag.h - 1);
    }
    return editMode ? m + 2 : m;
  }, [displayedTiles, activeDrag, editMode]);

  function updateTile(id: string, patch: Partial<BentoTile>, recordHistory = false) {
    const next = tilesRef.current.map((t) => (t.id === id ? { ...t, ...patch } : t));
    commitTiles(next, { recordHistory, immediate: false });
  }

  function resizeTileFromDrawer(id: string, nextW: number, nextH: number) {
    const target = tilesRef.current.find((t) => t.id === id);
    if (!target) return;
    const resolved = resolveLayoutWithPush(
      tilesRef.current,
      id,
      { col: target.col, row: target.row, w: nextW, h: nextH },
      'resize'
    );
    commitTiles(resolved, { recordHistory: true, immediate: true });
  }

  function removeTile(id: string) {
    const next = tilesRef.current.filter((t) => t.id !== id);
    commitTiles(next, { recordHistory: true, immediate: true });
    if (editingTileId === id) setEditingTileId(null);
    if (customBuilderTileId === id) setCustomBuilderTileId(null);
  }

  function duplicateTile(id: string) {
    const orig = tilesRef.current.find((t) => t.id === id);
    if (!orig) return;
    const spot = findFirstFreeSpot(tilesRef.current, orig.w, orig.h);
    const cloned: BentoTile = {
      ...JSON.parse(JSON.stringify(orig)),
      id: `tile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      col: spot.col,
      row: spot.row,
    };
    const next = [...tilesRef.current, cloned];
    commitTiles(next, { recordHistory: true, immediate: true });
    onCopySuccess('Плитка продублирована');
  }

  function addTile(type: BentoTileType, preferredCell?: { col: number; row: number }) {
    const created = createTile12(type, data, preferredCell, tilesRef.current);
    const next = [...tilesRef.current, created];
    commitTiles(next, { recordHistory: true, immediate: true });
    setAddTargetCell(null);
    if (type === 'custom') {
      setCustomBuilderTileId(created.id);
    } else {
      setEditingTileId(created.id);
    }
  }

  function handleCompactUp() {
    const compacted = compactTilesUp(tilesRef.current);
    commitTiles(compacted, { recordHistory: true, immediate: true });
    onCopySuccess('Сетка уплотнена');
  }

  function applyPreset(presetId: BentoPreset12Id) {
    const next = buildPresetTiles12(presetId, data, tilesRef.current);
    commitTiles(next, { recordHistory: true, immediate: true });
    setPresetsOpen(false);
    setEditingTileId(null);
    onCopySuccess('Шаблон раскладки применён');
  }

  function swapMobileOrder(id: string, dir: -1 | 1) {
    const sorted = sortTilesVisual(tilesRef.current);
    const idx = sorted.findIndex((t) => t.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return;
    const a = sorted[idx];
    const b = sorted[targetIdx];
    const swapped = tilesRef.current.map((t) => {
      if (t.id === a.id) return { ...t, col: b.col, row: b.row };
      if (t.id === b.id) return { ...t, col: a.col, row: a.row };
      return t;
    });
    const resolved = compactTilesUp(resolveLayoutWithPush(swapped, a.id, { col: b.col, row: b.row, w: a.w, h: a.h }, 'move'));
    commitTiles(resolved, { recordHistory: true, immediate: true });
  }

  // Smooth live push-down / swap pointer move on 12-col canvas
  function startPointerMove(e: React.PointerEvent, tile: BentoTile) {
    if (!isDesktopGrid) return;
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const baseSnapshot = tilesRef.current;
    const rect = gridEl.getBoundingClientRect();
    const colStep = (rect.width + GAP_12) / COLS_12;
    const rowStep = ROW_H_12 + GAP_12;
    const startX = e.clientX;
    const startY = e.clientY;
    const startCol = tile.col;
    const startRow = tile.row;

    let latestResolved = baseSnapshot;
    let moved = false;

    setActiveDrag({ tileId: tile.id, mode: 'move', col: startCol, row: startRow, w: tile.w, h: tile.h });
    setPreviewTiles(baseSnapshot);

    function onMove(ev: PointerEvent) {
      const nextCol = Math.max(1, Math.min(COLS_12 - tile.w + 1, Math.round(startCol + (ev.clientX - startX) / colStep)));
      const nextRow = Math.max(1, Math.min(45, Math.round(startRow + (ev.clientY - startY) / rowStep)));
      if (nextCol !== startCol || nextRow !== startRow) moved = true;
      latestResolved = resolveLayoutWithPush(
        baseSnapshot,
        tile.id,
        { col: nextCol, row: nextRow, w: tile.w, h: tile.h },
        'move'
      );
      setActiveDrag({ tileId: tile.id, mode: 'move', col: nextCol, row: nextRow, w: tile.w, h: tile.h });
      setPreviewTiles(latestResolved);
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setActiveDrag(null);
      setPreviewTiles(null);
      if (moved) {
        commitTiles(latestResolved, { recordHistory: true, immediate: true });
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  // Smooth live push-down corner resize on 12-col canvas
  function startPointerResize(e: React.PointerEvent, tile: BentoTile) {
    if (!isDesktopGrid) return;
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const cat = getCatalogItem12(tile.type);
    const baseSnapshot = tilesRef.current;
    const rect = gridEl.getBoundingClientRect();
    const colStep = (rect.width + GAP_12) / COLS_12;
    const rowStep = ROW_H_12 + GAP_12;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = tile.w;
    const startH = tile.h;

    let latestResolved = baseSnapshot;
    let resized = false;

    setActiveDrag({ tileId: tile.id, mode: 'resize', col: tile.col, row: tile.row, w: startW, h: startH });
    setPreviewTiles(baseSnapshot);

    function onMove(ev: PointerEvent) {
      const nextW = Math.max(
        cat.minW,
        Math.min(COLS_12 - tile.col + 1, Math.round(startW + (ev.clientX - startX) / colStep))
      );
      const nextH = Math.max(cat.minH, Math.min(6, Math.round(startH + (ev.clientY - startY) / rowStep)));
      if (nextW !== startW || nextH !== startH) resized = true;
      latestResolved = resolveLayoutWithPush(
        baseSnapshot,
        tile.id,
        { col: tile.col, row: tile.row, w: nextW, h: nextH },
        'resize'
      );
      setActiveDrag({ tileId: tile.id, mode: 'resize', col: tile.col, row: tile.row, w: nextW, h: nextH });
      setPreviewTiles(latestResolved);
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setActiveDrag(null);
      setPreviewTiles(null);
      if (resized) {
        commitTiles(latestResolved, { recordHistory: true, immediate: true });
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  const editingTile = editingTileId ? tiles.find((t) => t.id === editingTileId) || null : null;
  const customBuilderTile = customBuilderTileId ? tiles.find((t) => t.id === customBuilderTileId) || null : null;

  return (
    <div
      className="w-full px-4 md:px-8 py-4 md:py-5 pb-8 md:pb-6"
      onClick={() => {
        if (presetsOpen) setPresetsOpen(false);
      }}
    >
      {/* Clean Owner Toolbar */}
      {isOwner && (
        <div className="relative flex items-center justify-end gap-1.5 sm:gap-2 mb-4 flex-wrap">
          {editMode && (
            <span className="hidden xl:inline text-xs mr-auto" style={{ color: 'var(--muted)' }}>
              Кликни пустую ячейку «+» · тяни за ручку (соседи сдвинутся сами) · тяни правый угол для размера · Ctrl+Z для отмены
            </span>
          )}

          {editMode && (
            <>
              {/* Undo / Redo */}
              <div
                className="inline-flex items-center rounded-full border overflow-hidden"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <button
                  type="button"
                  disabled={undoStack.length === 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleUndo();
                  }}
                  title="Отменить (Ctrl+Z)"
                  aria-label="Отменить"
                  className="w-8 h-8 flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--text-2)' }}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={redoStack.length === 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRedo();
                  }}
                  title="Повторить (Ctrl+Y)"
                  aria-label="Повторить"
                  className="w-8 h-8 flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--text-2)' }}
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Compact Up */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCompactUp();
                }}
                title="Уплотнить сетку вверх и убрать пустые дыры"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent-border)] transition-colors"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Уплотнить</span>
              </button>

              {/* Desktop / Mobile Preview Toggle */}
              {windowDesktop && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMobilePreview((v) => !v);
                  }}
                  title={mobilePreview ? 'Вернуться к десктопной сетке' : 'Посмотреть как на телефоне'}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium border cursor-pointer transition-colors"
                  style={
                    mobilePreview
                      ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                      : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }
                  }
                >
                  {mobilePreview ? <Monitor className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{mobilePreview ? 'ПК-вид' : 'Телефон'}</span>
                </button>
              )}

              {/* Presets Dropdown */}
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setPresetsOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent-border)] transition-colors"
                  style={{
                    backgroundColor: presetsOpen ? 'var(--accent-soft)' : 'var(--surface)',
                    borderColor: presetsOpen ? 'var(--accent-border)' : 'var(--border)',
                    color: presetsOpen ? 'var(--accent)' : 'var(--text-2)',
                  }}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Шаблоны</span>
                </button>

                {presetsOpen && (
                  <div
                    className="animate-fade-in absolute right-0 mt-2 w-64 rounded-[18px] border p-1.5 shadow-2xl z-40 space-y-0.5 backdrop-blur-xl"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    {BENTO_PRESETS_12.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className="w-full text-left px-3 py-2 rounded-[12px] transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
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

              {/* Add Tile Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPresetsOpen(false);
                  setAddTargetCell('top');
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent-border)] transition-colors"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
              >
                <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Добавить</span>
              </button>
            </>
          )}

          {/* Edit / Done Toggle */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPresetsOpen(false);
              setAddTargetCell(null);
              if (editMode) {
                setEditMode(false);
                setMobilePreview(false);
                setEditingTileId(null);
                if (dirtyRef.current) persistTiles(tilesRef.current, true);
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

      {/* Canvas Container (Full-width 12-Col on Desktop, or 390px Phone Frame in Mobile Preview) */}
      <div
        className={
          mobilePreview && windowDesktop
            ? 'mx-auto w-[390px] max-w-full rounded-[32px] border-2 p-4 shadow-2xl'
            : 'w-full'
        }
        style={
          mobilePreview && windowDesktop
            ? { backgroundColor: 'var(--bg)', borderColor: 'var(--border-strong)' }
            : undefined
        }
      >
        <div
          ref={gridRef}
          className={`relative grid ${isDesktopGrid ? 'grid-cols-12' : 'grid-cols-1'}`}
          style={{
            gap: `${GAP_12}px`,
            gridAutoRows: isDesktopGrid ? `${ROW_H_12}px` : 'auto',
          }}
        >
          {/* Clickable empty grid cells in desktop edit mode */}
          {isOwner &&
            editMode &&
            isDesktopGrid &&
            Array.from({ length: maxRow * COLS_12 }).map((_, i) => {
              const r = Math.floor(i / COLS_12) + 1;
              const c = (i % COLS_12) + 1;
              if (hasCollision(displayedTiles, '', { col: c, row: r, w: 1, h: 1 })) return null;
              return (
                <button
                  key={`cell-${r}-${c}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddTargetCell({ col: c, row: r });
                  }}
                  title={`Добавить плитку в ячейку (${c}, ${r})`}
                  style={{
                    gridColumn: `${c} / span 1`,
                    gridRow: `${r} / span 1`,
                    borderColor: 'var(--border)',
                  }}
                  className="group/cell rounded-2xl border border-dashed opacity-45 hover:opacity-100 hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 opacity-0 group-hover/cell:opacity-100" style={{ color: 'var(--accent)' }} />
                </button>
              );
            })}

          {/* Active Drag/Resize Target Outline Badge */}
          {activeDrag && isDesktopGrid && (
            <div
              style={{
                gridColumn: `${activeDrag.col} / span ${activeDrag.w}`,
                gridRow: `${activeDrag.row} / span ${activeDrag.h}`,
                borderColor: 'var(--accent)',
                backgroundColor: 'var(--accent-soft)',
              }}
              className="pointer-events-none z-30 rounded-[20px] border-2 border-dashed flex items-end justify-end p-2"
            >
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold shadow"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {activeDrag.w}×{activeDrag.h}
              </span>
            </div>
          )}

          {/* Render Tiles (strictly sorted by row -> col on mobile so order ALWAYS matches desktop!) */}
          {(isDesktopGrid ? displayedTiles : visualOrderedTiles).map((tile, idx) => {
            const isFullBleed = tile.type === 'showcase' || tile.type === 'random' || tile.type === 'map';
            const isCompactH = isDesktopGrid && tile.h === 1;
            const isDraggedTile = activeDrag?.tileId === tile.id;
            const isEditingThis = editingTileId === tile.id;
            const posCls = getImagePosClass(tile.imagePosition);

            const toneStyle =
              tile.tone === 'accent'
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: isDraggedTile || isEditingThis ? 'var(--accent)' : 'var(--accent-border)',
                  }
                : {
                    backgroundColor: 'var(--surface)',
                    borderColor: isDraggedTile || isEditingThis ? 'var(--accent)' : 'var(--border)',
                  };

            return (
              <article
                key={tile.id}
                onClick={(e) => e.stopPropagation()}
                className={`group relative rounded-[20px] border flex flex-col justify-start overflow-hidden transition-[border-color,box-shadow] duration-150 ${
                  isDesktopGrid ? 'h-full' : isFullBleed ? 'h-[280px]' : 'h-auto'
                } ${
                  isFullBleed
                    ? 'p-0'
                    : isCompactH
                      ? 'p-3.5'
                      : 'p-4 sm:p-5'
                }`}
                style={{
                  ...toneStyle,
                  ...(isDesktopGrid
                    ? {
                        gridColumn: `${tile.col} / span ${tile.w}`,
                        gridRow: `${tile.row} / span ${tile.h}`,
                      }
                    : isFullBleed
                      ? { height: '280px' }
                      : {}),
                  zIndex: isDraggedTile ? 25 : isEditingThis ? 20 : 10,
                  boxShadow: isDraggedTile || isEditingThis ? '0 0 0 1.5px var(--accent)' : undefined,
                }}
              >
                {/* Custom tile background photo */}
                {tile.type === 'custom' && tile.customBgUrl && (
                  <>
                    <img
                      src={tile.customBgUrl}
                      alt=""
                      className={`pointer-events-none absolute inset-0 w-full h-full object-cover ${posCls}`}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/40" />
                  </>
                )}

                {/* Photo backdrop tone */}
                {tile.tone === 'photo' &&
                  !(tile.type === 'custom' && tile.customBgUrl) &&
                  !isFullBleed &&
                  data.photos[idx % Math.max(1, data.photos.length)] && (
                    <>
                      <img
                        src={data.photos[idx % data.photos.length].mediumUrl}
                        alt=""
                        className={`pointer-events-none absolute inset-0 w-full h-full object-cover ${posCls} opacity-35`}
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
                    </>
                  )}

                {/* Subtle corner pencil in normal view (owner) */}
                {isOwner && !editMode && (
                  <button
                    type="button"
                    onClick={() => {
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

                {/* Compact Floating Edit Controls on Top-Right */}
                {isOwner && editMode && (
                  <div
                    className="absolute top-2 right-2 z-30 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border backdrop-blur-xl shadow-lg"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                  >
                    {isDesktopGrid ? (
                      <button
                        type="button"
                        onPointerDown={(e) => startPointerMove(e, tile)}
                        title="Перетащи в любое место (соседи сдвинутся автоматически)"
                        className="inline-flex items-center gap-1 px-1.5 h-6 rounded-full cursor-grab active:cursor-grabbing hover:bg-[var(--surface-hover)]"
                        style={{ color: 'var(--text-2)' }}
                      >
                        <GripHorizontal className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-mono">
                          {tile.w}×{tile.h}
                        </span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => swapMobileOrder(tile.id, -1)}
                          title="Выше"
                          aria-label="Переместить выше"
                          className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                          style={{ color: 'var(--text-2)' }}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === visualOrderedTiles.length - 1}
                          onClick={() => swapMobileOrder(tile.id, 1)}
                          title="Ниже"
                          aria-label="Переместить ниже"
                          className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                          style={{ color: 'var(--text-2)' }}
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (tile.type === 'custom') setCustomBuilderTileId(tile.id);
                        else setEditingTileId(tile.id);
                      }}
                      title="Настроить плитку"
                      aria-label="Настроить плитку"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                      style={{ color: 'var(--text)' }}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => duplicateTile(tile.id)}
                      title="Дублировать плитку"
                      aria-label="Дублировать плитку"
                      className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                      style={{ color: 'var(--text-2)' }}
                    >
                      <Copy className="w-3 h-3" />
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
                )}

                {/* Bottom-Right Corner Resize Handle (Desktop Edit Mode) */}
                {isOwner && editMode && isDesktopGrid && (
                  <button
                    type="button"
                    onPointerDown={(e) => startPointerResize(e, tile)}
                    title="Потяни за угол для изменения размера"
                    aria-label="Изменить размер плитки"
                    className="absolute bottom-1 right-1 z-30 w-6 h-6 rounded-lg flex items-end justify-end p-1 cursor-nwse-resize opacity-70 hover:opacity-100"
                    style={{ color: 'var(--accent)' }}
                  >
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                      <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                )}

                {/* Clean Tile Content (identical in view & edit mode; photo tiles allow direct drag-to-pan in edit mode) */}
                {(() => {
                  const allowDirectPan =
                    isOwner &&
                    editMode &&
                    (tile.type === 'showcase' ||
                      tile.type === 'random' ||
                      tile.type === 'character' ||
                      tile.type === 'with-me');
                  return (
                    <div
                      className={`w-full h-full ${
                        isOwner && editMode && !allowDirectPan ? 'pointer-events-none select-none' : ''
                      }`}
                    >
                      <BentoTileRenderer
                        tile={tile}
                        data={data}
                        isOwner={isOwner}
                        isMobile={!isDesktopGrid}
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
                        onPhotoPan={
                          allowDirectPan
                            ? (photoKey, focus) =>
                                updateTile(tile.id, {
                                  photoPositions: { ...(tile.photoPositions || {}), [photoKey]: focus },
                                })
                            : undefined
                        }
                      />
                    </div>
                  );
                })()}
              </article>
            );
          })}
        </div>
      </div>

      {/* Add Tile Modal (works both from top "+ Добавить" button and clicking any empty "+" cell!) */}
      {addTargetCell && isOwner && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Добавить плитку"
          onClick={() => setAddTargetCell(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full sm:max-w-2xl max-h-[85vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden pb-safe"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  Добавить плитку
                </h2>
                {addTargetCell !== 'top' && (
                  <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    В ячейку ({addTargetCell.col}, {addTargetCell.row})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAddTargetCell(null)}
                aria-label="Закрыть"
                className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BENTO_CATALOG_12.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addTile(item.type, addTargetCell === 'top' ? undefined : addTargetCell)}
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
                          {item.defaultW}×{item.defaultH}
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
          gridWidth={gridRef.current?.clientWidth || gridWidth}
          onUpdate={(patch) => updateTile(editingTile.id, patch)}
          onResize={(w, h) => resizeTileFromDrawer(editingTile.id, w, h)}
          onDuplicate={() => duplicateTile(editingTile.id)}
          onDelete={() => removeTile(editingTile.id)}
          onClose={() => {
            setEditingTileId(null);
            if (dirtyRef.current) persistTiles(tilesRef.current, true);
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
            if (dirtyRef.current) persistTiles(tilesRef.current, true);
          }}
        />
      )}
    </div>
  );
}
