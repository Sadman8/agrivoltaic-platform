import { clipped, slabCorners, tidyTurn, toGround, toRowAxes, turnedAround } from '../geo/rowShape';
import { boundsOf, isInside } from '../geo/shapes';
import type { FreeArea, GroundPoint, RowSetup, SiteLayout } from '../types/platform';
import { withRows } from './design';
import {
  aroundFree, BAY_LENGTH, bayOf, closestRows, gapsBeside, MOST_ROWS, MOVE_STEP, nextId, piecesOf, placeProblem, ROW_LIMITS, setupOf, slabOf, snap,
} from './panels';
import { yearlyPower } from './solarYield';

/** Work on all panels inside a piece of the field at once. Nothing here changes the field itself. */

/** Pairs of panels that someone chose, by row, counted from 0 at the north end. */
export type Picked = Record<string, number[]>;

const round = (v: number) => Math.round(v * 100) / 100;
const every = (bays: number) => Array.from({ length: bays }, (_, i) => i);

/** All pairs of panels whose middle lies in a shape. */
export function pickedIn(shape: GroundPoint[], rows: RowSetup[]): Picked {
  const picked: Picked = {};
  for (const row of rows) {
    const list = every(row.bays).filter((bay) => {
      const at = bayOf(row, bay);
      return isInside(shape, at.x, at.z);
    });
    if (list.length) picked[row.id] = list;
  }
  return picked;
}

export const wholeRows = (rows: RowSetup[], ids = rows.map((r) => r.id)): Picked =>
  Object.fromEntries(rows.filter((r) => ids.includes(r.id)).map((r) => [r.id, every(r.bays)]));

/** Only what still stands in the field. */
export function stillThere(picked: Picked, rows: RowSetup[]): Picked {
  const next: Picked = {};
  for (const row of rows) {
    const list = picked[row.id]?.filter((bay) => bay < row.bays);
    if (list?.length) next[row.id] = list;
  }
  return next;
}

export interface Size {
  rows: number;
  panels: number;
  kw: number;
  /** Power of these panels in a year, in kWh, next to the others as they stand now. */
  kwh: number;
}

export function sizeOf(picked: Picked, layout: SiteLayout): Size {
  const yearly = layout.rows.length ? yearlyPower(layout).rows : {};
  const size: Size = { rows: 0, panels: 0, kw: 0, kwh: 0 };
  for (const row of layout.rows) {
    const n = picked[row.id]?.length;
    if (!n) continue;
    size.rows++;
    size.panels += n * 2;
    size.kw += (row.ratedKw * n) / row.bays;
    size.kwh += ((yearly[row.id] ?? 0) * n) / row.bays;
  }
  return size;
}

/** The rows with the chosen part cut loose from the rest. Each cut costs one pair of panels, so that there is room between. */
export function cutLoose(rows: RowSetup[], picked: Picked): { inside: RowSetup[]; outside: RowSetup[] } {
  const inside: RowSetup[] = [];
  const outside: RowSetup[] = rows.filter((r) => !picked[r.id]);
  for (const row of rows) {
    const mine = picked[row.id];
    if (!mine) continue;
    if (mine.length >= row.bays) {
      inside.push(row);
      continue;
    }
    const chosen = new Set(mine);
    const others = [...rows, ...outside, ...inside];
    const rest = piecesOf(row, (b) => !chosen.has(b) && !chosen.has(b - 1) && !chosen.has(b + 1), others);
    outside.push(...rest);
    for (const piece of piecesOf(row, (b) => chosen.has(b), [...others, ...rest])) {
      inside.push(rest.length && piece.id === row.id ? { ...piece, id: nextId([...others, ...rest, ...inside], piece.z) } : piece);
    }
  }
  return { inside, outside };
}

/** The rows without the chosen panels. Pieces that get too short go as well. */
export function takenOut(rows: RowSetup[], picked: Picked): RowSetup[] {
  const kept: RowSetup[] = [];
  rows.forEach((row, i) => {
    const gone = new Set(picked[row.id]);
    if (!gone.size) kept.push(row);
    else kept.push(...piecesOf(row, (b) => !gone.has(b), [...kept, ...rows.slice(i)]));
  });
  return kept;
}

/** The chosen part of the row that stands closest to its neighbours. */
export function densest(rows: RowSetup[], picked: Picked): Picked {
  const gap = (row: RowSetup) => {
    const { west, east } = gapsBeside(row, rows);
    return Math.min(west ?? 99, 99) + Math.min(east ?? 99, 99);
  };
  const [first] = rows.filter((r) => picked[r.id]).map((r) => ({ r, gap: gap(r) })).sort((a, b) => a.gap - b.gap);
  return first ? { [first.r.id]: picked[first.r.id] } : {};
}

/** What new rows look like. */
export interface Like {
  height: number;
  tilt: RowSetup['tilt'];
  turn: number;
  /** Metres from the middle of one row to the middle of the next. */
  apart: number;
}

const middle = (shape: GroundPoint[]): GroundPoint => {
  const b = boundsOf(shape);
  return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
};
export const middleOfRows = (rows: RowSetup[], width: number): GroundPoint =>
  rows.length ? middle(rows.flatMap((r) => slabCorners(slabOf(r), width))) : { x: 0, z: 0 };

/** The usual look of the rows that are there: of the chosen ones, or else of all. */
export function likeThose(rows: RowSetup[], picked: Picked, layout: SiteLayout): Like {
  const from = rows.filter((r) => picked[r.id]);
  const list = from.length ? from : rows;
  const often = <T,>(values: T[], usual: T): T => {
    const count = new Map<T, number>();
    for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? usual;
  };
  const gaps = list.flatMap((r) => Object.values(gapsBeside(r, rows))).filter((g): g is number => g !== null && g < 20).sort((a, b) => a - b);
  const apart = gaps[Math.floor(gaps.length / 2)] ?? layout.tracker.pitch;
  return {
    height: often(list.map((r) => r.height), layout.tracker.hubHeight),
    tilt: often(list.map((r) => r.tilt), 'sun' as RowSetup['tilt']),
    turn: often(list.map((r) => r.turn ?? 0), 0),
    apart: Math.max(closestRows(layout.tracker), Math.round(apart * 10) / 10),
  };
}

/** Free lanes in a shape, from one side to the other, each with the longest pieces that fit. */
function lanes(shape: GroundPoint[], like: Like, rows: RowSetup[], layout: SiteLayout, one: boolean): RowSetup[] {
  const { width } = layout.tracker;
  const center = middle(shape);
  const own = shape.map((p) => toRowAxes(center, like.turn, p.x, p.z));
  const [u0, u1] = [Math.min(...own.map((p) => p.u)), Math.max(...own.map((p) => p.u))];
  const [v0, v1] = [Math.min(...own.map((p) => p.v)), Math.max(...own.map((p) => p.v))];
  const reach = Math.hypot(u1 - u0, v1 - v0) / 2 + 30;
  const near = rows.filter((r) => Math.hypot(r.x - center.x, r.z - center.z) < reach + r.bays * BAY_LENGTH);
  const found: RowSetup[] = [];
  const make = (u: number, v: number, bays: number): RowSetup => {
    const at = toGround(center, like.turn, u, v);
    return { id: '', x: round(at.x), z: round(at.z), bays, height: like.height, tilt: like.tilt, ...(like.turn && { turn: like.turn }) };
  };
  const slots = Math.floor((v1 - v0) / BAY_LENGTH + 0.01);
  /** The free pieces of one lane. */
  const lane = (u: number, taken: RowSetup[], apart: number): RowSetup[] => {
    const list: RowSetup[] = [];
    // A lane that comes close to rows of the same direction along its way is left out as a whole.
    const beside = (row: RowSetup) => taken.some((r) => {
      if (tidyTurn((r.turn ?? 0) - like.turn) !== 0) return false;
      const { u: du, v: dv } = toRowAxes(row, like.turn, r.x, r.z);
      return Math.abs(du) > 0.3 && Math.abs(du) < apart - 0.05 && Math.abs(dv) < ((r.bays + row.bays) * BAY_LENGTH) / 2;
    });
    let from = -1;
    for (let s = 0; s <= slots; s++) {
      const slot = s < slots ? make(u, v0 + (s + 0.5) * BAY_LENGTH, 1) : null;
      const free = slot && isInside(shape, slot.x, slot.z) && !beside(slot) && !placeProblem(slot, taken, layout);
      if (free && from < 0) from = s;
      const long = from >= 0 && s - from >= ROW_LIMITS.bays[1];
      if (from < 0 || (free && !long)) continue;
      const bays = s - from;
      if (bays >= ROW_LIMITS.bays[0]) {
        const piece = make(u, v0 + (from + bays / 2) * BAY_LENGTH, bays);
        if (!placeProblem(piece, taken, layout)) list.push(piece);
      }
      // After a piece of the greatest length, one place stays empty.
      from = -1;
    }
    return list;
  };
  if (one) {
    // The best lane is long and far from other rows.
    let best: { row: RowSetup; worth: number } | null = null;
    for (let u = u0 + width / 2; u <= u1 - width / 2 + 0.01; u += MOVE_STEP) {
      for (const row of lane(u, near, closestRows(layout.tracker))) {
        const { west, east } = gapsBeside(row, near);
        const room = Math.min(west ?? like.apart * 1.5, east ?? like.apart * 1.5, like.apart * 1.5);
        const centred = 1 - Math.abs((west ?? 0) - (east ?? 0)) / 1000;
        const worth = room * Math.sqrt(row.bays) * centred;
        if (!best || worth > best.worth) best = { row, worth };
      }
    }
    return best ? [best.row] : [];
  }
  const step = like.apart;
  // Three starts are tried, because the first lane decides where all the others come.
  let most: RowSetup[] = [];
  for (const start of [0, step / 3, (step * 2) / 3]) {
    found.length = 0;
    for (let u = u0 + width / 2 + start; u <= u1 - width / 2 + 0.01; ) {
      const pieces = lane(u, [...near, ...found], step);
      found.push(...pieces);
      u += pieces.length ? step : MOVE_STEP;
    }
    if (sum(found) > sum(most)) most = [...found];
  }
  return most;
}
const sum = (rows: RowSetup[]) => rows.reduce((s, r) => s + r.bays, 0);

function named(added: RowSetup[], rows: RowSetup[]): RowSetup[] {
  const list: RowSetup[] = [];
  for (const row of added) list.push({ ...row, id: nextId([...rows, ...list], row.z) });
  return list;
}

/** New rows wherever there is room in a shape. */
export const filled = (shape: GroundPoint[], like: Like, rows: RowSetup[], layout: SiteLayout): RowSetup[] =>
  named(lanes(shape, like, rows, layout, false).slice(0, MOST_ROWS - rows.length), rows);

/** One more row, in the place of the shape with the most room. */
export const oneMore = (shape: GroundPoint[], like: Like, rows: RowSetup[], layout: SiteLayout): RowSetup[] =>
  rows.length < MOST_ROWS ? named(lanes(shape, like, rows, layout, true), rows) : [];

/** Rows split into short blocks with room for one pair of panels between them. */
export function inBlocks(rows: RowSetup[], ids: string[], bays: number): RowSetup[] {
  const next: RowSetup[] = [];
  rows.forEach((row, i) => {
    if (!ids.includes(row.id) || row.bays <= bays) next.push(row);
    else next.push(...piecesOf(row, (b) => b % (bays + 1) !== bays, [...next, ...rows.slice(i)]));
  });
  return next.length <= MOST_ROWS ? next : rows;
}

/* Moving */

export interface Move {
  dx: number;
  dz: number;
  /** Degrees clockwise. */
  turn: number;
  /** True when each row turns around its own middle instead of all around one. */
  each: boolean;
}
export const NO_MOVE: Move = { dx: 0, dz: 0, turn: 0, each: false };

export function moved(rows: RowSetup[], { dx, dz, turn, each }: Move, width: number): RowSetup[] {
  const around = middleOfRows(rows, width);
  return rows.map((row) => {
    const at = turn && !each ? turnedAround(row, around, turn) : row;
    const now = tidyTurn((row.turn ?? 0) + turn);
    // A row turned past its limit is the same row the other way around, so its tilt changes sides.
    const flipped = Math.round(((row.turn ?? 0) + turn - now) / 180) % 2 !== 0;
    const { turn: _, ...rest } = row;
    return {
      ...rest, x: round(at.x + snap(dx)), z: round(at.z + snap(dz)),
      ...(flipped && typeof row.tilt === 'number' && { tilt: -row.tilt }),
      ...(now && { turn: now }),
    };
  });
}

/** Why each of some rows cannot stand there; empty when all can. */
export function problemsOf(group: RowSetup[], others: RowSetup[], layout: SiteLayout): Record<string, string> {
  const wrong: Record<string, string> = {};
  for (const row of group) {
    const problem = placeProblem(row, others, layout) ?? placeProblem(row, group, layout);
    if (problem) wrong[row.id] = problem;
  }
  return wrong;
}

/** The nearest place for a copy of some rows, or null. */
export function copied(group: RowSetup[], rows: RowSetup[], layout: SiteLayout): RowSetup[] | null {
  if (!group.length || rows.length + group.length > MOST_ROWS) return null;
  const steps: { dx: number; dz: number; far: number }[] = [];
  for (let dx = -120; dx <= 120; dx += 1) for (let dz = -100; dz <= 100; dz += 1) steps.push({ dx, dz, far: Math.hypot(dx, dz * 1.2) });
  steps.sort((a, b) => a.far - b.far);
  // The longest rows find out soonest that something does not fit.
  const order = [...group].sort((a, b) => b.bays - a.bays).map((r) => ({ ...r, id: `copy ${r.id}` }));
  const place = steps.find(({ dx, dz }) => order.every((r) => !placeProblem({ ...r, x: r.x + dx, z: r.z + dz }, rows, layout)));
  return place ? named(group.map((r) => ({ ...r, x: round(r.x + place.dx), z: round(r.z + place.dz) })), rows) : null;
}

/* The field as it would be */

export function layoutWith(layout: SiteLayout, rows: RowSetup[], free = layout.site.free): SiteLayout {
  const base = free === layout.site.free ? layout : { ...layout, site: { ...layout.site, free } };
  return withRows(base, rows);
}

/** The rows of a field that make room for a new place without panels. */
export function rowsAround(layout: SiteLayout, free: FreeArea[]): RowSetup[] {
  const next = { ...layout, site: { ...layout.site, free } };
  return aroundFree(layout.rows.map(setupOf), next);
}

/** A shape that can be used: big enough, simple, and not over the edge of the land. */
export function tidyShape(points: GroundPoint[], layout: SiteLayout): GroundPoint[] | null {
  const { boundary: b, yard } = layout.site;
  const [x0, x1] = [Math.min(b.minX, yard.minX) - 5, Math.max(b.maxX, yard.maxX) + 5];
  const [z0, z1] = [b.minZ - 5, b.maxZ + 5];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const inside = clipped(simple(points, 0.7).map((p) => [p.x - cx, p.z - cz]), (x1 - x0) / 2, (z1 - z0) / 2);
  const shape = inside.map(([x, z]) => ({ x: round(x + cx), z: round(z + cz) }));
  if (shape.length < 3) return null;
  let twice = 0;
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length];
    twice += p.x * q.z - q.x * p.z;
  });
  if (Math.abs(twice) / 2 < 4) return null;
  return shape.slice(0, 60);
}

/** Leaves out points of a drawn line that hardly change it. */
function simple(points: GroundPoint[], off: number): GroundPoint[] {
  if (points.length < 4) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  let [far, at] = [0, 0];
  points.forEach((p, i) => {
    const d = long < 0.01 ? Math.hypot(p.x - a.x, p.z - a.z) : Math.abs((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / long;
    if (d > far) [far, at] = [d, i];
  });
  if (far <= off) return [a, b];
  return [...simple(points.slice(0, at + 1), off).slice(0, -1), ...simple(points.slice(at), off)];
}

export const boxOf = (a: GroundPoint, b: GroundPoint): GroundPoint[] => [
  { x: Math.min(a.x, b.x), z: Math.min(a.z, b.z) },
  { x: Math.max(a.x, b.x), z: Math.min(a.z, b.z) },
  { x: Math.max(a.x, b.x), z: Math.max(a.z, b.z) },
  { x: Math.min(a.x, b.x), z: Math.max(a.z, b.z) },
];
