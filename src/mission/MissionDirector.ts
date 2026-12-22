import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { CombatTarget } from '../combat/CombatEntity';
import type { AIShip } from '../entities/AIShip';
import type { CapitalShip } from '../entities/CapitalShip';

export type MissionPhase = 1 | 2 | 3;

export interface MissionSnapshot {
  phase: MissionPhase;
  phaseTitle: string;
  objectiveText: string;
  elapsedSec: number;
  solsticePct: number;
  dreadspirePct: number;
  dreadspireLabel: string;
  hostileFightersLeft: number;
}

export interface MissionSpawnHost {
  spawnAIShip(
    archetype: 'wingman' | 'fighter' | 'interceptor' | 'bomber',
    callsign: string,
    pos: THREE.Vector3,
    squadId: string,
    slotIndex: number
  ): AIShip;
}

/**
 * Orchestrates the 3-phase fleet battle:
 *   Phase 1: Defeat the Valkor Dominion fighter screen
 *   Phase 2: Disable VDS Dreadspire's dorsal Shield Generators
 *   Phase 3: Destroy Dreadspire's exposed Reactor Core while protecting ACS Solstice
 */
export class MissionDirector {
  phase: MissionPhase = 1;
  elapsedSec = 0;
  ended = false;
  victory = false;
  endReason = '';

  private phase1Ships: AIShip[] = [];
  private reinforcementTimer = 0;
  private waveNumber = 0;
  private solsticeWarned50 = false;
  private solsticeWarned25 = false;

  constructor(private readonly bus: EventBus) {}

  start(
    host: MissionSpawnHost,
    enemyCapital: CapitalShip
  ): void {
    this.phase = 1;
    this.elapsedSec = 0;
    this.ended = false;
    this.victory = false;
    this.endReason = '';
    this.phase1Ships = [];
    this.reinforcementTimer = 14;
    this.waveNumber = 1;
    this.solsticeWarned50 = false;
    this.solsticeWarned25 = false;

    // Gate Dreadspire shield generators until Phase 2 (turrets remain targetable!)
    for (const gen of enemyCapital.shieldGenerators) {
      gen.targetable = false;
    }
    if (enemyCapital.reactor) {
      enemyCapital.reactor.targetable = false;
    }

    // Allied Vanguard Wingmen
    host.spawnAIShip('wingman', 'VANGUARD-2 SABLE', new THREE.Vector3(-34, 38, 390), 'vanguard', 0);
    host.spawnAIShip('wingman', 'VANGUARD-3 ROOK', new THREE.Vector3(34, 26, 390), 'vanguard', 1);

    // Phase 1 Enemy Fighter Screen (3 Jackals + 2 Vipers + 1 Bomber)
    this.phase1Ships.push(
      host.spawnAIShip('fighter', 'JACKAL-1', new THREE.Vector3(-75, 42, -165), 'screen-a', 0),
      host.spawnAIShip('fighter', 'JACKAL-2', new THREE.Vector3(-110, 50, -195), 'screen-a', 1),
      host.spawnAIShip('fighter', 'JACKAL-3', new THREE.Vector3(-42, 34, -195), 'screen-a', 2),
      host.spawnAIShip('interceptor', 'VIPER-1', new THREE.Vector3(95, 58, -220), 'screen-b', 0),
      host.spawnAIShip('interceptor', 'VIPER-2', new THREE.Vector3(128, 48, -245), 'screen-b', 1),
      host.spawnAIShip('bomber', 'ANVIL-1', new THREE.Vector3(0, 70, -420), 'screen-c', 0)
    );

    this.bus.emit('missionPhase', {
      phase: 1,
      title: 'PHASE 1 — FIGHTER SCREEN',
      objective: 'Clear the Dominion fighter screen before attacking Dreadspire.',
    });
    this.bus.emit('commsMessage', {
      speaker: 'ACS SOLSTICE',
      text: 'Vanguard Lead, hostile interceptors inbound! Break their fighter screen and keep bombers off our hull.',
      tone: 'ally',
    });
  }

  update(
    dt: number,
    host: MissionSpawnHost,
    player: CombatTarget,
    alliedCapital: CapitalShip,
    enemyCapital: CapitalShip,
    aiShips: AIShip[]
  ): MissionSnapshot {
    if (!this.ended) {
      this.elapsedSec += dt;

      // Check defeat conditions first
      if (!player.alive) {
        this.finish(false, 'Your VX-7 Kestrel was destroyed in action.');
      } else if (!alliedCapital.alive) {
        this.finish(false, 'Allied flagship ACS Solstice was lost to Dominion forces.');
      } else {
        // Flagship health comms warnings
        const solFrac = alliedCapital.hull / Math.max(1, alliedCapital.maxHull);
        if (!this.solsticeWarned50 && solFrac <= 0.5) {
          this.solsticeWarned50 = true;
          this.bus.emit('commsMessage', {
            speaker: 'ACS SOLSTICE',
            text: 'Hull at 50%! Intercept those Anvil bombers immediately!',
            tone: 'warn',
          });
        } else if (!this.solsticeWarned25 && solFrac <= 0.25) {
          this.solsticeWarned25 = true;
          this.bus.emit('commsMessage', {
            speaker: 'ACS SOLSTICE',
            text: 'CRITICAL DAMAGE! Flagship hull failing — finish Dreadspire now!',
            tone: 'warn',
          });
        }

        // Phase progression
        if (this.phase === 1) {
          const remaining = this.phase1Ships.filter((s) => s.alive).length;
          if (remaining === 0) {
            this.enterPhase2(host, enemyCapital);
          }
        } else if (this.phase === 2) {
          this.updateReinforcements(dt, host, aiShips, false);
          if (enemyCapital.shieldsRemainingCount === 0) {
            this.enterPhase3(host, enemyCapital);
          }
        } else if (this.phase === 3) {
          this.updateReinforcements(dt, host, aiShips, true);
          if (!enemyCapital.alive || (enemyCapital.reactor && !enemyCapital.reactor.alive)) {
            // Grand multi-blast capital destruction!
            const p = enemyCapital.position;
            this.bus.emit('explosion', { x: p.x, y: p.y + 12, z: p.z, scale: 64, isCapital: true });
            this.bus.emit('explosion', { x: p.x - 45, y: p.y, z: p.z - 60, scale: 42, isCapital: true });
            this.bus.emit('explosion', { x: p.x + 48, y: p.y + 8, z: p.z + 55, scale: 48, isCapital: true });
            enemyCapital.visual.root.visible = false;
            this.finish(true, 'VDS Dreadspire reactor breached! ACS Solstice is safe.');
          }
        }
      }
    }

    const hostilesAlive = aiShips.filter((s) => s.alive && s.faction === 'enemy').length;
    const solTotal = alliedCapital.shield + alliedCapital.hull;
    const solMax = alliedCapital.maxShield + alliedCapital.maxHull;
    const solsticePct = Math.max(0, Math.round((solTotal / Math.max(1, solMax)) * 100));

    let phaseTitle = 'PHASE 1/3 — FIGHTER SCREEN';
    let objectiveText = `Destroy hostile fighter screen (${this.phase1Ships.filter((s) => s.alive).length} left)`;
    let dreadspirePct = 100;
    let dreadspireLabel = 'DREADSPIRE SHIELDS';

    if (this.phase === 2) {
      const gens = enemyCapital.shieldsRemainingCount;
      phaseTitle = 'PHASE 2/3 — SHIELD GENERATORS';
      objectiveText = `Destroy Dreadspire Shield Generators (${gens}/2 remaining)`;
      dreadspirePct = Math.round(
        (enemyCapital.shieldGenerators.reduce((s, g) => s + g.hull, 0) /
          Math.max(1, enemyCapital.shieldGenerators.reduce((s, g) => s + g.maxHull, 0))) *
          100
      );
      dreadspireLabel = 'SHIELD GENERATORS';
    } else if (this.phase === 3) {
      phaseTitle = 'PHASE 3/3 — REACTOR STRIKE';
      objectiveText = 'Destroy the exposed Dreadspire Reactor Core!';
      dreadspirePct = enemyCapital.reactor
        ? Math.max(0, Math.round((enemyCapital.reactor.hull / enemyCapital.reactor.maxHull) * 100))
        : 0;
      dreadspireLabel = 'REACTOR CORE';
    }

    return {
      phase: this.phase,
      phaseTitle,
      objectiveText,
      elapsedSec: this.elapsedSec,
      solsticePct,
      dreadspirePct,
      dreadspireLabel,
      hostileFightersLeft: hostilesAlive,
    };
  }

  private enterPhase2(host: MissionSpawnHost, enemyCapital: CapitalShip): void {
    this.phase = 2;
    for (const gen of enemyCapital.shieldGenerators) {
      gen.targetable = gen.alive;
    }

    // Spawn Phase 2 defensive patrol + bomber wing
    host.spawnAIShip('interceptor', 'VIPER-3', new THREE.Vector3(-120, 60, -540), 'p2-def', 0);
    host.spawnAIShip('interceptor', 'VIPER-4', new THREE.Vector3(120, 60, -540), 'p2-def', 1);
    host.spawnAIShip('bomber', 'ANVIL-2', new THREE.Vector3(55, 45, -520), 'p2-bomb', 0);
    this.reinforcementTimer = 18;

    this.bus.emit('missionPhase', {
      phase: 2,
      title: 'PHASE 2 — SHIELD GENERATORS',
      objective: 'Destroy both glowing Shield Generator domes atop VDS Dreadspire.',
    });
    this.bus.emit('commsMessage', {
      speaker: 'VANGUARD-2 SABLE',
      text: 'Screen is down! Target Dreadspire’s dorsal shield domes—watch out for flak turrets!',
      tone: 'ally',
    });
  }

  private enterPhase3(host: MissionSpawnHost, enemyCapital: CapitalShip): void {
    this.phase = 3;
    if (enemyCapital.reactor) {
      enemyCapital.reactor.targetable = true;
    }

    // Desperate Dominion final wave
    host.spawnAIShip('bomber', 'ANVIL-3', new THREE.Vector3(-65, 55, -500), 'p3-bomb', 0);
    host.spawnAIShip('bomber', 'ANVIL-4', new THREE.Vector3(75, 55, -500), 'p3-bomb', 1);
    host.spawnAIShip('fighter', 'JACKAL-4', new THREE.Vector3(0, 82, -560), 'p3-esc', 0);
    this.reinforcementTimer = 16;

    this.bus.emit('missionPhase', {
      phase: 3,
      title: 'PHASE 3 — REACTOR CORE',
      objective: 'Dreadspire shields collapsed! Destroy the glowing Reactor Core!',
    });
    this.bus.emit('commsMessage', {
      speaker: 'ACS SOLSTICE',
      text: 'Dreadspire shields are DOWN! Strike their exposed Reactor Core before those bombers reach us!',
      tone: 'warn',
    });
  }

  private updateReinforcements(
    dt: number,
    host: MissionSpawnHost,
    aiShips: AIShip[],
    heavyBombers: boolean
  ): void {
    this.reinforcementTimer -= dt;
    if (this.reinforcementTimer > 0) return;

    const activeEnemies = aiShips.filter((s) => s.alive && s.faction === 'enemy').length;
    if (activeEnemies >= 6) {
      this.reinforcementTimer = 8;
      return;
    }

    this.waveNumber++;
    const sq = `reinf-${this.waveNumber}`;
    if (heavyBombers) {
      host.spawnAIShip('bomber', `ANVIL-${this.waveNumber + 3}`, new THREE.Vector3(-85, 52, -580), sq, 0);
      host.spawnAIShip('interceptor', `VIPER-${this.waveNumber + 3}`, new THREE.Vector3(90, 64, -560), sq, 1);
      this.reinforcementTimer = 19;
    } else {
      host.spawnAIShip('fighter', `JACKAL-${this.waveNumber + 3}`, new THREE.Vector3(-90, 48, -580), sq, 0);
      host.spawnAIShip('bomber', `ANVIL-${this.waveNumber + 2}`, new THREE.Vector3(85, 42, -560), sq, 1);
      this.reinforcementTimer = 21;
    }
  }

  private finish(victory: boolean, reason: string): void {
    this.ended = true;
    this.victory = victory;
    this.endReason = reason;
    this.bus.emit('gameOver', { victory, reason });
  }
}
