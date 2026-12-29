import type { CropKind, LngLat } from '../types/platform';

/**
 * The likely soil at a place in Bangladesh, from SoilGrids 2.0 by ISRIC (CC BY 4.0). `public/soil.bin`
 * holds the average of the top 30 cm for every square of about 1 km: pH times ten, sand and clay.
 */
export const SOIL_SOURCE = { name: 'SoilGrids by ISRIC, CC BY 4.0', url: 'https://www.isric.org/explore/soilgrids' };

/** Must match the file: south-west corner, size of a square in degrees, squares each way. */
const [WEST, SOUTH, STEP, NX, NY] = [88, 20.5, 0.01, 475, 625];

let file: Promise<Uint8Array> | null = null;

function load(): Promise<Uint8Array> {
  file ??= (async () => {
    const reply = await fetch(`${import.meta.env.BASE_URL}soil.bin`);
    if (!reply.ok || !reply.body) throw new Error(`soil.bin: ${reply.status}`);
    const open = reply.body.pipeThrough(new DecompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(open).arrayBuffer());
    if (bytes.length !== NX * NY * 3) throw new Error('soil.bin has another size');
    return bytes;
  })().catch((error: unknown) => {
    file = null;
    throw error;
  });
  return file;
}

export interface Soil {
  ph: number;
  /** Percent of the weight; the rest is silt. */
  sand: number;
  clay: number;
}

/** Null where the map knows nothing, such as rivers and the land outside Bangladesh. */
export async function soilAt({ lng, lat }: LngLat): Promise<Soil | null> {
  const [x, y] = [Math.floor((lng - WEST) / STEP), Math.floor((lat - SOUTH) / STEP)];
  if (x < 1 || y < 1 || x >= NX - 1 || y >= NY - 1) return null;
  const bytes = await load();
  // Beside a river the square itself can be empty, so the ones around it may answer.
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const i = (y + dy) * NX + x + dx;
    const ph = bytes[i] / 10;
    if (ph) return { ph, sand: bytes[NX * NY + i], clay: bytes[2 * NX * NY + i] };
  }
  return null;
}

export function soilKind({ sand, clay }: Soil): { name: string; text: string } {
  if (clay >= 40) return { name: 'Heavy clay', text: 'It holds water for a long time and drains slowly. Good for rice; other crops need raised beds.' };
  if (clay >= 27) return { name: 'Clay loam', text: 'It holds water and food for plants well. Raised beds help in the wet months.' };
  if (sand >= 70) return { name: 'Sandy soil', text: 'Water runs through it fast, so crops need water often. Root crops like it loose.' };
  if (sand >= 50) return { name: 'Sandy loam', text: 'Light and easy to work. It dries out faster than clay, so water a little more often.' };
  return { name: 'Loam', text: 'A mix that suits most crops.' };
}

export function phWords(ph: number): string {
  if (ph < 5.5) return 'sour';
  if (ph < 6.5) return 'a little sour';
  if (ph <= 7.5) return 'neutral';
  return 'chalky';
}

/** Soil that each crop does well in, as pH. Typical values from farming guides. */
const LIKES: Record<CropKind, [number, number]> = {
  lettuce: [6, 7],
  strawberry: [5.5, 6.5],
  broccoli: [6, 7],
  potato: [5, 6.5],
  spinach: [6.2, 7.5],
  bean: [6, 7],
  rice: [5, 7],
  tomato: [5.8, 7],
  eggplant: [5.5, 7],
  onion: [6, 7],
  garlic: [6, 7],
  ginger: [5.5, 6.8],
  turmeric: [5, 7.5],
};

/** The map is not exact, so small differences do not count. */
const NEAR = 0.3;

export function soilFor(kind: CropKind, { ph }: Soil): 'fits' | 'sour' | 'chalky' {
  const [low, high] = LIKES[kind];
  return ph < low - NEAR ? 'sour' : ph > high + NEAR ? 'chalky' : 'fits';
}
