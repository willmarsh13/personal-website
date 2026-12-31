import type { Airport } from './types';

type Row = [string, string, string, string, string, number, number, number];

let byIata = new Map<string, Airport>();
let byIcao = new Map<string, Airport>();
let byCity = new Map<string, Airport[]>();
let loading: Promise<void> | undefined;

/** The airport to assume when a city has several and nothing else settles it. */
const PRIMARY: Record<string, string> = {
  london: 'LHR', 'new york': 'JFK', 'new york city': 'JFK', chicago: 'ORD', paris: 'CDG', houston: 'IAH',
  dallas: 'DFW', 'dallas fort worth': 'DFW', washington: 'DCA', 'washington dc': 'DCA', tokyo: 'HND', osaka: 'KIX',
  seoul: 'ICN', milan: 'MXP', rome: 'FCO', 'sao paulo': 'GRU', 'rio de janeiro': 'GIG', 'buenos aires': 'EZE',
  istanbul: 'IST', bangkok: 'BKK', shanghai: 'PVG', beijing: 'PEK', dubai: 'DXB', toronto: 'YYZ', montreal: 'YUL',
  detroit: 'DTW', stockholm: 'ARN', moscow: 'SVO', brussels: 'BRU', jakarta: 'CGK', taipei: 'TPE', orlando: 'MCO',
  miami: 'MIA', phoenix: 'PHX', 'san francisco': 'SFO', 'los angeles': 'LAX', 'las vegas': 'LAS', oslo: 'OSL',
  glasgow: 'GLA', belfast: 'BFS', 'mexico city': 'MEX', kolkata: 'CCU', melbourne: 'MEL', sydney: 'SYD', newark: 'EWR',
};
const SHARED = new Set(['london', 'new york', 'new york city', 'chicago', 'paris', 'houston', 'dallas', 'washington',
  'washington dc', 'tokyo', 'osaka', 'seoul', 'milan', 'rome', 'sao paulo', 'rio de janeiro', 'buenos aires',
  'istanbul', 'bangkok', 'shanghai', 'beijing', 'dubai', 'toronto', 'stockholm', 'moscow', 'brussels', 'taipei',
  'orlando', 'belfast', 'mexico city', 'melbourne']);

export const cityKey = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\(.*?\)/g, ' ').split(/[,/]/)[0].replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function loadAirports(): Promise<void> {
  loading ??= import('../data/airports.json').then((mod) => {
    for (const r of mod.default as unknown as Row[]) {
      const a: Airport = { iata: r[0], icao: r[1], name: r[2], city: r[3], country: r[4], lat: r[5], lon: r[6], score: r[7] };
      byIata.set(a.iata, a);
      if (a.icao) byIcao.set(a.icao, a);
      const key = cityKey(a.city);
      if (key) byCity.set(key, [...(byCity.get(key) ?? []), a]);
    }
    for (const list of byCity.values()) list.sort((a, b) => b.score - a.score);
  });
  return loading;
}

export const getAirport = (iata?: string) => (iata ? byIata.get(iata) : undefined);
export const isAirport = (code: string) => byIata.has(code);

/** Display name for a city, without the qualifiers in the source data. */
export const shortCity = (a: Airport) => a.city.replace(/\s*\(.*?\)/g, '').split(/[,/]/)[0].trim() || a.name;

/** Reads ATL, KATL, "Atlanta (ATL/KATL)" or "Atlanta ATL". */
export function parseAirportCode(value?: string): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  const up = v.toUpperCase();
  if (/^[A-Z]{3}$/.test(up) && byIata.has(up)) return up;
  if (/^[A-Z]{4}$/.test(up) && byIcao.has(up)) return byIcao.get(up)!.iata;
  const paren = /\(([A-Z]{3})(?:\s*\/\s*[A-Z]{4})?\)/.exec(v);
  if (paren && byIata.has(paren[1])) return paren[1];
  const edge = /^([A-Z]{3})\b|\b([A-Z]{3})$/.exec(v);
  const code = edge?.[1] ?? edge?.[2];
  return code && byIata.has(code) ? code : undefined;
}

export interface CityMatch { iata: string; sure: boolean; options: string[] }

export function findCity(value: string): CityMatch | undefined {
  const key = cityKey(value);
  if (!key) return undefined;
  const list = byCity.get(key) ?? byCity.get(key.replace(/ city$/, '')) ?? [];
  const primary = PRIMARY[key];
  if (!list.length && !primary) return undefined;
  const iata = primary ?? list[0].iata;
  const rivals = list.filter((a) => a.iata !== iata && a.score >= 7);
  // The same city name in another country is also a reason to ask.
  return { iata, sure: !SHARED.has(key) && rivals.length === 0, options: [iata, ...rivals.map((a) => a.iata)] };
}

/** Matches for the airport field: codes first, then cities and names. */
export function searchAirports(query: string, limit = 6): Airport[] {
  const q = query.trim();
  if (!q) return [];
  const up = q.toUpperCase();
  const key = cityKey(q);
  const scored: [number, Airport][] = [];
  for (const a of byIata.values()) {
    let s = -1;
    if (a.iata === up) s = 100;
    else if (a.iata.startsWith(up)) s = 40;
    else if (key && cityKey(a.city).startsWith(key)) s = 60;
    else if (key.length > 2 && a.name.toLowerCase().includes(q.toLowerCase())) s = 30;
    if (s >= 0) scored.push([s + a.score, a]);
  }
  return scored.sort((x, y) => y[0] - x[0]).slice(0, limit).map((x) => x[1]);
}
