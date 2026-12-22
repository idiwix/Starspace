import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { CombatTarget } from './CombatEntity';

export interface ProjectedPoint {
  x: number;
  y: number;
  inFront: boolean;
  onScreen: boolean;
}

const _vec = new THREE.Vector3();
const _leadPos = new THREE.Vector3();

/**
 * Manages target cycling, nearest-hostile auto-acquisition, predictive ballistic
 * lead point calculation, and 3D-to-screen projection for the combat HUD.
 */
export class TargetingSystem {
  currentTarget: CombatTarget | null = null;

  /** Computed 3D lead point for the active target */
  readonly leadWorldPos = new THREE.Vector3();
  hasLead = false;

  reset(): void {
    this.currentTarget = null;
    this.hasLead = false;
  }

  cycleTarget(playerPos: THREE.Vector3, hostiles: CombatTarget[]): CombatTarget | null {
    const valid = hostiles
      .filter((t) => t.alive && t.targetable && t.faction === 'enemy')
      .sort(
        (a, b) =>
          a.position.distanceToSquared(playerPos) - b.position.distanceToSquared(playerPos)
      );

    if (valid.length === 0) {
      this.currentTarget = null;
      return null;
    }

    if (!this.currentTarget || !this.currentTarget.alive) {
      this.currentTarget = valid[0];
      return this.currentTarget;
    }

    const idx = valid.indexOf(this.currentTarget);
    this.currentTarget = valid[(idx + 1) % valid.length];
    return this.currentTarget;
  }

  update(playerPos: THREE.Vector3, playerVel: THREE.Vector3, hostiles: CombatTarget[]): void {
    // Auto-select nearest hostile if current target died or became untargetable
    if (!this.currentTarget || !this.currentTarget.alive || !this.currentTarget.targetable) {
      this.currentTarget = null;
      let bestDistSq = TUNING.targeting.maxTargetRange * TUNING.targeting.maxTargetRange;
      for (const h of hostiles) {
        if (!h.alive || !h.targetable || h.faction !== 'enemy') continue;
        const dSq = h.position.distanceToSquared(playerPos);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          this.currentTarget = h;
        }
      }
    }

    if (!this.currentTarget) {
      this.hasLead = false;
      return;
    }

    // Iterative ballistic intercept calculation for laser lead indicator
    const boltSpeed = TUNING.combat.laserSpeed;
    const relVelX = this.currentTarget.velocity.x - playerVel.x * 0.25;
    const relVelY = this.currentTarget.velocity.y - playerVel.y * 0.25;
    const relVelZ = this.currentTarget.velocity.z - playerVel.z * 0.25;

    _leadPos.copy(this.currentTarget.position);
    for (let i = 0; i < TUNING.targeting.leadMaxIterations; i++) {
      const dist = _leadPos.distanceTo(playerPos);
      const t = Math.min(2.4, dist / boltSpeed);
      _leadPos.set(
        this.currentTarget.position.x + relVelX * t,
        this.currentTarget.position.y + relVelY * t,
        this.currentTarget.position.z + relVelZ * t
      );
    }

    this.leadWorldPos.copy(_leadPos);
    this.hasLead = true;
  }

  /** Project a 3D world position into viewport pixel coordinates. */
  project(
    worldPos: THREE.Vector3,
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number
  ): ProjectedPoint {
    _vec.copy(worldPos).project(camera);
    const inFront = _vec.z < 1.0;
    const sx = (_vec.x * 0.5 + 0.5) * viewportW;
    const sy = (-_vec.y * 0.5 + 0.5) * viewportH;
    const onScreen = inFront && sx >= 24 && sx <= viewportW - 24 && sy >= 24 && sy <= viewportH - 24;
    return { x: sx, y: sy, inFront, onScreen };
  }
}
