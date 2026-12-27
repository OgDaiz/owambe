import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CFG } from './config';
import type { Effects } from './effects';
import type { Sound } from './audio';
import type { Input } from './input';
import { GOLD, Person } from './person';
import { Plate, snackModel, type SnackKind } from './plate';
import { isFree, resolveStatic } from './physics';
import { outfit, randomGuest, type Table, type World } from './world';

export interface Stats {
  score: number;
  delivered: number;
  spills: number;
  sprays: number;
  snacks: number;
  bestStreak: number;
  best: number;
  newBest: boolean;
}

export interface HudState {
  score: number;
  time: number;
  delivered: number;
  streak: number;
  wad: number;
  danger: number;
  carrying: boolean;
}

export interface GameUI {
  hud(s: HudState): void;
  toast(text: string, kind?: 'good' | 'bad' | 'info'): void;
  over(s: Stats): void;
}

interface Dancer {
  p: Person;
  pos: THREE.Vector3;
  goal: THREE.Vector3;
  energy: number;
  bumpCd: number;
}

interface Aunty {
  p: Person;
  pos: THREE.Vector3;
  goal: THREE.Vector3;
  state: 'wander' | 'chase' | 'talk' | 'cool';
  timer: number;
  stuckFor: number;
  bubble: HTMLDivElement;
  ring: THREE.Mesh;
}

interface Snack {
  kind: SnackKind;
  obj: THREE.Group;
  pos: THREE.Vector3;
  alive: boolean;
  respawn: number;
}

const AUNTY_LINES = [
  'Ahn ahn! Is this you? You have grown o!',
  'When are we coming for your wedding?',
  'Who is your father again?',
  'So you cannot greet your elders?',
  'You have added weight o! Na enjoyment?',
  'Come and greet your aunty properly!',
  'I carried you when you were small!',
  'Which church do you attend now?',
  'Your mates are buying houses o!',
];

const DELIVER_LINES = ['don chop!', 'is happy!', 'says God bless you!', 'is satisfied!', 'wants more!'];
const SNACK_KINDS: SnackKind[] = ['puff', 'chops', 'chicken', 'dodo'];
const SNACK_NAMES: Record<SnackKind, string> = { puff: 'Puff-puff', chops: 'Small chops', chicken: 'Chicken', dodo: 'Dodo' };

const tmp = new THREE.Vector3();

export class Game {
  state: 'idle' | 'play' | 'over' = 'idle';
  shake = 0;

  readonly player: Person;
  readonly pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = Math.PI;
  private plate = new Plate();
  private carrying = false;
  private stuck = 0;
  private immune = 0;

  private time = 0;
  private score = 0;
  private delivered = 0;
  private streak = 0;
  private bestStreak = 0;
  private spills = 0;
  private sprays = 0;
  private snacksEaten = 0;
  private wad = 0;
  private sprayCd = 0;
  private lastTick = 0;
  private nagCd = 0;
  private target: Table | null = null;
  private lastTarget: Table | null = null;

  private dancers: Dancer[] = [];
  private aunties: Aunty[] = [];
  private snacks: Snack[] = [];

  // objective marker
  private beam: THREE.Mesh;
  private marker = new THREE.Group();
  private markerRing: THREE.Mesh;
  private arrow: THREE.Mesh;
  private markerLabel: HTMLDivElement;
  private playerRing: THREE.Mesh;
  private guide: THREE.Mesh;

  constructor(
    private world: World,
    private fx: Effects,
    private sound: Sound,
    private ui: GameUI,
  ) {
    const scene = world.scene;

    // The hero: royal-blue agbada, fila to the side, plate in hand.
    this.player = new Person({ outfit: outfit(2, 1), headwear: 'fila', headPaint: GOLD, agbada: true });
    this.plate.pivot.position.set(0, 1.22, 0.62);
    this.plate.pivot.scale.setScalar(1.45);
    this.player.root.add(this.plate.pivot);
    this.playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.68, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.6, 1.2), transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.playerRing.rotation.x = -Math.PI / 2;
    this.playerRing.position.y = 0.03;
    scene.add(this.player.root, this.playerRing);

    // A chevron on the floor that always points to where you need to go
    const chevron = new THREE.Shape();
    chevron.moveTo(0, 0.45);
    chevron.lineTo(0.38, -0.15);
    chevron.lineTo(0.14, -0.15);
    chevron.lineTo(0, 0.1);
    chevron.lineTo(-0.14, -0.15);
    chevron.lineTo(-0.38, -0.15);
    chevron.closePath();
    const cg = new THREE.ShapeGeometry(chevron);
    cg.rotateX(-Math.PI / 2);
    this.guide = new THREE.Mesh(
      cg,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.5), transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.guide.position.y = 0.05;
    scene.add(this.guide);

    // Dancers
    for (let i = 0; i < CFG.danceFloor.dancers; i++) {
      const p = randomGuest();
      const pos = this.randomOnDanceFloor();
      p.root.position.copy(pos);
      p.root.rotation.y = Math.random() * Math.PI * 2;
      scene.add(p.root);
      this.dancers.push({ p, pos, goal: this.randomOnDanceFloor(), energy: 0.8 + Math.random() * 0.2, bumpCd: 0 });
    }

    // Aunties: the true final boss of every owambe
    const auntyOutfits = [outfit(5, 0), outfit(1, 2), outfit(7, 1)];
    for (let i = 0; i < CFG.aunty.count; i++) {
      const p = new Person({ outfit: auntyOutfits[i % 3], headwear: 'bigGele', headPaint: GOLD, scale: 1.1 });
      const pos = this.randomFree(0.5);
      p.root.position.copy(pos);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.5, 0.7, 32),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.3, 0.3), transparent: true, opacity: 0, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      p.root.add(ring);
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      const label = new CSS2DObject(bubble);
      label.position.set(0, 2.2, 0);
      p.root.add(label);
      scene.add(p.root);
      this.aunties.push({ p, pos, goal: this.randomFree(0.5), state: 'wander', timer: 0, stuckFor: 0, bubble, ring });
    }

    // Objective marker: a golden beam you can see from anywhere
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 14, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.beam.position.y = 7;
    this.markerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.35, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.4), transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.markerRing.rotation.x = -Math.PI / 2;
    this.markerRing.position.y = 0.04;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.5) }));
    this.arrow.rotation.x = Math.PI;
    this.markerLabel = document.createElement('div');
    this.markerLabel.className = 'marker';
    const ml = new CSS2DObject(this.markerLabel);
    ml.position.y = 4.1;
    this.marker.add(this.beam, this.markerRing, this.arrow, ml);
    this.marker.visible = false;
    scene.add(this.marker);

    this.reset();
  }

  // ---- helpers ------------------------------------------------------------------------------
  private randomOnDanceFloor(): THREE.Vector3 {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (CFG.danceFloor.radius - 0.8);
    return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  }

  private randomFree(r: number, avoid?: THREE.Vector3, minDist = 0): THREE.Vector3 {
    for (let i = 0; i < 200; i++) {
      const x = (Math.random() * 2 - 1) * 16;
      const z = -17.5 + Math.random() * 35;
      if (!isFree(x, z, r, this.world.circles, this.world.boxes)) continue;
      if (avoid && (x - avoid.x) ** 2 + (z - avoid.z) ** 2 < minDist * minDist) continue;
      return new THREE.Vector3(x, 0, z);
    }
    return new THREE.Vector3(0, 0, 10);
  }

  private onDanceFloor(p: THREE.Vector3) {
    return p.x * p.x + p.z * p.z < CFG.danceFloor.radius ** 2;
  }

  private spawnSnack(s?: Snack) {
    const kind = SNACK_KINDS[Math.floor(Math.random() * SNACK_KINDS.length)];
    const pos = this.randomFree(0.6, this.world.buffet, 4);
    if (s) {
      s.obj.removeFromParent();
      Object.assign(s, { kind, pos, alive: true });
    } else {
      s = { kind, pos, obj: new THREE.Group(), alive: true, respawn: 0 };
      this.snacks.push(s);
    }
    const model = snackModel(kind);
    model.scale.setScalar(3.6);
    const glow = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.5, 28),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.6), transparent: true, opacity: 0.8, depthWrite: false }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.85;
    s.obj = new THREE.Group();
    s.obj.add(model, glow);
    s.obj.position.set(pos.x, 0.9, pos.z);
    this.world.scene.add(s.obj);
  }

  private chooseTarget() {
    const options = this.world.tables.filter((t) => t !== this.lastTarget);
    // prefer tables further from the buffet: more of the party to cross
    options.sort(() => Math.random() - 0.5);
    const pick = options.slice(0, 4).sort((a, b) => a.pos.z - b.pos.z)[Math.floor(Math.random() * 2)];
    this.target = pick;
    this.lastTarget = pick;
  }

  // ---- lifecycle ----------------------------------------------------------------------------
  reset() {
    this.pos.set(0, 0, 17.2);
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI;
    this.carrying = false;
    this.plate.pivot.visible = false;
    this.stuck = this.immune = 0;
    this.time = CFG.roundTime;
    this.score = this.delivered = this.streak = this.bestStreak = this.spills = this.sprays = this.snacksEaten = 0;
    this.wad = CFG.spray.wad;
    this.target = this.lastTarget = null;
    this.lastTick = CFG.roundTime;
    for (const a of this.aunties) {
      a.state = 'wander';
      a.pos.copy(this.randomFree(0.5, this.pos, 9));
      a.bubble.classList.remove('show');
    }
    for (const t of this.world.tables) t.plates = 0;
    if (this.snacks.length === 0) for (let i = 0; i < CFG.snack.count; i++) this.spawnSnack();
    else for (const s of this.snacks) this.spawnSnack(s);
    this.updateMarker(0);
  }

  start() {
    this.reset();
    this.state = 'play';
  }

  private end() {
    this.state = 'over';
    this.marker.visible = false;
    this.sound.end();
    const best = Number(localStorage.getItem('owambe.best') || 0);
    const newBest = this.score > best;
    if (newBest) localStorage.setItem('owambe.best', String(this.score));
    this.ui.over({
      score: this.score,
      delivered: this.delivered,
      spills: this.spills,
      sprays: this.sprays,
      snacks: this.snacksEaten,
      bestStreak: this.bestStreak,
      best: Math.max(best, this.score),
      newBest,
    });
  }

  // ---- per-frame ----------------------------------------------------------------------------
  update(dt: number, t: number, input: Input) {
    const playing = this.state === 'play';
    if (playing) {
      this.time -= dt;
      const sec = Math.ceil(this.time);
      if (sec <= 10 && sec < this.lastTick && sec > 0) {
        this.lastTick = sec;
        this.sound.tick();
        if (sec === 10) this.ui.toast('Last song! 10 seconds!', 'info');
      }
      this.sound.intensity = this.time < 30 ? 1 : 0.6;
      if (this.time <= 0) {
        this.time = 0;
        this.end();
      }
    }

    this.updatePlayer(dt, t, playing ? input : null);
    this.updateDancers(dt, t);
    this.updateAunties(dt, t, playing);
    this.updateSnacks(dt, t, playing);
    this.updateMarker(t);
    if (playing) this.handleSpray(input);
    else input.takeSpray();

    for (const table of this.world.tables) for (const g of table.guests) g.cheer = Math.max(0, g.cheer - dt);
    for (const d of this.dancers) d.p.cheer = Math.max(0, d.p.cheer - dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.sprayCd -= dt;
    this.nagCd -= dt;

    if (playing)
      this.ui.hud({
        score: this.score,
        time: this.time,
        delivered: this.delivered,
        streak: this.streak,
        wad: this.wad,
        danger: this.carrying ? this.plate.danger : 0,
        carrying: this.carrying,
      });
  }

  private updatePlayer(dt: number, t: number, input: Input | null) {
    const P = CFG.player;
    this.immune -= dt;
    let desiredX = 0;
    let desiredZ = 0;
    let tiptoe = false;
    if (input && this.stuck <= 0) {
      const m = input.move();
      tiptoe = m.tiptoe;
      const speed = tiptoe ? P.tiptoe : P.speed;
      desiredX = m.x * speed;
      desiredZ = m.z * speed;
    }
    if (this.stuck > 0) {
      this.stuck -= dt;
      if (this.carrying) this.plate.kick((Math.random() - 0.5) * 6 * dt, (Math.random() - 0.5) * 6 * dt);
    }

    // Accelerate towards the desired velocity: this acceleration is what sloshes the plate.
    let dvx = desiredX - this.vel.x;
    let dvz = desiredZ - this.vel.z;
    const maxDv = P.accel * (tiptoe ? 0.5 : 1) * dt;
    const dl = Math.hypot(dvx, dvz);
    if (dl > maxDv) {
      dvx = (dvx / dl) * maxDv;
      dvz = (dvz / dl) * maxDv;
    }
    this.vel.x += dvx;
    this.vel.z += dvz;
    const ax = dt > 0 ? dvx / dt : 0;
    const az = dt > 0 ? dvz / dt : 0;

    this.pos.addScaledVector(this.vel, dt);
    const hit = resolveStatic(this.pos, P.radius, this.world.circles, this.world.boxes);
    if (hit) {
      // kill the velocity going into the wall
      const into = this.vel.x * hit.x + this.vel.z * hit.y;
      if (into < 0) {
        this.vel.x -= into * hit.x;
        this.vel.z -= into * hit.y;
        if (into < -3 && this.carrying) {
          this.plate.kick(-hit.x * 0.6, -hit.y * 0.6);
          this.sound.bump();
        }
      }
    }

    // bump into dancers
    for (const d of this.dancers) {
      tmp.subVectors(this.pos, d.pos);
      tmp.y = 0;
      const dist = tmp.length();
      const min = P.radius + 0.4;
      if (dist < min && dist > 0.0001) {
        tmp.divideScalar(dist);
        this.pos.addScaledVector(tmp, min - dist);
        const speed = Math.hypot(this.vel.x, this.vel.z);
        if (d.bumpCd <= 0 && speed > 1.2) {
          d.bumpCd = 0.7;
          if (this.carrying && this.state === 'play') {
            const k = 0.6 + speed * 0.22;
            this.plate.kick(-tmp.x * k, -tmp.z * k);
            this.sound.bump();
            this.shake = Math.max(this.shake, 0.25);
          }
        }
      }
    }

    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (speed > 0.3) {
      const targetYaw = Math.atan2(this.vel.x, this.vel.z);
      let d = targetYaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 10);
    }
    this.player.root.position.copy(this.pos);
    this.player.root.rotation.y = this.yaw;
    this.playerRing.position.set(this.pos.x, 0.03, this.pos.z);

    if (this.carrying) {
      this.plate.step(dt, ax, az, this.yaw);
      this.player.carry(t, speed / P.speed);
      if (this.plate.spilled && this.state === 'play') this.spill();
    } else if (this.stuck > 0) {
      this.player.dance(t, 0.2);
    } else {
      this.player.walk(t, speed / P.speed);
    }

    if (this.state !== 'play') return;

    // buffet pick-up
    if (!this.carrying && this.pos.distanceTo(this.world.buffet) < CFG.buffetZone) {
      this.carrying = true;
      this.plate.reset();
      this.plate.pivot.visible = true;
      this.chooseTarget();
      this.sound.pickup();
      this.ui.toast(`Take it to ${this.target!.name}'s table`, 'info');
    }

    // delivery
    if (this.carrying && this.target && Math.hypot(this.pos.x - this.target.pos.x, this.pos.z - this.target.pos.z) < CFG.delivery.zone) {
      this.deliver(this.target);
    }
  }

  private deliver(table: Table) {
    const D = CFG.delivery;
    const pts = Math.round((D.base + this.plate.snacks * CFG.snack.points) * (1 + this.streak * D.streakBonus));
    this.score += pts;
    this.delivered++;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);

    // leave the plate on the table
    const served = new THREE.Group();
    const a = Math.atan2(this.pos.x - table.pos.x, this.pos.z - table.pos.z) + (table.plates % 3) * 0.5;
    this.plate.food.children.slice().forEach((c) => served.add(c));
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    served.add(dish);
    served.position.set(table.pos.x + Math.sin(a) * 0.6, 0.79, table.pos.z + Math.cos(a) * 0.6);
    this.world.scene.add(served);
    table.plates++;

    for (const g of table.guests) g.cheer = 1.6;
    this.carrying = false;
    this.plate.pivot.visible = false;
    this.target = null;
    this.sound.deliver();
    const line = DELIVER_LINES[Math.floor(Math.random() * DELIVER_LINES.length)];
    const streak = this.streak > 1 ? `  ×${this.streak} streak` : '';
    this.ui.toast(`${table.name} ${line} +${pts}${streak}`, 'good');
  }

  private spill() {
    this.spills++;
    this.streak = 0;
    this.carrying = false;
    const dir = this.plate.tilt.clone().normalize();
    tmp.setFromMatrixPosition(this.plate.pivot.matrixWorld);
    this.fx.spillRice(tmp, dir.x, dir.y);
    for (const c of this.plate.food.children.slice()) {
      this.fx.fling(c, new THREE.Vector3(dir.x * 2 + (Math.random() - 0.5) * 2, 2 + Math.random() * 2, dir.y * 2 + (Math.random() - 0.5) * 2));
    }
    this.plate.pivot.visible = false;
    this.target = null;
    this.shake = 0.6;
    this.sound.spill();
    // everyone nearby stops to look
    for (const d of this.dancers) if (d.pos.distanceTo(this.pos) < 5) d.p.cheer = 0;
    this.ui.toast('EHN!! Your jollof don waste! Back to the buffet', 'bad');
  }

  private handleSpray(input: Input) {
    if (!input.takeSpray() || this.sprayCd > 0) return;
    if (!this.onDanceFloor(this.pos)) {
      if (this.nagCd <= 0) {
        this.ui.toast('Spray money on the dance floor!', 'info');
        this.nagCd = 2.5;
      }
      return;
    }
    if (this.wad <= 0) {
      if (this.nagCd <= 0) {
        this.ui.toast('Your wad is finished. Na only vibes remain', 'info');
        this.nagCd = 2.5;
      }
      return;
    }
    this.wad--;
    this.sprays++;
    this.sprayCd = CFG.spray.cooldown;
    let near = 0;
    for (const d of this.dancers)
      if (d.pos.distanceTo(this.pos) < 3.2) {
        near++;
        d.p.cheer = 1;
        d.energy = 1.3;
      }
    const pts = CFG.spray.points + Math.min(near, 4) * 10;
    this.score += pts;
    this.fx.sprayNotes(this.pos, 6);
    this.sound.spray();
    // flicking notes with one hand rocks the plate
    if (this.carrying) this.plate.kick((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6);
  }

  private updateDancers(dt: number, t: number) {
    for (const d of this.dancers) {
      d.bumpCd -= dt;
      d.energy += (0.9 - d.energy) * dt * 0.3;
      tmp.subVectors(d.goal, d.pos);
      tmp.y = 0;
      const dist = tmp.length();
      if (dist < 0.3) d.goal = this.randomOnDanceFloor();
      else d.pos.addScaledVector(tmp.divideScalar(dist), Math.min(dist, 0.6 * dt));
      // dancers make room for the player a little
      tmp.subVectors(d.pos, this.pos);
      tmp.y = 0;
      const pd = tmp.length();
      if (pd < 0.85 && pd > 0.001) d.pos.addScaledVector(tmp.divideScalar(pd), (0.85 - pd) * 0.5);
      d.p.root.position.copy(d.pos);
      d.p.dance(t, d.energy);
    }
  }

  private updateAunties(dt: number, t: number, playing: boolean) {
    const A = CFG.aunty;
    for (const a of this.aunties) {
      const mat = a.ring.material as THREE.MeshBasicMaterial;
      const toPlayer = tmp.subVectors(this.pos, a.pos).setY(0);
      const dist = toPlayer.length();
      let speed = 0;
      let goal: THREE.Vector3 | null = null;

      if (a.state === 'wander') {
        goal = a.goal;
        speed = A.wanderSpeed;
        if (a.pos.distanceTo(a.goal) < 0.5) a.goal = this.randomFree(0.5);
        if (playing && dist < A.sight && this.immune <= 0 && this.stuck <= 0) {
          a.state = 'chase';
          this.sound.alert();
        }
      } else if (a.state === 'chase') {
        goal = this.pos;
        speed = A.chaseSpeed;
        if (!playing || dist > A.sight * 1.7 || this.immune > 0) a.state = 'wander';
        else if (dist < A.catchDist && this.stuck <= 0) {
          a.state = 'talk';
          a.timer = A.holdTime;
          this.stuck = A.holdTime;
          this.vel.set(0, 0, 0);
          a.bubble.textContent = AUNTY_LINES[Math.floor(Math.random() * AUNTY_LINES.length)];
          a.bubble.classList.add('show');
          this.sound.caught();
          this.ui.toast('An aunty has caught you!', 'bad');
        }
      } else if (a.state === 'talk') {
        a.timer -= dt;
        a.p.root.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
        if (a.timer <= 0 || !playing) {
          a.state = 'cool';
          a.timer = A.cooldown;
          a.goal = this.randomFree(0.5, this.pos, 8);
          a.bubble.classList.remove('show');
          this.immune = A.immunity;
          // the farewell hug: big wobble
          if (this.carrying && playing) {
            const ang = Math.random() * Math.PI * 2;
            this.plate.kick(Math.cos(ang) * 1.9, Math.sin(ang) * 1.9);
          }
        }
      } else {
        a.timer -= dt;
        goal = a.goal;
        speed = A.wanderSpeed * 1.3;
        if (a.pos.distanceTo(a.goal) < 0.5) a.goal = this.randomFree(0.5);
        if (a.timer <= 0) a.state = 'wander';
      }

      if (goal && speed > 0) {
        const step = tmp.subVectors(goal, a.pos).setY(0);
        const len = step.length();
        if (len > 0.05) {
          const before = a.pos.clone();
          a.pos.addScaledVector(step.divideScalar(len), Math.min(len, speed * dt));
          resolveStatic(a.pos, 0.45, this.world.circles, this.world.boxes);
          a.p.root.rotation.y = Math.atan2(a.pos.x - before.x, a.pos.z - before.z) || a.p.root.rotation.y;
          // got wedged on a table? pick somewhere else
          a.stuckFor = a.pos.distanceTo(before) < speed * dt * 0.3 ? a.stuckFor + dt : 0;
          if (a.stuckFor > 0.6 && a.state !== 'chase') {
            a.goal = this.randomFree(0.5);
            a.stuckFor = 0;
          }
        }
      }

      a.p.root.position.copy(a.pos);
      if (a.state === 'talk') a.p.hug(t);
      else if (speed > 0) a.p.walk(t, speed / 3);
      const targetOpacity = a.state === 'chase' ? 0.55 + Math.sin(t * 12) * 0.25 : 0;
      mat.opacity += (targetOpacity - mat.opacity) * Math.min(1, dt * 8);
    }
  }

  private updateSnacks(dt: number, t: number, playing: boolean) {
    for (const s of this.snacks) {
      if (!s.alive) {
        s.respawn -= dt;
        if (s.respawn <= 0) this.spawnSnack(s);
        continue;
      }
      s.obj.rotation.y = t * 1.6;
      s.obj.position.y = 0.9 + Math.sin(t * 3 + s.pos.x) * 0.12;
      s.obj.children[0].visible = true;
      const near = Math.hypot(this.pos.x - s.pos.x, this.pos.z - s.pos.z) < 0.95;
      if (!playing || !near) continue;
      if (!this.carrying) continue;
      if (this.plate.snacks >= CFG.plate.maxSnacks) {
        if (this.nagCd <= 0) {
          this.ui.toast('Plate full! Deliver it before it falls', 'info');
          this.nagCd = 2.5;
        }
        continue;
      }
      s.alive = false;
      s.respawn = 4;
      s.obj.removeFromParent();
      this.plate.addSnack(s.kind);
      this.snacksEaten++;
      this.sound.snack();
      this.ui.toast(`+ ${SNACK_NAMES[s.kind]}! Heavier plate, bigger points`, 'good');
    }
  }

  private updateMarker(t: number) {
    const show = this.state === 'play';
    this.marker.visible = show;
    this.guide.visible = false;
    if (!show) return;
    if (this.carrying && this.target) {
      this.marker.position.set(this.target.pos.x, 0, this.target.pos.z);
      this.markerLabel.textContent = `${this.target.name}'s table`;
    } else {
      this.marker.position.copy(this.world.buffet);
      this.markerLabel.textContent = 'Buffet: grab jollof';
    }
    this.arrow.position.y = 3.2 + Math.sin(t * 4) * 0.25;
    this.arrow.rotation.y = t * 2;
    const s = 1 + Math.sin(t * 5) * 0.06;
    this.markerRing.scale.set(s, s, s);

    const dx = this.marker.position.x - this.pos.x;
    const dz = this.marker.position.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 3.2) {
      const r = 1.25 + Math.sin(t * 6) * 0.1;
      this.guide.visible = true;
      this.guide.position.set(this.pos.x + (dx / d) * r, 0.05, this.pos.z + (dz / d) * r);
      // chevron tip is local -z after the rotateX; face it along (dx, dz)
      this.guide.rotation.y = Math.atan2(-dx, -dz);
    }
  }
}
