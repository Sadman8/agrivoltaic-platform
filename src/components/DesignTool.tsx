import { kwText, numberLines, sideOf } from '../data/designNumbers';
import { BoxSelect, Lasso, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { layoutWith, sizeOf, stillThere, type Like } from '../data/areaTools';
import { switchedOff } from '../data/control';
import { FREE_COLORS, FREE_KINDS, FREE_NAMES, MOST_FREE } from '../data/freeAreas';
import { closestRows, MOVE_STEP, ROW_LIMITS, setupOf } from '../data/panels';
import { EXAMPLE_PRICES, formatMwh } from '../data/results';
import { facing, runsText } from '../geo/rowShape';
import { send, useControls } from '../store/useControlStore';
import {
  addOne,
  changeFree,
  closeDesignTool,
  copyGroup,
  cutBlocks,
  cutEdge,
  draw,
  drawStops,
  fillUp,
  ghostAway,
  ghostStays,
  ghostTo,
  keepFree,
  layAnew,
  lean,
  likeNow,
  nudge,
  openAreaReport,
  openDesignTool,
  pickAll,
  pickNone,
  restyle,
  takeAll,
  takeOne,
  useDesignStore,
} from '../store/useDesignStore';
import { usePlatformStore } from '../store/usePlatformStore';
import type { FreeKind, SiteLayout } from '../types/platform';
import { SureButton, Switch } from './ControlParts';
import { Choices, inputBox, mainButton, quietButton, Readings, Slider } from './Readings';
import { MOVES } from './RowEditor';

type Job = 'switch' | 'panels' | 'move' | 'free';

const Small = ({ children }: { children: ReactNode }) => <p className="text-sm text-slate">{children}</p>;

/** Draw an area, or take rows one by one. */
function Choose() {
  const drawing = useDesignStore((s) => s.drawing);
  const some = useDesignStore((s) => Object.keys(s.picked).length > 0 || s.area !== null);
  const look = (on: boolean) => `${quietButton} flex items-center gap-1.5 ${on ? 'border-accent! bg-accent/15 text-accent' : ''}`;
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Choose panels">
        <button type="button" aria-pressed={drawing === 'box'} onClick={() => (drawing === 'box' ? drawStops() : draw('box'))} className={look(drawing === 'box')}>
          <BoxSelect className="size-4" aria-hidden="true" />
          Draw a box
        </button>
        <button type="button" aria-pressed={drawing === 'free'} onClick={() => (drawing === 'free' ? drawStops() : draw('free'))} className={look(drawing === 'free')}>
          <Lasso className="size-4" aria-hidden="true" />
          Draw any shape
        </button>
        <button type="button" onClick={pickAll} className={quietButton}>All rows</button>
        <button type="button" disabled={!some} onClick={pickNone} className={quietButton}>None</button>
      </div>
      <p aria-live="polite" className={drawing ? 'font-medium text-sun' : 'text-sm text-slate'}>
        {drawing ? 'Now hold and pull over the ground, in the field or on the map.' : 'You can also press rows in the field to take them in or leave them out.'}
      </p>
    </>
  );
}

function OnOff({ layout }: { layout: SiteLayout }) {
  const c = useControls();
  const all = useDesignStore((s) => s.picked);
  const picked = useMemo(() => stillThere(all, layout.rows.map(setupOf)), [all, layout]);
  const { off, dark } = useMemo(() => {
    const off: Record<string, number[]> = {};
    const every: Record<string, number[]> = {};
    for (const row of layout.rows) {
      const gone = switchedOff(c, row);
      const here = gone.filter((b) => picked[row.id]?.includes(b));
      if (gone.length) every[row.id] = gone;
      if (here.length) off[row.id] = here;
    }
    return { off: sizeOf(off, layout), dark: sizeOf(every, layout) };
  }, [c, layout, picked]);
  const size = useMemo(() => sizeOf(picked, layout), [picked, layout]);
  if (!size.panels) return <p>Choose some panels first.</p>;
  const busy = !!c.stopped || !!c.wash;
  return (
    <>
      <p aria-live="polite" className={off.panels ? 'font-medium text-alert' : 'font-medium'}>
        {!off.panels ? 'These panels are on' : off.panels === size.panels ? 'These panels are off' : `${off.panels.toLocaleString('en')} of ${size.panels.toLocaleString('en')} panels are off`}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={off.panels === size.panels} onClick={() => send({ do: 'bays', on: false, parts: picked })} className={quietButton}>Turn off</button>
        <button type="button" disabled={!off.panels || busy} onClick={() => send({ do: 'bays', on: true, parts: picked })} className={quietButton}>Turn on</button>
      </div>
      {busy && off.panels > 0 && <p className="text-alert">{c.wash ? 'Wait until the washing is done.' : 'The emergency stop keeps the field off.'}</p>}
      <Readings
        rows={[
          ['These panels make in a year', formatMwh(size.kwh)],
          ['Off in the whole field', `${dark.panels.toLocaleString('en')} panels, ${kwText(dark.kw)}`],
          ['Lost in a year if they stay off', formatMwh(dark.kwh)],
        ]}
      />
      <Small>Test mode: no real panel is switched. On a real field each group of panels that can be turned off alone needs its own switch. Panels that are off still carry a dangerous voltage in daylight.</Small>
    </>
  );
}

function AddTake({ layout }: { layout: SiteLayout }) {
  const picked = useDesignStore((s) => s.picked);
  const area = useDesignStore((s) => s.area);
  const chosen = useMemo(() => layout.rows.filter((r) => picked[r.id]), [layout, picked]);
  const [own, setOwn] = useState<Partial<Like>>({});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const like = useMemo<Like>(() => ({ ...likeNow(), ...own }), [layout, picked, own]);
  const [low, high] = [Math.ceil(closestRows(layout.tracker) * 2 - 0.01) / 2, 20];
  const some = chosen.length > 0;
  const heights = new Set(chosen.map((r) => r.height));
  const sun = chosen.filter((r) => r.tilt === 'sun').length;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span>
          Rows in {area ? 'this area' : some ? 'your choice' : 'the field'}
          <span className="block text-sm text-slate">Plus finds the best free place, minus takes the tightest row</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label="Take one row out" disabled={!some} onClick={takeOne} className="grid size-9 place-items-center rounded-md border border-edge bg-raise text-lg hover:border-accent disabled:opacity-40">−</button>
          <output className="w-10 text-center font-mono">{some || area ? chosen.length : layout.rows.length}</output>
          <button type="button" aria-label="Add one row" onClick={() => addOne(like)} className="grid size-9 place-items-center rounded-md border border-edge bg-raise text-lg hover:border-accent">+</button>
        </span>
      </div>
      <Slider label="New rows stand apart" text={`${like.apart.toFixed(1)} m`} value={Math.max(low, Math.min(high, like.apart))} min={low} max={high} step={0.5} onChange={(apart) => setOwn({ ...own, apart })} />
      <Slider label="New rows run" text={runsText(like.turn)} value={like.turn} min={-85} max={90} step={5} onChange={(turn) => setOwn({ ...own, turn })} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => fillUp(like)} className={mainButton}>{area ? 'Fill the area' : 'Fill the field'}</button>
        {some && <button type="button" onClick={() => layAnew(like)} className={quietButton}>Take out and fill again</button>}
        {some && <SureButton label="Take all out" question="Take all chosen panels out?" yes="Yes, take them out" onYes={takeAll} />}
      </div>
      {some && (
        <div className="space-y-3 border-t border-line pt-3">
          <Slider
            label="Height of the chosen rows"
            text={heights.size === 1 ? `${chosen[0].height} m` : 'Different'}
            value={chosen[0].height}
            min={ROW_LIMITS.height[0]}
            max={ROW_LIMITS.height[1]}
            step={0.1}
            onChange={(height) => restyle({ height })}
          />
          <Choices
            label="Tilt of the chosen rows"
            value={sun === chosen.length ? 'sun' : sun ? 'mixed' : 'fixed'}
            options={[{ value: 'sun', label: 'Follow the sun' }, { value: 'fixed', label: 'Fixed' }]}
            onChange={(to) => (to === 'sun' ? restyle({ tilt: 'sun' }) : lean(15))}
          />
          {sun === 0 && <Slider label="Fixed at" text={`${Math.abs(Number(chosen[0].tilt))}° to the ${facing(chosen[0].turn, Number(chosen[0].tilt))}`} value={Math.abs(Number(chosen[0].tilt))} min={0} max={ROW_LIMITS.tilt[1]} step={5} onChange={lean} />}
          <Small>Height and tilt always count for whole rows.</Small>
        </div>
      )}
    </>
  );
}

function Moving({ layout }: { layout: SiteLayout }) {
  const picked = useDesignStore((s) => s.picked);
  const ghost = useDesignStore((s) => s.ghost);
  const onlyInside = useDesignStore((s) => s.onlyInside);
  const [blocks, setBlocks] = useState(6);
  const rows = layout.rows.filter((r) => picked[r.id]);
  if (!rows.length) return <p>Choose some panels first. Then you can pull them over the field.</p>;
  const partly = rows.some((r) => picked[r.id].length < r.bays);
  const wrong = ghost ? Object.keys(ghost.wrong).length : 0;
  const move = ghost?.move;
  return (
    <>
      <div className="flex items-center gap-4">
        <div role="group" aria-label="Move the chosen rows" className="grid shrink-0 grid-cols-3 gap-1">
          {MOVES.map(({ label, dx, dz, path, place }) => (
            <button
              key={label}
              type="button"
              onClick={() => nudge(dx * MOVE_STEP, dz * MOVE_STEP)}
              aria-label={`Move half a metre ${label}`}
              title={`Half a metre ${label}`}
              className={`grid size-9 place-items-center rounded-md border border-edge bg-raise hover:border-accent ${place}`}
            >
              <svg viewBox="0 0 12 12" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={path} /></svg>
            </button>
          ))}
        </div>
        <Small>Or pull a chosen row in the field or on the map; all others come along. Green fits, red does not.</Small>
      </div>
      <Slider label="Turn" text={move?.turn ? `${Math.abs(move.turn)}° ${move.turn > 0 ? 'to the right' : 'to the left'}` : 'Not turned'} value={move?.turn ?? 0} min={-90} max={90} step={5} onChange={(turn) => ghostTo({ turn })} />
      {rows.length > 1 && (
        <Choices
          label="How to turn"
          value={move?.each ? 'each' : 'all'}
          options={[{ value: 'all', label: 'As one group' }, { value: 'each', label: 'Each on its place' }]}
          onChange={(how) => ghostTo({ each: how === 'each' })}
        />
      )}
      {partly && (
        <Switch
          label="Move only the chosen part"
          note="Rows are cut at the edge. Each cut takes one pair of panels away."
          on={onlyInside}
          onChange={(on) => {
            ghostAway();
            useDesignStore.setState({ onlyInside: on });
          }}
        />
      )}
      {ghost && (move!.dx !== 0 || move!.dz !== 0 || move!.turn !== 0) && (
        <div className="space-y-2 rounded-md border border-edge bg-well p-3">
          <p role="status" className={`font-medium ${wrong ? 'text-alert' : 'text-leaf'}`}>
            {wrong ? `${wrong === 1 ? '1 row does' : `${wrong} rows do`} not fit there` : 'All rows fit there'}
          </p>
          {wrong > 0 && <Small>{Object.values(ghost.wrong)[0]}</Small>}
          <div className="flex gap-2">
            <button type="button" disabled={wrong > 0} onClick={ghostStays} className={mainButton}>Put them there</button>
            <button type="button" onClick={ghostAway} className={quietButton}>Leave them</button>
          </div>
        </div>
      )}
      <div className="space-y-3 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={copyGroup} className={quietButton}>Copy</button>
          {partly && <button type="button" onClick={cutEdge} className={quietButton}>Cut at the edge</button>}
          <button type="button" onClick={() => cutBlocks(blocks)} className={quietButton}>Split into blocks</button>
        </div>
        <Slider label="Panels in one block" text={`${blocks * 2}`} value={blocks} min={ROW_LIMITS.bays[0]} max={16} step={1} onChange={setBlocks} />
        <Small>Between two blocks one pair of panels is left out. After that you can move, copy or remove every block on its own.</Small>
      </div>
    </>
  );
}

function KeepFree({ layout }: { layout: SiteLayout }) {
  const area = useDesignStore((s) => s.area);
  const free = layout.site.free ?? [];
  const name = (kind: FreeKind) => FREE_NAMES[kind];
  return (
    <>
      {area ? (
        <>
          <p>What comes in the drawn area?</p>
          <div className="flex flex-wrap gap-2">
            {FREE_KINDS.map((kind) => (
              <button key={kind} type="button" disabled={free.length >= MOST_FREE} onClick={() => keepFree(kind)} className={`${quietButton} flex items-center gap-1.5`}>
                <span className="size-3 rounded-sm" style={{ background: FREE_COLORS[kind] }} aria-hidden="true" />
                {name(kind)}
              </button>
            ))}
          </div>
          <Small>Panels that stand there are taken out, and filling leaves the place free.</Small>
        </>
      ) : (
        <p>Draw an area first, then say what comes there.</p>
      )}
      {free.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {free.map((f, i) => (
            <li key={f.id} className="flex items-center gap-2 py-2">
              <span className="size-3 shrink-0 rounded-sm" style={{ background: FREE_COLORS[f.kind] }} aria-hidden="true" />
              <select aria-label={`Free place ${i + 1}`} value={f.kind} onChange={(e) => changeFree(f.id, e.target.value as FreeKind)} className={`min-w-0 flex-1 px-2 py-1 text-sm ${inputBox}`}>
                {FREE_KINDS.map((kind) => <option key={kind} value={kind}>{name(kind)}</option>)}
              </select>
              <button type="button" aria-label={`Remove free place ${i + 1}`} title="Remove" onClick={() => changeFree(f.id, null)} className="grid size-8 place-items-center rounded hover:bg-mist">
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Small>Ponds, paths, trees and houses also take the ground of the crops. The shade of the trees and houses you draw is not counted.</Small>
    </>
  );
}

/** The design before and after, counted again shortly after each change. */
function Numbers({ layout }: { layout: SiteLayout }) {
  const start = useDesignStore((s) => s.start);
  const ghost = useDesignStore((s) => s.ghost);
  const prices = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices) ?? EXAMPLE_PRICES;
  const own = usePlatformStore((s) => s.settings[s.layout.site.id]?.prices !== undefined);
  // Rows that do not fit are not counted, so nobody plans with a place that is not there.
  const moving = ghost !== null && !Object.keys(ghost.wrong).length;
  const next = useMemo(() => (moving ? layoutWith(layout, [...ghost.others, ...ghost.rows]) : layout), [moving, ghost, layout]);
  const [shown, setShown] = useState(next);
  useEffect(() => {
    const wait = setTimeout(() => setShown(next), 180);
    return () => clearTimeout(wait);
  }, [next]);
  const [a, b] = useMemo(() => [start ?? layout, shown], [start, layout, shown]);
  const before = useMemo(() => sideOf(a, prices), [a, prices]);
  const after = useMemo(() => sideOf(b, prices), [b, prices]);
  const lines = numberLines(prices.currency);
  const same = JSON.stringify(a.rows) === JSON.stringify(b.rows) && JSON.stringify(a.site.free) === JSON.stringify(b.site.free);
  return (
    <div className="border-t border-line pt-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">Before and after</h3>
        {!same && !ghost && (
          <button type="button" onClick={() => useDesignStore.setState({ start: layout })} className="text-sm text-accent hover:underline">Start from here</button>
        )}
      </div>
      <table className="mt-1 w-full">
        <thead className="text-sm text-slate">
          <tr><td /><th className="py-1 text-right font-normal">Before</th><th className="py-1 pl-3 text-right font-normal">{moving ? 'There' : 'Now'}</th></tr>
        </thead>
        <tbody className="tabular-nums">
          {lines.map(({ label, of, text, less }) => {
            const [x, y] = [of(before), of(after)];
            const [was, is] = [text(x), text(y)];
            const good = less ? y < x : y > x;
            return (
              <tr key={label} className="border-t border-line">
                <th className="py-1.5 pr-1 text-left text-sm font-normal text-slate">{label}</th>
                <td className="py-1.5 text-right font-mono text-sm text-slate">{was}</td>
                <td className={`py-1.5 pl-3 text-right font-mono text-sm ${was === is ? 'text-slate' : good ? 'text-leaf' : 'text-alert'}`}>
                  {was !== is && <span aria-hidden="true">{y > x ? '▲ ' : '▼ '}</span>}
                  {is}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-sm text-slate">{own ? 'With your own prices from the Money tool.' : 'With example prices. Put in your own in the Money tool.'} All panels count as switched on.</p>
    </div>
  );
}

/** Works on an area of the field: switch, add, reduce, move, or keep free. */
export function DesignTool() {
  const layout = usePlatformStore((s) => s.layout);
  const revision = usePlatformStore((s) => s.revision);
  const id = layout.site.id;
  const all = useDesignStore((s) => s.picked);
  const drawing = useDesignStore((s) => s.drawing);
  const said = useDesignStore((s) => s.said);
  const [job, setJob] = useState<Job>('panels');
  const size = useMemo(() => sizeOf(stillThere(all, layout.rows.map(setupOf)), layout), [all, layout]);

  useEffect(() => {
    openDesignTool();
    return closeDesignTool;
  }, [id]);
  // Undo and other changes from outside leave no half-made move behind.
  useEffect(ghostAway, [layout.rows, revision]);

  return (
    <>
      <Choose />
      {/* On a phone the ground has to stay in sight while someone draws. */}
      <div className={`space-y-3 ${drawing ? 'hidden md:block' : ''}`}>
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line text-center" aria-live="polite">
          {[['Rows', String(size.rows)], ['Panels', size.panels.toLocaleString('en')], ['Power at most', kwText(size.kw)]].map(([label, value]) => (
            <div key={label} className="bg-raise px-2 py-1.5">
              <dt className="text-sm text-slate">{label}</dt>
              <dd className="font-mono">{value}</dd>
            </div>
          ))}
        </dl>
        <Choices
          label="What to do"
          value={job}
          options={[{ value: 'panels', label: 'Panels' }, { value: 'move', label: 'Move' }, { value: 'switch', label: 'On, off' }, { value: 'free', label: 'Keep free' }]}
          onChange={setJob}
        />
        <p role="status" className="text-sm font-medium text-sun empty:hidden">{said}</p>
        {job === 'switch' && <OnOff layout={layout} />}
        {job === 'panels' && <AddTake layout={layout} />}
        {job === 'move' && <Moving layout={layout} />}
        {job === 'free' && <KeepFree layout={layout} />}
        <Numbers layout={layout} />
        {size.panels > 0 && <button type="button" onClick={openAreaReport} className={quietButton}>Open the report of this area</button>}
      </div>
    </>
  );
}
