import { useState } from 'react';
import { cleanAir, formatTonnes } from '../data/cleanAir';
import { formatBigha } from '../data/landSize';
import { logoFrom, offerFrom, sellerFrom, type Offer, type Seller } from '../data/offer';
import { powerUse } from '../data/ownPower';
import { KINDS, panelOf } from '../data/panelTypes';
import { partExtras, partPrices, partsOf, sumOf } from '../data/parts';
import { EXAMPLE_PRICES, formatMoney, formatMwh, formatShare, moneyOf, resultsOf } from '../data/results';
import { isSample } from '../data/siteApi';
import { formatWater, pumpSetup, waterPlan } from '../data/water';
import { areaOf } from '../geo/shapes';
import { useControlStore } from '../store/useControlStore';
import { useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import { sceneLink } from '../three/sceneLink';
import { FieldPlan } from './FieldPlan';
import { PageFrame, Section } from './PageFrame';
import { inputBox, mainButton, quietButton } from './Readings';

const longDay = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function TextLine({ label, value, most, onChange, ...rest }: { label: string; value: string; most: number; placeholder?: string; onChange: (text: string) => void }) {
  return (
    <label className="block">
      <span className="text-sm text-slate">{label}</span>
      <input {...rest} value={value} maxLength={most} onChange={(e) => onChange(e.target.value)} className={`mt-1 w-full px-2.5 py-2 ${inputBox}`} />
    </label>
  );
}

/** A price that may be left empty. */
function PriceLine({ value, usual, onChange }: { value: number | null; usual: string; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  return (
    <label className="block">
      <span className="text-sm text-slate">Your price</span>
      <input
        inputMode="numeric"
        value={text}
        placeholder={usual}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(/[\s,]/g, ''));
          onChange(e.target.value.trim() && n > 0 && n <= 1e12 ? n : null);
        }}
        className={`mt-1 w-full px-2.5 py-2 font-mono ${inputBox}`}
      />
    </label>
  );
}

function Rows({ list }: { list: [label: string, value: string][] }) {
  return (
    <dl className="divide-y divide-line">
      {list.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-1">
          <dt className="text-slate">{label}</dt>
          <dd className="text-right font-medium whitespace-nowrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** An offer for a customer, on one or two sheets of paper, to print or save as a PDF. */
export function OfferPage({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const own = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices);
  const openTool = usePlatformStore((s) => s.openTool);
  const now = useControlStore((s) => Date.parse(`${s.now.slice(0, 10)}T12:00:00Z`));
  const [seller, keepSeller, notSaved] = useKept('seller', sellerFrom, 'all');
  const [offer, keepOffer] = useKept('offer', offerFrom);
  const [{ method }] = useKept('water', pumpSetup);
  const [{ battery }] = useKept('power', powerUse);
  const [partCosts] = useKept('parts', partPrices, 'all');
  const [extras] = useKept('parts', partExtras);
  const [picture] = useState(() => sceneLink.current?.picture() ?? null);
  const [badLogo, setBadLogo] = useState(false);
  const say = (change: Partial<Seller>) => keepSeller({ ...seller, ...change });
  const set = (change: Partial<Offer>) => keepOffer({ ...offer, ...change });

  const { site, rows } = layout;
  const prices = own ?? EXAMPLE_PRICES;
  const { currency } = prices;
  const r = resultsOf(layout);
  const money = moneyOf(layout, prices);
  const parts = partsOf(layout, battery);
  const costs = sumOf(parts, partCosts, extras);
  const counted = parts.length > 0 && costs.open === 0;
  const usual = counted ? costs.total : money.build;
  const price = offer.price ?? usual;
  const extra = money.yearly - money.yearlyWithout;
  const years = price > 0 && extra > 0 ? price / extra : null;
  const area = areaOf(site.outline);
  const show = (v: number) => formatMoney(v, currency);
  const heights = [...new Set(rows.map((x) => x.height))].sort((a, b) => a - b);
  const water = waterPlan(layout, method);
  const customer = offer.customer.trim();

  const kilos = new Map<string, { kg: number; full: number; got: number }>();
  for (const { zone, area: beds, harvest, openHarvest } of r.crops) {
    const line = kilos.get(zone.crop) ?? { kg: 0, full: 0, got: 0 };
    line.kg += harvest * prices.crops[zone.plant].yield * beds;
    line.full += openHarvest * beds;
    line.got += harvest * beds;
    kilos.set(zone.crop, line);
  }

  return (
    <PageFrame page="offer" title={customer ? `Offer for ${customer}` : `Offer, ${site.name}`} onClose={onClose} className="report">
      <div className="mx-auto grid max-w-[76rem] items-start gap-5 px-3 pt-5 pb-16 sm:px-6 lg:grid-cols-[19rem_minmax(0,1fr)] print:block print:max-w-none print:p-0">
        <div className="print-hide grid gap-4 lg:sticky lg:top-18">
          <header>
            <h1 id="page-title" className="text-2xl leading-tight font-semibold">Customer offer</h1>
            <p className="text-slate">Fill this in, then print it or save it as a PDF. The numbers come from the design.</p>
          </header>
          {!own && (
            <p className="rounded-md border border-sun/50 bg-sun/10 px-3 py-2">
              The money still uses example prices.{' '}
              <button type="button" onClick={() => openTool('money')} className="font-medium text-accent underline underline-offset-2">Put in your own prices</button>{' '}
              before you give this to a customer.
            </p>
          )}
          <Section title="You">
            <TextLine label="Your name or company" value={seller.name} most={80} onChange={(name) => say({ name })} />
            <TextLine label="Phone or address" value={seller.contact} most={200} onChange={(contact) => say({ contact })} />
            <div>
              <span className="text-sm text-slate">Logo</span>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <label className={`${quietButton} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-accent`}>
                  {seller.logo ? 'Choose another picture' : 'Choose a picture'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const logo = await logoFrom(file);
                        setBadLogo(false);
                        say({ logo });
                      } catch {
                        setBadLogo(true);
                      }
                    }}
                  />
                </label>
                {seller.logo && <button type="button" onClick={() => say({ logo: '' })} className={quietButton}>Remove</button>}
              </div>
              {badLogo && <p role="alert" className="mt-1 text-sm text-alert">This file could not be opened as a picture. Try a PNG or JPG file.</p>}
            </div>
          </Section>
          <Section title="This offer">
            <TextLine label="Customer" value={offer.customer} most={80} onChange={(text) => set({ customer: text })} />
            <PriceLine key={site.id} value={offer.price} usual={show(usual)} onChange={(v) => set({ price: v })} />
            <p className="text-sm text-slate">
              {counted ? 'Left empty, it is the sum of your parts list with your work and profit.' : 'Left empty, it is the cost to build from the Money tool, without any profit for you.'}
            </p>
            <button type="button" onClick={() => openTool('parts')} className={quietButton}>Open the parts list</button>
            <label className="flex items-center justify-between gap-3">
              <span className="text-slate">Stands for</span>
              <select value={offer.days} onChange={(e) => set({ days: Number(e.target.value) })} className={`px-2 py-1.5 ${inputBox}`}>
                {[...new Set([7, 14, 30, 60, 90, offer.days])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} days</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm text-slate">Anything to add</span>
              <textarea value={offer.note} maxLength={600} rows={3} onChange={(e) => set({ note: e.target.value })} className={`mt-1 w-full px-2.5 py-2 ${inputBox}`} />
            </label>
          </Section>
          {notSaved && <p className="text-alert">This browser did not save your last change.</p>}
          <p className="text-sm text-slate">Names and the logo stay in this browser. Nothing is sent.</p>
          <button type="button" onClick={() => window.print()} className={mainButton}>Print or save as PDF</button>
        </div>

        <article aria-label="The offer" className="sheet min-w-0 space-y-5 rounded-md p-5 sm:p-8 print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-edge pb-4">
            <div className="flex min-w-0 items-center gap-4" translate="no">
              {seller.logo && <img src={seller.logo} alt="" className="max-h-14 max-w-40 object-contain" />}
              <div className="min-w-0">
                <p className="text-lg font-semibold">{seller.name.trim() || 'Your name or company'}</p>
                {seller.contact.trim() && <p className="text-sm text-slate">{seller.contact}</p>}
              </div>
            </div>
            <div className="text-sm text-slate sm:text-right">
              <p>{longDay(now)}</p>
              <p>Stands until {longDay(now + offer.days * 86_400_000)}</p>
            </div>
          </header>

          <div>
            <h2 className="text-2xl leading-tight font-semibold">Solar panels above your crops</h2>
            <p className="mt-1 text-slate">
              {customer && <>Customer: <span className="font-medium text-ink" translate="no">{customer}</span>. </>}
              <span translate={isSample(site.id) ? undefined : 'no'}>{site.name}</span>, {formatBigha(area)} ({(area / 10_000).toFixed(2)} hectares).
              {isSample(site.id) && ' This is a sample field, not a real farm.'}
            </p>
          </div>

          <figure className="report-block">
            {picture ? (
              <img src={picture} alt="The field with its panels and crops in 3D" className="w-full rounded" />
            ) : (
              <FieldPlan layout={layout} className="max-h-80 w-full" />
            )}
            <figcaption className="mt-1 text-sm text-slate">
              {picture ? 'A drawing of the plan, not a photo.' : 'The field from above.'}
              {picture && <span className="print-hide"> It shows the field the way you left it in 3D. Turn it there for another side.</span>}
            </figcaption>
          </figure>

          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 print:grid-cols-2">
            <section className="report-block">
              <h3 className="text-base font-semibold">What is built</h3>
              <Rows
                list={[
                  ['Solar panels', r.panels.toLocaleString('en')],
                  ...(r.panels ? [['Kind of panel', KINDS[panelOf(layout.tracker).kind].label] as [string, string]] : []),
                  ['Most power', `${Math.round(r.kw).toLocaleString('en')} kW`],
                  ['Panel rows', String(rows.length)],
                  ...(heights.length ? [['Height above the ground', heights.length === 1 ? `${heights[0]} m` : `${heights[0]} to ${heights.at(-1)} m`] as [string, string]] : []),
                ]}
              />
            </section>
            <section className="report-block">
              <h3 className="text-base font-semibold">What it gives in a year</h3>
              <Rows
                list={[
                  ['Power', formatMwh(r.kwh)],
                  ['Harvest, next to no panels', formatShare(r.harvestShare)],
                  ...(r.kwh > 0 ? [['CO₂ kept out of the air', formatTonnes(cleanAir(site, r.kwh).tonnes)] as [string, string]] : []),
                  ...(water.saved > 1 ? [['Water saved by the shade', formatWater(water.saved)] as [string, string]] : []),
                ]}
              />
            </section>
          </div>

          <section className="report-block">
            <h3 className="text-base font-semibold">Crops</h3>
            <table className="mt-1 w-full">
              <thead className="text-sm text-slate">
                <tr>
                  <th scope="col" className="py-1 text-left font-normal">Crop</th>
                  <th scope="col" className="py-1 text-right font-normal">Kilograms a year</th>
                  <th scope="col" className="py-1 text-right font-normal">Next to no panels</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {[...kilos].map(([crop, { kg, full, got }]) => (
                  <tr key={crop} className="border-t border-line">
                    <th scope="row" className="py-1 text-left font-normal">{crop}</th>
                    <td className="text-right">{Number(kg.toPrecision(2)).toLocaleString('en')}</td>
                    <td className="text-right">{full > 0 ? formatShare(got / full) : 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {extras.inOffer && parts.length > 0 && (
            <section className="report-block">
              <h3 className="text-base font-semibold">Parts</h3>
              <table className="mt-1 w-full">
                <thead className="text-sm text-slate">
                  <tr>
                    <th scope="col" className="py-1 text-left font-normal">Part</th>
                    <th scope="col" className="py-1 text-right font-normal">How many</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {parts.map((p) => (
                    <tr key={p.id} className="border-t border-line">
                      <th scope="row" className="py-1 text-left font-normal"><span>{p.name}</span> <span className="text-sm text-slate">{p.id === 'battery' ? '' : p.detail}</span></th>
                      <td className="text-right whitespace-nowrap">{`${p.count.toLocaleString('en')}${p.unit === 'metre' ? ' m' : p.unit === 'kWh' ? ' kWh' : ''}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-sm text-slate">A first count. The final plan can need other numbers.</p>
            </section>
          )}

          <section className="report-block rounded-md border border-edge p-4">
            <h3 className="text-base font-semibold">Price</h3>
            <p className="mt-1 text-3xl font-semibold">{show(price)}</p>
            <div className="mt-2 grid gap-x-8 sm:grid-cols-2 print:grid-cols-2">
              <Rows list={[['Power sold in a year', show(money.powerIncome)], ['Yearly care', show(money.care)]]} />
              <Rows list={[['More left over than with crops only, in a year', show(extra)], ['Paid back after', years === null ? 'Never' : `${years.toFixed(1)} years`]]} />
            </div>
            {!own && <p className="mt-2 text-sm text-alert">Worked out with example prices, not with real ones.</p>}
          </section>

          {offer.note.trim() && <p className="report-block whitespace-pre-line" translate="no">{offer.note}</p>}

          <p className="report-block text-sm text-slate">
            These are estimates from simple formulas for a usual year, not a promise. Weather, prices and harvests change.
            Taxes, loans, repairs and the connection to the power grid are not counted.
            {site.climate ? ` Weather: average of ${site.climate.years}, by Open-Meteo.com.` : ' Weather: typical for this distance from the equator, not measured.'}
            {r.kwh > 0 && ' CO₂: grid numbers by Ember and Our World in Data, less what making the panels gives off.'}
            {picture && site.around && ' Map in the picture: © OpenStreetMap, OpenMapTiles, OpenFreeMap; building heights: Google, estimated.'}
          </p>

          <div className="report-block grid grid-cols-2 gap-10 pt-10 text-sm text-slate">
            <p className="border-t border-edge pt-1">Seller, date</p>
            <p className="border-t border-edge pt-1">Customer, date</p>
          </div>
        </article>
      </div>
    </PageFrame>
  );
}
