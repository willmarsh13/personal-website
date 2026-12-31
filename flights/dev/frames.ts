// Contact sheet of recap frames, for checking the design: /dev/frames.html?shape=vertical&t=0,1,2
import '@fontsource/barlow/500.css'; import '@fontsource/barlow/600.css'; import '@fontsource/barlow/700.css';
import { loadAirports } from '../src/lib/airports';
import { flightsFor, mergeFlights } from '../src/lib/flights';
import { sampleFlights } from '../src/lib/sample';
import { getStats } from '../src/lib/stats';
import { loadWorld } from '../src/render/globe';
import { Recap, SHAPES, type Shape } from '../src/render/recap';

const q = new URLSearchParams(location.search);
const shape = (q.get('shape') ?? 'vertical') as Shape;
const only = q.get('only')?.split(',');
const scale = +(q.get('scale') ?? 0.4);
await Promise.all([loadAirports(), loadWorld()]);
let drafts = sampleFlights(2026);
if (only) drafts = only.map((p, i) => ({ date: `2026-0${(i % 9) + 1}-05`, from: p.slice(0, 3), to: p.slice(3), source: 'sample' as const }));
const stats = getStats(flightsFor(mergeFlights([], drafts).flights, 2026))!;
const recap = new Recap({ stats, year: 2026, units: 'mi', shape, name: q.get('name') ?? undefined });
const { w, h } = SHAPES[shape];
const add = (draw: (s: { ctx: CanvasRenderingContext2D; w: number; h: number; scale: number }) => void) => {
  const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; c.style.margin = '4px';
  const t0 = performance.now(); draw({ ctx: c.getContext('2d')!, w, h, scale }); c.title = `${Math.round(performance.now() - t0)}ms`; document.body.append(c);
};
if (q.get('stills')) for (const s of recap.stills) add((x) => recap.drawStill(x, s.id));
else for (const t of (q.get('t') ?? [0.03, 0.1, 0.3, 0.5, 0.7, 0.8, 0.87, 0.97].map((f) => f * recap.duration).join()).split(',')) add((x) => recap.draw(x, +t));
document.body.dataset.ready = [...document.querySelectorAll('canvas')].map((c) => c.title).join(' ');

// ?og=1 saves the link preview image as public/og.png's replacement.
if (q.get('og')) {
  const full = document.createElement('canvas'); full.width = 1200; full.height = 675;
  new Recap({ stats, year: 2026, units: 'mi', shape: 'wide' }).drawStill({ ctx: full.getContext('2d')!, w: 1920, h: 1080, scale: 0.625 }, 'map');
  const og = document.createElement('canvas'); og.width = 1200; og.height = 630; og.id = 'og';
  og.getContext('2d')!.drawImage(full, 0, -22); document.body.replaceChildren(og);
}
