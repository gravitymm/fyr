import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Shape } from './m3/shapes';
import { ManageIcon } from './owner/ManageScreen';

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
          className="manage-scrim fixed inset-0 z-[95] bg-black/60 flex items-center justify-center p-6"
          role="alertdialog"
          aria-modal="true"
          aria-label={state.title}
          aria-describedby={state.description ? 'confirm-text' : undefined}
          onClick={() => close(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="manage-dialog group w-full max-w-[400px] rounded-[28px] p-6 shadow-2xl"
            style={{ background: 'var(--md-surface-container-high)', color: 'var(--md-on-surface)' }}
          >
            <Shape
              shape="verySunny"
              hover="cookie12"
              className="manage-pop w-16 h-16 mx-auto"
              style={
                state.danger !== false
                  ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                  : { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
              }
            >
              <span className="w-full h-full flex items-center justify-center">
                <ManageIcon name="warning" size={26} />
              </span>
            </Shape>

            <h2 className="font-brand text-[20px] text-center mt-4 break-words">{state.title}</h2>
            {state.description && (
              <p id="confirm-text" className="text-base leading-6 text-center mt-3" style={{ color: 'var(--md-on-surface-variant)' }}>
                {state.description}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => close(false)}
                className="h-12 px-5 rounded-full text-sm font-medium cursor-pointer hover:bg-[var(--accent-soft)]"
                style={{ color: 'var(--md-primary)' }}
              >
                {state.cancelLabel || 'Отмена'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => close(true)}
                className="h-12 px-6 rounded-full text-sm font-medium cursor-pointer hover:rounded-2xl focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-outline)]"
                style={
                  state.danger !== false
                    ? { background: 'var(--danger)', color: 'var(--md-surface)' }
                    : { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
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
