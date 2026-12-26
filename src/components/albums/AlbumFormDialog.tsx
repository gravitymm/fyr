import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import type { Album, Photo } from '../../../shared/types';
import { useConfirm } from '../ConfirmDialog';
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
  /** Снимки, которые надо убрать из альбома (сами снимки остаются) */
  removePhotoIds?: string[];
  /** Обложка, только если её поменяли */
  coverPhotoId?: string | null;
}

const COVERS_STEP = 24;

export function AlbumFormDialog({
  album,
  hidePrivate = false,
  initialPhotos = null,
  onSubmit,
  onClose,
}: {
  /** Редактируемый альбом, null для нового */
  album: Album | null;
  hidePrivate?: boolean;
  /** Уже загруженные снимки, чтобы выбор открылся сразу */
  initialPhotos?: Photo[] | null;
  onSubmit: (values: AlbumFormValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const [name, setName] = useState(album?.name ?? '');
  const [description, setDescription] = useState(album?.description ?? '');
  const [isPrivate, setIsPrivate] = useState(album?.isPrivate ?? false);
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Порядок выбора важен: первый снимок становится обложкой
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [original, setOriginal] = useState<ReadonlySet<string>>(() => new Set());
  const [cover, setCover] = useState<string | null>(album?.coverPhotoId ?? null);
  const [coversShown, setCoversShown] = useState(COVERS_STEP);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [hoverDevice] = useState(() => window.matchMedia('(hover: hover)').matches);
  const heading = album ? 'Редактировать альбом' : 'Новый альбом';
  const albumId = album?.id ?? null;

  const ready = useRef(false);
  const accept = useCallback(
    (list: Photo[]) => {
      setPhotos(list);
      if (ready.current) return;
      ready.current = true;
      if (!albumId) return;
      const own = new Set(list.filter((p) => p.albumId === albumId).map((p) => p.id));
      setOriginal(own);
      setPicked(own);
    },
    [albumId]
  );

  const load = useCallback(() => {
    setFailed(false);
    api
      .getPhotos({ section: 'all', hidePrivate, sort: 'newest' })
      .then(accept)
      .catch(() => setFailed(!ready.current));
  }, [accept, hidePrivate]);

  const [firstPhotos] = useState(initialPhotos);
  useEffect(() => {
    // Для нового альбома хватает снимков со страницы, при правке состав нужен самый свежий
    if (firstPhotos?.length && !albumId) accept(firstPhotos);
    load();
  }, [firstPhotos, albumId, accept, load]);

  const toggle = useCallback((id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const byId = new Map((photos ?? []).map((p) => [p.id, p]));
  const pickedPhotos = [...picked].map((id) => byId.get(id)).filter((p): p is Photo => Boolean(p));
  const coverPhoto = pickedPhotos.find((p) => p.id === cover) ?? pickedPhotos[0] ?? null;
  // Пока состав не загрузился, показываем прежнюю обложку
  const coverSrc = coverPhoto ? mediumUrl(coverPhoto.thumbUrl) : photos ? null : album?.coverUrl ? mediumUrl(album.coverUrl) : null;
  const count = photos ? picked.size : (album?.photoCount ?? 0);

  const added = [...picked].filter((id) => !original.has(id));
  const removed = [...original].filter((id) => !picked.has(id));
  const coverId = coverPhoto?.id ?? null;
  const coverChanged = photos !== null && coverId !== (album?.coverPhotoId ?? null);
  const dirty =
    name !== (album?.name ?? '') ||
    description !== (album?.description ?? '') ||
    isPrivate !== (album?.isPrivate ?? false) ||
    added.length > 0 ||
    removed.length > 0 ||
    coverChanged;

  async function close() {
    if (saving) return;
    if (dirty) {
      const ok = await confirm({
        title: 'Выйти без сохранения?',
        description: 'Название и выбранные снимки не сохранятся.',
        confirmLabel: 'Выйти',
        cancelLabel: 'Остаться',
      });
      if (!ok) return;
    }
    onClose();
  }

  async function submit() {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        isPrivate,
        ...(added.length > 0 ? { addPhotoIds: added } : {}),
        ...(removed.length > 0 ? { removePhotoIds: removed } : {}),
        ...(coverChanged ? { coverPhotoId: coverId } : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось сохранить альбом');
      setSaving(false);
    }
  }

  const actions = (
    <>
      <button type="button" onClick={() => void close()} className={`${pill} hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
        Отмена
      </button>
      <button type="submit" disabled={saving || !name.trim()} className={`${pill} disabled:opacity-50 disabled:cursor-default`} style={filled}>
        {saving ? 'Сохраняю...' : album ? 'Сохранить' : 'Создать'}
      </button>
    </>
  );

  // Выбранная обложка всегда видна, даже если до неё не долистали
  const covers = pickedPhotos.slice(0, coversShown);
  if (coverPhoto && !covers.includes(coverPhoto)) covers.unshift(coverPhoto);

  return (
    <ManageScreen title={heading} onClose={() => void close()} onLeave={onClose} onSubmit={() => void submit()}>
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
              <div className="relative text-[22px] leading-7 mt-1">{count} фото</div>
            </div>

            <div className="manage-step rounded-[28px] p-6 pb-4 space-y-4" style={{ ...panelStyle, ...step(1) }}>
              <ManageField
                label="Название"
                value={name}
                onChange={setName}
                required
                autoFocus={!album && hoverDevice}
                placeholder="Например: Ночной город"
              />
              <ManageField label="Описание" value={description} onChange={setDescription} multiline maxRows={4} placeholder="Короткая заметка о серии" />
              <ManageSwitch label="Скрытый альбом" checked={isPrivate} onChange={setIsPrivate} />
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

        <div className="manage-step mt-8 lg:mt-0 pb-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain no-scrollbar" style={step(1)}>
          <ManagePhotoPicker
            photos={photos}
            selected={picked}
            albumId={albumId}
            failed={failed}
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
