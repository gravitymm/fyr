import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Eye, EyeOff, Link2, X } from 'lucide-react';
import { api } from '../api';

export interface ShareTarget {
  kind: 'photo' | 'album' | 'collection';
  albumId?: string;
  photoIds?: string[];
  label: string;
}

interface ShareModalProps {
  target: ShareTarget | null;
  onClose: () => void;
  onCreated: () => void;
  onCopySuccess: (msg: string) => void;
}

type ExpiryPreset = 'never' | '1d' | '7d' | '30d' | '3m' | '1y' | 'custom';

function computePresetDate(preset: ExpiryPreset): string {
  if (preset === 'never' || preset === 'custom') return '';
  const d = new Date();
  if (preset === '1d') d.setDate(d.getDate() + 1);
  else if (preset === '7d') d.setDate(d.getDate() + 7);
  else if (preset === '30d') d.setDate(d.getDate() + 30);
  else if (preset === '3m') d.setMonth(d.getMonth() + 3);
  else if (preset === '1y') d.setFullYear(d.getFullYear() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ShareModal({ target, onClose, onCreated, onCopySuccess }: ShareModalProps) {
  const [customSlug, setCustomSlug] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [description, setDescription] = useState('');
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('never');
  const [expiryDate, setExpiryDate] = useState('');
  const [showMetadata, setShowMetadata] = useState(true);
  const [allowDownload, setAllowDownload] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (target) {
      setCustomSlug('');
      setPassword('');
      setShowPassword(false);
      setDescription('');
      setExpiryPreset('never');
      setExpiryDate('');
      setShowMetadata(true);
      setAllowDownload(true);
      setSubmitting(false);
      setError(null);
      setCreatedUrl(null);
      setCopied(false);
    }
  }, [target]);

  if (!target) return null;

  const presets: Array<{ id: ExpiryPreset; label: string }> = [
    { id: 'never', label: 'никогда' },
    { id: '1d', label: 'через 1 день' },
    { id: '7d', label: 'через 7 дней' },
    { id: '30d', label: 'через 30 дней' },
    { id: '3m', label: 'через 3 месяца' },
    { id: '1y', label: 'через 1 год' },
  ];

  function selectPreset(id: ExpiryPreset) {
    setExpiryPreset(id);
    setExpiryDate(computePresetDate(id));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      let expiresAt: string | null = null;
      if (expiryDate) {
        const endOfDay = new Date(`${expiryDate}T23:59:59`);
        if (!Number.isNaN(endOfDay.getTime())) {
          expiresAt = endOfDay.toISOString();
        }
      }

      const res = await api.createShare({
        kind: target.kind,
        albumId: target.albumId,
        photoIds: target.photoIds,
        customSlug: customSlug.trim() || undefined,
        password: password.trim() || undefined,
        description: description.trim() || undefined,
        expiresAt,
        showMetadata,
        allowDownload,
      });

      const fullUrl = `${window.location.origin}${res.path}`;
      setCreatedUrl(fullUrl);
      onCreated();
      try {
        await navigator.clipboard.writeText(fullUrl);
        setCopied(true);
        onCopySuccess('Ссылка создана и скопирована');
      } catch {
        onCopySuccess('Ссылка создана');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать ссылку');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyAgain() {
    if (!createdUrl) return;
    try {
      await navigator.clipboard.writeText(createdUrl);
      setCopied(true);
      onCopySuccess('Ссылка скопирована');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopySuccess(createdUrl);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Создать ссылку общего доступа"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link2 className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
            <div className="min-w-0">
              <h2 className="text-base font-semibold leading-tight" style={{ color: 'var(--text)' }}>
                Создать ссылку общего доступа
              </h2>
              <div className="text-xs truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                {target.label}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdUrl ? (
          <div className="space-y-4 pt-1">
            <div
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl border font-mono text-xs"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--accent-border)',
                color: 'var(--text)',
              }}
            >
              <span className="truncate flex-1 select-all">{createdUrl}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyAgain()}
                className="py-2.5 px-4 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Скопировано' : 'Копировать'}</span>
              </button>
              <a
                href={createdUrl}
                target="_blank"
                rel="noreferrer"
                className="py-2.5 px-4 rounded-full border text-xs font-medium flex items-center justify-center gap-1.5"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text)',
                }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Открыть</span>
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Custom URL */}
            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                Свой URL-адрес
              </span>
              <div
                className="flex items-center rounded-xl border overflow-hidden"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <span className="pl-3 pr-1 text-xs font-mono shrink-0" style={{ color: 'var(--muted)' }}>
                  /share/
                </span>
                <input
                  type="text"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder="slug"
                  className="flex-1 py-2.5 pr-3 bg-transparent text-xs font-mono focus:outline-none"
                  style={{ color: 'var(--text)' }}
                />
              </div>
            </label>

            {/* Password */}
            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                Пароль
              </span>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Не задан"
                  autoComplete="new-password"
                  className="w-full px-3 py-2.5 pr-9 rounded-xl border text-xs focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-65 hover:opacity-100 cursor-pointer"
                  style={{ color: 'var(--muted)' }}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {/* Description */}
            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                Описание
              </span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Подпись к подборке"
                className="w-full px-3 py-2.5 rounded-xl border text-xs focus:outline-none"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              />
            </label>

            {/* Expiration */}
            <div className="space-y-2">
              <span className="text-xs font-medium block" style={{ color: 'var(--text)' }}>
                Истекает через
              </span>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => {
                  setExpiryDate(e.target.value);
                  setExpiryPreset(e.target.value ? 'custom' : 'never');
                }}
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              />
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => {
                  const active = expiryPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPreset(p.id)}
                      className="px-2.5 py-1 rounded-full border text-[11px] transition-colors cursor-pointer"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent)',
                              fontWeight: 500,
                            }
                          : {
                              backgroundColor: 'transparent',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Toggles: Show Metadata + Allow Download (NO add files toggle) */}
            <div className="space-y-3 pt-1">
              <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                  Показывать метаданные
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showMetadata}
                  onClick={() => setShowMetadata((v) => !v)}
                  className="w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer relative shrink-0"
                  style={{
                    backgroundColor: showMetadata ? 'var(--accent)' : 'var(--surface-2)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <span
                    className="block w-4.5 h-4.5 rounded-full transition-transform"
                    style={{
                      width: 18,
                      height: 18,
                      backgroundColor: showMetadata ? 'var(--accent-fg)' : 'var(--muted)',
                      transform: showMetadata ? 'translateX(20px)' : 'translateX(0px)',
                    }}
                  />
                </button>
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                  Разрешить скачивание
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowDownload}
                  onClick={() => setAllowDownload((v) => !v)}
                  className="w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer relative shrink-0"
                  style={{
                    backgroundColor: allowDownload ? 'var(--accent)' : 'var(--surface-2)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <span
                    className="block rounded-full transition-transform"
                    style={{
                      width: 18,
                      height: 18,
                      backgroundColor: allowDownload ? 'var(--accent-fg)' : 'var(--muted)',
                      transform: allowDownload ? 'translateX(20px)' : 'translateX(0px)',
                    }}
                  />
                </button>
              </label>
            </div>

            {error && (
              <div
                className="px-3 py-2 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--private-bg)',
                  borderColor: 'var(--private-border)',
                  color: 'var(--private-text)',
                }}
              >
                {error}
              </div>
            )}

            {/* Footer Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-4 rounded-full border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text)',
                }}
              >
                Отменить
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="py-2.5 px-4 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {submitting ? 'Создаю...' : 'Создать ссылку'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
