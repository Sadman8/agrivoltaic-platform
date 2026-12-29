import type { Position } from './mapTiles';

/** How many floors a person counted at real houses. It beats every estimate. Kept in this browser. */

const KEY = 'agrivoltaic.floors';
export const MOST_FLOORS = 60;

/** A house is known by its first corner, which stays the same on every visit. */
export const houseName = ([lng, lat]: Position): string => `${lng.toFixed(6)},${lat.toFixed(6)}`;

const good = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MOST_FLOORS;

function readFloors(): Map<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return new Map(Object.entries(saved as object).filter((e): e is [string, number] => good(e[1])));
  } catch {
    return new Map();
  }
}

const floors = readFloors();

export const floorsAt = (corner: Position): number | undefined => floors.get(houseName(corner));

/** Null goes back to the estimate. Returns false when the browser refuses to keep it. */
export function setFloors(house: string, count: number | null): boolean {
  if (count === null) floors.delete(house);
  else if (good(count)) floors.set(house, count);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(floors)));
    return true;
  } catch {
    return false;
  }
}
