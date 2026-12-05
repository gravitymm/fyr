import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const close = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setState(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setState(options);
    });
  }, []);

  useEffect(() => {
    if (!state) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, close]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}

      {state && (
        <div
          className="fyr-modal-backdrop fixed inset-0 z-[95] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label={state.title}
          onClick={() => close(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="fyr-modal-panel w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={
                  state.danger !== false
                    ? { backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }
                    : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                }
              >
                <AlertTriangle className="w-4 h-4" />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-semibold leading-snug" style={{ color: 'var(--text)' }}>
                  {state.title}
                </div>
                {state.description && (
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {state.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => close(false)}
                aria-label="Закрыть"
                className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer shrink-0"
                style={{ color: 'var(--muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => close(false)}
                className="px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                {state.cancelLabel || 'Отмена'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => close(true)}
                className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                style={
                  state.danger !== false
                    ? {
                        backgroundColor: 'var(--private-bg)',
                        border: '1px solid var(--private-border)',
                        color: 'var(--private-text)',
                      }
                    : {
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }
                }
              >
                {state.confirmLabel || 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
