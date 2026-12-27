import * as THREE from 'three';
import { CFG } from './config';

export type SnackKind = 'puff' | 'chops' | 'chicken' | 'dodo';

const M = {
  plate: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xd9a52c, metalness: 0.7, roughness: 0.3 }),
  jollof: new THREE.MeshStandardMaterial({ color: 0xd9481a, roughness: 0.85, emissive: 0x3a0d00 }),
  chicken: new THREE.MeshStandardMaterial({ color: 0x8a4a1c, roughness: 0.6 }),
  dodo: new THREE.MeshStandardMaterial({ color: 0xf0a020, roughness: 0.5, emissive: 0x2a1200 }),
  puff: new THREE.MeshStandardMaterial({ color: 0xb06a2c, roughness: 0.8 }),
  roll: new THREE.MeshStandardMaterial({ color: 0xe0a85a, roughness: 0.7 }),
  salad: new THREE.MeshStandardMaterial({ color: 0x5fae3a, roughness: 0.8 }),
};

const G = {
  plate: new THREE.CylinderGeometry(0.3, 0.22, 0.04, 28),
  rim: new THREE.TorusGeometry(0.29, 0.012, 6, 32),
  mound: new THREE.SphereGeometry(0.21, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  drum: new THREE.CapsuleGeometry(0.05, 0.12, 4, 8),
  dodo: new THREE.SphereGeometry(0.05, 10, 8),
  puff: new THREE.SphereGeometry(0.055, 10, 8),
  roll: new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8),
  samosa: new THREE.TetrahedronGeometry(0.06),
  leaf: new THREE.SphereGeometry(0.04, 6, 4),
};

/** Builds a small snack model. Used both on the floor (pickups) and on the plate. */
export function snackModel(kind: SnackKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'puff') {
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(G.puff, M.puff);
      p.position.set(Math.cos(i * 2.1) * 0.05, i === 2 ? 0.07 : 0.03, Math.sin(i * 2.1) * 0.05);
      g.add(p);
    }
  } else if (kind === 'chops') {
    const r = new THREE.Mesh(G.roll, M.roll);
    r.rotation.z = Math.PI / 2;
    r.position.y = 0.03;
    const s = new THREE.Mesh(G.samosa, M.roll);
    s.position.set(0.02, 0.08, 0.04);
    g.add(r, s);
  } else if (kind === 'chicken') {
    const d = new THREE.Mesh(G.drum, M.chicken);
    d.rotation.z = Math.PI / 2.4;
    d.position.y = 0.05;
    g.add(d);
  } else {
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Mesh(G.dodo, M.dodo);
      d.scale.set(1.4, 0.6, 1);
      d.position.set(i * 0.06 - 0.06, 0.03 + (i % 2) * 0.02, 0);
      g.add(d);
    }
  }
  return g;
}

/** A plate of party jollof with wobble physics. */
export class Plate {
  readonly pivot = new THREE.Group(); // tilts
  readonly food = new THREE.Group(); // slides on the plate
  readonly tilt = new THREE.Vector2(); // world-space tilt (x, z) in radians
  private readonly vel = new THREE.Vector2();
  snacks = 0;

  constructor() {
    const plate = new THREE.Mesh(G.plate, M.plate);
    const rim = new THREE.Mesh(G.rim, M.rim);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    this.pivot.add(plate, rim, this.food);
    this.food.position.y = 0.02;
  }

  /** Serve a fresh plate: jollof, chicken, dodo, a little salad for decoration. */
  reset() {
    this.clearFood();
    this.tilt.set(0, 0);
    this.vel.set(0, 0);
    this.snacks = 0;
    const mound = new THREE.Mesh(G.mound, M.jollof);
    mound.scale.set(1, 0.75, 1);
    this.food.add(mound);
    const chicken = snackModel('chicken');
    chicken.position.set(0.1, 0.1, 0.05);
    const dodo = snackModel('dodo');
    dodo.position.set(-0.1, 0.06, 0.1);
    dodo.scale.setScalar(0.9);
    this.food.add(chicken, dodo);
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(G.leaf, M.salad);
      leaf.position.set(-0.12 + i * 0.05, 0.03, -0.14);
      this.food.add(leaf);
    }
  }

  clearFood() {
    this.food.clear();
  }

  addSnack(kind: SnackKind) {
    const s = snackModel(kind);
    const a = this.snacks * 1.9;
    s.position.set(Math.cos(a) * 0.08, 0.13 + this.snacks * 0.045, Math.sin(a) * 0.08);
    s.rotation.y = a;
    this.food.add(s);
    this.snacks++;
  }

  /** Give the plate a shove (bumps, hugs, money spraying). */
  kick(x: number, z: number) {
    this.vel.x += x;
    this.vel.y += z;
  }

  /** 0 = rock steady, 1 = about to spill. */
  get danger(): number {
    return Math.min(1, this.tilt.length() / CFG.plate.spillAt);
  }

  get spilled(): boolean {
    return this.tilt.length() > CFG.plate.spillAt;
  }

  /**
   * Spring-damper: the food lags behind your hands. Acceleration pushes the tilt
   * the opposite way; every extra snack makes the plate heavier and wobblier.
   */
  step(dt: number, ax: number, az: number, yaw: number) {
    const P = CFG.plate;
    const load = 1 + this.snacks * P.snackGain;
    const k = P.stiffness;
    const c = P.damping / (1 + this.snacks * P.snackDamping);
    const tx = -P.gain * load * ax;
    const tz = -P.gain * load * az;
    // integrate in small sub-steps so big frames stay stable
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vel.x += (k * (tx - this.tilt.x) - c * this.vel.x) * h;
      this.vel.y += (k * (tz - this.tilt.y) - c * this.vel.y) * h;
      this.tilt.x += this.vel.x * h;
      this.tilt.y += this.vel.y * h;
    }
    // world tilt -> the player's local frame
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lx = this.tilt.x * cos - this.tilt.y * sin;
    const lz = this.tilt.x * sin + this.tilt.y * cos;
    this.pivot.rotation.set(lz, 0, -lx);
    this.food.position.set(lx * 0.18, 0.02, lz * 0.18);
  }
}
