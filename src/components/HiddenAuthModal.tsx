import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { AuthStatus } from '../../shared/types';
import { Icon } from './m3/Icon';
import { Shape, type ShapeName } from './m3/shapes';
import { AccessIcon, RingPhoto, btn, btnLarge, errorTone, filled, iconBtn, mediumUrl, primaryTone, tonal, useEscape } from './owner/AccessUi';
import { portraitUrl } from './portrait';

interface HiddenAuthModalProps {
  open: boolean;
  auth: AuthStatus;
  onClose: () => void;
  onAuthenticated: () => void;
}

/** Места и фигуры персонажей по углам большого портрета. */
const CORNERS: Array<{ shape: ShapeName; hover: ShapeName; place: string }> = [
  { shape: 'arch', hover: 'cookie4', place: 'left-[4%] top-[3.5%]' },
  { shape: 'cookie7', hover: 'sunny', place: 'right-[4%] top-[4%]' },
  { shape: 'clover8', hover: 'cookie9', place: 'left-[3%] bottom-[5%]' },
  { shape: 'cookie7', hover: 'flower', place: 'right-[4%] bottom-[5%]' },
];

const STEPS: Array<{ text: string; shape: ShapeName }> = [
  { text: 'Нажми кнопку внизу', shape: 'sunny' },
  { text: 'Открой Telegram', shape: 'cookie12' },
  { text: 'Подтверди вход', shape: 'burst' },
];

function Portraits() {
  const [main, setMain] = useState<string | null>(null);
  const [faces, setFaces] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    // Без картинок вход тоже работает, поэтому ошибки здесь не показываем
    void Promise.allSettled([api.getAbout(), api.getSubjects(), api.getAlbums(false)]).then(([about, subjects, albums]) => {
      if (cancelled) return;
      const covers = albums.status === 'fulfilled' ? albums.value.flatMap((a) => (a.coverUrl ? [a.coverUrl] : [])) : [];
      const people = subjects.status === 'fulfilled' ? subjects.value.map((s) => portraitUrl(s.coverCropUrl)).filter(Boolean) : [];
      const avatar = about.status === 'fulfilled' ? about.value.avatarUrl : null;
      const rest = people.length > 0 ? people : avatar ? covers : covers.slice(1);
      setMain(avatar || (covers[0] ? mediumUrl(covers[0]) : null));
      setFaces(rest.slice(0, 4));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="group relative shrink-0 h-[min(426px,48dvh)] lg:h-auto lg:flex-1 rounded-[28px] overflow-hidden flex items-center justify-center"
      style={{ ...primaryTone, containerType: 'size' }}
    >
      {main && (
        <span className="fx-sheet block w-[min(80cqw,86cqh)] aspect-square">
          <Shape shape="cookie12" hover="cookie9" className="w-full h-full">
            <img src={main} alt="" />
          </Shape>
        </span>
      )}
      {faces.map((src, i) => (
        <RingPhoto
          key={src}
          src={src}
          shape={CORNERS[i].shape}
          hover={CORNERS[i].hover}
          className={`absolute w-[min(27cqw,27cqh)] aspect-square ${CORNERS[i].place}`}
        />
      ))}
      <span className="absolute right-[2.6%] top-1/2 -translate-y-1/2 w-[clamp(52px,12cqw,94px)] aspect-square">
        <Shape shape="sunny" hover="cookie12" idle="spin" className="w-full h-full" style={{ background: 'var(--md-tertiary)', color: 'var(--md-surface)' }}>
          <span className="w-full h-full flex items-center justify-center">
            <Icon name="person" size={32} />
          </span>
        </Shape>
      </span>
    </div>
  );
}

export function HiddenAuthModal({ open, auth, onClose, onAuthenticated }: HiddenAuthModalProps) {
  const [stage, setStage] = useState<'idle' | 'waiting' | 'denied' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const pollTimer = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // На странице по ссылке и поверх просмотра снимка меню сайта не видно: занимаем весь экран
  const [bare, setBare] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  useEffect(() => {
    if (!open) {
      if (pollTimer.current) window.clearInterval(pollTimer.current);
      setStage('idle');
      setErrorMsg('');
      setBusy(false);
    }
    return () => {
      if (pollTimer.current) window.clearInterval(pollTimer.current);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setBare(!document.querySelector('.fyr-rail') || Boolean(document.querySelector('.fyr-viewer')));
    panelRef.current?.focus({ preventScroll: true });
    // Переход по меню сайта закрывает вход; сам открывший клик сюда попасть не должен
    const onNav = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('.fyr-rail a, .fyr-bottomnav a')) onClose();
    };
    const timer = window.setTimeout(() => document.addEventListener('click', onNav), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onNav);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEscape(open, onClose);

  if (!open) return null;

  async function startTelegramPush() {
    if (cooldownSec > 0) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const screen = `${window.screen.width}x${window.screen.height}`;
      let timezone = '';
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {
        // ignore
      }
      const req = await api.createPushAuth({
        screen,
        timezone,
        pageUrl: window.location.href,
      });
      setCooldownSec(req.cooldownSec ?? 30);
      setStage('waiting');

      pollTimer.current = window.setInterval(async () => {
        try {
          const check = await api.pollPushAuth(req.id);
          if (check.status === 'approved') {
            if (pollTimer.current) window.clearInterval(pollTimer.current);
            await api.claimPushAuth(req.id);
            onAuthenticated();
          } else if (check.status === 'denied') {
            if (pollTimer.current) window.clearInterval(pollTimer.current);
            setStage('denied');
            setBusy(false);
          }
        } catch {
          // keep polling briefly
        }
      }, 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка запроса';
      const secMatch = msg.match(/Подождите\s+(\d+)\s*сек/i);
      if (secMatch) setCooldownSec(Number(secMatch[1]) || 30);
      setStage('error');
      setErrorMsg(msg);
      setBusy(false);
    }
  }

  async function handleDevLogin() {
    setBusy(true);
    setErrorMsg('');
    try {
      await api.devLogin();
      onAuthenticated();
    } catch (err) {
      setStage('error');
      setErrorMsg(err instanceof Error ? err.message : 'Локальный вход недоступен');
      setBusy(false);
    }
  }

  const waiting = stage === 'waiting';
  const problem = stage === 'denied' ? 'Вход отклонён или время подтверждения истекло.' : stage === 'error' ? errorMsg : '';

  return (
    <div
      className={`fyra-scrim fixed inset-0 ${bare ? 'z-[70]' : 'z-[35] md:pl-24 md:pr-4 md:py-4 pb-[72px]'}`}
      style={{ background: 'var(--md-surface-container)', color: 'var(--text)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Вход владельца"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`h-full overflow-y-auto outline-none flex flex-col px-4 md:px-6 pt-2 pb-4 md:pb-6 ${bare ? '' : 'md:rounded-[32px]'}`}
        style={{ background: 'var(--bg)' }}
      >
        <div className="shrink-0 -ml-3">
          <button type="button" onClick={onClose} aria-label="Закрыть окно входа" title="Назад" className={`${iconBtn} hover:bg-[var(--surface-hover)]`}>
            <Icon name="arrowBack" />
          </button>
        </div>
        <h1 className="shrink-0 font-brand text-[23px] mt-1.5 mb-3">Вход владельца</h1>

        <div className="flex-1 flex flex-col lg:flex-row gap-4 lg:min-h-[480px]">
          <Portraits />

          <section
            className="fyr-rise shrink-0 lg:w-[36%] rounded-[28px] p-6 lg:p-8 flex flex-col"
            style={{ background: 'var(--surface-2)', animationDelay: '80ms' }}
          >
            <h2 className="font-brand text-[28px] xl:text-[36px]">Привет, {auth.ownerName.split(' ')[0] || 'Фыр'}</h2>
            <p className="hidden lg:block text-[22px] mt-1.5" style={{ color: 'var(--text-2)' }}>
              Это вход для хозяина архива
            </p>
            <p className="lg:hidden text-base font-medium mt-1" style={{ color: 'var(--text-2)' }}>
              {waiting ? 'Открой Telegram и подтверди вход' : 'Нажми кнопку и подтверди вход в Telegram'}
            </p>

            <ol className="hidden lg:flex flex-1 flex-col justify-center gap-7 py-6">
              {STEPS.map((step, i) => {
                const active = waiting ? i > 0 : i === 0;
                return (
                  <li key={step.text} className="group flex items-center gap-6">
                    <span className="fyr-rise block w-16 h-16 shrink-0" style={{ animationDelay: `${160 + i * 80}ms` }}>
                      <Shape
                        shape={step.shape}
                        hover="cookie9"
                        idle={active ? 'spin' : undefined}
                        className="w-full h-full"
                        style={{ ...(active ? filled : tonal), transition: 'clip-path 620ms var(--spring), background-color 400ms' }}
                      >
                        <span className="w-full h-full flex items-center justify-center font-brand text-[17px]">
                          {waiting && i === 0 ? <Icon name="check" /> : i + 1}
                        </span>
                      </Shape>
                    </span>
                    <span className="text-[22px]">{step.text}</span>
                  </li>
                );
              })}
            </ol>

            {problem && (
              <div role="alert" className="fyr-rise mt-4 lg:mt-0 px-4 py-3 rounded-2xl text-sm" style={errorTone}>
                {problem}
              </div>
            )}

            <div className="mt-5 flex flex-col items-center gap-2">
              {auth.telegramConfigured ? (
                <button
                  type="button"
                  disabled={busy || cooldownSec > 0}
                  onClick={() => void startTelegramPush()}
                  className={`${btnLarge} lg:h-24 lg:px-12 lg:!rounded-[48px] lg:active:!rounded-[28px] ${waiting ? '!opacity-100' : ''}`}
                  style={waiting ? tonal : filled}
                  aria-live="polite"
                >
                  {waiting ? <AccessIcon name="spinner" size={24} className="fyra-spin" /> : <AccessIcon name="send" size={24} />}
                  {waiting
                    ? 'Жду подтверждения'
                    : cooldownSec > 0
                      ? `Подожди ${cooldownSec} с`
                      : 'Войти через Telegram'}
                </button>
              ) : (
                <div className="w-full rounded-2xl px-4 py-3 text-sm break-words" style={{ background: 'var(--surface-hover)', color: 'var(--text-2)' }}>
                  Чтобы входить через Telegram, укажи <code className="font-mono">TELEGRAM_BOT_TOKEN</code> и{' '}
                  <code className="font-mono">TELEGRAM_OWNER_ID</code> в файле <code className="font-mono">.env</code>
                </div>
              )}
              {auth.devAuthEnabled && !waiting && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDevLogin()}
                  className={`${btn} hover:bg-[var(--accent-soft)]`}
                  style={{ color: 'var(--md-primary)' }}
                >
                  Войти локально
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
