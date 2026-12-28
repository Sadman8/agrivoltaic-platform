import { rectArea } from '../geo/shapes';
import type { CropKind, CropZone, Prices, SiteLayout } from '../types/platform';
import { openSpot, spotOf } from './cropLight';
import {
  bestPlanting,
  concernFor,
  growSeason,
  harvestOf,
  yearlyDay,
  type Concern,
  type Season,
} from './growthModel';
import { ROW_LIMITS } from './panels';
import { yearlyPower } from './solarYield';

/** What a whole field gives in a year: electricity, harvest and money. */

export interface CropResult {
  zone: CropZone;
  /** Square metres of beds. */
  area: number;
  season: Season;
  concern: Concern;
  /** Share of the biggest harvest this crop can give, from 0 to 1. */
  harvest: number;
  /** The same for this ground without any panels, planted on its own best day. */
  openHarvest: number;
}

export interface Results {
  kw: number;
  panels: number;
  /** Kilowatt-hours in a year, and in each month. */
  kwh: number;
  months: number[];
  crops: CropResult[];
  /** Harvest below the panels as a share of the harvest without panels; null if nothing ripens. */
  harvestShare: number | null;
  /** Average light on the crops below the panels while they grow, in mol/m2 a day. */
  light: number;
  /** Crops below the panels that get too little light. */
  dark: number;
}

const YEAR = 2026;
const known = new WeakMap<SiteLayout, Results>();

export function resultsOf(layout: SiteLayout): Results {
  const before = known.get(layout);
  if (before) return before;
  const power = yearlyPower(layout);
  const crops = layout.zones.map((zone): CropResult => {
    const spot = spotOf(layout, zone);
    const season = growSeason(zone.plant, spot, yearlyDay(zone.planted, YEAR));
    const open = openSpot(spot);
    const openDay = zone.plantedAtBest ? bestPlanting(zone.plant, open) : zone.planted;
    return {
      zone,
      area: zone.strips.reduce((sum, s) => sum + rectArea(s), 0),
      season,
      concern: concernFor(zone.plant, season),
      harvest: harvestOf(season),
      openHarvest: harvestOf(growSeason(zone.plant, open, yearlyDay(openDay, YEAR))),
    };
  });
  const under = crops.filter((c) => c.zone.underPanels);
  const sum = (value: (c: CropResult) => number) => under.reduce((s, c) => s + value(c) * c.area, 0);
  const without = sum((c) => c.openHarvest);
  const results: Results = {
    kw: layout.rows.reduce((s, r) => s + r.ratedKw, 0),
    panels: layout.rows.reduce((s, r) => s + r.moduleCount, 0),
    kwh: power.total,
    months: power.months,
    crops,
    harvestShare: without > 0 ? sum((c) => c.harvest) / without : null,
    light: sum((c) => c.season.light) / (sum(() => 1) || 1),
    dark: under.filter((c) => c.concern === 'dark').length,
  };
  known.set(layout, results);
  return results;
}

/** Example numbers to start from. Real prices differ a lot between places and years. */
export const EXAMPLE_PRICES: Prices = {
  currency: '€',
  power: 0.08,
  build: 1100,
  buildHigher: 80,
  care: 18,
  crops: {
    lettuce: { price: 1.1, yield: 3.5, cost: 1.6 },
    strawberry: { price: 2.4, yield: 4, cost: 5.5 },
    broccoli: { price: 1, yield: 1.6, cost: 0.9 },
    potato: { price: 0.3, yield: 4.5, cost: 0.8 },
    spinach: { price: 1.3, yield: 2, cost: 1.2 },
    bean: { price: 1.6, yield: 2.2, cost: 1.9 },
  },
};

export interface CropMoney {
  kind: CropKind;
  name: string;
  kg: number;
  income: number;
  cost: number;
}

export interface Money {
  /** Paid once. */
  build: number;
  powerIncome: number;
  care: number;
  crops: CropMoney[];
  /** Left over in a year, before the cost of building. */
  yearly: number;
  /** The same field with crops only. */
  yearlyWithout: number;
  /** Years until the panels have paid for themselves; null if they never do. */
  years: number | null;
}

export function moneyOf(layout: SiteLayout, prices: Prices): Money {
  const { kw, kwh, crops } = resultsOf(layout);
  const build = layout.rows.reduce(
    (sum, r) => sum + r.ratedKw * (prices.build + (r.height - ROW_LIMITS.height[0]) * prices.buildHigher),
    0,
  );
  const lines = new Map<CropKind, CropMoney>();
  let without = 0;
  for (const { zone, area, harvest, openHarvest } of crops) {
    const { price, yield: most, cost } = prices.crops[zone.plant];
    const line = lines.get(zone.plant) ?? { kind: zone.plant, name: zone.crop, kg: 0, income: 0, cost: 0 };
    const kg = harvest * most * area;
    line.kg += kg;
    line.income += kg * price;
    line.cost += cost * area;
    lines.set(zone.plant, line);
    without += openHarvest * most * area * price - cost * area;
  }
  const list = [...lines.values()];
  const powerIncome = kwh * prices.power;
  const care = kw * prices.care;
  const yearly = powerIncome - care + list.reduce((sum, c) => sum + c.income - c.cost, 0);
  const extra = yearly - without;
  return {
    build,
    powerIncome,
    care,
    crops: list,
    yearly,
    yearlyWithout: without,
    years: build > 0 && extra > 0 ? build / extra : null,
  };
}

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

/** Money rounded to about three figures, so it does not look more exact than it is. */
export function formatMoney(value: number, currency: string): string {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(value) || 1)) - 2);
  const text = whole.format(Math.abs(Math.round(value / step) * step));
  const gap = currency.length > 1 ? ' ' : '';
  return `${value < 0 ? '−' : ''}${currency}${gap}${text}`;
}

export const formatMwh = (kwh: number): string =>
  `${kwh >= 1e5 ? whole.format(kwh / 1000) : (kwh / 1000).toFixed(1)} MWh`;

export const formatShare = (share: number | null): string =>
  share === null ? 'No harvest' : `${Math.round(share * 100)}%`;
