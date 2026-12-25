import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { QualityProfile } from '../config/quality';
import { TimeOfDay, WeatherType } from '../types';
import {
  createSharedAtmosphereUniforms,
  SharedAtmosphereUniforms,
} from './atmosphere';

export interface MoodConfig {
  label: string;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  nightGlow: number;
  cloudColor: number;
  cloudOpacity: number;
  starIntensity: number;
  sunMapDark: number;
}

export interface WeatherConfig {
  label: string;
  fogMult: number;
  sunMult: number;
  cloudOpacityAdd: number;
  cloudTint: number;
  wetness: number;
  storm: number;
  isRain: boolean;
  isAutumn: boolean;
}

const MOODS: Record<TimeOfDay, MoodConfig> = {
  afternoon: {
    label: 'Popołudnie',
    skyTop: 0x4a80b4,
    skyMid: 0x9dbfd6,
    skyHorizon: 0xecdcc6,
    fogColor: 0xe6d8c5,
    fogDensity: 0.00032,
    sunColor: 0xffe9c7,
    sunIntensity: 2.25,
    sunPos: [-115, 95, 88],
    hemiSky: 0x9cc0e2,
    hemiGround: 0x5d674a,
    hemiIntensity: 0.78,
    nightGlow: 0.0,
    cloudColor: 0xfff8ee,
    cloudOpacity: 0.5,
    starIntensity: 0.0,
    sunMapDark: 0.36,
  },
  morning: {
    label: 'Poranek',
    skyTop: 0x6b8fbd,
    skyMid: 0xd9b7bd,
    skyHorizon: 0xf7cfa6,
    fogColor: 0xf0cfb0,
    fogDensity: 0.00046,
    sunColor: 0xffd5a2,
    sunIntensity: 1.95,
    sunPos: [135, 64, 46],
    hemiSky: 0xc2d2ea,
    hemiGround: 0x585c4b,
    hemiIntensity: 0.78,
    nightGlow: 0.12,
    cloudColor: 0xffeedd,
    cloudOpacity: 0.48,
    starIntensity: 0.0,
    sunMapDark: 0.32,
  },
  sunset: {
    label: 'Zachód słońca',
    skyTop: 0x39507f,
    skyMid: 0xc08791,
    skyHorizon: 0xf3a265,
    fogColor: 0xe29f6d,
    fogDensity: 0.00048,
    sunColor: 0xff9b5e,
    sunIntensity: 1.85,
    sunPos: [-145, 42, 48],
    hemiSky: 0xd9998a,
    hemiGround: 0x453a31,
    hemiIntensity: 0.68,
    nightGlow: 0.65,
    cloudColor: 0xffb98f,
    cloudOpacity: 0.54,
    starIntensity: 0.0,
    sunMapDark: 0.34,
  },
  night: {
    label: 'Noc podkarpacka',
    skyTop: 0x050a17,
    skyMid: 0x0c1630,
    skyHorizon: 0x1d2943,
    fogColor: 0x121d33,
    fogDensity: 0.00056,
    sunColor: 0x8ea9d8,
    sunIntensity: 0.52,
    sunPos: [-70, 115, 65],
    hemiSky: 0x2b4166,
    hemiGround: 0x14181e,
    hemiIntensity: 0.48,
    nightGlow: 1.0,
    cloudColor: 0x22304d,
    cloudOpacity: 0.2,
    starIntensity: 1.0,
    sunMapDark: 0.22,
  },
};

const WEATHERS: Record<WeatherType, WeatherConfig> = {
  clear: {
    label: 'Pogodnie',
    fogMult: 1.0,
    sunMult: 1.0,
    cloudOpacityAdd: 0.0,
    cloudTint: 0xffffff,
    wetness: 0.0,
    storm: 0.0,
    isRain: false,
    isAutumn: false,
  },
  mist: {
    label: 'Mgła w dolinie',
    fogMult: 2.25,
    sunMult: 0.8,
    cloudOpacityAdd: 0.16,
    cloudTint: 0xe2e8f0,
    wetness: 0.22,
    storm: 0.38,
    isRain: false,
    isAutumn: false,
  },
  rain: {
    label: 'Deszcz',
    fogMult: 1.75,
    sunMult: 0.54,
    cloudOpacityAdd: 0.3,
    cloudTint: 0x8894a0,
    wetness: 1.0,
    storm: 0.82,
    isRain: true,
    isAutumn: false,
  },
  autumn: {
    label: 'Złota jesień',
    fogMult: 0.96,
    sunMult: 1.06,
    cloudOpacityAdd: -0.08,
    cloudTint: 0xffe8c2,
    wetness: 0.0,
    storm: 0.0,
    isRain: false,
    isAutumn: true,
  },
};

export class SkyAndLightingSystem {
  public readonly csm: CSM;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly skyMesh: THREE.Mesh;
  public readonly sharedUniforms: SharedAtmosphereUniforms;
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly profile: QualityProfile;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly rainInst: THREE.InstancedMesh;
  private readonly rainOffsets: Float32Array;
  private readonly rainDummy = new THREE.Object3D();
  private readonly rainCount = 1400;
  private readonly patchedMaterials = new Set<THREE.Material>();
  private readonly hookIds = new WeakMap<Function, number>();
  private nextHookId = 1;

  private sunMapTarget: THREE.WebGLRenderTarget | null = null;
  private sunMapDepthMat: THREE.MeshDepthMaterial | null = null;
  private sunMapCamera: THREE.OrthographicCamera | null = null;
  private sunMapOccluders: THREE.Object3D[] = [];

  private currentMood: TimeOfDay = 'afternoon';
  private currentWeather: WeatherType = 'clear';
  private sunOffset = new THREE.Vector3(-115, 95, 88);

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    profile: QualityProfile
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.profile = profile;
    this.sharedUniforms = createSharedAtmosphereUniforms(profile.shadowMaxFar);

    // PMREM environment reflection for realistic water, glass & metal sheen
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.28;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(
      MOODS.afternoon.hemiSky,
      MOODS.afternoon.hemiGround,
      MOODS.afternoon.hemiIntensity
    );
    scene.add(this.hemiLight);

    // Cascaded Shadow Maps scaled cleanly to the active quality profile
    this.csm = new CSM({
      maxFar: profile.shadowMaxFar,
      cascades: profile.csmCascades,
      mode: 'practical',
      parent: scene,
      shadowMapSize: profile.shadowMapSize,
      lightDirection: new THREE.Vector3(115, -95, -88).normalize(),
      lightIntensity: MOODS.afternoon.sunIntensity,
      camera,
      shadowBias: -0.0004,
      lightNear: 1,
      lightFar: 900,
      lightMargin: 120,
    });
    this.csm.fade = profile.csmCascades > 1;

    const skyGeom = new THREE.SphereGeometry(5200, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(MOODS.afternoon.skyTop) },
        midColor: { value: new THREE.Color(MOODS.afternoon.skyMid) },
        bottomColor: { value: new THREE.Color(MOODS.afternoon.skyHorizon) },
        sunDir: { value: new THREE.Vector3(-115, 95, 88).normalize() },
        sunColor: { value: new THREE.Color(MOODS.afternoon.sunColor) },
        cloudColor: { value: new THREE.Color(MOODS.afternoon.cloudColor) },
        cloudOpacity: { value: MOODS.afternoon.cloudOpacity },
        starIntensity: { value: 0.0 },
        uStorm: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform vec3 cloudColor;
        uniform float cloudOpacity;
        uniform float starIntensity;
        uniform float uStorm;
        uniform float uTime;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 4; i++) {
            v += amp * noise2(p);
            p *= 2.05;
            amp *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos - cameraPosition);
          float up = dir.y;
          vec3 midMix = mix(midColor, bottomColor * 0.90, uStorm * 0.85);
          vec3 topMix = mix(topColor, bottomColor * 0.72, uStorm * 0.85);
          vec3 col = mix(bottomColor, midMix, smoothstep(-0.01, 0.16, up));
          col = mix(col, topMix, smoothstep(0.10, 0.46, up));

          float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
          col += sunColor * (pow(sunDot, 160.0) * 0.65 + pow(sunDot, 10.0) * 0.14) * (1.0 - uStorm * 0.85);

          if (up > 0.015) {
            vec2 cloudUV = dir.xz / (up + 0.19) * 1.1;
            cloudUV += vec2(uTime * 0.007, uTime * 0.0025);
            float n = fbm(cloudUV);
            float cloudMask = smoothstep(0.50, 0.80, n);
            float horizonFade = smoothstep(0.02, 0.22, up);
            float sunHighlight = pow(sunDot, 4.0) * 0.18 * (1.0 - uStorm * 0.7);
            vec3 cLit = cloudColor + sunColor * sunHighlight;
            col = mix(col, cLit, cloudMask * horizonFade * clamp(cloudOpacity, 0.0, 0.92));
          }

          if (starIntensity > 0.01 && up > 0.04) {
            vec2 starGrid = dir.xz / (up + 0.45) * 155.0;
            vec2 starCell = floor(starGrid);
            float sVal = hash21(starCell);
            if (sVal > 0.986) {
              float dStar = length(fract(starGrid) - 0.5);
              float starShape = smoothstep(0.20, 0.04, dStar);
              float twinkle = 0.7 + 0.3 * sin(uTime * 2.2 + sVal * 90.0);
              col += vec3(0.88, 0.93, 1.0) * starIntensity * starShape * twinkle * smoothstep(0.04, 0.25, up);
            }
          }

          // Subtle screen-space dithering eliminates gradient banding
          col += (hash21(gl_FragCoord.xy) - 0.5) / 140.0;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(skyGeom, this.skyMat);
    scene.add(this.skyMesh);

    // 3D Instanced Rain Streaks around camera/player
    const dropGeom = new THREE.BoxGeometry(0.024, 0.85, 0.024);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainInst = new THREE.InstancedMesh(dropGeom, dropMat, this.rainCount);
    this.rainInst.visible = false;
    this.rainInst.frustumCulled = false;
    this.rainOffsets = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainOffsets[i * 3] = (((i * 73) % 1000) / 1000 - 0.5) * 46;
      this.rainOffsets[i * 3 + 1] = ((i * 197) % 1000) / 1000 * 24;
      this.rainOffsets[i * 3 + 2] = (((i * 313) % 1000) / 1000 - 0.5) * 46;
    }
    scene.add(this.rainInst);

    this.refreshEnvironment();
  }

  private refreshEnvironment(): void {
    const m = MOODS[this.currentMood];
    const w = WEATHERS[this.currentWeather];

    const cTop = new THREE.Color(m.skyTop);
    const cMid = new THREE.Color(m.skyMid);
    const cHor = new THREE.Color(m.skyHorizon);
    const cFog = new THREE.Color(m.fogColor);
    const cCloud = new THREE.Color(m.cloudColor).lerp(
      new THREE.Color(w.cloudTint),
      w.isRain ? 0.8 : 0.3
    );

    if (w.isRain) {
      cTop.lerp(new THREE.Color(0x52606e), 0.62);
      cMid.lerp(new THREE.Color(0x7c8792), 0.58);
      cHor.lerp(new THREE.Color(0x9aa3ab), 0.55);
      cFog.lerp(new THREE.Color(0x88939d), 0.55);
    } else if (w.isAutumn) {
      cHor.lerp(new THREE.Color(0xf4d4ab), 0.28);
      cFog.lerp(new THREE.Color(0xeed4b5), 0.24);
    }

    this.skyMat.uniforms.topColor.value.copy(cTop);
    this.skyMat.uniforms.midColor.value.copy(cMid);
    this.skyMat.uniforms.bottomColor.value.copy(cHor);
    this.skyMat.uniforms.sunColor.value.setHex(m.sunColor);
    this.skyMat.uniforms.cloudColor.value.copy(cCloud);
    this.skyMat.uniforms.cloudOpacity.value = THREE.MathUtils.clamp(
      m.cloudOpacity + w.cloudOpacityAdd,
      0.1,
      0.92
    );
    this.skyMat.uniforms.starIntensity.value = w.isRain ? 0 : m.starIntensity;
    this.skyMat.uniforms.uStorm.value = w.storm;

    this.sunOffset.set(m.sunPos[0], m.sunPos[1], m.sunPos[2]);
    this.skyMat.uniforms.sunDir.value.copy(this.sunOffset).normalize();

    // Sync shared atmosphere uniforms across all shaders
    this.sharedUniforms.uSunDir.value.copy(this.sunOffset).normalize();
    this.sharedUniforms.uSkyTop.value.copy(cTop);
    this.sharedUniforms.uSkyMid.value.copy(cMid);
    this.sharedUniforms.uHorizon.value.copy(cHor);
    this.sharedUniforms.uSunColor.value.setHex(m.sunColor);
    this.sharedUniforms.uNight.value = m.nightGlow;
    this.sharedUniforms.uStorm.value = w.storm;
    this.sharedUniforms.uWetness.value = w.wetness;
    this.sharedUniforms.uSunMapDark.value = m.sunMapDark;

    // CSM lightDirection points FROM sun TO ground
    this.csm.lightDirection.copy(this.sunOffset).negate().normalize();
    const intensity = m.sunIntensity * w.sunMult;
    for (const light of this.csm.lights) {
      light.color.setHex(m.sunColor);
      light.intensity = intensity;
    }

    this.hemiLight.color.setHex(m.hemiSky);
    this.hemiLight.groundColor.setHex(m.hemiGround);
    this.hemiLight.intensity = m.hemiIntensity * (w.isRain ? 0.85 : 1.0);

    this.scene.environmentIntensity =
      this.currentMood === 'night' ? 0.12 : w.isRain ? 0.36 : 0.28;
    this.scene.fog = new THREE.FogExp2(cFog.getHex(), m.fogDensity * w.fogMult);
    this.rainInst.visible = w.isRain;

    if (this.sunMapOccluders.length > 0) {
      this.bakeVillageSunMap(this.sunMapOccluders);
    }
  }

  public bakeVillageSunMap(occluders: THREE.Object3D[]): void {
    this.sunMapOccluders = occluders;
    if (occluders.length === 0) return;

    if (!this.sunMapTarget) {
      const size = this.profile.tier === 'low' ? 1024 : 2048;
      const depthTex = new THREE.DepthTexture(size, size);
      depthTex.type = THREE.UnsignedIntType;
      depthTex.format = THREE.DepthFormat;
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      depthTex.wrapS = THREE.ClampToEdgeWrapping;
      depthTex.wrapT = THREE.ClampToEdgeWrapping;

      this.sunMapTarget = new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: false,
        depthTexture: depthTex,
      });
      this.sunMapDepthMat = new THREE.MeshDepthMaterial({
        side: THREE.DoubleSide,
      });
      this.sunMapCamera = new THREE.OrthographicCamera(
        -2400,
        2400,
        1650,
        -1650,
        40,
        4400
      );
      this.sharedUniforms.uSunMap.value = depthTex;
    }

    const cam = this.sunMapCamera!;
    const sunDir = this.sharedUniforms.uSunDir.value;
    cam.position.copy(sunDir).multiplyScalar(1900);
    cam.position.y += 35;
    cam.lookAt(0, 35, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    this.sharedUniforms.uSunView.value.multiplyMatrices(
      cam.projectionMatrix,
      cam.matrixWorldInverse
    );

    const occluderSet = new Set<THREE.Object3D>(occluders);
    const savedVisibility: [THREE.Object3D, boolean][] = [];
    for (const child of this.scene.children) {
      if (!occluderSet.has(child)) {
        savedVisibility.push([child, child.visible]);
        child.visible = false;
      }
    }

    const prevTarget = this.renderer.getRenderTarget();
    const prevOverride = this.scene.overrideMaterial;
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;
    const prevFog = this.scene.fog;

    try {
      this.renderer.shadowMap.autoUpdate = false;
      this.scene.fog = null;
      this.scene.overrideMaterial = this.sunMapDepthMat;
      this.renderer.setRenderTarget(this.sunMapTarget);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.scene, cam);
      this.sharedUniforms.uSunMapReady.value = 1.0;
    } catch (err) {
      console.warn('bakeVillageSunMap failed:', err);
      this.sharedUniforms.uSunMapReady.value = 0.0;
    } finally {
      this.renderer.setRenderTarget(prevTarget);
      this.scene.overrideMaterial = prevOverride;
      this.scene.fog = prevFog;
      this.renderer.shadowMap.autoUpdate = prevShadowAuto;

      for (const [obj, vis] of savedVisibility) {
        obj.visible = vis;
      }
    }
  }

  public cycleMood(): { mood: TimeOfDay; config: MoodConfig } {
    const order: TimeOfDay[] = ['afternoon', 'morning', 'sunset', 'night'];
    this.currentMood = order[(order.indexOf(this.currentMood) + 1) % order.length];
    this.refreshEnvironment();
    return { mood: this.currentMood, config: MOODS[this.currentMood] };
  }

  public cycleWeather(): { weather: WeatherType; config: WeatherConfig } {
    const order: WeatherType[] = ['clear', 'mist', 'rain', 'autumn'];
    this.currentWeather = order[(order.indexOf(this.currentWeather) + 1) % order.length];
    this.refreshEnvironment();
    return { weather: this.currentWeather, config: WEATHERS[this.currentWeather] };
  }

  public getState(): {
    mood: TimeOfDay;
    moodConfig: MoodConfig;
    weather: WeatherType;
    weatherConfig: WeatherConfig;
  } {
    return {
      mood: this.currentMood,
      moodConfig: MOODS[this.currentMood],
      weather: this.currentWeather,
      weatherConfig: WEATHERS[this.currentWeather],
    };
  }

  public setupSceneMaterials(root: THREE.Object3D): void {
    const defaultCompile = THREE.Material.prototype.onBeforeCompile;
    const defaultKeyFn = THREE.Material.prototype.customProgramCacheKey;

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || this.patchedMaterials.has(mat)) continue;
        const isLit =
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial ||
          mat instanceof THREE.MeshPhongMaterial ||
          mat instanceof THREE.MeshLambertMaterial;
        if (!isLit) continue;

        this.patchedMaterials.add(mat);
        const prev = mat.onBeforeCompile;
        const hasPrev = Boolean(prev && prev !== defaultCompile);
        const prevKeyFn =
          mat.customProgramCacheKey && mat.customProgramCacheKey !== defaultKeyFn
            ? mat.customProgramCacheKey.bind(mat)
            : null;
        let prevId = 0;
        if (hasPrev) {
          const hit = this.hookIds.get(prev);
          if (hit !== undefined) {
            prevId = hit;
          } else {
            prevId = this.nextHookId++;
            this.hookIds.set(prev, prevId);
          }
        }

        this.csm.setupMaterial(mat);
        const csmHook = mat.onBeforeCompile;
        mat.onBeforeCompile = function (shader, renderer) {
          csmHook.call(this, shader, renderer);
          if (hasPrev) {
            prev.call(this, shader, renderer);
          }
        };
        mat.customProgramCacheKey = () =>
          `csm3-${prevKeyFn ? prevKeyFn() : `h${prevId}`}`;
        mat.needsUpdate = true;
      }
    });
  }

  public handleResize(): void {
    this.csm.updateFrustums();
  }

  public update(playerPos: THREE.Vector3, elapsed = 0, dt = 0.016): void {
    this.csm.camera.updateMatrixWorld();
    this.csm.update();
    this.skyMesh.position.copy(playerPos);
    this.skyMat.uniforms.uTime.value = elapsed;
    this.sharedUniforms.uTime.value = elapsed;

    if (this.rainInst.visible) {
      this.rainDummy.rotation.set(0.08, 0, 0.14);
      for (let i = 0; i < this.rainCount; i++) {
        let ry = this.rainOffsets[i * 3 + 1] - dt * 24;
        if (ry < -1) ry += 25;
        this.rainOffsets[i * 3 + 1] = ry;
        this.rainDummy.position.set(
          playerPos.x + this.rainOffsets[i * 3],
          playerPos.y + ry,
          playerPos.z + this.rainOffsets[i * 3 + 2]
        );
        this.rainDummy.updateMatrix();
        this.rainInst.setMatrixAt(i, this.rainDummy.matrix);
      }
      this.rainInst.instanceMatrix.needsUpdate = true;
    }
  }
}
