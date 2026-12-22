import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { EventBus } from '../core/EventBus';
import type { FlightModel } from '../flight/FlightModel';
import type { PowerSystem } from '../flight/PowerSystem';
import type { ControlState } from '../input/InputManager';
import type { CombatTarget } from './CombatEntity';
import type { ProjectileSystem } from './ProjectileSystem';

const _muzzleWorld = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _aimPoint = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _toTarget = new THREE.Vector3();

/**
 * Handles player primary twin lasers (with heat & overheat lockout),
 * lock-on homing missiles, and flare countermeasures.
 */
export class WeaponSystem {
  heat = 0; // 0..100
  overheated = false;
  private overheatTimer = 0;
  private laserCooldown = 0;
  private barrelIndex = 0;

  missileAmmo: number = TUNING.combat.missileMaxAmmo;
  missileCooldown = 0;
  lockProgress = 0; // 0..1
  lockTargetId: string | null = null;
  isLocked = false;

  countermeasureAmmo: number = TUNING.combat.countermeasureMaxAmmo;
  countermeasureCooldown = 0;

  constructor(
    private readonly bus: EventBus,
    private readonly projectiles: ProjectileSystem,
    private readonly muzzleOffsets: THREE.Vector3[]
  ) {}

  reset(): void {
    this.heat = 0;
    this.overheated = false;
    this.overheatTimer = 0;
    this.laserCooldown = 0;
    this.barrelIndex = 0;
    this.missileAmmo = TUNING.combat.missileMaxAmmo;
    this.missileCooldown = 0;
    this.lockProgress = 0;
    this.lockTargetId = null;
    this.isLocked = false;
    this.countermeasureAmmo = TUNING.combat.countermeasureMaxAmmo;
    this.countermeasureCooldown = 0;
  }

  update(
    dt: number,
    controls: ControlState,
    flight: FlightModel,
    power: PowerSystem,
    currentTarget: CombatTarget | null,
    playerId: string
  ): void {
    const c = TUNING.combat;

    this.laserCooldown = Math.max(0, this.laserCooldown - dt);
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    this.countermeasureCooldown = Math.max(0, this.countermeasureCooldown - dt);

    // 1. Overheat & cooling
    if (this.overheated) {
      this.overheatTimer -= dt * power.weaponCoolingMult;
      this.heat = Math.max(0, this.heat - c.laserCoolPerSec * 1.45 * power.weaponCoolingMult * dt);
      if (this.overheatTimer <= 0 && this.heat <= 25) {
        this.overheated = false;
      }
    } else if (!controls.firePrimary) {
      this.heat = Math.max(0, this.heat - c.laserCoolPerSec * power.weaponCoolingMult * dt);
    } else {
      // Passive cooling while firing is slower
      this.heat = Math.max(0, this.heat - c.laserCoolPerSec * 0.25 * power.weaponCoolingMult * dt);
    }

    // 2. Primary twin lasers
    flight.getForward(_forward);
    if (controls.firePrimary && !this.overheated && this.laserCooldown <= 0) {
      const offset = this.muzzleOffsets[this.barrelIndex % this.muzzleOffsets.length];
      this.barrelIndex++;

      _muzzleWorld.copy(offset).applyQuaternion(flight.quaternion).add(flight.position);

      // Converge slightly toward center line at convergence distance (with subtle soft aim toward nose)
      _aimPoint.copy(flight.position).addScaledVector(_forward, c.laserConvergenceDist);
      _fireDir.subVectors(_aimPoint, _muzzleWorld).normalize();

      this.projectiles.spawnLaser(
        _muzzleWorld,
        _fireDir,
        'ally',
        playerId,
        c.laserDamage * power.weaponDamageMult
      );

      this.laserCooldown = c.laserFireInterval;
      this.heat = Math.min(100, this.heat + c.laserHeatPerShot);
      if (this.heat >= 100) {
        this.overheated = true;
        this.overheatTimer = c.laserOverheatPenaltySec;
      }

      this.bus.emit('laserFired', { isPlayer: true });
      this.bus.emit('shake', { intensity: 0.06 });
    }

    // 3. Missile lock-on progression
    if (
      currentTarget &&
      currentTarget.alive &&
      currentTarget.faction === 'enemy' &&
      this.missileAmmo > 0
    ) {
      if (this.lockTargetId !== currentTarget.id) {
        this.lockTargetId = currentTarget.id;
        this.lockProgress = 0;
        this.isLocked = false;
      }

      _toTarget.subVectors(currentTarget.position, flight.position);
      const dist = _toTarget.length();
      const cosAngle = dist > 0.1 ? _toTarget.dot(_forward) / dist : 0;
      const minCos = Math.cos(THREE.MathUtils.degToRad(c.missileLockAngleDeg));

      if (dist <= c.missileLockRange && cosAngle >= minCos) {
        this.lockProgress = Math.min(1, this.lockProgress + dt / c.missileLockTime);
        this.isLocked = this.lockProgress >= 1;
      } else {
        this.lockProgress = Math.max(0, this.lockProgress - dt * 1.1);
        this.isLocked = false;
      }
    } else {
      this.lockTargetId = null;
      this.lockProgress = 0;
      this.isLocked = false;
    }

    // 4. Fire homing missile (dumb-fires forward if no lock, homes if locked!)
    if (controls.fireMissile && this.missileAmmo > 0 && this.missileCooldown <= 0) {
      const targetForMissile = this.isLocked && currentTarget?.alive ? currentTarget : null;
      _muzzleWorld
        .set(0, -1.1, -1.2)
        .applyQuaternion(flight.quaternion)
        .add(flight.position);

      this.projectiles.spawnMissile(
        _muzzleWorld,
        _forward,
        'ally',
        playerId,
        targetForMissile,
        c.missileDamage * power.weaponDamageMult
      );

      this.missileAmmo--;
      this.missileCooldown = c.missileCooldown;
      this.lockProgress = 0;
      this.isLocked = false;
      this.bus.emit('missileLaunched', { isPlayer: true });
      this.bus.emit('shake', { intensity: 0.24 });
    }

    // 5. Deploy countermeasures
    if (
      controls.countermeasure &&
      this.countermeasureAmmo > 0 &&
      this.countermeasureCooldown <= 0
    ) {
      _muzzleWorld
        .set(0, -0.5, 4.5)
        .applyQuaternion(flight.quaternion)
        .add(flight.position);

      this.projectiles.deployCountermeasure(_muzzleWorld, flight.velocity, 'ally');
      this.countermeasureAmmo--;
      this.countermeasureCooldown = c.countermeasureCooldown;
      this.bus.emit('countermeasureDeployed', { isPlayer: true });
    }
  }
}
