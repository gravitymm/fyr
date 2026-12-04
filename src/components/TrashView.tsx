import { RotateCcw, Trash2 } from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import type { Photo } from '../../shared/types';

interface TrashViewProps {
  photos: Photo[];
  loading: boolean;
  onRestorePhoto: (id: string) => Promise<void>;
  onRestoreAll: () => Promise<void>;
  onDeletePermanent: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

function getRemainingDays(deletedAt?: string | null): number {
  if (!deletedAt) return 30;
  const ts = new Date(deletedAt).getTime();
  if (Number.isNaN(ts)) return 30;
  const elapsedDays = Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000));
  return Math.max(0, 30 - elapsedDays);
}

export function TrashView({
  photos,
  loading,
  onRestorePhoto,
  onRestoreAll,
  onDeletePermanent,
  onEmptyTrash,
}: TrashViewProps) {
  const confirm = useConfirm();

  return (
    <div className="w-full space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              корзина
            </h1>
            <span
              className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
              style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
            >
              {photos.length}
            </span>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            Удалённые фото хранятся 30 дней — их можно восстановить, после чего они удаляются автоматически
          </p>
        </div>

        {photos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onRestoreAll()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:border-[var(--accent-border)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Восстановить всё</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const ok = await confirm({
                    title: `Очистить корзину (${photos.length} шт.)?`,
                    description: 'Все фотографии в корзине будут удалены навсегда без возможности восстановления.',
                    confirmLabel: 'Очистить навсегда',
                  });
                  if (ok) await onEmptyTrash();
                })();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--danger-soft)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--private-border)',
                color: 'var(--danger)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Очистить корзину</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="aspect-square rounded-2xl border animate-pulse"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center justify-center text-center gap-2.5"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
        >
          <div
            className="w-11 h-11 rounded-2xl border flex items-center justify-center"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
          >
            <Trash2 className="w-5 h-5" style={{ color: 'var(--muted)' }} />
          </div>
          <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            Корзина пуста
          </div>
          <div className="text-xs max-w-sm" style={{ color: 'var(--muted)' }}>
            Удалённые фотографии попадают сюда на 30 дней перед окончательным удалением
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {photos.map((photo) => {
            const daysLeft = getRemainingDays(photo.deletedAt);
            return (
              <article
                key={photo.id}
                className="group relative rounded-2xl border overflow-hidden flex flex-col"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div className="relative aspect-[4/3] overflow-hidden" style={{ backgroundColor: 'var(--surface-2)' }}>
                  <img
                    src={photo.thumbUrl}
                    alt={photo.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover block"
                  />
                  <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/75 text-white/95 backdrop-blur-sm">
                    ост. {daysLeft} дн.
                  </span>
                </div>

                <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="text-xs font-medium truncate" style={{ color: 'var(--text)' }} title={photo.title}>
                    {photo.title}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onRestorePhoto(photo.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium cursor-pointer transition-opacity hover:opacity-90"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Восстановить</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void (async () => {
                          const ok = await confirm({
                            title: `Удалить «${photo.title}» навсегда?`,
                            description: 'Восстановить фотографию после этого будет невозможно.',
                            confirmLabel: 'Удалить навсегда',
                          });
                          if (ok) await onDeletePermanent(photo.id);
                        })();
                      }}
                      title="Удалить навсегда"
                      aria-label="Удалить навсегда"
                      className="w-8 h-7 rounded-xl border flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--danger-soft)]"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--danger)',
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
