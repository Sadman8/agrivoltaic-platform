import { X } from 'lucide-react';
import { useState } from 'react';
import { ACTS, isEvent, SENSES, ruleText, type Act, type Rule, type Sense } from '../../data/control';
import { MOST_RULES, senseNow } from '../../data/controlDo';
import { send, useForecast } from '../../store/useControlStore';
import type { TabProps } from '../Control';
import { ForecastButton } from '../ControlParts';
import { Section } from '../PageFrame';
import { inputBox, mainButton, quietButton } from '../Readings';

type Draft = Omit<Rule, 'id' | 'on'>;

const IDEAS: Draft[] = [
  { what: 'wind', is: 'above', value: 60, then: 'flat' },
  { what: 'level', is: 'above', value: 10, then: 'pumpOff' },
  { what: 'animal', is: 'above', value: 0, then: 'siren' },
  { what: 'soil', is: 'below', value: 18, then: 'water' },
  { what: 'temp', is: 'above', value: 36, then: 'warn' },
];
const same = (a: Draft, b: Draft) => a.what === b.what && a.then === b.then;

function List({ c, layout, now }: TabProps) {
  const forecast = useForecast();
  const blind = !forecast && c.rules.some((r) => r.on && SENSES[r.what].forecast);
  return (
    <Section title={`Your rules: ${c.rules.length}`} note="A rule acts once when its limit is passed, and again after the value was back.">
      {c.rules.length === 0 ? (
        <p>No rules yet. Add one of the ideas, or make your own.</p>
      ) : (
        <ul className="divide-y divide-line">
          {c.rules.map((r) => {
            const value = isEvent(r.what) ? null : senseNow(r.what, c, now, layout, forecast);
            const passed = c.ruleOn.includes(r.id);
            return (
              <li key={r.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="text-slate">If</span> <span className="font-medium">{ruleText(r)}</span>
                  </p>
                  <p>
                    <span className="text-slate">Then</span> <span className="font-medium">{ACTS[r.then]}</span>
                  </p>
                  {!isEvent(r.what) && (
                    <p className={`text-sm ${passed && r.on ? 'text-alert' : 'text-slate'}`}>
                      <span>{value === null ? 'Not known now' : `Now ${value.toFixed(r.what === 'salt' ? 1 : 0)} ${SENSES[r.what].unit}`}</span>
                      {passed && r.on && <span>, past the limit</span>}
                    </p>
                  )}
                </div>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`Rule: ${ruleText(r)}`}
                  checked={r.on}
                  onChange={(e) => send({ do: 'rule', rule: { ...r, on: e.target.checked } })}
                  className="switch"
                />
                <button
                  type="button"
                  aria-label={`Remove rule: ${ruleText(r)}`}
                  onClick={() => send({ do: 'forgetRule', id: r.id })}
                  className="grid size-8 place-items-center rounded text-slate hover:bg-mist hover:text-ink"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {blind && <ForecastButton why="Rules about wind and rain need the forecast." />}
      <p className="text-sm text-slate">The safety stops come first: no rule can start a pump that may not run. In test mode, rules work while the app is open.</p>
    </Section>
  );
}

export function RulesTab(props: TabProps) {
  const { c } = props;
  const [draft, setDraft] = useState<Draft>({ what: 'temp', is: 'above', value: SENSES.temp.usual, then: 'warn' });
  const [text, setText] = useState(String(SENSES.temp.usual));
  const info = SENSES[draft.what];
  const n = Number(text.replace(',', '.'));
  const fine = isEvent(draft.what) || (text.trim() !== '' && Number.isFinite(n) && n >= info.min && n <= info.max);
  const full = c.rules.length >= MOST_RULES;
  const add = (rule: Draft) => send({ do: 'rule', rule: { ...rule, id: crypto.randomUUID(), on: true } });
  const ideas = IDEAS.filter((i) => !c.rules.some((r) => same(i, r)));
  const select = `mt-1 block w-full px-2 py-1.5 text-ink ${inputBox}`;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <List {...props} />
      <div className="grid min-w-0 gap-4">
        <Section title="Make a rule">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (fine && !full) add({ ...draft, value: isEvent(draft.what) ? 0 : n });
            }}
          >
            <label className="block text-sm text-slate">
              If
              <select
                value={draft.what}
                onChange={(e) => {
                  const what = e.target.value as Sense;
                  setDraft({ ...draft, what, is: what === 'soil' ? 'below' : 'above' });
                  setText(String(SENSES[what].usual));
                }}
                className={select}
              >
                {Object.entries(SENSES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            {!isEvent(draft.what) && (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm text-slate">
                  Is
                  <select value={draft.is} onChange={(e) => setDraft({ ...draft, is: e.target.value as Draft['is'] })} className={select}>
                    <option value="above">above</option>
                    <option value="below">below</option>
                  </select>
                </label>
                <label className="text-sm text-slate">
                  Limit
                  <span className="mt-1 flex items-center gap-2">
                    <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} className={`w-24 px-2 py-1.5 font-mono text-ink ${inputBox}`} />
                    <span>{info.unit}</span>
                  </span>
                </label>
                {!fine && <p className="text-sm text-alert">Between {info.min} and {info.max} {info.unit}</p>}
              </div>
            )}
            <label className="block text-sm text-slate">
              Then
              <select value={draft.then} onChange={(e) => setDraft({ ...draft, then: e.target.value as Act })} className={select}>
                {Object.entries(ACTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <button type="submit" disabled={!fine || full} className={mainButton}>Add this rule</button>
            {full && <p className="text-slate">You have {MOST_RULES} rules, which is the most. Remove one first.</p>}
          </form>
        </Section>
        {ideas.length > 0 && !full && (
          <Section title="Ideas">
            <ul className="divide-y divide-line">
              {ideas.map((i) => (
                <li key={`${i.what}${i.then}`} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <p>
                    <span>{ruleText(i)}</span>
                    <span className="block text-sm text-slate">{ACTS[i.then]}</span>
                  </p>
                  <button type="button" aria-label={`Add rule: ${ruleText(i)}`} onClick={() => add(i)} className={quietButton}>Add</button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}
