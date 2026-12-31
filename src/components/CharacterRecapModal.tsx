import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { renderCharacterRecap, type RecapTheme } from '../utils/recapCanvas';
import type {
  CharacterYearRecapPayload,
  RecapPhotoCandidate,
  SubjectCluster,
} from '../../shared/types';
import { Icon } from './m3/Icon';
import { Shape } from './m3/shapes';
import { AlertTriangle, Loader2, RefreshCw } from './search/icons';
import { portraitUrl } from './portrait';
import { filled, pill, tonal } from './search/ui';

export interface CharacterRecapModalProps {
  /** If set, opens directly for that character; if null, shows the character picker. */
  initialClusterId: string | null;
  subjects: SubjectCluster[];
  hidePrivate: boolean;
  onClose: () => void;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

const SLOT_LABELS = [
  'Верхнее (главное)',
  'Нижнее левое',
  'Нижнее правое',
] as const;

const PICKER_PAGE_SIZE = 80;

function detectSiteTheme(): RecapTheme {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  return 'light';
}

function pickRandomDistinct(pool: RecapPhotoCandidate[], count: number, preferLandscape = false): number[] {
  if (pool.length === 0) return [];
  const indices = pool.map((_, i) => i);
  const preferred = preferLandscape ? indices.filter((i) => pool[i].width >= pool[i].height) : [];
  const source = preferred.length >= count ? preferred : indices;
  const shuffled = [...source];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const out: number[] = [];
  for (let k = 0; k < count; k += 1) {
    out.push(shuffled[k % shuffled.length]);
  }
  return out;
}

function sanitizeFilePart(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-zа-яё0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return cleaned || 'character';
}

export function CharacterRecapModal({
  initialClusterId,
  subjects,
  hidePrivate,
  onClose,
  onToast,
}: CharacterRecapModalProps) {
  const pickerMode = initialClusterId === null;

  const selectableCharacters = useMemo(() => {
    const visible = subjects.filter((s) => !s.isHidden && s.category !== 'other' && s.photoCount > 0);
    const named = visible.filter((s) => s.name.trim().length > 0);
    const pool = named.length > 0 ? named : visible;
    return [...pool].sort((a, b) => b.photoCount - a.photoCount);
  }, [subjects]);

  const [selectedClusterId, setSelectedClusterId] = useState<string>(
    () => initialClusterId || selectableCharacters[0]?.id || ''
  );
  const [charSearch, setCharSearch] = useState('');
  const [globalYears, setGlobalYears] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [theme, setTheme] = useState<RecapTheme>(detectSiteTheme);

  const [recapData, setRecapData] = useState<CharacterYearRecapPayload | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [fanIndices, setFanIndices] = useState<number[]>([0, 1, 2]);
  const [openPickerSlot, setOpenPickerSlot] = useState<number | null>(null);
  const [pickerLimit, setPickerLimit] = useState<number>(PICKER_PAGE_SIZE);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const previewUrlRef = useRef<string | null>(null);
  const lastBlobRef = useRef<Blob | null>(null);

  // Sync default cluster if subjects arrive asynchronously while modal is open
  useEffect(() => {
    if (!selectedClusterId && selectableCharacters.length > 0) {
      setSelectedClusterId(selectableCharacters[0].id);
    }
  }, [selectedClusterId, selectableCharacters]);

  // Body scroll lock & Escape fallback while modal is mounted
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Cleanup preview blob URL on unmount
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  // Load globally available years once
  useEffect(() => {
    let cancelled = false;
    api
      .getPublicRecapYears(hidePrivate)
      .then((res) => {
        if (!cancelled && Array.isArray(res.years)) {
          setGlobalYears(res.years);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hidePrivate]);

  // Reset picker pagination on context changes
  useEffect(() => {
    setPickerLimit(PICKER_PAGE_SIZE);
  }, [openPickerSlot, selectedClusterId, selectedYear, hidePrivate]);

  // Load character recap payload
  useEffect(() => {
    if (!selectedClusterId) {
      setRecapData(null);
      setLoadingData(false);
      return;
    }
    let cancelled = false;
    setLoadingData(true);
    setDataError(null);
    setOpenPickerSlot(null);

    api
      .getPublicCharacterRecap(selectedClusterId, { year: selectedYear, hidePrivate })
      .then((data) => {
        if (cancelled) return;
        setRecapData(data);
        if (selectedYear === undefined && data.year) {
          setSelectedYear(data.year);
        }
        const pick = pickRandomDistinct(data.candidatePhotos, 3, true);
        setFanIndices(pick.length === 3 ? pick : [0, 0, 0]);
      })
      .catch((err) => {
        if (cancelled) return;
        setRecapData(null);
        setDataError(err instanceof Error ? err.message : 'Не удалось загрузить итоги года');
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedClusterId, selectedYear, hidePrivate, reloadNonce]);

  const buildCurrentBlob = useCallback(async (): Promise<Blob | null> => {
    if (!recapData || recapData.photoCount === 0 || recapData.candidatePhotos.length === 0) {
      return null;
    }
    const pool = recapData.candidatePhotos;
    const fan = fanIndices.map((idx) => pool[idx] || pool[0] || null);
    return await renderCharacterRecap(recapData, { theme, fanPhotos: fan });
  }, [recapData, theme, fanIndices]);

  // Live render 1080x1350 PNG preview
  useEffect(() => {
    if (loadingData) return;
    if (!recapData || recapData.photoCount === 0 || recapData.candidatePhotos.length === 0) {
      lastBlobRef.current = null;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      setPreviewUrl(null);
      setRenderError(null);
      setRendering(false);
      return;
    }

    let cancelled = false;
    setRendering(true);
    setRenderError(null);

    buildCurrentBlob()
      .then((blob) => {
        if (cancelled || !blob) return;
        lastBlobRef.current = blob;
        const nextUrl = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = nextUrl;
        setPreviewUrl(nextUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Ошибка рендера карточки');
        }
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [recapData, loadingData, buildCurrentBlob]);

  const filteredCharacters = useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    if (!q) return selectableCharacters;
    return selectableCharacters.filter((c) => c.name.toLowerCase().includes(q));
  }, [selectableCharacters, charSearch]);

  const activeYear = selectedYear ?? recapData?.year ?? globalYears[0] ?? new Date().getFullYear();

  const displayYears = useMemo(() => {
    const base =
      recapData?.availableYears && recapData.availableYears.length > 0
        ? recapData.availableYears
        : globalYears;
    const set = new Set<number>(base);
    if (selectedYear !== undefined) set.add(selectedYear);
    return Array.from(set).sort((a, b) => b - a);
  }, [recapData?.availableYears, globalYears, selectedYear]);

  const activePool = recapData?.candidatePhotos || [];
  const hasPhotos = Boolean(recapData && recapData.photoCount > 0 && activePool.length > 0);
  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === selectedClusterId) || null,
    [subjects, selectedClusterId]
  );
  const displayName = recapData?.name || currentSubject?.name || 'Персонаж';

  const getFileName = () => `fyr-recap-${activeYear}-${sanitizeFilePart(displayName)}.png`;

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleShuffle = () => {
    if (activePool.length <= 1) return;
    setFanIndices(pickRandomDistinct(activePool, 3, true));
  };

  const stepSlot = (slotIdx: number, delta: -1 | 1) => {
    if (activePool.length <= 1) return;
    setFanIndices((prev) =>
      prev.map((v, i) => (i === slotIdx ? (v + delta + activePool.length) % activePool.length : v))
    );
  };

  const pickExactPhoto = (slotIdx: number, photoIdx: number) => {
    setFanIndices((prev) => prev.map((v, i) => (i === slotIdx ? photoIdx : v)));
    setOpenPickerSlot(null);
  };

  const handleSelectCharacter = (clusterId: string) => {
    if (clusterId === selectedClusterId) return;
    setSelectedClusterId(clusterId);
    // Let backend auto-select latest active year for the newly picked character
    setSelectedYear(undefined);
    setOpenPickerSlot(null);
  };

  const handleDownload = async () => {
    try {
      const blob = lastBlobRef.current || (await buildCurrentBlob());
      if (!blob) return;
      triggerBlobDownload(blob, getFileName());
      onToast(`Карточка «${displayName}» за ${activeYear} скачана`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось скачать PNG', 'error');
    }
  };

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const blob = lastBlobRef.current || (await buildCurrentBlob());
      const filename = getFileName();
      const shareTitle = `${displayName} — Итоги ${activeYear}`;

      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const file = new File([blob], filename, { type: 'image/png' });
          const canShareFiles =
            typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
          if (canShareFiles) {
            await navigator.share({ files: [file], title: shareTitle });
            return;
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }

      const personUrl = selectedClusterId
        ? `${window.location.origin}/search/person/${encodeURIComponent(selectedClusterId)}`
        : `${window.location.origin}/search`;

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(personUrl);
          onToast('Ссылка на страницу персонажа скопирована');
          return;
        } catch {
          // fallback to download
        }
      }

      if (blob) {
        triggerBlobDownload(blob, filename);
        onToast('Карточка скачана — можно отправить файлом');
      }
    } finally {
      setSharing(false);
    }
  };

  const pillIdle = {
    background: 'var(--md-surface-container-highest)',
    color: 'var(--text)',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center p-0 lg:p-5 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="character-recap-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="fyr-rise w-full lg:max-w-[960px] max-h-[94dvh] lg:max-h-[90vh] rounded-t-[28px] lg:rounded-[28px] shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--md-surface-container-high)',
          color: 'var(--text)',
        }}
      >
        {/* Top Modal Header */}
        <div
          className="px-5 py-4 flex items-center justify-between gap-3 shrink-0 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="block w-11 h-11 shrink-0 group">
              <Shape shape="sunny" hover="cookie12" className="w-full h-full" style={tonal}>
                <span className="w-full h-full flex items-center justify-center">
                  <Icon name="sparkle" size={20} />
                </span>
              </Shape>
            </span>
            <div className="min-w-0">
              <h2
                id="character-recap-modal-title"
                className="font-brand text-[18px] sm:text-[20px] truncate"
              >
                Итоги года{!pickerMode && displayName ? ` · ${displayName}` : ''}
              </h2>
              <p className="text-xs sm:text-sm truncate" style={{ color: 'var(--text-2)' }}>
                Персональная карточка 4:5 для соцсетей
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0 hover:bg-[var(--surface-hover)]"
            style={{ color: 'var(--text-2)' }}
          >
            <Icon name="close" size={22} />
          </button>
        </div>

        {/* Body: 2-Column Studio Card on Desktop, Stacked Scrollable Sheet on Mobile */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden flex flex-col lg:grid lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
          {/* Left Column: Live 1080x1350 PNG Preview Stage */}
          <div
            className="p-4 sm:p-5 flex flex-col items-center justify-center shrink-0 lg:overflow-y-auto"
            style={{ backgroundColor: 'var(--md-surface-container)' }}
          >
            {dataError || renderError ? (
              <div className="w-full max-w-[340px] aspect-[4/5] rounded-[24px] p-6 flex flex-col items-center justify-center text-center gap-3" style={{ backgroundColor: 'var(--md-surface-container-high)' }}>
                <AlertTriangle className="w-8 h-8" style={{ color: 'var(--danger)' }} />
                <div className="text-sm font-medium">{dataError || renderError}</div>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className={`fs-press ${pill} !h-9 !px-4`}
                  style={tonal}
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Повторить</span>
                </button>
              </div>
            ) : !selectedClusterId ? (
              <div
                className="w-full max-w-[340px] aspect-[4/5] rounded-[24px] p-6 flex flex-col items-center justify-center text-center gap-2"
                style={{ backgroundColor: 'var(--md-surface-container-high)' }}
              >
                <div className="font-brand text-[16px]">Пока нет персонажей</div>
                <p className="text-sm" style={{ color: 'var(--text-2)' }}>
                  Персонажи появятся здесь после распознавания фото в архиве
                </p>
              </div>
            ) : loadingData && !previewUrl ? (
              <div
                className="w-full max-w-[340px] aspect-[4/5] rounded-[24px] p-6 flex flex-col items-center justify-center gap-3"
                style={{ backgroundColor: 'var(--md-surface-container-high)' }}
              >
                <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--md-primary)' }} />
                <div className="text-sm font-medium" style={{ color: 'var(--text-2)' }}>
                  Собираю карточку…
                </div>
              </div>
            ) : recapData && !hasPhotos ? (
              <div
                className="w-full max-w-[340px] aspect-[4/5] rounded-[24px] p-6 flex flex-col items-center justify-center text-center gap-3"
                style={{ backgroundColor: 'var(--md-surface-container-high)' }}
              >
                <div className="font-brand text-[17px]">За {activeYear} год кадров нет</div>
                <p className="text-sm" style={{ color: 'var(--text-2)' }}>
                  {recapData.availableYears.length > 0
                    ? 'Выберите другой год с кадрами этого персонажа'
                    : 'У этого персонажа пока нет публичных снимков для карточки'}
                </p>
                {recapData.availableYears.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {recapData.availableYears.map((y) => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setSelectedYear(y)}
                        className={`fs-press ${pill} !h-9 !px-4 tabular-nums`}
                        style={filled}
                      >
                        Открыть {y}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : previewUrl ? (
              <div className="relative w-full max-w-[300px] sm:max-w-[340px] lg:max-w-[376px]">
                <img
                  src={previewUrl}
                  alt={`Итоги ${activeYear} — ${displayName}`}
                  className={`w-full aspect-[4/5] rounded-[22px] shadow-xl block transition-opacity duration-200 ${
                    rendering || loadingData ? 'opacity-65' : 'opacity-100'
                  }`}
                />
                {(rendering || loadingData) && (
                  <div
                    className="absolute right-3 top-3 px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5"
                    style={{ background: 'rgba(14, 21, 19, 0.84)', color: '#ffffff' }}
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Обновляю…</span>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="w-full max-w-[340px] aspect-[4/5] rounded-[24px] p-6 flex flex-col items-center justify-center gap-3"
                style={{ backgroundColor: 'var(--md-surface-container-high)' }}
              >
                <Loader2 className="w-7 h-7 animate-spin" style={{ color: 'var(--md-primary)' }} />
              </div>
            )}
          </div>

          {/* Right Column: Controls + Action Footer */}
          <div className="flex flex-col min-h-0 flex-1">
            <div className="p-4 sm:p-5 space-y-4 lg:flex-1 lg:overflow-y-auto">
              {/* Mode B: Searchable Character Selector */}
              {pickerMode && selectableCharacters.length > 0 && (
                <div
                  className="rounded-[22px] p-3.5 space-y-2.5"
                  style={{ backgroundColor: 'var(--md-surface-container)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
                      Персонаж · {selectableCharacters.length}
                    </span>
                    {selectableCharacters.length > 6 && (
                      <div
                        className="relative flex items-center h-8 rounded-full px-2.5 gap-1.5 w-full sm:w-48"
                        style={{ backgroundColor: 'var(--md-surface-container-highest)' }}
                      >
                        <Icon name="search" size={16} className="opacity-70" />
                        <input
                          type="text"
                          value={charSearch}
                          onChange={(e) => setCharSearch(e.target.value)}
                          placeholder="Найти по имени…"
                          aria-label="Поиск персонажа"
                          className="bg-transparent text-xs flex-1 min-w-0 focus:outline-none placeholder:text-[var(--text-2)]"
                          style={{ color: 'var(--text)' }}
                        />
                        {charSearch && (
                          <button
                            type="button"
                            onClick={() => setCharSearch('')}
                            aria-label="Очистить поиск"
                            className="cursor-pointer opacity-70 hover:opacity-100"
                          >
                            <Icon name="close" size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {filteredCharacters.length === 0 ? (
                    <div className="text-xs py-2" style={{ color: 'var(--text-2)' }}>
                      Никого не найдено по запросу «{charSearch}»
                    </div>
                  ) : (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {filteredCharacters.slice(0, 60).map((c) => {
                        const active = c.id === selectedClusterId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectCharacter(c.id)}
                            className="fs-press shrink-0 inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                            style={active ? filled : pillIdle}
                          >
                            <span
                              className="w-7 h-7 rounded-full overflow-hidden shrink-0"
                              style={{ backgroundColor: 'var(--md-surface-container)' }}
                            >
                              {c.coverCropUrl && (
                                <img
                                  src={portraitUrl(c.coverCropUrl)}
                                  alt=""
                                  loading="lazy"
                                  className="w-full h-full object-cover block"
                                />
                              )}
                            </span>
                            <span className="max-w-[116px] truncate">{c.name || 'Без имени'}</span>
                            <span className="opacity-75 tabular-nums">{c.photoCount}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Row: Year Pills & Card Theme Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Years */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {displayYears.length > 1 ? (
                    displayYears.slice(0, 6).map((y) => {
                      const active = y === activeYear;
                      return (
                        <button
                          key={y}
                          type="button"
                          onClick={() => setSelectedYear(y)}
                          className="fs-press h-9 px-3.5 rounded-full text-sm font-medium cursor-pointer tabular-nums"
                          style={active ? filled : pillIdle}
                        >
                          {y}
                        </button>
                      );
                    })
                  ) : displayYears.length === 1 ? (
                    <span
                      className="inline-flex items-center h-9 px-3.5 rounded-full text-sm font-medium tabular-nums"
                      style={tonal}
                    >
                      {displayYears[0]} год
                    </span>
                  ) : null}
                </div>

                {/* Theme Toggle for Generated PNG */}
                <div
                  className="inline-flex p-1 rounded-full gap-1"
                  style={{ backgroundColor: 'var(--md-surface-container-highest)' }}
                  role="group"
                  aria-label="Тема карточки"
                >
                  <button
                    type="button"
                    aria-pressed={theme === 'dark'}
                    onClick={() => setTheme('dark')}
                    className="h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    style={theme === 'dark' ? filled : { color: 'var(--text-2)' }}
                  >
                    <Icon name="dark" size={15} />
                    <span>Тёмная</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === 'light'}
                    onClick={() => setTheme('light')}
                    className="h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    style={theme === 'light' ? filled : { color: 'var(--text-2)' }}
                  >
                    <Icon name="light" size={15} />
                    <span>Светлая</span>
                  </button>
                </div>
              </div>

              {/* Photo Selection Controls (Shuffle + 3 Slots + Expandable Picker) */}
              {hasPhotos && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
                      Кадры на карточке · {activePool.length}
                    </span>
                    <button
                      type="button"
                      disabled={activePool.length <= 1 || rendering}
                      onClick={handleShuffle}
                      className={`fs-press ${pill} !h-9 !px-3.5 !text-xs disabled:opacity-45`}
                      style={tonal}
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Случайные кадры</span>
                    </button>
                  </div>

                  {/* 3-Slot Compact Switcher */}
                  <div className="space-y-2">
                    {SLOT_LABELS.map((label, slotIdx) => {
                      const photoIdx = fanIndices[slotIdx] ?? 0;
                      const photo = activePool[photoIdx] || activePool[0];
                      const isOpen = openPickerSlot === slotIdx;
                      return (
                        <div
                          key={label}
                          className="rounded-[20px] p-2 flex items-center gap-2.5 transition-colors"
                          style={{
                            backgroundColor: isOpen
                              ? 'var(--md-secondary-container)'
                              : 'var(--md-surface-container)',
                            color: isOpen
                              ? 'var(--md-on-secondary-container)'
                              : 'var(--text)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setOpenPickerSlot(isOpen ? null : slotIdx)}
                            title="Выбрать конкретный кадр"
                            className="w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                            style={{ backgroundColor: 'var(--md-surface-container-highest)' }}
                          >
                            {photo && (
                              <img
                                src={photo.thumbUrl}
                                alt=""
                                className="w-full h-full object-cover block"
                              />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setOpenPickerSlot(isOpen ? null : slotIdx)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="text-sm font-medium truncate">{label}</div>
                            <div className="text-xs opacity-75 truncate tabular-nums">
                              Кадр #{photoIdx + 1} из {activePool.length}
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={activePool.length <= 1}
                              onClick={() => stepSlot(slotIdx, -1)}
                              aria-label={`Предыдущий кадр: ${label}`}
                              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-black/10 disabled:opacity-35"
                            >
                              <Icon name="left" size={18} />
                            </button>
                            <button
                              type="button"
                              disabled={activePool.length <= 1}
                              onClick={() => stepSlot(slotIdx, 1)}
                              aria-label={`Следующий кадр: ${label}`}
                              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-black/10 disabled:opacity-35"
                            >
                              <Icon name="right" size={18} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Expandable Lazy-Loaded Thumbnail Picker */}
                  {openPickerSlot !== null && (
                    <div
                      className="fyr-rise rounded-[22px] p-3 space-y-2.5"
                      style={{ backgroundColor: 'var(--md-surface-container)' }}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium truncate">
                          Слот «{SLOT_LABELS[openPickerSlot]}» · всего {activePool.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenPickerSlot(null)}
                          className="cursor-pointer shrink-0 font-medium hover:underline"
                          style={{ color: 'var(--md-primary)' }}
                        >
                          Скрыть
                        </button>
                      </div>

                      <div
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          if (
                            pickerLimit < activePool.length &&
                            el.scrollTop + el.clientHeight >= el.scrollHeight - 140
                          ) {
                            setPickerLimit((n) => Math.min(activePool.length, n + PICKER_PAGE_SIZE));
                          }
                        }}
                        className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-56 overflow-y-auto pr-1"
                      >
                        {activePool.slice(0, pickerLimit).map((p, idx) => {
                          const selected = (fanIndices[openPickerSlot] ?? 0) === idx;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => pickExactPhoto(openPickerSlot, idx)}
                              aria-label={`Выбрать кадр #${idx + 1}`}
                              className="aspect-square rounded-xl overflow-hidden cursor-pointer relative"
                              style={{
                                backgroundColor: 'var(--md-surface-container-highest)',
                                outline: selected ? '3px solid var(--md-primary)' : 'none',
                                outlineOffset: '-3px',
                              }}
                            >
                              <img
                                src={p.thumbUrl}
                                alt=""
                                loading="lazy"
                                className="w-full h-full object-cover block"
                              />
                            </button>
                          );
                        })}
                      </div>

                      {pickerLimit < activePool.length && (
                        <div className="flex justify-center pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPickerLimit((n) => Math.min(activePool.length, n + PICKER_PAGE_SIZE))
                            }
                            className={`fs-press ${pill} !h-8 !px-3.5 !text-xs`}
                            style={tonal}
                          >
                            Показать ещё ({activePool.length - pickerLimit})
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Pinned CTA Footer */}
            <div
              className="px-4 sm:px-5 py-3.5 border-t flex flex-wrap items-center gap-2.5 shrink-0 pb-safe-4"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--md-surface-container-high)',
              }}
            >
              <button
                type="button"
                disabled={rendering || loadingData || !previewUrl}
                onClick={() => void handleDownload()}
                className={`fs-press ${pill} !h-12 !px-6 !text-sm flex-1 min-w-[168px] disabled:opacity-45`}
                style={filled}
              >
                <Icon name="download" size={20} />
                <span>Скачать PNG</span>
              </button>
              <button
                type="button"
                disabled={rendering || loadingData || !previewUrl || sharing}
                onClick={() => void handleShare()}
                className={`fs-press ${pill} !h-12 !px-5 !text-sm disabled:opacity-45`}
                style={tonal}
              >
                <Icon name="share" size={20} />
                <span>Поделиться</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
