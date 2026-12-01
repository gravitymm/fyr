import { useRef, useState } from 'react';
import {
  Aperture,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Camera,
  Check,
  Copy,
  ImagePlus,
  Images,
  MapPin,
  MessageSquare,
  PawPrint,
  Pencil,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import type { AboutEditorTab } from './AboutEditorModal';
import type { AboutProfile, EventItem, PhotoWithMe } from '../../shared/types';

interface AboutPageProps {
  profile: AboutProfile;
  events: EventItem[];
  photosWithMe: PhotoWithMe[];
  isOwner: boolean;
  onOpenEditor: (tab: AboutEditorTab) => void;
  onUploadAvatar: (file: File) => Promise<void>;
  onOpenFursuitPage: () => void;
  onOpenAboutPhotos: () => void;
  onOpenAboutEvents: () => void;
  onOpenSubmitWithMe: () => void;
  onCopySuccess: (msg: string) => void;
}

function formatEventRange(ev: EventItem): string {
  const fmt = (ymd: string) => {
    const d = new Date(`${ymd}T12:00:00`);
    if (Number.isNaN(d.getTime())) return ymd;
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  };
  if (ev.endDate && ev.endDate !== ev.startDate) {
    return `${fmt(ev.startDate)} — ${fmt(ev.endDate)}`;
  }
  return fmt(ev.startDate);
}

function getGearIcon(category: string) {
  const c = category.toLowerCase();
  if (c.includes('камер') || c.includes('тушк') || c.includes('body') || c.includes('camera')) {
    return Camera;
  }
  if (c.includes('объектив') || c.includes('линз') || c.includes('lens') || c.includes('стекл')) {
    return Aperture;
  }
  return SlidersHorizontal;
}

export function AboutPage({
  profile,
  events,
  photosWithMe,
  isOwner,
  onOpenEditor,
  onUploadAvatar,
  onOpenFursuitPage,
  onOpenAboutPhotos,
  onOpenAboutEvents,
  onOpenSubmitWithMe,
  onCopySuccess,
}: AboutPageProps) {
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const visibleGear = profile.gear.filter((g) => g.name.trim() !== '' || g.detail.trim() !== '');
  const fur = profile.fursuiter;
  const upcomingEvents = events
    .filter((e) => !e.isPast)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 4);
  const recentPastEvents = events
    .filter((e) => e.isPast)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, 4);
  const previewEvents = upcomingEvents.length > 0 ? upcomingEvents : recentPastEvents;
  const previewPhotos = photosWithMe.slice(0, 8);

  async function handleCopyDiscord(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(profile.discordTag);
      setCopiedDiscord(true);
      onCopySuccess(`Discord ${profile.discordTag} скопирован`);
      window.setTimeout(() => setCopiedDiscord(false), 1800);
    } catch {
      onCopySuccess(`Discord: ${profile.discordTag}`);
    }
  }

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

  const tgUsername = profile.telegramHandle.replace(/^@/, '');
  const tgUrl = `https://t.me/${tgUsername}`;

  return (
    <div className="w-full px-3 md:px-5 py-4 space-y-4 animate-fade-in">
      {isOwner && (
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          onChange={(e) => void handleAvatarSelect(e)}
        />
      )}

      {/* 1. Compact Clickable Hero Card -> opens full dedicated Fursuiter & Profile page */}
      <section
        role="button"
        tabIndex={0}
        onClick={onOpenFursuitPage}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenFursuitPage();
          }
        }}
        className="group/hero relative rounded-2xl border p-5 md:p-6 overflow-hidden cursor-pointer transition-colors"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-border)')}
        onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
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
            onClick={(e) => {
              e.stopPropagation();
              onOpenEditor('profile');
            }}
            title="Редактировать"
            aria-label="Редактировать"
            className="absolute top-4 right-4 z-10 w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--surface-2)',
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row items-start gap-4 md:gap-5 min-w-0 flex-1 pr-10 lg:pr-0">
            <div className="relative group shrink-0">
              <div
                className="w-20 h-20 md:w-24 md:h-24 rounded-2xl border overflow-hidden flex items-center justify-center text-2xl md:text-3xl font-semibold select-none"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent)',
                }}
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  profile.displayName.trim().charAt(0).toUpperCase() || 'Ф'
                )}
              </div>

              {isOwner && (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    avatarInputRef.current?.click();
                  }}
                  title="Загрузить аватарку"
                  aria-label="Загрузить аватарку"
                  className="absolute inset-0 rounded-2xl bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                >
                  <Camera className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="min-w-0 space-y-2 max-w-2xl">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl md:text-2xl font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                    {profile.displayName}
                  </h1>
                  {fur.species && (
                    <span
                      className="px-2 py-0.5 rounded-full border text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-border)',
                        color: 'var(--accent)',
                      }}
                    >
                      {fur.species}
                    </span>
                  )}
                  {fur.suitType && (
                    <span
                      className="px-2 py-0.5 rounded-full border text-[11px]"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {fur.suitType}
                    </span>
                  )}
                </div>
                {profile.tagline && (
                  <p className="text-xs mt-0.5" style={{ color: 'var(--accent)' }}>
                    {profile.tagline}
                  </p>
                )}
              </div>

              {profile.bio && (
                <p className="text-sm leading-relaxed line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                  {profile.bio}
                </p>
              )}

              <div className="inline-flex items-center gap-1.5 text-xs font-medium pt-0.5" style={{ color: 'var(--accent)' }}>
                <PawPrint className="w-3.5 h-3.5" />
                <span>Подробнее о персонаже и фурсьюте</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover/hero:translate-x-0.5" />
              </div>
            </div>
          </div>

          <div
            className={`flex flex-wrap sm:flex-nowrap lg:flex-col gap-2 shrink-0 ${isOwner ? 'lg:pr-10' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <a
              href={tgUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-xl border transition-colors min-w-[200px]"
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
              onClick={(e) => void handleCopyDiscord(e)}
              className="flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer min-w-[200px]"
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
          </div>
        </div>
      </section>

      {/* 2. Balanced 2-column Bento with items-start */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: На что снимаю + Где встретить / Где был */}
        <div className="lg:col-span-5 space-y-4">
          {/* На что снимаю */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                <Camera className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>На что снимаю</span>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => onOpenEditor('gear')}
                  title="Изменить технику"
                  aria-label="Изменить технику"
                  className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity opacity-65 hover:opacity-100"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {visibleGear.length === 0 ? (
              <div
                className="rounded-xl border border-dashed py-5 px-4 text-center text-xs"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
              >
                Пока пусто
              </div>
            ) : (
              <div
                className={`grid gap-2 ${
                  visibleGear.length >= 4 ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {visibleGear.map((item) => {
                  const Icon = getGearIcon(item.category);
                  return (
                    <div
                      key={item.id}
                      className="flex items-start gap-3 px-3.5 py-2.5 rounded-xl border"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                            {item.name || item.category}
                          </span>
                          {item.category && item.name && (
                            <span
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded-md shrink-0"
                              style={{ backgroundColor: 'var(--surface)', color: 'var(--muted)' }}
                            >
                              {item.category}
                            </span>
                          )}
                        </div>
                        {item.detail && (
                          <div className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                            {item.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Где встретить / Где был */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                <Calendar className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>{upcomingEvents.length > 0 ? 'Где встретить' : 'Где был'}</span>
              </div>
              <button
                type="button"
                onClick={onOpenAboutEvents}
                title="Открыть ивенты"
                aria-label="Открыть ивенты"
                className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors"
                style={{ color: 'var(--accent)' }}
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {previewEvents.length === 0 ? (
              <button
                type="button"
                onClick={onOpenAboutEvents}
                className="w-full rounded-xl border border-dashed py-6 px-4 flex items-center justify-center gap-2 text-xs cursor-pointer transition-colors"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
              >
                <Calendar className="w-4 h-4" />
                <span>Ивентов пока нет</span>
              </button>
            ) : (
              <div className="space-y-2">
                {previewEvents.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={onOpenAboutEvents}
                    className="px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        {!ev.isPast && (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--accent)' }}
                          />
                        )}
                        <span className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                          {ev.title}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--muted)' }}>
                        {formatEventRange(ev)}
                      </span>
                    </div>
                    {(ev.location || ev.statusNote) && (
                      <div className="flex items-center gap-2 mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {ev.location && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            {ev.location}
                          </span>
                        )}
                        {ev.statusNote && (
                          <span
                            className="px-2 py-0.5 rounded-md text-[11px] ml-auto shrink-0"
                            style={{ backgroundColor: 'var(--surface)', color: 'var(--text-secondary)' }}
                          >
                            {ev.statusNote}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Фото со мной */}
        <section
          className="lg:col-span-7 rounded-2xl border p-5 space-y-4"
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
                title="Добавить фото со мной"
                aria-label="Добавить фото со мной"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Добавить</span>
              </button>

              <button
                type="button"
                onClick={onOpenAboutPhotos}
                title="Открыть галерею"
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
              className="w-full rounded-xl border border-dashed py-12 px-4 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface-2)' }}
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <ImagePlus className="w-5 h-5" />
              </div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Добавить фото
              </div>
            </button>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-1.5">
              {previewPhotos.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={onOpenAboutPhotos}
                  className="aspect-square rounded-xl overflow-hidden border cursor-pointer group relative"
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
      </div>
    </div>
  );
}
