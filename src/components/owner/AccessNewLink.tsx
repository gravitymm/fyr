import { useState } from 'react';
import { api } from '../../api';
import { Icon } from '../m3/Icon';
import { Shape, type ShapeName } from '../m3/shapes';
import { AccessPicker, type LinkSource } from './AccessPicker';
import { OutlinedField, SegmentGroup, SwitchRow, btnLarge, dateAfter, endOfDayIso, errorTone, filled, tonal } from './AccessUi';

type Term = 'day' | 'week' | 'month' | 'always';

const TERMS: Array<{ id: Term; label: string; date: () => string }> = [
  { id: 'day', label: 'День', date: () => dateAfter({ days: 1 }) },
  { id: 'week', label: 'Неделя', date: () => dateAfter({ days: 7 }) },
  { id: 'month', label: 'Месяц', date: () => dateAfter({ months: 1 }) },
  { id: 'always', label: 'Всегда', date: () => '' },
];

const FACE_SHAPES: ShapeName[] = ['cookie7', 'cookie12', 'clover8'];

/** Форма «Новая ссылка»: карточка на компьютере, лист на телефоне. */
export function AccessNewLink({ onCreated }: { onCreated: (token: string) => Promise<void> | void }) {
  const [source, setSource] = useState<LinkSource | null>(null);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState('');
  const [term, setTerm] = useState<Term>('week');
  const [withPassword, setWithPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [allowDownload, setAllowDownload] = useState(true);
  const [showMetadata, setShowMetadata] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const album = source && 'album' in source ? source.album : null;
  const photos = source && 'photos' in source ? source.photos : [];
  const faces = album ? (album.coverUrl ? [album.coverUrl] : []) : photos.slice(0, 3).map((p) => p.thumbUrl);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!source) {
      setPicking(true);
      return;
    }
    if (withPassword && !password.trim()) {
      setError('Придумай пароль или выключи его');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.createShare({
        kind: album ? 'album' : photos.length === 1 ? 'photo' : 'collection',
        albumId: album?.id,
        photoIds: album ? undefined : photos.map((p) => p.id),
        password: withPassword ? password.trim() : undefined,
        description: name.trim() || undefined,
        expiresAt: endOfDayIso(TERMS.find((t) => t.id === term)!.date()),
        showMetadata,
        allowDownload,
      });
      setSource(null);
      setName('');
      setPassword('');
      setWithPassword(false);
      await onCreated(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать ссылку');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} onChange={() => setError('')}>
        <button
          type="button"
          onClick={() => setPicking(true)}
          aria-label={source ? 'Изменить выбор' : 'Выбрать альбом или фото'}
          className="group w-full min-h-14 flex items-center justify-between gap-3 text-left cursor-pointer active:!scale-100"
        >
          <span className="min-w-0">
            <span className="block font-brand text-[20px]">Новая ссылка</span>
            <span className="block text-sm mt-0.5 truncate" style={{ color: source ? 'var(--text-2)' : 'var(--md-primary)' }}>
              {album ? `Альбом, ${album.name}` : photos.length ? `Выбрано фото: ${photos.length}` : 'Выбери альбом или фото'}
            </span>
          </span>
          <span className="flex shrink-0">
            {faces.length > 0 ? (
              faces.map((src, i) => (
                <span key={src} className="fyr-rise block w-14 h-14 -ml-2" style={{ animationDelay: `${i * 60}ms` }}>
                  <Shape shape={FACE_SHAPES[i]} hover="sunny" className="w-full h-full">
                    <img src={src} alt="" />
                  </Shape>
                </span>
              ))
            ) : (
              <span className="block w-14 h-14">
                <Shape shape="cookie7" hover="sunny" className="w-full h-full" style={tonal}>
                  <span className="w-full h-full flex items-center justify-center">
                    <Icon name={album ? 'folder' : 'add'} />
                  </span>
                </Shape>
              </span>
            )}
          </span>
        </button>

        <div className="mt-5">
          <OutlinedField
            label={album ? 'Описание' : 'Название'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={album ? 'Подпись к альбому' : 'Подборка с прогулки'}
          />
        </div>

        <div className="text-base font-medium mt-5 mb-3">Срок действия</div>
        <SegmentGroup label="Срок действия" value={term} onChange={setTerm} items={TERMS} />

        <div className="mt-4">
          <SwitchRow label="Пароль" checked={withPassword} onChange={setWithPassword} />
          {withPassword && (
            <div className="fyr-rise py-2">
              <OutlinedField label="Пароль к ссылке" password value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Не задан" />
            </div>
          )}
          <SwitchRow label="Скачивание" checked={allowDownload} onChange={setAllowDownload} />
          <SwitchRow label="Показывать EXIF" checked={showMetadata} onChange={setShowMetadata} />
        </div>

        {error && (
          <div role="alert" className="fyr-rise mt-3 px-4 py-3 rounded-2xl text-sm" style={errorTone}>
            {error}
          </div>
        )}

        <div className="flex justify-center mt-3">
          <button type="submit" disabled={submitting} className={`${btnLarge} max-md:w-full`} style={filled}>
            <Icon name="link" />
            {submitting ? 'Создаю...' : 'Создать ссылку'}
          </button>
        </div>
      </form>

      {picking && (
        <AccessPicker
          initial={source}
          onClose={() => setPicking(false)}
          onPick={(next) => {
            setSource(next);
            setError('');
            setPicking(false);
          }}
        />
      )}
    </>
  );
}
