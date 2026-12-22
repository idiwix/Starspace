import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TUNING } from '../config/tuning';

/**
 * Post-processing pipeline adding Art Bible tuned UnrealBloomPass for
 * ion thrusters, laser bolts, explosions, and Dreadspire's reactor core.
 */
export class PostProcessingPipeline {
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  enabled = true;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    isMobile: boolean
  ) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    const strength = isMobile
      ? TUNING.graphics.bloomStrengthMobile
      : TUNING.graphics.bloomStrengthDesktop;

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      strength,
      TUNING.graphics.bloomRadius,
      TUNING.graphics.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  resize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }
}
