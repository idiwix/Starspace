import * as THREE from 'three';
import { TUNING } from '../config/tuning';

export interface ShipVisual {
  root: THREE.Group;
  lod: THREE.LOD;
  engineGlows: THREE.Mesh[];
  muzzleOffsets: THREE.Vector3[];
}

export interface MaterialPalette {
  hullPrimary: THREE.MeshStandardMaterial;
  hullSecondary: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  canopy: THREE.MeshStandardMaterial;
  engineCyan: THREE.MeshBasicMaterial;
  engineCrimson: THREE.MeshBasicMaterial;
}

/**
 * Shared procedural ship geometry factory with 3-tier LODs.
 * Milestone 5 upgrades these materials with generated PBR maps and normal/roughness detail.
 */
export class ShipFactory {
  readonly materials: MaterialPalette;

  constructor() {
    this.materials = {
      hullPrimary: new THREE.MeshStandardMaterial({
        color: 0xd8e0ea,
        roughness: 0.42,
        metalness: 0.45,
      }),
      hullSecondary: new THREE.MeshStandardMaterial({
        color: 0x3b4859,
        roughness: 0.55,
        metalness: 0.65,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.35,
        metalness: 0.25,
      }),
      canopy: new THREE.MeshStandardMaterial({
        color: 0x0d2238,
        roughness: 0.12,
        metalness: 0.85,
        emissive: 0x082236,
        emissiveIntensity: 0.4,
      }),
      engineCyan: new THREE.MeshBasicMaterial({
        color: 0x5eead4,
      }),
      engineCrimson: new THREE.MeshBasicMaterial({
        color: 0xff5a36,
      }),
    };
  }

  /**
   * Builds the Aegis Coalition VX-7 "Kestrel" Strike Starfighter (Player & Wingmen).
   * Forward faces -Z in local space.
   */
  createKestrel(isWingman = false): ShipVisual {
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    const engineGlows: THREE.Mesh[] = [];

    const accentMat = isWingman
      ? new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.3 })
      : this.materials.accent;

    // --- LOD 0: High-detail mesh ---
    const high = new THREE.Group();

    // Central fuselage spine
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.9, 6.4), this.materials.hullPrimary);
    fuselage.position.set(0, 0, 0.3);
    high.add(fuselage);

    // Tapered nose cone
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.78, 3.4, 4), this.materials.hullPrimary);
    nose.rotation.x = -Math.PI / 2;
    nose.rotation.y = Math.PI / 4;
    nose.scale.set(1.15, 0.68, 1);
    nose.position.set(0, -0.04, -4.55);
    high.add(nose);

    // Nose tactical accent stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 3.6), accentMat);
    stripe.position.set(0, 0.46, -1.6);
    high.add(stripe);

    // Armored canopy bubble
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 2.3), this.materials.canopy);
    canopy.position.set(0, 0.68, -0.7);
    high.add(canopy);

    // Swept dual wings + wingtip pods
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.18, 2.35), this.materials.hullPrimary);
      wing.position.set(side * 2.55, -0.08, 0.95);
      wing.rotation.z = side * -0.09;
      wing.rotation.y = side * 0.16;
      high.add(wing);

      // Wing accent band
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.21, 2.1), accentMat);
      band.position.set(side * 3.1, -0.1, 0.95);
      band.rotation.z = side * -0.09;
      band.rotation.y = side * 0.16;
      high.add(band);

      // Wingtip laser cannon nacelle
      const cannonPod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.2, 3.4, 8),
        this.materials.hullSecondary
      );
      cannonPod.rotation.x = Math.PI / 2;
      cannonPod.position.set(side * 4.55, -0.25, -0.2);
      high.add(cannonPod);

      // Cantilevered dorsal stabilizer fin
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 2.1), this.materials.hullSecondary);
      fin.position.set(side * 1.15, 0.72, 2.15);
      fin.rotation.z = side * -0.28;
      high.add(fin);

      // Twin ion thruster housings + glowing cores
      const nacelle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.54, 2.3, 10),
        this.materials.hullSecondary
      );
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(side * 0.85, -0.05, 2.7);
      high.add(nacelle);

      const glowMat = this.materials.engineCyan.clone();
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.14, 1.35, 10), glowMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(side * 0.85, -0.05, 4.1);
      high.add(glow);
      engineGlows.push(glow);
    }

    // --- LOD 1: Mid-range simplified silhouette ---
    const mid = new THREE.Group();
    const midBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 7.6), this.materials.hullPrimary);
    const midWings = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.22, 2.2), this.materials.hullSecondary);
    midWings.position.set(0, -0.1, 0.8);
    const midGlow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.8), this.materials.engineCyan);
    midGlow.position.set(0, 0, 4.1);
    mid.add(midBody, midWings, midGlow);

    // --- LOD 2: Far chevron ---
    const far = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7.5, 4), this.materials.hullPrimary);
    far.rotation.x = -Math.PI / 2;

    lod.addLevel(high, 0);
    lod.addLevel(mid, TUNING.graphics.lodNearDist);
    lod.addLevel(far, TUNING.graphics.lodMidDist);
    root.add(lod);

    return {
      root,
      lod,
      engineGlows,
      muzzleOffsets: [
        new THREE.Vector3(-4.55, -0.25, -2.0),
        new THREE.Vector3(4.55, -0.25, -2.0),
      ],
    };
  }
}
