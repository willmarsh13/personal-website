import { useRef, useState } from 'react';
import { assistantPrompt } from '../lib/prompt';

interface Props {
  year: number;
  years: number[];
  busy?: { label: string; fraction: number };
  hasFlights: boolean;
  onYear: (y: number) => void;
  onFiles: (files: File[]) => void;
  onText: (text: string, fromAssistant: boolean) => void;
  onManual: () => void;
  onSample: () => void;
  onReview: () => void;
}

const ASSISTANTS = [
  ['Claude', 'https://claude.ai/new'], ['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/app'],
  ['Copilot', 'https://copilot.microsoft.com/'], ['Muse', 'https://www.meta.ai/'],
] as const;

export function AddScreen(p: Props) {
  const files = useRef<HTMLInputElement>(null);
  const [answer, setAnswer] = useState('');
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const prompt = assistantPrompt(p.year);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      getSelection()?.selectAllChildren(document.getElementById('prompt')!);
    }
  };

  return (
    <>
      <h1>Your year in flights</h1>
      <p className="lead">Add the flights you took and get a 10 second video of them on a map.</p>

      <div className="field inline"><label htmlFor="year">Year</label>
        <select id="year" value={p.year} onChange={(e) => p.onYear(+e.target.value)}>{p.years.map((y) => <option key={y}>{y}</option>)}</select></div>

      <input ref={files} type="file" multiple hidden accept=".ics,.ical,.eml,.mbox,.mbx,.csv,.tsv,.txt,.json,.md,text/calendar,message/rfc822,text/csv"
        onChange={(e) => { p.onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <button className="drop" disabled={!!p.busy} onClick={() => files.current?.click()}>
        {p.busy ? (
          <><strong>Reading {p.busy.label}</strong><progress value={p.busy.fraction || undefined} max={1} /></>
        ) : (
          <><strong>Choose files or drop them here</strong><span>Calendar, email or flight app export</span></>
        )}
      </button>
      <p className="note">Your files are read on this device and are never uploaded.</p>

      <div className="sources">
        <details name="source">
          <summary>Ask your AI assistant</summary>
          <p>Copy this prompt into the assistant you use. It works best if the assistant is connected to your email or calendar.</p>
          <pre id="prompt" tabIndex={0}>{prompt}</pre>
          <div className="actions">
            <button className="primary" onClick={copy}>{copied ? 'Copied' : 'Copy prompt'}</button>
            <span className="links">Open {ASSISTANTS.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer">{name}</a>)}</span>
          </div>
          <label htmlFor="answer">Paste the answer</label>
          <textarea id="answer" rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <button disabled={!answer.trim()} onClick={() => p.onText(answer, true)}>Add flights</button>
        </details>
        <details name="source">
          <summary>Calendar</summary>
          <dl>
            <dt>Google Calendar</dt><dd>On a computer, open Settings, then Import &amp; export, then Export. Unzip the download and add the .ics files.</dd>
            <dt>Apple Calendar</dt><dd>On a Mac, select the calendar, then File, Export, Export.</dd>
            <dt>Outlook</dt><dd>Save the calendar, or a single event, as an .ics file.</dd>
          </dl>
        </details>
        <details name="source">
          <summary>Email</summary>
          <dl>
            <dt>One confirmation</dt><dd>Download or save the message as an .eml file. In Gmail, open the message menu and choose Download message.</dd>
            <dt>All of them in Gmail</dt><dd>Label your flight emails, then export only that label with <a href="https://takeout.google.com/" target="_blank" rel="noreferrer">Google Takeout</a>. Unzip it and add the .mbox file.</dd>
          </dl>
        </details>
        <details name="source">
          <summary>Flight app</summary>
          <p>Export your flights as a CSV from Flighty, myFlightradar24 or OpenFlights. This is the best source for tail numbers.</p>
        </details>
        <details name="source">
          <summary>Paste or type</summary>
          <label htmlFor="paste">One flight per line, or a copied confirmation</label>
          <textarea id="paste" rows={4} value={text} placeholder={'Mar 4 ATL to LAX DL1234\nMar 8 LAX to ATL DL88'} onChange={(e) => setText(e.target.value)} />
          <div className="actions">
            <button disabled={!text.trim()} onClick={() => p.onText(text, false)}>Add flights</button>
            <button onClick={p.onManual}>Fill in a form instead</button>
          </div>
        </details>
      </div>

      <div className="actions end">
        {p.hasFlights ? <button className="primary" onClick={p.onReview}>Back to your flights</button>
          : <button className="link" onClick={p.onSample}>See an example first</button>}
      </div>
    </>
  );
}
