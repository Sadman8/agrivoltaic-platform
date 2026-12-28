import { gapsBeside, ROW_LIMITS, setupOf } from '../data/panels';
import { addRowLike, changeRow, likeThisRow, nudgeRow, removeRow } from '../data/rowEdits';
import { yearlyPower } from '../data/solarYield';
import { usePlatformStore } from '../store/usePlatformStore';
import type { PanelRow, TelemetryFrame } from '../types/platform';
import { quietButton, Readings, Slider, StatusLine } from './Readings';

function tiltText(deg: number): string {
  if (Math.abs(deg) < 1) return 'Flat';
  return `${Math.abs(deg).toFixed(0)}° to the ${deg > 0 ? 'east' : 'west'}`;
}

const MOVES: { label: string; dx: number; dz: number; path: string; place: string }[] = [
  { label: 'north', dx: 0, dz: -1, path: 'M6 10V2M2.5 5.5L6 2l3.5 3.5', place: 'col-start-2 row-start-1' },
  { label: 'west', dx: -1, dz: 0, path: 'M10 6H2M5.5 2.5L2 6l3.5 3.5', place: 'col-start-1 row-start-2' },
  { label: 'east', dx: 1, dz: 0, path: 'M2 6h8M6.5 2.5L10 6l-3.5 3.5', place: 'col-start-3 row-start-2' },
  { label: 'south', dx: 0, dz: 1, path: 'M6 2v8M2.5 6.5L6 10l3.5-3.5', place: 'col-start-2 row-start-2' },
];

const metres = (v: number) => `${Number(v.toFixed(1))} m`;

/** Place of the row between its neighbours, with buttons that move it half a metre at a time. */
function Place({ row }: { row: PanelRow }) {
  const layout = usePlatformStore((s) => s.layout);
  const { west, east } = gapsBeside(setupOf(row), layout.rows.map(setupOf));
  const gap = (name: string, m: number | null) => (
    <p>
      <span className="text-slate">{name}</span>{' '}
      <span className="font-medium tabular-nums">{m === null ? 'no row' : metres(m)}</span>
    </p>
  );
  return (
    <div>
      <p className="text-slate">Place</p>
      <div className="mt-1 flex items-center gap-4">
        <div role="group" aria-label="Move this row" className="grid grid-cols-3 gap-1">
          {MOVES.map(({ label, dx, dz, path, place }) => (
            <button
              key={label}
              type="button"
              onClick={() => nudgeRow(row.id, dx, dz)}
              aria-label={`Move half a metre ${label}`}
              title={`Half a metre ${label}`}
              className={`grid size-9 place-items-center rounded border border-line bg-white hover:bg-mist ${place}`}
            >
              <svg viewBox="0 0 12 12" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d={path} />
              </svg>
            </button>
          ))}
        </div>
        <div className="min-w-0 text-sm">
          {gap('Next row west', west)}
          {gap('Next row east', east)}
        </div>
      </div>
      <p className="mt-1.5 text-sm text-slate">You can also drag the row in the field or on the map.</p>
    </div>
  );
}

/** Readings of one panel row, and everything about it that can be changed. */
export function RowEditor({ row, frame }: { row: PanelRow; frame: TelemetryFrame }) {
  const layout = usePlatformStore((s) => s.layout);
  const problem = usePlatformStore((s) => s.rowProblem);
  const { id, height, bays, tilt } = row;
  const weak = row.health < 0.85;
  const follows = tilt === 'sun';
  const kwh = yearlyPower(layout).rows[id] * (weak ? row.health / 0.97 : 1);
  const now = frame.rowTiltDeg[id] ?? 0;

  return (
    <>
      <StatusLine status={weak ? 'warning' : 'nominal'}>
        {weak
          ? `Making about ${Math.round((1 - row.health) * 100)}% less power than it should. Check the wiring and clean the glass on this row.`
          : 'Making the power it should.'}
      </StatusLine>
      <Readings
        rows={[
          ['Power now', `${(frame.rowKw[id] ?? 0).toFixed(1)} of ${row.ratedKw.toFixed(1)} kW`],
          ['Power in a year', `about ${Math.round(kwh / 100) / 10} MWh`],
          ['Tilt now', tiltText(now)],
        ]}
      />

      <Slider
        label="Height above ground"
        text={metres(height)}
        value={height}
        min={ROW_LIMITS.height[0]}
        max={ROW_LIMITS.height[1]}
        step={0.1}
        onChange={(v) => changeRow(id, { height: v })}
      />
      <Slider
        label="Length"
        text={`${metres(row.length)}, ${row.moduleCount} panels`}
        value={bays}
        min={ROW_LIMITS.bays[0]}
        max={ROW_LIMITS.bays[1]}
        step={1}
        onChange={(v) => changeRow(id, { bays: v })}
      />
      <div>
        <p className="text-slate">Tilt</p>
        <div role="group" aria-label="Tilt" className="mt-1 flex rounded bg-mist p-0.5 text-sm">
          {[
            { on: follows, label: 'Follows the sun', set: () => changeRow(id, { tilt: 'sun' }) },
            { on: !follows, label: 'Fixed', set: () => follows && changeRow(id, { tilt: Math.round(now / 5) * 5 }) },
          ].map(({ on, label, set }) => (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={set}
              className={`flex-1 rounded px-2.5 py-1 font-medium ${on ? 'bg-ink text-white' : 'hover:bg-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {!follows && (
          <div className="mt-2">
            <Slider
              label="Fixed at"
              text={tiltText(tilt)}
              value={tilt}
              min={ROW_LIMITS.tilt[0]}
              max={ROW_LIMITS.tilt[1]}
              step={5}
              onChange={(v) => changeRow(id, { tilt: v })}
            />
          </div>
        )}
      </div>
      <Place row={row} />
      <p role="status" className="font-medium text-alert empty:hidden">
        {problem}
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => addRowLike(id)} className={quietButton}>
          Add a row like this
        </button>
        <button type="button" onClick={() => removeRow(id)} className={`${quietButton} text-alert`}>
          Remove this row
        </button>
        <button type="button" onClick={() => likeThisRow(id)} className={quietButton}>
          Give all rows this height and tilt
        </button>
      </div>
    </>
  );
}
