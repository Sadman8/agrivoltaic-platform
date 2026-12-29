import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { spotOf } from '../data/cropLight';
import { CROP_KINDS, CROPS } from '../data/crops';
import { buildField, fieldProblem } from '../data/fieldBuilder';
import { adviceFor } from '../data/growthAdvice';
import { formatDay, growSeason, planCrops, yearlyDay } from '../data/growthModel';
import { LIMITS } from '../data/limits';
import { knownClimate } from '../data/realWeather';
import { knownSurroundings } from '../data/surroundings';
import { groundToLngLat, lngLatToGround } from '../geo/projection';
import { siteClock } from '../geo/sunPosition';
import { areaOf } from '../geo/shapes';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropKind, FieldSpec, LngLat, SiteLayout } from '../types/platform';
import { FieldPlan } from './FieldPlan';
import { LaterCrops } from './LaterCrops';
import { PlantingSelect } from './PlantingSelect';
import { Choices, inputBox, mainButton, quietButton } from './Readings';

// The map library is only downloaded once someone draws a field.
const ShapeMap = lazy(() => import('./ShapeMap'));

/** Number boxes hold text while someone types, so half-typed numbers are not thrown away. */
interface Draft {
  name: string;
  lat: string;
  lng: string;
  timeZone: string;
  rowsPerSide: string;
  rowSpacing: string;
  panelHeight: string;
  /** Corners drawn on the map; null for a tidy rectangle. */
  corners: LngLat[] | null;
  crops: CropKind[];
  /** One for each crop; empty text means the best day at this place. */
  plantingDays: string[];
  /** Crops that follow in the same beds, for each crop. */
  laterCrops: CropKind[][];
}

type CropLine = [crop: CropKind, day: string, later: CropKind[]];

const input = `mt-1 w-full px-2.5 py-2 ${inputBox}`;

function toDraft(spec: FieldSpec | null): Draft {
  return {
    name: spec?.name ?? '',
    lat: spec ? String(spec.lat) : '',
    lng: spec ? String(spec.lng) : '',
    timeZone: spec?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    rowsPerSide: String(spec?.rowsPerSide ?? 8),
    rowSpacing: String(spec?.rowSpacing ?? 8.5),
    panelHeight: String(spec?.panelHeight ?? 3.6),
    corners: spec?.shape?.map((p) => groundToLngLat(p, spec)) ?? null,
    crops: spec?.crops ?? ['lettuce', 'potato'],
    plantingDays: (spec?.crops ?? ['lettuce', 'potato']).map((_, i) => spec?.plantingDays?.[i] ?? ''),
    laterCrops: (spec?.crops ?? ['lettuce', 'potato']).map((_, i) => spec?.laterCrops?.[i] ?? []),
  };
}

/** Reads a number and keeps it inside its limits; the form itself reports what is out of range. */
function number(text: string, [low, high]: readonly [number, number], fallback: number): number {
  const n = Number.parseFloat(text);
  return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : fallback;
}

const middle = (list: number[]) => (Math.min(...list) + Math.max(...list)) / 2;

/** The middle of a drawing; the track runs through it from west to east. */
const centerOf = (corners: LngLat[]): LngLat => ({
  lat: middle(corners.map((c) => c.lat)),
  lng: middle(corners.map((c) => c.lng)),
});

/** `before` is the saved field, and `first` the form as it was when it opened. */
function toSpec(draft: Draft, id: string, before: FieldSpec | null, first: Draft): FieldSpec {
  const spec = fromDraft(draft, id);
  if (draft.corners?.length) {
    const same = before?.shape && draft.corners === first.corners;
    const { lat, lng } = same ? before : centerOf(draft.corners);
    const round = (v: number) => Math.round(v * 100) / 100;
    Object.assign(spec, { lat, lng });
    spec.shape = same
      ? before.shape
      : draft.corners.map((c) => {
          const p = lngLatToGround(c, { lat, lng });
          return { x: round(p.x), z: round(p.z) };
        });
  } else if (draft.corners) spec.shape = [];
  if (before?.panel) spec.panel = before.panel;
  // Rows that were changed one by one only make sense while the ground below them stays the same.
  if (before?.rows && !newGround(spec, before)) spec.rows = before.rows;
  return spec;
}

/** How many hours noon on the clock is away from noon in the sky. */
function clockError(timeZone: string, lng: number): number {
  const { minutes } = siteClock('2026-01-15T12:00:00Z', timeZone);
  const off = (minutes / 60 - 12 - lng / 15 + 60) % 24;
  return Math.abs(off - 12);
}

const newGround = (a: FieldSpec, b: FieldSpec): boolean =>
  a.shape !== b.shape ||
  (!a.shape && a.rowsPerSide !== b.rowsPerSide) ||
  a.rowSpacing !== b.rowSpacing ||
  a.panelHeight !== b.panelHeight;

function fromDraft(draft: Draft, id: string): FieldSpec {
  return {
    id,
    name: draft.name.trim(),
    lat: number(draft.lat, LIMITS.latitude, 0),
    lng: number(draft.lng, LIMITS.longitude, 0),
    timeZone: draft.timeZone,
    rowsPerSide: Math.round(number(draft.rowsPerSide, LIMITS.rowsPerSide, 8)),
    rowSpacing: number(draft.rowSpacing, LIMITS.rowSpacing, 8.5),
    panelHeight: number(draft.panelHeight, LIMITS.panelHeight, 3.6),
    crops: draft.crops,
    plantingDays: draft.plantingDays,
    laterCrops: draft.laterCrops,
  };
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="text-sm text-slate">{text}</span>
      {children}
    </label>
  );
}

const zoneOfLine = (layout: SiteLayout, line: number) =>
  layout.zones.find((z) => z.planting === line && z.underPanels);

/** When one crop will be ready at this place, and whether it gets enough light. */
function CropOutlook({ line, layout }: { line: number; layout: SiteLayout }) {
  const zone = zoneOfLine(layout, line);
  if (!zone) return null;
  const day = yearlyDay(zone.planted, new Date().getFullYear());
  const season = growSeason(zone.plant, spotOf(layout, zone), day);
  const { status, text } = adviceFor(zone.later?.length ? { ...zone, turn: 0 } : zone, season, layout);
  const ready = season.ready === null ? '' : `Ready around ${formatDay(season.ready)}. `;
  return (
    <p className={`mt-1 text-sm ${status === 'warning' ? 'text-alert' : 'text-slate'}`}>
      {ready}
      {text}
    </p>
  );
}

/** The field from above, redrawn as the form changes. */
function Plan({ layout }: { layout: SiteLayout }) {
  const kw = Math.round(layout.rows.reduce((sum, r) => sum + r.ratedKw, 0));
  return (
    <figure>
      <FieldPlan layout={layout} className="h-40 w-full" />
      <figcaption className="mt-1.5 text-sm text-slate tabular-nums">
        {layout.rows.length} panel rows, up to {kw.toLocaleString('en')} kW, on{' '}
        {(areaOf(layout.site.outline) / 10_000).toFixed(1)} hectares
      </figcaption>
    </figure>
  );
}

export function FieldDialog({ spec, start = null, onClose, onSaved }: {
  /** The field to change, or null for a new one. */
  spec: FieldSpec | null;
  /** What the form shows first for a new field. */
  start?: FieldSpec | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { saveField, removeField } = usePlatformStore();
  const [first] = useState(() => toDraft(spec ?? start));
  const [draft, setDraft] = useState(first);
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [removing, setRemoving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => (spec ?? start)?.id ?? crypto.randomUUID());

  useEffect(() => dialog.current?.showModal(), []);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const realWeather = usePlatformStore((s) => s.settings[id]?.realWeather);
  const realPlace = usePlatformStore((s) => s.settings[id]?.realPlace ?? true);
  const next = useMemo(() => toSpec(draft, id, spec, first), [draft, id, spec, first]);
  const problem = fieldProblem(next);
  const layout = useMemo(
    () =>
      fieldProblem(next)
        ? null
        : buildField(next, {
            climate: realWeather ? knownClimate(next) : undefined,
            around: realPlace ? knownSurroundings(next) : undefined,
          }),
    [next, realWeather, realPlace],
  );
  const { corners } = draft;
  const setCorners = (list: LngLat[] | null) =>
    setDraft((d) => {
      if (!list?.length) return { ...d, corners: list };
      const at = centerOf(list);
      return { ...d, corners: list, lat: at.lat.toFixed(5), lng: at.lng.toFixed(5) };
    });
  const typed = { lat: Number.parseFloat(draft.lat), lng: Number.parseFloat(draft.lng) };
  const place = Math.abs(typed.lat) <= 65 && Math.abs(typed.lng) <= 180 ? typed : null;
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone');
    return all.includes(draft.timeZone) ? all : [draft.timeZone, ...all];
  }, [draft.timeZone]);

  const locate = () => {
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setDraft((d) => d.corners?.length ? d : ({
          ...d,
          lat: coords.latitude.toFixed(5),
          lng: coords.longitude.toFixed(5),
        }));
        setLocating('idle');
      },
      () => setLocating('failed'),
      { timeout: 15_000 },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (problem) return;
    saveField(next);
    onClose();
    onSaved?.();
  };

  const placed = draft.lat.trim() !== '' && draft.lng.trim() !== '';
  const setCrops = (lines: CropLine[]) =>
    setDraft((d) => ({
      ...d,
      crops: lines.map(([c]) => c),
      plantingDays: lines.map(([, p]) => p),
      laterCrops: lines.map(([, , l]) => l),
    }));
  const cropLines = draft.crops.map((c, i): CropLine => [c, draft.plantingDays[i], draft.laterCrops[i]]);

  const range = ([min, max]: readonly [number, number]) => ({ min, max });

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="field-dialog-title"
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(38rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-edge bg-paper p-0 text-ink shadow-panel backdrop:bg-black/65"
    >
      <form onSubmit={submit} className="space-y-4 p-5">
        <h2 id="field-dialog-title" className="text-lg font-semibold">
          {spec ? `Edit ${spec.name}` : 'Add a field'}
        </h2>
        {layout ? (
          <Plan layout={layout} />
        ) : (
          // As tall as the plan, so the map below stays still while someone draws on it.
          <div>
            <p className="grid h-40 place-items-center rounded bg-mist px-4 text-center text-slate">
              The plan appears here when the shape is finished.
            </p>
            <p className="mt-1.5 text-sm" aria-hidden="true">&nbsp;</p>
          </div>
        )}

        <Label text="Field name">
          <input
            required
            autoFocus
            maxLength={60}
            pattern=".*\S.*"
            title="Give the field a name"
            value={draft.name}
            onChange={(e) => set('name', e.target.value)}
            className={input}
          />
        </Label>

        <fieldset className="grid grid-cols-2 gap-x-4 gap-y-3">
          <legend className="mb-1 font-medium">Where it is</legend>
          <Label text="Latitude (north is plus)">
            <input
              required
              type="number"
              step="any"
              {...range(LIMITS.latitude)}
              readOnly={!!corners?.length}
              value={draft.lat}
              onChange={(e) => set('lat', e.target.value)}
              className={input}
            />
          </Label>
          <Label text="Longitude (east is plus)">
            <input
              required
              type="number"
              step="any"
              {...range(LIMITS.longitude)}
              readOnly={!!corners?.length}
              value={draft.lng}
              onChange={(e) => set('lng', e.target.value)}
              className={input}
            />
          </Label>
          <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={locate}
              disabled={locating === 'busy' || !!corners?.length}
              className={quietButton}
            >
              {locating === 'busy' ? 'Finding you' : 'Use where I am now'}
            </button>
            <p role="status" className="text-sm text-alert">
              {locating === 'failed' &&
                'Your browser did not share a location. Type the numbers instead.'}
            </p>
          </div>
          <div className="col-span-2">
            <Label text="Time zone">
              <select
                translate="no"
                value={draft.timeZone}
                onChange={(e) => set('timeZone', e.target.value)}
                className={input}
              >
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </Label>
            {place && clockError(draft.timeZone, place.lng) > 3.5 && (
              <p role="status" className="mt-1 text-sm text-alert">
                This time zone does not fit the place, so the sun would rise at the wrong hour. Choose the
                time zone of the field.
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 font-medium">Its shape</legend>
          <Choices
            label="Shape"
            value={corners ? 'drawn' : 'rectangle'}
            options={[
              { value: 'rectangle', label: 'Rectangle' },
              { value: 'drawn', label: 'Draw it on the map' },
            ]}
            onChange={(to) => {
              if (to === 'rectangle') setCorners(null);
              else if (!corners) setCorners([]);
            }}
          />
          {corners && (
            <>
              <p className="text-sm text-slate">
                Find your field, then click its corners one after the other. Drag a corner to move it. The
                field can be up to 2.5 hectares. The map pictures come from OpenStreetMap over the internet.
              </p>
              <Suspense fallback={<p className="grid h-80 place-items-center rounded bg-mist">Loading the map</p>}>
                <ShapeMap corners={corners} center={place} onChange={setCorners} />
              </Suspense>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!corners.length}
                  onClick={() => setCorners(corners.slice(0, -1))}
                  className={quietButton}
                >
                  Take back the last corner
                </button>
                <button
                  type="button"
                  disabled={!corners.length}
                  onClick={() => setCorners([])}
                  className={quietButton}
                >
                  Start again
                </button>
              </div>
              {problem && (
                <p role="status" className={`text-sm ${corners.length > 2 ? 'font-medium text-alert' : 'text-slate'}`}>
                  {problem}
                </p>
              )}
            </>
          )}
        </fieldset>

        <fieldset className={`grid grid-cols-1 gap-x-4 gap-y-3 sm:items-end ${corners ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          <legend className="mb-1 font-medium">Solar panels</legend>
          {!corners && (
            <Label text="Rows on each side">
              <input
                required
                type="number"
                step={1}
                {...range(LIMITS.rowsPerSide)}
                value={draft.rowsPerSide}
                onChange={(e) => set('rowsPerSide', e.target.value)}
                className={input}
              />
            </Label>
          )}
          <Label text="Row spacing, metres">
            <input
              required
              type="number"
              step={0.1}
              {...range(LIMITS.rowSpacing)}
              value={draft.rowSpacing}
              onChange={(e) => set('rowSpacing', e.target.value)}
              className={input}
            />
          </Label>
          <Label text="Panel height, metres">
            <input
              required
              type="number"
              step={0.1}
              {...range(LIMITS.panelHeight)}
              value={draft.panelHeight}
              onChange={(e) => set('panelHeight', e.target.value)}
              className={input}
            />
          </Label>
          <p className="text-sm text-slate sm:col-span-full">
            {spec?.rows && !next.rows
              ? 'You changed the ground or the spacing, so the rows start again in even lines. Your own changes to single rows will be gone.'
              : 'You can change every single row, and choose the kind of panel, later in the field itself.'}
          </p>
        </fieldset>

        <fieldset>
          <legend className="mb-1 font-medium">Crops under the panels, and when to plant them</legend>
          <ol className="space-y-2">
            {cropLines.map(([crop, planted, later], i) => {
              const zone = layout && zoneOfLine(layout, i);
              const best = zone
                ? planCrops([crop, ...(zone.later ?? []).map((l) => l.plant)], spotOf(layout, zone)).days[0]
                : null;
              const change = (line: CropLine) =>
                setCrops(cropLines.map((old, j) => (j === i ? line : old)));
              return (
                // The order is the identity here: each line is a place in the field.
                <li key={i}>
                  <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <select
                      aria-label={`Crop ${i + 1}`}
                      value={crop}
                      onChange={(e) => change([e.target.value as CropKind, planted, later])}
                      className={`min-w-0 basis-full px-2.5 py-2 sm:flex-1 sm:basis-0 ${inputBox}`}
                    >
                      {CROP_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {CROPS[k].crop}
                        </option>
                      ))}
                    </select>
                    <PlantingSelect
                      label={`Planting day for crop ${i + 1}`}
                      value={planted}
                      best={best}
                      onChange={(day) => change([crop, day, later])}
                      className={`min-w-0 flex-1 px-2.5 py-2 ${inputBox}`}
                    />
                    <button
                      type="button"
                      disabled={draft.crops.length <= LIMITS.crops[0]}
                      onClick={() => setCrops(cropLines.filter((_, j) => j !== i))}
                      className={quietButton}
                    >
                      Remove<span className="sr-only"> crop {i + 1}</span>
                    </button>
                  </div>
                  {placed && layout && <CropOutlook line={i} layout={layout} />}
                  <div className="mt-2 mb-4 border-l-2 border-line pl-3">
                    <LaterCrops
                      value={later}
                      zone={zone || undefined}
                      layout={layout}
                      onChange={(next) => change([crop, planted, next])}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
          {!placed && (
            <p className="mt-2 text-sm text-slate">
              Fill in where the field is to see if these crops get enough light there.
            </p>
          )}
          <button
            type="button"
            disabled={draft.crops.length >= LIMITS.crops[1]}
            onClick={() => {
              const next = CROP_KINDS.find((k) => !draft.crops.includes(k)) ?? CROP_KINDS[0];
              setCrops([...cropLines, [next, '', []]]);
            }}
            className={`mt-2 ${quietButton}`}
          >
            Add a crop
          </button>
        </fieldset>

        <p className="text-sm text-slate">
          The sun, shade and growth are worked out for this place with simple formulas. The sensor
          readings are simulated.
        </p>

        {removing && spec ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <p className="mr-auto font-medium">Remove {spec.name}? This cannot be undone.</p>
            <button
              type="button"
              onClick={() => setRemoving(false)}
              className="rounded px-3 py-2 font-medium hover:bg-mist"
            >
              Keep field
            </button>
            <button
              type="button"
              onClick={() => {
                removeField(spec.id);
                onClose();
              }}
              className="rounded-md bg-alert px-4 py-2 font-medium text-on-accent"
            >
              Remove field
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {spec && (
              <button
                type="button"
                onClick={() => setRemoving(true)}
                className="rounded px-3 py-2 font-medium text-alert hover:bg-mist"
              >
                Remove field
              </button>
            )}
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="ml-auto rounded px-3 py-2 font-medium hover:bg-mist"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!!problem}
              className={mainButton}
            >
              {spec ? 'Save changes' : 'Add field'}
            </button>
          </div>
        )}
      </form>
    </dialog>
  );
}
