import { ViewMode, WaterwayData } from '../types';

export class SpatialSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  private muted = false;
  private unlocked = false;
  private readonly waterways: WaterwayData[];
  private lastChirpTime = 0;
  private lastStepTime = 0;
  private lastBellTime = -60;

  constructor(waterways: WaterwayData[]) {
    this.waterways = waterways;
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.45;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Shared 2-second pink noise buffer
      const sr = ctx.sampleRate;
      const len = sr * 2;
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.05;
        b6 = w * 0.115926;
      }

      // Layer 1: Podkarpackie breeze
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 340;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.18;
      windSrc.connect(windFilter).connect(windGain).connect(master);
      windSrc.start();
      this.windGain = windGain;

      // Layer 2: Markówka creek babbling (distance-attenuated)
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = buf;
      waterSrc.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 1150;
      waterFilter.Q.value = 1.4;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0.0;
      waterSrc.connect(waterFilter).connect(waterGain).connect(master);
      waterSrc.start();
      this.waterGain = waterGain;

      // Layer 3: Rain ambience
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 850;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(master);
      rainSrc.start();
      this.rainGain = rainGain;

      this.unlocked = true;
    } catch {
      // Safe fallback when Web Audio is unavailable
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    endFreq: number,
    dur: number,
    vol: number,
    type: OscillatorType = 'sine',
    pan = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      osc.connect(g).connect(panner).connect(this.masterGain);
    } else {
      osc.connect(g).connect(this.masterGain);
    }

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playChurchBell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBellTime < 22) return;
    this.lastBellTime = now;
    // Soft bronze bell harmonic partials
    this.playTone(330, 328, 2.2, 0.09, 'sine', -0.15);
    this.playTone(660, 656, 1.5, 0.04, 'triangle', 0.15);
  }

  public update(
    elapsed: number,
    px: number,
    pz: number,
    isMovingGround: boolean,
    isSprinting: boolean,
    travelMode: ViewMode,
    speedKmh: number,
    isNight: boolean,
    isRain: boolean,
    churchDist: number
  ): void {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Proximity to Markówka stream
    let minStreamDistSq = 3600; // 60m cutoff
    for (const ww of this.waterways) {
      for (let i = 0; i < ww.p.length; i += 2) {
        const dx = ww.p[i][0] - px;
        const dz = ww.p[i][1] - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < minStreamDistSq) minStreamDistSq = dSq;
      }
    }
    const streamProximity = Math.max(0, 1 - Math.sqrt(minStreamDistSq) / 60);
    this.waterGain?.gain.setTargetAtTime(streamProximity * 0.36, now, 0.15);

    // 2. Rain & Wind
    this.rainGain?.gain.setTargetAtTime(isRain ? 0.28 : 0.0, now, 0.25);
    this.windGain?.gain.setTargetAtTime(
      0.16 + Math.sin(elapsed * 0.35) * 0.04 + (isRain ? 0.08 : 0),
      now,
      0.2
    );

    // 3. Ambient Birdsong (day) or Crickets (night)
    const interval = isNight ? 2.1 : 3.2;
    if (!isRain && elapsed - this.lastChirpTime > interval) {
      this.lastChirpTime = elapsed;
      const pan = Math.sin(elapsed * 1.7) * 0.65;
      if (isNight) {
        this.playTone(4150, 4200, 0.12, 0.015, 'sine', pan);
      } else {
        const base = 2200 + ((Math.floor(elapsed) * 317) % 900);
        this.playTone(base, base * 1.32, 0.11, 0.024, 'sine', pan);
        setTimeout(() => this.playTone(base * 1.15, base * 0.85, 0.09, 0.02, 'sine', pan), 110);
      }
    }

    // 4. Church bell chime when approaching Kościół św. Doroty
    if (churchDist < 28) {
      this.playChurchBell();
    }

    // 5. Footsteps / bike tick / subtle car engine / soft drone hum
    if (travelMode === 'orbit') {
      return;
    }
    if (travelMode === 'fly') {
      if (elapsed - this.lastStepTime > 0.24) {
        this.lastStepTime = elapsed;
        const f = 148 + Math.sin(elapsed * 2.5) * 14 + Math.min(80, speedKmh * 0.4);
        this.playTone(f, f * 1.03, 0.22, 0.011, 'sine', 0);
      }
    } else if (isMovingGround) {
      const stepPeriod =
        travelMode === 'car'
          ? 0.09
          : travelMode === 'bike'
            ? 0.26
            : isSprinting
              ? 0.3
              : 0.46;
      if (elapsed - this.lastStepTime > stepPeriod) {
        this.lastStepTime = elapsed;
        if (travelMode === 'car') {
          const engFreq = 58 + Math.min(90, speedKmh * 0.85);
          this.playTone(engFreq, engFreq * 0.96, 0.09, 0.014, 'triangle', 0);
        } else if (travelMode === 'bike') {
          this.playTone(280, 140, 0.04, 0.016, 'triangle', 0);
        } else {
          this.playTone(135, 65, 0.06, 0.03, 'triangle', 0);
        }
      }
    }
  }
}
