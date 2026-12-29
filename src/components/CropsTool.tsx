import { useEffect, useMemo, useState } from 'react';
import { inOrder, tryCrops, type CropTrial, type Order } from '../data/bestCrops';
import { CROPS } from '../data/crops';
import { formatDayShort } from '../data/growthModel';
import { BIGHA } from '../data/landSize';
import { EXAMPLE_PRICES, formatMoney } from '../data/results';
import { soilAt, soilFor, type Soil } from '../data/soil';
import { usePlatformStore } from '../store/usePlatformStore';
import { Choices } from './Readings';

const ORDERS: { value: Order; label: string }[] = [
  { value: 'money', label: 'Most money' },
  { value: 'harvest', label: 'Least lost to shade' },
];

const WARNINGS = {
  none: '',
  dark: 'Too dark below the panels',
  hot: 'Too hot for a good harvest',
  cold: 'Nights are too cold',
  never: 'Does not ripen here',
};

/** Tries every crop under the panels of this field. */
export function CropsTool() {
  const layout = usePlatformStore((s) => s.layout);
  const own = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices);
  const openTool = usePlatformStore((s) => s.openTool);
  const prices = own ?? EXAMPLE_PRICES;
  const [order, setOrder] = useState<Order>('money');
  const [trials, setTrials] = useState<CropTrial[] | null>(null);
  const [soil, setSoil] = useState<Soil | null>(null);

  useEffect(() => {
    setTrials(null);
    // A moment for the panel to open first; the work itself takes the page for a short time.
    const wait = setTimeout(() => setTrials(tryCrops(layout, prices)), 60);
    return () => clearTimeout(wait);
  }, [layout, prices]);

  const { origin } = layout.site;
  useEffect(() => {
    let old = false;
    setSoil(null);
    soilAt(origin).then((s) => !old && setSoil(s), () => {});
    return () => {
      old = true;
    };
  }, [origin]);

  const list = useMemo(() => trials && inOrder(trials, order), [trials, order]);
  if (list && !list.length) return <p>This field has no beds below panels, so there is nothing to try.</p>;
  const here = new Set(layout.zones.map((z) => z.plant));

  return (
    <>
      <p>All 13 crops, each tried below the panels of this field and planted on its best day.</p>
      {!own && (
        <p className="rounded-md border border-sun/40 bg-sun/10 px-3 py-2">
          The money uses example prices.{' '}
          <button type="button" onClick={() => openTool('money')} className="font-medium text-accent underline underline-offset-2">Put in your own prices</button>
        </p>
      )}
      <Choices label="Sort by" value={order} options={ORDERS} onChange={setOrder} />
      {!list ? (
        <p role="status" className="text-slate">Trying the crops</p>
      ) : (
        <ol className="divide-y divide-line">
          {list.map((t) => {
            const { crop, color } = CROPS[t.kind];
            const fit = soil ? soilFor(t.kind, soil) : 'fits';
            const notes = [
              WARNINGS[t.concern],
              fit === 'sour' ? 'The soil may be too sour' : fit === 'chalky' ? 'The soil may be too chalky' : '',
            ].filter(Boolean);
            const lost = t.concern === 'never' || t.concern === 'cold';
            return (
              <li key={t.kind} className="py-2">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium">
                    <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: color }} aria-hidden="true" />
                    <span>{crop}</span>
                    {here.has(t.kind) && <span className="ml-2 text-sm font-normal text-accent">Grows here now</span>}
                  </p>
                  <p className="font-mono text-sm whitespace-nowrap">{lost ? '–' : formatMoney(t.money * BIGHA, prices.currency)}</p>
                </div>
                {!lost && (
                  <p className="text-sm text-slate">
                    <span>{`Plant ${formatDayShort(t.season.planted)}, ready ${formatDayShort(t.season.ready!)}`}</span>
                    {t.share !== null && <span className="block">{`${Math.round(t.share * 100)}% of the harvest without panels, ${Number((t.kg * BIGHA).toPrecision(2)).toLocaleString('en')} kg a bigha`}</span>}
                  </p>
                )}
                {notes.map((n) => <p key={n} className="text-sm text-sun">{n}</p>)}
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-sm text-slate">
        The money is what one harvest on one bigha of beds leaves after the growing cost. Pests, sickness and falling prices are not counted.
        {soil && ' The soil comes from a world map, so test it before you buy seed.'}
        {' '}To change the crops of your own field, open the field menu and choose Edit.
      </p>
    </>
  );
}
