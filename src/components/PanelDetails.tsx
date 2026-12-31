import { facing } from '../geo/rowShape';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { conditionsOf, FAULT_ADVICE, FAULT_NAMES, isEast, type PanelFault, panelPlace } from '../data/panelHealth';
import { panelNow, rowDay } from '../data/panelNow';
import { isSample } from '../data/siteApi';
import { groundToLngLat } from '../geo/projection';
import { siteClock } from '../geo/sunPosition';
import { usePlatformStore } from '../store/usePlatformStore';
import type { PanelRow, SiteLayout, TelemetryFrame } from '../types/platform';
import { inputBox, Readings, StatusLine } from './Readings';

/** Fill, and a mark for people who cannot tell the colours apart. */
const LOOKS: Record<PanelFault, { fill: string; mark: string }> = {
  none: { fill: 'bg-chart', mark: '' },
  dirty: { fill: 'bg-sun', mark: '~' },
  hot: { fill: 'bg-alert', mark: '!' },
  off: { fill: 'bg-well ring-1 ring-alert ring-inset', mark: '×' },
};

/** The row from above, turned on its side: north on the left, one small box for each panel. */
export function PanelGrid(props: {
  siteId: string;
  row: PanelRow;
  washed?: boolean;
  chosen: number | null;
  onChoose: (panel: number) => void;
}) {
  const list = conditionsOf(props.siteId, props.row, props.washed);
  const found = (['dirty', 'hot', 'off'] as const).filter((f) => list.some((p) => p.fault === f));
  const line = (side: 1 | 2) => (
    <div className="flex gap-px">
      {Array.from({ length: props.row.bays }, (_, bay) => {
        const n = bay * 2 + side;
        const { fault } = list[n - 1];
        const { fill, mark } = LOOKS[fault];
        return (
          <button
            key={n}
            type="button"
            // The number box above does the same for the keyboard, without 68 stops on the way.
            tabIndex={-1}
            aria-label={`Panel ${n}: ${FAULT_NAMES[fault].toLowerCase()}`}
            title={`Panel ${n}: ${FAULT_NAMES[fault].toLowerCase()}`}
            onClick={() => props.onChoose(n)}
            className={`grid h-6 min-w-0 flex-1 place-items-center rounded-[1px] text-[10px] leading-none font-bold ${fill} ${
              fault === 'off' ? 'text-alert' : 'text-on-accent'
            } ${props.chosen === n ? 'relative z-10 outline-2 outline-ink' : 'hover:brightness-125'}`}
          >
            {mark}
          </button>
        );
      })}
    </div>
  );
  return (
    <div>
      <div className="flex justify-between text-xs text-slate">
        <span>North</span>
        <span>South</span>
      </div>
      <div className="mt-1 space-y-px" role="group" aria-label="Panels of this row, west side above, east side below">
        {line(1)}
        {line(2)}
      </div>
      {found.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate">
          {found.map((f) => (
            <li key={f} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`grid size-3.5 place-items-center rounded-[1px] text-[10px] leading-none font-bold ${LOOKS[f].fill} ${
                  f === 'off' ? 'text-alert' : 'text-on-accent'
                }`}
              >
                {LOOKS[f].mark}
              </span>
              {FAULT_NAMES[f]}: {list.filter((p) => p.fault === f).length}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PanelPicker({ count, value, onChange }: { count: number; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const step = (by: number) => onChange(((value - 1 + by + count) % count) + 1);
  const arrow = 'grid size-8 place-items-center rounded-md border border-edge bg-raise hover:border-accent';
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Panel before this one" onClick={() => step(-1)} className={arrow}>
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <label className="flex items-center gap-2">
        <span className="text-slate">Panel</span>
        <input
          inputMode="numeric"
          value={text ?? String(value)}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= 1 && n <= count) onChange(n);
          }}
          onBlur={() => setText(null)}
          className={`w-14 px-2 py-1 text-center font-mono text-sm ${inputBox}`}
        />
        <span className="text-slate">of {count}</span>
      </label>
      <button type="button" aria-label="Panel after this one" onClick={() => step(1)} className={arrow}>
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The crop that grows below a panel. */
function cropBelow(layout: SiteLayout, x: number, z: number): string {
  const zone = layout.zones.find((c) =>
    c.strips.some((s) => x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ),
  );
  return zone?.crop ?? 'A path';
}

/** Everything about one single panel. */
export function PanelDetails({ row, panel, frame }: { row: PanelRow; panel: number; frame: TelemetryFrame }) {
  const layout = usePlatformStore((s) => s.layout);
  const running = usePlatformStore((s) => s.running);
  const selectEntity = usePlatformStore((s) => s.selectEntity);
  const { site } = layout;
  const washed = running.washed.includes(row.id);
  const part = !!running.parts[row.id]?.includes(Math.floor((panel - 1) / 2));
  const off = running.off.includes(row.id) || part;
  const wet = running.wet.includes(row.id);
  const list = conditionsOf(site.id, row, washed);
  const n = Math.min(panel, row.moduleCount);
  const { fault, health } = list[n - 1];
  const now = panelNow(frame.time, layout, running, row.id, n);
  const { date } = siteClock(frame.time, site.timeZone);
  const today = rowDay(date, layout, running)[row.id] * (row.ratedKw / row.moduleCount) * health * (off ? 0 : 1 - (running.dust[row.id] ?? 0));
  const at = panelPlace(row, n, layout.tracker.width);
  const place = groundToLngLat(at, site.origin);
  const tilt = frame.rowTiltDeg[row.id] ?? 0;
  const choose = (p: number) => selectEntity('panel', row.id, p);

  return (
    <>
      <PanelPicker count={row.moduleCount} value={n} onChange={choose} />
      <PanelGrid siteId={site.id} row={row} washed={washed} chosen={n} onChoose={choose} />
      {off && <p className="text-alert">{wet ? 'This row is being washed, so it is off.' : part ? 'This panel is in an area that you turned off.' : 'This row is turned off on the Control page.'}</p>}
      <StatusLine status={fault === 'none' ? 'nominal' : fault === 'off' ? 'offline' : 'warning'}>
        {FAULT_ADVICE[fault]}
      </StatusLine>
      <Readings
        rows={[
          ['Power now', `${Math.round(now.watts)} of ${Math.round((row.ratedKw / row.moduleCount) * 1000)} W`],
          ['Power this whole day', `${today.toFixed(2)} kWh`],
          ['Dust on the glass', `${((running.dust[row.id] ?? 0) * 100).toFixed(1)}% less power`],
          ['Condition', `${Math.min(100, Math.round(health * 100))}% of a new panel`],
          ['Sunlight on the glass', `${Math.round(now.light)} W/m²`],
          ['Glass in the shade', `${Math.round(now.shade * 100)}%`],
          ['Glass temperature', `${now.glassTemp.toFixed(0)} °C`],
          ['Tilt', Math.abs(tilt) < 1 ? 'Flat' : `${Math.abs(tilt).toFixed(0)}° to the ${facing(row.turn, tilt)}`],
          ['Side of the row', capital(facing(row.turn, isEast(n) ? 1 : -1))],
          ['Growing below', cropBelow(layout, at.x, at.z)],
          ['Position', `${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`],
        ]}
      />
      <p className="text-sm text-slate">
        {isSample(site.id)
          ? 'Calculated for a sample field; its faults are made up.'
          : 'Calculated from the sun and the design, not measured. A power meter on each row is needed to find real faults.'}
      </p>
    </>
  );
}
