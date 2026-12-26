import { useEffect, useRef } from 'react';
import type { EventItem, EventRole } from '../../../shared/types';

export interface EventSavePayload {
  title: string;
  location: string;
  startDate: string;
  endDate: string | null;
  statusNote: string;
  url: string;
  role: EventRole;
  albumId: string | null;
  lat: number | null;
  lng: number | null;
}

/** Имя для показа. Буквы из математических наборов («𝐆𝐋𝐎𝐖𝐘») есть не во всех шрифтах, поэтому приводим их к обычным. */
export function shownName(raw: string): string {
  return raw.normalize('NFKC').trim();
}

export function plural(n: number, one: string, few: string, many: string): string {
  const h = Math.abs(n) % 100;
  const d = h % 10;
  if (h > 10 && h < 20) return many;
  if (d > 1 && d < 5) return few;
  return d === 1 ? one : many;
}

/** Крупная версия снимка по адресу миниатюры. */
export const medium = (url: string) => url.replace('/thumb/', '/medium/');

const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const WEEKDAY = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' });

function parseYmd(ymd: string): Date | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
}

function todayNoon(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

function range(ev: EventItem) {
  const start = parseYmd(ev.startDate);
  const end = ev.endDate && ev.endDate !== ev.startDate ? parseYmd(ev.endDate) : null;
  return { start, end };
}

/** «5 декабря», «5–7 декабря», «30 декабря – 2 января». */
export function eventDays(ev: EventItem): string {
  const { start, end } = range(ev);
  if (!start) return ev.startDate;
  if (!end) return DAY_MONTH.format(start);
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()}–${DAY_MONTH.format(end)}`;
  }
  return `${DAY_MONTH.format(start)} – ${DAY_MONTH.format(end)}`;
}

/** То же, но с годом, если он не текущий. */
export function eventDate(ev: EventItem): string {
  const { start, end } = range(ev);
  const year = (end || start)?.getFullYear();
  return year && year !== new Date().getFullYear() ? `${eventDays(ev)} ${year}` : eventDays(ev);
}

/** «Суббота, 2026»; для нескольких дней только год. */
export function eventWeekday(ev: EventItem): string {
  const { start, end } = range(ev);
  if (!start) return '';
  if (end) return String(end.getFullYear());
  const day = WEEKDAY.format(start);
  return `${day[0].toUpperCase()}${day.slice(1)}, ${start.getFullYear()}`;
}

/** Число для большой фигуры: «5» или «5–7». */
export function eventDayNumber(ev: EventItem): string {
  const { start, end } = range(ev);
  if (!start) return '';
  return end ? `${start.getDate()}–${end.getDate()}` : String(start.getDate());
}

export function isPastEvent(ev: EventItem): boolean {
  const end = parseYmd(ev.endDate || ev.startDate);
  return end ? end.getTime() < todayNoon().getTime() : ev.isPast;
}

export function countdown(ev: EventItem): string | null {
  const { start, end } = range(ev);
  if (!start || isPastEvent(ev)) return null;
  const days = Math.round((start.getTime() - todayNoon().getTime()) / 86400000);
  if (days <= 0) return end ? 'Идёт сейчас' : 'Сегодня';
  if (days === 1) return 'Завтра';
  if (days <= 31) return `Через ${days} ${plural(days, 'день', 'дня', 'дней')}`;
  const months = Math.round(days / 30);
  if (months < 12) return `Через ${months} ${plural(months, 'месяц', 'месяца', 'месяцев')}`;
  return `Через ${days} ${plural(days, 'день', 'дня', 'дней')}`;
}

export const ROLE_LABEL: Record<EventRole, string> = {
  '': '',
  suit: 'В сьюте',
  camera: 'С камерой',
  both: 'Сьют + камера',
  guest: 'Гость',
};

export function eventPhotoTotal(ev: EventItem): number {
  return (ev.photoCount || 0) + (ev.albumPhotoCount || 0);
}

/** Обложка и превью без повторов. */
export function eventPictures(ev: EventItem): string[] {
  return Array.from(new Set([ev.coverUrl, ...(ev.previewUrls || [])].filter((u): u is string => Boolean(u))));
}

export const hasPoint = (ev: EventItem): ev is EventItem & { lat: number; lng: number } =>
  typeof ev.lat === 'number' && typeof ev.lng === 'number';

export function externalUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('@')) return `https://t.me/${s.slice(1)}`;
  return `https://${s}`;
}

/** Ссылка автора: в отличие от ссылки ивента может быть просто именем. */
export function authorUrl(raw: string): string | null {
  const s = raw.trim();
  return /^(https?:\/\/|@)/i.test(s) || /^[a-z0-9.-]+\.[a-z]{2,}/i.test(s) ? externalUrl(s) : null;
}

/**
 * Esc для верхнего слоя: срабатывает раньше общих клавиш сайта, но уступает
 * открытому подтверждению и раскрытому списку.
 */
export function useEscape(active: boolean, handler: () => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || document.querySelector('[role="alertdialog"], [role="listbox"]')) return;
      e.preventDefault();
      e.stopPropagation();
      ref.current();
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
}
