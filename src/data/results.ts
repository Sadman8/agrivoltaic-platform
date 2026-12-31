import { bedArea } from './freeAreas';
import type { CropKind, CropZone, Prices, SiteLayout } from '../types/platform';
import { openSpot, spotOf } from './cropLight';
import {
  concernFor,
  growSeason,
  harvestOf,
  planCrops,
  yearlyDay,
  type Concern,
  type Season,
} from './growthModel';
import { closestRows, evenRows, ROW_LIMITS, toRow, usualHealth } from './panels';
import { yearlyPower } from './solarYield';
import { turnsOf } from './turns';

/** What a whole field gives in a year: electricity, harvest and money. */

export interface CropResult {
  /** Names this line: the beds and the turn of the crop in them. */
  id: string;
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
  land: LandScore;
}

/**
 * Whether the land does more with both on it than with one. Known as the land equivalent ratio: at
 * 1.4, one hectare here gives as much as 1.4 hectares split between a farm and a solar park.
 */
export interface LandScore {
  /** Harvest as a share of the same land with crops only. */
  crops: number;
  /** Power as a share of the same land with as many panels as it can hold. */
  power: number;
  total: number;
}

/** Rows this close together, in metres, are the closest the app tries: a field for power only. */
export const closestTried = (layout: SiteLayout): number => Math.ceil(closestRows(layout.tracker) * 2 - 0.01) / 2;

const solarOnly = new Map<string, number>();

/** Yearly power of the same land when it is filled with panels and nothing has to grow there. */
function mostPower(layout: SiteLayout): number {
  const { origin, climate, around, outline } = layout.site;
  const beds = layout.zones.filter((z) => z.underPanels).map((z) => z.strips);
  const key = JSON.stringify([origin, climate?.key, around?.key, outline, beds, layout.tracker.panel]);
  let kwh = solarOnly.get(key);
  if (kwh === undefined) {
    const rows = evenRows({ ...layout, site: { ...layout.site, free: undefined } }, closestTried(layout), ROW_LIMITS.height[0]).map((r) =>
      toRow(r, usualHealth(layout.site.id, r.id), layout.tracker),
    );
    kwh = yearlyPower({ ...layout, rows }).total;
    if (solarOnly.size > 20) solarOnly.clear();
    solarOnly.set(key, kwh);
  }
  return kwh;
}

const YEAR = 2026;
const known = new WeakMap<SiteLayout, Results>();

export function resultsOf(layout: SiteLayout): Results {
  const before = known.get(layout);
  if (before) return before;
  const power = yearlyPower(layout);
  const crops = layout.zones.flatMap((beds): CropResult[] => {
    const spot = spotOf(layout, beds);
    const open = openSpot(spot);
    const turns = turnsOf(beds);
    const area = bedArea(beds, layout.site);
    // Without panels the same crops get the days that suit them there.
    const { days } = planCrops(turns.map((t) => t.plant), open, beds.plantedAtBest ? undefined : beds.planted);
    return turns.map((zone, i) => {
      const season = growSeason(zone.plant, spot, yearlyDay(zone.planted, YEAR));
      return {
        id: `${zone.id}-${i}`,
        zone,
        area,
        season,
        concern: concernFor(zone.plant, season),
        harvest: harvestOf(season),
        openHarvest: harvestOf(growSeason(zone.plant, open, yearlyDay(days[i] ?? zone.planted, YEAR))),
      };
    });
  });
  const under = crops.filter((c) => c.zone.underPanels);
  const sum = (value: (c: CropResult) => number) => under.reduce((s, c) => s + value(c) * c.area, 0);
  const without = sum((c) => c.openHarvest);
  const harvestShare = without > 0 ? sum((c) => c.harvest) / without : null;
  const most = mostPower(layout);
  const cropPart = harvestShare ?? 0;
  const powerPart = most > 0 ? power.total / most : 0;
  const results: Results = {
    kw: layout.rows.reduce((s, r) => s + r.ratedKw, 0),
    panels: layout.rows.reduce((s, r) => s + r.moduleCount, 0),
    kwh: power.total,
    months: power.months,
    crops,
    harvestShare,
    light: sum((c) => c.season.light) / (sum(() => 1) || 1),
    dark: under.filter((c) => c.concern === 'dark').length,
    land: { crops: cropPart, power: powerPart, total: cropPart + powerPart },
  };
  known.set(layout, results);
  return results;
}

/**
 * Example numbers to start from, in Bangladeshi taka. The power price follows the 2026 contracts
 * for large solar plants there. Potatoes and strawberries follow published figures, rice the
 * government's buying price for paddy in 2026, ginger the Tetulia study, and the yields and costs of
 * onions, tomatoes and eggplant local farm studies. The rest are rough guesses. Real prices differ a
 * lot between places and years.
 */
export const EXAMPLE_PRICES: Prices = {
  currency: 'BDT',
  power: 9.12,
  build: 155_000,
  buildHigher: 11_000,
  care: 2500,
  crops: {
    lettuce: { price: 80, yield: 2, cost: 40 },
    strawberry: { price: 280, yield: 0.9, cost: 73 },
    broccoli: { price: 40, yield: 1.6, cost: 25 },
    potato: { price: 16, yield: 3, cost: 45 },
    spinach: { price: 25, yield: 1.5, cost: 15 },
    bean: { price: 50, yield: 1.5, cost: 30 },
    rice: { price: 36, yield: 0.6, cost: 16 },
    tomato: { price: 20, yield: 4.2, cost: 35 },
    eggplant: { price: 30, yield: 4, cost: 35 },
    onion: { price: 50, yield: 1.6, cost: 38 },
    garlic: { price: 100, yield: 0.8, cost: 35 },
    ginger: { price: 120, yield: 1.3, cost: 60 },
    turmeric: { price: 40, yield: 2, cost: 35 },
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
/** Taka are counted in lakh and crore: 1,00,000 and 1,00,00,000. */
const lakh = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const TAKA = /^(bdt|tk\.?|taka|৳)$/i;
export const isTaka = (currency: string): boolean => TAKA.test(currency.trim());

/** Money rounded to about three figures, so it does not look more exact than it is. */
export function formatMoney(value: number, currency: string): string {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(value) || 1)) - 2);
  const text = (isTaka(currency) ? lakh : whole).format(Math.abs(Math.round(value / step) * step));
  const gap = currency.length > 1 ? ' ' : '';
  return `${value < 0 ? '−' : ''}${currency}${gap}${text}`;
}

export const formatMwh = (kwh: number): string =>
  `${kwh >= 1e5 ? whole.format(kwh / 1000) : (kwh / 1000).toFixed(1)} MWh`;

/** A land score with two decimals. */
export const formatLand = ({ total }: LandScore): string => total.toFixed(2);

export const landMeaning = ({ total }: LandScore): string =>
  total >= 1.005
    ? `One hectare here gives as much as ${total.toFixed(2)} hectares split between a farm and a solar park.`
    : 'This land would give more with only crops or only panels on it.';

export const formatShare = (share: number | null): string =>
  share === null ? 'No harvest' : `${Math.round(share * 100)}%`;
