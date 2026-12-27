import { useEffect, useRef, useState } from 'react';
import { Icon } from './m3/Icon';

interface ZipDownloadButtonProps {
  originalUrl: string;
  webUrl: string;
  count: number;
  label?: string;
  onStartDownload?: (quality: 'original' | 'web') => void;
  variant?: 'pill' | 'compact' | 'icon';
  iconOnlyOnMobile?: boolean;
  placement?: 'bottom-right' | 'top-left';
}

export function ZipDownloadButton({
  originalUrl,
  webUrl,
  count,
  label = 'Скачать ZIP',
  onStartDownload,
  variant = 'pill',
  iconOnlyOnMobile = false,
  placement = 'bottom-right',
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
        className={`inline-flex items-center justify-center gap-2 h-10 shrink-0 rounded-full text-sm font-medium cursor-pointer ${
          variant === 'icon' ? 'w-10' : iconOnlyOnMobile ? 'w-10 sm:w-auto sm:px-4' : 'px-4'
        }`}
        style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
      >
        <Icon name="download" size={20} />
        {variant !== 'icon' && (
          <>
            <span className={iconOnlyOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
            <span className={iconOnlyOnMobile ? 'hidden sm:inline-flex' : 'inline-flex'}>
              <Icon name="dropDown" size={20} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </span>
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${
            placement === 'top-left' ? 'left-0 bottom-full mb-1.5' : 'right-0 mt-1.5'
          } w-72 rounded-2xl shadow-2xl p-2 z-40 fx-menu`}
          style={{
            background: 'var(--md-surface-container-high)',
            transformOrigin: placement === 'top-left' ? 'bottom left' : 'top right',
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
            className="flex items-center gap-3 min-h-14 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)]"
          >
            <Icon name="download" size={22} />
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                Оригиналы
              </div>
              <div className="text-sm" style={{ color: 'var(--text-2)' }}>
                Полное качество, {count} фото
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
            className="flex items-center gap-3 min-h-14 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)]"
          >
            <Icon name="image" size={22} />
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                Для соцсетей
              </div>
              <div className="text-sm" style={{ color: 'var(--text-2)' }}>
                Лёгкий WebP, скачается быстрее
              </div>
            </div>
          </a>
        </div>
      )}
    </div>
  );
}
