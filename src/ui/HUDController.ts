import * as THREE from 'three';
import { TUNING, type CameraMode } from '../config/tuning';
import type { FlightModel } from '../flight/FlightModel';
import type { PowerSystem } from '../flight/PowerSystem';
import type { ControlState } from '../input/InputManager';
import type { RadarBlip } from '../rendering/CockpitRig';

const _rel = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();

/**
 * Manages the tactical flight HUD: reticle, virtual mouse stick cursor,
 * speed/throttle/boost bars, power pip readout, forward-centered radar, and FPS.
 */
export class HUDController {
  private readonly speedEl: HTMLElement;
  private readonly throttleTextEl: HTMLElement;
  private readonly throttleBarEl: HTMLElement;
  private readonly boostBarEl: HTMLElement;
  private readonly cameraTagEl: HTMLElement;
  private readonly driftBadgeEl: HTMLElement;
  private readonly boostBadgeEl: HTMLElement;
  private readonly powerPresetEl: HTMLElement;
  private readonly engPipsEl: HTMLElement;
  private readonly wpnPipsEl: HTMLElement;
  private readonly shdPipsEl: HTMLElement;
  private readonly mouseCursorEl: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly radarCanvas: HTMLCanvasElement;
  private readonly radarCtx: CanvasRenderingContext2D;

  private radarTimer = 0;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="hud-panel hud-controls-hint">
        <strong>FLIGHT CONTROLS</strong><br/>
        Mouse / Arrows: Pitch &amp; Yaw (R: Center)<br/>
        A/D or Q/E: Roll &middot; W/S: Throttle<br/>
        Shift: Boost &middot; Space/C: Drift<br/>
        1/2/3/4: Power &middot; V: Cockpit/Chase
      </div>

      <div class="hud-panel hud-top-bar">
        <span class="hud-badge">VX-7 KESTREL</span>
        <span class="hud-camera-tag" id="hud-camera-tag">COCKPIT</span>
        <span class="hud-drift-badge" id="hud-boost-badge">BOOST</span>
        <span class="hud-drift-badge" id="hud-drift-badge">DRIFT</span>
      </div>

      <div class="hud-panel hud-fps-counter" id="hud-fps">60 FPS</div>

      <div class="hud-reticle">
        <div class="hud-reticle-ring"></div>
        <div class="hud-reticle-dot"></div>
      </div>
      <div class="hud-mouse-cursor" id="hud-mouse-cursor"></div>

      <div class="hud-bottom-center">
        <div class="hud-panel hud-telemetry-block">
          <div class="hud-metric-row">
            <span>SPEED</span>
            <span class="hud-metric-value" id="hud-speed">0 M/S</span>
          </div>
          <div class="hud-metric-row">
            <span>THROTTLE</span>
            <span id="hud-throttle-text">45%</span>
          </div>
          <div class="hud-bar-track"><div class="hud-bar-fill throttle" id="hud-throttle-bar"></div></div>
          <div class="hud-metric-row">
            <span>BOOST CAP</span>
            <span>SHIFT</span>
          </div>
          <div class="hud-bar-track"><div class="hud-bar-fill boost" id="hud-boost-bar"></div></div>
        </div>

        <div class="hud-panel hud-radar-wrap">
          <canvas class="hud-radar-canvas" id="hud-radar" width="128" height="128"></canvas>
        </div>

        <div class="hud-panel hud-power-panel">
          <div class="hud-power-title">
            <span>REACTOR</span>
            <span id="hud-power-preset">BALANCED</span>
          </div>
          <div class="hud-power-row">
            <span class="hud-power-label eng">ENG</span>
            <div class="hud-pips" id="hud-pips-eng"></div>
          </div>
          <div class="hud-power-row">
            <span class="hud-power-label wpn">WPN</span>
            <div class="hud-pips" id="hud-pips-wpn"></div>
          </div>
          <div class="hud-power-row">
            <span class="hud-power-label shd">SHD</span>
            <div class="hud-pips" id="hud-pips-shd"></div>
          </div>
        </div>
      </div>
    `;

    this.speedEl = root.querySelector('#hud-speed')!;
    this.throttleTextEl = root.querySelector('#hud-throttle-text')!;
    this.throttleBarEl = root.querySelector('#hud-throttle-bar')!;
    this.boostBarEl = root.querySelector('#hud-boost-bar')!;
    this.cameraTagEl = root.querySelector('#hud-camera-tag')!;
    this.driftBadgeEl = root.querySelector('#hud-drift-badge')!;
    this.boostBadgeEl = root.querySelector('#hud-boost-badge')!;
    this.powerPresetEl = root.querySelector('#hud-power-preset')!;
    this.engPipsEl = root.querySelector('#hud-pips-eng')!;
    this.wpnPipsEl = root.querySelector('#hud-pips-wpn')!;
    this.shdPipsEl = root.querySelector('#hud-pips-shd')!;
    this.mouseCursorEl = root.querySelector('#hud-mouse-cursor')!;
    this.fpsEl = root.querySelector('#hud-fps')!;
    this.radarCanvas = root.querySelector('#hud-radar') as HTMLCanvasElement;
    this.radarCtx = this.radarCanvas.getContext('2d')!;

    this.initPips(this.engPipsEl, 'eng');
    this.initPips(this.wpnPipsEl, 'wpn');
    this.initPips(this.shdPipsEl, 'shd');
  }

  private initPips(container: HTMLElement, cls: string): void {
    container.innerHTML = '';
    for (let i = 0; i < TUNING.power.maxPipsPerSystem; i++) {
      const pip = document.createElement('div');
      pip.className = `hud-pip ${cls}`;
      container.appendChild(pip);
    }
  }

  private renderPips(container: HTMLElement, count: number): void {
    const children = container.children;
    for (let i = 0; i < children.length; i++) {
      children[i].classList.toggle('active', i < count);
    }
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraTagEl.textContent = mode === 'cockpit' ? '1ST PERSON COCKPIT' : '3RD PERSON CHASE';
  }

  setFps(fps: number): void {
    this.fpsEl.textContent = `${Math.round(fps)} FPS`;
  }

  update(
    dt: number,
    flight: FlightModel,
    power: PowerSystem,
    controls: ControlState,
    blips: RadarBlip[]
  ): void {
    this.speedEl.textContent = `${Math.round(flight.speed)} M/S`;
    const thrPct = Math.round(flight.throttle * 100);
    this.throttleTextEl.textContent = `${thrPct}%`;
    this.throttleBarEl.style.width = `${thrPct}%`;

    const boostPct = Math.round((flight.boostEnergy / TUNING.flight.boostMaxEnergy) * 100);
    this.boostBarEl.style.width = `${boostPct}%`;

    this.driftBadgeEl.classList.toggle('active', flight.isDrifting);
    this.boostBadgeEl.classList.toggle('active', flight.isBoosting);

    this.powerPresetEl.textContent = power.preset.toUpperCase();
    this.renderPips(this.engPipsEl, power.engines);
    this.renderPips(this.wpnPipsEl, power.weapons);
    this.renderPips(this.shdPipsEl, power.shields);

    // Virtual mouse stick indicator
    if (controls.mouseActive) {
      const maxR = Math.min(TUNING.input.mouseMaxRadiusPx, 110);
      this.mouseCursorEl.style.opacity = '0.8';
      this.mouseCursorEl.style.transform = `translate(${controls.mouseCursorX * maxR}px, ${controls.mouseCursorY * maxR}px)`;
    } else {
      this.mouseCursorEl.style.opacity = '0';
    }

    // Throttle radar canvas update to 20 Hz
    this.radarTimer += dt;
    if (this.radarTimer >= 0.05) {
      this.radarTimer = 0;
      this.drawRadar(flight, blips);
    }
  }

  private drawRadar(flight: FlightModel, blips: RadarBlip[]): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = cx - 6;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(4, 12, 22, 0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(94, 234, 212, 0.3)';
    ctx.lineWidth = 1;
    for (const frac of [1, 0.66, 0.33]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(94, 234, 212, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    _invQuat.copy(flight.quaternion).invert();
    const maxRange = TUNING.targeting.radarRange;

    for (const b of blips) {
      _rel.set(b.x - flight.position.x, b.y - flight.position.y, b.z - flight.position.z);
      if (_rel.length() > maxRange * 1.45) continue;
      _rel.applyQuaternion(_invQuat);

      const norm = _rel.normalize();
      const angleFromFront = Math.acos(THREE.MathUtils.clamp(-norm.z, -1, 1));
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

      ctx.beginPath();
      ctx.arc(px, py, b.selected ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
