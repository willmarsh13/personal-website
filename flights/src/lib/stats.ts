import { airlineName } from './airlines';
import { getAirport, shortCity } from './airports';
import type { Airport, Flight, Units } from './types';

const EARTH_RADIUS_KM = 6371.0088;
/** Equatorial circumference, the usual reference for "around the Earth". */
export const EARTH_AROUND_KM = 40075.017;
const KM_PER_MILE = 1.609344;
const rad = Math.PI / 180;

export function distanceKm(a: Airport, b: Airport) {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface Leg { flight: Flight; from: Airport; to: Airport; km: number }
export interface Top { label: string; detail?: string; count: number }

export interface Stats {
  legs: Leg[];
  km: number;
  laps: number;
  longest: Leg;
  shortest: Leg;
  airports: number;
  countries: number;
  topAirport: Top;
  topAirline?: Top;
  /** Only set when one aircraft was flown at least twice. */
  topTail?: Top;
}

function top(values: (string | undefined)[]): { key: string; count: number } | undefined {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: { key: string; count: number } | undefined;
  for (const [key, count] of counts) if (!best || count > best.count) best = { key, count };
  return best;
}

export function getStats(flights: Flight[]): Stats | undefined {
  const legs = flights.map((flight): Leg => {
    const from = getAirport(flight.from)!, to = getAirport(flight.to)!;
    return { flight, from, to, km: distanceKm(from, to) };
  });
  if (!legs.length) return undefined;
  const km = legs.reduce((sum, l) => sum + l.km, 0);
  const airport = top(legs.flatMap((l) => [l.from.iata, l.to.iata]))!;
  const airline = top(flights.map((f) => f.airline));
  const tail = top(flights.map((f) => f.tail));
  return {
    legs, km, laps: km / EARTH_AROUND_KM,
    longest: legs.reduce((a, b) => (b.km > a.km ? b : a)),
    shortest: legs.reduce((a, b) => (b.km < a.km ? b : a)),
    airports: new Set(legs.flatMap((l) => [l.from.iata, l.to.iata])).size,
    countries: new Set(legs.flatMap((l) => [l.from.country, l.to.country])).size,
    topAirport: { label: airport.key, detail: shortCity(getAirport(airport.key)!), count: airport.count },
    topAirline: airline && { label: airlineName(airline.key)!, count: airline.count },
    topTail: tail && tail.count > 1 ? { label: tail.key, count: tail.count } : undefined,
  };
}

const whole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
export const formatCount = (n: number) => whole.format(n);
export const formatDistance = (km: number, units: Units) => whole.format(units === 'mi' ? km / KM_PER_MILE : km);
export const unitName = (units: Units) => (units === 'mi' ? 'miles' : 'kilometers');
/** 1.9, 12, 0.4 */
export const formatLaps = (laps: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: laps < 10 ? 1 : 0, minimumFractionDigits: laps < 10 ? 1 : 0 }).format(laps);
/** Reads naturally for a weekend of flights as well as a year of them. */
export const formatAround = (laps: number) => (laps >= 1 ? `${formatLaps(laps)} times`
  : new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: laps < 0.1 ? 1 : 0 }).format(laps));
export const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;
export const defaultUnits = (locale = navigator.language): Units => (/-(US|GB|LR|MM)$/i.test(locale) ? 'mi' : 'km');
