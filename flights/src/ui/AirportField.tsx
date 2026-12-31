import { useId, useState } from 'react';
import { getAirport, parseAirportCode, searchAirports, shortCity } from '../lib/airports';

interface Props { label: string; value: string; onChange: (iata: string) => void }

/** Type a city, airport name or code and pick from the matches. */
export function AirportField({ label, value, onChange }: Props) {
  const id = useId();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = open ? searchAirports(text) : [];

  const pick = (iata: string) => { setText(iata); onChange(iata); setOpen(false); };

  return (
    <div className="field airport">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} value={text} role="combobox" autoComplete="off" autoCapitalize="characters" spellCheck={false}
        placeholder="City or code" aria-expanded={matches.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={matches.length ? `${id}-${active}` : undefined}
        onFocus={(e) => e.target.select()}
        onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); onChange(parseAirportCode(e.target.value) ?? ''); }}
        onBlur={() => { setOpen(false); const code = parseAirportCode(text); if (code) pick(code); }}
        onKeyDown={(e) => {
          if (!matches.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % matches.length); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((active - 1 + matches.length) % matches.length); }
          if (e.key === 'Enter') { e.preventDefault(); pick(matches[active].iata); }
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      <span className="hint">{getAirport(value) ? shortCity(getAirport(value)!) : '\u00a0'}</span>
      {matches.length > 0 && (
        <ul className="matches" id={`${id}-list`} role="listbox">
          {matches.map((a, i) => (
            <li key={a.iata} id={`${id}-${i}`} role="option" aria-selected={i === active}
              onPointerDown={(e) => { e.preventDefault(); pick(a.iata); }}>
              <b>{a.iata}</b> {shortCity(a)} <span>{a.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
