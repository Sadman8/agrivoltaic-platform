import type { CropKind, CropZone, Design, PanelChoice, PanelRow, Real, RowSetup, SiteLayout, WholeDesign } from '../types/platform';
import { spotOf } from './cropLight';
import { planCrops } from './growthModel';
import { aroundFree, placeProblem, setupOf, toRow, usualHealth } from './panels';
import { trackerParts } from './panelTypes';
import { clearedFor } from './surroundings';

/** Puts a person's own rows and planting days, and what is real, into a field as it was laid out. */
export function withDesign(plain: SiteLayout, design: Design, { climate, around }: Real = {}): SiteLayout {
  const { free } = design;
  const whole = withPanel(plain, design.panel);
  const base = free?.length ? { ...whole, site: { ...whole.site, free } } : whole;
  const layout: SiteLayout = {
    ...base,
    site: {
      ...base.site,
      ...(climate && { climate }),
      ...(around && { around: clearedFor(around, base.site) }),
    },
    rows: design.rows ? standingRows(base, design.rows) : free?.length ? standingRows(base, aroundFree(base.rows.map(setupOf), base)) : base.rows,
  };
  return { ...layout, zones: plantZones(layout, design.plantingDays, design.laterCrops) };
}

/** The same rows with other panels on them. Wider ones can leave a row without room beside a fence. */
export function withPanel(layout: SiteLayout, panel: PanelChoice | undefined): SiteLayout {
  if (JSON.stringify(layout.tracker.panel) === JSON.stringify(panel)) return layout;
  const next = { ...layout, tracker: { ...layout.tracker, ...trackerParts(panel) } };
  return { ...next, rows: standingRows({ ...next, rows: layout.rows }, layout.rows.map(setupOf)) };
}

/** The same field with other rows. Crops that follow the best planting day move with the light. */
export function withRows(layout: SiteLayout, setups: RowSetup[]): SiteLayout {
  const next = { ...layout, rows: standingRows(layout, setups) };
  return { ...next, zones: plantZones(next, plantingDaysOf(layout), laterCropsOf(layout)) };
}

/** Rows that no longer fit, for example after the field was made smaller, are left out. */
function standingRows(base: SiteLayout, setups: RowSetup[]): PanelRow[] {
  const health = new Map(base.rows.map((r) => [r.id, r.health]));
  const kept: RowSetup[] = [];
  for (const row of setups) if (!placeProblem(row, kept, base)) kept.push(row);
  return kept.map((row) => toRow(row, health.get(row.id) ?? usualHealth(base.site.id, row.id), base.tracker));
}

function plantZones(layout: SiteLayout, days: string[] = [], later: CropKind[][] = []): CropZone[] {
  return layout.zones.map((zone) => {
    const chosen = days[zone.planting] ?? (zone.plantedAtBest ? '' : zone.planted);
    const next = later[zone.planting] ?? [];
    if (chosen && !next.length) return { ...zone, planted: chosen, plantedAtBest: false, later: [], noRoom: [] };
    // A crop that also grows in the open follows the day that suits it below the panels.
    const lead = layout.zones.find((z) => z.planting === zone.planting && z.underPanels) ?? zone;
    const plan = planCrops([zone.plant, ...next], spotOf(layout, lead), chosen || undefined);
    return {
      ...zone,
      planted: plan.days[0],
      plantedAtBest: !chosen,
      later: next.slice(0, plan.fits - 1).map((plant, i) => ({ plant, planted: plan.days[i + 1] })),
      noRoom: next.slice(plan.fits - 1),
    };
  });
}

/** The crops that a person wants after each first one, also those that do not fit. */
export function laterCropsOf({ zones }: SiteLayout): CropKind[][] {
  const list: CropKind[][] = [];
  for (const z of zones) list[z.planting] = [...(z.later ?? []).map((l) => l.plant), ...(z.noRoom ?? [])];
  return Array.from(list, (l) => l ?? []);
}

function plantingDaysOf({ zones }: SiteLayout): string[] {
  const days: string[] = [];
  for (const z of zones) days[z.planting] = z.plantedAtBest ? '' : z.planted;
  return Array.from(days, (d) => d ?? '');
}

/** Everything a person can change about a field, as it is now. */
export function designOf(layout: SiteLayout): WholeDesign {
  return {
    rows: layout.rows.map(setupOf),
    plantingDays: plantingDaysOf(layout),
    laterCrops: laterCropsOf(layout),
    panel: layout.tracker.panel,
    free: layout.site.free,
  };
}
