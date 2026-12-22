import * as THREE from 'three';
import { TUNING, type DifficultyLevel } from '../config/tuning';
import {
  applyStandardDamage,
  type CombatTarget,
  type DamageResult,
  type Faction,
  type TargetArchetype,
} from '../combat/CombatEntity';
import type { ProjectileSystem } from '../combat/ProjectileSystem';
import type { CapitalShipVisual, ShipFactory } from '../rendering/ShipFactory';

const _toTarget = new THREE.Vector3();
const _leadPos = new THREE.Vector3();
const _fireDir = new THREE.Vector3();

/**
 * Destructible capital ship subsystem (Turret, Shield Generator Dome, or Reactor Core).
 */
export class CapitalSubsystem implements CombatTarget {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly archetype: TargetArchetype;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly radius: number;

  shield = 0;
  maxShield = 0;
  hull: number;
  maxHull: number;
  alive = true;
  targetable = true;
  shieldRegenTimer = 0;

  readonly mesh: THREE.Object3D;
  private readonly localOffset: THREE.Vector3;

  constructor(
    id: string,
    name: string,
    faction: Faction,
    archetype: TargetArchetype,
    localOffset: THREE.Vector3,
    mesh: THREE.Object3D,
    maxHull: number,
    radius: number
  ) {
    this.id = id;
    this.name = name;
    this.faction = faction;
    this.archetype = archetype;
    this.localOffset = localOffset.clone();
    this.mesh = mesh;
    this.maxHull = maxHull;
    this.hull = maxHull;
    this.radius = radius;
  }

  syncWorldPosition(parentRoot: THREE.Object3D): void {
    this.position.copy(this.localOffset).applyMatrix4(parentRoot.matrixWorld);
  }

  applyDamage(amount: number, shieldResist = 1.0): DamageResult {
    if (!this.targetable) {
      return { shieldHit: true, hullHit: false, destroyed: false };
    }
    const res = applyStandardDamage(this, amount, shieldResist);
    if (res.destroyed) {
      this.mesh.visible = false;
      this.targetable = false;
    }
    return res;
  }
}

/**
 * Capital-ship mounted tracking turret that aims at nearby hostiles and fires flak/laser salvos.
 */
export class CapitalTurret extends CapitalSubsystem {
  private readonly head: THREE.Group;
  private fireCooldown = 0.6 + Math.random();

  constructor(
    id: string,
    faction: Faction,
    localOffset: THREE.Vector3,
    base: THREE.Group,
    head: THREE.Group
  ) {
    super(
      id,
      faction === 'enemy' ? TUNING.ships.turret.name : 'AEGIS POINT DEFENSE',
      faction,
      'turret',
      localOffset,
      base,
      TUNING.ships.turret.maxHull,
      TUNING.ships.turret.radius
    );
    this.head = head;
  }

  updateTurret(
    dt: number,
    hostiles: CombatTarget[],
    projectiles: ProjectileSystem,
    difficulty: DifficultyLevel
  ): void {
    if (!this.alive) return;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.fireCooldown > 0) return;

    const range = TUNING.ships.turret.range;
    let best: CombatTarget | null = null;
    let bestDistSq = range * range;

    for (const h of hostiles) {
      if (!h.alive || h.faction === this.faction) continue;
      if (h.archetype === 'capital' || h.archetype === 'turret') continue;
      const dSq = h.position.distanceToSquared(this.position);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = h;
      }
    }

    if (!best) return;

    // Predict lead & track with difficulty spread
    const dist = Math.sqrt(bestDistSq);
    const t = dist / TUNING.combat.laserSpeed;
    _leadPos.copy(best.position).addScaledVector(best.velocity, t);
    this.head.lookAt(_leadPos);

    const diff = TUNING.ai.difficulties[difficulty];
    const spread = (1 - diff.aiAccuracy) * 0.085;
    _toTarget.subVectors(_leadPos, this.position).normalize();
    _fireDir
      .set(
        _toTarget.x + (Math.random() - 0.5) * spread,
        _toTarget.y + (Math.random() - 0.5) * spread,
        _toTarget.z + (Math.random() - 0.5) * spread
      )
      .normalize();

    const dmg =
      TUNING.ships.turret.laserDamage * (this.faction === 'enemy' ? diff.aiDamageScale : 1.0);
    projectiles.spawnLaser(this.position, _fireDir, this.faction, this.id, dmg, 460);

    const rateScale = this.faction === 'enemy' ? diff.aiFireRateScale : 1.0;
    this.fireCooldown = TUNING.ships.turret.fireInterval / Math.max(0.5, rateScale);
  }
}

/**
 * Multi-subsystem Capital Warship (Allied ACS Solstice & Enemy VDS Dreadspire).
 */
export class CapitalShip implements CombatTarget {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly archetype = 'capital' as const;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly radius = 62;

  shield: number;
  maxShield: number;
  hull: number;
  maxHull: number;
  alive = true;
  targetable: boolean;
  shieldRegenTimer = 0;

  readonly visual: CapitalShipVisual;
  readonly turrets: CapitalTurret[] = [];
  readonly shieldGenerators: CapitalSubsystem[] = [];
  reactor: CapitalSubsystem | null = null;

  constructor(
    id: string,
    faction: Faction,
    factory: ShipFactory,
    position: THREE.Vector3,
    yawRadians: number
  ) {
    this.id = id;
    this.faction = faction;
    this.position.copy(position);

    if (faction === 'ally') {
      this.name = TUNING.ships.alliedCapital.name;
      this.maxShield = TUNING.ships.alliedCapital.maxShield;
      this.shield = this.maxShield;
      this.maxHull = TUNING.ships.alliedCapital.maxHull;
      this.hull = this.maxHull;
      this.targetable = false;
      this.visual = factory.createAlliedFlagship();
    } else {
      this.name = TUNING.ships.enemyCapital.name;
      this.maxShield = 100;
      this.shield = 100;
      this.maxHull = 100;
      this.hull = 100;
      this.targetable = false; // Player targets turrets, shield generators, and reactor directly
      this.visual = factory.createEnemyDreadnought();
    }

    this.visual.root.position.copy(position);
    this.visual.root.rotation.y = yawRadians;
    this.visual.root.updateMatrixWorld(true);

    // Mount tracking turrets
    this.visual.turretHardpoints.forEach((hp, i) => {
      const { base, head } = factory.createTurretVisual(faction);
      base.position.copy(hp.pos);
      if (hp.normal.y < 0) base.rotation.x = Math.PI;
      this.visual.root.add(base);

      const turret = new CapitalTurret(`${id}-turret-${i + 1}`, faction, hp.pos, base, head);
      turret.syncWorldPosition(this.visual.root);
      this.turrets.push(turret);
    });

    // Mount Dreadspire Shield Generators & Reactor Core
    if (faction === 'enemy') {
      this.visual.shieldGenMeshes.forEach((mesh, i) => {
        const sub = new CapitalSubsystem(
          `${id}-shieldgen-${i + 1}`,
          `SHIELD GEN ${i === 0 ? 'PORT' : 'STBD'}`,
          'enemy',
          'shield_gen',
          this.visual.shieldGenPositions[i],
          mesh,
          TUNING.ships.enemyCapital.shieldGenHull,
          19
        );
        sub.syncWorldPosition(this.visual.root);
        this.shieldGenerators.push(sub);
      });

      if (this.visual.reactorMesh && this.visual.reactorPosition) {
        this.reactor = new CapitalSubsystem(
          `${id}-reactor`,
          'DREADSPIRE REACTOR CORE',
          'enemy',
          'reactor',
          this.visual.reactorPosition,
          this.visual.reactorMesh,
          TUNING.ships.enemyCapital.reactorHull,
          22
        );
        // Reactor becomes vulnerable once both shield generators are destroyed
        this.reactor.targetable = false;
        this.reactor.syncWorldPosition(this.visual.root);
      }
    }
  }

  get shieldsRemainingCount(): number {
    return this.shieldGenerators.filter((g) => g.alive).length;
  }

  get allSubsystems(): CombatTarget[] {
    const list: CombatTarget[] = [...this.turrets, ...this.shieldGenerators];
    if (this.reactor) list.push(this.reactor);
    return list;
  }

  applyDamage(amount: number, shieldResist = 1.0): DamageResult {
    return applyStandardDamage(this, amount, shieldResist);
  }

  update(
    dt: number,
    hostiles: CombatTarget[],
    projectiles: ProjectileSystem,
    difficulty: DifficultyLevel
  ): void {
    if (!this.alive) return;

    // Gentle hover drift for visual life
    this.visual.root.updateMatrixWorld(true);

    // Allied flagship slow shield regen
    if (this.faction === 'ally') {
      if (this.shieldRegenTimer > 0) {
        this.shieldRegenTimer -= dt;
      } else if (this.shield < this.maxShield) {
        this.shield = Math.min(this.maxShield, this.shield + 14 * dt);
      }
      const shdFrac = this.shield / Math.max(1, this.maxShield);
      (this.visual.shieldBubble.material as THREE.MeshBasicMaterial).opacity =
        shdFrac > 0.02 ? 0.03 + shdFrac * 0.05 : 0;
    } else {
      // Enemy Dreadspire shield dome & reactor exposure state
      const gensAlive = this.shieldsRemainingCount;
      this.shield = (gensAlive / Math.max(1, this.shieldGenerators.length)) * 100;
      (this.visual.shieldBubble.material as THREE.MeshBasicMaterial).opacity =
        gensAlive > 0 ? 0.05 + gensAlive * 0.035 : 0;

      if (this.reactor) {
        this.reactor.targetable = gensAlive === 0 && this.reactor.alive;
        if (this.reactor.alive) {
          this.hull = (this.reactor.hull / this.reactor.maxHull) * 100;
          // Pulse reactor glow when exposed
          if (this.reactor.targetable && this.visual.reactorMesh) {
            const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.12;
            this.visual.reactorMesh.scale.setScalar(pulse);
          }
        } else {
          this.hull = 0;
          this.alive = false;
        }
      }
    }

    for (const turret of this.turrets) {
      turret.syncWorldPosition(this.visual.root);
      turret.updateTurret(dt, hostiles, projectiles, difficulty);
    }
    for (const gen of this.shieldGenerators) {
      gen.syncWorldPosition(this.visual.root);
      if (gen.alive) gen.mesh.rotation.y += dt * 0.9;
    }
    if (this.reactor) {
      this.reactor.syncWorldPosition(this.visual.root);
    }
  }
}
