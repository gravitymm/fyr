import { Check, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'error';
}

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  offsetBottom?: boolean;
}

export function ToastStack({ toasts, onDismiss, offsetBottom }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className={`fixed right-4 z-[80] flex flex-col gap-2 max-w-sm transition-all ${
        offsetBottom ? 'bottom-36 md:bottom-28' : 'bottom-16 md:bottom-5'
      }`}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="fyr-toast-in flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-xl text-sm backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: toast.tone === 'error' ? 'var(--private-border)' : 'var(--border-strong)',
            color: 'var(--text)',
          }}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--private-text)' }} />
          ) : (
            <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--text)' }} />
          )}
          <span className="leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="ml-1 p-0.5 rounded-md opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Закрыть уведомление"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
