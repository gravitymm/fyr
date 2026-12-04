import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Check,
  Copy,
  ImagePlus,
  Images,
  Maximize2,
  MessageSquare,
  PawPrint,
  Pencil,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AboutEditorTab } from './AboutEditorModal';
import type { AboutProfile, PhotoWithMe, TalksInSuitRule } from '../../shared/types';

interface FursuitProfileViewProps {
  profile: AboutProfile;
  photosWithMe: PhotoWithMe[];
  isOwner: boolean;
  onBack: () => void;
  onOpenEditor: (tab: AboutEditorTab) => void;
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

export function FursuitProfileView({
  profile,
  photosWithMe,
  isOwner,
  onBack,
  onOpenEditor,
  onOpenAboutPhotos,
  onOpenSubmitWithMe,
  onCopySuccess,
}: FursuitProfileViewProps) {
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [refViewerOpen, setRefViewerOpen] = useState(false);

  const fur = profile.fursuiter;
  const previewPhotos = photosWithMe.slice(0, 6);
  const makerHref = normalizeUrl(fur.makerUrl);
  const tgUsername = profile.telegramHandle.replace(/^@/, '');
  const tgUrl = `https://t.me/${tgUsername}`;

  useEffect(() => {
    if (!refViewerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setRefViewerOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [refViewerOpen]);

  async function handleCopyDiscord() {
    try {
      await navigator.clipboard.writeText(profile.discordTag);
      setCopiedDiscord(true);
      onCopySuccess(`Discord ${profile.discordTag} скопирован`);
      window.setTimeout(() => setCopiedDiscord(false), 1800);
    } catch {
      onCopySuccess(`Discord: ${profile.discordTag}`);
    }
  }

  return (
    <div className="w-full px-5 md:px-8 py-5 space-y-4 animate-fade-in">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition-colors"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-secondary)',
          }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Обзор</span>
        </button>

        {isOwner && (
          <button
            type="button"
            onClick={() => onOpenEditor('fursuit')}
            title="Редактировать"
            aria-label="Редактировать"
            className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        {/* Left: Character Passport + 2-Column Allowed/Forbidden Rules + Extended Note */}
        <div className="md:col-span-7 space-y-4">
          {/* Identity Hero */}
          <section
            className="relative rounded-2xl border p-5 md:p-6 overflow-hidden space-y-5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px"
              style={{
                background: 'linear-gradient(90deg, transparent, var(--accent-border), transparent)',
              }}
            />

            {isOwner && (
              <button
                type="button"
                onClick={() => onOpenEditor('fursuit')}
                title="Редактировать персонажа"
                aria-label="Редактировать персонажа"
                className="absolute top-4 right-4 w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}

            <div className="flex flex-col sm:flex-row items-start gap-4 md:gap-5 pr-10">
              <div
                className="w-24 h-24 md:w-28 md:h-28 rounded-2xl border overflow-hidden flex items-center justify-center text-3xl font-semibold shrink-0 select-none"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent)',
                }}
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={fur.characterName || profile.displayName}
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  (fur.characterName || profile.displayName).trim().charAt(0).toUpperCase() || 'Ф'
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                  <PawPrint className="w-3.5 h-3.5" />
                  <span>Фурсьютер и персонаж</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                  {fur.characterName || profile.displayName}
                </h1>
                {profile.tagline && (
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    {profile.tagline}
                  </p>
                )}
                {profile.bio && (
                  <p className="text-sm leading-relaxed pt-1" style={{ color: 'var(--text-secondary)' }}>
                    {profile.bio}
                  </p>
                )}
              </div>
            </div>

            {/* Character specs + Voice in suit */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
              {fur.species && (
                <div
                  className="px-3 py-2 rounded-xl border"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Вид
                  </div>
                  <div className="text-xs font-semibold mt-0.5 truncate" style={{ color: 'var(--text)' }}>
                    {fur.species}
                  </div>
                </div>
              )}
              {fur.suitType && (
                <div
                  className="px-3 py-2 rounded-xl border"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Тип сьюта
                  </div>
                  <div className="text-xs font-semibold mt-0.5 truncate" style={{ color: 'var(--text)' }}>
                    {fur.suitType}
                  </div>
                </div>
              )}
              {fur.maker && (
                <div
                  className="px-3 py-2 rounded-xl border"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Мастер
                  </div>
                  {makerHref ? (
                    <a
                      href={makerHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold mt-0.5 truncate hover:underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      <span className="truncate">{fur.maker}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                    </a>
                  ) : (
                    <div className="text-xs font-semibold mt-0.5 truncate" style={{ color: 'var(--text)' }}>
                      {fur.maker}
                    </div>
                  )}
                </div>
              )}
              <div
                className="px-3 py-2 rounded-xl border"
                style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
              >
                <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  В сьюте
                </div>
                <div className="inline-flex items-center gap-1 text-xs font-semibold mt-0.5" style={{ color: 'var(--text)' }}>
                  {fur.talksInSuit === 'no' ? (
                    <VolumeX className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  )}
                  <span className="truncate">{talksLabel(fur.talksInSuit)}</span>
                </div>
              </div>
            </div>
          </section>

          {/* 2-Column Interaction Rules: Можно / Нельзя */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                Правила взаимодействия
              </h2>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => onOpenEditor('rules')}
                  title="Изменить правила"
                  aria-label="Изменить правила"
                  className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity opacity-65 hover:opacity-100"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Column 1: Можно */}
              <div
                className="rounded-xl border p-4 space-y-2.5"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--accent-border)',
                }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)' }}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </span>
                  <span>Можно</span>
                </div>

                {fur.allowedRules.length === 0 ? (
                  <div className="text-xs py-2" style={{ color: 'var(--muted)' }}>
                    Пока пусто
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {fur.allowedRules.map((rule, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-snug" style={{ color: 'var(--text)' }}>
                        <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Column 2: Нельзя */}
              <div
                className="rounded-xl border p-4 space-y-2.5"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--private-border)',
                }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--private-text)' }}>
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--private-bg)' }}
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </span>
                  <span>Нельзя</span>
                </div>

                {fur.forbiddenRules.length === 0 ? (
                  <div className="text-xs py-2" style={{ color: 'var(--muted)' }}>
                    Пока пусто
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {fur.forbiddenRules.map((rule, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-snug" style={{ color: 'var(--text)' }}>
                        <X className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--private-text)' }} />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Extended Character & Suit Note */}
          {fur.note && (
            <section
              className="rounded-2xl border p-5 space-y-2.5"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                  Подробно о персонаже и сьюте
                </h2>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => onOpenEditor('fursuit')}
                    title="Редактировать"
                    aria-label="Редактировать заметку"
                    className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity opacity-65 hover:opacity-100"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p
                className="text-sm leading-relaxed whitespace-pre-line"
                style={{ color: 'var(--text-secondary)' }}
              >
                {fur.note}
              </p>
            </section>
          )}
        </div>

        {/* Right: Фото со мной (в сьюте) + Refsheet + Contacts */}
        <div className="md:col-span-5 space-y-4">
          {/* Unified Фото со мной / в сьюте Card */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                <Images className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Фото со мной</span>
                {photosWithMe.length > 0 && (
                  <span className="text-[11px] font-mono font-normal" style={{ color: 'var(--muted)' }}>
                    {photosWithMe.length}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenSubmitWithMe}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Добавить</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAboutPhotos}
                  title="Открыть все фото"
                  aria-label="Открыть галерею Фото со мной"
                  className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {previewPhotos.length === 0 ? (
              <button
                type="button"
                onClick={onOpenSubmitWithMe}
                className="w-full rounded-xl border border-dashed py-10 px-4 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors"
                style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface-2)' }}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <ImagePlus className="w-4 h-4" />
                </div>
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Добавить фото
                </div>
              </button>
            ) : (
              <div className={`grid gap-1.5 ${previewPhotos.length === 1 ? 'grid-cols-1' : previewPhotos.length >= 5 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                {previewPhotos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={onOpenAboutPhotos}
                    className={`rounded-xl overflow-hidden border cursor-pointer group relative ${
                      previewPhotos.length === 1 ? 'max-h-[340px]' : 'aspect-square'
                    }`}
                    style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                  >
                    <img
                      src={p.thumbUrl}
                      alt={p.caption || p.photographer || 'Фото со мной'}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Refsheet Card */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                Референс-лист
              </h2>
              <div className="flex items-center gap-1">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => onOpenEditor('fursuit')}
                    title="Изменить референс"
                    aria-label="Изменить референс"
                    className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity opacity-65 hover:opacity-100"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                {fur.refSheetUrl && (
                  <button
                    type="button"
                    onClick={() => setRefViewerOpen(true)}
                    title="На весь экран"
                    aria-label="Открыть референс на весь экран"
                    className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {fur.refSheetUrl ? (
              <button
                type="button"
                onClick={() => setRefViewerOpen(true)}
                className="w-full rounded-xl overflow-hidden border group relative cursor-pointer block"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
              >
                <img
                  src={fur.refSheetUrl}
                  alt={`Референс ${fur.characterName || profile.displayName}`}
                  className="w-full max-h-[420px] object-contain block transition-transform duration-300 group-hover:scale-[1.01]"
                />
              </button>
            ) : (
              <div
                className="rounded-xl border border-dashed py-10 px-4 flex flex-col items-center justify-center text-center gap-2"
                style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface-2)' }}
              >
                <PawPrint className="w-5 h-5" style={{ color: 'var(--muted)' }} />
                <div className="text-xs" style={{ color: 'var(--muted)' }}>
                  Референс не добавлен
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => onOpenEditor('fursuit')}
                    className="mt-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    Загрузить
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Contacts */}
          <section
            className="rounded-2xl border p-5 space-y-2.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                Контакты
              </h2>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => onOpenEditor('profile')}
                  title="Изменить контакты"
                  aria-label="Изменить контакты"
                  className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity opacity-65 hover:opacity-100"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <a
              href={tgUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-xl border transition-colors"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <span className="flex items-center gap-2 text-xs font-medium">
                <Send className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Telegram</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                <span>{profile.telegramHandle}</span>
                <ArrowUpRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopyDiscord()}
              className="w-full flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <span className="flex items-center gap-2 text-xs font-medium">
                <MessageSquare className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Discord</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                <span>{copiedDiscord ? 'Скопировано' : profile.discordTag}</span>
                {copiedDiscord ? (
                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </span>
            </button>
          </section>
        </div>
      </div>

      {/* Fullscreen Refsheet Lightbox */}
      {refViewerOpen && fur.refSheetUrl && (
        <div
          className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Референс-лист"
          onClick={() => setRefViewerOpen(false)}
        >
          <button
            type="button"
            onClick={() => setRefViewerOpen(false)}
            aria-label="Закрыть"
            className="fixed top-4 right-4 w-10 h-10 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={fur.refSheetUrl}
            alt="Референс-лист"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
