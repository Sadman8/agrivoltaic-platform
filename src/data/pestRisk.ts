import type { CropKind } from '../types/platform';
import type { ForecastDay } from './forecast';

/**
 * When the weather helps a pest or a disease. These rules see no insects: they only compare the
 * forecast with what published guides say a pest likes.
 */

export type Risk = 'low' | 'some' | 'high';

export const RISK_NAMES: Record<Risk, string> = { low: 'Low', some: 'Watch', high: 'High' };

export interface Threat {
  id: string;
  name: string;
  crops: CropKind[];
  /** The rule in plain words. */
  rule: string;
  /** What to look for on the plants. */
  look: string;
  source: { name: string; url: string };
  /** True when the exact limits are ours and not those of the source. */
  ownLimits: boolean;
  /** The risk on one day, with the day before it. */
  risk: (day: ForecastDay, before?: ForecastDay) => Risk;
}

const damp = (day: ForecastDay, humidity: number, from = -50, to = 60) =>
  day.hours.filter((h) => h.humidity >= humidity && h.temp >= from && h.temp <= to).length;

const twoDays = (good: (d: ForecastDay) => boolean) => (day: ForecastDay, before?: ForecastDay): Risk =>
  good(day) ? (before && good(before) ? 'high' : 'some') : 'low';

export const THREATS: Threat[] = [
  {
    id: 'blast',
    name: 'Rice blast',
    crops: ['rice'],
    rule: 'Damp for 8 hours or more (humidity 93% and up) at 20 to 30 °C. High when that happens two days in a row.',
    look: 'Grey, diamond-shaped spots with a brown edge on the leaves.',
    source: { name: 'University of California IPM', url: 'https://ipm.ucanr.edu/agriculture/rice/rice-blast/' },
    ownLimits: true,
    risk: twoDays((d) => damp(d, 93, 20, 30) >= 8),
  },
  {
    id: 'hopper',
    name: 'Brown planthopper',
    crops: ['rice'],
    rule: 'Days that average 25 to 30 °C, when it breeds fastest. Weather alone cannot say more, so this never shows high.',
    look: 'Small brown insects low on the stems, just above the water.',
    source: { name: 'Study in Scientific Reports, 2020', url: 'https://www.nature.com/articles/s41598-020-80704-4' },
    ownLimits: true,
    risk: (d) => (d.mean >= 25 && d.mean <= 30 ? 'some' : 'low'),
  },
  {
    id: 'blight',
    name: 'Late blight',
    crops: ['potato', 'tomato'],
    rule: 'No colder than 10 °C, with 6 hours or more at 90% humidity. High when that happens two days in a row.',
    look: 'Dark, wet-looking patches on leaves, with white fluff below in the morning.',
    source: {
      name: 'Hutton criteria, AHDB',
      url: 'https://potatoes.ahdb.org.uk/development-and-implementation-of-a-new-national-warning-system-for-potato-late-blight-in-great-britain-hutton-criteria',
    },
    ownLimits: false,
    risk: twoDays((d) => d.min >= 10 && damp(d, 90) >= 6),
  },
  {
    id: 'blotch',
    name: 'Purple blotch',
    crops: ['onion', 'garlic'],
    rule: 'Damp for 12 hours or more (humidity 90% and up) at 18 to 30 °C. High when that happens two days in a row.',
    look: 'Sunken purple spots with a yellow edge on the leaves.',
    source: { name: 'Bangladesh agro-weather calendar (BAMIS)', url: 'https://bamis.gov.bd/res/calendars/2023/03/18/26606.pdf' },
    ownLimits: true,
    risk: twoDays((d) => damp(d, 90, 18, 30) >= 12),
  },
  {
    id: 'borer',
    name: 'Shoot and fruit borer',
    crops: ['eggplant'],
    rule: 'Days that average 26 to 31 °C, when it breeds fastest in the lab. Weather alone cannot say more, so this never shows high.',
    look: 'Wilted tips and small holes in the fruit.',
    source: { name: 'Life table study, 2020', url: 'https://link.springer.com/article/10.1007/s42690-019-00086-7' },
    ownLimits: true,
    risk: (d) => (d.mean >= 26 && d.mean <= 31 ? 'some' : 'low'),
  },
];

export interface ThreatWeek {
  threat: Threat;
  days: { date: string; risk: Risk }[];
  worst: Risk;
}

const ORDER: Risk[] = ['low', 'some', 'high'];
export const worstOf = (list: Risk[]): Risk =>
  list.reduce<Risk>((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'low');

/** The coming week for every pest that likes one of these crops. */
export function threatsFor(crops: CropKind[], days: ForecastDay[]): ThreatWeek[] {
  return THREATS.filter((t) => t.crops.some((c) => crops.includes(c))).map((threat) => {
    const list = days.map((d, i) => ({ date: d.date, risk: threat.risk(d, days[i - 1]) }));
    return { threat, days: list, worst: worstOf(list.map((d) => d.risk)) };
  });
}

export const withoutRule = (crops: CropKind[]): CropKind[] =>
  crops.filter((c) => !THREATS.some((t) => t.crops.includes(c)));
