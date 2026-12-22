import * as THREE from 'three';
import { applyStandardDamage, type CombatTarget, type DamageResult } from './CombatEntity';
import type { ProjectileSystem } from './ProjectileSystem';

/**
 * Orbiting combat target drone used in Milestone 2 to test lasers, overheat,
 * lead indicator, homing missiles, shields/hull, explosions, and countermeasures.
 */
export class TargetDrone implements CombatTarget {
  readonly id: string;
  readonly name: string;
  readonly faction = 'enemy' as const;
  readonly archetype = 'drone' as const;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly radius = 6.2;

  shield = 60;
  maxShield = 60;
  hull = 75;
  maxHull = 75;
  alive = true;
  targetable = true;
  shieldRegenTimer = 0;

  readonly mesh: THREE.Group;
  private readonly shieldShell: THREE.Mesh;
  private shieldFlash = 0;
  private orbitAngle: number;
  private readonly orbitCenter: THREE.Vector3;
  private readonly orbitRadius: number;
  private readonly orbitSpeed: number;
  private missileTimer: number;
  private readonly firesMissiles: boolean;

  constructor(
    index: number,
    orbitCenter: THREE.Vector3,
    orbitRadius: number,
    orbitSpeed: number,
    firesMissiles: boolean
  ) {
    this.id = `drone-${index}`;
    this.name = firesMissiles ? `TEST DRONE-M${index}` : `TARGET DRONE-${index}`;
    this.orbitCenter = orbitCenter.clone();
    this.orbitRadius = orbitRadius;
    this.orbitSpeed = orbitSpeed;
    this.orbitAngle = index * 1.15;
    this.firesMissiles = firesMissiles;
    this.missileTimer = 4.5 + index * 2;

    this.mesh = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.OctahedronGeometry(4.2, 1),
      new THREE.MeshStandardMaterial({
        color: firesMissiles ? 0x7f1d1d : 0x334155,
        roughness: 0.45,
        metalness: 0.65,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(5.6, 0.45, 8, 20),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.55,
      })
    );
    this.shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(6.3, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        wireframe: true,
      })
    );
    this.mesh.add(body, ring, this.shieldShell);
    this.updateOrbit(0);
  }

  applyDamage(amount: number, shieldResist = 1.0): DamageResult {
    const res = applyStandardDamage(this, amount, shieldResist);
    if (res.shieldHit) {
      this.shieldFlash = 0.28;
    }
    if (res.destroyed) {
      this.mesh.visible = false;
    }
    return res;
  }

  private updateOrbit(dt: number): void {
    const prevX = this.position.x;
    const prevY = this.position.y;
    const prevZ = this.position.z;

    this.orbitAngle += this.orbitSpeed * dt;
    this.position.set(
      this.orbitCenter.x + Math.cos(this.orbitAngle) * this.orbitRadius,
      this.orbitCenter.y + Math.sin(this.orbitAngle * 1.7) * 26,
      this.orbitCenter.z + Math.sin(this.orbitAngle) * this.orbitRadius
    );
    if (dt > 0) {
      this.velocity.set(
        (this.position.x - prevX) / dt,
        (this.position.y - prevY) / dt,
        (this.position.z - prevZ) / dt
      );
    }
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y += dt * 1.2;
    this.mesh.rotation.x += dt * 0.5;
  }

  update(dt: number, playerTarget: CombatTarget, projectiles: ProjectileSystem): void {
    if (!this.alive) return;

    this.updateOrbit(dt);

    // Shield regen
    if (this.shieldRegenTimer > 0) {
      this.shieldRegenTimer -= dt;
    } else if (this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + 6 * dt);
    }

    if (this.shieldFlash > 0) {
      this.shieldFlash = Math.max(0, this.shieldFlash - dt);
      (this.shieldShell.material as THREE.MeshBasicMaterial).opacity = this.shieldFlash * 2.2;
    }

    // Periodic test missile so player can test incoming warnings & countermeasures
    if (this.firesMissiles && playerTarget.alive) {
      this.missileTimer -= dt;
      if (this.missileTimer <= 0 && this.position.distanceTo(playerTarget.position) < 950) {
        this.missileTimer = 9.5;
        const dir = new THREE.Vector3().subVectors(playerTarget.position, this.position).normalize();
        projectiles.spawnMissile(this.position, dir, 'enemy', this.id, playerTarget, 22);
      }
    }
  }
}
