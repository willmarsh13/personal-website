import { shortCity } from '../lib/airports';
import { formatDay } from '../lib/dates';
import { formatCount, formatDistance, formatAround, formatLaps, plural, unitName, type Leg, type Stats } from '../lib/stats';
import type { Units } from '../lib/types';
import { airportVec, angle, clamp, ease, fit, fitMost, lerp, mixCamera, settle, slerp, toLonLat, toVec, unit, type Camera, type Vec } from './geo';
import { drawGlass, type Rect } from './glass';
import { COLORS, drawGlobe, drawPath, drawPlane, drawStops, FONT, routeKey, uniqueRoutes, type Route, type Stop, type Surface, type View } from './globe';

export type Shape = 'vertical' | 'square' | 'wide';
export const SHAPES: Record<Shape, { w: number; h: number; label: string; hint: string }> = {
  vertical: { w: 1080, h: 1920, label: 'Vertical', hint: 'Stories, Reels, TikTok' },
  square: { w: 1080, h: 1080, label: 'Square', hint: 'Feed posts' },
  wide: { w: 1920, h: 1080, label: 'Widescreen', hint: 'YouTube, slides' },
};

export interface RecapInput { stats: Stats; year: number; name?: string; units: Units; shape: Shape }

type Panel = 'routes' | 'distance' | 'extremes' | 'favorites' | 'summary';
interface Row { label: string; value: string; detail?: string }

interface Layout {
  title: { x: number; y: number; size: number; width: number };
  panel: { x: number; w: number; bottom: number };
  globe: { x: number; half: number; top: number };
  /** Rows in the closing summary sit in this many columns. */
  columns: number;
}

// Vertical keeps text out of the strips that Instagram and TikTok cover with their own buttons.
const LAYOUTS: Record<Shape, Layout> = {
  vertical: { title: { x: 72, y: 322, size: 104, width: 936 }, panel: { x: 60, w: 960, bottom: 1590 }, globe: { x: 540, half: 490, top: 385 }, columns: 1 },
  square: { title: { x: 60, y: 128, size: 84, width: 960 }, panel: { x: 48, w: 984, bottom: 1032 }, globe: { x: 540, half: 420, top: 165 }, columns: 2 },
  wide: { title: { x: 84, y: 168, size: 96, width: 760 }, panel: { x: 72, w: 760, bottom: 1000 }, globe: { x: 1370, half: 490, top: 0 }, columns: 1 },
};

const ROUTES_START = 1.1, FADE = 0.45;
/** Seconds each closing panel stays up. */
const HOLD = { distance: 3, extremes: 3, favorites: 3, summary: 4.5 };
/** Seconds for a typical flight, and for a year with only a couple of them. */
const PER_FLIGHT = 1.2, PER_FLIGHT_FEW = 2.2;
/** Busy years speed up rather than run past a minute, which keeps the video easy to post. */
const MAX_SECONDS = 60;

export interface Still { id: string; label: string }

export class Recap {
  readonly size: { w: number; h: number };
  readonly stills: Still[];
  /** Length of the video in seconds. It grows with the number of flights. */
  readonly duration: number;
  private layout: Layout;
  private routes: Route[];
  private flights: { leg: Leg; key: string; a: Vec; b: Vec; start: number; length: number }[];
  private stops: { iata: string; v: Vec; weight: number; first: number }[];
  private runningKm: number[];
  private everything: Camera & { wide: boolean };
  private longest: Camera;
  private hasExtremes: boolean;
  private routesEnd: number;
  private cues: { panel: Panel; at: number }[];
  private rows: Row[];
  private favorites: Row[];

  constructor(private input: RecapInput) {
    const { stats, shape, units } = input;
    this.size = SHAPES[shape];
    this.layout = LAYOUTS[shape];
    this.routes = uniqueRoutes(stats.legs);
    const half = this.layout.globe.half;

    this.hasExtremes = routeKey(stats.longest) !== routeKey(stats.shortest);
    const n = stats.legs.length;
    const panels = (['distance', 'extremes', 'favorites', 'summary'] as const).filter((p) => p !== 'extremes' || this.hasExtremes);
    const closing = panels.reduce((sum, p) => sum + HOLD[p], 0);
    const flying = Math.min(n * (n <= 3 ? PER_FLIGHT_FEW : PER_FLIGHT), MAX_SECONDS - ROUTES_START - closing);
    // Flights run back to back, so only one plane is ever in the air. Longer ones get a little more time.
    const weights = stats.legs.map((l) => 0.7 + Math.sqrt(l.km / 12000));
    const weight = weights.reduce((x, y) => x + y, 0);
    let clock = ROUTES_START;
    this.flights = stats.legs.map((leg, i) => {
      const length = (flying * weights[i]) / weight;
      const start = clock;
      clock += length;
      return { leg, key: routeKey(leg), a: airportVec(leg.from), b: airportVec(leg.to), length, start };
    });
    this.routesEnd = clock + 0.3;
    this.cues = [{ panel: 'routes', at: ROUTES_START - 0.35 }];
    let at = this.routesEnd;
    for (const panel of panels) { this.cues.push({ panel, at }); at += HOLD[panel]; }
    this.duration = Math.round(at);
    let km = 0;
    this.runningKm = stats.legs.map((l) => (km += l.km));

    const stops = new Map<string, { iata: string; v: Vec; weight: number; first: number }>();
    for (const f of this.flights) {
      for (const [a, v, t] of [[f.leg.from, f.a, f.start], [f.leg.to, f.b, f.start + f.length]] as const) {
        const s = stops.get(a.iata);
        if (s) { s.weight++; s.first = Math.min(s.first, t); } else stops.set(a.iata, { iata: a.iata, v, weight: 1, first: t });
      }
    }
    this.stops = [...stops.values()];
    this.everything = fitMost(this.stops, half, 8);
    const l = stats.longest;
    const a = airportVec(l.from), b = airportVec(l.to);
    this.longest = { look: slerp(a, b, 0.5), radius: fit([a, slerp(a, b, 0.5), b], half, 6).radius };

    const dist = (x: number) => `${formatDistance(x, units)} ${units}`;
    const pair = (x: Leg) => `${x.from.iata} to ${x.to.iata}`;
    this.favorites = [
      { label: 'Most visited airport', value: stats.topAirport.label, detail: `${stats.topAirport.detail}, ${plural(stats.topAirport.count, 'time')}` },
      ...(stats.topAirline ? [{ label: 'Most flown airline', value: stats.topAirline.label, detail: plural(stats.topAirline.count, 'flight') }] : []),
      ...(stats.topTail ? [{ label: 'Most flown plane', value: stats.topTail.label, detail: plural(stats.topTail.count, 'flight') }] : []),
    ];
    this.rows = [
      { label: 'Flights', value: formatCount(n) },
      { label: unitName(units) === 'miles' ? 'Miles' : 'Kilometers', value: formatDistance(stats.km, units) },
      { label: 'Around the Earth', value: formatAround(stats.laps) },
      { label: 'Airports', value: stats.countries > 1 ? `${formatCount(stats.airports)} in ${stats.countries} countries` : formatCount(stats.airports) },
      { label: 'Longest', value: pair(stats.longest), detail: dist(stats.longest.km) },
      ...(this.hasExtremes ? [{ label: 'Shortest', value: pair(stats.shortest), detail: dist(stats.shortest.km) }] : []),
      ...(stats.topAirline ? [{ label: 'Top airline', value: stats.topAirline.label }] : []),
      ...(stats.topTail ? [{ label: 'Top plane', value: stats.topTail.label, detail: plural(stats.topTail.count, 'flight') }]
        : stats.topAirport.count > 1 ? [{ label: 'Top airport', value: stats.topAirport.label, detail: plural(stats.topAirport.count, 'time') }] : []),
    ];
    this.stills = [
      { id: 'map', label: 'Map' }, { id: 'distance', label: 'Distance' },
      ...(this.hasExtremes ? [{ id: 'extremes', label: 'Longest and shortest' }] : []),
      { id: 'favorites', label: 'Favorites' }, { id: 'summary', label: 'Summary' },
    ];
  }

  /** Draws the video at `t` seconds. */
  draw(s: Surface, t: number) {
    let index = -1;
    this.cues.forEach((c, i) => { if (t >= c.at) index = i; });
    const now = this.cues[Math.max(index, 0)];
    const mix = index < 0 ? 0 : ease((t - now.at) / FADE);
    const previous = index > 0 ? this.cues[index - 1].panel : undefined;
    const lit = this.cues.find((c) => c.panel === 'extremes');
    const spotlight = lit ? ease((t - lit.at) / 0.8) * (1 - ease((t - lit.at - HOLD.extremes) / 0.8)) : 0;
    this.scene(s, { t, camera: this.camera(t, spotlight), spotlight, panel: now.panel, previous, mix });
  }

  /** The flight under way at `t`, if any. There is never more than one. */
  flightAt(t: number): { index: number; progress: number } | undefined {
    let index = -1;
    this.flights.forEach((f, i) => { if (t >= f.start) index = i; });
    if (index < 0) return undefined;
    const progress = (t - this.flights[index].start) / this.flights[index].length;
    return progress < 1 ? { index, progress } : undefined;
  }

  /** Draws one of the pictures. */
  drawStill(s: Surface, id: string) {
    const spotlight = id === 'extremes' ? 1 : 0;
    const camera = spotlight ? this.longest : this.everything;
    this.scene(s, { t: this.duration, camera, spotlight, panel: id === 'map' ? 'routes' : (id as Panel), mix: 1 });
  }

  private camera(t: number, spotlight: number): Camera {
    const { half } = this.layout.globe;
    const first = this.flights[0];
    const [lon, lat] = toLonLat(first.a);
    const opening: Camera = { look: toVec(lon - 50 + t * 24, clamp(lat, -35, 35) * 0.6), radius: half * 0.96 };

    // Hopping between far and near flights should not swing the zoom about.
    const closest = Math.max(3.4, this.everything.radius / half);
    let look: Vec = [0, 0, 0], zoom = 0, total = 0, zoomTotal = 0;
    for (const f of this.flights) {
      const centre = f.start + f.length / 2;
      const p = ease((t - f.start) / f.length);
      const arc = angle(f.a, f.b);
      // Short flights are framed whole. Long ones are followed, because both ends never fit on one side.
      const at = slerp(f.a, f.b, lerp(0.5, p, clamp((arc - 0.5) / 1)));
      const w = Math.exp(-(((t - centre) / Math.max(0.5, f.length * 0.55)) ** 2)) + 1e-9;
      look = [look[0] + at[0] * w, look[1] + at[1] * w, look[2] + at[2] * w];
      total += w;
      const wz = Math.exp(-(((t - centre) / 1.6) ** 2)) + 1e-9;
      zoom += wz * Math.log(clamp(0.8 / Math.sin(clamp(arc * 0.62 + 0.06, 0, Math.PI / 2)), 1, closest));
      zoomTotal += wz;
    }
    const following: Camera = { look: unit([look[0] / total, look[1] / total, look[2] / total]), radius: half * Math.exp(zoom / zoomTotal) };

    const [aLon, aLat] = toLonLat(this.everything.look);
    const drift = (t - this.routesEnd - 6) * 0.4;
    const overall: Camera = { look: toVec(aLon + drift, aLat), radius: this.everything.radius * (1 + (t - this.routesEnd) * 0.002) };

    let camera = mixCamera(opening, following, ease((t - 0.35) / 1));
    camera = mixCamera(camera, overall, ease((t - this.routesEnd + 0.1) / 1.4));
    return mixCamera(camera, this.longest, spotlight);
  }

  private scene(s: Surface, o: { t: number; camera: Camera; spotlight: number; panel: Panel; previous?: Panel; mix: number }) {
    const { ctx, w, h } = s;
    const { panel, globe } = this.layout;
    ctx.save();
    ctx.setTransform(s.scale, 0, 0, s.scale, 0, 0);

    const height = o.previous ? lerp(this.panelHeight(o.previous), this.panelHeight(o.panel), o.mix) : this.panelHeight(o.panel);
    const appear = o.previous ? 1 : o.mix;
    const beside = this.input.shape === 'wide';
    const clear = beside ? h : panel.bottom - height * appear;
    // As the panel grows the globe shrinks a little, stays below the title and tucks behind the glass.
    const { half, top } = globe;
    const room = beside ? 1 : clamp((clear - top) / (2 * half), 0.5, 1);
    const radius = Math.max(o.camera.radius * room, Math.min(o.camera.radius, half * clamp(room * 1.4, 0.74, 1)));
    const round = clamp((1.6 * half - o.camera.radius) / (0.5 * half));
    const y = beside ? h / 2 : lerp((top + clear) / 2, Math.max(top + radius, (top + clear) / 2), round);
    // The panel hides the bottom of a whole globe, so tip it until what matters sits in the part still showing.
    const [lon, lat] = toLonLat(o.camera.look);
    const tip = beside ? 0 : Math.asin(clamp((y - (top + clear) / 2) / radius, 0, 0.7)) * (180 / Math.PI);
    const view: View = { look: toVec(lon, Math.max(-80, lat - tip)), radius, x: globe.x, y };

    drawGlobe(s, view);
    this.drawRoutes(s, view, o.t, o.spotlight);
    this.drawTitle(s, o.t);

    if (o.mix > 0 || o.previous) {
      const rect: Rect = { x: panel.x, y: panel.bottom - height + (1 - appear) * 40, w: panel.w, h: height };
      drawGlass(s, rect, 52, appear);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 52);
      ctx.clip();
      if (o.previous && o.mix < 0.5) this.drawPanel(s, o.previous, rect, 1 - o.mix * 2, o.t);
      if (!o.previous || o.mix >= 0.5) this.drawPanel(s, o.panel, rect, o.previous ? o.mix * 2 - 1 : o.mix, o.t);
      ctx.restore();
    }

    ctx.font = `500 ${beside ? 26 : 28}px ${FONT}`;
    ctx.fillStyle = COLORS.inkSoft;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = beside ? 'right' : 'center';
    if (this.input.shape !== 'square') ctx.fillText('flights.willmarsh.dev', beside ? w - 60 : w / 2, beside ? h - 48 : panel.bottom + 58);
    ctx.restore();
  }

  private drawTitle(s: Surface, t: number) {
    const { ctx, w } = s;
    const { x, y, size, width } = this.layout.title;
    const beside = this.input.shape === 'wide';
    const fade = beside ? ctx.createLinearGradient(0, 0, w * 0.5, 0) : ctx.createLinearGradient(0, 0, 0, y + size * 0.9);
    fade.addColorStop(0, 'rgba(214, 231, 243, 0.94)');
    fade.addColorStop(0.6, 'rgba(214, 231, 243, 0.72)');
    fade.addColorStop(1, 'rgba(214, 231, 243, 0)');
    ctx.fillStyle = fade;
    if (beside) ctx.fillRect(0, 0, w * 0.5, s.h); else ctx.fillRect(0, 0, w, y + size * 0.9);

    const name = this.input.name?.trim();
    const text = name ? `${name}’s ${this.input.year} in flights` : `${this.input.year} in flights`;
    const enter = settle((t + 0.25) / 0.8);
    ctx.save();
    ctx.globalAlpha = enter;
    this.text(ctx, text, x, y + (1 - enter) * 30, { size, weight: 700, width });
    ctx.restore();
  }

  private drawRoutes(s: Surface, view: View, t: number, spotlight: number) {
    const { longest, shortest } = this.input.stats;
    const lit = new Set([routeKey(longest), routeKey(shortest)]);
    const now = this.flightAt(t);
    const active = now && this.flights[now.index];
    const flown = new Set(this.flights.filter((f, i) => t >= f.start && i !== now?.index).map((f) => f.key));
    const crowd = clamp(1.15 - this.routes.length / 160, 0.6, 1);
    let plane: { x: number; y: number; heading: number } | undefined;
    for (const pass of [false, true]) {
      for (const r of this.routes) {
        const flying = active?.key === r.key;
        if ((!flown.has(r.key) && !flying) || lit.has(r.key) !== pass) continue;
        const alpha = pass ? 1 : 1 - spotlight * 0.82;
        const width = (5 + Math.min(4, Math.log2(r.count)) * 1.2) * crowd + (pass ? spotlight * 3 : 0);
        if (flown.has(r.key)) drawPath(s, view, r.a, r.b, { width, alpha });
        if (flying) plane = drawPath(s, view, active.a, active.b, { width, alpha: flown.has(r.key) ? 0 : alpha, progress: ease(now!.progress) });
      }
    }
    const ends = new Set([longest.from.iata, longest.to.iata, shortest.from.iata, shortest.to.iata]);
    drawStops(s, view, this.stops.map((p): Stop => ({
      iata: p.iata, v: p.v, weight: p.weight + (spotlight > 0.5 && ends.has(p.iata) ? 1e4 : 0),
      alpha: ease((t - p.first) / 0.25) * (ends.has(p.iata) ? 1 : 1 - spotlight),
    })), { size: this.input.shape === 'wide' ? 28 : 32 });
    if (plane && active) drawPlane(s, plane, clamp((angle(active.a, active.b) * view.radius) / 260, 0.55, 1.35));
  }

  private panelHeight(panel: Panel) {
    const rows = Math.ceil(this.rows.length / this.layout.columns);
    switch (panel) {
      case 'routes': return 250;
      case 'distance': return 380;
      case 'extremes': return 380;
      case 'favorites': return 76 + this.favorites.length * 150;
      case 'summary': return 60 + rows * (this.layout.columns > 1 ? 92 : 74);
    }
  }

  private drawPanel(s: Surface, panel: Panel, r: Rect, alpha: number, t: number) {
    const { ctx } = s;
    const { stats, units } = this.input;
    const pad = 52, x = r.x + pad, right = r.x + r.w - pad, width = r.w - pad * 2;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);

    if (panel === 'routes') {
      const n = this.flights.length;
      let count = 0, km = 0, last = this.flights[0];
      this.flights.forEach((f, i) => {
        const p = ease((t - f.start) / f.length);
        if (p > 0) last = f;
        if (p >= 0.5) count = i + 1;
        km += p * (this.runningKm[i] - (this.runningKm[i - 1] ?? 0));
      });
      const over = t >= this.routesEnd;
      const named = this.flights.reduce((sum, f) => sum + f.length, 0) / n >= 0.9;
      // Flight by flight when there is time to read it, otherwise the month.
      const caption = over ? `${plural(stats.airports, 'airport')}${stats.countries > 1 ? `, ${stats.countries} countries` : ''}`
        : named ? `${shortCity(last.leg.from)} to ${shortCity(last.leg.to)}` : formatDay(last.leg.flight.date, { month: 'long' });
      this.text(ctx, caption, x, r.y + 78, { size: 42, weight: 500, color: COLORS.inkSoft, width: over || !named ? width : width - 150 });
      if (!over && named) this.text(ctx, formatDay(last.leg.flight.date), right, r.y + 78, { size: 42, weight: 500, color: COLORS.inkSoft, align: 'right' });
      const size = this.input.shape === 'wide' ? 84 : 104;
      // Placed for the final count, so the distance does not shift as the numbers climb.
      ctx.font = `700 ${size}px ${FONT}`;
      const widest = ctx.measureText(formatCount(n)).width;
      ctx.font = `500 42px ${FONT}`;
      const second = Math.max(r.x + r.w * 0.38, x + widest + ctx.measureText('flights').width + 14 + 48);
      this.figure(ctx, formatCount(count), count === 1 ? 'flight' : 'flights', x, r.y + 190, size);
      this.figure(ctx, formatDistance(km, units), unitName(units), second, r.y + 190, size);
    }

    if (panel === 'distance') {
      const p = settle((t - this.routesEnd - 0.35) / 1.2);
      const whole = stats.laps >= 1;
      const figure = (v: number) => (whole ? formatLaps(v) : formatAround(v));
      const used = this.text(ctx, figure(stats.laps * p), x - 6, r.y + 204, { size: 200, weight: 700 });
      const at = x + Math.max(used, ctx.measureText(figure(stats.laps)).width) + 34;
      this.text(ctx, whole ? 'times' : 'of the way', at, r.y + 128, { size: 62, weight: 600, width: right - at });
      this.text(ctx, 'around the Earth', at, r.y + 200, { size: 62, weight: 600, width: right - at });
      this.track(ctx, x, r.y + 258, width, stats.laps * p);
      this.text(ctx, `${formatDistance(stats.km, units)} ${unitName(units)} on ${plural(stats.legs.length, 'flight')}`, x, r.y + 334, { size: 40, weight: 500, color: COLORS.inkSoft, width });
    }

    if (panel === 'extremes') {
      this.entry(ctx, 'Longest flight', stats.longest, x, right, r.y);
      this.rule(ctx, x, right, r.y + r.h / 2);
      this.entry(ctx, 'Shortest flight', stats.shortest, x, right, r.y + r.h / 2 - 8);
    }

    if (panel === 'favorites') {
      this.favorites.forEach((f, i) => {
        const y = r.y + 38 + i * 150;
        if (i) this.rule(ctx, x, right, y);
        this.text(ctx, f.label, x, y + 54, { size: 36, weight: 500, color: COLORS.inkSoft });
        if (f.detail) this.text(ctx, f.detail, right, y + 54, { size: 36, weight: 500, color: COLORS.inkSoft, align: 'right', width: width * 0.55 });
        this.text(ctx, f.value, x, y + 118, { size: 62, weight: 700, width });
      });
    }

    if (panel === 'summary') {
      const { columns } = this.layout;
      const perColumn = Math.ceil(this.rows.length / columns);
      const gap = 56, colWidth = (width - gap * (columns - 1)) / columns;
      const step = (r.h - 60) / perColumn;
      this.rows.forEach((row, i) => {
        const cx = x + Math.floor(i / perColumn) * (colWidth + gap), cr = cx + colWidth;
        const y = r.y + 30 + (i % perColumn) * step;
        if (i % perColumn) this.rule(ctx, cx, cr, y);
        if (columns > 1) {
          this.text(ctx, row.label, cx, y + 36, { size: 27, weight: 500, color: COLORS.inkSoft });
          if (row.detail) this.text(ctx, row.detail, cr, y + 74, { size: 27, weight: 500, color: COLORS.inkSoft, align: 'right' });
          this.text(ctx, row.value, cx, y + 76, { size: 40, weight: 700, width: colWidth * (row.detail ? 0.64 : 1) });
          return;
        }
        const base = y + step / 2 + 14;
        this.text(ctx, row.label, cx, base, { size: 38, weight: 500, color: COLORS.inkSoft });
        const used = this.text(ctx, row.value, cr, base, { size: 42, weight: 700, align: 'right', width: colWidth * 0.6 });
        if (row.detail) this.text(ctx, row.detail, cr - used - 20, base, { size: 36, weight: 500, color: COLORS.inkSoft, align: 'right' });
      });
    }
    ctx.restore();
  }

  private entry(ctx: CanvasRenderingContext2D, label: string, leg: Leg, x: number, right: number, y: number) {
    const { units } = this.input;
    this.text(ctx, label, x, y + 72, { size: 36, weight: 500, color: COLORS.inkSoft });
    this.text(ctx, `${shortCity(leg.from)} to ${shortCity(leg.to)}`, right, y + 72, { size: 36, weight: 500, color: COLORS.inkSoft, align: 'right', width: (right - x) * 0.66 });
    const size = this.input.shape === 'wide' ? 58 : 74;
    this.text(ctx, `${leg.from.iata} to ${leg.to.iata}`, x, y + 150, { size, weight: 700 });
    this.text(ctx, `${formatDistance(leg.km, units)} ${units}`, right, y + 150, { size, weight: 700, align: 'right' });
  }

  /** One segment per lap of the Earth, filled as far as the year got. */
  private track(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, laps: number) {
    const total = Math.max(1, Math.ceil(this.input.stats.laps));
    const gap = total > 30 ? 3 : 8, w = (width - gap * (total - 1)) / total;
    for (let i = 0; i < total; i++) {
      const at = x + i * (w + gap);
      ctx.fillStyle = 'rgba(11, 37, 69, 0.14)';
      ctx.fillRect(at, y, w, 10);
      ctx.fillStyle = COLORS.route;
      ctx.fillRect(at, y, w * clamp(laps - i), 10);
    }
  }

  private figure(ctx: CanvasRenderingContext2D, value: string, label: string, x: number, y: number, size: number) {
    const used = this.text(ctx, value, x, y, { size, weight: 700 });
    this.text(ctx, label, x + used + 14, y, { size: 42, weight: 500 });
  }

  private rule(ctx: CanvasRenderingContext2D, x: number, right: number, y: number) {
    ctx.fillStyle = 'rgba(11, 37, 69, 0.16)';
    ctx.fillRect(x, y, right - x, 2);
  }

  /** Draws text, shrinking it to fit `width`. Returns the width used. */
  private text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number,
    o: { size: number; weight: number; color?: string; align?: CanvasTextAlign; width?: number }) {
    ctx.font = `${o.weight} ${o.size}px ${FONT}`;
    let used = ctx.measureText(value).width;
    if (o.width && used > o.width) {
      ctx.font = `${o.weight} ${Math.floor((o.size * o.width) / used)}px ${FONT}`;
      used = ctx.measureText(value).width;
    }
    ctx.fillStyle = o.color ?? COLORS.ink;
    ctx.textAlign = o.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
    return used;
  }
}
