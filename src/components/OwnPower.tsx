import { useMemo } from 'react';
import { cleanAir, CO2_SOURCES, formatTonnes, GRID_YEAR, PANELS_GRAMS } from '../data/cleanAir';
import { batterySize, powerPlan, powerUse, USE_LIMITS, type PowerPlan, type PowerUse } from '../data/ownPower';
import { MONTHS } from '../data/reportData';
import { EXAMPLE_PRICES, formatMoney, formatMwh } from '../data/results';
import { pumpSetup } from '../data/water';
import { useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import { NumberBox, Switch } from './ControlParts';
import { NumberBox as PriceBox } from './MoneyTool';
import { Figures, PageFrame, Section } from './PageFrame';
import { quietButton, Readings } from './Readings';

const PARTS = [
  { key: 'direct', name: 'Straight from the panels', fill: 'var(--color-chart)', dot: 'bg-chart' },
  { key: 'stored', name: 'From the battery', fill: 'var(--color-chart-pick)', dot: 'bg-chart-pick' },
  { key: 'bought', name: 'Bought from the grid', fill: 'var(--color-chart-other)', dot: 'bg-chart-other' },
] as const;

const amount = (kwh: number) => (kwh >= 10_000 ? formatMwh(kwh) : `${Math.round(kwh).toLocaleString('en')} kWh`);
const short = (kwh: number) => (kwh >= 1000 ? `${(kwh / 1000).toFixed(1)}k` : String(Math.round(kwh)));

/** Where the used power comes from in each month. */
function MonthUse({ months }: { months: PowerPlan['months'] }) {
  const most = Math.max(...months.map((m) => m.direct + m.stored + m.bought), 1);
  const tall = 120;
  return (
    <figure>
      <figcaption className="mb-1 flex flex-wrap gap-x-5 text-sm">
        {PARTS.map((p) => (
          <span key={p.key} className="flex items-center gap-2"><span className={`size-3 rounded-sm ${p.dot}`} />{p.name}</span>
        ))}
      </figcaption>
      <div className="overflow-x-auto max-sm:pb-3">
        <svg viewBox="0 0 600 162" className="w-full max-w-[42rem] min-w-[30rem]" role="img" aria-label="Power used in each month, in kWh">
          <line x1="0" x2="600" y1="142" y2="142" stroke="var(--color-edge)" />
          {months.map((m, i) => {
            const x = i * 50 + 12;
            let y = 142;
            return (
              <g key={MONTHS[i]}>
                <title>{`${MONTHS[i]}: ${PARTS.map((p) => `${p.name} ${Math.round(m[p.key]).toLocaleString('en')} kWh`).join(', ')}`}</title>
                {PARTS.map((p) => {
                  const h = (m[p.key] / most) * tall;
                  if (h < 0.5) return null;
                  y -= h;
                  const bar = <rect key={p.key} x={x} y={y} width="26" height={Math.max(0.5, h - 1)} rx={Math.min(2, h / 2)} fill={p.fill} />;
                  y -= 1;
                  return bar;
                })}
                <text x={x + 13} y={y - 5} textAnchor="middle" fontSize="13" fill="var(--color-ink)">{short(m.direct + m.stored + m.bought)}</text>
                <text x={x + 13} y="158" textAnchor="middle" fontSize="13" fill="var(--color-slate)">{MONTHS[i]}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

/** How much of the power stays on the farm, how much is sold, and which battery fits. */
export function OwnPower({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const prices = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices) ?? EXAMPLE_PRICES;
  const [use, keep, notSaved] = useKept('power', powerUse);
  const [pump] = useKept('water', pumpSetup);
  const change = (next: Partial<PowerUse>) => keep({ ...use, ...next });
  const plan = useMemo(() => powerPlan(layout, use, pump), [layout, use, pump]);
  const air = cleanAir(layout.site, plan.made);
  const show = (v: number) => formatMoney(v, prices.currency);
  const own = plan.direct + plan.stored;
  const share = (v: number, of: number) => (of > 0 ? Math.round((v / of) * 100) : 0);
  const fits = batterySize(plan.fits);
  const gain = own * use.buy + (plan.sold - plan.made) * prices.power;
  const number = (key: keyof typeof USE_LIMITS, label: string, unit: string) => (
    <NumberBox label={label} unit={unit} value={use[key]} min={USE_LIMITS[key][0]} max={USE_LIMITS[key][1]} onChange={(n) => change({ [key]: n })} />
  );

  return (
    <PageFrame page="power" title={`${layout.site.name} power`} onClose={onClose}>
      <main className="mx-auto max-w-[76rem] space-y-4 px-3 pt-5 pb-16 sm:px-6">
        <header>
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Use your own power</h1>
          <p className="text-slate"><span translate="no">{layout.site.name}</span>. An estimate for a usual year, not a measurement.</p>
        </header>
        {plan.made <= 0 ? (
          <Section title="No panels yet"><p>This field has no panels, so there is no power to share out.</p></Section>
        ) : (
          <>
            <Figures
              list={[
                ['Made in a year', amount(plan.made)],
                ['Used on the farm', amount(plan.used), `${share(own, plan.used)}% of it from the panels`],
                ['Sold', amount(plan.sold), `${share(plan.sold, plan.made)}% of what is made`],
                ['Bought', amount(plan.bought), plan.bought > 0 ? 'mostly at night' : undefined],
              ]}
            />
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Section title="What uses power" note="Fill in what the farm has. Look at the labels or the power bill.">
                {number('homes', 'Homes', '')}
                {number('homeDay', 'One home in a day', 'kWh')}
                {number('cold', 'Cold store in a day', 'kWh')}
                {number('machines', 'Machines by day, such as a rice mill', 'kWh')}
                <Switch label="The water pump" note="Taken from the Water page" on={use.pump} onChange={(on) => change({ pump: on })} />
              </Section>
              <Section title="Battery" note="It keeps power from the day for the night.">
                {number('battery', 'Battery you have or plan', 'kWh')}
                {plan.used <= 0 ? (
                  <p>Nothing uses power yet.</p>
                ) : fits === 0 ? (
                  <p>Nothing runs at night, so no battery is needed.</p>
                ) : (
                  <>
                    <p aria-live="polite">
                      {plan.enough
                        ? `A battery of about ${fits.toLocaleString('en')} kWh gets a usual day through its night.`
                        : `The panels cannot cover all use in every month. A battery larger than about ${fits.toLocaleString('en')} kWh adds nothing.`}
                    </p>
                    {use.battery !== fits && fits <= USE_LIMITS.battery[1] && (
                      <button type="button" onClick={() => change({ battery: fits })} className={quietButton}>Use this size</button>
                    )}
                  </>
                )}
                <p className="text-sm text-slate">Counted for a usual day. For days without sun you need the grid, a larger battery or a generator.</p>
              </Section>
              <Section title="Power used in each month, in kWh"><MonthUse months={plan.months} /></Section>
              <Section title="Money in a year">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate">Price of 1 kWh you buy</span>
                  <PriceBox wide label="Price of 1 kWh you buy" value={use.buy} onChange={(v) => v <= USE_LIMITS.buy[1] && change({ buy: v })} />
                </div>
                <Readings
                  rows={[
                    ['Power you do not have to buy', show(own * use.buy)],
                    ['Power sold', show(plan.sold * prices.power)],
                    ['Power still bought', show(-plan.bought * use.buy)],
                  ]}
                />
                <p>
                  {Math.abs(gain) < 1
                    ? 'Using the power yourself brings as much as selling all of it.'
                    : gain > 0
                      ? `Using it yourself brings ${show(gain)} a year more than selling all of it.`
                      : `Selling all of it would bring ${show(-gain)} a year more than using it yourself.`}
                </p>
                <p className="text-sm text-slate">The price for sold power is the one in the Money tool. The cost of the battery is not counted, and the Money tool still counts all power as sold.</p>
              </Section>
              <Section title="Clean air">
                <p className="font-mono text-2xl font-medium">{formatTonnes(air.tonnes)}</p>
                <p>of CO₂ kept out of the air in a year, as much as burning {Number(air.diesel.toPrecision(2)).toLocaleString('en')} litres of diesel gives off.</p>
                <p className="text-sm text-slate">
                  Power from the grid gave off {air.grid.grams} g of CO₂ for each kWh in {air.grid.name} in {GRID_YEAR}. Making the panels costs about {PANELS_GRAMS} g for each kWh, and that is taken off. The grid gets cleaner over the years, so later years save less.
                </p>
                <p className="text-sm text-slate">
                  Sources:{' '}
                  {CO2_SOURCES.map(({ name, url }, i) => (
                    <span key={url}>{i > 0 && '; '}<a href={url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{name}</a></span>
                  ))}
                </p>
              </Section>
            </div>
            {notSaved && <p className="text-alert">This browser did not save your last change.</p>}
            <p className="max-w-[46rem] text-sm text-slate">
              Worked out hour by hour for one usual day of each month. Homes use most of their power in the evening; that pattern is our own estimate. Of the power that goes into a battery, 90% comes back, and 80% of its size is used so it lasts. Ask the power company whether and how you may sell power.
            </p>
          </>
        )}
      </main>
    </PageFrame>
  );
}
