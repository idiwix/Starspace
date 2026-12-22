import type { EventBus } from '../core/EventBus';

/**
 * Original procedural Web Audio API sound engine.
 * Synthesizes dynamic thruster hum, boost roar, lasers, lock-on tones,
 * missiles, flare pops, shield & hull impacts, explosions, and UI cues
 * with zero external audio download latency.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lockBeepTimer = 0;

  muted = false;
  unlocked = false;

  constructor(bus: EventBus) {
    const unlock = () => this.init();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyN' && !e.repeat) {
        this.toggleMute();
      }
    });

    bus.on('laserFired', ({ isPlayer }) => {
      if (isPlayer) this.playLaser();
    });
    bus.on('missileLaunched', ({ isPlayer }) => {
      if (isPlayer) this.playMissileLaunch();
    });
    bus.on('countermeasureDeployed', ({ isPlayer }) => {
      if (isPlayer) this.playFlare();
    });
    bus.on('hitConfirm', ({ shield, kill }) => {
      this.playHitConfirm(shield, kill);
    });
    bus.on('playerDamaged', ({ shield }) => {
      this.playPlayerHit(shield);
    });
    bus.on('explosion', ({ scale, isCapital }) => {
      this.playExplosion(scale, Boolean(isCapital));
    });
    bus.on('powerChanged', () => {
      this.playChime(520, 780, 0.09);
    });
    bus.on('commsMessage', () => {
      this.playChime(660, 880, 0.12);
    });
    bus.on('boostState', ({ active }) => {
      if (active) this.playBoostEngage();
    });
  }

  init(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.36;
      this.masterGain.connect(this.ctx.destination);

      // Create reusable 2-second white noise buffer
      const sampleRate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Continuous starfighter ion thruster hum
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 58;

      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = 'triangle';
      this.engineSub.frequency.value = 29;

      this.engineOsc.connect(filter);
      this.engineSub.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc.start();
      this.engineSub.start();

      this.unlocked = true;
    } catch {
      // Audio unavailable in headless / restricted environments
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.36, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  updateContinuous(
    dt: number,
    activeFlight: boolean,
    throttle: number,
    isBoosting: boolean,
    isDrifting: boolean,
    lockProgress: number,
    isLocked: boolean
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSub) return;
    const now = this.ctx.currentTime;

    if (!activeFlight) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.12);
      return;
    }

    const baseFreq = 52 + throttle * 56 + (isBoosting ? 42 : 0) + (isDrifting ? 14 : 0);
    const targetGain = 0.09 + throttle * 0.09 + (isBoosting ? 0.12 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);

    // Missile lock-on chirp cadence
    if (lockProgress > 0.05) {
      this.lockBeepTimer -= dt;
      if (this.lockBeepTimer <= 0) {
        if (isLocked) {
          this.playTone(1380, 1380, 0.07, 'sine', 0.12);
          this.lockBeepTimer = 0.14;
        } else {
          this.playTone(760 + lockProgress * 420, 820 + lockProgress * 420, 0.055, 'triangle', 0.09);
          this.lockBeepTimer = 0.34 - lockProgress * 0.18;
        }
      }
    } else {
      this.lockBeepTimer = 0;
    }
  }

  private playTone(
    fStart: number,
    fEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  private playNoise(duration: number, filterFreq: number, volume: number, q = 1.2): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterFreq * 0.25), now + duration);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration);
  }

  playLaser(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(980 * jitter, 210 * jitter, 0.11, 'sawtooth', 0.16);
    this.playTone(1420 * jitter, 420 * jitter, 0.06, 'triangle', 0.09);
  }

  playMissileLaunch(): void {
    this.playNoise(0.55, 1400, 0.28, 0.8);
    this.playTone(320, 95, 0.42, 'sawtooth', 0.18);
  }

  playFlare(): void {
    this.playNoise(0.28, 2800, 0.22, 1.5);
    this.playTone(1100, 380, 0.14, 'square', 0.11);
  }

  playBoostEngage(): void {
    this.playNoise(0.35, 900, 0.22, 0.7);
    this.playTone(120, 290, 0.26, 'sawtooth', 0.14);
  }

  playHitConfirm(shield: boolean, kill: boolean): void {
    if (kill) {
      this.playTone(640, 1280, 0.16, 'triangle', 0.18);
    } else if (shield) {
      this.playTone(1050, 1450, 0.06, 'sine', 0.1);
    } else {
      this.playTone(520, 760, 0.06, 'square', 0.1);
    }
  }

  playPlayerHit(shield: boolean): void {
    if (shield) {
      this.playTone(460, 180, 0.18, 'sine', 0.22);
      this.playNoise(0.14, 1800, 0.15, 2.0);
    } else {
      this.playNoise(0.26, 420, 0.34, 0.7);
      this.playTone(160, 48, 0.24, 'sawtooth', 0.28);
    }
  }

  playExplosion(scale: number, isCapital: boolean): void {
    const dur = isCapital ? 1.45 : Math.min(0.85, 0.35 + scale * 0.015);
    const vol = isCapital ? 0.45 : 0.24;
    this.playNoise(dur, isCapital ? 260 : 520, vol, 0.65);
    this.playTone(isCapital ? 90 : 135, 28, dur * 0.85, 'sine', vol * 0.85);
  }

  playChime(f1: number, f2: number, dur: number): void {
    this.playTone(f1, f2, dur, 'sine', 0.1);
  }
}
