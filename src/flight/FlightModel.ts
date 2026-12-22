import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { EventBus } from '../core/EventBus';
import type { ControlState } from '../input/InputManager';
import type { PowerSystem } from './PowerSystem';

const _forward = new THREE.Vector3();
const _desiredVel = new THREE.Vector3();
const _qPitch = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

/**
 * Arcade-sim starfighter flight model inspired by Star Wars: Squadrons.
 * Features weighty angular inertia, sweet-spot throttle maneuverability,
 * capacitor-based Boost, and velocity-decoupled Drift slides.
 */
export class FlightModel {
  readonly position = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  readonly velocity = new THREE.Vector3();

  /** Smoothed local angular rates (rad/s) */
  pitchVel = 0;
  yawVel = 0;
  rollVel = 0;

  /** Throttle [0..1] */
  throttle = 0.45;
  speed = 0;
  forwardSpeed = 0;

  /** Boost capacitor [0..100] */
  boostEnergy: number = TUNING.flight.boostMaxEnergy;
  isBoosting = false;
  isDrifting = false;
  private boostCooldownTimer = 0;

  /** Visual G-force telemetry for cockpit sway */
  readonly localAccel = new THREE.Vector3();
  private readonly prevVelocity = new THREE.Vector3();

  constructor(private readonly bus: EventBus) {
    this.reset(new THREE.Vector3(0, 18, 220));
  }

  reset(spawnPos: THREE.Vector3, lookAtPos?: THREE.Vector3): void {
    this.position.copy(spawnPos);
    this.quaternion.identity();
    if (lookAtPos) {
      const m = new THREE.Matrix4().lookAt(spawnPos, lookAtPos, new THREE.Vector3(0, 1, 0));
      this.quaternion.setFromRotationMatrix(m);
    }
    this.throttle = 0.45;
    this.boostEnergy = TUNING.flight.boostMaxEnergy;
    this.isBoosting = false;
    this.isDrifting = false;
    this.boostCooldownTimer = 0;
    this.pitchVel = 0;
    this.yawVel = 0;
    this.rollVel = 0;

    _forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    const startSpeed = TUNING.flight.baseMaxSpeed * 0.45;
    this.velocity.copy(_forward).multiplyScalar(startSpeed);
    this.prevVelocity.copy(this.velocity);
    this.speed = startSpeed;
    this.forwardSpeed = startSpeed;
  }

  update(dt: number, controls: ControlState, power: PowerSystem): void {
    const f = TUNING.flight;

    // 1. Update throttle from delta or absolute slider
    if (controls.throttleAbsolute !== null) {
      this.throttle = THREE.MathUtils.clamp(controls.throttleAbsolute, 0, 1);
    } else if (controls.throttleDelta !== 0) {
      this.throttle = THREE.MathUtils.clamp(
        this.throttle + controls.throttleDelta * TUNING.input.throttleKeyRate * dt,
        0,
        1
      );
    }

    // 2. Boost & Drift logic
    const wasBoosting = this.isBoosting;
    const wasDrifting = this.isDrifting;

    // Drift: decouple velocity vector while holding drift (requires momentum or active boost)
    const canDrift = this.speed > 45;
    this.isDrifting = controls.drift && canDrift;

    if (controls.boost && !this.isDrifting) {
      if (this.isBoosting || this.boostEnergy >= f.boostMinToEngage) {
        this.isBoosting = true;
      }
    } else {
      this.isBoosting = false;
    }

    if (this.isBoosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - f.boostDrainPerSec * dt);
      this.boostCooldownTimer = f.boostRechargeDelay;
      if (this.boostEnergy <= 0.1) {
        this.isBoosting = false;
      }
    } else {
      if (this.boostCooldownTimer > 0) {
        this.boostCooldownTimer -= dt;
      } else {
        this.boostEnergy = Math.min(
          f.boostMaxEnergy,
          this.boostEnergy + f.boostRechargePerSec * power.boostRechargeMult * dt
        );
      }
    }

    if (wasBoosting !== this.isBoosting) {
      this.bus.emit('boostState', { active: this.isBoosting });
    }
    if (wasDrifting !== this.isDrifting) {
      this.bus.emit('driftState', { active: this.isDrifting });
    }

    // 3. Sweet-spot agility curve (peak turn authority near 52% throttle or while drifting)
    const distFromSweetSpot = Math.abs(this.throttle - f.sweetSpotThrottle);
    const sweetSpotFactor = Math.max(0, 1 - distFromSweetSpot / 0.52);
    let agilityMult = 1 - f.turnSpeedPenalty + sweetSpotFactor * (f.sweetSpotBonus - (1 - f.turnSpeedPenalty));
    if (this.isDrifting) {
      agilityMult *= f.driftAngularBonus;
    } else if (this.isBoosting) {
      agilityMult *= 0.86; // slightly heavier nose during full afterburner
    }

    // 4. Weighty angular velocity integration
    const targetPitch = controls.pitch * f.pitchRate * agilityMult;
    const targetYaw = controls.yaw * f.yawRate * agilityMult;
    const targetRoll = (controls.roll - controls.yaw * f.autoBankFromYaw) * f.rollRate * agilityMult;

    const angAlpha = 1 - Math.exp(-f.angularResponse * dt);
    this.pitchVel = THREE.MathUtils.lerp(this.pitchVel, targetPitch, angAlpha);
    this.yawVel = THREE.MathUtils.lerp(this.yawVel, targetYaw, angAlpha);
    this.rollVel = THREE.MathUtils.lerp(this.rollVel, targetRoll, angAlpha);

    _qPitch.setFromAxisAngle(_axisX, this.pitchVel * dt);
    _qYaw.setFromAxisAngle(_axisY, this.yawVel * dt);
    _qRoll.setFromAxisAngle(_axisZ, this.rollVel * dt);

    this.quaternion.multiply(_qYaw).multiply(_qPitch).multiply(_qRoll).normalize();

    // 5. Linear velocity & drift decoupling
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion);

    const maxThrottleSpeed = f.baseMaxSpeed * power.engineSpeedMult;
    let targetSpeed = THREE.MathUtils.lerp(f.minSpeed, maxThrottleSpeed, this.throttle);
    if (this.isBoosting) {
      targetSpeed = maxThrottleSpeed + f.boostSpeedBonus;
    }

    if (this.isDrifting) {
      // Preserve inertia vector with low drag so player can whip the nose around while sliding
      const driftDecay = Math.exp(-f.driftLinearDrag * dt);
      this.velocity.multiplyScalar(driftDecay);
      // Slight thruster nudge along current nose so drift feels alive
      this.velocity.addScaledVector(_forward, f.acceleration * 0.25 * dt);
    } else {
      _desiredVel.copy(_forward).multiplyScalar(targetSpeed);
      const accelRate = this.isBoosting
        ? f.boostAcceleration
        : targetSpeed > this.speed
          ? f.acceleration
          : f.deceleration;

      // Blend vector direction toward nose + accelerate magnitude smoothly
      const alignAlpha = 1 - Math.exp(-f.normalLinearDrag * dt);
      this.velocity.lerp(_desiredVel, alignAlpha);

      const currentLen = this.velocity.length();
      if (currentLen > 0.001) {
        const speedDiff = targetSpeed - currentLen;
        const maxStep = accelRate * dt;
        const nextLen = currentLen + THREE.MathUtils.clamp(speedDiff, -maxStep, maxStep);
        this.velocity.multiplyScalar(nextLen / currentLen);
      } else {
        this.velocity.copy(_desiredVel);
      }
    }

    // 6. Integrate world position & enforce soft arena return force
    this.position.addScaledVector(this.velocity, dt);
    const distFromOrigin = this.position.length();
    if (distFromOrigin > TUNING.sim.softBoundaryStart) {
      const overshoot = (distFromOrigin - TUNING.sim.softBoundaryStart) / (TUNING.sim.arenaRadius - TUNING.sim.softBoundaryStart);
      const pullStrength = Math.min(1.5, overshoot) * 140;
      this.velocity.addScaledVector(this.position, (-pullStrength / distFromOrigin) * dt);
    }

    // 7. Compute speed & local acceleration for cockpit G-force sway
    this.speed = this.velocity.length();
    this.forwardSpeed = this.velocity.dot(_forward);
    this.localAccel
      .copy(this.velocity)
      .sub(this.prevVelocity)
      .divideScalar(Math.max(dt, 0.0001));
    this.prevVelocity.copy(this.velocity);
  }

  getForward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.quaternion);
  }

  getUp(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 1, 0).applyQuaternion(this.quaternion);
  }

  getRight(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(this.quaternion);
  }
}
