import type { CropKind, CropZone } from '../types/platform';

type CropLooks = Pick<
  CropZone,
  'crop' | 'color' | 'baseMoisture' | 'moistureRange' | 'dailyLightRange' | 'ndvi'
>;

/** How a crop grows. Temperatures are daily averages in °C. */
interface CropGrowth {
  /** Days from planting to the first harvest when it is warm and bright enough. */
  daysToHarvest: number;
  /** How long the ripe crop is picked before the beds are cleared. */
  pickDays: number;
  /** It stops growing below the first temperature and grows at full speed from the second. */
  warmth: [stops: number, full: number];
  /** It loses harvest above the first temperature, and most of it at the second. */
  heat: [starts: number, worst: number];
  /** Nights colder than this damage it. */
  coldestNight: number;
  /** Age, from 0 to 1, at which heads, flowers or fruit show. */
  bearsFrom: number;
  /** What the crop is doing from each age on. */
  stages: [from: number, name: string][];
  /** What it says once the crop is ripe. */
  ripe: string;
  /** The leaves yellow and die back before harvest. */
  diesBack?: boolean;
}

export interface CropFacts extends CropLooks, CropGrowth {}

/** What each crop looks like, what it likes and how it grows. Typical values from farming guides. */
export const CROPS: Record<CropKind, CropFacts> = {
  lettuce: {
    crop: 'Lettuce',
    color: '#86b84a',
    baseMoisture: 25,
    moistureRange: [23, 36],
    dailyLightRange: [14, 26],
    ndvi: 0.78,
    daysToHarvest: 52,
    pickDays: 12,
    warmth: [4, 15],
    heat: [20, 31],
    coldestNight: -2,
    bearsFrom: 0.5,
    stages: [[0, 'Seedlings'], [0.18, 'Growing leaves'], [0.55, 'Forming heads']],
    ripe: 'Ready to cut',
  },
  strawberry: {
    crop: 'Strawberries',
    color: '#4f8f3f',
    baseMoisture: 24,
    moistureRange: [22, 34],
    dailyLightRange: [17, 30],
    ndvi: 0.71,
    daysToHarvest: 90,
    pickDays: 50,
    warmth: [5, 17],
    heat: [24, 34],
    coldestNight: -2,
    bearsFrom: 0.78,
    stages: [[0, 'Young plants'], [0.18, 'Growing leaves'], [0.6, 'Flowering'], [0.78, 'Fruit ripening']],
    ripe: 'Ready to pick',
  },
  broccoli: {
    crop: 'Broccoli',
    color: '#5d9478',
    baseMoisture: 27,
    moistureRange: [24, 38],
    dailyLightRange: [18, 34],
    ndvi: 0.74,
    daysToHarvest: 75,
    pickDays: 12,
    warmth: [4, 15],
    heat: [20, 31],
    coldestNight: -3,
    bearsFrom: 0.7,
    stages: [[0, 'Seedlings'], [0.18, 'Growing leaves'], [0.7, 'Forming heads']],
    ripe: 'Ready to cut',
  },
  potato: {
    crop: 'Potatoes',
    color: '#5f8f35',
    baseMoisture: 25,
    moistureRange: [23, 35],
    dailyLightRange: [20, 38],
    ndvi: 0.7,
    daysToHarvest: 105,
    pickDays: 14,
    warmth: [5, 16],
    heat: [21, 33],
    coldestNight: 1,
    bearsFrom: 0.5,
    stages: [[0, 'Sprouting'], [0.16, 'Growing leaves'], [0.5, 'Flowering, potatoes forming'], [0.88, 'Leaves dying back']],
    ripe: 'Ready to dig up',
    diesBack: true,
  },
  spinach: {
    crop: 'Spinach',
    color: '#3f7f3c',
    baseMoisture: 26,
    moistureRange: [23, 37],
    dailyLightRange: [13, 25],
    ndvi: 0.81,
    daysToHarvest: 44,
    pickDays: 12,
    warmth: [2, 14],
    heat: [20, 30],
    coldestNight: -6,
    bearsFrom: 0.5,
    stages: [[0, 'Seedlings'], [0.2, 'Growing leaves'], [0.6, 'Filling out']],
    ripe: 'Ready to cut',
  },
  bean: {
    crop: 'Climbing beans',
    color: '#6da046',
    baseMoisture: 25,
    moistureRange: [22, 36],
    dailyLightRange: [18, 35],
    ndvi: 0.69,
    daysToHarvest: 70,
    pickDays: 30,
    warmth: [9, 20],
    heat: [27, 37],
    coldestNight: 4,
    bearsFrom: 0.72,
    stages: [[0, 'Seedlings'], [0.2, 'Climbing the canes'], [0.55, 'Flowering'], [0.75, 'Pods filling']],
    ripe: 'Ready to pick',
  },
};

export const CROP_KINDS = Object.keys(CROPS) as CropKind[];
