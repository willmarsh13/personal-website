import { useState } from 'react';
import { getAirport, shortCity } from '../lib/airports';
import { formatDay } from '../lib/dates';
import { formatCount, plural } from '../lib/stats';
import type { Draft, Flight } from '../lib/types';
import { FlightForm } from './FlightForm';

interface Props {
  flights: Flight[];
  year: number;
  years: number[];
  sample: boolean;
  startAdding: boolean;
  onYear: (y: number) => void;
  onChange: (flights: Flight[]) => void;
  onSave: (draft: Draft, id?: string) => void;
  onAddMore: () => void;
  onClear: () => void;
  onMake: () => void;
}

export function ReviewScreen(p: Props) {
  const [editing, setEditing] = useState<string | undefined>(p.startAdding ? 'new' : undefined);
  const shown = p.flights.filter((f) => !f.date || f.date.startsWith(`${p.year}-`));
  const included = shown.filter((f) => f.include && f.date).length;
  const checks = shown.filter((f) => f.check && f.include).length;
  const patch = (id: string, change: Partial<Flight>) => p.onChange(p.flights.map((f) => (f.id === id ? { ...f, ...change } : f)));
  const save = (draft: Draft, id?: string) => { p.onSave(draft, id); setEditing(undefined); };
  const city = (iata: string) => { const a = getAirport(iata); return a ? shortCity(a) : iata; };

  return (
    <>
      <div className="title-row">
        <h1>{p.sample ? 'Example flights' : 'Check your flights'}</h1>
        <div className="field inline"><label htmlFor="r-year">Year</label>
          <select id="r-year" value={p.year} onChange={(e) => p.onYear(+e.target.value)}>
            {p.years.map((y) => <option key={y} value={y}>{y} ({formatCount(p.flights.filter((f) => f.date.startsWith(`${y}-`)).length)})</option>)}
          </select></div>
      </div>
      <p className="lead">
        {p.sample ? 'These are made up, to show how it works. ' : ''}
        {plural(included, 'flight')} in {p.year}.{checks > 0 && ` ${checks} ${checks === 1 ? 'needs' : 'need'} a look.`}
      </p>

      <ul className="flights">
        {editing === 'new' && <li><FlightForm year={p.year} onSave={(d) => save(d)} onCancel={() => setEditing(undefined)} /></li>}
        {shown.map((f) => editing === f.id ? (
          <li key={f.id}>
            <FlightForm flight={f} year={p.year} onSave={(d) => save(d, f.id)} onCancel={() => setEditing(undefined)}
              onDelete={() => { p.onChange(p.flights.filter((g) => g.id !== f.id)); setEditing(undefined); }} />
          </li>
        ) : (
          <li key={f.id} className={f.include ? '' : 'off'}>
            <div className="flight">
              <input type="checkbox" checked={f.include} aria-label={`Include ${city(f.from)} to ${city(f.to)}, ${formatDay(f.date) || 'no date'}`}
                onChange={(e) => patch(f.id, { include: e.target.checked })} />
              <span className="day">{formatDay(f.date) || 'No date'}</span>
              <span className="route"><b>{f.from} to {f.to}</b><small>{city(f.from)} to {city(f.to)}</small></span>
              <span className="code">{f.airline}{f.number}{f.tail && <small>{f.tail}</small>}</span>
              <button className="link" aria-label={`Edit ${f.from} to ${f.to}`} onClick={() => setEditing(f.id)}>Edit</button>
            </div>
            {f.check && f.include && (
              <p className="check">{f.check}.{f.date && <> <button className="link" onClick={() => patch(f.id, { check: undefined, toOptions: undefined })}>Looks right</button></>}</p>
            )}
          </li>
        ))}
        {!shown.length && editing !== 'new' && <li className="none">No flights in {p.year}.</li>}
      </ul>

      <div className="actions end">
        <button className="primary" disabled={!included} onClick={p.onMake}>Make my recap</button>
        <button onClick={() => setEditing('new')}>Add a flight</button>
        <button onClick={p.onAddMore}>{p.sample ? 'Add your own flights' : 'Import more'}</button>
        {!p.sample && <button className="danger" onClick={p.onClear}>Remove all</button>}
      </div>
    </>
  );
}
