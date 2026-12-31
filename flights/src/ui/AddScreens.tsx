import { useRef, useState, type ReactNode } from 'react';
import { ASSISTANTS, type Assistant } from '../lib/assistants';
import { assistantPrompt } from '../lib/prompt';
import { useCopy } from './copy';
import { Link } from './router';

export interface AddProps {
  year: number;
  years: number[];
  busy?: { label: string; fraction: number };
  hasFlights: boolean;
  /** Keeps the chosen year in the address. */
  to: (path: string) => string;
  onYear: (y: number) => void;
  onFiles: (files: File[]) => void;
  onText: (text: string, fromAssistant: boolean) => void;
  onManual: () => void;
}

const Back = ({ to }: { to: string }) => <p className="back"><Link to={to}>Back</Link></p>;

function Options({ items }: { items: { to: string; title: string; detail?: string; preferred?: boolean }[] }) {
  return (
    <ul className="options">
      {items.map((o) => (
        <li key={o.to}><Link to={o.to} className={o.preferred ? 'preferred' : undefined}>
          <span><strong>{o.title}</strong>{o.detail && <small>{o.detail}</small>}</span>
        </Link></li>
      ))}
    </ul>
  );
}

export function Welcome({ to, hasFlights }: Pick<AddProps, 'to' | 'hasFlights'>) {
  return (
    <>
      <h1>Your year in flights</h1>
      <p className="lead">See everywhere you flew on a map, then save it as a video or pictures.</p>
      <div className="actions end"><Link className="button primary" to={to(hasFlights ? '/flights' : '/add')}>{hasFlights ? 'Continue' : 'Get started'}</Link></div>
    </>
  );
}

export function ChooseSource({ year, years, hasFlights, to, onYear }: AddProps) {
  return (
    <>
      <Back to={to(hasFlights ? '/flights' : '/')} />
      <h1>How do you want to add your flights?</h1>
      <div className="field inline"><label htmlFor="year">Year</label>
        <select id="year" value={year} onChange={(e) => onYear(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
      <Options items={[
        { to: to('/add/ai'), title: 'Ask your AI assistant', detail: 'Recommended. It can look through your email and calendar for you.', preferred: true },
        { to: to('/add/calendar'), title: 'Calendar', detail: 'Google, Apple or Outlook' },
        { to: to('/add/email'), title: 'Email', detail: 'Airline confirmations' },
        { to: to('/add/app'), title: 'Flight app', detail: 'Flighty, myFlightradar24 or OpenFlights' },
        { to: to('/add/type'), title: 'Type them in' },
      ]} />
      <p className="note center"><Link to={to('/example')}>See an example</Link></p>
    </>
  );
}

export function ChooseAssistant({ to }: AddProps) {
  return (
    <>
      <Back to={to('/add')} />
      <h1>Which assistant do you use?</h1>
      <p className="lead">It works best if the assistant is connected to your email or calendar.</p>
      <Options items={ASSISTANTS.map((a) => ({ to: to(`/add/ai/${a.id}`), title: a.name }))} />
    </>
  );
}

const label = (a: Assistant) => (a.id === 'other' ? 'your assistant' : a.name);

export function AskAssistant({ assistant: a, year, to, onAsked }: AddProps & { assistant: Assistant; onAsked: () => void }) {
  const [state, copy] = useCopy();
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const prompt = assistantPrompt(year);
  const copyPrompt = async () => { if (await copy(prompt)) setCopied(true); else setOpen(true); };
  const copyButton = (className = '') => (
    <button className={className} onClick={copyPrompt}>{state === 'copied' ? 'Copied' : copied ? 'Copy again' : 'Copy the question'}</button>
  );
  // The next page is waiting here when they come back with the answer.
  const openLink = (href: string, className: string) => (
    <a className={className} href={href} target="_blank" rel="noreferrer" onClick={() => setTimeout(onAsked, 300)}>Open {a.name}</a>
  );

  return (
    <>
      <Back to={to('/add/ai')} />
      <h1>Ask {label(a)} for your flights</h1>
      {a.fill ? (
        <>
          <p className="lead">We’ll open {a.name} with the question filled in. Send it, copy the answer, then come back here.</p>
          <div className="actions end">{openLink(a.fill(prompt), 'button primary')}{copyButton()}</div>
          <p className="note">If the message box is empty, copy the question and paste it in.</p>
        </>
      ) : (
        <>
          <ol className="steps">
            <li>Copy the question.</li>
            <li>Paste it into {label(a)} and send it.</li>
            <li>Copy the answer and come back here.</li>
          </ol>
          <div className="actions end">
            {copyButton(copied ? '' : 'primary')}
            {a.url && openLink(a.url, `button ${copied ? 'primary' : ''}`)}
          </div>
        </>
      )}
      {state === 'failed' && <p className="error" role="alert">Your browser blocked copying. Select the question below and copy it.</p>}
      <details className="more" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Read the question</summary><pre tabIndex={0}>{prompt}</pre></details>
      <p className="note"><Link to={to(`/add/ai/${a.id}/answer`)}>I have the answer</Link></p>
    </>
  );
}

export function PasteAnswer({ assistant: a, to, busy, onText }: AddProps & { assistant: Assistant }) {
  const [answer, setAnswer] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) setAnswer(text);
    } catch { /* Declined, so they can paste it themselves. */ }
    box.current?.focus();
  };
  return (
    <>
      <Back to={to(`/add/ai/${a.id}`)} />
      <h1>Paste the answer</h1>
      <p className="lead">Copy the whole reply from {label(a)} and paste it here.</p>
      <label htmlFor="answer" className="sr">Answer from {label(a)}</label>
      <textarea id="answer" ref={box} rows={7} value={answer} placeholder={'date,flight,from,to,airline,tail'} onChange={(e) => setAnswer(e.target.value)} />
      <div className="actions">
        <button className="primary" disabled={!answer.trim() || !!busy} onClick={() => onText(answer, true)}>Add flights</button>
        {'clipboard' in navigator && 'readText' in navigator.clipboard && <button onClick={paste}>Paste</button>}
      </div>
    </>
  );
}

const Outside = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const FILE_PAGES = {
  calendar: {
    title: 'Add your calendar', button: 'Choose calendar files', accept: '.ics,.ical,text/calendar',
    help: (
      <dl>
        <dt>Google Calendar</dt><dd>On a computer, open Settings, then <Outside href="https://calendar.google.com/calendar/r/settings/export">Import &amp; export</Outside>, then Export. Unzip the download and add the .ics files.</dd>
        <dt>Apple Calendar</dt><dd>On a Mac, select the calendar, then File, Export, Export.</dd>
        <dt>Outlook</dt><dd>Save the calendar, or a single event, as an .ics file.</dd>
      </dl>
    ),
  },
  email: {
    title: 'Add your flight emails', button: 'Choose email files', accept: '.eml,.mbox,.mbx,message/rfc822',
    help: (
      <dl>
        <dt>One confirmation</dt><dd>Download or save the message as an .eml file. In Gmail, open the message menu and choose Download message.</dd>
        <dt>All of them in Gmail</dt><dd>Label your flight emails, then export only that label with <Outside href="https://takeout.google.com/">Google Takeout</Outside>. Unzip it and add the .mbox file.</dd>
      </dl>
    ),
  },
  app: {
    title: 'Add from a flight app', button: 'Choose an export', accept: '.csv,.tsv,.txt,.json,text/csv',
    help: <p>Export your flights as a CSV from Flighty, myFlightradar24 or OpenFlights, then add the file here. This is the best source for tail numbers.</p>,
  },
};
export type FileSource = keyof typeof FILE_PAGES;
export const isFileSource = (s: string): s is FileSource => Object.hasOwn(FILE_PAGES, s);

export function AddFiles({ source, busy, to, onFiles }: AddProps & { source: FileSource }) {
  const files = useRef<HTMLInputElement>(null);
  const page = FILE_PAGES[source];
  return (
    <>
      <Back to={to('/add')} />
      <h1>{page.title}</h1>
      <div className="help">{page.help}</div>
      <input ref={files} type="file" multiple hidden accept={page.accept}
        onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <button className="drop" disabled={!!busy} onClick={() => files.current?.click()}>
        {busy ? <><strong>Reading {busy.label}</strong><progress value={busy.fraction || undefined} max={1} /></>
          : <><strong>{page.button}</strong><span>or drop them here</span></>}
      </button>
      <p className="note">Your files are read on this device and are never uploaded.</p>
    </>
  );
}

export function TypeFlights({ busy, to, onText, onManual }: AddProps) {
  const [text, setText] = useState('');
  return (
    <>
      <Back to={to('/add')} />
      <h1>Type your flights</h1>
      <p className="lead"><label htmlFor="paste">One flight per line. You can also paste a confirmation.</label></p>
      <textarea id="paste" rows={6} value={text} placeholder={'Mar 4 ATL to LAX DL1234\nMar 8 LAX to ATL DL88'} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <button className="primary" disabled={!text.trim() || !!busy} onClick={() => onText(text, false)}>Add flights</button>
        <button onClick={onManual}>Fill in a form instead</button>
      </div>
    </>
  );
}
