import * as THREE from 'three';
import { TUNING, type DifficultyLevel } from '../config/tuning';
import type { CombatTarget } from '../combat/CombatEntity';
import type { ProjectileSystem } from '../combat/ProjectileSystem';
import { AIShip } from '../entities/AIShip';
import { FormationManager } from './FormationManager';

const _toTarget = new THREE.Vector3();
const _leadPos = new THREE.Vector3();
const _steerPoint = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _idQuat = new THREE.Quaternion();

/**
 * Drives all autonomous AI starfighters (Allied Wingmen + Enemy Fighters, Interceptors, Bombers)
 * through the 5-state tactical FSM:
 *   patrol -> pursue -> attack_run -> evade / regroup
 * with squad formations and Recruit / Veteran / Ace difficulty scaling.
 */
export class AIController {
  private patrolClock = 0;

  update(
    dt: number,
    ships: AIShip[],
    allCombatants: CombatTarget[],
    playerTarget: CombatTarget,
    playerQuat: THREE.Quaternion,
    alliedCapital: CombatTarget | null,
    enemyCapital: CombatTarget | null,
    projectiles: ProjectileSystem,
    difficulty: DifficultyLevel
  ): void {
    this.patrolClock += dt;
    const diff = TUNING.ai.difficulties[difficulty];

    // Map living squad leaders for formation anchoring
    const squadLeaders = new Map<string, AIShip>();
    for (const s of ships) {
      if (!s.alive) continue;
      if (!squadLeaders.has(s.squadId) || s.slotIndex === 0) {
        squadLeaders.set(s.squadId, s);
      }
    }

    for (const ship of ships) {
      if (!ship.alive) continue;
      ship.updatePassive(dt, difficulty);
      ship.stateTimer -= dt;

      // 1. Acquire / validate target based on ship role
      ship.currentTarget = this.pickTarget(
        ship,
        allCombatants,
        playerTarget,
        alliedCapital,
        enemyCapital
      );

      // 2. Finite State Machine transitions & steering
      const tgt = ship.currentTarget;

      if (ship.state === 'evade') {
        // Corkscrew / high-G jink away from fire
        const jink = Math.sin(this.patrolClock * 5.2 + ship.slotIndex * 1.9);
        _steerPoint
          .copy(ship.position)
          .addScaledVector(ship.evadeVector, 180)
          .add(new THREE.Vector3(jink * 55, Math.cos(this.patrolClock * 4) * 45, 0));

        ship.steerToward(_steerPoint, 1.08, dt);

        // Veteran / Ace fighters pop flares while evading
        if (
          ship.faction === 'enemy' &&
          ship.flareCooldown <= 0 &&
          Math.random() < diff.aiEvadeChance * dt
        ) {
          projectiles.deployCountermeasure(ship.position, ship.velocity, ship.faction);
          ship.flareCooldown = 8.5;
        }

        if (ship.stateTimer <= 0) {
          ship.state = 'regroup';
          ship.stateTimer = 2.6;
        }
        continue;
      }

      if (ship.state === 'regroup') {
        // Pull back toward squad leader or home formation slot before starting a new pass
        const leader = squadLeaders.get(ship.squadId);
        if (ship.archetype === 'wingman' && playerTarget.alive) {
          FormationManager.getSlotPosition(
            playerTarget.position,
            playerQuat,
            'escort',
            ship.slotIndex,
            _steerPoint
          );
        } else if (leader && leader !== ship && leader.alive) {
          FormationManager.getSlotPosition(
            leader.position,
            leader.quaternion,
            ship.archetype === 'bomber' ? 'finger_four' : 'wedge',
            ship.slotIndex,
            _steerPoint
          );
        } else {
          // Pull away from target to re-establish firing corridor
          if (tgt && tgt.alive) {
            _toTarget.subVectors(ship.position, tgt.position).normalize();
            _steerPoint.copy(ship.position).addScaledVector(_toTarget, 220);
          } else {
            _steerPoint.copy(ship.homePoint);
          }
        }

        ship.steerToward(_steerPoint, 0.95, dt);

        if (ship.stateTimer <= 0) {
          ship.state = tgt && tgt.alive ? 'pursue' : 'patrol';
          ship.stateTimer = 4.0;
        }
        continue;
      }

      if (!tgt || !tgt.alive) {
        // PATROL: Hold formation around player (wingmen) or orbit sector corridor
        ship.state = 'patrol';
        if (ship.archetype === 'wingman' && playerTarget.alive) {
          FormationManager.getSlotPosition(
            playerTarget.position,
            playerQuat,
            'escort',
            ship.slotIndex,
            _steerPoint
          );
        } else {
          const leader = squadLeaders.get(ship.squadId);
          if (leader && leader !== ship && leader.alive) {
            FormationManager.getSlotPosition(
              leader.position,
              leader.quaternion,
              'wedge',
              ship.slotIndex,
              _steerPoint
            );
          } else {
            const angle = this.patrolClock * 0.25 + ship.slotIndex * 1.1;
            _steerPoint.set(
              ship.homePoint.x + Math.cos(angle) * 210,
              ship.homePoint.y + Math.sin(angle * 1.5) * 45,
              ship.homePoint.z + Math.sin(angle) * 210
            );
          }
        }
        ship.steerToward(_steerPoint, 0.72, dt);
        continue;
      }

      // Compute distance & lead intercept to target
      const dist = ship.position.distanceTo(tgt.position);
      const flightTime = Math.min(1.8, dist / TUNING.combat.laserSpeed);
      _leadPos.copy(tgt.position).addScaledVector(tgt.velocity, flightTime);

      if (ship.state === 'patrol') {
        ship.state = 'pursue';
      }

      if (ship.state === 'pursue') {
        // Wingmen stay loose escort unless enemy is within engagement envelope
        const engageRange = ship.archetype === 'bomber' ? 760 : 560;
        const leader = squadLeaders.get(ship.squadId);
        if (dist > engageRange && leader && leader !== ship && leader.alive) {
          // Approach in formation!
          FormationManager.getSlotPosition(
            leader.position,
            leader.quaternion,
            ship.archetype === 'bomber' ? 'finger_four' : 'wedge',
            ship.slotIndex,
            _steerPoint
          );
          ship.steerToward(_steerPoint, 0.98, dt);
        } else {
          ship.steerToward(_leadPos, 1.0, dt);
        }

        if (dist <= engageRange) {
          ship.state = 'attack_run';
          ship.stateTimer = ship.archetype === 'bomber' ? 5.5 : 4.2;
        }
        continue;
      }

      // ATTACK_RUN: Align nose onto lead point, fire weapons, break off before collision
      if (ship.state === 'attack_run') {
        const breakoff =
          tgt.archetype === 'capital'
            ? TUNING.ai.attackBreakoffDist + 105
            : TUNING.ai.attackBreakoffDist;

        ship.steerToward(_leadPos, ship.archetype === 'interceptor' ? 1.06 : 0.88, dt);

        ship.getForward(_forward);
        _toTarget.subVectors(_leadPos, ship.position).normalize();
        const aimDot = _forward.dot(_toTarget);

        // Fire primary lasers when nose is roughly lined up
        if (aimDot > 0.91 && dist < 820 && ship.fireCooldown <= 0) {
          const isEnemy = ship.faction === 'enemy';
          const spread = isEnemy ? (1 - diff.aiAccuracy) * 0.08 : 0.025;
          const offset = ship.visual.muzzleOffsets[Math.floor(Math.random() * ship.visual.muzzleOffsets.length)];
          _muzzle.copy(offset).applyQuaternion(ship.quaternion).add(ship.position);
          _fireDir
            .copy(_toTarget)
            .add(
              new THREE.Vector3(
                (Math.random() - 0.5) * spread,
                (Math.random() - 0.5) * spread,
                (Math.random() - 0.5) * spread
              )
            )
            .normalize();

          const dmg = ship.laserDamage * (isEnemy ? diff.aiDamageScale : 1.0);
          projectiles.spawnLaser(_muzzle, _fireDir, ship.faction, ship.id, dmg, 490);
          const rateScale = isEnemy ? diff.aiFireRateScale : 1.0;
          ship.fireCooldown = ship.fireInterval / Math.max(0.5, rateScale);
        }

        // Bombers launch heavy proton torpedoes at capital ship; Ace fighters occasionally fire missiles
        if (
          aimDot > 0.92 &&
          dist < 780 &&
          dist > 170 &&
          ship.torpedoCooldown <= 0
        ) {
          if (ship.archetype === 'bomber' && tgt.archetype === 'capital') {
            projectiles.spawnMissile(
              ship.position,
              _toTarget,
              ship.faction,
              ship.id,
              tgt,
              TUNING.ships.bomber.torpedoDamage * diff.aiDamageScale
            );
            ship.torpedoCooldown = 7.5 / Math.max(0.7, diff.aiFireRateScale);
          } else if (
            ship.faction === 'enemy' &&
            ship.archetype === 'fighter' &&
            difficulty !== 'recruit' &&
            tgt === playerTarget
          ) {
            projectiles.spawnMissile(
              ship.position,
              _toTarget,
              ship.faction,
              ship.id,
              playerTarget,
              26 * diff.aiDamageScale
            );
            ship.torpedoCooldown = difficulty === 'ace' ? 11.0 : 16.0;
          }
        }

        // Break off into regroup pass if too close or timer expired
        if (dist < breakoff || ship.stateTimer <= 0) {
          ship.state = 'regroup';
          ship.stateTimer = 2.8 + Math.random() * 1.4;
          // Give slight lateral turn so breakoffs look cinematic
          const side = ship.slotIndex % 2 === 0 ? 1 : -1;
          ship.homePoint
            .copy(ship.position)
            .add(new THREE.Vector3(side * 160, 45, 0).applyQuaternion(_idQuat));
        }
      }
    }
  }

  private pickTarget(
    ship: AIShip,
    allCombatants: CombatTarget[],
    playerTarget: CombatTarget,
    alliedCapital: CombatTarget | null,
    enemyCapital: CombatTarget | null
  ): CombatTarget | null {
    // Bombers prioritize opposing capital ship above all else
    if (ship.archetype === 'bomber') {
      if (ship.faction === 'enemy' && alliedCapital && alliedCapital.alive) {
        return alliedCapital;
      }
      if (ship.faction === 'ally' && enemyCapital && enemyCapital.alive) {
        return enemyCapital;
      }
    }

    // Keep current living fighter target if reasonably close
    if (
      ship.currentTarget &&
      ship.currentTarget.alive &&
      ship.currentTarget.faction !== ship.faction &&
      ship.currentTarget.position.distanceTo(ship.position) < 1100
    ) {
      return ship.currentTarget;
    }

    // Find closest hostile starfighter/turret (allied wingmen prioritize bombers threatening flagship!)
    let best: CombatTarget | null = null;
    let bestScore = Infinity;

    for (const c of allCombatants) {
      if (!c.alive || c.faction === ship.faction) continue;
      if (c.archetype === 'capital') continue;
      if (c.archetype === 'reactor' && !c.targetable) continue;

      let score = c.position.distanceTo(ship.position);
      if (ship.archetype === 'wingman' && c.archetype === 'bomber') {
        score *= 0.65; // Wingmen actively screen enemy bombers!
      }
      if (ship.faction === 'enemy' && c === playerTarget && ship.archetype === 'interceptor') {
        score *= 0.8; // Interceptors love dueling the player
      }
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }

    return best;
  }
}
