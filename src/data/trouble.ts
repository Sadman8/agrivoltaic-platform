import { toGround } from '../geo/rowShape';
import { siteClock, sunAt } from '../geo/sunPosition';
import type { SiteLayout } from '../types/platform';
import { camFor, type Cam } from './cameras';
import { OWN_SENSORS, soilsAt, WASH_MINUTES, type Controls } from './control';
import { equipmentOf, lengthOf, panelSpot, pointAlong, type Spot } from './equipment';
import { sensorsOf, valueAt, type FieldSensor } from './sensors';

/**
 * Things that go wrong on the field. A person places them to try what happens; the sensors and the
 * cameras then have to notice them, the way they would have to on real land.
 */

export type TroubleSort = 'sensor' | 'wire' | 'wash' | 'water';
export type TroubleKind =
  | 'battery' | 'loose' | 'dirty' | 'wrong'
  | 'cut' | 'fuse'
  | 'branch' | 'tool' | 'person'
  | 'clog' | 'stuck' | 'leak';

export interface Trouble {
  id: string;
  kind: TroubleKind;
  /** The sensor, the row or the bed. */
  target: string;
  /** How far along the row or the cable, from 0 to 1. */
  spot: number;
  /** When someone placed it. */
  at: string;
  /** When the sensors or a camera noticed it. */
  found: string | null;
  /** Minutes of water that were left when it was stopped. */
  rest?: number;
}

interface KindInfo {
  sort: TroubleSort;
  /** For the list to choose from. */
  label: string;
  /** Steps to repair it. */
  steps: string[];
  fixed: string;
}

export const KINDS: Record<TroubleKind, KindInfo> = {
  battery: { sort: 'sensor', label: 'Empty battery', fixed: 'New battery is in', steps: ['Take a new battery of the same type.', 'Open the lid, change the battery and close the lid tightly.', 'Wait until the lamp is green.'] },
  loose: { sort: 'sensor', label: 'Loose cable', fixed: 'Cable is tight again', steps: ['Look for a cable that hangs loose or has bite marks.', 'Dry the plug and push it in until it clicks.', 'Put the cable in a pipe if animals can reach it.'] },
  dirty: { sort: 'sensor', label: 'Dirty sensor', fixed: 'Sensor is clean', steps: ['Wipe the sensor with a soft wet cloth.', 'Rinse it with clean water, without soap.', 'Compare it with a hand meter.'] },
  wrong: { sort: 'sensor', label: 'Wrong value', fixed: 'Sensor is replaced', steps: ['Turn the sensor off and on again.', 'Compare it with a hand meter.', 'Replace the sensor if the value is still wrong.'] },
  cut: { sort: 'wire', label: 'Cut cable', fixed: 'Cable is repaired', steps: ['Stay away from the ends of the cable: they carry a dangerous voltage in daylight.', 'Turn this row off on the Solar page.', 'Call an electrician. Do not join the cable yourself.'] },
  fuse: { sort: 'wire', label: 'Blown fuse', fixed: 'Fuse is replaced', steps: ['Do not open the fuse box while the sun shines on the panels.', 'Turn this row off on the Solar page.', 'Let an electrician find out why the fuse blew, and replace it.'] },
  branch: { sort: 'wash', label: 'A branch on the panels', fixed: 'Branch is gone', steps: ['Take the branch off from the ground, with a long pole.', 'Look for cracks in the glass.', 'Cut other loose branches near this row.'] },
  tool: { sort: 'wash', label: 'A ladder in the way', fixed: 'Ladder is gone', steps: ['Make sure nobody stands on the ladder.', 'Take the ladder away from the row.', 'Look for scratches on the glass.'] },
  person: { sort: 'wash', label: 'A person in the way', fixed: 'Nobody is there any more', steps: ['Call the person and ask them to step away.', 'Look with the camera: the row must be free.', 'Only then let the washing go on.'] },
  clog: { sort: 'water', label: 'Clogged pipe', fixed: 'Pipe is open again', steps: ['Close the valve of this bed.', 'Clean the filter, and rinse the pipe from its open end.', 'Look if water comes out of all drip holes.'] },
  stuck: { sort: 'water', label: 'Stuck valve', fixed: 'Valve turns again', steps: ['Turn the valve by hand, a little to both sides.', 'Look for sand or a stone in it.', 'Replace its motor if it still does not turn.'] },
  leak: { sort: 'water', label: 'Leaking pipe', fixed: 'Pipe is tight again', steps: ['Look for wet ground near the valve.', 'Dig the pipe free, and cut out the broken piece.', 'Put in a new piece and test it with water.'] },
};
export const kindsOf = (sort: TroubleSort): TroubleKind[] => (Object.keys(KINDS) as TroubleKind[]).filter((k) => KINDS[k].sort === sort);
export const sortOf = (t: Pick<Trouble, 'kind'>): TroubleSort => KINDS[t.kind].sort;
export const MOST_TROUBLES = 12;

/* Where it is */

export function troubleSpot(t: Pick<Trouble, 'kind' | 'target' | 'spot'>, layout: SiteLayout): Spot | null {
  const places = equipmentOf(layout);
  switch (sortOf(t)) {
    case 'sensor': {
      const own = places.own[t.target];
      const node = layout.sensors.find((s) => s.id === t.target);
      return own ?? (node ? { ...node.position, y: 1.5 } : null);
    }
    case 'wire': {
      const cable = places.cables.find((x) => x.row === t.target);
      if (!cable) return null;
      return t.kind === 'fuse' ? { ...cable.points[1], y: 1.4 } : pointAlong(cable.points, cutAt(t.spot, cable.points));
    }
    case 'wash': {
      const row = layout.rows.find((r) => r.id === t.target);
      return row ? panelSpot(row, t.spot, layout.tracker.width) : null;
    }
    case 'water': {
      const way = places.water.find((w) => w.zone === t.target);
      return way ? way.valve : null;
    }
  }
}

/** A cable breaks somewhere below the row or in its trench, never inside the cabin. */
export const cutAt = (spot: number, points: Spot[]): number => {
  const first = lengthOf(points.slice(0, 2));
  return first + (lengthOf(points.slice(0, 4)) - first) * (0.15 + spot * 0.5);
};

export function targetName({ kind, target }: Pick<Trouble, 'kind' | 'target'>, layout: SiteLayout): string {
  const sort = KINDS[kind].sort;
  if (sort === 'sensor') return sensorsOf(layout).find((s) => s.id === target)?.name ?? 'A sensor';
  if (sort === 'water') return layout.zones.find((z) => z.id === target)?.name ?? 'A bed';
  return `Row ${target}`;
}

/** A name in the middle of a sentence: "row N-02", "lettuce, under panels". */
export const inText = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1);

/* What stops working without a sensor */

export function needsSensor({ sort }: Pick<FieldSensor, 'sort'>): string {
  switch (sort) {
    case 'soil': return 'Water by soil leaves this bed out.';
    case 'light': return 'Nothing stops. You only miss its light values.';
    case 'weather': return 'Your own rules about the temperature do not work.';
    case 'level': return 'The flood stop does not work, so the pump no longer starts by itself.';
    case 'salt': return 'The salt stop does not work, so the pump no longer starts by itself.';
    case 'power': return 'A weak row is found later.';
    case 'dust': return 'Washing when dusty does not start.';
    case 'flow': return 'A blocked pipe is found later, or only by a camera.';
    case 'pressure': return 'The app cannot tell a blocked pipe from a leak so well.';
  }
}

/* How the app finds out */

export interface Sign {
  by: string;
  says: string;
  /** Null when this one cannot help now. */
  agrees: boolean | null;
}
export interface Finding {
  title: string;
  /** What it did about it by itself. */
  did: string;
  signs: Sign[];
  sure: 'Almost sure' | 'Probably' | 'Not sure yet';
}

const sureOf = (signs: Sign[]): Finding['sure'] => {
  const n = signs.filter((s) => s.agrees).length;
  return n >= 3 ? 'Almost sure' : n === 2 ? 'Probably' : 'Not sure yet';
};

const SEEN_ON_ROW: Partial<Record<TroubleKind, string>> = {
  branch: 'Sees a branch on the glass',
  tool: 'Sees a ladder against the row',
  person: 'Sees a person beside the row',
};

/** Where a camera has to look to see a trouble, and how many metres around it the picture shows. */
export function sightOf(t: Pick<Trouble, 'kind' | 'target' | 'spot'>, layout: SiteLayout): (Spot & { around: number }) | null {
  const spot = troubleSpot(t, layout);
  if (!spot) return null;
  const half = layout.tracker.width / 2;
  const turn = layout.rows.find((r) => r.id === t.target)?.turn ?? 0;
  const beside = (u: number) => toGround(spot, turn, u, 0);
  switch (t.kind) {
    // A person stands on the east side of the row, a ladder leans on its west side.
    case 'person': return { ...beside(half * 0.92), y: 0.95, around: 2.2 };
    case 'tool': return { ...beside(-half - 0.45), y: 1.3, around: 3.6 };
    case 'branch': return { ...spot, y: spot.y + ON_GLASS, around: 1.9 };
    default: return { ...spot, y: Math.max(0.6, spot.y), around: 1.7 };
  }
}
/** Metres that a branch or the washing machine stands out above the glass. */
export const ON_GLASS = 0.35;

/** The washing machine stops this many metres before something on the row. */
export const STOPS_BEFORE = 1.5;

/** The camera that looks at a trouble, or null when none can. */
export function watcherOf(t: Pick<Trouble, 'kind' | 'target' | 'spot'>, c: Controls, layout: SiteLayout): Cam | null {
  const sight = sightOf(t, layout);
  if (sight && t.kind === 'branch') {
    // Nobody sees the top of the glass from the ground, so the machine has its own camera on a mast.
    const { turn = 0 } = layout.rows.find((r) => r.id === t.target) ?? {};
    return { id: t.target, name: 'Camera on the washing machine', role: 'wash', ...toGround(sight, turn, 0, -STOPS_BEFORE - 0.75), height: sight.y + 1.05, bearing: (180 + turn + 360) % 360 };
  }
  // What is on the glass is hidden as soon as the row turns away, so only a camera that always sees it counts.
  return sight && camFor(sight, c, layout, true);
}

export function findingOf(t: Trouble, c: Controls, layout: SiteLayout, now: string): Finding {
  const place = targetName(t, layout);
  const cam = watcherOf(t, c, layout);
  const works = (id: string) => !c.sensorsOff.includes(id) && !c.troubles.some((x) => x.target === id && x !== t);
  const eye = (says: string | null): Sign =>
    !cam ? { by: 'Cameras', says: 'No camera can see this place', agrees: null }
      : says === null ? { by: cam.name, says: 'Sees nothing special, this is hidden from it', agrees: null }
        : { by: cam.name, says, agrees: true };
  const done = (title: string, did: string, signs: Sign[]): Finding => ({ title, did, signs, sure: sureOf(signs) });

  switch (sortOf(t)) {
    case 'sensor': {
      const sensor = sensorsOf(layout).find((s) => s.id === t.target);
      const said = sensor ? `${valueAt(sensor, now, c, layout).toFixed(sensor.digits)} ${sensor.unit}` : '';
      if (t.kind === 'battery') {
        return done(`Empty battery: ${place}`, 'The app no longer counts on this sensor.', [
          { by: 'Messages', says: 'None since the battery went empty', agrees: true },
          { by: 'Last battery message', says: '2% left', agrees: true },
          eye('Sees that its lamp is dark'),
        ]);
      }
      if (t.kind === 'loose') {
        return done(`Loose cable: ${place}`, 'The app no longer counts on this sensor.', [
          { by: 'Messages', says: 'They stopped from one moment to the next', agrees: true },
          { by: 'Last battery message', says: 'The battery was fine', agrees: true },
          eye(null),
        ]);
      }
      if (t.kind === 'dirty') {
        return done(`Dirty sensor: ${place}`, 'The app still uses it, but its value is too low.', [
          { by: 'Value', says: `Says ${said}, about 30% less than it should`, agrees: true },
          { by: 'Change', says: 'The value sank slowly, not in one jump', agrees: true },
          eye(null),
        ]);
      }
      return done(`Wrong value: ${place}`, 'The app no longer counts on this sensor.', [
        { by: 'Value', says: `Says ${said}. That cannot be true`, agrees: true },
        { by: 'Change', says: 'The value jumped within seconds', agrees: true },
        eye(null),
      ]);
    }
    case 'wire': {
      const { date, minutes } = siteClock(now, layout.site.timeZone);
      const day = sunAt(now, layout.site.origin).direction.y > 0.05 && !!date && minutes >= 0;
      const meter = c.solarOff || c.still || c.rowsOff.includes(t.target)
        ? { by: 'Power meter', says: 'This row is turned off, so it cannot tell', agrees: null }
        : !works(OWN_SENSORS.power) ? { by: 'Power meter', says: 'It is off', agrees: null }
          : day ? { by: 'Power meter', says: 'This row makes nothing while others work', agrees: true }
            : { by: 'Power meter', says: 'Too dark to tell', agrees: null };
      const cut = t.kind === 'cut';
      return done(`${KINDS[t.kind].label}: ${inText(place)}`, 'This row makes no power. The other rows go on.', [
        { by: 'Cable test of the inverter', says: cut ? 'No answer from the row' : 'The cable is whole, but no current comes', agrees: true },
        meter,
        eye(cut ? 'Sees a cable with open ends' : null),
      ]);
    }
    case 'wash': {
      const seen = SEEN_ON_ROW[t.kind]!;
      return done(cam ? `${KINDS[t.kind].label}: ${inText(place)}` : `Something blocks the washing: ${inText(place)}`, 'The washing machine stopped before it. The water is off.', [
        { by: 'Bumper of the machine', says: 'Something is in the way', agrees: true },
        { by: 'Motor of the machine', says: 'Stopped, and does not start again', agrees: true },
        eye(seen),
      ]);
    }
    case 'water': {
      const leak = t.kind === 'leak';
      const flow: Sign = works(OWN_SENSORS.flow)
        ? { by: 'Flow meter', says: leak ? 'More water than usual goes out' : 'No water goes to this bed', agrees: true }
        : { by: 'Flow meter', says: 'It is off', agrees: null };
      const pressure: Sign = works(OWN_SENSORS.pressure)
        ? { by: 'Pressure gauge', says: leak ? 'Lower than usual' : 'Higher than usual', agrees: true }
        : { by: 'Pressure gauge', says: 'It is off', agrees: null };
      const valve: Sign = t.kind === 'stuck'
        ? { by: 'Valve', says: 'Did not report that it opened', agrees: true }
        : { by: 'Valve', says: 'Reports that it is open', agrees: true };
      const probe = layout.sensors.find((s) => s.kind === 'soil' && s.zoneId === t.target && s.online);
      const soil: Sign = probe && works(probe.id)
        ? { by: 'Soil sensor', says: `Does not get wetter: ${soilsAt(c, layout, now)[t.target]?.toFixed(0)}%`, agrees: true }
        : { by: 'Soil sensor', says: 'There is no reading from this bed', agrees: null };
      return done(`${KINDS[t.kind].label}: ${inText(place)}`, 'The app stopped the water to this bed.', [flow, pressure, valve, soil, eye(leak ? 'Sees wet ground beside the valve' : null)]);
    }
  }
}

/* When it is noticed */

/** Seconds until something is noticed in this test. On real land it can take some minutes. */
const NOTICED_AFTER = { sensor: 5, wire: 5, water: 12, slow: 600 };

/** The moment a trouble is noticed, or null when nothing can notice it as things are now. */
export function noticedAt(t: Trouble, c: Controls, layout: SiteLayout): string | null {
  const after = (from: string, seconds: number) => new Date(Date.parse(from) + seconds * 1000).toISOString();
  const works = (id: string) => !c.sensorsOff.includes(id) && !c.troubles.some((x) => x.target === id);
  switch (sortOf(t)) {
    case 'sensor': return c.sensorsOff.includes(t.target) ? null : after(t.at, NOTICED_AFTER.sensor);
    case 'wire': return after(t.at, NOTICED_AFTER.wire);
    case 'wash': return null;
    case 'water': {
      if (!c.pump?.zones[t.target]) return null;
      const from = c.pump.from > t.at ? c.pump.from : t.at;
      if (works(OWN_SENSORS.flow) || works(OWN_SENSORS.pressure) || t.kind === 'stuck') return after(from, NOTICED_AFTER.water);
      if (t.kind === 'leak' && watcherOf(t, c, layout)) return after(from, NOTICED_AFTER.water);
      const probe = layout.sensors.find((s) => s.kind === 'soil' && s.zoneId === t.target && s.online);
      return probe && works(probe.id) ? after(from, NOTICED_AFTER.slow) : null;
    }
  }
}

/** Why nobody has noticed a trouble yet. */
export function waitingFor(t: Trouble, c: Controls, layout: SiteLayout): string {
  switch (sortOf(t)) {
    case 'sensor': return c.sensorsOff.includes(t.target) ? 'The sensor is turned off, so nobody notices it.' : 'The app notices it in a few seconds.';
    case 'wire': return 'The app notices it in a few seconds.';
    case 'wash': return c.wash?.rows.includes(t.target) ? 'The washing machine is on its way to it.' : 'It shows when this row is washed.';
    case 'water':
      if (!c.pump?.zones[t.target]) return 'It shows when this bed gets water.';
      return noticedAt(t, c, layout) ? 'The app looks at the water now.' : 'Nobody notices it: the flow meter, the pressure gauge and the soil sensor are off.';
  }
}

/** When the washing machine reaches something in its way, and what it is. */
export function washHit(c: Pick<Controls, 'wash' | 'troubles'>): { at: string; trouble: Trouble } | null {
  const { wash } = c;
  if (!wash || wash.held) return null;
  const hits = c.troubles.flatMap((t) => {
    const n = sortOf(t) === 'wash' ? wash.rows.indexOf(t.target) : -1;
    if (n < 0) return [];
    const at = new Date(Date.parse(wash.from) + (n + t.spot) * WASH_MINUTES * 60_000).toISOString();
    // What was put there after the machine had passed is not in its way.
    return at >= t.at ? [{ at, trouble: t }] : [];
  });
  return hits.sort((a, b) => a.at.localeCompare(b.at))[0] ?? null;
}

/** Where the washing machine is: the row, and how far along it. */
export function washerAt(c: Pick<Controls, 'wash'>, now: number): { row: string; share: number } | null {
  const { wash } = c;
  if (!wash) return null;
  const time = wash.held ? Date.parse(wash.held.at) : now;
  const done = Math.max(0, (time - Date.parse(wash.from)) / 60_000 / WASH_MINUTES);
  const n = Math.min(wash.rows.length - 1, Math.floor(done));
  return { row: wash.rows[n], share: Math.min(1, done - n) };
}
