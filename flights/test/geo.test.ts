import { expect, it } from 'vitest';
import { angle, fitMost, toVec } from '../src/render/geo';

const at = (lon: number, lat: number, weight: number) => ({ v: toVec(lon, lat), weight });

it('stays on the busiest area when a few trips are far away', () => {
  const home = [at(-84, 34, 10), at(-105, 40, 4), at(-80, 26, 4), at(-88, 42, 4)];
  const view = fitMost([...home, at(8, 50, 2), at(140, 35, 2)], 490, 8);
  for (const p of home) expect(Math.sin(angle(view.look, p.v)) * view.radius).toBeLessThan(490);
  expect(angle(view.look, home[0].v)).toBeLessThan(0.3);
});

it('frames everything when the airports are close together', () => {
  const all = [at(-84, 34, 3), at(-80, 26, 2), at(-81, 28, 1)];
  const view = fitMost(all, 490, 8);
  for (const p of all) expect(Math.sin(angle(view.look, p.v)) * view.radius).toBeLessThan(490);
  expect(view.radius).toBeGreaterThan(490 * 3);
});
