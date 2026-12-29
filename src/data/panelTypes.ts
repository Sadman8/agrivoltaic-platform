import type { PanelChoice, PanelKind, PanelSize, TrackerSpec } from '../types/platform';

/**
 * Panels someone can choose. The sizes are common ones in the shops, all 1.13 m wide, so a row keeps
 * its length and only gets narrower or wider. Two panels lie side by side across a row.
 */

interface SizeFacts {
  label: string;
  /** Length of one panel, in metres. */
  long: number;
  /** Usual power with glass that lets no light through, in watts. */
  watts: number;
  /** Width of a whole row. */
  row: number;
}

export const PANEL_SHORT_SIDE = 1.13;

export const SIZES: Record<PanelSize, SizeFacts> = {
  small: { label: 'Small, 1.72 m long', long: 1.72, watts: 430, row: 3.48 },
  medium: { label: 'Medium, 2.28 m long', long: 2.28, watts: 580, row: 4.6 },
  long: { label: 'Large, 2.47 m long', long: 2.47, watts: 630, row: 4.98 },
};

/** Share of the light that passes between the cells of a see-through panel. */
const THROUGH = 0.4;

export const KINDS: Record<PanelKind, { label: string; text: string; through: number; back: boolean }> = {
  front: {
    label: 'Usual panel',
    text: 'Makes power from the light on its front.',
    through: 0,
    back: false,
  },
  both: {
    label: 'Glass on both sides',
    text: 'Also uses light that the ground throws back from below, so it makes a little more. The shade stays the same.',
    through: 0,
    back: true,
  },
  light: {
    label: 'Lets light through',
    text: 'The cells stand apart, so about 40% of the light reaches the crops. It makes less power, and such panels cost more for each kilowatt.',
    through: THROUGH,
    back: true,
  },
};

export const PANEL_SIZES = Object.keys(SIZES) as PanelSize[];
export const PANEL_KINDS = Object.keys(KINDS) as PanelKind[];

export const USUAL_PANEL: PanelChoice = { size: 'medium', kind: 'front' };

/** What a panel of this size and kind usually makes in full sun, in watts. */
export const usualWatts = ({ size, kind }: Pick<PanelChoice, 'size' | 'kind'>): number =>
  Math.round((SIZES[size].watts * (1 - KINDS[kind].through)) / 10) * 10;

export const wattsOf = (panel: PanelChoice): number => panel.watts ?? usualWatts(panel);

/** Powers that can be typed in: from old panels to the best ones today. */
export function wattRange(panel: PanelChoice): [number, number] {
  const usual = usualWatts(panel);
  return [Math.round((usual * 0.65) / 5) * 5, Math.round((usual * 1.15) / 5) * 5];
}

/** The panels of a field; fields from before there was a choice have the usual ones. */
export const panelOf = ({ panel }: Pick<TrackerSpec, 'panel'>): PanelChoice => panel ?? USUAL_PANEL;

/** The parts of a tracker that follow from its panels. */
export function trackerParts(panel: PanelChoice | undefined): Pick<TrackerSpec, 'panel' | 'width' | 'through' | 'back'> {
  const { size, kind } = panel ?? USUAL_PANEL;
  return { panel, width: SIZES[size].row, through: KINDS[kind].through, back: KINDS[kind].back };
}

/** For people: "Glass on both sides, 580 W, 2.28 m long". */
export const panelText = (panel: PanelChoice): string =>
  `${KINDS[panel.kind].label}, ${wattsOf(panel)} W, ${SIZES[panel.size].long} m long`;

export function isPanel(v: unknown): v is PanelChoice {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  if (!PANEL_SIZES.includes(p.size as PanelSize) || !PANEL_KINDS.includes(p.kind as PanelKind)) return false;
  if (p.watts === undefined) return true;
  const [low, high] = wattRange(p as unknown as PanelChoice);
  return typeof p.watts === 'number' && p.watts >= low && p.watts <= high;
}
