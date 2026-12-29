import type { CropZone, Design, PanelRow, Real, RowSetup, SiteLayout } from '../types/platform';
import { spotOf } from './cropLight';
import { bestPlanting } from './growthModel';
import { placeProblem, setupOf, toRow, usualHealth } from './panels';
import { clearedFor } from './surroundings';

/** Puts a person's own rows and planting days, and what is real, into a field as it was laid out. */
export function withDesign(base: SiteLayout, design: Design, { climate, around }: Real = {}): SiteLayout {
  const layout: SiteLayout = {
    ...base,
    site: {
      ...base.site,
      ...(climate && { climate }),
      ...(around && { around: clearedFor(around, base.site) }),
    },
    rows: design.rows ? standingRows(base, design.rows) : base.rows,
  };
  return { ...layout, zones: plantZones(layout, design.plantingDays) };
}

/** The same field with other rows. Crops that follow the best planting day move with the light. */
export function withRows(layout: SiteLayout, setups: RowSetup[]): SiteLayout {
  const next = { ...layout, rows: standingRows(layout, setups) };
  return { ...next, zones: plantZones(next, plantingDaysOf(layout)) };
}

/** Rows that no longer fit, for example after the field was made smaller, are left out. */
function standingRows(base: SiteLayout, setups: RowSetup[]): PanelRow[] {
  const health = new Map(base.rows.map((r) => [r.id, r.health]));
  const kept: RowSetup[] = [];
  for (const row of setups) if (!placeProblem(row, kept, base)) kept.push(row);
  return kept.map((row) => toRow(row, health.get(row.id) ?? usualHealth(base.site.id, row.id)));
}

function plantZones(layout: SiteLayout, days: string[] = []): CropZone[] {
  return layout.zones.map((zone) => {
    const chosen = days[zone.planting] ?? (zone.plantedAtBest ? '' : zone.planted);
    if (chosen) return { ...zone, planted: chosen, plantedAtBest: false };
    // A crop that also grows in the open follows the day that suits it below the panels.
    const lead = layout.zones.find((z) => z.planting === zone.planting && z.underPanels) ?? zone;
    return {
      ...zone,
      planted: bestPlanting(zone.plant, spotOf(layout, lead)),
      plantedAtBest: true,
    };
  });
}

function plantingDaysOf({ zones }: SiteLayout): string[] {
  const days: string[] = [];
  for (const z of zones) days[z.planting] = z.plantedAtBest ? '' : z.planted;
  return Array.from(days, (d) => d ?? '');
}

/** Everything a person can change about a field, as it is now. */
export function designOf(layout: SiteLayout): Required<Design> {
  return { rows: layout.rows.map(setupOf), plantingDays: plantingDaysOf(layout) };
}
