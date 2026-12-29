import { useState } from 'react';
import { powerUse } from '../data/ownPower';
import { partExtras, partPrices, partsOf, sumOf, type PartExtras, type PartId } from '../data/parts';
import { EXAMPLE_PRICES, formatMoney } from '../data/results';
import { useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import { Switch } from './ControlParts';
import { inputBox, mainButton, Readings } from './Readings';

/** A price that may be empty while it is not known. */
function OpenPrice({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      placeholder="Price"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const clean = e.target.value.replace(/[\s,]/g, '');
        const n = Number(clean);
        onChange(clean && n >= 0 && n <= 1e9 ? n : undefined);
      }}
      onBlur={() => setText(value === undefined ? '' : String(value))}
      className={`w-24 px-2 py-1 text-right font-mono text-sm ${inputBox}`}
    />
  );
}

/** Everything a field is built from, with a person's own prices. */
export function PartsTool() {
  const layout = usePlatformStore((s) => s.layout);
  const currency = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices?.currency) ?? EXAMPLE_PRICES.currency;
  const openTool = usePlatformStore((s) => s.openTool);
  const [{ battery }] = useKept('power', powerUse);
  const [prices, keepPrices, notSaved] = useKept('parts', partPrices, 'all');
  const [extras, keepExtras] = useKept('parts', partExtras);
  const list = partsOf(layout, battery);
  const sum = sumOf(list, prices, extras);
  const show = (v: number) => formatMoney(v, currency);
  const set = (id: PartId, v: number | undefined) => {
    const each = { ...prices.each };
    if (v === undefined) delete each[id];
    else each[id] = v;
    keepPrices({ each });
  };
  const extra = (change: Partial<PartExtras>) => keepExtras({ ...extras, ...change });

  if (!list.length) return <p>This field has no panels, so no parts are needed.</p>;
  return (
    <>
      <p>Counted from the design. Type what one of each costs you; the prices stay the same for all your fields.</p>
      <ul className="divide-y divide-line">
        {list.map((p) => {
          const each = prices.each[p.id];
          return (
            <li key={p.id} className="py-2">
              <div className="flex items-start justify-between gap-3">
                <p>
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-sm text-slate">{p.detail}</span>
                </p>
                <p className="text-right font-mono text-sm whitespace-nowrap">
                  <span>{p.count.toLocaleString('en')}</span>
                  {['metre', 'kWh'].includes(p.unit) && <span>{p.unit === 'metre' ? ' m' : ' kWh'}</span>}
                </p>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm text-slate">
                  <OpenPrice label={`Price for one: ${p.name}`} value={each} onChange={(v) => set(p.id, v)} />
                  <span>{p.unit === 'metre' ? 'a metre' : p.unit === 'kWh' ? 'a kWh' : 'each'}</span>
                </span>
                <span className="font-mono text-sm">{each === undefined ? '' : show(each * p.count)}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="space-y-1.5 border-t border-line pt-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate">Work, transport and permits</span>
          <OpenPrice key={`w${layout.site.id}`} label="Work, transport and permits" value={extras.work || undefined} onChange={(v) => extra({ work: v ?? 0 })} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate">Your profit, %</span>
          <OpenPrice key={`p${layout.site.id}`} label="Your profit, %" value={extras.profit || undefined} onChange={(v) => extra({ profit: Math.min(500, v ?? 0) })} />
        </div>
      </div>
      <Readings rows={[['Parts', show(sum.parts)], ['All together', show(sum.total)]]} />
      {sum.open > 0 ? (
        <p className="text-sun">{sum.open === 1 ? 'One part still has no price, so it is not in the sum.' : `${sum.open} parts still have no price, so they are not in the sum.`}</p>
      ) : (
        <p className="text-leaf">Every part has a price. The customer offer uses this sum.</p>
      )}
      <Switch label="Show the parts in the offer" note="Only what and how many, not what you pay" on={extras.inOffer} onChange={(inOffer) => extra({ inOffer })} />
      <button type="button" onClick={() => openTool('offer')} className={`w-full ${mainButton}`}>Open the offer</button>
      {notSaved && <p className="text-alert">This browser did not save your last change.</p>}
      <p className="text-sm text-slate">
        A first count for talking to a supplier, not a plan to build from. The supplier and an engineer must check it. Switches, lightning protection, earthing, the grid connection and small parts are not in it.
      </p>
    </>
  );
}
