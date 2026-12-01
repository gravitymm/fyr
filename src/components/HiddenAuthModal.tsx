import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, ShieldCheck, Terminal, X } from 'lucide-react';
import { api } from '../api';
import type { AuthStatus } from '../../shared/types';

interface HiddenAuthModalProps {
  open: boolean;
  auth: AuthStatus;
  onClose: () => void;
  onAuthenticated: () => void;
}

export function HiddenAuthModal({ open, auth, onClose, onAuthenticated }: HiddenAuthModalProps) {
  const [stage, setStage] = useState<'idle' | 'waiting' | 'denied' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const pollTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      if (pollTimer.current) window.clearInterval(pollTimer.current);
      setStage('idle');
      setErrorMsg('');
      setBusy(false);
    }
    return () => {
      if (pollTimer.current) window.clearInterval(pollTimer.current);
    };
  }, [open]);

  if (!open) return null;

  async function startTelegramPush() {
    setBusy(true);
    setErrorMsg('');
    try {
      const req = await api.createPushAuth();
      setStage('waiting');

      pollTimer.current = window.setInterval(async () => {
        try {
          const check = await api.pollPushAuth(req.id);
          if (check.status === 'approved') {
            if (pollTimer.current) window.clearInterval(pollTimer.current);
            await api.claimPushAuth(req.id);
            onAuthenticated();
          } else if (check.status === 'denied') {
            if (pollTimer.current) window.clearInterval(pollTimer.current);
            setStage('denied');
            setBusy(false);
          }
        } catch {
          // keep polling briefly
        }
      }, 1500);
    } catch (err) {
      setStage('error');
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка запроса');
      setBusy(false);
    }
  }

  async function handleDevLogin() {
    setBusy(true);
    setErrorMsg('');
    try {
      await api.devLogin();
      onAuthenticated();
    } catch (err) {
      setStage('error');
      setErrorMsg(err instanceof Error ? err.message : 'Локальный вход недоступен');
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Вход владельца"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" style={{ color: 'var(--text)' }} />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Вход владельца
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно входа"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {stage === 'waiting' ? (
          <div
            className="rounded-xl border p-4 flex flex-col items-center text-center gap-2"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
          >
            <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--text)' }} />
            <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>
              Подтверди вход в Telegram
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {auth.telegramConfigured ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void startTelegramPush()}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Войти через Telegram</span>
              </button>
            ) : (
              <div
                className="rounded-xl border p-3 text-xs"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--muted)',
                }}
              >
                Укажи <code className="font-mono">TELEGRAM_BOT_TOKEN</code> и <code className="font-mono">TELEGRAM_OWNER_ID</code> в <code className="font-mono">.env</code>.
              </div>
            )}

            {auth.devAuthEnabled && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDevLogin()}
                className="w-full py-2.5 px-4 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text)',
                }}
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>Войти локально (dev-режим)</span>
              </button>
            )}
          </div>
        )}

        {stage === 'denied' && (
          <div
            className="px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--private-bg)',
              borderColor: 'var(--private-border)',
              color: 'var(--private-text)',
            }}
          >
            Вход отклонён или время подтверждения истекло.
          </div>
        )}

        {stage === 'error' && errorMsg && (
          <div
            className="px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--private-bg)',
              borderColor: 'var(--private-border)',
              color: 'var(--private-text)',
            }}
          >
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
