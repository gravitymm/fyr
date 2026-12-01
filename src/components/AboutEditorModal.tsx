import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  Camera,
  Check,
  PawPrint,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  AboutProfile,
  FursuiterInfo,
  GearItem,
  TalksInSuitRule,
} from '../../shared/types';

export type AboutEditorTab = 'profile' | 'fursuit' | 'rules' | 'gear';

interface AboutEditorModalProps {
  open: boolean;
  initialTab: AboutEditorTab;
  profile: AboutProfile;
  onClose: () => void;
  onSaveProfile: (next: AboutProfile) => Promise<void>;
  onUploadAvatar: (file: File) => Promise<void>;
  onDeleteAvatar: () => Promise<void>;
  onUploadRefSheet: (file: File) => Promise<void>;
  onDeleteRefSheet: () => Promise<void>;
}

const SUIT_TYPE_PRESETS = ['Фуллсьют', 'Паршал', 'Мини-паршал', 'Халфсьют'];
const GEAR_CATEGORY_PRESETS = ['Камера', 'Объектив', 'Вспышка', 'Свет', 'Другое'];

const EDITOR_TABS: Array<{ id: AboutEditorTab; label: string; icon: typeof User }> = [
  { id: 'profile', label: 'Профиль', icon: User },
  { id: 'fursuit', label: 'Персонаж', icon: PawPrint },
  { id: 'rules', label: 'Можно / Нельзя', icon: Check },
  { id: 'gear', label: 'Техника', icon: Camera },
];

export function AboutEditorModal({
  open,
  initialTab,
  profile,
  onClose,
  onSaveProfile,
  onUploadAvatar,
  onDeleteAvatar,
  onUploadRefSheet,
  onDeleteRefSheet,
}: AboutEditorModalProps) {
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<AboutEditorTab>(initialTab);
  const [draft, setDraft] = useState<AboutProfile>(profile);
  const [newAllowed, setNewAllowed] = useState('');
  const [newForbidden, setNewForbidden] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [refBusy, setRefBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    const cleanProfile = JSON.parse(JSON.stringify(profile)) as AboutProfile;
    cleanProfile.gear = cleanProfile.gear.filter((g) => g.name.trim() !== '' || g.detail.trim() !== '');
    setDraft(cleanProfile);
    setNewAllowed('');
    setNewForbidden('');
  }, [open, initialTab, profile]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    try {
      await onUploadAvatar(file);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarBusy(true);
    try {
      await onDeleteAvatar();
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRefSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRefBusy(true);
    try {
      await onUploadRefSheet(file);
    } finally {
      setRefBusy(false);
    }
  }

  async function handleRemoveRef() {
    setRefBusy(true);
    try {
      await onDeleteRefSheet();
    } finally {
      setRefBusy(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const pendingAllowed = newAllowed.trim();
      const pendingForbidden = newForbidden.trim();
      const allowedRules = [
        ...draft.fursuiter.allowedRules,
        ...(pendingAllowed ? [pendingAllowed] : []),
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      const forbiddenRules = [
        ...draft.fursuiter.forbiddenRules,
        ...(pendingForbidden ? [pendingForbidden] : []),
      ]
        .map((s) => s.trim())
        .filter(Boolean);

      const cleaned: AboutProfile = {
        ...draft,
        gear: draft.gear
          .map((g) => ({
            ...g,
            category: g.category.trim(),
            name: g.name.trim(),
            detail: g.detail.trim(),
          }))
          .filter((g) => g.name !== '' || g.detail !== ''),
        fursuiter: {
          ...draft.fursuiter,
          allowedRules,
          forbiddenRules,
        },
      };
      await onSaveProfile(cleaned);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function updateFursuiter(patch: Partial<FursuiterInfo>) {
    setDraft((prev) => ({
      ...prev,
      fursuiter: { ...prev.fursuiter, ...patch },
    }));
  }

  function addRule(side: 'allowed' | 'forbidden', text: string) {
    const clean = text.trim();
    if (!clean) return;
    setDraft((prev) => {
      const key = side === 'allowed' ? 'allowedRules' : 'forbiddenRules';
      if (prev.fursuiter[key].some((item) => item.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        fursuiter: {
          ...prev.fursuiter,
          [key]: [...prev.fursuiter[key], clean],
        },
      };
    });
    if (side === 'allowed') setNewAllowed('');
    else setNewForbidden('');
  }

  function updateRule(side: 'allowed' | 'forbidden', idx: number, value: string) {
    const key = side === 'allowed' ? 'allowedRules' : 'forbiddenRules';
    setDraft((prev) => ({
      ...prev,
      fursuiter: {
        ...prev.fursuiter,
        [key]: prev.fursuiter[key].map((item, i) => (i === idx ? value : item)),
      },
    }));
  }

  function removeRule(side: 'allowed' | 'forbidden', idx: number) {
    const key = side === 'allowed' ? 'allowedRules' : 'forbiddenRules';
    setDraft((prev) => ({
      ...prev,
      fursuiter: {
        ...prev.fursuiter,
        [key]: prev.fursuiter[key].filter((_, i) => i !== idx),
      },
    }));
  }

  function moveRule(from: 'allowed' | 'forbidden', idx: number) {
    const srcKey = from === 'allowed' ? 'allowedRules' : 'forbiddenRules';
    const dstKey = from === 'allowed' ? 'forbiddenRules' : 'allowedRules';
    setDraft((prev) => {
      const value = prev.fursuiter[srcKey][idx];
      if (!value) return prev;
      return {
        ...prev,
        fursuiter: {
          ...prev.fursuiter,
          [srcKey]: prev.fursuiter[srcKey].filter((_, i) => i !== idx),
          [dstKey]: [...prev.fursuiter[dstKey], value],
        },
      };
    });
  }

  function updateGear(idx: number, patch: Partial<GearItem>) {
    setDraft((prev) => ({
      ...prev,
      gear: prev.gear.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  }

  function addGear(category = 'Объектив') {
    setDraft((prev) => ({
      ...prev,
      gear: [...prev.gear, { id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, category, name: '', detail: '' }],
    }));
  }

  function removeGear(idx: number) {
    setDraft((prev) => ({ ...prev, gear: prev.gear.filter((_, i) => i !== idx) }));
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Редактирование Обо мне"
      onClick={onClose}
    >
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={(e) => void handleAvatarSelect(e)}
      />
      <input
        ref={refInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={(e) => void handleRefSelect(e)}
      />

      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        {/* Sticky Header + Tabs */}
        <div className="px-5 pt-4 pb-3 border-b space-y-3 shrink-0" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Редактирование «Обо мне»
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="flex items-center gap-1 p-1 rounded-xl border overflow-x-auto"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            role="tablist"
          >
            {EDITOR_TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-fg)',
                          fontWeight: 600,
                        }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'profile' && (
            <>
              {/* Avatar */}
              <div
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-xl border overflow-hidden flex items-center justify-center font-semibold shrink-0"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                  >
                    {profile.avatarUrl ? (
                      <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      profile.displayName.trim().charAt(0).toUpperCase() || 'Ф'
                    )}
                  </div>
                  <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                    Аватарка
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                  >
                    {avatarBusy ? 'Загрузка...' : 'Загрузить'}
                  </button>
                  {profile.avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => void handleRemoveAvatar()}
                      className="p-1.5 rounded-lg text-xs cursor-pointer"
                      style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                      aria-label="Удалить аватарку"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Название сайта</span>
                  <input
                    type="text"
                    value={draft.siteName}
                    onChange={(e) => setDraft({ ...draft, siteName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border text-sm focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ник</span>
                  <input
                    type="text"
                    value={draft.displayName}
                    onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border text-sm focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Telegram</span>
                  <input
                    type="text"
                    value={draft.telegramHandle}
                    onChange={(e) => setDraft({ ...draft, telegramHandle: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border text-sm font-mono focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Discord</span>
                  <input
                    type="text"
                    value={draft.discordTag}
                    onChange={(e) => setDraft({ ...draft, discordTag: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border text-sm font-mono focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Подзаголовок</span>
                <input
                  type="text"
                  value={draft.tagline}
                  onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-sm focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Коротко обо мне</span>
                <textarea
                  rows={3}
                  value={draft.bio}
                  onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-sm resize-none focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </>
          )}

          {tab === 'fursuit' && (
            <>
              {/* Refsheet uploader */}
              <div
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-16 h-12 rounded-xl border overflow-hidden flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--accent)' }}
                  >
                    {profile.fursuiter.refSheetUrl ? (
                      <img src={profile.fursuiter.refSheetUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <PawPrint className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                      Референс-лист
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      {profile.fursuiter.refSheetUrl ? 'Загружен' : 'Не добавлен'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={refBusy}
                    onClick={() => refInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                  >
                    {refBusy ? 'Загрузка...' : 'Загрузить'}
                  </button>
                  {profile.fursuiter.refSheetUrl && (
                    <button
                      type="button"
                      disabled={refBusy}
                      onClick={() => void handleRemoveRef()}
                      className="p-1.5 rounded-lg text-xs cursor-pointer"
                      style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                      aria-label="Удалить референс"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Имя персонажа</span>
                  <input
                    type="text"
                    value={draft.fursuiter.characterName}
                    onChange={(e) => updateFursuiter({ characterName: e.target.value })}
                    placeholder="Фыр Фыр"
                    className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Вид</span>
                  <input
                    type="text"
                    value={draft.fursuiter.species}
                    onChange={(e) => updateFursuiter({ species: e.target.value })}
                    placeholder="Лис / Волк / Гибрид"
                    className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
              </div>

              {/* Suit type + quick chips */}
              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Тип сьюта</span>
                  <input
                    type="text"
                    value={draft.fursuiter.suitType}
                    onChange={(e) => updateFursuiter({ suitType: e.target.value })}
                    placeholder="Фуллсьют / Паршал"
                    className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SUIT_TYPE_PRESETS.map((preset) => {
                    const active = draft.fursuiter.suitType === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateFursuiter({ suitType: preset })}
                        className="px-2.5 py-1 rounded-full border text-[11px] cursor-pointer transition-colors"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                borderColor: 'var(--accent-border)',
                                color: 'var(--accent)',
                              }
                            : {
                                backgroundColor: 'var(--surface-2)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Talks in suit */}
              <div className="space-y-1.5">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Голос в сьюте</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'yes', label: 'Говорю' },
                      { id: 'quiet', label: 'Редко' },
                      { id: 'no', label: 'Только жесты' },
                    ] as Array<{ id: TalksInSuitRule; label: string }>
                  ).map((opt) => {
                    const active = draft.fursuiter.talksInSuit === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateFursuiter({ talksInSuit: opt.id })}
                        className="py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                borderColor: 'var(--accent-border)',
                                color: 'var(--accent)',
                              }
                            : {
                                backgroundColor: 'var(--surface-2)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Maker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Мастер (мейкер)</span>
                  <input
                    type="text"
                    value={draft.fursuiter.maker}
                    onChange={(e) => updateFursuiter({ maker: e.target.value })}
                    placeholder="Ник или студия"
                    className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ссылка на мастера</span>
                  <input
                    type="text"
                    value={draft.fursuiter.makerUrl}
                    onChange={(e) => updateFursuiter({ makerUrl: e.target.value })}
                    placeholder="@maker или https://..."
                    className="w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
              </div>

              {/* Extended Note */}
              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Подробно о персонаже и сьюте
                </span>
                <textarea
                  rows={5}
                  value={draft.fursuiter.note}
                  onChange={(e) => updateFursuiter({ note: e.target.value })}
                  placeholder="Характер, история персонажа, особенности обзора, любимые позы..."
                  className="w-full px-3 py-2 rounded-xl border text-xs resize-y leading-relaxed focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </>
          )}

          {tab === 'rules' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              {/* Column 1: Можно */}
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--accent-border)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  <Check className="w-4 h-4" />
                  <span>Можно</span>
                </div>

                {/* Add input */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newAllowed}
                    onChange={(e) => setNewAllowed(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addRule('allowed', newAllowed);
                      }
                    }}
                    placeholder="Добавить пункт..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                  <button
                    type="button"
                    onClick={() => addRule('allowed', newAllowed)}
                    disabled={!newAllowed.trim()}
                    aria-label="Добавить в Можно"
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Current items */}
                <div className="space-y-1.5">
                  {draft.fursuiter.allowedRules.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg border"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                    >
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => updateRule('allowed', idx, e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
                        style={{ color: 'var(--text)' }}
                      />
                      <button
                        type="button"
                        onClick={() => moveRule('allowed', idx)}
                        title="Перенести в «Нельзя»"
                        aria-label="Перенести в Нельзя"
                        className="p-1 rounded opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRule('allowed', idx)}
                        aria-label="Удалить"
                        className="p-1 rounded opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: 'var(--private-text)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column 2: Нельзя */}
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--private-border)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--private-text)' }}>
                  <Ban className="w-4 h-4" />
                  <span>Нельзя</span>
                </div>

                {/* Add input */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newForbidden}
                    onChange={(e) => setNewForbidden(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addRule('forbidden', newForbidden);
                      }
                    }}
                    placeholder="Добавить запрет..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                  <button
                    type="button"
                    onClick={() => addRule('forbidden', newForbidden)}
                    disabled={!newForbidden.trim()}
                    aria-label="Добавить в Нельзя"
                    className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--private-bg)',
                      borderColor: 'var(--private-border)',
                      color: 'var(--private-text)',
                    }}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Current items */}
                <div className="space-y-1.5">
                  {draft.fursuiter.forbiddenRules.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg border"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                    >
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => updateRule('forbidden', idx, e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
                        style={{ color: 'var(--text)' }}
                      />
                      <button
                        type="button"
                        onClick={() => moveRule('forbidden', idx)}
                        title="Перенести в «Можно»"
                        aria-label="Перенести в Можно"
                        className="p-1 rounded opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRule('forbidden', idx)}
                        aria-label="Удалить"
                        className="p-1 rounded opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: 'var(--private-text)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'gear' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {GEAR_CATEGORY_PRESETS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => addGear(cat)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs cursor-pointer transition-colors"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Plus className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                      <span>{cat}</span>
                    </button>
                  ))}
                </div>
              </div>

              {draft.gear.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed py-8 px-4 text-center text-xs"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
                >
                  Нажми на категорию выше, чтобы добавить технику
                </div>
              ) : (
                <div className="space-y-2.5">
                  {draft.gear.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl border p-3 space-y-2"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.category}
                          onChange={(e) => updateGear(idx, { category: e.target.value })}
                          placeholder="Категория"
                          className="w-28 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateGear(idx, { name: e.target.value })}
                          placeholder="Модель (например: Canon EOS R)"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                        <button
                          type="button"
                          onClick={() => removeGear(idx)}
                          aria-label="Удалить"
                          className="p-1.5 rounded-lg opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                          style={{ color: 'var(--private-text)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.detail}
                        onChange={(e) => updateGear(idx, { detail: e.target.value })}
                        placeholder="Короткое описание (необязательно)"
                        className="w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {saving ? 'Сохраняю...' : 'Сохранить'}
          </button>
        </div>
      </form>
    </div>
  );
}
