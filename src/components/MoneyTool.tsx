import { useEffect, useState } from 'react';
import { CROPS } from '../data/crops';
import { EXAMPLE_PRICES, formatMoney, formatMwh, moneyOf, resultsOf } from '../data/results';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropPrices, Prices } from '../types/platform';
import { inputBox, quietButton, Readings } from './Readings';

/** Keeps the text while someone types, so "0." is not thrown away. */
export function NumberBox(props: { label: string; value: number; wide?: boolean; onChange: (v: number) => void }) {
  const { label, value, wide, onChange } = props;
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // Only a new value from outside may replace what someone is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      type="number"
      min={0}
      step="any"
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isFinite(n) && n >= 0 && n <= 1e9) onChange(n);
      }}
      onBlur={() => setText(String(value))}
      className={`${wide ? 'w-28' : 'w-20'} min-w-0 px-2 py-1 text-right font-mono text-sm ${inputBox}`}
    />
  );
}

const COLUMNS: { key: keyof CropPrices; name: string }[] = [
  { key: 'price', name: 'Price of 1 kg' },
  { key: 'yield', name: 'Full harvest, kg/m²' },
  { key: 'cost', name: 'Growing cost, 1 m²' },
];

/** What the field earns and costs in a year, with a person's own prices. */
export function MoneyTool() {
  const layout = usePlatformStore((s) => s.layout);
  const own = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices);
  const setPrices = usePlatformStore((s) => s.setPrices);
  const prices = own ?? EXAMPLE_PRICES;
  const { currency } = prices;
  const money = moneyOf(layout, prices);
  const { kwh } = resultsOf(layout);
  const show = (v: number) => formatMoney(v, currency);
  const set = (change: Partial<Prices>) => setPrices({ ...prices, ...change });
  const kinds = money.crops.map((c) => c.kind);

  const general: { key: 'power' | 'build' | 'buildHigher' | 'care'; name: string }[] = [
    { key: 'power', name: 'Price of 1 kWh of power' },
    { key: 'build', name: 'Building 1 kW of panels, 2.5 m high' },
    { key: 'buildHigher', name: 'Extra for each metre higher, 1 kW' },
    { key: 'care', name: 'Yearly care for 1 kW' },
  ];

  return (
    <>
      {!own && (
        <p className="rounded-md border border-sun/40 bg-sun/10 px-3 py-2">
          These are example prices for Bangladesh, and some are rough guesses. Type your own below.
        </p>
      )}
      <div>
        <p className="text-slate">Left over in a year</p>
        <p className="font-mono text-2xl font-medium">{show(money.yearly)}</p>
        <p className="text-sm text-slate">
          With crops and no panels it would be {show(money.yearlyWithout)}.
        </p>
      </div>
      <Readings
        rows={[
          [`Power sold, ${formatMwh(kwh)}`, show(money.powerIncome)],
          ...money.crops.map((c): [string, string] => [
            `${c.name}, ${(Math.round(c.kg / 10) * 10).toLocaleString('en')} kg`,
            show(c.income),
          ]),
          ['Growing the crops', show(-money.crops.reduce((sum, c) => sum + c.cost, 0))],
          ['Looking after the panels', show(-money.care)],
        ]}
      />
      <Readings
        rows={[
          ['Building the panels, once', show(money.build)],
          [
            'Paid back after',
            money.years === null
              ? 'Never, at these prices'
              : money.years > 100
                ? 'More than 100 years'
                : `${money.years.toFixed(1)} years`,
          ],
        ]}
      />

      <fieldset className="space-y-1.5 border-t border-line pt-3">
        <legend className="sr-only">Your prices</legend>
        <p className="font-medium" aria-hidden="true">Your prices</p>
        <label className="flex items-center justify-between gap-3">
          <span className="text-slate">Currency</span>
          <input
            value={currency}
            maxLength={5}
            onChange={(e) => set({ currency: e.target.value })}
            className={`w-28 px-2 py-1 text-right ${inputBox}`}
          />
        </label>
        {general.map(({ key, name }) => (
          <div key={key} className="flex items-center justify-between gap-3">
            <span className="text-slate">{name}</span>
            <NumberBox wide label={name} value={prices[key]} onChange={(v) => set({ [key]: v })} />
          </div>
        ))}
      </fieldset>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left align-bottom text-slate">
            <tr>
              <th className="py-1 pr-2 font-normal">Crop</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="py-1 pl-1 text-right font-normal">{c.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {kinds.map((kind) => (
              <tr key={kind}>
                <th className="py-0.5 pr-2 text-left font-normal">{CROPS[kind].crop}</th>
                {COLUMNS.map(({ key, name }) => (
                  <td key={key} className="py-0.5 pl-1 text-right">
                    <NumberBox
                      label={`${CROPS[kind].crop}: ${name}`}
                      value={prices.crops[kind][key]}
                      onChange={(v) =>
                        set({ crops: { ...prices.crops, [kind]: { ...prices.crops[kind], [key]: v } } })
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {own && (
        <button type="button" onClick={() => setPrices()} className={quietButton}>
          Go back to the example prices
        </button>
      )}
      <p className="text-sm text-slate">
        A simple estimate. It leaves out taxes, loans, repairs and price changes, and counts every crop you
        planned for the year. Ask a specialist before you invest.
      </p>
    </>
  );
}
