/**
 * Typed lightweight event bus for decoupled game systems (combat, audio, HUD, mission).
 */

import type { CameraMode, PowerPreset } from '../config/tuning';

export interface GameEvents {
  cameraChanged: { mode: CameraMode };
  powerChanged: { preset: PowerPreset; engines: number; weapons: number; shields: number };
  boostState: { active: boolean };
  driftState: { active: boolean };
  shake: { intensity: number };
  // Combat & Mission hooks reserved for Milestones 2-5
  laserFired: { isPlayer: boolean };
  missileLaunched: { isPlayer: boolean };
  countermeasureDeployed: { isPlayer: boolean };
  hitConfirm: { shield: boolean; kill: boolean };
  playerDamaged: { shield: boolean; amount: number };
  explosion: { x: number; y: number; z: number; scale: number; isCapital?: boolean };
  commsMessage: { speaker: string; text: string; tone?: 'ally' | 'enemy' | 'warn' };
  missionPhase: { phase: number; title: string; objective: string };
  gameOver: { victory: boolean; reason: string };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Handler<unknown>>>();

  on<K extends keyof GameEvents>(event: K, handler: Handler<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as Handler<unknown>);
    return () => set?.delete(handler as Handler<unknown>);
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      fn(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
