import { spotOf } from '../data/cropLight';
import { concernFor, dayNumber, seasonOn } from '../data/growthModel';
import { siteClock } from '../geo/sunPosition';
import { usePlatformStore } from '../store/usePlatformStore';

function Figure(props: { label: string; value: string; unit: string; note: string; warn?: boolean }) {
  return (
    <div className="min-w-0 bg-paper px-3 py-2">
      <dt className="truncate text-xs text-slate">{props.label}</dt>
      <dd>
        <span className="font-mono text-xl">{props.value}</span>
        <span className="ml-1 text-xs text-slate">{props.unit}</span>
        <span
          className={`block truncate text-xs ${props.warn ? 'text-alert' : 'text-slate'}`}
        >
          {props.note}
        </span>
      </dd>
    </div>
  );
}

/** The four numbers a farmer checks first. */
export function DashboardHUD() {
  const t = usePlatformStore((s) => s.telemetry);
  const layout = usePlatformStore((s) => s.layout);
  const off = usePlatformStore((s) => s.running.off.length);
  if (!t) return null;
  const installedKw = Math.round(layout.rows.reduce((sum, r) => sum + r.ratedKw, 0));
  const growing = layout.zones.map((z) => t.zones[z.id]).filter((r) => r?.growth.standing).map((r) => r.now);
  const dry = growing.filter((z) => t.zones[z.id].moisturePct < z.moistureRange[0]).length;
  const today = dayNumber(siteClock(t.time, layout.site.timeZone).date);
  const dark = growing.filter((z) => concernFor(z.plant, seasonOn(z, today, spotOf(layout, z))) === 'dark').length;

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
      <Figure
        label="Solar power"
        value={Math.round(t.powerKw).toLocaleString('en')}
        unit="kW"
        note={!off ? `of ${installedKw.toLocaleString('en')} kW` : off >= layout.rows.length ? 'Turned off' : `${off} ${off === 1 ? 'row' : 'rows'} off`}
        warn={off > 0}
      />
      <Figure
        label="Soil moisture"
        value={t.meanMoisturePct.toFixed(0)}
        unit="%"
        note={
          dry
            ? `${dry} ${dry === 1 ? 'crop needs' : 'crops need'} water`
            : growing.length
              ? 'All crops in range'
              : 'Beds are bare'
        }
        warn={dry > 0}
      />
      <Figure
        label="Light on crops"
        value={Math.round(t.parUnderPanels).toLocaleString('en')}
        unit="µmol/m²/s"
        note={
          dark
            ? `Too little for ${dark} ${dark === 1 ? 'crop' : 'crops'}`
            : `${Math.round(t.parOpen).toLocaleString('en')} in open field`
        }
        warn={dark > 0}
      />
      <Figure
        label="Air temperature"
        value={t.airTempC.toFixed(1)}
        unit="°C"
        note={`${Math.round(t.humidityPct)}% humidity`}
      />
    </dl>
  );
}
