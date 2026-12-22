import { TUNING, type PowerPreset } from '../config/tuning';

export interface ControlState {
  pitch: number;             // [-1..1] positive = nose up
  yaw: number;               // [-1..1] positive = turn left
  roll: number;              // [-1..1] positive = roll CCW (left wing down)
  throttleDelta: number;     // [-1..1]
  throttleAbsolute: number | null; // [0..1] when using touch slider
  boost: boolean;
  drift: boolean;
  firePrimary: boolean;
  fireMissile: boolean;      // edge-triggered or held
  countermeasure: boolean;   // edge-triggered
  cycleTarget: boolean;      // edge-triggered
  toggleCamera: boolean;     // edge-triggered
  pausePressed: boolean;     // edge-triggered
  powerPreset: PowerPreset | null;
  mouseCursorX: number;      // [-1..1] normalized virtual stick indicator
  mouseCursorY: number;      // [-1..1]
  mouseActive: boolean;
}

/**
 * Unified input layer merging Keyboard+Mouse, standard Gamepad API, and iPhone/Mobile Touch HUD.
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private mouseNormX = 0;
  private mouseNormY = 0;
  private mouseActive = false;

  // One-shot queued actions consumed each simulation tick
  private queuedToggleCamera = false;
  private queuedCycleTarget = false;
  private queuedCountermeasure = false;
  private queuedMissile = false;
  private queuedPause = false;
  private queuedPower: PowerPreset | null = null;

  // Gamepad previous button states for edge detection
  private prevPadButtons: boolean[] = [];

  // Touch state
  private touchEnabled = false;
  private touchLayer: HTMLDivElement | null = null;
  private touchStickId: number | null = null;
  private touchStickOrigin = { x: 0, y: 0 };
  private touchPitch = 0;
  private touchYaw = 0;
  private touchThrottle: number | null = null;
  private touchThrottleId: number | null = null;
  private touchFire = false;
  private touchBoost = false;
  private touchDrift = false;
  private touchStickKnob: HTMLDivElement | null = null;
  private touchThrottleFill: HTMLDivElement | null = null;

  private readonly state: ControlState = {
    pitch: 0,
    yaw: 0,
    roll: 0,
    throttleDelta: 0,
    throttleAbsolute: null,
    boost: false,
    drift: false,
    firePrimary: false,
    fireMissile: false,
    countermeasure: false,
    cycleTarget: false,
    toggleCamera: false,
    pausePressed: false,
    powerPreset: null,
    mouseCursorX: 0,
    mouseCursorY: 0,
    mouseActive: false,
  };

  constructor(private readonly touchRoot: HTMLElement) {
    this.touchEnabled =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 900;
    this.bindKeyboardMouse();
    this.buildTouchUI();
  }

  private bindKeyboardMouse(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'KeyV') this.queuedToggleCamera = true;
      else if (code === 'KeyT' || code === 'Tab') {
        e.preventDefault();
        this.queuedCycleTarget = true;
      } else if (code === 'KeyX') this.queuedCountermeasure = true;
      else if (code === 'KeyM') this.queuedMissile = true;
      else if (code === 'Escape' || code === 'KeyP') this.queuedPause = true;
      else if (code === 'Digit1') this.queuedPower = 'engines';
      else if (code === 'Digit2') this.queuedPower = 'weapons';
      else if (code === 'Digit3') this.queuedPower = 'shields';
      else if (code === 'Digit4') this.queuedPower = 'balanced';
      else if (code === 'KeyR') {
        // Recenter virtual mouse stick
        this.mouseNormX = 0;
        this.mouseNormY = 0;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.mouseNormX = 0;
      this.mouseNormY = 0;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.touchEnabled && e.movementX === 0 && e.movementY === 0) return;
      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.5;
      const maxR = TUNING.input.mouseMaxRadiusPx;
      const dx = (e.clientX - cx) / maxR;
      const dy = (e.clientY - cy) / maxR;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        this.mouseNormX = dx / len;
        this.mouseNormY = dy / len;
      } else {
        this.mouseNormX = dx;
        this.mouseNormY = dy;
      }
      this.mouseActive = true;
    });

    window.addEventListener('mousedown', (e) => {
      // Ignore clicks on menu/UI buttons
      if ((e.target as HTMLElement)?.closest('#menu-root button, #touch-root button')) return;
      if (e.button === 0) this.mouseDownLeft = true;
      if (e.button === 2) {
        this.mouseDownRight = true;
        this.queuedMissile = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDownLeft = false;
      if (e.button === 2) this.mouseDownRight = false;
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private buildTouchUI(): void {
    const layer = document.createElement('div');
    layer.className = `touch-layer${this.touchEnabled ? ' visible' : ''}`;
    layer.innerHTML = `
      <div class="touch-power-bar">
        <button class="touch-mini-btn" data-power="engines">ENG</button>
        <button class="touch-mini-btn" data-power="weapons">WPN</button>
        <button class="touch-mini-btn" data-power="shields">SHD</button>
        <button class="touch-mini-btn" data-power="balanced">BAL</button>
        <button class="touch-mini-btn" data-act="camera">CAM</button>
        <button class="touch-mini-btn" data-act="pause">II</button>
      </div>
      <div class="touch-stick-zone" id="touch-stick">
        <div class="touch-stick-knob" id="touch-knob"></div>
      </div>
      <div class="touch-throttle-zone" id="touch-throttle">
        <div class="touch-throttle-fill" id="touch-throttle-fill"></div>
        <div class="touch-throttle-label">THR</div>
      </div>
      <div class="touch-actions-right">
        <button class="touch-btn fire" data-hold="fire">FIRE</button>
        <button class="touch-btn" data-tap="missile">MSL</button>
        <button class="touch-btn boost" data-hold="boost">BOOST</button>
        <button class="touch-btn" data-hold="drift">DRIFT</button>
        <button class="touch-btn" data-tap="target">TGT</button>
        <button class="touch-btn" data-tap="flare">FLARE</button>
      </div>
    `;
    this.touchRoot.innerHTML = '';
    this.touchRoot.appendChild(layer);
    this.touchLayer = layer;
    this.touchStickKnob = layer.querySelector('#touch-knob');
    this.touchThrottleFill = layer.querySelector('#touch-throttle-fill');

    // Auto-show touch UI on first real touch event even on large iPads
    window.addEventListener(
      'touchstart',
      () => {
        if (!this.touchEnabled) {
          this.touchEnabled = true;
          this.touchLayer?.classList.add('visible');
        }
      },
      { passive: true }
    );

    // Virtual flight stick
    const stickZone = layer.querySelector('#touch-stick') as HTMLDivElement;
    stickZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      const rect = stickZone.getBoundingClientRect();
      this.touchStickId = t.identifier;
      this.touchStickOrigin = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
      this.updateTouchStick(t.clientX, t.clientY);
    });

    stickZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchStickId) {
          this.updateTouchStick(t.clientX, t.clientY);
        }
      }
    });

    const releaseStick = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchStickId) {
          this.touchStickId = null;
          this.touchPitch = 0;
          this.touchYaw = 0;
          if (this.touchStickKnob) {
            this.touchStickKnob.style.transform = 'translate(0px, 0px)';
          }
        }
      }
    };
    stickZone.addEventListener('touchend', releaseStick);
    stickZone.addEventListener('touchcancel', releaseStick);

    // Vertical throttle slider
    const throttleZone = layer.querySelector('#touch-throttle') as HTMLDivElement;
    const updateThrottleFromTouch = (clientY: number) => {
      const rect = throttleZone.getBoundingClientRect();
      const ratio = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      this.touchThrottle = ratio;
      if (this.touchThrottleFill) {
        this.touchThrottleFill.style.height = `${Math.round(ratio * 100)}%`;
      }
    };
    throttleZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this.touchThrottleId = t.identifier;
      updateThrottleFromTouch(t.clientY);
    });
    throttleZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchThrottleId) {
          updateThrottleFromTouch(t.clientY);
        }
      }
    });
    throttleZone.addEventListener('touchend', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchThrottleId) this.touchThrottleId = null;
      }
    });

    // Hold buttons (fire, boost, drift)
    layer.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach((btn) => {
      const type = btn.dataset.hold;
      const setVal = (val: boolean) => {
        btn.classList.toggle('pressed', val);
        if (type === 'fire') this.touchFire = val;
        if (type === 'boost') this.touchBoost = val;
        if (type === 'drift') this.touchDrift = val;
      };
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        setVal(true);
      });
      btn.addEventListener('touchend', (e) => {
        e.preventDefault();
        setVal(false);
      });
      btn.addEventListener('touchcancel', () => setVal(false));
    });

    // Tap buttons (missile, target, flare, camera, power)
    layer.querySelectorAll<HTMLButtonElement>('[data-tap]').forEach((btn) => {
      const type = btn.dataset.tap;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (type === 'missile') this.queuedMissile = true;
        if (type === 'target') this.queuedCycleTarget = true;
        if (type === 'flare') this.queuedCountermeasure = true;
      });
    });

    layer.querySelectorAll<HTMLButtonElement>('[data-power]').forEach((btn) => {
      const preset = btn.dataset.power as PowerPreset;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.queuedPower = preset;
      });
    });

    const camBtn = layer.querySelector<HTMLButtonElement>('[data-act="camera"]');
    camBtn?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.queuedToggleCamera = true;
    });

    const pauseBtn = layer.querySelector<HTMLButtonElement>('[data-act="pause"]');
    pauseBtn?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.queuedPause = true;
    });
  }

  private updateTouchStick(clientX: number, clientY: number): void {
    const maxPx = TUNING.input.touchStickMaxPx;
    let dx = clientX - this.touchStickOrigin.x;
    let dy = clientY - this.touchStickOrigin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxPx) {
      dx = (dx / dist) * maxPx;
      dy = (dy / dist) * maxPx;
    }
    if (this.touchStickKnob) {
      this.touchStickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    }
    const nx = dx / maxPx;
    const ny = dy / maxPx;
    this.touchYaw = Math.abs(nx) < TUNING.input.touchDeadzone ? 0 : -nx;
    this.touchPitch = Math.abs(ny) < TUNING.input.touchDeadzone ? 0 : -ny;
  }

  setTouchVisibility(visible: boolean): void {
    this.touchLayer?.classList.toggle('visible', visible && this.touchEnabled);
  }

  private applyDeadzone(value: number, dz: number): number {
    const abs = Math.abs(value);
    if (abs < dz) return 0;
    return (Math.sign(value) * (abs - dz)) / (1 - dz);
  }

  /** Sample all input devices and return normalized ControlState for this tick. */
  poll(): ControlState {
    const s = this.state;

    // 1. Mouse virtual stick + keyboard arrows
    const dz = TUNING.input.mouseDeadzone;
    let yaw = -this.applyDeadzone(this.mouseNormX, dz) * TUNING.input.mouseSensitivity;
    const ySign = TUNING.input.mouseInvertY ? 1 : -1;
    let pitch = ySign * this.applyDeadzone(this.mouseNormY, dz) * TUNING.input.mouseSensitivity;

    if (this.keys.has('ArrowUp')) pitch = Math.min(1, pitch + 0.85);
    if (this.keys.has('ArrowDown')) pitch = Math.max(-1, pitch - 0.85);
    if (this.keys.has('ArrowLeft')) yaw = Math.min(1, yaw + 0.85);
    if (this.keys.has('ArrowRight')) yaw = Math.max(-1, yaw - 0.85);

    let roll = 0;
    if (this.keys.has('KeyA') || this.keys.has('KeyQ')) roll += 1;
    if (this.keys.has('KeyD') || this.keys.has('KeyE')) roll -= 1;

    let throttleDelta = 0;
    if (this.keys.has('KeyW')) throttleDelta += 1;
    if (this.keys.has('KeyS')) throttleDelta -= 1;

    let boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost;
    let drift = this.keys.has('Space') || this.keys.has('KeyC') || this.touchDrift;
    let firePrimary = this.mouseDownLeft || this.keys.has('KeyF') || this.touchFire;
    let fireMissile = this.queuedMissile || this.mouseDownRight;

    // 2. Touch stick override when active
    if (this.touchStickId !== null) {
      pitch = this.touchPitch;
      yaw = this.touchYaw;
    }

    // 3. Standard Gamepad API
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (pad) {
      const pdz = TUNING.input.gamepadDeadzone;
      const lx = this.applyDeadzone(pad.axes[0] ?? 0, pdz);
      const ly = this.applyDeadzone(pad.axes[1] ?? 0, pdz);
      const rx = this.applyDeadzone(pad.axes[2] ?? 0, pdz);
      const ry = this.applyDeadzone(pad.axes[3] ?? 0, pdz);

      if (lx !== 0 || ly !== 0) {
        yaw = -lx;
        pitch = -ly;
      }
      if (rx !== 0) roll = -rx;
      if (ry !== 0) throttleDelta = -ry;

      const pressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
      const justPressed = (idx: number) => pressed(idx) && !this.prevPadButtons[idx];

      if (pressed(7)) firePrimary = true; // RT
      if (pressed(6)) boost = true;       // LT
      if (pressed(10)) drift = true;      // L3
      if (justPressed(5)) fireMissile = true;         // RB
      if (justPressed(4)) this.queuedCycleTarget = true; // LB
      if (justPressed(1)) this.queuedCountermeasure = true; // B
      if (justPressed(3)) this.queuedToggleCamera = true;   // Y
      if (justPressed(9)) this.queuedPause = true;          // Start
      if (justPressed(12)) this.queuedPower = 'engines';    // D-pad Up
      if (justPressed(15)) this.queuedPower = 'weapons';    // D-pad Right
      if (justPressed(14)) this.queuedPower = 'shields';    // D-pad Left
      if (justPressed(13)) this.queuedPower = 'balanced';   // D-pad Down

      this.prevPadButtons = pad.buttons.map((b) => b.pressed);
    }

    s.pitch = Math.max(-1, Math.min(1, pitch));
    s.yaw = Math.max(-1, Math.min(1, yaw));
    s.roll = Math.max(-1, Math.min(1, roll));
    s.throttleDelta = Math.max(-1, Math.min(1, throttleDelta));
    s.throttleAbsolute = this.touchThrottle;
    s.boost = boost;
    s.drift = drift;
    s.firePrimary = firePrimary;
    s.fireMissile = fireMissile;
    s.countermeasure = this.queuedCountermeasure;
    s.cycleTarget = this.queuedCycleTarget;
    s.toggleCamera = this.queuedToggleCamera;
    s.pausePressed = this.queuedPause;
    s.powerPreset = this.queuedPower;
    s.mouseCursorX = this.mouseNormX;
    s.mouseCursorY = this.mouseNormY;
    s.mouseActive = this.mouseActive && !this.touchEnabled;

    // Clear one-shot queues
    this.queuedToggleCamera = false;
    this.queuedCycleTarget = false;
    this.queuedCountermeasure = false;
    this.queuedMissile = false;
    this.queuedPause = false;
    this.queuedPower = null;

    return s;
  }
}
