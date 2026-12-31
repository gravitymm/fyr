import type { StatsPeriodKey } from '../../../shared/types';

export const PERIOD_ITEMS: ReadonlyArray<{
  id: StatsPeriodKey;
  label: string;
  shortLabel: string;
  hint: string;
  compareLabel: string;
}> = [
  { id: 'day', label: 'Сегодня', shortLabel: 'День', hint: 'За сегодня (с контекстом 7 дней)', compareLabel: 'Вчера' },
  { id: 'week', label: 'Неделя', shortLabel: '7 дн.', hint: 'Последние 7 дней', compareLabel: 'Пред. 7 дн.' },
  { id: 'month', label: 'Месяц', shortLabel: '30 дн.', hint: 'Последние 30 дней', compareLabel: 'Пред. 30 дн.' },
  { id: 'all', label: 'Всё время', shortLabel: 'Всё', hint: 'За всю историю архива', compareLabel: '' },
];

export function fmtNum(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(n)));
}

export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.round(n));
  const d = abs % 10;
  const h = abs % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

const SHORT_MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const CAP_MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  if (!Number.isFinite(idx) || idx < 0 || idx > 11) return ym;
  return `${CAP_MONTHS[idx]} ${String(y).slice(-2)}`;
}

export function formatMonthFull(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  if (!Number.isFinite(idx) || idx < 0 || idx > 11) return ym;
  return `${CAP_MONTHS[idx]} ${y}`;
}

export function formatDayShort(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay;
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (!Number.isFinite(m) || m < 0 || m > 11 || !Number.isFinite(d)) return isoDay;
  return `${d} ${SHORT_MONTHS[m]}`;
}

export interface DeltaInfo {
  direction: 'up' | 'down' | 'flat' | 'none';
  label: string;
}

export function calcDelta(current: number, prev: number | null, period: StatsPeriodKey): DeltaInfo {
  if (prev === null || period === 'all') {
    return { direction: 'none', label: 'За всё время' };
  }
  const meta = PERIOD_ITEMS.find((p) => p.id === period);
  const prevPrefix = meta?.compareLabel || 'Пред. период';

  if (current === 0 && prev === 0) {
    return { direction: 'flat', label: 'Без изменений' };
  }
  if (prev === 0 && current > 0) {
    return { direction: 'up', label: `+${fmtNum(current)} · ${prevPrefix}: 0` };
  }
  const diff = current - prev;
  if (diff === 0) {
    return { direction: 'flat', label: `Без изменений (${prevPrefix}: ${fmtNum(prev)})` };
  }
  const pct = Math.round((diff / prev) * 100);
  if (period === 'day') {
    const sign = diff > 0 ? '+' : '';
    return {
      direction: diff > 0 ? 'up' : 'down',
      label: `${sign}${pct}% · Вчера: ${fmtNum(prev)}`,
    };
  }
  const sign = pct > 0 ? '+' : '';
  return {
    direction: diff > 0 ? 'up' : 'down',
    label: `${sign}${pct}% к пред. периоду`,
  };
}

export function pctShare(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part / total) * 100);
}
