import * as THREE from 'three';
import { TUNING, type DifficultyLevel } from '../config/tuning';
import { EventBus } from './EventBus';
import { InputManager } from '../input/InputManager';
import { PowerSystem } from '../flight/PowerSystem';
import { FlightModel } from '../flight/FlightModel';
import { CameraRig } from '../flight/CameraRig';
import { loadStarspaceAssets, type LoadedAssets } from '../rendering/AssetLoader';
import { SceneManager } from '../rendering/SceneManager';
import { ShipFactory, type ShipVisual } from '../rendering/ShipFactory';
import { CockpitRig, type RadarBlip } from '../rendering/CockpitRig';
import { VFXManager } from '../rendering/VFXManager';
import { EngineTrailSystem } from '../rendering/EngineTrailSystem';
import { PostProcessingPipeline } from '../rendering/PostProcessing';
import { AudioEngine } from '../audio/AudioEngine';
import { applyStandardDamage, type CombatTarget, type DamageResult } from '../combat/CombatEntity';
import { ProjectileSystem } from '../combat/ProjectileSystem';
import { WeaponSystem } from '../combat/WeaponSystem';
import { TargetingSystem } from '../combat/TargetingSystem';
import { AIShip } from '../entities/AIShip';
import { CapitalShip } from '../entities/CapitalShip';
import { AIController } from '../ai/AIController';
import { MissionDirector, type MissionSnapshot } from '../mission/MissionDirector';
import { HUDController } from '../ui/HUDController';
import { MenuOverlay } from '../ui/MenuOverlay';

export type GameState = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat';

const _trailPos = new THREE.Vector3();
const _activeTrailIds = new Set<string>();

/**
 * Core game engine orchestrating fixed-timestep flight, combat, AI squadrons,
 * 3-phase mission director, PBR assets, bloom, engine trails, Web Audio, and HUD.
 */
export class Engine {
  readonly bus = new EventBus();
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: LoadedAssets;
  readonly sceneManager: SceneManager;
  readonly input: InputManager;
  readonly power: PowerSystem;
  readonly flight: FlightModel;
  readonly cameraRig: CameraRig;
  readonly shipFactory: ShipFactory;
  readonly playerVisual: ShipVisual;
  readonly cockpit: CockpitRig;
  readonly vfx: VFXManager;
  readonly trails: EngineTrailSystem;
  readonly postProcess: PostProcessingPipeline;
  readonly audio: AudioEngine;
  readonly projectiles: ProjectileSystem;
  readonly weapons: WeaponSystem;
  readonly targeting: TargetingSystem;
  readonly aiController: AIController;
  readonly mission: MissionDirector;
  readonly hud: HUDController;
  readonly menu: MenuOverlay;

  readonly playerTarget: CombatTarget;
  readonly aiShips: AIShip[] = [];
  alliedCapital!: CapitalShip;
  enemyCapital!: CapitalShip;

  state: GameState = 'menu';
  difficulty: DifficultyLevel = 'veteran';
  kills = 0;

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private spawnCounter = 0;
  private menuOrbitAngle = 0;
  private lastSnapshot: MissionSnapshot = {
    phase: 1,
    phaseTitle: 'PHASE 1/3 — FIGHTER SCREEN',
    objectiveText: 'Clear the Dominion fighter screen',
    elapsedSec: 0,
    solsticePct: 100,
    dreadspirePct: 100,
    dreadspireLabel: 'DREADSPIRE SHIELDS',
    hostileFightersLeft: 0,
  };

  constructor(
    canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    touchRoot: HTMLElement,
    menuRoot: HTMLElement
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
    this.renderer.toneMappingExposure = 1.1;

    // Load optimized Art Bible PBR textures, skybox, planet map, and transparent sprites
    this.assets = loadStarspaceAssets(this.renderer, (skyboxTex, envMap) => {
      this.sceneManager.applySkyboxAndEnv(skyboxTex, envMap);
    });

    this.sceneManager = new SceneManager(this.assets);
    this.input = new InputManager(touchRoot);
    this.power = new PowerSystem(this.bus);
    this.flight = new FlightModel(this.bus);
    this.cameraRig = new CameraRig(window.innerWidth / window.innerHeight, this.bus);
    this.shipFactory = new ShipFactory(this.assets);

    this.playerVisual = this.shipFactory.createKestrel(false);
    this.cockpit = new CockpitRig(this.assets);
    this.playerVisual.root.add(this.cockpit.group);
    this.sceneManager.scene.add(this.playerVisual.root);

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

    this.vfx = new VFXManager(this.sceneManager.scene, this.bus, this.assets.explosionSprite);
    this.trails = new EngineTrailSystem(this.sceneManager.scene);
    this.postProcess = new PostProcessingPipeline(
      this.renderer,
      this.sceneManager.scene,
      this.cameraRig.camera,
      isMobile
    );
    this.audio = new AudioEngine(this.bus);

    this.projectiles = new ProjectileSystem(this.sceneManager.scene, this.bus, this.vfx);
    this.weapons = new WeaponSystem(this.bus, this.projectiles, this.playerVisual.muzzleOffsets);
    this.targeting = new TargetingSystem();
    this.aiController = new AIController();
    this.mission = new MissionDirector(this.bus);
    this.hud = new HUDController(hudRoot, this.bus, this.assets.emblemUrl, () =>
      this.audio.toggleMute()
    );

    this.menu = new MenuOverlay(
      menuRoot,
      {
        onLaunch: (diff) => {
          this.audio.init();
          this.setDifficulty(diff);
          this.startMission();
        },
        onResume: () => this.resumeMission(),
        onRestart: () => this.startMission(),
        onMainMenu: () => this.returnToMenu(),
        onToggleCamera: () => this.cameraRig.toggleMode(),
        onSelectDifficulty: (diff) => this.setDifficulty(diff),
      },
      this.assets.emblemUrl
    );

    this.buildCapitalShips();
    this.returnToMenu();

    this.bus.on('cameraChanged', () => this.applyCameraModeVisuals());
    this.bus.on('hitConfirm', ({ kill }) => {
      if (kill) this.kills++;
    });
    this.bus.on('gameOver', ({ victory, reason }) => {
      this.state = victory ? 'victory' : 'defeat';
      this.hud.setVisible(false);
      this.input.setTouchVisibility(false);
      this.menu.showDebrief({
        victory,
        reason,
        kills: this.kills,
        elapsedSec: this.mission.elapsedSec,
        solsticePct: this.lastSnapshot.solsticePct,
        difficulty: this.difficulty,
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'F1') { e.preventDefault(); this.setDifficulty('recruit'); }
      if (e.code === 'F2') { e.preventDefault(); this.setDifficulty('veteran'); }
      if (e.code === 'F3') { e.preventDefault(); this.setDifficulty('ace'); }
      if (e.code === 'KeyN' && !e.repeat) {
        const btn = document.getElementById('hud-audio-btn');
        if (btn) btn.textContent = this.audio.muted ? 'SFX OFF' : 'SFX ON';
      }
    });

    window.addEventListener('resize', this.handleResize);
  }

  private buildCapitalShips(): void {
    if (this.alliedCapital) {
      this.sceneManager.scene.remove(this.alliedCapital.visual.root);
    }
    if (this.enemyCapital) {
      this.sceneManager.scene.remove(this.enemyCapital.visual.root);
    }

    this.alliedCapital = new CapitalShip(
      'acs-solstice',
      'ally',
      this.shipFactory,
      new THREE.Vector3(-155, -24, 660),
      0
    );
    this.sceneManager.scene.add(this.alliedCapital.visual.root);

    this.enemyCapital = new CapitalShip(
      'vds-dreadspire',
      'enemy',
      this.shipFactory,
      new THREE.Vector3(35, 25, -720),
      Math.PI
    );
    this.sceneManager.scene.add(this.enemyCapital.visual.root);
  }

  private clearAIShips(): void {
    for (const s of this.aiShips) {
      this.sceneManager.scene.remove(s.visual.root);
    }
    this.aiShips.length = 0;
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

  startMission(): void {
    this.clearAIShips();
    this.projectiles.clear();
    this.vfx.clear();
    this.trails.clear();
    this.targeting.reset();
    this.weapons.reset();
    this.power.setPreset('balanced');
    this.buildCapitalShips();

    this.kills = 0;
    this.flight.reset(new THREE.Vector3(0, 32, 360), new THREE.Vector3(0, 20, -680));

    const diff = TUNING.ai.difficulties[this.difficulty];
    this.playerTarget.alive = true;
    this.playerTarget.maxShield = Math.round(TUNING.combat.playerMaxShield * diff.playerShieldScale);
    this.playerTarget.shield = this.playerTarget.maxShield;
    this.playerTarget.hull = this.playerTarget.maxHull;
    this.playerTarget.shieldRegenTimer = 0;

    this.mission.start(this, this.enemyCapital);

    this.state = 'playing';
    this.menu.hide();
    this.hud.setVisible(true);
    this.input.setTouchVisibility(true);
    this.playerVisual.root.visible = true;
    this.applyCameraModeVisuals();
    this.setDifficulty(this.difficulty);
  }

  pauseMission(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.setTouchVisibility(false);
    this.menu.showPause();
  }

  resumeMission(): void {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.menu.hide();
    this.input.setTouchVisibility(true);
  }

  returnToMenu(): void {
    this.state = 'menu';
    this.clearAIShips();
    this.projectiles.clear();
    this.vfx.clear();
    this.trails.clear();
    this.buildCapitalShips();
    this.playerVisual.root.visible = false;
    this.hud.setVisible(false);
    this.input.setTouchVisibility(false);
    this.menu.showTitle(this.difficulty);
  }

  private applyCameraModeVisuals(): void {
    const isCockpit = this.cameraRig.mode === 'cockpit';
    this.cockpit.setVisible(isCockpit && this.state !== 'menu');
    this.playerVisual.lod.visible = !isCockpit && this.state !== 'menu';
    this.hud.setCameraMode(this.cameraRig.mode);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cameraRig.resize(w / h);
    this.postProcess.resize(w, h);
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

  private updateEngineTrails(): void {
    _activeTrailIds.clear();
    const camPos = this.cameraRig.camera.position;

    // Player twin ion trails (visible in 3rd-person chase view)
    if (this.playerTarget.alive && this.cameraRig.mode === 'chase') {
      const pColor = this.flight.isBoosting ? 0xfde047 : 0x5eead4;
      const pWidth = this.flight.isBoosting ? 0.56 : 0.34;
      for (const side of [-1, 1]) {
        const id = `player-${side}`;
        _activeTrailIds.add(id);
        _trailPos
          .set(side * 0.85, -0.05, 4.4)
          .applyQuaternion(this.flight.quaternion)
          .add(this.flight.position);
        this.trails.updateTrail(id, _trailPos, camPos, pColor, pWidth, true);
      }
    }

    // AI starfighter trails
    for (const s of this.aiShips) {
      if (!s.alive) continue;
      _activeTrailIds.add(s.id);
      _trailPos.set(0, 0, 4.2).applyQuaternion(s.quaternion).add(s.position);
      const col = s.faction === 'ally' ? 0x38bdf8 : s.archetype === 'bomber' ? 0xf97316 : 0xff4d4d;
      const w = s.archetype === 'bomber' ? 1.15 : 0.65;
      this.trails.updateTrail(s.id, _trailPos, camPos, col, w, true);
    }

    this.trails.hideUnused(_activeTrailIds);
  }

  private step(frameDt: number): void {
    const controls = this.input.poll();

    if (controls.pausePressed) {
      if (this.state === 'playing') this.pauseMission();
      else if (this.state === 'paused') this.resumeMission();
    }

    if (this.state === 'menu' || this.state === 'victory' || this.state === 'defeat') {
      this.menuOrbitAngle += frameDt * 0.14;
      const r = 560;
      const camX = Math.cos(this.menuOrbitAngle) * r;
      const camZ = -220 + Math.sin(this.menuOrbitAngle) * r;
      this.cameraRig.camera.position.set(camX, 155, camZ);
      this.cameraRig.camera.lookAt(0, 15, -360);
      this.vfx.update(frameDt);
      this.sceneManager.update(frameDt, this.cameraRig.camera.position, new THREE.Vector3(0, 0, -20));
      this.audio.updateContinuous(frameDt, false, 0, false, false, 0, false);
      return;
    }

    if (this.state === 'paused') {
      this.audio.updateContinuous(frameDt, false, 0, false, false, 0, false);
      return;
    }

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

    this.accumulator += frameDt;
    const fixedDt = TUNING.sim.fixedDt;
    while (this.accumulator >= fixedDt) {
      this.flight.update(fixedDt, controls, this.power);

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

      this.lastSnapshot = this.mission.update(
        fixedDt,
        this,
        this.playerTarget,
        this.alliedCapital,
        this.enemyCapital,
        this.aiShips
      );

      this.accumulator -= fixedDt;
      if (this.state !== 'playing') break;
    }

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
    this.updateEngineTrails();
    this.sceneManager.update(frameDt, this.flight.position, this.flight.velocity);
    this.audio.updateContinuous(
      frameDt,
      true,
      this.flight.throttle,
      this.flight.isBoosting,
      this.flight.isDrifting,
      this.weapons.lockProgress,
      this.weapons.isLocked
    );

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
      if (!gen.alive || !gen.targetable) continue;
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
      mission: this.lastSnapshot,
    });
  }

  private render(): void {
    this.postProcess.render(this.sceneManager.scene, this.cameraRig.camera);
  }
}
