import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { dateOf, dayNumber, formatDay } from '../data/growthModel';
import { calendarFile, inOrder, ownTasks, TASK_NAMES, tasksOf, workList, type Task, type TaskKind } from '../data/work';
import { findingOf } from '../data/trouble';
import { pumpSetup } from '../data/water';
import { siteClock } from '../geo/sunPosition';
import { say } from '../i18n/language';
import { openControl, send, useControls, useControlStore } from '../store/useControlStore';
import { useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import { PageFrame, Section } from './PageFrame';
import { inputBox, mainButton, quietButton } from './Readings';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Monday is 0. */
const weekdayOf = (day: number) => (day + 3) % 7;

/** Jobs that shape the season stand out from the ones that come back every week. */
const BIG: ReadonlySet<TaskKind> = new Set(['plant', 'harvest', 'own']);

const monthName = (day: number) =>
  new Date(day * 86_400_000).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function dayTitle(day: number, today: number): string {
  if (day === today) return 'Today';
  if (day === today + 1) return 'Tomorrow';
  return `${LONG_DAYS[weekdayOf(day)]} ${formatDay(day)}`;
}

function Calendar({ month, today, chosen, tasks, done, onMonth, onChoose }: {
  /** Any day in the month to show. */
  month: number;
  today: number;
  chosen: number | null;
  tasks: Task[];
  done: Record<string, string>;
  onMonth: (day: number) => void;
  onChoose: (day: number | null) => void;
}) {
  const first = dayNumber(`${dateOf(month).slice(0, 7)}-01`);
  const next = dayNumber(`${dateOf(first + 32).slice(0, 7)}-01`);
  const byDay = new Map<number, Task[]>();
  for (const t of tasks) byDay.set(t.day, [...(byDay.get(t.day) ?? []), t]);
  const arrow = 'grid size-8 place-items-center rounded text-slate hover:bg-mist hover:text-ink disabled:opacity-35';
  return (
    <div>
      <div className="flex items-center justify-between">
        <h3 className="font-medium" aria-live="polite">{monthName(first)}</h3>
        <div className="flex">
          <button type="button" aria-label="Month before" onClick={() => onMonth(first - 1)} disabled={next <= today - 40} className={arrow}><ChevronLeft className="size-4" aria-hidden="true" /></button>
          <button type="button" aria-label="Month after" onClick={() => onMonth(next)} disabled={next > today + 365} className={arrow}><ChevronRight className="size-4" aria-hidden="true" /></button>
        </div>
      </div>
      <div className="mt-1 grid grid-cols-7 gap-px text-center">
        {WEEKDAYS.map((d) => <span key={d} className="pb-1 text-xs text-slate">{d}</span>)}
        {Array.from({ length: next - first }, (_, i) => {
          const day = first + i;
          const list = byDay.get(day) ?? [];
          const open = list.filter((t) => !done[t.id]);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={chosen === day}
              aria-label={`${formatDay(day)}, ${list.length} ${list.length === 1 ? 'job' : 'jobs'}${list.length > open.length ? `, ${list.length - open.length} done` : ''}`}
              onClick={() => onChoose(chosen === day ? null : day)}
              style={i ? undefined : { gridColumnStart: weekdayOf(day) + 1 }}
              className={`flex h-11 flex-col items-center gap-1 rounded pt-1 tabular-nums ${
                chosen === day ? 'bg-accent/15 text-accent ring-1 ring-accent ring-inset' : 'hover:bg-mist'
              } ${day < today ? 'text-slate' : ''}`}
            >
              <span className={day === today ? 'rounded-full bg-accent px-1.5 font-semibold text-on-accent' : ''}>{i + 1}</span>
              <span className="flex gap-0.5" aria-hidden="true">
                {list.slice(0, 4).map((t) => (
                  <span key={t.id} className={`size-1.5 rounded-full ${done[t.id] ? 'bg-edge' : BIG.has(t.kind) ? 'bg-sun' : 'bg-chart'}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-slate">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-sun" />Planting, harvest and your own</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-chart" />Other jobs</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-edge" />Done</span>
      </p>
    </div>
  );
}

function Job({ task, done, late, onTick, onRemove }: { task: Task; done: boolean; late?: string; onTick: () => void; onRemove?: () => void }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
        <input type="checkbox" checked={done} onChange={onTick} className="mt-0.5 size-4.5 shrink-0 accent-accent" />
        <span className="min-w-0">
          <span className={done ? 'text-slate line-through' : ''} translate={task.kind === 'own' ? 'no' : undefined}>{task.title}</span>
          {late && !done && <span className="block text-sm text-alert">{late}</span>}
          {task.note && !done && <span className="block text-sm text-slate">{task.note}</span>}
        </span>
      </label>
      <span className="shrink-0 text-sm text-slate max-sm:hidden">{TASK_NAMES[task.kind]}</span>
      {onRemove && (
        <button type="button" aria-label="Remove this job" onClick={onRemove} className="-my-1 grid size-8 shrink-0 place-items-center rounded text-slate hover:bg-mist hover:text-ink">
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

/** Problems that the sensors and cameras found, as jobs for today. */
function Repairs() {
  const c = useControls();
  const layout = usePlatformStore((s) => s.layout);
  const now = useControlStore((s) => s.now);
  const list = c.troubles.filter((t) => t.found);
  if (!list.length) return null;
  return (
    <Section title={`Repairs: ${list.length}`} note="Problems that you tried on the Control page. They are not real.">
      <ul className="divide-y divide-line">
        {list.map((t) => {
          const { title, did } = findingOf(t, c, layout, now);
          return (
            <li key={t.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-medium">{title}</p>
                <p className="text-sm text-slate">{did}</p>
              </div>
              <button type="button" onClick={() => openControl('troubles')} className={quietButton}>How to repair it</button>
              <button type="button" onClick={() => send({ do: 'fixed', id: t.id })} className={quietButton}>It is fixed</button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** What has to be done on the field and when, to tick off. */
export function Work({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const { site } = layout;
  const today = useControlStore((s) => dayNumber(siteClock(s.now, site.timeZone).date));
  const [{ method }] = useKept('water', pumpSetup);
  const [work, keep, notSaved] = useKept('work', workList);
  const [chosen, setChosen] = useState<number | null>(null);
  const [month, setMonth] = useState(today);
  const [shown, setShown] = useState(14);
  const [text, setText] = useState('');
  const [date, setDate] = useState(dateOf(today));

  // From the first visit on, jobs that were not done count as late.
  useEffect(() => {
    if (!work.since) keep({ ...work, since: dateOf(today) });
  });

  const tasks = useMemo(
    () => inOrder([...tasksOf(layout, method, today - 60, today + 400), ...ownTasks(work.own)]),
    [layout, method, today, work.own],
  );
  const since = Math.max(work.since ? dayNumber(work.since) : today, today - 60);
  const late = tasks.filter((t) => t.day < today && (t.day >= since || t.kind === 'own') && !work.done[t.id]);
  const list = chosen === null ? tasks.filter((t) => t.day >= today && t.day < today + shown) : tasks.filter((t) => t.day === chosen);
  const days = [...new Set(list.map((t) => t.day))];
  const isLate = (t: Task) => (late.includes(t) ? `Was for ${formatDay(t.day)}` : undefined);

  const tick = (task: Task) => {
    const { [task.id]: before, ...rest } = work.done;
    // Ticks from more than a year ago are of no use any more.
    const old = dateOf(today - 400);
    const done = Object.fromEntries(Object.entries(rest).filter(([, d]) => d > old));
    keep({ ...work, done: before ? done : { ...done, [task.id]: dateOf(today) } });
  };
  const remove = (task: Task) =>
    task.kind === 'own' ? () => keep({ ...work, own: work.own.filter((o) => `own ${o.id}` !== task.id) }) : undefined;
  const job = (t: Task) => (
    <Job key={t.id} task={t} done={!!work.done[t.id]} late={isLate(t)} onTick={() => tick(t)} onRemove={remove(t)} />
  );

  const saveCalendar = () => {
    const next = tasks.filter((t) => t.day >= today && t.day <= today + 90 && !work.done[t.id])
      .map((t) => (t.kind === 'own' ? t : { ...t, title: say(t.title), note: t.note && say(t.note) }));
    const url = URL.createObjectURL(new Blob([calendarFile(next, site.name, new Date().toISOString())], { type: 'text/calendar' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'field-work.ics';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <PageFrame page="work" title={`${site.name} work list`} onClose={onClose}>
      <main className="mx-auto max-w-[76rem] space-y-4 px-3 pt-5 pb-16 sm:px-6">
        <header>
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Work list</h1>
          <p className="text-slate">
            <span translate="no">{site.name}</span>. The days come from your crops and planting days. They are estimates, so look at the field first.
          </p>
          {notSaved && <p className="text-alert">This browser did not save your last change.</p>}
        </header>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid min-w-0 gap-4">
            <Repairs />
            {late.length > 0 && chosen === null && (
              <Section title={`Late: ${late.length}`}>
                <ul className="divide-y divide-line">{late.map(job)}</ul>
              </Section>
            )}
            <Section title={chosen === null ? `Next ${shown} days` : dayTitle(chosen, today)}>
              {days.length === 0 && <p>Nothing to do{chosen === null ? ' in these days' : ' on this day'}.</p>}
              {days.map((day) => (
                <div key={day}>
                  {chosen === null && <h3 className={`font-medium ${day === today ? 'text-accent' : ''}`}>{dayTitle(day, today)}</h3>}
                  <ul className="divide-y divide-line">{list.filter((t) => t.day === day).map(job)}</ul>
                </div>
              ))}
              {chosen === null
                ? shown < 60 && <button type="button" onClick={() => setShown(shown + 14)} className={quietButton}>Show two more weeks</button>
                : <button type="button" onClick={() => setChosen(null)} className={quietButton}>Show the next days again</button>}
            </Section>
          </div>
          <div className="grid min-w-0 gap-4">
            <Section title="Calendar">
              <Calendar month={month} today={today} chosen={chosen} tasks={tasks} done={work.done} onMonth={setMonth} onChoose={setChosen} />
              <div className="border-t border-line pt-3">
                <button type="button" onClick={saveCalendar} className={quietButton}>Save for your phone calendar</button>
                <p className="mt-1 text-sm text-slate">
                  A file with the next 90 days. Open it on your phone and its calendar reminds you at 7 in the morning. It does not change by itself later.
                </p>
              </div>
            </Section>
            <Section title="Add your own job">
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!text.trim() || !date) return;
                  keep({ ...work, own: [...work.own, { id: crypto.randomUUID(), date, text: text.trim() }] });
                  setText('');
                }}
              >
                <label className="block">
                  <span className="text-sm text-slate">What</span>
                  <input value={text} maxLength={120} required onChange={(e) => setText(e.target.value)} className={`mt-1 w-full px-2.5 py-2 ${inputBox}`} />
                </label>
                <div className="flex items-end gap-3">
                  <label>
                    <span className="text-sm text-slate">Day</span>
                    <input type="date" value={date} required onChange={(e) => setDate(e.target.value)} className={`mt-1 block px-2.5 py-1.5 font-mono ${inputBox}`} />
                  </label>
                  <button type="submit" className={mainButton}>Add job</button>
                </div>
              </form>
            </Section>
          </div>
        </div>
      </main>
    </PageFrame>
  );
}
