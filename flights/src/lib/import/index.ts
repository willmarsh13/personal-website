import { loadAirports } from '../airports';
import { usesMonthFirst } from '../dates';
import type { ImportResult, Source } from '../types';
import { looksLikeTravel, readEmail, splitMbox } from './email';
import { readIcs } from './ics';
import { readTable } from './table';
import { readText } from './text';

const empty = (): ImportResult => ({ drafts: [], canceled: 0, problems: [] });

function add(into: ImportResult, from: ImportResult) {
  into.drafts.push(...from.drafts);
  into.canceled += from.canceled;
  into.problems.push(...from.problems);
}

/** Pasted text: an AI answer, a table, calendar text or a copied confirmation. */
export async function importText(text: string, year: number, source: Source = 'text'): Promise<ImportResult> {
  await loadAirports();
  if (/BEGIN:VEVENT/.test(text)) return readIcs(text);
  const opts = { source, year, monthFirst: usesMonthFirst() };
  const table = readTable(text, opts);
  if (table && (table.drafts.length || table.canceled || table.problems.length)) return table;
  return { ...empty(), drafts: readText(text, opts) };
}

export type Progress = (label: string, fraction: number) => void;

export async function importFiles(files: File[], year: number, onProgress?: Progress): Promise<ImportResult> {
  await loadAirports();
  const result = empty();
  for (const file of files) {
    const before = result.drafts.length + result.canceled + result.problems.length;
    try {
      const name = file.name.toLowerCase();
      if (/\.(mbox|mbx)$/.test(name)) {
        let count = 0;
        const update = (read: number) => onProgress?.(file.name, read / Math.max(1, file.size));
        for await (const message of splitMbox(file.stream(), update)) {
          if (looksLikeTravel(message)) {
            try { add(result, await readEmail(message)); } catch { /* One unreadable message should not stop the rest. */ }
          }
          if (++count % 50 === 0) await new Promise((r) => setTimeout(r));
        }
      } else if (name.endsWith('.eml') || file.type === 'message/rfc822') {
        add(result, await readEmail(new Uint8Array(await file.arrayBuffer())));
      } else if (/\.(ics|ical|ifb)$/.test(name) || file.type === 'text/calendar') {
        add(result, readIcs(await file.text()));
      } else if (/\.(csv|tsv|txt|json|md)$/.test(name) || file.type.startsWith('text/')) {
        add(result, await importText(await file.text(), year, 'csv'));
      } else if (name.endsWith('.zip')) {
        result.problems.push(`${file.name}: unzip it first, then add the file inside`);
      } else {
        result.problems.push(`${file.name}: use an .ics, .eml, .mbox or .csv file`);
      }
      if (result.drafts.length + result.canceled + result.problems.length === before) result.problems.push(`${file.name}: no flights found`);
    } catch {
      result.problems.push(`${file.name}: could not be read`);
    }
  }
  return result;
}
