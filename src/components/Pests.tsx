import { Camera, ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { dayName } from '../data/alerts';
import type { Controls } from '../data/control';
import { spotOf } from '../data/cropLight';
import { CROPS } from '../data/crops';
import { addToDiary, KINDS, readDiary, removeFromDiary, smaller, type DiaryEntry, type Kind } from '../data/diary';
import { daysOf } from '../data/forecast';
import { dateOf, dayNumber, growthOn, zoneOn } from '../data/growthModel';
import { allTurns } from '../data/turns';
import { RISK_NAMES, threatsFor, withoutRule, type Risk } from '../data/pestRisk';
import { hash01 } from '../data/weather';
import { siteClock } from '../geo/sunPosition';
import { send, useControls, useControlStore, useForecast } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropKind, GroundPoint, SiteLayout } from '../types/platform';
import { ForecastButton, NumberBox, Switch, whenAt } from './ControlParts';
import { FieldPlan } from './FieldPlan';
import { PageFrame, Section, TestMode } from './PageFrame';
import { Choices, inputBox, mainButton, quietButton } from './Readings';

const RISK_LOOKS: Record<Risk, string> = {
  low: 'bg-mist text-slate',
  some: 'bg-sun/25 text-sun',
  high: 'bg-alert text-on-accent font-medium',
};

function WeatherRisk({ layout, today }: { layout: SiteLayout; today: string }) {
  const forecast = useForecast();
  const crops = [...new Set(allTurns(layout.zones).map((z) => z.plant))];
  const growing = new Set<CropKind>(layout.zones.map((z) => zoneOn(z, dayNumber(today))).filter((z) => growthOn(z, today, spotOf(layout, z)).standing).map((z) => z.plant));
  if (!forecast) {
    return (
      <Section title="Weather risk">
        <ForecastButton why="Some pests and diseases like warm or damp weather. The forecast shows on which days to look closer." />
      </Section>
    );
  }
  const week = threatsFor(crops, daysOf(forecast, today));
  const missing = withoutRule(crops).map((k) => CROPS[k].crop.toLowerCase());
  return (
    <Section title="Weather risk" note="On which days the weather helps a pest or disease. It cannot see whether one is there.">
      <ul className="divide-y divide-line">
        {week.map(({ threat, days, worst }) => {
          const mine = threat.crops.filter((k) => crops.includes(k));
          const names = mine.map((k) => CROPS[k].crop.toLowerCase()).join(', ');
          return (
            <li key={threat.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="font-medium">{threat.name}</h3>
                <span className="text-sm text-slate">
                  {names}
                  {!mine.some((k) => growing.has(k)) && ', not growing now'}
                </span>
              </div>
              <ol className="mt-2 grid grid-cols-7 gap-0.5" aria-label={`Risk of ${threat.name.toLowerCase()} this week`}>
                {days.map(({ date, risk }) => (
                  <li key={date} className="min-w-0 text-center">
                    <span className="block text-xs text-slate">{date === today ? 'Today' : dayName(date).slice(0, 3)}</span>
                    <span className={`mt-0.5 block rounded-sm py-1 text-xs ${RISK_LOOKS[risk]}`}>{RISK_NAMES[risk]}</span>
                  </li>
                ))}
              </ol>
              {worst !== 'low' && <p className="mt-2 text-sm">Look for: {threat.look}</p>}
              <details className="mt-1 text-sm text-slate">
                <summary className="cursor-pointer">How this is worked out</summary>
                <p className="mt-1">
                  {threat.rule} {threat.ownLimits && 'The exact limits are ours, chosen from what the source describes. '}
                  <a href={threat.source.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                    {threat.source.name}
                    <ExternalLink className="ml-1 inline size-3" aria-hidden="true" />
                  </a>
                </p>
              </details>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && <p className="text-sm text-slate">No rule yet for {missing.join(', ')}.</p>}
    </Section>
  );
}

/** Shows a photo kept in this browser. */
function Photo({ blob, alt, className }: { blob: Blob; alt: string; className: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url && <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className={className} /></a>;
}

const Pin = ({ at, label, strong }: { at: GroundPoint; label: string; strong?: boolean }) => (
  <g transform={`translate(${at.x} ${at.z})`}>
    <circle r="3.4" fill={strong ? '#36cfc0' : '#ff8480'} stroke="#04110f" strokeWidth="0.7" />
    <text y="1.4" textAnchor="middle" fontSize="4" fontWeight="700" fill="#04110f">{label}</text>
  </g>
);

function Diary({ layout, now }: { layout: SiteLayout; now: string }) {
  const { id: siteId, timeZone } = layout.site;
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [problem, setProblem] = useState('');
  const [kind, setKind] = useState<Kind>('insect');
  const [note, setNote] = useState('');
  const [spot, setSpot] = useState<GroundPoint | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let open = true;
    readDiary(siteId).then(
      (list) => open && setEntries(list),
      () => {
        if (!open) return;
        setEntries([]);
        setProblem('This browser does not let the app keep a diary. It may be a private window.');
      },
    );
    return () => {
      open = false;
    };
  }, [siteId]);

  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    setBusy(true);
    setProblem('');
    try {
      setPhoto(await smaller(chosen));
    } catch {
      setPhoto(null);
      setProblem('This photo could not be read. Try a JPG or PNG photo.');
    }
    setBusy(false);
  };

  const save = async () => {
    setBusy(true);
    setProblem('');
    const entry: DiaryEntry = { id: crypto.randomUUID(), siteId, at: new Date().toISOString(), kind, note: note.trim(), spot, photo };
    try {
      await addToDiary(entry);
      setEntries((list) => [entry, ...(list ?? [])]);
      setNote('');
      setSpot(null);
      setPhoto(null);
      if (file.current) file.current.value = '';
    } catch {
      setProblem('The entry could not be kept. The browser may be out of space.');
    }
    setBusy(false);
  };

  const remove = async (id: string) => {
    try {
      await removeFromDiary(id);
      setEntries((list) => (list ?? []).filter((e) => e.id !== id));
    } catch {
      setProblem('The entry could not be removed.');
    }
    setRemoving(null);
  };

  const list = entries ?? [];
  const numberOf = (e: DiaryEntry) => String(list.length - list.indexOf(e));
  return (
    <Section title="Photo diary" note="Write down what you see on the plants. Photos stay in this browser; they are not sent anywhere.">
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Choices
            label="What you saw"
            value={kind}
            options={(Object.keys(KINDS) as Kind[]).map((k) => ({ value: k, label: k === 'other' ? 'Other' : KINDS[k] }))}
            onChange={setKind}
          />
          <label className="block">
            <span className="text-slate">What did you see?</span>
            <textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} className={`mt-1 block w-full px-2.5 py-1.5 ${inputBox}`} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={file} type="file" accept="image/*" id="diary-photo" onChange={(e) => void choose(e.target.files?.[0])} className="peer sr-only" />
            <label htmlFor="diary-photo" className={`flex cursor-pointer items-center gap-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${quietButton}`}>
              <Camera className="size-4" aria-hidden="true" />
              {photo ? 'Take another photo' : 'Add a photo'}
            </label>
            {photo && <Photo blob={photo} alt="The photo you chose" className="size-14 rounded object-cover" />}
          </div>
          <p className="text-sm text-slate">{spot ? 'Marked on the plan.' : 'Click the plan to mark the place.'}</p>
          <button type="submit" disabled={busy || (!note.trim() && !photo)} className={mainButton}>Save to the diary</button>
          {problem && <p role="alert" className="text-alert">{problem}</p>}
        </form>
        <FieldPlan layout={layout} className="max-h-80 w-full" onPoint={setSpot}>
          {list.map((e) => e.spot && <Pin key={e.id} at={e.spot} label={numberOf(e)} />)}
          {spot && <Pin at={spot} label="+" strong />}
        </FieldPlan>
      </div>
      {entries && !list.length && <p className="text-slate">No entries yet.</p>}
      {list.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {list.map((e) => (
            <li key={e.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
              {e.photo && <Photo blob={e.photo} alt={e.note || KINDS[e.kind]} className="size-20 rounded object-cover" />}
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-medium">
                  {numberOf(e)}. {KINDS[e.kind]}
                  <span className="ml-2 font-mono text-sm font-normal text-slate">{whenAt(e.at, now, timeZone)}</span>
                </p>
                {e.note && <p className="break-words whitespace-pre-line">{e.note}</p>}
              </div>
              {removing === e.id ? (
                <span className="flex items-center gap-2">
                  <button type="button" onClick={() => void remove(e.id)} className="rounded-md bg-alert px-3 py-1.5 text-sm font-medium text-on-accent">Remove for good</button>
                  <button type="button" onClick={() => setRemoving(null)} className={quietButton}>Keep</button>
                </span>
              ) : (
                <button type="button" onClick={() => setRemoving(e.id)} className={quietButton}>Remove</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const DAYS = 14;

function TrapChart({ counts, limit, today, example }: { counts: (number | null)[]; limit: number; today: string; example: boolean }) {
  const [W, H, base] = [420, 150, 126];
  const most = Math.max(limit * 1.2, ...counts.map((n) => n ?? 0));
  const y = (n: number) => base - (n / most) * 100;
  const step = W / DAYS;
  const last = dayNumber(today);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Insects on the trap in the last ${DAYS} days${example ? ', example numbers' : ''}`}>
      <line x1="0" x2={W} y1={base} y2={base} stroke="var(--color-edge)" />
      {counts.map((n, i) => {
        const date = dateOf(last - DAYS + 1 + i);
        const x = i * step + step * 0.2;
        const w = step * 0.6;
        return (
          <g key={date}>
            {n !== null && (
              <>
                <title>{`${dayName(date)} ${date}: ${n}`}</title>
                <rect x={x} width={w} y={y(n)} height={Math.max(1.5, base - y(n))} rx="3" fill={example ? 'var(--color-chart-other)' : n >= limit ? 'var(--color-alert)' : 'var(--color-chart)'} />
                <text x={x + w / 2} y={y(n) - 5} textAnchor="middle" fontSize="12" fill="var(--color-ink)" stroke="var(--color-raise)" strokeWidth="3" paintOrder="stroke">{n}</text>
              </>
            )}
            <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--color-slate)">{Number(date.slice(8))}</text>
          </g>
        );
      })}
      <line x1="0" x2={W} y1={y(limit)} y2={y(limit)} stroke="var(--color-sun)" strokeDasharray="5 4" />
      <text x="2" y={y(limit) - 5} fontSize="12" fill="var(--color-sun)">Warning from {limit}</text>
    </svg>
  );
}

function Trap({ c, siteId, today }: { c: Controls; siteId: string; today: string }) {
  const [date, setDate] = useState(today);
  const [insects, setInsects] = useState('');
  const last = dayNumber(today);
  const days = Array.from({ length: DAYS }, (_, i) => dateOf(last - DAYS + 1 + i));
  const example = !Object.keys(c.counts).length;
  const counts = days.map((d) => (example ? Math.round(4 + 14 * hash01(`${siteId}trap${d}`)) : (c.counts[d] ?? null)));
  const n = Number(insects);
  const fine = insects.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 100_000;
  return (
    <Section title="Insect trap" note="A sticky trap catches insects. A camera above it can count them, but it makes mistakes, so check it now and then.">
      <TrapChart counts={counts} limit={c.trapLimit} today={today} example={example} />
      {example && <p className="text-sun">Example numbers. They go away when you write down your first count.</p>}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!fine) return;
          send({ do: 'count', date, insects: n });
          setInsects('');
        }}
      >
        <label className="text-sm text-slate">
          Day
          <input type="date" required min={days[0]} max={today} value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 block px-2 py-1 text-ink ${inputBox}`} />
        </label>
        <label className="text-sm text-slate">
          Insects counted
          <input inputMode="numeric" value={insects} onChange={(e) => setInsects(e.target.value)} className={`mt-1 block w-28 px-2 py-1 font-mono text-ink ${inputBox}`} />
        </label>
        <button type="submit" disabled={!fine} className={quietButton}>Save count</button>
        {c.counts[date] !== undefined && (
          <button type="button" onClick={() => send({ do: 'count', date, insects: null })} className={quietButton}>Remove this day</button>
        )}
      </form>
      <NumberBox label="Warn me from" unit="a day" value={c.trapLimit} min={1} max={10_000} onChange={(trapLimit) => send({ do: 'set', change: { trapLimit } })} />
      <p className="text-sm text-slate">No camera is connected. Until then, count the insects on a sticky card yourself. The right limit depends on the crop and the pest, so ask your local farm office.</p>
    </Section>
  );
}

function Entry({ c, now, timeZone }: { c: Controls; now: string; timeZone: string }) {
  const unseen = c.visits.some((v) => !v.seen);
  return (
    <Section title="Entry camera" note="Watches the fence and the gate for people and animals. It is too coarse for insects.">
      <Switch label="Watch the entrance" on={c.watch} onChange={(watch) => send({ do: 'set', change: { watch } })} />
      {c.watch ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => send({ do: 'visit', kind: 'person' })} className={quietButton}>Test: a person comes in</button>
          <button type="button" onClick={() => send({ do: 'visit', kind: 'animal' })} className={quietButton}>Test: an animal comes in</button>
        </div>
      ) : (
        <p className="text-slate">Turn it on to try an alarm.</p>
      )}
      {c.visits.length > 0 && (
        <ul className="divide-y divide-line">
          {c.visits.slice(0, 6).map((v) => (
            <li key={v.id} className="flex gap-4 py-1.5">
              <time dateTime={v.at} className="w-28 font-mono text-sm text-slate">{whenAt(v.at, now, timeZone)}</time>
              <span>{v.kind === 'person' ? 'A person came in' : 'An animal came in'}</span>
              <span className={`ml-auto text-sm ${v.seen ? 'text-slate' : 'text-alert'}`}>{v.seen ? 'Seen' : 'New'}</span>
            </li>
          ))}
        </ul>
      )}
      {unseen && <button type="button" onClick={() => send({ do: 'seen' })} className={mainButton}>I have seen these</button>}
      <p className="text-sm text-slate">No camera is connected. A real one adds a photo to each alarm. Tell people who work there that a camera is watching.</p>
    </Section>
  );
}

/** Weather risk, what people saw, and what the cameras counted. */
export function Pests({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const c = useControls();
  const now = useControlStore((s) => s.now);
  const { site } = layout;
  const today = siteClock(now, site.timeZone).date;
  return (
    <PageFrame page="pests" title={`${site.name} pest watch`} onClose={onClose}>
      <main className="mx-auto max-w-[76rem] space-y-4 px-3 pt-5 pb-16 sm:px-6">
        <header className="space-y-2">
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Pest watch</h1>
          <p className="text-slate">{site.name}</p>
          <TestMode>The two cameras are not connected yet. The weather risk and the photo diary already work.</TestMode>
        </header>
        <WeatherRisk layout={layout} today={today} />
        <Diary key={site.id} layout={layout} now={now} />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Trap c={c} siteId={site.id} today={today} />
          <Entry c={c} now={now} timeZone={site.timeZone} />
        </div>
      </main>
    </PageFrame>
  );
}
