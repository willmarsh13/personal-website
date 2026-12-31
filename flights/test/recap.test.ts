import { beforeAll, expect, it } from 'vitest';
import { loadAirports } from '../src/lib/airports';
import { flightsFor, mergeFlights } from '../src/lib/flights';
import { sampleFlights } from '../src/lib/sample';
import { getStats } from '../src/lib/stats';
import type { Draft } from '../src/lib/types';
import { Recap } from '../src/render/recap';

beforeAll(loadAirports);
const make = (drafts: Draft[]) => new Recap({ stats: getStats(flightsFor(mergeFlights([], drafts).flights, 2026))!, year: 2026, units: 'mi', shape: 'vertical' });
const many = (n: number): Draft[] => Array.from({ length: n }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), from: i % 2 ? 'LAX' : 'ATL', to: i % 2 ? 'ATL' : 'LAX', source: 'csv',
}));

it('flies every flight in order, one at a time', () => {
  for (const drafts of [many(1), sampleFlights(2026), many(300)]) {
    const recap = make(drafts);
    const seen: number[] = [];
    for (let t = 0; t < recap.duration; t += 0.005) {
      const now = recap.flightAt(t);
      if (now && seen.at(-1) !== now.index) seen.push(now.index);
    }
    expect(seen).toEqual(drafts.map((_, i) => i));
  }
});

it('grows with the flights but stays postable', () => {
  const lengths = [1, 5, 23, 300].map((n) => make(many(n)).duration);
  expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  expect(lengths[0]).toBeGreaterThanOrEqual(12);
  expect(lengths[3]).toBeLessThanOrEqual(60);
});
