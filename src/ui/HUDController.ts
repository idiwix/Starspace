import * as THREE from 'three';
import { TUNING, type CameraMode } from '../config/tuning';
import type { EventBus } from '../core/EventBus';
import type { FlightModel } from '../flight/FlightModel';
import type { PowerSystem } from '../flight/PowerSystem';
import type { ControlState } from '../input/InputManager';
import type { RadarBlip } from '../rendering/CockpitRig';
import type { CombatTarget } from '../combat/CombatEntity';
import type { TargetingSystem } from '../combat/TargetingSystem';
import type { WeaponSystem } from '../combat/WeaponSystem';
import type { MissionSnapshot } from '../mission/MissionDirector';

const _rel = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();

export interface CombatHUDData {
  player: CombatTarget;
  weapons: WeaponSystem;
  targeting: TargetingSystem;
  camera: THREE.Camera;
  incomingMissile: boolean;
  incomingDist: number;
  kills: number;
  mission: MissionSnapshot;
}

/**
 * Manages the tactical flight, combat, and multi-phase mission HUD.
 */
export class HUDController {
  private readonly root: HTMLElement;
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

  // Combat HUD elements
  private readonly shieldTextEl: HTMLElement;
  private readonly shieldBarEl: HTMLElement;
  private readonly hullTextEl: HTMLElement;
  private readonly hullBarEl: HTMLElement;
  private readonly heatTextEl: HTMLElement;
  private readonly heatBarEl: HTMLElement;
  private readonly missileTextEl: HTMLElement;
  private readonly flareTextEl: HTMLElement;
  private readonly killsTextEl: HTMLElement;

  // Mission HUD elements
  private readonly phaseTitleEl: HTMLElement;
  private readonly phaseObjectiveEl: HTMLElement;
  private readonly solsticePctEl: HTMLElement;
  private readonly solsticeBarEl: HTMLElement;
  private readonly dreadLabelEl: HTMLElement;
  private readonly dreadPctEl: HTMLElement;
  private readonly dreadBarEl: HTMLElement;
  private readonly commsToastEl: HTMLElement;
  private readonly commsSpeakerEl: HTMLElement;
  private readonly commsTextEl: HTMLElement;

  // Projected targeting markers
  private readonly targetBracketEl: HTMLElement;
  private readonly targetNameEl: HTMLElement;
  private readonly targetDistEl: HTMLElement;
  private readonly targetShdBarEl: HTMLElement;
  private readonly targetHullBarEl: HTMLElement;
  private readonly leadPipEl: HTMLElement;
  private readonly lockDiamondEl: HTMLElement;
  private readonly offscreenArrowEl: HTMLElement;
  private readonly hitMarkerEl: HTMLElement;
  private readonly warningBannerEl: HTMLElement;
  private readonly damageVignetteEl: HTMLElement;

  private radarTimer = 0;
  private hitMarkerTimer = 0;
  private damageVignetteTimer = 0;
  private commsTimer = 0;

  constructor(
    root: HTMLElement,
    bus: EventBus,
    emblemUrl = '',
    onToggleMute?: () => boolean
  ) {
    this.root = root;
    const emblemImg = emblemUrl
      ? `<img src="${emblemUrl}" alt="Aegis" class="hud-emblem" />`
      : '';
    root.innerHTML = `
      <div class="hud-damage-vignette" id="hud-damage-vignette"></div>

      <div class="hud-panel hud-controls-hint">
        <strong>CONTROLS</strong><br/>
        Mouse / Arrows: Pitch &amp; Yaw (R: Center)<br/>
        A/D or Q/E: Roll &middot; W/S: Throttle<br/>
        Shift: Boost &middot; Space/C: Drift<br/>
        LMB/F: Lasers &middot; RMB/M: Missile &middot; X: Flares<br/>
        T/Tab: Target &middot; 1-4: Power &middot; V: View &middot; N: Audio &middot; Esc: Pause
      </div>

      <div class="hud-panel hud-top-bar">
        ${emblemImg}
        <span class="hud-badge">VX-7 KESTREL</span>
        <span class="hud-camera-tag" id="hud-camera-tag">1ST PERSON COCKPIT</span>
        <span class="hud-camera-tag" id="hud-diff-tag">VETERAN</span>
        <button class="hud-audio-btn" id="hud-audio-btn">SFX ON</button>
        <span class="hud-drift-badge" id="hud-boost-badge">BOOST</span>
        <span class="hud-drift-badge" id="hud-drift-badge">DRIFT</span>
        <span id="hud-kills">KILLS 0</span>
      </div>

      <div class="hud-warning-banner" id="hud-warning-banner">INCOMING MISSILE — DEPLOY FLARES [X]</div>

      <div class="hud-comms-toast" id="hud-comms-toast">
        <div class="hud-comms-speaker" id="hud-comms-speaker">ACS SOLSTICE</div>
        <div id="hud-comms-text"></div>
      </div>

      <div class="hud-panel hud-fps-counter" id="hud-fps">60 FPS</div>

      <!-- Mission Objectives & Capital Ship Integrity -->
      <div class="hud-panel hud-mission-panel">
        <div class="hud-phase-title" id="hud-phase-title">PHASE 1/3 — FIGHTER SCREEN</div>
        <div class="hud-phase-objective" id="hud-phase-obj">Destroy enemy fighter screen</div>
        <div class="hud-cap-row">
          <span>ACS SOLSTICE</span>
          <span id="hud-solstice-pct">100%</span>
        </div>
        <div class="hud-bar-track"><div class="hud-bar-fill ally-cap" id="hud-solstice-bar"></div></div>
        <div class="hud-cap-row">
          <span id="hud-dread-label">DREADSPIRE SHIELDS</span>
          <span id="hud-dread-pct">100%</span>
        </div>
        <div class="hud-bar-track"><div class="hud-bar-fill enemy-cap" id="hud-dread-bar"></div></div>
      </div>

      <!-- World-projected combat markers -->
      <div class="hud-target-bracket" id="hud-target-bracket">
        <div class="hud-target-meta">
          <div id="hud-target-name">TARGET</div>
          <div id="hud-target-dist">0M</div>
          <div class="hud-target-mini-bar"><div class="hud-target-mini-fill shd" id="hud-target-shd"></div></div>
          <div class="hud-target-mini-bar"><div class="hud-target-mini-fill hull" id="hud-target-hull"></div></div>
        </div>
      </div>
      <div class="hud-lead-pip" id="hud-lead-pip"></div>
      <div class="hud-lock-diamond" id="hud-lock-diamond"></div>
      <div class="hud-offscreen-arrow" id="hud-offscreen-arrow"></div>

      <div class="hud-reticle">
        <div class="hud-reticle-ring"></div>
        <div class="hud-reticle-dot"></div>
      </div>
      <div class="hud-hit-marker" id="hud-hit-marker"></div>
      <div class="hud-mouse-cursor" id="hud-mouse-cursor"></div>

      <!-- Bottom-left Ship Integrity -->
      <div class="hud-panel hud-combat-left">
        <div class="hud-metric-row">
          <span>SHIELDS</span>
          <span id="hud-shield-text">100%</span>
        </div>
        <div class="hud-bar-track"><div class="hud-bar-fill shield" id="hud-shield-bar"></div></div>
        <div class="hud-metric-row">
          <span>HULL INTEGRITY</span>
          <span id="hud-hull-text">100%</span>
        </div>
        <div class="hud-bar-track"><div class="hud-bar-fill hull" id="hud-hull-bar"></div></div>
      </div>

      <!-- Bottom-center Flight & Radar -->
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

      <!-- Bottom-right Weapons & Countermeasures -->
      <div class="hud-panel hud-combat-right">
        <div class="hud-metric-row">
          <span>LASER HEAT</span>
          <span id="hud-heat-text">0%</span>
        </div>
        <div class="hud-bar-track"><div class="hud-bar-fill heat" id="hud-heat-bar"></div></div>
        <div class="hud-metric-row">
          <span>MISSILES [RMB/M]</span>
          <span id="hud-missile-text">8 READY</span>
        </div>
        <div class="hud-metric-row">
          <span>FLARES [X]</span>
          <span id="hud-flare-text">6 READY</span>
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

    this.shieldTextEl = root.querySelector('#hud-shield-text')!;
    this.shieldBarEl = root.querySelector('#hud-shield-bar')!;
    this.hullTextEl = root.querySelector('#hud-hull-text')!;
    this.hullBarEl = root.querySelector('#hud-hull-bar')!;
    this.heatTextEl = root.querySelector('#hud-heat-text')!;
    this.heatBarEl = root.querySelector('#hud-heat-bar')!;
    this.missileTextEl = root.querySelector('#hud-missile-text')!;
    this.flareTextEl = root.querySelector('#hud-flare-text')!;
    this.killsTextEl = root.querySelector('#hud-kills')!;

    this.phaseTitleEl = root.querySelector('#hud-phase-title')!;
    this.phaseObjectiveEl = root.querySelector('#hud-phase-obj')!;
    this.solsticePctEl = root.querySelector('#hud-solstice-pct')!;
    this.solsticeBarEl = root.querySelector('#hud-solstice-bar')!;
    this.dreadLabelEl = root.querySelector('#hud-dread-label')!;
    this.dreadPctEl = root.querySelector('#hud-dread-pct')!;
    this.dreadBarEl = root.querySelector('#hud-dread-bar')!;
    this.commsToastEl = root.querySelector('#hud-comms-toast')!;
    this.commsSpeakerEl = root.querySelector('#hud-comms-speaker')!;
    this.commsTextEl = root.querySelector('#hud-comms-text')!;

    this.targetBracketEl = root.querySelector('#hud-target-bracket')!;
    this.targetNameEl = root.querySelector('#hud-target-name')!;
    this.targetDistEl = root.querySelector('#hud-target-dist')!;
    this.targetShdBarEl = root.querySelector('#hud-target-shd')!;
    this.targetHullBarEl = root.querySelector('#hud-target-hull')!;
    this.leadPipEl = root.querySelector('#hud-lead-pip')!;
    this.lockDiamondEl = root.querySelector('#hud-lock-diamond')!;
    this.offscreenArrowEl = root.querySelector('#hud-offscreen-arrow')!;
    this.hitMarkerEl = root.querySelector('#hud-hit-marker')!;
    this.warningBannerEl = root.querySelector('#hud-warning-banner')!;
    this.damageVignetteEl = root.querySelector('#hud-damage-vignette')!;

    this.initPips(this.engPipsEl, 'eng');
    this.initPips(this.wpnPipsEl, 'wpn');
    this.initPips(this.shdPipsEl, 'shd');

    bus.on('hitConfirm', ({ shield, kill }) => {
      this.hitMarkerTimer = kill ? 0.28 : 0.14;
      this.hitMarkerEl.style.color = kill ? '#ef4444' : shield ? '#38bdf8' : '#fbbf24';
      this.hitMarkerEl.style.opacity = '1';
      this.hitMarkerEl.style.transform = kill ? 'scale(1.35)' : 'scale(1)';
    });

    bus.on('playerDamaged', ({ shield }) => {
      this.damageVignetteTimer = 0.25;
      this.damageVignetteEl.classList.toggle('hull', !shield);
      this.damageVignetteEl.style.opacity = '0.9';
    });

    bus.on('commsMessage', ({ speaker, text, tone }) => {
      this.commsSpeakerEl.textContent = speaker;
      this.commsTextEl.textContent = text;
      this.commsToastEl.classList.toggle('warn', tone === 'warn');
      this.commsToastEl.classList.add('visible');
      this.commsTimer = 5.5;
    });

    const audioBtn = root.querySelector<HTMLButtonElement>('#hud-audio-btn');
    if (audioBtn && onToggleMute) {
      audioBtn.addEventListener('click', () => {
        const muted = onToggleMute();
        audioBtn.textContent = muted ? 'SFX OFF' : 'SFX ON';
      });
    }
  }

  setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'block' : 'none';
    if (!visible) {
      this.damageVignetteEl.style.opacity = '0';
      this.damageVignetteTimer = 0;
    }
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
    blips: RadarBlip[],
    combat: CombatHUDData
  ): void {
    // Flight telemetry
    this.speedEl.textContent = `${Math.round(flight.speed)} M/S`;
    const thrPct = Math.round(flight.throttle * 100);
    this.throttleTextEl.textContent = `${thrPct}%`;
    this.throttleBarEl.style.width = `${thrPct}%`;

    const boostPct = Math.round((flight.boostEnergy / TUNING.flight.boostMaxEnergy) * 100);
    this.boostBarEl.style.width = `${boostPct}%`;

    this.driftBadgeEl.classList.toggle('active', flight.isDrifting);
    this.boostBadgeEl.classList.toggle('active', flight.isBoosting);
    this.killsTextEl.textContent = `KILLS ${combat.kills}`;

    this.powerPresetEl.textContent = power.preset.toUpperCase();
    this.renderPips(this.engPipsEl, power.engines);
    this.renderPips(this.wpnPipsEl, power.weapons);
    this.renderPips(this.shdPipsEl, power.shields);

    // Mission objective & capital bars
    const m = combat.mission;
    this.phaseTitleEl.textContent = m.phaseTitle;
    this.phaseObjectiveEl.textContent = m.objectiveText;
    this.solsticePctEl.textContent = `${m.solsticePct}%`;
    this.solsticeBarEl.style.width = `${m.solsticePct}%`;
    this.dreadLabelEl.textContent = m.dreadspireLabel;
    this.dreadPctEl.textContent = `${m.dreadspirePct}%`;
    this.dreadBarEl.style.width = `${m.dreadspirePct}%`;

    if (this.commsTimer > 0) {
      this.commsTimer -= dt;
      if (this.commsTimer <= 0) {
        this.commsToastEl.classList.remove('visible');
      }
    }

    // Player shields, hull, weapons, missiles, flares
    const shdPct = Math.round((combat.player.shield / combat.player.maxShield) * 100);
    const hullPct = Math.round((combat.player.hull / combat.player.maxHull) * 100);
    this.shieldTextEl.textContent = `${shdPct}%`;
    this.shieldBarEl.style.width = `${shdPct}%`;
    this.hullTextEl.textContent = `${hullPct}%`;
    this.hullBarEl.style.width = `${hullPct}%`;

    const heatPct = Math.round(combat.weapons.heat);
    this.heatBarEl.style.width = `${heatPct}%`;
    this.heatTextEl.textContent = combat.weapons.overheated ? 'OVERHEAT!' : `${heatPct}%`;
    this.heatTextEl.classList.toggle('hud-overheat-warn', combat.weapons.overheated);

    const lockLabel = combat.weapons.isLocked
      ? 'LOCKED'
      : combat.weapons.lockProgress > 0.05
        ? `LOCK ${Math.round(combat.weapons.lockProgress * 100)}%`
        : 'READY';
    this.missileTextEl.textContent = `${combat.weapons.missileAmmo} ${lockLabel}`;
    this.flareTextEl.textContent =
      combat.weapons.countermeasureCooldown > 0
        ? `${combat.weapons.countermeasureAmmo} (${combat.weapons.countermeasureCooldown.toFixed(1)}s)`
        : `${combat.weapons.countermeasureAmmo} READY`;

    // Warnings
    if (combat.incomingMissile) {
      this.warningBannerEl.style.display = 'block';
      this.warningBannerEl.textContent = `INCOMING MISSILE (${Math.round(combat.incomingDist)}M) — DEPLOY FLARES [X]`;
    } else if (flight.position.length() > TUNING.sim.softBoundaryStart) {
      this.warningBannerEl.style.display = 'block';
      this.warningBannerEl.textContent = 'RETURNING TO COMBAT SECTOR';
    } else {
      this.warningBannerEl.style.display = 'none';
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarkerEl.style.opacity = '0';
    }
    if (this.damageVignetteTimer > 0) {
      this.damageVignetteTimer -= dt;
      if (this.damageVignetteTimer <= 0) this.damageVignetteEl.style.opacity = '0';
    }

    if (controls.mouseActive) {
      const maxR = Math.min(TUNING.input.mouseMaxRadiusPx, 110);
      this.mouseCursorEl.style.opacity = '0.8';
      this.mouseCursorEl.style.transform = `translate(${controls.mouseCursorX * maxR}px, ${controls.mouseCursorY * maxR}px)`;
    } else {
      this.mouseCursorEl.style.opacity = '0';
    }

    this.updateTargetProjection(flight, combat);

    this.radarTimer += dt;
    if (this.radarTimer >= 0.05) {
      this.radarTimer = 0;
      this.drawRadar(flight, blips);
    }
  }

  private updateTargetProjection(flight: FlightModel, combat: CombatHUDData): void {
    const tgt = combat.targeting.currentTarget;
    if (!tgt || !tgt.alive) {
      this.targetBracketEl.style.display = 'none';
      this.leadPipEl.style.display = 'none';
      this.lockDiamondEl.style.display = 'none';
      this.offscreenArrowEl.style.display = 'none';
      return;
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = combat.targeting.project(tgt.position, combat.camera, w, h);

    if (proj.onScreen) {
      this.targetBracketEl.style.display = 'block';
      this.targetBracketEl.style.transform = `translate(${proj.x}px, ${proj.y}px)`;
      this.targetBracketEl.classList.toggle('locked', combat.weapons.isLocked);
      this.targetNameEl.textContent = tgt.name;
      this.targetDistEl.textContent = `${Math.round(tgt.position.distanceTo(flight.position))}M`;
      this.targetShdBarEl.style.width =
        tgt.maxShield > 0 ? `${Math.round((tgt.shield / tgt.maxShield) * 100)}%` : '0%';
      this.targetHullBarEl.style.width = `${Math.round((tgt.hull / tgt.maxHull) * 100)}%`;
      this.offscreenArrowEl.style.display = 'none';

      if (combat.weapons.lockProgress > 0.03) {
        this.lockDiamondEl.style.display = 'block';
        const scale = 1.65 - combat.weapons.lockProgress * 0.85;
        this.lockDiamondEl.style.transform = `translate(${proj.x}px, ${proj.y}px) rotate(45deg) scale(${scale.toFixed(2)})`;
        this.lockDiamondEl.style.borderColor = combat.weapons.isLocked ? '#ef4444' : '#fbbf24';
      } else {
        this.lockDiamondEl.style.display = 'none';
      }
    } else {
      this.targetBracketEl.style.display = 'none';
      this.lockDiamondEl.style.display = 'none';

      let dx = proj.x - w * 0.5;
      let dy = proj.y - h * 0.5;
      if (!proj.inFront) {
        dx = -dx;
        dy = -dy;
      }
      const angle = Math.atan2(dy, dx);
      const pad = 42;
      const rx = w * 0.5 - pad;
      const ry = h * 0.5 - pad;
      const ax = w * 0.5 + Math.cos(angle) * rx;
      const ay = h * 0.5 + Math.sin(angle) * ry;

      this.offscreenArrowEl.style.display = 'block';
      this.offscreenArrowEl.style.transform = `translate(${ax}px, ${ay}px) rotate(${angle + Math.PI / 2}rad)`;
    }

    if (combat.targeting.hasLead) {
      const leadProj = combat.targeting.project(
        combat.targeting.leadWorldPos,
        combat.camera,
        w,
        h
      );
      if (leadProj.onScreen) {
        this.leadPipEl.style.display = 'block';
        this.leadPipEl.style.transform = `translate(${leadProj.x}px, ${leadProj.y}px)`;
      } else {
        this.leadPipEl.style.display = 'none';
      }
    } else {
      this.leadPipEl.style.display = 'none';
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

      if (b.selected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px - 6, py - 6, 12, 12);
      }
    }
  }
}
