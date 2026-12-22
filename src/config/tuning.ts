/**
 * ============================================================================
 * STARSPACE — Master Tuning Configuration
 * ============================================================================
 * All gameplay, flight physics, power management, combat, AI, difficulty,
 * mission, camera, graphics, and input tuning values live in this single file.
 */

export type PowerPreset = 'balanced' | 'engines' | 'weapons' | 'shields';
export type DifficultyLevel = 'recruit' | 'veteran' | 'ace';
export type CameraMode = 'cockpit' | 'chase';

export const TUNING = {
  /** Fixed simulation timestep (seconds) and frame clamp */
  sim: {
    fixedDt: 1 / 60,
    maxFrameDt: 0.05,
    arenaRadius: 2600,
    softBoundaryStart: 2200,
  },

  /** Player VX-7 Kestrel flight model */
  flight: {
    baseMaxSpeed: 135,          // m/s at 100% throttle (balanced power)
    minSpeed: 18,               // m/s at 0% throttle (forward cruise floor)
    reverseSpeed: -22,          // m/s when braking below 0%
    acceleration: 72,           // m/s^2 normal linear acceleration
    deceleration: 84,           // m/s^2 throttle reduction rate
    boostSpeedBonus: 110,       // m/s added while boosting
    boostAcceleration: 210,     // m/s^2 surge when engaging boost
    boostMaxEnergy: 100,
    boostDrainPerSec: 28,
    boostMinToEngage: 14,
    boostRechargePerSec: 12,    // base recharge (scaled by engine power)
    boostRechargeDelay: 0.75,   // seconds after releasing boost

    // Rotational handling (rad/s)
    pitchRate: 1.55,
    yawRate: 1.25,
    rollRate: 2.45,
    angularResponse: 7.5,       // higher = snappier, lower = heavier inertia
    driftAngularBonus: 1.38,    // faster nose authority while drifting
    driftLinearDrag: 0.42,      // low drag preserves momentum vector during drift
    normalLinearDrag: 3.8,      // how quickly velocity aligns with ship nose
    autoBankFromYaw: 0.35,      // subtle banking feel when yawing
    turnSpeedPenalty: 0.22,     // sweet-spot turning bonus around 50% throttle
    sweetSpotThrottle: 0.52,
    sweetSpotBonus: 1.22,
  },

  /** Power Management (Engines / Weapons / Shields) */
  power: {
    maxPipsPerSystem: 8,
    presets: {
      balanced: { engines: 4, weapons: 4, shields: 4 },
      engines:  { engines: 8, weapons: 2, shields: 2 },
      weapons:  { engines: 2, weapons: 8, shields: 2 },
      shields:  { engines: 2, weapons: 2, shields: 8 },
    } as Record<PowerPreset, { engines: number; weapons: number; shields: number }>,
    // Multipliers at 0 pips -> 4 pips (1.0) -> 8 pips
    engineSpeedRange: [0.82, 1.24] as [number, number],
    engineBoostRechargeRange: [0.45, 2.0] as [number, number],
    weaponCoolingRange: [0.6, 1.85] as [number, number],
    weaponDamageRange: [0.85, 1.22] as [number, number],
    shieldRegenRange: [0.35, 2.2] as [number, number],
    shieldResistRange: [0.88, 1.2] as [number, number],
  },

  /** First-person Cockpit & Third-person Chase Camera */
  camera: {
    fovCockpit: 68,
    fovChase: 72,
    boostFovAdd: 11,
    fovLerpRate: 6.5,
    near: 0.25,
    far: 9500,

    // Cockpit pilot eye offset relative to ship center
    cockpitOffset: { x: 0, y: 1.05, z: -0.65 },
    cockpitSwayPos: 0.08,
    cockpitSwayRot: 0.045,

    // Chase camera offset behind and above ship
    chaseOffset: { x: 0, y: 3.4, z: 12.5 },
    chaseLookAhead: 32,
    chasePosLerp: 9.5,
    chaseRotLerp: 8.5,

    // Screen shake decay
    shakeDecay: 4.5,
    maxShakeOffset: 0.55,
    maxShakeRoll: 0.06,
  },

  /** Input responsiveness & deadzones */
  input: {
    mouseMaxRadiusPx: 180,
    mouseDeadzone: 0.05,
    mouseSensitivity: 1.0,
    mouseInvertY: false,
    gamepadDeadzone: 0.14,
    throttleKeyRate: 0.85,      // full 0->1 sweep per second
    touchStickMaxPx: 54,
    touchDeadzone: 0.08,
  },

  /** Combat: Weapons, Missiles, Countermeasures, Shields & Hull */
  combat: {
    playerMaxShield: 120,
    playerMaxHull: 100,
    shieldRegenPerSec: 11,
    shieldRegenDelay: 3.2,

    laserSpeed: 540,
    laserRange: 1150,
    laserFireInterval: 0.125,   // 8 shots/sec alternating barrels
    laserDamage: 14,
    laserHeatPerShot: 6.8,
    laserCoolPerSec: 26,
    laserOverheatPenaltySec: 1.75,
    laserConvergenceDist: 420,
    laserPoolSize: 240,

    missileMaxAmmo: 8,
    missileLockTime: 1.45,
    missileLockAngleDeg: 18,
    missileLockRange: 950,
    missileSpeed: 295,
    missileTurnRate: 3.2,
    missileDamage: 85,
    missileLifetime: 5.5,
    missileCooldown: 1.6,
    missilePoolSize: 40,

    countermeasureMaxAmmo: 6,
    countermeasureCooldown: 4.5,
    countermeasureRadius: 210,
    countermeasureDuration: 2.2,
  },

  /** Radar & Targeting */
  targeting: {
    radarRange: 1400,
    maxTargetRange: 2200,
    leadMaxIterations: 2,
  },

  /** Enemy & Ally Archetypes */
  ships: {
    wingman: {
      name: 'VX-7 Kestrel',
      maxShield: 110,
      maxHull: 95,
      maxSpeed: 128,
      turnRate: 1.65,
      fireInterval: 0.24,
      laserDamage: 11,
      radius: 4.6,
    },
    fighter: {
      name: 'DR-4 Jackal',
      maxShield: 65,
      maxHull: 70,
      maxSpeed: 118,
      turnRate: 1.55,
      fireInterval: 0.3,
      laserDamage: 8,
      radius: 4.5,
    },
    interceptor: {
      name: 'DR-9 Viper',
      maxShield: 40,
      maxHull: 45,
      maxSpeed: 148,
      turnRate: 2.15,
      fireInterval: 0.2,
      laserDamage: 6.5,
      radius: 3.8,
    },
    bomber: {
      name: 'DR-6 Anvil',
      maxShield: 120,
      maxHull: 155,
      maxSpeed: 88,
      turnRate: 0.95,
      fireInterval: 0.48,
      laserDamage: 14,
      torpedoDamage: 110,
      radius: 6.2,
    },
    turret: {
      name: 'Dominion Flak Battery',
      maxShield: 0,
      maxHull: 95,
      fireInterval: 0.65,
      laserDamage: 10,
      range: 920,
      radius: 6.5,
    },
    alliedCapital: {
      name: 'ACS Solstice',
      maxShield: 900,
      maxHull: 1400,
      length: 260,
    },
    enemyCapital: {
      name: 'VDS Dreadspire',
      shieldGenHull: 240,
      reactorHull: 360,
      length: 320,
    },
  },

  /** AI Behavior & Difficulty Multipliers */
  ai: {
    evadeHealthThreshold: 0.45,
    evadeDuration: 2.4,
    attackBreakoffDist: 115,
    regroupDistance: 360,
    difficulties: {
      recruit: {
        label: 'Recruit',
        aiAccuracy: 0.55,
        aiDamageScale: 0.65,
        aiFireRateScale: 0.72,
        aiEvadeChance: 0.3,
        playerShieldScale: 1.25,
      },
      veteran: {
        label: 'Veteran',
        aiAccuracy: 0.78,
        aiDamageScale: 1.0,
        aiFireRateScale: 1.0,
        aiEvadeChance: 0.55,
        playerShieldScale: 1.0,
      },
      ace: {
        label: 'Ace',
        aiAccuracy: 0.94,
        aiDamageScale: 1.35,
        aiFireRateScale: 1.25,
        aiEvadeChance: 0.82,
        playerShieldScale: 0.85,
      },
    } as Record<
      DifficultyLevel,
      {
        label: string;
        aiAccuracy: number;
        aiDamageScale: number;
        aiFireRateScale: number;
        aiEvadeChance: number;
        playerShieldScale: number;
      }
    >,
  },

  /** Graphics, Performance & Mobile Scaling */
  graphics: {
    maxPixelRatioDesktop: 2.0,
    maxPixelRatioMobile: 1.5,
    starCount: 2400,
    speedDustCount: 220,
    asteroidCount: 95,
    bloomStrengthDesktop: 0.62,
    bloomStrengthMobile: 0.35,
    bloomRadius: 0.45,
    bloomThreshold: 0.72,
    lodNearDist: 160,
    lodMidDist: 480,
  },
} as const;
