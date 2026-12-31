import { useEffect, useMemo, useRef, useState } from 'react';
import { formatAround, formatCount, formatDistance, unitName, type Stats } from '../lib/stats';
import { NAME_LENGTH } from '../lib/share-title';
import type { Units } from '../lib/types';
import { canMakeVideo, makePictures, makeVideo, save, zip } from '../render/export';
import { Recap, SHAPES, type Shape } from '../render/recap';
import { Glass } from './Glass';
import { Player } from './Player';
import { ShareLink } from './ShareLink';

interface Props { stats: Stats; year: number; units: Units; sample: boolean; onUnits: (u: Units) => void; onBack: () => void }

type Job = { kind: 'video'; fraction: number } | { kind: 'pictures' };

const touch = () => matchMedia('(pointer: coarse)').matches;
const canShare = (files: File[]) => !!navigator.canShare?.({ files });

export function RecapScreen({ stats, year, units, sample, onUnits, onBack }: Props) {
  const [shape, setShape] = useState<Shape>('vertical');
  const [name, setName] = useState('');
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState('');
  const [video, setVideo] = useState<File>();
  const [pictures, setPictures] = useState<{ file: File; url: string; label: string }[]>([]);
  const [videoOk, setVideoOk] = useState(true);
  const abort = useRef<AbortController>(undefined);

  const recap = useMemo(() => new Recap({ stats, year, units, shape, name }), [stats, year, units, shape, name]);
  const flights = useMemo(() => stats.legs.map((l) => l.flight), [stats]);
  const prefix = `${year}-in-flights`;

  // Anything already made is out of date once the recap changes.
  useEffect(() => {
    setVideo(undefined);
    setPictures([]);
    return () => abort.current?.abort();
  }, [recap]);
  useEffect(() => () => pictures.forEach((p) => URL.revokeObjectURL(p.url)), [pictures]);
  useEffect(() => { void canMakeVideo(shape).then(setVideoOk); }, [shape]);

  const downloadVideo = async () => {
    setError('');
    if (video) return save(video, video.name);
    const control = (abort.current = new AbortController());
    setJob({ kind: 'video', fraction: 0 });
    try {
      const blob = await makeVideo(recap, shape, (fraction) => setJob({ kind: 'video', fraction }), control.signal);
      const file = new File([blob], `${prefix}.mp4`, { type: 'video/mp4' });
      setVideo(file);
      // Phones need a fresh tap to open the share sheet, which is how a video gets into Photos.
      if (!(touch() && canShare([file]))) save(file, file.name);
    } catch {
      if (!control.signal.aborted) setError('This browser could not make the video. The pictures will still work.');
    } finally {
      setJob(undefined);
    }
  };

  const loadPictures = async () => {
    if (pictures.length) return pictures;
    const made = (await makePictures(recap, shape, prefix)).map((file, i) => ({ file, url: URL.createObjectURL(file), label: recap.stills[i].label }));
    setPictures(made);
    return made;
  };
  const downloadPictures = async () => {
    setError('');
    setJob({ kind: 'pictures' });
    try {
      const files = (await loadPictures()).map((p) => p.file);
      if (!(touch() && canShare(files))) save(await zip(files), `${prefix}.zip`);
    } catch {
      setError('The pictures could not be saved. Try again.');
    } finally {
      setJob(undefined);
    }
  };
  const share = (files: File[]) => navigator.share({ files }).catch(() => {});

  return (
    <div className="recap">
      <Player recap={recap} shape={shape} paused={job?.kind === 'video'} />
      <Glass className="panel side">
        <h1>{sample ? 'Example recap' : `${year} in flights`}</h1>
        <p className="lead">{formatCount(stats.legs.length)} {stats.legs.length === 1 ? 'flight' : 'flights'}, {formatDistance(stats.km, units)} {unitName(units)}, {formatAround(stats.laps)} {stats.laps < 1 && 'of the way '}around the Earth.</p>

        <div className="field"><label htmlFor="name">First name on the video</label>
          <input id="name" value={name} maxLength={NAME_LENGTH} placeholder="Optional" autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></div>
        <fieldset className="choice"><legend>Shape</legend>
          {(Object.keys(SHAPES) as Shape[]).map((s) => (
            <label key={s}><input type="radio" name="shape" checked={shape === s} onChange={() => setShape(s)} /><span>{SHAPES[s].label}</span></label>
          ))}
          <p className="note">{SHAPES[shape].hint}. {recap.duration} seconds.</p>
        </fieldset>
        <fieldset className="choice"><legend>Distance</legend>
          {(['mi', 'km'] as const).map((u) => (
            <label key={u}><input type="radio" name="units" checked={units === u} onChange={() => onUnits(u)} /><span>{u === 'mi' ? 'Miles' : 'Kilometers'}</span></label>
          ))}
        </fieldset>

        <div className="downloads">
          {job?.kind === 'video' ? (
            <div className="making" role="status">
              <span>Making your video, {Math.round(job.fraction * 100)}%</span>
              <progress value={job.fraction} max={1} />
              <button onClick={() => abort.current?.abort()}>Cancel</button>
            </div>
          ) : (
            <>
              {videoOk && (video && canShare([video]) && touch()
                ? <button className="primary" onClick={() => share([video])}>Save or share video</button>
                : <button className="primary" disabled={!!job} onClick={downloadVideo}>Download video</button>)}
              {!sample && <ShareLink flights={flights} year={year} units={units} shape={shape} name={name} onName={setName} />}
              {pictures.length > 0 && touch() && canShare(pictures.map((p) => p.file))
                ? <button onClick={() => share(pictures.map((p) => p.file))}>Save or share pictures</button>
                : <button className={videoOk ? '' : 'primary'} disabled={!!job} onClick={downloadPictures}>{job ? 'Making pictures' : 'Download pictures'}</button>}
            </>
          )}
        </div>
        {!videoOk && <p className="note">This browser can’t make videos. Try the latest Chrome, Edge or Safari, or download the pictures.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {pictures.length > 0 && (
          <ul className="thumbs">
            {pictures.map((p) => (
              <li key={p.url}><button onClick={() => (touch() && canShare([p.file]) ? share([p.file]) : save(p.file, p.file.name))} aria-label={`Save picture: ${p.label}`} title={p.label}>
                <img src={p.url} alt="" /></button></li>
            ))}
          </ul>
        )}
        <div className="actions end"><button className="link" disabled={!!job} onClick={onBack}>{sample ? 'Add your own flights' : 'Edit flights'}</button></div>
      </Glass>
    </div>
  );
}
