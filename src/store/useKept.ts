import { useMemo } from 'react';
import { create } from 'zustand';
import { usePlatformStore } from './usePlatformStore';

/** Small choices for each field, such as the pump or the work list. Kept in this browser only. */

type ByField = Record<string, unknown>;
const NAMES = ['water', 'work', 'offer', 'seller', 'power', 'parts', 'customers'] as const;
export type KeptName = (typeof NAMES)[number];

const keyOf = (name: KeptName) => `agrivoltaic.${name}`;

function read(name: KeptName): ByField {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyOf(name)) ?? 'null');
    return typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? (saved as ByField) : {};
  } catch {
    return {};
  }
}

function write(name: KeptName, value: ByField): boolean {
  try {
    localStorage.setItem(keyOf(name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const useStore = create<Record<KeptName, ByField> & { notSaved: boolean }>(() => ({
  water: read('water'),
  work: read('work'),
  offer: read('offer'),
  seller: read('seller'),
  power: read('power'),
  parts: read('parts'),
  customers: read('customers'),
  notSaved: false,
}));

/**
 * Reads and keeps one thing about the open field. `clean` turns whatever was saved into something
 * usable. With 'all' it counts for every field.
 */
export function useKept<T>(name: KeptName, clean: (saved: unknown) => T, whose?: 'all'): [value: T, keep: (next: T) => void, notSaved: boolean] {
  const field = usePlatformStore((s) => s.layout.site.id);
  const id = whose ?? field;
  const saved = useStore((s) => s[name][id]);
  const notSaved = useStore((s) => s.notSaved);
  const value = useMemo(() => clean(saved), [clean, saved]);
  const keep = (next: T) => {
    const all = { ...useStore.getState()[name], [id]: next };
    useStore.setState({ [name]: all, notSaved: !write(name, all) });
  };
  return [value, keep, notSaved];
}

/** Reads one thing about a field outside of a component. */
export const keptOf = <T>(name: KeptName, id: string, clean: (saved: unknown) => T): T => clean(useStore.getState()[name][id]);

/** Changes one thing about a field that need not be open. */
export function keepFor<T>(name: KeptName, id: string, clean: (saved: unknown) => T, change: (before: T) => T): void {
  const list = useStore.getState()[name];
  const all = { ...list, [id]: change(clean(list[id])) };
  useStore.setState({ [name]: all, notSaved: !write(name, all) });
}

/** What was kept about a removed field goes with it. */
export function forgetKept(ids: string[]): void {
  for (const name of NAMES) {
    const all = useStore.getState()[name];
    if (!ids.some((id) => id in all)) continue;
    const rest = Object.fromEntries(Object.entries(all).filter(([id]) => !ids.includes(id)));
    useStore.setState({ [name]: rest, notSaved: !write(name, rest) });
  }
}
