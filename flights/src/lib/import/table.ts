import { findAirline, findFlightNumber } from '../airlines';
import { findCity, parseAirportCode } from '../airports';
import { findDates, type DateContext } from '../dates';
import type { ImportResult, Source } from '../types';

type Field = 'date' | 'from' | 'to' | 'flight' | 'airline' | 'tail' | 'time' | 'canceled' | 'diverted';

/** Column names used by Flighty, myFlightradar24, OpenFlights and the AI prompt. */
const ALIASES: Record<Field, string[]> = {
  date: ['date', 'flightdate', 'departuredate', 'depdate', 'day'],
  from: ['from', 'origin', 'departure', 'departureairport', 'fromiata', 'dep', 'depairport', 'originairport'],
  to: ['to', 'destination', 'arrival', 'arrivalairport', 'toiata', 'arr', 'arrairport', 'destinationairport'],
  flight: ['flight', 'flightnumber', 'flightno', 'number', 'flightnum'],
  airline: ['airline', 'carrier', 'operator', 'airlinecode'],
  tail: ['tail', 'tailnumber', 'registration', 'reg', 'tailno', 'aircraftregistration'],
  time: ['time', 'deptime', 'departuretime', 'gatedeparturescheduled', 'takeoffscheduled'],
  canceled: ['canceled', 'cancelled', 'status'],
  diverted: ['divertedto'],
};
const lookup = new Map(Object.entries(ALIASES).flatMap(([f, names]) => names.map((n) => [n, f as Field])));
const field = (h: string) => lookup.get(h.toLowerCase().replace(/[^a-z]/g, ''));

export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell.trim()); rows.push(row); row = []; cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === delimiter) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

const headerFields = (cells: string[]) => {
  const map = new Map<Field, number>();
  cells.forEach((h, i) => { const f = field(h); if (f && !map.has(f)) map.set(f, i); });
  return map.has('date') && map.has('from') && map.has('to') ? map : undefined;
};

interface Options extends DateContext { source: Source }

/** Finds a table anywhere in the text (CSV, TSV, Markdown or JSON). Undefined when there is none. */
export function readTable(input: string, opts: Options): ImportResult | undefined {
  const text = input.replace(/^\ufeff/, '');
  const json = readJson(text);
  if (json) return toFlights(json.head, json.rows, opts);

  const lines = text.split('\n');
  for (let i = 0; i < Math.min(lines.length, 200); i++) {
    for (const delimiter of [',', '\t', ';', '|']) {
      const cells = parseDelimited(lines[i], delimiter)[0] ?? [];
      if (cells.length < 3 || !headerFields(cells)) continue;
      const rows: string[][] = [];
      for (const row of parseDelimited(lines.slice(i + 1).join('\n'), delimiter)) {
        if (row[0]?.startsWith('```') || (row.length < 3 && row.some(Boolean))) break;
        if (row.some(Boolean) && !row.every((c) => /^:?-*:?$/.test(c))) rows.push(row);
      }
      return toFlights(cells, rows, opts);
    }
  }
  return undefined;
}

function readJson(text: string) {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  if (start < 0 || end <= start) return undefined;
  try {
    const data: unknown = JSON.parse(text.slice(start, end + 1));
    const list = Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray);
    if (!list?.length || typeof list[0] !== 'object') return undefined;
    const head = [...new Set((list as object[]).flatMap((o) => Object.keys(o)))];
    if (!headerFields(head)) return undefined;
    return { head, rows: (list as Record<string, unknown>[]).map((o) => head.map((h) => String(o[h] ?? ''))) };
  } catch {
    return undefined;
  }
}

function toFlights(head: string[], rows: string[][], opts: Options): ImportResult {
  const cols = headerFields(head)!;
  const result: ImportResult = { drafts: [], canceled: 0, problems: [] };
  for (const row of rows) {
    const get = (f: Field) => { const i = cols.get(f); return i === undefined ? '' : row[i] ?? ''; };
    if (/^(true|yes|1|cancell?ed)$/i.test(get('canceled'))) { result.canceled++; continue; }
    let check: string | undefined;
    const place = (value: string) => {
      const code = parseAirportCode(value);
      if (code) return code;
      const city = findCity(value);
      if (city && !city.sure) check = 'Check the airports';
      return city?.iata;
    };
    const from = place(get('from'));
    const to = place(get('diverted')) ?? place(get('to'));
    const date = findDates(get('date'), opts)[0]?.date;
    if (!from || !to || from === to) {
      if (get('from') || get('to')) result.problems.push(`${get('date')} ${get('from')} to ${get('to')}`.trim());
      continue;
    }
    const code = get('flight').toUpperCase().trim();
    const parsed = findFlightNumber(code.includes(' ') ? code : code.replace(/^([A-Z0-9]{2}|[A-Z]{3})(\d{1,4})$/, '$1$2'));
    const airline = parsed?.airline ?? findAirline(get('airline'))?.iata ?? findAirline(code.slice(0, 2))?.iata;
    const tail = get('tail').toUpperCase().replace(/\s/g, '');
    result.drafts.push({
      date: date ?? '', from, to, airline,
      number: parsed?.number ?? /(\d{1,4})$/.exec(code)?.[1]?.replace(/^0+/, ''),
      tail: /^[A-Z0-9-]{3,8}$/.test(tail) && /[A-Z]/.test(tail) && !/^(NONE|NULL|UNKNOWN|N-?A)$/.test(tail) ? tail : undefined,
      time: /(\d{2}:\d{2})/.exec(get('time') || get('date'))?.[1],
      source: opts.source, check: date ? check : 'Add the date',
    });
  }
  return result;
}
