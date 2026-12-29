import type { GroundPoint } from '../types/platform';

/** Photos and notes of pests. Photos are too big for the small store, so they have their own. */

export const KINDS = {
  insect: 'Insect',
  disease: 'Disease',
  animal: 'Animal',
  other: 'Something else',
} as const;
export type Kind = keyof typeof KINDS;

export interface DiaryEntry {
  id: string;
  siteId: string;
  /** ISO-8601 moment it was written down. */
  at: string;
  kind: Kind;
  note: string;
  spot: GroundPoint | null;
  photo: Blob | null;
}

const STORE = 'entries';
const LONGEST_SIDE = 1280;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const ask = indexedDB.open('agrivoltaic-diary', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('site', 'siteId');
    ask.onsuccess = () => resolve(ask.result);
    ask.onerror = () => reject(ask.error);
  });
}

/** Runs one job and waits until it is really kept. */
async function withStore<T>(mode: IDBTransactionMode, job: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const work = db.transaction(STORE, mode);
      const ask = job(work.objectStore(STORE));
      work.oncomplete = () => resolve(ask.result);
      work.onerror = () => reject(work.error);
      work.onabort = () => reject(work.error);
    });
  } finally {
    db.close();
  }
}

/** The diary of one field, the newest first. */
export async function readDiary(siteId: string): Promise<DiaryEntry[]> {
  const list = await withStore<DiaryEntry[]>('readonly', (s) => s.index('site').getAll(siteId));
  return list.sort((a, b) => b.at.localeCompare(a.at));
}

/** The diaries of all fields, for a backup. */
export const readAllDiaries = (): Promise<DiaryEntry[]> => withStore<DiaryEntry[]>('readonly', (s) => s.getAll());

export const addToDiary = (entry: DiaryEntry): Promise<IDBValidKey> => withStore('readwrite', (s) => s.put(entry));
export const removeFromDiary = (id: string): Promise<undefined> => withStore('readwrite', (s) => s.delete(id));

/** Removes the whole diary of a field. */
export async function forgetDiary(siteId: string): Promise<void> {
  for (const { id } of await readDiary(siteId)) await removeFromDiary(id);
}

/** Makes a photo smaller. This also drops the location that phones hide in their photos. */
export async function smaller(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('This photo could not be read'))), 'image/jpeg', 0.82),
  );
}
