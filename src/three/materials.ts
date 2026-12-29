import * as THREE from 'three';
import type { Model, SceneAssets, Slot, TextureName } from './assets';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** Adds code to a built-in shader. The key keeps different versions apart in the cache. */
function patch(material: THREE.Material, key: string, edit: (shader: Shader) => void): void {
  material.onBeforeCompile = edit;
  material.customProgramCacheKey = () => key;
}

/** Sunlight that shines through a leaf and lights the side facing away from the sun. */
const LIGHTS_WITH_GLOW = (() => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const at = chunk.indexOf('RE_Direct(', chunk.indexOf('getSunLightInfo'));
  const glow = `reflectedLight.directDiffuse += saturate( dot( - geometryNormal, directLight.direction ) )
    * directLight.color * diffuseColor.rgb * vec3( 0.20, 0.23, 0.07 );
    `;
  return chunk.slice(0, at) + glow + chunk.slice(at);
})();

/**
 * Leaves take the crop's colour; fruit, flowers and stems keep their own. The models carry a
 * `_tint` weight per corner that says which is which.
 */
function patchLeaf(material: THREE.Material, tint: THREE.Color, card = false): void {
  patch(material, card ? 'card' : 'leaf', (shader) => {
    shader.uniforms.uTint = { value: tint };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _tint;\nuniform vec3 uTint;')
      .replace(
        '#include <color_vertex>',
        `vColor = color;
        vec3 leafTint = uTint * 1.32;
        #ifdef USE_INSTANCING_COLOR
          leafTint *= instanceColor.rgb;
        #endif
        vColor.rgb *= mix( vec3( 1.0 ), leafTint, _tint );`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      LIGHTS_WITH_GLOW,
    );
    if (!card) return;
    // Small copies of a leafy picture blur towards see-through, which would thin out far trees.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec2 texel = vMapUv * 512.0;
      vec2 stepX = dFdx( texel );
      vec2 stepY = dFdy( texel );
      float blur = 0.5 * log2( max( max( dot( stepX, stepX ), dot( stepY, stepY ) ), 1.0 ) );
      diffuseColor.a *= 1.0 + blur * 0.42;`,
    );
  });
}

/** Builds and hands out the scene's materials; one set per renderer. */
export class MaterialSet {
  readonly textures: SceneAssets['textures'];
  private readonly fixed: Record<Exclude<Slot, 'leaf' | 'card'>, THREE.MeshStandardMaterial>;

  constructor({ textures }: SceneAssets, anisotropy: number) {
    this.textures = textures;
    for (const name of ['soil', 'soil_n', 'gravel', 'gravel_n', 'grass', 'grass_n', 'cells', 'mesh'] as const) {
      textures[name].anisotropy = anisotropy;
    }
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true });
    patch(solid, 'solid', (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 surface;\nvarying vec2 vSurface;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSurface;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
    });
    this.fixed = {
      solid,
      cells: new THREE.MeshStandardMaterial({ map: textures.cells, color: '#7a7f8a', roughness: 0.13 }),
      bark: new THREE.MeshStandardMaterial({
        map: textures.bark,
        normalMap: textures.bark_n,
        vertexColors: true,
        roughness: 0.95,
      }),
      mesh: new THREE.MeshStandardMaterial({
        map: textures.mesh,
        alphaToCoverage: true,
        alphaTest: 0.2,
        side: THREE.DoubleSide,
        roughness: 0.6,
      }),
      glass: new THREE.MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.45,
        roughness: 0.05,
        depthWrite: false,
      }),
      lampWarm: new THREE.MeshStandardMaterial({
        vertexColors: true,
        emissive: '#ffdf9e',
        emissiveIntensity: 0,
        roughness: 0.3,
      }),
    };
  }

  /** Crop and grass leaves. Change `tint` later to recolour every plant that uses it. */
  leaf(tint: THREE.Color, side: THREE.Side = THREE.DoubleSide): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      map: this.textures.leaf,
      normalMap: this.textures.leaf_n,
      normalScale: new THREE.Vector2(0.55, 0.55),
      vertexColors: true,
      side,
      roughness: 0.62,
    });
    patchLeaf(m, tint);
    return m;
  }

  /** Tree crowns: pictures of leafy twigs with see-through gaps. */
  foliage(tint: THREE.Color): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      map: this.textures.foliage,
      vertexColors: true,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
      alphaTest: 0.3,
      roughness: 0.8,
    });
    patchLeaf(m, tint, true);
    return m;
  }

  /** Ground made of a repeating picture and its bumps, sized in metres. */
  ground(name: 'soil' | 'gravel' | 'concrete', bump: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      map: this.textures[name],
      normalMap: this.textures[`${name}_n` as TextureName],
      normalScale: new THREE.Vector2(bump, bump),
      vertexColors: true,
      roughness: 1,
    });
  }

  private openCells: THREE.MeshStandardMaterial | null = null;

  /** Cells that stand apart: two of every five strips are clear glass, for the eye and for the shadow. */
  private seeThroughCells(): THREE.MeshStandardMaterial {
    if (this.openCells) return this.openCells;
    const picture = this.textures.cells.image as HTMLImageElement;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [picture.width, picture.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(picture, 0, 0);
    const [half, column] = [canvas.width / 2, canvas.width * 0.0403];
    for (const from of [0.0124 * canvas.width, half + 0.0055 * canvas.width]) {
      for (let i = 2; i < 12; i += 5) ctx.clearRect(from + i * column, 0, column * 2, canvas.height);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = this.textures.cells.anisotropy;
    this.openCells = new THREE.MeshStandardMaterial({ map, color: '#7a7f8a', roughness: 0.13, alphaTest: 0.5 });
    return this.openCells;
  }

  for(model: Model, looks?: { leaf?: THREE.Material; card?: THREE.Material; seeThrough?: boolean }): THREE.Material | THREE.Material[] {
    const list = model.slots.map((slot) => {
      if (slot === 'leaf' || slot === 'card') {
        const m = looks?.[slot];
        if (!m) throw new Error(`This model needs a ${slot} material`);
        return m;
      }
      if (slot === 'cells' && looks?.seeThrough) return this.seeThroughCells();
      return this.fixed[slot];
    });
    return list.length > 1 ? list : list[0];
  }

  /** Yard and tractor lights come on when it gets dark; 0 is off and 1 is full. */
  setLamps(on: number): void {
    this.fixed.lampWarm.emissiveIntensity = on * 5;
  }

  dispose(): void {
    for (const m of Object.values(this.fixed)) m.dispose();
    this.openCells?.map?.dispose();
    this.openCells?.dispose();
  }
}
