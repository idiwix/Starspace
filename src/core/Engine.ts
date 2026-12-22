import * as THREE from 'three';
import { TUNING, type DifficultyLevel } from '../config/tuning';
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
import { AIShip } from '../entities/AIShip';
import { CapitalShip } from '../entities/CapitalShip';
import { AIController } from '../ai/AIController';
import { HUDController } from '../ui/HUDController';

/**
 * Core game engine orchestrating fixed-timestep flight, combat weapons,
 * pooled projectiles, targeting, tactical AI squadrons, capital ships, VFX, and HUD.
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
  readonly aiController: AIController;
  readonly hud: HUDController;

  readonly playerTarget: CombatTarget;
  readonly aiShips: AIShip[] = [];
  alliedCapital!: CapitalShip;
  enemyCapital!: CapitalShip;

  difficulty: DifficultyLevel = 'veteran';
  kills = 0;

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private spawnCounter = 0;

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

    // Combat & AI systems
    this.vfx = new VFXManager(this.sceneManager.scene, this.bus);
    this.projectiles = new ProjectileSystem(this.sceneManager.scene, this.bus, this.vfx);
    this.weapons = new WeaponSystem(this.bus, this.projectiles, this.playerVisual.muzzleOffsets);
    this.targeting = new TargetingSystem();
    this.aiController = new AIController();
    this.hud = new HUDController(hudRoot, this.bus);

    this.setupFleetSkirmish();
    this.applyCameraModeVisuals();
    this.setDifficulty('veteran');

    this.bus.on('cameraChanged', () => this.applyCameraModeVisuals());
    this.bus.on('hitConfirm', ({ kill }) => {
      if (kill) this.kills++;
    });

    // Quick difficulty switch hotkeys (F1/F2/F3) for testing
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F1') { e.preventDefault(); this.setDifficulty('recruit'); }
      if (e.code === 'F2') { e.preventDefault(); this.setDifficulty('veteran'); }
      if (e.code === 'F3') { e.preventDefault(); this.setDifficulty('ace'); }
    });

    window.addEventListener('resize', this.handleResize);
  }

  setDifficulty(level: DifficultyLevel): void {
    this.difficulty = level;
    const diff = TUNING.ai.difficulties[level];
    this.playerTarget.maxShield = Math.round(TUNING.combat.playerMaxShield * diff.playerShieldScale);
    this.playerTarget.shield = Math.min(this.playerTarget.shield, this.playerTarget.maxShield);
    const el = document.getElementById('hud-diff-tag');
    if (el) el.textContent = diff.label.toUpperCase();
  }

  spawnAIShip(
    archetype: 'wingman' | 'fighter' | 'interceptor' | 'bomber',
    callsign: string,
    pos: THREE.Vector3,
    squadId: string,
    slotIndex: number
  ): AIShip {
    const faction = archetype === 'wingman' ? 'ally' : 'enemy';
    const visual =
      archetype === 'wingman'
        ? this.shipFactory.createKestrel(true)
        : archetype === 'fighter'
          ? this.shipFactory.createJackal()
          : archetype === 'interceptor'
            ? this.shipFactory.createViper()
            : this.shipFactory.createAnvil();

    this.sceneManager.scene.add(visual.root);
    const id = `${archetype}-${++this.spawnCounter}`;
    const ship = new AIShip(id, callsign, faction, archetype, visual, pos, squadId, slotIndex);
    this.aiShips.push(ship);
    return ship;
  }

  private setupFleetSkirmish(): void {
    // Spawn player ahead of Allied Flagship facing Enemy Dreadnought
    this.flight.reset(new THREE.Vector3(0, 32, 360), new THREE.Vector3(0, 20, -680));

    // Allied Flagship ACS Solstice (cleanly framed off port-aft flank)
    this.alliedCapital = new CapitalShip(
      'acs-solstice',
      'ally',
      this.shipFactory,
      new THREE.Vector3(-155, -24, 660),
      0
    );
    this.sceneManager.scene.add(this.alliedCapital.visual.root);

    // Enemy Capital Ship VDS Dreadspire facing Solstice
    this.enemyCapital = new CapitalShip(
      'vds-dreadspire',
      'enemy',
      this.shipFactory,
      new THREE.Vector3(35, 25, -720),
      Math.PI
    );
    this.sceneManager.scene.add(this.enemyCapital.visual.root);

    // Allied Wingmen (Vanguard Flight)
    this.spawnAIShip('wingman', 'VANGUARD-2 SABLE', new THREE.Vector3(-32, 38, 385), 'vanguard', 0);
    this.spawnAIShip('wingman', 'VANGUARD-3 ROOK', new THREE.Vector3(32, 26, 385), 'vanguard', 1);

    // Enemy Fighter Squadron (Jackals in Wedge)
    this.spawnAIShip('fighter', 'JACKAL-1', new THREE.Vector3(-80, 45, -190), 'alpha', 0);
    this.spawnAIShip('fighter', 'JACKAL-2', new THREE.Vector3(-115, 52, -215), 'alpha', 1);
    this.spawnAIShip('fighter', 'JACKAL-3', new THREE.Vector3(-45, 38, -215), 'alpha', 2);

    // Enemy Interceptor Flight (Vipers)
    this.spawnAIShip('interceptor', 'VIPER-1', new THREE.Vector3(110, 62, -250), 'beta', 0);
    this.spawnAIShip('interceptor', 'VIPER-2', new THREE.Vector3(140, 50, -275), 'beta', 1);

    // Enemy Bomber Flight (Anvils targeting Solstice)
    this.spawnAIShip('bomber', 'ANVIL-1', new THREE.Vector3(0, 72, -460), 'gamma', 0);
    this.spawnAIShip('bomber', 'ANVIL-2', new THREE.Vector3(38, 66, -490), 'gamma', 1);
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

  private collectCombatants(): CombatTarget[] {
    return [
      this.playerTarget,
      ...this.aiShips,
      this.alliedCapital,
      ...this.alliedCapital.allSubsystems,
      this.enemyCapital,
      ...this.enemyCapital.allSubsystems,
    ];
  }

  private step(frameDt: number): void {
    const controls = this.input.poll();

    if (controls.toggleCamera) {
      this.cameraRig.toggleMode();
    }
    if (controls.powerPreset) {
      this.power.setPreset(controls.powerPreset);
    }

    const allCombatants = this.collectCombatants();
    const hostiles = allCombatants.filter((c) => c.faction === 'enemy' && c.alive && c.targetable);

    if (controls.cycleTarget) {
      this.targeting.cycleTarget(this.flight.position, hostiles);
    }

    // Fixed-timestep simulation
    this.accumulator += frameDt;
    const fixedDt = TUNING.sim.fixedDt;
    while (this.accumulator >= fixedDt) {
      this.flight.update(fixedDt, controls, this.power);

      // Player shield regen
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
        // Skirmish auto-respawn in Milestone 3 (full win/lose states arrive in Milestone 4)
        this.playerTarget.alive = true;
        this.playerTarget.shield = this.playerTarget.maxShield;
        this.playerTarget.hull = this.playerTarget.maxHull;
      }

      this.aiController.update(
        fixedDt,
        this.aiShips,
        allCombatants,
        this.playerTarget,
        this.flight.quaternion,
        this.alliedCapital,
        this.enemyCapital,
        this.projectiles,
        this.difficulty
      );

      this.alliedCapital.update(fixedDt, allCombatants, this.projectiles, this.difficulty);
      this.enemyCapital.update(fixedDt, allCombatants, this.projectiles, this.difficulty);

      this.targeting.update(this.flight.position, this.flight.velocity, hostiles);
      this.weapons.update(
        fixedDt,
        controls,
        this.flight,
        this.power,
        this.targeting.currentTarget,
        this.playerTarget.id
      );
      this.projectiles.update(
        fixedDt,
        allCombatants,
        this.playerTarget,
        this.power.shieldResistMult
      );
      this.vfx.update(fixedDt);

      this.accumulator -= fixedDt;
    }

    // Sync player ship visual & thrusters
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

    // Build radar blips for allies, enemies, capital ships, and objectives
    const blips: RadarBlip[] = [
      {
        x: this.alliedCapital.position.x,
        y: this.alliedCapital.position.y,
        z: this.alliedCapital.position.z,
        kind: 'ally',
      },
      {
        x: this.enemyCapital.position.x,
        y: this.enemyCapital.position.y,
        z: this.enemyCapital.position.z,
        kind: 'capital',
      },
    ];
    for (const s of this.aiShips) {
      if (!s.alive) continue;
      blips.push({
        x: s.position.x,
        y: s.position.y,
        z: s.position.z,
        kind: s.faction === 'ally' ? 'ally' : 'enemy',
        selected: this.targeting.currentTarget?.id === s.id,
      });
    }
    for (const gen of this.enemyCapital.shieldGenerators) {
      if (!gen.alive) continue;
      blips.push({
        x: gen.position.x,
        y: gen.position.y,
        z: gen.position.z,
        kind: 'objective',
        selected: this.targeting.currentTarget?.id === gen.id,
      });
    }
    if (this.enemyCapital.reactor && this.enemyCapital.reactor.targetable) {
      blips.push({
        x: this.enemyCapital.reactor.position.x,
        y: this.enemyCapital.reactor.position.y,
        z: this.enemyCapital.reactor.position.z,
        kind: 'objective',
        selected: this.targeting.currentTarget?.id === this.enemyCapital.reactor.id,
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
