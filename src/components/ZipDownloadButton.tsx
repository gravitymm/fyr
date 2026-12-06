import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Sparkles } from 'lucide-react';

interface ZipDownloadButtonProps {
  originalUrl: string;
  webUrl: string;
  count: number;
  label?: string;
  onStartDownload?: (quality: 'original' | 'web') => void;
  variant?: 'pill' | 'compact' | 'icon';
  iconOnlyOnMobile?: boolean;
}

export function ZipDownloadButton({
  originalUrl,
  webUrl,
  count,
  label = 'Скачать ZIP',
  onStartDownload,
  variant = 'pill',
  iconOnlyOnMobile = false,
}: ZipDownloadButtonProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (count <= 0) return null;

  return (
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        title={`Скачать все ${count} фото одним ZIP-архивом`}
        className={
          variant === 'icon'
            ? 'w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)] shrink-0'
            : variant === 'compact'
              ? iconOnlyOnMobile
                ? 'inline-flex items-center justify-center gap-1.5 h-7 w-7 sm:h-8 sm:w-auto sm:px-3 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--surface-hover)] shrink-0'
                : 'inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--surface-hover)]'
              : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--surface-hover)]'
        }
        style={{
          backgroundColor: 'var(--surface-2)',
          borderColor: open ? 'var(--accent-border)' : 'var(--border)',
          color: open ? 'var(--accent)' : 'var(--text)',
        }}
      >
        <Download className={variant === 'icon' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
        {variant !== 'icon' && (
          <>
            <span className={iconOnlyOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
            <ChevronDown
              className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''} ${
                iconOnlyOnMobile ? 'hidden sm:inline' : ''
              }`}
            />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-60 rounded-2xl border shadow-2xl p-1.5 z-40 space-y-1 animate-fade-in"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <a
            href={originalUrl}
            download
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onStartDownload?.('original');
            }}
            className="flex items-start gap-2.5 px-3 py-2 rounded-xl transition-colors hover:bg-[var(--surface-hover)]"
          >
            <Download className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                Оригиналы
              </div>
              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Полное качество · {count} фото
              </div>
            </div>
          </a>

          <a
            href={webUrl}
            download
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onStartDownload?.('web');
            }}
            className="flex items-start gap-2.5 px-3 py-2 rounded-xl transition-colors hover:bg-[var(--surface-hover)]"
          >
            <Sparkles className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--text-2)' }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                Для соцсетей
              </div>
              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Лёгкий WebP · скачается быстрее
              </div>
            </div>
          </a>
        </div>
      )}
    </div>
  );
}
