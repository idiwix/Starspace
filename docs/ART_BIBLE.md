# STARSPACE — Art Bible (`Vanguard Horizon`)

> **Purpose**: Single visual direction reference governing all generated textures, PBR materials, ship silhouettes, cockpit instruments, skyboxes, VFX, and UI iconography. Every asset must strictly obey this guide.

---

## 1. Visual Pillar: "Tactile Orbital Realism Meets Arcade Readability"
- **Tone**: Crisp, high-contrast hard sci-fi inspired by military aerospace hardware and classic cinematic fleet battles—grounded metallic paneling and weathered paint paired with unmistakably clear team silhouettes and emissive energy cues at 60 fps.
- **Silhouette First**: Every ship class must be recognizable in under 200ms against deep space, even at mid/far LOD.
- **Lighting Mood**: Cold teal-sapphire deep-space nebula balanced against a warm golden-white key star and amber/crimson battle accents. Ambient environment reflections (PMREM from the nebula skybox) ensure dark armor never crushes into unreadable black silhouettes.

---

## 2. Faction Design Grammar & Palettes

### Aegis Coalition (Player & Allies)
- **Form Language**: Forward-swept/twin-boom aerospace frames, chamfered ceramic composite panels, clean dorsal intakes, bright recessed hangar strips.
- **Primary Albedo**: Ceramic Ivory (`#D8E0EA`) & Slate Alloy (`#3B4859`)
- **Tactical Accents**: Vanguard Amber (`#F59E0B`) for player lead; Cobalt Sky (`#38BDF8`) for wingmen
- **Energy / Propulsion**: Ion Cyan (`#5EEAD4`) shifting to Solar Gold (`#FDE047`) during afterburner Boost
- **Materials**: Semi-matte painted composite (`roughness 0.40–0.52`, `metalness 0.38–0.55`) with crisp seam normal maps and subtly scuffed edges.

### Valkor Dominion (Enemies)
- **Form Language**: Predatory sharp chevrons, vertical wing blades, heavy riveted sponsons, recessed plasma vents, brutalist citadel spires.
- **Primary Albedo**: Oxidized Basalt (`#4B5568`) & Forged Gunmetal (`#2A3342`)
- **Tactical Accents**: Crimson Signal (`#E11D48`) & Industrial Ochre (`#F97316`) for heavy bombers
- **Energy / Propulsion**: Plasma Crimson-Orange (`#FF5A36`) & Red-Magenta laser bolts (`#FF4D4D`)
- **Materials**: Brushed dark industrial steel (`roughness 0.45–0.62`, `metalness 0.45–0.60`) with deep panel grooves and glowing plasma radiator slits.

---

## 3. Environment & Backdrop Direction
- **Nebula Skybox**: Deep midnight-indigo cosmos (`#050A16`) swept by luminous teal-cyan ionized dust lanes and warm copper-amber star-forming clouds; restrained density so lasers, targets, and ships always pop cleanly.
- **Distant Gas Giant**: Banded sapphire, slate-blue, and pale copper storm belts with a delicate translucent ice-dust ring system catching the sun key light.
- **Asteroids**: High-roughness volcanic carbonaceous rock (`#525B66`, `roughness 0.90`) framing the perimeter battle lane.

---

## 4. Cockpit & UI / HUD Language
- **Cockpit Interior**: Matte dark titanium canopy struts (`#1A222D`) with knurled console textures, beveled switch housings, and recessed teal-lit MFD screens (`#06111E` background, `#5EEAD4` telemetry).
- **HUD Philosophy**: Minimalist holographic linework with color-coded semantics:
  - **Cyan (`#5EEAD4`)**: Flight telemetry, reticle, friendly status, ion drives
  - **Amber (`#FBBF24`)**: Boost capacitor, Drift indicator, ballistic lead pip, active objective, missile lock acquiring
  - **Crimson (`#FB7185`)**: Hostile brackets, locked missile warning, hull danger, weapon overheat
  - **Blue (`#60A5FA`)**: Shield pools & shield impact confirmation

---

## 5. VFX & Post-Processing Rules
- **Engine Trails**: Smooth tapering additive ribbon trails (`#5EEAD4` ally / `#FDE047` boost / `#FF5A36` enemy) fading cleanly with zero hard geometry popping.
- **Explosions**: Layered incandescent core sprite + expanding shockwave ring + additive spark debris.
- **Bloom**: Subtle `UnrealBloomPass` tuned to illuminate emissives, laser bolts, thruster plumes, and reactor cores without washing out cockpit text (`threshold ~0.72`, mobile-scaled strength).

---

## 6. Asset Manifest & Optimization Budgets
| Asset | Target Size | Format | Purpose |
|---|---|---|---|
| `aegis_hull_*` (albedo, normal, rough) | `512×512` | WebP | Seamless PBR hull plating for Kestrel & Solstice |
| `dominion_hull_*` (albedo, normal, rough) | `512×512` | WebP | Seamless PBR armor plating for Jackal, Viper, Anvil, Dreadspire |
| `cockpit_panel_*` (albedo, normal) | `512×512` | WebP | Tactical matte titanium console & dash paneling |
| `nebula_skybox.webp` | `2048×1024` | WebP | Equirectangular space backdrop & PMREM reflection source |
| `planet_surface.webp` | `1024×512` | WebP | Equirectangular banded gas-giant surface texture |
| `vfx_explosion_sprite.png` | `512×512` | PNG (RGBA) | Transparent-alpha fiery plasma burst billboard sprite |
| `ui_aegis_emblem.png` | `256×256` | PNG (RGBA) | Transparent-alpha faction crest for Title, HUD & favicon |
