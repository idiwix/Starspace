import * as THREE from 'three';

interface TrailRibbon {
  id: string;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  points: THREE.Vector3[];
  width: number;
  active: boolean;
}

const _side = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _toCam = new THREE.Vector3();

/**
 * Renders smooth, camera-facing tapering ion/plasma ribbon trails behind
 * the player Kestrel and AI starfighters with zero per-frame allocations.
 */
export class EngineTrailSystem {
  private readonly ribbons = new Map<string, TrailRibbon>();
  private readonly segments = 16;

  constructor(private readonly scene: THREE.Scene) {}

  private getOrCreate(id: string, colorHex: number, width: number): TrailRibbon {
    let r = this.ribbons.get(id);
    if (r) return r;

    const vertCount = this.segments * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let i = 0; i < this.segments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    const points: THREE.Vector3[] = [];
    for (let i = 0; i < this.segments; i++) {
      points.push(new THREE.Vector3());
    }

    r = { id, mesh, geo, mat, points, width, active: false };
    this.ribbons.set(id, r);
    this.setColor(r, colorHex);
    return r;
  }

  private setColor(r: TrailRibbon, colorHex: number): void {
    const colAttr = r.geo.getAttribute('color') as THREE.BufferAttribute;
    const base = new THREE.Color(colorHex);
    for (let i = 0; i < this.segments; i++) {
      const fade = Math.pow(1 - i / (this.segments - 1), 2.4);
      colAttr.setXYZ(i * 2, base.r * fade, base.g * fade, base.b * fade);
      colAttr.setXYZ(i * 2 + 1, base.r * fade, base.g * fade, base.b * fade);
    }
    colAttr.needsUpdate = true;
  }

  updateTrail(
    id: string,
    emitterPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    colorHex: number,
    width: number,
    visible: boolean
  ): void {
    const r = this.getOrCreate(id, colorHex, width);
    r.mesh.visible = visible;
    if (!visible) {
      r.active = false;
      return;
    }

    if (!r.active) {
      for (let i = 0; i < this.segments; i++) {
        r.points[i].copy(emitterPos);
      }
      r.active = true;
    } else {
      // Shift ring buffer
      for (let i = this.segments - 1; i > 0; i--) {
        r.points[i].copy(r.points[i - 1]);
      }
      r.points[0].copy(emitterPos);
    }

    r.width = width;
    this.setColor(r, colorHex);

    const posAttr = r.geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.segments; i++) {
      const cur = r.points[i];
      const next = i < this.segments - 1 ? r.points[i + 1] : r.points[i - 1];
      _dir.subVectors(cur, next);
      if (_dir.lengthSq() < 0.0001) _dir.set(0, 0, -1);
      else _dir.normalize();

      _toCam.subVectors(cameraPos, cur).normalize();
      _side.crossVectors(_dir, _toCam).normalize();

      const taper = (1 - i / (this.segments - 1)) * r.width;
      posAttr.setXYZ(i * 2, cur.x + _side.x * taper, cur.y + _side.y * taper, cur.z + _side.z * taper);
      posAttr.setXYZ(
        i * 2 + 1,
        cur.x - _side.x * taper,
        cur.y - _side.y * taper,
        cur.z - _side.z * taper
      );
    }
    posAttr.needsUpdate = true;
  }

  hideUnused(activeIds: Set<string>): void {
    for (const [id, r] of this.ribbons) {
      if (!activeIds.has(id)) {
        r.mesh.visible = false;
        r.active = false;
      }
    }
  }

  clear(): void {
    for (const r of this.ribbons.values()) {
      r.mesh.visible = false;
      r.active = false;
    }
  }
}
