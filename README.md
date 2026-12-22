# STARSPACE — Vanguard Horizon

An original 3D arcade-sim starfighter combat game built with **Three.js**, **TypeScript**, and **Vite**, combining cockpit-focused dogfighting intensity with large-scale capital ship fleet battles.

**Live Playable Build (Desktop & iPhone):** `https://idiwix.github.io/Starspace/`

---

## Features

- **Arcade-Sim Flight & Dual Camera**: Toggle seamlessly between a detailed **1st-person 3D cockpit** (live diegetic MFD telemetry, moving stick/throttle, forward-centered radar) and a **3rd-person spring-damped chase camera** (`V`). Weighty pitch, yaw, roll, sweet-spot throttle agility, capacitor-driven **Boost**, and velocity-decoupled **Drift**.
- **Reactor Power Management**: Shift reactor pips dynamically between **Engines** (`1`), **Weapons** (`2`), **Shields** (`3`), and **Balanced** (`4`) to tune top speed, boost recharge, laser cooling/damage, and shield regeneration.
- **Full Starfighter Combat**: Alternating twin lasers with heat buildup & overheat venting, homing lock-on missiles with shrinking lock diamond, countermeasure flare clouds that spoof incoming missiles, regenerating shields + hull damage, ballistic **lead indicator**, target cycling, hit markers, explosions, and screen shake.
- **Tactical AI & Capital Fleet**: 5 enemy classes (**DR-4 Jackal** fighter, **DR-9 Viper** interceptor, **DR-6 Anvil** anti-capital bomber, **Dominion Flak Turrets**, and dreadnought **VDS *Dreadspire***) plus allied wingmen (**Vanguard-2 Sable**, **Vanguard-3 Rook**) and allied flagship **ACS *Solstice*** across 3 difficulty levels (**Recruit**, **Veteran**, **Ace**).
- **3-Phase Fleet Mission**:
  1. **Phase 1 — Fighter Screen**: Break the incoming Valkor Dominion interceptor/fighter screen.
  2. **Phase 2 — Shield Generators**: Destroy *Dreadspire*'s port & starboard dorsal shield generator domes under flak fire.
  3. **Phase 3 — Reactor Strike**: Destroy the exposed glowing reactor core while protecting **ACS *Solstice*** from final bomber waves.
- **Art Bible, PBR Materials, Bloom, Engine Trails & Original Audio**:
  - Governed by [`docs/ART_BIBLE.md`](docs/ART_BIBLE.md).
  - Optimized WebP albedo, Sobel tangent-space normal, and roughness maps, 2K equirectangular nebula skybox with PMREM environment reflections, 1K banded gas giant surface, transparent RGBA plasma explosion sprites, and transparent Aegis Coalition UI emblem (`~912 KB` total asset payload).
  - Mobile-scaled `UnrealBloomPass`, tapering plasma ribbon engine trails, and zero-latency procedural **Web Audio API** soundscape (`N` or HUD toggle to mute).
- **Multi-Platform & 60 FPS Architecture**: Supports **Keyboard/Mouse**, **Gamepad API**, and responsive **iPhone Touch Controls** (`viewport-fit=cover`), powered by GPU instancing (`InstancedMesh`), zero-GC object pools, and 3-tier ship LODs.

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

### Production Build & Preview

```bash
npm run build
npm run preview
```

### Re-running Asset Optimization Pipeline

```bash
python3 scripts/process_assets.py
```

---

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
| Power Allocation | `1` Eng / `2` Wpn / `3` Shd / `4` Bal | D-Pad | Top `ENG`/`WPN`/`SHD`/`BAL` bar |
| Toggle Camera | `V` (1st-person Cockpit / 3rd-person Chase) | `Y` | `CAM` button |
| Mute / Unmute SFX | `N` (or HUD `SFX ON` button) | — | HUD `SFX ON` button |
| Pause | `Esc` or `P` | `Start` | Top `II` button |

---

## Tuning & Architecture

All gameplay, flight physics, power multipliers, camera offsets, weapon/missile stats, AI archetypes, difficulty profiles, and desktop/mobile rendering budgets live in a single file:

- [`src/config/tuning.ts`](src/config/tuning.ts) — Master tuning configuration
- [`docs/ART_BIBLE.md`](docs/ART_BIBLE.md) — Visual direction, faction palettes, lighting & texture specs

---

## GitHub Pages Deployment

Pushes to `main` automatically build and deploy to GitHub Pages via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) with `base: '/Starspace/'` configured in [`vite.config.ts`](vite.config.ts).
