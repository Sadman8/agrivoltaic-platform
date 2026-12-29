import type { FieldSpec } from '../types/platform';
import { buildField } from './fieldBuilder';
import { fieldFrom } from './savedFields';

/**
 * A field as a link. The whole design is packed into the part of the address behind the #, which
 * browsers do not send to the server. Who has the link has the design, and the place.
 */

const MARK = '#field=';
const LONGEST = 40_000;
/** A small link can unpack into something huge, so reading stops here. */
const MOST_BYTES = 300_000;

async function pass(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const parts: BlobPart[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MOST_BYTES) {
      void reader.cancel();
      throw new Error('The link holds too much');
    }
    parts.push(value as Uint8Array<ArrayBuffer>);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

const toText = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

const toBytes = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Prices, offers, ticks and everything else about the field stay at home. */
export async function linkFor(spec: FieldSpec): Promise<string> {
  const { id: _, ...rest } = spec;
  const packed = await pass(new TextEncoder().encode(JSON.stringify({ v: 1, ...rest })), new CompressionStream('deflate-raw'));
  return `${location.origin}${location.pathname}${MARK}${toText(packed)}`;
}

export const hasSharedField = (hash: string): boolean => hash.startsWith(MARK);

/** The field in a link, with an id of its own here; null when the link is broken. */
export async function sharedField(hash: string): Promise<FieldSpec | null> {
  try {
    if (hash.length > LONGEST) return null;
    const bytes = await pass(toBytes(hash.slice(MARK.length)), new DecompressionStream('deflate-raw'));
    const spec = fieldFrom(JSON.parse(new TextDecoder().decode(bytes)), `field-${crypto.randomUUID()}`);
    // A design that cannot be drawn is no use either.
    if (spec) buildField(spec);
    return spec;
  } catch {
    return null;
  }
}
