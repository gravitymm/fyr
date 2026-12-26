import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Photo } from '../../shared/types';
import { Icon } from './m3/Icon';
import {
  AccessDialog,
  AccessIcon,
  CloseButton,
  OutlinedField,
  PhotoFan,
  SwitchRow,
  btn,
  btnLarge,
  dateAfter,
  endOfDayIso,
  errorTone,
  filled,
  mediumUrl,
  shortDate,
  tonal,
} from './owner/AccessUi';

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

const PRESETS: Array<{ id: ExpiryPreset; label: string; date: () => string }> = [
  { id: 'never', label: 'Всегда', date: () => '' },
  { id: '1d', label: '1 день', date: () => dateAfter({ days: 1 }) },
  { id: '7d', label: '7 дней', date: () => dateAfter({ days: 7 }) },
  { id: '30d', label: '30 дней', date: () => dateAfter({ days: 30 }) },
  { id: '3m', label: '3 месяца', date: () => dateAfter({ months: 3 }) },
  { id: '1y', label: '1 год', date: () => dateAfter({ years: 1 }) },
  { id: 'custom', label: 'Своя дата', date: () => dateAfter({ days: 7 }) },
];

export function ShareModal(props: ShareModalProps) {
  if (!props.target) return null;
  return <ShareDialog {...props} target={props.target} />;
}

function ShareDialog({ target, onClose, onCreated, onCopySuccess }: ShareModalProps & { target: ShareTarget }) {
  const [customSlug, setCustomSlug] = useState('');
  const [password, setPassword] = useState('');
  const [description, setDescription] = useState('');
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('never');
  const [expiryDate, setExpiryDate] = useState('');
  const [showMetadata, setShowMetadata] = useState(true);
  const [allowDownload, setAllowDownload] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load =
      target.kind === 'album'
        ? api.getPhotos({ albumId: target.albumId })
        : Promise.all((target.photoIds ?? []).slice(0, 4).map((id) => api.getPhoto(id)));
    // Без превью окно работает как обычно
    load.then((list) => !cancelled && setPhotos(list)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [target]);

  const count = target.kind === 'album' ? photos.length : (target.photoIds?.length ?? 0);
  const taken = photos.reduce((max, p) => Math.max(max, Date.parse(p.takenAt || p.createdAt) || 0), 0);
  const title = target.kind === 'album' ? target.label.replace(/^Альбом «(.*)»$/, '$1') : target.label;
  const caption = [
    { album: 'Альбом', collection: 'Подборка', photo: 'Фото' }[target.kind],
    taken ? shortDate(new Date(taken).toISOString()) : '',
    target.kind !== 'photo' && count ? `${count} фото` : '',
  ]
    .filter(Boolean)
    .join(', ');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.createShare({
        kind: target.kind,
        albumId: target.albumId,
        photoIds: target.photoIds,
        customSlug: customSlug.trim() || undefined,
        password: password.trim() || undefined,
        description: description.trim() || undefined,
        expiresAt: endOfDayIso(expiryDate),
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
    <AccessDialog
      label="Поделиться"
      onClose={onClose}
      className="md:max-w-[880px] bg-[var(--surface)] md:bg-[var(--surface-2)]"
    >
      <div className="md:grid md:grid-cols-[minmax(240px,320px)_minmax(0,1fr)] md:gap-6 px-4 pt-3 pb-safe-4 md:p-6">
        {/* Что открываем: на компьютере веер, на телефоне лента */}
        <div
          className="group hidden md:flex flex-col rounded-[28px] p-6 overflow-hidden"
          style={{ background: 'var(--surface)' }}
        >
          <div className="flex-1 min-h-[340px] flex items-center justify-center">
            {photos.length > 0 ? (
              <PhotoFan
                urls={photos.slice(0, 3).map((p) => mediumUrl(p.thumbUrl))}
                ringColor="var(--surface)"
                className="w-full h-[316px] [--fan-l:-36%] [--fan-r:36%]"
                sideClass="w-[176px] h-[264px] rounded-[24px]"
                mainClass="w-[196px] h-[316px] rounded-[24px]"
              />
            ) : (
              <span style={{ color: 'var(--text-2)' }}>
                <Icon name="link" size={48} />
              </span>
            )}
          </div>
          <div className="font-brand text-[17px] break-words line-clamp-2">{title}</div>
          <div className="text-base font-medium mt-1" style={{ color: 'var(--text-2)' }}>
            {caption}
          </div>
        </div>

        <div className="min-w-0 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-brand text-[23px] md:text-[26px] md:leading-[36px]">{createdUrl ? 'Ссылка готова' : 'Поделиться'}</h2>
              <div className="md:hidden text-base font-medium truncate" style={{ color: 'var(--text-2)' }}>
                {target.label}
              </div>
            </div>
            <span className="-mr-2 -mt-1">
              <CloseButton onClick={onClose} />
            </span>
          </div>

          {photos.length > 0 && (
            <div className="md:hidden flex gap-2 mt-4 h-24" aria-hidden="true">
              {photos.slice(0, 4).map((p, i) => (
                <img
                  key={p.id}
                  src={p.thumbUrl}
                  alt=""
                  className="fyr-rise min-w-0 h-full object-cover rounded-[20px]"
                  style={{ flex: `${[136, 68, 92, 60][i]} 1 0`, animationDelay: `${i * 60}ms` }}
                />
              ))}
            </div>
          )}

          {createdUrl ? (
            <div className="fyr-rise flex-1 flex flex-col gap-4 mt-4">
              <div className="flex items-center gap-4 min-h-14 px-4 py-3 rounded-2xl" style={tonal}>
                <Icon name="link" />
                <span className="flex-1 min-w-0 text-base break-all select-all">{createdUrl}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleCopyAgain()} className={`${btnLarge} flex-1`} style={filled}>
                  <Icon name={copied ? 'check' : 'copy'} />
                  {copied ? 'Скопировано' : 'Копировать'}
                </button>
                <a href={createdUrl} target="_blank" rel="noreferrer" className={`${btnLarge} flex-1`} style={tonal}>
                  <AccessIcon name="external" size={24} />
                  Открыть
                </a>
              </div>
              <button type="button" onClick={onClose} className={`${btn} md:mt-auto self-end hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
                Готово
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} onChange={() => setError(null)} className="flex-1 flex flex-col mt-4 md:mt-3">
              <div className="space-y-3 md:space-y-4">
                <OutlinedField
                  label="Адрес ссылки"
                  icon={<Icon name="link" />}
                  prefix="/share/"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder="случайный"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <OutlinedField label="Описание" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Подпись к подборке" />
                <OutlinedField label="Пароль" password value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Не задан" />
              </div>

              <div className="text-base font-medium mt-4 mb-2">Сколько работает ссылка</div>
              <div className="flex flex-wrap gap-x-2 gap-y-0 -my-1.5" role="group" aria-label="Сколько работает ссылка">
                {PRESETS.map((p) => {
                  const on = expiryPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setExpiryPreset(p.id);
                        setExpiryDate(p.date());
                      }}
                      className="group/chip h-11 flex items-center cursor-pointer"
                    >
                      <span
                        data-on={on}
                        className="fx-chip h-8 px-4 inline-flex items-center gap-1 text-sm font-medium border"
                        style={on ? { ...tonal, borderColor: 'transparent' } : { borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }}
                      >
                        <span className="fx-chip-check">
                          <Icon name="check" size={18} />
                        </span>
                        {p.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              {expiryPreset === 'custom' && (
                <div className="fyr-rise mt-3">
                  <OutlinedField
                    label="Работает до"
                    type="date"
                    value={expiryDate}
                    min={dateAfter({})}
                    onChange={(e) => {
                      setExpiryDate(e.target.value);
                      if (!e.target.value) setExpiryPreset('never');
                    }}
                  />
                </div>
              )}

              <div className="mt-4 space-y-1">
                <SwitchRow
                  label="Можно скачивать"
                  checked={allowDownload}
                  onChange={setAllowDownload}
                  className="h-14 px-4 rounded-t-[20px] rounded-b-[4px] bg-[var(--surface-hover)] md:bg-[var(--surface)]"
                />
                <SwitchRow
                  label="Показывать метаданные"
                  checked={showMetadata}
                  onChange={setShowMetadata}
                  className="h-14 px-4 rounded-b-[20px] rounded-t-[4px] bg-[var(--surface-hover)] md:bg-[var(--surface)]"
                />
              </div>

              {error && (
                <div role="alert" className="fyr-rise mt-3 px-4 py-3 rounded-2xl text-sm" style={errorTone}>
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 mt-4 md:mt-6">
                <button type="button" onClick={onClose} className={`${btn} max-md:hidden hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
                  Отмена
                </button>
                <button type="submit" disabled={submitting} className={`${btn} w-full !h-14 !text-base md:w-auto md:!h-11 md:!text-sm`} style={filled}>
                  <Icon name="link" size={20} />
                  {submitting ? 'Создаю...' : 'Создать ссылку'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </AccessDialog>
  );
}
