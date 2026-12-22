import { TUNING, type PowerPreset } from '../config/tuning';
import type { EventBus } from '../core/EventBus';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Manages ship reactor power allocation between Engines, Weapons, and Shields.
 * Supports instant presets (Balanced, Engines, Weapons, Shields) and smooth multipliers.
 */
export class PowerSystem {
  preset: PowerPreset = 'balanced';
  engines = 4;
  weapons = 4;
  shields = 4;

  constructor(private readonly bus: EventBus) {
    this.setPreset('balanced', false);
  }

  setPreset(preset: PowerPreset, emit = true): void {
    const p = TUNING.power.presets[preset];
    this.preset = preset;
    this.engines = p.engines;
    this.weapons = p.weapons;
    this.shields = p.shields;
    if (emit) {
      this.bus.emit('powerChanged', {
        preset: this.preset,
        engines: this.engines,
        weapons: this.weapons,
        shields: this.shields,
      });
    }
  }

  cyclePreset(): void {
    const order: PowerPreset[] = ['balanced', 'engines', 'weapons', 'shields'];
    const next = order[(order.indexOf(this.preset) + 1) % order.length];
    this.setPreset(next);
  }

  get engineSpeedMult(): number {
    const t = this.engines / TUNING.power.maxPipsPerSystem;
    return lerp(TUNING.power.engineSpeedRange[0], TUNING.power.engineSpeedRange[1], t);
  }

  get boostRechargeMult(): number {
    const t = this.engines / TUNING.power.maxPipsPerSystem;
    return lerp(TUNING.power.engineBoostRechargeRange[0], TUNING.power.engineBoostRechargeRange[1], t);
  }

  get weaponCoolingMult(): number {
    const t = this.weapons / TUNING.power.maxPipsPerSystem;
    return lerp(TUNING.power.weaponCoolingRange[0], TUNING.power.weaponCoolingRange[1], t);
  }

  get weaponDamageMult(): number {
    const t = this.weapons / TUNING.power.maxPipsPerSystem;
    return lerp(TUNING.power.weaponDamageRange[0], TUNING.power.weaponDamageRange[1], t);
  }

  get shieldRegenMult(): number {
    const t = this.shields / TUNING.power.maxPipsPerSystem;
    return lerp(TUNING.power.shieldRegenRange[0], TUNING.power.shieldRegenRange[1], t);
  }

  get shieldResistMult(): number {
    const t = this.shields / TUNING.power.maxPipsPerSystem;
    return lerp(TUNING.power.shieldResistRange[0], TUNING.power.shieldResistRange[1], t);
  }
}
