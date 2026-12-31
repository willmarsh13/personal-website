import { SHAPES, type Recap, type Shape } from './recap';
import type { Surface } from './globe';

const FPS = 30;
/** Long videos use a lower bitrate to stay near this size. Android refuses to share very large files. */
const TARGET_BYTES = 30_000_000, MAX_BITRATE = 8_000_000;

function surface(shape: Shape): Surface {
  const { w, h } = SHAPES[shape];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { ctx: canvas.getContext('2d', { alpha: false })!, w, h, scale: 1 };
}

/**
 * Lets the page draw between frames, so the progress screen keeps moving. Hidden pages never paint and
 * have slow timers, so there it only steps aside for a moment.
 */
const nextPaint = () => new Promise<void>((done) => {
  if (!document.hidden) {
    requestAnimationFrame(() => done());
    setTimeout(done, 16);
    return;
  }
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});

/** False where the browser cannot encode video, so that the page can offer the pictures instead. */
export async function canMakeVideo(shape: Shape): Promise<boolean> {
  return !!(await pickCodec(shape));
}

async function pickCodec(shape: Shape) {
  if (typeof VideoEncoder === 'undefined') return undefined;
  const { getFirstEncodableVideoCodec } = await import('mediabunny');
  const { w, h } = SHAPES[shape];
  // H.264 first: it is the one every phone and social app accepts.
  return (await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h })) ?? undefined;
}

export async function makeVideo(recap: Recap, shape: Shape, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Blob> {
  const codec = await pickCodec(shape);
  if (!codec) throw new Error('unsupported');
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output } = await import('mediabunny');
  const s = surface(shape);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(s.ctx.canvas, { codec, bitrate: Math.round(Math.min(MAX_BITRATE, (TARGET_BYTES * 8) / recap.duration)), keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  const frames = recap.duration * FPS;
  try {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      recap.draw(s, i / FPS);
      await source.add(i / FPS, 1 / FPS);
      onProgress((i + 1) / frames);
      if (i % 2 === 0) await nextPaint();
    }
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
  return new Blob([target.buffer!], { type: 'video/mp4' });
}

export async function makePictures(recap: Recap, shape: Shape, prefix: string): Promise<File[]> {
  const s = surface(shape);
  const files: File[] = [];
  for (const [i, still] of recap.stills.entries()) {
    recap.drawStill(s, still.id);
    const blob = await new Promise<Blob | null>((r) => s.ctx.canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('Could not save the pictures');
    files.push(new File([blob], `${prefix}-${i + 1}-${still.id}.png`, { type: 'image/png' }));
  }
  return files;
}

export async function zip(files: File[]): Promise<Blob> {
  const { zipSync } = await import('fflate');
  const entries = await Promise.all(files.map(async (f) => [f.name, new Uint8Array(await f.arrayBuffer())] as const));
  return new Blob([zipSync(Object.fromEntries(entries), { level: 0 }) as BlobPart], { type: 'application/zip' });
}

export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 300_000);
}
