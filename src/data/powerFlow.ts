import { siteClock, sunAt } from '../geo/sunPosition';
import type { SiteLayout } from '../types/platform';
import { DAY, HOUR, runningOf, waterNow, type Controls } from './control';
import { BATTERY_MAY, BATTERY_PACE, COMES_BACK, farmByHour, type PowerUse } from './ownPower';
import { gainOf } from './panelHealth';
import { rowYields, turnedTo } from './solarYield';
import { PUMP_GIVES, type PumpSetup } from './water';
import { airTemperature, irradianceAt } from './weather';

/** Where the solar power goes at one moment. All in kW; `battery` is below zero while it gives. */
export interface Flow {
  made: number;
  /** What the farm and the pump would like to have, and what they get from anywhere. */
  need: number;
  farmNeed: number;
  farm: number;
  pump: number;
  battery: number;
  toGrid: number;
  fromGrid: number;
  /** Solar power that nobody can take. */
  lost: number;
  /** What the farm and the pump have to do without. */
  missing: number;
}

export interface PowerSetup {
  use: PowerUse;
  pump: PumpSetup;
}

const STEP = HOUR / 2;

/** Solar power of the whole field with its rows as the control panel has them. */
export function madeAt(iso: string, c: Controls, layout: SiteLayout): number {
  const { site } = layout;
  const sun = sunAt(iso, site.origin);
  if (sun.direction.y <= 0.01) return 0;
  const { date, minutes } = siteClock(iso, site.timeZone);
  const running = runningOf(c, layout, iso);
  const { perKw } = rowYields(
    sun,
    irradianceAt(date, minutes, sun, site.climate),
    airTemperature(date, minutes, site.origin.lat, site.climate),
    turnedTo(layout, running),
  );
  return layout.rows.reduce((s, r, i) => s + r.ratedKw * perKw[i] * r.health * gainOf(site.id, r, running), 0);
}

/** Room in the battery that may be used, in kWh. */
export const roomOf = ({ use }: PowerSetup): number => use.battery * BATTERY_MAY;

type Switches = Pick<Controls, 'order' | 'reserve' | 'farmOff' | 'gridOff' | 'batteryOff'>;

/** Power the pump needs for this much water, in kW. */
export const pumpKw = (litres: number, lift: number): number => ((litres / 60) * lift * 9.81) / 1000 / PUMP_GIVES;

function flow(made: number, needs: { farm: number; pump: number }, kept: number, room: number, c: Switches, hours: number): Flow {
  const { order, gridOff } = c;
  const want = { farm: c.farmOff ? 0 : needs.farm, pump: needs.pump };
  const got = { farm: 0, pump: 0 };
  const pace = (room / BATTERY_MAY) * BATTERY_PACE;
  let [left, into, toGrid] = [made, 0, 0];
  for (const goal of order) {
    if (goal === 'grid') {
      if (gridOff) continue;
      toGrid = left;
      left = 0;
    } else if (goal === 'battery') {
      into = c.batteryOff ? 0 : Math.min(left, Math.max(0, room - kept) / COMES_BACK / hours, pace);
      left -= into;
    } else {
      got[goal] = Math.min(left, want[goal]);
      left -= got[goal];
    }
  }
  const short = want.farm + want.pump - got.farm - got.pump;
  // A battery that comes after the grid only helps when the grid is gone.
  const waits = c.batteryOff || (!gridOff && order.indexOf('battery') > order.indexOf('grid'));
  // The farm may only take what is above the part that stays for when the grid fails.
  const spare = waits ? 0 : Math.max(0, kept - (gridOff ? 0 : (room * c.reserve) / 100)) / hours;
  const out = into > 0 ? 0 : Math.min(short, spare, pace);
  const fromGrid = gridOff ? 0 : short - out;
  let more = out + fromGrid;
  for (const goal of order) {
    if (goal === 'grid' || goal === 'battery') continue;
    const add = Math.min(more, want[goal] - got[goal]);
    got[goal] += add;
    more -= add;
  }
  const need = want.farm + want.pump;
  return { made, need, farmNeed: want.farm, ...got, battery: into - out, toGrid, fromGrid, lost: left, missing: Math.max(0, need - got.farm - got.pump) };
}

/** The farm takes what a usual day needs at this hour; the pump counts while it runs. */
const needAt = (iso: string, c: Controls, layout: SiteLayout, setup: PowerSetup): { farm: number; pump: number } => ({
  farm: farmByHour(setup.use)[Math.floor(siteClock(iso, layout.site.timeZone).minutes / 60) % 24],
  pump: c.pump ? pumpKw(waterNow(c, layout, iso).flow, setup.pump.lift) : 0,
});

/** Power in the battery now. It starts half full, and is worked out in steps of half an hour. */
export function chargeAt(now: string, c: Controls, layout: SiteLayout, setup: PowerSetup): number {
  const room = roomOf(setup);
  if (!room) return 0;
  let kept = Math.min(room, c.charge?.kwh ?? room / 2);
  const end = Date.parse(now);
  for (let t = Math.max(Date.parse(c.charge?.at ?? now), end - 7 * DAY); t < end; ) {
    const span = Math.min(STEP, end - t);
    const iso = new Date(t).toISOString();
    const hours = span / HOUR;
    const { battery } = flow(madeAt(iso, c, layout), needAt(iso, c, layout, setup), kept, room, c, hours);
    kept = Math.max(0, Math.min(room, kept + (battery > 0 ? battery * COMES_BACK : battery) * hours));
    t += span;
  }
  return kept;
}

export interface ChargeStep {
  /** Hours after midnight. */
  hour: number;
  kept: number;
  made: number;
  battery: number;
}

/** How the battery fills and empties on one day, when the day before was the same. */
export function chargeDay(iso: string, c: Controls, layout: SiteLayout, setup: PowerSetup): ChargeStep[] {
  const room = roomOf(setup);
  const start = Date.parse(iso) - siteClock(iso, layout.site.timeZone).minutes * 60_000;
  const hours = STEP / HOUR;
  const steps = Array.from({ length: 48 }, (_, i) => {
    const at = new Date(start + (i + 0.5) * STEP).toISOString();
    return { hour: i * hours, made: madeAt(at, c, layout), needs: needAt(at, c, layout, setup) };
  });
  let kept = (room * c.reserve) / 100;
  let day: ChargeStep[] = [];
  for (let round = 0; round < 3; round++) {
    day = steps.map(({ hour, made, needs }) => {
      const { battery } = flow(made, needs, kept, room, c, hours);
      const step = { hour, kept, made, battery };
      kept = Math.max(0, Math.min(room, kept + (battery > 0 ? battery * COMES_BACK : battery) * hours));
      return step;
    });
  }
  return [...day, { ...day[0], hour: 24, kept }];
}

export function flowAt(now: string, c: Controls, layout: SiteLayout, setup: PowerSetup, kept: number): Flow {
  return flow(madeAt(now, c, layout), needAt(now, c, layout, setup), kept, roomOf(setup), c, 0.25);
}
