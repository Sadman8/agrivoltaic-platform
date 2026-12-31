import { reportPart } from '../store/useDesignStore';
import { AreaPage, BeforeAfterPage, DesignPage, TenYearsPage, useArea } from './ReportDesign';
import { Block, Table } from './ReportBits';
import { facing, runsText } from '../geo/rowShape';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { LEVEL_NAMES } from '../data/alerts';
import { cleanAir, formatTonnes } from '../data/cleanAir';
import { formatDay } from '../data/growthModel';
import { KINDS, panelOf, wattsOf } from '../data/panelTypes';
import { WEATHER_SOURCE } from '../data/realWeather';
import { lostToFaults, moneyReport, MONTHS, powerByHour, summaryOf, YEARS } from '../data/reportData';
import { EXAMPLE_PRICES, formatLand, formatMoney, formatMwh, formatShare, landMeaning, resultsOf } from '../data/results';
import { isSample } from '../data/siteApi';
import { yearlyPower } from '../data/solarYield';
import { areaOf } from '../geo/shapes';
import { useAlerts, useControls, useControlStore } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import type { PanelRow } from '../types/platform';
import { whenAt } from './ControlParts';
import { FieldPlan } from './FieldPlan';
import { Figures, PageFrame } from './PageFrame';
import { mainButton, quietButton } from './Readings';
import { CashChart, CropCalendar, HourTable, LeverTable, MonthChart } from './ReportCharts';

const PARTS = ['Overview', 'Power', 'Crops', 'Seasons', 'Money', 'Ten years', 'One area', 'Before and after', 'Design and wiring', 'Problems'] as const;
type Part = (typeof PARTS)[number];
const HEAVY: readonly Part[] = ['Ten years', 'One area', 'Before and after', 'Design and wiring'];

function rowGroups(rows: PanelRow[]): { names: string; row: PanelRow; count: number }[] {
  const groups = new Map<string, PanelRow[]>();
  for (const r of rows) {
    const key = `${r.height},${r.bays},${r.tilt},${r.turn}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((list) => ({
    names: list.length === rows.length ? 'All rows' : list.map((r) => r.id).join(', '),
    row: list[0],
    count: list.length,
  }));
}

const CropName = ({ color, name }: { color: string; name: string }) => (
  <>
    <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: color }} />
    {name}
  </>
);

/** The report about one field: a page for each subject on screen, all of them in the PDF. */
export function Reports({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const ownPrices = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices);
  const openTool = usePlatformStore((s) => s.openTool);
  const c = useControls();
  const now = useControlStore((s) => s.now);
  const alerts = useAlerts();
  const [part, setPart] = useState<Part>(() => (reportPart.next === 'One area' ? 'One area' : 'Overview'));
  useEffect(() => {
    reportPart.next = null;
  }, []);
  // The first page shows at once; the heavier ones follow.
  const [all, setAll] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => setAll(true), 400);
    return () => clearTimeout(wait);
  }, []);
  const [tenReady, setTenReady] = useState(false);
  const area = useArea(layout);
  const top = useRef<HTMLHeadingElement>(null);
  const line = useRef<HTMLElement>(null);
  // On a phone the chosen part may be further along in the line.
  useEffect(() => {
    const box = line.current;
    const tab = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && tab) box.scrollLeft += tab.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - tab.clientWidth) / 2;
  }, [part]);

  const { site, rows } = layout;
  const prices = ownPrices ?? EXAMPLE_PRICES;
  const { currency } = prices;
  const r = resultsOf(layout);
  const { money, gain, levers } = moneyReport(layout, prices);
  const lost = lostToFaults(layout);
  const perRow = yearlyPower(layout).rows;
  const best = r.months.indexOf(Math.max(...r.months));
  const weak = r.months.indexOf(Math.min(...r.months));
  const urgent = alerts.filter((a) => a.level !== 'later').length;
  const hasPower = r.kwh > 0;
  const air = cleanAir(site, r.kwh);
  const panel = panelOf(layout.tracker);
  const noPower = <p>This field has no panels, so there is nothing to show here.</p>;

  const pages: Record<Part, ReactNode> = {
    Overview: (
      <>
        <div className="report-block max-w-[44rem] space-y-1.5 border-l-2 border-accent pl-4 text-base leading-relaxed">
          {summaryOf(layout, prices, !!ownPrices, urgent).map((line) => <p key={line}>{line}</p>)}
        </div>
        <Figures
          list={[
            ['Power in a year', formatMwh(r.kwh), `${r.panels.toLocaleString('en')} panels`],
            ['Harvest', formatShare(r.harvestShare), 'of a field without panels'],
            ['Land score', formatLand(r.land), 'above 1 is a gain'],
            ['Field size', `${(areaOf(site.outline) / 10_000).toFixed(1)} ha`, `${rows.length} panel rows`],
          ]}
        />
        <FieldPlan layout={layout} numbers className="max-h-96 w-full" />
        <p className="max-w-[42rem] text-slate">
          The land score adds up the harvest ({formatShare(r.land.crops)} of a field with only crops) and the power (
          {formatShare(r.land.power)} of a field full of panels). {landMeaning(r.land)}
        </p>
      </>
    ),
    Power: hasPower ? (
      <>
        <Figures
          list={[
            ['Power in a year', formatMwh(r.kwh), 'with every panel working'],
            ['Most at once', `${Math.round(r.kw).toLocaleString('en')} kW`],
            ['Best month', MONTHS[best], formatMwh(r.months[best])],
            ['Weakest month', MONTHS[weak], formatMwh(r.months[weak])],
          ]}
        />
        <p className="max-w-[42rem]">
          {`The panels keep about ${formatTonnes(air.tonnes)} of CO₂ a year out of the air, next to the same power from the grid.`}{' '}
          <span className="text-slate">Grid numbers by Ember and Our World in Data, less what making the panels gives off.</span>
        </p>
        <Block title="Power each month, in MWh"><div className="overflow-x-auto max-sm:pb-3"><MonthChart months={r.months} /></div></Block>
        {lost.kwh > 0 && (
          <p>Faults cost about {formatMwh(lost.kwh)} a year now, {formatShare(lost.share)} of the total. The Problems part lists them.</p>
        )}
        <Block title="Each row" long>
          <Table
            head={['Row', 'Panels', 'In a year', 'Per panel', 'Condition']}
            rows={rows.map((row) => ({
              key: row.id,
              cells: [
                row.id,
                row.moduleCount,
                formatMwh(perRow[row.id]),
                `${Math.round(perRow[row.id] / row.moduleCount).toLocaleString('en')} kWh`,
                row.health < 0.85 ? <span className="text-alert">{Math.round(row.health * 100)}%, check it</span> : `${Math.round(row.health * 100)}%`,
              ],
            }))}
          />
        </Block>
        <Block title="How the rows are set up">
          <p className="mb-1"><span>{KINDS[panel.kind].label}</span><span>{`, ${wattsOf(panel)} W each`}</span></p>
          <ul className="space-y-1">
            {rowGroups(rows).map(({ names, row, count }) => (
              <li key={names}>
                <span className="font-medium">{names}</span>
                {`: ${row.height} m high, ${Number(row.length.toFixed(1))} m long, ${
                  row.tilt === 'sun'
                    ? 'following the sun'
                    : row.tilt === 0
                      ? 'fixed flat'
                      : `fixed at ${Math.abs(row.tilt)}° to the ${facing(row.turn, row.tilt)}`
                }, ${row.turn ? `running ${runsText(row.turn)}, ` : ''}${row.moduleCount * count} panels`}
              </li>
            ))}
          </ul>
        </Block>
      </>
    ) : noPower,
    Crops: (
      <>
        <Figures
          list={[
            ['Harvest', formatShare(r.harvestShare), 'of a field without panels'],
            ['Beds', `${(r.crops.reduce((s, x) => s + (x.zone.turn ? 0 : x.area), 0) / 10_000).toFixed(2)} ha`],
            ['Light below panels', r.light.toFixed(0), 'mol/m² a day'],
            ['Too dark for', `${r.dark} of ${r.crops.length}`, 'crops'],
          ]}
        />
        <Block title="Each crop" note="Harvest is next to the same crop on this ground without panels.">
          <Table
            head={['Crop', 'Beds', 'Light a day', 'Harvest', 'Kilograms']}
            rows={r.crops.map(({ id, zone, area, season, harvest, openHarvest }) => ({
              key: id,
              cells: [
                <CropName color={zone.color} name={zone.name} />,
                `${Math.round(area).toLocaleString('en')} m²`,
                `${season.light.toFixed(0)} mol/m²`,
                openHarvest > 0 ? formatShare(harvest / openHarvest) : 'None',
                Number((harvest * prices.crops[zone.plant].yield * area).toPrecision(2)).toLocaleString('en'),
              ],
            }))}
          />
        </Block>
      </>
    ),
    Seasons: (
      <>
        <Block title="Crops through the year">
          <p className="mb-2 flex flex-wrap gap-x-5 text-sm">
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-chart" />Growing</span>
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-chart-pick" />Ripe</span>
          </p>
          <div className="overflow-x-auto max-sm:pb-3"><CropCalendar crops={r.crops} /></div>
        </Block>
        <Block title="Planting and harvest">
          <Table
            head={['Crop', 'Plant', 'Ready', 'Coldest night']}
            rows={r.crops.map(({ id, zone, season }) => ({
              key: id,
              cells: [
                <CropName color={zone.color} name={zone.name} />,
                formatDay(season.planted),
                season.ready === null ? 'Never' : formatDay(season.ready),
                `${Math.round(season.coldestNight)} °C`,
              ],
            }))}
          />
        </Block>
        {hasPower && (
          <Block title="Power by hour and month, in kW" note="The average for each hour, on the clock at the field.">
            <HourTable table={powerByHour(layout)} />
          </Block>
        )}
      </>
    ),
    Money: (
      <>
        {!ownPrices && (
          <p className="max-w-[42rem] rounded-md border border-sun/50 bg-sun/10 px-3 py-2">
            These are example prices, not yours, so read the money only as an example.{' '}
            <button type="button" onClick={() => openTool('money')} className="print-hide font-medium text-accent underline underline-offset-2">Put in your own prices</button>
          </p>
        )}
        <Figures
          list={[
            ['Cost to build', formatMoney(money.build, currency)],
            ['Left over in a year', formatMoney(money.yearly, currency), 'with panels'],
            ['Crops only', formatMoney(money.yearlyWithout, currency), 'left over in a year'],
            ['Paid back', money.years === null ? 'Never' : `${money.years.toFixed(1)} years`],
          ]}
        />
        {hasPower && (
          <>
            <Block title={`Money over ${YEARS} years`} note="Assumes the same prices, weather and harvest every year. Loans, taxes, repairs and ageing panels are left out.">
              <div className="overflow-x-auto max-sm:pb-3"><CashChart money={money} currency={currency} /></div>
            </Block>
            <Block title="What matters most" note={`After ${YEARS} years the field with panels is ${formatMoney(Math.abs(gain), currency)} ${gain >= 0 ? 'ahead of' : 'behind'} one with crops only. This is how that changes.`}>
              <LeverTable levers={levers} gain={gain} currency={currency} />
              {levers.some((l) => l.name === 'Crop prices' && l.more < l.less) && (
                <p className="mt-2 max-w-[42rem] text-sm text-slate">Higher crop prices make the panels gain less, because a field without shade sells more.</p>
              )}
            </Block>
          </>
        )}
        <Block title="Where the money comes from, in a year">
          <Table
            head={['Part', 'Income', 'Cost', 'Left over']}
            rows={[
              { key: 'power', cells: ['Power', formatMoney(money.powerIncome, currency), formatMoney(money.care, currency), formatMoney(money.powerIncome - money.care, currency)] },
              ...money.crops.map((x) => ({
                key: x.kind,
                cells: [x.name, formatMoney(x.income, currency), formatMoney(x.cost, currency), formatMoney(x.income - x.cost, currency)],
              })),
            ]}
          />
        </Block>
      </>
    ),
    'Ten years': <TenYearsPage key={site.id} layout={layout} onReady={setTenReady} />,
    'One area': <AreaPage layout={layout} prices={prices} c={c} />,
    'Before and after': <BeforeAfterPage layout={layout} prices={prices} />,
    'Design and wiring': <DesignPage layout={layout} c={c} now={now} />,
    Problems: (
      <>
        {alerts.length ? (
          <Table
            head={['What', 'When']}
            rows={alerts.map((a) => ({
              key: a.id,
              cells: [
                <>
                  {a.title}
                  <span className="block font-normal text-slate">{a.help}</span>
                </>,
                <span className={`whitespace-nowrap ${a.level === 'urgent' ? 'text-alert' : ''}`}>{LEVEL_NAMES[a.level]}</span>,
              ],
            }))}
          />
        ) : (
          <p>Nothing needs attention right now.</p>
        )}
        <p className="text-slate">Water, salt and camera warnings come from the test control panel, not from sensors on the land.</p>
        <Block title="Last changes at the control panel">
          {c.log.length ? (
            <Table
              head={['What', 'Who', 'When']}
              rows={c.log.slice(0, 12).map((e) => ({ key: e.id, cells: [<span className="font-normal">{e.text}</span>, e.who, whenAt(e.at, now, site.timeZone)] }))}
            />
          ) : (
            <p>None yet.</p>
          )}
        </Block>
      </>
    ),
  };

  // A page that still asks for something stays out of the PDF.
  const empty = (p: Part) => (p === 'Ten years' && !tenReady) || (p === 'One area' && !area.some);

  return (
    <PageFrame page="report" title={`${site.name} report`} onClose={onClose} className="report">
      <div className="mx-auto max-w-[76rem] gap-8 px-3 pt-5 pb-16 sm:px-6 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] print:block print:max-w-none print:p-0">
        <nav ref={line} aria-label="Parts of the report" className="print-hide mb-5 flex gap-1 overflow-x-auto lg:sticky lg:top-18 lg:mb-0 lg:flex-col lg:self-start">
          {PARTS.map((p) => (
            <button
              key={p}
              type="button"
              aria-current={p === part ? 'page' : undefined}
              onClick={() => {
                setPart(p);
                top.current?.scrollIntoView({ block: 'end' });
              }}
              className={`shrink-0 rounded-md px-3 py-2 text-left ${p === part ? 'bg-accent/15 font-medium text-accent' : 'text-slate hover:bg-mist hover:text-ink'}`}
            >
              {p}
              {p === 'Problems' && urgent > 0 && <span className="ml-2 rounded-full bg-alert px-1.5 text-xs font-semibold text-on-accent">{urgent}</span>}
            </button>
          ))}
          <button type="button" onClick={() => window.print()} className={`shrink-0 sm:hidden ${quietButton}`}>Save as PDF</button>
        </nav>
        <main className="min-w-0">
          <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 ref={top} id="page-title" className="scroll-mb-[60vh] text-2xl leading-tight font-semibold">{site.name}</h1>
              <p className="text-slate">
                {site.origin.lat.toFixed(4)}, {site.origin.lng.toFixed(4)}. Made on{' '}
                {new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
                {isSample(site.id) && ' Sample data, not a real farm.'}
              </p>
            </div>
            <button type="button" onClick={() => window.print()} className={`print-hide hidden sm:block ${mainButton}`}>Print or save as PDF</button>
          </header>
          {PARTS.map((p) => (
            <article key={p} aria-label={p} className={`report-part space-y-6 ${p === part ? '' : 'hidden'} ${empty(p) ? 'print-hide' : ''}`}>
              <h2 className="text-xl font-semibold">{p}</h2>
              {(all || p === part || !HEAVY.includes(p)) && pages[p]}
            </article>
          ))}
          <footer className="mt-8 border-t border-line pt-3 text-sm text-slate">
            Worked out with simple formulas, so these are estimates and not measurements.{' '}
            {site.climate ? (
              <>
                Weather: the average of {site.climate.years}. Weather data by{' '}
                <a href={WEATHER_SOURCE.url} className="underline">{WEATHER_SOURCE.name}</a>.
              </>
            ) : (
              'Weather: typical for this distance from the equator, not measured.'
            )}
          </footer>
        </main>
      </div>
    </PageFrame>
  );
}
