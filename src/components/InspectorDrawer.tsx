import { useEffect, useMemo, type ReactNode } from 'react';
import { adviceFor } from '../data/growthAdvice';
import {
  bestPlanting,
  dayNumber,
  formatDay,
  growSeason,
  harvestOf,
  seasonOn,
  yearlyDay,
} from '../data/growthModel';
import { groundToLngLat } from '../geo/projection';
import { dailyLight } from '../geo/shadeModel';
import { siteClock } from '../geo/sunPosition';
import { STATUS_COLORS } from '../maps/layerSync';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropZone, PanelRow, SensorNode, Status, TelemetryFrame } from '../types/platform';
import { PlantingSelect } from './PlantingSelect';
import { SeasonShape } from './SeasonShape';

const useLayout = () => usePlatformStore((s) => s.layout);

function StatusLine({ status, children }: { status: Status; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2">
      <span
        className="mt-1.5 size-2.5 shrink-0 rounded-full"
        style={{ background: STATUS_COLORS[status] }}
      />
      {children}
    </p>
  );
}

function Readings({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-1.5">
          <dt className="text-slate">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A value on a scale, with the range the crop likes marked in green. */
function RangeBar(props: {
  label: string;
  value: number;
  text: string;
  good: [number, number];
  max: number;
  unit: string;
}) {
  const at = (v: number) => `${Math.max(0, Math.min(100, (v / props.max) * 100))}%`;
  const [low, high] = props.good;
  return (
    <div>
      <div className="flex justify-between">
        <span className="text-slate">{props.label}</span>
        <span className="font-medium tabular-nums">{props.text}</span>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-line">
        <span
          className="absolute h-full rounded-full bg-leaf/55"
          style={{ left: at(low), right: `calc(100% - ${at(high)})` }}
        />
        <span
          className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-ink"
          style={{ left: at(props.value) }}
        />
      </div>
      <p className="mt-1 text-sm text-slate">
        Does best between {low} and {high}{props.unit}
      </p>
    </div>
  );
}

function tiltText(deg: number): string {
  if (Math.abs(deg) < 1) return 'Flat';
  return `${Math.abs(deg).toFixed(0)}° to the ${deg > 0 ? 'east' : 'west'}`;
}

function RowDetails({ row, frame }: { row: PanelRow; frame: TelemetryFrame }) {
  const layout = useLayout();
  const weak = row.health < 0.85;
  return (
    <>
      <StatusLine status={weak ? 'warning' : 'nominal'}>
        {weak
          ? `Making about ${Math.round((1 - row.health) * 100)}% less power than it should. Check the wiring and clean the glass on this row.`
          : 'Making the power it should.'}
      </StatusLine>
      <Readings
        rows={[
          ['Power now', `${frame.rowKw[row.id].toFixed(1)} kW`],
          ['Most it can make', `${row.ratedKw.toFixed(1)} kW`],
          ['Panels in this row', String(row.moduleCount)],
          ['Panel tilt', tiltText(frame.trackerAngleDeg)],
          ['Height above ground', `${layout.tracker.hubHeight} m`],
        ]}
      />
    </>
  );
}

/** Where the crop is between planting and harvest, and whether it gets what it needs. */
function Growth({ zone, frame, date }: { zone: CropZone; frame: TelemetryFrame; date: string }) {
  const layout = useLayout();
  const setPlantingDay = usePlatformStore((s) => s.setPlantingDay);
  const place = useMemo(
    () => ({ origin: layout.site.origin, tracker: layout.tracker }),
    [layout.site.origin, layout.tracker],
  );
  const { growth } = frame.zones[zone.id];
  const today = dayNumber(date);
  const season = seasonOn(zone, today, place);
  const advice = adviceFor(zone.plant, zone.underPanels, season, place);
  const nextPlanting = yearlyDay(zone.planted, new Date(season.planted * 86_400_000).getUTCFullYear() + 1);
  const span = season.end - season.planted;
  const at = Math.min(1, (today - season.planted + 0.5) / span);
  const open = harvestOf(growSeason(zone.plant, false, season.planted, place));

  return (
    <>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-lg leading-snug font-medium">{growth.stage}</p>
          {growth.standing && (
            <p className="shrink-0 text-sm text-slate tabular-nums">Day {growth.day}</p>
          )}
        </div>
        {growth.standing ? (
          <>
            <div className="relative mt-2 h-10 rounded-sm bg-mist">
              <svg
                viewBox={`0 0 ${span} 1`}
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <SeasonShape season={season} color={zone.color} from={season.planted} />
              </svg>
              <span className="season-marker" style={{ left: `${at * 100}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-sm text-slate">
              <span>Planted {formatDay(season.planted)}</span>
              {season.ready !== null && (
                <span>
                  {today >= season.ready ? 'Ready since' : 'Ready'} {formatDay(season.ready)}
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="mt-1 text-slate">
            The beds are bare. The next planting day is {formatDay(nextPlanting)}.
          </p>
        )}
      </div>
      <StatusLine status={advice.status}>{advice.text}</StatusLine>
      {zone.underPanels && open > 0 && season.ready !== null && (
        <Readings
          rows={[['Harvest compared with open field', `${Math.round((harvestOf(season) / open) * 100)}%`]]}
        />
      )}
      <label className="flex items-center justify-between gap-3">
        <span className="shrink-0 text-slate">Plant on</span>
        <PlantingSelect
          label={`Planting day for ${zone.crop.toLowerCase()}`}
          value={zone.plantedAtBest ? '' : zone.planted}
          best={bestPlanting(zone.plant, place)}
          onChange={(day) => setPlantingDay(zone.planting, day)}
          className="min-w-0 rounded border border-line bg-white px-2 py-1.5"
        />
      </label>
    </>
  );
}

function ZoneDetails({ zone, frame }: { zone: CropZone; frame: TelemetryFrame }) {
  const layout = useLayout();
  const { date } = siteClock(frame.time, layout.site.timeZone);
  const light = useMemo(() => dailyLight(date, layout), [date, layout]);
  const reading = frame.zones[zone.id];
  const share = light.zoneShare[zone.id];
  const mol = light.openMol * share;
  const { minX, maxX, minZ, maxZ } = zone.bounds;
  const [low, high] = zone.moistureRange;

  const water = !reading.growth.standing
    ? 'Nothing is growing here, so there is no need to water.'
    : reading.moisturePct < low
      ? 'Soil is too dry. Water this crop.'
      : reading.moisturePct > high
        ? 'Soil is too wet. Skip the next watering.'
        : 'Soil moisture is in range.';

  return (
    <>
      <Growth zone={zone} frame={frame} date={date} />
      <hr className="border-line" />
      <StatusLine status={reading.status}>{water}</StatusLine>
      <RangeBar
        label="Soil moisture"
        value={reading.moisturePct}
        text={`${reading.moisturePct.toFixed(1)}%`}
        good={zone.moistureRange}
        max={50}
        unit="%"
      />
      <RangeBar
        label="Light over the whole day"
        value={mol}
        text={`${mol.toFixed(0)} mol/m²`}
        good={zone.dailyLightRange}
        max={65}
        unit=" mol/m²"
      />
      <Readings
        rows={[
          ['Share of open-field light', `${Math.round(share * 100)}%`],
          ['Light right now', `${Math.round(reading.par).toLocaleString('en')} µmol/m²/s`],
          ['Plant health (NDVI)', reading.growth.ndvi.toFixed(2)],
          ['Area', `${((maxX - minX) * (maxZ - minZ)).toLocaleString('en')} m²`],
        ]}
      />
    </>
  );
}

function SensorDetails({ sensor, frame }: { sensor: SensorNode; frame: TelemetryFrame }) {
  const layout = useLayout();
  const reading = frame.sensors[sensor.id];
  const at = groundToLngLat(sensor.position, layout.site.origin);
  const message: Record<Status, string> = {
    nominal: 'Working normally.',
    warning: 'Working, but the soil here is outside the range this crop likes.',
    offline: 'Not sending readings. Its battery is empty, so replace it.',
  };
  const rows: [string, string][] = [];
  if (sensor.online) {
    rows.push(['Reading', reading.display]);
    if (sensor.kind === 'weather') rows.push(['Humidity', `${Math.round(frame.humidityPct)}%`]);
  }
  rows.push(['Battery', `${sensor.batteryPct}%`]);
  rows.push(['Position', `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`]);
  return (
    <>
      <StatusLine status={reading.status}>{message[reading.status]}</StatusLine>
      <Readings rows={rows} />
    </>
  );
}

export function InspectorDrawer() {
  const { layout, selectedEntity, telemetry, clearSelection, focusSelection } = usePlatformStore();
  const { type, id } = selectedEntity;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearSelection]);

  if (!type || !telemetry) {
    return (
      <p className="pointer-events-none absolute top-3 right-3 hidden max-w-64 rounded-md bg-paper/95 px-3 py-2 text-sm shadow-panel md:block">
        Click a panel row, a crop or a sensor to see its readings.
      </p>
    );
  }

  const row = type === 'panel' && layout.rows.find((r) => r.id === id);
  const zone = type === 'crop_zone' && layout.zones.find((z) => z.id === id);
  const sensor = type === 'sensor' && layout.sensors.find((s) => s.id === id);
  const item = row || zone || sensor;
  if (!item) return null;

  return (
    <aside
      aria-label="Details"
      className="absolute inset-x-3 bottom-3 max-h-[70%] overflow-y-auto rounded-md bg-paper shadow-panel md:inset-x-auto md:top-3 md:right-3 md:bottom-auto md:max-h-[calc(100%-1.5rem)] md:w-80"
    >
      <header className="flex items-start justify-between gap-3 px-4 pt-3">
        <h2 className="font-condensed text-2xl leading-tight font-semibold">{item.name}</h2>
        <button
          type="button"
          onClick={clearSelection}
          aria-label="Close details"
          className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded hover:bg-mist"
        >
          <svg viewBox="0 0 12 12" className="size-3" stroke="currentColor" strokeWidth="2">
            <path d="M1 1l10 10M11 1L1 11" />
          </svg>
        </button>
      </header>
      <div className="space-y-3 px-4 pt-2 pb-4">
        {row && <RowDetails row={row} frame={telemetry} />}
        {zone && <ZoneDetails zone={zone} frame={telemetry} />}
        {sensor && <SensorDetails sensor={sensor} frame={telemetry} />}
        <button
          type="button"
          onClick={focusSelection}
          className="w-full rounded bg-ink px-3 py-2 font-medium text-white hover:bg-cell"
        >
          Zoom in here
        </button>
      </div>
    </aside>
  );
}
