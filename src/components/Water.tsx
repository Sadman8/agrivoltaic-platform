import { MONTHS } from '../data/reportData';
import { WEATHER_SOURCE } from '../data/realWeather';
import { LOADS, formatHours, formatWater, PUMP_GIVES, pumpSetup, pumpSize, REACHES, SETUP_LIMITS, WATER_SOURCES, waterPlan, type Method, type PumpSetup, type WaterPlan } from '../data/water';
import { useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import { NumberBox } from './ControlParts';
import { Figures, PageFrame, Section } from './PageFrame';
import { Choices, mainButton, Readings } from './Readings';

const METHODS: { value: Method; label: string }[] = [
  { value: 'drip', label: 'Drip lines' },
  { value: 'sprinkler', label: 'Sprinklers' },
  { value: 'surface', label: 'Furrows' },
];

/** Water to pump in each month, with what the rain gives on top when that is known. */
function MonthWater({ plan }: { plan: WaterPlan }) {
  const { months, rain } = plan;
  const most = Math.max(...months.map((m, i) => m + (rain?.[i] ?? 0)), 1);
  const tall = 120;
  const number = (m3: number) => (m3 >= 1000 ? `${(m3 / 1000).toFixed(1)}k` : String(Math.round(m3)));
  return (
    <figure>
      {rain && (
        <figcaption className="mb-1 flex flex-wrap gap-x-5 text-sm">
          <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-chart" />From the pump</span>
          <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-chart-other" />From rain</span>
        </figcaption>
      )}
      <div className="overflow-x-auto max-sm:pb-3">
        <svg viewBox="0 0 600 162" className="w-full max-w-[42rem] min-w-[30rem]" role="img" aria-label="Water to pump in each month, in m³">
          <line x1="0" x2="600" y1="142" y2="142" stroke="var(--color-edge)" />
          {months.map((m3, i) => {
            const h = (m3 / most) * tall;
            const sky = ((rain?.[i] ?? 0) / most) * tall;
            const gap = h > 0.5 && sky > 0.5 ? 2 : 0;
            const x = i * 50 + 12;
            return (
              <g key={MONTHS[i]}>
                <title>{`${MONTHS[i]}: ${Math.round(m3).toLocaleString('en')} m³ from the pump${rain ? `, ${Math.round(rain[i]).toLocaleString('en')} m³ from rain` : ''}`}</title>
                <rect x={x} width="26" y={142 - h} height={h} rx={Math.min(3, h / 2)} fill="var(--color-chart)" />
                <rect x={x} width="26" y={142 - h - gap - sky} height={sky} rx={Math.min(3, sky / 2)} fill="var(--color-chart-other)" />
                <text x={x + 13} y={136 - h - gap - sky} textAnchor="middle" fontSize="13" fill="var(--color-ink)">{number(m3)}</text>
                <text x={x + 13} y="158" textAnchor="middle" fontSize="13" fill="var(--color-slate)">{MONTHS[i]}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

function Rain() {
  const climate = usePlatformStore((s) => s.layout.site.climate);
  const weather = usePlatformStore((s) => s.weather);
  const setRealWeather = usePlatformStore((s) => s.setRealWeather);
  if (climate?.rain) {
    return (
      <p className="text-sm text-slate">
        Rain and warmth: the average of {climate.years}. Weather data by{' '}
        <a href={WEATHER_SOURCE.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{WEATHER_SOURCE.name}</a>.
      </p>
    );
  }
  return (
    <div className="space-y-2 rounded-md border border-sun/50 bg-sun/10 px-3 py-2">
      <p>Rain is not counted yet, so in wet months the real need is lower. The warmth is only typical for this distance from the equator.</p>
      <button type="button" disabled={weather === 'loading'} onClick={() => void setRealWeather(true)} className={mainButton}>
        {weather === 'loading' ? 'Getting the weather…' : 'Use real past weather and rain'}
      </button>
      {weather === 'failed' && <p className="text-alert">The weather service did not answer. Check the internet and try again.</p>}
      <p className="text-sm text-slate">Only a rounded location, about 1 km, is sent to {WEATHER_SOURCE.name}.</p>
    </div>
  );
}

const kw = (value: number) => (value < 1 ? `${Math.max(1, Math.round(value * 100) * 10)} W` : `${value.toFixed(1)} kW`);
const kwh = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString('en')} kWh`;

/** How much water the crops need, and which pump, panels and battery that takes. */
export function Water({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const [setup, keep] = useKept('water', pumpSetup);
  const change = (next: Partial<PumpSetup>) => keep({ ...setup, ...next });
  const plan = waterPlan(layout, setup.method);
  const size = pumpSize(layout, plan, setup);
  const { busiest } = plan;
  const month = MONTHS[busiest.month];
  const hoursFor = (m3: number) => (m3 * 1000) / size.flow / 60;
  const number = (key: 'lift' | 'hours' | 'cloudy' | 'cameras' | 'lights', label: string, unit: string) => (
    <NumberBox label={label} unit={unit} value={setup[key]} min={SETUP_LIMITS[key][0]} max={SETUP_LIMITS[key][1]} onChange={(n) => change({ [key]: n })} />
  );

  return (
    <PageFrame page="water" title={`${layout.site.name} water`} onClose={onClose}>
      <main className="mx-auto max-w-[76rem] space-y-4 px-3 pt-5 pb-16 sm:px-6">
        <header>
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Water and pump</h1>
          <p className="text-slate"><span translate="no">{layout.site.name}</span>. An estimate for a usual year, not a measurement.</p>
        </header>
        {plan.total <= 0 ? (
          <Section title="Water for the crops">
            <p>{plan.crops.length ? 'Rain gives these crops all they need, so nothing has to be pumped.' : 'No crop grows here, so no water is needed.'}</p>
            <Rain />
          </Section>
        ) : (
          <>
            <Figures
              list={[
                ['To pump in a year', formatWater(plan.total)],
                ['Busiest days', formatWater(busiest.perDay), `a day in ${month}`],
                ['Pump needed', `${Math.round(size.flow).toLocaleString('en')} litres`, 'a minute'],
                ['Saved by the shade', plan.saved > 0 ? formatWater(plan.saved) : 'Nothing', plan.saved > 0 ? `${Math.round((plan.saved / (plan.total + plan.saved)) * 100)}% less than without panels` : undefined],
              ]}
            />
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <div className="grid min-w-0 gap-4">
                <Section title="Water each month, in m³" note={plan.rain ? 'The number is what the pump has to give. 1 m³ is 1,000 litres.' : '1 m³ is 1,000 litres.'}>
                  <MonthWater plan={plan} />
                  <Rain />
                </Section>
                <Section title="Each crop in a week">
                  <div className="overflow-x-auto max-sm:pb-2">
                    <table className="w-full">
                      <thead className="text-sm text-slate">
                        <tr>
                          <th scope="col" className="py-1 text-left font-normal">Crop</th>
                          <th scope="col" className="py-1 pl-3 text-right font-normal">Usual week</th>
                          <th scope="col" className="py-1 pl-3 text-right font-normal">Busiest week</th>
                          <th scope="col" className="py-1 pl-3 text-right font-normal">Pump runs in that week</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums">
                        {plan.crops.map((c) => (
                          <tr key={c.id} className="border-t border-line">
                            <th scope="row" className="py-1.5 text-left font-normal">
                              <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: c.zone.color }} />
                              {c.zone.name}
                            </th>
                            {c.total < 0.5 ? (
                              <td colSpan={3} className="pl-3 text-right text-slate">Rain is enough</td>
                            ) : (
                              <>
                                <td className="pl-3 text-right whitespace-nowrap">{formatWater(c.week)}</td>
                                <td className="pl-3 text-right whitespace-nowrap">{formatWater(c.most)} <span className="text-slate">{MONTHS[c.mostIn]}</span></td>
                                <td className="pl-3 text-right whitespace-nowrap">{formatHours(hoursFor(c.most))}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Section>
              </div>

              <div className="grid min-w-0 gap-4">
                <Section title="How you water">
                  <Choices label="How you water" value={setup.method} options={METHODS} onChange={(method) => change({ method })} />
                  <p className="text-sm text-slate">
                    About {Math.round(REACHES[setup.method] * 100)}% of the pumped water reaches the roots this way.
                    {plan.crops.some((c) => c.zone.plant === 'rice') && ' Rice always counts as a flooded field.'}
                  </p>
                  {number('lift', 'Height the water is lifted', 'm')}
                  {number('hours', 'Pump runs on the busiest days', 'hours')}
                </Section>
                <Section title="Pump and battery" note="What to ask a supplier for.">
                  {number('cloudy', 'Days without sun to get through', 'days')}
                  <Choices
                    label="Water on days without sun"
                    value={setup.store}
                    options={[{ value: 'tank', label: 'Water from a tank' }, { value: 'battery', label: 'Pump on a battery' }]}
                    onChange={(store) => change({ store })}
                  />
                  {number('cameras', 'Cameras', '')}
                  {number('lights', 'Lights', '')}
                  <div className="border-t border-line pt-2" aria-live="polite">
                    <Readings
                      rows={[
                        ['Pump gives', `${Math.round(size.flow).toLocaleString('en')} litres a minute`],
                        ['Pump motor', kw(size.motor)],
                        ['Panels for the pump', kw(size.pumpPanels)],
                        ['Panels for cameras, lights and control box', kw(size.smallPanels)],
                        ...(size.count !== null ? [['Together, in panels like yours', String(size.count)] as [string, string]] : []),
                        ['Battery', kwh(size.battery)],
                        ...(size.tank > 0 ? [['Water tank', formatWater(size.tank)] as [string, string]] : []),
                      ]}
                    />
                  </div>
                  {size.ownDay > 0 && (
                    <p>
                      {size.ownDay > size.pumpDay + size.smallDay
                        ? `The panels on this field make about ${kwh(size.ownDay)} a day in ${month}. The pump takes ${kwh(size.pumpDay)} of that, so no extra panels are needed if it is connected to them.`
                        : `The panels on this field make about ${kwh(size.ownDay)} a day in ${month}. The pump needs ${kwh(size.pumpDay)}, so it needs panels of its own.`}
                    </p>
                  )}
                </Section>
              </div>
            </div>
            <details className="rounded-md border border-line bg-raise p-4">
              <summary className="cursor-pointer font-semibold">How this is worked out</summary>
              <div className="mt-2 max-w-[46rem] space-y-2 text-slate">
                <p>
                  First, how much water short grass would use on each day, from the warmth and the height of the sun. Then
                  that times a number for each crop and its age, from FAO tables. Ginger and turmeric are not in
                  those tables, so they count as other root crops.
                </p>
                <p>Shade lowers the part of the water use that comes from the sun. We take that part as 70%, which is our own estimate.</p>
                <p>
                  Rice also gets 300 mm to fill the field and 6 mm a day that sinks into the ground. Clay loses less, sand more.
                </p>
                <p>
                  Pump and motor turn {Math.round(PUMP_GIVES * 100)}% of the power into lifted water. A camera uses {LOADS.camera} W, a light{' '}
                  {LOADS.light} W for {LOADS.lightHours} hours a night and the control box {LOADS.box} W. Look at the labels of the real ones.
                </p>
                <p>
                  Sources:{' '}
                  {WATER_SOURCES.map(({ name, url }, i) => (
                    <span key={url}>
                      {i > 0 && '; '}
                      <a href={url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{name}</a>
                    </span>
                  ))}
                </p>
              </div>
            </details>
          </>
        )}
      </main>
    </PageFrame>
  );
}
