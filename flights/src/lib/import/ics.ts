import { findFlightNumber } from '../airlines';
import { findCity, getAirport, parseAirportCode } from '../airports';
import type { Draft, ImportResult } from '../types';
import { findRoutes, TAIL } from './text';

interface Prop { value: string; params: string }
type Event = Map<string, Prop>;

export function parseEvents(ics: string): Event[] {
  const events: Event[] = [];
  let current: Event | undefined;
  let nested = 0;
  for (const line of ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') { current = new Map(); nested = 0; continue; }
    if (!current) continue;
    if (line === 'END:VEVENT') { events.push(current); current = undefined; continue; }
    if (line.startsWith('BEGIN:')) { nested++; continue; }
    if (line.startsWith('END:')) { nested--; continue; }
    if (nested) continue;
    const m = /^([A-Za-z-]+)((?:;[^:";]+(?:=(?:"[^"]*"|[^;:"]*))?)*):(.*)$/.exec(line);
    if (m) current.set(m[1].toUpperCase(), {
      params: m[2],
      value: m[3].replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c)),
    });
  }
  return events;
}

/** Local date and time at the departure airport. UTC times are shifted using longitude, which is close enough for the day. */
export function localStart(start: Prop, from: string): { date: string; time?: string } | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/.exec(start.value);
  if (!m) return undefined;
  if (!m[4]) return { date: `${m[1]}-${m[2]}-${m[3]}` };
  if (!m[6]) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
  const offset = Math.round((getAirport(from)?.lon ?? 0) / 15);
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + offset, +m[5])).toISOString();
  return { date: t.slice(0, 10), time: t.slice(11, 16) };
}

const SIGNAL = /\bfl(ight|y|ying|t)\b|✈|🛫|\bdeparts?\b|boarding|airlines?\b|airways\b/i;

export function readIcs(ics: string): ImportResult {
  const result: ImportResult = { drafts: [], canceled: 0, problems: [] };
  for (const event of parseEvents(ics)) {
    const get = (k: string) => event.get(k)?.value ?? '';
    const summary = get('SUMMARY'), location = get('LOCATION'), description = get('DESCRIPTION');
    const start = event.get('DTSTART');
    if (!start) continue;
    const all = `${summary}\n${location}\n${description}`;
    const number = findFlightNumber(summary) ?? (SIGNAL.test(all) ? findFlightNumber(all) : undefined);
    const signal = !!number || SIGNAL.test(summary);

    let route: Pick<Draft, 'from' | 'to' | 'check' | 'toOptions'> | undefined;
    const direct = findRoutes(summary)[0] ?? findRoutes(location)[0] ?? (signal ? findRoutes(description)[0] : undefined);
    if (direct && (signal || !direct.loose)) {
      route = { from: direct.from, to: direct.to, toOptions: direct.toOptions, check: direct.check ?? (signal ? undefined : 'Is this a flight?') };
    } else {
      // Google Calendar: "Flight to Los Angeles (DL 1234)" with the location "Atlanta ATL".
      const m = /\bflight to ([^(\n]+?)\s*(?:\(|$|\n)/i.exec(summary);
      const from = m && parseAirportCode(location);
      const code = m && parseAirportCode(m[1]);
      const city = m && !code ? findCity(m[1]) : undefined;
      const to = code ?? city?.iata;
      if (from && to && from !== to) route = { from, to, toOptions: city?.options, check: city && !city.sure ? 'Check the destination airport' : undefined };
      else if (m && number) result.problems.push(summary);
    }
    if (!route) continue;
    if (/cancell?ed/i.test(get('STATUS')) || /^\W*cancell?ed\b/i.test(summary)) { result.canceled++; continue; }
    const when = localStart(start, route.from);
    if (!when) continue;
    result.drafts.push({ ...route, ...when, airline: number?.airline, number: number?.number, source: 'calendar',
      tail: TAIL.exec(description)?.[1]?.toUpperCase() });
  }
  return result;
}
