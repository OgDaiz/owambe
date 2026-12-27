import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import './style.css';
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildWorld } from './world';
import { updateShadows } from './person';
import { Effects } from './effects';
import { Sound } from './audio';
import { Input } from './input';
import { Game } from './game';
import { UI } from './ui';
import { CFG } from './config';

const app = document.getElementById('app')!;
const params = new URLSearchParams(location.search);
const lowPower = params.has('lite') || matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;

// ---- Renderer -----------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
labels.domElement.className = 'labels';
app.appendChild(labels.domElement);

const world = buildWorld();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);

// Bloom makes the string lights and disco glow. Skipped on phones to keep 60fps.
let composer: EffectComposer | null = null;
if (!lowPower) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(world.scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.5, 0.92));
  composer.addPass(new OutputPass());
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  labels.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
});

// ---- Game -------------------------------------------------------------------------------------
const ui = new UI();
const sound = new Sound();
const fx = new Effects(world.scene);
const input = new Input(document.getElementById('joy')!, document.getElementById('knob')!, document.getElementById('sprayBtn')!);
const game = new Game(world, fx, sound, ui);
document.body.classList.toggle('touch', input.touch);
if (input.touch) document.querySelectorAll('.kb').forEach((e) => e.classList.add('hidden'));

function play() {
  sound.unlock();
  sound.startMusic();
  ui.showMenu(false);
  ui.hideOver();
  ui.showHud(true);
  game.start();
}
document.getElementById('playBtn')!.addEventListener('click', play);
document.getElementById('againBtn')!.addEventListener('click', play);
document.getElementById('shareBtn')!.addEventListener('click', () => window.open(ui.shareUrl(), '_blank', 'noopener'));
const muteBtn = document.getElementById('muteBtn')!;
sound.setMuted(localStorage.getItem('owambe.muted') === '1');
muteBtn.textContent = sound.muted ? '🔇' : '🔊';
muteBtn.addEventListener('click', () => {
  sound.unlock();
  sound.setMuted(!sound.muted);
  localStorage.setItem('owambe.muted', sound.muted ? '1' : '0');
  muteBtn.textContent = sound.muted ? '🔇' : '🔊';
});
addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && game.state !== 'play') play();
});
ui.showMenu(true);

// ---- Camera -----------------------------------------------------------------------------
const camPos = new THREE.Vector3(0, 30, 40);
const camLook = new THREE.Vector3();
function updateCamera(dt: number, t: number) {
  const portrait = camera.aspect < 1;
  const fov = portrait ? 64 : 50;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  if (game.state === 'play') {
    const back = portrait ? 10 : 8.5;
    const up = portrait ? 14 : 9.5;
    const want = new THREE.Vector3(game.pos.x * 0.85, up, game.pos.z + back);
    camPos.lerp(want, 1 - Math.exp(-dt * 4));
    camLook.lerp(new THREE.Vector3(game.pos.x, 0.5, game.pos.z - 1.5), 1 - Math.exp(-dt * 6));
  } else {
    // slow orbit for the title / results screen
    const a = t * 0.08;
    const r = portrait ? 34 : 28;
    camPos.lerp(new THREE.Vector3(Math.sin(a) * r, portrait ? 24 : 17, Math.cos(a) * r), 1 - Math.exp(-dt * 1.5));
    camLook.lerp(new THREE.Vector3(0, 0, 0), 1 - Math.exp(-dt * 2));
  }
  camera.position.copy(camPos);
  if (game.shake > 0) {
    const s = game.shake * 0.35;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
  }
  camera.lookAt(camLook);
}

// ---- Loop -------------------------------------------------------------------------------------
const clock = new THREE.Clock();
let t = 0;
// Auto quality: watch the first couple of seconds; if the GPU is struggling, drop bloom and resolution.
let probeFrames = 0;
let probeTime = 0;
let probing = true;
function autoQuality(raw: number) {
  if (!probing) return;
  probeFrames++;
  if (probeFrames < 20) return; // let shaders compile first
  probeTime += raw;
  if (probeFrames < 110) return;
  probing = false;
  const fps = 90 / probeTime;
  if (fps < 48 && composer) {
    composer = null;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  } else if (fps < 30) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
  }
  renderer.setSize(innerWidth, innerHeight);
}

function frame() {
  const raw = clock.getDelta();
  autoQuality(raw);
  const dt = Math.min(raw, 1 / 20);
  t += dt;
  world.update(t);
  game.update(dt, t, input);
  fx.update(dt);
  updateShadows();
  updateCamera(dt, t);
  if (composer) composer.render();
  else renderer.render(world.scene, camera);
  labels.domElement.style.visibility = game.state === 'play' ? 'visible' : 'hidden';
  if (game.state === 'play') labels.render(world.scene, camera);
  requestAnimationFrame(frame);
}
frame();

if (import.meta.env.DEV) Object.assign(window, { __owambe: { renderer, game, world, CFG } });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) sound.stopMusic();
  else if (game.state === 'play' && !sound.muted) sound.startMusic();
});
