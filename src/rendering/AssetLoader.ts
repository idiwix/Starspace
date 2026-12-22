import * as THREE from 'three';

export interface LoadedAssets {
  aegisAlbedo: THREE.Texture;
  aegisNormal: THREE.Texture;
  aegisRoughness: THREE.Texture;
  dominionAlbedo: THREE.Texture;
  dominionNormal: THREE.Texture;
  dominionRoughness: THREE.Texture;
  cockpitAlbedo: THREE.Texture;
  cockpitNormal: THREE.Texture;
  nebulaSkybox: THREE.Texture;
  planetSurface: THREE.Texture;
  explosionSprite: THREE.Texture;
  emblemUrl: string;
}

/**
 * Loads all Art Bible optimized textures & sprites relative to Vite's BASE_URL
 * (works identically on localhost `/` and GitHub Pages `/Starspace/`).
 */
export function loadStarspaceAssets(
  renderer: THREE.WebGLRenderer,
  onSkyboxReady?: (skyboxTex: THREE.Texture, envMap: THREE.Texture) => void
): LoadedAssets {
  const base = import.meta.env.BASE_URL;
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const loadTile = (path: string, isColor: boolean, repeat = 2): THREE.Texture => {
    const tex = loader.load(`${base}${path}`);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = maxAniso;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tex;
  };

  const aegisAlbedo = loadTile('assets/textures/aegis_hull_albedo.webp', true, 2);
  const aegisNormal = loadTile('assets/textures/aegis_hull_normal.webp', false, 2);
  const aegisRoughness = loadTile('assets/textures/aegis_hull_roughness.webp', false, 2);

  const dominionAlbedo = loadTile('assets/textures/dominion_hull_albedo.webp', true, 2);
  const dominionNormal = loadTile('assets/textures/dominion_hull_normal.webp', false, 2);
  const dominionRoughness = loadTile('assets/textures/dominion_hull_roughness.webp', false, 2);

  const cockpitAlbedo = loadTile('assets/textures/cockpit_panel_albedo.webp', true, 1);
  const cockpitNormal = loadTile('assets/textures/cockpit_panel_normal.webp', false, 1);

  const planetSurface = loader.load(`${base}assets/textures/planet_surface.webp`);
  planetSurface.colorSpace = THREE.SRGBColorSpace;
  planetSurface.anisotropy = maxAniso;

  const explosionSprite = loader.load(`${base}assets/sprites/vfx_explosion_sprite.png`);
  explosionSprite.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const nebulaSkybox = loader.load(`${base}assets/textures/nebula_skybox.webp`, (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const envRT = pmrem.fromEquirectangular(tex);
    onSkyboxReady?.(tex, envRT.texture);
    pmrem.dispose();
  });
  nebulaSkybox.mapping = THREE.EquirectangularReflectionMapping;
  nebulaSkybox.colorSpace = THREE.SRGBColorSpace;

  return {
    aegisAlbedo,
    aegisNormal,
    aegisRoughness,
    dominionAlbedo,
    dominionNormal,
    dominionRoughness,
    cockpitAlbedo,
    cockpitNormal,
    nebulaSkybox,
    planetSurface,
    explosionSprite,
    emblemUrl: `${base}assets/sprites/ui_aegis_emblem.png`,
  };
}
