import { useEffect, useRef } from 'react';

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
/** Looking down on broken cloud from cruising height, with each cloud's shadow on the water below it. */
const FRAGMENT = `
precision highp float;
uniform vec2 size; uniform float time;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return v;
}
float cloud(vec2 p) { return smoothstep(0.5, 0.72, fbm(p + 0.22 * fbm(p * 2.3))); }
void main() {
  vec2 uv = gl_FragCoord.xy / min(size.x, size.y);
  vec2 p = uv * 3.6 + vec2(time * 0.026, time * 0.011);
  vec3 sea = mix(vec3(0.42, 0.66, 0.82), vec3(0.62, 0.80, 0.90), gl_FragCoord.y / size.y);
  float c = cloud(p), shade = cloud(p + vec2(-0.16, 0.2));
  float lit = clamp(0.5 + (c - cloud(p + vec2(-0.05, 0.06))) * 1.1, 0.0, 1.0);
  vec3 color = mix(sea, sea * vec3(0.72, 0.80, 0.86), shade * 0.55);
  gl_FragColor = vec4(mix(color, mix(vec3(0.85, 0.91, 0.95), vec3(1.0), lit), c * 0.94), 1.0);
}`;

function setUp(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return undefined;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  const size = gl.getUniformLocation(program, 'size'), time = gl.getUniformLocation(program, 'time');
  return (seconds: number) => {
    // Clouds are soft, so about a third of the pixels looks the same and costs far less.
    const w = Math.ceil(canvas.clientWidth * 0.6), h = Math.ceil(canvas.clientHeight * 0.6);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(size, w, h);
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

/** The page background. `still` holds it in place while the recap is playing or being made. */
export function Sky({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawer = useRef<ReturnType<typeof setUp>>(undefined);
  const clock = useRef(40);

  useEffect(() => {
    drawer.current ??= setUp(ref.current!);
    const draw = drawer.current;
    if (!draw) return;
    const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0, last = 0;
    const loop = (now: number) => {
      if (now - last > 40) {
        if (last) clock.current += Math.min(0.1, (now - last) / 1000);
        last = now;
        draw(clock.current);
      }
      frame = requestAnimationFrame(loop);
    };
    const once = () => draw(clock.current);
    once();
    if (!calm) frame = requestAnimationFrame(loop);
    addEventListener('resize', once);
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', once); };
  }, [still]);

  return (
    <div className="sky" aria-hidden="true">
      <canvas ref={ref} />
      {!still && (
        <div className="passing">
          <svg viewBox="-12 -12 24 24"><path d="M11 0c0-1-1-1.6-2.4-1.6H3.4L-1.6-10h-2.1l2.3 8.4h-5L-8.6-4.6h-1.6L-8.9 0l-1.3 4.6h1.6l2.2-3h5L-3.7 10h2.1l5-8.4h5.2C10 1.6 11 1 11 0z" /></svg>
        </div>
      )}
    </div>
  );
}
