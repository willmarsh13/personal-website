import { useEffect, useRef, useState } from 'react';

/** Copies text and reports back for a moment, so a button can say so. */
export function useCopy(): [state: 'idle' | 'copied' | 'failed', copy: (text: string) => Promise<boolean>] {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (text: string) => {
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { ok = false; }
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    if (ok) timer.current = window.setTimeout(() => setState('idle'), 2500);
    return ok;
  };
  return [state, copy];
}
