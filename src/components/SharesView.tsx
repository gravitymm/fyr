import { useEffect, useState } from 'react';
import { api } from '../api';
import { useConfirm } from './ConfirmDialog';
import type { ShareSummary } from '../../shared/types';
import { Icon } from './m3/Icon';
import { reveal } from './m3/motion';
import { Shape } from './m3/shapes';
import { AccessNewLink } from './owner/AccessNewLink';
import {
  AccessDialog,
  AccessIcon,
  PhotoFan,
  SegmentGroup,
  btn,
  btnLarge,
  iconBtn,
  filled,
  mediumUrl,
  primaryTone,
  shortDate,
  tonal,
} from './owner/AccessUi';

interface SharesViewProps {
  shares: ShareSummary[];
  loading: boolean;
  onCopyLink: (token: string) => void;
  onOpenLink: (token: string) => void;
  onDeleteShare: (share: ShareSummary) => Promise<void>;
  /** Создана новая ссылка: пора обновить число в меню */
  onCreated: () => void;
}

type Filter = 'all' | ShareSummary['kind'];

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'album', label: 'Альбомы' },
  { id: 'collection', label: 'Подборки' },
  { id: 'photo', label: 'Фото' },
];

function kindLabel(share: ShareSummary): string {
  if (share.kind === 'photo') return 'Фото';
  return `${share.kind === 'album' ? 'Альбом' : 'Подборка'}, ${share.photoCount} фото`;
}

/** У подборок и снимков своего имени нет: если владелец дал подпись, показываем её. */
function shareTitle(share: ShareSummary): string {
  return (share.kind !== 'album' && share.description) || share.title;
}

/** Вторая строка: подпись альбома или исходное имя снимка, если его закрыла подпись. */
function shareNote(share: ShareSummary): string {
  if (!share.description) return '';
  return share.kind === 'album' ? share.description : share.kind === 'photo' ? share.title : '';
}

function conditions(share: ShareSummary): string {
  const until = share.expiresAt && shortDate(share.expiresAt);
  return [
    until ? `${share.isExpired ? 'Истекла' : 'До'} ${until}` : 'Бессрочно',
    share.hasPassword && 'с паролем',
    !share.allowDownload && 'без скачивания',
    !share.showMetadata && 'без EXIF',
  ]
    .filter(Boolean)
    .join(', ');
}

interface CardActions {
  onCopy: (share: ShareSummary) => void;
  onOpen: (share: ShareSummary) => void;
  onDelete: (share: ShareSummary) => void;
}

function HeroLink({ share, onCopy, onOpen, onDelete }: { share: ShareSummary } & CardActions) {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const cover = share.coverUrl ? [share.coverUrl] : [];
    setUrls(cover.map(mediumUrl));
    if (share.photoCount > 1) {
      api
        .getSharedCollection(share.token)
        .then((data) => {
          if (cancelled) return;
          const rest = data.photos.map((p) => `/api/media/medium/${p.id}`).filter((url) => !cover.map(mediumUrl).includes(url));
          setUrls([...cover.map(mediumUrl), ...rest].slice(0, 3));
        })
        // Обложка уже на месте, остальные кадры не обязательны
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [share.token, share.coverUrl, share.photoCount]);

  return (
    <section
      className="group fyr-rise relative rounded-[28px] overflow-hidden flex flex-col md:flex-row-reverse md:items-center md:justify-between gap-2 px-6 py-6 md:px-7 md:min-h-[360px]"
      style={primaryTone}
    >
      {urls.length > 0 && (
        <PhotoFan
          urls={urls}
          shape="cookie12"
          ringColor="var(--md-primary-container)"
          className="w-full h-[212px] md:w-[400px] md:h-[300px] shrink [--fan-l:-62%] [--fan-r:62%] md:[--fan-l:-68%] md:[--fan-r:68%]"
          sideClass="w-[124px] h-[172px] md:w-[158px] md:h-[224px] rounded-[24px]"
          mainClass="w-[184px] h-[184px] md:w-[232px] md:h-[232px]"
        />
      )}
      <div className="min-w-0 md:flex-1 md:self-end">
        <h2 className="font-brand text-[28px] md:text-[36px] break-words line-clamp-3">{shareTitle(share)}</h2>
        <div className="text-[22px] leading-7 mt-1 md:mt-3">{kindLabel(share)}</div>
        <div className="text-base font-medium mt-1">{conditions(share)}</div>
        {shareNote(share) && <div className="text-sm mt-1 line-clamp-2">{shareNote(share)}</div>}
        <div className="text-sm mt-1 break-all opacity-80">/share/{share.token}</div>
        <div className="flex items-center gap-2 mt-4">
          <button type="button" onClick={() => onCopy(share)} title="Копировать ссылку" className={btnLarge} style={filled}>
            <Icon name="link" />
            Копировать
          </button>
          <button type="button" onClick={() => onOpen(share)} title="Открыть" aria-label="Открыть ссылку" className={`${iconBtn} !w-14 !h-14`} style={tonal}>
            <AccessIcon name="external" size={24} />
          </button>
          <button type="button" onClick={() => onDelete(share)} title="Удалить ссылку" aria-label="Удалить ссылку" className={`${iconBtn} !w-14 !h-14`} style={tonal}>
            <Icon name="trash" />
          </button>
        </div>
      </div>
    </section>
  );
}

function LinkRow({ share, index, onCopy, onOpen, onDelete }: { share: ShareSummary; index: number } & CardActions) {
  return (
    <article className="fyra-row" style={{ background: 'var(--surface-2)' }}>
      <div className="fyr-rise flex items-center gap-1 md:gap-2 p-2 md:p-3" style={{ animationDelay: `${Math.min(index, 10) * 50}ms` }}>
        <button
          type="button"
          onClick={() => onOpen(share)}
          title="Открыть ссылку"
          className="flex-1 min-w-0 flex items-center gap-4 md:gap-6 text-left cursor-pointer active:!scale-[0.99]"
        >
          <span className="fyra-thumb w-[72px] h-20 md:w-[88px] md:h-[88px] shrink-0 overflow-hidden flex items-center justify-center" style={tonal}>
            {share.coverUrl ? <img src={share.coverUrl} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Icon name="link" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] md:text-xs font-medium tracking-wide" style={{ color: 'var(--text-2)' }}>
              {kindLabel(share)}
            </span>
            <span className="block text-base leading-6 break-words line-clamp-2">{shareTitle(share)}</span>
            {shareNote(share) && (
              <span className="block text-sm truncate" style={{ color: 'var(--text-2)' }}>
                {shareNote(share)}
              </span>
            )}
            <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
              {conditions(share)}
            </span>
            <span className="block text-xs truncate mt-0.5" style={{ color: 'var(--md-primary)' }}>
              /share/{share.token}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => onCopy(share)} title="Копировать ссылку" aria-label="Копировать ссылку" className={iconBtn} style={tonal}>
          <Icon name="link" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(share)}
          title="Удалить ссылку"
          aria-label="Удалить ссылку"
          className={`${iconBtn} hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]`}
        >
          <Icon name="trash" />
        </button>
      </div>
    </article>
  );
}

function ExpiredCard({ share, onCopy, onOpen, onDelete }: { share: ShareSummary } & CardActions) {
  return (
    <section
      ref={reveal}
      className="group fx-rise rounded-[28px] p-6 flex xl:flex-col items-end xl:items-stretch justify-between gap-4"
      style={{ background: 'var(--surface)' }}
    >
      <div className="xl:order-2 min-w-0">
        <h3 className="font-brand text-[17px] break-words line-clamp-2">{shareTitle(share)}</h3>
        <div className="text-base font-medium mt-1" style={{ color: 'var(--text-2)' }}>
          {conditions(share)}
        </div>
        <div className="text-xs truncate mt-1" style={{ color: 'var(--text-2)' }}>
          {kindLabel(share)}, /share/{share.token}
        </div>
        <div className="flex items-center gap-1 mt-4">
          <button type="button" onClick={() => onDelete(share)} className={btn} style={tonal}>
            <Icon name="trash" size={20} />
            Удалить
          </button>
          <button type="button" onClick={() => onCopy(share)} title="Копировать ссылку" aria-label="Копировать ссылку" className={`${iconBtn} hover:bg-[var(--surface-hover)]`}>
            <Icon name="link" size={20} />
          </button>
          <button type="button" onClick={() => onOpen(share)} title="Открыть" aria-label="Открыть ссылку" className={`${iconBtn} hover:bg-[var(--surface-hover)]`}>
            <AccessIcon name="external" />
          </button>
        </div>
      </div>
      {share.coverUrl && (
        <span className="block shrink-0 w-[132px] h-[132px] xl:w-[198px] xl:h-[198px] xl:self-end opacity-55">
          <span className="fyra-arch w-full h-full">
            <img src={mediumUrl(share.coverUrl)} alt="" loading="lazy" />
          </span>
        </span>
      )}
    </section>
  );
}

export function SharesView({ shares, loading, onCopyLink, onOpenLink, onDeleteShare, onCreated }: SharesViewProps) {
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(false);
  // Ссылки, созданные на этой странице: общий список приложения узнает о них при следующей загрузке
  const [created, setCreated] = useState<ShareSummary[]>([]);

  const all = [...created.filter((c) => !shares.some((s) => s.token === c.token)), ...shares];
  const active = all.filter((s) => !s.isExpired);
  const expired = all.filter((s) => s.isExpired);
  const hero = active[0];
  const rows = filter === 'all' ? active.slice(1) : active.filter((s) => s.kind === filter);

  const actions: CardActions = {
    onCopy: (share) => onCopyLink(share.token),
    onOpen: (share) => onOpenLink(share.token),
    onDelete: (share) => {
      void (async () => {
        const ok = await confirm({
          title: `Удалить ссылку /share/${share.token}?`,
          confirmLabel: 'Удалить',
        });
        if (!ok) return;
        await onDeleteShare(share);
        setCreated((prev) => prev.filter((s) => s.token !== share.token));
      })();
    },
  };

  async function handleCreated(token: string) {
    onCopyLink(token);
    onCreated();
    const fresh = (await api.listShares()).find((s) => s.token === token);
    if (fresh) setCreated((prev) => [fresh, ...prev]);
    setFilter('all');
    setCreating(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div>
      <h1 className="font-brand text-[23px] mb-3">Ссылки доступа</h1>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
        <div className="min-w-0">
          {loading && all.length === 0 ? (
            <div className="space-y-1" aria-label="Загрузка">
              <div className="h-[360px] mb-4 rounded-[28px] animate-pulse" style={{ background: 'var(--surface-2)' }} />
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="fyra-row h-28 animate-pulse" style={{ background: 'var(--surface-2)' }} />
              ))}
            </div>
          ) : !hero ? (
            <div className="group fyr-rise rounded-[28px] px-6 py-10 md:min-h-[360px] flex flex-col items-center justify-center text-center" style={primaryTone}>
              <span className="block w-28 h-28 mb-5">
                <Shape shape="cookie12" hover="sunny" idle="spin" className="w-full h-full" style={filled}>
                  <span className="w-full h-full flex items-center justify-center">
                    <Icon name="link" size={40} />
                  </span>
                </Shape>
              </span>
              <h2 className="font-brand text-[23px] md:text-[28px]">{expired.length ? 'Рабочих ссылок нет' : 'Ссылок пока нет'}</h2>
              <p className="text-base mt-2 max-w-sm">Выдели нужные фото или открой альбом и нажми «Поделиться», чтобы создать ссылку</p>
            </div>
          ) : (
            <>
              <HeroLink key={hero.token} share={hero} {...actions} />
              {active.length > 1 && (
                <section className="mt-9">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-4 mb-5">
                    <h2 className="font-brand text-[23px] md:text-[26px]">
                      Все ссылки{' '}
                      <span className="text-[17px] tabular-nums" style={{ color: 'var(--text-2)' }}>
                        {all.length}
                      </span>
                    </h2>
                    <SegmentGroup label="Показать ссылки" value={filter} onChange={setFilter} items={FILTERS} className="w-full sm:w-[440px]" />
                  </div>
                  {rows.length > 0 ? (
                    <div key={filter} className="space-y-1">
                      {rows.map((share, i) => (
                        <LinkRow key={share.token} share={share} index={i} {...actions} />
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-[28px] py-12 px-6 text-center" style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}>
                      Таких ссылок нет
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        <aside className="min-w-0 space-y-4 max-xl:pb-20">
          <div className="max-xl:hidden rounded-[28px] p-6" style={{ background: 'var(--surface-2)' }}>
            <AccessNewLink onCreated={handleCreated} />
          </div>
          {expired.map((share) => (
            <ExpiredCard key={share.token} share={share} {...actions} />
          ))}
        </aside>
      </div>

      <button
        type="button"
        onClick={() => setCreating(true)}
        className="fx-bar xl:hidden fixed right-4 md:right-8 bottom-[calc(84px+env(safe-area-inset-bottom,0px))] md:bottom-8 z-30 h-14 px-5 rounded-2xl active:rounded-[28px] inline-flex items-center gap-3 text-base font-medium cursor-pointer shadow-lg"
        style={primaryTone}
      >
        <Icon name="add" />
        Новая ссылка
      </button>

      {creating && (
        <AccessDialog label="Новая ссылка" onClose={() => setCreating(false)} className="md:max-w-[460px] bg-[var(--surface-2)]">
          <div className="p-4 pb-safe-4 md:p-6">
            <AccessNewLink onCreated={handleCreated} />
          </div>
        </AccessDialog>
      )}
    </div>
  );
}
