import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import {
  renderCharacterRecap,
  renderWideBackdropRecap,
  renderWideStripRecap,
  type RecapTheme,
  type WideRecapTemplate,
} from '../utils/recapCanvas';
import type {
  CharacterYearRecapPayload,
  CharacterYearSummary,
  RecapPhotoCandidate,
  YearRecapPayload,
} from '../../shared/types';
import { Icon } from './m3/Icon';
import { Shape } from './m3/shapes';

interface RecapStudioProps {
  availableYears: number[];
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

type StudioTab = 'year' | 'character';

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

export function RecapStudio({ availableYears, onToast }: RecapStudioProps) {
  const [tab, setTab] = useState<StudioTab>('year');
  const [year, setYear] = useState<number>(availableYears[0] || new Date().getFullYear());
  const [template, setTemplate] = useState<WideRecapTemplate>('backdrop');
  const [theme, setTheme] = useState<RecapTheme>('dark');
  const [includePrivate, setIncludePrivate] = useState(false);

  // Year recap state
  const [yearData, setYearData] = useState<YearRecapPayload | null>(null);
  const [loadingYearData, setLoadingYearData] = useState(false);
  const [backdropIdx, setBackdropIdx] = useState(0);
  const [stripIndices, setStripIndices] = useState<number[]>([0, 1, 2, 3]);

  // Character recap state
  const [characters, setCharacters] = useState<CharacterYearSummary[]>([]);
  const [charSearch, setCharSearch] = useState('');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [charData, setCharData] = useState<CharacterYearRecapPayload | null>(null);
  const [loadingCharData, setLoadingCharData] = useState(false);
  const [fanIndices, setFanIndices] = useState<number[]>([0, 1, 2]);

  // Preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [openPickerSlot, setOpenPickerSlot] = useState<number | null>(null);
  const [pickerLimit, setPickerLimit] = useState<number>(120);

  useEffect(() => {
    setPickerLimit(120);
  }, [openPickerSlot, tab, year, selectedCharId, includePrivate]);

  useEffect(() => {
    if (availableYears.length > 0 && !availableYears.includes(year)) {
      setYear(availableYears[0]);
    }
  }, [availableYears, year]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  // Load year recap JSON + character list when year / includePrivate changes
  useEffect(() => {
    let cancelled = false;
    setLoadingYearData(true);
    setError(null);
    setOpenPickerSlot(null);
    Promise.all([
      api.getYearRecap(year, includePrivate),
      api.getYearRecapCharacters(year, includePrivate),
    ])
      .then(([yData, charList]) => {
        if (cancelled) return;
        setYearData(yData);
        setCharacters(charList);
        const bgPick = pickRandomDistinct(yData.candidatePhotos, 1, true);
        setBackdropIdx(bgPick[0] ?? 0);
        const stripPick = pickRandomDistinct(yData.candidatePhotos, 4, false);
        setStripIndices(stripPick.length === 4 ? stripPick : [0, 0, 0, 0]);
        setSelectedCharId((prev) => {
          if (prev && charList.some((c) => c.id === prev)) return prev;
          return charList[0]?.id || '';
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить данные итогов');
      })
      .finally(() => {
        if (!cancelled) setLoadingYearData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, includePrivate]);

  // Load selected character recap JSON when tab === 'character' and selectedCharId changes
  useEffect(() => {
    if (tab !== 'character' || !selectedCharId) {
      setCharData(null);
      return;
    }
    let cancelled = false;
    setLoadingCharData(true);
    setError(null);
    setOpenPickerSlot(null);
    api
      .getCharacterYearRecap(year, selectedCharId, includePrivate)
      .then((data) => {
        if (cancelled) return;
        setCharData(data);
        const fanPick = pickRandomDistinct(data.candidatePhotos, 3, true);
        setFanIndices(fanPick.length === 3 ? fanPick : [0, 0, 0]);
      })
      .catch((err) => {
        if (!cancelled) {
          setCharData(null);
          setError(err instanceof Error ? err.message : 'Не удалось загрузить данные персонажа');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCharData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, year, selectedCharId, includePrivate]);

  const buildCurrentBlob = useCallback(async (): Promise<Blob | null> => {
    if (tab === 'year') {
      if (!yearData) return null;
      const pool = yearData.candidatePhotos;
      if (template === 'backdrop') {
        const hero = pool[backdropIdx] || pool[0] || null;
        return await renderWideBackdropRecap(yearData, { theme, heroPhoto: hero });
      }
      const strip = stripIndices.map((idx) => pool[idx] || pool[0] || null);
      return await renderWideStripRecap(yearData, { theme, stripPhotos: strip });
    }
    if (!charData) return null;
    const pool = charData.candidatePhotos;
    const fan = fanIndices.map((idx) => pool[idx] || pool[0] || null);
    return await renderCharacterRecap(charData, { theme, fanPhotos: fan });
  }, [tab, yearData, template, theme, backdropIdx, stripIndices, charData, fanIndices]);

  // Live re-render whenever data, template, theme, or selected photos change
  useEffect(() => {
    if (tab === 'year' && (!yearData || loadingYearData)) return;
    if (tab === 'character' && (!charData || loadingCharData)) return;

    let cancelled = false;
    setRendering(true);
    setError(null);
    buildCurrentBlob()
      .then((blob) => {
        if (cancelled || !blob) return;
        const nextUrl = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = nextUrl;
        setPreviewUrl(nextUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Ошибка рендера карточки');
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, yearData, loadingYearData, charData, loadingCharData, buildCurrentBlob]);

  const handleShufflePhotos = () => {
    if (tab === 'year' && yearData && yearData.candidatePhotos.length > 0) {
      if (template === 'backdrop') {
        const pool = yearData.candidatePhotos;
        const preferred = pool
          .map((p, i) => ({ p, i }))
          .filter(({ p, i }) => p.width >= p.height && i !== backdropIdx);
        if (preferred.length > 0) {
          setBackdropIdx(preferred[Math.floor(Math.random() * preferred.length)].i);
        } else if (pool.length > 1) {
          const next = (backdropIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
          setBackdropIdx(next);
        }
      } else {
        setStripIndices(pickRandomDistinct(yearData.candidatePhotos, 4, false));
      }
      return;
    }
    if (tab === 'character' && charData && charData.candidatePhotos.length > 0) {
      setFanIndices(pickRandomDistinct(charData.candidatePhotos, 3, true));
    }
  };

  const stepSlot = (slotIdx: number, delta: -1 | 1) => {
    const pool = tab === 'year' ? yearData?.candidatePhotos || [] : charData?.candidatePhotos || [];
    if (pool.length <= 1) return;
    if (tab === 'year') {
      if (template === 'backdrop') {
        setBackdropIdx((cur) => (cur + delta + pool.length) % pool.length);
      } else {
        setStripIndices((prev) =>
          prev.map((v, i) => (i === slotIdx ? (v + delta + pool.length) % pool.length : v))
        );
      }
    } else {
      setFanIndices((prev) =>
        prev.map((v, i) => (i === slotIdx ? (v + delta + pool.length) % pool.length : v))
      );
    }
  };

  const pickExactPhoto = (slotIdx: number, photoIdx: number) => {
    if (tab === 'year') {
      if (template === 'backdrop') setBackdropIdx(photoIdx);
      else setStripIndices((prev) => prev.map((v, i) => (i === slotIdx ? photoIdx : v)));
    } else {
      setFanIndices((prev) => prev.map((v, i) => (i === slotIdx ? photoIdx : v)));
    }
    setOpenPickerSlot(null);
  };

  const handleDownload = async () => {
    try {
      const blob = await buildCurrentBlob();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const suffix =
        tab === 'year'
          ? template === 'backdrop'
            ? 'wide-b'
            : 'wide-d'
          : (charData?.name || 'person').toLowerCase().replace(/[^a-zа-яё0-9_-]+/gi, '-').slice(0, 24);
      a.download = `fyr-recap-${year}-${suffix}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      onToast(
        tab === 'year'
          ? `Скачана широкая карточка 1920×1080 за ${year}`
          : `Скачана карточка персонажа «${charData?.name || ''}»`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось скачать PNG', 'error');
    }
  };

  const filteredCharacters = useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    if (!q) return characters;
    return characters.filter((c) => c.name.toLowerCase().includes(q));
  }, [characters, charSearch]);

  const activePool = tab === 'year' ? yearData?.candidatePhotos || [] : charData?.candidatePhotos || [];
  const activeSlots: Array<{ label: string; idx: number }> =
    tab === 'year'
      ? template === 'backdrop'
        ? [{ label: 'Фоновое фото', idx: backdropIdx }]
        : [
            { label: 'Кадр 1 (обложка)', idx: stripIndices[0] ?? 0 },
            { label: 'Кадр 2', idx: stripIndices[1] ?? 0 },
            { label: 'Кадр 3', idx: stripIndices[2] ?? 0 },
            { label: 'Кадр 4', idx: stripIndices[3] ?? 0 },
          ]
      : [
          { label: 'Верхнее (главное)', idx: fanIndices[0] ?? 0 },
          { label: 'Нижнее левое', idx: fanIndices[1] ?? 0 },
          { label: 'Нижнее правое', idx: fanIndices[2] ?? 0 },
        ];

  const pillActive = { background: 'var(--md-primary)', color: 'var(--md-on-primary)' };
  const pillIdle = { background: 'var(--md-surface-container-highest)', color: 'var(--text)' };
  const tonalBtn = { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' };

  return (
    <section
      className="rounded-[28px] p-5 md:p-6 space-y-5"
      style={{ background: 'var(--md-surface-container-low)' }}
    >
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="block w-12 h-12 shrink-0">
            <Shape shape="sunny" hover="cookie12" className="w-full h-full" style={tonalBtn}>
              <span className="w-full h-full flex items-center justify-center">
                <Icon name="sparkle" size={22} />
              </span>
            </Shape>
          </span>
          <div className="min-w-0">
            <h2 className="font-brand text-[20px] md:text-[22px]">Итоги года</h2>
            <p className="text-xs md:text-sm" style={{ color: 'var(--text-2)' }}>
              Широкая карточка 16:9 и персональные карточки персонажей — только для владельца
            </p>
          </div>
        </div>

        {/* Mode tabs */}
        <div
          className="inline-flex p-1 rounded-full gap-1"
          style={{ background: 'var(--md-surface-container-highest)' }}
        >
          <button
            type="button"
            onClick={() => {
              setTab('year');
              setOpenPickerSlot(null);
            }}
            className="h-9 px-4 rounded-full text-sm font-medium cursor-pointer transition-colors"
            style={tab === 'year' ? pillActive : { color: 'var(--text-2)' }}
          >
            Общие итоги 16:9
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('character');
              setOpenPickerSlot(null);
            }}
            className="h-9 px-4 rounded-full text-sm font-medium cursor-pointer transition-colors"
            style={tab === 'character' ? pillActive : { color: 'var(--text-2)' }}
          >
            Персонаж 4:5
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Years */}
        <div className="flex flex-wrap items-center gap-1.5">
          {availableYears.slice(0, 6).map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => setYear(y)}
              className="h-9 px-3.5 rounded-full text-sm font-medium cursor-pointer tabular-nums"
              style={y === year ? pillActive : pillIdle}
            >
              {y}
            </button>
          ))}
        </div>

        {/* Template switcher (only for wide year tab) */}
        {tab === 'year' && (
          <div
            className="inline-flex p-1 rounded-full gap-1"
            style={{ background: 'var(--md-surface-container-highest)' }}
          >
            <button
              type="button"
              onClick={() => {
                setTemplate('backdrop');
                setOpenPickerSlot(null);
              }}
              className="h-7 px-3 rounded-full text-xs font-medium cursor-pointer"
              style={template === 'backdrop' ? pillActive : { color: 'var(--text-2)' }}
            >
              Фото на весь экран (B)
            </button>
            <button
              type="button"
              onClick={() => {
                setTemplate('strip');
                setOpenPickerSlot(null);
              }}
              className="h-7 px-3 rounded-full text-xs font-medium cursor-pointer"
              style={template === 'strip' ? pillActive : { color: 'var(--text-2)' }}
            >
              Фотолента (D)
            </button>
          </div>
        )}

        {/* Theme switcher */}
        <div
          className="inline-flex p-1 rounded-full gap-1"
          style={{ background: 'var(--md-surface-container-highest)' }}
        >
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className="h-7 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={theme === 'dark' ? pillActive : { color: 'var(--text-2)' }}
          >
            <Icon name="dark" size={14} />
            Тёмная
          </button>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className="h-7 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={theme === 'light' ? pillActive : { color: 'var(--text-2)' }}
          >
            <Icon name="light" size={14} />
            Светлая
          </button>
        </div>

        {/* Private toggle */}
        <button
          type="button"
          onClick={() => setIncludePrivate((v) => !v)}
          className="h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          style={includePrivate ? tonalBtn : pillIdle}
          title="По умолчанию скрытые фото не попадают в карточку"
        >
          <Icon name={includePrivate ? 'eye' : 'eyeOff'} size={15} />
          <span>{includePrivate ? 'Со скрытыми' : 'Только публичные'}</span>
        </button>

        {/* Actions */}
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={activePool.length <= 1 || rendering}
            onClick={handleShufflePhotos}
            className="h-10 px-4 rounded-full text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={tonalBtn}
          >
            <Icon name="sparkle" size={17} />
            <span>Случайные кадры</span>
          </button>
          <button
            type="button"
            disabled={rendering || !previewUrl}
            onClick={() => void handleDownload()}
            className="h-10 px-5 rounded-full text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={pillActive}
          >
            <Icon name="download" size={18} />
            <span>Скачать PNG</span>
          </button>
        </div>
      </div>

      {/* Character Picker (only on Character tab) */}
      {tab === 'character' && (
        <div
          className="rounded-2xl p-3.5 space-y-2.5"
          style={{ background: 'var(--md-surface-container)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
              Выберите персонажа за {year} год ({characters.length})
            </span>
            {characters.length > 8 && (
              <input
                type="text"
                value={charSearch}
                onChange={(e) => setCharSearch(e.target.value)}
                placeholder="Поиск по имени…"
                className="h-8 px-3 rounded-full text-xs focus:outline-none w-48"
                style={{
                  background: 'var(--md-surface-container-highest)',
                  color: 'var(--text)',
                }}
              />
            )}
          </div>
          {filteredCharacters.length === 0 ? (
            <div className="text-xs py-3" style={{ color: 'var(--text-2)' }}>
              За {year} год персонажей не найдено
            </div>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {filteredCharacters.slice(0, 40).map((c) => {
                const active = c.id === selectedCharId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCharId(c.id)}
                    className="shrink-0 flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
                    style={active ? pillActive : { background: 'var(--md-surface-container-highest)', color: 'var(--text)' }}
                  >
                    <span
                      className="w-7 h-7 rounded-full overflow-hidden shrink-0"
                      style={{ background: 'var(--md-surface-container)' }}
                    >
                      {c.coverCropUrl && (
                        <img src={c.coverCropUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                      )}
                    </span>
                    <span className="max-w-[120px] truncate">{c.name}</span>
                    <span className="opacity-75 tabular-nums">{c.photoCount}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Per-Slot Photo Switchers */}
      {activePool.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {activeSlots.map((slot, slotIdx) => {
              const p = activePool[slot.idx] || activePool[0];
              const isOpen = openPickerSlot === slotIdx;
              return (
                <div
                  key={`${tab}-${template}-${slotIdx}`}
                  className="rounded-2xl p-2 flex items-center gap-2"
                  style={{
                    background: isOpen ? 'var(--md-secondary-container)' : 'var(--md-surface-container)',
                    color: isOpen ? 'var(--md-on-secondary-container)' : 'var(--text)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenPickerSlot(isOpen ? null : slotIdx)}
                    title="Выбрать конкретный кадр"
                    className="w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                    style={{ background: 'var(--md-surface-container-highest)' }}
                  >
                    {p && <img src={p.thumbUrl} alt="" className="w-full h-full object-cover" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenPickerSlot(isOpen ? null : slotIdx)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate">{slot.label}</div>
                    <div className="text-[11px] opacity-75 truncate tabular-nums">
                      #{slot.idx + 1} из {activePool.length}
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={activePool.length <= 1}
                      onClick={() => stepSlot(slotIdx, -1)}
                      aria-label="Предыдущий кадр"
                      className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-black/10 disabled:opacity-35"
                    >
                      <Icon name="left" size={18} />
                    </button>
                    <button
                      type="button"
                      disabled={activePool.length <= 1}
                      onClick={() => stepSlot(slotIdx, 1)}
                      aria-label="Следующий кадр"
                      className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-black/10 disabled:opacity-35"
                    >
                      <Icon name="right" size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Expandable Thumbnail Strip Picker for Clicked Slot */}
          {openPickerSlot !== null && (
            <div
              className="rounded-2xl p-3 space-y-2"
              style={{ background: 'var(--md-surface-container)' }}
            >
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium">
                  Выберите фото для слота «{activeSlots[openPickerSlot]?.label}» · всего {activePool.length}
                </span>
                <button
                  type="button"
                  onClick={() => setOpenPickerSlot(null)}
                  className="underline cursor-pointer shrink-0"
                  style={{ color: 'var(--text-2)' }}
                >
                  Закрыть
                </button>
              </div>
              <div
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (
                    pickerLimit < activePool.length &&
                    el.scrollTop + el.clientHeight >= el.scrollHeight - 160
                  ) {
                    setPickerLimit((n) => Math.min(activePool.length, n + 120));
                  }
                }}
                className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-1.5 max-h-72 overflow-y-auto pr-1"
              >
                {activePool.slice(0, pickerLimit).map((p, idx) => {
                  const selected = activeSlots[openPickerSlot]?.idx === idx;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => pickExactPhoto(openPickerSlot, idx)}
                      className="aspect-square rounded-xl overflow-hidden cursor-pointer relative"
                      style={{
                        outline: selected ? '3px solid var(--md-primary)' : 'none',
                        outlineOffset: '-3px',
                      }}
                    >
                      <img src={p.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                    </button>
                  );
                })}
              </div>
              {pickerLimit < activePool.length && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setPickerLimit((n) => Math.min(activePool.length, n + 200))}
                    className="h-8 px-4 rounded-full text-xs font-medium cursor-pointer"
                    style={tonalBtn}
                  >
                    Показать ещё ({activePool.length - pickerLimit} осталось)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Preview Canvas Output */}
      <div
        className="rounded-[24px] p-3 md:p-5 flex flex-col items-center justify-center min-h-[260px] relative overflow-hidden"
        style={{ background: 'var(--md-surface-container)' }}
      >
        {error ? (
          <div className="text-sm py-10 text-center" style={{ color: 'var(--danger)' }}>
            {error}
          </div>
        ) : (loadingYearData || loadingCharData) && !previewUrl ? (
          <div className="py-12 flex flex-col items-center gap-3">
            <div className="h-8 w-8 rounded-full border-2 border-[var(--md-primary)] border-t-transparent animate-spin" />
            <div className="text-sm" style={{ color: 'var(--text-2)' }}>
              Собираю карточку за {year}…
            </div>
          </div>
        ) : previewUrl ? (
          <div className="relative w-full flex justify-center">
            <img
              src={previewUrl}
              alt={`Итоги ${year}`}
              className={`rounded-2xl shadow-2xl transition-opacity duration-200 ${
                tab === 'year' ? 'w-full max-w-[920px] aspect-video' : 'w-full max-w-[400px] aspect-[4/5]'
              } ${rendering ? 'opacity-70' : 'opacity-100'}`}
            />
            {rendering && (
              <div
                className="absolute right-3 top-3 px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-2"
                style={{ background: 'rgba(14,21,19,0.82)', color: '#fff' }}
              >
                <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                Обновляю…
              </div>
            )}
          </div>
        ) : (
          <div className="text-sm py-10" style={{ color: 'var(--text-2)' }}>
            За {year} год пока нет фотографий для карточки
          </div>
        )}
      </div>
    </section>
  );
}
