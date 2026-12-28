import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { buildField, CROP_KINDS, CROPS, LIMITS } from '../data/fieldBuilder';
import { COLORS } from '../maps/layerSync';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropKind, FieldSpec, GroundRect, SiteLayout } from '../types/platform';

/** Number boxes hold text while someone types, so half-typed numbers are not thrown away. */
interface Draft {
  name: string;
  lat: string;
  lng: string;
  timeZone: string;
  rowsPerSide: string;
  rowSpacing: string;
  panelHeight: string;
  crops: CropKind[];
}

const input = 'mt-1 w-full rounded border border-line bg-white px-2.5 py-2';

function toDraft(spec: FieldSpec | null): Draft {
  return {
    name: spec?.name ?? '',
    lat: spec ? String(spec.lat) : '',
    lng: spec ? String(spec.lng) : '',
    timeZone: spec?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    rowsPerSide: String(spec?.rowsPerSide ?? 8),
    rowSpacing: String(spec?.rowSpacing ?? 8.5),
    panelHeight: String(spec?.panelHeight ?? 3.6),
    crops: spec?.crops ?? ['lettuce', 'potato'],
  };
}

/** Reads a number and keeps it inside its limits; the form itself reports what is out of range. */
function number(text: string, [low, high]: readonly [number, number], fallback: number): number {
  const n = Number.parseFloat(text);
  return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : fallback;
}

function toSpec(draft: Draft, id: string): FieldSpec {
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

/** The field from above, redrawn as the form changes. */
function Plan({ layout }: { layout: SiteLayout }) {
  const { boundary: b, road, yard } = layout.site;
  const rect = (r: GroundRect) => ({
    x: r.minX,
    y: r.minZ,
    width: r.maxX - r.minX,
    height: r.maxZ - r.minZ,
  });
  const { width, length } = layout.tracker;
  const kw = Math.round(layout.rows.reduce((sum, r) => sum + r.ratedKw, 0));
  const hectares = ((b.maxX - b.minX) * (b.maxZ - b.minZ)) / 10_000;
  return (
    <figure>
      <svg
        viewBox={`${b.minX - 2} ${b.minZ - 2} ${b.maxX - b.minX + 4} ${b.maxZ - b.minZ + 4}`}
        className="h-40 w-full rounded bg-[#93a666]"
        role="img"
        aria-label="Plan of the field from above, north at the top"
      >
        <rect {...rect(b)} fill="none" stroke={COLORS.boundary} strokeWidth="0.8" strokeDasharray="3 2" />
        <rect {...rect(road)} fill={COLORS.road} />
        <rect {...rect(yard)} fill={COLORS.road} />
        {layout.zones.map((z) => (
          <rect key={z.id} {...rect(z.bounds)} fill={z.color} stroke="#fff" strokeWidth="0.4" />
        ))}
        {layout.rows.map(({ id, center }) => (
          <rect
            key={id}
            x={center.x - width / 2}
            y={center.z - length / 2}
            width={width}
            height={length}
            fill={COLORS.panel}
            opacity="0.85"
          />
        ))}
      </svg>
      <figcaption className="mt-1.5 text-sm text-slate tabular-nums">
        {layout.rows.length} panel rows, up to {kw.toLocaleString('en')} kW, on {hectares.toFixed(1)}{' '}
        hectares
      </figcaption>
    </figure>
  );
}

export function FieldDialog({ spec, onClose }: { spec: FieldSpec | null; onClose: () => void }) {
  const { saveField, removeField } = usePlatformStore();
  const [draft, setDraft] = useState(() => toDraft(spec));
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [removing, setRemoving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => spec?.id ?? crypto.randomUUID());

  useEffect(() => dialog.current?.showModal(), []);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const layout = useMemo(() => buildField(toSpec(draft, id)), [draft, id]);
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone');
    return all.includes(draft.timeZone) ? all : [draft.timeZone, ...all];
  }, [draft.timeZone]);

  const locate = () => {
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setDraft((d) => ({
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
    saveField(toSpec(draft, id));
    onClose();
  };

  const range = ([min, max]: readonly [number, number]) => ({ min, max });

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="field-dialog-title"
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(34rem,calc(100vw-1.5rem))] overflow-y-auto rounded-md bg-paper p-0 text-ink shadow-panel backdrop:bg-ink/55"
    >
      <form onSubmit={submit} className="space-y-4 p-5">
        <h2 id="field-dialog-title" className="font-condensed text-2xl font-semibold">
          {spec ? `Edit ${spec.name}` : 'Add a field'}
        </h2>
        <Plan layout={layout} />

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
              value={draft.lng}
              onChange={(e) => set('lng', e.target.value)}
              className={input}
            />
          </Label>
          <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={locate}
              disabled={locating === 'busy'}
              className="rounded border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-mist disabled:opacity-60"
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
          </div>
        </fieldset>

        <fieldset className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3 sm:items-end">
          <legend className="mb-1 font-medium">Solar panels</legend>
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
        </fieldset>

        <fieldset>
          <legend className="mb-1 font-medium">Crops under the panels</legend>
          <ol className="space-y-2">
            {draft.crops.map((crop, i) => (
              // The order is the identity here: each line is a place in the field.
              <li key={i} className="flex gap-2">
                <select
                  aria-label={`Crop ${i + 1}`}
                  value={crop}
                  onChange={(e) => {
                    const next = e.target.value as CropKind;
                    set('crops', draft.crops.map((c, j) => (j === i ? next : c)));
                  }}
                  className="min-w-0 flex-1 rounded border border-line bg-white px-2.5 py-2"
                >
                  {CROP_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {CROPS[k].crop}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={draft.crops.length <= LIMITS.crops[0]}
                  onClick={() => set('crops', draft.crops.filter((_, j) => j !== i))}
                  className="rounded border border-line bg-white px-3 text-sm hover:bg-mist disabled:opacity-40"
                >
                  Remove<span className="sr-only"> crop {i + 1}</span>
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            disabled={draft.crops.length >= LIMITS.crops[1]}
            onClick={() => {
              const next = CROP_KINDS.find((k) => !draft.crops.includes(k)) ?? CROP_KINDS[0];
              set('crops', [...draft.crops, next]);
            }}
            className="mt-2 rounded border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-mist disabled:opacity-40"
          >
            Add a crop
          </button>
        </fieldset>

        <p className="text-sm text-slate">
          The sun and shade are worked out for this place. The sensor readings are simulated.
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
              className="rounded bg-alert px-4 py-2 font-medium text-white"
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
            <button type="submit" className="rounded bg-ink px-4 py-2 font-medium text-white hover:bg-cell">
              {spec ? 'Save changes' : 'Add field'}
            </button>
          </div>
        )}
      </form>
    </dialog>
  );
}
