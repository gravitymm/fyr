import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import folderOff from '@material-symbols/svg-400/rounded/folder_off.svg?raw';
import folderZip from '@material-symbols/svg-400/rounded/folder_zip.svg?raw';
import priority from '@material-symbols/svg-400/rounded/priority_high.svg?raw';
import schedule from '@material-symbols/svg-400/rounded/schedule.svg?raw';
import map from '@material-symbols/svg-400/rounded/map.svg?raw';
import { Icon } from '../m3/Icon';
import { reducedMotion } from '../m3/motion';
import { Shape } from '../m3/shapes';
import type { UploadItemStatus } from '../UploadProgressWidget';
import { formatBytes } from './UploadJobStore';
import './Upload.css';

const EXTRA = { folderOff, folderZip, priority, schedule, map };

/** Значки, которых нет в общем наборе m3/Icon. */
export function UploadIcon({ name, size = 24 }: { name: keyof typeof EXTRA; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="m3-icon"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: EXTRA[name] }}
    />
  );
}

/** Маленькая картинка для списка: большие файлы целиком на экран не выводим. */
export async function buildTinyPreview(file: File): Promise<{ url: string; ratio: number } | null> {
  try {
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(file, { resizeWidth: 360, resizeQuality: 'medium' });
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return null;
      }
      ctx.drawImage(bitmap, 0, 0);
      const ratio = bitmap.width / bitmap.height;
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.75));
      return blob ? { url: URL.createObjectURL(blob), ratio } : null;
    }
  } catch {
    // Браузер не смог прочитать файл: покажем его имя
  }
  return null;
}

export function DashedFrame() {
  return (
    <svg className="upl-dash" aria-hidden="true">
      <rect />
    </svg>
  );
}

/** Одна строка полей с подписью внутри рамки. */
export function UploadField({
  label,
  icon,
  trailing,
  children,
}: {
  label: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="upl-field" data-icon={icon ? '' : undefined}>
      {icon && (
        <span
          className="absolute left-4 top-0 h-14 flex items-center pointer-events-none"
          style={{ color: 'var(--text-2)' }}
        >
          {icon}
        </span>
      )}
      <label htmlFor={id} className="upl-label">
        {label}
      </label>
      {children(id)}
      {trailing}
    </div>
  );
}

export function UploadSwitch({
  checked,
  onChange,
  disabled,
  title,
  sub,
  className = '',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  title: string;
  sub?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`w-full flex items-center justify-between gap-3 px-4 text-left cursor-pointer disabled:cursor-default ${className}`}
      style={{ background: 'var(--upl-inset)' }}
    >
      <span className="min-w-0">
        <span className="block text-base font-medium">{title}</span>
        {sub && (
          <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
            {sub}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="relative shrink-0 w-[52px] h-8 rounded-full border-2 transition-colors duration-300"
        style={{
          background: checked ? 'var(--md-primary)' : 'var(--surface-hover)',
          borderColor: checked ? 'var(--md-primary)' : 'var(--md-outline)',
        }}
      >
        <span
          className="absolute top-1/2 left-0 w-6 h-6 rounded-full flex items-center justify-center"
          style={{
            background: checked ? 'var(--md-on-primary)' : 'var(--md-outline)',
            color: 'var(--md-primary)',
            transform: `translate(${checked ? 22 : 2}px, -50%) scale(${checked ? 1 : 0.67})`,
            transition: 'transform 420ms var(--spring), background-color 200ms',
          }}
        >
          {checked && <Icon name="check" size={16} />}
        </span>
      </span>
    </button>
  );
}

const MID = 8;
const THICK = 8;
const WAVE = 41;

/** Волнистый индикатор Material 3: волна бежит, пока идёт работа, и распрямляется в конце. */
export function WavyProgress({
  value,
  running,
  tone = 'var(--md-primary)',
  label,
}: {
  value: number;
  running: boolean;
  tone?: string;
  label: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  const trackRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const live = useRef({ shown: 0, amp: 0, phase: 0 });

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const still = reducedMotion();
    let width = svg.clientWidth;
    let raf = 0;
    let last = performance.now();

    function draw() {
      const { shown, amp, phase } = live.current;
      const start = THICK / 2;
      const span = Math.max(0, width - THICK);
      const end = start + (span * shown) / 100;
      let d = '';
      for (let x = start; ; x = Math.min(end, x + 3)) {
        d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${(MID + amp * Math.sin(((x - phase) / WAVE) * Math.PI * 2)).toFixed(2)}`;
        if (x >= end) break;
      }
      lineRef.current?.setAttribute('d', `${d}l0 0`);
      const from = end + THICK + 4;
      const to = width - THICK / 2;
      trackRef.current?.setAttribute('d', from < to ? `M${from.toFixed(1)} ${MID}L${to} ${MID}` : '');
      dotRef.current?.setAttribute('cx', String(to));
      dotRef.current?.setAttribute('r', from < to ? '2' : '0');
    }

    function step(now: number) {
      const s = live.current;
      const dt = Math.max(0, Math.min(64, now - last));
      last = now;
      const ampTarget = running && !still ? 3 : 0;
      const k = still ? 1 : 1 - Math.exp(-dt / 160);
      s.shown += (value - s.shown) * k;
      s.amp += (ampTarget - s.amp) * k;
      s.phase += running && !still ? dt * 0.03 : 0;
      const settled = Math.abs(value - s.shown) < 0.1 && Math.abs(ampTarget - s.amp) < 0.05;
      if (settled) s.shown = value;
      draw();
      if (!settled || (running && !still)) raf = requestAnimationFrame(step);
    }

    const ro = new ResizeObserver(() => {
      width = svg.clientWidth;
      draw();
    });
    ro.observe(svg);
    raf = requestAnimationFrame(step);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, running]);

  return (
    <svg
      ref={svgRef}
      className="block w-full h-4"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      fill="none"
      strokeWidth={THICK}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path ref={trackRef} stroke="var(--md-secondary-container)" />
      <path ref={lineRef} style={{ stroke: tone, transition: 'stroke 300ms' }} />
      <circle ref={dotRef} cy={MID} style={{ fill: tone }} />
    </svg>
  );
}

const STATUS_TEXT: Record<UploadItemStatus, string> = {
  queued: 'В очереди',
  uploading: 'Отправляется',
  extracting: 'Распаковывается',
  processing: 'Обрабатывается',
  done: 'Готово',
  skipped: 'Дубликат',
  error: 'Ошибка',
};

/** Снимок или архив в окне: имя вместо картинки, если её нет, и знак состояния. */
export function UploadThumb({
  name,
  url,
  archiveSize,
  status,
  error,
  onRemove,
  index,
  className = '',
  style,
}: {
  name: string;
  url: string | null;
  /** Размер в байтах, если это архив */
  archiveSize?: number;
  status?: UploadItemStatus;
  error?: string;
  onRemove?: () => void;
  index: number;
  className?: string;
  style?: CSSProperties;
}) {
  const busy = status === 'uploading' || status === 'extracting' || status === 'processing';
  const badge = status === 'done' ? 'done' : status === 'skipped' ? 'skipped' : status === 'error' ? 'error' : null;
  // Задержка считается один раз: новые снимки выходят волной, а не ждут всех прежних
  const [order] = useState(() => index % 12);
  return (
    <div
      className={`upl-thumb ${className}`}
      data-status={status}
      title={[name, status && STATUS_TEXT[status], error].filter(Boolean).join(', ')}
      style={{ '--i': order, ...style } as CSSProperties}
    >
      {url ? (
        <img src={url} alt={name} decoding="async" className="block w-full h-full object-cover" />
      ) : (
        <span className="upl-file w-full h-full flex flex-col items-center justify-center gap-0.5 p-1.5 text-center">
          {archiveSize !== undefined && (
            <span style={{ color: 'var(--md-primary)' }} className="flex">
              <UploadIcon name="folderZip" size={24} />
            </span>
          )}
          <span className="max-w-full text-xs font-medium leading-tight line-clamp-2 break-all">{name}</span>
          {archiveSize !== undefined && (
            <span className="hidden md:block text-xs" style={{ color: 'var(--text-2)' }}>
              {formatBytes(archiveSize)}
            </span>
          )}
        </span>
      )}

      {busy && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="upl-spin">
            <Shape shape="burst" className="w-7 h-7" style={{ background: 'var(--md-primary)' }} />
          </span>
        </span>
      )}
      {badge && (
        <span
          key={badge}
          className="upl-badge absolute right-1.5 bottom-1.5 md:right-2.5 md:bottom-2.5 w-5 h-5 rounded-full flex items-center justify-center"
          style={
            badge === 'done'
              ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
              : badge === 'error'
                ? { background: 'var(--danger)', color: 'var(--md-surface)' }
                : { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
          }
        >
          {badge === 'error' ? (
            <UploadIcon name="priority" size={14} />
          ) : (
            <Icon name={badge === 'done' ? 'check' : 'copy'} size={badge === 'done' ? 16 : 12} />
          )}
        </span>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Убрать ${name}`}
          title="Убрать"
          className="upl-remove upl-hit absolute top-1.5 right-1.5 w-6 h-6 md:w-7 md:h-7 rounded-full flex items-center justify-center cursor-pointer"
          style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}

/** Каркас окна: затемнение, лист или диалог, прокрутка внутри и кнопки, которые всегда на виду. */
export function UploadDialog({
  label,
  widthClass,
  onClose,
  onSubmit,
  onDropFiles,
  footer,
  children,
}: {
  label: string;
  widthClass: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  /** Файлы, отпущенные мимо рамки, но внутри окна */
  onDropFiles: { over: (e: React.DragEvent) => void; leave: (e: React.DragEvent) => void; drop: (e: React.DragEvent) => void };
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="upl-scrim fixed inset-0 z-50 bg-black/60 flex items-end md:items-center justify-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
      onDragOver={onDropFiles.over}
      onDragLeave={onDropFiles.leave}
      onDrop={onDropFiles.drop}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className={`upl-dialog fx-sheet relative w-full ${widthClass} max-h-[calc(100dvh-40px)] md:max-h-[calc(100dvh-32px)] flex flex-col rounded-t-[28px] md:rounded-[28px] overflow-hidden shadow-2xl`}
      >
        <span
          aria-hidden="true"
          className="md:hidden absolute top-4 left-1/2 -translate-x-1/2 w-8 h-1 rounded-full"
          style={{ background: 'var(--md-outline)' }}
        />
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar px-4 pt-10 md:px-6 md:pt-6">{children}</div>
        <div className="shrink-0 px-4 pt-4 pb-safe-5 md:px-6 md:pb-6 flex items-center justify-end gap-2">{footer}</div>
      </form>
    </div>
  );
}

export const footerMain =
  'upl-btn w-full h-14 px-6 md:w-auto md:h-10 md:px-4 inline-flex items-center justify-center gap-2 text-base md:text-sm font-medium whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-default md:min-w-[106px]';
export const footerText =
  'upl-btn upl-hit relative hidden md:inline-flex h-10 px-4 items-center justify-center text-sm font-medium cursor-pointer hover:bg-[var(--accent-soft)] disabled:opacity-45 disabled:cursor-default';
