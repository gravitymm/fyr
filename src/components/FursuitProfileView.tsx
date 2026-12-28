import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  Check,
  Maximize2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from './about/glyphs';
import type { AboutProfile, PhotoWithMe, TalksInSuitRule } from '../../shared/types';
import { CustomSelect } from './CustomSelect';
import { CharacterHero, NumberShape } from './about/CharacterOverview';
import { Reveal } from './about/motion';
import { filled, panel, pill, pillLarge, plural, sub, tonal } from './about/ui';

interface FursuitProfileViewProps {
  profile: AboutProfile;
  photosWithMe: PhotoWithMe[];
  isOwner: boolean;
  onSaveProfile: (next: AboutProfile) => Promise<void>;
  onUploadRefSheet: (file: File) => Promise<void>;
  onDeleteRefSheet: () => Promise<void>;
  onUploadSuitPhotos: (files: File[]) => Promise<void>;
  onDeleteSuitPhoto: (id: string) => Promise<void>;
  onOpenAboutPhotos: () => void;
  onOpenSubmitWithMe: () => void;
  onCopySuccess: (msg: string) => void;
}

function normalizeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('@')) return `https://t.me/${s.slice(1)}`;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return null;
}

function talksLabel(rule: TalksInSuitRule): string {
  if (rule === 'yes') return 'Говорю в сьюте';
  if (rule === 'no') return 'Только жесты';
  return 'Говорю редко';
}

const factCls = 'inline-flex items-center gap-2 h-8 pl-2 pr-4 rounded-lg border text-sm font-medium max-w-full';
const factStyle = { borderColor: 'color-mix(in srgb, currentColor 60%, transparent)' };

function extractSuitPhotoId(url: string): string | null {
  const m = url.match(/\/api\/media\/suit-photos\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

export function FursuitProfileView({
  profile,
  photosWithMe,
  isOwner,
  onSaveProfile,
  onUploadRefSheet,
  onDeleteRefSheet,
  onUploadSuitPhotos,
  onDeleteSuitPhoto,
  onOpenAboutPhotos,
  onOpenSubmitWithMe,
  onCopySuccess,
}: FursuitProfileViewProps) {
  const fur = profile.fursuiter;
  const refInputRef = useRef<HTMLInputElement>(null);
  const suitInputRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refViewerOpen, setRefViewerOpen] = useState(false);

  const [characterName, setCharacterName] = useState(fur.characterName || profile.displayName || 'Фыр Фыр');
  const [species, setSpecies] = useState(fur.species || '');
  const [suitType, setSuitType] = useState(fur.suitType || '');
  const [maker, setMaker] = useState(fur.maker || '');
  const [makerUrl, setMakerUrl] = useState(fur.makerUrl || '');
  const [note, setNote] = useState(fur.note || '');
  const [talksInSuit, setTalksInSuit] = useState<TalksInSuitRule>(fur.talksInSuit || 'quiet');
  const [palette, setPalette] = useState<string[]>(
    fur.palette && fur.palette.length > 0 ? fur.palette : ['#1b1e25', '#5e8eff', '#f3f4f6', '#f59e0b']
  );
  const [allowedRules, setAllowedRules] = useState<string[]>(fur.allowedRules || []);
  const [forbiddenRules, setForbiddenRules] = useState<string[]>(fur.forbiddenRules || []);
  const [newAllowed, setNewAllowed] = useState('');
  const [newForbidden, setNewForbidden] = useState('');

  useEffect(() => {
    if (editing) return;
    setCharacterName(fur.characterName || profile.displayName || 'Фыр Фыр');
    setSpecies(fur.species || '');
    setSuitType(fur.suitType || '');
    setMaker(fur.maker || '');
    setMakerUrl(fur.makerUrl || '');
    setNote(fur.note || '');
    setTalksInSuit(fur.talksInSuit || 'quiet');
    setPalette(fur.palette && fur.palette.length > 0 ? fur.palette : ['#1b1e25', '#5e8eff', '#f3f4f6', '#f59e0b']);
    setAllowedRules(fur.allowedRules || []);
    setForbiddenRules(fur.forbiddenRules || []);
  }, [fur, profile.displayName, editing]);

  useEffect(() => {
    if (!refViewerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setRefViewerOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [refViewerOpen]);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    try {
      await onSaveProfile({
        ...profile,
        fursuiter: {
          ...fur,
          characterName: characterName.trim() || profile.displayName,
          species: species.trim(),
          suitType: suitType.trim(),
          maker: maker.trim(),
          makerUrl: makerUrl.trim(),
          note: note.trim(),
          talksInSuit,
          palette,
          allowedRules: allowedRules.map((s) => s.trim()).filter(Boolean),
          forbiddenRules: forbiddenRules.map((s) => s.trim()).filter(Boolean),
        },
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  const makerHref = normalizeUrl(makerUrl);
  const suitPhotos = fur.suitPhotos || [];
  const fieldStyle = {
    backgroundColor: 'var(--md-surface-container-highest)',
    borderColor: 'transparent',
    color: 'var(--text)',
  };
  const withMeCount = photosWithMe.length;

  return (
    <div className="fyr-blue w-full px-4 md:px-6 py-3 pb-8 space-y-4">
      <input
        ref={refInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void onUploadRefSheet(f);
        }}
      />
      <input
        ref={suitInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length > 0) void onUploadSuitPhotos(files);
        }}
      />

      <h1 className="font-brand text-[23px]">Персонаж</h1>

      {isOwner && (
        <div className="flex items-center justify-end gap-2">
          {editing && (
            <button type="button" onClick={() => setEditing(false)} className={`${pill} hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
              Отмена
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (editing) void handleSave();
              else setEditing(true);
            }}
            className={pill}
            style={editing ? filled : tonal}
          >
            {editing ? <Check className="w-5 h-5" /> : <Pencil className="w-5 h-5" />}
            <span>{editing ? (saving ? 'Сохраняю...' : 'Готово') : 'Редактировать'}</span>
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-[2fr_1fr] gap-4">
        <CharacterHero
          name={characterName}
          subtitle={[species, suitType].filter(Boolean).join(', ') || undefined}
          image={profile.avatarUrl || suitPhotos[0] || fur.refSheetUrl}
          middle={
            maker || talksInSuit !== 'hidden' ? (
              <div className="flex flex-wrap gap-2">
                {talksInSuit !== 'hidden' && (
                  <span className={factCls} style={factStyle}>
                    {talksInSuit === 'no' ? <VolumeX className="w-[18px] h-[18px]" /> : <Volume2 className="w-[18px] h-[18px]" />}
                    {talksLabel(talksInSuit)}
                  </span>
                )}
                {maker &&
                  (makerHref ? (
                    <a href={makerHref} target="_blank" rel="noreferrer" className={`${factCls} cursor-pointer`} style={factStyle}>
                      <ArrowUpRight className="w-[18px] h-[18px]" />
                      Мастер: {maker}
                    </a>
                  ) : (
                    <span className={`${factCls} !pl-4`} style={factStyle}>
                      Мастер: {maker}
                    </span>
                  ))}
              </div>
            ) : undefined
          }
          actions={
            <>
              <button type="button" onClick={onOpenSubmitWithMe} className={pillLarge} style={filled}>
                <Upload />
                Прислать фото
              </button>
              {withMeCount > 0 && (
                <button type="button" onClick={onOpenAboutPhotos} className={`${pillLarge} fyr-on-card`} style={tonal}>
                  Фото со мной
                </button>
              )}
            </>
          }
        />

        <div className="flex flex-col gap-4">
          {withMeCount > 0 && (
            <NumberShape
              value={String(withMeCount)}
              label={plural(withMeCount, 'кадр со мной', 'кадра со мной', 'кадров со мной')}
              onClick={onOpenAboutPhotos}
            />
          )}
          <Reveal as="section" className="rounded-[28px] p-6 flex-1 flex flex-col gap-4" style={panel}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-brand text-[17px]">Палитра</h2>
              {editing && palette.length < 12 && (
                <button type="button" onClick={() => setPalette((p) => [...p, '#5e8eff'])} className={pill} style={tonal}>
                  <Plus className="w-5 h-5" />
                  Цвет
                </button>
              )}
            </div>
            <div className="flex items-center flex-wrap gap-2">
              {palette.map((hex, i) => (
                <div key={`${hex}-${i}`}>
                  {editing ? (
                    <div
                      className="flex items-center gap-1.5 px-2 py-1 rounded-full border"
                      style={{ backgroundColor: 'var(--md-surface-container-highest)', borderColor: 'var(--border)' }}
                    >
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) => {
                          const next = [...palette];
                          next[i] = e.target.value;
                          setPalette(next);
                        }}
                        className="w-5 h-5 rounded-full border-0 bg-transparent cursor-pointer"
                      />
                      <span className="text-xs tabular-nums">{hex}</span>
                      <button
                        type="button"
                        onClick={() => setPalette((p) => p.filter((_, idx) => idx !== i))}
                        className="cursor-pointer ml-0.5"
                        style={{ color: 'var(--danger)' }}
                      >
                        <X className="w-[18px] h-[18px]" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(hex).catch(() => undefined);
                        onCopySuccess(`Скопирован цвет ${hex}`);
                      }}
                      title={`Скопировать ${hex}`}
                      className="inline-flex items-center gap-2 pr-2.5 pl-1 py-1 rounded-full border cursor-pointer transition-colors hover:border-[var(--accent-border)]"
                      style={{ backgroundColor: 'var(--md-surface-container-highest)', borderColor: 'var(--border)' }}
                    >
                      <span
                        className="w-5 h-5 rounded-full border"
                        style={{ backgroundColor: hex, borderColor: 'var(--border-strong)' }}
                      />
                      <span className="text-sm tabular-nums" style={{ color: 'var(--text-2)' }}>
                        {hex}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </div>

      {editing && (
        <Reveal as="section" className="relative z-10 rounded-[28px] p-6" style={panel}>
          <h2 className="font-brand text-[17px] mb-4">Данные персонажа</h2>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-sm" style={{ color: 'var(--muted)' }}>
                    Имя персонажа
                  </label>
                  <input
                    type="text"
                    value={characterName}
                    onChange={(e) => setCharacterName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                    style={fieldStyle}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-sm" style={{ color: 'var(--muted)' }}>
                      Вид
                    </label>
                    <input
                      type="text"
                      value={species}
                      onChange={(e) => setSpecies(e.target.value)}
                      placeholder="Лисо"
                      className="w-full px-3 py-1.5 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                      style={fieldStyle}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm" style={{ color: 'var(--muted)' }}>
                      Тип сьюта
                    </label>
                    <input
                      type="text"
                      value={suitType}
                      onChange={(e) => setSuitType(e.target.value)}
                      placeholder="Фулл / Паршиал"
                      className="w-full px-3 py-1.5 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                      style={fieldStyle}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-sm" style={{ color: 'var(--muted)' }}>
                      Мастер сьюта
                    </label>
                    <input
                      type="text"
                      value={maker}
                      onChange={(e) => setMaker(e.target.value)}
                      placeholder="Мастерская"
                      className="w-full px-3 py-1.5 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                      style={fieldStyle}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm" style={{ color: 'var(--muted)' }}>
                      Ссылка на мастера
                    </label>
                    <input
                      type="text"
                      value={makerUrl}
                      onChange={(e) => setMakerUrl(e.target.value)}
                      placeholder="https://... или @ник"
                      className="w-full px-3 py-1.5 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                      style={fieldStyle}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-sm" style={{ color: 'var(--muted)' }}>
                    Голос в сьюте
                  </label>
                  <CustomSelect
                    value={talksInSuit}
                    onChange={(v) => setTalksInSuit(v as TalksInSuitRule)}
                    variant="field"
                    fullWidth
                    ariaLabel="Голос в сьюте"
                    options={[
                      { value: 'hidden', label: 'Не показывать' },
                      { value: 'yes', label: 'Говорю в сьюте' },
                      { value: 'quiet', label: 'Говорю редко' },
                      { value: 'no', label: 'Только жесты' },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm" style={{ color: 'var(--muted)' }}>
                    Описание и заметки
                  </label>
                  <textarea
                    rows={4}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Особенности персонажа, характер и детали сьюта"
                    className="w-full px-3 py-2 rounded-xl border text-base leading-relaxed focus:outline-2 focus:outline-[var(--md-primary)]"
                    style={fieldStyle}
                  />
                </div>
              </div>
        </Reveal>
      )}

      <div className="grid lg:grid-cols-12 gap-4">
        {!editing && (note || profile.bio) && (
          <Reveal as="section" className="lg:col-span-4 rounded-[28px] p-6" style={panel}>
            <h2 className="font-brand text-[17px] mb-3">О персонаже</h2>
            <p className="text-base leading-6 whitespace-pre-line" style={sub}>
              {note || profile.bio}
            </p>
          </Reveal>
        )}
        <Reveal
          as="section"
          className={`rounded-[28px] p-6 flex flex-col gap-4 ${!editing && (note || profile.bio) ? 'lg:col-span-8' : 'lg:col-span-12'}`}
          style={panel}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-brand text-[17px]">Референс-лист</h2>
            <div className="flex items-center gap-2">
              {fur.refSheetUrl && (
                <button
                  type="button"
                  onClick={() => setRefViewerOpen(true)}
                  title="Открыть во весь экран"
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-full text-sm font-medium cursor-pointer"
                  style={tonal}
                >
                  <Maximize2 className="w-[18px] h-[18px]" />
                  <span className="hidden sm:inline">На весь экран</span>
                </button>
              )}
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => refInputRef.current?.click()}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-full text-sm font-medium cursor-pointer"
                    style={tonal}
                  >
                    <Upload className="w-[18px] h-[18px]" />
                    <span>{fur.refSheetUrl ? 'Заменить' : 'Загрузить'}</span>
                  </button>
                  {fur.refSheetUrl && editing && (
                    <button
                      type="button"
                      onClick={() => void onDeleteRefSheet()}
                      title="Удалить референс"
                      className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                      style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {fur.refSheetUrl ? (
            <button
              type="button"
              onClick={() => setRefViewerOpen(true)}
              className="w-full h-64 sm:h-[420px] rounded-[20px] overflow-hidden cursor-zoom-in"
              style={{ backgroundColor: 'var(--md-surface-container-highest)' }}
            >
              <img src={fur.refSheetUrl} alt="Референс-лист" className="w-full h-full object-contain" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => isOwner && refInputRef.current?.click()}
              className={`h-64 sm:h-80 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 text-xs ${
                isOwner ? 'cursor-pointer hover:border-[var(--accent-border)]' : 'cursor-default'
              }`}
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--md-surface-container-highest)', color: 'var(--muted)' }}
            >
              <Upload className="w-5 h-5 opacity-60" />
              <span>{isOwner ? 'Нажми, чтобы загрузить референс-лист' : 'Референс пока не загружен'}</span>
            </button>
          )}
        </Reveal>
      </div>

      {/* Interaction Rules: Можно / Нельзя (Inline Editable!) */}
      {(allowedRules.length > 0 || forbiddenRules.length > 0 || editing) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Можно */}
          <div
            className="fyr-lift rounded-[28px] p-6 space-y-4"
            style={panel}
          >
            <div className="flex items-center gap-3 font-brand text-[17px]" style={{ color: 'var(--accent)' }}>
              <span
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)' }}
              >
                <Check className="w-5 h-5 stroke-[2.5]" />
              </span>
              <span>Можно при встрече</span>
            </div>

            <ul className="space-y-2">
              {allowedRules.map((rule, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 text-base" style={{ color: 'var(--text)' }}>
                  <span className="flex items-start gap-2 min-w-0">
                    <Check className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                    <span>{rule}</span>
                  </span>
                  {editing && (
                    <button
                      type="button"
                      onClick={() => setAllowedRules((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer shrink-0"
                      style={{ color: 'var(--danger)' }}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>

            {editing && (
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newAllowed}
                  onChange={(e) => setNewAllowed(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newAllowed.trim()) {
                      e.preventDefault();
                      setAllowedRules((prev) => [...prev, newAllowed.trim()]);
                      setNewAllowed('');
                    }
                  }}
                  placeholder="Добавить пункт..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                  style={fieldStyle}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newAllowed.trim()) return;
                    setAllowedRules((prev) => [...prev, newAllowed.trim()]);
                    setNewAllowed('');
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--md-surface)' }}
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>

          {/* Нельзя */}
          <div
            className="fyr-lift rounded-[28px] p-6 space-y-4"
            style={panel}
          >
            <div className="flex items-center gap-3 font-brand text-[17px]" style={{ color: 'var(--danger)' }}>
              <span
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--danger-soft)' }}
              >
                <Ban className="w-5 h-5" />
              </span>
              <span>Лучше не делать</span>
            </div>

            <ul className="space-y-2">
              {forbiddenRules.map((rule, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 text-base" style={{ color: 'var(--text)' }}>
                  <span className="flex items-start gap-2 min-w-0">
                    <Ban className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} />
                    <span>{rule}</span>
                  </span>
                  {editing && (
                    <button
                      type="button"
                      onClick={() => setForbiddenRules((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer shrink-0"
                      style={{ color: 'var(--danger)' }}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>

            {editing && (
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newForbidden}
                  onChange={(e) => setNewForbidden(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newForbidden.trim()) {
                      e.preventDefault();
                      setForbiddenRules((prev) => [...prev, newForbidden.trim()]);
                      setNewForbidden('');
                    }
                  }}
                  placeholder="Добавить ограничение..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl border text-base focus:outline-2 focus:outline-[var(--md-primary)]"
                  style={fieldStyle}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newForbidden.trim()) return;
                    setForbiddenRules((prev) => [...prev, newForbidden.trim()]);
                    setNewForbidden('');
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--danger)', color: 'var(--md-surface)' }}
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Suit Photos Gallery + Photos With Me Shortcut */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pt-5">
          <h2 className="font-brand text-[23px] md:text-[26px]">Фото сьюта</h2>
          {isOwner && (
            <button type="button" onClick={() => suitInputRef.current?.click()} className={pill} style={filled}>
              <Plus className="w-5 h-5" />
              Добавить фото
            </button>
          )}
        </div>

        {suitPhotos.length === 0 ? (
          <div
            className="rounded-[28px] py-12 px-6 text-center text-base"
            style={{ ...panel, ...sub }}
          >
            Фотографий сьюта пока нет
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {suitPhotos.map((src, i) => {
              const id = extractSuitPhotoId(src);
              return (
                <Reveal
                  key={`${src}-${i}`}
                  delay={(i % 5) * 70}
                  className="group relative flex-auto h-[220px] md:h-[280px] min-w-[140px] max-w-full rounded-2xl overflow-hidden"
                  style={{ backgroundColor: 'var(--md-surface-container-highest)' }}
                >
                  <img src={src} alt="" loading="lazy" className="h-full min-w-full max-w-none object-cover block transition-transform duration-500 group-hover:scale-105" />
                  {isOwner && editing && id && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSuitPhoto(id)}
                      title="Удалить фото"
                      className="absolute top-2 right-2 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                      style={{ background: 'var(--md-surface)', color: 'var(--danger)' }}
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  )}
                </Reveal>
              );
            })}
          </div>
        )}
      </section>

      {/* Fullscreen Refsheet Viewer */}
      {refViewerOpen && fur.refSheetUrl && (
        <div
          className="animate-fade-in fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setRefViewerOpen(false)}
        >
          <button
            type="button"
            onClick={() => setRefViewerOpen(false)}
            aria-label="Закрыть"
            className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
            style={tonal}
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={fur.refSheetUrl}
            alt="Референс-лист"
            className="max-w-full max-h-full object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
