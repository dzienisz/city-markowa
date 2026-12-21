import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { QualityProfile } from '../config/quality';
import { TimeOfDay, WeatherType } from '../types';

export interface MoodConfig {
  label: string;
  skyTop: number;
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
}

export interface WeatherConfig {
  label: string;
  fogMult: number;
  sunMult: number;
  cloudOpacityAdd: number;
  cloudTint: number;
  wetness: number;
  isRain: boolean;
  isAutumn: boolean;
}

const MOODS: Record<TimeOfDay, MoodConfig> = {
  afternoon: {
    label: 'Popołudnie',
    skyTop: 0x3675be,
    skyHorizon: 0xdbe9f4,
    fogColor: 0xcfe1ee,
    fogDensity: 0.0005,
    sunColor: 0xfff3dc,
    sunIntensity: 2.35,
    sunPos: [95, 130, 75],
    hemiSky: 0x99c8f0,
    hemiGround: 0x5c6b43,
    hemiIntensity: 0.85,
    nightGlow: 0.05,
    cloudColor: 0xffffff,
    cloudOpacity: 0.65,
    starIntensity: 0.0,
  },
  morning: {
    label: 'Poranek',
    skyTop: 0x5087c4,
    skyHorizon: 0xf9e2c4,
    fogColor: 0xeddcc8,
    fogDensity: 0.00066,
    sunColor: 0xffd7a3,
    sunIntensity: 2.0,
    sunPos: [140, 68, -45],
    hemiSky: 0xb7d4f2,
    hemiGround: 0x556448,
    hemiIntensity: 0.82,
    nightGlow: 0.15,
    cloudColor: 0xfff0db,
    cloudOpacity: 0.56,
    starIntensity: 0.0,
  },
  sunset: {
    label: 'Zachód słońca',
    skyTop: 0x2c3766,
    skyHorizon: 0xf28b50,
    fogColor: 0xd98761,
    fogDensity: 0.0007,
    sunColor: 0xff934f,
    sunIntensity: 1.9,
    sunPos: [-145, 38, 55],
    hemiSky: 0xe68b6c,
    hemiGround: 0x3c342b,
    hemiIntensity: 0.68,
    nightGlow: 0.72,
    cloudColor: 0xffb182,
    cloudOpacity: 0.62,
    starIntensity: 0.0,
  },
  night: {
    label: 'Noc podkarpacka',
    skyTop: 0x070d1d,
    skyHorizon: 0x192842,
    fogColor: 0x132036,
    fogDensity: 0.0008,
    sunColor: 0x99b8eb,
    sunIntensity: 0.6,
    sunPos: [-70, 120, -60],
    hemiSky: 0x304973,
    hemiGround: 0x151b1a,
    hemiIntensity: 0.52,
    nightGlow: 1.0,
    cloudColor: 0x293b5c,
    cloudOpacity: 0.25,
    starIntensity: 1.0,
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
    isRain: false,
    isAutumn: false,
  },
  mist: {
    label: 'Mgła w dolinie',
    fogMult: 2.35,
    sunMult: 0.78,
    cloudOpacityAdd: 0.16,
    cloudTint: 0xe2e8f0,
    wetness: 0.25,
    isRain: false,
    isAutumn: false,
  },
  rain: {
    label: 'Deszcz',
    fogMult: 1.75,
    sunMult: 0.52,
    cloudOpacityAdd: 0.3,
    cloudTint: 0x7b8896,
    wetness: 1.0,
    isRain: true,
    isAutumn: false,
  },
  autumn: {
    label: 'Złota jesień',
    fogMult: 0.92,
    sunMult: 1.08,
    cloudOpacityAdd: -0.1,
    cloudTint: 0xffe8c2,
    wetness: 0.0,
    isRain: false,
    isAutumn: true,
  },
};

export class SkyAndLightingSystem {
  public readonly csm: CSM;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly skyMesh: THREE.Mesh;
  private readonly scene: THREE.Scene;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly rainInst: THREE.InstancedMesh;
  private readonly rainOffsets: Float32Array;
  private readonly rainDummy = new THREE.Object3D();
  private readonly rainCount = 1400;
  private readonly patchedMaterials = new Set<THREE.Material>();
  private readonly hookIds = new WeakMap<Function, number>();
  private nextHookId = 1;

  private currentMood: TimeOfDay = 'afternoon';
  private currentWeather: WeatherType = 'clear';
  private sunOffset = new THREE.Vector3(95, 130, 75);

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    profile: QualityProfile
  ) {
    this.scene = scene;

    // PMREM environment reflection for realistic water, glass & metal sheen
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.32;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0x99c8f0, 0x5c6b43, 0.85);
    scene.add(this.hemiLight);

    // Cascaded Shadow Maps scaled cleanly to the active quality profile
    this.csm = new CSM({
      maxFar: profile.shadowMaxFar,
      cascades: profile.csmCascades,
      mode: 'practical',
      parent: scene,
      shadowMapSize: profile.shadowMapSize,
      lightDirection: new THREE.Vector3(-95, -130, -75).normalize(),
      lightIntensity: 2.35,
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
        bottomColor: { value: new THREE.Color(MOODS.afternoon.skyHorizon) },
        sunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
        sunColor: { value: new THREE.Color(0xfff3dc) },
        cloudColor: { value: new THREE.Color(0xffffff) },
        cloudOpacity: { value: 0.65 },
        starIntensity: { value: 0.0 },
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
        uniform vec3 bottomColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform vec3 cloudColor;
        uniform float cloudOpacity;
        uniform float starIntensity;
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
          float h = clamp(dir.y * 0.95 + 0.08, 0.0, 1.0);
          vec3 col = mix(bottomColor, topColor, pow(h, 0.65));

          float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
          col += sunColor * (pow(sunDot, 220.0) * 0.95 + pow(sunDot, 14.0) * 0.16);

          if (dir.y > 0.015) {
            vec2 cloudUV = dir.xz / (dir.y + 0.18) * 1.15;
            cloudUV += vec2(uTime * 0.008, uTime * 0.003);
            float n = fbm(cloudUV);
            float cloudMask = smoothstep(0.47, 0.77, n);
            float horizonFade = smoothstep(0.015, 0.20, dir.y);
            float sunHighlight = pow(sunDot, 4.0) * 0.22;
            vec3 cLit = cloudColor + sunColor * sunHighlight;
            col = mix(col, cLit, cloudMask * horizonFade * clamp(cloudOpacity, 0.0, 0.95));
          }

          if (starIntensity > 0.01 && dir.y > 0.04) {
            vec2 starGrid = dir.xz / (dir.y + 0.45) * 145.0;
            vec2 starCell = floor(starGrid);
            float sVal = hash21(starCell);
            if (sVal > 0.985) {
              float dStar = length(fract(starGrid) - 0.5);
              float starShape = smoothstep(0.22, 0.04, dStar);
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + sVal * 90.0);
              col += vec3(0.92, 0.96, 1.0) * starIntensity * starShape * twinkle * smoothstep(0.04, 0.25, dir.y);
            }
          }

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
    const cHor = new THREE.Color(m.skyHorizon);
    const cFog = new THREE.Color(m.fogColor);
    const cCloud = new THREE.Color(m.cloudColor).lerp(
      new THREE.Color(w.cloudTint),
      w.isRain ? 0.82 : 0.35
    );

    if (w.isRain) {
      cTop.lerp(new THREE.Color(0x475569), 0.65);
      cHor.lerp(new THREE.Color(0x64748b), 0.65);
      cFog.lerp(new THREE.Color(0x64748b), 0.58);
    } else if (w.isAutumn) {
      cHor.lerp(new THREE.Color(0xf6d5a8), 0.25);
      cFog.lerp(new THREE.Color(0xecd4b4), 0.2);
    }

    this.skyMat.uniforms.topColor.value.copy(cTop);
    this.skyMat.uniforms.bottomColor.value.copy(cHor);
    this.skyMat.uniforms.sunColor.value.setHex(m.sunColor);
    this.skyMat.uniforms.cloudColor.value.copy(cCloud);
    this.skyMat.uniforms.cloudOpacity.value = THREE.MathUtils.clamp(
      m.cloudOpacity + w.cloudOpacityAdd,
      0.1,
      0.95
    );
    this.skyMat.uniforms.starIntensity.value = w.isRain ? 0 : m.starIntensity;

    this.sunOffset.set(m.sunPos[0], m.sunPos[1], m.sunPos[2]);
    this.skyMat.uniforms.sunDir.value.copy(this.sunOffset).normalize();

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

    this.scene.environmentIntensity = this.currentMood === 'night' ? 0.12 : w.isRain ? 0.42 : 0.32;
    this.scene.fog = new THREE.FogExp2(cFog.getHex(), m.fogDensity * w.fogMult);
    this.rainInst.visible = w.isRain;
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
