// Efectos: partículas, líneas de velocidad, estrellas, suelo y torres de neón.
import * as THREE from 'three';
import { glowTexture, groundTexture } from './textures';

export class Particles {
  constructor(scene, count) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.base = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count).fill(1);
    this.cursor = 0;
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -9999;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.3, map: glowTexture(), vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, color, life) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.n;
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.base[k] = color.r; this.base[k + 1] = color.g; this.base[k + 2] = color.b;
    this.life[i] = life; this.maxLife[i] = life;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[k + 1] = -9999;
        this.col[k] = this.col[k + 1] = this.col[k + 2] = 0;
        continue;
      }
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.col[k] = this.base[k] * f; this.col[k + 1] = this.base[k + 1] * f; this.col[k + 2] = this.base[k + 2] * f;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

export class SpeedStreaks {
  constructor(scene, count) {
    this.n = count;
    this.p = [];
    for (let i = 0; i < count; i++) this.p.push(new THREE.Vector3(0, -9999, 0));
    this.arr = new Float32Array(count * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.arr, 3));
    this.mat = new THREE.LineBasicMaterial({
      color: 0x7fe9ff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    this.lines = new THREE.LineSegments(this.geo, this.mat);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.right = new THREE.Vector3();
  }
  update(shipPos, vel, fwd, n) {
    const speed = vel.length();
    const R2 = 95 * 95;
    this.right.crossVectors(fwd, n).normalize();
    const r = this.right;
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      const dx = p.x - shipPos.x, dy = p.y - shipPos.y, dz = p.z - shipPos.z;
      const ahead = dx * fwd.x + dy * fwd.y + dz * fwd.z;
      if (dx * dx + dy * dy + dz * dz > R2 || ahead < -25) {
        const rad = 7 + Math.random() * 28, a = Math.random() * Math.PI * 2;
        const d = 15 + Math.random() * 75, cs = Math.cos(a) * rad, sn = Math.sin(a) * rad * 0.8 + 3;
        p.set(
          shipPos.x + fwd.x * d + r.x * cs + n.x * sn,
          shipPos.y + fwd.y * d + r.y * cs + n.y * sn,
          shipPos.z + fwd.z * d + r.z * cs + n.z * sn
        );
      }
      const k = i * 6;
      this.arr[k] = p.x; this.arr[k + 1] = p.y; this.arr[k + 2] = p.z;
      this.arr[k + 3] = p.x - vel.x * 0.04; this.arr[k + 4] = p.y - vel.y * 0.04; this.arr[k + 5] = p.z - vel.z * 0.04;
    }
    this.mat.opacity = Math.max(0, Math.min(0.75, (speed - 30) / 70));
    this.geo.attributes.position.needsUpdate = true;
  }
}

export function makeStars() {
  const n = 2500, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const c = new THREE.Color(), pal = [0xffffff, 0x66e0ff, 0xff66d8, 0xfff08a];
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    pos[i * 3] = 2800 * s * Math.cos(th); pos[i * 3 + 1] = 2800 * u; pos[i * 3 + 2] = 2800 * s * Math.sin(th);
    c.setHex(pal[(Math.random() * pal.length) | 0]).multiplyScalar(0.35 + Math.random() * 0.65);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({
    size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false
  }));
  pts.frustumCulled = false;
  return pts;
}

export function makeGround(scene, y) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshBasicMaterial({ map: groundTexture() })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(600, y, 150);
  scene.add(m);
}

export function makeScenery(scene, track) {
  const count = 160, P = track.P;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), count);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  const pal = [0x00e5ff, 0xff2bd6, 0xffe600, 0x7a5cff];
  let placed = 0, tries = 0;
  while (placed < count && tries < 5000) {
    tries++;
    const b = P[(Math.random() * P.length) | 0];
    const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 280;
    const x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
    let ok = true;
    for (let i = 0; i < P.length; i += 3) {
      const dx = P[i].x - x, dz = P[i].z - z;
      if (dx * dx + dz * dz < 3600) { ok = false; break; }
    }
    if (!ok) continue;
    const h = 40 + Math.random() * 180, w = 3 + Math.random() * 7;
    m.makeScale(w, h, w); m.setPosition(x, track.minY - 25 + h / 2, z);
    mesh.setMatrixAt(placed, m);
    c.setHex(pal[(Math.random() * pal.length) | 0]).multiplyScalar(0.25 + Math.random() * 0.2);
    mesh.setColorAt(placed, c);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
}
