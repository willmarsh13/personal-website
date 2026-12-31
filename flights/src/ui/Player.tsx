import { useEffect, useRef, useState } from 'react';
import { loadWorld } from '../render/globe';
import { SHAPES, type Recap, type Shape } from '../render/recap';

const HOLD = 1.2;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Player({ recap, shape, paused }: { recap: Recap; shape: Shape; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const time = useRef(calm() ? recap.duration - 0.5 : 0);
  const [playing, setPlaying] = useState(!calm());
  const { w, h } = SHAPES[shape];
  const running = playing && !paused;

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d', { alpha: false })!;
    let frame = 0, last = 0, alive = true;
    const draw = () => {
      const scale = Math.min(1, (c.clientWidth * Math.min(devicePixelRatio, 2)) / w) || 0.5;
      const cw = Math.round(w * scale), ch = Math.round(h * scale);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      recap.draw({ ctx, w, h, scale }, Math.min(time.current, recap.duration - 0.01));
      if (range.current) range.current.value = String(Math.min(time.current, recap.duration));
    };
    const loop = (now: number) => {
      if (!alive) return;
      if (last) time.current += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (time.current > recap.duration + HOLD) time.current = 0;
      draw();
      frame = requestAnimationFrame(loop);
    };
    void loadWorld().then(() => {
      if (!alive) return;
      draw();
      if (running) frame = requestAnimationFrame(loop);
    });
    const watch = new ResizeObserver(() => { if (!running) draw(); });
    watch.observe(c);
    const scrub = () => { time.current = +range.current!.value; if (!running) draw(); };
    const input = range.current!;
    input.addEventListener('input', scrub);
    return () => { alive = false; cancelAnimationFrame(frame); watch.disconnect(); input.removeEventListener('input', scrub); };
  }, [recap, running, w, h]);

  return (
    <div className={`player ${shape}`}>
      <canvas ref={canvas} style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label="Preview of your recap video"
        onClick={() => setPlaying(!playing)} />
      <div className="transport">
        <button className="icon" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5l11 7-11 7z'} /></svg>
        </button>
        <input ref={range} type="range" min={0} max={recap.duration} step={0.01} defaultValue={0} aria-label="Position in the video" />
      </div>
    </div>
  );
}
