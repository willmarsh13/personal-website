const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(y: number, m: number, d: number): string | undefined {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y > 1950 && y < 2100 ? `${y}-${pad(m)}-${pad(d)}` : undefined;
}

export interface DateContext {
  /** Dates without a year are the first match on or after this day (an email's sent date). */
  after?: string;
  /** Otherwise dates without a year fall in this one. */
  year: number;
  /** 3/4 means March 4. */
  monthFirst?: boolean;
}

function withYear(m: number, d: number, ctx: DateContext) {
  if (!ctx.after) return isoDate(ctx.year, m, d);
  const y = +ctx.after.slice(0, 4);
  // Two days of slack: check-in emails can go out late, and time zones differ.
  const floor = new Date(Date.parse(ctx.after) - 2 * 864e5).toISOString().slice(0, 10);
  const same = isoDate(y, m, d);
  return same && same >= floor ? same : isoDate(y + 1, m, d);
}

const fullYear = (s: string) => (s.length === 2 ? 2000 + +s : +s);

export interface FoundDate { date: string; index: number; end: number }

export function findDates(text: string, ctx: DateContext): FoundDate[] {
  const out: FoundDate[] = [];
  const add = (m: RegExpMatchArray, date?: string) => {
    const index = m.index!;
    const end = index + m[0].length;
    if (date && !out.some((o) => index < o.end && end > o.index)) out.push({ date, index, end });
  };
  const month = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})/g)) add(m, isoDate(+m[1], +m[2], +m[3]));
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s.-]*${MONTH}\\.?,?[\\s'-]*(\\d{4}|\\d{2}(?![\\d:]))?\\b`, 'gi')))
    add(m, m[3] ? isoDate(fullYear(m[3]), month(m[2]), +m[1]) : withYear(month(m[2]), +m[1], ctx));
  for (const m of text.matchAll(new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:\\d)(?:,?\\s+(\\d{4})\\b)?`, 'gi')))
    add(m, m[3] ? isoDate(+m[3], month(m[1]), +m[2]) : withYear(month(m[1]), +m[2], ctx));
  for (const m of text.matchAll(/\b(\d{1,2})([/.])(\d{1,2})\2(\d{4}|\d{2})\b/g)) {
    const a = +m[1], b = +m[3], y = fullYear(m[4]);
    const monthFirst = a > 12 ? false : b > 12 ? true : m[2] === '/' && ctx.monthFirst !== false;
    add(m, monthFirst ? isoDate(y, a, b) : isoDate(y, b, a));
  }
  return out.sort((x, y) => x.index - y.index);
}

export const usesMonthFirst = (locale = typeof navigator === 'undefined' ? 'en-US' : navigator.language) =>
  /-(US|PH|CA)$/i.test(locale);

export const formatDay = (date: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  date ? new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : '';
