import { expect, it } from 'vitest';
import { mergeFlights } from '../src/lib/flights';
import { assistantPrompt } from '../src/lib/prompt';
import { ASSISTANTS } from '../src/lib/assistants';
import { sampleFlights } from '../src/lib/sample';
import { readShared, shareUrl, unpackFlights } from '../src/lib/share';
import { cleanName, shareTitle } from '../src/lib/share-title';

const flights = mergeFlights([], sampleFlights(2026)).flights;

it('keeps the recap through a shared link, with flights only after the #', () => {
  const url = new URL(shareUrl({ name: ' Will ', year: 2026, units: 'km', shape: 'square', flights }, 'https://flights.willmarsh.dev'));
  expect(url.search).toBe('?name=Will&year=2026&units=km&shape=square');
  expect(url.href.length).toBeLessThan(700);
  const back = readShared(url.search, url.hash)!;
  expect(back).toMatchObject({ name: 'Will', year: 2026, units: 'km', shape: 'square' });
  const core = (f: (typeof flights)[number]) => [f.date, f.from, f.to, f.airline, f.tail];
  expect(back.flights.map(core)).toEqual(flights.map(core));
});

it('ignores broken links', () => {
  expect(unpackFlights('not-a-link', 2026)).toEqual([]);
  expect(readShared('?name=Will&year=2026', '')).toBeUndefined();
  expect(readShared('?year=abc', '#flights=x')).toBeUndefined();
});

it('titles links with a first name', () => {
  expect(shareTitle('Will', 2026)).toBe('View Will’s 2026 Flights');
  expect(shareTitle('', '2026')).toBe('View My 2026 Flights');
  expect(cleanName('<b>Zoë</b> http://x.co')).not.toMatch(/[<>/:.]/);
  expect(cleanName("Mary-Ann O'Neil")).toBe("Mary-Ann O'Neil");
});

it('keeps prefilled assistant links short enough for phones', () => {
  for (const a of ASSISTANTS) if (a.fill) expect(a.fill(assistantPrompt(2026)).length).toBeLessThan(2000);
});
