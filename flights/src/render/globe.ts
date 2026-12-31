import { geoArea, geoOrthographic, geoPath } from 'd3-geo';
import type { MultiLineString, MultiPolygon, Position } from 'geojson';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Leg } from '../lib/stats';
import { airportVec, angle, clamp, dot, slerp, toLonLat, toVec, unit, type Camera, type Vec } from './geo';

export const COLORS = {
  ink: '#0b2545', inkSoft: '#3d5878', route: '#d5203a', land: '#f7f9f6', sea: '#8dbfe0', skyTop: '#cfe3f1', skyBottom: '#eef5f9',
  border: 'rgba(60, 92, 122, 0.34)', state: 'rgba(60, 92, 122, 0.2)', coast: 'rgba(38, 82, 120, 0.45)',
};
export const FONT = '"Barlow", "Helvetica Neue", Arial, sans-serif';

/** Shapes with the part of the globe each one covers, so that whatever is out of view can be skipped. */
interface Layer<T extends MultiPolygon | MultiLineString> { type: T['type']; parts: { shape: T['coordinates'][number]; centre: Vec; reach: number }[] }
interface World {
  land: { fine: Layer<MultiPolygon>; medium: Layer<MultiPolygon>; coarse: Layer<MultiPolygon> };
  borders: Layer<MultiLineString>;
  states: Layer<MultiLineString>;
}

function layer<T extends MultiPolygon | MultiLineString>(geometry: T): Layer<T> {
  return {
    type: geometry.type,
    parts: (geometry.coordinates as T['coordinates'][number][]).map((shape) => {
      const points = (geometry.type === 'MultiPolygon' ? (shape as Position[][])[0] : (shape as Position[])).map((p) => toVec(p[0], p[1]));
      const centre = unit(points.reduce<Vec>((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]));
      return { shape, centre, reach: Math.max(...points.map((p) => angle(centre, p))) };
    }),
  };
}

const inView = <T extends MultiPolygon | MultiLineString>(l: Layer<T>, look: Vec, reach: number) => ({
  type: l.type, coordinates: l.parts.filter((p) => angle(look, p.centre) < reach + p.reach + 0.02).map((p) => p.shape),
}) as unknown as T;
let world: World | undefined;
let loading: Promise<void> | undefined;

/** Drops points closer than `step` degrees, which nobody can see on a small globe but which halve the drawing time. */
function thin(land: MultiPolygon, step: number): MultiPolygon {
  const coordinates = land.coordinates.map((polygon) => polygon.map((ring) => {
    const out = [ring[0]];
    for (const p of ring) {
      const q = out[out.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) out.push(p);
    }
    out.push(ring[ring.length - 1]);
    return out;
  }).filter((ring) => ring.length > 5)).filter((polygon) => polygon.length)
    // A sliver that collapses can turn inside out, which would flood the oceans.
    .filter((polygon) => geoArea({ type: 'Polygon', coordinates: polygon }) < Math.PI);
  return { type: 'MultiPolygon', coordinates };
}

/** Loads the map and fonts. Drawing before this resolves shows open sea. */
export function loadWorld(): Promise<void> {
  loading ??= (async () => {
    const [countries, us] = await Promise.all([
      import('world-atlas/countries-50m.json'), import('us-atlas/states-10m.json'),
      ...['500', '600', '700'].map((w) => document.fonts.load(`${w} 40px "Barlow"`)),
    ] as const);
    const w = countries.default as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
    const s = us.default as unknown as Topology<{ states: GeometryCollection }>;
    const land = feature(w, w.objects.land);
    const fine = land.features[0].geometry as MultiPolygon;
    world = {
      land: { fine: layer(fine), medium: layer(thin(fine, 0.14)), coarse: layer(thin(fine, 0.34)) },
      borders: layer(mesh(w, w.objects.countries, (a, b) => a !== b)),
      states: layer(mesh(s, s.objects.states, (a, b) => a !== b)),
    };
  })();
  return loading;
}

export interface Surface {
  ctx: CanvasRenderingContext2D;
  /** Size in layout pixels. */
  w: number;
  h: number;
  /** Canvas pixels per layout pixel. */
  scale: number;
}

export interface View extends Camera { x: number; y: number }

export function drawGlobe({ ctx, w, h, scale }: Surface, view: View) {
  const { x, y, radius: r } = view;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(1, COLORS.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(x, y, r * 0.98, x, y, r * 1.12);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const [lon, lat] = toLonLat(view.look);
  const projection = geoOrthographic().translate([x, y]).scale(r).rotate([-lon, -lat]).clipAngle(90).precision(0.6)
    .clipExtent([[-20, -20], [w + 20, h + 20]]);
  const path = geoPath(projection, ctx);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.sea;
  ctx.fill();

  if (world) {
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const size = r * scale;
    const corner = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    const reach = corner >= r ? Math.PI / 2 : Math.asin(corner / r);
    path(inView(size < 300 ? world.land.coarse : size < 700 ? world.land.medium : world.land.fine, view.look, reach));
    ctx.fillStyle = COLORS.land;
    ctx.fill();
    ctx.strokeStyle = COLORS.coast;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    path(inView(world.borders, view.look, reach));
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    path(inView(world.states, view.look, reach));
    ctx.strokeStyle = COLORS.state;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Daylight from the upper left gives the sphere its volume. It fades out as the map zooms in.
  const shade = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  shade.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  shade.addColorStop(0.86, 'rgba(12, 52, 94, 0.1)');
  shade.addColorStop(1, 'rgba(12, 52, 94, 0.34)');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = shade;
  ctx.fill();
}

interface Point { x: number; y: number; front: boolean }

function projector(view: View) {
  const f = view.look;
  const flat = Math.hypot(f[0], f[1]) || 1e-6;
  const east: Vec = [-f[1] / flat, f[0] / flat, 0];
  const north: Vec = [-f[2] * east[1], f[2] * east[0], f[0] * east[1] - f[1] * east[0]];
  return (v: Vec, height = 0): Point => {
    const k = 1 + height;
    const px = dot(v, east) * k, py = dot(v, north) * k;
    return { x: view.x + px * view.radius, y: view.y - py * view.radius, front: dot(v, f) > 0 || px * px + py * py > 1 };
  };
}

export interface Route { key: string; a: Vec; b: Vec; from: string; to: string; count: number }

/** One line per city pair, however many times it was flown. */
export function uniqueRoutes(legs: Leg[]): Route[] {
  const routes = new Map<string, Route>();
  for (const l of legs) {
    const key = routeKey(l);
    const r = routes.get(key);
    if (r) r.count++;
    else routes.set(key, { key, a: airportVec(l.from), b: airportVec(l.to), from: l.from.iata, to: l.to.iata, count: 1 });
  }
  return [...routes.values()];
}
export const routeKey = (l: Leg) => [l.from.iata, l.to.iata].sort().join('-');

const lift = (a: Vec, b: Vec) => Math.min(0.14, angle(a, b) * 0.13);

/** Draws a flight path. Returns the plane's position when the flight is still in the air. */
export function drawPath(s: Surface, view: View, a: Vec, b: Vec, opts: { progress?: number; width: number; alpha?: number }) {
  const { ctx } = s;
  const progress = clamp(opts.progress ?? 1);
  if (progress <= 0) return undefined;
  const at = projector(view);
  const top = lift(a, b);
  const steps = Math.max(12, Math.ceil(angle(a, b) * 60));
  const high: Point[] = [], ground: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * progress;
    const v = slerp(a, b, t);
    high.push(at(v, top * Math.sin(Math.PI * t)));
    ground.push(at(v));
  }
  const line = (points: Point[]) => {
    ctx.beginPath();
    let on = false;
    for (const p of points) {
      if (!p.front) on = false;
      else if (on) ctx.lineTo(p.x, p.y);
      else { ctx.moveTo(p.x, p.y); on = true; }
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(11, 37, 69, 0.13)';
  ctx.lineWidth = opts.width * 1.1;
  line(ground);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = opts.width + 4;
  line(high);
  ctx.strokeStyle = COLORS.route;
  ctx.lineWidth = opts.width;
  line(high);
  ctx.restore();
  const head = high[high.length - 1], prev = high[high.length - 2];
  return progress < 1 && head.front ? { x: head.x, y: head.y, heading: Math.atan2(head.y - prev.y, head.x - prev.x) } : undefined;
}

const PLANE = 'M30 0C30 2.6 27 4 23 4L11 4L-4 21L-9 21L-1 4L-14 4L-20 11L-24 11L-20.5 0L-24 -11L-20 -11L-14 -4L-1 -4L-9 -21L-4 -21L11 -4L23 -4C27 -4 30 -2.6 30 0Z';
let plane: Path2D | undefined;

export function drawPlane({ ctx }: Surface, p: { x: number; y: number; heading: number }, size = 1, alpha = 1) {
  plane ??= new Path2D(PLANE);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.heading);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 7;
  ctx.stroke(plane);
  ctx.fillStyle = COLORS.ink;
  ctx.fill(plane);
  ctx.restore();
}

export interface Stop { iata: string; v: Vec; weight: number; alpha: number }

/** Dots for every airport, and codes for as many as fit without touching. */
export function drawStops({ ctx, w, h }: Surface, view: View, stops: Stop[], opts: { labels?: boolean; size?: number } = {}) {
  const at = projector(view);
  const size = opts.size ?? 30;
  const seen = stops.map((s) => ({ s, p: at(s.v) }))
    .filter(({ s, p }) => s.alpha > 0 && dot(s.v, view.look) > 0.05 && p.x > -20 && p.x < w + 20 && p.y > -20 && p.y < h + 20)
    .sort((a, b) => b.s.weight - a.s.weight);
  ctx.save();
  const base = ctx.globalAlpha;
  for (const { s, p } of seen) {
    ctx.globalAlpha = base * s.alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, size * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = size * 0.11;
    ctx.strokeStyle = COLORS.ink;
    ctx.stroke();
  }
  if (opts.labels !== false) {
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    const boxes: [number, number, number, number][] = [];
    const gap = size * 0.5;
    for (const { s, p } of seen) {
      const width = ctx.measureText(s.iata).width;
      const spot = [[gap, 0], [-gap - width, 0], [-width / 2, -size * 0.95], [-width / 2, size * 0.95]]
        .map(([dx, dy]): [number, number, number, number] => [p.x + dx, p.y + dy - size / 2, p.x + dx + width, p.y + dy + size / 2])
        .find((b) => !boxes.some((o) => b[0] < o[2] + 6 && b[2] > o[0] - 6 && b[1] < o[3] + 2 && b[3] > o[1] - 2));
      if (!spot) continue;
      boxes.push(spot);
      ctx.globalAlpha = base * s.alpha;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = size * 0.24;
      ctx.strokeText(s.iata, spot[0], (spot[1] + spot[3]) / 2);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(s.iata, spot[0], (spot[1] + spot[3]) / 2);
    }
  }
  ctx.restore();
}
