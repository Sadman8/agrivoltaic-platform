import type { GroundPoint, Surroundings } from '../types/platform';

/**
 * Paints the real surroundings of a field from above. Houses, roads, water and woods stand where
 * the map has them. What grows on the land between them is not on the map, so that is made up.
 */

/** Small plots, as in most of Bangladesh: young and ripe rice, vegetables, stubble and bare soil. */
const PLOTS = ['#7f9a4a', '#8fa856', '#6f8f45', '#9aae5c', '#a9ab62', '#86a050', '#a08a5c', '#799548'];

const WAY_COLORS = { paved: '#85837d', road: '#b59f7c', path: '#bfae8b', rail: '#7d766c' };

export function paintPlace(
  ctx: CanvasRenderingContext2D,
  around: Surroundings,
  /** Metres along each side of the picture, and pixels for a metre. */
  size: number,
  scale: number,
  rnd: () => number,
): void {
  const half = size / 2;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(half, half);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const trace = (points: GroundPoint[], close: boolean) => {
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)));
    if (close) ctx.closePath();
  };
  const cover = (shapes: GroundPoint[][][], fill: string, edge?: string, width = 0) => {
    for (const rings of shapes) {
      ctx.beginPath();
      for (const r of rings) trace(r, true);
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = width;
        ctx.stroke();
      }
      ctx.fillStyle = fill;
      ctx.fill('evenodd');
    }
  };

  // Plots of land in blocks that lie a little askew, each block its own way.
  ctx.fillStyle = '#87a052';
  ctx.fillRect(-half, -half, size, size);
  const block = 125;
  const blocks = Math.ceil(size / block) + 1;
  for (let i = 0; i < blocks; i++) {
    for (let j = 0; j < blocks; j++) {
      ctx.save();
      ctx.translate(-half + (i + rnd() * 0.3) * block, -half + (j + rnd() * 0.3) * block);
      ctx.rotate((rnd() - 0.5) * 0.7);
      const down = 14 + rnd() * 16;
      for (let y = -block * 0.62; y < block * 0.62; y += down) {
        let x = -block * 0.62;
        while (x < block * 0.62) {
          const wide = 20 + rnd() * 38;
          ctx.fillStyle = PLOTS[Math.floor(rnd() * PLOTS.length)];
          ctx.fillRect(x, y, wide, down);
          ctx.strokeStyle = 'rgba(104,112,62,0.75)';
          ctx.lineWidth = 0.7;
          ctx.strokeRect(x, y, wide, down);
          x += wide;
        }
      }
      ctx.restore();
    }
  }

  cover(around.wetlands, 'rgba(104,140,96,0.75)');
  cover(around.greens, '#86a457');
  cover(around.sands, '#cfc19a');

  // Trodden earth around the houses, so a village stands on earth and not in the middle of the rice.
  for (const { bounds: b } of around.houses) {
    const reach = 5 + Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 0.75;
    ctx.fillStyle = 'rgba(158,140,108,0.55)';
    ctx.beginPath();
    ctx.arc((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, reach, 0, 7);
    ctx.fill();
  }
  cover(around.woods, '#5d7a41', 'rgba(82,108,58,0.5)', 5);
  cover(around.water, '#53736b', '#7d7a55', 3.2);
  for (const { line, width } of around.streams) {
    ctx.beginPath();
    trace(line, false);
    ctx.strokeStyle = '#7d7a55';
    ctx.lineWidth = width + 2.4;
    ctx.stroke();
    ctx.strokeStyle = '#53736b';
    ctx.lineWidth = width;
    ctx.stroke();
  }

  for (const [extra, edge] of [[1.4, true], [0, false]] as const) {
    for (const { line, width, kind, paved } of around.ways) {
      if (edge && kind === 'path') continue;
      ctx.beginPath();
      trace(line, false);
      ctx.lineWidth = width + extra;
      ctx.strokeStyle = edge
        ? 'rgba(140,122,90,0.8)'
        : kind === 'rail'
          ? WAY_COLORS.rail
          : paved
            ? WAY_COLORS.paved
            : kind === 'path'
              ? WAY_COLORS.path
              : WAY_COLORS.road;
      ctx.stroke();
    }
  }

  for (const { outline, height, luck } of around.houses) {
    ctx.beginPath();
    trace(outline.map((p) => ({ x: p.x + 0.9, z: p.z - 0.9 })), true);
    ctx.fillStyle = 'rgba(30,34,24,0.35)';
    ctx.fill();
    ctx.beginPath();
    trace(outline, true);
    ctx.fillStyle = height > 4.6 ? (luck > 0.5 ? '#c9c5bb' : '#b8b3a8') : luck > 0.6 ? '#a88470' : '#b4b9bb';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,54,44,0.55)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
  ctx.restore();
}
