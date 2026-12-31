import { getAirport } from './airports';
import type { Draft, Flight, Source } from './types';

const TRUST: Record<Source, number> = { manual: 6, csv: 5, email: 4, calendar: 3, assistant: 2, text: 1, sample: 0 };
const DAY = 864e5;

let next = 0;
const newId = () => `${Date.now().toString(36)}-${(next++).toString(36)}`;

const sameFlight = (a: Draft, b: Draft) => {
  if (a.from !== b.from || a.to !== b.to) return false;
  const numbered = !!a.number && !!b.number;
  if (numbered && a.number !== b.number) return false;
  if (!a.date || !b.date) return numbered;
  const gap = Math.abs(Date.parse(a.date) - Date.parse(b.date));
  // A one day gap with the same number is the same flight read in two time zones.
  return gap === 0 || (numbered && gap <= DAY && a.source !== b.source);
};

/** Where only a city was known, use the airport the next flight leaves from. */
export function settleDestinations<T extends Draft>(list: T[]): T[] {
  const sorted = sortFlights(list);
  return sorted.map((f, i) => {
    const after = sorted[i + 1];
    if (!f.toOptions || f.toOptions.length < 2 || !after || !f.toOptions.includes(after.from)) return f;
    return { ...f, to: after.from, toOptions: undefined, check: undefined };
  });
}

export function sortFlights<T extends Draft>(list: T[]): T[] {
  const sorted = [...list].sort((a, b) =>
    (a.date || '9').localeCompare(b.date || '9') || (a.time && b.time ? a.time.localeCompare(b.time) : 0));
  // Within a day without times, put connecting legs in order.
  for (let i = 0; i < sorted.length; i++) {
    let end = i;
    while (end + 1 < sorted.length && sorted[end + 1].date === sorted[i].date) end++;
    const day = sorted.slice(i, end + 1);
    if (day.length > 1 && day.some((f) => !f.time)) {
      const ordered: T[] = [];
      let at = sorted[i - 1]?.to;
      while (day.length) {
        let k = day.findIndex((f) => f.from === at);
        if (k < 0) k = day.findIndex((f) => !day.some((g) => g !== f && g.to === f.from));
        const [f] = day.splice(Math.max(k, 0), 1);
        ordered.push(f);
        at = f.to;
      }
      sorted.splice(i, ordered.length, ...ordered);
    }
    i = end;
  }
  return sorted;
}

export interface Merge { flights: Flight[]; added: number; duplicates: number }

export function mergeFlights(existing: Flight[], drafts: Draft[]): Merge {
  const flights = existing.map((f) => ({ ...f }));
  let added = 0, duplicates = 0;
  for (const draft of settleDestinations(drafts)) {
    const i = flights.findIndex((f) => sameFlight(f, draft));
    if (i < 0) {
      flights.push({ ...draft, id: newId(), include: true });
      added++;
      continue;
    }
    duplicates++;
    const old = flights[i];
    const [main, extra] = TRUST[draft.source] > TRUST[old.source] ? [draft, old] : [old, draft];
    flights[i] = {
      ...old, ...main, date: main.date || extra.date, time: main.time ?? extra.time, airline: main.airline ?? extra.airline,
      number: main.number ?? extra.number, tail: main.tail ?? extra.tail,
      check: main.check && extra.check ? main.check : (main.date || extra.date) ? undefined : 'Add the date',
    };
  }
  return { flights: flagClashes(sortFlights(flights)), added, duplicates };
}

const CLASH = 'Two flights on this route the same day';

/** A rebooked trip leaves two flight numbers for one journey, which is worth a look. */
function flagClashes(list: Flight[]): Flight[] {
  return list.map((f) => {
    const clash = f.date && list.some((g) => g.id !== f.id && g.date === f.date && g.from === f.from && g.to === f.to);
    if (clash) return { ...f, check: f.check ?? CLASH };
    return f.check === CLASH ? { ...f, check: undefined } : f;
  });
}

export const yearsIn = (flights: Flight[]) =>
  [...new Set(flights.filter((f) => f.date).map((f) => +f.date.slice(0, 4)))].sort((a, b) => b - a);

/** Flights that can be drawn for a year. */
export const flightsFor = (flights: Flight[], year: number) =>
  flights.filter((f) => f.include && f.date.startsWith(`${year}-`) && f.from !== f.to && getAirport(f.from) && getAirport(f.to));
