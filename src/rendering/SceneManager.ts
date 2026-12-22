import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { RadarBlip } from './CockpitRig';
import type { LoadedAssets } from './AssetLoader';

const _dummy = new THREE.Object3D();

/**
 * Manages the Three.js scene lighting, nebula skybox + PMREM environment reflections,
 * starfield, instanced speed-dust particles, instanced asteroid belt, and gas giant.
 */
export class SceneManager {
  readonly scene: THREE.Scene;
  readonly landmarks: RadarBlip[] = [];

  private speedDust!: THREE.InstancedMesh;
  private dustPositions: THREE.Vector3[] = [];
  private dustWrapRadius = 110;

  private asteroids!: THREE.InstancedMesh;
  private planetMesh!: THREE.Mesh;

  constructor(assets?: LoadedAssets) {
    this.scene = new THREE.Scene();
    this.scene.background = assets?.nebulaSkybox ?? new THREE.Color(0x03060d);
    this.scene.backgroundIntensity = 0.78;
    this.scene.fog = new THREE.FogExp2(0x040814, 0.00011);

    this.setupLighting();
    this.setupStarfield();
    this.setupSpeedDust();
    this.setupDistantPlanet(assets?.planetSurface);
    this.setupAsteroids();
    this.setupFlightTestRings();
  }

  applySkyboxAndEnv(skyboxTex: THREE.Texture, envMap: THREE.Texture): void {
    this.scene.background = skyboxTex;
    this.scene.environment = envMap;
    this.scene.environmentIntensity = 0.9;
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0x9ec5f8, 0x2c2440, 1.05);
    this.scene.add(hemi);

    // Primary star sun key light
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.3);
    sun.position.set(600, 420, -900);
    this.scene.add(sun);

    // Cool nebula rim fill
    const rim = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rim.position.set(-500, -250, 700);
    this.scene.add(rim);

    // Subtle warm battle-horizon back-fill
    const warmFill = new THREE.DirectionalLight(0xf97316, 0.45);
    warmFill.position.set(420, -180, 620);
    this.scene.add(warmFill);
  }

  private setupStarfield(): void {
    const count = TUNING.graphics.starCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 3800 + Math.random() * 1400;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const tint = Math.random();
      if (tint < 0.25) color.setHex(0x93c5fd);
      else if (tint < 0.45) color.setHex(0xfde68a);
      else color.setHex(0xf1f5f9);
      const bright = 0.55 + Math.random() * 0.45;
      colors[i * 3] = color.r * bright;
      colors[i * 3 + 1] = color.g * bright;
      colors[i * 3 + 2] = color.b * bright;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 6.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  private setupSpeedDust(): void {
    const count = TUNING.graphics.speedDustCount;
    const geo = new THREE.BoxGeometry(0.11, 0.11, 1.4);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.speedDust = new THREE.InstancedMesh(geo, mat, count);
    this.speedDust.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const p = new THREE.Vector3(
        (Math.random() - 0.5) * 2 * this.dustWrapRadius,
        (Math.random() - 0.5) * 2 * this.dustWrapRadius,
        (Math.random() - 0.5) * 2 * this.dustWrapRadius
      );
      this.dustPositions.push(p);
      _dummy.position.copy(p);
      _dummy.updateMatrix();
      this.speedDust.setMatrixAt(i, _dummy.matrix);
    }
    this.scene.add(this.speedDust);
  }

  private setupDistantPlanet(planetTex?: THREE.Texture): void {
    const group = new THREE.Group();
    group.position.set(-1450, -320, -2450);

    const planetGeo = new THREE.SphereGeometry(620, 42, 32);
    const planetMat = new THREE.MeshStandardMaterial({
      color: planetTex ? 0xffffff : 0x2a4569,
      map: planetTex ?? null,
      roughness: 0.82,
      metalness: 0.05,
    });
    this.planetMesh = new THREE.Mesh(planetGeo, planetMat);
    group.add(this.planetMesh);

    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(644, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        side: THREE.BackSide,
      })
    );
    group.add(atmo);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(780, 1210, 72),
      new THREE.MeshBasicMaterial({
        color: 0xb6c7db,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.28;
    group.add(ring);

    this.scene.add(group);
  }

  private setupAsteroids(): void {
    const count = TUNING.graphics.asteroidCount;
    const geo = new THREE.DodecahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x525b66,
      roughness: 0.9,
      metalness: 0.12,
      flatShading: true,
    });
    this.asteroids = new THREE.InstancedMesh(geo, mat, count);

    for (let i = 0; i < count; i++) {
      // Keep central battle lane open; ring asteroids around perimeter and flanks
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const radius = 380 + Math.random() * 1450;
      const y = (Math.random() - 0.5) * 520;
      const scale = 6 + Math.random() * 24;

      _dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      _dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      _dummy.scale.set(
        scale * (0.7 + Math.random() * 0.6),
        scale * (0.6 + Math.random() * 0.5),
        scale * (0.7 + Math.random() * 0.6)
      );
      _dummy.updateMatrix();
      this.asteroids.setMatrixAt(i, _dummy.matrix);
    }
    this.asteroids.instanceMatrix.needsUpdate = true;
    this.scene.add(this.asteroids);
  }

  /**
   * Adds subtle perimeter orbital nav-buoys framing the fleet engagement corridor.
   */
  private setupFlightTestRings(): void {
    const buoyMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.65,
    });

    const flankCoords: [number, number, number][] = [
      [-420, 65, -220],
      [420, 65, -220],
      [-480, -35, -720],
      [480, -35, -720],
    ];

    flankCoords.forEach(([x, y, z]) => {
      const pylon = new THREE.Mesh(new THREE.OctahedronGeometry(7, 0), buoyMat);
      pylon.position.set(x, y, z);
      this.scene.add(pylon);
    });
  }

  update(dt: number, playerPos: THREE.Vector3, playerVel: THREE.Vector3): void {
    this.planetMesh.rotation.y += dt * 0.004;

    // Wrap speed-dust box around player and stretch streaks along velocity vector
    const r = this.dustWrapRadius;
    const span = r * 2;
    const speed = playerVel.length();
    const stretch = THREE.MathUtils.clamp(1 + speed * 0.045, 1, 14);
    const velDir =
      speed > 1 ? playerVel.clone().divideScalar(speed) : new THREE.Vector3(0, 0, -1);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), velDir);

    for (let i = 0; i < this.dustPositions.length; i++) {
      const p = this.dustPositions[i];
      if (p.x - playerPos.x > r) p.x -= span;
      else if (p.x - playerPos.x < -r) p.x += span;
      if (p.y - playerPos.y > r) p.y -= span;
      else if (p.y - playerPos.y < -r) p.y += span;
      if (p.z - playerPos.z > r) p.z -= span;
      else if (p.z - playerPos.z < -r) p.z += span;

      _dummy.position.copy(p);
      _dummy.quaternion.copy(quat);
      _dummy.scale.set(1, 1, stretch);
      _dummy.updateMatrix();
      this.speedDust.setMatrixAt(i, _dummy.matrix);
    }
    this.speedDust.instanceMatrix.needsUpdate = true;
  }
}
