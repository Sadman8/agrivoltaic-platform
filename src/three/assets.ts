import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Surfaces that share one material; roughness and metalness travel with the model instead. */
const SOLID: Record<string, [roughness: number, metalness: number]> = {
  paint: [0.45, 0],
  metal: [0.4, 0.7],
  plastic: [0.5, 0],
  rubber: [0.88, 0],
  concrete: [0.95, 0],
  wood: [0.85, 0],
  ceramic: [0.25, 0],
  produce: [0.7, 0],
  lampGreen: [0.4, 0],
  lampAmber: [0.3, 0],
  lampRed: [0.3, 0],
};

export type Slot = 'solid' | 'cells' | 'leaf' | 'card' | 'bark' | 'mesh' | 'glass' | 'lampWarm';

const SLOT_FOR: Record<string, Slot> = {
  cells: 'cells',
  cellsBack: 'cells',
  cellsSmall: 'cells',
  leaf: 'leaf',
  card: 'card',
  bark: 'bark',
  mesh: 'mesh',
  glass: 'glass',
  lampWarm: 'lampWarm',
};

/** One model as a single geometry, with a group for each material slot. */
export interface Model {
  geometry: THREE.BufferGeometry;
  slots: Slot[];
}

const TEXTURES = [
  'soil', 'soil_n', 'gravel', 'gravel_n', 'grass', 'grass_n', 'concrete', 'concrete_n',
  'bark', 'bark_n', 'leaf', 'leaf_n', 'foliage', 'cells', 'mesh',
] as const;
export type TextureName = (typeof TEXTURES)[number];

export interface SceneAssets {
  models: Map<string, Model>;
  textures: Record<TextureName, THREE.Texture>;
}

function toModel(node: THREE.Object3D): Model {
  const parts = new Map<Slot, THREE.BufferGeometry[]>();
  const meshes: THREE.Mesh[] = [];
  node.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  for (const mesh of meshes) {
    const name = (mesh.material as THREE.Material).name;
    const slot = SLOT_FOR[name] ?? 'solid';
    const [roughness, metalness] = SOLID[name] ?? [0.6, 0];
    const g: THREE.BufferGeometry = mesh.geometry;
    const surface = new Float32Array(g.attributes.position.count * 2);
    for (let i = 0; i < surface.length; i += 2) {
      surface[i] = roughness;
      surface[i + 1] = metalness;
    }
    g.setAttribute('surface', new THREE.BufferAttribute(surface, 2));
    parts.set(slot, [...(parts.get(slot) ?? []), g]);
  }
  const slots = [...parts.keys()];
  const bySlot = slots.map((s) => {
    const list = parts.get(s)!;
    return list.length > 1 ? mergeGeometries(list) : list[0];
  });
  const geometry = bySlot.length > 1 ? mergeGeometries(bySlot, true) : bySlot[0];
  return { geometry, slots };
}

async function load(): Promise<SceneAssets> {
  const base = import.meta.env.BASE_URL;
  const gltf = new GLTFLoader();
  const pictures = new THREE.TextureLoader();
  const [files, images] = await Promise.all([
    Promise.all(['plants', 'hardware', 'yard'].map((f) => gltf.loadAsync(`${base}models/${f}.glb`))),
    Promise.all(TEXTURES.map((t) => pictures.loadAsync(`${base}textures/${t}.webp`))),
  ]);

  const models = new Map<string, Model>();
  for (const file of files) {
    for (const node of file.scene.children) models.set(node.name, toModel(node));
  }

  const textures = {} as SceneAssets['textures'];
  TEXTURES.forEach((name, i) => {
    const t = images[i];
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    // Colours are stored for screens; the `_n` pictures hold directions, not colours.
    if (!name.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace;
    textures[name] = t;
  });
  return { models, textures };
}

let pending: Promise<SceneAssets> | null = null;

/** Downloads the models and pictures once; switching fields reuses them. */
export function loadAssets(): Promise<SceneAssets> {
  pending ??= load().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
