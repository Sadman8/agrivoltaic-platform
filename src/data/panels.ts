import { boundsOf, holdsRect, rectsTouch } from '../geo/shapes';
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
  const posts = Math.max(2, Math.round(bays / BAYS_PER_POST) + 1);
  return Array.from({ length: posts }, (_, i) => {
    const bay = Math.round((i / (posts - 1)) * (bays - 1));
    return (bay + 0.5 - bays / 2) * BAY_LENGTH;
  });
}

/** How far each part of a row can be changed. */
export const ROW_LIMITS = {
  height: [2.5, 5],
  bays: [8, 42],
  /** Fixed tilt, in degrees to each side. */
  tilt: [-55, 55],
} as const;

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
  const { id, x, z, height, bays, tilt } = setup;
  return {
    id,
    name: `Panel row ${id}`,
    center: { x, z },
    height,
    bays,
    length: bays * BAY_LENGTH,
    tilt,
    moduleCount: bays * 2,
    ratedKw: (bays * 2 * wattsOf(panelOf(tracker))) / 1000,
    health,
  };
}

export function setupOf({ id, center, height, bays, tilt }: PanelRow): RowSetup {
  return { id, x: center.x, z: center.z, height, bays, tilt };
}

/** Rows differ a little in how well they work, always in the same way. */
export const usualHealth = (siteId: string, rowId: string): number =>
  0.95 + 0.05 * hash01(`${siteId}${rowId}`);

export function footprint(row: Pick<RowSetup, 'x' | 'z' | 'bays'>, width: number): GroundRect {
  const half = (row.bays * BAY_LENGTH) / 2;
  return {
    minX: row.x - width / 2,
    maxX: row.x + width / 2,
    minZ: row.z - half,
    maxZ: row.z + half,
  };
}

const grow = (r: GroundRect, x: number, z: number): GroundRect => ({
  minX: r.minX - x,
  maxX: r.maxX + x,
  minZ: r.minZ - z,
  maxZ: r.maxZ + z,
});

/** Why a row cannot stand where it is, or null when it can. */
export function placeProblem(row: RowSetup, rows: RowSetup[], layout: SiteLayout): string | null {
  const { width } = layout.tracker;
  const spot = footprint(row, width);
  const { outline, road, yard } = layout.site;
  if (!holdsRect(outline, grow(spot, 1, 1))) return 'That is too close to the fence.';
  if (rectsTouch(spot, grow(road, 0, 0.8))) return 'The track has to stay free.';
  if (rectsTouch(spot, yard)) return 'The farmyard is there.';
  const open = layout.zones.find((z) => !z.underPanels && z.strips.some((s) => rectsTouch(spot, s)));
  if (open) return `${open.name} stays without panels, to compare with.`;
  const side = SIDE_GAP / 2 - 0.001;
  const near = rows.find(
    (r) => r.id !== row.id && rectsTouch(grow(spot, side, END_GAP / 2), grow(footprint(r, width), side, END_GAP / 2)),
  );
  return near ? `Too close to row ${near.id}.` : null;
}

/** Free ground beside a row, in metres to the middle of the next row; null when there is none. */
export function gapsBeside(row: RowSetup, rows: RowSetup[]): { west: number | null; east: number | null } {
  // Only north and south matter here, so any width will do.
  const me = footprint(row, 1);
  let west: number | null = null;
  let east: number | null = null;
  for (const other of rows) {
    if (other.id === row.id) continue;
    const it = footprint(other, 1);
    if (it.minZ >= me.maxZ || it.maxZ <= me.minZ) continue;
    const dx = other.x - row.x;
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
      if (bays < ROW_LIMITS.bays[0]) continue;
      for (let p = 0; p < pieces; p++) {
        const z = Math.round((from + (p + 0.5) * room) * 100) / 100;
        rows.push({ id: nextId(rows, z), x, z, height, bays, tilt });
      }
    }
  }
  // Beside a slanting fence the end of a row can still come too close.
  return rows.filter((row) => !placeProblem(row, [], layout));
}
