import type { Airport } from '../lib/types';

export type Vec = [number, number, number];
const rad = Math.PI / 180;

export const toVec = (lon: number, lat: number): Vec => {
  const c = Math.cos(lat * rad);
  return [c * Math.cos(lon * rad), c * Math.sin(lon * rad), Math.sin(lat * rad)];
};
export const toLonLat = (v: Vec): [number, number] => [Math.atan2(v[1], v[0]) / rad, Math.asin(Math.max(-1, Math.min(1, v[2]))) / rad];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const angle = (a: Vec, b: Vec) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
export const unit = (v: Vec): Vec => {
  const l = Math.hypot(...v);
  return l < 1e-6 ? [1, 0, 0] : [v[0] / l, v[1] / l, v[2] / l];
};
export function slerp(a: Vec, b: Vec, t: number): Vec {
  const w = angle(a, b);
  const s = Math.sin(w);
  if (s < 1e-5) return unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  const p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
}

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
/** Fast start, soft landing. */
export const settle = (t: number) => 1 - (1 - clamp(t)) ** 3;

/** Where the camera looks (unit vector) and the globe's radius in pixels. */
export interface Camera { look: Vec; radius: number }

export const mixCamera = (a: Camera, b: Camera, t: number): Camera => ({
  look: slerp(a.look, b.look, t),
  radius: Math.exp(lerp(Math.log(a.radius), Math.log(b.radius), t)),
});

/** Frames a set of points inside a circle of `half` pixels, up to `zoom` times the full globe. */
export function fit(points: Vec[], half: number, zoom: number): Camera & { wide: boolean } {
  const sum = points.reduce<Vec>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]);
  let look = unit(sum);
  // Pull towards the farthest point so one distant airport still fits.
  for (let i = 0; i < 24; i++) {
    let far = points[0];
    for (const p of points) if (dot(look, p) < dot(look, far)) far = p;
    look = slerp(look, far, 0.12 / (1 + i * 0.4));
  }
  const spread = Math.max(...points.map((p) => angle(look, p)));
  const wide = spread > 1.25;
  if (wide) {
    const [lon, lat] = toLonLat(look);
    look = toVec(lon, clamp(lat, -30, 30));
  }
  return { look, wide, radius: clamp((half * 0.86) / Math.sin(Math.min(spread + 0.02, Math.PI / 2)), half, half * zoom) };
}

export const airportVec = (a: Airport) => toVec(a.lon, a.lat);
