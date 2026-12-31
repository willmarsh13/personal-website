import { useState } from 'react';
import { shareUrl } from '../lib/share';
import { cleanName, NAME_LENGTH, shareTitle } from '../lib/share-title';
import type { Flight, Units } from '../lib/types';
import type { Shape } from '../render/recap';
import { useCopy } from './copy';

interface Props { flights: Flight[]; year: number; units: Units; shape: Shape; name: string; onName: (name: string) => void }

export function ShareLink({ flights, year, units, shape, name, onName }: Props) {
  const [open, setOpen] = useState(false);
  const [state, copy] = useCopy();
  const url = () => shareUrl({ flights, year, units, shape, name });
  const title = shareTitle(name, year);
  const native = 'share' in navigator && matchMedia('(pointer: coarse)').matches;
  const send = () => (native ? navigator.share({ title, url: url() }).catch(() => {}) : copy(url()));

  if (!open) return <button onClick={() => setOpen(true)}>Share a link</button>;
  return (
    <div className="share">
      <div className="field"><label htmlFor="share-name">Your first name</label>
        <input id="share-name" autoFocus value={name} maxLength={NAME_LENGTH} placeholder="Optional" autoComplete="given-name"
          onChange={(e) => onName(e.target.value)} onBlur={(e) => onName(cleanName(e.target.value))} /></div>
      <p className="note">The link will say “{title}”. Anyone who has it can see these flights, their dates and any plane numbers.</p>
      <button className="primary" onClick={send}>{native ? 'Share link' : state === 'copied' ? 'Link copied' : 'Copy link'}</button>
      {state === 'failed' && <><p className="error" role="alert">Your browser blocked copying. Copy the link below.</p>
        <input readOnly aria-label="Link to share" value={url()} onFocus={(e) => e.target.select()} /></>}
    </div>
  );
}
