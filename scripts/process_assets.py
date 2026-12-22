#!/usr/bin/env python3
"""
Starspace Asset Optimization & PBR Map Pipeline
- Resizes generated art to GPU-friendly power-of-two dimensions
- Compresses albedo/skybox/planet textures to lightweight WebP
- Derives tangent-space PBR normal maps and roughness maps via Sobel gradients
- Extracts clean RGBA alpha transparency for VFX sprites & UI icons
"""

import math
import os
from pathlib import Path
from PIL import Image, ImageFilter

ART_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/ade1937a-9d5a-4932-8c19-56492de6665e"
)
OUT_TEX = Path("/home/antigravity/idiwix/Starspace/public/assets/textures")
OUT_SPR = Path("/home/antigravity/idiwix/Starspace/public/assets/sprites")

OUT_TEX.mkdir(parents=True, exist_ok=True)
OUT_SPR.mkdir(parents=True, exist_ok=True)


def find_art(prefix: str) -> Path:
    matches = sorted(ART_DIR.glob(f"{prefix}*.jpg")) + sorted(ART_DIR.glob(f"{prefix}*.png"))
    if not matches:
        raise FileNotFoundError(f"Missing generated asset matching {prefix}*")
    return matches[-1]


def derive_pbr_maps(img: Image.Image, strength: float = 2.4, base_rough: float = 0.48):
    """Generate a tangent-space normal map and roughness map from an albedo image."""
    gray = img.convert("L").filter(ImageFilter.GaussianBlur(radius=0.6))
    w, h = gray.size
    px = gray.load()

    normal = Image.new("RGB", (w, h))
    npx = normal.load()

    rough = Image.new("L", (w, h))
    rpx = rough.load()

    for y in range(h):
        ym1 = (y - 1) % h
        yp1 = (y + 1) % h
        for x in range(w):
            xm1 = (x - 1) % w
            xp1 = (x + 1) % w

            tl = px[xm1, ym1] / 255.0
            t = px[x, ym1] / 255.0
            tr = px[xp1, ym1] / 255.0
            l = px[xm1, y] / 255.0
            c = px[x, y] / 255.0
            r = px[xp1, y] / 255.0
            bl = px[xm1, yp1] / 255.0
            b = px[x, yp1] / 255.0
            br = px[xp1, yp1] / 255.0

            dx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl)
            dy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr)

            nx = -dx * strength
            ny = -dy * strength
            nz = 1.0
            inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)

            npx[x, y] = (
                int((nx * inv_len * 0.5 + 0.5) * 255),
                int((ny * inv_len * 0.5 + 0.5) * 255),
                int((nz * inv_len * 0.5 + 0.5) * 255),
            )

            # Dark seams/crevices are rougher; bright flat panels are sleeker
            rv = min(1.0, max(0.18, base_rough + (0.5 - c) * 0.35))
            rpx[x, y] = int(rv * 255)

    return normal, rough


def extract_additive_alpha(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Convert black-backed glowing VFX burst into clean RGBA with radial edge feathering."""
    src = img.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    w, h = src.size
    out = Image.new("RGBA", (w, h))
    spx = src.load()
    opx = out.load()

    cx, cy = w * 0.5, h * 0.5
    max_r = min(cx, cy)

    for y in range(h):
        for x in range(w):
            r, g, b = spx[x, y]
            lum = max(r, g, b) / 255.0
            dist = math.hypot(x - cx, y - cy) / max_r
            radial_fade = max(0.0, min(1.0, (0.98 - dist) / 0.25))
            a = max(0.0, min(1.0, ((lum - 0.04) / 0.72))) * radial_fade
            if a > 0.01:
                # Un-premultiply slightly to keep fiery edges vibrant
                boost = min(1.5, 1.0 / max(0.35, a))
                opx[x, y] = (
                    min(255, int(r * boost)),
                    min(255, int(g * boost)),
                    min(255, int(b * boost)),
                    int(a * 255),
                )
            else:
                opx[x, y] = (0, 0, 0, 0)
    return out


def extract_icon_alpha(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Extract clean alpha transparency for crisp emblem on solid pitch-black background."""
    src = img.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    w, h = src.size
    out = Image.new("RGBA", (w, h))
    spx = src.load()
    opx = out.load()

    # Flood-fill exterior black pixels first so dark inner shield fill stays opaque!
    visited = [[False] * w for _ in range(h)]
    stack = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    for sx, sy in stack:
        visited[sy][sx] = True

    while stack:
        x, y = stack.pop()
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b = spx[nx, ny]
                if max(r, g, b) < 28:
                    visited[ny][nx] = True
                    stack.append((nx, ny))

    for y in range(h):
        for x in range(w):
            r, g, b = spx[x, y]
            if visited[y][x]:
                opx[x, y] = (0, 0, 0, 0)
            else:
                # Smooth anti-aliased fringe if adjacent to exterior black
                touches_bg = False
                for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and visited[ny][nx]:
                        touches_bg = True
                        break
                if touches_bg:
                    lum = max(r, g, b)
                    alpha = min(255, max(0, int((lum - 14) * 3.2)))
                    opx[x, y] = (r, g, b, alpha)
                else:
                    opx[x, y] = (r, g, b, 255)

    return out


def main():
    # 1. Aegis Hull PBR set
    aegis = Image.open(find_art("aegis_hull_albedo")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    aegis.save(OUT_TEX / "aegis_hull_albedo.webp", "WEBP", quality=86)
    a_norm, a_rough = derive_pbr_maps(aegis, strength=2.2, base_rough=0.44)
    a_norm.save(OUT_TEX / "aegis_hull_normal.webp", "WEBP", quality=88)
    a_rough.save(OUT_TEX / "aegis_hull_roughness.webp", "WEBP", quality=84)

    # 2. Dominion Hull PBR set
    dom = Image.open(find_art("dominion_hull_albedo")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    dom.save(OUT_TEX / "dominion_hull_albedo.webp", "WEBP", quality=86)
    d_norm, d_rough = derive_pbr_maps(dom, strength=2.6, base_rough=0.52)
    d_norm.save(OUT_TEX / "dominion_hull_normal.webp", "WEBP", quality=88)
    d_rough.save(OUT_TEX / "dominion_hull_roughness.webp", "WEBP", quality=84)

    # 3. Cockpit Console PBR set
    cockpit = Image.open(find_art("cockpit_console_panel")).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    cockpit.save(OUT_TEX / "cockpit_panel_albedo.webp", "WEBP", quality=86)
    c_norm, _ = derive_pbr_maps(cockpit, strength=2.4, base_rough=0.6)
    c_norm.save(OUT_TEX / "cockpit_panel_normal.webp", "WEBP", quality=86)

    # 4. Equirectangular Nebula Skybox (2048x1024)
    sky = Image.open(find_art("nebula_skybox_equirect")).convert("RGB").resize((2048, 1024), Image.Resampling.LANCZOS)
    sky.save(OUT_TEX / "nebula_skybox.webp", "WEBP", quality=84)

    # 5. Equirectangular Planet Surface (1024x512)
    planet = Image.open(find_art("planet_gas_giant")).convert("RGB").resize((1024, 512), Image.Resampling.LANCZOS)
    planet.save(OUT_TEX / "planet_surface.webp", "WEBP", quality=84)

    # 6. Transparent VFX Explosion Sprite
    exp_img = extract_additive_alpha(Image.open(find_art("vfx_explosion_sprite")), (512, 512))
    exp_img.save(OUT_SPR / "vfx_explosion_sprite.png", "PNG", optimize=True)

    # 7. Transparent UI Aegis Emblem
    emblem = extract_icon_alpha(Image.open(find_art("ui_aegis_emblem")), (256, 256))
    emblem.save(OUT_SPR / "ui_aegis_emblem.png", "PNG", optimize=True)

    # Print bundle size summary
    total_kb = 0.0
    for folder in (OUT_TEX, OUT_SPR):
        for p in sorted(folder.iterdir()):
            kb = p.stat().st_size / 1024.0
            total_kb += kb
            print(f"  {str(p.relative_to(OUT_TEX.parent.parent)):45s} {kb:7.1f} KB")
    print(f"Total optimized asset payload: {total_kb:.1f} KB")


if __name__ == "__main__":
    main()
