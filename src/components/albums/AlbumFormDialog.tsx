import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import type { Album, Photo } from '../../../shared/types';
import { Icon } from '../m3/Icon';
import { Shape } from '../m3/shapes';
import { ManagePhotoPicker } from '../owner/ManagePhotoPicker';
import {
  ManageError,
  ManageField,
  ManageScreen,
  ManageSwitch,
  heroStyle,
  panelStyle,
  step,
  subStyle,
} from '../owner/ManageScreen';
import { filled, mediumUrl, pill } from './shared';

export interface AlbumFormValues {
  name: string;
  description: string;
  isPrivate: boolean;
  /** Снимки, которые надо положить в альбом */
  addPhotoIds?: string[];
  /** Обложка нового альбома */
  coverPhotoId?: string;
}

const COVERS_STEP = 24;

interface AlbumFormProps {
  /** Редактируемый альбом, null для нового */
  album: Album | null;
  hidePrivate?: boolean;
  /** Уже загруженные снимки, чтобы выбор открылся сразу */
  initialPhotos?: Photo[] | null;
  onSubmit: (values: AlbumFormValues) => Promise<unknown>;
  onClose: () => void;
}

export function AlbumFormDialog(props: AlbumFormProps) {
  return props.album ? <EditAlbum {...props} album={props.album} /> : <NewAlbum {...props} />;
}

function useAlbumForm(album: Album | null, onSubmit: AlbumFormProps['onSubmit'], onClose: () => void) {
  const [name, setName] = useState(album?.name ?? '');
  const [description, setDescription] = useState(album?.description ?? '');
  const [isPrivate, setIsPrivate] = useState(album?.isPrivate ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(extra?: Pick<AlbumFormValues, 'addPhotoIds' | 'coverPhotoId'>) {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), isPrivate, ...extra });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось сохранить альбом');
      setSaving(false);
    }
  }

  const fields = (
    <>
      <ManageField label="Название" value={name} onChange={setName} required placeholder="Например: Ночной город" />
      <ManageField label="Описание" value={description} onChange={setDescription} multiline maxRows={4} placeholder="Короткая заметка о серии" />
      <ManageSwitch label="Скрытый альбом" checked={isPrivate} onChange={setIsPrivate} />
    </>
  );
  const actions = (
    <>
      <button type="button" onClick={onClose} className={`${pill} hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
        Отмена
      </button>
      <button type="submit" disabled={saving || !name.trim()} className={`${pill} disabled:opacity-50 disabled:cursor-default`} style={filled}>
        {saving ? 'Сохраняю...' : album ? 'Сохранить' : 'Создать'}
      </button>
    </>
  );
  return { name, error, fields, actions, submit };
}

function EditAlbum({ album, onSubmit, onClose }: AlbumFormProps & { album: Album }) {
  const { error, fields, actions, submit } = useAlbumForm(album, onSubmit, onClose);
  return (
    <div
      className="manage-scrim fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Редактировать альбом"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onClick={(e) => e.stopPropagation()}
        className="manage-dialog w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] p-6 pb-safe-5 sm:pb-6 space-y-4 shadow-2xl"
        style={{ background: 'var(--surface-2)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-brand text-[23px] min-w-0">Редактировать альбом</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-11 h-11 -mr-2 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
          >
            <Icon name="close" />
          </button>
        </div>
        {fields}
        <ManageError text={error} />
        <div className="flex items-center justify-end gap-2">{actions}</div>
      </form>
    </div>
  );
}

function NewAlbum({ hidePrivate = false, initialPhotos = null, onSubmit, onClose }: AlbumFormProps) {
  const { name, error, fields, actions, submit } = useAlbumForm(null, onSubmit, onClose);
  // Пока грузится свежий список, хватает снимков со страницы
  const [loaded, setLoaded] = useState<Photo[] | null>(null);
  const photos = loaded ?? (initialPhotos?.length ? initialPhotos : null);
  const [failed, setFailed] = useState(false);
  // Порядок выбора важен: первый снимок становится обложкой
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [cover, setCover] = useState<string | null>(null);
  const [coversShown, setCoversShown] = useState(COVERS_STEP);

  const load = useCallback(() => {
    setFailed(false);
    api
      .getPhotos({ section: 'all', hidePrivate, sort: 'newest' })
      .then(setLoaded)
      .catch(() => setFailed(true));
  }, [hidePrivate]);
  useEffect(load, [load]);

  const toggle = useCallback((id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const byId = useMemo(() => new Map((photos ?? []).map((p) => [p.id, p])), [photos]);
  const pickedPhotos = [...picked].map((id) => byId.get(id)).filter((p): p is Photo => Boolean(p));
  const coverPhoto = pickedPhotos.find((p) => p.id === cover) ?? pickedPhotos[0] ?? null;
  const coverId = coverPhoto?.id;
  const coverSrc = coverPhoto && mediumUrl(coverPhoto.thumbUrl);

  // Выбранная обложка всегда видна, даже если до неё не долистали
  const covers = pickedPhotos.slice(0, coversShown);
  if (coverPhoto && !covers.includes(coverPhoto)) covers.unshift(coverPhoto);

  return (
    <ManageScreen title="Новый альбом"
      onClose={onClose}
      onLeave={onClose}
      onSubmit={() => void submit(pickedPhotos.length > 0 ? { addPhotoIds: pickedPhotos.map((p) => p.id), coverPhotoId: coverId } : undefined)}
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain lg:overflow-hidden lg:grid lg:grid-cols-[420px_minmax(0,1fr)] lg:gap-6 px-4 md:px-6">
        <div className="lg:h-full lg:min-h-0 lg:flex lg:flex-col">
          <div className="space-y-4 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain no-scrollbar lg:rounded-[28px]">
            <div
              className="manage-step group relative overflow-hidden rounded-[28px] h-[280px] lg:h-[clamp(240px,calc(100dvh-640px),442px)] flex flex-col justify-end p-6"
              style={{ ...heroStyle, ...step(0) }}
            >
              <div className="absolute top-0 right-0 h-[63%] aspect-square">
                <Shape
                  shape="cookie12"
                  hover="cookie9"
                  className="w-full h-full"
                  style={{ background: 'color-mix(in srgb, var(--md-on-primary-container) 12%, transparent)' }}
                >
                  {coverSrc ? (
                    <img key={coverSrc} src={coverSrc} alt="Обложка альбома" className="fyr-rise" />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center">
                      <Icon name="image" size={48} />
                    </span>
                  )}
                </Shape>
              </div>
              <div className="relative font-brand text-[29px] break-words line-clamp-2">{name.trim() || 'Без названия'}</div>
              <div className="relative text-[22px] leading-7 mt-1">{pickedPhotos.length} фото</div>
            </div>

            <div className="manage-step rounded-[28px] p-6 pb-4 space-y-4" style={{ ...panelStyle, ...step(1) }}>
              {fields}
            </div>

            <div className="manage-step rounded-[28px] py-6" style={{ ...panelStyle, ...step(2) }}>
              <h2 className="font-brand text-[17px] px-6">Обложка</h2>
              {covers.length === 0 ? (
                <p className="text-sm px-6 mt-3" style={subStyle}>
                  Выберите фото, и здесь можно будет назначить обложку
                </p>
              ) : (
                <div className="flex items-center gap-3 h-24 mt-2 px-6 overflow-x-auto no-scrollbar">
                  {covers.map((p) => {
                    const active = p.id === coverId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Сделать обложкой: ${p.title || 'снимок'}`}
                        title={p.title}
                        onClick={() => setCover(p.id)}
                        className="manage-cover group relative shrink-0 aspect-square rounded-full cursor-pointer"
                        style={{ width: active ? 84 : 54 }}
                      >
                        <Shape shape={active ? 'cookie9' : 'circle'} hover={active ? 'cookie12' : 'cookie9'} className="w-full h-full">
                          <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" />
                        </Shape>
                        {active && (
                          <Shape
                            shape="cookie9"
                            className="manage-pop !absolute -right-1 bottom-0 w-7 h-7"
                            style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
                          >
                            <span className="w-full h-full flex items-center justify-center">
                              <Icon name="check" size={18} />
                            </span>
                          </Shape>
                        )}
                      </button>
                    );
                  })}
                  {pickedPhotos.length > coversShown && (
                    <button
                      type="button"
                      onClick={() => setCoversShown((n) => n + COVERS_STEP)}
                      className="shrink-0 h-11 px-4 rounded-full text-sm font-medium cursor-pointer"
                      style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                    >
                      Ещё {pickedPhotos.length - coversShown}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="hidden lg:block">
              <ManageError text={error} />
            </div>
          </div>
          <div className="hidden lg:flex items-center justify-end gap-2 py-5">{actions}</div>
        </div>

        {/* Только проявление: сжатие сдвинуло бы очень высокую ленту на тысячи пикселей */}

        <div className="manage-scrim mt-8 lg:mt-0 pb-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain no-scrollbar">
          <ManagePhotoPicker
            photos={photos}
            selected={picked}
            failed={failed && !photos}
            onRetry={load}
            onToggle={toggle}
          />
        </div>
      </div>

      <div className="lg:hidden shrink-0 px-4 pt-3 pb-safe-4" style={panelStyle}>
        <ManageError text={error} />
        <div className={`flex items-center justify-end gap-2 ${error ? 'mt-3' : ''}`}>{actions}</div>
      </div>
    </ManageScreen>
  );
}
