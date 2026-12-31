import { findFlightNumber } from '../airlines';
import { findCity, isAirport } from '../airports';
import { findDates, type DateContext } from '../dates';
import type { Draft, Source } from '../types';

export interface Route { from: string; to: string; index: number; end: number; check?: string; toOptions?: string[]; loose?: boolean }

const CALENDAR_WORDS = new Set(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']);
const pairOk = (a: string, b: string) =>
  a !== b && isAirport(a) && isAirport(b) && !(CALENDAR_WORDS.has(a) && CALENDAR_WORDS.has(b));

const ARROW = /\b([A-Z]{3})\b\)?\s*(→|➔|➝|⟶|✈️?|🛫|-+>|=>|>|–|—|-|\/|to\b|TO\b)\s*\(?([A-Z]{3})\b/gu;
const TIMED = /\b([A-Z]{3})\b[^A-Za-z0-9]{0,12}\d{1,2}:\d{2}\s*(?:[AaPp]\.?[Mm]\.?)?[\s\S]{0,60}?\b([A-Z]{3})\b[^A-Za-z0-9]{0,12}\d{1,2}:\d{2}/g;
const PAREN = /\(([A-Z]{3})(?:\s*[/-]\s*[^)]{0,40})?\)/g;

/** Every origin and destination pair in the text, in order. */
export function findRoutes(text: string): Route[] {
  const out: Route[] = [];
  const add = (r: Route) => {
    if (!out.some((o) => r.index < o.end && r.end > o.index)) out.push(r);
  };
  ARROW.lastIndex = 0;
  for (let m = ARROW.exec(text); m; m = ARROW.exec(text)) {
    if (pairOk(m[1], m[3])) add({ from: m[1], to: m[3], index: m.index, end: m.index + m[0].length, loose: /^[-–—/>]$/.test(m[2]) });
    // Step back so ATL-DFW-LAX yields both legs.
    ARROW.lastIndex = m.index + m[0].length - 3;
    if (out.length && out[out.length - 1].end > ARROW.lastIndex) out[out.length - 1].end = ARROW.lastIndex;
  }
  const parens = [...text.matchAll(PAREN)].filter((m) => isAirport(m[1]));
  for (let i = 0; i + 1 < parens.length; i++) {
    const a = parens[i], b = parens[i + 1];
    if (b.index - a.index > 300 || !pairOk(a[1], b[1])) continue;
    add({ from: a[1], to: b[1], index: a.index, end: b.index + b[0].length });
    i++;
  }
  for (const m of text.matchAll(TIMED)) if (pairOk(m[1], m[2])) add({ from: m[1], to: m[2], index: m.index, end: m.index + m[0].length });
  if (!out.length) {
    const m = /\bfrom ([\p{L} .'-]{3,40}?) to ([\p{L} .'-]{3,40}?)(?=[,.;:()\n\d]| on | at |$)/iu.exec(text);
    const from = m && findCity(m[1]);
    const to = m && findCity(m[2]);
    if (from && to && from.iata !== to.iata) {
      add({ from: from.iata, to: to.iata, index: m.index, end: m.index + m[0].length, toOptions: to.options,
        check: from.sure && to.sure ? undefined : 'Check the airports' });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

export const TAIL = /\b(?:tail(?: number| no\.?)?|registration|reg\.?|aircraft reg(?:istration)?)[\s:#]*([A-Z0-9]{1,3}-?[A-Z0-9]{2,5})\b/i;

interface Options extends DateContext {
  source: Source;
  /** Emails mention many routes that are not bookings, so also ask for a flight number. */
  needsFlightNumber?: boolean;
}

/** Reads flights out of free text by pairing each route with the closest date and flight number. */
export function readText(text: string, opts: Options): Draft[] {
  const routes = findRoutes(text);
  const dates = findDates(text, opts);
  return routes.flatMap((r, i): Draft[] => {
    const prevEnd = routes[i - 1]?.end ?? 0;
    const nextStart = routes[i + 1]?.index ?? text.length;
    const lineStart = text.lastIndexOf('\n', r.index) + 1;
    const lineEndAt = text.indexOf('\n', r.end);
    const lineEnd = lineEndAt < 0 ? text.length : lineEndAt;

    const sameLine = dates.find((d) => d.index >= lineStart && d.end <= lineEnd);
    const before = dates.filter((d) => d.end <= r.index && r.index - d.end < 500).pop();
    const after = dates.find((d) => d.index >= r.index && d.index - r.end < 300 && d.index < nextStart);
    const beforeIsOurs = before && before.index >= prevEnd;
    const date = sameLine ?? (beforeIsOurs ? before : after ?? before);

    const line = text.slice(lineStart, lineEnd);
    const flight = (routes.filter((o) => o.index >= lineStart && o.index < lineEnd).length === 1 ? findFlightNumber(line) : undefined)
      ?? findFlightNumber(text.slice(Math.max(prevEnd, r.index - 400), r.index))
      ?? findFlightNumber(text.slice(r.index, Math.min(nextStart, r.end + 300)));
    if (opts.needsFlightNumber && !flight) return [];
    if (!date && !flight) return [];
    if (r.loose && !flight && !/fl(y|ight|ew)/i.test(line) && !sameLine) return [];
    return [{
      date: date?.date ?? '', from: r.from, to: r.to, airline: flight?.airline, number: flight?.number,
      tail: TAIL.exec(text.slice(r.index, Math.min(nextStart, r.end + 300)))?.[1]?.toUpperCase(),
      source: opts.source, toOptions: r.toOptions, check: date ? r.check : 'Add the date',
    }];
  });
}
