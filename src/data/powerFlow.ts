import { siteClock, sunAt } from '../geo/sunPosition';
import type { SiteLayout } from '../types/platform';
import { DAY, dustOf, HOUR, rowOff, runningOf, type Controls } from './control';
import { BATTERY_MAY, COMES_BACK, needByHour, type PowerUse } from './ownPower';
import { rowYields, turnedTo } from './solarYield';
import type { PumpSetup } from './water';
import { airTemperature, irradianceAt } from './weather';

/** Where the solar power goes at one moment. All in kW; `battery` is below zero while it gives. */
export interface Flow {
  made: number;
  need: number;
  toFarm: number;
  battery: number;
  toGrid: number;
  fromGrid: number;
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
  const { perKw } = rowYields(
    sun,
    irradianceAt(date, minutes, sun, site.climate),
    airTemperature(date, minutes, site.origin.lat, site.climate),
    turnedTo(layout, runningOf(c, layout, iso)),
  );
  return layout.rows.reduce((s, r, i) => s + (rowOff(c, r.id) ? 0 : r.ratedKw * perKw[i] * r.health * (1 - dustOf(c, r.id, iso) / 100)), 0);
}

/** Room in the battery that may be used, in kWh. */
export const roomOf = ({ use }: PowerSetup): number => use.battery * BATTERY_MAY;

function flow(made: number, need: number, kept: number, room: number, c: Pick<Controls, 'first' | 'reserve'>, hours: number): Flow {
  const space = Math.max(0, room - kept) / COMES_BACK / hours;
  // The farm may only take what is above the part that stays for the night.
  const spare = Math.max(0, kept - (room * c.reserve) / 100) / hours;
  const toFarm = c.first === 'farm' ? Math.min(made, need) : 0;
  const intoFirst = c.first === 'battery' ? Math.min(made, space) : 0;
  let left = made - toFarm - intoFirst;
  const farmNext = c.first === 'battery' ? Math.min(left, need) : 0;
  left -= farmNext;
  const intoNext = c.first === 'farm' ? Math.min(left, space) : 0;
  left -= intoNext;
  const short = need - toFarm - farmNext;
  const out = c.first === 'sell' || intoFirst + intoNext > 0 ? 0 : Math.min(short, spare);
  return { made, need, toFarm: toFarm + farmNext, battery: intoFirst + intoNext - out, toGrid: left, fromGrid: short - out };
}

const needAt = (iso: string, layout: SiteLayout, setup: PowerSetup): number => {
  const { date, minutes } = siteClock(iso, layout.site.timeZone);
  return needByHour(layout, setup.use, setup.pump, Number(date.slice(5, 7)) - 1)[Math.floor(minutes / 60) % 24];
};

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
    const { battery } = flow(madeAt(iso, c, layout), needAt(iso, layout, setup), kept, room, c, hours);
    kept = Math.max(0, Math.min(room, kept + (battery > 0 ? battery * COMES_BACK : battery) * hours));
    t += span;
  }
  return kept;
}

export function flowAt(now: string, c: Controls, layout: SiteLayout, setup: PowerSetup, kept: number): Flow {
  return flow(madeAt(now, c, layout), needAt(now, layout, setup), kept, roomOf(setup), c, 0.25);
}
