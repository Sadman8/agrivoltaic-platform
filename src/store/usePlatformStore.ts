import { create } from 'zustand';
import { readFields, readOpenField, writeFields, writeOpenField } from '../data/savedFields';
import { bestPlanting } from '../data/growthModel';
import { DEMO_ID, layoutFor } from '../data/siteApi';
import { frameAt } from '../data/telemetrySocket';
import { siteClock, siteTimeToIso } from '../geo/sunPosition';
import { openingView, viewLink } from '../maps/layerSync';
import type {
  CropTint,
  EntityType,
  FieldSpec,
  LayerVisibility,
  SelectedEntity,
  SiteLayout,
  TelemetryFrame,
  ViewMode,
} from '../types/platform';

export interface PlatformState {
  /** The field on screen. */
  layout: SiteLayout;
  /** Goes up each time a field is opened, so the views know to start afresh. */
  revision: number;
  /** Fields this person added, next to the built-in demo. */
  fields: FieldSpec[];
  /** True when the browser refused to keep the added fields. */
  fieldsNotSaved: boolean;
  viewMode: ViewMode;
  /** ISO-8601 moment that drives the sun, the shadows and every reading. */
  activeDateTime: string;
  /** What the time control moves through: the hours of a day or the days of a year. */
  timeline: 'day' | 'season';
  playing: boolean;
  selectedEntity: SelectedEntity;
  layers: LayerVisibility;
  cropTint: CropTint;
  telemetry: TelemetryFrame | null;
  /** Goes up by one each time the user asks to zoom to the selection. */
  focusRequest: number;

  setViewMode: (mode: ViewMode) => void;
  setActiveDateTime: (iso: string) => void;
  setTimeline: (timeline: 'day' | 'season') => void;
  setPlaying: (playing: boolean) => void;
  /** Moves the planting day of a crop, given as "05-01". Empty text means the best day here. */
  setPlantingDay: (planting: number, monthDay: string) => void;
  selectEntity: (type: EntityType, id: string) => void;
  clearSelection: () => void;
  toggleLayer: (layer: keyof LayerVisibility) => void;
  setCropTint: (tint: CropTint) => void;
  setTelemetry: (frame: TelemetryFrame) => void;
  focusSelection: () => void;
  openField: (id: string) => void;
  /** Adds a field, or replaces the one with the same id, and opens it. */
  saveField: (spec: FieldSpec) => void;
  removeField: (id: string) => void;
}

const NOTHING: SelectedEntity = { type: null, id: null };

const savedFields = readFields();
const firstLayout = layoutFor(readOpenField() ?? DEMO_ID, savedFields);
viewLink.current = openingView(firstLayout);

/** Everything that changes when another field is opened. The clock keeps its local time. */
function entering(s: PlatformState, id: string, fields: FieldSpec[]): Partial<PlatformState> {
  const layout = layoutFor(id, fields);
  const { date, minutes } = siteClock(s.activeDateTime, s.layout.site.timeZone);
  const activeDateTime = siteTimeToIso(date, minutes, layout.site.timeZone);
  viewLink.current = openingView(layout);
  writeOpenField(layout.site.id);
  return {
    layout,
    fields,
    activeDateTime,
    revision: s.revision + 1,
    playing: false,
    selectedEntity: NOTHING,
    telemetry: frameAt(activeDateTime, layout),
  };
}

export const usePlatformStore = create<PlatformState>((set) => ({
  layout: firstLayout,
  revision: 0,
  fields: savedFields,
  fieldsNotSaved: false,
  viewMode: '3d',
  // Opens on a midsummer morning, when the shade pattern is easiest to read.
  activeDateTime: siteTimeToIso('2026-06-21', 10 * 60, firstLayout.site.timeZone),
  timeline: 'day',
  playing: false,
  selectedEntity: NOTHING,
  layers: {
    solarPanels: true,
    cropZones: true,
    sensors: true,
    shadeHeatmap: false,
    streetMap: false,
  },
  cropTint: 'natural',
  telemetry: null,
  focusRequest: 0,

  setViewMode: (viewMode) => set({ viewMode }),
  setActiveDateTime: (activeDateTime) => set({ activeDateTime }),
  setTimeline: (timeline) => set({ timeline, playing: false }),
  setPlaying: (playing) => set({ playing }),
  setPlantingDay: (planting, monthDay) =>
    set((s) => {
      const spec = s.fields.find((f) => f.id === s.layout.site.id);
      if (spec) {
        const plantingDays = spec.crops.map((_, i) =>
          i === planting ? monthDay : (spec.plantingDays?.[i] ?? ''),
        );
        const fields = s.fields.map((f) => (f === spec ? { ...spec, plantingDays } : f));
        const layout = layoutFor(spec.id, fields);
        return {
          fields,
          layout,
          fieldsNotSaved: !writeFields(fields),
          telemetry: frameAt(s.activeDateTime, layout),
        };
      }
      // The demo field is built in, so its new planting day lasts until another field is opened.
      const place = { origin: s.layout.site.origin, tracker: s.layout.tracker };
      const zones = s.layout.zones.map((z) =>
        z.planting === planting
          ? { ...z, planted: monthDay || bestPlanting(z.plant, place), plantedAtBest: !monthDay }
          : z,
      );
      const layout = { ...s.layout, zones };
      return { layout, telemetry: frameAt(s.activeDateTime, layout) };
    }),
  selectEntity: (type, id) => set({ selectedEntity: { type, id } }),
  clearSelection: () => set({ selectedEntity: NOTHING }),
  toggleLayer: (layer) => set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
  setCropTint: (cropTint) => set({ cropTint }),
  setTelemetry: (telemetry) => set({ telemetry }),
  focusSelection: () => set((s) => ({ focusRequest: s.focusRequest + 1 })),
  openField: (id) => set((s) => entering(s, id, s.fields)),
  saveField: (spec) =>
    set((s) => {
      const known = s.fields.some((f) => f.id === spec.id);
      const fields = known
        ? s.fields.map((f) => (f.id === spec.id ? spec : f))
        : [...s.fields, spec];
      return { ...entering(s, spec.id, fields), fieldsNotSaved: !writeFields(fields) };
    }),
  removeField: (id) =>
    set((s) => {
      const fields = s.fields.filter((f) => f.id !== id);
      const fieldsNotSaved = !writeFields(fields);
      if (s.layout.site.id !== id) return { fields, fieldsNotSaved };
      return { ...entering(s, DEMO_ID, fields), fieldsNotSaved };
    }),
}));
