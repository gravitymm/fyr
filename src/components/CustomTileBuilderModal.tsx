import { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Layers,
  Link2,
  List,
  Minus,
  Plus,
  Tag,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { BentoCustomBlock, BentoCustomBlockType, BentoTile, BentoTone, Photo } from '../../shared/types';

export function createDefaultCustomBlock(type: BentoCustomBlockType): BentoCustomBlock {
  const id = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'heading':
      return { id, type, text: 'Заголовок', size: 'md', align: 'left' };
    case 'text':
      return { id, type, text: 'Текст или описание внутри плитки.', align: 'left' };
    case 'image':
      return { id, type, imageUrl: null, photoId: null, caption: '', height: 'md' };
    case 'button':
      return { id, type, label: 'Открыть', url: 'https://', variant: 'accent' };
    case 'badges':
      return { id, type, tags: ['Тег 1', 'Тег 2'] };
    case 'kv':
      return { id, type, keyLabel: 'Параметр', valText: 'Значение' };
    case 'divider':
      return { id, type };
  }
}

function resolveButtonHref(raw: string): { href: string; internal: boolean } | null {
  const s = (raw || '').trim();
  if (!s) return null;
  if (s.startsWith('/')) return { href: s, internal: true };
  if (/^https?:\/\//i.test(s) || /^mailto:/i.test(s)) return { href: s, internal: false };
  if (s.startsWith('@') && s.length > 1) {
    return { href: `https://t.me/${s.slice(1).replace(/[^a-zA-Z0-9_]/g, '')}`, internal: false };
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return { href: `https://${s}`, internal: false };
  return null;
}

async function fileToResizedDataUrl(file: File, maxDim = 960): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Не удалось декодировать изображение'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.84));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

interface CustomTileContentProps {
  tile: BentoTile;
  photos: Photo[];
  interactive?: boolean;
  onOpenPhotoById?: (id: string) => void;
  onNavigatePath?: (path: string) => void;
}

export function CustomTileContent({
  tile,
  photos,
  interactive = true,
  onOpenPhotoById,
  onNavigatePath,
}: CustomTileContentProps) {
  const blocks = tile.customBlocks || [];
  const hasBg = Boolean(tile.customBgUrl);
  const darkSurface = hasBg || tile.tone === 'photo';
  const textColor = darkSurface ? '#ffffff' : 'var(--text)';
  const mutedColor = darkSurface ? 'rgba(255,255,255,0.78)' : 'var(--text-2)';
  const subtleColor = darkSurface ? 'rgba(255,255,255,0.62)' : 'var(--muted)';
  const dividerColor = darkSurface ? 'rgba(255,255,255,0.16)' : 'var(--border)';

  const photoMap = new Map<string, Photo>();
  for (const p of photos) photoMap.set(p.id, p);

  return (
    <div className="relative w-full h-full flex flex-col justify-start gap-2.5">
      {blocks.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-4 gap-1.5">
          <Layers className="w-5 h-5" style={{ color: subtleColor }} />
          <div className="text-xs font-medium" style={{ color: mutedColor }}>
            Пустая плитка — добавь блоки в конструкторе
          </div>
        </div>
      ) : (
        blocks.map((blk) => {
          const alignClass = blk.align === 'center' ? 'text-center items-center' : 'text-left items-start';

          if (blk.type === 'heading') {
            const sizeClass =
              blk.size === 'lg'
                ? 'text-lg sm:text-xl font-bold tracking-tight'
                : blk.size === 'sm'
                  ? 'text-xs font-semibold uppercase tracking-wider'
                  : 'text-sm sm:text-[15px] font-semibold tracking-tight';
            return (
              <div
                key={blk.id}
                className={`${sizeClass} ${blk.align === 'center' ? 'text-center' : 'text-left'} leading-snug`}
                style={{ color: blk.size === 'sm' ? subtleColor : textColor }}
              >
                {blk.text || 'Заголовок'}
              </div>
            );
          }

          if (blk.type === 'text') {
            return (
              <p
                key={blk.id}
                className={`text-[13px] leading-relaxed whitespace-pre-line ${
                  blk.align === 'center' ? 'text-center' : 'text-left'
                }`}
                style={{ color: mutedColor }}
              >
                {blk.text}
              </p>
            );
          }

          if (blk.type === 'image') {
            const linkedPhoto = blk.photoId ? photoMap.get(blk.photoId) : undefined;
            const src = blk.imageUrl || linkedPhoto?.mediumUrl || linkedPhoto?.thumbUrl || null;
            const heightClass =
              blk.height === 'sm' ? 'h-24' : blk.height === 'lg' ? 'h-52' : 'h-36';
            if (!src) {
              return (
                <div
                  key={blk.id}
                  className={`${heightClass} w-full rounded-xl border border-dashed flex items-center justify-center gap-1.5 text-xs`}
                  style={{
                    borderColor: dividerColor,
                    color: subtleColor,
                    backgroundColor: darkSurface ? 'rgba(255,255,255,0.06)' : 'var(--surface-2)',
                  }}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Фото не выбрано</span>
                </div>
              );
            }
            const canOpen = interactive && Boolean(blk.photoId) && Boolean(onOpenPhotoById);
            return (
              <figure key={blk.id} className="w-full space-y-1">
                <div
                  onClick={canOpen ? () => onOpenPhotoById?.(blk.photoId!) : undefined}
                  className={`w-full ${heightClass} rounded-xl overflow-hidden border ${
                    canOpen ? 'cursor-pointer group/cimg' : ''
                  }`}
                  style={{
                    borderColor: dividerColor,
                    backgroundColor: darkSurface ? 'rgba(0,0,0,0.3)' : 'var(--surface-2)',
                  }}
                >
                  <img
                    src={src}
                    alt={blk.caption || ''}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-cover block ${
                      canOpen ? 'transition-transform duration-300 group-hover/cimg:scale-[1.03]' : ''
                    }`}
                  />
                </div>
                {blk.caption?.trim() && (
                  <figcaption className="text-[11px] truncate" style={{ color: subtleColor }}>
                    {blk.caption}
                  </figcaption>
                )}
              </figure>
            );
          }

          if (blk.type === 'button') {
            const resolved = resolveButtonHref(blk.url || '');
            const isAccent = blk.variant !== 'subtle';
            const btnStyle = isAccent
              ? {
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                  borderColor: 'var(--accent)',
                }
              : darkSurface
                ? {
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    color: '#ffffff',
                    borderColor: 'rgba(255,255,255,0.2)',
                  }
                : {
                    backgroundColor: 'var(--surface-2)',
                    color: 'var(--text)',
                    borderColor: 'var(--border-strong)',
                  };

            const content = (
              <>
                <span className="truncate">{blk.label || 'Открыть'}</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </>
            );

            return (
              <div key={blk.id} className={`flex ${alignClass}`}>
                {interactive && resolved ? (
                  resolved.internal ? (
                    <button
                      type="button"
                      onClick={() => onNavigatePath?.(resolved.href)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
                      style={btnStyle}
                    >
                      {content}
                    </button>
                  ) : (
                    <a
                      href={resolved.href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium transition-opacity hover:opacity-90"
                      style={btnStyle}
                    >
                      {content}
                    </a>
                  )
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium"
                    style={btnStyle}
                  >
                    {content}
                  </span>
                )}
              </div>
            );
          }

          if (blk.type === 'badges') {
            const tags = (blk.tags || []).map((t) => t.trim()).filter(Boolean);
            if (tags.length === 0) return null;
            return (
              <div
                key={blk.id}
                className={`flex flex-wrap gap-1.5 ${blk.align === 'center' ? 'justify-center' : 'justify-start'}`}
              >
                {tags.map((tag, i) => (
                  <span
                    key={`${blk.id}-${i}`}
                    className="px-2.5 py-0.5 rounded-full border text-[11px] font-medium"
                    style={
                      darkSurface
                        ? {
                            backgroundColor: 'rgba(255,255,255,0.12)',
                            borderColor: 'rgba(255,255,255,0.18)',
                            color: '#ffffff',
                          }
                        : {
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-2)',
                          }
                    }
                  >
                    {tag}
                  </span>
                ))}
              </div>
            );
          }

          if (blk.type === 'kv') {
            return (
              <div
                key={blk.id}
                className="flex items-baseline justify-between gap-3 text-xs py-1 border-b last:border-b-0"
                style={{ borderColor: dividerColor }}
              >
                <span className="truncate" style={{ color: subtleColor }}>
                  {blk.keyLabel || 'Параметр'}
                </span>
                <span className="font-medium text-right truncate" style={{ color: textColor }}>
                  {blk.valText || '—'}
                </span>
              </div>
            );
          }

          if (blk.type === 'divider') {
            return <div key={blk.id} className="w-full h-px my-0.5" style={{ backgroundColor: dividerColor }} />;
          }

          return null;
        })
      )}
    </div>
  );
}

const BLOCK_PALETTE: Array<{ type: BentoCustomBlockType; label: string; icon: typeof Type }> = [
  { type: 'heading', label: 'Заголовок', icon: Type },
  { type: 'text', label: 'Текст', icon: AlignLeft },
  { type: 'image', label: 'Фото', icon: ImageIcon },
  { type: 'button', label: 'Кнопка', icon: Link2 },
  { type: 'badges', label: 'Теги', icon: Tag },
  { type: 'kv', label: 'Пара', icon: List },
  { type: 'divider', label: 'Линия', icon: Minus },
];

interface CustomTileBuilderModalProps {
  tile: BentoTile | null;
  photos: Photo[];
  onChange: (patch: Partial<BentoTile>) => void;
  onClose: () => void;
}

export function CustomTileBuilderModal({
  tile,
  photos,
  onChange,
  onClose,
}: CustomTileBuilderModalProps) {
  const [galleryPickerBlockId, setGalleryPickerBlockId] = useState<string | null>(null);
  const [bgPickerOpen, setBgPickerOpen] = useState(false);

  useEffect(() => {
    if (!tile) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tile, onClose]);

  if (!tile) return null;

  const blocks = tile.customBlocks || [];

  const updateBlocks = (next: BentoCustomBlock[]) => {
    onChange({ customBlocks: next });
  };

  const addBlock = (type: BentoCustomBlockType) => {
    updateBlocks([...blocks, createDefaultCustomBlock(type)]);
  };

  const patchBlock = (id: string, patch: Partial<BentoCustomBlock>) => {
    updateBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    updateBlocks(copy);
  };

  const removeBlock = (id: string) => {
    updateBlocks(blocks.filter((b) => b.id !== id));
    if (galleryPickerBlockId === id) setGalleryPickerBlockId(null);
  };

  const fieldStyle = {
    backgroundColor: 'var(--surface-2)',
    borderColor: 'var(--border)',
    color: 'var(--text)',
  };

  const hasBg = Boolean(tile.customBgUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Конструктор плитки"
      onClick={onClose}
    >
      <div
        className="fyr-rise w-full max-w-4xl max-h-[90vh] rounded-t-[28px] sm:rounded-[28px] shadow-2xl flex flex-col overflow-hidden pb-safe"
        style={{ backgroundColor: 'var(--md-surface-container-high)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--md-outline-variant)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-5 h-5 shrink-0" style={{ color: 'var(--md-primary)' }} />
            <h2 className="font-brand text-[19px] truncate" style={{ color: 'var(--text)' }}>
              Конструктор плитки
            </h2>
            <span
              className="text-xs tabular-nums px-2.5 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--md-surface-container-highest)', color: 'var(--text-2)' }}
            >
              {tile.w}×{tile.h}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-5 rounded-full text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
            >
              Готово
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              style={{ backgroundColor: 'var(--md-surface-container-highest)', color: 'var(--text)' }}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Two-column body: Live Preview + Block Editor */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Live WYSIWYG Preview & Appearance */}
          <div
            className="lg:col-span-5 p-4 sm:p-5 border-b lg:border-b-0 lg:border-r flex flex-col gap-3.5 overflow-y-auto"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Предпросмотр
              </span>
              {/* Tone selector */}
              <div
                className="inline-flex items-center h-7 p-[2px] rounded-full border text-[11px]"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                {(
                  [
                    { id: 'default', label: 'Обычный' },
                    { id: 'accent', label: 'Акцент' },
                    { id: 'photo', label: 'Тёмный' },
                  ] as Array<{ id: BentoTone; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange({ tone: t.id })}
                    className="h-full inline-flex items-center px-2.5 rounded-full cursor-pointer transition-colors"
                    style={
                      tile.tone === t.id
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                        : { color: 'var(--muted)' }
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Tile Card Preview */}
            <div
              className="relative rounded-3xl border overflow-hidden p-5 min-h-[210px] shadow-lg"
              style={
                hasBg || tile.tone === 'photo'
                  ? { backgroundColor: '#121318', borderColor: 'rgba(255,255,255,0.14)' }
                  : tile.tone === 'accent'
                    ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }
                    : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }
              }
            >
              {hasBg && tile.customBgUrl && (
                <>
                  <img
                    src={tile.customBgUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/40" />
                </>
              )}
              <div className="relative z-10">
                <CustomTileContent tile={tile} photos={photos} interactive={false} />
              </div>
            </div>

            {/* Optional Background Image for the whole tile */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                  Фон плитки (необязательно)
                </span>
                <div className="flex items-center gap-1.5">
                  <label
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:bg-[var(--surface-hover)]"
                    style={fieldStyle}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Файл</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void fileToResizedDataUrl(f, 1100).then((url) => onChange({ customBgUrl: url }));
                      }}
                    />
                  </label>
                  {photos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBgPickerOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:bg-[var(--surface-hover)]"
                      style={fieldStyle}
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>Из галереи</span>
                    </button>
                  )}
                  {hasBg && (
                    <button
                      type="button"
                      onClick={() => onChange({ customBgUrl: null })}
                      title="Убрать фон"
                      className="w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer"
                      style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {bgPickerOpen && photos.length > 0 && (
                <div
                  className="grid grid-cols-5 gap-1.5 p-2 rounded-2xl border max-h-36 overflow-y-auto"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                  {photos.slice(0, 25).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onChange({ customBgUrl: p.mediumUrl });
                        setBgPickerOpen(false);
                      }}
                      className="aspect-square rounded-lg overflow-hidden border cursor-pointer hover:border-[var(--accent)]"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <img src={p.thumbUrl} alt={p.title} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Add & Arrange Blocks */}
          <div className="lg:col-span-7 p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto">
            {/* Block Palette */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Добавить блок внутрь плитки
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BLOCK_PALETTE.map(({ type, label, icon: Icon }) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => addBlock(type)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--text)',
                    }}
                  >
                    <Plus className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                    <Icon className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Blocks Stack */}
            <div className="space-y-2.5">
              {blocks.length === 0 ? (
                <div
                  className="rounded-2xl border border-dashed py-10 px-4 text-center text-xs"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
                >
                  Нажми на любую кнопку выше, чтобы добавить заголовок, текст, фото, кнопку, теги или характеристики.
                </div>
              ) : (
                blocks.map((blk, idx) => {
                  const meta = BLOCK_PALETTE.find((b) => b.type === blk.type);
                  return (
                    <div
                      key={blk.id}
                      className="rounded-2xl border p-3 space-y-2.5"
                      style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                    >
                      {/* Block row header */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold" style={{ color: 'var(--muted)' }}>
                          {idx + 1}. {meta?.label || blk.type}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveBlock(idx, -1)}
                            title="Выше"
                            className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30"
                            style={fieldStyle}
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === blocks.length - 1}
                            onClick={() => moveBlock(idx, 1)}
                            title="Ниже"
                            className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30"
                            style={fieldStyle}
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeBlock(blk.id)}
                            title="Удалить блок"
                            className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer"
                            style={{ ...fieldStyle, color: 'var(--danger)' }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Block-specific fields */}
                      {blk.type === 'heading' && (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={blk.text || ''}
                            placeholder="Текст заголовка"
                            onChange={(e) => patchBlock(blk.id, { text: e.target.value })}
                            className="w-full px-3 py-1.5 rounded-xl border text-xs font-semibold focus:outline-none"
                            style={fieldStyle}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex gap-1">
                              {(['sm', 'md', 'lg'] as const).map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => patchBlock(blk.id, { size: sz })}
                                  className="px-2 py-0.5 rounded-md border text-[11px] uppercase cursor-pointer"
                                  style={
                                    (blk.size || 'md') === sz
                                      ? {
                                          backgroundColor: 'var(--accent-soft)',
                                          borderColor: 'var(--accent-border)',
                                          color: 'var(--accent)',
                                        }
                                      : fieldStyle
                                  }
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => patchBlock(blk.id, { align: 'left' })}
                                className="w-7 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                                style={
                                  (blk.align || 'left') === 'left'
                                    ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                    : fieldStyle
                                }
                              >
                                <AlignLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => patchBlock(blk.id, { align: 'center' })}
                                className="w-7 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                                style={
                                  blk.align === 'center'
                                    ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                    : fieldStyle
                                }
                              >
                                <AlignCenter className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {blk.type === 'text' && (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            value={blk.text || ''}
                            placeholder="Любой текст, описание или заметка…"
                            onChange={(e) => patchBlock(blk.id, { text: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border text-xs leading-relaxed resize-y focus:outline-none"
                            style={fieldStyle}
                          />
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => patchBlock(blk.id, { align: 'left' })}
                              className="w-7 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                              style={
                                (blk.align || 'left') === 'left'
                                  ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                  : fieldStyle
                              }
                            >
                              <AlignLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => patchBlock(blk.id, { align: 'center' })}
                              className="w-7 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                              style={
                                blk.align === 'center'
                                  ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                  : fieldStyle
                              }
                            >
                              <AlignCenter className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      {blk.type === 'image' && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <label
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:bg-[var(--surface-hover)]"
                                style={fieldStyle}
                              >
                                <Upload className="w-3 h-3" />
                                <span>Загрузить фото</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = '';
                                    if (f) {
                                      void fileToResizedDataUrl(f, 960).then((url) =>
                                        patchBlock(blk.id, { imageUrl: url, photoId: null })
                                      );
                                    }
                                  }}
                                />
                              </label>
                              {photos.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setGalleryPickerBlockId((cur) => (cur === blk.id ? null : blk.id))
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:bg-[var(--surface-hover)]"
                                  style={fieldStyle}
                                >
                                  <ImageIcon className="w-3 h-3" />
                                  <span>Из галереи</span>
                                </button>
                              )}
                            </div>

                            <div className="inline-flex items-center gap-1">
                              <span className="text-[11px] mr-0.5" style={{ color: 'var(--muted)' }}>
                                Высота:
                              </span>
                              {(['sm', 'md', 'lg'] as const).map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => patchBlock(blk.id, { height: h })}
                                  className="px-2 py-0.5 rounded-md border text-[11px] uppercase cursor-pointer"
                                  style={
                                    (blk.height || 'md') === h
                                      ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                      : fieldStyle
                                  }
                                >
                                  {h}
                                </button>
                              ))}
                            </div>
                          </div>

                          {galleryPickerBlockId === blk.id && photos.length > 0 && (
                            <div
                              className="grid grid-cols-6 gap-1.5 p-2 rounded-xl border max-h-40 overflow-y-auto"
                              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                            >
                              {photos.slice(0, 30).map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    patchBlock(blk.id, { photoId: p.id, imageUrl: null });
                                    setGalleryPickerBlockId(null);
                                  }}
                                  className="aspect-square rounded-lg overflow-hidden border cursor-pointer hover:border-[var(--accent)]"
                                  style={{
                                    borderColor: blk.photoId === p.id ? 'var(--accent)' : 'var(--border)',
                                  }}
                                >
                                  <img src={p.thumbUrl} alt={p.title} className="w-full h-full object-cover" />
                                </button>
                              ))}
                            </div>
                          )}

                          <input
                            type="text"
                            value={blk.caption || ''}
                            placeholder="Подпись под фото (необязательно)"
                            onChange={(e) => patchBlock(blk.id, { caption: e.target.value })}
                            className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                            style={fieldStyle}
                          />
                        </div>
                      )}

                      {blk.type === 'button' && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={blk.label || ''}
                              placeholder="Текст кнопки"
                              onChange={(e) => patchBlock(blk.id, { label: e.target.value })}
                              className="px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                              style={fieldStyle}
                            />
                            <input
                              type="text"
                              value={blk.url || ''}
                              placeholder="https://..., @user или /albums"
                              onChange={(e) => patchBlock(blk.id, { url: e.target.value })}
                              className="px-3 py-1.5 rounded-xl border text-xs font-mono focus:outline-none"
                              style={fieldStyle}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex gap-1">
                              {(
                                [
                                  { id: 'accent', label: 'Акцентная' },
                                  { id: 'subtle', label: 'Спокойная' },
                                ] as const
                              ).map((v) => (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => patchBlock(blk.id, { variant: v.id })}
                                  className="px-2.5 py-0.5 rounded-md border text-[11px] cursor-pointer"
                                  style={
                                    (blk.variant || 'accent') === v.id
                                      ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                      : fieldStyle
                                  }
                                >
                                  {v.label}
                                </button>
                              ))}
                            </div>
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => patchBlock(blk.id, { align: 'left' })}
                                className="w-7 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                                style={
                                  (blk.align || 'left') === 'left'
                                    ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                    : fieldStyle
                                }
                              >
                                <AlignLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => patchBlock(blk.id, { align: 'center' })}
                                className="w-7 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                                style={
                                  blk.align === 'center'
                                    ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                    : fieldStyle
                                }
                              >
                                <AlignCenter className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {blk.type === 'badges' && (
                        <input
                          type="text"
                          value={(blk.tags || []).join(', ')}
                          placeholder="Теги через запятую: Москва, Canon EOS R, Портреты"
                          onChange={(e) =>
                            patchBlock(blk.id, {
                              tags: e.target.value.split(',').map((s) => s.trimStart()),
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                          style={fieldStyle}
                        />
                      )}

                      {blk.type === 'kv' && (
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={blk.keyLabel || ''}
                            placeholder="Название (напр. Город)"
                            onChange={(e) => patchBlock(blk.id, { keyLabel: e.target.value })}
                            className="px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                            style={fieldStyle}
                          />
                          <input
                            type="text"
                            value={blk.valText || ''}
                            placeholder="Значение (напр. Москва)"
                            onChange={(e) => patchBlock(blk.id, { valText: e.target.value })}
                            className="px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                            style={fieldStyle}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
