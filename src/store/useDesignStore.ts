import { create } from 'zustand';
import {
  boxOf, copied, cutLoose, densest, filled, inBlocks, likeThose, middleOfRows, moved, NO_MOVE, oneMore, pickedIn, problemsOf,
  rowsAround, stillThere, takenOut, tidyShape, wholeRows, type Like, type Move, type Picked,
} from '../data/areaTools';
import { MOST_FREE } from '../data/freeAreas';
import { setupOf } from '../data/panels';
import { turnedAround } from '../geo/rowShape';
import type { FreeArea, FreeKind, GroundPoint, RowSetup, SiteLayout } from '../types/platform';
import { usePlatformStore } from './usePlatformStore';

/** What someone does with an area of the field: draw it, choose its panels, and move them. */

export interface Ghost {
  /** Where the rows would stand. */
  rows: RowSetup[];
  /** The rows that stay where they are. */
  others: RowSetup[];
  move: Move;
  /** Why some rows do not fit there. */
  wrong: Record<string, string>;
}

interface DesignState {
  /** The next pull over the field draws this; null when a pull moves the chosen rows. */
  drawing: 'box' | 'free' | null;
  /** The line that is being drawn now. */
  draft: GroundPoint[] | null;
  area: GroundPoint[] | null;
  /** The field that the area and the chosen panels belong to. */
  site: string | null;
  picked: Picked;
  /** Moves only the chosen panels instead of whole rows. */
  onlyInside: boolean;
  ghost: Ghost | null;
  /** The field when the tool was opened, to compare with. */
  start: SiteLayout | null;
  /** What came of the last press of a button. */
  said: string | null;
}

export const useDesignStore = create<DesignState>(() => ({
  drawing: null, draft: null, area: null, site: null, picked: {}, onlyInside: false, ghost: null, start: null, said: null,
}));
const { getState, setState } = useDesignStore;

/** What the views show of it; null while the tool is closed. */
export function designView(s: DesignState, open: boolean, layout: SiteLayout) {
  if (!open) return null;
  const area = s.draft ?? (s.ghost ? null : s.area);
  return {
    drawing: s.drawing !== null, picked: stillThere(s.picked, layout.rows.map(setupOf)), area, ghost: s.ghost,
    closed: !s.draft || s.drawing === 'box',
  };
}

const field = () => usePlatformStore.getState().layout;
const rowsNow = () => field().rows.map(setupOf);

export function openDesignTool(): void {
  const { id } = field().site;
  setState({
    drawing: field().rows.length ? null : 'box', draft: null, ghost: null, start: field(), said: null, site: id,
    // The last area is still chosen when the tool opens again.
    ...(getState().site !== id && { area: null, picked: {} }),
  });
}
export const closeDesignTool = (): void => setState({ drawing: null, draft: null, ghost: null, start: null, said: null });

/** The page that the report opens with; null for the first one. */
export const reportPart: { next: 'One area' | null } = { next: null };
export function openAreaReport(): void {
  reportPart.next = 'One area';
  usePlatformStore.getState().openTool('report');
}

/* Choosing */

export const draw = (drawing: DesignState['drawing']): void => setState({ drawing, draft: null, ghost: null, said: null });

let from: GroundPoint = { x: 0, z: 0 };
export function drawStarts(at: GroundPoint): void {
  from = at;
  setState({ draft: [at], ghost: null });
}
export function drawMoves(at: GroundPoint): void {
  const { drawing, draft } = getState();
  if (!draft || !drawing) return;
  if (drawing === 'box') setState({ draft: boxOf(from, at) });
  else {
    const last = draft[draft.length - 1];
    if (Math.hypot(at.x - last.x, at.z - last.z) > 0.6) setState({ draft: [...draft, at] });
  }
}
export function drawEnds(): void {
  const { draft } = getState();
  if (!draft) return;
  const area = tidyShape(draft, field());
  if (!area) {
    setState({ draft: null, said: 'That was too small. Hold and pull over the ground to draw.' });
    return;
  }
  setState({ draft: null, drawing: null, area, picked: pickedIn(area, rowsNow()), said: null });
}
export const drawStops = (): void => setState({ draft: null, drawing: null });

export const pickAll = (): void => setState({ area: null, drawing: null, ghost: null, picked: wholeRows(rowsNow()), said: null });
export const pickNone = (): void => setState({ area: null, drawing: null, ghost: null, picked: {}, said: null });

/** Takes one row in, or leaves it out. */
export function pickRow(id: string): void {
  const picked = stillThere(getState().picked, rowsNow());
  const row = rowsNow().find((r) => r.id === id);
  if (!row) return;
  const { [id]: had, ...rest } = picked;
  setState({ area: null, ghost: null, said: null, picked: had?.length === row.bays ? rest : { ...picked, ...wholeRows([row]) } });
}

/* Changing the panels */

function put(rows: RowSetup[], picked: Picked, said: string | null = null, free = field().site.free ?? []): void {
  // Lists and the wiring plan show the rows in this order.
  const inOrder = [...rows].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  usePlatformStore.getState().setPlaces(inOrder, free);
  // What did not fit after all is not there any more.
  setState({ picked: stillThere(picked, rowsNow()), ghost: null, said });
}

const chosen = () => stillThere(getState().picked, rowsNow());
/** Where new rows may come: the drawn area, or the whole field. */
const ground = (): GroundPoint[] => getState().area ?? field().site.outline;
const again = (rows: RowSetup[], picked: Picked): Picked => {
  const { area } = getState();
  return area ? pickedIn(area, rows) : picked;
};
const NO_ROOM = 'There is no room for more panels here. Try rows that are closer together, or another direction.';

const panels = (rows: RowSetup[]) => rows.reduce((s, r) => s + r.bays * 2, 0);
const change = (before: number, after: number) => {
  const n = Math.abs(after - before);
  return after >= before ? `${n.toLocaleString('en')} panels added` : `${n.toLocaleString('en')} panels taken out`;
};

export const likeNow = (): Like => likeThose(rowsNow(), chosen(), field());

export function addOne(like: Like): void {
  const rows = rowsNow();
  const more = oneMore(ground(), like, rows, field());
  if (!more.length) return setState({ said: NO_ROOM });
  const next = [...rows, ...more];
  put(next, { ...again(next, chosen()), ...wholeRows(more) }, change(panels(rows), panels(next)));
}

export function fillUp(like: Like): void {
  const rows = rowsNow();
  const more = filled(ground(), like, rows, field());
  if (!more.length) return setState({ said: NO_ROOM });
  const next = [...rows, ...more];
  put(next, { ...again(next, chosen()), ...wholeRows(more) }, change(panels(rows), panels(next)));
}

/** Takes all chosen panels out first and then fills the place anew. */
export function layAnew(like: Like): void {
  const rows = rowsNow();
  const bare = takenOut(rows, chosen());
  const more = filled(ground(), like, bare, field());
  if (!more.length) return setState({ said: NO_ROOM });
  const next = [...bare, ...more];
  put(next, { ...again(next, {}), ...wholeRows(more) }, change(panels(rows), panels(next)));
}

export function takeOne(): void {
  const rows = rowsNow();
  const next = takenOut(rows, densest(rows, chosen()));
  put(next, again(next, chosen()), change(panels(rows), panels(next)));
}

export function takeAll(): void {
  const rows = rowsNow();
  const next = takenOut(rows, chosen());
  put(next, {}, change(panels(rows), panels(next)));
}

export function cutBlocks(bays: number): void {
  const rows = rowsNow();
  const ids = Object.keys(chosen());
  const next = inBlocks(rows, ids, bays);
  if (next === rows || next.length === rows.length) return setState({ said: 'These rows are not longer than one block.' });
  const old = new Set(rows.filter((r) => !ids.includes(r.id)).map((r) => r.id));
  put(next, wholeRows(next.filter((r) => !old.has(r.id))), `${ids.length === 1 ? '1 row' : `${ids.length} rows`} became ${next.length - rows.length + ids.length} blocks`);
}

export function cutEdge(): void {
  const rows = rowsNow();
  const { inside, outside } = cutLoose(rows, chosen());
  if (inside.length + outside.length === rows.length && panels([...inside, ...outside]) === panels(rows)) return setState({ said: 'All chosen rows are whole, so there is nothing to cut.' });
  put([...outside, ...inside], wholeRows(inside), 'Cut loose. Now you can move this part on its own.');
}

/** Tilts the chosen rows this far to the side where the sun stands at noon; rows that run north to south lean east. */
export function lean(deg: number): void {
  const ids = Object.keys(chosen());
  const south = field().site.origin.lat >= 0 ? 1 : -1;
  const way = (turn = 0) => (Math.abs(turn) < 3 ? 1 : Math.sign(turn) * south);
  usePlatformStore.getState().setRows(rowsNow().map((r) => (ids.includes(r.id) ? { ...r, tilt: deg * way(r.turn) } : r)), 'area lean');
}

export function restyle(change: Partial<Pick<RowSetup, 'height' | 'tilt'>>): void {
  const ids = Object.keys(chosen());
  usePlatformStore.getState().setRows(rowsNow().map((r) => (ids.includes(r.id) ? { ...r, ...change } : r)), `area ${Object.keys(change).join()}`);
}

/* Moving */

function groupNow(): { inside: RowSetup[]; outside: RowSetup[] } {
  const rows = rowsNow();
  const picked = chosen();
  if (getState().onlyInside) return cutLoose(rows, picked);
  return { inside: rows.filter((r) => picked[r.id]), outside: rows.filter((r) => !picked[r.id]) };
}

let held: { inside: RowSetup[]; outside: RowSetup[] } | null = null;

export function ghostTo(move: Partial<Move>): void {
  const { ghost } = getState();
  if (!ghost || !held) held = groupNow();
  if (!held.inside.length) return;
  const next = { ...(ghost?.move ?? NO_MOVE), ...move };
  const rows = moved(held.inside, next, field().tracker.width);
  setState({ ghost: { rows, others: held.outside, move: next, wrong: problemsOf(rows, held.outside, field()) }, said: null });
}

export function ghostAway(): void {
  held = null;
  setState({ ghost: null });
}

/** Puts the rows where they were moved to, when all of them fit there. */
export function ghostStays(): boolean {
  const { ghost, area } = getState();
  if (!ghost || !held) return false;
  const [problem] = Object.values(ghost.wrong);
  if (problem) return false;
  const { dx, dz, turn, each } = ghost.move;
  const { width } = field().tracker;
  const shift = middleOfRows(ghost.rows, width);
  const before = middleOfRows(held.inside, width);
  // The drawn area goes along with its rows.
  const along = area && !each ? area.map((p) => {
    const q = turn ? turnedAround(p, before, turn) : p;
    return { x: q.x + (turn ? shift.x - before.x : dx), z: q.z + (turn ? shift.z - before.z : dz) };
  }) : null;
  held = null;
  put([...ghost.others, ...ghost.rows], wholeRows(ghost.rows));
  setState({ area: along });
  return true;
}

/** The pull ended: what fits stays there, and the rest goes back. */
export function dropGroup(): void {
  pulled = null;
  const { ghost } = getState();
  if (!ghost) return;
  const [problem] = Object.values(ghost.wrong);
  if (ghost.move.dx || ghost.move.dz) {
    if (ghostStays()) return;
    ghostAway();
    setState({ said: `Moved back: ${problem.charAt(0).toLowerCase()}${problem.slice(1)}` });
  } else if (!ghost.move.turn) ghostAway();
}

let pulled: Move | null = null;
/** Follows a pull over the field, from where the rows were when it began. */
export function pullTo(dx: number, dz: number): void {
  pulled ??= getState().ghost?.move ?? NO_MOVE;
  ghostTo({ dx: pulled.dx + dx, dz: pulled.dz + dz });
}

export function nudge(dx: number, dz: number): void {
  const move = getState().ghost?.move ?? NO_MOVE;
  ghostTo({ dx: move.dx + dx, dz: move.dz + dz });
}

export function copyGroup(): void {
  const { inside } = groupNow();
  const rows = rowsNow();
  const more = copied(inside, rows, field());
  if (!more) return setState({ said: 'There is no place in this field where a copy fits.' });
  setState({ area: null });
  put([...rows, ...more], wholeRows(more), 'The copy stands beside. Pull it to where you want it.');
}

/* Places without panels */

export function keepFree(kind: FreeKind): void {
  const { area } = getState();
  const free = field().site.free ?? [];
  if (!area || free.length >= MOST_FREE) return;
  const next: FreeArea[] = [...free, { id: crypto.randomUUID().slice(0, 8), kind, shape: area }];
  const before = rowsNow();
  const rows = rowsAround(field(), next);
  setState({ area: null });
  put(rows, {}, rows.length === before.length && panels(rows) === panels(before) ? 'Kept free. No panels stood there.' : change(panels(before), panels(rows)), next);
}

export function changeFree(id: string, kind: FreeKind | null): void {
  const free = (field().site.free ?? []).flatMap((f) => (f.id !== id ? [f] : kind ? [{ ...f, kind }] : []));
  put(rowsNow(), chosen(), null, free);
}
