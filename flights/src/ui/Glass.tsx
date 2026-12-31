import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Only Chromium bends the page through an SVG filter in backdrop-filter. Other browsers accept the
 * syntax and draw nothing, so this checks the engine instead of CSS.supports. They keep the frosted look.
 */
const canRefract = typeof navigator !== 'undefined' && 'userAgentData' in navigator
  && !matchMedia('(prefers-reduced-transparency: reduce)').matches;

/** A picture whose red and green channels say how far to shift each pixel, strongest at the rim. */
function rimMap(w: number, h: number, radius: number, rim: number): string {
  const step = 2;
  const cw = Math.ceil(w / step), ch = Math.ceil(h / step);
  const canvas = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(cw, ch);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const x = i * step - w / 2, y = j * step - h / 2;
      const qx = Math.abs(x) - (w / 2 - radius), qy = Math.abs(y) - (h / 2 - radius);
      const corner = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const depth = radius - corner - Math.min(Math.max(qx, qy), 0);
      const push = Math.max(0, 1 - depth / rim) ** 2;
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0 && corner > 0) { nx = (qx / corner) * Math.sign(x); ny = (qy / corner) * Math.sign(y); }
      else if (qx > qy) nx = Math.sign(x); else ny = Math.sign(y);
      const k = (j * cw + i) * 4;
      image.data[k] = 128 - nx * push * 127;
      image.data[k + 1] = 128 - ny * push * 127;
      image.data[k + 2] = 128;
      image.data[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function Glass({ children, className = '', radius = 24 }: { children: ReactNode; className?: string; radius?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `glass-${useId().replace(/[^a-z0-9]/gi, '')}`;
  const [map, setMap] = useState<{ url: string; w: number; h: number }>();

  useEffect(() => {
    if (!canRefract || !ref.current) return;
    const el = ref.current;
    let timer = 0;
    const watch = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const w = el.offsetWidth, h = el.offsetHeight;
        if (w && h) setMap({ url: rimMap(w, h, radius, 26), w, h });
      }, 80);
    });
    watch.observe(el);
    return () => { watch.disconnect(); clearTimeout(timer); };
  }, [radius]);

  return (
    <div ref={ref} className={`glass ${className}`} style={{ borderRadius: radius }}>
      {map && (
        <svg className="glass-filter" aria-hidden="true">
          <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="map" />
            <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="soft" />
            <feDisplacementMap in="soft" in2="map" scale="70" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
      <div className="glass-pane" style={map ? { backdropFilter: `url(#${id}) saturate(1.5)` } : undefined} />
      <div className="glass-content">{children}</div>
    </div>
  );
}
