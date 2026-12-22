import * as THREE from 'three';
import { TUNING, type DifficultyLevel } from '../config/tuning';
import {
  applyStandardDamage,
  type CombatTarget,
  type DamageResult,
  type Faction,
  type TargetArchetype,
} from '../combat/CombatEntity';
import type { ShipVisual } from '../rendering/ShipFactory';

export type AIBehaviorState = 'patrol' | 'pursue' | 'attack_run' | 'evade' | 'regroup';

const _forward = new THREE.Vector3();
const _desiredDir = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _lookMat = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _zero = new THREE.Vector3(0, 0, 0);

/**
 * Autonomous AI starfighter (Allied Wingman, Enemy Fighter, Interceptor, or Bomber).
 * Implements CombatTarget with smooth banked flight steering and LOD mesh sync.
 */
export class AIShip implements CombatTarget {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly archetype: 'wingman' | 'fighter' | 'interceptor' | 'bomber';
  readonly position = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  readonly velocity = new THREE.Vector3();
  readonly radius: number;

  shield: number;
  maxShield: number;
  hull: number;
  maxHull: number;
  alive = true;
  targetable = true;
  shieldRegenTimer = 0;

  readonly maxSpeed: number;
  readonly turnRate: number;
  readonly fireInterval: number;
  readonly laserDamage: number;
  readonly visual: ShipVisual;

  // Squad & FSM runtime fields
  squadId: string;
  slotIndex: number;
  state: AIBehaviorState = 'patrol';
  stateTimer = 0;
  fireCooldown = 0;
  torpedoCooldown = 5;
  flareCooldown = 0;
  currentTarget: CombatTarget | null = null;
  readonly evadeVector = new THREE.Vector3();
  readonly homePoint = new THREE.Vector3();

  private shieldFlash = 0;
  private speed: number;

  constructor(
    id: string,
    callsign: string,
    faction: Faction,
    archetype: 'wingman' | 'fighter' | 'interceptor' | 'bomber',
    visual: ShipVisual,
    spawnPos: THREE.Vector3,
    squadId: string,
    slotIndex: number
  ) {
    this.id = id;
    this.name = callsign;
    this.faction = faction;
    this.archetype = archetype;
    this.visual = visual;
    this.squadId = squadId;
    this.slotIndex = slotIndex;

    const spec = TUNING.ships[archetype];
    this.maxShield = spec.maxShield;
    this.shield = spec.maxShield;
    this.maxHull = spec.maxHull;
    this.hull = spec.maxHull;
    this.maxSpeed = spec.maxSpeed;
    this.turnRate = spec.turnRate;
    this.fireInterval = spec.fireInterval;
    this.laserDamage = spec.laserDamage;
    this.radius = spec.radius;
    this.speed = spec.maxSpeed * 0.7;

    this.position.copy(spawnPos);
    this.homePoint.copy(spawnPos);
    this.visual.root.position.copy(spawnPos);
  }

  applyDamage(amount: number, shieldResist = 1.0): DamageResult {
    const res = applyStandardDamage(this, amount, shieldResist);
    if (res.shieldHit) {
      this.shieldFlash = 0.25;
    }
    if (res.destroyed) {
      this.visual.root.visible = false;
    } else if (
      this.state !== 'evade' &&
      (this.shield / Math.max(1, this.maxShield) < TUNING.ai.evadeHealthThreshold ||
        this.hull < this.maxHull * 0.65)
    ) {
      // Chance to break into evasive jink on taking fire
      this.state = 'evade';
      this.stateTimer = TUNING.ai.evadeDuration;
      this.evadeVector
        .set(Math.random() - 0.5, (Math.random() - 0.5) * 0.6, Math.random() - 0.5)
        .normalize();
    }
    return res;
  }

  /** Smoothly steer nose toward a world point and advance velocity. */
  steerToward(targetPoint: THREE.Vector3, desiredSpeedFrac: number, dt: number): void {
    _desiredDir.subVectors(targetPoint, this.position);
    const dist = _desiredDir.length();
    if (dist > 0.5) {
      _desiredDir.divideScalar(dist);
      _lookMat.lookAt(_zero, _desiredDir, _up);
      _targetQuat.setFromRotationMatrix(_lookMat);

      const maxAngle = this.turnRate * dt;
      this.quaternion.rotateTowards(_targetQuat, maxAngle);
    }

    _forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    const targetSpeed = this.maxSpeed * THREE.MathUtils.clamp(desiredSpeedFrac, 0.35, 1.15);
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, 1 - Math.exp(-3.2 * dt));
    this.velocity.copy(_forward).multiplyScalar(this.speed);
    this.position.addScaledVector(this.velocity, dt);

    // Sync Three.js transform
    this.visual.root.position.copy(this.position);
    this.visual.root.quaternion.copy(this.quaternion);
  }

  updatePassive(dt: number, _difficulty: DifficultyLevel): void {
    if (!this.alive) return;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.torpedoCooldown = Math.max(0, this.torpedoCooldown - dt);
    this.flareCooldown = Math.max(0, this.flareCooldown - dt);

    if (this.shieldRegenTimer > 0) {
      this.shieldRegenTimer -= dt;
    } else if (this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + 5.5 * dt);
    }

    if (this.shieldFlash > 0 && this.visual.shieldShell) {
      this.shieldFlash = Math.max(0, this.shieldFlash - dt);
      (this.visual.shieldShell.material as THREE.MeshBasicMaterial).opacity =
        this.shieldFlash * 2.4;
    }
  }

  getForward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.quaternion);
  }
}

export type { TargetArchetype };
