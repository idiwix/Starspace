import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { RadarBlip } from './CockpitRig';

const _dummy = new THREE.Object3D();

/**
 * Manages the Three.js scene lighting, starfield, instanced speed-dust particles,
 * instanced asteroid belt, distant planet, and flight-test spatial landmarks.
 */
export class SceneManager {
  readonly scene: THREE.Scene;
  readonly landmarks: RadarBlip[] = [];

  private speedDust!: THREE.InstancedMesh;
  private dustPositions: THREE.Vector3[] = [];
  private dustWrapRadius = 110;

  private asteroids!: THREE.InstancedMesh;
  private planetMesh!: THREE.Mesh;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060d);
    this.scene.fog = new THREE.FogExp2(0x040814, 0.00014);

    this.setupLighting();
    this.setupStarfield();
    this.setupSpeedDust();
    this.setupDistantPlanet();
    this.setupAsteroids();
    this.setupFlightTestRings();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0x88b4e8, 0x1a1426, 0.72);
    this.scene.add(hemi);

    // Primary star sun key light
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(600, 420, -900);
    this.scene.add(sun);

    // Cool nebula rim fill
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rim.position.set(-500, -250, 700);
    this.scene.add(rim);
  }

  private setupStarfield(): void {
    const count = TUNING.graphics.starCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Uniform distribution on distant sphere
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
      opacity: 0.9,
      sizeAttenuation: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  /**
   * Instanced space dust streaks wrapping around the player camera so speed,
   * boost surges, and drift side-slip are immediately visceral.
   */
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

  private setupDistantPlanet(): void {
    const group = new THREE.Group();
    group.position.set(-1450, -320, -2450);

    const planetGeo = new THREE.SphereGeometry(620, 36, 28);
    const planetMat = new THREE.MeshStandardMaterial({
      color: 0x2a4569,
      roughness: 0.88,
      metalness: 0.08,
    });
    this.planetMesh = new THREE.Mesh(planetGeo, planetMat);
    group.add(this.planetMesh);

    // Atmosphere glow shell
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(642, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
      })
    );
    group.add(atmo);

    // Planetary ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(780, 1180, 64),
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.24,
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
   * Adds navigational rings and an orbital relay station in the sector so the player
   * has strong spatial scale references for testing boost, drift, and rolls.
   */
  private setupFlightTestRings(): void {
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.6,
    });

    const ringCoords: [number, number, number][] = [
      [0, 18, 60],
      [35, 34, -95],
      [-55, 12, -260],
      [20, -10, -440],
      [140, 48, -320],
    ];

    ringCoords.forEach(([x, y, z], idx) => {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(22, 0.85, 8, 28), ringMat);
      torus.position.set(x, y, z);
      torus.rotation.y = idx * 0.25;
      this.scene.add(torus);
      this.landmarks.push({ x, y, z, kind: 'landmark' });
    });

    // Orbital Relay Beacon landmark at center-north
    const station = new THREE.Group();
    station.position.set(0, 65, -620);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.7 });
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(8, 11, 110, 12), coreMat);
    const habRing = new THREE.Mesh(new THREE.TorusGeometry(42, 4.5, 10, 32), coreMat);
    habRing.rotation.x = Math.PI / 2;
    const beaconGlow = new THREE.Mesh(
      new THREE.SphereGeometry(9, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    beaconGlow.position.y = 60;
    station.add(spine, habRing, beaconGlow);
    this.scene.add(station);
    this.landmarks.push({ x: 0, y: 65, z: -620, kind: 'objective' });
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
