import { areaOf, boundsOf, crossesItself, rectArea, rectCorners, stripWithin } from '../geo/shapes';
import type {
  Climate,
  CropKind,
  CropZone,
  FieldSpec,
  GroundPoint,
  GroundRect,
  SensorNode,
  SiteLayout,
  TrackerSpec,
} from '../types/platform';
import { CROPS } from './crops';
import { withDesign } from './design';
import { LIMITS } from './limits';
import { evenRows, PANEL_WIDTH, toRow, usualHealth } from './panels';
import { hash01 } from './weather';

const ROAD_HALF = 3;
const BLOCK_NEAR = 6;
const BLOCK_FAR = 48;
const OPEN_WIDTH = 32;
/** In a drawn field the beds stay this far from the fence, in metres. */
const FENCE_MARGIN = 3.5;
/** Shorter strips have no room for a row of panels. */
const SHORTEST_STRIP = 12;

/** The part of a crop's facts that a zone carries with it. */
function zoneLooks(kind: CropKind) {
  const { crop, color, baseMoisture, moistureRange, dailyLightRange, ndvi } = CROPS[kind];
  return { crop, color, baseMoisture, moistureRange, dailyLightRange, ndvi, plant: kind };
}

/** Draws up a whole field from the few things a person fills in. */
export function buildField(spec: FieldSpec, climate?: Climate): SiteLayout {
  const base = spec.shape ? drawnField(spec, spec.shape) : tidyField(spec);
  base.rows = evenRows(base, spec.rowSpacing, spec.panelHeight).map((r) =>
    toRow(r, usualHealth(spec.id, r.id)),
  );
  return withDesign(base, spec, climate);
}

/** Why a drawn outline cannot be used, or null when it can. */
export function shapeProblem(shape: GroundPoint[]): string | null {
  if (shape.length < LIMITS.corners[0]) return 'Click at least three corners.';
  if (shape.length > LIMITS.corners[1]) return `Use at most ${LIMITS.corners[1]} corners.`;
  if (crossesItself(shape)) return 'The sides cross each other. Undo the last corner and go around the field in order.';
  const area = areaOf(shape);
  const { minX, maxX, minZ, maxZ } = boundsOf(shape);
  const [least, most] = LIMITS.area;
  if (area < least) return `This is ${Math.round(area).toLocaleString('en')} m². The smallest field is ${least.toLocaleString('en')} m².`;
  if (area > most || maxX - minX > LIMITS.acrossMax || maxZ - minZ > LIMITS.downMax) {
    return `This is ${(area / 10_000).toFixed(1)} hectares. The app can show up to ${most / 10_000} hectares, ${LIMITS.acrossMax} m wide and ${LIMITS.downMax} m from north to south. Draw one part of the field.`;
  }
  return null;
}

/** Why a whole drawn field does not work out, or null when it does. */
export function fieldProblem(spec: FieldSpec): string | null {
  if (!spec.shape) return null;
  const shape = shapeProblem(spec.shape);
  if (shape) return shape;
  const panels = drawnStrips(spec.shape, spec.rowSpacing).panels;
  if (panels.length < spec.crops.length) {
    return panels.length < 2
      ? 'There is no room for panel rows in this shape. Rows run from north to south and need about 12 m.'
      : `There is room for ${panels.length} ${panels.length === 1 ? 'crop' : 'crops'} in this shape. Remove a crop or set the rows closer.`;
  }
  return null;
}

const trackerFor = (spec: FieldSpec): TrackerSpec => ({
  pitch: spec.rowSpacing,
  width: PANEL_WIDTH,
  hubHeight: spec.panelHeight,
  maxTiltDeg: 55,
});

/** The planting day is filled in later, once it is known how much light each crop gets. */
const plantLater = (planting: number) => ({ planted: '', plantedAtBest: true, planting });

function openZone(spec: FieldSpec, id: string, strips: GroundRect[]): CropZone {
  const facts = zoneLooks(spec.crops[0]);
  return {
    ...facts,
    ...plantLater(0),
    id,
    name: `${facts.crop}, open field`,
    bounds: boundsOf(strips.flatMap(rectCorners)),
    strips,
    underPanels: false,
    baseMoisture: facts.baseMoisture - 6,
    ndvi: facts.ndvi - 0.16,
  };
}

function probe(spec: FieldSpec, zone: CropZone, x: number, z: number): SensorNode {
  return {
    id: `soil-${zone.id.toLowerCase()}`,
    name: zone.underPanels ? `${zone.crop} soil probe` : 'Open field soil probe',
    kind: 'soil',
    position: { x, z },
    zoneId: zone.id,
    underPanels: zone.underPanels,
    online: true,
    batteryPct: 65 + Math.round(34 * hash01(`${spec.id}${zone.id}battery`)),
  };
}

const station = (
  id: string,
  name: string,
  kind: SensorNode['kind'],
  x: number,
  z: number,
  zoneId: string | null,
  underPanels: boolean,
): SensorNode => ({
  id, name, kind, position: { x, z }, zoneId, underPanels, online: true, batteryPct: 95,
});

/** A rectangle with a block of rows on each side of the track. */
function tidyField(spec: FieldSpec): SiteLayout {
  const { rowsPerSide, rowSpacing, crops } = spec;
  const covered = rowsPerSide * rowSpacing;
  const total = covered + 9 + OPEN_WIDTH;
  const west = -Math.round(total / 2);
  const openWest = west + covered + 9;
  const boundary: GroundRect = { minX: west - 7, maxX: west + total + 6, minZ: -55, maxZ: 55 };
  const zones: CropZone[] = [];
  const sensors: SensorNode[] = [];

  // The crops share out the panels from north-west to south-east.
  const northCount = Math.ceil(crops.length / 2);
  const sides = [
    { sign: -1, first: 0, crops: crops.slice(0, northCount) },
    {
      sign: 1,
      first: crops.length > 1 ? northCount : 0,
      crops: crops.length > 1 ? crops.slice(northCount) : crops,
    },
  ];
  for (const { sign, first, crops: planted } of sides) {
    planted.forEach((kind, i) => {
      // Crop borders fall half-way between two rows of panels.
      const from = Math.round((i * rowsPerSide) / planted.length);
      const to = Math.round(((i + 1) * rowsPerSide) / planted.length);
      if (to === from) return;
      const facts = zoneLooks(kind);
      const z: [number, number] = sign < 0 ? [-BLOCK_FAR, -BLOCK_NEAR] : [BLOCK_NEAR, BLOCK_FAR];
      const bounds: GroundRect = {
        minX: west + from * rowSpacing + 0.5,
        maxX: west + to * rowSpacing - 0.5,
        minZ: z[0],
        maxZ: z[1],
      };
      const zone: CropZone = {
        ...facts,
        ...plantLater(first + i),
        id: `Z${zones.length + 1}`,
        name: facts.crop,
        bounds,
        strips: [bounds],
        underPanels: true,
      };
      zones.push(zone);
      const gap = Math.max(1, Math.round((to - from) / 2));
      // With a single row there is no gap between rows, so the probe stands beside the row.
      const x = to - from > 1 ? west + (from + gap) * rowSpacing : bounds.minX + 1;
      sensors.push(probe(spec, zone, x, sign * (17 + 18 * hash01(`${spec.id}${zone.id}probe`))));
    });
  }

  // A strip without panels, growing the first crop, to compare with.
  const open = openZone(spec, `Z${zones.length + 1}`, [
    { minX: openWest, maxX: openWest + OPEN_WIDTH, minZ: -BLOCK_FAR, maxZ: -BLOCK_NEAR },
  ]);
  zones.push(open);
  const openMiddle = openWest + OPEN_WIDTH / 2;
  sensors.push(
    probe(spec, open, openMiddle, -18),
    station(
      'light-under', 'Light sensor under panels', 'light',
      west + Math.max(1, Math.floor(rowsPerSide / 2)) * rowSpacing, -11,
      zones.find((z) => z.bounds.maxZ < 0 && z.bounds.maxX > west + Math.floor(rowsPerSide / 2) * rowSpacing)!.id,
      true,
    ),
    station('light-open', 'Light sensor in open field', 'light', openMiddle + 6, -36, open.id, false),
    station('weather', 'Weather station', 'weather', openMiddle, 42, null, false),
  );

  return {
    site: {
      id: spec.id,
      name: spec.name,
      origin: { lat: spec.lat, lng: spec.lng },
      timeZone: spec.timeZone,
      boundary,
      outline: rectCorners(boundary),
      road: { minX: boundary.minX, maxX: boundary.maxX, minZ: -ROAD_HALF, maxZ: ROAD_HALF },
      yard: { minX: openWest - 0.5, maxX: openWest + OPEN_WIDTH + 1.5, minZ: 9, maxZ: 35 },
    },
    tracker: trackerFor(spec),
    rows: [],
    zones,
    sensors,
  };
}

interface Strip {
  column: number;
  rect: GroundRect;
}

/** Cuts a drawn field into north-south strips, each as wide as the space for one row of panels. */
function drawnStrips(shape: GroundPoint[], pitch: number): { panels: Strip[]; open: Strip[] } {
  const b = boundsOf(shape);
  const wide = b.maxX - b.minX - FENCE_MARGIN * 2;
  const count = Math.max(0, Math.floor(wide / pitch));
  const first = (b.minX + b.maxX - count * pitch) / 2;
  const all: Strip[] = [];
  const sides: [number, number][] = [[b.minZ, -BLOCK_NEAR], [BLOCK_NEAR, b.maxZ]];
  for (const side of sides) {
    for (let column = 0; column < count; column++) {
      const x: [number, number] = [first + column * pitch, first + (column + 1) * pitch];
      const span = stripWithin(shape, x, side, FENCE_MARGIN);
      if (!span) continue;
      // The track already has room beside it, so only the fence needs the margin.
      if (span[1] - span[0] < SHORTEST_STRIP) continue;
      all.push({ column, rect: { minX: x[0], maxX: x[1], minZ: span[0], maxZ: span[1] } });
    }
  }
  // The eastern end stays without panels, to compare with.
  const used = [...new Set(all.map((s) => s.column))].sort((p, q) => p - q);
  const from = used[used.length - Math.max(1, Math.round(used.length * 0.16))] ?? 0;
  return { panels: all.filter((s) => s.column < from), open: all.filter((s) => s.column >= from) };
}

/** Leaves half a metre at the sides of a strip where another crop, or nothing, is next to it. */
function trim(group: Strip[]): GroundRect[] {
  const has = (column: number, { rect }: Strip) =>
    group.some((s) => s.column === column && s.rect.maxZ > 0 === rect.maxZ > 0);
  return group.map((s) => ({
    ...s.rect,
    minX: s.rect.minX + (has(s.column - 1, s) ? 0 : 0.5),
    maxX: s.rect.maxX - (has(s.column + 1, s) ? 0 : 0.5),
  }));
}

/** A field in the shape that was drawn on the map. The farmyard stands outside its eastern fence. */
function drawnField(spec: FieldSpec, shape: GroundPoint[]): SiteLayout {
  const { crops } = spec;
  const boundary = boundsOf(shape);
  const { panels, open } = drawnStrips(shape, spec.rowSpacing);
  const zones: CropZone[] = [];
  const sensors: SensorNode[] = [];

  // Each crop gets about the same area, from north-west to south-east.
  const total = panels.reduce((sum, s) => sum + rectArea(s.rect), 0);
  const groups: Strip[][] = crops.map(() => []);
  let before = 0;
  let last = -1;
  panels.forEach((strip, i) => {
    const middle = before + rectArea(strip.rect) / 2;
    before += rectArea(strip.rect);
    const share = Math.min(crops.length - 1, Math.floor((middle / total) * crops.length));
    // With few strips, make sure that every crop still gets one.
    const left = panels.length - i;
    const next = Math.max(share, crops.length - left, 0);
    last = Math.min(next, last + 1);
    groups[last].push(strip);
  });
  groups.forEach((group, i) => {
    if (!group.length) return;
    const facts = zoneLooks(crops[i]);
    const strips = trim(group);
    const zone: CropZone = {
      ...facts,
      ...plantLater(i),
      id: `Z${zones.length + 1}`,
      name: facts.crop,
      bounds: boundsOf(strips.flatMap(rectCorners)),
      strips,
      underPanels: true,
    };
    zones.push(zone);
    const spot = betweenRows(strips);
    sensors.push(probe(spec, zone, spot.x, spot.z));
    if (i === 0) {
      sensors.push(
        station('light-under', 'Light sensor under panels', 'light', spot.x, spot.z + 4, zone.id, true),
      );
    }
  });

  const yard: GroundRect = { minX: boundary.maxX + 7, maxX: boundary.maxX + 41, minZ: 9, maxZ: 35 };
  if (open.length) {
    const zone = openZone(spec, `Z${zones.length + 1}`, trim(open));
    zones.push(zone);
    const spot = betweenRows(zone.strips);
    sensors.push(
      probe(spec, zone, spot.x, spot.z),
      station('light-open', 'Light sensor in open field', 'light', spot.x, spot.z + 4, zone.id, false),
    );
  }
  sensors.push(
    station('weather', 'Weather station', 'weather', yard.maxX - 3, yard.maxZ - 3, null, false),
  );

  return {
    site: {
      id: spec.id,
      name: spec.name,
      origin: { lat: spec.lat, lng: spec.lng },
      timeZone: spec.timeZone,
      boundary,
      outline: shape,
      road: { minX: boundary.minX, maxX: boundary.maxX, minZ: -ROAD_HALF, maxZ: ROAD_HALF },
      yard,
    },
    tracker: trackerFor(spec),
    rows: [],
    zones,
    sensors,
  };
}

/** A place for a sensor between two rows, near the middle of the largest strip. */
function betweenRows(strips: GroundRect[]): GroundPoint {
  const big = strips.reduce((a, b) => (rectArea(b) > rectArea(a) ? b : a));
  const beside = strips.find((s) => s !== big && Math.abs(s.minX - big.maxX) < 0.01 && s.maxZ > 0 === big.maxZ > 0);
  if (!beside) return { x: big.minX + 1, z: (big.minZ + big.maxZ) / 2 };
  const from = Math.max(big.minZ, beside.minZ);
  const to = Math.min(big.maxZ, beside.maxZ);
  return { x: big.maxX, z: (from + to) / 2 };
}
