import type { Prices, SiteLayout } from '../types/platform';
import { formatMoney, formatMwh, formatShare, moneyOf, resultsOf, type Money, type Results } from './results';

/** The numbers that two designs of one field are compared by. */

export interface Side {
  r: Results;
  m: Money;
}
export const sideOf = (layout: SiteLayout, prices: Prices): Side => ({ r: resultsOf(layout), m: moneyOf(layout, prices) });

export interface NumberLine {
  label: string;
  of: (s: Side) => number;
  text: (n: number) => string;
  /** True where a smaller number is the better one. */
  less?: boolean;
}

export const kwText = (n: number): string => `${n >= 100 ? Math.round(n).toLocaleString('en') : n.toFixed(1)} kW`;

export const numberLines = (currency: string): NumberLine[] => [
  { label: 'Most power', of: (s) => s.r.kw, text: kwText },
  { label: 'Power in a year', of: (s) => s.r.kwh, text: formatMwh },
  { label: 'Light on crops, a day', of: (s) => s.r.light, text: (n) => `${n.toFixed(1)} mol/m²` },
  { label: 'Harvest, next to no panels', of: (s) => s.r.harvestShare ?? 0, text: formatShare },
  { label: 'Cost to build', of: (s) => s.m.build, text: (n) => formatMoney(n, currency), less: true },
  { label: 'Left over in a year', of: (s) => s.m.yearly, text: (n) => formatMoney(n, currency) },
];
