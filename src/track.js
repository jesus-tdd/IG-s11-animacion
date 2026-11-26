// Pista cerrada: spline 3D calibrada a ~90 s, malla neón y colisiones Ammo (suelo + barreras).
import * as THREE from 'three';
import { roadTexture, padTexture, checkerTexture } from './textures';

export const N = 640;            // muestras de la pista
export const HALF_W = 13;        // semiancho (m)
const TARGET_LAP = 88;           // s estimados en conducción ágil (la 1ª vuelta suma la salida parada)

// Parámetros del modelo de la nave usados para calibrar (deben coincidir con ship.js)
const VMAX = 85, ACC = 40, BRK = 55;
const VCAP = 78;    // velocidad media realista a tope (la nave tiende asintóticamente a VMAX)
const W_EFF = 0.8;  // velocidad angular efectiva en curva (rad/s) con trazada imperfecta

const CONTROL = [
  [0, 0, 300], [-35, 0, 160], [35, 2, 20], [0, 4, -110],                      // chicane en la recta de meta
  [60, 6, -420], [260, 14, -620], [340, 16, -720], [430, 18, -540], [560, 18, -640],  // eses
  [720, 10, -470], [640, 0, -250], [790, 0, -150], [700, 4, -20], [900, 8, 40],      // horquilla doble
  [1060, 8, 90], [1180, 16, 300], [1000, 20, 520], [700, 12, 560],
  [480, 4, 420], [300, 0, 620], [60, 0, 700], [-180, 0, 560]
];
const Y = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function samplePoints(scale) {
  const pts = CONTROL.map(c => new THREE.Vector3(c[0] * scale, c[1] * scale, c[2] * scale));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  curve.arcLengthDivisions = 1500;
  const out = curve.getSpacedPoints(N);
  out.pop();
  return out;
}
function tangents(P) {
  const n = P.length, T = [];
  for (let i = 0; i < n; i++) T.push(P[(i + 1) % n].clone().sub(P[(i - 1 + n) % n]).normalize());
  return T;
}
// curvatura horizontal con signo (positivo = izquierda)
function curvature(T, ds, w) {
  const n = T.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = T[(i - w + n) % n], b = T[(i + w) % n];
    out[i] = Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z) / (2 * w * ds);
  }
  return out;
}
function pathLength(P) {
  let L = 0;
  for (let i = 0; i < P.length; i++) L += P[i].distanceTo(P[(i + 1) % P.length]);
  return L;
}
function estimateLapTime(P) {
  const n = P.length, ds = pathLength(P) / n;
  const k = curvature(tangents(P), ds, 3);
  const v = k.map(x => Math.min(VCAP, W_EFF / Math.max(Math.abs(x), 1e-4)));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n * 2; i++) {
      const a = i % n, b = (a + 1) % n;
      const nv = v[a] + ACC * (1 - v[a] / VMAX) * ds / Math.max(v[a], 3);
      if (nv < v[b]) v[b] = nv;
    }
    for (let i = n * 2; i > 0; i--) {
      const b = i % n, a = (b - 1 + n) % n;
      const nv = Math.sqrt(v[b] * v[b] + 2 * BRK * ds);
      if (nv < v[a]) v[a] = nv;
    }
  }
  let t = 0;
  for (let i = 0; i < n; i++) t += ds / Math.max((v[i] + v[(i + 1) % n]) / 2, 5);
  return t;
}

// Cinta de triángulos entre dos filas de vértices (lazo cerrado)
function ribbon(n, uvScale, fn, material) {
  const pos = [], col = [], uv = [], idx = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const ca = new THREE.Color(1, 1, 1), cb = new THREE.Color(1, 1, 1);
  for (let i = 0; i <= n; i++) {
    fn(i % n, a, b, ca, cb, i);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
    uv.push(0, i * uvScale, 1, i * uvScale);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  return m;
}

function makeStatic(A, world, shape, origin, quat, group, friction, restitution, store) {
  const t = new A.btTransform(); t.setIdentity();
  const v = new A.btVector3(origin.x, origin.y, origin.z); t.setOrigin(v);
  const q = new A.btQuaternion(quat.x, quat.y, quat.z, quat.w); t.setRotation(q);
  const ms = new A.btDefaultMotionState(t);
  const zero = new A.btVector3(0, 0, 0);
  const info = new A.btRigidBodyConstructionInfo(0, ms, shape, zero);
  const body = new A.btRigidBody(info);
  body.setFriction(friction); body.setRestitution(restitution);
  world.addRigidBody(body, group, -1);
  A.destroy(info); A.destroy(zero); A.destroy(q); A.destroy(v); A.destroy(t);
  store.push({ body: body, ms: ms });
}

export function buildTrack(A, world, scene) {
  // 1) Calibración: escala del circuito para que la vuelta estimada dure TARGET_LAP s
  let lo = 0.45, hi = 2.4, scale = 1;
  for (let it = 0; it < 16; it++) {
    scale = (lo + hi) / 2;
    if (estimateLapTime(samplePoints(scale)) > TARGET_LAP) hi = scale; else lo = scale;
  }
  scale = (lo + hi) / 2;
  const P = samplePoints(scale);
  const length = pathLength(P), ds = length / N;
  const estTime = estimateLapTime(P);

  // 2) Marcos (tangente, derecha, arriba) con peralte según curvatura
  const T = tangents(P);
  let bank = curvature(T, ds, 6).map(k => clamp(-k * 45, -0.38, 0.38));
  for (let s = 0; s < 8; s++) {
    const b2 = new Array(N);
    for (let i = 0; i < N; i++) {
      b2[i] = (bank[(i - 2 + N) % N] + bank[(i - 1 + N) % N] + bank[i] + bank[(i + 1) % N] + bank[(i + 2) % N]) / 5;
    }
    bank = b2;
  }
  const R = [], U = [];
  let minY = Infinity;
  for (let i = 0; i < N; i++) {
    const r0 = new THREE.Vector3().crossVectors(T[i], Y).normalize();
    const u0 = new THREE.Vector3().crossVectors(r0, T[i]).normalize();
    const c = Math.cos(bank[i]), s = Math.sin(bank[i]);
    R.push(r0.clone().multiplyScalar(c).addScaledVector(u0, -s));
    U.push(u0.clone().multiplyScalar(c).addScaledVector(r0, s));
    minY = Math.min(minY, P[i].y);
  }
  const at = (i, lat, up, out) => out.copy(P[i]).addScaledVector(R[i], lat).addScaledVector(U[i], up);

  // 3) Mallas visuales
  const group = new THREE.Group();
  scene.add(group);
  const uvScale = Math.max(1, Math.round(length / (2 * HALF_W))) / N;
  const cyan = new THREE.Color(0x00e5ff), mag = new THREE.Color(0xff2bd6), yel = new THREE.Color(0xffe600);
  const black = new THREE.Color(0, 0, 0), dim = new THREE.Color();

  group.add(ribbon(N, uvScale, (i, a, b) => { at(i, -HALF_W, 0, a); at(i, HALF_W, 0, b); },
    new THREE.MeshBasicMaterial({ map: roadTexture() })));

  const edgeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  [-1, 1].forEach(side => {
    group.add(ribbon(N, 1, (i, a, b, ca, cb) => {
      if (side < 0) { at(i, -HALF_W, 0.05, a); at(i, -HALF_W + 1, 0.05, b); }
      else { at(i, HALF_W - 1, 0.05, a); at(i, HALF_W, 0.05, b); }
      ca.copy(((i >> 3) & 1) ? cyan : mag); cb.copy(ca);
    }, edgeMat));
    const wallCol = side < 0 ? cyan : mag;
    group.add(ribbon(N, 1, (i, a, b, ca, cb) => {
      at(i, side * (HALF_W + 0.05), -0.5, a); at(i, side * (HALF_W + 0.05), 3, b);
      ca.copy(dim.copy(wallCol).multiplyScalar(0.04)); cb.copy(wallCol);
    }, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    })));
    group.add(ribbon(N, 1, (i, a, b, ca, cb) => {
      at(i, side * (HALF_W - 0.2), 3, a); at(i, side * (HALF_W + 0.4), 3, b);
      ca.copy(wallCol); cb.copy(wallCol);
    }, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  });

  group.add(ribbon(N, 1, (i, a, b, ca, cb) => {
    at(i, -0.3, 0.04, a); at(i, 0.3, 0.04, b);
    ca.copy((i % 8) < 4 ? yel : black); cb.copy(ca);
  }, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  })));

  const frame = (i, up, flat) => {
    const m = new THREE.Matrix4();
    if (flat) m.makeBasis(R[i], T[i], U[i]);   // plano: x=derecha, y=adelante, z=arriba
    else m.makeBasis(R[i], U[i], new THREE.Vector3().crossVectors(R[i], U[i]));
    m.setPosition(P[i].x + U[i].x * up, P[i].y + U[i].y * up, P[i].z + U[i].z * up);
    return m;
  };
  const place = (mesh, m) => { mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); return mesh; };

  // Línea de meta + arco
  group.add(place(new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF_W, 4),
    new THREE.MeshBasicMaterial({ map: checkerTexture() })), frame(0, 0.07, true)));
  const gate = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF_W + 3, 1.6, 0.8), new THREE.MeshBasicMaterial({ map: checkerTexture() }));
  bar.position.y = 10; gate.add(bar);
  const postGeo = new THREE.BoxGeometry(0.9, 10.5, 0.9), postMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  [-1, 1].forEach(s => { const p = new THREE.Mesh(postGeo, postMat); p.position.set(s * (HALF_W + 1.2), 5, 0); gate.add(p); });
  group.add(place(gate, frame(0, 0, false)));

  // Pads de turbo
  const pads = [];
  const padMat = new THREE.MeshBasicMaterial({
    map: padTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  });
  [0.14, 0.38, 0.62, 0.86].forEach(f => {
    const idx = Math.round(f * N);
    group.add(place(new THREE.Mesh(new THREE.PlaneGeometry(12, 18), padMat), frame(idx, 0.09, true)));
    pads.push({ idx: idx });
  });

  // 4) Física: cajas gruesas de suelo y barreras (comparten forma)
  let maxChord = 0;
  for (let i = 0; i < N; i++) maxChord = Math.max(maxChord, P[i].distanceTo(P[(i + 1) % N]));
  const halfLen = maxChord * 0.5 * 1.35 + 0.15;
  const v1 = new A.btVector3(HALF_W + 1, 1.0, halfLen), v2 = new A.btVector3(0.6, 1.75, halfLen);
  const floorShape = new A.btBoxShape(v1), wallShape = new A.btBoxShape(v2);
  A.destroy(v1); A.destroy(v2);
  const bodies = [];
  const C = new THREE.Vector3(), Tz = new THREE.Vector3(), Uc = new THREE.Vector3(), Rc = new THREE.Vector3();
  const o = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), zb = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    C.copy(P[i]).add(P[j]).multiplyScalar(0.5);
    Tz.copy(P[j]).sub(P[i]).normalize();
    Uc.copy(U[i]).add(U[j]).normalize();
    Rc.crossVectors(Tz, Uc).normalize();
    Uc.crossVectors(Rc, Tz).normalize();
    zb.copy(Tz).negate();
    m4.makeBasis(Rc, Uc, zb);
    q.setFromRotationMatrix(m4);
    makeStatic(A, world, floorShape, o.copy(C).addScaledVector(Uc, -1.0), q, 1, 0.5, 0, bodies);
    [-1, 1].forEach(s => {
      o.copy(C).addScaledVector(Rc, s * (HALF_W + 0.6)).addScaledVector(Uc, 1.2);
      makeStatic(A, world, wallShape, o, q, 2, 0, 0.2, bodies);
    });
  }

  function nearest(pos, prev) {
    let best = prev, bd = Infinity;
    for (let k = -14; k <= 14; k++) {
      const i = (prev + k + N) % N, d = P[i].distanceToSquared(pos);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function dispose() {
    bodies.forEach(b => { world.removeRigidBody(b.body); A.destroy(b.body); A.destroy(b.ms); });
    A.destroy(floorShape); A.destroy(wallShape);
    scene.remove(group);
  }

  return { N: N, HALF_W: HALF_W, P: P, T: T, R: R, U: U, ds: ds, length: length, scale: scale,
           estTime: estTime, pads: pads, minY: minY, nearest: nearest, dispose: dispose };
}
