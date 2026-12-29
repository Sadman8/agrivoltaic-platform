import { SHADE_GROUP, shadeResponse, type ShadeGroup } from './shadeResponse';

/** The studies this app leans on, and what they measured, so anyone can check the numbers. */

export interface Study {
  id: string;
  /** Short name used in the tables. */
  short: string;
  title: string;
  by: string;
  where: string;
  url: string;
  /** What this app takes from it. */
  use: string;
  /** How well it was read for this app. */
  read: 'full' | 'summary' | 'news';
}

export const STUDIES: Study[] = [
  {
    id: 'jha',
    short: 'Jha 2026',
    title: 'Crop Yield Responses to Reduced Solar Radiation in Agrivoltaic Systems',
    by: 'Jha, Heiser, Kelvey and Huang. Agronomy 16, 985 (2026)',
    where: 'Results from 66 studies in 20 countries',
    url: 'https://doi.org/10.3390/agronomy16100985',
    use: 'The shade curves were fitted to the results that these authors collected and shared.',
    read: 'summary',
  },
  {
    id: 'tetulia',
    short: 'Tetulia 2026',
    title: 'Exploring Agrivoltaics: A Pathway to Climate-Resilient and Productive Land Use in Northern Bangladesh',
    by: 'Chowdhury, Jahan, Saikat, Irfanullah and Selim. Plant-Environment Interactions (2026)',
    where: 'Tetulia, Bangladesh, 2024 to 2025',
    url: 'https://doi.org/10.1002/pei3.70154',
    use: 'The ginger and turmeric curve, the crops of the Tetulia sample field, and a check on four other crops. Two small plots, partly from farmers’ own answers.',
    read: 'full',
  },
  {
    id: 'florida',
    short: 'Florida 2022',
    title: 'Strategies to Reduce Radiation Stress in Open-Field Ginger and Turmeric Production',
    by: 'Retana-Cordero, Flores, Freyre and Gómez. Agronomy 12, 1910 (2022)',
    where: 'Gainesville, Florida, USA',
    url: 'https://doi.org/10.3390/agronomy12081910',
    use: 'The ginger and turmeric curve at 60% shade. The study found no clear difference from full sun.',
    read: 'summary',
  },
  {
    id: 'japan',
    short: 'Chikusei 2025',
    title: 'Six years of rice below solar panels',
    by: 'University of Tokyo team. Field Crops Research (2025)',
    where: 'Chikusei, Japan, 2018 to 2023',
    url: 'https://www.pv-magazine.com/2025/04/01/six-year-test-field-shows-agrivoltaics-can-be-critical-for-rice-productivity/',
    use: 'A check on the rice curve.',
    read: 'news',
  },
  {
    id: 'midwest',
    short: 'US Midwest 2026',
    title: 'Climate-driven divergence in biophysical and economic impacts of agrivoltaics',
    by: 'Jia, Peng, Guan and others. PNAS (2026)',
    where: 'Computer model of the US Midwest, 2000 to 2014',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12974514/',
    use: 'A check on the bean curve, with soybean. It shows that shade costs less where it is dry.',
    read: 'summary',
  },
  {
    id: 'thailand',
    short: 'Thailand 2025',
    title: 'Light simulation and yield assessment of lettuce cultivated under agrivoltaic systems in Northern Thailand',
    by: 'Wicharuck, Syahputra, Khongdee and others. Scientific Reports (2025)',
    where: 'Northern Thailand',
    url: 'https://doi.org/10.1038/s41598-025-23083-y',
    use: 'A land score of 1.12 to compare with. Its lettuce was compared with a greenhouse that was just as dark, so it says little about shade.',
    read: 'summary',
  },
];

export interface Check {
  crop: string;
  study: Study['id'];
  group: ShadeGroup;
  /** Share of the light kept away. */
  shade: number;
  /** How the shade is known. */
  known: 'measured' | 'cover' | 'guess';
  /** Harvest as a share of full sun. */
  found: number;
  /** True when the curve was drawn with this result, so it cannot prove the curve right. */
  used?: boolean;
}

/** The Tetulia study does not say how much light the panels kept away. */
const TETULIA_SHADE = 0.3;
const tetulia = (crop: string, group: ShadeGroup, under: number, open: number, used?: boolean): Check => ({
  crop, study: 'tetulia', group, shade: TETULIA_SHADE, known: 'guess', found: under / open, used,
});

export const CHECKS: Check[] = [
  { crop: 'Rice', study: 'japan', group: SHADE_GROUP.rice, shade: 0.27, known: 'cover', found: 6.5 / 8.5 },
  { crop: 'Soybean, dry west', study: 'midwest', group: 'legume', shade: 0.33, known: 'cover', found: 1.06 },
  { crop: 'Soybean, wet east', study: 'midwest', group: 'legume', shade: 0.33, known: 'cover', found: 0.84 },
  tetulia('Tomato', 'tomato', 9, 10.5),
  tetulia('Eggplant', 'tomato', 6.3, 7.4),
  tetulia('Garlic', 'root', 2.5, 3.1),
  tetulia('Onion', 'root', 5.5, 6.9),
  tetulia('Ginger', 'spice', 82, 73, true),
  tetulia('Turmeric', 'spice', 50, 46, true),
  { crop: 'Ginger', study: 'florida', group: 'spice', shade: 0.6, known: 'measured', found: 619.3 / 667.8, used: true },
  { crop: 'Turmeric', study: 'florida', group: 'spice', shade: 0.6, known: 'measured', found: 696.1 / 688.2, used: true },
];

export const appSays = ({ group, shade }: Check): number => shadeResponse(group, shade);
