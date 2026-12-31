import type { GroundPoint, GroundRect } from '../types/platform';
import { boundsOf, crosses, isInside } from './shapes';
import type { SunState } from './sunPosition';

/**
 * Rows of panels in any direction. `turn` is how far a row is turned clockwise, seen from above,
 * from north to south. Each row has its own two axes: `u` across it, to the east while it is not
 * turned, and `v` along it, to the south.
 */

const DEG = Math.PI / 180;

export interface Slab {
  center: GroundPoint;
  length: number;
  turn: number;
}

/** From a point measured from the middle of a row, to the ground. */
export function toGround(center: GroundPoint, turn: number, u: number, v: number): GroundPoint {
  if (!turn) return { x: center.x + u, z: center.z + v };
  const [c, s] = [Math.cos(turn * DEG), Math.sin(turn * DEG)];
  return { x: center.x + u * c - v * s, z: center.z + u * s + v * c };
}

/** From a point on the ground, to where it is across and along a row. */
export function toRowAxes(center: GroundPoint, turn: number, x: number, z: number): { u: number; v: number } {
  const [dx, dz] = [x - center.x, z - center.z];
  if (!turn) return { u: dx, v: dz };
  const [c, s] = [Math.cos(turn * DEG), Math.sin(turn * DEG)];
  return { u: dx * c + dz * s, v: dz * c - dx * s };
}

/** The sun as a row sees it that thinks it runs from north to south. */
export function sunFor(sun: SunState, turn: number): SunState {
  if (!turn) return sun;
  const { x, y, z } = sun.direction;
  const { u, v } = toRowAxes({ x: 0, z: 0 }, turn, x, z);
  return { ...sun, direction: { x: u, y, z: v } };
}

/** The four corners of a row on the ground, with some room around it. */
export function slabCorners({ center, length, turn }: Slab, width: number, roomAcross = 0, roomAlong = roomAcross): GroundPoint[] {
  const [u, v] = [width / 2 + roomAcross, length / 2 + roomAlong];
  return [
    toGround(center, turn, -u, -v), toGround(center, turn, u, -v),
    toGround(center, turn, u, v), toGround(center, turn, -u, v),
  ];
}

export const slabBounds = (slab: Slab, width: number): GroundRect => boundsOf(slabCorners(slab, width));

/** True when two four-sided shapes with straight corners overlap. */
export function boxesTouch(a: GroundPoint[], b: GroundPoint[]): boolean {
  for (const box of [a, b]) {
    for (const i of [0, 1]) {
      const [nx, nz] = [box[i + 1].x - box[i].x, box[i + 1].z - box[i].z];
      const reach = (list: GroundPoint[]): [number, number] => {
        const along = list.map((p) => p.x * nx + p.z * nz);
        return [Math.min(...along), Math.max(...along)];
      };
      const [[a0, a1], [b0, b1]] = [reach(a), reach(b)];
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
}

/** True when two shapes of any form overlap. */
export function shapesTouch(a: GroundPoint[], b: GroundPoint[]): boolean {
  if (a.some((p) => isInside(b, p.x, p.z)) || b.some((p) => isInside(a, p.x, p.z))) return true;
  return a.some((p, i) => b.some((q, k) => crosses(p, a[(i + 1) % a.length], q, b[(k + 1) % b.length])));
}

/** True when a shape lies inside another one. */
export const holdsShape = (outline: GroundPoint[], shape: GroundPoint[]): boolean =>
  shape.every((p) => isInside(outline, p.x, p.z)) &&
  !outline.some((p, i) => shape.some((q, k) => crosses(p, outline[(i + 1) % outline.length], q, shape[(k + 1) % shape.length])));

/** What is left of a shape inside a rectangle that is `wide` and `tall` to each side of the middle. */
export function clipped(shape: [number, number][], wide: number, tall: number): [number, number][] {
  let list = shape;
  for (const [axis, sign, most] of [[0, 1, wide], [0, -1, wide], [1, 1, tall], [1, -1, tall]] as const) {
    const next: [number, number][] = [];
    list.forEach((p, i) => {
      const q = list[(i + 1) % list.length];
      const [a, b] = [most - p[axis] * sign, most - q[axis] * sign];
      if (a >= 0) next.push(p);
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    list = next;
    if (!list.length) return list;
  }
  return list;
}

export function sizeOf(shape: [number, number][]): number {
  let twice = 0;
  shape.forEach(([x, y], i) => {
    const [p, q] = shape[(i + 1) % shape.length];
    twice += x * q - p * y;
  });
  return Math.abs(twice) / 2;
}

/** Square metres of a shape that lie in a rectangle. */
export function areaWithin(shape: GroundPoint[], r: GroundRect): number {
  const [x, z] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2];
  return sizeOf(clipped(shape.map((p) => [p.x - x, p.z - z]), (r.maxX - r.minX) / 2, (r.maxZ - r.minZ) / 2));
}

/** Turns a point around another one, clockwise seen from above. */
export function turnedAround(p: GroundPoint, middle: GroundPoint, deg: number): GroundPoint {
  return toGround(middle, deg, p.x - middle.x, p.z - middle.z);
}

/** Any direction as one between -85 and 90, because a row turned half around is the same row. */
export function tidyTurn(deg: number): number {
  let turn = Math.round(deg) % 180;
  if (turn > 90) turn -= 180;
  if (turn <= -90) turn += 180;
  return turn;
}

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** The side of the compass that the front edge of a tilted row looks at. */
export const facing = (turn: number, tilt: number): string =>
  WINDS[Math.round((((tilt >= 0 ? 90 : 270) + turn) % 360) / 45) % 8];

/** The way a row runs, for people. */
export function runsText(turn: number): string {
  if (!turn) return 'north to south';
  const from = Math.round(((turn + 360) % 360) / 45) % 8;
  return `${WINDS[from]} to ${WINDS[(from + 4) % 8]}`;
}
