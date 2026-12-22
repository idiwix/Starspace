import * as THREE from 'three';
import { ObjectPool, type Poolable } from '../core/ObjectPool';
import type { EventBus } from '../core/EventBus';

interface SparkParticle extends Poolable {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  scale: number;
  color: THREE.Color;
}

interface BlastSphere extends Poolable {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  sprite: THREE.Sprite;
  age: number;
  life: number;
  maxScale: number;
}

const _dummy = new THREE.Object3D();
const _zeroScale = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Pooled GPU-instanced VFX manager for explosions (transparent plasma sprites +
 * shockwave rings + additive spark debris), shield impacts, and flare bursts.
 */
export class VFXManager {
  private readonly sparks: ObjectPool<SparkParticle>;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly blasts: ObjectPool<BlastSphere>;

  constructor(
    private readonly scene: THREE.Scene,
    bus: EventBus,
    explosionSpriteTex?: THREE.Texture
  ) {
    const sparkCount = 420;
    const sparkGeo = new THREE.OctahedronGeometry(0.45, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    this.sparkMesh.frustumCulled = false;
    this.scene.add(this.sparkMesh);

    this.sparks = new ObjectPool<SparkParticle>(sparkCount, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      life: 0.6,
      scale: 1,
      color: new THREE.Color(0xfbbf24),
    }));

    for (let i = 0; i < sparkCount; i++) {
      this.sparkMesh.setMatrixAt(i, _zeroScale);
      this.sparkMesh.setColorAt(i, new THREE.Color(0xffffff));
    }

    const sphereGeo = new THREE.IcosahedronGeometry(1, 1);
    const ringGeo = new THREE.RingGeometry(0.75, 1.0, 24);
    this.blasts = new ObjectPool<BlastSphere>(28, () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff8c2b,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const spriteMat = new THREE.SpriteMaterial({
        map: explosionSpriteTex ?? null,
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const sprite = new THREE.Sprite(spriteMat);
      mesh.visible = false;
      ring.visible = false;
      sprite.visible = false;
      this.scene.add(mesh, ring, sprite);
      return { active: false, mesh, ring, sprite, age: 0, life: 0.8, maxScale: 10 };
    });

    bus.on('explosion', ({ x, y, z, scale, isCapital }) => {
      this.spawnExplosion(new THREE.Vector3(x, y, z), scale, isCapital);
    });
  }

  spawnHitSparks(pos: THREE.Vector3, shieldHit: boolean): void {
    const count = shieldHit ? 10 : 14;
    const hex = shieldHit ? 0x38bdf8 : 0xfb923c;
    for (let i = 0; i < count; i++) {
      const p = this.sparks.acquire();
      if (!p) break;
      p.pos.copy(pos);
      p.vel
        .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(25 + Math.random() * 55);
      p.age = 0;
      p.life = 0.25 + Math.random() * 0.25;
      p.scale = shieldHit ? 1.1 : 1.35;
      p.color.setHex(hex);
    }

    if (shieldHit) {
      const b = this.blasts.acquire();
      if (b) {
        b.age = 0;
        b.life = 0.24;
        b.maxScale = 5.5;
        b.mesh.position.copy(pos);
        b.ring.position.copy(pos);
        b.sprite.position.copy(pos);
        b.ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        (b.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x38bdf8);
        (b.ring.material as THREE.MeshBasicMaterial).color.setHex(0x67e8f9);
        b.mesh.visible = true;
        b.ring.visible = true;
        b.sprite.visible = false;
      }
    }
  }

  spawnFlareBurst(pos: THREE.Vector3, shipVel: THREE.Vector3): void {
    const b = this.blasts.acquire();
    if (b) {
      b.age = 0;
      b.life = 0.55;
      b.maxScale = 9.0;
      b.mesh.position.copy(pos);
      b.ring.position.copy(pos);
      b.sprite.position.copy(pos);
      b.ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      (b.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xfef08a);
      (b.ring.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
      (b.sprite.material as THREE.SpriteMaterial).color.setHex(0xfef08a);
      b.mesh.visible = true;
      b.ring.visible = true;
      b.sprite.visible = Boolean(b.sprite.material.map);
    }

    for (let i = 0; i < 30; i++) {
      const p = this.sparks.acquire();
      if (!p) break;
      p.pos.copy(pos);
      p.vel
        .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(18 + Math.random() * 48)
        .addScaledVector(shipVel, 0.25);
      p.age = 0;
      p.life = 1.6 + Math.random() * 0.9;
      p.scale = 3.4;
      p.color.setHex(i % 2 === 0 ? 0xfef08a : 0xffffff);
    }
  }

  spawnExplosion(pos: THREE.Vector3, scale = 12, isCapital = false): void {
    const b = this.blasts.acquire();
    if (b) {
      b.age = 0;
      b.life = isCapital ? 1.9 : 0.85;
      b.maxScale = scale;
      b.mesh.position.copy(pos);
      b.ring.position.copy(pos);
      b.sprite.position.copy(pos);
      b.ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      (b.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xff7b29);
      (b.ring.material as THREE.MeshBasicMaterial).color.setHex(0xfef08a);
      (b.sprite.material as THREE.SpriteMaterial).color.setHex(0xffffff);
      b.sprite.material.rotation = Math.random() * Math.PI * 2;
      b.mesh.visible = true;
      b.ring.visible = true;
      b.sprite.visible = Boolean(b.sprite.material.map);
    }

    const sparkCount = isCapital ? 70 : 28;
    for (let i = 0; i < sparkCount; i++) {
      const p = this.sparks.acquire();
      if (!p) break;
      p.pos.copy(pos);
      p.vel
        .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .normalize()
        .multiplyScalar((isCapital ? 65 : 35) + Math.random() * scale * 5);
      p.age = 0;
      p.life = (isCapital ? 1.2 : 0.55) + Math.random() * 0.55;
      p.scale = (isCapital ? 3.2 : 1.5) + Math.random() * 1.4;
      p.color.setHex(i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf97316 : 0xef4444);
    }
  }

  update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.sparks.items.length; i++) {
      const p = this.sparks.items[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.sparkMesh.setMatrixAt(i, _zeroScale);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.exp(-1.5 * dt));
      const t = 1 - p.age / p.life;
      const s = p.scale * t;
      _dummy.position.copy(p.pos);
      _dummy.scale.set(s, s, s);
      _dummy.rotation.set(p.age * 4, p.age * 3, 0);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      this.sparkMesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }

    this.blasts.forEachActive((b) => {
      b.age += dt;
      if (b.age >= b.life) {
        b.active = false;
        b.mesh.visible = false;
        b.ring.visible = false;
        b.sprite.visible = false;
        return;
      }
      const u = b.age / b.life;
      const ease = 1 - Math.pow(1 - u, 3);
      const s = Math.max(0.1, b.maxScale * ease);
      b.mesh.scale.set(s * 0.72, s * 0.72, s * 0.72);
      b.ring.scale.set(s * 1.85, s * 1.85, s * 1.85);
      b.sprite.scale.set(s * 3.1, s * 3.1, 1);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.55);
      (b.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.85);
      (b.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - u * u);
    });
  }

  clear(): void {
    this.sparks.releaseAll();
    for (let i = 0; i < this.sparks.items.length; i++) {
      this.sparkMesh.setMatrixAt(i, _zeroScale);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.blasts.forEachActive((b) => {
      b.active = false;
      b.mesh.visible = false;
      b.ring.visible = false;
      b.sprite.visible = false;
    });
  }
}
