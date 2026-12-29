import type { PanelRow } from '../types/platform';
import { BAY_LENGTH, PANEL_WIDTH } from './panels';
import { hash01 } from './weather';

/**
 * How well each single panel in a row works. Panels are counted from the north end, west side
 * first: 1 and 2 are the pair at the north end, 3 and 4 the next pair.
 *
 * Without a meter nobody knows this for a real row, so only the sample fields have faults in them.
 */

export type PanelFault = 'none' | 'off' | 'dirty' | 'hot';

export interface PanelCondition {
  /** Share of the power a clean, sound panel would make, from 0 to 1. */
  health: number;
  fault: PanelFault;
}

const KEPT: Record<PanelFault, number> = { none: 1, off: 0, dirty: 0.72, hot: 0.55 };

export const FAULT_NAMES: Record<PanelFault, string> = {
  none: 'Working well',
  off: 'No power',
  dirty: 'Dirty glass',
  hot: 'Hot spot',
};

export const FAULT_ADVICE: Record<PanelFault, string> = {
  none: 'This panel makes the power it should.',
  off: 'No power from this panel. The panels next to it are off too, so check the cable and the fuse they share.',
  dirty: 'Less power than its neighbours. Dirt or bird droppings on the glass is the likely cause, so clean it.',
  hot: 'Part of this panel runs hot and makes little power. Look for a crack or a loose plug, and have it checked.',
};

/** Faults put into the Tetulia sample field, to have something to find. */
const MADE_UP: Record<string, Record<number, PanelFault>> = {
  'tetulia N-04': { 17: 'dirty', 18: 'dirty', 41: 'hot' },
  'tetulia S-07': { 6: 'dirty' },
};

/** A row this weak has a whole string of panels off. */
const WEAK_ROW = 0.85;
const SOUND_ROW = 0.97;

function faultsOf(siteId: string, row: PanelRow): Record<number, PanelFault> {
  if (row.health >= WEAK_ROW) return MADE_UP[`${siteId} ${row.id}`] ?? {};
  // One cable joins panels on the same side of the row, starting a little way in.
  const off = Math.min(row.bays, Math.round(row.moduleCount * (1 - row.health / SOUND_ROW)));
  const first = Math.floor((row.bays - off) / 2);
  return Object.fromEntries(Array.from({ length: off }, (_, i) => [(first + i) * 2 + 1, 'off' as const]));
}

const known = new WeakMap<PanelRow, PanelCondition[]>();

/** The condition of every panel in a row. Together they give the power of the whole row. */
export function conditionsOf(siteId: string, row: PanelRow): PanelCondition[] {
  const before = known.get(row);
  if (before) return before;
  const faults = faultsOf(siteId, row);
  const list = Array.from({ length: row.moduleCount }, (_, i): PanelCondition => {
    const fault = faults[i + 1] ?? 'none';
    const small = 0.985 + 0.03 * hash01(`${siteId}${row.id}${i}`);
    return { fault, health: KEPT[fault] * small };
  });
  const sum = list.reduce((s, p) => s + p.health, 0) || 1;
  const scale = (row.health * row.moduleCount) / sum;
  for (const p of list) p.health *= scale;
  known.set(row, list);
  return list;
}

export const isEast = (panel: number): boolean => panel % 2 === 0;

/** The panel at a point beside the middle of its row, both in metres. */
export function panelAt(row: Pick<PanelRow, 'bays'>, dx: number, dz: number): number {
  const bay = Math.floor(dz / BAY_LENGTH + row.bays / 2);
  return Math.max(0, Math.min(row.bays - 1, bay)) * 2 + (dx >= 0 ? 2 : 1);
}

/** Where the middle of a panel is, measured from the middle of its row while that lies flat. */
export function panelOffset(row: Pick<PanelRow, 'bays'>, panel: number): { dx: number; dz: number } {
  const bay = Math.floor((panel - 1) / 2);
  return {
    dx: ((isEast(panel) ? 1 : -1) * PANEL_WIDTH) / 4,
    dz: (bay + 0.5 - row.bays / 2) * BAY_LENGTH,
  };
}
