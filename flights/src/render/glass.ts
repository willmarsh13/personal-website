import type { Surface } from './globe';

let small: HTMLCanvasElement | undefined;
let copy: HTMLCanvasElement | undefined;

/** One box blur pass. Three in a row look like a Gaussian. */
function blurLine({ data, width, height }: ImageData, reach: number, across: boolean) {
  const lines = across ? height : width, length = across ? width : height;
  const step = across ? 4 : width * 4, next = across ? width * 4 : 4;
  const line = new Uint8ClampedArray(length);
  for (let l = 0; l < lines; l++) {
    for (let c = 0; c < 3; c++) {
      const at = l * next + c;
      for (let i = 0; i < length; i++) line[i] = data[at + i * step];
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += line[Math.max(0, Math.min(length - 1, i))];
      for (let i = 0; i < length; i++) {
        data[at + i * step] = sum / (reach * 2 + 1);
        sum += line[Math.min(length - 1, i + reach + 1)] - line[Math.max(0, i - reach)];
      }
    }
  }
}

const sized = (c: HTMLCanvasElement | undefined, w: number, h: number) => {
  const canvas = c ?? document.createElement('canvas');
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  else canvas.getContext('2d')!.clearRect(0, 0, w, h);
  return canvas;
};

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * A pane of glass over whatever is already drawn: soft in the middle, with the picture bending
 * through the rim. Uses plain image copies because canvas `filter` is missing in some browsers.
 */
export function drawGlass({ ctx, scale }: Surface, r: Rect, radius: number, alpha = 1) {
  if (alpha <= 0 || r.w < 2 || r.h < 2) return;
  const source = ctx.canvas;
  const pad = 40;
  const sx = (r.x - pad) * scale, sy = (r.y - pad) * scale, sw = (r.w + pad * 2) * scale, sh = (r.h + pad * 2) * scale;

  copy = sized(copy, Math.ceil(sw), Math.ceil(sh));
  copy.getContext('2d')!.drawImage(source, sx, sy, sw, sh, 0, 0, copy.width, copy.height);
  // Shrinking first keeps the blur cheap enough to run on every frame.
  small = sized(small, Math.ceil(copy.width / (8 * scale)), Math.ceil(copy.height / (8 * scale)));
  const soft = small.getContext('2d', { willReadFrequently: true })!;
  soft.imageSmoothingQuality = 'high';
  soft.drawImage(copy, 0, 0, small.width, small.height);
  const pixels = soft.getImageData(0, 0, small.width, small.height);
  for (let i = 0; i < 3; i++) { blurLine(pixels, 2, true); blurLine(pixels, 2, false); }
  soft.putImageData(pixels, 0, 0);

  const shape = (inset: number) => {
    const p = new Path2D();
    p.roundRect(r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2, Math.max(0, radius - inset));
    return p;
  };
  const outer = shape(0);

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.shadowColor = 'rgba(11, 37, 69, 0.26)';
  ctx.shadowBlur = 44 * scale;
  ctx.shadowOffsetY = 16 * scale;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  const outside = new Path2D();
  outside.rect(r.x - 200, r.y - 200, r.w + 400, r.h + 400);
  outside.addPath(outer);
  ctx.clip(outside, 'evenodd');
  ctx.fill(outer);
  ctx.restore();

  ctx.save();
  ctx.clip(outer);
  ctx.drawImage(small, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.fill(outer);

  // The rim: thin rings that each show the scene pushed a little further inwards.
  const bands = 9, band = 2.6;
  for (let i = bands - 1; i >= 0; i--) {
    const bend = ((bands - i) / bands) ** 2 * 30;
    const ring = new Path2D();
    ring.addPath(shape(i * band));
    ring.addPath(shape((i + 1) * band));
    ctx.save();
    ctx.clip(ring, 'evenodd');
    ctx.globalAlpha *= 0.25 + 0.6 * ((bands - i) / bands);
    ctx.drawImage(copy, r.x - pad + bend, r.y - pad + bend, r.w + (pad - bend) * 2, r.h + (pad - bend) * 2);
    ctx.restore();
  }
  ctx.restore();

  const shine = ctx.createLinearGradient(r.x, r.y, r.x + r.w * 0.6, r.y + r.h);
  shine.addColorStop(0, 'rgba(255, 255, 255, 1)');
  shine.addColorStop(0.4, 'rgba(255, 255, 255, 0.35)');
  shine.addColorStop(0.75, 'rgba(255, 255, 255, 0.25)');
  shine.addColorStop(1, 'rgba(255, 255, 255, 0.9)');
  ctx.strokeStyle = shine;
  ctx.lineWidth = 2.5;
  ctx.stroke(shape(1.25));
  ctx.restore();
}
