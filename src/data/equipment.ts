import { toGround } from '../geo/rowShape';
import { panelOffset } from './panelHealth';
import { middleOf } from '../maps/layerSync';
import type { CropZone, GroundPoint, PanelRow, SiteLayout } from '../types/platform';
import { OWN_SENSORS } from './control';

/**
 * Where the machines, cables and pipes of a field run. A tidy example, worked out from the layout:
 * the real way is up to the electrician and the plumber.
 */

export interface Spot extends GroundPoint {
  y: number;
}

export interface Cable {
  row: string;
  /** From the end of the row to the inverter. */
  points: Spot[];
}

export interface WaterWay {
  zone: string;
  valve: Spot;
  /** From the tank through the pump up to the valve. */
  feed: Spot[];
  /** From the valve along the beds. */
  spread: Spot[][];
}

export interface Equipment {
  cabin: Spot;
  battery: Spot;
  /** The box that switches everything and gets the messages of the sensors. */
  box: Spot;
  transformer: Spot;
  pole: Spot;
  tank: Spot;
  pump: Spot;
  cables: Cable[];
  toBattery: Spot[];
  toPump: Spot[];
  toGrid: Spot[];
  water: WaterWay[];
  /** The sensors that belong to the machines, and which way they look, in degrees. */
  own: Record<string, Spot & { turn: number }>;
}

const ROAD = 3;
/** Cables lie close to the track, the water pipe a little further. */
const CABLES = ROAD + 0.35;
const APART = 0.07;
const PIPE = ROAD + 1.75;
const SUB_PIPE = ROAD + 2.3;
const LOW = 0.09;

const at = (x: number, y: number, z: number): Spot => ({ x, y, z });
export const lengthOf = (points: Spot[]): number =>
  points.reduce((s, p, i) => (i ? s + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y, p.z - points[i - 1].z) : 0), 0);

/** The point this far along a line, in metres. */
export function pointAlong(points: Spot[], metres: number): Spot {
  let left = metres;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const step = lengthOf([a, b]);
    if (left <= step || i === points.length - 1) {
      const t = step ? Math.min(1, left / step) : 0;
      return at(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
    }
    left -= step;
  }
  return points[0];
}

const sideOf = (z: number) => (z < 0 ? -1 : 1);

/** The end of a row that is nearer to the track, and that much further out. */
function nearEnd({ center, turn, length }: PanelRow, aside = 0, out = 0): GroundPoint {
  const [a, b] = [-1, 1].map((s) => toGround(center, turn, aside, s * (length / 2 + out)));
  return Math.abs(a.z) < Math.abs(b.z) ? a : b;
}

function cableOf(row: PanelRow, i: number, cabin: Spot): Cable {
  const { center, height, id } = row;
  const side = sideOf(center.z);
  const { x, z: end } = nearEnd(row, 0.12);
  const trench = side * (CABLES + (i % 14) * APART);
  const into = cabin.x - 1 + (i % 14) * APART * 2 + (side < 0 ? 1.1 : 0);
  return {
    row: id,
    points: [
      at(x, height - 0.2, end), at(x, LOW, end), at(x, LOW, trench), at(into, LOW, trench),
      at(into, LOW, cabin.z - 3.1), at(into, 1.3, cabin.z - 3.1),
    ],
  };
}

function waterOf(zone: CropZone, feedStart: Spot[], pump: Spot): WaterWay {
  const middle = middleOf(zone);
  const main = sideOf(middle.z);
  // The valve sits where the beds of this crop begin, on the side where most of it grows.
  const strips = [...zone.strips].sort((a, b) => Math.abs(a.minX + a.maxX - 2 * middle.x) - Math.abs(b.minX + b.maxX - 2 * middle.x));
  const near = strips.find((s) => sideOf((s.minZ + s.maxZ) / 2) === main) ?? strips[0];
  const vx = (near.minX + near.maxX) / 2;
  const valve = at(vx, 0.35, main * SUB_PIPE);
  const feed = [...feedStart, at(pump.x, LOW, main * PIPE), at(vx, LOW, main * PIPE), at(vx, LOW, main * SUB_PIPE)];
  const spread: Spot[][] = [];
  for (const { minX, maxX, minZ, maxZ } of zone.strips) {
    const side = sideOf((minZ + maxZ) / 2);
    const bedEnd = Math.abs(minZ) < Math.abs(maxZ) ? minZ - 0.12 : maxZ + 0.12;
    const x = (minX + maxX) / 2;
    const start = [at(vx, LOW, main * SUB_PIPE)];
    if (side !== main) start.push(at(vx, LOW, side * SUB_PIPE));
    if (Math.abs(x - vx) > 0.1) start.push(at(x, LOW, side * SUB_PIPE));
    start.push(at(x, LOW, bedEnd));
    spread.push([...start, at(minX + 0.4, LOW, bedEnd)], [at(x, LOW, bedEnd), at(maxX - 0.4, LOW, bedEnd)]);
  }
  return { zone: zone.id, valve, feed, spread };
}

const known = new WeakMap<SiteLayout, Equipment>();

export function equipmentOf(layout: SiteLayout): Equipment {
  const before = known.get(layout);
  if (before) return before;
  const { yard } = layout.site;
  const [cx, cz] = [(yard.minX + yard.maxX) / 2, (yard.minZ + yard.maxZ) / 2];
  const cabin = at(cx - 9, 0, cz - 4.5);
  const battery = at(cx - 1.2, 0, cz - 1.7);
  const box = at(cx - 3.3, 1.5, cz - 1.2);
  const transformer = at(cx - 0.6, 0, cz - 5);
  const pole = at(cx + 13.8, 0, cz - 10);
  const tank = at(cx + 8, 0, cz - 4);
  const pump = at(cx + 5.2, 0.35, cz + 1.4);
  const out = at(cabin.x + 5, LOW, cabin.z + 1.2);
  const toBox = [out, at(box.x, LOW, out.z), at(box.x, LOW, box.z)];
  const start = [at(tank.x - 1.4, 0.5, tank.z + 3.2), at(tank.x - 1.4, 0.35, pump.z), at(pump.x, 0.35, pump.z), at(pump.x, LOW, pump.z - 0.6), at(cx + 2.1, LOW, pump.z - 0.6), at(cx + 2.1, LOW, PIPE + 0.4)];
  const turned = { ...pump, x: cx + 2.1 };
  const beds = layout.zones.map((z) => waterOf(z, start, turned));
  // The lowest place for the flood sensor is beside the first bed, near the track.
  const first = layout.zones[0]?.strips[0];
  const flood = first ? { x: first.maxX + 0.4, z: sideOf((first.minZ + first.maxZ) / 2) * (ROAD + 2.75) } : { x: cx, z: ROAD + 2 };
  const row = layout.rows[layout.rows.length - 1];
  const own: Equipment['own'] = {
    [OWN_SENSORS.level]: { ...at(flood.x, 0.05, flood.z), turn: 0 },
    [OWN_SENSORS.salt]: { ...at(tank.x - 1.4, 0.35, pump.z - 0.95), turn: 90 },
    [OWN_SENSORS.flow]: { ...at(pump.x - 1.45, 0.35, pump.z - 0.6), turn: 0 },
    [OWN_SENSORS.pressure]: { ...at(pump.x - 2.35, 0.35, pump.z - 0.6), turn: 0 },
    [OWN_SENSORS.power]: { ...at(cabin.x + 5.12, 1.55, cabin.z + 0.4), turn: 90 },
  };
  if (row) {
    const end = nearEnd(row, 0, 0.5);
    own[OWN_SENSORS.dust] = { ...at(end.x, row.height, end.z), turn: 0 };
  }
  const equipment: Equipment = {
    cabin, battery, box, transformer, pole, tank, pump,
    cables: layout.rows.map((r, i) => cableOf(r, i, cabin)),
    toBattery: [out, at(battery.x, LOW, out.z), at(battery.x, LOW, battery.z), at(battery.x, 0.8, battery.z)],
    toPump: [...toBox, at(box.x, LOW, pump.z + 0.75), at(pump.x + 0.45, LOW, pump.z + 0.75), at(pump.x + 0.45, 0.4, pump.z + 0.2)],
    toGrid: [
      at(cabin.x + 5, LOW, cabin.z - 1), at(transformer.x, LOW, cabin.z - 1), at(transformer.x, 1.6, transformer.z),
      at(transformer.x, LOW, transformer.z - 1.6), at(pole.x, LOW, transformer.z - 1.6), at(pole.x, LOW, pole.z), at(pole.x, 7.2, pole.z),
    ],
    water: beds,
    own,
  };
  known.set(layout, equipment);
  return equipment;
}

/** Where a panel of a row is, on its glass. */
export function panelSpot(row: PanelRow, share: number, width: number): Spot {
  const n = Math.max(1, Math.min(row.moduleCount, Math.round(share * row.moduleCount)));
  const place = toGround(row.center, row.turn, 0, panelOffset(row, n, width).dz);
  return at(place.x, row.height, place.z);
}
