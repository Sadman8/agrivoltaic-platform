import type { SiteLayout } from '../types/platform';
import { bearingTo, bestViews, camOn, camsOf, mainGate, type Cam } from './cameras';
import type { Controls, Visit } from './control';
import { equipmentOf, lengthOf, panelSpot, pointAlong, type Spot } from './equipment';
import { ON_GLASS, sightOf, targetName, washerAt } from './trouble';
import { hash01 } from './weather';

/** What happens on the field at one moment, and which camera turns to it. */

export type Walks = 'person' | 'cow' | 'dog';
export const walksAs = (v: Visit): Walks => (v.kind === 'person' ? 'person' : (v.animal ?? 'cow'));
export const WALK_NAMES: Record<Walks, string> = { person: 'Person', cow: 'Cow', dog: 'Dog' };
/** Metres a second. */
const PACE: Record<Walks, number> = { person: 1.4, cow: 1, dog: 2.6 };
/** Middle of the body above the ground, in metres. */
export const TALL: Record<Walks, number> = { person: 0.95, cow: 0.85, dog: 0.4 };
/** Someone who came in is shown for this long at most, in ms. */
const STAYS = 5 * 60_000;

/** In through the gate, along the track, and into one of the beds. */
function wayOf(v: Visit, layout: SiteLayout): Spot[] {
  const { yard, boundary } = layout.site;
  const gate = mainGate(layout);
  const inward = gate > (boundary.minX + boundary.maxX) / 2 ? -1 : 1;
  const side = hash01(`${v.id}side`) < 0.5 ? -1 : 1;
  // Past the yard, so that it is seen from more than one camera.
  const deep = Math.max(24, Math.min(58, (yard.maxX - yard.minX) * 0.7 + hash01(v.id) * 26));
  const x = gate + inward * deep;
  const lane = (hash01(`${v.id}lane`) - 0.5) * 2.4;
  const p = (px: number, z: number): Spot => ({ x: px, y: 0, z });
  return [p(gate - inward * 7, lane), p(gate, lane * 0.6), p(x - inward * 6, lane), p(x, side * 5), p(x + inward * 1.5, side * 13)];
}

export interface Walker extends Spot {
  visit: Visit;
  as: Walks;
  bearing: number;
  moving: boolean;
}

/** Everyone who came in and is still there. */
export function walkersAt(c: Pick<Controls, 'visits'>, layout: SiteLayout, now: number): Walker[] {
  return c.visits.flatMap((visit) => {
    const since = now - Date.parse(visit.at);
    if (visit.seen || since < 0 || since > STAYS) return [];
    const as = walksAs(visit);
    const way = wayOf(visit, layout);
    const [gone, all] = [(since / 1000) * PACE[as], lengthOf(way)];
    const here = pointAlong(way, Math.min(gone, all));
    const ahead = pointAlong(way, Math.min(gone + 0.3, all));
    const moving = gone < all;
    return [{ ...here, visit, as, moving, bearing: bearingTo(moving ? here : way[way.length - 2], moving ? ahead : way[way.length - 1]) }];
  });
}

export interface Happening {
  id: string;
  spot: Spot;
  text: string;
}

/** What is worth looking at, the most important first. */
export function happenings(c: Controls, layout: SiteLayout, now: number): Happening[] {
  const list: Happening[] = walkersAt(c, layout, now).map((w) => ({
    id: w.visit.id, spot: { x: w.x, y: TALL[w.as], z: w.z }, text: `${WALK_NAMES[w.as]} on the field`,
  }));
  for (const t of c.troubles) {
    const spot = t.found && sightOf(t, layout);
    if (spot) list.push({ id: t.id, spot, text: `Problem at ${targetName(t, layout).replace(/^Row/, 'row')}` });
  }
  const machine = washerAt(c, now);
  const row = machine && layout.rows.find((r) => r.id === machine.row);
  if (row && !c.wash?.held) {
    const spot = panelSpot(row, machine.share, layout.tracker.width);
    list.push({ id: 'wash', spot: { ...spot, y: spot.y + ON_GLASS }, text: `Washing row ${row.id}` });
  }
  const iso = new Date(now).toISOString();
  for (const { zone, valve } of equipmentOf(layout).water) {
    if ((c.pump?.zones[zone] ?? '') > iso) list.push({ id: `water ${zone}`, spot: { ...valve, y: 0.6 }, text: `Watering ${layout.zones.find((z) => z.id === zone)!.name.toLowerCase()}` });
  }
  return list;
}

export interface Aim {
  bearing: number;
  /** Degrees below the horizon. */
  down: number;
  /** What it follows; null while it looks where it was put. */
  on: Happening | null;
}

const DEG = Math.PI / 180;
const downTo = (cam: Cam, to: Spot) => Math.atan2(cam.height - to.y, Math.max(1, Math.hypot(to.x - cam.x, to.z - cam.z))) / DEG;

/** Where every camera looks. The one that sees something best turns to it; the others stay. */
export function aimsAt(c: Controls, layout: SiteLayout, now: number): Record<string, Aim> {
  const cams = camsOf(c, layout);
  const aims: Record<string, Aim> = {};
  for (const cam of cams) aims[cam.id] = { bearing: cam.bearing, down: Math.atan2(cam.height - 0.6, 20) / DEG, on: null };
  if (!c.follow) return aims;
  for (const it of happenings(c, layout, now)) {
    const [best] = bestViews(cams.filter((cam) => camOn(c, cam) && !aims[cam.id].on), it.spot, layout);
    if (best) aims[best.id] = { bearing: bearingTo(best, it.spot), down: downTo(best, it.spot), on: it };
  }
  return aims;
}
