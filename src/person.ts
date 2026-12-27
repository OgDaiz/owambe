import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawAnkara, PALETTES } from './textures';

/**
 * Low-poly party guests.
 *
 * Performance trick: every outfit print and colour lives in ONE texture atlas, and each
 * person is baked into just 3 meshes (torso + two swinging arms) sharing ONE material.
 * 60+ dancing guests cost ~190 draw calls instead of ~720, which keeps phones smooth.
 */

/** A paint is either a solid colour ('#rrggbb') or an Ankara print ('p:<palette>:<motif>'). */
export type Paint = string;
export const pattern = (palette: number, motif = palette): Paint => `p:${palette % PALETTES.length}:${motif % 3}`;
export const GOLD: Paint = '#d9a52c';
export const SKINS: Paint[] = ['#5a3825', '#6b4430', '#7a4e32', '#4a2c1d', '#8d5a3b', '#3d2416'];

// ---- Atlas ------------------------------------------------------------------------------------
const CELL = 256;
const GRID = 8;
const SIZE = CELL * GRID;

class Atlas {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private cells = new Map<Paint, number>();
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshStandardMaterial;

  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.material = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
  }

  /** UV rectangle [u0, v0, u1, v1] of a paint's cell, drawing it on first use. */
  rect(paint: Paint): [number, number, number, number] {
    let i = this.cells.get(paint);
    if (i === undefined) {
      i = this.cells.size;
      if (i >= GRID * GRID) throw new Error('texture atlas full');
      this.cells.set(paint, i);
      this.draw(paint, (i % GRID) * CELL, Math.floor(i / GRID) * CELL);
      this.texture.needsUpdate = true;
    }
    const x = (i % GRID) * CELL;
    const y = Math.floor(i / GRID) * CELL;
    const pad = 6; // keeps mipmaps from bleeding into the neighbour cell
    return [(x + pad) / SIZE, 1 - (y + CELL - pad) / SIZE, (x + CELL - pad) / SIZE, 1 - (y + pad) / SIZE];
  }

  private draw(paint: Paint, x: number, y: number) {
    const g = this.ctx;
    if (paint.startsWith('p:')) {
      const [, p, m] = paint.split(':').map(Number);
      const [base, a, b] = PALETTES[p];
      // 3×2 repeats of the 128px tile, so prints look the right size on a body
      for (let ty = 0; ty < 2; ty++)
        for (let tx = 0; tx < 3; tx++) {
          g.save();
          g.beginPath();
          g.rect(x, y, CELL, CELL);
          g.clip();
          g.translate(x + (tx * CELL) / 3, y + (ty * CELL) / 2);
          g.scale(CELL / 3 / 128 + 0.002, CELL / 2 / 128);
          drawAnkara(g, m, base, a, b);
          g.restore();
        }
    } else {
      g.fillStyle = paint;
      g.fillRect(x, y, CELL, CELL);
    }
  }
}
let atlas: Atlas | null = null;
const getAtlas = () => (atlas ??= new Atlas());

// ---- Geometry baking --------------------------------------------------------------------------
const geo = {
  body: new THREE.CylinderGeometry(0.25, 0.42, 1.0, 16),
  agbada: new THREE.CylinderGeometry(0.3, 0.62, 1.05, 16),
  head: new THREE.SphereGeometry(0.25, 20, 16),
  eye: new THREE.SphereGeometry(0.034, 8, 6),
  arm: new THREE.CapsuleGeometry(0.065, 0.36, 4, 8),
  hand: new THREE.SphereGeometry(0.07, 8, 6),
  geleRing: new THREE.TorusGeometry(0.24, 0.11, 10, 24),
  geleFan: new THREE.ConeGeometry(0.36, 0.38, 9, 1, true),
  fila: new THREE.CylinderGeometry(0.19, 0.245, 0.22, 16),
};

type Part = [THREE.BufferGeometry, Paint, THREE.Vector3, THREE.Euler?, THREE.Vector3?];

function bake(parts: Part[]): THREE.BufferGeometry {
  const a = getAtlas();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const geos = parts.map(([g, paint, pos, rot, scale]) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    q.setFromEuler(rot ?? new THREE.Euler());
    c.applyMatrix4(m.compose(pos, q, scale ?? new THREE.Vector3(1, 1, 1)));
    const [u0, v0, u1, v1] = a.rect(paint);
    const uv = c.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    return c;
  });
  const merged = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return merged;
}

const bakeCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = bakeCache.get(key);
  if (!g) bakeCache.set(key, (g = make()));
  return g;
}

// ---- Blob shadows: one instanced mesh for the whole crowd ------------------------------------
const shadowOwners: Person[] = [];
let shadowMesh: THREE.InstancedMesh | null = null;
const MAX_SHADOWS = 128;
const tmpM = new THREE.Matrix4();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export function createShadows(scene: THREE.Scene) {
  shadowMesh = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.46, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
    MAX_SHADOWS,
  );
  shadowMesh.frustumCulled = false;
  scene.add(shadowMesh);
}

export function updateShadows() {
  if (!shadowMesh) return;
  const n = Math.min(shadowOwners.length, MAX_SHADOWS);
  for (let i = 0; i < n; i++) {
    const p = shadowOwners[i];
    p.root.getWorldPosition(tmpV);
    tmpV.y = 0.012;
    const s = p.root.scale.x;
    tmpM.compose(tmpV, flat, tmpS.set(s, s, s));
    shadowMesh.setMatrixAt(i, tmpM);
  }
  shadowMesh.count = n;
  shadowMesh.instanceMatrix.needsUpdate = true;
}

// ---- Person -----------------------------------------------------------------------------------
export type Headwear = 'gele' | 'bigGele' | 'fila' | 'none';

export interface PersonOpts {
  outfit: Paint;
  headwear?: Headwear;
  headPaint?: Paint;
  agbada?: boolean;
  skin?: Paint;
  scale?: number;
  shadow?: boolean;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Person {
  readonly root = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly armL = new THREE.Group();
  readonly armR = new THREE.Group();
  phase = Math.random() * 100;
  tempo = 0.9 + Math.random() * 0.3;
  style = Math.floor(Math.random() * 3);
  cheer = 0; // seconds of celebrating left

  constructor(o: PersonOpts) {
    const skin = o.skin ?? SKINS[Math.floor(Math.random() * SKINS.length)];
    const hw = o.headwear ?? 'none';
    const headPaint = o.headPaint ?? o.outfit;
    const mat = getAtlas().material;

    const torsoKey = `t|${o.outfit}|${skin}|${hw}|${headPaint}|${o.agbada ? 1 : 0}`;
    const torsoGeo = cached(torsoKey, () => {
      const parts: Part[] = [
        [o.agbada ? geo.agbada : geo.body, o.outfit, V(0, 0.5, 0)],
        [geo.head, skin, V(0, 1.24, 0)],
        [geo.eye, '#140c08', V(-0.09, 1.28, 0.222)],
        [geo.eye, '#140c08', V(0.09, 1.28, 0.222)],
      ];
      if (hw === 'gele' || hw === 'bigGele') {
        const b = hw === 'bigGele' ? 1.35 : 1;
        parts.push([geo.geleRing, headPaint, V(0, 1.44, 0), new THREE.Euler(Math.PI / 2, 0, 0), V(1.15 * b, 1.15 * b, 0.85 * b)]);
        parts.push([geo.geleFan, headPaint, V(0, 1.6 + 0.06 * b, -0.08), new THREE.Euler(-0.45, 0, 0), V(b, 0.75 * b, 0.65 * b)]);
      } else if (hw === 'fila') {
        parts.push([geo.fila, headPaint, V(0.04, 1.47, 0), new THREE.Euler(0, 0, 0.28)]);
      }
      return bake(parts);
    });
    this.torso.add(new THREE.Mesh(torsoGeo, mat));

    const armGeo = cached(`a|${o.outfit}|${skin}`, () =>
      bake([
        [geo.arm, o.outfit, V(0, -0.2, 0)],
        [geo.hand, skin, V(0, -0.43, 0)],
      ]),
    );
    const sx = o.agbada ? 0.33 : 0.27;
    for (const [pivot, s] of [[this.armL, -1], [this.armR, 1]] as const) {
      pivot.position.set(s * sx, 0.93, 0);
      pivot.add(new THREE.Mesh(armGeo, mat));
      this.torso.add(pivot);
    }

    this.root.add(this.torso);
    this.root.userData.dynamic = true;
    this.root.scale.setScalar(o.scale ?? 1);
    if (o.shadow !== false) shadowOwners.push(this);
  }

  private setArms(lz: number, rz: number, lx = 0, rx = 0) {
    this.armL.rotation.set(lx, 0, -lz);
    this.armR.rotation.set(rx, 0, rz);
  }

  /** Party dancing. energy 0 = standing, 1 = full owambe mode. */
  dance(t: number, energy = 1) {
    const w = t * this.tempo * 6 + this.phase;
    const b = Math.abs(Math.sin(w));
    let jump = 0;
    if (this.cheer > 0) {
      jump = Math.abs(Math.sin(t * 12)) * 0.25;
      this.setArms(2.6 + Math.sin(t * 14) * 0.3, 2.6 + Math.sin(t * 14 + 1) * 0.3);
    } else if (this.style === 0) {
      this.setArms(lerp(0.1, 2.2 + 0.4 * Math.sin(w), energy), lerp(0.1, 2.2 + 0.4 * Math.sin(w + 1), energy));
    } else if (this.style === 1) {
      this.setArms(lerp(0.1, 0.6 + 0.5 * b, energy), lerp(0.1, 0.6 + 0.5 * b, energy), -0.6 * energy, -0.6 * energy);
    } else {
      this.setArms(
        lerp(0.1, 0.3 + 1.3 * Math.max(0, Math.sin(w)), energy),
        lerp(0.1, 0.3 + 1.3 * Math.max(0, -Math.sin(w)), energy),
      );
    }
    this.torso.position.y = b * 0.09 * energy + jump;
    this.torso.rotation.y = Math.sin(w * 0.5) * 0.35 * energy;
    this.torso.rotation.z = Math.sin(w) * 0.06 * energy;
  }

  walk(t: number, speed01: number) {
    const w = t * 10 + this.phase;
    const k = Math.min(1, speed01);
    this.torso.position.y = Math.abs(Math.sin(w)) * 0.06 * k;
    this.torso.rotation.set(0, 0, Math.sin(w) * 0.04 * k);
    this.setArms(0.12, 0.12, Math.sin(w) * 0.6 * k, -Math.sin(w) * 0.6 * k);
  }

  /** Both hands up and forward, carrying a plate. */
  carry(t: number, speed01: number) {
    const w = t * 10 + this.phase;
    const k = Math.min(1, speed01);
    this.torso.position.y = Math.abs(Math.sin(w)) * 0.05 * k;
    this.torso.rotation.set(0, 0, Math.sin(w) * 0.03 * k);
    this.armL.rotation.set(-1.75, 0, 0.3);
    this.armR.rotation.set(-1.75, 0, -0.3);
  }

  /** Arms open wide: an aunty mid-greeting. */
  hug(t: number) {
    this.torso.position.y = Math.abs(Math.sin(t * 7)) * 0.05;
    this.torso.rotation.set(0, 0, 0);
    this.setArms(1.3 + Math.sin(t * 9) * 0.25, 1.3 + Math.sin(t * 9 + 2) * 0.25, -0.9, -0.9);
  }
}
