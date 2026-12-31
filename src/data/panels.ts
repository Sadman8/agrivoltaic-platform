import { boxesTouch, holdsShape, shapesTouch, slabCorners, toGround, toRowAxes, type Slab } from '../geo/rowShape';
import { boundsOf, holdsRect, rectCorners, rectsTouch } from '../geo/shapes';
import type { GroundRect, PanelRow, RowSetup, SiteLayout, Tilt, TrackerSpec } from '../types/platform';
import { panelOf, wattsOf } from './panelTypes';
import { hash01 } from './weather';

/** Length of one bay: two modules side by side. The 3D models are made to this size. */
export const BAY_LENGTH = 40 / 34;
/** Width that the 3D models of the panels were made for. */
export const MODEL_WIDTH = 4.6;
/** A row of the usual length, in bays: 40 metres. */
export const USUAL_BAYS = 34;

const BAYS_PER_POST = 8.5;

/** Where the posts stand along a row, in metres from its middle. Always half-way along a bay. */
export function postOffsets(bays: number): number[] {
  // A block of three bays stands on one post.
  if (bays <= 3) return [(Math.floor((bays - 1) / 2) + 0.5 - bays / 2) * BAY_LENGTH];
  const posts = Math.max(2, Math.round(bays / BAYS_PER_POST) + 1);
  return Array.from({ length: posts }, (_, i) => {
    const bay = Math.round((i / (posts - 1)) * (bays - 1));
    return (bay + 0.5 - bays / 2) * BAY_LENGTH;
  });
}

/** How far each part of a row can be changed. */
export const ROW_LIMITS = {
  height: [2.5, 5],
  bays: [3, 42],
  /** Fixed tilt, in degrees to each side. */
  tilt: [-55, 55],
} as const;

/** The most rows and blocks that a field may have. */
export const MOST_ROWS = 300;
/** The app itself does not plan rows that are shorter than this, in bays. */
const SHORTEST_PLANNED = 8;

/** Free air between the edges of two rows that lie flat, in metres. */
const SIDE_GAP = 0.6;
/** Rows stand at least this far apart, from middle to middle. */
export const closestRows = ({ width }: Pick<TrackerSpec, 'width'>): number => width + SIDE_GAP;
/** Where one row ends and the next begins there is at least this much room. */
const END_GAP = 0.6;
/** Rows can be moved in steps of this many metres. */
export const MOVE_STEP = 0.5;

export const snap = (v: number): number => Math.round(v / MOVE_STEP) * MOVE_STEP;

export function toRow(setup: RowSetup, health: number, tracker: Pick<TrackerSpec, 'panel'>): PanelRow {
  const { id, x, z, height, bays, tilt, turn = 0 } = setup;
  return {
    id,
    name: `Panel row ${id}`,
    center: { x, z },
    height,
    bays,
    length: bays * BAY_LENGTH,
    tilt,
    turn,
    moduleCount: bays * 2,
    ratedKw: (bays * 2 * wattsOf(panelOf(tracker))) / 1000,
    health,
  };
}

export function setupOf({ id, center, height, bays, tilt, turn }: PanelRow): RowSetup {
  return { id, x: center.x, z: center.z, height, bays, tilt, ...(turn && { turn }) };
}

export const slabOf = ({ x, z, bays, turn = 0 }: Pick<RowSetup, 'x' | 'z' | 'bays' | 'turn'>): Slab => ({ center: { x, z }, length: bays * BAY_LENGTH, turn });

/** Rows differ a little in how well they work, always in the same way. */
export const usualHealth = (siteId: string, rowId: string): number =>
  0.95 + 0.05 * hash01(`${siteId}${rowId}`);

/** The ground below a row that runs from north to south. */
export function footprint(row: Pick<RowSetup, 'x' | 'z' | 'bays'>, width: number): GroundRect {
  const half = (row.bays * BAY_LENGTH) / 2;
  return {
    minX: row.x - width / 2,
    maxX: row.x + width / 2,
    minZ: row.z - half,
    maxZ: row.z + half,
  };
}

const round = (v: number) => Math.round(v * 100) / 100;

const grow = (r: GroundRect, x: number, z: number): GroundRect => ({
  minX: r.minX - x,
  maxX: r.maxX + x,
  minZ: r.minZ - z,
  maxZ: r.maxZ + z,
});

/** Why a row cannot stand where it is, or null when it can. */
export function placeProblem(row: RowSetup, rows: RowSetup[], layout: SiteLayout): string | null {
  const { width } = layout.tracker;
  const { outline, road, yard, free } = layout.site;
  const slab = slabOf(row);
  const corners = slabCorners(slab, width);
  const straight = !row.turn;
  const spot = straight ? footprint(row, width) : boundsOf(corners);
  const over = (r: GroundRect) => rectsTouch(spot, r) && (straight || boxesTouch(corners, rectCorners(r)));
  if (!(straight ? holdsRect(outline, grow(spot, 1, 1)) : holdsShape(outline, slabCorners(slab, width, 1)))) return 'That is too close to the fence.';
  if (over(grow(road, 0, 0.8))) return 'The track has to stay free.';
  if (over(yard)) return 'The farmyard is there.';
  const open = layout.zones.find((z) => !z.underPanels && z.strips.some(over));
  if (open) return `${open.name} stays without panels, to compare with.`;
  if (free?.some((f) => rectsTouch(spot, boundsOf(f.shape)) && shapesTouch(corners, f.shape))) return 'You keep that place free of panels.';
  const side = SIDE_GAP / 2 - 0.001;
  const near = rows.find((r) => {
    if (r.id === row.id) return false;
    if (straight && !r.turn) return rectsTouch(grow(spot, side, END_GAP / 2), grow(footprint(r, width), side, END_GAP / 2));
    if (Math.hypot(r.x - row.x, r.z - row.z) > ((r.bays + row.bays) * BAY_LENGTH) / 2 + width + 1) return false;
    return boxesTouch(slabCorners(slab, width, side, END_GAP / 2), slabCorners(slabOf(r), width, side, END_GAP / 2));
  });
  return near ? `Too close to row ${near.id}.` : null;
}

/** Free ground beside a row, in metres to the middle of the next row; null when there is none. */
export function gapsBeside(row: RowSetup, rows: RowSetup[]): { west: number | null; east: number | null } {
  let west: number | null = null;
  let east: number | null = null;
  for (const other of rows) {
    if (other.id === row.id) continue;
    const { u: dx, v } = toRowAxes(row, row.turn ?? 0, other.x, other.z);
    const lean = Math.abs(Math.cos((((other.turn ?? 0) - (row.turn ?? 0)) * Math.PI) / 180));
    if (Math.abs(v) >= ((row.bays + other.bays * lean) * BAY_LENGTH) / 2) continue;
    if (dx > 0 && (east === null || dx < east)) east = dx;
    if (dx < 0 && (west === null || -dx < west)) west = -dx;
  }
  return { west, east };
}

/** The next free number on one side of the track, such as "N-14". */
export function nextId(rows: RowSetup[], z: number): string {
  const block = z < 0 ? 'N' : 'S';
  const used = new Set(rows.map((r) => r.id));
  for (let i = 1; ; i++) {
    const id = `${block}-${String(i).padStart(2, '0')}`;
    if (!used.has(id)) return id;
  }
}

/** The free place for one more row that is nearest to `like`, or null when the field is full. */
export function placeForRow(like: RowSetup, rows: RowSetup[], layout: SiteLayout): RowSetup | null {
  const { minX, maxX } = layout.site.boundary;
  const usual = layout.tracker.pitch;
  // The usual spacing on either side comes first, then whatever is close.
  const xs = [like.x + usual, like.x - usual];
  const others: number[] = [];
  for (let x = snap(minX); x <= maxX; x += MOVE_STEP) others.push(x);
  others.sort((a, b) => Math.abs(a - like.x) - Math.abs(b - like.x));
  if (like.turn) {
    // Beside a turned row, places lie across it.
    const reach = Math.max(maxX - minX, 60) / MOVE_STEP;
    for (const step of [usual / MOVE_STEP, -usual / MOVE_STEP, ...Array.from({ length: reach * 2 }, (_, i) => (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1))]) {
      const at = toGround(like, like.turn, step * MOVE_STEP, 0);
      const row: RowSetup = { ...like, x: round(at.x), z: round(at.z), id: nextId(rows, at.z) };
      if (!placeProblem(row, rows, layout)) return row;
    }
    return null;
  }
  for (const z of [like.z, -like.z]) {
    for (const x of [...xs, ...others]) {
      const row: RowSetup = { ...like, x, z, id: nextId(rows, z) };
      if (!placeProblem(row, rows, layout)) return row;
    }
  }
  return null;
}

/**
 * Even lines of rows over all beds that are meant to have panels: as many as fit, in the middle
 * of the space there is.
 */
export function evenRows(layout: SiteLayout, pitch: number, height: number, tilt: Tilt = 'sun'): RowSetup[] {
  const { width } = layout.tracker;
  const strips = layout.zones.filter((z) => z.underPanels).flatMap((z) => z.strips);
  const rows: RowSetup[] = [];
  for (const north of [true, false]) {
    const side = strips.filter((s) => s.maxZ <= 0 === north);
    if (!side.length) continue;
    const all = boundsOf(side.flatMap((s) => [
      { x: s.minX, z: s.minZ },
      { x: s.maxX, z: s.maxZ },
    ]));
    // Beds keep half a metre from their borders; the rows may use it.
    const wide = all.maxX - all.minX + 1;
    const count = Math.floor(wide / pitch + 0.001);
    const first = (all.minX + all.maxX) / 2 - ((count - 1) * pitch) / 2;
    for (let i = 0; i < count; i++) {
      const x = Math.round((first + i * pitch) * 100) / 100;
      const under = side.filter((s) => s.minX < x + width / 2 && s.maxX > x - width / 2);
      if (!under.length) continue;
      const from = Math.max(...under.map((s) => s.minZ)) + 1;
      const to = Math.min(...under.map((s) => s.maxZ)) - 1;
      // A long strip gets several rows, one after the other.
      const pieces = Math.max(1, Math.ceil((to - from) / (ROW_LIMITS.bays[1] * BAY_LENGTH + END_GAP)));
      const room = (to - from) / pieces;
      // A little spare room, because places are rounded to a centimetre.
      const ends = pieces > 1 ? END_GAP + 0.05 : 0;
      const bays = Math.min(ROW_LIMITS.bays[1], Math.floor((room - ends) / BAY_LENGTH + 0.001));
      if (bays < SHORTEST_PLANNED) continue;
      for (let p = 0; p < pieces; p++) {
        const z = Math.round((from + (p + 0.5) * room) * 100) / 100;
        rows.push({ id: nextId(rows, z), x, z, height, bays, tilt });
      }
    }
  }
  // Beside a slanting fence the end of a row can still come too close.
  const plain = { ...layout, site: { ...layout.site, free: undefined } };
  return aroundFree(rows.filter((row) => !placeProblem(row, [], plain)), layout);
}

/** One pair of panels of a row, as a row of its own. */
export function bayOf(row: RowSetup, bay: number): RowSetup {
  const at = toGround(row, row.turn ?? 0, 0, (bay + 0.5 - row.bays / 2) * BAY_LENGTH);
  return { ...row, x: at.x, z: at.z, bays: 1 };
}

/** What is left of a row when only some of its pairs of panels stay. Pieces that are too short go. */
export function piecesOf(row: RowSetup, stays: (bay: number) => boolean, taken: RowSetup[]): RowSetup[] {
  const list: RowSetup[] = [];
  for (let from = 0; from < row.bays; from++) {
    if (!stays(from)) continue;
    let to = from;
    while (to + 1 < row.bays && stays(to + 1)) to++;
    const bays = to - from + 1;
    if (bays >= ROW_LIMITS.bays[0]) {
      const at = toGround(row, row.turn ?? 0, 0, ((from + to + 1) / 2 - row.bays / 2) * BAY_LENGTH);
      const place = { x: round(at.x), z: round(at.z), bays };
      if (bays === row.bays) return [row];
      list.push({ ...row, ...place, id: list.length ? nextId([...taken, ...list], at.z) : row.id });
    }
    from = to;
  }
  return list;
}

/** Cuts the places that have to stay free out of some rows. */
export function aroundFree(rows: RowSetup[], { site: { free }, tracker }: SiteLayout): RowSetup[] {
  if (!free?.length) return rows;
  const kept: RowSetup[] = [];
  rows.forEach((row, i) => {
    const hits = (r: RowSetup, room: number) => free.some((f) => shapesTouch(slabCorners(slabOf(r), tracker.width, 0, room), f.shape));
    if (!hits(row, 0)) kept.push(row);
    else kept.push(...piecesOf(row, (bay) => !hits(bayOf(row, bay), 0.05), [...kept, ...rows.slice(i)]));
  });
  return kept;
}
