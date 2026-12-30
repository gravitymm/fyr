import { config } from './config.js';
import { getStoredEventLlmSettings } from './db.js';
import type { EventLlmProvider, EventLlmStatus } from '../shared/types.js';

const PROVIDER_DEFAULTS: Record<EventLlmProvider, { baseUrl: string; model: string }> = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: 'google/gemini-2.5-flash-lite' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash-lite' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  custom: { baseUrl: '', model: 'gpt-4o-mini' },
};

function inferProviderFromUrl(baseUrl: string, apiKey: string): EventLlmProvider {
  const low = baseUrl.toLowerCase();
  if (low.includes('deepseek.com')) return 'deepseek';
  if (low.includes('openrouter.ai') || apiKey.startsWith('sk-or-')) return 'openrouter';
  if (low.includes('generativelanguage.googleapis.com') || apiKey.startsWith('AIza')) return 'gemini';
  if (low.includes('api.openai.com')) return 'openai';
  return 'custom';
}

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••••';
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

export interface EffectiveEventLlmConfig {
  configured: boolean;
  source: 'db' | 'env' | 'none';
  provider: EventLlmProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export function getEffectiveEventLlmConfig(): EffectiveEventLlmConfig {
  const stored = getStoredEventLlmSettings();
  if (stored && stored.apiKey) {
    const def = PROVIDER_DEFAULTS[stored.provider] || PROVIDER_DEFAULTS.deepseek;
    const baseUrl = stored.baseUrl || def.baseUrl;
    const model = stored.model || def.model;
    return {
      configured: Boolean(stored.apiKey && baseUrl),
      source: 'db',
      provider: stored.provider,
      apiKey: stored.apiKey,
      baseUrl,
      model,
    };
  }
  if (config.eventLlmConfigured && config.eventLlmApiKey) {
    const provider = inferProviderFromUrl(config.eventLlmBaseUrl, config.eventLlmApiKey);
    return {
      configured: true,
      source: 'env',
      provider,
      apiKey: config.eventLlmApiKey,
      baseUrl: config.eventLlmBaseUrl,
      model: config.eventLlmModel,
    };
  }
  return {
    configured: false,
    source: 'none',
    provider: 'deepseek',
    apiKey: '',
    baseUrl: PROVIDER_DEFAULTS.deepseek.baseUrl,
    model: PROVIDER_DEFAULTS.deepseek.model,
  };
}

export function getEventLlmStatus(): EventLlmStatus {
  const eff = getEffectiveEventLlmConfig();
  return {
    configured: eff.configured,
    source: eff.source,
    provider: eff.provider,
    baseUrl: eff.baseUrl,
    model: eff.model,
    maskedKey: eff.apiKey ? maskApiKey(eff.apiKey) : null,
  };
}

export interface TelegramEntityLike {
  type: string;
  offset: number;
  length: number;
  url?: string;
}

export interface ParsedEventPost {
  title: string;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  location: string;
  statusNote: string;
  url: string;
  hasEventSignal: boolean;
  parsedBy?: 'llm' | 'local';
}

const RU_MONTHS: Array<[RegExp, number]> = [
  [/^январ[яьею]?$|^янв\.?$/i, 1],
  [/^феврал[яьею]?$|^фев\.?$/i, 2],
  [/^март[аеу]?$|^мар\.?$/i, 3],
  [/^апрел[яьею]?$|^апр\.?$/i, 4],
  [/^ма[яйею]$/i, 5],
  [/^июн[яьею]?$|^июн\.?$/i, 6],
  [/^июл[яьею]?$|^июл\.?$/i, 7],
  [/^август[аеу]?$|^авг\.?$/i, 8],
  [/^сентябр[яьею]?$|^сент?\.?$/i, 9],
  [/^октябр[яьею]?$|^окт\.?$/i, 10],
  [/^ноябр[яьею]?$|^нояб?\.?$/i, 11],
  [/^декабр[яьею]?$|^дек\.?$/i, 12],
];

const RU_MONTH_TOKEN =
  '(?:январ[яьею]?|янв\\.?|феврал[яьею]?|фев\\.?|март[аеу]?|мар\\.?|апрел[яьею]?|апр\\.?|ма[яйею]|июн[яьею]?|июн\\.?|июл[яьею]?|июл\\.?|август[аеу]?|авг\\.?|сентябр[яьею]?|сент?\\.?|октябр[яьею]?|окт\\.?|ноябр[яьею]?|нояб?\\.?|декабр[яьею]?|дек\\.?)';

const EVENT_KEYWORDS_RE =
  /(?:ивент|прогулк|сходк|фест|конвент|маркет|встреч|сбор|тусовк|вечеринк|фурр?и|фурсьют|фурь|митап|meetup|fest|(?<![a-z])con(?![a-z])|walk|выставк|ярмарк|пикник|квест|(?<![а-яё])бал(?![а-яё])|концерт|день\s+рожд|открыти[ея])/i;

const KNOWN_CITIES_RE =
  /(?<![а-яёa-z])(Москва|Москве|Москву|Санкт-Петербург[еа]?|СПб|Питер[еа]?|Новосибирск[еа]?|Екатеринбург[еа]?|Екб|Казан[ьи]|Нижн(?:ий|ем)\s+Новгород[еа]?|Челябинск[еа]?|Самар[еау]|Омск[еа]?|Ростов(?:-на-Дону)?|Уф[ае]|Красноярск[еа]?|Перм[ьи]|Воронеж[еа]?|Волгоград[еа]?|Краснодар[еа]?|Тюмен[ьи]|Саратов[еа]?|Тольятти|Ижевск[еа]?|Барнаул[еа]?|Владивосток[еа]?|Иркутск[еа]?|Ярославл[яье]|Хабаровск[еа]?|Томск[еа]?|Кемеров[оа]|Рязан[ьи]|Астрахан[ьи]|Пенз[ае]|Липецк[еа]?|Тул[ае]|Киров[еа]?|Сочи|Калининград[еа]?|Минск[еа]?|Алматы|Астан[ае]|Тбилиси|Ереван[еа]?)(?![а-яёa-z])/i;

const GREETING_ONLY_RE =
  /^(?:всем\s+привет|привет(?:\s+всем|\s+друзья|\s+ребята)?|добрый\s+(?:день|вечер|утро)|здравствуйте|друзья|ребята|внимание|анонс|важно|новости|ура|хей|приветик|доброго\s+времени\s+суток)[!.,:\s]*$/i;

function matchRuMonth(raw: string): number | null {
  const clean = raw.trim().toLowerCase();
  for (const [re, num] of RU_MONTHS) {
    if (re.test(clean)) return num;
  }
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function toYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function normalizeYear(rawYear: string | undefined, month: number, day: number, now: Date): number {
  if (rawYear) {
    const n = Number(rawYear);
    if (rawYear.length === 2) return 2000 + n;
    if (n >= 2000 && n <= 2100) return n;
  }
  const curYear = now.getFullYear();
  const candidate = new Date(Date.UTC(curYear, month - 1, day));
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = (candidate.getTime() - todayUtc) / 86_400_000;
  // If an un-yeared date is >45 days in the past (e.g. "15 января" posted in December), assume next year
  if (diffDays < -45) {
    return curYear + 1;
  }
  return curYear;
}

export function extractDatesFromText(
  text: string,
  now = new Date()
): { startDate: string | null; endDate: string | null } {
  const s = text.replace(/\u00a0/g, ' ');

  // 1. ISO date range: 2026-07-10..2026-07-12 or 2026-07-10 — 2026-07-12
  const isoRange = s.match(/(\d{4})-(\d{2})-(\d{2})\s*(?:\.\.|—|–|-|по)\s*(\d{4})-(\d{2})-(\d{2})/i);
  if (isoRange) {
    const [, y1, m1, d1, y2, m2, d2] = isoRange.map(Number);
    if (isValidYmd(y1, m1, d1) && isValidYmd(y2, m2, d2)) {
      const a = toYmd(y1, m1, d1);
      const b = toYmd(y2, m2, d2);
      return { startDate: a, endDate: b > a ? b : null };
    }
  }

  // 2. Russian month range across two months: "с 30 января по 1 февраля 2027" / "30 янв - 1 фев"
  const ruCrossRange = s.match(
    new RegExp(
      `(?:с\\s+)?(\\d{1,2})\\s+(${RU_MONTH_TOKEN})(?:\\s+(\\d{4}))?\\s*(?:—|–|-|по|\\.\\.)\\s*(\\d{1,2})\\s+(${RU_MONTH_TOKEN})(?:\\s+(\\d{4}))?`,
      'i'
    )
  );
  if (ruCrossRange) {
    const d1 = Number(ruCrossRange[1]);
    const m1 = matchRuMonth(ruCrossRange[2]);
    const d2 = Number(ruCrossRange[4]);
    const m2 = matchRuMonth(ruCrossRange[5]);
    if (m1 && m2) {
      const y1 = normalizeYear(ruCrossRange[3] || ruCrossRange[6], m1, d1, now);
      let y2 = ruCrossRange[6] ? Number(ruCrossRange[6]) : y1;
      if (!ruCrossRange[6] && m2 < m1) y2 = y1 + 1;
      if (isValidYmd(y1, m1, d1) && isValidYmd(y2, m2, d2)) {
        const a = toYmd(y1, m1, d1);
        const b = toYmd(y2, m2, d2);
        return { startDate: a, endDate: b > a ? b : null };
      }
    }
  }

  // 3. Russian month range within same month: "10–12 июля 2026" / "с 10 по 12 июля"
  const ruSameRange = s.match(
    new RegExp(
      `(?:с\\s+)?(\\d{1,2})\\s*(?:—|–|-|по)\\s*(\\d{1,2})\\s+(${RU_MONTH_TOKEN})(?:\\s+(\\d{4})(?:\\s*г(?:ода|\\.)?)?)?`,
      'i'
    )
  );
  if (ruSameRange) {
    const d1 = Number(ruSameRange[1]);
    const d2 = Number(ruSameRange[2]);
    const m = matchRuMonth(ruSameRange[3]);
    if (m && d2 >= d1) {
      const y = normalizeYear(ruSameRange[4], m, d1, now);
      if (isValidYmd(y, m, d1) && isValidYmd(y, m, d2)) {
        const a = toYmd(y, m, d1);
        const b = toYmd(y, m, d2);
        return { startDate: a, endDate: b > a ? b : null };
      }
    }
  }

  // 4. Numeric range two full/short dates: "10.07.2026 — 12.07.2026" / "30.01 - 01.02.27"
  const numCrossRange = s.match(
    /(?:с\s+)?(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\s*(?:—|–|-|по|\.\.)\s*(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?!\d)/i
  );
  if (numCrossRange) {
    const d1 = Number(numCrossRange[1]);
    const m1 = Number(numCrossRange[2]);
    const d2 = Number(numCrossRange[4]);
    const m2 = Number(numCrossRange[5]);
    const y1 = normalizeYear(numCrossRange[3] || numCrossRange[6], m1, d1, now);
    let y2 = numCrossRange[6]
      ? numCrossRange[6].length === 2
        ? 2000 + Number(numCrossRange[6])
        : Number(numCrossRange[6])
      : y1;
    if (!numCrossRange[6] && m2 < m1) y2 = y1 + 1;
    if (isValidYmd(y1, m1, d1) && isValidYmd(y2, m2, d2)) {
      const a = toYmd(y1, m1, d1);
      const b = toYmd(y2, m2, d2);
      return { startDate: a, endDate: b > a ? b : null };
    }
  }

  // 5. Numeric same-month range: "10-12.07.2026" / "10–12.07"
  const numSameRange = s.match(/(?:с\s+)?(\d{1,2})\s*(?:—|–|-)\s*(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?!\d)/i);
  if (numSameRange) {
    const d1 = Number(numSameRange[1]);
    const d2 = Number(numSameRange[2]);
    const m = Number(numSameRange[3]);
    const y = normalizeYear(numSameRange[4], m, d1, now);
    if (d2 >= d1 && isValidYmd(y, m, d1) && isValidYmd(y, m, d2)) {
      const a = toYmd(y, m, d1);
      const b = toYmd(y, m, d2);
      return { startDate: a, endDate: b > a ? b : null };
    }
  }

  // 6. Single ISO date: 2026-07-10
  const isoSingle = s.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (isoSingle) {
    const y = Number(isoSingle[1]);
    const m = Number(isoSingle[2]);
    const d = Number(isoSingle[3]);
    if (isValidYmd(y, m, d)) {
      return { startDate: toYmd(y, m, d), endDate: null };
    }
  }

  // 7. Single Russian month date: "15 января 2027" / "15 января"
  const ruSingle = s.match(
    new RegExp(`(?<!\\d)(\\d{1,2})\\s+(${RU_MONTH_TOKEN})(?:\\s+(\\d{4})(?:\\s*г(?:ода|\\.)?)?)?(?!\\d)`, 'i')
  );
  if (ruSingle) {
    const d = Number(ruSingle[1]);
    const m = matchRuMonth(ruSingle[2]);
    if (m) {
      const y = normalizeYear(ruSingle[3], m, d, now);
      if (isValidYmd(y, m, d)) {
        return { startDate: toYmd(y, m, d), endDate: null };
      }
    }
  }

  // 8. Single numeric date with year: "21.11.2026" / "21.11.26"
  const numFull = s.match(/(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{2,4})(?!\d)/);
  if (numFull) {
    const d = Number(numFull[1]);
    const m = Number(numFull[2]);
    const y = normalizeYear(numFull[3], m, d, now);
    if (isValidYmd(y, m, d)) {
      return { startDate: toYmd(y, m, d), endDate: null };
    }
  }

  // 9. Single numeric DD.MM without year (avoid matching decimal numbers like 1.5 or 3.14 by requiring 2-digit month 01-12)
  const numShort = s.match(/(?<![\d.,])(\d{1,2})\.(0[1-9]|1[0-2])(?![\d.])/);
  if (numShort) {
    const d = Number(numShort[1]);
    const m = Number(numShort[2]);
    const y = normalizeYear(undefined, m, d, now);
    if (isValidYmd(y, m, d)) {
      return { startDate: toYmd(y, m, d), endDate: null };
    }
  }

  return { startDate: null, endDate: null };
}

function stripDecorations(line: string): string {
  return line
    .replace(/[*_`~]/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/t\.me\/\S+/gi, '')
    .replace(/#[a-zA-Zа-яА-ЯёЁ0-9_]+/g, '')
    .replace(/^[\s•·▪▸►▶—–\-|№:.,!?/\\()[\]{}"'«»\p{Extended_Pictographic}\uFE0F\u200D]+/gu, '')
    .replace(/[\s•·▪—–\-|]+$/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractUrl(text: string, entities?: TelegramEntityLike[], fallbackUrl?: string): string {
  const candidates: string[] = [];

  if (entities && entities.length > 0) {
    for (const ent of entities) {
      if (ent.type === 'text_link' && ent.url && /^https?:\/\//i.test(ent.url)) {
        candidates.push(ent.url.trim());
      } else if (ent.type === 'url') {
        const raw = text.slice(ent.offset, ent.offset + ent.length).trim();
        if (raw) candidates.push(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      }
    }
  }

  const regexMatches = text.match(/https?:\/\/[^\s<>()]+|(?<![@\w])t\.me\/[a-zA-Z0-9_/+?=-]+/gi) || [];
  for (const m of regexMatches) {
    const clean = m.replace(/[.,!?;:)\]]+$/, '');
    candidates.push(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
  }

  const unique = Array.from(new Set(candidates));
  // Prefer an explicit link in the post text; if none, fall back to the forwarded channel post permalink
  if (unique.length > 0) return unique[0].slice(0, 300);
  if (fallbackUrl) return fallbackUrl.slice(0, 300);
  return '';
}

function extractLocation(lines: string[], fullText: string): string {
  const labelRe =
    /^(?:[\s\p{Extended_Pictographic}\uFE0F\u200D•·▪▸►\-—–*_]*)(?:где|место(?:\s+проведения|\s+встречи|\s+сбора)?|локация|адрес|площадка|город|метро|точка\s+сбора)\s*[:—–-]\s*(.+)$/iu;
  for (const rawLine of lines) {
    const m = rawLine.match(labelRe);
    if (m && m[1]) {
      const cleaned = stripDecorations(m[1]).slice(0, 120);
      if (cleaned.length >= 2) return cleaned;
    }
  }

  // Lines starting with pin/map/metro emoji
  const pinRe = /^[\s*_]*(?:📍|🗺️?|📌|🏛️?|🚇|🏙️?)\s*(.+)$/u;
  for (const rawLine of lines) {
    const m = rawLine.match(pinRe);
    if (m && m[1]) {
      const cleaned = stripDecorations(m[1]).slice(0, 120);
      if (cleaned.length >= 2 && !/^\d{1,2}[:.]\d{2}/.test(cleaned)) return cleaned;
    }
  }

  // Inline "м. <Станция>" or "парк <Название>" or known city
  const metroMatch = fullText.match(/(?:м\.|метро)\s+([А-ЯЁA-Z][а-яёА-ЯЁa-zA-Z0-9\s-]{2,32})/i);
  const parkMatch = fullText.match(/(?:в\s+)?(парк[аеу]?\s+[А-ЯЁ0-9][а-яёА-ЯЁ0-9\s-]{2,36})/i);
  const cityMatch = fullText.match(KNOWN_CITIES_RE);

  const parts: string[] = [];
  if (cityMatch) parts.push(normalizeCityName(cityMatch[1]));
  if (parkMatch) {
    const p = stripDecorations(parkMatch[1]);
    if (p && !parts.some((x) => p.toLowerCase().includes(x.toLowerCase()))) parts.push(p);
  } else if (metroMatch) {
    const st = stripDecorations(metroMatch[1]).split(/[.,!?\n]/)[0].trim();
    if (st) parts.push(`м. ${st}`);
  }
  return parts.join(', ').slice(0, 120);
}

function normalizeCityName(raw: string): string {
  const low = raw.toLowerCase();
  if (low.startsWith('москв')) return 'Москва';
  if (low.startsWith('санкт-петербург') || low === 'спб' || low.startsWith('питер')) return 'Санкт-Петербург';
  if (low.startsWith('екатеринбург') || low === 'екб') return 'Екатеринбург';
  if (low.startsWith('новосибирск')) return 'Новосибирск';
  if (low.startsWith('казан')) return 'Казань';
  if (low.startsWith('нижн')) return 'Нижний Новгород';
  if (low.startsWith('самар')) return 'Самара';
  if (low.startsWith('ростов')) return 'Ростов-на-Дону';
  if (low.startsWith('краснодар')) return 'Краснодар';
  if (low.startsWith('минск')) return 'Минск';
  return raw;
}

function extractTimeNote(text: string): string {
  const range = text.match(/(?:с\s+|в\s+|время\s*[:—–-]\s*)?(\d{1,2}:\d{2})\s*(?:—|–|-|до)\s*(\d{1,2}:\d{2})/i);
  if (range) return `${range[1]}–${range[2]}`;
  const single = text.match(/(?:начало|сбор|старт|время|в)\s*[:—–-]?\s*(\d{1,2}:\d{2})/i);
  if (single) return `Начало в ${single[1]}`;
  return '';
}

function isPureMetaLine(clean: string): boolean {
  if (!clean) return true;
  if (GREETING_ONLY_RE.test(clean)) return true;
  if (/^(?:где|место(?:\s+проведения|\s+встречи|\s+сбора)?|локация|адрес|площадка|город|метро|когда|дата|время|начало|сбор|вход|билеты|цена|ссылка|чат|канал|регистрация|подробности)\s*[:—–-]/i.test(clean)) {
    return true;
  }
  // Line that is mostly just a date or time
  const withoutDates = clean
    .replace(/\d{4}-\d{2}-\d{2}/g, '')
    .replace(/\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?/g, '')
    .replace(/\d{1,2}:\d{2}/g, '')
    .replace(new RegExp(RU_MONTH_TOKEN, 'gi'), '')
    .replace(/[\s.,—–\-/()сСпПоОвВгГод]+/g, '');
  if (withoutDates.length < 3) return true;
  return false;
}

function extractTitle(lines: string[], startDate: string | null, location: string): string {
  // 1. Explicit title label
  const titleLabelRe =
    /^(?:[\s\p{Extended_Pictographic}\uFE0F\u200D•·▪\-—–*_]*)(?:название|ивент|мероприятие|событие|фестиваль|прогулка)\s*[:—–-]\s*(.+)$/iu;
  for (const raw of lines) {
    const m = raw.match(titleLabelRe);
    if (m && m[1]) {
      const cleaned = stripDecorations(m[1]);
      if (cleaned.length >= 2) return clipTitle(cleaned);
    }
  }

  // 2. First meaningful headline line
  for (const raw of lines) {
    const cleaned = stripDecorations(raw);
    if (isPureMetaLine(cleaned)) continue;
    // If line has a leading date like "21.11.26 Прогулка Солнцево", strip the leading date for a cleaner title
    const withoutLeadDate = cleaned
      .replace(/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?)\s*[—–\-|:]?\s*/i, '')
      .trim();
    const candidate = withoutLeadDate.length >= 3 ? withoutLeadDate : cleaned;
    return clipTitle(candidate);
  }

  if (location) return clipTitle(`Встреча: ${location}`);
  if (startDate) return `Ивент ${startDate}`;
  return 'Новый ивент';
}

function clipTitle(raw: string, maxLen = 88): string {
  const clean = raw.replace(/^["«']+|["»']+$/g, '').trim();
  if (clean.length <= maxLen) return clean;
  // Prefer stopping at first sentence boundary if reasonable
  const sent = clean.match(/^(.{12,85}?)[.!?](?:\s|$)/);
  if (sent) return sent[1].trim();
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function parseEventPost(
  rawText: string,
  options?: {
    entities?: TelegramEntityLike[];
    fallbackUrl?: string;
    now?: Date;
  }
): ParsedEventPost {
  const now = options?.now ?? new Date();
  const text = (rawText || '').trim();

  // Support explicit pipe format first: "2026-07-10 | Название | Город | Заметка"
  const firstLineOnly = text.split(/\r?\n/).length === 1 && text.includes('|');
  if (firstLineOnly) {
    const parts = text.split('|').map((s) => s.trim());
    if (parts.length >= 2) {
      const dates = extractDatesFromText(parts[0], now);
      if (dates.startDate && parts[1]) {
        return {
          title: clipTitle(parts[1]),
          startDate: dates.startDate,
          endDate: dates.endDate,
          location: (parts[2] || '').slice(0, 120),
          statusNote: (parts[3] || '').slice(0, 180),
          url: extractUrl(text, options?.entities, options?.fallbackUrl),
          hasEventSignal: true,
        };
      }
    }
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const { startDate, endDate } = extractDatesFromText(text, now);
  const location = extractLocation(lines, text);
  const url = extractUrl(text, options?.entities, options?.fallbackUrl);
  const title = extractTitle(lines, startDate, location);
  const timeNote = extractTimeNote(text);

  const hasKeyword = EVENT_KEYWORDS_RE.test(text);
  const hasExplicitField = /(?:^|\n)\s*(?:[\p{Extended_Pictographic}\uFE0F\u200D*_]*\s*)?(?:где|когда|дата|место|локация|адрес|начало|сбор)\s*[:—–-]/iu.test(text);
  const hasEventSignal = Boolean(
    startDate && (hasKeyword || hasExplicitField || Boolean(location) || lines.length >= 2)
  );

  return {
    title,
    startDate,
    endDate,
    location,
    statusNote: timeNote.slice(0, 160),
    url,
    hasEventSignal,
    parsedBy: 'local',
  };
}

function sanitizeIsoYmd(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return isValidYmd(y, mo, d) ? toYmd(y, mo, d) : null;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function parseEventPostWithLlm(
  rawText: string,
  options?: {
    entities?: TelegramEntityLike[];
    fallbackUrl?: string;
    now?: Date;
  }
): Promise<ParsedEventPost | null> {
  const llmCfg = getEffectiveEventLlmConfig();
  if (!llmCfg.configured) return null;
  const text = (rawText || '').trim();
  if (!text) return null;

  const now = options?.now ?? new Date();
  const todayStr = toYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const weekdays = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const weekday = weekdays[now.getDay()];

  const extraLinks: string[] = [];
  if (options?.entities) {
    for (const ent of options.entities) {
      if (ent.type === 'text_link' && ent.url) extraLinks.push(ent.url);
    }
  }
  if (options?.fallbackUrl) extraLinks.push(options.fallbackUrl);

  const systemPrompt = [
    'Ты парсер постов-анонсов мероприятий (сходок, прогулок, фестивалей, маркетов) из Telegram.',
    `Сегодня: ${todayStr} (${weekday}).`,
    'Извлеки из текста поста данные и верни ТОЛЬКО валидный JSON без пояснений:',
    '{',
    '  "isEvent": true/false,',
    '  "title": "короткое чистое название ивента без эмодзи, хештегов и приветствий (до 85 символов)",',
    '  "startDate": "YYYY-MM-DD или null (если дата относительная вроде \'в эту субботу\' или \'15 января\' — вычисли точную дату от сегодняшней)",',
    '  "endDate": "YYYY-MM-DD или null (только если ивент идёт несколько дней)",',
    '  "location": "город и место/метро/парк (до 120 символов) или пустая строка",',
    '  "statusNote": "кратко время сбора и важные детали (до 140 символов) или пустая строка",',
    '  "url": "главная ссылка на анонс/регистрацию или пустая строка"',
    '}',
    'Если текст — обычная переписка или подпись к фото без анонса мероприятия, верни {"isEvent": false}.',
  ].join('\n');

  const userContent = [
    text.slice(0, 3500),
    extraLinks.length > 0 ? `\nСсылки из поста/канала:\n${Array.from(new Set(extraLinks)).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const endpoint = `${llmCfg.baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llmCfg.apiKey}`,
    };
    if (llmCfg.baseUrl.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = config.publicUrl;
      headers['X-Title'] = 'fyr-gallery-bot';
    }

    const buildBody = (withJsonFormat: boolean) =>
      JSON.stringify({
        model: llmCfg.model,
        temperature: 0,
        max_tokens: 340,
        ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      });

    let res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: buildBody(true),
    });

    // Some OpenRouter/free models reject response_format=json_object with HTTP 400 — retry once without it
    if (res.status === 400) {
      res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: buildBody(false),
      });
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.warn(`[event-parser] LLM HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;

    const obj = extractJsonObject(content);
    if (!obj) return null;

    const isEvent = Boolean(obj.isEvent);
    const startDate = sanitizeIsoYmd(obj.startDate);
    const rawEnd = sanitizeIsoYmd(obj.endDate);
    const endDate = startDate && rawEnd && rawEnd > startDate ? rawEnd : null;
    const rawTitle = typeof obj.title === 'string' ? stripDecorations(obj.title) : '';
    const rawLocation = typeof obj.location === 'string' ? stripDecorations(obj.location).slice(0, 120) : '';
    const rawNote = typeof obj.statusNote === 'string' ? obj.statusNote.trim().slice(0, 160) : '';
    const rawUrl = typeof obj.url === 'string' ? obj.url.trim() : '';
    const cleanUrl = /^https?:\/\//i.test(rawUrl)
      ? rawUrl.slice(0, 300)
      : extractUrl(text, options?.entities, options?.fallbackUrl);

    return {
      title: rawTitle ? clipTitle(rawTitle) : rawLocation ? clipTitle(`Встреча: ${rawLocation}`) : startDate ? `Ивент ${startDate}` : 'Новый ивент',
      startDate,
      endDate,
      location: rawLocation,
      statusNote: rawNote,
      url: cleanUrl,
      hasEventSignal: isEvent,
      parsedBy: 'llm',
    };
  } catch (err) {
    console.warn('[event-parser] LLM parse failed, falling back to local parser:', err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function testEventLlmConnection(): Promise<{
  ok: boolean;
  model: string;
  latencyMs: number;
  sampleTitle?: string;
  sampleDate?: string | null;
  error?: string;
}> {
  const llmCfg = getEffectiveEventLlmConfig();
  if (!llmCfg.configured) {
    return { ok: false, model: llmCfg.model, latencyMs: 0, error: 'API-ключ не настроен' };
  }
  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const endpoint = `${llmCfg.baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llmCfg.apiKey}`,
    };
    if (llmCfg.baseUrl.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = config.publicUrl;
      headers['X-Title'] = 'fyr-gallery-bot';
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        model: llmCfg.model,
        temperature: 0,
        max_tokens: 120,
        messages: [
          {
            role: 'system',
            content: 'Верни только JSON вида {"title": "...", "startDate": "YYYY-MM-DD"}.',
          },
          {
            role: 'user',
            content: 'Зимняя прогулка в парке Сокольники, 15 января 2027 в 14:00, Москва',
          },
        ],
      }),
    });
    const latencyMs = Date.now() - t0;
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        model: llmCfg.model,
        latencyMs,
        error: `HTTP ${res.status}: ${errText.slice(0, 180) || res.statusText}`,
      };
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data?.choices?.[0]?.message?.content || '';
    const obj = extractJsonObject(content);
    return {
      ok: true,
      model: llmCfg.model,
      latencyMs,
      sampleTitle: typeof obj?.title === 'string' ? obj.title : undefined,
      sampleDate: typeof obj?.startDate === 'string' ? obj.startDate : null,
    };
  } catch (err) {
    return {
      ok: false,
      model: llmCfg.model,
      latencyMs: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function parseEventPostSmart(
  rawText: string,
  options?: {
    entities?: TelegramEntityLike[];
    fallbackUrl?: string;
    now?: Date;
    allowLlm?: boolean;
  }
): Promise<ParsedEventPost> {
  const local = parseEventPost(rawText, options);
  const text = (rawText || '').trim();
  const isPipeManual = text.split(/\r?\n/).length === 1 && text.includes('|') && Boolean(local.startDate);

  if (options?.allowLlm !== false && getEffectiveEventLlmConfig().configured && !isPipeManual) {
    const llm = await parseEventPostWithLlm(rawText, options);
    if (llm) {
      return {
        ...llm,
        // Keep local extracted values as fallback if LLM left a field empty
        startDate: llm.startDate ?? local.startDate,
        endDate: llm.endDate ?? (llm.startDate && local.endDate && local.endDate > llm.startDate ? local.endDate : null),
        location: llm.location || local.location,
        url: llm.url || local.url,
        statusNote: llm.statusNote || local.statusNote,
      };
    }
  }

  return local;
}

export async function geocodeLocationSoft(location: string): Promise<{ lat: number; lng: number } | null> {
  const clean = location.trim();
  if (clean.length < 3) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=ru&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'fyr-gallery-bot/1.0 (https://github.com/gravitymm/fyr)',
      },
    });
    if (!res.ok) return null;
    const arr = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const lat = Number(arr[0].lat);
    const lng = Number(arr[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
