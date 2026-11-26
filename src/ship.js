// Nave: modelo compuesto + vehículo hover sobre Ammo (esfera dinámica, control por velocidad).
import * as THREE from 'three';
import { glowTexture } from './textures';

const HOVER = 1.9, MASS = 200;
const MAX_SPEED = 85, MAX_BOOST = 122, ACC = 40, BRAKE = 55, STEER_BASE = 1.9;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const noop = () => {};

const _vp = new THREE.Vector3(), _lat = new THREE.Vector3(), _v = new THREE.Vector3();
const _right = new THREE.Vector3(), _tmp = new THREE.Vector3(), _m = new THREE.Matrix4();
const C_CYAN = new THREE.Color(0x00e5ff), C_MAG = new THREE.Color(0xff2bd6), C_YEL = new THREE.Color(0xffe600);

function buildModel(group) {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1b2038, metalness: 0.7, roughness: 0.35 });
  const magMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6 });
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x00cfff, emissive: 0x0077aa, emissiveIntensity: 1.2, transparent: true, opacity: 0.85, metalness: 0.2, roughness: 0.1
  });

  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), hullMat);
  hull.scale.set(0.62, 0.3, 2.1); group.add(hull);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 14), hullMat);
  nose.rotation.x = -Math.PI / 2; nose.position.z = -2.7; group.add(nose);
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
  cockpit.scale.set(0.62, 0.55, 1.3); cockpit.position.set(0, 0.2, -0.5); group.add(cockpit);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 2.6), cyanMat);
  stripe.position.set(0, 0.3, 0.4); group.add(stripe);

  // Alas en flecha (forma en XY; y positivo = hacia delante tras rotar)
  const sh = new THREE.Shape();
  sh.moveTo(0.3, 0.6); sh.lineTo(2.6, -0.9); sh.lineTo(2.6, -1.6); sh.lineTo(0.3, -1.6); sh.lineTo(0.3, 0.6);
  const wingGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false });
  wingGeo.rotateX(-Math.PI / 2); wingGeo.translate(0, -0.04, 0);
  const tipGeo = new THREE.BoxGeometry(0.1, 0.14, 0.8);
  [-1, 1].forEach(s => {
    const w = new THREE.Mesh(wingGeo, hullMat); w.scale.x = s; w.position.y = -0.05; group.add(w);
    const tip = new THREE.Mesh(tipGeo, magMat); tip.position.set(s * 2.55, 0, 1.25); group.add(tip);
  });
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 1.1), hullMat);
  fin.position.set(0, 0.5, 1.2); fin.rotation.x = 0.3; group.add(fin);

  // Toberas con llama
  const flames = [];
  const housing = new THREE.CylinderGeometry(0.3, 0.36, 1.1, 16); housing.rotateX(Math.PI / 2);
  const ring = new THREE.TorusGeometry(0.33, 0.04, 8, 20);
  const coneO = new THREE.ConeGeometry(0.26, 1.6, 14); coneO.rotateX(Math.PI / 2); coneO.translate(0, 0, 0.8);
  const coneI = new THREE.ConeGeometry(0.12, 1.0, 10); coneI.rotateX(Math.PI / 2); coneI.translate(0, 0, 0.5);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x33e8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  [-0.62, 0.62].forEach(sx => {
    const h = new THREE.Mesh(housing, hullMat); h.position.set(sx, 0, 1.7); group.add(h);
    const r = new THREE.Mesh(ring, cyanMat); r.position.set(sx, 0, 2.26); group.add(r);
    const outer = new THREE.Mesh(coneO, flameMat); outer.position.set(sx, 0, 2.28);
    const inner = new THREE.Mesh(coneI, coreMat); inner.position.set(sx, 0, 2.28);
    group.add(outer); group.add(inner);
    flames.push({ outer: outer, inner: inner });
  });
  return { flames: flames, flameMat: flameMat };
}

export class Ship {
  constructor(A, world, scene, track, particles) {
    this.A = A; this.world = world; this.track = track; this.particles = particles;
    this.events = { boost: noop, driftStart: noop, driftEnd: noop, impact: noop, respawn: noop };

    this.root = new THREE.Group();
    this.model = new THREE.Group();
    this.model.rotation.order = 'YXZ';
    this.root.add(this.model);
    scene.add(this.root);
    const built = buildModel(this.model);
    this.flames = built.flames; this.flameMat = built.flameMat;

    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(7, 11), new THREE.MeshBasicMaterial({
      map: glowTexture(), color: 0x00e5ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    scene.add(this.glow);

    // Física: esfera sin rotación; el giro lo gobierna el controlador
    const shape = new A.btSphereShape(1.0);
    const t = new A.btTransform(); t.setIdentity();
    const v0 = new A.btVector3(0, 5, 0); t.setOrigin(v0);
    const ms = new A.btDefaultMotionState(t);
    const inertia = new A.btVector3(0, 0, 0); shape.calculateLocalInertia(MASS, inertia);
    const info = new A.btRigidBodyConstructionInfo(MASS, ms, shape, inertia);
    this.body = new A.btRigidBody(info);
    this.body.setFriction(0); this.body.setRestitution(0.25); this.body.setDamping(0, 0);
    v0.setValue(0, 0, 0); this.body.setAngularFactor(v0);
    this.body.setActivationState(4);                 // DISABLE_DEACTIVATION
    this.body.setCcdMotionThreshold(0.5); this.body.setCcdSweptSphereRadius(0.6);
    world.addRigidBody(this.body, 4, 3);
    A.destroy(info); A.destroy(inertia); A.destroy(v0); A.destroy(t);
    this.shape = shape; this.ms = ms;

    // Temporales Ammo reutilizados
    this.tT = new A.btTransform(); this.tV = new A.btVector3(0, 0, 0);
    this.rayFrom = new A.btVector3(0, 0, 0); this.rayTo = new A.btVector3(0, 0, 0);

    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1); this.n = new THREE.Vector3(0, 1, 0);
    this.hitN = new THREE.Vector3(0, 1, 0); this.hitPoint = new THREE.Vector3();
    this.hit = false; this.height = 99; this.grounded = false;
    this.steer = 0; this.effSteer = 0; this.speed = 0; this.vn = 0;
    this.roll = 0; this.pitch = 0; this.visYaw = 0; this.time = 0;
    this.drifting = false; this.driftDir = 1; this.driftTime = 0;
    this.boostTimer = 0; this.cmdSpeed = 0;
    this.idx = 0; this.lastSafe = 0; this.lateral = 0;
  }

  placeAt(idx) {
    const tr = this.track, p = tr.P[idx], u = tr.U[idx];
    this.fwd.copy(tr.T[idx]); this.n.copy(u); this.hitN.copy(u);
    this.tT.setIdentity();
    this.tV.setValue(p.x + u.x * HOVER, p.y + u.y * HOVER, p.z + u.z * HOVER);
    this.tT.setOrigin(this.tV);
    this.body.setWorldTransform(this.tT);
    this.body.getMotionState().setWorldTransform(this.tT);
    this.tV.setValue(0, 0, 0);
    this.body.setLinearVelocity(this.tV); this.body.setAngularVelocity(this.tV);
    this.body.activate();
    this.idx = idx; this.lastSafe = idx;
    this.steer = 0; this.speed = 0; this.cmdSpeed = 0; this.boostTimer = 0;
    this.drifting = false; this.driftTime = 0;
    this.readState();
  }

  readState() {
    this.body.getMotionState().getWorldTransform(this.tT);
    const o = this.tT.getOrigin();
    this.pos.set(o.x(), o.y(), o.z());
    const lv = this.body.getLinearVelocity();
    this.vel.set(lv.x(), lv.y(), lv.z());
  }

  castGround() {
    const A = this.A, n = this.n, pos = this.pos;
    this.rayFrom.setValue(pos.x + n.x, pos.y + n.y, pos.z + n.z);
    this.rayTo.setValue(pos.x - n.x * 14, pos.y - n.y * 14, pos.z - n.z * 14);
    const cb = new A.ClosestRayResultCallback(this.rayFrom, this.rayTo);
    cb.set_m_collisionFilterMask(1);                  // solo el suelo
    this.world.rayTest(this.rayFrom, this.rayTo, cb);
    this.hit = cb.hasHit();
    if (this.hit) {
      const hp = cb.get_m_hitPointWorld(), hn = cb.get_m_hitNormalWorld();
      this.hitPoint.set(hp.x(), hp.y(), hp.z());
      this.hitN.set(hn.x(), hn.y(), hn.z()).normalize();
      this.height = _tmp.copy(pos).sub(this.hitPoint).dot(n);
    } else this.height = 99;
    A.destroy(cb);                                    // evita fugas del heap de Ammo
  }

  boost(sec) {
    const was = this.boostTimer > 0;
    this.boostTimer = Math.max(this.boostTimer, sec);
    if (!was) this.events.boost();
  }
  endDrift() {
    if (this.driftTime > 1.0) this.boost(1.0);        // mini-turbo
    this.drifting = false; this.driftTime = 0;
    this.events.driftEnd();
  }

  // Control (antes de stepSimulation)
  update(dt, input, locked) {
    const n = this.n, fwd = this.fwd;
    this.readState();
    if (this.cmdSpeed > 0 && !locked) {
      const drop = this.cmdSpeed - this.vel.length();
      if (drop > 9) this.events.impact(drop, this.pos);
    }
    this.castGround();
    if (this.hit) n.lerp(this.hitN, 1 - Math.exp(-12 * dt)); else n.lerp(WORLD_UP, 1 - Math.exp(-1.5 * dt));
    n.normalize();
    fwd.addScaledVector(n, -fwd.dot(n)).normalize();

    const tr = this.track;
    this.idx = tr.nearest(this.pos, this.idx);
    this.lateral = _tmp.copy(this.pos).sub(tr.P[this.idx]).dot(tr.R[this.idx]);
    if (this.pos.distanceTo(tr.P[this.idx]) > 60 || this.pos.y < tr.P[this.idx].y - 40) {
      this.events.respawn(); this.placeAt(this.lastSafe); return;
    }
    if (this.grounded && Math.abs(this.lateral) < tr.HALF_W - 2) this.lastSafe = this.idx;

    // Descomposición de la velocidad
    const vn = this.vel.dot(n);
    _vp.copy(this.vel).addScaledVector(n, -vn);
    let fs = _vp.dot(fwd);

    // Dirección suavizada
    const raw = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    this.steer += clamp(raw - this.steer, -7 * dt, 7 * dt);

    // Derrape
    if (locked) { if (this.drifting) this.endDrift(); }
    else if (!this.drifting && input.drift && fs > 22 && Math.abs(this.steer) > 0.25 && this.grounded) {
      this.drifting = true; this.driftDir = this.steer > 0 ? 1 : -1; this.driftTime = 0;
      this.events.driftStart();
    } else if (this.drifting && (!input.drift || fs < 14)) this.endDrift();

    let eff = this.steer;
    if (this.drifting) {
      eff = this.driftDir * (0.55 + 0.45 * clamp(this.steer * this.driftDir, -1, 1));
      this.driftTime += dt;
    }
    this.effSteer = eff;

    // Giro del rumbo (positivo = izquierda)
    const sp = Math.abs(fs);
    let rate = STEER_BASE * clamp(sp / 10, 0, 1) * (1 - 0.36 * clamp(sp / MAX_SPEED, 0, 1));
    if (this.drifting) rate *= 1.45;
    fwd.applyAxisAngle(n, eff * rate * dt * (fs < -1 ? -1 : 1));

    // Redirección de la velocidad hacia el rumbo (agarre) con pérdida pequeña
    fs = _vp.dot(fwd);
    _lat.copy(_vp).addScaledVector(fwd, -fs);
    const S0 = _vp.length(), latLen0 = _lat.length();
    const grip = this.grounded ? (this.drifting ? 1.5 : 10) : 0.4;
    _lat.multiplyScalar(Math.exp(-grip * dt));
    _vp.copy(fwd).multiplyScalar(fs).add(_lat);
    if (this.grounded && _vp.lengthSq() > 1e-4) {
      _vp.setLength(Math.max(S0 - latLen0 * (this.drifting ? 0.03 : 0.07), 0));
    }
    fs = _vp.dot(fwd);
    _lat.copy(_vp).addScaledVector(fwd, -fs);

    // Aceleración / freno / turbo
    const boosting = this.boostTimer > 0;
    if (boosting) this.boostTimer -= dt;
    const maxS = boosting ? MAX_BOOST : MAX_SPEED;
    if (locked) { fs = 0; _lat.set(0, 0, 0); }
    else {
      if (input.throttle) fs += ACC * (1 - clamp(fs / MAX_SPEED, 0, 1)) * dt;
      else if (!input.brake) fs -= fs * 0.2 * dt;
      if (input.brake) {
        if (fs > 1) fs -= BRAKE * dt;
        else if (!input.noReverse) fs = Math.max(fs - 30 * dt, -28);
      }
      if (boosting) fs = Math.min(fs + 70 * dt, MAX_BOOST);
      if (fs > maxS) fs -= (fs - maxS) * 1.4 * dt;
    }

    // Suspensión hover (muelle-amortiguador sobre la normal)
    let vnNew = vn;
    if (this.hit && this.height < 7) {
      vnNew = vn + clamp(150 * (HOVER - this.height) - 20 * vn, -90, 140) * dt;
      this.grounded = this.height < 4.5;
    } else this.grounded = false;
    vnNew = clamp(vnNew, -45, 45);
    this.vn = vnNew; this.speed = fs;

    _v.copy(fwd).multiplyScalar(fs).add(_lat).addScaledVector(n, vnNew);
    if (!this.grounded) _v.y -= 45 * dt;
    this.tV.setValue(_v.x, _v.y, _v.z);
    this.body.setLinearVelocity(this.tV);
    this.body.activate();
    this.cmdSpeed = _v.length();
    this.input = input; this.locked = locked;
  }

  // Visuales y partículas (después de stepSimulation)
  sync(dt, input, locked) {
    this.readState();
    const n = this.n, fwd = this.fwd, rnd = Math.random;
    this.time += dt;
    _right.crossVectors(fwd, n).normalize();
    _m.makeBasis(_right, n, _tmp.copy(fwd).negate());
    this.root.quaternion.setFromRotationMatrix(_m);
    this.root.position.copy(this.pos);

    const rollT = this.effSteer * 0.55 + (this.drifting ? this.driftDir * 0.3 : 0);
    const yawT = this.steer * 0.08 + (this.drifting ? this.driftDir * 0.38 : 0);
    const pitchT = (input.throttle ? 0.05 : 0) - (input.brake ? 0.09 : 0) + clamp(this.vn * 0.01, -0.15, 0.15);
    const k = 1 - Math.exp(-7 * dt);
    this.roll += (rollT - this.roll) * k;
    this.visYaw += (yawT - this.visYaw) * k;
    this.pitch += (pitchT - this.pitch) * k;
    this.model.rotation.set(this.pitch, this.visYaw, this.roll);
    this.model.position.y = -0.35 + Math.sin(this.time * 5) * 0.04;

    // Llamas
    const boostF = this.boostTimer > 0 ? 1 : 0;
    const thrust = locked ? 0.15 : (input.throttle ? 1 : 0.25);
    const len = (0.35 + 0.8 * thrust + 0.9 * boostF) * (0.9 + rnd() * 0.2);
    this.flameMat.color.setHex(boostF ? 0xff5af0 : 0x33e8ff);
    for (let i = 0; i < this.flames.length; i++) {
      this.flames[i].outer.scale.z = len; this.flames[i].inner.scale.z = len * 0.7;
    }

    // Estela de escape y chispas de derrape
    const spd = Math.abs(this.speed), P = this.particles;
    if (spd > 5) {
      for (let s = -1; s <= 1; s += 2) {
        if (rnd() > 0.7) continue;
        _tmp.copy(this.pos).addScaledVector(fwd, -2.4).addScaledVector(_right, s * 0.62).addScaledVector(n, -0.35);
        P.emit(_tmp.x, _tmp.y, _tmp.z,
          -fwd.x * (8 + rnd() * 8) + this.vel.x * 0.5, -fwd.y * (8 + rnd() * 8) + this.vel.y * 0.5, -fwd.z * (8 + rnd() * 8) + this.vel.z * 0.5,
          boostF ? C_MAG : C_CYAN, 0.35);
      }
    }
    if (this.drifting) {
      const col = this.driftTime < 1 ? C_CYAN : (rnd() < 0.5 ? C_MAG : C_YEL);
      for (let s = -1; s <= 1; s += 2) {
        for (let j = 0; j < 2; j++) {
          _tmp.copy(this.pos).addScaledVector(fwd, -1.5).addScaledVector(_right, s * 1.0).addScaledVector(n, -0.7);
          const side = s * (6 + rnd() * 8), up = rnd() * 8;
          P.emit(_tmp.x, _tmp.y, _tmp.z,
            -fwd.x * spd * 0.25 + _right.x * side + n.x * up + (rnd() - 0.5) * 3,
            -fwd.y * spd * 0.25 + _right.y * side + n.y * up + (rnd() - 0.5) * 3,
            -fwd.z * spd * 0.25 + _right.z * side + n.z * up + (rnd() - 0.5) * 3,
            col, 0.4 + rnd() * 0.25);
        }
      }
    }

    // Resplandor bajo la nave
    if (this.hit && this.height < 9) {
      this.glow.visible = true;
      _m.makeBasis(_right, fwd, n);
      this.glow.quaternion.setFromRotationMatrix(_m);
      this.glow.position.copy(this.hitPoint).addScaledVector(n, 0.08);
      this.glow.material.opacity = clamp(1 - this.height / 9, 0, 1);
    } else this.glow.visible = false;
  }

  dispose() {
    const A = this.A;
    this.world.removeRigidBody(this.body);
    A.destroy(this.body); A.destroy(this.ms); A.destroy(this.shape);
    A.destroy(this.tT); A.destroy(this.tV); A.destroy(this.rayFrom); A.destroy(this.rayTo);
  }
}
