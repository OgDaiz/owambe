import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG } from './config';
import { createShadows, GOLD, Person, pattern, type Headwear, type Paint } from './person';
import type { Box, Circle } from './physics';
import * as tex from './textures';

export interface Table {
  name: string;
  pos: THREE.Vector3;
  guests: Person[];
  group: THREE.Group;
  plates: number;
}

export interface World {
  scene: THREE.Scene;
  tables: Table[];
  buffet: THREE.Vector3;
  circles: Circle[];
  boxes: Box[];
  seated: Person[];
  celebrants: Person[];
  update(t: number): void;
}

const TABLE_NAMES = [
  'Uncle Tunde', 'Aunty Bisi', 'Chief Okafor', 'Mama Ngozi', 'Alhaji Musa', 'Pastor Femi', 'Iya Basira',
  'Bros Emeka', 'The Chairman', 'Coach Bayo', 'Sister Amaka', 'Baba Ade', 'Mr & Mrs Eze', "Mama's Twin",
];

// People are painted from the shared atlas (see person.ts); statics use ordinary materials.
export const outfit = (i: number, kind = i): Paint => pattern(i, kind);
// The family's aso-ebi: emerald and gold, like every proper owambe has a colour.
export const asoEbi = (): Paint => pattern(0, 0);
export const gold = new THREE.MeshStandardMaterial({ color: 0xd9a52c, metalness: 0.65, roughness: 0.28 });
const geleColors: Paint[] = ['#d9a52c', '#c2185b', '#00897b', '#7b1fa2', '#ef6c00', '#1565c0'];

export function randomGuest(shadow = true): Person {
  const female = Math.random() < 0.58;
  const family = Math.random() < 0.45;
  const pi = family ? 0 : 1 + Math.floor(Math.random() * 7);
  const mat = family ? asoEbi() : outfit(pi, Math.floor(Math.random() * 3));
  const headwear: Headwear = female ? 'gele' : Math.random() < 0.8 ? 'fila' : 'none';
  const headPaint = family ? GOLD : female ? geleColors[Math.floor(Math.random() * geleColors.length)] : mat;
  return new Person({ outfit: mat, headwear, headPaint, agbada: !female && Math.random() < 0.5, shadow });
}

/**
 * Merge every static mesh under `root` into one mesh per material.
 * Hundreds of chairs, flowers and plates become a handful of draw calls.
 * Anything marked userData.dynamic (people) is left alone.
 */
function bakeStatic(root: THREE.Object3D, scene: THREE.Scene) {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const victims: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (o.userData.dynamic) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material)) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      const list = byMat.get(m.material as THREE.Material) ?? [];
      list.push(g);
      byMat.set(m.material as THREE.Material, list);
      victims.push(m);
    }
    for (const c of o.children.slice()) visit(c);
  };
  visit(root);
  for (const v of victims) v.removeFromParent();
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    if (merged) scene.add(new THREE.Mesh(merged, mat));
    geos.forEach((g) => g.dispose());
  }
}

// ---- Builder -------------------------------------------------------------------------------
export function buildWorld(): World {
  const scene = new THREE.Scene();
  createShadows(scene);
  const sky = new THREE.Color(0x140b24);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 38, 80);

  scene.add(new THREE.HemisphereLight(0xffe2c0, 0x3a1d48, 1.1));
  const sun = new THREE.DirectionalLight(0xffd2a0, 1.3);
  sun.position.set(6, 14, 9);
  scene.add(sun);

  const circles: Circle[] = [];
  const boxes: Box[] = [];
  const seated: Person[] = [];
  const celebrants: Person[] = [];

  // Ground + tent floor
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ map: tex.grass(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 46), new THREE.MeshStandardMaterial({ map: tex.floorTiles(), roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Dance floor with a glowing rim
  const R = CFG.danceFloor.radius;
  const dance = new THREE.Mesh(
    new THREE.CircleGeometry(R, 64),
    new THREE.MeshStandardMaterial({ map: tex.danceFloor(), roughness: 0.4, metalness: 0.15 }),
  );
  dance.rotation.x = -Math.PI / 2;
  dance.position.y = 0.01;
  scene.add(dance);
  const rimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.1, 0.4) });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.07, 8, 96), rimMat);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.04;
  scene.add(rim);

  // ---- Tables ---------------------------------------------------------------------------
  const cloth = new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.85 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0xf3ede2, roughness: 0.8 });
  const sashMat = gold;
  const tableTop = new THREE.CylinderGeometry(1.08, 1.15, 0.76, 28, 1, true);
  const tableLid = new THREE.CircleGeometry(1.08, 28);
  const seatGeo = new THREE.BoxGeometry(0.46, 0.08, 0.46);
  const backGeo = new THREE.BoxGeometry(0.46, 0.55, 0.07);
  const legGeo = new THREE.BoxGeometry(0.44, 0.45, 0.44);
  const sashGeo = new THREE.BoxGeometry(0.48, 0.1, 0.09);
  const flowerGeo = new THREE.SphereGeometry(0.11, 10, 8);
  const flowerMats = [0xff7aa8, 0xffffff, 0xffc93c, 0xe84a5f].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  const vaseMat = new THREE.MeshStandardMaterial({ color: 0xd9a52c, metalness: 0.7, roughness: 0.25 });
  const bottleMat = new THREE.MeshStandardMaterial({ color: 0x1e5b2a, roughness: 0.2, metalness: 0.1 });

  const spots: [number, number][] = [];
  for (const z of [-13, -6, 1, 8, 15]) spots.push([-13, z], [13, z]);
  spots.push([-7.5, -14.5], [7.5, -14.5], [-7.5, 14], [7.5, 14]);

  const tables: Table[] = spots.map(([x, z], i) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const skirt = new THREE.Mesh(tableTop, cloth);
    skirt.position.y = 0.38;
    const lid = new THREE.Mesh(tableLid, cloth);
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = 0.761;
    group.add(skirt, lid);

    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.25, 10), vaseMat);
    vase.position.y = 0.88;
    group.add(vase);
    for (let f = 0; f < 6; f++) {
      const fl = new THREE.Mesh(flowerGeo, flowerMats[(f + i) % flowerMats.length]);
      const a = (f / 6) * Math.PI * 2;
      fl.position.set(Math.cos(a) * 0.1, 1.06 + (f % 2) * 0.06, Math.sin(a) * 0.1);
      group.add(fl);
    }
    for (let b = 0; b < 2; b++) {
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 8), bottleMat);
      bottle.position.set(b ? 0.42 : -0.35, 0.91, b ? -0.25 : 0.3);
      group.add(bottle);
    }

    const guests: Person[] = [];
    const seatsTaken = new Set<number>();
    while (seatsTaken.size < 3) seatsTaken.add(Math.floor(Math.random() * 6));
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2 + 0.3;
      const cx = Math.cos(a) * 1.55;
      const cz = Math.sin(a) * 1.55;
      const chair = new THREE.Group();
      chair.position.set(cx, 0, cz);
      chair.rotation.y = Math.atan2(-cx, -cz);
      const leg = new THREE.Mesh(legGeo, chairMat);
      leg.position.y = 0.22;
      const seat = new THREE.Mesh(seatGeo, chairMat);
      seat.position.y = 0.47;
      const back = new THREE.Mesh(backGeo, chairMat);
      back.position.set(0, 0.76, -0.22);
      const sash = new THREE.Mesh(sashGeo, sashMat);
      sash.position.set(0, 0.7, -0.22);
      chair.add(leg, seat, back, sash);
      group.add(chair);
      if (seatsTaken.has(s)) {
        const g = randomGuest(false);
        g.root.position.set(cx * 0.97, 0.2, cz * 0.97);
        g.root.rotation.y = Math.atan2(-cx, -cz);
        g.root.scale.setScalar(0.92);
        group.add(g.root);
        guests.push(g);
        seated.push(g);
      }
    }
    scene.add(group);
    circles.push({ x, z, r: 1.85 });
    return { name: TABLE_NAMES[i % TABLE_NAMES.length], pos: new THREE.Vector3(x, 0, z), guests, group, plates: 0 };
  });

  // ---- High table / stage (north) ----------------------------------------------------------
  const stage = new THREE.Group();
  stage.position.set(0, 0, -20.6);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 3.4), new THREE.MeshStandardMaterial({ color: 0x5a0f2a, roughness: 0.6 }));
  platform.position.y = 0.25;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(16.05, 0.08, 3.45), gold);
  trim.position.y = 0.5;
  const highTable = new THREE.Mesh(new THREE.BoxGeometry(6, 0.75, 1), gold);
  highTable.position.set(0, 0.88, 0.6);
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3.5),
    new THREE.MeshBasicMaterial({ map: tex.banner('HAPPY 60TH, MAMA!', 'Food dey · Music dey · Enjoyment dey') }),
  );
  backdrop.position.set(0, 3.2, -1.5);
  stage.add(platform, trim, highTable, backdrop);
  for (const s of [-1, 1]) {
    const throne = new THREE.Mesh(new THREE.BoxGeometry(1, 1.8, 0.6), gold);
    throne.position.set(s * 1.2, 1.4, -0.4);
    stage.add(throne);
    const c = new Person({
      outfit: asoEbi(),
      headwear: s < 0 ? 'bigGele' : 'fila',
      headPaint: GOLD,
      agbada: s > 0,
    });
    c.root.position.set(s * 1.2, 0.5, 0.05);
    stage.add(c.root);
    celebrants.push(c);
    // flower towers
    for (let f = 0; f < 8; f++) {
      const fl = new THREE.Mesh(flowerGeo, flowerMats[f % flowerMats.length]);
      fl.scale.setScalar(2);
      fl.position.set(s * (6.5 + (f % 2) * 0.3), 0.8 + f * 0.25, -0.6);
      stage.add(fl);
    }
  }
  scene.add(stage);
  boxes.push({ minX: -8, maxX: 8, minZ: -23, maxZ: -18.9 });

  // DJ corner + speakers
  const speakerMat = new THREE.MeshStandardMaterial({ color: 0x15121a, roughness: 0.5 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x2c2633, roughness: 0.3, metalness: 0.4 });
  const dj = new THREE.Group();
  dj.position.set(12.8, 0, -19.6);
  const booth = new THREE.Mesh(new THREE.BoxGeometry(3, 1.1, 1.1), speakerMat);
  booth.position.y = 0.55;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.8) }));
  panel.position.set(0, 0.6, 0.56);
  dj.add(booth, panel);
  for (const s of [-1, 1]) {
    const spk = new THREE.Mesh(new THREE.BoxGeometry(1, 2.4, 0.9), speakerMat);
    spk.position.set(s * 2.3, 1.2, 0);
    dj.add(spk);
    for (const y of [0.6, 1.6]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 20), coneMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(s * 2.3, y, 0.46);
      dj.add(cone);
    }
  }
  const djGuy = new Person({ outfit: outfit(3, 1), headwear: 'none' });
  djGuy.root.position.set(0, 0, -0.9);
  dj.add(djGuy.root);
  celebrants.push(djGuy);
  scene.add(dj);
  boxes.push({ minX: 9.7, maxX: 15.9, minZ: -21.5, maxZ: -18.6 });

  // ---- Buffet (south) ----------------------------------------------------------------------
  const buffetGroup = new THREE.Group();
  buffetGroup.position.set(0, 0, 21);
  const bt = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 1.3), cloth);
  bt.position.y = 0.4;
  const runner = new THREE.Mesh(new THREE.BoxGeometry(12.05, 0.05, 0.5), gold);
  runner.position.y = 0.81;
  buffetGroup.add(bt, runner);
  const silver = new THREE.MeshStandardMaterial({ color: 0xd8d8e0, metalness: 0.9, roughness: 0.2 });
  for (let i = 0; i < 5; i++) {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.9, 20, 1, false, 0, Math.PI), silver);
    dish.rotation.z = Math.PI / 2;
    dish.rotation.y = Math.PI / 2;
    dish.position.set(-4.6 + i * 2.3, 0.85, 0);
    buffetGroup.add(dish);
  }
  // The legendary coolers of jollof
  const coolerColors = [0x1565c0, 0xc62828, 0x2e7d32];
  for (let i = 0; i < 3; i++) {
    const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.6), new THREE.MeshStandardMaterial({ color: coolerColors[i], roughness: 0.4 }));
    cooler.position.set(-6.9 + (i === 2 ? 13.8 : i * 0.0), 0.35 + (i === 1 ? 0.7 : 0), 0.1);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.65), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    lid.position.copy(cooler.position).y += 0.41;
    buffetGroup.add(cooler, lid);
  }
  scene.add(buffetGroup);
  boxes.push({ minX: -7.5, maxX: 7.5, minZ: 20.3, maxZ: 23 });

  // Caterers behind the buffet
  for (const x of [-3, 2.5]) {
    const c = new Person({ outfit: '#f5f5f5', headwear: 'none' });
    c.root.position.set(x, 0, 22.2);
    c.root.rotation.y = Math.PI;
    scene.add(c.root);
    celebrants.push(c);
  }

  // ---- Tent poles + string lights -------------------------------------------------------------
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.6 });
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, 5.4, 10);
  const zs = [-20, -12, -4, 4, 12, 20];
  for (const z of zs)
    for (const x of [-17.6, 17.6]) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, 2.7, z);
      scene.add(pole);
    }
  const perString = 36;
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.075, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    zs.length * perString,
  );
  const bulbColors = [new THREE.Color(2.4, 1.9, 1.1), new THREE.Color(2.4, 1.3, 0.5), new THREE.Color(2.2, 0.9, 1.6), new THREE.Color(1.0, 2.0, 2.2)];
  const dummy = new THREE.Object3D();
  let k = 0;
  const wire: number[] = [];
  for (const z of zs) {
    for (let i = 0; i < perString; i++) {
      const u = i / (perString - 1);
      const x = -17.6 + u * 35.2;
      const y = 5.3 - 1.3 * (1 - (2 * u - 1) ** 2);
      dummy.position.set(x, y - 0.08, z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(k, dummy.matrix);
      bulbs.setColorAt(k, bulbColors[(i + zs.indexOf(z)) % 4]);
      k++;
      if (i > 0) {
        const pu = (i - 1) / (perString - 1);
        wire.push(-17.6 + pu * 35.2, 5.3 - 1.3 * (1 - (2 * pu - 1) ** 2), z, x, y, z);
      }
    }
  }
  scene.add(bulbs);
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x2a2030 })));

  // ---- Disco lights over the dance floor -----------------------------------------------------
  const disco = [0xff3fa4, 0x2fe6ff, 0xffc83d].map((c) => {
    const l = new THREE.PointLight(c, 10, 12, 1.4);
    scene.add(l);
    return l;
  });

  // Hedge around the venue so the edges feel finished
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x1f4d24, roughness: 0.9 });
  for (const [w, d, x, z] of [
    [40, 1, 0, -24.5],
    [40, 1, 0, 24.5],
    [1, 50, -19.5, 0],
    [1, 50, 19.5, 0],
  ]) {
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), hedgeMat);
    hedge.position.set(x, 0.6, z);
    scene.add(hedge);
  }

  // Collapse static scenery into a few big meshes (keeps weak laptops and phones smooth)
  for (const t of tables) bakeStatic(t.group, scene);
  bakeStatic(stage, scene);
  bakeStatic(dj, scene);
  bakeStatic(buffetGroup, scene);
  const statics = scene.children.filter((o) => (o as THREE.Mesh).isMesh && o !== ground && o !== floor && o !== dance && o !== rim && !(o as THREE.InstancedMesh).isInstancedMesh);
  const holder = new THREE.Group();
  statics.forEach((o) => holder.add(o));
  bakeStatic(holder, scene);

  return {
    scene,
    tables,
    buffet: new THREE.Vector3(0, 0, 18.6),
    circles,
    boxes,
    seated,
    celebrants,
    update(t: number) {
      disco.forEach((l, i) => {
        const a = t * (0.7 + i * 0.25) + (i * Math.PI * 2) / 3;
        l.position.set(Math.cos(a) * 4.5, 3.2, Math.sin(a) * 4.5);
        l.intensity = 9 + Math.sin(t * 6 + i * 2) * 4;
      });
      rimMat.color.setHSL((t * 0.08) % 1, 0.9, 0.55).multiplyScalar(2.2);
      for (const p of seated) p.dance(t, 0.18);
      celebrants.forEach((p, i) => p.dance(t, i < 2 ? 0.55 : 0.8));
    },
  };
}
