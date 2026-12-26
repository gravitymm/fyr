import { Icon } from './m3/Icon';
import { UploadIcon } from './owner/UploadParts';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'error';
}

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

/** Короткие сообщения. На телефоне сверху, на компьютере слева снизу: там они не закрывают кнопки окон. */
export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed z-[100] left-4 right-4 top-[calc(12px+env(safe-area-inset-top,0px))] md:top-auto md:right-auto md:left-28 md:bottom-6 md:max-w-[420px] flex flex-col gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const isError = toast.tone === 'error';
        return (
          <div
            key={toast.id}
            className="fx-menu pointer-events-auto flex items-center gap-3 min-h-14 pl-4 pr-1.5 py-1.5 rounded-2xl shadow-2xl"
            style={{ background: 'var(--md-surface-container-highest)', color: 'var(--md-on-surface)', transformOrigin: 'left center' }}
          >
            <span className="shrink-0 flex" style={{ color: isError ? 'var(--danger)' : 'var(--md-primary)' }}>
              {isError ? <UploadIcon name="priority" size={22} /> : <Icon name="check" size={22} />}
            </span>
            <span className="flex-1 min-w-0 text-sm leading-5 font-medium break-words">{toast.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              aria-label="Закрыть уведомление"
            >
              <Icon name="close" size={20} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
