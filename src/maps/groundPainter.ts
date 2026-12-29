import { AROUND } from '../data/surroundings';
import type { SiteLayout } from '../types/platform';
import { paintPlace } from './placePainter';

const MADE_UP_SIZE = 1000;

/** Side length of the painted countryside around the farm, in metres. */
export const countrysideSize = ({ site }: SiteLayout): number => (site.around ? AROUND * 2 : MADE_UP_SIZE);

/** Small seeded random generator, so the scenery is the same on every visit. */
export function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIELD_COLORS = ['#b9ab6c', '#8a9f58', '#97a566', '#9a7d58', '#a9b577', '#7f9553', '#c0b07c'];

let painted: { key: string; canvas: HTMLCanvasElement } | null = null;

/** Aerial picture of the neighbouring fields. North is at the top. Shared by both views. */
export function paintCountryside(layout: SiteLayout): HTMLCanvasElement {
  const { origin, boundary, yard, around } = layout.site;
  const key = JSON.stringify([origin, boundary, around?.key]);
  if (painted?.key === key) return painted.canvas;
  const size = countrysideSize(layout);
  // The real map reaches twice as far, and small roads need sharp edges. Phones get by with less.
  const px = around && window.innerWidth >= 768 ? 4096 : 2048;
  const scale = px / size;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  // Neighbouring fields differ from place to place, but never between visits.
  const { lat, lng } = origin;
  const rnd = seededRandom(Math.round(lat * 1000 + lng * 100));

  if (around) paintPlace(ctx, around, size, scale, rnd);
  else paintPlots(ctx, px, rnd);

  // The farm's own grassland and the lane that leads to it.
  ctx.fillStyle = '#93a666';
  const { minX, minZ, maxZ } = boundary;
  const maxX = Math.max(boundary.maxX, yard.maxX);
  const half = size / 2;
  ctx.fillRect(
    (half + minX - 16) * scale,
    (half + minZ - 15) * scale,
    (maxX - minX + 34) * scale,
    (maxZ - minZ + 30) * scale,
  );
  ctx.fillStyle = '#c9bfa9';
  const [west, east] = around ? trackEnds(layout) : [-half, half];
  ctx.fillRect((half + west) * scale, (half - 3) * scale, (east - west) * scale, 6 * scale);

  // Fine speckle, so close-up ground does not look like flat paint.
  for (let i = 0; i < (px / 2048) ** 2 * 26000; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(40,50,20,0.10)' : 'rgba(255,255,225,0.10)';
    ctx.fillRect(rnd() * px, rnd() * px, 2, 2);
  }

  painted = { key, canvas };
  return canvas;
}

/** How far the field's own track goes when real roads are around: just past its gates. */
export function trackEnds({ site: { boundary, yard } }: SiteLayout): [west: number, east: number] {
  return [boundary.minX - 9, Math.max(boundary.maxX, yard.maxX) + 9];
}

/** Fields of a made-up countryside. */
function paintPlots(ctx: CanvasRenderingContext2D, px: number, rnd: () => number): void {
  ctx.fillStyle = '#8fa062';
  ctx.fillRect(0, 0, px, px);

  const cells = 7;
  const step = px / cells;
  const corner: [number, number][][] = [];
  for (let j = 0; j <= cells; j++) {
    corner.push([]);
    for (let i = 0; i <= cells; i++) {
      corner[j].push([
        i * step + (rnd() - 0.5) * step * 0.35,
        j * step + (rnd() - 0.5) * step * 0.35,
      ]);
    }
  }

  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const quad = [corner[j][i], corner[j][i + 1], corner[j + 1][i + 1], corner[j + 1][i]];
      ctx.save();
      ctx.beginPath();
      quad.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = FIELD_COLORS[Math.floor(rnd() * FIELD_COLORS.length)];
      ctx.fillRect(0, 0, px, px);

      // Tractor lines.
      const [cx, cy] = [(i + 0.5) * step, (j + 0.5) * step];
      ctx.translate(cx, cy);
      ctx.rotate(rnd() * Math.PI);
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(60,50,25,0.13)' : 'rgba(255,250,220,0.14)';
      ctx.lineWidth = 2;
      for (let l = -step; l < step; l += 9) {
        ctx.beginPath();
        ctx.moveTo(-step, l);
        ctx.lineTo(step, l);
        ctx.stroke();
      }
      ctx.restore();

      ctx.beginPath();
      quad.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.strokeStyle = '#80905c';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }
}
