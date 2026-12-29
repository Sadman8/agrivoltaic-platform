import { ExternalLink } from 'lucide-react';
import { createPortal } from 'react-dom';
import { CROP_KINDS, CROPS } from '../data/crops';
import { appSays, CHECKS, STUDIES, type Check, type Study } from '../data/research';
import { formatLand, formatShare, landMeaning, resultsOf } from '../data/results';
import { SHADE_CURVES, SHADE_GROUP, shadeResponse, type ShadeCurve, type ShadeGroup } from '../data/shadeResponse';
import { usePlatformStore } from '../store/usePlatformStore';
import { mainButton } from './Readings';
import { usePage } from './usePage';

const W = 230;
const H = 120;
const PAD = { left: 34, right: 8, top: 8, bottom: 20 };
const MOST_SHADE = 0.8;
const HIGHEST = 1.2;
const x = (shade: number) => PAD.left + (shade / MOST_SHADE) * (W - PAD.left - PAD.right);
const y = (share: number) => H - PAD.bottom - (share / HIGHEST) * (H - PAD.top - PAD.bottom);

function line(group: ShadeGroup, from: number, to: number): string {
  const steps = 24;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const shade = from + ((to - from) * i) / steps;
    return `${i ? 'L' : 'M'}${x(shade).toFixed(1)} ${y(shadeResponse(group, shade)).toFixed(1)}`;
  }).join('');
}

/** Harvest going down, or up, with more shade. Dashed where nobody has tried it. */
function Curve({ group }: { group: ShadeGroup }) {
  const curve: ShadeCurve = SHADE_CURVES[group];
  const { name, tried, results, studies, note } = curve;
  const end = Math.min(tried, MOST_SHADE);
  const crops = CROP_KINDS.filter((k) => SHADE_GROUP[k] === group).map((k) => CROPS[k].crop.toLowerCase());
  const at = (shade: number) => formatShare(shadeResponse(group, shade));
  return (
    <figure className="rounded-md border border-line bg-raise p-3">
      <figcaption>
        <span className="block font-medium">{name}</span>
        <span className="block text-sm text-slate">For {crops.join(', ')}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 w-full"
        role="img"
        aria-label={`Harvest at 20% shade ${at(0.2)}, at 40% ${at(0.4)}, at 60% ${at(0.6)}`}
      >
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-edge)" />
            <text x={PAD.left - 5} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-slate)">{v * 100}%</text>
          </g>
        ))}
        {[0, 0.2, 0.4, 0.6, 0.8].map((v) => (
          <text key={v} x={x(v)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--color-slate)">{v * 100}</text>
        ))}
        <path d={line(group, 0, end)} fill="none" stroke="var(--color-chart)" strokeWidth="2" strokeLinecap="round" />
        {end < MOST_SHADE && (
          <path d={line(group, end, MOST_SHADE)} fill="none" stroke="var(--color-chart)" strokeWidth="2" strokeDasharray="3 4" />
        )}
      </svg>
      <dl className="mt-1 grid grid-cols-3 text-center">
        {[0.2, 0.4, 0.6].map((shade) => (
          <div key={shade}>
            <dt className="text-xs text-slate">{shade * 100}% shade</dt>
            <dd className="font-mono text-sm">{at(shade)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-slate">
        {results} results from {studies} {studies === 1 ? 'study' : 'studies'}. {note}
      </p>
    </figure>
  );
}

const studyOf = (id: Study['id']) => STUDIES.find((s) => s.id === id)!;

const KNOWN: Record<Check['known'], string> = {
  measured: '',
  cover: 'ground covered',
  guess: 'our guess',
};

function Checks({ list, title }: { list: Check[]; title: string }) {
  return (
    <div className="mt-4 max-w-[42rem]">
      <table className="w-full table-fixed">
        <caption className="pb-1 text-left font-medium">{title}</caption>
        <thead className="text-left text-sm text-slate">
          <tr>
            {['Crop and study', 'Shade', 'Study found', 'App says', 'Points apart'].map((h, i) => (
              <th key={h} scope="col" className={`py-1.5 align-bottom font-normal ${i ? 'pl-2 text-right' : 'w-[34%]'}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((c) => {
            const study = studyOf(c.study);
            const found = Math.round(c.found * 100);
            const app = Math.round(appSays(c) * 100);
            const off = app - found;
            return (
              <tr key={`${c.study}${c.crop}`} className="border-t border-line align-top">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {c.crop}
                  <a
                    href={study.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-sm text-accent underline underline-offset-2"
                  >
                    {study.short}
                  </a>
                </th>
                <td className="py-1.5 pl-2 text-right">
                  <span className="font-mono text-sm">{Math.round(c.shade * 100)}%</span>
                  {KNOWN[c.known] && <span className="block text-xs text-slate">{KNOWN[c.known]}</span>}
                </td>
                <td className="py-1.5 pl-2 text-right font-mono text-sm">{found}%</td>
                <td className="py-1.5 pl-2 text-right font-mono text-sm">{app}%</td>
                <td className="py-1.5 pl-2 text-right font-mono text-sm">
                  {off === 0 ? 'Same' : `${off > 0 ? '+' : '−'}${Math.abs(off)}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const READ: Record<Study['read'], string> = {
  full: 'Whole paper read',
  summary: 'Paper read in part',
  news: 'Read in the news only, not the paper itself',
};

/** The studies behind the app, and how close its numbers come to them. */
export function Research({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const { land } = resultsOf(layout);
  const closer = usePage('Research behind this app', onClose);
  const fair = CHECKS.filter((c) => !c.used);
  const used = CHECKS.filter((c) => c.used);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="research-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-paper text-ink"
    >
      <div className="sticky top-0 z-10 flex justify-end border-b border-line bg-paper px-4 py-2.5">
        <button ref={closer} type="button" onClick={onClose} className={mainButton}>
          Back to the field
        </button>
      </div>
      <article className="mx-auto max-w-[62rem] space-y-10 px-4 pt-6 pb-16 text-[15px] sm:px-8">
        <header className="max-w-[42rem]">
          <h1 id="research-title" className="text-2xl leading-tight font-semibold">Research behind this app</h1>
          <p className="mt-2 text-slate">
            What the shade of solar panels does to a harvest comes from published trials. This page shows which ones,
            and how close the app comes to them.
          </p>
        </header>

        <section>
          <h2 className="text-lg font-semibold">How each crop reacts to shade</h2>
          <p className="mt-1 max-w-[42rem] text-slate">
            Harvest next to full sun, at more and more shade. The line is dashed where no trial has gone that far.
            Results differ a lot from farm to farm, so read these as averages.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(SHADE_CURVES) as ShadeGroup[]).map((g) => <Curve key={g} group={g} />)}
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold">The app next to real results</h2>
          <p className="mt-1 max-w-[42rem] text-slate">
            Harvest below panels as a share of the harvest in full sun. The Tetulia study does not say how much shade
            there was, so 30% is our guess and those lines are only a rough check.
          </p>
          <Checks list={fair} title="Not used to make the curves" />
          <Checks list={used} title="Used to draw the ginger and turmeric curve" />
        </section>

        <section className="max-w-[42rem]">
          <h2 className="text-lg font-semibold">The land score</h2>
          <p className="mt-1">
            {layout.site.name} scores <span className="font-mono font-medium">{formatLand(land)}</span>: the harvest is{' '}
            {formatShare(land.crops)} of a field with only crops, and the power is {formatShare(land.power)} of a field
            full of panels. {landMeaning(land)}
          </p>
          <p className="mt-2 text-slate">
            Researchers call this the land equivalent ratio. A lettuce trial in{' '}
            <a href={studyOf('thailand').url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
              northern Thailand
            </a>{' '}
            came to 1.12. Studies count the solar part in different ways, so compare fields in this app with each
            other rather than with a paper.
          </p>
        </section>

        <section className="max-w-[42rem]">
          <h2 className="text-lg font-semibold">What this cannot tell you</h2>
          <ul className="mt-1 list-disc space-y-1.5 pl-5">
            <li>Most trials were done outside South Asia, and with other varieties than farmers here grow.</li>
            <li>
              For beans the app is probably too gloomy: soybean did much better in a computer model of the US Midwest. In dry, hot places
              shade also saves water, which helps a crop, and the app leaves that out.
            </li>
            <li>In a cloudy rainy season the loss can be bigger, as rice in Japan showed in its wet years.</li>
            <li>
              A rice trial by{' '}
              <a
                href="https://www.dhakatribune.com/bangladesh/426412/brac-university-pilot-explores-combining-solar"
                target="_blank"
                rel="noreferrer"
                className="text-accent underline underline-offset-2"
              >
                BRAC University
              </a>{' '}
              in Manikganj reports that shade-tolerant rice did well below panels. It has no published numbers yet, so
              nothing here uses it.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold">Studies</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {STUDIES.map((s) => (
              <li key={s.id} className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[3fr_2fr]">
                <div>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-accent underline underline-offset-2"
                  >
                    {s.title}
                    <ExternalLink className="ml-1 inline size-3.5" aria-hidden="true" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <p className="text-sm text-slate">{s.by}</p>
                  <p className="text-sm text-slate">{s.where}</p>
                </div>
                <div className="text-sm">
                  <p>{s.use}</p>
                  <p className="mt-1 text-slate">{READ[s.read]}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-[42rem] text-sm text-slate">
            Many of the results that Jha and colleagues collected come from an earlier review by Laub and others:{' '}
            <a href="https://doi.org/10.1007/s13593-022-00783-7" target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
              Agronomy for Sustainable Development, 2022
            </a>
            .
          </p>
        </section>
      </article>
    </div>,
    document.body,
  );
}
