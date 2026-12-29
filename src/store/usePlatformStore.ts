import { create } from 'zustand';
import { designOf } from '../data/design';
import { fetchClimate, knownClimate } from '../data/realWeather';
import {
  readDesigns,
  readFields,
  readOpenField,
  readSampleDesigns,
  readSettings,
  writeDesigns,
  writeFields,
  writeOpenField,
  writeSampleDesign,
  writeSettings,
} from '../data/savedFields';
import { DEMO_ID, isSample, layoutFor, SAMPLES } from '../data/siteApi';
import { frameAt } from '../data/telemetrySocket';
import { siteClock, siteTimeToIso } from '../geo/sunPosition';
import { openingView, viewLink } from '../maps/layerSync';
import type {
  Climate,
  CropTint,
  Design,
  EntityType,
  FieldSettings,
  FieldSpec,
  LayerVisibility,
  Prices,
  RowSetup,
  SavedDesign,
  SelectedEntity,
  SiteLayout,
  TelemetryFrame,
  ViewMode,
} from '../types/platform';

export type Tool = 'layout' | 'money' | 'compare' | 'report' | 'research';

/** These two open as a whole page instead of beside the field. */
export const isPage = (tool: Tool | null): tool is 'report' | 'research' =>
  tool === 'report' || tool === 'research';

export interface PlatformState {
  /** The field on screen. */
  layout: SiteLayout;
  /** Goes up each time a field is opened, so the views know to start afresh. */
  revision: number;
  /** Fields this person added, next to the samples. */
  fields: FieldSpec[];
  /** What was changed in the sample fields. */
  sampleDesigns: Record<string, Design>;
  /** True when the browser refused to keep something. */
  notSaved: boolean;
  /** Designs kept to compare, for each field. */
  designs: Record<string, SavedDesign[]>;
  settings: Record<string, FieldSettings>;
  /** Earlier and undone designs of the open field, the nearest one last. */
  past: Design[];
  future: Design[];
  weather: 'idle' | 'loading' | 'failed';
  viewMode: ViewMode;
  /** ISO-8601 moment that drives the sun, the shadows and every reading. */
  activeDateTime: string;
  /** What the time control moves through: the hours of a day or the days of a year. */
  timeline: 'day' | 'season';
  playing: boolean;
  selectedEntity: SelectedEntity;
  /** Why the last move or change of a row was not possible. */
  rowProblem: string | null;
  tool: Tool | null;
  walking: boolean;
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
  /**
   * Puts other rows in the field; null puts back the even lines it started with. Quick changes
   * with the same key, such as dragging a slider, are undone in one go.
   */
  setRows: (rows: RowSetup[] | null, key?: string) => void;
  setRowProblem: (problem: string | null) => void;
  undo: () => void;
  redo: () => void;
  saveDesign: (name: string) => void;
  removeDesign: (id: string) => void;
  openDesign: (id: string) => void;
  setRealWeather: (on: boolean) => Promise<void>;
  /** Without prices the examples count again. */
  setPrices: (prices?: Prices) => void;
  selectEntity: (type: EntityType, id: string) => void;
  clearSelection: () => void;
  openTool: (tool: Tool | null) => void;
  setWalking: (walking: boolean) => void;
  toggleLayer: (layer: keyof LayerVisibility) => void;
  setCropTint: (tint: CropTint) => void;
  setTelemetry: (frame: TelemetryFrame) => void;
  focusSelection: () => void;
  openField: (id: string) => void;
  /** Adds a field, or replaces the one with the same id, and opens it. */
  saveField: (spec: FieldSpec) => void;
  removeField: (id: string) => void;
}

type Kept = Pick<PlatformState, 'fields' | 'sampleDesigns' | 'settings'>;

const NOTHING: SelectedEntity = { type: null, id: null };
const MOST_STEPS = 100;
/** Changes with the same key count as one while they follow each other this fast, in ms. */
const ONE_GO = 1200;
let lastEdit = { key: '', at: 0 };

function climateOf(id: string, { fields, settings }: Kept): Climate | undefined {
  if (!settings[id]?.realWeather) return undefined;
  const place = fields.find((f) => f.id === id) ?? (SAMPLES.find((s) => s.id === id) ?? SAMPLES[0]).origin;
  return knownClimate(place);
}

const open = (id: string, kept: Kept): SiteLayout => {
  const known = isSample(id) || kept.fields.some((f) => f.id === id) ? id : DEMO_ID;
  return layoutFor(known, kept.fields, kept.sampleDesigns, climateOf(known, kept));
};

const kept: Kept = {
  fields: readFields(),
  sampleDesigns: readSampleDesigns(),
  settings: readSettings(),
};
const firstLayout = open(readOpenField() ?? DEMO_ID, kept);
viewLink.current = openingView(firstLayout);

/** Everything that changes when another field is opened. The clock keeps its local time. */
function entering(s: PlatformState, id: string, fields: FieldSpec[]): Partial<PlatformState> {
  const layout = open(id, { ...s, fields });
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
    walking: false,
    past: [],
    future: [],
    weather: 'idle',
    rowProblem: null,
    selectedEntity: NOTHING,
    telemetry: frameAt(activeDateTime, layout),
  };
}

/** What the open field's own design is now; parts that were never changed are left out. */
function designNow(s: PlatformState): Design {
  const spec = s.fields.find((f) => f.id === s.layout.site.id);
  const { rows, plantingDays } = spec ?? s.sampleDesigns[s.layout.site.id] ?? {};
  return { rows, plantingDays };
}

/** True once the rows are no longer the even lines the field started with. */
export const hasOwnRows = (s: PlatformState): boolean => designNow(s).rows !== undefined;

/** Puts a design into the open field and keeps it, without starting the views afresh. */
function redesigned(s: PlatformState, design: Design): Partial<PlatformState> {
  const { id, climate } = s.layout.site;
  let { fields, sampleDesigns } = s;
  let saved: boolean;
  if (fields.some((f) => f.id === id)) {
    fields = fields.map((f) => (f.id === id ? { ...f, ...design } : f));
    saved = writeFields(fields);
  } else {
    sampleDesigns = { ...sampleDesigns, [id]: design };
    saved = writeSampleDesign(id, design);
  }
  const layout = layoutFor(id, fields, sampleDesigns, climate);
  const { type, id: chosen } = s.selectedEntity;
  const gone = type === 'panel' && !layout.rows.some((r) => r.id === chosen);
  return {
    fields,
    sampleDesigns,
    layout,
    notSaved: !saved,
    rowProblem: null,
    selectedEntity: gone ? NOTHING : s.selectedEntity,
    telemetry: frameAt(s.activeDateTime, layout),
  };
}

function changing(s: PlatformState, design: Design, key = ''): Partial<PlatformState> {
  const now = Date.now();
  const sameGo = key !== '' && key === lastEdit.key && now - lastEdit.at < ONE_GO;
  lastEdit = { key, at: now };
  return {
    ...redesigned(s, design),
    past: sameGo ? s.past : [...s.past.slice(-MOST_STEPS + 1), designNow(s)],
    future: [],
  };
}

const without = <T>(list: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(list).filter(([key]) => key !== id));

export const usePlatformStore = create<PlatformState>((set, get) => {
  const setting = (s: PlatformState, change: FieldSettings) => {
    const { id } = s.layout.site;
    const settings = { ...s.settings, [id]: { ...s.settings[id], ...change } };
    return { settings, notSaved: !writeSettings(settings) };
  };

  return {
    ...kept,
    layout: firstLayout,
    revision: 0,
    notSaved: false,
    designs: readDesigns(),
    past: [],
    future: [],
    weather: 'idle',
    viewMode: '3d',
    // Opens on a midsummer morning, when the shade pattern is easiest to read.
    activeDateTime: siteTimeToIso('2026-06-21', 10 * 60, firstLayout.site.timeZone),
    timeline: 'day',
    playing: false,
    selectedEntity: NOTHING,
    rowProblem: null,
    tool: null,
    walking: false,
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

    setViewMode: (viewMode) => set({ viewMode, walking: false }),
    setActiveDateTime: (activeDateTime) => set({ activeDateTime }),
    setTimeline: (timeline) => set({ timeline, playing: false }),
    setPlaying: (playing) => set({ playing }),
    setPlantingDay: (planting, monthDay) =>
      set((s) => {
        const { plantingDays } = designOf(s.layout);
        plantingDays[planting] = monthDay;
        return changing(s, { ...designNow(s), plantingDays });
      }),
    setRows: (rows, key) =>
      set((s) => changing(s, { ...designNow(s), rows: rows ?? undefined }, key)),
    setRowProblem: (rowProblem) => {
      if (get().rowProblem !== rowProblem) set({ rowProblem });
    },
    undo: () =>
      set((s) => {
        const before = s.past.at(-1);
        if (!before) return {};
        lastEdit = { key: '', at: 0 };
        return {
          ...redesigned(s, before),
          past: s.past.slice(0, -1),
          future: [...s.future, designNow(s)],
        };
      }),
    redo: () =>
      set((s) => {
        const next = s.future.at(-1);
        if (!next) return {};
        lastEdit = { key: '', at: 0 };
        return {
          ...redesigned(s, next),
          past: [...s.past, designNow(s)],
          future: s.future.slice(0, -1),
        };
      }),
    saveDesign: (name) =>
      set((s) => {
        const { id } = s.layout.site;
        const design = { id: crypto.randomUUID(), name, design: designOf(s.layout) };
        const designs = { ...s.designs, [id]: [...(s.designs[id] ?? []), design] };
        return { designs, notSaved: !writeDesigns(designs) };
      }),
    removeDesign: (id) =>
      set((s) => {
        const field = s.layout.site.id;
        const designs = { ...s.designs, [field]: (s.designs[field] ?? []).filter((d) => d.id !== id) };
        return { designs, notSaved: !writeDesigns(designs) };
      }),
    openDesign: (id) =>
      set((s) => {
        const saved = s.designs[s.layout.site.id]?.find((d) => d.id === id);
        return saved ? changing(s, saved.design) : {};
      }),
    setRealWeather: async (on) => {
      const { site } = get().layout;
      const use = (s: PlatformState, climate: Climate | undefined): Partial<PlatformState> => {
        const layout = layoutFor(site.id, s.fields, s.sampleDesigns, climate);
        return { layout, telemetry: frameAt(s.activeDateTime, layout) };
      };
      if (!on) {
        set((s) => ({ ...setting(s, { realWeather: false }), ...use(s, undefined), weather: 'idle' }));
        return;
      }
      const { revision } = get();
      set({ weather: 'loading' });
      try {
        const climate = await fetchClimate(site.origin);
        // Someone may have opened another field, or changed their mind, while it was on its way.
        if (get().revision !== revision || get().weather !== 'loading') return;
        set((s) => ({ ...setting(s, { realWeather: true }), ...use(s, climate), weather: 'idle' }));
      } catch (error) {
        console.warn('Past weather could not be loaded', error);
        if (get().revision === revision) set({ weather: 'failed' });
      }
    },
    setPrices: (prices) => set((s) => setting(s, { prices })),
    selectEntity: (type, id) =>
      set({ selectedEntity: { type, id }, rowProblem: null, tool: null }),
    clearSelection: () => set({ selectedEntity: NOTHING, rowProblem: null }),
    openTool: (tool) => set({ tool }),
    setWalking: (walking) => set({ walking }),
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
        return { ...entering(s, spec.id, fields), notSaved: !writeFields(fields) };
      }),
    removeField: (id) =>
      set((s) => {
        const fields = s.fields.filter((f) => f.id !== id);
        const designs = without(s.designs, id);
        const settings = without(s.settings, id);
        const saved = [writeFields(fields), writeDesigns(designs), writeSettings(settings)];
        const rest = { fields, designs, settings, notSaved: saved.includes(false) };
        return s.layout.site.id === id ? { ...entering(s, DEMO_ID, fields), ...rest } : rest;
      }),
  };
});
