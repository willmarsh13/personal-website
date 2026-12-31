import { shareUrl } from '../lib/share';
import { shareTitle } from '../lib/share-title';
import type { Flight, Units } from '../lib/types';
import type { Shape } from '../render/recap';
import { useCopy } from './copy';

interface Props { flights: Flight[]; year: number; units: Units; shape: Shape; name: string }

export function ShareLink({ flights, year, units, shape, name }: Props) {
  const [state, copy] = useCopy();
  const url = shareUrl({ flights, year, units, shape, name });
  const title = shareTitle(name, year);
  const native = 'share' in navigator && matchMedia('(pointer: coarse)').matches;
  const send = async () => {
    if (!native) return void copy(url);
    try { await navigator.share({ title, url }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) void copy(url); }
  };
  return (
    <>
      <p className="lead">The link will say “{title}”. Anyone who has it can see these flights, their dates and any plane numbers.</p>
      <div className="actions end">
        <button className="primary" onClick={send}>{state === 'copied' ? 'Link copied' : native ? 'Share link' : 'Copy link'}</button>
      </div>
      {state === 'failed' && <><p className="error" role="alert">Your browser blocked copying. Copy the link below.</p>
        <input readOnly aria-label="Link to share" value={url} onFocus={(e) => e.target.select()} /></>}
    </>
  );
}
