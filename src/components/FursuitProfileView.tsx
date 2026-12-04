import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  Check,
  Images,
  Maximize2,
  PawPrint,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AboutProfile, PhotoWithMe, TalksInSuitRule } from '../../shared/types';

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
    backgroundColor: 'var(--surface-2)',
    borderColor: 'var(--border)',
    color: 'var(--text)',
  };

  return (
    <div className="w-full px-4 md:px-8 py-5 pb-20 md:pb-14 space-y-6 animate-fade-in">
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

      {/* Top Row: Label + Inline Owner Edit Button */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--accent)' }}>
          <PawPrint className="w-4 h-4" />
          <span>карточка персонажа</span>
        </div>

        {isOwner && (
          <div className="flex items-center gap-2">
            {editing && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="h-8 px-3 rounded-full text-xs border cursor-pointer"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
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
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border cursor-pointer transition-colors"
              style={
                editing
                  ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }
              }
            >
              {editing ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
              <span>{editing ? (saving ? 'Сохраняю...' : 'Готово') : 'Редактировать'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Main 12-Col Editorial Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Character Info + Interactive HEX Palette */}
        <section
          className="lg:col-span-5 rounded-[22px] border p-5 md:p-6 flex flex-col justify-between gap-5"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: editing ? 'var(--border-strong)' : 'var(--border)',
          }}
        >
          <div className="space-y-4">
            {editing ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Имя персонажа
                  </label>
                  <input
                    type="text"
                    value={characterName}
                    onChange={(e) => setCharacterName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-sm font-semibold focus:outline-none"
                    style={fieldStyle}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Вид
                    </label>
                    <input
                      type="text"
                      value={species}
                      onChange={(e) => setSpecies(e.target.value)}
                      placeholder="Лисо"
                      className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                      style={fieldStyle}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Тип сьюта
                    </label>
                    <input
                      type="text"
                      value={suitType}
                      onChange={(e) => setSuitType(e.target.value)}
                      placeholder="Фулл / Паршиал"
                      className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                      style={fieldStyle}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Мастер сьюта
                    </label>
                    <input
                      type="text"
                      value={maker}
                      onChange={(e) => setMaker(e.target.value)}
                      placeholder="Мастерская"
                      className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                      style={fieldStyle}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Ссылка на мастера
                    </label>
                    <input
                      type="text"
                      value={makerUrl}
                      onChange={(e) => setMakerUrl(e.target.value)}
                      placeholder="https://... или @ник"
                      className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                      style={fieldStyle}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Голос в сьюте
                  </label>
                  <select
                    value={talksInSuit}
                    onChange={(e) => setTalksInSuit(e.target.value as TalksInSuitRule)}
                    className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                    style={fieldStyle}
                  >
                    <option value="yes">Говорю в сьюте</option>
                    <option value="quiet">Говорю редко</option>
                    <option value="no">Только жесты</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Описание и заметки
                  </label>
                  <textarea
                    rows={4}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Особенности персонажа, характер и детали сьюта"
                    className="w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none"
                    style={fieldStyle}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-4">
                  <div
                    className="w-16 h-16 md:w-20 md:h-20 rounded-2xl border overflow-hidden flex items-center justify-center text-2xl font-bold shrink-0 select-none"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }}
                  >
                    {profile.avatarUrl ? (
                      <img src={profile.avatarUrl} alt={characterName} className="w-full h-full object-cover block" />
                    ) : (
                      characterName.trim().charAt(0).toUpperCase() || 'Ф'
                    )}
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight truncate">{characterName}</h1>
                    <div className="text-xs mt-1.5 flex items-center flex-wrap gap-x-2 gap-y-1" style={{ color: 'var(--muted)' }}>
                      {species && <span>{species}</span>}
                      {suitType && (
                        <>
                          {species && <span>·</span>}
                          <span>{suitType}</span>
                        </>
                      )}
                      {maker && (
                        <>
                          {(species || suitType) && <span>·</span>}
                          {makerHref ? (
                            <a
                              href={makerHref}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 hover:underline"
                              style={{ color: 'var(--accent)' }}
                            >
                              <span>Мастер: {maker}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </a>
                          ) : (
                            <span>Мастер: {maker}</span>
                          )}
                        </>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full text-[11px] border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}>
                      {talksInSuit === 'no' ? (
                        <VolumeX className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      )}
                      <span>{talksLabel(talksInSuit)}</span>
                    </div>
                  </div>
                </div>

                {(note || profile.bio) && (
                  <p className="text-[13.5px] leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-2)' }}>
                    {note || profile.bio}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Interactive HEX Color Palette */}
          <div className="space-y-2.5 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: 'var(--muted)' }}>
                Палитра
              </span>
              {editing && palette.length < 12 && (
                <button
                  type="button"
                  onClick={() => setPalette((p) => [...p, '#5e8eff'])}
                  className="text-xs inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3 h-3" />
                  <span>добавить цвет</span>
                </button>
              )}
            </div>

            <div className="flex items-center flex-wrap gap-2">
              {palette.map((hex, i) => (
                <div key={`${hex}-${i}`}>
                  {editing ? (
                    <div
                      className="flex items-center gap-1.5 px-2 py-1 rounded-full border"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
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
                      <span className="text-[10px] font-mono">{hex}</span>
                      <button
                        type="button"
                        onClick={() => setPalette((p) => p.filter((_, idx) => idx !== i))}
                        className="cursor-pointer ml-0.5"
                        style={{ color: 'var(--danger)' }}
                      >
                        <X className="w-3 h-3" />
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
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <span
                        className="w-5 h-5 rounded-full border"
                        style={{ backgroundColor: hex, borderColor: 'var(--border-strong)' }}
                      />
                      <span className="text-[11px] font-mono" style={{ color: 'var(--text-2)' }}>
                        {hex}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Reference Sheet */}
        <section
          className="lg:col-span-7 rounded-[22px] border p-5 flex flex-col justify-between gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: editing ? 'var(--border-strong)' : 'var(--border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">Референс-лист</span>
            <div className="flex items-center gap-1.5">
              {fur.refSheetUrl && (
                <button
                  type="button"
                  onClick={() => setRefViewerOpen(true)}
                  title="Открыть во весь экран"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border cursor-pointer hover:border-[var(--accent-border)]"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
                >
                  <Maximize2 className="w-3 h-3" />
                  <span className="hidden sm:inline">На весь экран</span>
                </button>
              )}
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => refInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border cursor-pointer hover:border-[var(--accent-border)]"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    <Upload className="w-3 h-3" />
                    <span>{fur.refSheetUrl ? 'Заменить' : 'Загрузить'}</span>
                  </button>
                  {fur.refSheetUrl && editing && (
                    <button
                      type="button"
                      onClick={() => void onDeleteRefSheet()}
                      title="Удалить референс"
                      className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                      style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
              className="w-full h-64 sm:h-80 rounded-2xl overflow-hidden cursor-zoom-in"
              style={{ backgroundColor: 'var(--surface-2)' }}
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
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
            >
              <Upload className="w-5 h-5 opacity-60" />
              <span>{isOwner ? 'Нажми, чтобы загрузить референс-лист' : 'Референс пока не загружен'}</span>
            </button>
          )}
        </section>
      </div>

      {/* Interaction Rules: Можно / Нельзя (Inline Editable!) */}
      {(allowedRules.length > 0 || forbiddenRules.length > 0 || editing) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Можно */}
          <div
            className="rounded-[20px] border p-5 space-y-3"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              <span
                className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)' }}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              </span>
              <span>Можно при встрече</span>
            </div>

            <ul className="space-y-2">
              {allowedRules.map((rule, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--text)' }}>
                  <span className="flex items-start gap-2 min-w-0">
                    <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                    <span>{rule}</span>
                  </span>
                  {editing && (
                    <button
                      type="button"
                      onClick={() => setAllowedRules((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer shrink-0"
                      style={{ color: 'var(--danger)' }}
                    >
                      <X className="w-3.5 h-3.5" />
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
                  className="flex-1 px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none"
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
                  style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Нельзя */}
          <div
            className="rounded-[20px] border p-5 space-y-3"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--danger)' }}>
              <span
                className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--danger-soft)' }}
              >
                <Ban className="w-3.5 h-3.5" />
              </span>
              <span>Лучше не делать</span>
            </div>

            <ul className="space-y-2">
              {forbiddenRules.map((rule, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--text)' }}>
                  <span className="flex items-start gap-2 min-w-0">
                    <Ban className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} />
                    <span>{rule}</span>
                  </span>
                  {editing && (
                    <button
                      type="button"
                      onClick={() => setForbiddenRules((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer shrink-0"
                      style={{ color: 'var(--danger)' }}
                    >
                      <X className="w-3.5 h-3.5" />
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
                  className="flex-1 px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none"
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
                  style={{ backgroundColor: 'var(--danger)', color: '#fff' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Suit Photos Gallery + Photos With Me Shortcut */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Фото сьюта</h2>
          <div className="flex items-center gap-2">
            {photosWithMe.length > 0 && (
              <button
                type="button"
                onClick={onOpenAboutPhotos}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border cursor-pointer hover:border-[var(--accent-border)]"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
              >
                <Images className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Фото со мной ({photosWithMe.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSubmitWithMe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border cursor-pointer hover:border-[var(--accent-border)]"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
            >
              <Upload className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Прислать фото</span>
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => suitInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить фото</span>
              </button>
            )}
          </div>
        </div>

        {suitPhotos.length === 0 ? (
          <div
            className="rounded-2xl border border-dashed py-12 px-6 text-center text-xs"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
          >
            Фотографий сьюта пока нет
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {suitPhotos.map((src, i) => {
              const id = extractSuitPhotoId(src);
              return (
                <div
                  key={`${src}-${i}`}
                  className="group relative aspect-[4/5] rounded-2xl overflow-hidden border"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                >
                  <img src={src} alt="" loading="lazy" className="w-full h-full object-cover block" />
                  {isOwner && editing && id && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSuitPhoto(id)}
                      title="Удалить фото"
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Fullscreen Refsheet Viewer */}
      {refViewerOpen && fur.refSheetUrl && (
        <div
          className="fixed inset-0 z-50 bg-black flex items-center justify-center p-4"
          onClick={() => setRefViewerOpen(false)}
        >
          <button
            type="button"
            onClick={() => setRefViewerOpen(false)}
            aria-label="Закрыть"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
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
