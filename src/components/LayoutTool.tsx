import { useEffect, useMemo, useState } from 'react';
import { bestOf, tryLayouts, type Trial } from '../data/layoutFinder';
import { formatLand, formatMwh, formatShare, landMeaning, resultsOf } from '../data/results';
import { hasOwnRows, usePlatformStore } from '../store/usePlatformStore';
import { PanelType } from './PanelType';
import { inputBox, mainButton, quietButton, Readings, Slider } from './Readings';

const W = 340;
const H = 190;
const PAD = { left: 40, right: 12, top: 14, bottom: 34 };

/** Round steps for an axis, about four of them. */
function ticks(low: number, high: number): number[] {
  const raw = (high - low) / 4 || 1;
  const size = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * size).find((s) => s >= raw)!;
  const list: number[] = [];
  for (let v = Math.ceil(low / step) * step; v <= high + step * 0.001; v += step) list.push(v);
  return list;
}

/** Every layout as a dot: more power to the right, more harvest upwards. */
function Tradeoff(props: {
  trials: Trial[];
  fits: (t: Trial) => boolean;
  chosen: Trial;
  now: { kwh: number; harvest: number };
  onPick: (t: Trial) => void;
}) {
  const { trials, fits, chosen, now, onPick } = props;
  const [over, setOver] = useState<Trial | null>(null);
  const xs = [...trials.map((t) => t.kwh / 1000), now.kwh / 1000];
  const ys = [...trials.map((t) => t.harvest * 100), now.harvest * 100];
  const pad = (list: number[]): [number, number] => {
    const [low, high] = [Math.min(...list), Math.max(...list)];
    const room = (high - low || 1) * 0.07;
    return [low - room, high + room];
  };
  const [x0, x1] = pad(xs);
  const [y0, y1] = pad(ys);
  const x = (mwh: number) => PAD.left + ((mwh - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const y = (share: number) => H - PAD.bottom - ((share - y0) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  const at = (t: { kwh: number; harvest: number }) => ({ cx: x(t.kwh / 1000), cy: y(t.harvest * 100) });
  const shown = over ?? chosen;

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Power and harvest of every layout that was tried">
        {ticks(y0, y1).map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-slate)">{Math.round(v)}%</text>
          </g>
        ))}
        {ticks(x0, x1).map((v) => (
          <text key={v} x={x(v)} y={H - PAD.bottom + 15} textAnchor="middle" fontSize="11" fill="var(--color-slate)">
            {v.toLocaleString('en')}
          </text>
        ))}
        <text x={(PAD.left + W - PAD.right) / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="var(--color-slate)">
          MWh of power in a year
        </text>
        {[false, true].map((fit) =>
          trials
            .filter((t) => fits(t) === fit)
            .map((t) => (
              <circle
                key={`${t.spacing}-${t.height}`}
                {...at(t)}
                r="4"
                fill={fit ? 'var(--color-chart)' : 'var(--color-chart-other)'}
                stroke="var(--color-paper)"
                className="cursor-pointer"
                onPointerEnter={() => setOver(t)}
                onPointerLeave={() => setOver(null)}
                onClick={() => onPick(t)}
              />
            )),
        )}
        <circle {...at(now)} r="6.5" fill="none" stroke="var(--color-ink)" strokeWidth="2" pointerEvents="none" />
        <circle {...at(chosen)} r="7" fill="var(--color-chart-pick)" stroke="var(--color-ink)" strokeWidth="2" pointerEvents="none" />
      </svg>
      <figcaption className="text-sm text-slate">
        <span className="tabular-nums">
          {over ? 'This dot' : 'Suggested'}: {shown.spacing} m apart, {shown.height} m high,{' '}
          {formatMwh(shown.kwh)}, harvest {formatShare(shown.harvest)}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
          {[
            ['bg-chart-pick border-2 border-ink', 'Suggested'],
            ['border-2 border-ink', 'Your field now'],
            ['bg-chart', 'Fits your wishes'],
            ['bg-chart-other', 'Does not fit'],
          ].map(([look, name]) => (
            <span key={name} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-full ${look}`} />
              {name}
            </span>
          ))}
        </span>
      </figcaption>
    </figure>
  );
}

/** The last search, so that opening the tool again does not start over. */
let last: { question: string; trials: Trial[] } | null = null;

/** The panels first, then where to put them. */
export function LayoutTool() {
  return (
    <>
      <PanelType />
      <BestLayout />
    </>
  );
}

/** Tries many layouts and suggests the one with the best balance of power and harvest. */
function BestLayout() {
  const layout = usePlatformStore((s) => s.layout);
  const ownRows = usePlatformStore(hasOwnRows);
  const setRows = usePlatformStore((s) => s.setRows);
  const [trials, setTrials] = useState<Trial[] | null>(null);
  const [done, setDone] = useState(0);
  const [power, setPower] = useState(0.5);
  const [lowest, setLowest] = useState(3);
  const [bright, setBright] = useState(true);
  const [picked, setPicked] = useState<Trial | null>(null);

  // Other rows do not change what is possible here; other planting days, weather or fields do.
  const question = JSON.stringify([
    layout.site.id,
    layout.site.climate?.key,
    layout.site.outline,
    layout.site.free,
    layout.tracker.panel,
    layout.zones.map((z) => [z.plant, z.plantedAtBest || z.planted, z.later, z.strips]),
  ]);
  useEffect(() => {
    setPicked(null);
    if (last?.question === question) {
      setTrials(last.trials);
      return;
    }
    const stop = new AbortController();
    setTrials(null);
    setDone(0);
    void tryLayouts(usePlatformStore.getState().layout, setDone, stop.signal).then((list) => {
      if (stop.signal.aborted) return;
      last = { question, trials: list };
      setTrials(list);
    });
    return () => stop.abort();
  }, [question]);

  const now = resultsOf(layout);
  const { list, tooDark } = useMemo(() => {
    const tall = (trials ?? []).filter((t) => t.height >= lowest);
    // Where no layout suits every crop, the ones that suit the most crops are next best.
    const fewest = Math.min(...tall.map((t) => t.dark));
    return {
      list: bright ? tall.filter((t) => t.dark === fewest) : tall,
      tooDark: bright && tall.length > 0 && fewest > 0,
    };
  }, [trials, lowest, bright]);

  if (!trials) {
    return (
      <div role="status">
        <p>Trying different heights and distances</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-edge">
          <div className="h-full bg-accent" style={{ width: `${done * 100}%` }} />
        </div>
      </div>
    );
  }
  const chosen = picked ?? bestOf(list, power);
  if (!chosen) return <p>There is no room for panel rows in this field.</p>;
  const fits = new Set(list);

  return (
    <>
      <p className="text-base leading-snug font-medium">
        Rows {chosen.spacing} m apart and {chosen.height} m high
      </p>
      <Readings
        rows={[
          ['Panel rows', `${chosen.rows.length} (now ${layout.rows.length})`],
          ['Power in a year', `${formatMwh(chosen.kwh)} (now ${formatMwh(now.kwh)})`],
          ['Harvest, next to no panels', `${formatShare(chosen.harvest)} (now ${formatShare(now.harvestShare)})`],
          ['Land score', `${formatLand(chosen.land)} (now ${formatLand(now.land)})`],
        ]}
      />
      <p className="text-sm text-slate">{landMeaning(chosen.land)}</p>
      {chosen.dark > 0 && (
        <p className="font-medium text-alert">
          {chosen.dark === 1 ? 'One crop gets' : `${chosen.dark} crops get`} too little light in this layout.
        </p>
      )}
      <button type="button" onClick={() => setRows(chosen.rows)} className={`w-full ${mainButton}`}>
        Use this layout
      </button>

      <Tradeoff
        trials={trials}
        fits={(t) => fits.has(t)}
        chosen={chosen}
        now={{ kwh: now.kwh, harvest: now.harvestShare ?? 0 }}
        onPick={setPicked}
      />

      <div className="space-y-3 border-t border-line pt-3">
        <Slider
          label="What matters more"
          text={power === 0.5 ? 'Both the same' : power > 0.5 ? 'Power' : 'Harvest'}
          value={power}
          min={0}
          max={1}
          step={0.1}
          onChange={(v) => {
            setPower(Math.round(v * 10) / 10);
            setPicked(null);
          }}
        />
        <label className="flex items-center justify-between gap-3">
          <span className="text-slate">Lowest height for your machines</span>
          <select
            value={lowest}
            onChange={(e) => {
              setLowest(Number(e.target.value));
              setPicked(null);
            }}
            className={`px-2 py-1.5 ${inputBox}`}
          >
            {[2.5, 3, 3.5, 4, 4.5, 5].map((h) => (
              <option key={h} value={h}>{h} m</option>
            ))}
          </select>
        </label>
        <label className="flex cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            checked={bright}
            onChange={() => {
              setBright(!bright);
              setPicked(null);
            }}
            className="switch mt-0.5"
          />
          Only layouts where every crop gets enough light
        </label>
        {tooDark && (
          <p className="text-alert">
            No layout here gives every crop enough light, so this looks at the ones that suit the most crops.
            Another crop or planting day may help.
          </p>
        )}
      </div>
      <p className="text-sm text-slate">
        Taller posts cost more, so a taller layout is only suggested when the harvest gains from it. This
        replaces every row; Undo brings yours back.
      </p>
      {ownRows && (
        <button type="button" onClick={() => setRows(null)} className={quietButton}>
          Put the first rows of this field back
        </button>
      )}
    </>
  );
}
