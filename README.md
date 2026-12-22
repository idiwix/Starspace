# STARSPACE — Vanguard Horizon

An original 3D arcade-sim starfighter combat game built with **Three.js**, **TypeScript**, and **Vite**, combining cockpit-focused dogfighting intensity with large-scale capital ship battles.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in a modern desktop or mobile browser.

### Production Build

```bash
npm run build
npm run preview
```

## Controls

| Action | Keyboard + Mouse | Gamepad | iPhone / Touch |
|---|---|---|---|
| Pitch / Yaw | Mouse virtual stick or Arrow keys (`R` to recenter) | Left Stick | Left virtual thumbstick |
| Roll | `A` / `D` (or `Q` / `E`) | Right Stick X | Auto-bank assist |
| Throttle | `W` / `S` | Right Stick Y | Right vertical slider |
| Boost | `Shift` | `LT` | `BOOST` button |
| Drift | `Space` or `C` | `L3` | `DRIFT` button |
| Primary Lasers | `Left Click` or `F` | `RT` | `FIRE` button |
| Lock-On Missile | `Right Click` or `M` | `RB` | `MSL` button |
| Countermeasures | `X` | `B` | `FLARE` button |
| Cycle Target | `T` or `Tab` | `LB` | `TGT` button |
| Power Allocation | `1` Engines / `2` Weapons / `3` Shields / `4` Balanced | D-Pad | Top `ENG`/`WPN`/`SHD`/`BAL` bar |
| Toggle Camera | `V` (1st-person Cockpit / 3rd-person Chase) | `Y` | `CAM` button |
| Pause | `Esc` or `P` | `Start` | Pause button |

## Tuning & Architecture

All gameplay, flight physics, power multipliers, camera offsets, combat values, AI archetypes, difficulty presets, and graphics/mobile budgets are centralized in [`src/config/tuning.ts`](src/config/tuning.ts).

## Milestones

- [x] **Milestone 1 — Flight**: Fixed-timestep flight model (pitch/yaw/roll/throttle/boost/drift), reactor power management, 1st-person 3D cockpit with live MFD/radar + 3rd-person chase camera, KB/Mouse + Gamepad + Touch controls.
- [x] **Milestone 2 — Combat**: Lasers with overheat, lock-on missiles, countermeasures, shields/hull, lead indicator & hit feedback.
- [x] **Milestone 3 — AI**: Fighter, interceptor, bomber, turret, capital ship, tactical FSM, squad formations, allied wingmen, 3 difficulty levels.
- [x] **Milestone 4 — Mission**: Multi-phase fleet battle protecting **ACS Solstice** and destroying **VDS Dreadspire**, menus, win/lose & restart.
- [ ] **Milestone 5 — Art, Audio & Polish**: Art bible, generated textures/skybox/sprites, PBR materials, bloom, engine trails, Web Audio SFX, and GitHub Pages deployment.
