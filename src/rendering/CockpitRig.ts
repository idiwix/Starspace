import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { FlightModel } from '../flight/FlightModel';
import type { PowerSystem } from '../flight/PowerSystem';
import type { LoadedAssets } from './AssetLoader';

export interface RadarBlip {
  x: number;
  y: number;
  z: number;
  kind: 'ally' | 'enemy' | 'capital' | 'objective' | 'landmark';
  selected?: boolean;
}

/**
 * First-person 3D starfighter cockpit mounted inside the player VX-7 Kestrel.
 * Uses Art Bible PBR console panel textures, animated stick & throttle,
 * and working diegetic MFD instruments + live 3D-projected forward radar.
 */
export class CockpitRig {
  readonly group = new THREE.Group();

  private readonly stickPivot = new THREE.Group();
  private readonly throttleLever: THREE.Mesh;

  // Diegetic MFD canvases
  private readonly leftCanvas: HTMLCanvasElement;
  private readonly leftCtx: CanvasRenderingContext2D;
  private readonly leftTex: THREE.CanvasTexture;

  private readonly centerCanvas: HTMLCanvasElement;
  private readonly centerCtx: CanvasRenderingContext2D;
  private readonly centerTex: THREE.CanvasTexture;

  private readonly rightCanvas: HTMLCanvasElement;
  private readonly rightCtx: CanvasRenderingContext2D;
  private readonly rightTex: THREE.CanvasTexture;

  private mfdTimer = 0;

  constructor(assets?: LoadedAssets) {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x263140,
      map: assets?.cockpitAlbedo ?? null,
      normalMap: assets?.cockpitNormal ?? null,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.55,
      metalness: 0.62,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x3b4756,
      map: assets?.cockpitAlbedo ?? null,
      normalMap: assets?.cockpitNormal ?? null,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.62,
      metalness: 0.5,
    });
    const accentGlowMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
    });

    // Anchor cockpit around pilot eye offset
    const eye = TUNING.camera.cockpitOffset;
    this.group.position.set(eye.x, eye.y, eye.z);

    // Glare shield & lower dashboard
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.36, 0.72), darkTrimMat);
    dash.position.set(0, -0.58, -0.98);
    dash.rotation.x = 0.14;
    this.group.add(dash);

    // Side consoles
    for (const side of [-1, 1]) {
      const sideConsole = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 1.35), frameMat);
      sideConsole.position.set(side * 0.76, -0.56, -0.45);
      this.group.add(sideConsole);

      // Angled front canopy struts (Squadrons-inspired armored visibility)
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.32, 0.065), frameMat);
      strut.position.set(side * 0.64, 0.16, -0.82);
      strut.rotation.z = side * 0.25;
      strut.rotation.x = -0.38;
      this.group.add(strut);

      // Upper canopy side rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 1.35), frameMat);
      rail.position.set(side * 0.48, 0.66, -0.18);
      this.group.add(rail);

      // Subtle cockpit rim accent strips
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.85), accentGlowMat);
      strip.position.set(side * 0.61, -0.36, -0.55);
      this.group.add(strip);
    }

    // Overhead canopy arch bow
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.06, 0.08), frameMat);
    topArch.position.set(0, 0.66, -0.78);
    this.group.add(topArch);

    // Outer nose hood visible through canopy bottom
    const noseHood = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.12, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.4 })
    );
    noseHood.position.set(0, -0.66, -2.35);
    noseHood.rotation.x = 0.06;
    this.group.add(noseHood);

    // Left throttle lever
    this.throttleLever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.16), frameMat);
    this.throttleLever.position.set(-0.68, -0.38, -0.52);
    this.group.add(this.throttleLever);

    // Center-lower animated flight stick (tucked below MFD sightlines)
    this.stickPivot.position.set(0.0, -0.74, -0.58);
    const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.2, 8), frameMat);
    stickShaft.position.y = 0.1;
    const stickGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.065), darkTrimMat);
    stickGrip.position.y = 0.21;
    this.stickPivot.add(stickShaft, stickGrip);
    this.group.add(this.stickPivot);

    // --- Three Live Diegetic MFD Displays ---
    this.leftCanvas = document.createElement('canvas');
    this.leftCanvas.width = 256;
    this.leftCanvas.height = 192;
    this.leftCtx = this.leftCanvas.getContext('2d')!;
    this.leftTex = new THREE.CanvasTexture(this.leftCanvas);

    this.centerCanvas = document.createElement('canvas');
    this.centerCanvas.width = 256;
    this.centerCanvas.height = 256;
    this.centerCtx = this.centerCanvas.getContext('2d')!;
    this.centerTex = new THREE.CanvasTexture(this.centerCanvas);

    this.rightCanvas = document.createElement('canvas');
    this.rightCanvas.width = 256;
    this.rightCanvas.height = 192;
    this.rightCtx = this.rightCanvas.getContext('2d')!;
    this.rightTex = new THREE.CanvasTexture(this.rightCanvas);

    const makeScreen = (tex: THREE.CanvasTexture, w: number, h: number) =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: tex, transparent: false })
      );

    // Left MFD: Flight & Power Telemetry
    const leftScreen = makeScreen(this.leftTex, 0.35, 0.25);
    leftScreen.position.set(-0.42, -0.28, -0.8);
    leftScreen.rotation.set(-0.24, 0.22, 0);
    this.group.add(leftScreen);

    // Center MFD: Holographic Forward Radar
    const centerScreen = makeScreen(this.centerTex, 0.3, 0.3);
    centerScreen.position.set(0, -0.27, -0.84);
    centerScreen.rotation.x = -0.24;
    this.group.add(centerScreen);

    // Right MFD: Shields, Hull & Weapon Heat
    const rightScreen = makeScreen(this.rightTex, 0.35, 0.25);
    rightScreen.position.set(0.42, -0.28, -0.8);
    rightScreen.rotation.set(-0.24, -0.22, 0);
    this.group.add(rightScreen);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  update(
    dt: number,
    flight: FlightModel,
    power: PowerSystem,
    status: { shieldPct: number; hullPct: number; heatPct: number; missiles: number },
    blips: RadarBlip[]
  ): void {
    if (!this.group.visible) return;

    // Animate flight stick & throttle lever
    this.stickPivot.rotation.x = THREE.MathUtils.clamp(-flight.pitchVel * 0.22, -0.35, 0.35);
    this.stickPivot.rotation.z = THREE.MathUtils.clamp(flight.rollVel * 0.16, -0.38, 0.38);
    this.throttleLever.position.z = -0.38 - flight.throttle * 0.32;

    // Throttle MFD canvas redraws to ~20 Hz for 60 fps efficiency
    this.mfdTimer += dt;
    if (this.mfdTimer < 0.05) return;
    this.mfdTimer = 0;

    this.drawLeftMFD(flight, power);
    this.drawCenterRadar(flight, blips);
    this.drawRightMFD(status);
  }

  private drawLeftMFD(flight: FlightModel, power: PowerSystem): void {
    const ctx = this.leftCtx;
    ctx.fillStyle = '#06111e';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#1e5866';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 184);

    ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`SPD ${Math.round(flight.speed).toString().padStart(3, '0')} M/S`, 16, 32);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px monospace';
    ctx.fillText(`THR ${Math.round(flight.throttle * 100)}%`, 16, 56);
    ctx.fillStyle = flight.isDrifting ? '#fbbf24' : flight.isBoosting ? '#38bdf8' : '#475569';
    ctx.fillText(flight.isDrifting ? 'DRIFT ACTIVE' : flight.isBoosting ? 'BOOST ENGAGED' : 'NOMINAL', 112, 56);

    // Boost bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 68, 224, 14);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(16, 68, 224 * (flight.boostEnergy / TUNING.flight.boostMaxEnergy), 14);

    // Power distribution bars
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`PWR: ${power.preset.toUpperCase()}`, 16, 108);

    const rows: [string, number, string][] = [
      ['ENG', power.engines, '#fbbf24'],
      ['WPN', power.weapons, '#fb7185'],
      ['SHD', power.shields, '#60a5fa'],
    ];
    rows.forEach(([label, pips, col], i) => {
      const y = 122 + i * 21;
      ctx.fillStyle = col;
      ctx.fillText(label, 16, y + 11);
      for (let p = 0; p < 8; p++) {
        ctx.fillStyle = p < pips ? col : '#1e293b';
        ctx.fillRect(58 + p * 22, y, 18, 12);
      }
    });

    this.leftTex.needsUpdate = true;
  }

  private drawCenterRadar(flight: FlightModel, blips: RadarBlip[]): void {
    const ctx = this.centerCtx;
    const cx = 128;
    const cy = 128;
    const r = 108;

    ctx.fillStyle = '#040d18';
    ctx.fillRect(0, 0, 256, 256);

    // Concentric rings
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
    ctx.lineWidth = 2;
    for (const frac of [1, 0.66, 0.33]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.2)';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Project world blips into ship local coordinates
    const invQuat = flight.quaternion.clone().invert();
    const rel = new THREE.Vector3();
    const range = TUNING.targeting.radarRange;

    for (const b of blips) {
      rel.set(b.x - flight.position.x, b.y - flight.position.y, b.z - flight.position.z);
      const dist = rel.length();
      if (dist > range * 1.4) continue;
      rel.applyQuaternion(invQuat);

      // Forward-centered radar (Squadrons style):
      // center = straight ahead (-Z), outer edge = behind (+Z)
      const norm = rel.clone().normalize();
      const angleFromFront = Math.acos(THREE.MathUtils.clamp(-norm.z, -1, 1)); // 0..PI
      const radial = (angleFromFront / Math.PI) * r;
      const xyLen = Math.hypot(norm.x, norm.y);
      const px = cx + (xyLen > 0.001 ? (norm.x / xyLen) * radial : 0);
      const py = cy - (xyLen > 0.001 ? (norm.y / xyLen) * radial : 0);

      ctx.fillStyle =
        b.kind === 'enemy'
          ? '#fb7185'
          : b.kind === 'capital'
            ? '#f97316'
            : b.kind === 'ally'
              ? '#4ade80'
              : b.kind === 'objective'
                ? '#fbbf24'
                : '#38bdf8';

      const size = b.kind === 'capital' ? 6 : b.selected ? 5 : 3.5;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();

      if (b.selected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(px - 8, py - 8, 16, 16);
      }
    }

    this.centerTex.needsUpdate = true;
  }

  private drawRightMFD(status: {
    shieldPct: number;
    hullPct: number;
    heatPct: number;
    missiles: number;
  }): void {
    const ctx = this.rightCtx;
    ctx.fillStyle = '#06111e';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#1e5866';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 184);

    ctx.fillStyle = '#60a5fa';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`SHIELD ${Math.round(status.shieldPct * 100)}%`, 16, 32);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 40, 224, 14);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(16, 40, 224 * status.shieldPct, 14);

    ctx.fillStyle = '#4ade80';
    ctx.fillText(`HULL   ${Math.round(status.hullPct * 100)}%`, 16, 82);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 90, 224, 14);
    ctx.fillStyle = status.hullPct < 0.35 ? '#fb7185' : '#4ade80';
    ctx.fillRect(16, 90, 224 * status.hullPct, 14);

    ctx.fillStyle = '#fb923c';
    ctx.fillText(`WPN HEAT ${Math.round(status.heatPct * 100)}%`, 16, 132);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 140, 224, 12);
    ctx.fillStyle = status.heatPct > 0.85 ? '#ef4444' : '#f97316';
    ctx.fillRect(16, 140, 224 * status.heatPct, 12);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`ORDNANCE: ${status.missiles} MSL`, 16, 176);

    this.rightTex.needsUpdate = true;
  }
}
