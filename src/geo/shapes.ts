import type { GroundPoint, GroundRect } from '../types/platform';

/** Small sums on shapes drawn on the ground, in metres. */

export function rectCorners(r: GroundRect): GroundPoint[] {
  return [
    { x: r.minX, z: r.minZ },
    { x: r.maxX, z: r.minZ },
    { x: r.maxX, z: r.maxZ },
    { x: r.minX, z: r.maxZ },
  ];
}

export function boundsOf(points: GroundPoint[]): GroundRect {
  const xs = points.map((p) => p.x);
  const zs = points.map((p) => p.z);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

export const rectArea = (r: GroundRect): number => (r.maxX - r.minX) * (r.maxZ - r.minZ);

export function rectsTouch(a: GroundRect, b: GroundRect): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

export function areaOf(outline: GroundPoint[]): number {
  let twice = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    twice += p.x * q.z - q.x * p.z;
  });
  return Math.abs(twice) / 2;
}

export function isInside(outline: GroundPoint[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i];
    const b = outline[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export const holdsPoint = (outline: GroundPoint[], p: GroundPoint): boolean => isInside(outline, p.x, p.z);

/** True when the whole rectangle lies inside the outline. */
export function holdsRect(outline: GroundPoint[], r: GroundRect): boolean {
  if (!rectCorners(r).every((c) => isInside(outline, c.x, c.z))) return false;
  const sides = rectCorners(r);
  return !outline.some((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return sides.some((c, k) => cross(a, b, c, sides[(k + 1) % 4]));
  });
}

/** Metres between two rectangles; 0 when they touch. */
export function rectGap(a: GroundRect, b: GroundRect): number {
  return Math.hypot(
    Math.max(0, a.minX - b.maxX, b.minX - a.maxX),
    Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ),
  );
}

/** Metres from a point to the straight line between two others. */
export function gapToLine(p: GroundPoint, a: GroundPoint, b: GroundPoint): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
}

/** True when a line comes into an outline, or closer to it than `room` metres. */
export function lineIsNear(line: GroundPoint[], outline: GroundPoint[], room: number): boolean {
  if (line.some((p) => isInside(outline, p.x, p.z))) return true;
  return line.slice(1).some((b, i) => {
    const a = line[i];
    return outline.some((c, k) => {
      const d = outline[(k + 1) % outline.length];
      return (
        cross(a, b, c, d) ||
        gapToLine(a, c, d) < room || gapToLine(b, c, d) < room || gapToLine(c, a, b) < room
      );
    });
  });
}

/** True when two shapes overlap, or come closer to each other than `room` metres. */
export const isNear = (a: GroundPoint[], b: GroundPoint[], room: number): boolean =>
  isInside(a, b[0].x, b[0].z) || lineIsNear([...a, a[0]], b, room);

function turn(a: GroundPoint, b: GroundPoint, c: GroundPoint): number {
  return Math.sign((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
}

/** True when the line from a to b crosses the one from c to d. */
export function crosses(a: GroundPoint, b: GroundPoint, c: GroundPoint, d: GroundPoint): boolean {
  return turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b);
}
const cross = crosses;

/** True when two sides of a drawn outline cross each other, like a bow tie. */
export function crossesItself(outline: GroundPoint[]): boolean {
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (cross(outline[i], outline[i + 1], outline[j], outline[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** The border around some strips, as lines. Where two strips touch there is no line. */
export function borderOf(strips: GroundRect[]): [GroundPoint, GroundPoint][] {
  const lines: [GroundPoint, GroundPoint][] = [];
  const down = (x: number, z0: number, z1: number) => {
    if (Math.abs(z1 - z0) > 0.01) lines.push([{ x, z: z0 }, { x, z: z1 }]);
  };
  for (const s of strips) {
    const beside = (x: number, side: 'minX' | 'maxX') =>
      strips.find((o) => o !== s && Math.abs(o[side] - x) < 0.01 && o.minZ < s.maxZ && o.maxZ > s.minZ);
    lines.push([{ x: s.minX, z: s.minZ }, { x: s.maxX, z: s.minZ }]);
    lines.push([{ x: s.minX, z: s.maxZ }, { x: s.maxX, z: s.maxZ }]);
    if (!beside(s.minX, 'maxX')) down(s.minX, s.minZ, s.maxZ);
    const next = beside(s.maxX, 'minX');
    if (next) {
      down(s.maxX, s.minZ, next.minZ);
      down(s.maxX, s.maxZ, next.maxZ);
    } else down(s.maxX, s.minZ, s.maxZ);
  }
  return lines;
}

/** Stretches from north to south, at one x, that lie inside the outline. */
function spansAt(outline: GroundPoint[], x: number): [number, number][] {
  const cuts: number[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    if (a.x > x !== b.x > x) cuts.push(a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x));
  });
  cuts.sort((p, q) => p - q);
  const spans: [number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i += 2) spans.push([cuts[i], cuts[i + 1]]);
  return spans;
}

/**
 * The longest stretch, between two limits, that stays inside the outline over the full width of a
 * strip. Null when there is none.
 */
export function stripWithin(
  outline: GroundPoint[],
  [x0, x1]: [number, number],
  [low, high]: [number, number],
  margin: number,
): [number, number] | null {
  const checks = [x0, (x0 + x1) / 2, x1];
  for (const p of outline) if (p.x > x0 && p.x < x1) checks.push(p.x - 0.01, p.x + 0.01);
  let found: [number, number][] = [[low, high]];
  for (const x of checks) {
    const here = spansAt(outline, x).map(([a, b]): [number, number] => [a + margin, b - margin]);
    found = found.flatMap(([a, b]) =>
      here
        .map(([c, d]): [number, number] => [Math.max(a, c), Math.min(b, d)])
        .filter(([c, d]) => d > c),
    );
  }
  if (!found.length) return null;
  return found.reduce((best, s) => (s[1] - s[0] > best[1] - best[0] ? s : best));
}
