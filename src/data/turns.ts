import type { CropKind, CropZone } from '../types/platform';
import { CROPS } from './crops';

/** The crops that take turns in the same beds in one year. */

/** Crops after the first one that a bed can have in a year. */
export const MOST_LATER = 2;

/** The part of a crop's facts that a zone carries with it. */
export function zoneLooks(kind: CropKind) {
  const { crop, color, baseMoisture, moistureRange, dailyLightRange, ndvi } = CROPS[kind];
  return { crop, color, baseMoisture, moistureRange, dailyLightRange, ndvi, plant: kind };
}

/** Beds without panels dry out faster, and plants there look a little less green. */
export function openLooks(kind: CropKind) {
  const looks = zoneLooks(kind);
  return {
    ...looks,
    name: `${looks.crop}, open field`,
    baseMoisture: looks.baseMoisture - 6,
    ndvi: looks.ndvi - 0.16,
  };
}

const known = new WeakMap<CropZone, CropZone[]>();

/** One zone for each crop of the year, in the order they are planted. Mostly that is just one. */
export function turnsOf(zone: CropZone): CropZone[] {
  if (!zone.later?.length || zone.turn !== undefined) return [zone];
  let list = known.get(zone);
  if (!list) {
    list = [
      { ...zone, turn: 0 },
      ...zone.later.map(({ plant, planted }, i): CropZone => ({
        ...zone,
        ...(zone.underPanels ? { ...zoneLooks(plant), name: CROPS[plant].crop } : openLooks(plant)),
        planted,
        turn: i + 1,
      })),
    ];
    known.set(zone, list);
  }
  return list;
}

/** Every crop that grows in a field in a year, zone by zone. */
export const allTurns = (zones: CropZone[]): CropZone[] => zones.flatMap(turnsOf);
