import { AlertCircle, Check, Loader2, X } from 'lucide-react';

export interface UploadJobState {
  active: boolean;
  total: number;
  done: number;
  failed: number;
  currentFile: string;
  finished: boolean;
}

interface UploadProgressWidgetProps {
  job: UploadJobState | null;
  onDismiss: () => void;
}

export function UploadProgressWidget({ job, onDismiss }: UploadProgressWidgetProps) {
  if (!job) return null;

  const processed = job.done + job.failed;
  const pct = job.total > 0 ? Math.round((processed / job.total) * 100) : 0;

  return (
    <div
      className="fixed bottom-16 md:bottom-5 right-4 z-[75] w-72 rounded-2xl border p-3.5 shadow-2xl animate-fade-in space-y-2"
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: job.failed > 0 && job.finished ? 'var(--private-border)' : 'var(--border-strong)',
        color: 'var(--text)',
      }}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {job.finished ? (
            job.failed > 0 ? (
              <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--private-text)' }} />
            ) : (
              <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            )
          ) : (
            <Loader2 className="w-4 h-4 shrink-0 animate-spin" style={{ color: 'var(--accent)' }} />
          )}
          <span className="text-xs font-medium truncate">
            {job.finished
              ? job.failed > 0
                ? `Загружено ${job.done}, ошибок: ${job.failed}`
                : `Загружено: ${job.done}`
              : `Загрузка ${processed} / ${job.total}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
            {pct}%
          </span>
          {job.finished && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Закрыть"
              className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-2)' }}>
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{
            width: `${pct}%`,
            backgroundColor: job.failed > 0 && job.finished ? 'var(--private-border)' : 'var(--accent)',
          }}
        />
      </div>

      {!job.finished && job.currentFile && (
        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
          {job.currentFile}
        </div>
      )}
    </div>
  );
}
