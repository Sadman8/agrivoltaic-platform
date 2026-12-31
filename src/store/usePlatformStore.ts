import { create } from 'zustand';
import { newControls, runningOf } from '../data/control';
import { readControls } from '../data/controlKeep';
import { designOf, laterCropsOf } from '../data/design';
import { fetchClimate, knownClimate } from '../data/realWeather';
import { fetchSurroundings, forgetSurroundings, knownSurroundings } from '../data/surroundings';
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
  CropKind,
  CropTint,
  Design,
  EntityType,
  FieldSettings,
  FieldSpec,
  FreeArea,
  LayerVisibility,
  PanelChoice,
  Prices,
  Real,
  RowSetup,
  Running,
  SavedDesign,
  SelectedEntity,
  SiteLayout,
  TelemetryFrame,
  ViewMode,
} from '../types/platform';

export type Tool = Page | 'design' | 'layout' | 'money' | 'compare' | 'crops' | 'parts';

/** These open as a whole page instead of beside the field. */
export type Page = 'earth' | 'control' | 'pests' | 'water' | 'power' | 'work' | 'offer' | 'customers' | 'report' | 'research';
const PAGES: readonly string[] = ['earth', 'control', 'pests', 'water', 'power', 'work', 'offer', 'customers', 'report', 'research'] satisfies Page[];
export const isPage = (tool: Tool | null): tool is Page => tool !== null && PAGES.includes(tool);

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
  /** The real map around the open field. */
  surroundings: 'idle' | 'loading' | 'failed';
  viewMode: ViewMode;
  /** ISO-8601 moment that drives the sun, the shadows and every reading. */
  activeDateTime: string;
  /** What the time control moves through: the hours of a day or the days of a year. */
  timeline: 'day' | 'season';
  playing: boolean;
  selectedEntity: SelectedEntity;
  /** What the control panel does to the open field. */
  running: Running;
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
  /** Sets the crops that follow in the same beds in the same year. */
  setLaterCrops: (planting: number, crops: CropKind[]) => void;
  /**
   * Puts other rows in the field; null puts back the even lines it started with. Quick changes
   * with the same key, such as dragging a slider, are undone in one go.
   */
  setRows: (rows: RowSetup[] | null, key?: string) => void;
  /** Puts rows in the field, and the places that stay free of them. */
  setPlaces: (rows: RowSetup[], free: FreeArea[]) => void;
  /** Puts other panels on every row; nothing means the usual ones. */
  setPanel: (panel: PanelChoice | undefined, key?: string) => void;
  setRowProblem: (problem: string | null) => void;
  undo: () => void;
  redo: () => void;
  saveDesign: (name: string) => void;
  removeDesign: (id: string) => void;
  openDesign: (id: string) => void;
  setRealWeather: (on: boolean) => Promise<void>;
  /** Gets the real map around the open field, unless it is there already or not wanted. */
  loadSurroundings: () => Promise<void>;
  setRealPlace: (on: boolean) => void;
  /** Draws up the houses around the field again after someone counted their floors. */
  recountFloors: () => void;
  /** Without prices the examples count again. */
  setPrices: (prices?: Prices) => void;
  selectEntity: (type: EntityType, id: string, panel?: number) => void;
  setRunning: (running: Running) => void;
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

/** The first sample is a made-up farm, so real houses only stand around it when someone asks. */
export const wantsRealPlace = ({ settings }: Pick<Kept, 'settings'>, id: string): boolean =>
  settings[id]?.realPlace ?? id !== DEMO_ID;

/** What is known already about the place of a field. */
function realOf(id: string, kept: Kept): Real {
  const { fields, settings } = kept;
  const place = fields.find((f) => f.id === id) ?? (SAMPLES.find((s) => s.id === id) ?? SAMPLES[0]).origin;
  return {
    climate: settings[id]?.realWeather ? knownClimate(place) : undefined,
    around: wantsRealPlace(kept, id) ? knownSurroundings(place) : undefined,
  };
}

const open = (id: string, kept: Kept): SiteLayout => {
  const known = isSample(id) || kept.fields.some((f) => f.id === id) ? id : DEMO_ID;
  return layoutFor(known, kept.fields, kept.sampleDesigns, realOf(known, kept));
};

const kept: Kept = {
  fields: readFields(),
  sampleDesigns: readSampleDesigns(),
  settings: readSettings(),
};
const firstLayout = open(readOpenField() ?? DEMO_ID, kept);
viewLink.current = openingView(firstLayout);

/** What the control panel left running in a field. */
function runningIn(layout: SiteLayout): Running {
  const now = new Date().toISOString();
  return runningOf(readControls()[layout.site.id] ?? newControls(layout, now), layout, now);
}

/** Everything that changes when another field is opened. The clock keeps its local time. */
function entering(s: PlatformState, id: string, fields: FieldSpec[]): Partial<PlatformState> {
  const layout = open(id, { ...s, fields });
  const { date, minutes } = siteClock(s.activeDateTime, s.layout.site.timeZone);
  const activeDateTime = siteTimeToIso(date, minutes, layout.site.timeZone);
  viewLink.current = openingView(layout);
  writeOpenField(layout.site.id);
  const running = runningIn(layout);
  return {
    layout,
    running,
    fields,
    activeDateTime,
    revision: s.revision + 1,
    playing: false,
    walking: false,
    past: [],
    future: [],
    weather: 'idle',
    surroundings: 'idle',
    rowProblem: null,
    selectedEntity: NOTHING,
    telemetry: frameAt(activeDateTime, layout, 0, running),
  };
}

/** What the open field's own design is now; parts that were never changed are left out. */
function designNow(s: PlatformState): Design {
  const spec = s.fields.find((f) => f.id === s.layout.site.id);
  const { rows, plantingDays, laterCrops, panel, free } = spec ?? s.sampleDesigns[s.layout.site.id] ?? {};
  return { rows, plantingDays, laterCrops, panel, free };
}

/** True once the rows are no longer the even lines the field started with. */
export const hasOwnRows = (s: PlatformState): boolean => designNow(s).rows !== undefined;

/** Puts a design into the open field and keeps it, without starting the views afresh. */
function redesigned(s: PlatformState, design: Design): Partial<PlatformState> {
  const { id } = s.layout.site;
  let { fields, sampleDesigns } = s;
  let saved: boolean;
  if (fields.some((f) => f.id === id)) {
    fields = fields.map((f) => (f.id === id ? { ...f, ...design } : f));
    saved = writeFields(fields);
  } else {
    sampleDesigns = { ...sampleDesigns, [id]: design };
    saved = writeSampleDesign(id, design);
  }
  const layout = layoutFor(id, fields, sampleDesigns, realOf(id, s));
  const { type, id: chosen } = s.selectedEntity;
  const gone = type === 'panel' && !layout.rows.some((r) => r.id === chosen);
  // Other crops need other plants, and other panels other models, so the views start again with them.
  const looks = (l: SiteLayout) => JSON.stringify([laterCropsOf(l), l.tracker.width, l.tracker.through]);
  const replanted = looks(layout) !== looks(s.layout);
  return {
    ...(replanted && { revision: s.revision + 1 }),
    fields,
    sampleDesigns,
    layout,
    notSaved: !saved,
    rowProblem: null,
    selectedEntity: gone ? NOTHING : s.selectedEntity,
    telemetry: frameAt(s.activeDateTime, layout, 0, s.running),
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

  /** The open field again, with what is known about its place now. */
  const afresh = (s: PlatformState): Partial<PlatformState> => {
    const { id } = s.layout.site;
    const layout = layoutFor(id, s.fields, s.sampleDesigns, realOf(id, s));
    return { layout, telemetry: frameAt(s.activeDateTime, layout, 0, s.running) };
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
    surroundings: 'idle',
    viewMode: '3d',
    // Opens on a midsummer morning, when the shade pattern is easiest to read.
    activeDateTime: siteTimeToIso('2026-06-21', 10 * 60, firstLayout.site.timeZone),
    timeline: 'day',
    playing: false,
    selectedEntity: NOTHING,
    running: runningIn(firstLayout),
    rowProblem: null,
    tool: null,
    walking: false,
    layers: {
      solarPanels: true,
      cropZones: true,
      sensors: true,
      shadeHeatmap: false,
      wires: true,
      pipes: true,
      messages: true,
      cameras: true,
      coverage: false,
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
    setLaterCrops: (planting, crops) =>
      set((s) => {
        const laterCrops = laterCropsOf(s.layout);
        laterCrops[planting] = crops;
        return changing(s, { ...designNow(s), laterCrops });
      }),
    setRows: (rows, key) =>
      set((s) => changing(s, { ...designNow(s), rows: rows ?? undefined }, key)),
    setPlaces: (rows, free) => set((s) => changing(s, { ...designNow(s), rows, free: free.length ? free : undefined })),
    setPanel: (panel, key) => set((s) => changing(s, { ...designNow(s), panel }, key)),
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
      const use = (s: PlatformState): Partial<PlatformState> => {
        const change = setting(s, { realWeather: on });
        return { ...change, ...afresh({ ...s, ...change }), weather: 'idle' };
      };
      if (!on) {
        set(use);
        return;
      }
      const { revision } = get();
      set({ weather: 'loading' });
      try {
        await fetchClimate(site.origin);
        // Someone may have opened another field, or changed their mind, while it was on its way.
        if (get().revision !== revision || get().weather !== 'loading') return;
        set(use);
      } catch (error) {
        console.warn('Past weather could not be loaded', error);
        if (get().revision === revision) set({ weather: 'failed' });
      }
    },
    loadSurroundings: async () => {
      const { layout: { site }, revision } = get();
      if (!wantsRealPlace(get(), site.id) || site.around || get().surroundings === 'loading') return;
      set({ surroundings: 'loading' });
      try {
        await fetchSurroundings(site.origin);
        // Someone may have opened another field while the map was on its way.
        if (get().revision !== revision) return;
        set((s) => ({ ...afresh(s), surroundings: 'idle' }));
      } catch (error) {
        console.warn('The real map could not be loaded', error);
        if (get().revision === revision) set({ surroundings: 'failed' });
      }
    },
    setRealPlace: (on) => {
      set((s) => {
        const change = setting(s, { realPlace: on });
        return { ...change, ...afresh({ ...s, ...change }) };
      });
      if (get().surroundings === 'failed') set({ surroundings: 'idle' });
      void get().loadSurroundings();
    },
    recountFloors: () => {
      forgetSurroundings();
      set((s) => (s.layout.site.around ? afresh(s) : {}));
      if (get().surroundings === 'failed') set({ surroundings: 'idle' });
      void get().loadSurroundings();
    },
    setPrices: (prices) => set((s) => setting(s, { prices })),
    selectEntity: (type, id, panel) =>
      set({ selectedEntity: { type, id, panel }, rowProblem: null, tool: null }),
    setRunning: (running) => running.key !== get().running.key && set({ running }),
    clearSelection: () => set({ selectedEntity: NOTHING, rowProblem: null }),
    openTool: (tool) => set({ tool }),
    setWalking: (walking) => set({ walking }),
    toggleLayer: (layer) => set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
    setCropTint: (cropTint) => set({ cropTint }),
    setTelemetry: (telemetry) => set({ telemetry }),
    focusSelection: () => set((s) => {
      const { type, id } = s.selectedEntity;
      // The 2D map does not draw machines and cameras.
      const only3d = type === 'camera' || type === 'trouble' || type === 'machine' || !!id?.startsWith('#');
      return { focusRequest: s.focusRequest + 1, viewMode: only3d ? '3d' : s.viewMode };
    }),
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
