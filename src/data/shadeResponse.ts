import type { CropKind } from '../types/platform';

/**
 * What shade does to the harvest of each kind of crop, taken from published field trials.
 *
 * The curves were fitted to the results collected by Jha, Heiser, Kelvey and Huang (Agronomy 2026,
 * 16, 985). Each one is harvest = 1 + b × shade + c × shade², where 1 is the harvest in full sun and
 * shade is the share of light kept away. A trial with many results counts more than one with few,
 * but only by the square root.
 */

export interface ShadeCurve {
  /** For people, for example "Leafy vegetables". */
  name: string;
  b: number;
  c: number;
  /** The most shade that was tried. Beyond it the harvest is taken straight down to nothing. */
  tried: number;
  /** How many results and studies are behind the curve. */
  results: number;
  studies: number;
  note?: string;
}

export const SHADE_CURVES = {
  leafy: { name: 'Leafy vegetables', b: -0.526, c: 0.388, tried: 0.7, results: 44, studies: 6 },
  root: { name: 'Bulbs and root crops', b: -0.08, c: -1.836, tried: 0.64, results: 21, studies: 6 },
  cereal: { name: 'Rice, wheat and barley', b: -0.16, c: -1.448, tried: 0.54, results: 35, studies: 12 },
  legume: { name: 'Beans and other pulses', b: -1.287, c: 0.395, tried: 0.75, results: 77, studies: 18 },
  tomato: {
    name: 'Tomato and eggplant',
    b: -0.54,
    c: 0,
    tried: 0.94,
    results: 8,
    studies: 1,
    note: 'Tomato trials only. Peppers are in the same family but do better in shade.',
  },
  strawberry: {
    name: 'Strawberry',
    b: -0.151,
    c: 0,
    tried: 0.53,
    results: 5,
    studies: 1,
    note: 'Only one shade level was tried.',
  },
  spice: {
    name: 'Ginger and turmeric',
    b: 0.667,
    c: -1.11,
    tried: 0.6,
    results: 4,
    studies: 2,
    note: 'Too few trials to fit, so this curve was drawn by hand through the Tetulia and Florida results.',
  },
} satisfies Record<string, ShadeCurve>;

export type ShadeGroup = keyof typeof SHADE_CURVES;

export const SHADE_GROUP: Record<CropKind, ShadeGroup> = {
  lettuce: 'leafy',
  strawberry: 'strawberry',
  broccoli: 'leafy',
  potato: 'root',
  spinach: 'leafy',
  bean: 'legume',
  rice: 'cereal',
  ginger: 'spice',
  turmeric: 'spice',
  onion: 'root',
  garlic: 'root',
  tomato: 'tomato',
  eggplant: 'tomato',
};

/** Harvest as a share of the harvest in full sun, when this share of the light is kept away. */
export function shadeResponse(group: ShadeGroup, shade: number): number {
  const { b, c, tried } = SHADE_CURVES[group];
  const r = Math.max(0, Math.min(shade, tried));
  const value = 1 + b * r + c * r * r;
  return shade > tried ? (value * Math.max(0, 1 - shade)) / (1 - tried) : value;
}
