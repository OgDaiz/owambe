import * as THREE from 'three';
import { CFG } from './config';

export interface Circle { x: number; z: number; r: number }
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

/** Push a moving circle (radius r at p) out of static obstacles. Returns the push normal if it hit something. */
export function resolveStatic(p: THREE.Vector3, r: number, circles: Circle[], boxes: Box[]): THREE.Vector2 | null {
  let hit: THREE.Vector2 | null = null;
  for (const c of circles) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const min = r + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.0001;
      const push = min - d;
      p.x += (dx / d) * push;
      p.z += (dz / d) * push;
      hit = new THREE.Vector2(dx / d, dz / d);
    }
  }
  for (const b of boxes) {
    const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
    let dx = p.x - cx;
    let dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x += (dx / d) * (r - d);
      p.z += (dz / d) * (r - d);
      hit = new THREE.Vector2(dx / d, dz / d);
    } else {
      // centre is inside the box: leave by the nearest side
      const opts = [
        [p.x - b.minX, -1, 0],
        [b.maxX - p.x, 1, 0],
        [p.z - b.minZ, 0, -1],
        [b.maxZ - p.z, 0, 1],
      ].sort((a, c) => a[0] - c[0]);
      const [dist, nx, nz] = opts[0];
      dx = nx;
      dz = nz;
      p.x += nx * (dist + r);
      p.z += nz * (dist + r);
      hit = new THREE.Vector2(dx, dz);
    }
  }
  const B = CFG.bounds;
  p.x = Math.max(B.minX + r, Math.min(B.maxX - r, p.x));
  p.z = Math.max(B.minZ + r, Math.min(B.maxZ - r, p.z));
  return hit;
}

export function isFree(x: number, z: number, r: number, circles: Circle[], boxes: Box[]): boolean {
  const B = CFG.bounds;
  if (x < B.minX + r || x > B.maxX - r || z < B.minZ + r || z > B.maxZ - r) return false;
  for (const c of circles) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (r + c.r) ** 2) return false;
  for (const b of boxes) if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
  return true;
}
