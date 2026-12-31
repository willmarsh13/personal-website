import { beforeAll, describe, expect, it } from 'vitest';
import { loadAirports } from '../src/lib/airports';
import { findDates } from '../src/lib/dates';
import { flightsFor, mergeFlights } from '../src/lib/flights';
import { looksLikeTravel, readEmail, splitMbox } from '../src/lib/import/email';
import { importText } from '../src/lib/import';
import { readIcs } from '../src/lib/import/ics';
import { getStats } from '../src/lib/stats';
import type { Draft } from '../src/lib/types';

beforeAll(loadAirports);
const bytes = (s: string) => new TextEncoder().encode(s.replace(/\n/g, '\r\n'));
const short = (d: Draft[]) => d.map((f) => `${f.date} ${f.from}-${f.to} ${f.airline ?? ''}${f.number ?? ''}${f.tail ? ` ${f.tail}` : ''}`);
const event = (lines: string) => `BEGIN:VCALENDAR\nBEGIN:VEVENT\n${lines}\nEND:VEVENT\nEND:VCALENDAR`;

describe('calendar', () => {
  it('reads Google Calendar flight events', () => {
    const r = readIcs(event('DTSTART:20260304T130000Z\nSUMMARY:Flight to Los Angeles (DL 1234)\nLOCATION:Atlanta ATL'));
    expect(short(r.drafts)).toEqual(['2026-03-04 ATL-LAX DL1234']);
    expect(r.drafts[0].check).toBeUndefined();
  });
  it('uses the departure day, not the UTC day', () => {
    const r = readIcs(event('DTSTART:20260305T040000Z\nSUMMARY:DL 40 LAX to SYD'));
    expect(r.drafts[0].date).toBe('2026-03-04');
  });
  it('reads codes, folded lines and nested alarms', () => {
    const r = readIcs(event('DTSTART;TZID="America/New_York":20260304T080000\nSUMMARY:Flight UA 88 from Newark (EWR) to Bei\n jing (PEK)\nBEGIN:VALARM\nSUMMARY:x\nEND:VALARM'));
    expect(short(r.drafts)).toEqual(['2026-03-04 EWR-PEK UA88']);
  });
  it('ignores things that are not flights', () => {
    for (const s of ['MON - SAT standup', 'Lunch with SAM', 'Sync ATL - LAX teams', 'Meet at 10:30 AM 4 people', 'Call to discuss Q3'])
      expect(readIcs(event(`DTSTART:20260304T130000Z\nSUMMARY:${s}`)).drafts).toEqual([]);
  });
  it('leaves out canceled flights', () => {
    const r = readIcs(event('DTSTART:20260304T130000Z\nSTATUS:CANCELLED\nSUMMARY:DL 1 JFK-LHR'));
    expect([r.drafts.length, r.canceled]).toEqual([0, 1]);
  });
  it('settles a shared city from the next departure', () => {
    const a = readIcs(event('DTSTART:20260304T130000Z\nSUMMARY:Flight to London (DL 30)\nLOCATION:Atlanta ATL'));
    expect(a.drafts[0].check).toBeTruthy();
    const b = readIcs(event('DTSTART:20260310T130000Z\nSUMMARY:Flight to Atlanta (DL 31)\nLOCATION:London LGW'));
    const m = mergeFlights([], [...a.drafts, ...b.drafts]);
    expect(short(m.flights)).toEqual(['2026-03-04 ATL-LGW DL30', '2026-03-10 LGW-ATL DL31']);
    expect(m.flights[0].check).toBeUndefined();
  });
});

describe('tables', () => {
  it('reads a Flighty export', async () => {
    const r = await importText('Date,Airline,Flight,From,To,Dep Terminal,Canceled,Diverted To,Gate Departure (Scheduled),Aircraft Type Name,Tail Number,Notes\n2026-01-05,DAL,1234,ATL,LAX,S,false,,2026-01-05T08:15,Airbus A321,N301DN,"a, ""b""\nc"\n2026-01-09,DAL,99,LAX,ATL,3,true,,,,,', 2026);
    expect(short(r.drafts)).toEqual(['2026-01-05 ATL-LAX DL1234 N301DN']);
    expect(r.canceled).toBe(1);
    expect(r.drafts[0].time).toBe('08:15');
  });
  it('reads a myFlightradar24 export', async () => {
    const r = await importText('Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration\n2026-02-01,BA178,"New York / John F. Kennedy (JFK/KJFK)","London / Heathrow (LHR/EGLL)",08:00:00,20:00:00,07:00:00,"British Airways (BA/BAW)","Boeing 777 (B772)",G-YMMR', 2026);
    expect(short(r.drafts)).toEqual(['2026-02-01 JFK-LHR BA178 G-YMMR']);
  });
  it('reads an assistant answer wrapped in chat', async () => {
    const r = await importText('Sure! Here are your flights:\n\n```csv\ndate,flight,from,to,airline,tail\n2026-03-04,DL1234,ATL,LAX,Delta Air Lines,N123DL\n2026-03-08,,LAX,ATL,Delta,\n```\n\nI found 2 flights, let me know, if you want more.', 2026);
    expect(short(r.drafts)).toEqual(['2026-03-04 ATL-LAX DL1234 N123DL', '2026-03-08 LAX-ATL DL']);
  });
  it('reads a Markdown table and JSON', async () => {
    const md = await importText('| Date | Flight | From | To |\n|---|---|---|---|\n| Mar 4, 2026 | AS 12 | SEA | JFK |', 2026);
    expect(short(md.drafts)).toEqual(['2026-03-04 SEA-JFK AS12']);
    const json = await importText('{"flights":[{"date":"2026-03-04","from":"SEA","to":"JFK","flight":"AS12"}]}', 2026);
    expect(short(json.drafts)).toEqual(['2026-03-04 SEA-JFK AS12']);
  });
  it('reports rows it cannot place', async () => {
    const r = await importText('date,from,to\n2026-03-04,Nowhereville,ATL', 2026);
    expect(r.problems).toHaveLength(1);
  });
});

describe('text', () => {
  it('reads one flight per line', async () => {
    const r = await importText('Mar 4 ATL to LAX DL 1234\n3/8/2026 LAX → ATL Delta 88\n12 May: JFK-LHR BA178', 2026);
    expect(short(r.drafts)).toEqual(['2026-03-04 ATL-LAX DL1234', '2026-03-08 LAX-ATL DL88', '2026-05-12 JFK-LHR BA178']);
  });
  it('splits connections', async () => {
    const r = await importText('March 4: ATL-DFW-LAX', 2026);
    expect(short(r.drafts)).toEqual(['2026-03-04 ATL-DFW ', '2026-03-04 DFW-LAX ']);
  });
  it('rolls dates without a year forward from the sent date', () => {
    expect(findDates('Sat, Jan 3', { year: 2025, after: '2025-12-20' })[0].date).toBe('2026-01-03');
    expect(findDates('04MAR26 and 5 March 2026 at 10:30', { year: 2025 }).map((d) => d.date)).toEqual(['2026-03-04', '2026-03-05']);
  });
});

const ld = `<script type="application/ld+json">[{"@context":"http://schema.org","@type":"FlightReservation","reservationStatus":"http://schema.org/Confirmed","reservationFor":{"@type":"Flight","flightNumber":"110","airline":{"@type":"Airline","name":"United","iataCode":"UA"},"departureAirport":{"iataCode":"SFO"},"departureTime":"2026-03-04T20:15:00-08:00","arrivalAirport":{"iataCode":"JFK"}}}]</script>`;
const eml = (subject: string, html: string) => `From: Airline <a@example.com>\nSubject: ${subject}\nDate: Tue, 10 Feb 2026 10:00:00 +0000\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\n\n<html><body>${html}</body></html>\n`;

describe('email', () => {
  it('prefers the booking data airlines embed', async () => {
    expect(short((await readEmail(bytes(eml('Your trip', ld)))).drafts)).toEqual(['2026-03-04 SFO-JFK UA110']);
  });
  it('reads a round trip from the body', async () => {
    const html = '<table><tr><td>Wed, Mar 4</td></tr><tr><td>Flight AA 1200</td></tr><tr><td>Dallas (DFW) 8:00 AM</td><td>Boston (BOS) 12:10 PM</td></tr><tr><td>Sun, Mar 8</td></tr><tr><td>Flight AA 77</td></tr><tr><td>Boston (BOS) 8:00 AM</td><td>Dallas (DFW) 12:10 PM</td></tr></table>';
    expect(short((await readEmail(bytes(eml('Trip confirmation', html)))).drafts)).toEqual(['2026-03-04 DFW-BOS AA1200', '2026-03-08 BOS-DFW AA77']);
  });
  it('ignores fare sales and cancellations', async () => {
    expect((await readEmail(bytes(eml('Flight deals', 'Mar 4: ATL to LAX from $99')))).drafts).toEqual([]);
    const c = await readEmail(bytes(eml('Your flight is canceled', 'Mar 4 DL 12 ATL to LAX')));
    expect([c.drafts.length, c.canceled]).toEqual([0, 1]);
  });
  it('splits a mailbox across chunk boundaries', async () => {
    const box = new TextEncoder().encode(`From 1@x Tue Feb 10\n${eml('Your flight', ld)}\nFrom 2@x Tue Feb 10\n${eml('Lunch', 'hi').replace('Airline', 'Sam')}\nFrom 3@x\n${eml('Itinerary', 'x')}`);
    for (const size of [1, 7, 64, box.length]) {
      const stream = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < box.length; i += size) c.enqueue(box.slice(i, i + size)); c.close(); } });
      const found: boolean[] = [];
      for await (const m of splitMbox(stream)) found.push(looksLikeTravel(m));
      expect(found).toEqual([true, false, true]);
    }
  });
});

describe('merging and stats', () => {
  const d = (date: string, from: string, to: string, extra: Partial<Draft> = {}): Draft => ({ date, from, to, source: 'calendar', ...extra });
  it('combines the same flight from two sources', () => {
    const one = mergeFlights([], [d('2026-03-05', 'LAX', 'SYD', { airline: 'DL', number: '41' })]);
    const two = mergeFlights(one.flights, [d('2026-03-04', 'LAX', 'SYD', { airline: 'DL', number: '41', tail: 'N501DN', source: 'csv' })]);
    expect(two.duplicates).toBe(1);
    expect(short(two.flights)).toEqual(['2026-03-04 LAX-SYD DL41 N501DN']);
  });
  it('orders same-day connections and flags rebookings', () => {
    const m = mergeFlights([], [d('2026-03-04', 'DFW', 'LAX'), d('2026-03-04', 'ATL', 'DFW')]);
    expect(m.flights.map((f) => f.from)).toEqual(['ATL', 'DFW']);
    const c = mergeFlights([], [d('2026-03-04', 'ATL', 'LAX', { number: '1' }), d('2026-03-04', 'ATL', 'LAX', { number: '2' })]);
    expect(c.flights.every((f) => f.check)).toBe(true);
  });
  it('computes the year', () => {
    const { flights } = mergeFlights([], [d('2026-01-01', 'ATL', 'LAX', { tail: 'N1' }), d('2026-01-05', 'LAX', 'ATL', { tail: 'N1' }), d('2026-02-01', 'JFK', 'LHR'), d('2025-02-01', 'JFK', 'LHR')]);
    const s = getStats(flightsFor(flights, 2026))!;
    expect(s.legs).toHaveLength(3);
    // Published great circle distances: ATL-LAX 1,947 mi, JFK-LHR 3,451 mi.
    expect(s.shortest.km / 1.609344).toBeCloseTo(1945, -1);
    expect(s.longest.km / 1.609344).toBeCloseTo(3444, -1.3);
    expect(s.topTail).toEqual({ label: 'N1', count: 2 });
    expect(s.countries).toBe(2);
  });
});
