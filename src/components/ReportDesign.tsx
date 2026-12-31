import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { layoutWith, sizeOf, stillThere, takenOut, type Picked } from '../data/areaTools';
import { type Controls, switchedOff } from '../data/control';
import { camsOf } from '../data/cameras';
import { designOf } from '../data/design';
import { kwText, numberLines, sideOf } from '../data/designNumbers';
import { FREE_NAMES } from '../data/freeAreas';
import { powerUse } from '../data/ownPower';
import { BAY_LENGTH, setupOf } from '../data/panels';
import { partsOf } from '../data/parts';
import { chargeAt } from '../data/powerFlow';
import { WEATHER_SOURCE } from '../data/realWeather';
import { MONTHS } from '../data/reportData';
import { formatMwh, formatShare, resultsOf } from '../data/results';
import { layoutFor } from '../data/siteApi';
import { fetchYears, knownYears, powerIn, summed, TEN, type WeatherYear, type YearPower } from '../data/tenYears';
import { pumpSetup } from '../data/water';
import { wiringOf, type Wire } from '../data/wiring';
import { areaWithin, runsText, slabCorners, toGround } from '../geo/rowShape';
import { areaOf, isInside } from '../geo/shapes';
import { siteClock, siteTimeToIso } from '../geo/sunPosition';
import { useDesignStore } from '../store/useDesignStore';
import { useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import type { Design, GroundPoint, Prices, SiteLayout } from '../types/platform';
import { slice } from './control/CamerasTab';
import { PowerPlan } from './control/WiringTab';
import { FieldPlan } from './FieldPlan';
import { Figures } from './PageFrame';
import { inputBox, mainButton } from './Readings';
import { Block, Table } from './ReportBits';

/** The pages of the report that are about the design of the field. */

const points = (shape: GroundPoint[]) => shape.map((p) => `${p.x},${p.z}`).join(' ');
const metres = (v: number) => `${Math.round(v).toLocaleString('en')} m`;

/** "+12%" or "the same". */
function changeText(before: number, after: number): string {
  if (Math.abs(after - before) < Math.abs(before) * 0.0005) return 'The same';
  if (!before) return 'New';
  const share = ((after - before) / Math.abs(before)) * 100;
  return `${share > 0 ? '+' : '−'}${Math.abs(share) < 10 ? Math.abs(share).toFixed(1) : Math.round(Math.abs(share))}%`;
}

function TwoSides({ a, b, prices, names }: { a: SiteLayout; b: SiteLayout; prices: Prices; names: [string, string] }) {
  const [x, y] = useMemo(() => [sideOf(a, prices), sideOf(b, prices)], [a, b, prices]);
  return (
    <Table
      head={['', ...names, 'Difference']}
      rows={numberLines(prices.currency).map(({ label, of, text, less }) => {
        const [was, is] = [of(x), of(y)];
        const change = changeText(was, is);
        const good = less ? is < was : is > was;
        return { key: label, cells: [label, text(was), text(is), <span className={change === 'The same' ? 'text-slate' : good ? 'text-leaf' : 'text-alert'}>{change}</span>] };
      })}
    />
  );
}

/* One area */

/** What the last chosen area of this field is, also while the design tool is closed. */
export function useArea(layout: SiteLayout): { picked: Picked; area: GroundPoint[] | null; some: boolean } {
  const site = useDesignStore((s) => s.site);
  const all = useDesignStore((s) => s.picked);
  const area = useDesignStore((s) => s.area);
  return useMemo(() => {
    if (site !== layout.site.id) return { picked: {}, area: null, some: false };
    const picked = stillThere(all, layout.rows.map(setupOf));
    return { picked, area, some: area !== null || Object.keys(picked).length > 0 };
  }, [site, all, area, layout]);
}

export function AreaPage({ layout, prices, c }: { layout: SiteLayout; prices: Prices; c: Controls }) {
  const openTool = usePlatformStore((s) => s.openTool);
  const { picked, area, some } = useArea(layout);
  const size = useMemo(() => sizeOf(picked, layout), [picked, layout]);
  const off = useMemo(() => {
    const dark: Picked = {};
    for (const row of layout.rows) {
      const list = switchedOff(c, row).filter((b) => picked[row.id]?.includes(b));
      if (list.length) dark[row.id] = list;
    }
    return sizeOf(dark, layout);
  }, [c, layout, picked]);
  const without = useMemo(() => (size.panels ? layoutWith(layout, takenOut(layout.rows.map(setupOf), picked)) : null), [layout, picked, size.panels]);
  const whole = resultsOf(layout);
  if (!some) {
    return (
      <div className="space-y-3">
        <p>Choose an area of the field first. This page then tells what its panels do for the field.</p>
        <button type="button" onClick={() => openTool('design')} className={`print-hide ${mainButton}`}>Choose an area</button>
      </div>
    );
  }
  const beds = area ? whole.crops.filter((x) => !x.zone.turn).map((x) => ({ ...x, here: x.zone.strips.reduce((s, r) => s + areaWithin(area, r), 0) })).filter((x) => x.here > 1) : [];
  const sensors = area ? layout.sensors.filter((n) => isInside(area, n.position.x, n.position.z)).length : 0;
  return (
    <>
      <Figures
        list={[
          ['Panels', size.panels.toLocaleString('en'), size.rows === 1 ? 'in 1 row' : `in ${size.rows} rows`],
          ['Power at most', kwText(size.kw)],
          ['Power in a year', formatMwh(size.kwh), whole.kwh > 0 ? `${formatShare(size.kwh / whole.kwh)} of the field` : undefined],
          area ? ['Size', `${Math.round(areaOf(area)).toLocaleString('en')} m²`, sensors === 1 ? '1 sensor inside' : `${sensors} sensors inside`] : ['Off now', `${off.panels.toLocaleString('en')} panels`],
        ]}
      />
      <FieldPlan layout={layout} className="max-h-96 w-full">
        {layout.rows.flatMap((row) =>
          (picked[row.id] ?? []).map((bay) => (
            <polygon key={`${row.id} ${bay}`} points={points(slabCorners({ center: toGround(row.center, row.turn, 0, (bay - (row.bays - 1) / 2) * BAY_LENGTH), length: BAY_LENGTH, turn: row.turn }, layout.tracker.width))} fill="#f0a818" />
          )),
        )}
        {area && <polygon points={points(area)} fill="#f0a818" fillOpacity="0.15" stroke="#17233d" strokeWidth="0.5" />}
      </FieldPlan>
      {off.panels > 0 && (
        <p className="max-w-[42rem] text-alert">{`${off.panels.toLocaleString('en')} of these panels are off now, ${kwText(off.kw)}. If they stay off, about ${formatMwh(off.kwh)} a year is lost.`}</p>
      )}
      {without && (
        <Block title="The field with and without these panels" note="The second column is the same field after these panels are taken out.">
          <TwoSides a={layout} b={without} prices={prices} names={['With', 'Without']} />
        </Block>
      )}
      {beds.length > 0 && (
        <Block title="Crops in this area" note="Light and harvest are the average of the whole bed, not only of the part in this area.">
          <Table
            head={['Crop', 'In this area', 'Light a day', 'Harvest']}
            rows={beds.map(({ id, zone, here, season, harvest, openHarvest }) => ({
              key: id,
              cells: [zone.name, `${Math.round(here).toLocaleString('en')} m²`, `${season.light.toFixed(0)} mol/m²`, openHarvest > 0 ? formatShare(harvest / openHarvest) : 'None'],
            }))}
          />
        </Block>
      )}
      {size.rows > 0 && (
        <Block title="Rows in this area" long>
          <Table
            head={['Row', 'Panels here', 'Height', 'Direction', 'Tilt']}
            rows={layout.rows.filter((r) => picked[r.id]).map((r) => ({
              key: r.id,
              cells: [r.id, `${picked[r.id].length * 2} of ${r.moduleCount}`, `${r.height} m`, runsText(r.turn), r.tilt === 'sun' ? 'Follows the sun' : r.tilt === 0 ? 'Flat' : `${Math.abs(r.tilt)}°`],
            }))}
          />
        </Block>
      )}
    </>
  );
}

/* Ten years */

function YearChart({ years, mean }: { years: YearPower[]; mean: number }) {
  const most = Math.max(...years.map((y) => y.kwh), 1);
  const [tall, floor] = [130, 152];
  const big = most >= 1e6;
  const text = (kwh: number) => (kwh >= 1e5 ? Math.round(kwh / 1000).toLocaleString('en') : (kwh / 1000).toFixed(1));
  const line = floor - (mean / most) * tall;
  return (
    <svg viewBox="0 0 640 176" className="w-full max-w-[44rem] min-w-[32rem]" role="img" aria-label="Power in each of the ten years, in MWh">
      <line x1="0" x2="600" y1={floor} y2={floor} stroke="var(--color-edge)" />
      {years.map(({ year, kwh }, i) => {
        const h = Math.max(1, (kwh / most) * tall);
        const x = i * 60 + 12;
        const y = floor - h;
        const r = Math.min(4, h);
        return (
          <g key={year}>
            <title>{`${year}: ${formatMwh(kwh)}`}</title>
            <rect x={i * 60} y="0" width="60" height={floor} fill="transparent" />
            <path d={`M${x} ${floor}V${y + r}q0 ${-r} ${r} ${-r}h${36 - r * 2}q${r} 0 ${r} ${r}V${floor}z`} fill="var(--color-chart)" />
            {/* Inside the bar, where the line of the mean cannot cross it. */}
            <text x={x + 18} y={floor - 8} textAnchor="middle" fontSize={big ? 12 : 13} fill="#04110f">{text(kwh)}</text>
            <text x={x + 18} y={floor + 17} textAnchor="middle" fontSize="13" fill="var(--color-slate)">{year}</text>
          </g>
        );
      })}
      <line x1="0" x2="600" y1={line} y2={line} stroke="var(--color-ink)" strokeDasharray="4 4" />
      <text x="604" y={line + 4} fontSize="12" fill="var(--color-slate)">Mean</text>
    </svg>
  );
}

/** Power of each month in each year. Every cell has its number, so the colour is only a help. */
function YearTable({ years }: { years: YearPower[] }) {
  const most = Math.max(...years.flatMap((y) => y.months), 1);
  return (
    <div className="overflow-x-auto max-sm:pb-3">
      <table className="w-full min-w-[34rem] table-fixed border-separate border-spacing-px text-center text-xs tabular-nums">
        <caption className="sr-only">Power in MWh for each month of each year</caption>
        <thead>
          <tr className="text-slate">
            <th scope="col" className="w-12 text-left font-normal">Year</th>
            {MONTHS.map((m) => <th key={m} scope="col" className="font-normal">{m}</th>)}
          </tr>
        </thead>
        <tbody>
          {years.map(({ year, months }) => (
            <tr key={year}>
              <th scope="row" className="text-left font-normal text-slate">{year}</th>
              {months.map((v, i) => (
                <td key={MONTHS[i]} className="relative py-1" title={`${MONTHS[i]} ${year}: ${(v / 1000).toFixed(1)} MWh`}>
                  <span className="absolute inset-0 rounded-[2px] bg-chart" style={{ opacity: 0.05 + 0.6 * (v / most) }} />
                  <span className="relative">{most >= 1e5 ? Math.round(v / 1000) : (v / 1000).toFixed(1)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** `onReady` tells whether there is something to print. */
export function TenYearsPage({ layout, onReady }: { layout: SiteLayout; onReady: (ready: boolean) => void }) {
  const { origin } = layout.site;
  const [weather, setWeather] = useState<WeatherYear[] | null>(() => knownYears(origin));
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [years, setYears] = useState<YearPower[]>([]);

  // One year at a time, so that the page stays quick.
  useEffect(() => {
    setYears([]);
    if (!weather || !layout.rows.length) return;
    let next = 0;
    const list: YearPower[] = [];
    const go = () => {
      list.push(powerIn(layout, weather[next++]));
      if (next < weather.length) timer = setTimeout(go, 0);
      else setYears(list);
    };
    let timer = setTimeout(go, 60);
    return () => clearTimeout(timer);
  }, [weather, layout]);
  const ready = years.length === TEN;
  useEffect(() => onReady(ready), [ready, onReady]);

  const get = async () => {
    setState('loading');
    try {
      setWeather(await fetchYears(origin));
      setState('idle');
    } catch (error) {
      console.warn('The weather of ten years could not be loaded', error);
      setState('failed');
    }
  };
  if (!layout.rows.length) return <p>This field has no panels, so there is nothing to show here.</p>;
  if (!weather) {
    return (
      <div className="space-y-3">
        <p className="max-w-[42rem]">See what this design would have made in each of the last {TEN} full years, with the real sun of those years: the best year, the worst, and what you can count on.</p>
        <button type="button" disabled={state === 'loading'} onClick={() => void get()} className={`print-hide ${mainButton}`}>
          {state === 'loading' ? 'Getting the weather…' : 'Get the weather of ten years'}
        </button>
        {state === 'failed' && <p role="alert" className="text-alert">The weather did not arrive. Check your internet connection and try again.</p>}
        <p className="text-sm text-slate">{`Sends this field's place, rounded to about 1 km, to ${WEATHER_SOURCE.name}.`}</p>
      </div>
    );
  }
  if (!ready) return <p role="status">Working out ten years…</p>;
  const { best, worst, mean, sure } = summed(years);
  const from = (kwh: number) => changeText(mean, kwh).replace('The same', '0%');
  return (
    <>
      <Figures
        list={[
          ['Mean of ten years', formatMwh(mean)],
          ['Best year', formatMwh(best.kwh), `${best.year}, ${from(best.kwh)}`],
          ['Worst year', formatMwh(worst.kwh), `${worst.year}, ${from(worst.kwh)}`],
          ['Count on at least', formatMwh(sure), 'reached in 9 of these 10 years'],
        ]}
      />
      <Block title="Power each year, in MWh"><div className="overflow-x-auto max-sm:pb-3"><YearChart years={years} mean={mean} /></div></Block>
      <Block title="Each month of each year, in MWh"><YearTable years={years} /></Block>
      <Block title="The years next to each other">
        <Table
          head={['Year', 'Power', 'Next to the mean', 'Rain', 'Mean temperature']}
          rows={years.map((y) => ({ key: String(y.year), cells: [y.year, formatMwh(y.kwh), from(y.kwh), `${y.rain.toLocaleString('en')} mm`, `${y.warm.toFixed(1)} °C`] }))}
        />
      </Block>
      <p className="max-w-[42rem] text-sm text-slate">
        The design stays the same in all years and every panel works. The sun comes from a weather model that is fed with measurements, not from a meter on this land. Past years do not promise the next ones. Weather data by{' '}
        <a href={WEATHER_SOURCE.url} className="underline">{WEATHER_SOURCE.name}</a>.
      </p>
    </>
  );
}

/* Design and wiring */

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export function DesignPage({ layout, c, now }: { layout: SiteLayout; c: Controls; now: string }) {
  const [use] = useKept('power', powerUse);
  const [pump] = useKept('water', pumpSetup);
  const day = usePlatformStore((s) => siteClock(s.activeDateTime, s.layout.site.timeZone).date);
  const setup = useMemo(() => ({ use, pump }), [use, pump]);
  const minute = now.slice(0, 16);
  const w = useMemo(() => {
    const at = `${minute}:00.000Z`;
    return wiringOf(siteTimeToIso(day, 12 * 60, layout.site.timeZone), at, c, layout, setup, chargeAt(at, c, layout, setup));
  }, [day, minute, c, layout, setup]);
  const cams = useMemo(() => camsOf(c, layout), [c, layout]);
  const free = layout.site.free ?? [];
  if (!layout.rows.length) return <p>This field has no panels, so there is nothing to show here.</p>;
  const main: [string, string, Wire][] = [
    ['Inverters to the grid', 'grid', w.grid], ['Switchboard to the farm', 'farm', w.farm], ['Switchboard to the pump', 'pump', w.pump],
    ...(w.room > 0 ? [['Inverters to the battery', 'battery', w.battery] as [string, string, Wire]] : []),
  ];
  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return (
    <>
      <p className="max-w-[42rem] rounded-md border border-sun/50 bg-sun/10 px-3 py-2">A plan to talk about, not one to build from. An electrician must work out and check the cables, the fuses, the earthing and the lightning protection.</p>
      <Block title="Plan of the field" note="North is at the top. Dots are cameras, with the ground that each one sees.">
        <FieldPlan layout={layout} numbers className="max-h-[32rem] w-full">
          {cams.map((cam) => (
            <g key={cam.id}>
              <path d={slice(cam)} fill="#ffffff" fillOpacity="0.16" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="0.2" />
              <circle cx={cam.x} cy={cam.z} r="1.4" fill="#ffffff" stroke="#17233d" strokeWidth="0.5" />
            </g>
          ))}
        </FieldPlan>
      </Block>
      <Block title="How everything is joined" note={`With the sun of 12:00 on ${date}, and the switches as they are now.`}>
        <div className="overflow-x-auto max-sm:pb-3" inert>
          <PowerPlan w={w} c={c} part={null} onPart={() => {}} chosen={[]} onChoose={() => {}} />
        </div>
      </Block>
      <Block title="Main cables">
        <Table
          head={['From and to', 'Length', 'Voltage', 'Current at most']}
          rows={main.map(([name, key, x]) => ({ key, cells: [name, metres(x.metres), `${x.volts} V`, `${Math.round(x.most).toLocaleString('en')} A`] }))}
        />
      </Block>
      <Block title="Panel rows and their cables" note="Each line of panels has its own fuse. The length is one way, from the row to the inverters." long>
        <Table
          head={['Row', 'Panels', 'Lines', 'Direction', 'Height', 'Cable length', 'Current at most']}
          rows={layout.rows.map((r, i) => ({
            key: r.id,
            cells: [r.id, r.moduleCount, w.rows[i].strings, runsText(r.turn), `${r.height} m`, metres(w.rows[i].metres), `${w.rows[i].most.toFixed(0)} A`],
          }))}
        />
      </Block>
      <Block title="Cameras">
        <Table
          head={['Camera', 'Looks to', 'Height', 'Place']}
          rows={cams.map((cam) => ({
            key: cam.id,
            cells: [cam.name, COMPASS[Math.round((((cam.bearing % 360) + 360) % 360) / 45) % 8], `${cam.height} m`, `${Math.abs(Math.round(cam.x))} m ${cam.x < 0 ? 'west' : 'east'}, ${Math.abs(Math.round(cam.z))} m ${cam.z < 0 ? 'north' : 'south'}`],
          }))}
        />
        <p className="mt-1 text-sm text-slate">Places are counted from the middle of the field.</p>
      </Block>
      {free.length > 0 && (
        <Block title="Places without panels">
          <Table head={['Place', 'Size']} rows={free.map((f) => ({ key: f.id, cells: [FREE_NAMES[f.kind], `${Math.round(areaOf(f.shape)).toLocaleString('en')} m²`] }))} />
        </Block>
      )}
      <Block title="Parts list" long>
        <Table
          head={['Part', 'Kind', 'Count']}
          rows={partsOf(layout, use.battery).map((p) => ({ key: p.id, cells: [p.name, <span className="text-slate">{p.detail}</span>, `${p.count.toLocaleString('en')} ${p.unit}${p.count === 1 || p.unit === 'kWh' ? '' : 's'}`] }))}
        />
      </Block>
    </>
  );
}

/* Before and after */

const spans = (values: number[], unit: string): string => {
  if (!values.length) return 'None';
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return low === high ? `${low} ${unit}` : `${low} to ${high} ${unit}`;
};

export function BeforeAfterPage({ layout, prices }: { layout: SiteLayout; prices: Prices }) {
  const { id, climate, around } = layout.site;
  const fields = usePlatformStore((s) => s.fields);
  const saved = usePlatformStore((s) => s.designs[s.layout.site.id]);
  const first = usePlatformStore((s) => s.past[0]);
  const [which, setWhich] = useState('plain');
  const choices = useMemo(() => {
    const none: Design = { rows: undefined, plantingDays: undefined, laterCrops: undefined, panel: undefined, free: undefined };
    const list: { key: string; name: string; design: Design }[] = [{ key: 'plain', name: 'As the app first laid it out', design: none }];
    if (first) list.push({ key: 'opened', name: 'As it was when you opened it', design: { ...none, ...first } });
    for (const d of saved ?? []) list.push({ key: d.id, name: d.name, design: d.design });
    return list;
  }, [first, saved]);
  const chosen = choices.find((x) => x.key === which) ?? choices[0];
  const old = useMemo(
    () => layoutFor(id, fields.map((f) => (f.id === id ? { ...f, ...chosen.design } : f)), { [id]: chosen.design }, { climate, around }),
    [chosen, fields, id, climate, around],
  );
  const same = JSON.stringify(designOf(old)) === JSON.stringify(designOf(layout));
  const facts: [string, (l: SiteLayout) => ReactNode][] = [
    ['Panel rows', (l) => l.rows.length],
    ['Panels', (l) => l.rows.reduce((s, r) => s + r.moduleCount, 0).toLocaleString('en')],
    ['Height', (l) => spans(l.rows.map((r) => r.height), 'm')],
    ['Direction', (l) => (new Set(l.rows.map((r) => r.turn)).size > 1 ? 'Different' : l.rows.length ? runsText(l.rows[0].turn) : 'None')],
    ['Places without panels', (l) => l.site.free?.length ?? 0],
  ];
  return (
    <>
      <label className="print-hide flex max-w-[30rem] flex-wrap items-center gap-2">
        <span className="text-slate">Before</span>
        <select value={chosen.key} onChange={(e) => setWhich(e.target.value)} className={`min-w-0 flex-1 px-2 py-1.5 ${inputBox}`}>
          {choices.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      {same && <p>Nothing is different yet. Change the field in the Design tool, or choose another design above.</p>}
      <div className="report-block grid gap-4 sm:grid-cols-2">
        {([['Before', old], ['Now', layout]] as const).map(([name, l]) => (
          <figure key={name}>
            <figcaption className="mb-1 font-medium">{name}{name === 'Before' && <span className="block text-sm font-normal text-slate">{chosen.name}</span>}{name === 'Now' && <span className="block text-sm font-normal text-slate">The field as it is</span>}</figcaption>
            <FieldPlan layout={l} className="max-h-72 w-full" />
          </figure>
        ))}
      </div>
      <Block title="What it brings"><TwoSides a={old} b={layout} prices={prices} names={['Before', 'Now']} /></Block>
      <Block title="What stands in the field">
        <Table head={['', 'Before', 'Now']} rows={facts.map(([name, of]) => ({ key: name, cells: [name, of(old), of(layout)] }))} />
      </Block>
    </>
  );
}
