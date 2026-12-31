import { useEffect, useMemo, useRef, useState } from 'react';
import { shortCity } from '../lib/airports';
import { formatDay } from '../lib/dates';
import type { Leg } from '../lib/stats';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const TICK = 55;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const cell = (s: string, n: number) => plain(s).slice(0, n).padEnd(n);

interface Props { legs: Leg[]; /** The flight being drawn. -1 before the first, and the number of flights once they are all done. */ current: number }

/** A split-flap departures board of the visitor's own flights, which land as the video reaches them. */
export function Board({ legs, current }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ rows: 7, wide: false });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => {
      const wide = e.contentRect.width >= 760;
      setSpace({ wide, rows: Math.max(3, Math.min(9, Math.floor(e.contentRect.height / (wide ? 56 : 42)))) });
    });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);

  const { rows, wide } = space;
  const page = Math.floor(Math.max(0, Math.min(current, legs.length - 1)) / rows);
  const lines = useMemo(() => Array.from({ length: rows }, (_, i) => {
    const n = page * rows + i, leg = legs[n];
    const city = wide ? 13 : 0;
    if (!leg) return { text: ' '.repeat(6 + 3 + 3 + city + 7), state: '' };
    const state = n < current ? 'landed' : n === current ? 'flying' : '';
    return {
      text: cell(formatDay(leg.flight.date), 6) + leg.from.iata + leg.to.iata + (city ? cell(shortCity(leg.to), city) : '')
        + cell(state === 'landed' ? 'Landed' : state === 'flying' ? 'In air' : 'On time', 7),
      state,
    };
  }), [rows, wide, page, legs, current]);
  const groups = wide ? [6, 3, 3, 13, 7] : [6, 3, 3, 7];
  const width = groups.reduce((a, b) => a + b, 0);

  // The flaps turn outside React: a few letters go past before each one settles.
  const flaps = useRef<{ target: string; left: number }[]>([]);
  const tiles = () => [...ref.current!.querySelectorAll<HTMLElement>('i')];
  const timer = useRef(0);
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const turn = () => {
    if (timer.current) return;
    timer.current = window.setInterval(() => {
      let moving = false;
      tiles().forEach((el, i) => {
        const f = flaps.current[i];
        if (!f || f.left <= 0) return;
        moving = true;
        f.left--;
        el.textContent = f.left ? LETTERS[Math.floor(Math.random() * LETTERS.length)] : f.target;
        el.animate([{ transform: 'rotateX(-75deg)', filter: 'brightness(1.5)' }, { transform: 'none', filter: 'none' }], TICK * 1.4);
      });
      if (!moving) { clearInterval(timer.current); timer.current = 0; }
    }, TICK);
  };
  useEffect(() => () => { clearInterval(timer.current); timer.current = 0; }, []);
  useEffect(() => {
    const text = lines.map((l) => l.text).join('');
    const all = tiles();
    flaps.current.length = all.length;
    all.forEach((el, i) => {
      const old = flaps.current[i];
      if (old?.target === text[i] && (el.textContent || ' ') === text[i]) return;
      if (calm) { el.textContent = text[i]; flaps.current[i] = { target: text[i], left: 0 }; return; }
      flaps.current[i] = { target: text[i], left: 2 + Math.floor(Math.random() * 5) + Math.floor((i % width) / 6) };
    });
    turn();
  }, [lines, width, calm]);

  /** Tapping the board sends a ripple of flaps out from that spot. */
  const ripple = (e: React.PointerEvent) => {
    if (calm) return;
    const at = tiles().indexOf(e.target as HTMLElement);
    if (at < 0) return;
    flaps.current.forEach((f, i) => {
      const away = Math.hypot((i % width) - (at % width), (Math.floor(i / width) - Math.floor(at / width)) * 1.6);
      if (away < 6) f.left = Math.max(f.left, 9 - Math.floor(away));
    });
    turn();
  };

  return (
    <div className={`board ${wide ? 'wide' : ''}`} ref={ref} aria-hidden="true" onPointerDown={ripple}>
      {lines.map((l, r) => (
        <div key={`${width}-${r}`} className={`line ${l.state}`}>
          {groups.map((n, g) => <span key={g}>{Array.from({ length: n }, (_, c) => <i key={c} />)}</span>)}
        </div>
      ))}
    </div>
  );
}
