/** People someone sells fields to. Kept in this browser only. */

export const STEPS = {
  new: 'New',
  sent: 'Offer sent',
  sold: 'Sold',
  no: 'Said no',
} as const;
export type Step = keyof typeof STEPS;
export const STEP_IDS = Object.keys(STEPS) as Step[];

export interface Customer {
  id: string;
  name: string;
  phone: string;
  /** The field made for them, or empty. */
  fieldId: string;
  step: Step;
  note: string;
  /** Day of the last change, such as "2026-12-29". */
  day: string;
}

export const MOST_CUSTOMERS = 2000;

const text = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : '');

export function customersFrom(saved: unknown): Customer[] {
  if (!Array.isArray(saved)) return [];
  const ids = new Set<string>();
  const list: Customer[] = [];
  for (const item of saved.slice(0, MOST_CUSTOMERS)) {
    if (typeof item !== 'object' || item === null) continue;
    const v = item as Record<string, unknown>;
    const id = text(v.id, 60);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    list.push({
      id,
      name: text(v.name, 80),
      phone: text(v.phone, 40),
      fieldId: text(v.fieldId, 80),
      step: STEP_IDS.includes(v.step as Step) ? (v.step as Step) : 'new',
      note: text(v.note, 300),
      day: /^\d{4}-\d\d-\d\d$/.test(String(v.day)) ? String(v.day) : '',
    });
  }
  return list;
}
