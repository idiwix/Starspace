import * as THREE from 'three';

export type Faction = 'ally' | 'enemy';

export type TargetArchetype =
  | 'player'
  | 'wingman'
  | 'fighter'
  | 'interceptor'
  | 'bomber'
  | 'turret'
  | 'shield_gen'
  | 'reactor'
  | 'capital'
  | 'drone';

export interface DamageResult {
  shieldHit: boolean;
  hullHit: boolean;
  destroyed: boolean;
}

/**
 * Unified combatant interface shared by the player, drones, AI fighters,
 * turrets, capital ship subsystems, and capital ships.
 */
export interface CombatTarget {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly archetype: TargetArchetype;
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly radius: number;
  shield: number;
  maxShield: number;
  hull: number;
  maxHull: number;
  alive: boolean;
  targetable: boolean;
  shieldRegenTimer: number;
  applyDamage(amount: number, shieldResist?: number): DamageResult;
}

/**
 * Reusable damage & shield regeneration helper for ships and targets.
 */
export function applyStandardDamage(
  target: CombatTarget,
  rawAmount: number,
  shieldResist = 1.0
): DamageResult {
  if (!target.alive) {
    return { shieldHit: false, hullHit: false, destroyed: false };
  }

  let remaining = rawAmount;
  let shieldHit = false;
  let hullHit = false;

  if (target.shield > 0) {
    shieldHit = true;
    const effective = remaining / Math.max(0.5, shieldResist);
    const absorbed = Math.min(target.shield, effective);
    target.shield -= absorbed;
    remaining = Math.max(0, (effective - absorbed) * shieldResist);
  }

  if (remaining > 0) {
    hullHit = true;
    target.hull = Math.max(0, target.hull - remaining);
  }

  target.shieldRegenTimer = 3.2;

  let destroyed = false;
  if (target.hull <= 0) {
    target.alive = false;
    destroyed = true;
  }

  return { shieldHit, hullHit, destroyed };
}
