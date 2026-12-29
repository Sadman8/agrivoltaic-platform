import { boundsOf } from '../geo/shapes';
import type { SiteLayout } from '../types/platform';
import { postOffsets } from './panels';
import { panelOf, panelText, wattsOf } from './panelTypes';
import { batterySize } from './ownPower';

/** What a field is made of, counted from its design, for a first talk with a supplier. */

export const PART_IDS = ['panel', 'post', 'tube', 'clamp', 'motor', 'inverter', 'cable', 'fence', 'battery'] as const;
export type PartId = (typeof PART_IDS)[number];

export interface Part {
  id: PartId;
  name: string;
  /** Size or kind, for the supplier. */
  detail: string;
  count: number;
  /** What one price is for. */
  unit: string;
}

/** Panels that hang on one cable. Common for 1,000 volt systems. */
export const IN_A_STRING = 16;
/** Sizes of inverters in the shops, in kW. */
const INVERTERS = [5, 10, 25, 50, 110];
/** Panels hardly ever reach their full power together, so inverters may be a little smaller. */
const PANELS_FOR_INVERTER = 1.2;
/** Cable gets longer than the straight way. */
const SPARE = 1.1;

export function invertersFor(kw: number): { size: number; count: number } {
  const need = kw / PANELS_FOR_INVERTER;
  const size = INVERTERS.find((s) => need <= s * 4) ?? INVERTERS[INVERTERS.length - 1];
  return { size, count: Math.ceil(need / size - 0.001) };
}

export function partsOf(layout: SiteLayout, battery = 0): Part[] {
  const { rows, site, tracker } = layout;
  if (!rows.length) return [];
  const sum = (value: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + value(r), 0);
  const panels = sum((r) => r.moduleCount);
  const kw = sum((r) => r.ratedKw);
  const heights = [...new Set(rows.map((r) => r.height))].sort((a, b) => a - b);
  const inverter = invertersFor(kw);
  const yard = boundsOf([{ x: site.yard.minX, z: site.yard.minZ }, { x: site.yard.maxX, z: site.yard.maxZ }]);
  const [yx, yz] = [(yard.minX + yard.maxX) / 2, (yard.minZ + yard.maxZ) / 2];
  // There and back for each string: along the row, along the track and into the yard.
  const cable = sum((r) => {
    const strings = Math.ceil(r.moduleCount / IN_A_STRING);
    return strings * 2 * (Math.abs(r.center.z) + Math.abs(yx - r.center.x) + Math.abs(yz)) * SPARE;
  });
  const { outline } = site;
  const around = outline.reduce((s, p, i) => {
    const q = outline[(i + 1) % outline.length];
    return s + Math.hypot(q.x - p.x, q.z - p.z);
  }, 0);
  const tens = (n: number) => Math.ceil(n / 10) * 10;
  const turning = rows.filter((r) => r.tilt === 'sun').length;
  const panel = panelOf(tracker);
  const list: Part[] = [
    { id: 'panel', name: 'Solar panels', detail: panelText({ ...panel, watts: wattsOf(panel) }), count: panels, unit: 'panel' },
    {
      id: 'post',
      name: 'Posts with their feet',
      detail: heights.length === 1 ? `${heights[0]} m above the ground` : `${heights[0]} to ${heights.at(-1)} m above the ground`,
      count: sum((r) => postOffsets(r.bays).length),
      unit: 'post',
    },
    { id: 'tube', name: 'Steel tube below the panels', detail: 'With bearings and rails', count: Math.ceil(sum((r) => r.length)), unit: 'metre' },
    { id: 'clamp', name: 'Panel clamps', detail: 'Four for each panel', count: panels * 4, unit: 'clamp' },
    { id: 'motor', name: 'Motors that turn the rows', detail: 'One for each row that follows the sun', count: turning, unit: 'motor' },
    { id: 'inverter', name: 'Inverters', detail: `${inverter.size} kW each`, count: inverter.count, unit: 'inverter' },
    { id: 'cable', name: 'Solar cable', detail: `For ${IN_A_STRING} panels in a line, to the farmyard`, count: tens(cable), unit: 'metre' },
    { id: 'fence', name: 'Fence', detail: 'Once around the field', count: tens(around), unit: 'metre' },
    { id: 'battery', name: 'Battery', detail: 'From the Own power page', count: batterySize(battery), unit: 'kWh' },
  ];
  return list.filter((p) => p.count > 0);
}

export interface PartPrices {
  /** Price of one, for each part; parts without one are left out of the sum. */
  each: Partial<Record<PartId, number>>;
}

/** Costs on top of the parts of one field. */
export interface PartExtras {
  /** Work, transport and permits. */
  work: number;
  /** Profit in percent. */
  profit: number;
  /** Shows the list in the offer. */
  inOffer: boolean;
}

const objectOf = (v: unknown) => (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
const amount = (v: unknown, most: number): number | null => (typeof v === 'number' && v >= 0 && v <= most ? v : null);

export function partPrices(saved: unknown): PartPrices {
  const kept = objectOf(objectOf(saved).each);
  const each: PartPrices['each'] = {};
  for (const id of PART_IDS) {
    const n = amount(kept[id], 1e9);
    if (n !== null) each[id] = n;
  }
  return { each };
}

export function partExtras(saved: unknown): PartExtras {
  const v = objectOf(saved);
  return { work: amount(v.work, 1e12) ?? 0, profit: amount(v.profit, 500) ?? 0, inOffer: v.inOffer !== false };
}

export interface PartsSum {
  parts: number;
  /** Parts, work and profit together. */
  total: number;
  /** Parts that still have no price. */
  open: number;
}

export function sumOf(list: Part[], { each }: PartPrices, { work, profit }: PartExtras): PartsSum {
  const parts = list.reduce((s, p) => s + p.count * (each[p.id] ?? 0), 0);
  return { parts, total: (parts + work) * (1 + profit / 100), open: list.filter((p) => each[p.id] === undefined).length };
}
