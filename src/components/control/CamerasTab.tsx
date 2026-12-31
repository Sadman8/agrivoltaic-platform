import { Plus } from 'lucide-react';
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { bestCams, CAM_HEIGHTS, CAM_REACH, CAM_VIEW, camOn, camsOf, CELL, coverage, MOST_CAMS, type Cam } from '../../data/cameras';
import { aimsAt } from '../../data/watch';
import { formatClock, siteClock } from '../../geo/sunPosition';
import { send } from '../../store/useControlStore';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { Seen } from '../../three/sceneLink';
import type { SiteLayout } from '../../types/platform';
import type { TabProps } from '../Control';
import { Switch, whenAt } from '../ControlParts';
import { Section } from '../PageFrame';
import { Choices, mainButton, quietButton, Slider } from '../Readings';
import { CamPicture } from './CamPicture';

const DEG = Math.PI / 180;
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const compass = (bearing: number) => COMPASS[Math.round(bearing / 45) % 8];

/** The slice of ground in front of a camera, as an SVG path. */
export function slice({ x, z, bearing }: Pick<Cam, 'x' | 'z' | 'bearing'>): string {
  const p = (a: number) => `${x + Math.sin(a * DEG) * CAM_REACH} ${z - Math.cos(a * DEG) * CAM_REACH}`;
  return `M${x} ${z}L${p(bearing - CAM_VIEW / 2)}A${CAM_REACH} ${CAM_REACH} 0 0 1 ${p(bearing + CAM_VIEW / 2)}Z`;
}

/** The field from above with its cameras. Each one can be pulled to another place. */
function Plan(props: { cams: Cam[]; layout: SiteLayout; chosen: string; turned: Record<string, number>; onChoose: (id: string) => void; onMove: (cams: Cam[], done: boolean) => void }) {
  const { cams, layout, chosen, turned, onChoose, onMove } = props;
  const svg = useRef<SVGSVGElement>(null);
  const held = useRef<string | null>(null);
  const { site, rows, tracker } = layout;
  const west = Math.min(site.boundary.minX, site.yard.minX) - 6;
  const east = Math.max(site.boundary.maxX, site.yard.maxX) + 6;
  const [north, south] = [site.boundary.minZ - 6, site.boundary.maxZ + 6];
  const { cells } = useMemo(() => coverage(cams, layout), [cams, layout]);
  const to = (id: string, x: number, z: number) =>
    cams.map((cam) => (cam.id === id ? { ...cam, x: Math.max(west + 3, Math.min(east - 3, x)), z: Math.max(north + 3, Math.min(south - 3, z)) } : cam));
  const at = (e: PointerEvent) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [Math.round(p.x * 2) / 2, Math.round(p.y * 2) / 2] as const;
  };
  return (
    <svg ref={svg} viewBox={`${west} ${north} ${east - west} ${south - north}`} className="block max-h-[30rem] w-full rounded bg-well" role="group" aria-label="The field from above with its cameras">
      <defs>
        <pattern id="blind" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2.4" height="2.4" className="fill-alert/25" />
          <rect width="0.6" height="2.4" className="fill-alert/70" />
        </pattern>
      </defs>
      {cells.map((p) => (
        <rect key={`${p.x} ${p.z}`} x={p.x - CELL / 2} y={p.z - CELL / 2} width={CELL + 0.05} height={CELL + 0.05} fill={p.seen ? undefined : 'url(#blind)'} className={p.seen > 1 ? 'fill-chart/60' : p.seen ? 'fill-chart/35' : ''} />
      ))}
      <polygon points={site.outline.map((p) => `${p.x},${p.z}`).join(' ')} className="fill-none stroke-slate" strokeWidth="0.5" />
      <rect x={site.yard.minX} y={site.yard.minZ} width={site.yard.maxX - site.yard.minX} height={site.yard.maxZ - site.yard.minZ} className="fill-none stroke-slate" strokeWidth="0.4" strokeDasharray="1.6 1.2" />
      {rows.map((r) => (
        <rect key={r.id} x={r.center.x - tracker.width / 2} y={r.center.z - r.length / 2} width={tracker.width} height={r.length} transform={r.turn ? `rotate(${r.turn} ${r.center.x} ${r.center.z})` : undefined} className="fill-ink/25" />
      ))}
      {cams.map((cam) => {
        const on = cam.id === chosen;
        const bearing = turned[cam.id] ?? cam.bearing;
        const a = bearing * DEG;
        return (
          <g key={cam.id}>
            {on && <path d={slice({ ...cam, bearing })} className="fill-sun/15 stroke-sun" strokeWidth="0.4" />}
            <path d={`M${cam.x} ${cam.z}l${Math.sin(a) * 6.5} ${-Math.cos(a) * 6.5}`} className={on ? 'stroke-sun' : 'stroke-ink'} strokeWidth="1.1" />
            <circle
              cx={cam.x}
              cy={cam.z}
              r="2.6"
              tabIndex={0}
              role="button"
              aria-pressed={on}
              aria-label={`${cam.name}. Move it with the arrow keys.`}
              className={`cursor-grab stroke-paper outline-none focus-visible:stroke-accent ${on ? 'fill-sun' : 'fill-ink'}`}
              strokeWidth="0.7"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                held.current = cam.id;
                onChoose(cam.id);
              }}
              onPointerMove={(e) => held.current === cam.id && onMove(to(cam.id, ...at(e)), false)}
              onPointerUp={(e) => {
                if (held.current === cam.id && (Math.abs(at(e)[0] - cam.x) > 0 || Math.abs(at(e)[1] - cam.z) > 0)) onMove(to(cam.id, ...at(e)), true);
                else onMove(cams, true);
                held.current = null;
              }}
              onKeyDown={(e) => {
                const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                if (step) {
                  e.preventDefault();
                  onMove(to(cam.id, cam.x + step[0], cam.z + step[1]), true);
                }
                if (e.key === 'Enter' || e.key === ' ') onChoose(cam.id);
              }}
              style={{ touchAction: 'none' }}
            >
              <title>{cam.name}</title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
}

function Places({ c, layout, chosen, onChoose, turned }: TabProps & { chosen: Cam; onChoose: (id: string) => void; turned: Record<string, number> }) {
  const saved = camsOf(c, layout);
  const [draft, setDraft] = useState<Cam[] | null>(null);
  const cams = draft ?? saved;
  const [count, setCount] = useState(saved.length);
  const share = useMemo(() => coverage(cams, layout).share, [cams, layout]);
  const cam = cams.find((x) => x.id === chosen.id) ?? cams[0];
  const move = (next: Cam[], done: boolean) => {
    setDraft(done ? null : next);
    if (done && next !== saved) send({ do: 'cams', cams: next });
  };
  const change = (part: Partial<Cam>) => move(cams.map((x) => (x.id === cam.id ? { ...x, ...part } : x)), true);
  const add = () => {
    const { boundary: b } = layout.site;
    let n = 1;
    while (cams.some((x) => x.id === `field-${n}`)) n++;
    const place = { x: Math.round((b.minX + b.maxX) / 2), z: 4 };
    move([...cams, { id: `field-${n}`, name: `Field camera ${n}`, role: 'field', ...place, height: 4, bearing: 180 }], true);
    onChoose(`field-${n}`);
  };
  return (
    <Section title="Where the cameras stand" note="The app found these places. It put one at the gate and one at the pump, and then each next one where it adds the most.">
      <p>
        <span className="mr-1 font-mono text-2xl">{Math.round(share * 100)}%</span>{' '}
        <span className="text-slate">of the ground is seen by {cams.length} cameras</span>
      </p>
      <Plan cams={cams} layout={layout} chosen={cam.id} turned={draft ? {} : turned} onChoose={onChoose} onMove={move} />
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate">
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 bg-chart/40" />One camera sees it</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 bg-chart/80" />Two or more see it</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="blind-key size-3" />Blind spot, often behind panels</li>
      </ul>
      <p className="text-sm text-slate">Pull a camera to another place, north is at the top.</p>
      <div className="space-y-3 border-t border-line pt-3">
        <p className="font-medium">{cam.name}</p>
        <Slider label="Looks to the" text={`${compass(cam.bearing)}, ${Math.round(cam.bearing)}°`} value={Math.round(cam.bearing) % 360} min={0} max={355} step={5} onChange={(bearing) => change({ bearing })} />
        <Slider label="Height" text={`${cam.height.toFixed(1)} m`} value={cam.height} min={CAM_HEIGHTS[0]} max={CAM_HEIGHTS[1]} step={0.5} onChange={(height) => change({ height })} />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={cams.length >= MOST_CAMS} onClick={add} className={`flex items-center gap-1.5 ${quietButton}`}><Plus className="size-4" aria-hidden="true" />Add a camera</button>
          <button type="button" disabled={cam.role !== 'field'} onClick={() => move(cams.filter((x) => x.id !== cam.id), true)} className={quietButton}>Remove this camera</button>
        </div>
      </div>
      <div className="space-y-3 border-t border-line pt-3">
        <Slider label="Cameras at most" text={String(count)} value={count} min={2} max={MOST_CAMS} step={1} onChange={setCount} />
        <button type="button" onClick={() => send({ do: 'cams', cams: count === MOST_CAMS ? null : bestCams(layout, count) })} className={mainButton}>Find the best places</button>
        <p className="text-sm text-slate">Worked out for usual cameras: {CAM_VIEW}° wide, and a person can be told apart up to {CAM_REACH} m away. Trees and tall crops are not counted.</p>
      </div>
    </Section>
  );
}

function Security({ c, layout, now }: TabProps) {
  const unseen = c.visits.filter((v) => !v.seen);
  const come = (kind: 'person' | 'animal', animal?: 'cow' | 'dog') => send({ do: 'visit', kind, animal });
  return (
    <Section title="Security watch" note="Try what happens when somebody comes in through the gate.">
      <Switch label="Watch the entrance" on={c.watch} onChange={(watch) => send({ do: 'set', change: { watch } })} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!c.watch} onClick={() => come('person')} className={quietButton}>A person comes in</button>
        <button type="button" disabled={!c.watch} onClick={() => come('animal', 'cow')} className={quietButton}>A cow comes in</button>
        <button type="button" disabled={!c.watch} onClick={() => come('animal', 'dog')} className={quietButton}>A dog comes in</button>
      </div>
      {!c.watch && <p className="text-slate">Turn it on to try an alarm.</p>}
      <Switch label="Siren when an animal comes in" on={c.sirenAuto} onChange={(sirenAuto) => send({ do: 'set', change: { sirenAuto } })} />
      <p aria-live="polite">{c.siren ? <span className="font-medium text-alert">The siren is sounding</span> : 'The siren is quiet'}</p>
      {unseen.length > 0 && (
        <>
          <ul className="divide-y divide-line">
            {unseen.slice(0, 5).map((v) => (
              <li key={v.id} className="flex gap-4 py-1.5">
                <time dateTime={v.at} className="w-28 font-mono text-sm text-slate">{whenAt(v.at, now, layout.site.timeZone)}</time>
                <span className="text-alert">{v.kind === 'person' ? 'A person came in' : v.animal ? `A ${v.animal} came in` : 'An animal came in'}</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => send({ do: 'seen' })} className={mainButton}>I have seen this, end the test</button>
        </>
      )}
      <p className="text-sm text-slate">Own rules can do more, such as turning the lights on. Tell people who work there that cameras are watching.</p>
    </Section>
  );
}

export function CamerasTab(props: TabProps) {
  const { c, layout } = props;
  const cams = camsOf(c, layout);
  const viewTime = usePlatformStore((s) => s.activeDateTime);
  const viewMode = usePlatformStore((s) => s.viewMode);
  const setViewMode = usePlatformStore((s) => s.setViewMode);
  const aims = useMemo(() => aimsAt(c, layout, Date.parse(props.now)), [c, layout, props.now]);
  const busy = cams.find((x) => aims[x.id]?.on);
  const [picked, setPicked] = useState<string | null>(null);
  const [night, setNight] = useState<'day' | 'night'>('day');
  const [seen, setSeen] = useState<Seen[]>([]);
  const cam = cams.find((x) => x.id === picked) ?? busy ?? cams.find((x) => camOn(c, x)) ?? cams[0];
  const at = siteClock(viewTime, layout.site.timeZone);
  if (!cam) return null;
  const doing = aims[cam.id]?.on;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
      <div className="grid min-w-0 gap-4">
        <Section title={cam.name}>
          <CamPicture key={cam.id} cam={cam} on={camOn(c, cam)} night={night === 'night'} every={0.35} width={960} onSeen={setSeen} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite">
              {!camOn(c, cam) ? 'This camera is turned off.' : doing ? <span className="font-medium text-sun">{doing.text}</span> : 'Looks where it was put'}
              {camOn(c, cam) && seen.length > 0 && <span className="block text-sm text-slate">In the picture: {[...new Set(seen.map((s) => s.name.toLowerCase()))].join(', ')}</span>}
            </p>
            <Choices label="Day or night" value={night} options={[{ value: 'day', label: 'By day' }, { value: 'night', label: 'Night view' }]} onChange={setNight} />
          </div>
          {viewMode !== '3d' && <button type="button" onClick={() => setViewMode('3d')} className={quietButton}>Turn on the 3D view for the pictures</button>}
          <p className="text-sm text-slate">
            Drawn from the 3D field, at the time you set there: {formatClock(at.minutes)}. The picture of a real camera can take its place later.
          </p>
        </Section>
        <Section title="All cameras" note="Press a picture to see it large.">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {cams.map((x, i) => (
              <li key={x.id}>
                <button type="button" aria-pressed={x.id === cam.id} onClick={() => setPicked(x.id)} className={`block w-full rounded-md border p-1 text-left ${x.id === cam.id ? 'border-accent bg-mist' : 'border-edge bg-well hover:border-accent'}`}>
                  <CamPicture cam={x} on={camOn(c, x)} night={night === 'night'} every={Math.max(5, cams.length * 0.7)} wait={0.6 + i * 0.6} width={320} />
                  <span className="mt-1 block truncate px-1 text-sm">{x.name}</span>
                  <span className={`block min-h-5 truncate px-1 text-xs ${aims[x.id]?.on ? 'text-sun' : 'text-slate'}`}>{aims[x.id]?.on?.text ?? `Looks ${compass(x.bearing)}`}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <div className="grid min-w-0 gap-4">
        <Security {...props} />
        <Section title="Follow the work">
          <Switch
            label="Cameras turn by themselves"
            note="The nearest camera that can see it turns to a visitor, a problem, the washing machine or a bed that gets water."
            on={c.follow}
            onChange={(follow) => send({ do: 'set', change: { follow } })}
          />
          <Switch label="Field cameras" on={c.fieldCam} onChange={(fieldCam) => send({ do: 'set', change: { fieldCam } })} />
          <Switch label="Pump camera" on={c.pumpCam} onChange={(pumpCam) => send({ do: 'set', change: { pumpCam } })} />
        </Section>
        <Places {...props} chosen={cam} onChoose={setPicked} turned={Object.fromEntries(Object.entries(aims).map(([id, a]) => [id, a.bearing]))} />
      </div>
    </div>
  );
}
