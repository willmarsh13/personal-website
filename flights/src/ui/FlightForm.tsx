import { useState, type FormEvent } from 'react';
import { findFlightNumber } from '../lib/airlines';
import type { Draft, Flight } from '../lib/types';
import { AirportField } from './AirportField';

interface Props { flight?: Flight; year: number; onSave: (draft: Draft) => void; onCancel: () => void; onDelete?: () => void }

export function FlightForm({ flight, year, onSave, onCancel, onDelete }: Props) {
  const [date, setDate] = useState(flight?.date ?? '');
  const [from, setFrom] = useState(flight?.from ?? '');
  const [to, setTo] = useState(flight?.to ?? '');
  const [number, setNumber] = useState(`${flight?.airline ?? ''}${flight?.number ?? ''}`);
  const [tail, setTail] = useState(flight?.tail ?? '');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!date) return setError('Add the date.');
    if (!from || !to) return setError('Pick both airports from the list.');
    if (from === to) return setError('The two airports are the same.');
    const code = number.trim().toUpperCase();
    const found = code ? findFlightNumber(`flight ${code}`) : undefined;
    if (code && !found && code !== flight?.airline) return setError('Enter the flight number with its airline code, like DL1234, or leave it empty.');
    onSave({ date, time: date === flight?.date ? flight.time : undefined, from, to, airline: found?.airline ?? (code || undefined),
      number: found?.number, tail: tail.trim().toUpperCase() || undefined, source: 'manual' });
  };

  return (
    <form className="flight-form" onSubmit={submit} noValidate>
      <div className="field"><label htmlFor="f-date">Date</label>
        <input id="f-date" type="date" value={date} min="1950-01-01" max={`${year + 1}-12-31`} onChange={(e) => setDate(e.target.value)} /></div>
      <AirportField label="From" value={from} onChange={setFrom} />
      <AirportField label="To" value={to} onChange={setTo} />
      <div className="field"><label htmlFor="f-number">Flight number</label>
        <input id="f-number" value={number} placeholder="Optional" autoCapitalize="characters" onChange={(e) => setNumber(e.target.value)} /></div>
      <div className="field"><label htmlFor="f-tail">Tail number</label>
        <input id="f-tail" value={tail} placeholder="Optional" autoCapitalize="characters" onChange={(e) => setTail(e.target.value)} /></div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" type="submit">Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {onDelete && <button type="button" className="danger" onClick={onDelete}>Delete</button>}
      </div>
    </form>
  );
}
