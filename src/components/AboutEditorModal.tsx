import { useEffect, useRef, useState } from 'react';
import type { AboutProfile, FursuiterInfo, GearItem, TalksInSuitRule } from '../../shared/types';
import { SegmentedSwitch, filled, pill, tonal } from './albums/shared';
import { useConfirm } from './ConfirmDialog';
import { Icon } from './m3/Icon';
import { Shape } from './m3/shapes';
import { extraContacts, forgetTileAvatar, syncTiles, urlFollows, type ExtraContact } from './owner/ManageProfileLinks';
import {
  ManageError,
  ManageField,
  ManageIcon,
  ManageScreen,
  heroStyle,
  panelStyle,
  step,
  subStyle,
} from './owner/ManageScreen';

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
const TALKS: Array<{ id: TalksInSuitRule; label: string }> = [
  { id: 'yes', label: 'Говорю' },
  { id: 'quiet', label: 'Редко' },
  { id: 'no', label: 'Только жесты' },
  { id: 'hidden', label: 'Не показывать' },
];
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/avif';

const card = 'manage-step rounded-[28px] p-4 md:p-6';
const heading = 'font-brand text-[17px]';
const roundBtn =
  'manage-round w-11 h-11 rounded-[22px] shrink-0 inline-flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)] disabled:opacity-40';
const small = `${pill} !h-11 !px-4 !text-sm`;
const faceTone = { background: 'color-mix(in srgb, var(--md-primary) 22%, transparent)' };

function cleanCopy(profile: AboutProfile): AboutProfile {
  const copy = JSON.parse(JSON.stringify(profile)) as AboutProfile;
  copy.gear = copy.gear.filter((g) => g.name.trim() !== '' || g.detail.trim() !== '');
  return copy;
}

export function AboutEditorModal(props: AboutEditorModalProps) {
  return props.open ? <Editor {...props} /> : null;
}

function Editor({
  initialTab,
  profile,
  onClose,
  onSaveProfile,
  onUploadAvatar,
  onDeleteAvatar,
  onUploadRefSheet,
  onDeleteRefSheet,
}: AboutEditorModalProps) {
  const confirm = useConfirm();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const gearRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<Exclude<AboutEditorTab, 'gear'>>(initialTab === 'gear' ? 'profile' : initialTab);
  // Черновик живёт, пока открыт редактор: загрузка аватарки обновляет профиль, но не стирает правки
  const [start] = useState(() => cleanCopy(profile));
  const [draft, setDraft] = useState<AboutProfile>(start);
  const [contacts, setContacts] = useState<ExtraContact[]>(() => extraContacts(start));
  const [startContacts] = useState(contacts);
  const [newAllowed, setNewAllowed] = useState('');
  const [newForbidden, setNewForbidden] = useState('');
  const [openGear, setOpenGear] = useState<ReadonlySet<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [refBusy, setRefBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialTab === 'gear') gearRef.current?.scrollIntoView({ block: 'start' });
  }, [initialTab]);

  const dirty =
    JSON.stringify({ ...draft, bentoTiles: null }) !== JSON.stringify({ ...start, bentoTiles: null }) ||
    JSON.stringify(contacts) !== JSON.stringify(startContacts) ||
    Boolean(newAllowed.trim() || newForbidden.trim());

  async function close() {
    if (saving) return;
    if (dirty) {
      const ok = await confirm({
        title: 'Выйти без сохранения?',
        description: 'Правки в профиле не сохранятся.',
        confirmLabel: 'Выйти',
        cancelLabel: 'Остаться',
      });
      if (!ok) return;
    }
    onClose();
  }

  async function runImage(setBusy: (busy: boolean) => void, action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось обновить картинку');
    } finally {
      setBusy(false);
    }
  }

  function pickedFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    return file;
  }

  async function changeAvatar(action: () => Promise<void>) {
    await runImage(setAvatarBusy, async () => {
      await action();
      const fresh = forgetTileAvatar(profile);
      if (!fresh) return;
      await onSaveProfile(fresh);
      setDraft((prev) => ({ ...prev, bentoTiles: fresh.bentoTiles }));
    });
  }

  async function handleRemoveAvatar() {
    const ok = await confirm({ title: 'Удалить аватарку?', description: 'Вместо неё будет первая буква ника.', confirmLabel: 'Удалить' });
    if (ok) await changeAvatar(onDeleteAvatar);
  }

  async function handleRemoveRef() {
    const ok = await confirm({ title: 'Удалить референс?', description: 'Картинку придётся загрузить заново.', confirmLabel: 'Удалить' });
    if (ok) await runImage(setRefBusy, onDeleteRefSheet);
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const rules = (list: string[], pending: string) => [...list, pending].map((s) => s.trim()).filter(Boolean);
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
          allowedRules: rules(draft.fursuiter.allowedRules, newAllowed),
          forbiddenRules: rules(draft.fursuiter.forbiddenRules, newForbidden),
        },
      };
      cleaned.bentoTiles = syncTiles(
        { ...start, bentoTiles: draft.bentoTiles },
        cleaned,
        new Map(contacts.map((c) => [c.key, c.value]))
      );
      await onSaveProfile(cleaned);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось сохранить профиль');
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

  const name = draft.displayName.trim() || profile.displayName;
  const avatar = profile.avatarUrl;
  const fur = draft.fursuiter;
  const refSheet = profile.fursuiter.refSheetUrl;
  const gearNames = draft.gear.filter((g) => g.name.trim());
  const camera = gearNames.find((g) => /камер|camera/i.test(g.category)) ?? gearNames[0];
  const otherGear = gearNames.filter((g) => g !== camera).map((g) => g.name.trim());
  const chips = [draft.telegramHandle, draft.discordTag, ...contacts.map((c) => c.value || c.label)].map((s) => s.trim()).filter(Boolean);

  const face = (className: string) => (
    <Shape shape="cookie9" hover="sunny" className={className} style={faceTone}>
      {avatar ? (
        <img src={avatar} alt="" />
      ) : (
        <span className="w-full h-full flex items-center justify-center font-brand text-[46px]">{name.charAt(0).toUpperCase() || 'Ф'}</span>
      )}
    </Shape>
  );

  const chipRow = (items: string[]) =>
    items.length > 0 && (
      <div className="relative flex flex-wrap gap-2 mt-4">
        {items.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="h-9 px-3.5 rounded-full inline-flex items-center text-sm font-medium max-w-full"
            style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)' }}
          >
            <span className="truncate">{item}</span>
          </span>
        ))}
      </div>
    );

  const nameClass = 'relative font-brand text-[29px] md:text-[36px] break-words';
  const textClass = 'relative text-base font-medium md:text-[22px] md:leading-7 md:font-normal mt-1 break-words';
  const suitLine = [fur.species, fur.suitType].map((s) => s.trim()).filter(Boolean).join(', ');

  const preview = (
    <section
      aria-label="Так увидят гости"
      className="manage-step group relative overflow-hidden rounded-[28px] p-5 md:p-7 xl:min-h-[440px] flex flex-col justify-end"
      style={{ ...heroStyle, ...step(1) }}
    >
      {tab === 'profile' ? (
        <>
          <div className="absolute right-3 top-1 md:right-2 md:top-0">{face('w-[114px] h-[114px] md:w-[190px] md:h-[190px] xl:w-[256px] xl:h-[256px]')}</div>
          <div className={`${nameClass} mt-[72px] md:mt-[170px] xl:mt-[236px]`}>{name}</div>
          {draft.bio.trim() && <p className={`${textClass} whitespace-pre-line line-clamp-6`}>{draft.bio.trim()}</p>}
          {chipRow(chips)}
        </>
      ) : (
        <>
          <Shape
            shape="cookie4"
            hover="cookie7"
            className="!absolute right-3 top-3 w-[104px] h-[104px] md:w-[180px] md:h-[180px] xl:w-[230px] xl:h-[230px]"
            style={faceTone}
          >
            {refSheet ? (
              <img src={refSheet} alt="" />
            ) : (
              <span className="w-full h-full flex items-center justify-center">
                <ManageIcon name="pets" size={56} />
              </span>
            )}
          </Shape>
          <div className={`${nameClass} mt-[92px] md:mt-[170px] xl:mt-[220px]`}>{fur.characterName.trim() || name}</div>
          {suitLine && <p className={textClass}>{suitLine}</p>}
          {chipRow(
            [
              fur.talksInSuit === 'hidden' ? '' : (TALKS.find((t) => t.id === fur.talksInSuit)?.label ?? ''),
              `Можно: ${fur.allowedRules.length}`,
              `Нельзя: ${fur.forbiddenRules.length}`,
            ].filter(Boolean)
          )}
        </>
      )}
    </section>
  );

  const optionStyle = (active: boolean) =>
    active
      ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)', borderColor: 'transparent' }
      : { borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' };

  const contactsCard = (
    <section className={card} style={{ ...panelStyle, ...step(3) }}>
      <h2 className={heading}>Контакты</h2>
      <div className="grid grid-cols-2 gap-x-3 md:gap-x-4 gap-y-4 mt-4">
        <ManageField
          label="Telegram"
          value={draft.telegramHandle}
          onChange={(v) => setDraft((prev) => ({ ...prev, telegramHandle: v }))}
          hint={draft.telegramHandle.trim() ? undefined : 'Пустым не сохранится, останется прежний'}
        />
        <ManageField label="Discord" value={draft.discordTag} onChange={(v) => setDraft((prev) => ({ ...prev, discordTag: v }))} />
        {contacts.map((contact, i) => {
          const was = startContacts[i];
          const stays = contact.value !== was.value && was.url && was.url !== '#' && !urlFollows(was.url, was.value);
          return (
            <ManageField
              key={contact.key}
              label={contact.label}
              value={contact.value}
              onChange={(v) => setContacts((prev) => prev.map((c) => (c.key === contact.key ? { ...c, value: v } : c)))}
              hint={stays ? `Поменяется только подпись, адрес прежний: ${was.url}` : undefined}
            />
          );
        })}
      </div>
    </section>
  );

  const ruleList = (side: 'allowed' | 'forbidden') => {
    const allowed = side === 'allowed';
    const items = allowed ? fur.allowedRules : fur.forbiddenRules;
    const value = allowed ? newAllowed : newForbidden;
    const tone = allowed ? tonal : { background: 'var(--danger-soft)', color: 'var(--danger)' };
    return (
      <section className={card} style={{ ...panelStyle, ...step(allowed ? 0 : 1) }}>
        <div className="group flex items-center gap-3">
          <Shape shape={allowed ? 'cookie9' : 'verySunny'} hover={allowed ? 'sunny' : 'cookie12'} className="w-12 h-12 shrink-0" style={tone}>
            <span className="w-full h-full flex items-center justify-center">
              {allowed ? <Icon name="check" /> : <ManageIcon name="block" />}
            </span>
          </Shape>
          <h2 className={heading}>{allowed ? 'Можно' : 'Нельзя'}</h2>
        </div>
        <div className="space-y-3 mt-4">
          <ManageField
            label={allowed ? 'Новый пункт' : 'Новый запрет'}
            value={value}
            onChange={allowed ? setNewAllowed : setNewForbidden}
            onEnter={() => addRule(side, value)}
            placeholder={allowed ? 'Например: обнимашки' : 'Например: тянуть за хвост'}
          >
            <button
              type="button"
              onClick={() => addRule(side, value)}
              disabled={!value.trim()}
              aria-label={allowed ? 'Добавить в Можно' : 'Добавить в Нельзя'}
              className="manage-round w-11 h-11 rounded-[22px] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
              style={allowed ? filled : tone}
            >
              <Icon name="add" />
            </button>
          </ManageField>
          {items.map((item, idx) => (
            <ManageField key={idx} label={`Пункт ${idx + 1}`} value={item} onChange={(v) => updateRule(side, idx, v)}>
              <button
                type="button"
                onClick={() => moveRule(side, idx)}
                title={allowed ? 'Перенести в «Нельзя»' : 'Перенести в «Можно»'}
                aria-label={allowed ? 'Перенести в Нельзя' : 'Перенести в Можно'}
                className={roundBtn}
              >
                <ManageIcon name="swap" size={22} />
              </button>
              <button type="button" onClick={() => removeRule(side, idx)} aria-label="Удалить пункт" className={roundBtn}>
                <Icon name="trash" size={22} />
              </button>
            </ManageField>
          ))}
        </div>
      </section>
    );
  };

  return (
    <ManageScreen title="Редактор профиля" keepBottomNav onClose={() => void close()} onLeave={onClose} onSubmit={() => void handleSave()}>
      <input
        ref={avatarInputRef}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={(e) => {
          const file = pickedFile(e);
          if (file) void changeAvatar(() => onUploadAvatar(file));
        }}
      />
      <input
        ref={refInputRef}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={(e) => {
          const file = pickedFile(e);
          if (file) void runImage(setRefBusy, () => onUploadRefSheet(file));
        }}
      />

      <div className="shrink-0 px-4 md:px-6 pb-4 md:pb-5">
        <SegmentedSwitch
          value={tab}
          label="Разделы редактора"
          onChange={setTab}
          items={[
            { id: 'profile', label: 'Профиль' },
            { id: 'fursuit', label: 'Персонаж' },
            { id: 'rules', label: 'Можно и нельзя', short: 'Правила' },
          ]}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 md:px-6 md:pb-6">
        <div key={tab} className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)] lg:gap-6 lg:items-start">
          <div className="lg:hidden">{preview}</div>

          <div className="flex flex-col gap-4 min-w-0">
            {tab === 'profile' && (
              <>
                <section className={card} style={{ ...panelStyle, ...step(0) }}>
                  <h2 className={heading}>Аватар</h2>
                  <div className="group flex flex-wrap items-center gap-4 md:gap-6 mt-4">
                    {face('max-lg:hidden w-[160px] h-[160px] shrink-0')}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => avatarInputRef.current?.click()}
                        className={`${small} disabled:opacity-50`}
                        style={tonal}
                      >
                        <Icon name="upload" size={20} />
                        {avatarBusy ? 'Загружаю...' : 'Загрузить фото'}
                      </button>
                      {avatar && (
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={() => void handleRemoveAvatar()}
                          className={`${small} hover:bg-[var(--accent-soft)] disabled:opacity-50`}
                          style={{ color: 'var(--md-primary)' }}
                        >
                          Удалить
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                <section className={card} style={{ ...panelStyle, ...step(1) }}>
                  <h2 className={heading}>О тебе</h2>
                  <div className="grid md:grid-cols-2 gap-4 mt-4">
                    <ManageField
                      label="Ник"
                      value={draft.displayName}
                      onChange={(v) => setDraft((prev) => ({ ...prev, displayName: v }))}
                      hint={draft.displayName.trim() ? undefined : 'Пустым не сохранится, останется прежний'}
                    />
                    <ManageField
                      label="Название сайта"
                      value={draft.siteName}
                      onChange={(v) => setDraft((prev) => ({ ...prev, siteName: v }))}
                      hint={draft.siteName.trim() ? undefined : 'Пустым не сохранится, останется прежнее'}
                    />
                    <div className="md:col-span-2">
                      <ManageField label="Подзаголовок" value={draft.tagline} onChange={(v) => setDraft((prev) => ({ ...prev, tagline: v }))} multiline />
                    </div>
                    <div className="md:col-span-2">
                      <ManageField
                        label="Коротко обо мне"
                        value={draft.bio}
                        onChange={(v) => setDraft((prev) => ({ ...prev, bio: v }))}
                        multiline
                        hint="Сразу видно в карточке"
                      />
                    </div>
                  </div>
                </section>

                <div className="lg:hidden">{contactsCard}</div>

                <section ref={gearRef} className={card} style={{ ...panelStyle, ...step(2) }}>
                  <h2 className={heading}>Техника</h2>
                  {draft.gear.length > 0 && (
                    <div className="grid md:grid-cols-2 gap-4 mt-4 items-start">
                      {draft.gear.map((item, idx) => {
                        const expanded = openGear.has(item.id);
                        return (
                          <div key={item.id} className="fyr-rise space-y-3 min-w-0">
                            <ManageField
                              label={item.category.trim() || 'Без категории'}
                              value={item.name}
                              onChange={(v) => updateGear(idx, { name: v })}
                              placeholder="Модель"
                              hint={expanded ? undefined : item.detail.trim()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenGear((prev) => {
                                    const next = new Set(prev);
                                    if (!next.delete(item.id)) next.add(item.id);
                                    return next;
                                  })
                                }
                                aria-expanded={expanded}
                                aria-label="Категория и описание"
                                title="Категория и описание"
                                className={roundBtn}
                              >
                                <span className="fx-chevron inline-flex">
                                  <Icon name="down" />
                                </span>
                              </button>
                              <button type="button" onClick={() => removeGear(idx)} aria-label="Удалить технику" title="Удалить" className={roundBtn}>
                                <Icon name="trash" size={22} />
                              </button>
                            </ManageField>
                            {expanded && (
                              <div className="fyr-rise space-y-3 pl-4">
                                <ManageField label="Категория" value={item.category} onChange={(v) => updateGear(idx, { category: v })} />
                                <ManageField
                                  label="Описание"
                                  value={item.detail}
                                  onChange={(v) => updateGear(idx, { detail: v })}
                                  placeholder="Необязательно"
                                  multiline
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 mt-4">
                    {GEAR_CATEGORY_PRESETS.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => addGear(cat)}
                        aria-label={`Добавить: ${cat}`}
                        className="h-11 md:h-9 pl-2.5 pr-4 rounded-lg hover:rounded-2xl border inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }}
                      >
                        <Icon name="add" size={18} />
                        {cat}
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {tab === 'fursuit' && (
              <>
                <section className={card} style={{ ...panelStyle, ...step(0) }}>
                  <h2 className={heading}>Референс-лист</h2>
                  <div className="flex flex-wrap items-center gap-4 md:gap-6 mt-4">
                    {refSheet && <img src={refSheet} alt="Референс-лист" className="fyr-rise w-full md:w-[240px] max-h-[200px] rounded-2xl object-cover" />}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={refBusy}
                        onClick={() => refInputRef.current?.click()}
                        className={`${small} disabled:opacity-50`}
                        style={tonal}
                      >
                        <Icon name="upload" size={20} />
                        {refBusy ? 'Загружаю...' : 'Загрузить референс'}
                      </button>
                      {refSheet ? (
                        <button
                          type="button"
                          disabled={refBusy}
                          onClick={() => void handleRemoveRef()}
                          className={`${small} hover:bg-[var(--accent-soft)] disabled:opacity-50`}
                          style={{ color: 'var(--md-primary)' }}
                        >
                          Удалить
                        </button>
                      ) : (
                        <span className="text-sm px-2" style={subStyle}>
                          Пока не добавлен
                        </span>
                      )}
                    </div>
                  </div>
                </section>

                <section className={card} style={{ ...panelStyle, ...step(1) }}>
                  <h2 className={heading}>О персонаже</h2>
                  <div className="grid md:grid-cols-2 gap-4 mt-4">
                    <ManageField label="Имя персонажа" value={fur.characterName} onChange={(v) => updateFursuiter({ characterName: v })} placeholder="Фыр Фыр" />
                    <ManageField label="Вид" value={fur.species} onChange={(v) => updateFursuiter({ species: v })} placeholder="Лис, волк, гибрид" />
                    <ManageField label="Мастер" value={fur.maker} onChange={(v) => updateFursuiter({ maker: v })} placeholder="Ник или студия" />
                    <ManageField label="Ссылка на мастера" value={fur.makerUrl} onChange={(v) => updateFursuiter({ makerUrl: v })} placeholder="@maker или https://..." />
                    <div className="md:col-span-2">
                      <ManageField
                        label="Подробно о персонаже и сьюте"
                        value={fur.note}
                        onChange={(v) => updateFursuiter({ note: v })}
                        placeholder="Характер, история, обзор в сьюте, любимые позы"
                        multiline
                        maxRows={14}
                      />
                    </div>
                  </div>
                </section>

                <section className={card} style={{ ...panelStyle, ...step(2) }}>
                  <h2 className={heading}>Сьют</h2>
                  <div className="mt-4">
                    <ManageField label="Тип сьюта" value={fur.suitType} onChange={(v) => updateFursuiter({ suitType: v })} placeholder="Фуллсьют или паршал" />
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {SUIT_TYPE_PRESETS.map((preset) => {
                      const active = fur.suitType === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={active}
                          data-on={active}
                          onClick={() => updateFursuiter({ suitType: preset })}
                          className="fx-chip h-11 md:h-9 px-4 border inline-flex items-center text-sm font-medium cursor-pointer"
                          style={optionStyle(active)}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                  <h3 className="text-base font-medium mt-6 mb-3">Голос в сьюте</h3>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Голос в сьюте">
                    {TALKS.map((opt) => {
                      const active = fur.talksInSuit === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          data-on={active}
                          onClick={() => updateFursuiter({ talksInSuit: opt.id })}
                          className="fx-chip h-11 md:h-9 px-4 border inline-flex items-center text-sm font-medium cursor-pointer"
                          style={optionStyle(active)}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {tab === 'rules' && (
              <div className="grid md:grid-cols-2 gap-4 items-start">
                {ruleList('allowed')}
                {ruleList('forbidden')}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4 min-w-0">
            <div className="hidden lg:block">
              <p className="text-base font-medium mb-3" style={subStyle}>
                Так увидят гости
              </p>
              {preview}
            </div>
            {tab === 'profile' && camera && (
              <section className="manage-step hidden lg:block rounded-[28px] p-6" style={{ background: 'var(--md-surface-container-high)', ...step(2) }}>
                <p className="text-base font-medium" style={subStyle}>
                  Снимаю на
                </p>
                <p className="font-brand text-[17px] mt-1 break-words">{camera.name.trim()}</p>
                {otherGear.length > 0 && (
                  <p className="text-base font-medium mt-1 break-words" style={subStyle}>
                    {otherGear.join(', ')}
                  </p>
                )}
              </section>
            )}
            {tab === 'profile' && <div className="hidden lg:block">{contactsCard}</div>}
          </div>
        </div>

        <div className="sticky bottom-0 md:-bottom-6 z-10 mt-1 -mx-4 px-4 md:mx-0 md:px-0 py-3" style={{ background: 'var(--bg)' }}>
          <ManageError text={error} />
          <div className="flex items-center justify-between gap-2 lg:w-[calc((100%-24px)/3)] lg:min-w-[320px] lg:ml-auto">
            <button type="button" onClick={() => void close()} className={`${pill} hover:bg-[var(--accent-soft)]`} style={{ color: 'var(--md-primary)' }}>
              Отмена
            </button>
            <button type="submit" disabled={saving} className={`${pill} disabled:opacity-50`} style={filled}>
              <Icon name="check" />
              {saving ? 'Сохраняю...' : 'Сохранить'}
            </button>
          </div>
        </div>
      </div>
      <div className="md:hidden shrink-0 h-[calc(64px+env(safe-area-inset-bottom,0px))]" />
    </ManageScreen>
  );
}
