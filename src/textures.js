// Texturas generadas por código (sin URLs externas).
import * as THREE from 'three';

function make(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(canvas, repeat) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function roadTexture() {
  const [c, g] = make(256, 256);
  g.fillStyle = '#04050d'; g.fillRect(0, 0, 256, 256);
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(0,229,255,0.12)');
  grad.addColorStop(0.5, 'rgba(255,0,200,0.04)');
  grad.addColorStop(1, 'rgba(0,229,255,0.12)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(0,229,255,0.6)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const p = i * 64;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
  }
  return tex(c, true);
}

export function groundTexture() {
  const [c, g] = make(128, 128);
  g.fillStyle = '#03020a'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,43,214,0.55)'; g.lineWidth = 2;
  g.strokeRect(0, 0, 128, 128);
  const t = tex(c, true);
  t.repeat.set(300, 300);
  return t;
}

export function glowTexture() {
  const [c, g] = make(64, 64);
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return tex(c, false);
}

export function padTexture() {
  const [c, g] = make(128, 256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  g.strokeStyle = '#ffe600'; g.lineWidth = 14; g.lineJoin = 'miter';
  for (let i = 0; i < 3; i++) {
    const y = 40 + i * 72;
    g.beginPath(); g.moveTo(20, y + 44); g.lineTo(64, y); g.lineTo(108, y + 44); g.stroke();
  }
  g.strokeStyle = '#ff2bd6'; g.lineWidth = 5; g.strokeRect(3, 3, 122, 250);
  return tex(c, false);
}

export function checkerTexture() {
  const [c, g] = make(128, 32);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) {
    g.fillStyle = (x + y) % 2 ? '#ffffff' : '#101018';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  const t = tex(c, true);
  t.magFilter = THREE.NearestFilter;
  return t;
}
