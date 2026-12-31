import { usePlatformStore } from '../store/usePlatformStore';
import type { RowSetup } from '../types/platform';
import { MOVE_STEP, piecesOf, placeForRow, placeProblem, setupOf, snap } from './panels';

/** Changes to single rows, shared by the details panel, the 2D map and the 3D field. */

const current = () => {
  const { layout } = usePlatformStore.getState();
  return { layout, rows: layout.rows.map(setupOf) };
};

/** Changes one row if it still fits afterwards; otherwise says why not. */
export function changeRow(id: string, change: Partial<RowSetup>): boolean {
  const { setRows, setRowProblem } = usePlatformStore.getState();
  const { layout, rows } = current();
  const row = rows.find((r) => r.id === id);
  if (!row) return false;
  const next = { ...row, ...change };
  if (next.x === row.x && next.z === row.z && next.height === row.height && next.bays === row.bays && next.tilt === row.tilt && (next.turn ?? 0) === (row.turn ?? 0)) {
    setRowProblem(null);
    return true;
  }
  const problem = placeProblem(next, rows, layout);
  if (problem) {
    setRowProblem(problem);
    return false;
  }
  setRows(rows.map((r) => (r.id === id ? next : r)), `${id} ${Object.keys(change).join()}`);
  return true;
}

export function nudgeRow(id: string, dx: number, dz: number): void {
  const row = current().rows.find((r) => r.id === id);
  if (row) changeRow(id, { x: row.x + dx * MOVE_STEP, z: row.z + dz * MOVE_STEP });
}

/** Follows the pointer in half-metre steps, sliding along whatever is in the way. */
export function dragRow(id: string, from: { x: number; z: number }, dx: number, dz: number): void {
  const x = from.x + snap(dx);
  const z = from.z + snap(dz);
  if (changeRow(id, { x, z })) return;
  const problem = usePlatformStore.getState().rowProblem;
  const row = current().rows.find((r) => r.id === id);
  if (!row) return;
  if (!changeRow(id, { x, z: row.z })) changeRow(id, { x: row.x, z });
  usePlatformStore.getState().setRowProblem(problem);
}

/** Gives every row the height and tilt of one of them. */
export function likeThisRow(id: string): void {
  const { rows } = current();
  const like = rows.find((r) => r.id === id);
  if (!like) return;
  usePlatformStore
    .getState()
    .setRows(rows.map((r) => ({ ...r, height: like.height, tilt: like.tilt })));
}

/** Adds a row next to this one, with the same height, length and tilt, and selects it. */
export function addRowLike(id: string): void {
  const { setRows, setRowProblem, selectEntity } = usePlatformStore.getState();
  const { layout, rows } = current();
  const like = rows.find((r) => r.id === id);
  const row = like && placeForRow(like, rows, layout);
  if (!row) {
    setRowProblem('There is no free place for a row of this length. Remove a row or make this one shorter.');
    return;
  }
  setRows([...rows, row]);
  selectEntity('panel', row.id);
}

/** Cuts a row in the middle; one pair of panels makes way for the gap. */
export function splitRow(id: string): void {
  const { rows } = current();
  const row = rows.find((r) => r.id === id);
  if (!row) return;
  const middle = Math.floor(row.bays / 2);
  const pieces = piecesOf(row, (bay) => bay !== middle, rows);
  usePlatformStore.getState().setRows(rows.flatMap((r) => (r.id === id ? pieces : [r])));
}

export function removeRow(id: string): void {
  usePlatformStore.getState().setRows(current().rows.filter((r) => r.id !== id));
}
