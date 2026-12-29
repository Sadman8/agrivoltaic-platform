import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import type { SunState } from '../geo/sunPosition';
import { skyColorsAt } from '../maps/layerSync';

const WARM = new THREE.Color('#ffa65c');
const WHITE = new THREE.Color('#fff3df');
const MOONLIGHT = new THREE.Color('#6c83b8');
const SOIL_BOUNCE = new THREE.Color('#8a7a55');
const GREY = new THREE.Color();

/** Light that reaches the shade is a mix of sky, cloud and haze, so it is paler than the sky. */
function soften(color: THREE.Color): THREE.Color {
  const g = color.r * 0.21 + color.g * 0.72 + color.b * 0.07;
  return color.lerp(GREY.setRGB(g * 1.12, g * 1.1, g * 1.02), 0.72);
}

const skyVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize( position );
    vec4 p = projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1.0 );
    gl_Position = p.xyww;
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uGlow;
  uniform float uDisc;
  uniform float uNight;
  uniform float uClouds;
  uniform float uDrift;
  varying vec3 vDirection;

  float hash( vec2 p ) {
    p = fract( p * vec2( 123.34, 456.21 ) );
    p += dot( p, p + 45.32 );
    return fract( p.x * p.y );
  }
  float noise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ),
      mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
  }
  float billow( vec2 p ) {
    float sum = 0.0;
    float amp = 0.5;
    for ( int i = 0; i < 6; i ++ ) {
      sum += amp * noise( p );
      p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 7.1;
      amp *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 d = normalize( vDirection );
    vec3 color = mix( uHorizon, uZenith, pow( clamp( d.y, 0.0, 1.0 ), 0.55 ) );
    float toSun = max( dot( d, uSunDirection ), 0.0 );
    color += uSunColor * uGlow * ( pow( toSun, 1600.0 ) * 1.4 * uDisc + pow( toSun, 24.0 ) * 0.22 );

    // Stars, fading out near the horizon.
    vec3 cell = floor( d * 210.0 );
    float star = step( 0.9982, hash( cell.xy + cell.z * 17.3 ) ) * uNight * smoothstep( 0.05, 0.35, d.y );
    color += star * ( 0.35 + 0.5 * hash( cell.zy ) );

    // Fair-weather clouds on a flat layer, brighter on the side that faces the sun.
    if ( d.y > 0.015 ) {
      vec2 p = d.xz / ( d.y + 0.16 ) * 1.35 + vec2( uDrift, uDrift * 0.35 );
      float shape = billow( p );
      float edge = 0.62 - uClouds * 0.34;
      float body = smoothstep( edge, edge + 0.20, shape );
      float shadow = billow( p + uSunDirection.xz * 0.10 );
      float lit = clamp( 0.72 + ( shape - shadow ) * 3.2, 0.0, 1.0 );
      vec3 bright = mix( uHorizon, uSunColor, 0.45 ) * 1.06 + 0.05;
      vec3 dark = mix( uZenith, uHorizon, 0.62 ) * 0.86;
      vec3 cloud = mix( dark, bright, lit * ( 1.0 - uNight * 0.85 ) );
      cloud = mix( cloud, uZenith * 1.5 + 0.02, uNight );
      cloud += uSunColor * uGlow * pow( toSun, 40.0 ) * 0.35;
      color = mix( color, cloud, body * smoothstep( 0.015, 0.14, d.y ) * 0.92 );
    }

    color = mix( color, uBelow, smoothstep( 0.0, -0.03, d.y ) );
    gl_FragColor = vec4( color, 1.0 );
    #include <colorspace_fragment>
  }
`;

/** Sun, sky light, clouds, stars and haze, all driven by the real position of the sun. */
export class LightingRig {
  readonly group = new THREE.Group();
  readonly fog = new THREE.Fog('#cfe1ec', 220, 900);
  /** How much the lamps in the yard should glow, from 0 by day to 1 at night. */
  lampLevel = 0;
  private readonly sun = new SunLight('#ffffff', 3);
  private readonly sky = new THREE.HemisphereLight();
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  /** A copy of the sky, with ground below it, that lights and reflects in every surface. */
  private readonly mirrorScene = new THREE.Scene();
  private readonly mirror: THREE.ShaderMaterial;
  private readonly baker: THREE.PMREMGenerator;
  private baked: THREE.WebGLRenderTarget | null = null;
  private bakedKey = '';

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    shadowMapSize: number,
  ) {
    this.baker = new THREE.PMREMGenerator(renderer);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.035;
    this.setShadowSize(shadowMapSize);

    const uniforms = () => ({
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uBelow: { value: new THREE.Color() },
      uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uGlow: { value: 1 },
      uDisc: { value: 1 },
      uNight: { value: 0 },
      uClouds: { value: 0.3 },
      uDrift: { value: 0 },
    });
    const makeSky = () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        uniforms: uniforms(),
      });
    const ball = new THREE.SphereGeometry(1, 48, 32);
    this.dome = new THREE.Mesh(ball, makeSky());
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    this.mirror = makeSky();
    const mirrorDome = new THREE.Mesh(ball, this.mirror);
    mirrorDome.frustumCulled = false;
    this.mirrorScene.add(mirrorDome);

    scene.fog = this.fog;
    this.group.add(this.sun, this.sky, this.dome);
  }

  setShadowSize(size: number): void {
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  /** Close views get short, sharp shadows; wide views get far-reaching ones. */
  setShadowReach(viewDistance: number): void {
    this.sun.shadow.camera.far = THREE.MathUtils.clamp(viewDistance * 2.6, 150, 640);
  }

  /** `cloud` runs from 0 for a clear sky to 1 for heavy cloud. */
  setSun(state: SunState, cloud: number, minutes: number): void {
    const { x, y, z } = state.direction;
    const alt = state.altitudeDeg;
    const daylight = THREE.MathUtils.smoothstep(alt, -1, 14);
    const night = 1 - THREE.MathUtils.smoothstep(alt, -10, 6);
    const colors = skyColorsAt(alt);

    // The light stays switched on after sunset with no strength, because turning it off would
    // make the browser rebuild every material at that moment.
    this.sun.position.set(x, Math.max(y, 0.05), z);
    this.sun.color.lerpColors(WARM, WHITE, THREE.MathUtils.smoothstep(alt, 1, 24));
    this.sun.intensity = daylight * 4.1 * (1 - cloud * 0.35);

    // After dark a soft moonlight takes over, so the field never goes fully black.
    soften(this.sky.color.set(colors.zenith).lerp(new THREE.Color(colors.horizon), 0.5));
    this.sky.color.lerp(MOONLIGHT, night);
    this.sky.groundColor.copy(SOIL_BOUNCE).lerp(MOONLIGHT, night * 0.7);
    this.sky.intensity = 1.15 + 1.3 * night;

    const drift = (minutes / 1440) * 9;
    for (const [material, disc] of [[this.dome.material, 1], [this.mirror, 0]] as const) {
      const u = material.uniforms;
      u.uZenith.value.set(colors.zenith);
      u.uHorizon.value.set(colors.horizon);
      u.uSunDirection.value.set(x, y, z);
      u.uSunColor.value.copy(this.sun.color);
      u.uGlow.value = THREE.MathUtils.smoothstep(alt, -6, 2);
      u.uDisc.value = disc;
      u.uNight.value = night;
      u.uClouds.value = cloud;
      u.uDrift.value = drift;
    }
    const { uZenith, uHorizon } = this.mirror.uniforms;
    soften(uZenith.value);
    soften(uHorizon.value);
    this.dome.material.uniforms.uBelow.value.set(colors.horizon);
    this.mirror.uniforms.uBelow.value.copy(SOIL_BOUNCE).multiplyScalar(0.08 + 0.62 * daylight);
    this.fog.color.set(colors.horizon);
    this.lampLevel = 1 - THREE.MathUtils.smoothstep(alt, -3, 3);

    // Reflections change slowly, so they are only redrawn once the sun has moved a little.
    const key = `${Math.round(alt / 2.5)}|${Math.round(state.azimuthDeg / 12)}|${Math.round(cloud * 8)}`;
    if (key !== this.bakedKey) {
      this.bakedKey = key;
      const next = this.baker.fromScene(this.mirrorScene, 0, 0.1, 10);
      this.scene.environment = next.texture;
      this.scene.environmentIntensity = 1.15;
      this.baked?.dispose();
      this.baked = next;
    }
  }

  /** Takes away the drawn sky and the haze, so whatever is behind the picture shows. */
  setOpen(open: boolean): void {
    this.dome.visible = !open;
    this.scene.fog = open ? null : this.fog;
  }

  dispose(): void {
    this.baked?.dispose();
    this.baker.dispose();
    this.mirror.dispose();
    this.sun.dispose();
  }
}
