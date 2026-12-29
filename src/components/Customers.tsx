import { useState } from 'react';
import { customersFrom, MOST_CUSTOMERS, STEP_IDS, STEPS, type Customer, type Step } from '../data/customers';
import { offerFrom } from '../data/offer';
import { SAMPLES } from '../data/siteApi';
import { useControlStore } from '../store/useControlStore';
import { keepFor, useKept } from '../store/useKept';
import { usePlatformStore } from '../store/usePlatformStore';
import { PageFrame, Section } from './PageFrame';
import { inputBox, mainButton, quietButton } from './Readings';

const box = `w-full px-2.5 py-2 ${inputBox}`;
const dayText = (day: string) =>
  day ? new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** The people someone sells to: who they are, their field and how far it is. */
export function Customers({ onClose }: { onClose: () => void }) {
  const fields = usePlatformStore((s) => s.fields);
  const openField = usePlatformStore((s) => s.openField);
  const openTool = usePlatformStore((s) => s.openTool);
  const today = useControlStore((s) => s.now.slice(0, 10));
  const [list, keep, notSaved] = useKept('customers', customersFrom, 'all');
  const [show, setShow] = useState<Step | 'all'>('all');
  const [find, setFind] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [leaving, setLeaving] = useState<string | null>(null);

  const places = [
    ...fields.map((f) => ({ id: f.id, name: f.name, own: true })),
    ...SAMPLES.map((s) => ({ id: s.id, name: s.name, own: false })),
  ];
  const change = (id: string, next: Partial<Customer>) =>
    keep(list.map((c) => (c.id === id ? { ...c, ...next, day: today } : c)));
  const add = () => {
    if (!name.trim()) return;
    const customer: Customer = { id: crypto.randomUUID(), name: name.trim(), phone: phone.trim(), fieldId: '', step: 'new', note: '', day: today };
    keep([customer, ...list]);
    setName('');
    setPhone('');
    setShow('all');
    setFind('');
  };
  const go = (fieldId: string, offerFor?: string) => {
    if (offerFor !== undefined) keepFor('offer', fieldId, offerFrom, (o) => ({ ...o, customer: offerFor }));
    openField(fieldId);
    openTool(offerFor === undefined ? null : 'offer');
  };
  const words = find.trim().toLowerCase();
  const seen = list.filter((c) => (show === 'all' || c.step === show) && (!words || `${c.name} ${c.phone} ${c.note}`.toLowerCase().includes(words)));

  return (
    <PageFrame page="customers" title="Customers" onClose={onClose}>
      <main className="mx-auto max-w-[62rem] space-y-4 px-3 pt-5 pb-16 sm:px-6">
        <header>
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Customers</h1>
          <p className="text-slate">Kept in this browser only. Save a backup file now and then, from the field menu.</p>
        </header>
        <Section title="Add a customer">
          <form
            className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <label className="block">
              <span className="text-sm text-slate">Name</span>
              <input value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} className={`mt-1 ${box}`} />
            </label>
            <label className="block">
              <span className="text-sm text-slate">Phone number</span>
              <input value={phone} maxLength={40} type="tel" autoComplete="off" onChange={(e) => setPhone(e.target.value)} className={`mt-1 ${box}`} />
            </label>
            <button type="submit" disabled={!name.trim() || list.length >= MOST_CUSTOMERS} className={mainButton}>Add</button>
          </form>
        </Section>

        {list.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
                {(['all', ...STEP_IDS] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={show === s}
                    onClick={() => setShow(s)}
                    className={`rounded-md px-2.5 py-1.5 text-sm ${show === s ? 'bg-accent/15 font-medium text-accent' : 'text-slate hover:bg-mist hover:text-ink'}`}
                  >
                    <span>{s === 'all' ? 'All' : STEPS[s]}</span>{' '}
                    <span className="tabular-nums">{s === 'all' ? list.length : list.filter((c) => c.step === s).length}</span>
                  </button>
                ))}
              </div>
              <input type="search" aria-label="Find a customer" placeholder="Find a customer" value={find} onChange={(e) => setFind(e.target.value)} className={`px-2.5 py-1.5 sm:ml-auto ${inputBox}`} />
            </div>
            {!seen.length && <p className="text-slate">Nobody fits this.</p>}
            <ul className="space-y-3">
              {seen.map((c) => {
                const place = places.find((p) => p.id === c.fieldId);
                return (
                  <li key={c.id} className="space-y-3 rounded-md border border-line bg-raise p-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="block">
                        <span className="text-sm text-slate">Name</span>
                        <input value={c.name} maxLength={80} autoComplete="off" onChange={(e) => change(c.id, { name: e.target.value })} className={`mt-1 ${box}`} />
                      </label>
                      <label className="block">
                        <span className="text-sm text-slate">Phone number</span>
                        <input value={c.phone} maxLength={40} type="tel" autoComplete="off" onChange={(e) => change(c.id, { phone: e.target.value })} className={`mt-1 ${box}`} />
                      </label>
                      <label className="block">
                        <span className="text-sm text-slate">Field</span>
                        <select value={place?.id ?? ''} onChange={(e) => change(c.id, { fieldId: e.target.value })} className={`mt-1 ${box}`}>
                          <option value="">None yet</option>
                          {places.map((p) => <option key={p.id} value={p.id} translate={p.own ? 'no' : undefined}>{p.name}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-sm text-slate">Status</span>
                        <select value={c.step} onChange={(e) => change(c.id, { step: e.target.value as Step })} className={`mt-1 ${box}`}>
                          {STEP_IDS.map((s) => <option key={s} value={s}>{STEPS[s]}</option>)}
                        </select>
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-sm text-slate">Note</span>
                      <input value={c.note} maxLength={300} autoComplete="off" onChange={(e) => change(c.id, { note: e.target.value })} className={`mt-1 ${box}`} />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {place && <button type="button" onClick={() => go(place.id, c.name)} className={quietButton}>Make an offer</button>}
                      {place && <button type="button" onClick={() => go(place.id)} className={quietButton}>Open the field</button>}
                      {c.phone.trim() && <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className={quietButton}>Call</a>}
                      {leaving === c.id ? (
                        <>
                          <button type="button" onClick={() => keep(list.filter((x) => x.id !== c.id))} className={`${quietButton} text-alert`}>Yes, remove</button>
                          <button type="button" onClick={() => setLeaving(null)} className={quietButton}>Keep</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setLeaving(c.id)} className={quietButton}>Remove</button>
                      )}
                      {c.day && <span className="ml-auto text-sm text-slate">{`Changed ${dayText(c.day)}`}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {!list.length && <p className="text-slate">Nobody here yet. Add the first person above, then choose their field.</p>}
        {notSaved && <p role="alert" className="text-alert">This browser did not save your last change.</p>}
        <p className="max-w-[46rem] text-sm text-slate">
          These are personal details of other people. Ask them first, and do not leave this open on a computer that others use.
        </p>
      </main>
    </PageFrame>
  );
}
