import { useEffect, useRef } from 'react';
import { flightsFor } from '../lib/flights';
import { getStats } from '../lib/stats';
import type { Flight } from '../lib/types';
import { fit, toLonLat, toVec, airportVec, type Vec } from '../render/geo';
import { drawGlobe, drawPath, drawStops, loadWorld, uniqueRoutes, type Stop, type Surface } from '../render/globe';

/** The globe behind the page. New flights appear on it as they are added. */
export function Backdrop({ flights, year, still }: { flights: Flight[]; year: number; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const legs = getStats(flightsFor(flights, year))?.legs ?? [];
    const routes = uniqueRoutes(legs);
    const stops = new Map<string, Stop>();
    for (const l of legs) for (const a of [l.from, l.to]) {
      const s = stops.get(a.iata);
      if (s) s.weight++; else stops.set(a.iata, { iata: a.iata, v: airportVec(a), weight: 1, alpha: 1 });
    }
    let frame = 0, last = 0, alive = true;
    const started = performance.now();

    const draw = (now: number) => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const scale = Math.min(devicePixelRatio, 1.5);
      const cw = Math.round(w * scale), ch = Math.round(h * scale);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      const s: Surface = { ctx, w, h, scale };
      const wide = w >= 900;
      const half = wide ? Math.min(h * 0.46, w * 0.3) : w * 0.62;
      const points: Vec[] = [...stops.values()].map((p) => p.v);
      const framed = points.length ? fit(points, half, 1.6) : { look: toVec(-60, 28), radius: half, wide: true };
      const [lon, lat] = toLonLat(framed.look);
      const turn = calm || !framed.wide ? 0 : ((now - started) / 1000) * 2.4;
      const view = { look: toVec(lon + turn, lat), radius: framed.radius, x: wide ? w * 0.68 : w / 2, y: wide ? h / 2 : h * 0.34 };
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawGlobe(s, view);
      for (const r of routes) drawPath(s, view, r.a, r.b, { width: 2.6 });
      drawStops(s, view, [...stops.values()], { size: 14 });
      return framed.wide && !calm;
    };
    const loop = (now: number) => {
      if (!alive) return;
      // 30 frames a second is plenty for a slow turn, and easier on batteries.
      if (now - last > 30) { last = now; if (!draw(now)) return; }
      frame = requestAnimationFrame(loop);
    };
    const redraw = () => { cancelAnimationFrame(frame); last = 0; frame = requestAnimationFrame(loop); };
    redraw();
    void loadWorld().then(() => alive && redraw());
    addEventListener('resize', redraw);
    return () => { alive = false; cancelAnimationFrame(frame); removeEventListener('resize', redraw); };
  }, [flights, year, still]);

  return <canvas ref={ref} className="backdrop" aria-hidden="true" />;
}
