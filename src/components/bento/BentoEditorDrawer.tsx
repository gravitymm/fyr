import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Minus,
  Move,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BentoImagePosition,
  BentoLinkItem,
  BentoListItem,
  BentoPhotoFocus,
  BentoStatItem,
  BentoStatusColor,
  BentoTile,
  BentoTone,
} from '../../../shared/types';
import {
  COLS_12,
  GAP_12,
  ROW_H_12,
  type BentoDataset,
  fileToResizedDataUrl,
  getCatalogItem12,
} from './bentoGrid12';
import { BentoTileRenderer, getImagePosClass, getLinkVisual } from './BentoTileRenderer';

interface BentoEditorDrawerProps {
  tile: BentoTile;
  data: BentoDataset;
  gridWidth?: number;
  onUpdate: (patch: Partial<BentoTile>) => void;
  onResize: (nextW: number, nextH: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
  onOpenCustomBuilder: () => void;
  onUploadAvatar: (file: File) => Promise<void>;
  onDeleteAvatar: () => Promise<void>;
  onToast: (msg: string) => void;
}

const TONE_OPTIONS: Array<{ id: BentoTone; label: string }> = [
  { id: 'default', label: 'Обычный' },
  { id: 'accent', label: 'Акцент' },
  { id: 'photo', label: 'Фото-фон' },
];

const FOCUS_OPTIONS: Array<{ id: BentoImagePosition; label: string }> = [
  { id: 'top', label: 'Верх' },
  { id: 'center', label: 'Центр' },
  { id: 'bottom', label: 'Низ' },
];

const STATUS_COLORS: Array<{ id: BentoStatusColor; label: string; dot: string }> = [
  { id: 'green', label: 'Зелёный', dot: '#22c55e' },
  { id: 'blue', label: 'Синий', dot: '#5e8eff' },
  { id: 'amber', label: 'Жёлтый', dot: '#f59e0b' },
  { id: 'rose', label: 'Красный', dot: '#f43f5e' },
  { id: 'gray', label: 'Серый', dot: '#94a3b8' },
];

function swapItems<T>(arr: T[], idx: number, delta: -1 | 1): T[] {
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= arr.length) return arr;
  const next = [...arr];
  const [item] = next.splice(idx, 1);
  next.splice(target, 0, item);
  return next;
}

export function BentoEditorDrawer({
  tile,
  data,
  gridWidth = 1280,
  onUpdate,
  onResize,
  onDuplicate,
  onDelete,
  onClose,
  onOpenCustomBuilder,
  onUploadAvatar,
  onDeleteAvatar,
  onToast,
}: BentoEditorDrawerProps) {
  const catalogItem = getCatalogItem12(tile.type);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const charImgInputRef = useRef<HTMLInputElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewContainerW, setPreviewContainerW] = useState(432);
  const [photoQuery, setPhotoQuery] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setPreviewContainerW(el.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isPhotoFullBleed = tile.type === 'showcase' || tile.type === 'random' || tile.type === 'map';
  const supportsFocus =
    tile.type === 'showcase' ||
    tile.type === 'random' ||
    tile.type === 'character' ||
    tile.type === 'profile' ||
    tile.type === 'with-me' ||
    (tile.tone === 'photo' && tile.type !== 'map');

  const filteredPhotos = photoQuery.trim()
    ? data.photos.filter((p) => {
        const q = photoQuery.trim().toLowerCase();
        return (
          (p.title || '').toLowerCase().includes(q) ||
          (p.place || '').toLowerCase().includes(q) ||
          (p.albumName || '').toLowerCase().includes(q)
        );
      })
    : data.photos;

  const selectedPhotoIds = tile.photoIds || [];
  const selectedSubjectIds = tile.subjectIds || [];

  const filteredSubjects = peopleQuery.trim()
    ? data.subjects.filter((s) => (s.name || 'без имени').toLowerCase().includes(peopleQuery.trim().toLowerCase()))
    : data.subjects;

  function toggleShowcasePhoto(photoId: string) {
    const exists = selectedPhotoIds.includes(photoId);
    if (exists) {
      onUpdate({ photoIds: selectedPhotoIds.filter((id) => id !== photoId) });
      return;
    }
    if (selectedPhotoIds.length >= 4) {
      onToast('Максимум 4 фото для витрины');
      return;
    }
    onUpdate({ photoIds: [...selectedPhotoIds, photoId] });
  }

  function toggleSubjectPick(subId: string) {
    const exists = selectedSubjectIds.includes(subId);
    if (exists) {
      onUpdate({ subjectIds: selectedSubjectIds.filter((id) => id !== subId) });
      return;
    }
    if (selectedSubjectIds.length >= 8) {
      onToast('Максимум 8 персонажей в плитке');
      return;
    }
    onUpdate({ subjectIds: [...selectedSubjectIds, subId] });
  }

  async function handleAvatarPick(file: File) {
    setUploadingAvatar(true);
    try {
      await onUploadAvatar(file);
      onUpdate({ avatarDataUrl: null });
      onToast('Аватар обновлён');
    } catch {
      onToast('Не удалось загрузить аватар');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleCharImgPick(file: File) {
    try {
      const dataUrl = await fileToResizedDataUrl(file, 720);
      onUpdate({ customImageUrl: dataUrl });
      onToast('Изображение обновлено');
    } catch {
      onToast('Не удалось загрузить изображение');
    }
  }

  function renderLinksEditor(links: BentoLinkItem[], onChange: (next: BentoLinkItem[]) => void) {
    return (
      <div className="space-y-2">
        {links.map((lnk, idx) => {
          const vis = getLinkVisual(lnk);
          const Icon = vis.Icon;
          return (
            <div
              key={lnk.id}
              className="rounded-xl border p-2.5 space-y-1.5"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: vis.bg, color: vis.color }}
                  title="Автоопределение иконки по названию или URL"
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <input
                  type="text"
                  value={lnk.label}
                  onChange={(e) => {
                    const next = [...links];
                    next[idx] = { ...lnk, label: e.target.value };
                    onChange(next);
                  }}
                  placeholder="Telegram / Discord / Blink / VK"
                  className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
                <div className="inline-flex items-center shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onChange(swapItems(links, idx, -1))}
                    aria-label="Выше"
                    className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                    style={{ color: 'var(--muted)' }}
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === links.length - 1}
                    onClick={() => onChange(swapItems(links, idx, 1))}
                    aria-label="Ниже"
                    className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--surface-hover)]"
                    style={{ color: 'var(--muted)' }}
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(links.filter((x) => x.id !== lnk.id))}
                    aria-label="Удалить ссылку"
                    className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer hover:bg-[var(--danger-soft)]"
                    style={{ color: 'var(--muted)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={lnk.value}
                  onChange={(e) => {
                    const next = [...links];
                    next[idx] = { ...lnk, value: e.target.value };
                    onChange(next);
                  }}
                  placeholder="@ник / подпись"
                  className="px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
                <input
                  type="text"
                  value={lnk.url}
                  onChange={(e) => {
                    const next = [...links];
                    next[idx] = { ...lnk, url: e.target.value };
                    onChange(next);
                  }}
                  placeholder="https://... или #"
                  className="px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </div>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() =>
            onChange([...links, { id: `l-${Date.now()}`, label: 'Ссылка', value: '', url: 'https://' }])
          }
          className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
          style={{ color: 'var(--accent)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Добавить ссылку</span>
        </button>
      </div>
    );
  }

  const hasCustomPan = Boolean(tile.photoPositions && Object.keys(tile.photoPositions).length > 0);
  const canDragPan =
    tile.type === 'showcase' ||
    tile.type === 'random' ||
    tile.type === 'character' ||
    tile.type === 'with-me' ||
    (tile.type === 'profile' && Boolean(tile.avatarDataUrl || data.about.avatarUrl));

  function handlePreviewPhotoPan(photoKey: string, focus: BentoPhotoFocus) {
    onUpdate({
      photoPositions: {
        ...(tile.photoPositions || {}),
        [photoKey]: focus,
      },
    });
  }

  const safeGridW = Math.max(768, gridWidth || 1280);
  const colW = (safeGridW - GAP_12 * (COLS_12 - 1)) / COLS_12;
  const realTileW = Math.max(180, Math.round(tile.w * colW + (tile.w - 1) * GAP_12));
  const realTileH = Math.max(ROW_H_12, tile.h * ROW_H_12 + (tile.h - 1) * GAP_12);
  const availW = Math.max(220, previewContainerW - 24);
  const maxPreviewH = 340;
  const previewScale = Math.min(1, availW / realTileW, maxPreviewH / realTileH);
  const scaledW = Math.round(realTileW * previewScale);
  const scaledH = Math.round(realTileH * previewScale);

  const previewToneStyle =
    tile.tone === 'accent'
      ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }
      : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)' };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-transparent"
      role="dialog"
      aria-modal="true"
      aria-label={`Настройка плитки: ${catalogItem.label}`}
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="fyr-drawer-right w-full max-w-lg h-full border-l shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Настройка плитки · {tile.w}×{tile.h}
            </div>
            <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
              {catalogItem.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель"
            className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Exact 1:1 Scaled Live Tile Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Предпросмотр ({tile.w}×{tile.h})
              </span>
              <div className="flex items-center gap-2">
                {canDragPan && (
                  <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--muted)' }}>
                    <Move className="w-3 h-3" />
                    <span>Тяни фото для сдвига</span>
                  </span>
                )}
                {hasCustomPan && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ photoPositions: {} })}
                    className="inline-flex items-center gap-1 text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Сбросить</span>
                  </button>
                )}
              </div>
            </div>
            <div
              ref={previewContainerRef}
              className="rounded-2xl border p-3 flex items-center justify-center overflow-hidden"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            >
              <div
                className="relative shrink-0"
                style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
              >
                <div
                  className={`absolute top-0 left-0 rounded-[20px] border flex flex-col justify-start overflow-hidden ${
                    isPhotoFullBleed ? 'p-0' : tile.h === 1 ? 'p-3.5' : 'p-4 sm:p-5'
                  }`}
                  style={{
                    ...previewToneStyle,
                    width: `${realTileW}px`,
                    height: `${realTileH}px`,
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  {tile.type === 'custom' && tile.customBgUrl && (
                    <>
                      <img
                        src={tile.customBgUrl}
                        alt=""
                        className={`pointer-events-none absolute inset-0 w-full h-full object-cover ${getImagePosClass(tile.imagePosition)}`}
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/40" />
                    </>
                  )}
                  {tile.tone === 'photo' &&
                    !(tile.type === 'custom' && tile.customBgUrl) &&
                    !isPhotoFullBleed &&
                    data.photos[0] && (
                      <>
                        <img
                          src={data.photos[0].mediumUrl}
                          alt=""
                          className={`pointer-events-none absolute inset-0 w-full h-full object-cover ${getImagePosClass(tile.imagePosition)} opacity-35`}
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
                      </>
                    )}
                  <BentoTileRenderer
                    tile={tile}
                    data={data}
                    isOwner={true}
                    isMobile={false}
                    interactive={false}
                    onOpenPhotoById={() => undefined}
                    onOpenAlbumById={() => undefined}
                    onNavigatePath={() => undefined}
                    onOpenFursuitPage={() => undefined}
                    onOpenAboutPhotos={() => undefined}
                    onOpenAboutEvents={() => undefined}
                    onOpenSubmitWithMe={() => undefined}
                    onToggleFavorite={async () => undefined}
                    onCopySuccess={() => undefined}
                    onPhotoPan={canDragPan ? handlePreviewPhotoPan : undefined}
                  />
                </div>
              </div>
            </div>
          </div>
          {/* 12-Col Free Size Steppers */}
          <div className="grid grid-cols-2 gap-2.5">
            <div
              className="rounded-xl border p-2.5 flex items-center justify-between gap-2"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            >
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Ширина
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={tile.w <= catalogItem.minW}
                  onClick={() => onResize(Math.max(catalogItem.minW, tile.w - 1), tile.h)}
                  aria-label="Уменьшить ширину"
                  className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-6 text-center text-xs font-mono font-semibold" style={{ color: 'var(--text)' }}>
                  {tile.w}
                </span>
                <button
                  type="button"
                  disabled={tile.w >= COLS_12}
                  onClick={() => onResize(Math.min(COLS_12, tile.w + 1), tile.h)}
                  aria-label="Увеличить ширину"
                  className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div
              className="rounded-xl border p-2.5 flex items-center justify-between gap-2"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            >
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Высота
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={tile.h <= catalogItem.minH}
                  onClick={() => onResize(tile.w, Math.max(catalogItem.minH, tile.h - 1))}
                  aria-label="Уменьшить высоту"
                  className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-6 text-center text-xs font-mono font-semibold" style={{ color: 'var(--text)' }}>
                  {tile.h}
                </span>
                <button
                  type="button"
                  disabled={tile.h >= 6}
                  onClick={() => onResize(tile.w, Math.min(6, tile.h + 1))}
                  aria-label="Увеличить высоту"
                  className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Tone Picker */}
          {!isPhotoFullBleed && (
            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Фон карточки
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {TONE_OPTIONS.map((t) => {
                  const active = tile.tone === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdate({ tone: t.id })}
                      className="px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                      style={
                        active
                          ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                          : { backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }
                      }
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Photo Framing Focus */}
          {supportsFocus && (
            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Фокус кадрирования фото
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {FOCUS_OPTIONS.map((opt) => {
                  const active = (tile.imagePosition || 'center') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ imagePosition: opt.id })}
                      className="px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                      style={
                        active
                          ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                          : { backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Builder Link */}
          {tile.type === 'custom' && (
            <div
              className="rounded-2xl border p-4 space-y-2.5"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            >
              <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                Модульный конструктор блоков
              </div>
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Заголовки, тексты, фото, кнопки, теги, параметры и своя фоновая картинка.
              </p>
              <button
                type="button"
                onClick={onOpenCustomBuilder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Открыть конструктор</span>
              </button>
            </div>
          )}

          {/* Title field */}
          {tile.type !== 'profile' && tile.type !== 'custom' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Заголовок{isPhotoFullBleed ? ' (можно оставить пустым)' : ''}
              </span>
              <input
                type="text"
                value={tile.title || ''}
                onChange={(e) => onUpdate({ title: e.target.value })}
                placeholder={catalogItem.label}
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
          )}

          {/* PROFILE */}
          {tile.type === 'profile' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-16 h-16 rounded-2xl overflow-hidden border shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  {tile.avatarDataUrl || data.about.avatarUrl ? (
                    <img
                      src={tile.avatarDataUrl || data.about.avatarUrl || ''}
                      alt=""
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5" style={{ color: 'var(--muted)' }} />
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAvatarPick(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingAvatar ? 'Загружаю...' : 'Загрузить аватар'}</span>
                  </button>
                  {(tile.avatarDataUrl || data.about.avatarUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdate({ avatarDataUrl: null });
                        void onDeleteAvatar();
                      }}
                      className="px-2.5 py-1.5 rounded-xl text-xs cursor-pointer"
                      style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                    >
                      Убрать
                    </button>
                  )}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Имя
                </span>
                <input
                  type="text"
                  value={tile.displayName || ''}
                  onChange={(e) => onUpdate({ displayName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Подпись / бейдж (необязательно)
                </span>
                <input
                  type="text"
                  value={tile.tagline || ''}
                  onChange={(e) => onUpdate({ tagline: e.target.value })}
                  placeholder="Фотограф · Москва"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  О себе
                </span>
                <textarea
                  rows={3}
                  value={tile.bio ?? ''}
                  onChange={(e) => onUpdate({ bio: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none resize-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Показывать счётчики под описанием
                  </span>
                  <input
                    type="checkbox"
                    checked={tile.showStats !== false}
                    onChange={(e) => onUpdate({ showStats: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Показывать контакты
                  </span>
                  <input
                    type="checkbox"
                    checked={tile.showContacts !== false}
                    onChange={(e) => onUpdate({ showContacts: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                </label>
                {tile.showContacts !== false && (
                  <>
                    <input
                      type="text"
                      value={tile.contactsTitle ?? ''}
                      onChange={(e) => onUpdate({ contactsTitle: e.target.value })}
                      placeholder="Заголовок контактов (например, Контакты или пусто)"
                      className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    {renderLinksEditor(tile.links || [], (next) => onUpdate({ links: next }))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* LINKS */}
          {tile.type === 'links' && (
            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Список ссылок (иконка подбирается автоматически)
              </div>
              {renderLinksEditor(tile.links || [], (next) => onUpdate({ links: next }))}
            </div>
          )}

          {/* STATUS */}
          {tile.type === 'status' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Цвет индикатора
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {STATUS_COLORS.map((c) => {
                    const active = (tile.statusColor || 'green') === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onUpdate({ statusColor: c.id })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--text)' }
                            : { backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }
                        }
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.dot }} />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Текст статуса
                </span>
                <input
                  type="text"
                  value={tile.statusText || ''}
                  onChange={(e) => onUpdate({ statusText: e.target.value })}
                  placeholder="Открыт к съёмкам"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Город / локация (необязательно)
                </span>
                <input
                  type="text"
                  value={tile.statusLocation || ''}
                  onChange={(e) => onUpdate({ statusLocation: e.target.value })}
                  placeholder="Москва"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Пояснение (необязательно)
                </span>
                <input
                  type="text"
                  value={tile.text || ''}
                  onChange={(e) => onUpdate({ text: e.target.value })}
                  placeholder="Пишите в Telegram по датам"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>
          )}

          {/* PEOPLE PICKER */}
          {tile.type === 'people' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Персонажи ({selectedSubjectIds.length > 0 ? `${selectedSubjectIds.length}/8 выбрано` : 'авто — топ'})
                </span>
                {selectedSubjectIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ subjectIds: [] })}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--muted)' }}
                  >
                    Автовыбор
                  </button>
                )}
              </div>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="text"
                  value={peopleQuery}
                  onChange={(e) => setPeopleQuery(e.target.value)}
                  placeholder="Поиск по имени…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </div>
              <div
                className="max-h-56 overflow-y-auto rounded-xl border p-1.5 space-y-1"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                {filteredSubjects.slice(0, 60).map((sub) => {
                  const picked = selectedSubjectIds.includes(sub.id);
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => toggleSubjectPick(sub.id)}
                      className="w-full flex items-center gap-2 p-1.5 rounded-lg text-left text-xs cursor-pointer border"
                      style={{
                        backgroundColor: picked ? 'var(--accent-soft)' : 'transparent',
                        borderColor: picked ? 'var(--accent-border)' : 'transparent',
                        color: 'var(--text)',
                      }}
                    >
                      <img src={sub.coverCropUrl} alt="" className="w-7 h-7 rounded-lg object-cover shrink-0" />
                      <span className="truncate flex-1">{sub.name || 'без имени'}</span>
                      <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--muted)' }}>
                        {sub.photoCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* GEAR */}
          {tile.type === 'gear' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Отображение техники
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'grid', label: 'Плитки', Icon: LayoutGrid },
                      { id: 'list', label: 'Список', Icon: List },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = (tile.gearLayout ?? 'grid') === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdate({ gearLayout: id })}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                        style={
                          active
                            ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                            : { backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }
                        }
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Позиции списка
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      items: [
                        ...(tile.items || []),
                        { id: `g-${Date.now()}`, label: 'Новая позиция', value: 'Объектив', sub: '' },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить</span>
                </button>
              </div>
              {(tile.items || []).map((it: BentoListItem, idx: number) => (
                <div
                  key={it.id}
                  className="rounded-xl border p-2.5 space-y-1.5"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={it.label}
                      onChange={(e) => {
                        const next = [...(tile.items || [])];
                        next[idx] = { ...it, label: e.target.value };
                        onUpdate({ items: next });
                      }}
                      placeholder="Модель"
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <input
                      type="text"
                      value={it.value}
                      onChange={(e) => {
                        const next = [...(tile.items || [])];
                        next[idx] = { ...it, value: e.target.value };
                        onUpdate({ items: next });
                      }}
                      placeholder="Категория"
                      className="w-24 px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <div className="inline-flex items-center shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onUpdate({ items: swapItems(tile.items || [], idx, -1) })}
                        className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-30"
                        style={{ color: 'var(--muted)' }}
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === (tile.items || []).length - 1}
                        onClick={() => onUpdate({ items: swapItems(tile.items || [], idx, 1) })}
                        className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-30"
                        style={{ color: 'var(--muted)' }}
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdate({ items: (tile.items || []).filter((x) => x.id !== it.id) })}
                        className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer"
                        style={{ color: 'var(--muted)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={it.sub || ''}
                    onChange={(e) => {
                      const next = [...(tile.items || [])];
                      next[idx] = { ...it, sub: e.target.value };
                      onUpdate({ items: next });
                    }}
                    placeholder="Короткое описание (необязательно)"
                    className="w-full px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* STATS */}
          {tile.type === 'stats' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Счётчики (до 4)
                </span>
                {(tile.statsItems || []).length < 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        statsItems: [
                          ...(tile.statsItems || []),
                          { id: `s-${Date.now()}`, label: 'Показатель', value: '0' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить</span>
                  </button>
                )}
              </div>
              {(tile.statsItems || []).map((st: BentoStatItem, idx: number) => (
                <div
                  key={st.id}
                  className="rounded-xl border p-2.5 space-y-1.5"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <select
                      value={st.autoKey || 'custom'}
                      onChange={(e) => {
                        const v = e.target.value;
                        const next = [...(tile.statsItems || [])];
                        next[idx] = {
                          ...st,
                          autoKey:
                            v === 'photos' || v === 'albums' || v === 'people' || v === 'events' ? v : undefined,
                        };
                        onUpdate({ statsItems: next });
                      }}
                      className="px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    >
                      <option value="photos">Авто: Фото</option>
                      <option value="albums">Авто: Альбомы</option>
                      <option value="people">Авто: Люди</option>
                      <option value="events">Авто: Ивенты</option>
                      <option value="custom">Своё значение</option>
                    </select>
                    <input
                      type="text"
                      value={st.label}
                      onChange={(e) => {
                        const next = [...(tile.statsItems || [])];
                        next[idx] = { ...st, label: e.target.value };
                        onUpdate({ statsItems: next });
                      }}
                      placeholder="Подпись"
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <button
                      type="button"
                      onClick={() => onUpdate({ statsItems: (tile.statsItems || []).filter((x) => x.id !== st.id) })}
                      className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {!st.autoKey && (
                    <input
                      type="text"
                      value={st.value}
                      onChange={(e) => {
                        const next = [...(tile.statsItems || [])];
                        next[idx] = { ...st, value: e.target.value };
                        onUpdate({ statsItems: next });
                      }}
                      placeholder="Значение"
                      className="w-full px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* SHOWCASE PHOTO PICKER */}
          {tile.type === 'showcase' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Фото для витрины ({selectedPhotoIds.length}/4)
                </span>
                {selectedPhotoIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ photoIds: [], photoPositions: {} })}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--muted)' }}
                  >
                    Сбросить
                  </button>
                )}
              </div>

              {selectedPhotoIds.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5">
                  {selectedPhotoIds.map((pid, idx) => {
                    const photo = data.photos.find((p) => p.id === pid);
                    if (!photo) return null;
                    const pos = tile.photoPositions?.[pid];
                    return (
                      <div
                        key={pid}
                        className="rounded-xl border p-1 space-y-1"
                        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                      >
                        <div className="relative aspect-square rounded-lg overflow-hidden">
                          <img
                            src={photo.thumbUrl}
                            alt=""
                            style={pos ? { objectPosition: `${pos.x}% ${pos.y}%` } : undefined}
                            className="w-full h-full object-cover block"
                          />
                          <span
                            className="absolute top-1 left-1 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center"
                            style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                          >
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleShowcasePhoto(pid)}
                            aria-label="Убрать фото"
                            className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onUpdate({ photoIds: swapItems(selectedPhotoIds, idx, -1) })}
                            aria-label="Влево"
                            className="flex-1 h-5 rounded flex items-center justify-center cursor-pointer disabled:opacity-25 hover:bg-[var(--surface-hover)]"
                            style={{ color: 'var(--text-2)' }}
                          >
                            <ChevronLeft className="w-3 h-3" />
                          </button>
                          {pos && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...(tile.photoPositions || {}) };
                                delete next[pid];
                                onUpdate({ photoPositions: next });
                              }}
                              title="Сбросить сдвиг этого фото"
                              className="w-5 h-5 rounded flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                              style={{ color: 'var(--accent)' }}
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={idx === selectedPhotoIds.length - 1}
                            onClick={() => onUpdate({ photoIds: swapItems(selectedPhotoIds, idx, 1) })}
                            aria-label="Вправо"
                            className="flex-1 h-5 rounded flex items-center justify-center cursor-pointer disabled:opacity-25 hover:bg-[var(--surface-hover)]"
                            style={{ color: 'var(--text-2)' }}
                          >
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="text"
                  value={photoQuery}
                  onChange={(e) => setPhotoQuery(e.target.value)}
                  placeholder="Поиск фото по названию или месту…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </div>
              <div
                className="grid grid-cols-4 gap-1.5 max-h-60 overflow-y-auto p-1.5 rounded-xl border"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                {filteredPhotos.slice(0, 80).map((p) => {
                  const orderIdx = selectedPhotoIds.indexOf(p.id);
                  const picked = orderIdx >= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleShowcasePhoto(p.id)}
                      className="relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer"
                      style={{ borderColor: picked ? 'var(--accent)' : 'transparent' }}
                    >
                      <img src={p.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover block" />
                      {picked && (
                        <span
                          className="absolute top-1 right-1 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shadow"
                          style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                        >
                          {orderIdx + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TEXT NOTE */}
          {tile.type === 'text' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Текст
                </span>
                <textarea
                  rows={5}
                  value={tile.text || ''}
                  onChange={(e) => onUpdate({ text: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none resize-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Кнопка (необязательно)
                </span>
                <input
                  type="text"
                  value={tile.buttonLabel || ''}
                  onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
                  placeholder="Текст кнопки"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Ссылка кнопки
                </span>
                <input
                  type="text"
                  value={tile.buttonUrl || ''}
                  onChange={(e) => onUpdate({ buttonUrl: e.target.value })}
                  placeholder="https://... или /albums"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>
          )}

          {/* CHARACTER */}
          {tile.type === 'character' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Подзаголовок
                </span>
                <input
                  type="text"
                  value={tile.text || ''}
                  onChange={(e) => onUpdate({ text: e.target.value })}
                  placeholder="Вид, мастер или краткая подпись"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
              <div className="space-y-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Обложка карточки
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={charImgInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCharImgPick(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => charImgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Своя картинка</span>
                  </button>
                  {tile.customImageUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdate({ customImageUrl: null })}
                      className="px-2.5 py-1.5 rounded-xl text-xs cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      По умолчанию
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* WITH-ME */}
          {tile.type === 'with-me' && (
            <label className="block space-y-1">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Текст кнопки
              </span>
              <input
                type="text"
                value={tile.buttonLabel || ''}
                onChange={(e) => onUpdate({ buttonLabel: e.target.value })}
                placeholder="Прислать фото"
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
            </label>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onDuplicate}
              title="Дублировать плитку"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
              style={{ borderColor: 'var(--border)', color: 'var(--text-2)' }}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Копия</span>
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Удалить плитку"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--danger-soft)]"
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Удалить</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Готово</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
