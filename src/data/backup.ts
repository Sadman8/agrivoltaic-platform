import { addToDiary, KINDS, readAllDiaries, removeFromDiary, type DiaryEntry } from './diary';

/**
 * Everything the app keeps in this browser, in one file. Each part is checked again when the app
 * reads it, so a damaged file can leave something out but not break the app.
 */

const PREFIX = 'agrivoltaic.';
/** A key for a paid map service and the PIN are secrets, so they never go into a file that may be passed on. */
const SECRET = ['agrivoltaic.photoKey', 'agrivoltaic.pin'];
/** Can be fetched again at any time. */
const LEFT_OUT = [...SECRET, 'agrivoltaic.forecast'];
const MOST_BYTES = 300_000_000;

interface PackedEntry extends Omit<DiaryEntry, 'photo'> {
  photo: string | null;
}

interface BackupFile {
  app: 'agrivoltaic';
  version: 1;
  made: string;
  kept: Record<string, string>;
  diary: PackedEntry[];
}

const toText = (photo: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(photo);
  });

export async function makeBackup(): Promise<Blob> {
  const kept: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (key.startsWith(PREFIX) && !LEFT_OUT.includes(key)) kept[key] = localStorage.getItem(key)!;
  }
  const entries = await readAllDiaries();
  const diary = await Promise.all(entries.map(async (e): Promise<PackedEntry> => ({ ...e, photo: e.photo && (await toText(e.photo)) })));
  const file: BackupFile = { app: 'agrivoltaic', version: 1, made: new Date().toISOString(), kept, diary };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export interface Backup extends BackupFile {
  counts: { fields: number; customers: number; photos: number };
}

const lengthOf = (text: string | undefined, part?: string): number => {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    const list = part ? (value as Record<string, unknown> | null)?.[part] : value;
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0;
  }
};

function isEntry(v: unknown): v is PackedEntry {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  const spot = e.spot as { x?: unknown; z?: unknown } | null;
  return (
    typeof e.id === 'string' && typeof e.siteId === 'string' && typeof e.note === 'string' &&
    typeof e.at === 'string' && !Number.isNaN(Date.parse(e.at)) &&
    typeof e.kind === 'string' && Object.hasOwn(KINDS, e.kind) &&
    (spot === null || (typeof spot === 'object' && typeof spot.x === 'number' && typeof spot.z === 'number')) &&
    (e.photo === null || (typeof e.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(e.photo)))
  );
}

/** Reads a file without changing anything yet; null when it is not a backup of this app. */
export async function readBackup(file: File): Promise<Backup | null> {
  if (file.size > MOST_BYTES) return null;
  try {
    const v = JSON.parse(await file.text()) as Partial<BackupFile> | null;
    if (v?.app !== 'agrivoltaic' || v.version !== 1 || typeof v.kept !== 'object' || v.kept === null) return null;
    const kept = Object.fromEntries(
      Object.entries(v.kept).filter(([key, value]) => key.startsWith(PREFIX) && !SECRET.includes(key) && typeof value === 'string'),
    );
    const diary = Array.isArray(v.diary) ? v.diary.filter(isEntry) : [];
    return {
      app: 'agrivoltaic',
      version: 1,
      made: typeof v.made === 'string' && !Number.isNaN(Date.parse(v.made)) ? v.made : '',
      kept,
      diary,
      counts: {
        fields: lengthOf(kept['agrivoltaic.fields']),
        customers: lengthOf(kept['agrivoltaic.customers'], 'all'),
        photos: diary.filter((e) => e.photo).length,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Puts a backup in the place of everything that is kept now. When something does not fit, what was
 * there before comes back. Load the page again afterwards.
 */
export async function restoreBackup({ kept, diary }: Backup): Promise<void> {
  const photos = await Promise.all(diary.map(async (e): Promise<DiaryEntry> => ({
    id: e.id, siteId: e.siteId, at: e.at, kind: e.kind, note: e.note,
    spot: e.spot && { x: e.spot.x, z: e.spot.z },
    photo: e.photo ? await (await fetch(e.photo)).blob() : null,
  })));
  const before = new Map<string, string>();
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (key.startsWith(PREFIX) && !SECRET.includes(key)) before.set(key, localStorage.getItem(key)!);
  }
  const old = await readAllDiaries();
  const oldIds = new Set(old.map((e) => e.id));
  const newIds = new Set(photos.map((e) => e.id));
  try {
    for (const entry of photos) await addToDiary(entry);
    for (const key of before.keys()) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value);
  } catch (error) {
    for (const key of Object.keys(kept)) localStorage.removeItem(key);
    for (const [key, value] of before) localStorage.setItem(key, value);
    for (const id of newIds) if (!oldIds.has(id)) await removeFromDiary(id);
    for (const entry of old) if (newIds.has(entry.id)) await addToDiary(entry);
    throw error;
  }
  for (const id of oldIds) if (!newIds.has(id)) await removeFromDiary(id);
}
