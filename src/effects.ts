import * as THREE from 'three';

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  spin: THREE.Vector3;
  age: number;
  life: number;
  landed: boolean;
}

interface Debris {
  obj: THREE.Object3D;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
}

const NOTE_COLORS = [0x6c7fd8, 0x8fbf6a, 0xd98fb0, 0xb08a5a, 0x9b7fd1].map((c) => new THREE.Color(c));

/** Money notes that flutter down and stay on the dance floor, rice that splatters, food that flies. */
export class Effects {
  private notes: THREE.InstancedMesh;
  private noteP: Particle[] = [];
  private noteIdx = 0;
  private rice: THREE.InstancedMesh;
  private riceP: Particle[] = [];
  private riceIdx = 0;
  private debris: Debris[] = [];
  private dummy = new THREE.Object3D();

  constructor(private scene: THREE.Scene) {
    const NOTES = 320;
    this.notes = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.34, 0.17),
      new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }),
      NOTES,
    );
    for (let i = 0; i < NOTES; i++) {
      this.noteP.push(this.blank());
      this.notes.setColorAt(i, NOTE_COLORS[i % NOTE_COLORS.length]);
    }
    this.notes.frustumCulled = false;
    this.hideAll(this.notes);
    scene.add(this.notes);

    const RICE = 240;
    this.rice = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.045, 0.03, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xe0561e, roughness: 0.9 }),
      RICE,
    );
    for (let i = 0; i < RICE; i++) this.riceP.push(this.blank());
    this.rice.frustumCulled = false;
    this.hideAll(this.rice);
    scene.add(this.rice);
  }

  private blank(): Particle {
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), spin: new THREE.Vector3(), age: 0, life: 0, landed: false };
  }

  private hideAll(m: THREE.InstancedMesh) {
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.dummy.matrix);
    this.dummy.scale.setScalar(1);
  }

  sprayNotes(origin: THREE.Vector3, count = 6) {
    for (let i = 0; i < count; i++) {
      const n = this.noteP[this.noteIdx];
      this.noteIdx = (this.noteIdx + 1) % this.noteP.length;
      n.p.copy(origin).add(new THREE.Vector3(0, 1.6, 0));
      const a = Math.random() * Math.PI * 2;
      n.v.set(Math.cos(a) * (1 + Math.random() * 1.5), 2.5 + Math.random() * 2, Math.sin(a) * (1 + Math.random() * 1.5));
      n.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      n.spin.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      n.age = 0;
      n.life = 25; // they stay on the floor for a while: proper owambe evidence
      n.landed = false;
    }
  }

  spillRice(origin: THREE.Vector3, dirX: number, dirZ: number, count = 70) {
    for (let i = 0; i < count; i++) {
      const r = this.riceP[this.riceIdx];
      this.riceIdx = (this.riceIdx + 1) % this.riceP.length;
      r.p.copy(origin);
      r.v.set(dirX * 2.5 + (Math.random() - 0.5) * 2.5, 1 + Math.random() * 2.5, dirZ * 2.5 + (Math.random() - 0.5) * 2.5);
      r.r.set(Math.random() * 6, Math.random() * 6, 0);
      r.spin.set(Math.random() * 10, Math.random() * 10, 0);
      r.age = 0;
      r.life = 6;
      r.landed = false;
    }
  }

  /** Detach an object (keeps its world transform) and let it fly. */
  fling(obj: THREE.Object3D, v: THREE.Vector3) {
    obj.updateWorldMatrix(true, false);
    const m = obj.matrixWorld.clone();
    obj.removeFromParent();
    m.decompose(obj.position, obj.quaternion, obj.scale);
    this.scene.add(obj);
    this.debris.push({ obj, v, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8), age: 0 });
  }

  update(dt: number) {
    const d = this.dummy;
    this.noteP.forEach((n, i) => {
      if (n.life <= 0) return;
      n.age += dt;
      if (!n.landed) {
        n.v.y -= 3.2 * dt;
        n.v.multiplyScalar(1 - 1.6 * dt); // paper drag
        n.p.addScaledVector(n.v, dt);
        n.p.x += Math.sin(n.age * 7 + i) * 0.6 * dt;
        n.r.x += n.spin.x * dt;
        n.r.y += n.spin.y * dt;
        n.r.z += n.spin.z * dt;
        if (n.p.y <= 0.02) {
          n.p.y = 0.02 + (i % 7) * 0.001;
          n.landed = true;
          n.r.set(-Math.PI / 2, 0, Math.random() * 6);
        }
      }
      const fade = n.age > n.life - 1 ? Math.max(0, n.life - n.age) : 1;
      if (n.age > n.life) n.life = 0;
      d.position.copy(n.p);
      d.rotation.copy(n.r);
      d.scale.setScalar(n.life > 0 ? fade : 0);
      d.updateMatrix();
      this.notes.setMatrixAt(i, d.matrix);
    });
    this.notes.instanceMatrix.needsUpdate = true;

    this.riceP.forEach((r, i) => {
      if (r.life <= 0) return;
      r.age += dt;
      if (!r.landed) {
        r.v.y -= 9.8 * dt;
        r.p.addScaledVector(r.v, dt);
        r.r.x += r.spin.x * dt;
        r.r.y += r.spin.y * dt;
        if (r.p.y <= 0.02) {
          r.p.y = 0.02;
          r.landed = true;
        }
      }
      if (r.age > r.life) r.life = 0;
      d.position.copy(r.p);
      d.rotation.copy(r.r);
      d.scale.setScalar(r.life > 0 ? Math.min(1, r.life - r.age) : 0);
      d.updateMatrix();
      this.rice.setMatrixAt(i, d.matrix);
    });
    this.rice.instanceMatrix.needsUpdate = true;

    this.debris = this.debris.filter((b) => {
      b.age += dt;
      if (b.obj.position.y > 0.05) {
        b.v.y -= 9.8 * dt;
        b.obj.position.addScaledVector(b.v, dt);
        b.obj.rotation.x += b.spin.x * dt;
        b.obj.rotation.z += b.spin.z * dt;
      } else {
        b.obj.position.y = 0.05;
      }
      if (b.age > 4) {
        b.obj.removeFromParent();
        return false;
      }
      return true;
    });
  }
}
