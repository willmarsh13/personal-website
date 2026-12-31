import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { loadAirports } from '../lib/airports';
import { ASSISTANTS } from '../lib/assistants';
import { flightsFor, mergeFlights, yearsIn } from '../lib/flights';
import { importFiles, importText } from '../lib/import';
import { sampleFlights } from '../lib/sample';
import { readShared } from '../lib/share';
import { cleanName, SHARE_PATH, shareTitle } from '../lib/share-title';
import { defaultUnits, getStats, plural } from '../lib/stats';
import type { Draft, Flight, ImportResult } from '../lib/types';
import { AddFiles, AskAssistant, ChooseAssistant, ChooseSource, isFileSource, PasteAnswer, TypeFlights, Welcome, type AddProps } from './AddScreens';
import { Glass } from './Glass';
import { RECAP_STEPS, RecapScreen, type Settings } from './RecapScreen';
import { ReviewScreen } from './ReviewScreen';
import { Link, navigate, useAddress } from './router';
import { SharedScreen } from './SharedScreen';
import { Sky } from './Sky';

const today = new Date();
/** In the first half of a year, people are looking back at the one before. */
const RECAP_YEAR = today.getMonth() < 6 ? today.getFullYear() - 1 : today.getFullYear();
const STORE = 'flights';
const NONE: Flight[] = [];

/** Kept for this tab only, so a refresh is safe and closing the tab clears it. */
function restore(): Flight[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? '[]');
    return Array.isArray(saved) ? (saved as Flight[]).filter((f) => f.source !== 'sample') : [];
  } catch {
    return [];
  }
}

export function App() {
  const [flights, setFlights] = useState<Flight[]>(restore);
  const address = useAddress();
  const [ready, setReady] = useState(false);
  const { pathname: path, search, hash } = new URL(address, location.origin);
  const page = path.replace(/\/+$/, '') || '/';
  const asked = Number(new URLSearchParams(search).get('year'));
  const [firstYear] = useState(() => { const y = yearsIn(flights); return !y.length || y.includes(RECAP_YEAR) ? RECAP_YEAR : y[0]; });
  const year = Number.isInteger(asked) && asked >= 1950 && asked <= today.getFullYear() + 1 ? asked : firstYear;
  const [busy, setBusy] = useState<{ label: string; fraction: number }>();
  const [notice, setNotice] = useState<{ text: string; problems: string[] }>();
  const [dragging, setDragging] = useState(false);
  const [startAdding, setStartAdding] = useState(false);
  const content = useRef<HTMLElement>(null);

  useEffect(() => { void loadAirports().then(() => setReady(true)); }, []);
  useEffect(() => {
    try { sessionStorage.setItem(STORE, JSON.stringify(flights)); } catch { /* Private windows can refuse storage. */ }
  }, [flights]);

  const settings = useMemo((): Settings => {
    const q = new URLSearchParams(search);
    const units = q.get('units'), shape = q.get('shape');
    return { name: cleanName(q.get('name')), units: units === 'mi' || units === 'km' ? units : defaultUnits(), shape: shape === 'square' || shape === 'wide' ? shape : 'vertical' };
  }, [search]);
  /** Every page of the visitor's own recap carries its year and the choices made so far. */
  const to = useCallback((next: string, y = year, change: Partial<Settings> = {}) => {
    const q = new URLSearchParams({ year: String(y) });
    const now = new URLSearchParams(search);
    for (const key of ['name', 'units', 'shape'] as const) {
      const value = change[key] ?? now.get(key);
      if (value) q.set(key, value);
    }
    return `${next}?${q}`;
  }, [year, search]);
  const setYear = (y: number) => navigate(to(page, y), true);

  const shared = useMemo(() => (page === SHARE_PATH ? readShared(search, hash) : undefined), [page, search, hash]);
  const [, first, second = '', id = '', last = ''] = page.split('/');
  const isExample = first === 'example';
  const isOwn = first === 'recap' || isExample;
  const source = useMemo(() => shared?.flights ?? (isExample ? mergeFlights([], sampleFlights(year)).flights : flights), [shared, isExample, year, flights]);
  const stats = useMemo(() => (ready ? getStats(flightsFor(source, shared?.year ?? year)) : undefined), [ready, source, shared, year]);
  const isRecap = (isOwn && RECAP_STEPS.includes(second) && !id) || (page === SHARE_PATH && !!shared);

  const step = second;
  const assistant = step === 'ai' ? ASSISTANTS.find((a) => a.id === id) : undefined;
  const known = page === '/' || page === '/add' || page === '/add/ai' || page === '/add/type' || page === '/flights' || isRecap || page === SHARE_PATH
    || (page.startsWith('/add/') && ((isFileSource(step) && !id) || (!!assistant && (!last || page === `/add/ai/${id}/answer`))));

  // Pages that need flights send people to where they can add some.
  useEffect(() => {
    if (!known) navigate('/', true);
    else if (page === '/flights' && !flights.length && !startAdding) navigate(to('/add'), true);
    else if (first === 'recap' && ready && !stats) navigate(to(flights.length ? '/flights' : '/add'), true);
  }, [known, page, flights.length, startAdding, ready, stats, to]);

  // Moving between pages: back to the top, a new title, and the heading read out by screen readers.
  const previous = useRef(page);
  useEffect(() => {
    if (page !== previous.current) {
      previous.current = page;
      scrollTo(0, 0);
      const heading = content.current?.querySelector('h1');
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      if (page !== '/flights') setNotice(undefined);
    }
    document.title = shared ? shareTitle(shared.name, shared.year)
      : page === '/' ? 'Your year in flights' : `${content.current?.querySelector('h1')?.textContent ?? 'Your year'} | Your year in flights`;
  }, [page, shared, ready]);

  const receive = useCallback((result: ImportResult) => {
    const merged = mergeFlights(flights, result.drafts);
    if (!result.drafts.length) {
      setNotice({ text: result.canceled ? 'Only canceled flights were found.' : 'No flights were found.', problems: result.problems });
      return;
    }
    // The page changes below, and it needs to find these flights already in place.
    flushSync(() => setFlights(merged.flights));
    const counts = new Map(yearsIn(merged.flights).map((y) => [y, merged.flights.filter((f) => f.date.startsWith(`${y}-`)).length]));
    const best = counts.size && !counts.has(year) ? [...counts].sort((a, b) => b[1] - a[1])[0][0] : year;
    setNotice({
      text: [`Added ${plural(merged.added, 'flight')}.`, merged.duplicates ? `Combined ${plural(merged.duplicates, 'duplicate')}.` : '',
        result.canceled ? `Left out ${plural(result.canceled, 'canceled flight')}.` : ''].filter(Boolean).join(' '),
      problems: result.problems,
    });
    setStartAdding(false);
    navigate(to('/flights', best));
  }, [flights, year, to]);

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
    const rest = flights.filter((f) => f.id !== id);
    const merged = mergeFlights(rest, [draft]);
    setFlights(old ? merged.flights.map((f) => (rest.some((r) => r.id === f.id) ? f : { ...f, include: old.include })) : merged.flights);
    if (draft.date) navigate(to('/flights', +draft.date.slice(0, 4)), true);
  };

  const found = yearsIn(flights);
  const addYears = Array.from({ length: 12 }, (_, i) => today.getFullYear() - i);
  const add: AddProps = {
    year, years: [...new Set([year, ...addYears, ...found])].sort((a, b) => b - a), busy, hasFlights: flights.length > 0, to, onYear: setYear, onFiles: addFiles,
    onText: (text, ai) => void run(() => importText(text, year, ai ? 'assistant' : 'text'), 'your text'),
    onManual: () => { setStartAdding(true); navigate(to('/flights')); },
  };

  const screen = () => {
    if (page === '/add') return <ChooseSource {...add} />;
    if (page === '/add/ai') return <ChooseAssistant {...add} />;
    if (assistant && last) return <PasteAnswer {...add} assistant={assistant} />;
    if (assistant) return <AskAssistant {...add} assistant={assistant} onAsked={() => navigate(to(`/add/ai/${assistant.id}/answer`))} />;
    if (page.startsWith('/add/') && isFileSource(step)) return <AddFiles {...add} source={step} />;
    if (page === '/add/type') return <TypeFlights {...add} />;
    if (page === '/flights') {
      return (
        <ReviewScreen flights={ready ? flights : NONE} year={year} years={[...new Set([year, ...found])].sort((a, b) => b - a)} startAdding={startAdding}
          onYear={setYear} onChange={setFlights} onSave={saveFlight} onAddMore={() => { setStartAdding(false); navigate(to('/add')); }}
          onClear={() => { if (confirm('Remove all your flights from this page?')) { setStartAdding(false); setFlights([]); navigate(to('/add')); } }}
          onMake={() => navigate(to('/recap'))} />
      );
    }
    if (page === SHARE_PATH) {
      return <><h1>This link is incomplete</h1><p className="lead">Part of it is missing. Ask for it again, or make your own.</p>
        <div className="actions end"><Link className="button primary" to="/">Make your own</Link></div></>;
    }
    return <Welcome {...add} />;
  };

  const recapTo = useCallback((next: string, change?: Partial<Settings>) => to(`/${first}${next && `/${next}`}`, year, change), [to, first, year]);
  const recap = isRecap && stats && (shared ? <SharedScreen shared={shared} stats={stats} />
    : <RecapScreen key={first} stats={stats} year={year} settings={settings} step={second} sample={isExample} to={recapTo} editUrl={to(isExample ? '/add' : '/flights')} />);

  return (
    <>
      <Sky still={isRecap} />
      <main ref={content} className={isRecap ? 'recap-page' : page === '/flights' ? 'review' : 'add'}>
        {recap || (!isRecap && (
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
            <div className="step" key={page}>{screen()}</div>
          </Glass>
        ))}
        {isRecap && ready && !stats && page === SHARE_PATH && <Glass className="panel"><h1>This link has no flights</h1><p className="lead"><Link to="/">Make your own</Link></p></Glass>}
      </main>
      <footer>
        <a href="https://willmarsh.dev">Will Marsh</a>
        <span>Maps from Natural Earth. Airports from OurAirports.</span>
      </footer>
      {dragging && <div className="dropping">Drop to add your flights</div>}
    </>
  );
}
