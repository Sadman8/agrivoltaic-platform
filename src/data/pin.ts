import type { Command } from './controlDo';

/**
 * A PIN in front of the big switches. It keeps a worker from pressing the wrong thing; it does not
 * keep out someone who knows computers, because everything runs in this browser. A real login on a
 * server has to do that.
 */

const KEY = 'agrivoltaic.pin';
/** Minutes that the owner's switches stay open after the PIN. */
export const PIN_MINUTES = 10;
export const isPin = (text: string): boolean => /^\d{4,8}$/.test(text);

interface Saved {
  salt: string;
  hash: string;
}

function read(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    return typeof v?.salt === 'string' && typeof v.hash === 'string' ? { salt: v.salt, hash: v.hash } : null;
  } catch {
    return null;
  }
}

async function hashed(pin: string, salt: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const hasPin = (): boolean => read() !== null;

export async function savePin(pin: string): Promise<boolean> {
  const salt = crypto.randomUUID();
  try {
    localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hashed(pin, salt) }));
    return true;
  } catch {
    return false;
  }
}

export function removePin(): void {
  localStorage.removeItem(KEY);
}

export async function pinFits(pin: string): Promise<boolean> {
  const saved = read();
  return !!saved && (await hashed(pin, saved.salt)) === saved.hash;
}

/** What a worker may do without the PIN. The emergency stop never asks. */
const WORKER: Command['do'][] = ['stop', 'pump', 'valve', 'wash', 'pull', 'trouble', 'fixed', 'count', 'visit', 'seen', 'pretend', 'siren'];
const WORKER_SETS = ['name', 'lights'];

export const needsOwner = (command: Command): boolean =>
  command.do === 'set' ? Object.keys(command.change).some((key) => !WORKER_SETS.includes(key)) : !WORKER.includes(command.do);
