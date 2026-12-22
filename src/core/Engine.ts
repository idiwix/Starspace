import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import { EventBus } from './EventBus';
import { InputManager } from '../input/InputManager';
import { PowerSystem } from '../flight/PowerSystem';
import { FlightModel } from '../flight/FlightModel';
import { CameraRig } from '../flight/CameraRig';
import { SceneManager } from '../rendering/SceneManager';
import { ShipFactory, type ShipVisual } from '../rendering/ShipFactory';
import { CockpitRig, type RadarBlip } from '../rendering/CockpitRig';
import { VFXManager } from '../rendering/VFXManager';
import { applyStandardDamage, type CombatTarget, type DamageResult } from '../combat/CombatEntity';
import { ProjectileSystem } from '../combat/ProjectileSystem';
import { WeaponSystem } from '../combat/WeaponSystem';
import { TargetingSystem } from '../combat/TargetingSystem';
import { TargetDrone } from '../combat/TargetDrone';
import { HUDController } from '../ui/HUDController';

/**
 * Core game engine orchestrating fixed-timestep flight, combat weapons,
 * pooled projectiles, targeting, VFX, cockpit/chase cameras, and HUD.
 */
export class Engine {
  readonly bus = new EventBus();
  readonly renderer: THREE.WebGLRenderer;
  readonly sceneManager: SceneManager;
  readonly input: InputManager;
  readonly power: PowerSystem;
  readonly flight: FlightModel;
  readonly cameraRig: CameraRig;
  readonly shipFactory: ShipFactory;
  readonly playerVisual: ShipVisual;
  readonly cockpit: CockpitRig;
  readonly vfx: VFXManager;
  readonly projectiles: ProjectileSystem;
  readonly weapons: WeaponSystem;
  readonly targeting: TargetingSystem;
  readonly hud: HUDController;

  readonly playerTarget: CombatTarget;
  readonly drones: TargetDrone[] = [];
  kills = 0;

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;

  constructor(
    canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    touchRoot: HTMLElement
  ) {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const maxDpr = isMobile
      ? TUNING.graphics.maxPixelRatioMobile
      : TUNING.graphics.maxPixelRatioDesktop;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.sceneManager = new SceneManager();
    this.input = new InputManager(touchRoot);
    this.power = new PowerSystem(this.bus);
    this.flight = new FlightModel(this.bus);
    this.cameraRig = new CameraRig(window.innerWidth / window.innerHeight, this.bus);
    this.shipFactory = new ShipFactory();

    // Player ship + mounted 1st-person 3D cockpit
    this.playerVisual = this.shipFactory.createKestrel(false);
    this.cockpit = new CockpitRig();
    this.playerVisual.root.add(this.cockpit.group);
    this.sceneManager.scene.add(this.playerVisual.root);

    // Player combat representation
    const flightRef = this.flight;
    this.playerTarget = {
      id: 'player',
      name: 'VX-7 KESTREL',
      faction: 'ally',
      archetype: 'player',
      position: flightRef.position,
      velocity: flightRef.velocity,
      radius: 4.8,
      shield: TUNING.combat.playerMaxShield,
      maxShield: TUNING.combat.playerMaxShield,
      hull: TUNING.combat.playerMaxHull,
      maxHull: TUNING.combat.playerMaxHull,
      alive: true,
      targetable: true,
      shieldRegenTimer: 0,
      applyDamage(amount: number, shieldResist = 1.0): DamageResult {
        return applyStandardDamage(this, amount, shieldResist);
      },
    };

    // Combat systems
    this.vfx = new VFXManager(this.sceneManager.scene, this.bus);
    this.projectiles = new ProjectileSystem(this.sceneManager.scene, this.bus, this.vfx);
    this.weapons = new WeaponSystem(this.bus, this.projectiles, this.playerVisual.muzzleOffsets);
    this.targeting = new TargetingSystem();

    this.hud = new HUDController(hudRoot, this.bus);
    this.applyCameraModeVisuals();

    this.spawnMilestone2Drones();

    this.bus.on('cameraChanged', () => this.applyCameraModeVisuals());
    this.bus.on('hitConfirm', ({ kill }) => {
      if (kill) this.kills++;
    });

    window.addEventListener('resize', this.handleResize);
  }

  private spawnMilestone2Drones(): void {
    const configs: [THREE.Vector3, number, number, boolean][] = [
      [new THREE.Vector3(0, 22, -110), 75, 0.42, false],
      [new THREE.Vector3(95, 42, -230), 115, -0.36, true],
      [new THREE.Vector3(-105, 16, -260), 105, 0.34, false],
      [new THREE.Vector3(25, -18, -360), 130, -0.3, true],
      [new THREE.Vector3(-35, 58, -190), 90, 0.48, false],
    ];
    configs.forEach(([center, radius, speed, firesMissiles], i) => {
      const d = new TargetDrone(i + 1, center, radius, speed, firesMissiles);
      this.drones.push(d);
      this.sceneManager.scene.add(d.mesh);
    });
  }

  private applyCameraModeVisuals(): void {
    const isCockpit = this.cameraRig.mode === 'cockpit';
    this.cockpit.setVisible(isCockpit);
    this.playerVisual.lod.visible = !isCockpit;
    this.hud.setCameraMode(this.cameraRig.mode);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cameraRig.resize(w / h);
  };

  start(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(rawDt, TUNING.sim.maxFrameDt);

      this.updateFps(rawDt);
      this.step(dt);
      this.render();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.rafId);
  }

  private updateFps(rawDt: number): void {
    this.fpsFrames++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.5) {
      this.hud.setFps(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }
  }

  private step(frameDt: number): void {
    const controls = this.input.poll();

    if (controls.toggleCamera) {
      this.cameraRig.toggleMode();
    }
    if (controls.powerPreset) {
      this.power.setPreset(controls.powerPreset);
    }

    const allTargets: CombatTarget[] = [this.playerTarget, ...this.drones];

    if (controls.cycleTarget) {
      this.targeting.cycleTarget(this.flight.position, this.drones);
    }

    // Fixed-timestep physics & combat simulation
    this.accumulator += frameDt;
    const fixedDt = TUNING.sim.fixedDt;
    while (this.accumulator >= fixedDt) {
      this.flight.update(fixedDt, controls, this.power);

      // Player shield regeneration (scaled by Shields power)
      if (this.playerTarget.alive) {
        if (this.playerTarget.shieldRegenTimer > 0) {
          this.playerTarget.shieldRegenTimer -= fixedDt;
        } else if (this.playerTarget.shield < this.playerTarget.maxShield) {
          this.playerTarget.shield = Math.min(
            this.playerTarget.maxShield,
            this.playerTarget.shield +
              TUNING.combat.shieldRegenPerSec * this.power.shieldRegenMult * fixedDt
          );
        }
      } else {
        // In Milestone 2 test range, auto-repair player after destruction
        this.playerTarget.alive = true;
        this.playerTarget.shield = this.playerTarget.maxShield;
        this.playerTarget.hull = this.playerTarget.maxHull;
      }

      for (const drone of this.drones) {
        drone.update(fixedDt, this.playerTarget, this.projectiles);
      }

      this.targeting.update(this.flight.position, this.flight.velocity, this.drones);
      this.weapons.update(
        fixedDt,
        controls,
        this.flight,
        this.power,
        this.targeting.currentTarget,
        this.playerTarget.id
      );
      this.projectiles.update(fixedDt, allTargets, this.playerTarget, this.power.shieldResistMult);
      this.vfx.update(fixedDt);

      this.accumulator -= fixedDt;
    }

    // Sync player ship transform & thruster glow
    this.playerVisual.root.position.copy(this.flight.position);
    this.playerVisual.root.quaternion.copy(this.flight.quaternion);
    const engineScaleZ = this.flight.isBoosting ? 2.2 : 0.7 + this.flight.throttle * 1.1;
    for (const glow of this.playerVisual.engineGlows) {
      glow.scale.set(1, engineScaleZ, 1);
      (glow.material as THREE.MeshBasicMaterial).color.setHex(
        this.flight.isBoosting ? 0xfde047 : 0x5eead4
      );
    }

    this.cameraRig.update(frameDt, this.flight);
    this.sceneManager.update(frameDt, this.flight.position, this.flight.velocity);

    // Combine radar blips (landmarks + active hostiles)
    const blips: RadarBlip[] = [...this.sceneManager.landmarks];
    for (const d of this.drones) {
      if (!d.alive) continue;
      blips.push({
        x: d.position.x,
        y: d.position.y,
        z: d.position.z,
        kind: 'enemy',
        selected: this.targeting.currentTarget?.id === d.id,
      });
    }

    this.cockpit.update(
      frameDt,
      this.flight,
      this.power,
      {
        shieldPct: this.playerTarget.shield / this.playerTarget.maxShield,
        hullPct: this.playerTarget.hull / this.playerTarget.maxHull,
        heatPct: this.weapons.heat / 100,
        missiles: this.weapons.missileAmmo,
      },
      blips
    );

    this.hud.update(frameDt, this.flight, this.power, controls, blips, {
      player: this.playerTarget,
      weapons: this.weapons,
      targeting: this.targeting,
      camera: this.cameraRig.camera,
      incomingMissile: this.projectiles.incomingMissileWarning,
      incomingDist: this.projectiles.incomingMissileDist,
      kills: this.kills,
    });
  }

  private render(): void {
    this.renderer.render(this.sceneManager.scene, this.cameraRig.camera);
  }
}
