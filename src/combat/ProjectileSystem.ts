import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import { ObjectPool, type Poolable } from '../core/ObjectPool';
import type { EventBus } from '../core/EventBus';
import type { CombatTarget, Faction } from './CombatEntity';
import type { VFXManager } from '../rendering/VFXManager';

interface LaserBolt extends Poolable {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  faction: Faction;
  ownerId: string;
  damage: number;
  life: number;
  color: THREE.Color;
}

interface HomingMissile extends Poolable {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  faction: Faction;
  ownerId: string;
  target: CombatTarget | null;
  damage: number;
  life: number;
  spoofed: boolean;
}

interface CountermeasureCloud extends Poolable {
  pos: THREE.Vector3;
  faction: Faction;
  life: number;
}

const _dummy = new THREE.Object3D();
const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
const _upZ = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _desiredDir = new THREE.Vector3();
const _toTarget = new THREE.Vector3();

/**
 * Pooled GPU-instanced manager for all laser bolts, homing missiles, and
 * active countermeasure flare clouds.
 */
export class ProjectileSystem {
  private readonly lasers: ObjectPool<LaserBolt>;
  private readonly laserMesh: THREE.InstancedMesh;

  private readonly missiles: ObjectPool<HomingMissile>;
  private readonly missileMesh: THREE.InstancedMesh;

  private readonly countermeasures: ObjectPool<CountermeasureCloud>;

  /** True whenever an active hostile missile is tracking the player */
  incomingMissileWarning = false;
  incomingMissileDist = Infinity;

  constructor(
    scene: THREE.Scene,
    private readonly bus: EventBus,
    private readonly vfx: VFXManager
  ) {
    // Instanced laser bolts
    const laserCount = TUNING.combat.laserPoolSize;
    const laserGeo = new THREE.CylinderGeometry(0.16, 0.16, 8.5, 6);
    laserGeo.rotateX(Math.PI / 2);
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserMesh = new THREE.InstancedMesh(laserGeo, laserMat, laserCount);
    this.laserMesh.frustumCulled = false;
    scene.add(this.laserMesh);

    this.lasers = new ObjectPool<LaserBolt>(laserCount, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      faction: 'ally',
      ownerId: '',
      damage: 10,
      life: 0,
      color: new THREE.Color(0x5eead4),
    }));
    for (let i = 0; i < laserCount; i++) {
      this.laserMesh.setMatrixAt(i, _zeroMat);
      this.laserMesh.setColorAt(i, new THREE.Color(0x5eead4));
    }

    // Instanced homing missiles
    const mslCount = TUNING.combat.missilePoolSize;
    const mslGeo = new THREE.ConeGeometry(0.55, 3.8, 6);
    mslGeo.rotateX(Math.PI / 2);
    const mslMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.missileMesh = new THREE.InstancedMesh(mslGeo, mslMat, mslCount);
    this.missileMesh.frustumCulled = false;
    scene.add(this.missileMesh);

    this.missiles = new ObjectPool<HomingMissile>(mslCount, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      faction: 'ally',
      ownerId: '',
      target: null,
      damage: TUNING.combat.missileDamage,
      life: 0,
      spoofed: false,
    }));
    for (let i = 0; i < mslCount; i++) {
      this.missileMesh.setMatrixAt(i, _zeroMat);
      this.missileMesh.setColorAt(i, new THREE.Color(0xfbbf24));
    }

    this.countermeasures = new ObjectPool<CountermeasureCloud>(16, () => ({
      active: false,
      pos: new THREE.Vector3(),
      faction: 'ally',
      life: 0,
    }));
  }

  spawnLaser(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    faction: Faction,
    ownerId: string,
    damage: number,
    speed: number = TUNING.combat.laserSpeed
  ): void {
    const bolt = this.lasers.acquire();
    if (!bolt) return;
    bolt.pos.copy(origin);
    bolt.vel.copy(direction).normalize().multiplyScalar(speed);
    bolt.faction = faction;
    bolt.ownerId = ownerId;
    bolt.damage = damage;
    bolt.life = TUNING.combat.laserRange / speed;
    bolt.color.setHex(faction === 'ally' ? 0x5eead4 : 0xff4d4d);
  }

  spawnMissile(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    faction: Faction,
    ownerId: string,
    target: CombatTarget | null,
    damage: number = TUNING.combat.missileDamage
  ): void {
    const m = this.missiles.acquire();
    if (!m) return;
    m.pos.copy(origin);
    m.vel.copy(direction).normalize().multiplyScalar(TUNING.combat.missileSpeed);
    m.quat.setFromUnitVectors(_upZ, _dir.copy(direction).normalize());
    m.faction = faction;
    m.ownerId = ownerId;
    m.target = target;
    m.damage = damage;
    m.life = TUNING.combat.missileLifetime;
    m.spoofed = false;
  }

  deployCountermeasure(pos: THREE.Vector3, shipVel: THREE.Vector3, faction: Faction): void {
    const cm = this.countermeasures.acquire();
    if (cm) {
      cm.pos.copy(pos);
      cm.faction = faction;
      cm.life = TUNING.combat.countermeasureDuration;
    }
    this.vfx.spawnFlareBurst(pos, shipVel);

    // Immediately break locks on nearby hostile missiles
    const radiusSq = TUNING.combat.countermeasureRadius * TUNING.combat.countermeasureRadius;
    this.missiles.forEachActive((m) => {
      if (m.faction !== faction && m.pos.distanceToSquared(pos) <= radiusSq) {
        m.spoofed = true;
        m.target = null;
      }
    });
  }

  update(dt: number, targets: CombatTarget[], playerTarget: CombatTarget, playerShieldResist: number): void {
    // 1. Update countermeasure clouds
    this.countermeasures.forEachActive((cm) => {
      cm.life -= dt;
      if (cm.life <= 0) cm.active = false;
    });

    // 2. Update instanced lasers
    for (let i = 0; i < this.lasers.items.length; i++) {
      const b = this.lasers.items[i];
      if (!b.active) continue;

      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        this.laserMesh.setMatrixAt(i, _zeroMat);
        continue;
      }

      const stepDist = b.vel.length() * dt;
      b.pos.addScaledVector(b.vel, dt);

      // Check collision against opposing targets
      let hitTarget: CombatTarget | null = null;
      for (let t = 0; t < targets.length; t++) {
        const tgt = targets[t];
        if (!tgt.alive || tgt.faction === b.faction || tgt.id === b.ownerId) continue;
        const hitRadius = tgt.radius + Math.max(1.5, stepDist * 0.45);
        if (b.pos.distanceToSquared(tgt.position) <= hitRadius * hitRadius) {
          hitTarget = tgt;
          break;
        }
      }

      if (hitTarget) {
        const resist = hitTarget === playerTarget ? playerShieldResist : 1.0;
        const res = hitTarget.applyDamage(b.damage, resist);
        this.vfx.spawnHitSparks(b.pos, res.shieldHit && !res.hullHit);

        if (b.ownerId === playerTarget.id) {
          this.bus.emit('hitConfirm', { shield: res.shieldHit && !res.hullHit, kill: res.destroyed });
        }
        if (hitTarget === playerTarget) {
          this.bus.emit('playerDamaged', { shield: res.shieldHit && !res.hullHit, amount: b.damage });
          this.bus.emit('shake', { intensity: res.hullHit ? 0.55 : 0.25 });
        }
        if (res.destroyed) {
          const isCap = hitTarget.archetype === 'capital' || hitTarget.archetype === 'reactor';
          this.bus.emit('explosion', {
            x: hitTarget.position.x,
            y: hitTarget.position.y,
            z: hitTarget.position.z,
            scale: isCap ? 46 : hitTarget.archetype === 'shield_gen' ? 24 : 13,
            isCapital: isCap,
          });
          if (b.ownerId === playerTarget.id || hitTarget.position.distanceTo(playerTarget.position) < 220) {
            this.bus.emit('shake', { intensity: isCap ? 1.1 : 0.45 });
          }
        }

        b.active = false;
        this.laserMesh.setMatrixAt(i, _zeroMat);
        continue;
      }

      _dir.copy(b.vel).normalize();
      _dummy.position.copy(b.pos);
      _dummy.quaternion.setFromUnitVectors(_upZ, _dir);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.laserMesh.setMatrixAt(i, _dummy.matrix);
      this.laserMesh.setColorAt(i, b.color);
    }
    this.laserMesh.instanceMatrix.needsUpdate = true;
    if (this.laserMesh.instanceColor) this.laserMesh.instanceColor.needsUpdate = true;

    // 3. Update instanced homing missiles
    this.incomingMissileWarning = false;
    this.incomingMissileDist = Infinity;

    for (let i = 0; i < this.missiles.items.length; i++) {
      const m = this.missiles.items[i];
      if (!m.active) continue;

      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        this.missileMesh.setMatrixAt(i, _zeroMat);
        continue;
      }

      // Check countermeasure spoofing
      if (!m.spoofed) {
        const cmRadSq = TUNING.combat.countermeasureRadius * TUNING.combat.countermeasureRadius;
        this.countermeasures.forEachActive((cm) => {
          if (cm.faction !== m.faction && m.pos.distanceToSquared(cm.pos) <= cmRadSq) {
            m.spoofed = true;
            m.target = null;
          }
        });
      }

      // Homing turn toward live target
      if (!m.spoofed && m.target && m.target.alive) {
        _toTarget.subVectors(m.target.position, m.pos);
        const dist = _toTarget.length();
        if (m.target === playerTarget) {
          this.incomingMissileWarning = true;
          this.incomingMissileDist = Math.min(this.incomingMissileDist, dist);
        }
        if (dist > 0.1) {
          _desiredDir.copy(_toTarget).divideScalar(dist);
          _dir.copy(m.vel).normalize();
          const maxTurn = TUNING.combat.missileTurnRate * dt;
          _dir.lerp(_desiredDir, Math.min(1, maxTurn)).normalize();
          m.vel.copy(_dir).multiplyScalar(TUNING.combat.missileSpeed);
        }
      } else if (m.spoofed) {
        // Veer off erratically when spoofed by flares
        _dir.copy(m.vel).normalize();
        _dir.x += Math.sin(m.life * 9) * dt * 1.8;
        _dir.y += Math.cos(m.life * 7) * dt * 1.8;
        _dir.normalize();
        m.vel.copy(_dir).multiplyScalar(TUNING.combat.missileSpeed);
      }

      m.pos.addScaledVector(m.vel, dt);

      // Proximity detonation check
      let hitTarget: CombatTarget | null = null;
      for (let t = 0; t < targets.length; t++) {
        const tgt = targets[t];
        if (!tgt.alive || tgt.faction === m.faction || tgt.id === m.ownerId) continue;
        const prox = tgt.radius + 6.5;
        if (m.pos.distanceToSquared(tgt.position) <= prox * prox) {
          hitTarget = tgt;
          break;
        }
      }

      if (hitTarget) {
        const resist = hitTarget === playerTarget ? playerShieldResist : 1.0;
        const res = hitTarget.applyDamage(m.damage, resist);
        this.vfx.spawnExplosion(m.pos, 9.5, false);

        if (m.ownerId === playerTarget.id) {
          this.bus.emit('hitConfirm', { shield: res.shieldHit && !res.hullHit, kill: res.destroyed });
        }
        if (hitTarget === playerTarget) {
          this.bus.emit('playerDamaged', { shield: res.shieldHit && !res.hullHit, amount: m.damage });
          this.bus.emit('shake', { intensity: 0.95 });
        }
        if (res.destroyed) {
          const isCap = hitTarget.archetype === 'capital' || hitTarget.archetype === 'reactor';
          this.bus.emit('explosion', {
            x: hitTarget.position.x,
            y: hitTarget.position.y,
            z: hitTarget.position.z,
            scale: isCap ? 46 : hitTarget.archetype === 'shield_gen' ? 24 : 15,
            isCapital: isCap,
          });
        }

        m.active = false;
        this.missileMesh.setMatrixAt(i, _zeroMat);
        continue;
      }

      _dir.copy(m.vel).normalize();
      _dummy.position.copy(m.pos);
      _dummy.quaternion.setFromUnitVectors(_upZ, _dir);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.missileMesh.setMatrixAt(i, _dummy.matrix);
      this.missileMesh.setColorAt(i, new THREE.Color(m.faction === 'ally' ? 0xfbbf24 : 0xff3b5c));
    }
    this.missileMesh.instanceMatrix.needsUpdate = true;
    if (this.missileMesh.instanceColor) this.missileMesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.lasers.releaseAll();
    this.missiles.releaseAll();
    this.countermeasures.releaseAll();
    for (let i = 0; i < this.lasers.items.length; i++) {
      this.laserMesh.setMatrixAt(i, _zeroMat);
    }
    for (let i = 0; i < this.missiles.items.length; i++) {
      this.missileMesh.setMatrixAt(i, _zeroMat);
    }
    this.laserMesh.instanceMatrix.needsUpdate = true;
    this.missileMesh.instanceMatrix.needsUpdate = true;
    this.incomingMissileWarning = false;
  }
}
