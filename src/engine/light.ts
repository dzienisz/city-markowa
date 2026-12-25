import * as THREE from 'three';
import { TimeOfDay, WeatherType } from '../types';

type Vec3Tuple = readonly [number, number, number];

export interface HourPreset {
  label: string;
  icon: string;
  sky: string;
  mid: string;
  horizon: string;
  storm: string;
  sun: Vec3Tuple;
  disc: Vec3Tuple;
  beam: Vec3Tuple;
  shade: Vec3Tuple;
  ground: Vec3Tuple;
  glare: Vec3Tuple;
  dark: number;
  night: number;
}

export const HOURS: Record<TimeOfDay, HourPreset> = {
  sunrise: {
    label: 'Poranek',
    icon: '🌅',
    sky: '#6b8fbd',
    mid: '#d9b7bd',
    horizon: '#f7cfa6',
    storm: '#8f929d',
    sun: [0.80, 0.44, 0.30],
    disc: [0.88, 0.14, 0.34],
    beam: [1.0, 0.78, 0.56],
    shade: [0.85, 0.83, 0.92],
    ground: [0.94, 0.84, 0.80],
    glare: [1.0, 0.74, 0.44],
    dark: 0.34,
    night: 0.1,
  },
  noon: {
    label: 'Południe',
    icon: '🌞',
    sky: '#2f78c0',
    mid: '#8fc0e2',
    horizon: '#dbe8ef',
    storm: '#aab2ba',
    sun: [-0.14, 0.90, 0.42],
    disc: [-0.14, 0.90, 0.42],
    beam: [1.0, 0.97, 0.91],
    shade: [1.02, 1.03, 1.05],
    ground: [1.04, 1.04, 1.04],
    glare: [1.0, 0.97, 0.88],
    dark: 0.38,
    night: 0.0,
  },
  afternoon: {
    label: 'Popołudnie',
    icon: '☀️',
    sky: '#4a80b4',
    mid: '#9dbfd6',
    horizon: '#ecdcc6',
    storm: '#a3abb4',
    sun: [-0.62, 0.56, 0.50],
    disc: [-0.64, 0.28, 0.52],
    beam: [1.0, 0.91, 0.76],
    shade: [1.0, 1.0, 1.0],
    ground: [1.0, 1.0, 1.0],
    glare: [1.0, 0.85, 0.60],
    dark: 0.42,
    night: 0.0,
  },
  sunset: {
    label: 'Zachód słońca',
    icon: '🌇',
    sky: '#39507f',
    mid: '#c08791',
    horizon: '#f3a265',
    storm: '#7a7480',
    sun: [-0.84, 0.40, 0.24],
    disc: [-0.92, 0.10, 0.26],
    beam: [1.0, 0.62, 0.34],
    shade: [0.74, 0.66, 0.78],
    ground: [0.88, 0.70, 0.62],
    glare: [1.0, 0.58, 0.28],
    dark: 0.38,
    night: 0.26,
  },
  night: {
    label: 'Noc',
    icon: '🌙',
    sky: '#050a17',
    mid: '#0c1630',
    horizon: '#1d2943',
    storm: '#151a26',
    sun: [-0.50, 0.68, 0.50],
    disc: [-0.60, 0.38, 0.50],
    beam: [0.16, 0.21, 0.32],
    shade: [0.24, 0.29, 0.46],
    ground: [0.21, 0.25, 0.36],
    glare: [0.34, 0.40, 0.54],
    dark: 0.28,
    night: 1.0,
  },
};

export interface WeatherPreset {
  label: string;
  icon: string;
  storm: number;
  wet: number;
  autumn: number;
  far: number;
  isRain: boolean;
}

export const WEATHERS: Record<WeatherType, WeatherPreset> = {
  clear: {
    label: 'Pogodnie',
    icon: '🌤️',
    storm: 0.0,
    wet: 0.0,
    autumn: 0.0,
    far: 3400,
    isRain: false,
  },
  mist: {
    label: 'Mgła w dolinie',
    icon: '🌫️',
    storm: 0.42,
    wet: 0.2,
    autumn: 0.0,
    far: 1450,
    isRain: false,
  },
  rain: {
    label: 'Deszcz',
    icon: '🌧️',
    storm: 0.85,
    wet: 1.0,
    autumn: 0.0,
    far: 1750,
    isRain: true,
  },
  autumn: {
    label: 'Złota jesień',
    icon: '🍂',
    storm: 0.0,
    wet: 0.0,
    autumn: 1.0,
    far: 3200,
    isRain: false,
  },
};

export interface EngineUniforms {
  [key: string]: THREE.IUniform<unknown>;
  uSky: THREE.IUniform<THREE.Color>;
  uMid: THREE.IUniform<THREE.Color>;
  uHorizon: THREE.IUniform<THREE.Color>;
  uSun: THREE.IUniform<THREE.Vector3>;
  uDisc: THREE.IUniform<THREE.Vector3>;
  uBeam: THREE.IUniform<THREE.Vector3>;
  uShade: THREE.IUniform<THREE.Vector3>;
  uGround: THREE.IUniform<THREE.Vector3>;
  uGlare: THREE.IUniform<THREE.Vector3>;
  uDark: THREE.IUniform<number>;
  uNight: THREE.IUniform<number>;
  uStorm: THREE.IUniform<number>;
  uWet: THREE.IUniform<number>;
  uAutumn: THREE.IUniform<number>;
  uFar: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uOrthoBase: THREE.IUniform<THREE.Texture | null>;
  uOrthoBounds: THREE.IUniform<THREE.Vector4>;
  uHdOrtho: THREE.IUniform<THREE.Texture | null>;
  uHdBounds: THREE.IUniform<THREE.Vector4>;
  uHdReady: THREE.IUniform<number>;
  uFarSunMap: THREE.IUniform<THREE.Texture | null>;
  uFarSunView: THREE.IUniform<THREE.Matrix4>;
  uFarSunReady: THREE.IUniform<number>;
  uNearSunMap: THREE.IUniform<THREE.Texture | null>;
  uNearSunView: THREE.IUniform<THREE.Matrix4>;
  uNearSunCenter: THREE.IUniform<THREE.Vector2>;
  uNearSunReady: THREE.IUniform<number>;
}

const TIME_ORDER: TimeOfDay[] = ['afternoon', 'sunset', 'night', 'sunrise', 'noon'];
const WEATHER_ORDER: WeatherType[] = ['clear', 'autumn', 'mist', 'rain'];

function setSrgbHex(target: THREE.Color, hex: string | number): THREE.Color {
  const num = typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex;
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return target.setRGB(r, g, b);
}

export class LightController {
  public readonly uniforms: EngineUniforms;
  public currentTime: TimeOfDay = 'afternoon';
  public currentWeather: WeatherType = 'clear';

  private targetHour: HourPreset = HOURS.afternoon;
  private targetWeather: WeatherPreset = WEATHERS.clear;
  private readonly clearHorizon = setSrgbHex(new THREE.Color(), HOURS.afternoon.horizon);
  private readonly stormHorizon = setSrgbHex(new THREE.Color(), HOURS.afternoon.storm);
  private readonly targetHorizon = setSrgbHex(new THREE.Color(), HOURS.afternoon.horizon);
  private readonly targetStormHorizon = setSrgbHex(new THREE.Color(), HOURS.afternoon.storm);
  private readonly targetSky = setSrgbHex(new THREE.Color(), HOURS.afternoon.sky);
  private readonly targetMid = setSrgbHex(new THREE.Color(), HOURS.afternoon.mid);
  private readonly targetBeam = new THREE.Vector3(...HOURS.afternoon.beam);
  private readonly targetShade = new THREE.Vector3(...HOURS.afternoon.shade);
  private readonly targetGround = new THREE.Vector3(...HOURS.afternoon.ground);
  private readonly targetGlare = new THREE.Vector3(...HOURS.afternoon.glare);
  private readonly targetSun = new THREE.Vector3(...HOURS.afternoon.sun).normalize();
  private readonly targetDisc = new THREE.Vector3(...HOURS.afternoon.disc).normalize();
  private sunFade = 1.0;
  private sunMoved = true;
  private onSunMoved?: () => void;

  constructor(onSunMoved?: () => void) {
    this.onSunMoved = onSunMoved;
    const h = HOURS.afternoon;
    const w = WEATHERS.clear;
    this.uniforms = {
      uSky: { value: setSrgbHex(new THREE.Color(), h.sky) },
      uMid: { value: setSrgbHex(new THREE.Color(), h.mid) },
      uHorizon: { value: setSrgbHex(new THREE.Color(), h.horizon) },
      uSun: { value: new THREE.Vector3(...h.sun).normalize() },
      uDisc: { value: new THREE.Vector3(...h.disc).normalize() },
      uBeam: { value: new THREE.Vector3(...h.beam) },
      uShade: { value: new THREE.Vector3(...h.shade) },
      uGround: { value: new THREE.Vector3(...h.ground) },
      uGlare: { value: new THREE.Vector3(...h.glare) },
      uDark: { value: h.dark },
      uNight: { value: h.night },
      uStorm: { value: w.storm },
      uWet: { value: w.wet },
      uAutumn: { value: w.autumn },
      uFar: { value: w.far },
      uTime: { value: 0.0 },
      uOrthoBase: { value: null },
      uOrthoBounds: { value: new THREE.Vector4(-3500, -3500, 7000, 7000) },
      uHdOrtho: { value: null },
      uHdBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHdReady: { value: 0.0 },
      uFarSunMap: { value: null },
      uFarSunView: { value: new THREE.Matrix4() },
      uFarSunReady: { value: 0.0 },
      uNearSunMap: { value: null },
      uNearSunView: { value: new THREE.Matrix4() },
      uNearSunCenter: { value: new THREE.Vector2(0, 0) },
      uNearSunReady: { value: 0.0 },
    };
  }

  public setTime(time: TimeOfDay, instant = false): HourPreset {
    this.currentTime = time;
    this.targetHour = HOURS[time];
    setSrgbHex(this.targetSky, this.targetHour.sky);
    setSrgbHex(this.targetMid, this.targetHour.mid);
    setSrgbHex(this.targetHorizon, this.targetHour.horizon);
    setSrgbHex(this.targetStormHorizon, this.targetHour.storm);
    this.targetBeam.set(...this.targetHour.beam);
    this.targetShade.set(...this.targetHour.shade);
    this.targetGround.set(...this.targetHour.ground);
    this.targetGlare.set(...this.targetHour.glare);
    this.targetSun.set(...this.targetHour.sun).normalize();
    this.targetDisc.set(...this.targetHour.disc).normalize();

    if (instant) {
      const u = this.uniforms;
      u.uSun.value.copy(this.targetSun);
      u.uDisc.value.copy(this.targetDisc);
      u.uSky.value.copy(this.targetSky);
      u.uMid.value.copy(this.targetMid);
      setSrgbHex(this.clearHorizon, this.targetHour.horizon);
      setSrgbHex(this.stormHorizon, this.targetHour.storm);
      u.uHorizon.value.copy(this.clearHorizon).lerp(this.stormHorizon, u.uStorm.value);
      u.uBeam.value.copy(this.targetBeam);
      u.uShade.value.copy(this.targetShade);
      u.uGround.value.copy(this.targetGround);
      u.uGlare.value.copy(this.targetGlare);
      u.uDark.value = this.targetHour.dark;
      u.uNight.value = this.targetHour.night;
      this.sunFade = 1.0;
      this.sunMoved = true;
      this.onSunMoved?.();
    } else {
      this.sunMoved = false;
    }
    return this.targetHour;
  }

  public cycleTime(): { time: TimeOfDay; preset: HourPreset } {
    const next = TIME_ORDER[(TIME_ORDER.indexOf(this.currentTime) + 1) % TIME_ORDER.length];
    return { time: next, preset: this.setTime(next) };
  }

  public setWeather(weather: WeatherType, instant = false): WeatherPreset {
    this.currentWeather = weather;
    this.targetWeather = WEATHERS[weather];
    if (instant) {
      this.uniforms.uStorm.value = this.targetWeather.storm;
      this.uniforms.uWet.value = this.targetWeather.wet;
      this.uniforms.uAutumn.value = this.targetWeather.autumn;
      this.uniforms.uFar.value = this.targetWeather.far;
    }
    return this.targetWeather;
  }

  public cycleWeather(): { weather: WeatherType; preset: WeatherPreset } {
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(this.currentWeather) + 1) % WEATHER_ORDER.length];
    return { weather: next, preset: this.setWeather(next) };
  }

  public setSunMovedHandler(fn: () => void): void {
    this.onSunMoved = fn;
  }

  public settle(dt: number, elapsed: number): void {
    const u = this.uniforms;
    u.uTime.value = elapsed;
    const step = Math.min(1, dt * 3.8);

    // Smooth OpenCities sun transition: fade out -> jump shadow angle -> fade in (zero shadow pop!)
    if (!this.sunMoved) {
      this.sunFade = Math.max(0, this.sunFade - dt * 2.8);
      if (this.sunFade <= 0.001) {
        u.uSun.value.copy(this.targetSun);
        u.uDisc.value.copy(this.targetDisc);
        this.sunMoved = true;
        this.onSunMoved?.();
      }
    } else if (this.sunFade < 1.0) {
      this.sunFade = Math.min(1.0, this.sunFade + dt * 2.8);
    }

    u.uBeam.value.copy(this.targetBeam).multiplyScalar(this.sunFade);
    u.uGlare.value.copy(this.targetGlare).multiplyScalar(this.sunFade);
    u.uDark.value = this.targetHour.dark * this.sunFade;

    u.uSky.value.lerp(this.targetSky, step);
    u.uMid.value.lerp(this.targetMid, step);
    this.clearHorizon.lerp(this.targetHorizon, step);
    this.stormHorizon.lerp(this.targetStormHorizon, step);
    u.uStorm.value += (this.targetWeather.storm - u.uStorm.value) * step;
    u.uHorizon.value.copy(this.clearHorizon).lerp(this.stormHorizon, u.uStorm.value);
    u.uShade.value.lerp(this.targetShade, step);
    u.uGround.value.lerp(this.targetGround, step);
    u.uNight.value += (this.targetHour.night - u.uNight.value) * step;
    u.uWet.value += (this.targetWeather.wet - u.uWet.value) * step;
    u.uAutumn.value += (this.targetWeather.autumn - u.uAutumn.value) * step;
    u.uFar.value += (this.targetWeather.far - u.uFar.value) * step;
  }

  public isRain(): boolean {
    return this.targetWeather.isRain;
  }
}
