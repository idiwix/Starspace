import { TUNING, type DifficultyLevel } from '../config/tuning';

export interface MenuCallbacks {
  onLaunch: (difficulty: DifficultyLevel) => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onToggleCamera: () => void;
  onSelectDifficulty: (difficulty: DifficultyLevel) => void;
}

export interface DebriefStats {
  victory: boolean;
  reason: string;
  kills: number;
  elapsedSec: number;
  solsticePct: number;
  difficulty: DifficultyLevel;
}

/**
 * Manages Title Screen, Difficulty Selector, Pause Menu, and Victory/Defeat Debrief overlays.
 */
export class MenuOverlay {
  private selectedDifficulty: DifficultyLevel = 'veteran';

  constructor(
    private readonly root: HTMLElement,
    private readonly cb: MenuCallbacks,
    private readonly emblemUrl = ''
  ) {}

  showTitle(difficulty: DifficultyLevel): void {
    this.selectedDifficulty = difficulty;
    const emblemHtml = this.emblemUrl
      ? `<img src="${this.emblemUrl}" alt="Aegis Coalition Emblem" class="menu-emblem" />`
      : '';
    this.root.innerHTML = `
      <div class="menu-backdrop">
        <div class="menu-card">
          ${emblemHtml}
          <div class="menu-eyebrow">AEGIS COALITION &middot; VANGUARD WING</div>
          <h1 class="menu-title">STARSPACE</h1>
          <div class="menu-subtitle">VANGUARD HORIZON</div>
          <p class="menu-brief">
            The Valkor Dominion dreadnought <strong>VDS Dreadspire</strong> has dropped out of slipspace
            to destroy our flagship <strong>ACS Solstice</strong>. Break their fighter screen, shatter
            their dorsal shield generators, and breach the exposed reactor core.
          </p>

          <div class="menu-section-label">SELECT DIFFICULTY</div>
          <div class="menu-diff-row">
            ${(['recruit', 'veteran', 'ace'] as DifficultyLevel[])
              .map(
                (lvl) => `
              <button class="menu-diff-btn ${lvl === difficulty ? 'active' : ''}" data-diff="${lvl}">
                <strong>${TUNING.ai.difficulties[lvl].label.toUpperCase()}</strong>
                <span>${lvl === 'recruit' ? '+25% Shields' : lvl === 'veteran' ? 'Standard Ops' : 'Deadly AI'}</span>
              </button>
            `
              )
              .join('')}
          </div>

          <button class="menu-primary-btn" id="btn-launch">LAUNCH SORTIE</button>

          <div class="menu-controls-grid">
            <div><span>Mouse / Arrows</span> Pitch &amp; Yaw</div>
            <div><span>W / S &middot; A / D</span> Throttle &amp; Roll</div>
            <div><span>Shift &middot; Space</span> Boost &amp; Drift</div>
            <div><span>LMB &middot; RMB/M</span> Lasers &amp; Missile</div>
            <div><span>X &middot; T/Tab</span> Flares &amp; Target</div>
            <div><span>1-4 &middot; V</span> Power &amp; Cockpit View</div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lvl = btn.dataset.diff as DifficultyLevel;
        this.selectedDifficulty = lvl;
        this.cb.onSelectDifficulty(lvl);
        this.root.querySelectorAll('[data-diff]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      });
    });

    this.root.querySelector('#btn-launch')?.addEventListener('click', () => {
      this.cb.onLaunch(this.selectedDifficulty);
    });
  }

  showPause(): void {
    this.root.innerHTML = `
      <div class="menu-backdrop">
        <div class="menu-card compact">
          <div class="menu-eyebrow">SYSTEM PAUSED</div>
          <h2 class="menu-title small">SORTIE PAUSED</h2>
          <div class="menu-btn-stack">
            <button class="menu-primary-btn" id="btn-resume">RESUME FLIGHT</button>
            <button class="menu-secondary-btn" id="btn-cam">TOGGLE COCKPIT / CHASE [V]</button>
            <button class="menu-secondary-btn" id="btn-restart">RESTART MISSION</button>
            <button class="menu-secondary-btn" id="btn-main">RETURN TO BRIEFING</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.cb.onResume());
    this.root.querySelector('#btn-cam')?.addEventListener('click', () => this.cb.onToggleCamera());
    this.root.querySelector('#btn-restart')?.addEventListener('click', () => this.cb.onRestart());
    this.root.querySelector('#btn-main')?.addEventListener('click', () => this.cb.onMainMenu());
  }

  showDebrief(stats: DebriefStats): void {
    const mins = Math.floor(stats.elapsedSec / 60);
    const secs = Math.floor(stats.elapsedSec % 60)
      .toString()
      .padStart(2, '0');
    const cls = stats.victory ? 'victory' : 'defeat';

    this.root.innerHTML = `
      <div class="menu-backdrop">
        <div class="menu-card compact ${cls}">
          <div class="menu-eyebrow">${stats.victory ? 'MISSION ACCOMPLISHED' : 'MISSION FAILED'}</div>
          <h2 class="menu-title small">${stats.victory ? 'VICTORY' : 'DEFEAT'}</h2>
          <p class="menu-brief">${stats.reason}</p>

          <div class="menu-stats-grid">
            <div class="menu-stat"><span>TIME</span><strong>${mins}:${secs}</strong></div>
            <div class="menu-stat"><span>KILLS</span><strong>${stats.kills}</strong></div>
            <div class="menu-stat"><span>SOLSTICE</span><strong>${stats.solsticePct}%</strong></div>
            <div class="menu-stat"><span>DIFFICULTY</span><strong>${stats.difficulty.toUpperCase()}</strong></div>
          </div>

          <div class="menu-btn-stack">
            <button class="menu-primary-btn" id="btn-restart">${stats.victory ? 'FLY AGAIN' : 'RETRY SORTIE'}</button>
            <button class="menu-secondary-btn" id="btn-main">RETURN TO BRIEFING</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-restart')?.addEventListener('click', () => this.cb.onRestart());
    this.root.querySelector('#btn-main')?.addEventListener('click', () => this.cb.onMainMenu());
  }

  hide(): void {
    this.root.innerHTML = '';
  }
}
