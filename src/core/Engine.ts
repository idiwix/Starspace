import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import { EventBus } from './EventBus';
import { InputManager } from '../input/InputManager';
import { PowerSystem } from '../flight/PowerSystem';
import { FlightModel } from '../flight/FlightModel';
import { CameraRig } from '../flight/CameraRig';
import { SceneManager } from '../rendering/SceneManager';
import { ShipFactory, type ShipVisual } from '../rendering/ShipFactory';
import { CockpitRig } from '../rendering/CockpitRig';
import { HUDController } from '../ui/HUDController';

/**
 * Core game engine orchestrating the fixed-timestep simulation loop,
 * renderer lifecycle, player starfighter, cockpit/chase views, and HUD.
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
  readonly hud: HUDController;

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

    this.hud = new HUDController(hudRoot);
    this.applyCameraModeVisuals();

    this.bus.on('cameraChanged', () => this.applyCameraModeVisuals());
    window.addEventListener('resize', this.handleResize);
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

    // Fixed-timestep physics accumulator
    this.accumulator += frameDt;
    const fixedDt = TUNING.sim.fixedDt;
    while (this.accumulator >= fixedDt) {
      this.flight.update(fixedDt, controls, this.power);
      this.accumulator -= fixedDt;
    }

    // Sync player ship transform & thruster glow intensity
    this.playerVisual.root.position.copy(this.flight.position);
    this.playerVisual.root.quaternion.copy(this.flight.quaternion);
    const engineScaleZ = this.flight.isBoosting
      ? 2.2
      : 0.7 + this.flight.throttle * 1.1;
    for (const glow of this.playerVisual.engineGlows) {
      glow.scale.set(1, engineScaleZ, 1);
      (glow.material as THREE.MeshBasicMaterial).color.setHex(
        this.flight.isBoosting ? 0xfde047 : 0x5eead4
      );
    }

    this.cameraRig.update(frameDt, this.flight);
    this.sceneManager.update(frameDt, this.flight.position, this.flight.velocity);

    const blips = this.sceneManager.landmarks;
    this.cockpit.update(
      frameDt,
      this.flight,
      this.power,
      { shieldPct: 1, hullPct: 1, heatPct: 0, missiles: TUNING.combat.missileMaxAmmo },
      blips
    );
    this.hud.update(frameDt, this.flight, this.power, controls, blips);
  }

  private render(): void {
    this.renderer.render(this.sceneManager.scene, this.cameraRig.camera);
  }
}
