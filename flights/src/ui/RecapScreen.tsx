import { useEffect, useMemo, useRef, useState } from 'react';
import { shortCity } from '../lib/airports';
import { cleanName, NAME_LENGTH } from '../lib/share-title';
import { formatAround, formatDistance, plural, unitName, type Stats } from '../lib/stats';
import type { Units } from '../lib/types';
import { canMakeVideo, makePictures, makeVideo, save, zip } from '../render/export';
import { Recap, SHAPES, type Shape } from '../render/recap';
import { Board } from './Board';
import { Glass } from './Glass';
import { Back, Options } from './Options';
import { Player } from './Player';
import { navigate } from './router';
import { ShareLink } from './ShareLink';

export interface Settings { name: string; units: Units; shape: Shape }
/** The steps after the recap itself, each with its own address. */
export const RECAP_STEPS = ['', 'name', 'distance', 'shape', 'save', 'link', 'done'];

interface Props {
  stats: Stats;
  year: number;
  settings: Settings;
  step: string;
  sample: boolean;
  /** The address of another step, keeping or changing the settings. */
  to: (step: string, change?: Partial<Settings>) => string;
  /** Where the flights can be changed. */
  editUrl: string;
}

type Wanted = 'video' | 'pictures' | 'both';
interface Picture { file: File; url: string; label: string }

const touch = () => matchMedia('(pointer: coarse)').matches;
const android = () => /Android/i.test(navigator.userAgent);
/** Apple's share sheet is the way into Photos. Elsewhere a plain download already lands in the gallery. */
const sheetFirst = () => touch() && !android();
const canShare = (files: File[]) => !!navigator.canShare?.({ files });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function RecapScreen({ stats, year, settings, step, sample, to, editUrl }: Props) {
  const { units, shape } = settings;
  const [name, setName] = useState(settings.name);
  const [job, setJob] = useState<{ label: string; fraction: number }>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [video, setVideo] = useState<File>();
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [videoOk, setVideoOk] = useState(true);
  const abort = useRef<AbortController>(undefined);

  const recap = useMemo(() => new Recap({ stats, year, units, shape, name }), [stats, year, units, shape, name]);
  const flights = useMemo(() => stats.legs.map((l) => l.flight), [stats]);
  const prefix = `${year}-in-flights`;

  useEffect(() => { setName(settings.name); }, [settings.name]);
  // Anything already made is out of date once the recap changes.
  useEffect(() => {
    setVideo(undefined);
    setPictures([]);
    setSaved('');
    setError('');
    return () => abort.current?.abort();
  }, [recap]);
  useEffect(() => () => pictures.forEach((p) => URL.revokeObjectURL(p.url)), [pictures]);
  useEffect(() => { void canMakeVideo(shape).then(setVideoOk); }, [shape]);

  const nothingMade = !video && !pictures.length;
  useEffect(() => {
    if ((step === 'done' && nothingMade && !job) || (step === 'link' && sample)) navigate(to('save'), true);
    // Leaving with the back button stops the work.
    if (step !== 'save') abort.current?.abort();
  }, [step, nothingMade, job, sample, to]);

  const saveVideo = (file: File) => { save(file, file.name); setSaved('Video saved to your downloads.'); };
  const savePictures = async (files: File[]) => {
    if (android()) for (const f of files) { save(f, f.name); await pause(350); }
    else save(await zip(files), `${prefix}.zip`);
    setSaved('Pictures saved to your downloads.');
  };

  const make = async (wanted: Wanted) => {
    setError('');
    setSaved('');
    const control = (abort.current = new AbortController());
    // Phones that go to sleep stop making the video.
    const awake = navigator.wakeLock?.request('screen').catch(() => undefined);
    let made: File | undefined, shots: Picture[] = [];
    try {
      if (wanted !== 'video') {
        setJob({ label: 'Making your pictures', fraction: 0 });
        await pause(400);
        shots = (await makePictures(recap, shape, prefix)).map((file, i) => ({ file, url: URL.createObjectURL(file), label: recap.stills[i].label }));
      }
      if (wanted !== 'pictures') {
        let shown = -1;
        const blob = await makeVideo(recap, shape, (fraction) => {
          const percent = Math.floor(fraction * 100);
          if (percent !== shown) { shown = percent; setJob({ label: 'Making your video', fraction }); }
        }, control.signal);
        made = new File([blob], `${prefix}.mp4`, { type: 'video/mp4' });
      }
      control.signal.throwIfAborted();
      if (wanted !== 'video') setPictures(shots);
      if (made) setVideo(made);
      navigate(to('done'));
      // The share sheet needs a fresh tap, so iPhones get a button for it instead.
      if (made && !(sheetFirst() && canShare([made]))) saveVideo(made);
      else if (!made && !(sheetFirst() && canShare(shots.map((s) => s.file)))) await savePictures(shots.map((s) => s.file));
    } catch {
      if (!control.signal.aborted) setError(wanted === 'pictures' ? 'The pictures could not be made. Try again.' : 'This browser could not make the video. The pictures will still work.');
    } finally {
      setJob(undefined);
      void awake?.then((lock) => lock?.release());
    }
  };

  /** Browsers can say yes to canShare and still refuse, so a refusal ends in a download rather than nothing. */
  const share = async (files: File[]) => {
    setError('');
    try {
      await navigator.share({ files });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      if (files.length === 1) save(files[0], files[0].name); else await savePictures(files);
      setSaved('Sharing didn’t work in this browser, so it was saved to your downloads instead.');
    }
  };

  if (job) {
    const now = recap.flightAt(job.fraction * recap.duration);
    const started = job.fraction * recap.duration > 2;
    return <Making label={job.label} fraction={job.fraction} stats={stats} current={now ? now.index : started ? stats.legs.length : -1}
      flying={!!now} onCancel={() => abort.current?.abort()} />;
  }

  const summary = `${plural(stats.legs.length, 'flight')}, ${formatDistance(stats.km, units)} ${unitName(units)}, ${formatAround(stats.laps)} ${stats.laps < 1 ? 'of the way ' : ''}around the Earth.`;
  const files = pictures.map((p) => p.file);

  const panel = () => {
    if (step === 'name') {
      const next = () => navigate(to('distance', { name: cleanName(name) }));
      return (
        <>
          <Back to={to('')} />
          <h1>What’s your first name?</h1>
          <p className="lead"><label htmlFor="name">It goes in the title. You can leave it out.</label></p>
          <form onSubmit={(e) => { e.preventDefault(); next(); }}>
            <input id="name" value={name} maxLength={NAME_LENGTH} autoComplete="given-name" enterKeyHint="next" onChange={(e) => setName(e.target.value)} />
            <div className="actions"><button className="primary">{name.trim() ? 'Next' : 'Skip'}</button></div>
          </form>
        </>
      );
    }
    if (step === 'distance') {
      return (
        <>
          <Back to={to('name')} />
          <h1>Miles or kilometers?</h1>
          <Options items={(['mi', 'km'] as const).map((u) => ({
            title: u === 'mi' ? 'Miles' : 'Kilometers', detail: `You flew ${formatDistance(stats.km, u)}`, onClick: () => navigate(to('shape', { units: u })),
          }))} />
        </>
      );
    }
    if (step === 'shape') {
      return (
        <>
          <Back to={to('distance')} />
          <h1>What shape do you want?</h1>
          <Options items={(Object.keys(SHAPES) as Shape[]).map((s) => ({ title: SHAPES[s].label, detail: SHAPES[s].hint, onClick: () => navigate(to('save', { shape: s })) }))} />
        </>
      );
    }
    if (step === 'save') {
      return (
        <>
          <Back to={to('shape')} />
          <h1>What do you want to save?</h1>
          <Options items={[
            ...(videoOk ? [{ title: 'Video', detail: `${recap.duration} seconds`, preferred: true, onClick: () => void make('video') }] : []),
            { title: 'Pictures', detail: `${recap.stills.length} pictures`, onClick: () => void make('pictures') },
            ...(videoOk ? [{ title: 'Both', onClick: () => void make('both') }] : []),
            ...(sample ? [] : [{ title: 'Just a link', detail: 'Send it to someone to watch', to: to('link') }]),
          ]} />
          {!videoOk && <p className="note">This browser can’t make videos. Try the latest Chrome, Edge or Safari, or save the pictures.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      );
    }
    if (step === 'link') {
      return <><Back to={to(nothingMade ? 'save' : 'done')} /><h1>Share a link</h1><ShareLink flights={flights} year={year} units={units} shape={shape} name={settings.name} /></>;
    }
    if (step === 'done') {
      return (
        <>
          <Back to={to('save')} />
          <h1>Ready to share</h1>
          {saved && <p className="lead" role="status">{saved}</p>}
          <div className="downloads">
            {video && (touch() && canShare([video]) ? (
              <>
                <button className="primary" onClick={() => share([video])}>{sheetFirst() ? 'Save or share video' : 'Share video'}</button>
                <button onClick={() => saveVideo(video)}>{sheetFirst() ? 'Download video as a file' : 'Download video again'}</button>
              </>
            ) : <button className="primary" onClick={() => saveVideo(video)}>Download video again</button>)}
            {files.length > 0 && (sheetFirst() && canShare(files)
              ? <button className={video ? '' : 'primary'} onClick={() => share(files)}>Save or share pictures</button>
              : <button className={video ? '' : 'primary'} onClick={() => savePictures(files)}>{video ? 'Download pictures' : 'Download pictures again'}</button>)}
          </div>
          {pictures.length > 0 && (
            <ul className="thumbs">
              {pictures.map((p) => (
                <li key={p.url}><button onClick={() => (sheetFirst() && canShare([p.file]) ? share([p.file]) : save(p.file, p.file.name))} aria-label={`Save picture: ${p.label}`} title={p.label}>
                  <img src={p.url} alt="" /></button></li>
              ))}
            </ul>
          )}
          <div className="downloads">{!sample && <button onClick={() => navigate(to('link'))}>Share a link</button>}
            <button onClick={() => navigate(to(''))}>Watch it again</button></div>
        </>
      );
    }
    return (
      <>
        <h1>{sample ? 'Example recap' : `Your ${year} in flights`}</h1>
        <p className="lead">{summary}</p>
        <div className="actions end">
          <button className="primary" onClick={() => navigate(to('name'))}>Save or share</button>
          <button onClick={() => navigate(editUrl)}>{sample ? 'Add your own flights' : 'Edit flights'}</button>
        </div>
      </>
    );
  };

  return (
    <div className={`recap ${step ? 'asking' : ''}`}>
      <Player recap={recap} shape={shape} paused={false} />
      <Glass className="panel side"><div className="step" key={step}>{panel()}</div></Glass>
    </div>
  );
}

function Making({ label, fraction, stats, current, flying, onCancel }:
{ label: string; fraction: number; stats: Stats; current: number; flying: boolean; onCancel: () => void }) {
  const percent = Math.round(fraction * 100);
  const leg = flying ? stats.legs[current] : undefined;
  useEffect(() => {
    document.documentElement.classList.add('busy');
    return () => document.documentElement.classList.remove('busy');
  }, []);
  return (
    <section className="making" aria-labelledby="making">
      <div className="making-top">
        <h2 id="making">{label}</h2>
        {fraction > 0 && <span className="percent" aria-hidden="true">{percent}%</span>}
      </div>
      <Board legs={stats.legs} current={current} />
      <progress value={fraction || undefined} max={1} aria-label={label} />
      <div className="making-end">
        <p>{leg ? `Now flying ${shortCity(leg.from)} to ${shortCity(leg.to)}` : current > 0 ? 'All flights have landed. Adding up your year.' : 'Getting ready for departure'}
          <small>Keep this page open. Tap the board to flip it.</small></p>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </section>
  );
}
