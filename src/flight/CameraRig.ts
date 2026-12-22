import * as THREE from 'three';
import { TUNING, type CameraMode } from '../config/tuning';
import type { EventBus } from '../core/EventBus';
import type { FlightModel } from './FlightModel';

const _offset = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _up = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _shakeQuat = new THREE.Quaternion();
const _axisZ = new THREE.Vector3(0, 0, 1);

/**
 * Switches smoothly between First-Person 3D Cockpit view (with G-force sway)
 * and Third-Person spring-damped Chase view, plus dynamic FOV & screen shake.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'cockpit';

  private shakeIntensity = 0;
  private shakeTime = 0;
  private initialized = false;

  // Smoothed sway for cockpit immersion
  private swayPitch = 0;
  private swayYaw = 0;

  constructor(
    aspect: number,
    private readonly bus: EventBus
  ) {
    this.camera = new THREE.PerspectiveCamera(
      TUNING.camera.fovCockpit,
      aspect,
      TUNING.camera.near,
      TUNING.camera.far
    );

    this.bus.on('shake', ({ intensity }) => {
      this.addShake(intensity);
    });
  }

  toggleMode(): CameraMode {
    this.mode = this.mode === 'cockpit' ? 'chase' : 'cockpit';
    this.initialized = false;
    this.bus.emit('cameraChanged', { mode: this.mode });
    return this.mode;
  }

  setMode(mode: CameraMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.initialized = false;
    this.bus.emit('cameraChanged', { mode: this.mode });
  }

  addShake(intensity: number): void {
    this.shakeIntensity = Math.min(1.5, this.shakeIntensity + intensity);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, flight: FlightModel): void {
    const cfg = TUNING.camera;

    // 1. Dynamic FOV surge during boost
    const baseFov = this.mode === 'cockpit' ? cfg.fovCockpit : cfg.fovChase;
    const speedRatio = THREE.MathUtils.clamp(
      (flight.speed - TUNING.flight.baseMaxSpeed * 0.5) / (TUNING.flight.boostSpeedBonus + 40),
      0,
      1
    );
    const desiredFov = baseFov + (flight.isBoosting ? cfg.boostFovAdd : speedRatio * 4.5);
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(
        this.camera.fov,
        desiredFov,
        1 - Math.exp(-cfg.fovLerpRate * dt)
      );
      this.camera.updateProjectionMatrix();
    }

    // 2. Position & orientation per camera mode
    if (this.mode === 'cockpit') {
      const swayAlpha = 1 - Math.exp(-8 * dt);
      this.swayPitch = THREE.MathUtils.lerp(this.swayPitch, -flight.pitchVel * cfg.cockpitSwayRot, swayAlpha);
      this.swayYaw = THREE.MathUtils.lerp(this.swayYaw, -flight.yawVel * cfg.cockpitSwayRot, swayAlpha);

      _offset.set(
        cfg.cockpitOffset.x + this.swayYaw * 0.65,
        cfg.cockpitOffset.y + this.swayPitch * 0.65,
        cfg.cockpitOffset.z + (flight.isBoosting ? 0.12 : 0)
      );
      _offset.applyQuaternion(flight.quaternion);
      this.camera.position.copy(flight.position).add(_offset);

      this.camera.quaternion.copy(flight.quaternion);
      // Subtle head-lag tilt
      _shakeQuat.setFromEuler(new THREE.Euler(this.swayPitch, this.swayYaw, -flight.rollVel * 0.025));
      this.camera.quaternion.multiply(_shakeQuat);
    } else {
      // Third-person chase camera
      _offset.set(
        cfg.chaseOffset.x - flight.yawVel * 0.9,
        cfg.chaseOffset.y - flight.pitchVel * 0.6,
        cfg.chaseOffset.z + (flight.isBoosting ? 2.4 : 0)
      );
      _offset.applyQuaternion(flight.quaternion);
      _targetPos.copy(flight.position).add(_offset);

      _lookAt.set(0, 0.8, -cfg.chaseLookAhead).applyQuaternion(flight.quaternion).add(flight.position);
      _up.set(0, 1, 0).applyQuaternion(flight.quaternion);

      _lookMat.lookAt(_targetPos, _lookAt, _up);
      _targetQuat.setFromRotationMatrix(_lookMat);

      if (!this.initialized) {
        this.camera.position.copy(_targetPos);
        this.camera.quaternion.copy(_targetQuat);
        this.initialized = true;
      } else {
        const posAlpha = 1 - Math.exp(-cfg.chasePosLerp * dt);
        const rotAlpha = 1 - Math.exp(-cfg.chaseRotLerp * dt);
        this.camera.position.lerp(_targetPos, posAlpha);
        this.camera.quaternion.slerp(_targetQuat, rotAlpha);
      }
    }

    // 3. Apply screen shake (keep translational shake subtle in cockpit so camera stays inside canopy)
    if (this.shakeIntensity > 0.002) {
      this.shakeTime += dt * 42;
      const amp = this.shakeIntensity * this.shakeIntensity;
      const posScale = this.mode === 'cockpit' ? 0.14 : 1.0;
      const sx =
        (Math.sin(this.shakeTime * 1.7) + Math.cos(this.shakeTime * 3.1)) *
        0.5 *
        cfg.maxShakeOffset *
        amp *
        posScale;
      const sy =
        (Math.cos(this.shakeTime * 2.3) + Math.sin(this.shakeTime * 2.9)) *
        0.5 *
        cfg.maxShakeOffset *
        amp *
        posScale;
      const sr = Math.sin(this.shakeTime * 2.7) * cfg.maxShakeRoll * amp;

      _offset.set(sx, sy, 0).applyQuaternion(this.camera.quaternion);
      this.camera.position.add(_offset);
      _shakeQuat.setFromAxisAngle(_axisZ, sr);
      this.camera.quaternion.multiply(_shakeQuat);

      this.shakeIntensity = Math.max(0, this.shakeIntensity - cfg.shakeDecay * dt);
    }
  }
}
