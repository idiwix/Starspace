import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { LoadedAssets } from './AssetLoader';

export interface ShipVisual {
  root: THREE.Group;
  lod: THREE.LOD;
  engineGlows: THREE.Mesh[];
  muzzleOffsets: THREE.Vector3[];
  shieldShell?: THREE.Mesh;
}

export interface CapitalShipVisual {
  root: THREE.Group;
  shieldBubble: THREE.Mesh;
  turretHardpoints: { pos: THREE.Vector3; normal: THREE.Vector3 }[];
  shieldGenMeshes: THREE.Mesh[];
  shieldGenPositions: THREE.Vector3[];
  reactorMesh?: THREE.Mesh;
  reactorPosition?: THREE.Vector3;
}

export interface MaterialPalette {
  hullPrimary: THREE.MeshStandardMaterial;
  hullSecondary: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  canopy: THREE.MeshStandardMaterial;
  engineCyan: THREE.MeshBasicMaterial;
  // Valkor Dominion enemy palette
  dominionHull: THREE.MeshStandardMaterial;
  dominionDark: THREE.MeshStandardMaterial;
  dominionAccent: THREE.MeshStandardMaterial;
  engineCrimson: THREE.MeshBasicMaterial;
}

/**
 * Shared procedural ship geometry factory with 3-tier LODs and Art Bible PBR
 * materials (albedo + tangent-space normal + roughness maps).
 */
export class ShipFactory {
  readonly materials: MaterialPalette;

  constructor(assets?: LoadedAssets) {
    this.materials = {
      hullPrimary: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: assets?.aegisAlbedo ?? null,
        normalMap: assets?.aegisNormal ?? null,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: assets?.aegisRoughness ?? null,
        roughness: 0.62,
        metalness: 0.42,
      }),
      hullSecondary: new THREE.MeshStandardMaterial({
        color: 0x5c6f85,
        map: assets?.aegisAlbedo ?? null,
        normalMap: assets?.aegisNormal ?? null,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.52,
        metalness: 0.58,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.35,
        metalness: 0.28,
        emissive: 0x451a03,
        emissiveIntensity: 0.35,
      }),
      canopy: new THREE.MeshStandardMaterial({
        color: 0x0d2238,
        roughness: 0.1,
        metalness: 0.9,
        emissive: 0x082236,
        emissiveIntensity: 0.45,
      }),
      engineCyan: new THREE.MeshBasicMaterial({
        color: 0x5eead4,
      }),
      dominionHull: new THREE.MeshStandardMaterial({
        color: 0x9aa6b8,
        map: assets?.dominionAlbedo ?? null,
        normalMap: assets?.dominionNormal ?? null,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: assets?.dominionRoughness ?? null,
        roughness: 0.65,
        metalness: 0.5,
      }),
      dominionDark: new THREE.MeshStandardMaterial({
        color: 0x627084,
        map: assets?.dominionAlbedo ?? null,
        normalMap: assets?.dominionNormal ?? null,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughness: 0.58,
        metalness: 0.55,
      }),
      dominionAccent: new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        roughness: 0.32,
        metalness: 0.25,
        emissive: 0xbe123c,
        emissiveIntensity: 0.95,
      }),
      engineCrimson: new THREE.MeshBasicMaterial({
        color: 0xff5a36,
      }),
    };
  }

  private createShieldShell(radius: number, hex: number): THREE.Mesh {
    return new THREE.Mesh(
      new THREE.SphereGeometry(radius, 14, 10),
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0,
        wireframe: true,
        depthWrite: false,
      })
    );
  }

  /** Aegis Coalition VX-7 "Kestrel" Strike Starfighter (Player & Allied Wingmen) */
  createKestrel(isWingman = false): ShipVisual {
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    const engineGlows: THREE.Mesh[] = [];

    const accentMat = isWingman
      ? new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.3 })
      : this.materials.accent;

    const high = new THREE.Group();
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.9, 6.4), this.materials.hullPrimary);
    fuselage.position.set(0, 0, 0.3);
    high.add(fuselage);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.78, 3.4, 4), this.materials.hullPrimary);
    nose.rotation.x = -Math.PI / 2;
    nose.rotation.y = Math.PI / 4;
    nose.scale.set(1.15, 0.68, 1);
    nose.position.set(0, -0.04, -4.55);
    high.add(nose);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 3.6), accentMat);
    stripe.position.set(0, 0.46, -1.6);
    high.add(stripe);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 2.3), this.materials.canopy);
    canopy.position.set(0, 0.68, -0.7);
    high.add(canopy);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.18, 2.35), this.materials.hullPrimary);
      wing.position.set(side * 2.55, -0.08, 0.95);
      wing.rotation.z = side * -0.09;
      wing.rotation.y = side * 0.16;
      high.add(wing);

      const band = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.21, 2.1), accentMat);
      band.position.set(side * 3.1, -0.1, 0.95);
      band.rotation.z = side * -0.09;
      band.rotation.y = side * 0.16;
      high.add(band);

      const cannonPod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.2, 3.4, 8),
        this.materials.hullSecondary
      );
      cannonPod.rotation.x = Math.PI / 2;
      cannonPod.position.set(side * 4.55, -0.25, -0.2);
      high.add(cannonPod);

      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 2.1), this.materials.hullSecondary);
      fin.position.set(side * 1.15, 0.72, 2.15);
      fin.rotation.z = side * -0.28;
      high.add(fin);

      const nacelle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.54, 2.3, 10),
        this.materials.hullSecondary
      );
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(side * 0.85, -0.05, 2.7);
      high.add(nacelle);

      const glow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.14, 1.35, 10),
        this.materials.engineCyan.clone()
      );
      glow.rotation.x = Math.PI / 2;
      glow.position.set(side * 0.85, -0.05, 4.1);
      high.add(glow);
      engineGlows.push(glow);
    }

    const mid = new THREE.Group();
    const midBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 7.6), this.materials.hullPrimary);
    const midWings = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.22, 2.2), this.materials.hullSecondary);
    midWings.position.set(0, -0.1, 0.8);
    const midGlow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.8), this.materials.engineCyan);
    midGlow.position.set(0, 0, 4.1);
    mid.add(midBody, midWings, midGlow);

    const far = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7.5, 4), this.materials.hullPrimary);
    far.rotation.x = -Math.PI / 2;

    lod.addLevel(high, 0);
    lod.addLevel(mid, TUNING.graphics.lodNearDist);
    lod.addLevel(far, TUNING.graphics.lodMidDist);
    root.add(lod);

    const shieldShell = this.createShieldShell(5.2, 0x38bdf8);
    root.add(shieldShell);

    return {
      root,
      lod,
      engineGlows,
      shieldShell,
      muzzleOffsets: [
        new THREE.Vector3(-4.55, -0.25, -2.0),
        new THREE.Vector3(4.55, -0.25, -2.0),
      ],
    };
  }

  /** Valkor Dominion DR-4 "Jackal" Space Superiority Fighter */
  createJackal(): ShipVisual {
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    const engineGlows: THREE.Mesh[] = [];

    const high = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.05, 5.8), this.materials.dominionHull);
    high.add(core);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.8, 4), this.materials.dominionDark);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0, -4.2);
    high.add(nose);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.5), this.materials.dominionAccent);
    visor.position.set(0, 0.52, -1.1);
    high.add(visor);

    // Twin angled armored wing blades
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.28, 1.6), this.materials.dominionDark);
      pylon.position.set(side * 1.9, 0, 0.4);
      high.add(pylon);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 4.4), this.materials.dominionHull);
      blade.position.set(side * 3.3, 0, 0.3);
      blade.rotation.z = side * 0.24;
      high.add(blade);

      const accent = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 3.4), this.materials.dominionAccent);
      accent.position.set(side * 3.32, 0, 0.2);
      high.add(accent);

      const glow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.2, 1.2, 8),
        this.materials.engineCrimson.clone()
      );
      glow.rotation.x = Math.PI / 2;
      glow.position.set(side * 0.7, 0, 3.4);
      high.add(glow);
      engineGlows.push(glow);
    }

    const mid = new THREE.Group();
    mid.add(
      new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 6.8), this.materials.dominionHull),
      new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 2.8), this.materials.dominionDark)
    );
    const far = new THREE.Mesh(new THREE.OctahedronGeometry(3.4, 0), this.materials.dominionAccent);

    lod.addLevel(high, 0);
    lod.addLevel(mid, TUNING.graphics.lodNearDist);
    lod.addLevel(far, TUNING.graphics.lodMidDist);
    root.add(lod);

    const shieldShell = this.createShieldShell(4.9, 0xfb7185);
    root.add(shieldShell);

    return {
      root,
      lod,
      engineGlows,
      shieldShell,
      muzzleOffsets: [
        new THREE.Vector3(-3.3, 0, -2.0),
        new THREE.Vector3(3.3, 0, -2.0),
      ],
    };
  }

  /** Valkor Dominion DR-9 "Viper" High-Speed Interceptor */
  createViper(): ShipVisual {
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    const engineGlows: THREE.Mesh[] = [];

    const high = new THREE.Group();
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.95, 7.6, 3), this.materials.dominionDark);
    spine.rotation.x = -Math.PI / 2;
    spine.scale.set(1.2, 0.6, 1);
    high.add(spine);

    for (const side of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.35, 6.2), this.materials.dominionHull);
      prong.position.set(side * 2.15, -0.05, -0.8);
      prong.rotation.y = side * -0.14;
      high.add(prong);

      const strut = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 1.6), this.materials.dominionAccent);
      strut.position.set(side * 1.15, 0, 0.8);
      high.add(strut);
    }

    const glow = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 2.2, 8),
      this.materials.engineCrimson.clone()
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.set(0, 0, 4.3);
    high.add(glow);
    engineGlows.push(glow);

    const mid = new THREE.Mesh(new THREE.ConeGeometry(2.4, 7.2, 3), this.materials.dominionHull);
    mid.rotation.x = -Math.PI / 2;
    const far = new THREE.Mesh(new THREE.TetrahedronGeometry(2.8), this.materials.dominionAccent);

    lod.addLevel(high, 0);
    lod.addLevel(mid, TUNING.graphics.lodNearDist);
    lod.addLevel(far, TUNING.graphics.lodMidDist);
    root.add(lod);

    const shieldShell = this.createShieldShell(4.2, 0xfb7185);
    root.add(shieldShell);

    return {
      root,
      lod,
      engineGlows,
      shieldShell,
      muzzleOffsets: [
        new THREE.Vector3(-2.3, 0, -3.5),
        new THREE.Vector3(2.3, 0, -3.5),
      ],
    };
  }

  /** Valkor Dominion DR-6 "Anvil" Heavy Anti-Capital Bomber */
  createAnvil(): ShipVisual {
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    const engineGlows: THREE.Mesh[] = [];

    const high = new THREE.Group();
    // Twin heavy armored pods joined by central bridge
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.1, 3.6), this.materials.dominionDark);
    high.add(bridge);

    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(
        new THREE.CylinderGeometry(1.35, 1.5, 8.2, 8),
        this.materials.dominionHull
      );
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * 2.35, 0, 0.2);
      high.add(pod);

      const bayStripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.55, 5.2),
        this.materials.accent
      );
      bayStripe.position.set(side * 2.35, 1.38, -0.4);
      high.add(bayStripe);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 4.2), this.materials.dominionDark);
      wing.position.set(side * 4.4, -0.2, 1.2);
      wing.rotation.z = side * -0.2;
      high.add(wing);

      const glow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.45, 1.6, 8),
        this.materials.engineCrimson.clone()
      );
      glow.rotation.x = Math.PI / 2;
      glow.position.set(side * 2.35, 0, 4.8);
      high.add(glow);
      engineGlows.push(glow);
    }

    const mid = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.4, 8.4), this.materials.dominionHull);
    const far = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.2, 7.0), this.materials.accent);

    lod.addLevel(high, 0);
    lod.addLevel(mid, TUNING.graphics.lodNearDist);
    lod.addLevel(far, TUNING.graphics.lodMidDist);
    root.add(lod);

    const shieldShell = this.createShieldShell(6.8, 0xf97316);
    root.add(shieldShell);

    return {
      root,
      lod,
      engineGlows,
      shieldShell,
      muzzleOffsets: [
        new THREE.Vector3(-2.35, -0.8, -4.1),
        new THREE.Vector3(2.35, -0.8, -4.1),
      ],
    };
  }

  /** Capital-ship point-defense turret visual */
  createTurretVisual(faction: 'ally' | 'enemy'): {
    base: THREE.Group;
    head: THREE.Group;
  } {
    const base = new THREE.Group();
    const head = new THREE.Group();

    const hullMat = faction === 'ally' ? this.materials.hullSecondary : this.materials.dominionDark;
    const accentMat = faction === 'ally' ? this.materials.accent : this.materials.dominionAccent;

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.1, 2.2, 8), hullMat);
    pedestal.position.y = 1.1;
    base.add(pedestal);

    head.position.y = 2.4;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.1, 4.2), accentMat);
    head.add(housing);

    for (const side of [-0.9, 0.9]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 6.2, 6), hullMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(side, 0.2, -4.2);
      head.add(barrel);
    }

    base.add(head);
    return { base, head };
  }

  /** Aegis Coalition Flagship: ACS "Solstice" Carrier-Cruiser */
  createAlliedFlagship(): CapitalShipVisual {
    const root = new THREE.Group();

    // Main twin-deck carrier spine
    const spine = new THREE.Mesh(new THREE.BoxGeometry(46, 26, 250), this.materials.hullPrimary);
    root.add(spine);

    // Armored flight deck wings
    const deck = new THREE.Mesh(new THREE.BoxGeometry(92, 10, 165), this.materials.hullSecondary);
    deck.position.set(0, 4, 15);
    root.add(deck);

    // Forward prow wedge
    const prow = new THREE.Mesh(new THREE.ConeGeometry(34, 68, 4), this.materials.hullPrimary);
    prow.rotation.x = -Math.PI / 2;
    prow.rotation.y = Math.PI / 4;
    prow.scale.set(1.2, 0.6, 1);
    prow.position.set(0, 0, -155);
    root.add(prow);

    // Dorsal command bridge tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(22, 34, 42), this.materials.hullSecondary);
    tower.position.set(0, 28, 48);
    root.add(tower);

    const bridgeStrip = new THREE.Mesh(new THREE.BoxGeometry(24, 3.2, 8), this.materials.engineCyan);
    bridgeStrip.position.set(0, 38, 28);
    root.add(bridgeStrip);

    // Amber tactical stripes along hull
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, 180), this.materials.accent);
      stripe.position.set(side * 24, 13.5, -10);
      root.add(stripe);

      // Hangar bay glow
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9, 44), this.materials.engineCyan);
      hangar.position.set(side * 46.5, 4, -5);
      root.add(hangar);
    }

    // Main ion drive array (rear +Z)
    for (const x of [-18, 0, 18]) {
      const thruster = new THREE.Mesh(
        new THREE.CylinderGeometry(8.5, 10.5, 16, 12),
        this.materials.engineCyan
      );
      thruster.rotation.x = Math.PI / 2;
      thruster.position.set(x, 0, 132);
      root.add(thruster);
    }

    const shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(162, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.04,
        wireframe: true,
        depthWrite: false,
      })
    );
    shieldBubble.scale.set(0.55, 0.35, 1.05);
    root.add(shieldBubble);

    const turretHardpoints = [
      { pos: new THREE.Vector3(-34, 11, -45), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(34, 11, -45), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(-36, 11, 40), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(36, 11, 40), normal: new THREE.Vector3(0, 1, 0) },
    ];

    return {
      root,
      shieldBubble,
      turretHardpoints,
      shieldGenMeshes: [],
      shieldGenPositions: [],
    };
  }

  /** Valkor Dominion Flagship: VDS "Dreadspire" Dreadnought with Shield Generators & Reactor */
  createEnemyDreadnought(): CapitalShipVisual {
    const root = new THREE.Group();

    // Massive dark wedge-citadel hull
    const mainHull = new THREE.Mesh(
      new THREE.BoxGeometry(64, 34, 290),
      this.materials.dominionHull
    );
    root.add(mainHull);

    // Tapered armored spearhead prow
    const prow = new THREE.Mesh(new THREE.ConeGeometry(48, 105, 4), this.materials.dominionDark);
    prow.rotation.x = -Math.PI / 2;
    prow.rotation.y = Math.PI / 4;
    prow.scale.set(1.25, 0.52, 1);
    prow.position.set(0, -2, -195);
    root.add(prow);

    // Side armored broadside sponsons
    for (const side of [-1, 1]) {
      const sponson = new THREE.Mesh(
        new THREE.BoxGeometry(28, 22, 210),
        this.materials.dominionDark
      );
      sponson.position.set(side * 44, -2, 18);
      root.add(sponson);

      const plasmaVent = new THREE.Mesh(
        new THREE.BoxGeometry(3, 5, 175),
        this.materials.dominionAccent
      );
      plasmaVent.position.set(side * 59, 0, 12);
      root.add(plasmaVent);
    }

    // Citadel bridge spire
    const citadel = new THREE.Mesh(new THREE.BoxGeometry(34, 48, 56), this.materials.dominionDark);
    citadel.position.set(0, 38, 65);
    root.add(citadel);

    const bridgeEye = new THREE.Mesh(
      new THREE.BoxGeometry(28, 4.5, 6),
      this.materials.engineCrimson
    );
    bridgeEye.position.set(0, 52, 36);
    root.add(bridgeEye);

    // Rear plasma engine bank
    for (const x of [-28, -10, 10, 28]) {
      const eng = new THREE.Mesh(
        new THREE.CylinderGeometry(8, 10, 18, 10),
        this.materials.engineCrimson
      );
      eng.rotation.x = Math.PI / 2;
      eng.position.set(x, -2, 152);
      root.add(eng);
    }

    // Two destructible Shield Generator Domes (Dorsal Port & Starboard Towers)
    const shieldGenPositions = [
      new THREE.Vector3(-28, 32, -25),
      new THREE.Vector3(28, 32, -25),
    ];
    const shieldGenMeshes: THREE.Mesh[] = [];
    for (const pos of shieldGenPositions) {
      const dome = new THREE.Mesh(
        new THREE.OctahedronGeometry(14, 1),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.9,
          roughness: 0.25,
          metalness: 0.5,
        })
      );
      dome.position.copy(pos);
      root.add(dome);
      shieldGenMeshes.push(dome);
    }

    // Destructible Recessed Reactor Core (ventral/mid-deck glowing core)
    const reactorPosition = new THREE.Vector3(0, 21, -92);
    const reactorMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(16, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf97316,
        emissiveIntensity: 1.2,
        roughness: 0.2,
        metalness: 0.3,
      })
    );
    reactorMesh.position.copy(reactorPosition);
    root.add(reactorMesh);

    // Protective shield dome shell (fades out once both Shield Generators are destroyed)
    const shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(215, 28, 18),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.08,
        wireframe: true,
        depthWrite: false,
      })
    );
    shieldBubble.scale.set(0.55, 0.36, 1.05);
    root.add(shieldBubble);

    const turretHardpoints = [
      { pos: new THREE.Vector3(-44, 12, -65), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(44, 12, -65), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(-48, 12, 20), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(48, 12, 20), normal: new THREE.Vector3(0, 1, 0) },
      { pos: new THREE.Vector3(-34, -18, -40), normal: new THREE.Vector3(0, -1, 0) },
      { pos: new THREE.Vector3(34, -18, -40), normal: new THREE.Vector3(0, -1, 0) },
    ];

    return {
      root,
      shieldBubble,
      turretHardpoints,
      shieldGenMeshes,
      shieldGenPositions,
      reactorMesh,
      reactorPosition,
    };
  }
}
