import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadAirports } from '../lib/airports';
import { flightsFor, mergeFlights, yearsIn } from '../lib/flights';
import { importFiles, importText } from '../lib/import';
import { sampleFlights } from '../lib/sample';
import { defaultUnits, getStats, plural } from '../lib/stats';
import type { Draft, Flight, ImportResult, Units } from '../lib/types';
import { AddScreen } from './AddScreen';
import { Backdrop } from './Backdrop';
import { Glass } from './Glass';
import { RecapScreen } from './RecapScreen';
import { ReviewScreen } from './ReviewScreen';

type Screen = 'add' | 'review' | 'recap';

const today = new Date();
/** In the first half of a year, people are looking back at the one before. */
const RECAP_YEAR = today.getMonth() < 6 ? today.getFullYear() - 1 : today.getFullYear();
const STORE = 'flights';
const NONE: Flight[] = [];

/** Kept for this tab only, so a refresh is safe and closing the tab clears it. */
function restore(): Flight[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? '[]');
    return Array.isArray(saved) ? (saved as Flight[]) : [];
  } catch {
    return [];
  }
}

export function App() {
  const [flights, setFlights] = useState<Flight[]>(restore);
  const [screen, setScreen] = useState<Screen>(flights.length ? 'review' : 'add');
  const [ready, setReady] = useState(false);
  const [year, setYear] = useState(() => { const y = yearsIn(flights); return !y.length || y.includes(RECAP_YEAR) ? RECAP_YEAR : y[0]; });
  const [units, setUnits] = useState<Units>(defaultUnits);
  const [busy, setBusy] = useState<{ label: string; fraction: number }>();
  const [notice, setNotice] = useState<{ text: string; problems: string[] }>();
  const [dragging, setDragging] = useState(false);
  const [startAdding, setStartAdding] = useState(false);
  const sample = flights.length > 0 && flights.every((f) => f.source === 'sample');

  useEffect(() => { void loadAirports().then(() => setReady(true)); }, []);
  useEffect(() => {
    try { sessionStorage.setItem(STORE, JSON.stringify(flights)); } catch { /* Private windows can refuse storage. */ }
  }, [flights]);
  useEffect(() => { scrollTo(0, 0); }, [screen]);

  const go = (next: Screen) => { setNotice(undefined); setScreen(next); };

  const receive = useCallback((result: ImportResult) => {
    const base = flights.every((f) => f.source === 'sample') ? [] : flights;
    const merged = mergeFlights(base, result.drafts);
    if (!result.drafts.length) {
      setNotice({ text: result.canceled ? 'Only canceled flights were found.' : 'No flights were found.', problems: result.problems });
      return;
    }
    setFlights(merged.flights);
    const counts = new Map(yearsIn(merged.flights).map((y) => [y, merged.flights.filter((f) => f.date.startsWith(`${y}-`)).length]));
    if (counts.size && !counts.has(year)) setYear([...counts].sort((a, b) => b[1] - a[1])[0][0]);
    setNotice({
      text: [`Added ${plural(merged.added, 'flight')}.`, merged.duplicates ? `Combined ${plural(merged.duplicates, 'duplicate')}.` : '',
        result.canceled ? `Left out ${plural(result.canceled, 'canceled flight')}.` : ''].filter(Boolean).join(' '),
      problems: result.problems,
    });
    setStartAdding(false);
    setScreen('review');
  }, [flights, year]);

  const run = useCallback(async (work: () => Promise<ImportResult>, label: string) => {
    setNotice(undefined);
    setBusy({ label, fraction: 0 });
    try { receive(await work()); } catch { setNotice({ text: 'That could not be read. Try a different file.', problems: [] }); }
    setBusy(undefined);
  }, [receive]);
  const addFiles = useCallback((files: File[]) => {
    if (files.length) void run(() => importFiles(files, year, (label, fraction) => setBusy({ label, fraction })), files.length === 1 ? files[0].name : `${files.length} files`);
  }, [run, year]);

  useEffect(() => {
    const isFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (isFile(e)) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!isFile(e)) return;
      e.preventDefault();
      setDragging(false);
      if (!busy) addFiles([...e.dataTransfer!.files]);
    };
    addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop);
    return () => { removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
  }, [addFiles, busy]);

  const saveFlight = (draft: Draft, id?: string) => {
    const old = flights.find((f) => f.id === id);
    const rest = flights.filter((f) => f.id !== id && !(f.source === 'sample' && !old));
    const merged = mergeFlights(rest, [draft]);
    setFlights(old ? merged.flights.map((f) => (rest.some((r) => r.id === f.id) ? f : { ...f, include: old.include })) : merged.flights);
    if (draft.date) setYear(+draft.date.slice(0, 4));
  };

  const stats = useMemo(() => (ready ? getStats(flightsFor(flights, year)) : undefined), [ready, flights, year]);
  const found = yearsIn(flights);
  const addYears = Array.from({ length: 12 }, (_, i) => today.getFullYear() - i);
  const showing: Screen = screen === 'recap' && !stats ? 'review' : screen;

  return (
    <>
      <Backdrop flights={ready && showing !== 'recap' ? flights : NONE} year={year} still={showing === 'recap'} />
      <main className={showing}>
        {showing === 'recap' && stats
          ? <RecapScreen stats={stats} year={year} units={units} onUnits={setUnits} sample={sample}
              onBack={() => go(sample ? 'add' : 'review')} />
          : (
            <Glass className="panel">
              {notice && (
                <div className="notice" role="status">
                  <p>{notice.text}</p>
                  {notice.problems.length > 0 && (
                    <details><summary>{plural(notice.problems.length, 'item')} could not be added</summary>
                      <ul>{notice.problems.slice(0, 30).map((x, i) => <li key={i}>{x}</li>)}</ul></details>
                  )}
                </div>
              )}
              {showing === 'add' ? (
                <AddScreen year={year} years={[...new Set([...addYears, ...found])].sort((a, b) => b - a)} busy={busy} hasFlights={flights.length > 0 && !sample}
                  onYear={setYear} onFiles={addFiles}
                  onText={(text, ai) => void run(() => importText(text, year, ai ? 'assistant' : 'text'), 'your text')}
                  onManual={() => { setStartAdding(true); go('review'); }} onReview={() => go('review')}
                  onSample={() => { setFlights(mergeFlights([], sampleFlights(year)).flights); go('recap'); }} />
              ) : (
                <ReviewScreen flights={ready ? flights : []} year={year} years={[...new Set([year, ...found])].sort((a, b) => b - a)} sample={sample} startAdding={startAdding}
                  onYear={setYear} onChange={setFlights} onSave={saveFlight} onAddMore={() => { setStartAdding(false); go('add'); }}
                  onClear={() => { if (confirm('Remove all your flights from this page?')) { setFlights([]); go('add'); } }} onMake={() => go('recap')} />
              )}
            </Glass>
          )}
      </main>
      <footer>
        <a href="https://willmarsh.dev">Will Marsh</a>
        <span>Maps from Natural Earth. Airports from OurAirports.</span>
      </footer>
      {dragging && <div className="dropping">Drop to add your flights</div>}
    </>
  );
}
