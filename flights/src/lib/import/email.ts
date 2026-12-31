import PostalMime from 'postal-mime';
import { findAirline } from '../airlines';
import { parseAirportCode } from '../airports';
import type { Draft, ImportResult } from '../types';
import { readIcs } from './ics';
import { readText } from './text';

const HINT = /flight|itinerar|e-?ticket|confirm|trip|travel|booking|reserv|boarding|receipt|check.?in|air|=\?/i;
const CANCELED = /\bcancell?(ed|ation)\b/i;

/** Airlines embed bookings as schema.org data so that mail apps can read them. */
function readStructured(doc: Document): { drafts: Draft[]; canceled: number } {
  const drafts: Draft[] = [];
  let canceled = 0;
  type Node = Record<string, unknown>;
  const text = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
  const node = (v: unknown): Node => (v && typeof v === 'object' ? (Array.isArray(v) ? (v[0] as Node) : (v as Node)) : {});
  const visit = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(visit); return; }
    if (!v || typeof v !== 'object') return;
    const n = v as Node;
    if (!/FlightReservation$/.test(text(n['@type']))) { Object.values(n).forEach((c) => typeof c === 'object' && visit(c)); return; }
    if (/Cancell?ed/.test(text(n.reservationStatus))) { canceled++; return; }
    for (const f of (Array.isArray(n.reservationFor) ? n.reservationFor : [n.reservationFor]) as unknown[]) {
      const flight = node(f);
      const from = parseAirportCode(text(node(flight.departureAirport).iataCode));
      const to = parseAirportCode(text(node(flight.arrivalAirport).iataCode));
      const when = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(text(flight.departureTime) || text(flight.departureDay));
      if (!from || !to || from === to || !when) continue;
      const carrier = node(flight.airline);
      const raw = text(flight.flightNumber);
      drafts.push({ date: when[1], time: when[2], from, to, source: 'email',
        airline: (findAirline(text(carrier.iataCode)) ?? findAirline(text(carrier.name)) ?? findAirline(raw.slice(0, 2)))?.iata,
        number: /(\d{1,4})$/.exec(raw)?.[1]?.replace(/^0+/, '') });
    }
  };
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { visit(JSON.parse(s.textContent ?? '')); } catch { /* Malformed blocks are common; the text is read instead. */ }
  }
  return { drafts, canceled };
}

function htmlToText(doc: Document) {
  doc.querySelectorAll('script, style, head').forEach((n) => n.remove());
  doc.querySelectorAll('br, p, div, tr, li, h1, h2, h3, h4, table').forEach((n) => n.append('\n'));
  doc.querySelectorAll('td, th').forEach((n) => n.append(' '));
  return (doc.body?.textContent ?? '').replace(/[ \t\u00a0\u200c]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n');
}

export async function readEmail(raw: Uint8Array): Promise<ImportResult> {
  const mail = await PostalMime.parse(raw);
  const result: ImportResult = { drafts: [], canceled: 0, problems: [] };
  const subject = mail.subject ?? '';
  const doc = mail.html ? new DOMParser().parseFromString(mail.html, 'text/html') : undefined;

  const structured = doc && readStructured(doc);
  if (structured) { result.drafts.push(...structured.drafts); result.canceled += structured.canceled; }
  for (const file of mail.attachments) {
    if (!/calendar|\.ics$/i.test(`${file.mimeType} ${file.filename}`)) continue;
    const text = typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
    const ics = readIcs(text);
    result.drafts.push(...ics.drafts.map((d) => ({ ...d, source: 'email' as const })));
    result.canceled += ics.canceled;
  }
  if (result.drafts.length || result.canceled) return result;

  const sent = mail.date && !Number.isNaN(Date.parse(mail.date)) ? new Date(mail.date).toISOString().slice(0, 10) : undefined;
  const body = doc ? htmlToText(doc) : mail.text ?? '';
  const drafts = readText(`${subject}\n${body}`, { source: 'email', needsFlightNumber: true, after: sent, year: +(sent ?? new Date().toISOString()).slice(0, 4) });
  if (CANCELED.test(subject)) result.canceled += drafts.length;
  else result.drafts.push(...drafts);
  return result;
}

const FROM = new TextEncoder().encode('\nFrom ');
const MAX_MESSAGE = 8 * 1024 * 1024;

function indexOf(hay: Uint8Array, needle: Uint8Array, start: number) {
  outer: for (let i = hay.indexOf(needle[0], start); i >= 0 && i <= hay.length - needle.length; i = hay.indexOf(needle[0], i + 1)) {
    for (let j = 1; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/** Splits an mbox as it streams, so a multi-gigabyte Gmail export never sits in memory. */
export async function* splitMbox(stream: ReadableStream<Uint8Array>, onBytes?: (read: number) => void): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  let chunks: Uint8Array[] = [];
  let size = 0, read = 0;
  let tail: Uint8Array = new Uint8Array(0);
  const keep = (part: Uint8Array) => { size += part.length; if (size <= MAX_MESSAGE) chunks.push(part); };
  const take = () => {
    const message = size <= MAX_MESSAGE ? new Uint8Array(size) : undefined;
    let at = 0;
    if (message) for (const c of chunks) { message.set(c, at); at += c.length; }
    chunks = []; size = 0;
    if (!message) return undefined;
    // Drop the "From " separator line.
    const eol = message[0] === 0x46 && message[4] === 0x20 ? message.indexOf(10) + 1 : 0;
    return message.subarray(eol);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    read += value.length;
    onBytes?.(read);
    const buffer = new Uint8Array(tail.length + value.length);
    buffer.set(tail); buffer.set(value, tail.length);
    let start = 0;
    for (let at = indexOf(buffer, FROM, 0); at >= 0; at = indexOf(buffer, FROM, at + 1)) {
      keep(buffer.slice(start, at + 1));
      const message = take();
      if (message?.length) yield message;
      start = at + 1;
    }
    const hold = Math.max(start, buffer.length - (FROM.length - 1));
    keep(buffer.slice(start, hold));
    tail = buffer.slice(hold);
  }
  keep(tail);
  const message = take();
  if (message?.length) yield message;
}

/** A cheap look at the sender and subject, to skip most of a mailbox. */
export function looksLikeTravel(raw: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(raw.subarray(0, 24_000));
  const end = head.search(/\r?\n\r?\n/);
  const headers = end > 0 ? head.slice(0, end) : head;
  const picked = headers.match(/^(?:subject|from):.*(?:\r?\n[ \t].*)*/gim)?.join('\n') ?? '';
  return HINT.test(picked);
}
