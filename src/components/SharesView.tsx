import { Clock, Copy, Download, ExternalLink, Info, Link2, Lock, Trash2 } from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import type { ShareSummary } from '../../shared/types';

interface SharesViewProps {
  shares: ShareSummary[];
  loading: boolean;
  onCopyLink: (token: string) => void;
  onOpenLink: (token: string) => void;
  onDeleteShare: (share: ShareSummary) => Promise<void>;
}

function formatExpiry(iso: string | null): string {
  if (!iso) return 'Бессрочно';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Бессрочно';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function kindLabel(share: ShareSummary): string {
  if (share.kind === 'album') return `Альбом · ${share.photoCount} фото`;
  if (share.kind === 'photo') return 'Фото';
  return `Подборка · ${share.photoCount} фото`;
}

export function SharesView({ shares, loading, onCopyLink, onOpenLink, onDeleteShare }: SharesViewProps) {
  const confirm = useConfirm();
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
          Ссылки общего доступа
        </h1>
        <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
          {shares.length}
        </span>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-2xl border animate-pulse"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            />
          ))}
        </div>
      ) : shares.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center text-center gap-2"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }}
        >
          <Link2 className="w-6 h-6" style={{ color: 'var(--muted)' }} />
          <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            Ссылок пока нет
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {shares.map((share) => {
            const path = `/share/${share.token}`;
            return (
              <article
                key={share.token}
                className="rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: share.isExpired ? 'var(--private-border)' : 'var(--border)',
                  opacity: share.isExpired ? 0.72 : 1,
                }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-14 h-14 rounded-xl overflow-hidden border shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    {share.coverUrl ? (
                      <img src={share.coverUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Link2 className="w-5 h-5" style={{ color: 'var(--muted)' }} />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                        {share.title}
                      </span>
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-md"
                        style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text-secondary)' }}
                      >
                        {kindLabel(share)}
                      </span>
                    </div>

                    {share.description && (
                      <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                        {share.description}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 text-[11px]" style={{ color: 'var(--muted)' }}>
                      <span className="font-mono" style={{ color: 'var(--accent)' }}>
                        {path}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{share.isExpired ? 'Истекла' : formatExpiry(share.expiresAt)}</span>
                      </span>
                      {share.hasPassword && (
                        <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                          <Lock className="w-3 h-3" />
                          <span>Пароль</span>
                        </span>
                      )}
                      {!share.showMetadata && (
                        <span className="inline-flex items-center gap-1">
                          <Info className="w-3 h-3" />
                          <span>Без EXIF</span>
                        </span>
                      )}
                      {!share.allowDownload && (
                        <span className="inline-flex items-center gap-1">
                          <Download className="w-3 h-3" />
                          <span>Без скачивания</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => onCopyLink(share.token)}
                    title="Копировать ссылку"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition-colors"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--text)',
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Копировать</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenLink(share.token)}
                    title="Открыть"
                    className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void (async () => {
                        const ok = await confirm({
                          title: `Удалить ссылку ${path}?`,
                          confirmLabel: 'Удалить',
                        });
                        if (ok) await onDeleteShare(share);
                      })();
                    }}
                    title="Удалить ссылку"
                    className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors"
                    style={{
                      backgroundColor: 'var(--private-bg)',
                      borderColor: 'var(--private-border)',
                      color: 'var(--private-text)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
