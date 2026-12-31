import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { Shape } from '../render/recap';
import { cleanName, SHARE_PATH } from './share-title';
import type { Flight, Units } from './types';

export interface Shared { name: string; year: number; units: Units; shape: Shape; flights: Flight[] }

const MAX_FLIGHTS = 1000;
const LINE = /^(\d{4})([A-Z]{3})([A-Z]{3})([A-Z0-9]{2})?(?:~([A-Z0-9-]{2,10}))?$/;

const toUrlText = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrlText = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Only what the recap draws goes in the link: day, airports, airline and plane. */
export function packFlights(flights: Flight[]): string {
  const lines = flights.map((f) => {
    const airline = /^[A-Z0-9]{2}$/.test(f.airline ?? '') ? f.airline : '';
    const tail = /^[A-Z0-9-]{2,10}$/.test(f.tail ?? '') ? `~${f.tail}` : '';
    return `${f.date.slice(5, 7)}${f.date.slice(8, 10)}${f.from}${f.to}${airline}${tail}`;
  });
  return toUrlText(deflateSync(strToU8(lines.join('\n')), { level: 9 }));
}

/** Links can be cut short or edited, so anything that does not read as a flight is dropped. */
export function unpackFlights(text: string, year: number): Flight[] {
  if (!text || text.length > 40_000) return [];
  try {
    return strFromU8(inflateSync(fromUrlText(text))).split('\n', MAX_FLIGHTS).flatMap((line, i): Flight[] => {
      const m = LINE.exec(line);
      if (!m) return [];
      const date = `${year}-${m[1].slice(0, 2)}-${m[1].slice(2)}`;
      if (Number.isNaN(Date.parse(date))) return [];
      return [{ id: `shared-${i}`, date, from: m[2], to: m[3], airline: m[4], tail: m[5], source: 'text', include: true }];
    });
  } catch {
    return [];
  }
}

/**
 * The name and year are ordinary parameters because the link preview needs them. The flights go after
 * the #, which browsers keep to themselves, so they never reach the server.
 */
export function shareUrl(s: Shared, origin = location.origin): string {
  const q = new URLSearchParams();
  const name = cleanName(s.name);
  if (name) q.set('name', name);
  q.set('year', String(s.year));
  if (s.units !== 'mi') q.set('units', s.units);
  if (s.shape !== 'vertical') q.set('shape', s.shape);
  return `${origin}${SHARE_PATH}?${q}#flights=${packFlights(s.flights)}`;
}

export function readShared(search: string, hash: string): Shared | undefined {
  const q = new URLSearchParams(search);
  const year = Number(q.get('year'));
  if (!Number.isInteger(year) || year < 1950 || year > 2100) return undefined;
  const flights = unpackFlights(new URLSearchParams(hash.replace(/^#/, '')).get('flights') ?? '', year);
  if (!flights.length) return undefined;
  const shape = q.get('shape');
  return {
    name: cleanName(q.get('name')), year, flights, units: q.get('units') === 'km' ? 'km' : 'mi',
    shape: shape === 'square' || shape === 'wide' ? shape : 'vertical',
  };
}
