import { LocateFixed, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { lostToHouses, openSpot, spotOf } from '../data/cropLight';
import { laterCropsOf } from '../data/design';
import { adviceFor } from '../data/growthAdvice';
import {
  dayNumber,
  formatDay,
  growSeason,
  harvestOf,
  nextPlanting,
  planCrops,
  seasonOn,
} from '../data/growthModel';
import { groundToLngLat } from '../geo/projection';
import { dailyLight } from '../geo/shadeModel';
import { rectArea } from '../geo/shapes';
import { siteClock } from '../geo/sunPosition';
import { useControls } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropZone, PanelRow, SensorNode, Status, TelemetryFrame } from '../types/platform';
import { LaterCrops } from './LaterCrops';
import { machinePart, SensorTrouble } from './MachineDetails';
import { PlantingSelect } from './PlantingSelect';
import { PanelDetails } from './PanelDetails';
import { Choices, inputBox, mainButton, quietButton, Readings, StatusLine } from './Readings';
import { RowEditor } from './RowEditor';
import { SeasonShape } from './SeasonShape';

const useLayout = () => usePlatformStore((s) => s.layout);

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
        <span className="font-mono text-sm">{props.text}</span>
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

/** Where the crop is between planting and harvest, and whether it gets what it needs. */
function Growth({ beds, zone, frame, date }: { beds: CropZone; zone: CropZone; frame: TelemetryFrame; date: string }) {
  const layout = useLayout();
  const { setPlantingDay, setLaterCrops } = usePlatformStore.getState();
  const later = laterCropsOf(layout)[beds.planting] ?? [];
  const spot = spotOf(layout, zone);
  const { growth } = frame.zones[zone.id];
  const today = dayNumber(date);
  const season = seasonOn(zone, today, spot);
  const advice = adviceFor(zone, season, layout);
  const next = nextPlanting(beds, today);
  const span = season.end - season.planted;
  const at = Math.min(1, (today - season.planted + 0.5) / span);
  const open = harvestOf(growSeason(zone.plant, openSpot(spot), season.planted));

  return (
    <>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-base leading-snug font-medium">{growth.stage}</p>
          {growth.standing && (
            <p className="shrink-0 text-sm text-slate tabular-nums">Day {growth.day}</p>
          )}
        </div>
        {growth.standing ? (
          <>
            <div className="relative mt-2 h-10 rounded-sm bg-well">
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
            The beds are bare. {next.crop} {next.crop.endsWith('s') ? 'come' : 'comes'} next, on {formatDay(next.day)}.
          </p>
        )}
      </div>
      <StatusLine status={advice.status}>{advice.text}</StatusLine>
      {spot.covered > 0 && open > 0 && season.ready !== null && (
        <Readings
          rows={[['Harvest compared with open field', `${Math.round((harvestOf(season) / open) * 100)}%`]]}
        />
      )}
      <label className="flex items-center justify-between gap-3">
        <span className="shrink-0 text-slate">{later.length ? `Plant ${beds.crop.toLowerCase()} on` : 'Plant on'}</span>
        <PlantingSelect
          label={`Planting day for ${beds.crop.toLowerCase()}`}
          value={beds.plantedAtBest ? '' : beds.planted}
          best={planCrops([beds.plant, ...(beds.later ?? []).map((l) => l.plant)], spot).days[0]}
          onChange={(day) => setPlantingDay(beds.planting, day)}
          className={`min-w-0 px-2 py-1.5 ${inputBox}`}
        />
      </label>
      <LaterCrops value={later} zone={beds} layout={layout} onChange={(crops) => setLaterCrops(beds.planting, crops)} />
    </>
  );
}

function ZoneDetails({ beds, frame }: { beds: CropZone; frame: TelemetryFrame }) {
  const layout = useLayout();
  const zone = frame.zones[beds.id].now;
  const { date } = siteClock(frame.time, layout.site.timeZone);
  const light = useMemo(() => dailyLight(date, layout), [date, layout]);
  const reading = frame.zones[zone.id];
  const share = light.zoneShare[zone.id];
  const mol = light.openMol * share;
  const spot = spotOf(layout, zone);
  const area = Math.round(zone.strips.reduce((sum, s) => sum + rectArea(s), 0));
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
      <Growth beds={beds} zone={zone} frame={frame} date={date} />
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
          ...(spot.open
            ? [['Light kept away by houses', `${Math.round(lostToHouses(dayNumber(date), spot) * 100)}%`] as [string, string]]
            : []),
          ['Light right now', `${Math.round(reading.par).toLocaleString('en')} µmol/m²/s`],
          ['Plant health (NDVI)', reading.growth.ndvi.toFixed(2)],
          ['Area', `${area.toLocaleString('en')} m²`],
        ]}
      />
    </>
  );
}

function SensorDetails({ sensor, frame }: { sensor: SensorNode; frame: TelemetryFrame }) {
  const layout = useLayout();
  const reading = frame.sensors[sensor.id];
  const off = usePlatformStore((s) => s.running.sensorsOff.includes(sensor.id));
  const broken = useControls().troubles.some((t) => t.target === sensor.id);
  const openTool = usePlatformStore((s) => s.openTool);
  const at = groundToLngLat(sensor.position, layout.site.origin);
  const message: Record<Status, string> = {
    nominal: 'Working normally.',
    warning: 'Working, but the soil here is outside the range this crop likes.',
    offline: 'Not sending readings. Its battery is empty, so replace it.',
  };
  const rows: [string, string][] = [];
  if (sensor.online && !off) {
    rows.push(['Reading', reading.display]);
    if (sensor.kind === 'weather') rows.push(['Humidity', `${Math.round(frame.humidityPct)}%`]);
  }
  rows.push(['Battery', `${sensor.batteryPct}%`]);
  rows.push(['Position', `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`]);
  return (
    <>
      {broken ? <SensorTrouble id={sensor.id} /> : <StatusLine status={reading.status}>{off ? 'Turned off on the Control page.' : message[reading.status]}</StatusLine>}
      <Readings rows={rows} />
      <button type="button" onClick={() => openTool('control')} className={`w-full ${quietButton}`}>Open the Control page</button>
    </>
  );
}

/** One panel, or the row it belongs to. */
function RowDetails({ row, panel, frame }: { row: PanelRow; panel?: number; frame: TelemetryFrame }) {
  const selectEntity = usePlatformStore((s) => s.selectEntity);
  return (
    <>
      <Choices
        label="Show"
        value={panel ? 'panel' : 'row'}
        options={[
          { value: 'panel', label: 'One panel' },
          { value: 'row', label: 'Whole row' },
        ]}
        onChange={(to) => selectEntity('panel', row.id, to === 'panel' ? (panel ?? 1) : undefined)}
      />
      {panel ? <PanelDetails row={row} panel={panel} frame={frame} /> : <RowEditor row={row} frame={frame} />}
    </>
  );
}

export function InspectorDrawer() {
  const { layout, selectedEntity, telemetry, tool, walking, clearSelection, focusSelection } =
    usePlatformStore();
  const { type, id } = selectedEntity;
  const c = useControls();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearSelection]);

  if (tool || walking) return null;
  if (!type || !telemetry) {
    return (
      <p className="pointer-events-none absolute top-3 right-26 hidden max-w-64 rounded-md border border-edge bg-paper/95 px-3 py-2 text-sm shadow-panel md:block">
        Click a crop, a sensor or a camera to see more about it. Click a solar panel to see how it works, or to change its row.
      </p>
    );
  }

  const row = type === 'panel' && layout.rows.find((r) => r.id === id);
  const zone = type === 'crop_zone' && layout.zones.find((z) => z.id === id);
  const sensor = type === 'sensor' && layout.sensors.find((s) => s.id === id);
  const machine = machinePart(type, id, c, layout);
  const item = row || zone || sensor || machine;
  if (!item) return null;

  return (
    <aside
      aria-label="Details"
      className="fixed inset-x-2 bottom-2 z-10 max-h-[58dvh] overflow-y-auto rounded-md border border-edge bg-paper shadow-panel md:absolute md:inset-x-auto md:top-3 md:right-26 md:bottom-auto md:z-auto md:max-h-[calc(100%-1.5rem)] md:w-80"
    >
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-2.5">
        <h2 className="mt-1 text-base leading-snug font-semibold">{zone ? telemetry.zones[zone.id].now.name : item.name}</h2>
        <button
          type="button"
          onClick={clearSelection}
          aria-label="Close details"
          className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded hover:bg-mist"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>
      <div className="space-y-3 px-4 pt-3 pb-4">
        {row && <RowDetails row={row} panel={selectedEntity.panel} frame={telemetry} />}
        {zone && <ZoneDetails beds={zone} frame={telemetry} />}
        {sensor && <SensorDetails sensor={sensor} frame={telemetry} />}
        {machine && <div key={`${type} ${id}`} className="space-y-3">{machine.body}</div>}
        <button
          type="button"
          onClick={focusSelection}
          className={`flex w-full items-center justify-center gap-2 ${mainButton}`}
        >
          <LocateFixed className="size-4" aria-hidden="true" />
          Zoom in here
        </button>
      </div>
    </aside>
  );
}
