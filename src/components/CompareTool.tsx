import { useMemo, useState } from 'react';
import { EXAMPLE_PRICES, formatLand, formatMoney, formatMwh, formatShare, moneyOf, resultsOf } from '../data/results';
import { layoutFor } from '../data/siteApi';
import { usePlatformStore } from '../store/usePlatformStore';
import type { SiteLayout } from '../types/platform';
import { FieldPlan } from './FieldPlan';
import { inputBox, mainButton, quietButton } from './Readings';

const NOW = 'now';

function heights({ rows }: SiteLayout): string {
  if (!rows.length) return 'No rows';
  const list = rows.map((r) => r.height);
  const [low, high] = [Math.min(...list), Math.max(...list)];
  return low === high ? `${low} m` : `${low} to ${high} m`;
}

/** Two designs of this field next to each other. */
export function CompareTool() {
  const layout = usePlatformStore((s) => s.layout);
  const fields = usePlatformStore((s) => s.fields);
  const saved = usePlatformStore((s) => s.designs[s.layout.site.id]);
  const prices = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices);
  const { saveDesign, removeDesign, openDesign } = usePlatformStore.getState();
  const designs = useMemo(() => saved ?? [], [saved]);
  const [name, setName] = useState('');
  const [sides, setSides] = useState<[string, string]>([NOW, designs.at(-1)?.id ?? NOW]);

  const { id, climate, around } = layout.site;
  const layouts = useMemo(() => {
    const list = new Map<string, SiteLayout>();
    for (const d of designs) {
      const changed = fields.map((f) => (f.id === id ? { ...f, ...d.design } : f));
      list.set(d.id, layoutFor(id, changed, { [id]: d.design }, { climate, around }));
    }
    return list;
  }, [designs, fields, id, climate, around]);

  const pick = (side: 0 | 1, value: string) =>
    setSides(([a, b]) => (side === 0 ? [value, b] : [a, value]));
  // A design that was removed makes way for the field as it is.
  const shown = sides.map((s) => (layouts.has(s) ? s : NOW));
  const pair = shown.map((s) => layouts.get(s) ?? layout);
  const both = pair.map((l) => ({ l, r: resultsOf(l), m: moneyOf(l, prices ?? EXAMPLE_PRICES) }));
  const under = both[0].r.crops.filter((c) => c.zone.underPanels);

  const lines: { label: string; of: (side: (typeof both)[number]) => string }[] = [
    { label: 'Panel rows', of: ({ l }) => String(l.rows.length) },
    { label: 'Height', of: ({ l }) => heights(l) },
    { label: 'Most power', of: ({ r }) => `${Math.round(r.kw).toLocaleString('en')} kW` },
    { label: 'Power in a year', of: ({ r }) => formatMwh(r.kwh) },
    { label: 'Light on crops, a day', of: ({ r }) => `${r.light.toFixed(1)} mol/m²` },
    { label: 'Harvest, next to no panels', of: ({ r }) => formatShare(r.harvestShare) },
    { label: 'Land score', of: ({ r }) => formatLand(r.land) },
    ...under.map((c) => ({
      label: c.zone.crop,
      of: ({ r }: (typeof both)[number]) => {
        const it = r.crops.find((o) => o.zone.id === c.zone.id);
        return it && it.openHarvest > 0 ? formatShare(it.harvest / it.openHarvest) : 'No harvest';
      },
    })),
    {
      label: prices ? 'Left over in a year' : 'Left over in a year, example prices',
      of: ({ m }) => formatMoney(m.yearly, (prices ?? EXAMPLE_PRICES).currency),
    },
  ];

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveDesign(name.trim() || `Design ${designs.length + 1}`);
          setName('');
          const added = usePlatformStore.getState().designs[id].at(-1)!;
          setSides(([a]) => [a, added.id]);
        }}
        className="flex items-end gap-2"
      >
        <label className="min-w-0 flex-1">
          <span className="text-sm text-slate">Save the field as it is now</span>
          <input
            value={name}
            maxLength={40}
            placeholder={`Design ${designs.length + 1}`}
            onChange={(e) => setName(e.target.value)}
            className={`mt-1 w-full px-2.5 py-2 ${inputBox}`}
          />
        </label>
        <button type="submit" className={mainButton}>Save design</button>
      </form>

      {designs.length === 0 ? (
        <p className="text-slate">
          Save this design, change some rows, then open Compare again to see the two next to each other.
        </p>
      ) : (
        <>
          <table className="w-full table-fixed">
            <thead>
              <tr className="align-top">
                <td className="w-[34%]" />
                {([0, 1] as const).map((side) => (
                  <th key={side} className="pb-2 pl-2 font-normal">
                    <select
                      aria-label={side ? 'Second design' : 'First design'}
                      value={shown[side]}
                      onChange={(e) => pick(side, e.target.value)}
                      className={`w-full px-1.5 py-1.5 font-medium ${inputBox}`}
                    >
                      <option value={NOW}>Field now</option>
                      {designs.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                    <FieldPlan layout={pair[side]} className="mt-2 h-20 w-full" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map(({ label, of }) => {
                const [a, b] = both.map(of);
                return (
                  <tr key={label} className="border-t border-line">
                    <th className="py-1.5 pr-1 text-left font-normal text-slate">{label}</th>
                    {[a, b].map((text, i) => (
                      <td
                        key={i}
                        className={`py-1.5 pl-2 text-right font-mono text-sm ${a === b ? 'text-slate' : ''}`}
                      >
                        {text}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-sm text-slate">Grey numbers are the same on both sides.</p>
          <div className="border-t border-line pt-3">
            <p className="font-medium">Saved designs</p>
            <ul className="mt-1 divide-y divide-line">
              {designs.map((d) => (
                <li key={d.id} className="flex items-center gap-2 py-1.5">
                  <span className="mr-auto min-w-0 truncate">{d.name}</span>
                  <button type="button" onClick={() => openDesign(d.id)} className={quietButton}>
                    Use<span className="sr-only"> {d.name}</span>
                  </button>
                  <button type="button" onClick={() => removeDesign(d.id)} className={`${quietButton} text-alert`}>
                    Remove<span className="sr-only"> {d.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}
