import { Check, Minus, Wrench } from 'lucide-react';
import { useState } from 'react';
import type { Controls } from '../../data/control';
import { sensorsOf } from '../../data/sensors';
import {
  findingOf,
  KINDS,
  kindsOf,
  MOST_TROUBLES,
  needsSensor,
  sortOf,
  sightOf,
  targetName,
  waitingFor,
  watcherOf,
  type Trouble,
  type TroubleKind,
  type TroubleSort,
} from '../../data/trouble';
import { send } from '../../store/useControlStore';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { SiteLayout } from '../../types/platform';
import { whenIn } from '../ControlParts';
import { Section } from '../PageFrame';
import { Choices, inputBox, mainButton, quietButton } from '../Readings';
import { CamPicture } from './CamPicture';

interface Props {
  c: Controls;
  layout: SiteLayout;
  now: string;
}

function show(id: string): void {
  const { selectEntity, focusSelection } = usePlatformStore.getState();
  selectEntity('trouble', id);
  focusSelection();
}

/** What is wrong, how the app knows, and what to do about it. */
export function TroubleCard({ trouble, c, layout, now, inField = false }: Props & { trouble: Trouble; inField?: boolean }) {
  const place = targetName(trouble, layout);
  const { label, steps, sort } = KINDS[trouble.kind];
  const again = !inField && <button type="button" onClick={() => show(trouble.id)} className={quietButton}>Show in the field</button>;

  if (!trouble.found) {
    const washes = sort === 'wash' && !c.wash;
    const waters = sort === 'water' && !c.pump?.zones[trouble.target];
    return (
      <div className="space-y-2">
        <p className="font-medium">
          {label}: <span>{place}</span> <span className="ml-1 text-sm font-normal text-sun">Not noticed yet</span>
        </p>
        <p className="text-slate" aria-live="polite">{waitingFor(trouble, c, layout)}</p>
        <div className="flex flex-wrap gap-2">
          {washes && <button type="button" onClick={() => send({ do: 'wash', on: true, rows: [trouble.target] })} className={mainButton}>Wash this row now</button>}
          {waters && <button type="button" onClick={() => send({ do: 'pump', on: true, minutes: c.pumpMinutes, zones: [trouble.target] })} className={mainButton}>Water this bed now</button>}
          {again}
          <button type="button" onClick={() => send({ do: 'fixed', id: trouble.id })} className={quietButton}>Take it away</button>
        </div>
      </div>
    );
  }

  const { title, did, signs, sure } = findingOf(trouble, c, layout, now);
  const cam = watcherOf(trouble, c, layout);
  const spot = sightOf(trouble, layout);
  const sensor = sort === 'sensor' ? sensorsOf(layout).find((s) => s.id === trouble.target) : undefined;
  return (
    <article className="space-y-3">
      <header>
        <h3 className="font-semibold text-alert">{title}</h3>
        <p className="text-sm text-slate">Noticed: {whenIn(trouble.found, now, layout.site.timeZone)}</p>
      </header>
      {cam && spot && (
        <figure className="space-y-1">
          <CamPicture cam={cam} on night={false} every={4} target={spot} around={spot.around} />
          <figcaption className="text-sm text-slate">{cam.name}, drawn from the 3D field</figcaption>
        </figure>
      )}
      <p>{did}</p>
      {sensor && <p>{needsSensor(sensor)}</p>}
      <div>
        <p className="font-medium">{sure}. This is why:</p>
        <ul className="mt-1 space-y-1">
          {signs.map((s) => (
            <li key={s.by} className="flex gap-2 text-sm">
              {s.agrees ? <Check className="mt-0.5 size-4 shrink-0 text-leaf" aria-hidden="true" /> : <Minus className="mt-0.5 size-4 shrink-0 text-slate" aria-hidden="true" />}
              <span className={s.agrees ? '' : 'text-slate'}><span className="font-medium">{s.by}</span>: <span>{s.says}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-medium">How to repair it</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 marker:text-slate">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => send({ do: 'fixed', id: trouble.id })} className={`flex items-center gap-2 ${mainButton}`}>
          <Wrench className="size-4" aria-hidden="true" />
          It is fixed
        </button>
        {again}
      </div>
      {(sort === 'wash' || sort === 'water') && <p className="text-sm text-slate">After “It is fixed”, the work goes on where it stopped.</p>}
    </article>
  );
}

const SPOTS = [0.4, 0.6, 0.25, 0.75, 0.12, 0.88];
const SORTS: { value: TroubleSort; label: string }[] = [
  { value: 'sensor', label: 'Sensor' },
  { value: 'wire', label: 'Cables' },
  { value: 'wash', label: 'Cleaning' },
  { value: 'water', label: 'Watering' },
];

/** Breaks or blocks something on purpose, to see what the app makes of it. */
export function TryTrouble({ c, layout, only }: Props & { only?: TroubleSort }) {
  const [picked, setSort] = useState<TroubleSort>('wash');
  const sort = only ?? picked;
  const kinds = kindsOf(sort);
  const [kind, setKind] = useState<TroubleKind>(kinds[0]);
  const what = kinds.includes(kind) ? kind : kinds[0];
  const places = (sort === 'sensor' ? sensorsOf(layout).filter((s) => s.works).map((s) => ({ id: s.id, name: s.name }))
    : sort === 'water' ? layout.zones.map((z) => ({ id: z.id, name: z.name }))
      : layout.rows.map((r) => ({ id: r.id, name: `Row ${r.id}` })))
    .filter((p) => !c.troubles.some((t) => t.target === p.id && sortOf(t) === sort));
  const [target, setTarget] = useState('');
  // Starts with a place that a camera can see, and there with a spot that it sees best.
  const watched = (id: string) => {
    for (const spot of SPOTS) {
      const cam = watcherOf({ kind: what, target: id, spot }, c, layout);
      if (cam) return { spot, cam };
    }
    return null;
  };
  const where = places.some((p) => p.id === target) ? target : (places.find((p) => watched(p.id)) ?? places[0])?.id ?? '';
  const view = where ? watched(where) : null;
  const sorts = SORTS.filter((s) => layout.rows.length > 0 || (s.value !== 'wire' && s.value !== 'wash'));
  const box = `mt-1 block w-full px-2.5 py-1.5 ${inputBox}`;
  return (
    <Section title="Try a problem" note="Nothing breaks on real land. You see how the app finds a problem, and what it does about it.">
      {!only && <Choices label="Where the problem is" value={sort} options={sorts} onChange={setSort} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0">
          <span className="text-sm text-slate">What goes wrong</span>
          <select value={what} onChange={(e) => setKind(e.target.value as TroubleKind)} className={box}>
            {kinds.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
          </select>
        </label>
        <label className="min-w-0">
          <span className="text-sm text-slate">Where</span>
          <select value={where} onChange={(e) => setTarget(e.target.value)} className={box}>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-slate">{view ? `${view.cam.name} can see this place.` : 'No camera can see this place, so the sensors have to find it.'}</p>
      <button
        type="button"
        disabled={!where || c.troubles.length >= MOST_TROUBLES}
        onClick={() => send({ do: 'trouble', kind: what, target: where, spot: view?.spot ?? 0.5 })}
        className={mainButton}
      >
        Try it
      </button>
    </Section>
  );
}

/** The problems of one part of the farm, for the pages about that part. */
export function TroublesOf({ sort, ...props }: Props & { sort: TroubleSort }) {
  const list = props.c.troubles.filter((t) => sortOf(t) === sort);
  if (!list.length) return null;
  return (
    <Section title={list.length === 1 ? 'One problem' : `Problems: ${list.length}`} className="border-alert/60">
      <div className="divide-y divide-line [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
        {list.map((t) => <TroubleCard key={t.id} trouble={t} {...props} />)}
      </div>
    </Section>
  );
}

export function TroublesTab(props: Props) {
  const { c } = props;
  const list = [...c.troubles].sort((a, b) => Number(!!b.found) - Number(!!a.found) || b.at.localeCompare(a.at));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="grid min-w-0 gap-4">
        {list.length === 0 && (
          <Section title="No problems now">
            <p>When a sensor, a cable, the washing machine or a pipe has a problem, you see here what it is, where it is and how to repair it.</p>
            <p className="text-slate">Try one to see how that looks.</p>
          </Section>
        )}
        {list.map((t) => <Section key={t.id} title={targetName(t, props.layout)}><TroubleCard trouble={t} {...props} /></Section>)}
      </div>
      <TryTrouble {...props} />
    </div>
  );
}
