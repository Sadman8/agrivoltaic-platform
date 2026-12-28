import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { adviceFor } from '../data/growthAdvice';
import { formatDay } from '../data/growthModel';
import { WEATHER_SOURCE } from '../data/realWeather';
import { formatMoney, formatMwh, formatShare, moneyOf, resultsOf } from '../data/results';
import { DEMO_ID } from '../data/siteApi';
import { areaOf } from '../geo/shapes';
import { usePlatformStore } from '../store/usePlatformStore';
import type { PanelRow, SiteLayout } from '../types/platform';
import { FieldPlan } from './FieldPlan';
import { mainButton } from './Readings';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function MonthChart({ months }: { months: number[] }) {
  const most = Math.max(...months, 1);
  const tall = 110;
  return (
    <svg viewBox="0 0 600 150" className="w-full" role="img" aria-label="Power in each month, in MWh">
      {months.map((kwh, i) => {
        const h = Math.max(1, (kwh / most) * tall);
        const x = i * 50 + 9;
        const y = 130 - h;
        const r = Math.min(4, h);
        return (
          <g key={MONTHS[i]}>
            <path d={`M${x} 130V${y + r}q0 ${-r} ${r} ${-r}h${32 - r * 2}q${r} 0 ${r} ${r}V130z`} fill="#3b6fd1" />
            <text x={x + 16} y={y - 5} textAnchor="middle" fontSize="12" fill="var(--color-ink)">
              {kwh >= 10_000 ? Math.round(kwh / 1000) : (kwh / 1000).toFixed(1)}
            </text>
            <text x={x + 16} y="145" textAnchor="middle" fontSize="12" fill="var(--color-slate)">{MONTHS[i]}</text>
          </g>
        );
      })}
      <line x1="0" x2="600" y1="130" y2="130" stroke="var(--color-line)" />
    </svg>
  );
}

/** Rows that are set up the same way share a line. */
function rowGroups(rows: PanelRow[]): { names: string; row: PanelRow; count: number }[] {
  const groups = new Map<string, PanelRow[]>();
  for (const r of rows) {
    const key = `${r.height},${r.bays},${r.tilt}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((list) => ({
    names: list.length === rows.length ? 'All rows' : list.map((r) => r.id).join(', '),
    row: list[0],
    count: list.length,
  }));
}

function warningsOf(layout: SiteLayout): string[] {
  const list: string[] = [];
  for (const { zone, season } of resultsOf(layout).crops) {
    const { status, text } = adviceFor(zone, season, layout);
    if (status === 'warning') list.push(`${zone.name}: ${text}`);
  }
  for (const r of layout.rows) {
    if (r.health < 0.85) {
      list.push(`${r.name} makes about ${Math.round((1 - r.health) * 100)}% less power than it should. Check the wiring and clean the glass.`);
    }
  }
  for (const s of layout.sensors) {
    if (!s.online) list.push(`${s.name} is not sending readings. Replace its battery.`);
  }
  return list;
}

/** One page about the field, to print or to save as a PDF. */
export function Report({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const prices = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices);
  const { site } = layout;
  const results = resultsOf(layout);
  const money = prices && moneyOf(layout, prices);
  const warnings = warningsOf(layout);
  const closer = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const app = document.getElementById('root')!;
    // Nothing behind the page can be reached while it is open.
    app.inert = true;
    closer.current?.focus();
    const title = document.title;
    // Browsers suggest the title as the name of the PDF.
    document.title = `${site.name} report`;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      app.inert = false;
      document.title = title;
      window.removeEventListener('keydown', onKey);
      before?.focus();
    };
  }, [onClose, site.name]);

  const figures: [string, string][] = [
    ['Power in a year', formatMwh(results.kwh)],
    ['Most power at once', `${Math.round(results.kw).toLocaleString('en')} kW`],
    ['Harvest, next to no panels', formatShare(results.harvestShare)],
    ['Field size', `${(areaOf(site.outline) / 10_000).toFixed(1)} hectares`],
  ];

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="report-title" className="report fixed inset-0 z-50 overflow-y-auto bg-mist text-ink">
      <div className="report-buttons sticky top-0 z-10 flex justify-end gap-2 bg-mist/95 px-4 py-2.5">
        <button ref={closer} type="button" onClick={onClose} className="rounded px-3 py-2 font-medium hover:bg-white">
          Close report
        </button>
        <button type="button" onClick={() => window.print()} className={mainButton}>
          Print or save as PDF
        </button>
      </div>
      <article className="report-page mx-auto mb-8 max-w-[50rem] space-y-5 bg-white p-6 text-[15px] shadow-panel sm:p-10">
        <header>
          <h1 id="report-title" className="font-condensed text-4xl leading-tight font-semibold">{site.name}</h1>
          <p className="text-slate">
            {site.origin.lat.toFixed(4)}, {site.origin.lng.toFixed(4)}. Made on{' '}
            {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
            {site.id === DEMO_ID && ' Sample data, not a real farm.'}
          </p>
        </header>
        <FieldPlan layout={layout} numbers className="max-h-80 w-full" />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-slate">{label}</dt>
              <dd className="font-condensed text-2xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        <section>
          <h2 className="font-condensed text-xl font-semibold">What needs attention</h2>
          {warnings.length ? (
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          ) : (
            <p className="mt-1">Nothing. Every crop gets enough light and warmth.</p>
          )}
        </section>

        <section className="report-block">
          <h2 className="font-condensed text-xl font-semibold">Power each month, in MWh</h2>
          <MonthChart months={results.months} />
        </section>

        <section className="report-block overflow-x-auto">
          <h2 className="font-condensed text-xl font-semibold">Crops</h2>
          <table className="mt-1 w-full">
            <thead className="text-left text-sm text-slate">
              <tr>
                {['Crop', 'Beds', 'Plant', 'Ready', 'Light a day', 'Harvest, next to no panels'].map((h, i) => (
                  <th key={h} className={`py-1 font-normal ${i ? 'pl-3 text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {results.crops.map(({ zone, area, season, harvest, openHarvest }) => (
                <tr key={zone.id} className="border-t border-line">
                  <th className="py-1.5 text-left font-medium">
                    <span className="mr-2 inline-block size-3 rounded-sm" style={{ background: zone.color }} />
                    {zone.name}
                  </th>
                  <td className="pl-3 text-right">{Math.round(area).toLocaleString('en')} m²</td>
                  <td className="pl-3 text-right">{formatDay(season.planted)}</td>
                  <td className="pl-3 text-right">{season.ready === null ? 'Never' : formatDay(season.ready)}</td>
                  <td className="pl-3 text-right">{season.light.toFixed(0)} mol/m²</td>
                  <td className="pl-3 text-right">
                    {openHarvest > 0 ? formatShare(harvest / openHarvest) : 'No harvest'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="report-block">
          <h2 className="font-condensed text-xl font-semibold">Panel rows</h2>
          {layout.rows.length ? (
            <ul className="mt-1 space-y-1">
              {rowGroups(layout.rows).map(({ names, row, count }) => (
                <li key={names}>
                  <span className="font-medium">{names}</span>
                  {`: ${row.height} m high, ${Number(row.length.toFixed(1))} m long, ${
                    row.tilt === 'sun'
                      ? 'following the sun'
                      : row.tilt === 0
                        ? 'fixed flat'
                        : `fixed at ${Math.abs(row.tilt)}° to the ${row.tilt > 0 ? 'east' : 'west'}`
                  }, ${row.moduleCount * count} panels`}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1">This field has no panel rows.</p>
          )}
        </section>

        {money && (
          <section className="report-block">
            <h2 className="font-condensed text-xl font-semibold">Money, with your prices</h2>
            <p className="mt-1">
              About {formatMoney(money.yearly, prices.currency)} is left over in a year, compared with{' '}
              {formatMoney(money.yearlyWithout, prices.currency)} without panels. Building costs about{' '}
              {formatMoney(money.build, prices.currency)}
              {money.years === null
                ? ' and is not earned back at these prices.'
                : ` and is earned back after about ${money.years.toFixed(1)} years.`}
            </p>
          </section>
        )}

        <footer className="border-t border-line pt-3 text-sm text-slate">
          Worked out with simple formulas, so these are estimates.{' '}
          {site.climate ? (
            <>
              Weather: the average of {site.climate.years}. Weather data by{' '}
              <a href={WEATHER_SOURCE.url} className="underline">{WEATHER_SOURCE.name}</a>.
            </>
          ) : (
            'Weather: typical for this distance from the equator, not measured.'
          )}
        </footer>
      </article>
    </div>,
    document.body,
  );
}
