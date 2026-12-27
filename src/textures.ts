import * as THREE from 'three';

// Every texture is drawn in code: no image files, nothing to license, tiny download.

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

export const PALETTES: [string, string, string][] = [
  ['#0f7a4a', '#f2c14e', '#0b3d2a'],
  ['#7a1f5c', '#f2a541', '#2b0f2e'],
  ['#1f4e9a', '#f6d55c', '#ed553b'],
  ['#c0392b', '#f7dc6f', '#1b2631'],
  ['#e67e22', '#1abc9c', '#2c3e50'],
  ['#5b2c6f', '#f5b041', '#16a085'],
  ['#145a32', '#f4d03f', '#922b21'],
  ['#0e6655', '#f0b27a', '#e74c3c'],
];

/** Ankara-style wax print: three motif families, drawn as one 128×128 tile into g. */
export function drawAnkara(g: CanvasRenderingContext2D, kind: number, base: string, a: string, b: string) {
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  if (kind % 3 === 0) {
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++) {
        const cx = x * 32 + (y % 2) * 16;
        const cy = y * 32 + 16;
        for (const [r, col] of [[13, a], [8, b], [3, base]] as const) {
          g.fillStyle = col;
          g.beginPath();
          g.arc(cx, cy, r, 0, Math.PI * 2);
          g.fill();
        }
      }
  } else if (kind % 3 === 1) {
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const cx = x * 32 + 16;
        const cy = y * 32 + 16;
        g.fillStyle = (x + y) % 2 ? a : b;
        g.beginPath();
        g.moveTo(cx, cy - 14);
        g.lineTo(cx + 14, cy);
        g.lineTo(cx, cy + 14);
        g.lineTo(cx - 14, cy);
        g.closePath();
        g.fill();
        g.fillStyle = base;
        g.fillRect(cx - 3, cy - 3, 6, 6);
      }
  } else {
    g.lineWidth = 7;
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = i % 2 ? a : b;
      g.beginPath();
      for (let x = 0; x <= 128; x += 4) {
        const y = i * 21.3 + 10 + Math.sin((x / 128) * Math.PI * 4) * 6;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
}

export function floorTiles(): THREE.CanvasTexture {
  const [c, g] = canvas(256);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const v = 196 - ((x + y) % 2) * 12 - Math.random() * 6;
      g.fillStyle = `rgb(${v},${v - 14},${v - 34})`;
      g.fillRect(x * 64, y * 64, 64, 64);
    }
  g.strokeStyle = 'rgba(120,90,60,0.35)';
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, 256);
    g.moveTo(0, i * 64);
    g.lineTo(256, i * 64);
    g.stroke();
  }
  return toTexture(c, 9);
}

export function danceFloor(): THREE.CanvasTexture {
  const [c, g] = canvas(512);
  const n = 10;
  const s = 512 / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? '#6d1a36' : '#d9a42b';
      g.fillRect(x * s, y * s, s, s);
    }
  g.strokeStyle = 'rgba(255,240,200,0.5)';
  g.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    g.beginPath();
    g.moveTo(i * s, 0);
    g.lineTo(i * s, 512);
    g.moveTo(0, i * s);
    g.lineTo(512, i * s);
    g.stroke();
  }
  return toTexture(c);
}

export function banner(text: string, sub: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#7a1238');
  grad.addColorStop(1, '#4a0a22');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = '#f2c14e';
  g.lineWidth = 10;
  g.strokeRect(14, 14, 996, 228);
  g.fillStyle = '#ffd86b';
  g.textAlign = 'center';
  g.font = '700 92px Fredoka, "Trebuchet MS", sans-serif';
  g.fillText(text, 512, 132);
  g.font = '600 44px Fredoka, "Trebuchet MS", sans-serif';
  g.fillStyle = '#fff1cf';
  g.fillText(sub, 512, 200);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function grass(): THREE.CanvasTexture {
  const [c, g] = canvas(128);
  g.fillStyle = '#1b2b17';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 30 + Math.random() * 30;
    g.fillStyle = `rgb(${v * 0.6},${v + 10},${v * 0.5})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 3);
  }
  return toTexture(c, 40);
}
