// NEON RACER — arranque, bucle principal, cámara, cuenta atrás, vueltas y splits.
import * as THREE from 'three';
import * as TWEEN from '@tweenjs/tween.js';
import AmmoModule from 'ammojs-typed';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js';
import { buildTrack } from './track';
import { Ship } from './ship';
import { HUD } from './hud';
import { Particles, SpeedStreaks, makeStars, makeGround, makeScenery } from './fx';

const TOTAL_LAPS = 3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const AmmoFactory = AmmoModule.default || AmmoModule;

// Ammo se inicializa de forma asíncrona ANTES de arrancar el bucle
AmmoFactory().then(function (A) { start(A); });

function start(A) {
  // ---------- Render ----------
  const existing = document.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas: existing || undefined, antialias: true, powerPreference: 'high-performance' });
  if (!existing) { document.body.style.cssText += ';margin:0;overflow:hidden'; document.body.appendChild(renderer.domElement); }
  renderer.domElement.style.cssText += ';position:fixed;left:0;top:0;width:100vw;height:100vh;display:block';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02010a);
  scene.fog = new THREE.FogExp2(0x07031a, 0.0009);
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.5, 6000);
  scene.add(new THREE.HemisphereLight(0x7a9bff, 0x2a0a44, 1.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(60, 120, 40); scene.add(sun);

  const rt = new THREE.WebGLRenderTarget(window.innerWidth * dpr, window.innerHeight * dpr, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dpr);
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.85, 0.55, 0.25);
  composer.addPass(bloom);
  composer.addPass(new ShaderPass(GammaCorrectionShader));
  let useBloom = true;

  // ---------- Física (Ammo) ----------
  const cfg = new A.btDefaultCollisionConfiguration();
  const dispatcher = new A.btCollisionDispatcher(cfg);
  const broadphase = new A.btDbvtBroadphase();
  const solver = new A.btSequentialImpulseConstraintSolver();
  const world = new A.btDiscreteDynamicsWorld(dispatcher, broadphase, solver, cfg);
  const g0 = new A.btVector3(0, 0, 0); world.setGravity(g0); A.destroy(g0);   // gravedad propia en el controlador

  // ---------- Mundo ----------
  const stars = makeStars(); scene.add(stars);
  const track = buildTrack(A, world, scene);
  makeGround(scene, track.minY - 25);
  makeScenery(scene, track);
  const particles = new Particles(scene, 700);
  const streaks = new SpeedStreaks(scene, 160);
  const ship = new Ship(A, world, scene, track, particles);
  const hud = new HUD(track);
  console.log('[track] longitud ' + track.length.toFixed(0) + ' m, escala ' + track.scale.toFixed(2) + ', vuelta estimada ' + track.estTime.toFixed(1) + ' s');

  // ---------- Entrada ----------
  const input = { throttle: false, brake: false, left: false, right: false, drift: false };
  const FINISH_INPUT = { throttle: false, brake: true, noReverse: true, left: false, right: false, drift: false };
  const keyMap = {
    KeyW: 'throttle', ArrowUp: 'throttle', KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift'
  };
  window.addEventListener('keydown', function (e) {
    if (keyMap[e.code]) { input[keyMap[e.code]] = true; e.preventDefault(); return; }
    if (e.code === 'KeyR' && race.state === 'racing') ship.placeAt(ship.lastSafe);
    else if (e.code === 'KeyB') useBloom = !useBloom;
    else if (e.code === 'Enter' && race.state === 'finished') resetRace();
  });
  window.addEventListener('keyup', function (e) { if (keyMap[e.code]) { input[keyMap[e.code]] = false; e.preventDefault(); } });
  window.addEventListener('blur', function () { for (const k in input) input[k] = false; });

  // ---------- Efectos de cámara con Tween ----------
  const fx = { boost: 0, drift: 0, shake: 0 };
  let boostTw = null, driftTw = null, shakeTw = null;
  ship.events.boost = function () {
    if (boostTw) boostTw.stop();
    boostTw = new TWEEN.Tween(fx).to({ boost: 1 }, 180).easing(TWEEN.Easing.Quadratic.Out)
      .chain(new TWEEN.Tween(fx).to({ boost: 0 }, 1500).easing(TWEEN.Easing.Quadratic.InOut)).start();
    hud.flash('¡TURBO!', '#ff2bd6');
  };
  ship.events.driftStart = function () {
    if (driftTw) driftTw.stop();
    driftTw = new TWEEN.Tween(fx).to({ drift: 1 }, 250).easing(TWEEN.Easing.Quadratic.Out).start();
  };
  ship.events.driftEnd = function () {
    if (driftTw) driftTw.stop();
    driftTw = new TWEEN.Tween(fx).to({ drift: 0 }, 400).easing(TWEEN.Easing.Quadratic.InOut).start();
  };
  const WHITE = new THREE.Color(0xbff8ff);
  ship.events.impact = function (drop, p) {
    if (shakeTw) shakeTw.stop();
    fx.shake = clamp(drop / 25, 0.3, 1);
    shakeTw = new TWEEN.Tween(fx).to({ shake: 0 }, 350).easing(TWEEN.Easing.Quadratic.Out).start();
    for (let i = 0; i < 18; i++) {
      particles.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 30, Math.random() * 14, (Math.random() - 0.5) * 30, WHITE, 0.5);
    }
  };

  // ---------- Carrera ----------
  const race = { state: 'idle', t0: 0, lapStart: 0, laps: 0, splits: [], best: Infinity, progress: 0, prevIdx: 0 };
  let countTweens = [];

  function beginRace() {
    race.state = 'racing';
    race.t0 = race.lapStart = performance.now();
  }
  function startCountdown() {
    countTweens.forEach(function (t) { t.stop(); });
    countTweens = [];
    ['3', '2', '1', '¡YA!'].forEach(function (label, k) {
      const go = k === 3, o = { t: 0 };
      const tw = new TWEEN.Tween(o).to({ t: 1 }, go ? 1100 : 950).delay(k * 1000).easing(TWEEN.Easing.Cubic.Out)
        .onStart(function () { hud.showCount(label, go); if (go) beginRace(); })
        .onUpdate(function (obj, el) { hud.countAnim(obj.t, el, go); })
        .onComplete(function () { if (go) hud.hideCount(); })
        .start();
      countTweens.push(tw);
    });
  }
  function resetRace() {
    race.state = 'countdown';
    race.laps = 0; race.splits = []; race.best = Infinity; race.progress = 0; race.prevIdx = 0;
    ship.placeAt(0);
    hud.reset(TOTAL_LAPS);
    snapCamera = true;
    startCountdown();
  }
  function onLapComplete(now) {
    const lapMs = now - race.lapStart, totalMs = now - race.t0;
    const delta = race.best < Infinity ? lapMs - race.best : null;
    const isBest = lapMs < race.best;
    if (isBest) race.best = lapMs;
    race.laps++;
    race.splits.push({ lapMs: lapMs, totalMs: totalMs });
    hud.addSplit(race.laps, lapMs, totalMs, delta, isBest);
    race.lapStart = now;
    if (race.laps >= TOTAL_LAPS) {
      race.state = 'finished';
      hud.setTimes(totalMs, lapMs);
      hud.flash('¡META!', '#5affb0');
      hud.showFinish(totalMs, race.best, race.splits);
    } else {
      hud.setLap(race.laps + 1, TOTAL_LAPS);
      hud.flash('VUELTA ' + race.laps + ' · ' + (delta === null ? 'REGISTRADA' : (delta < 0 ? 'MEJOR' : 'MÁS LENTA')), isBest ? '#5affb0' : '#ffe600');
    }
  }

  // ---------- Cámara ----------
  const camTarget = new THREE.Vector3(), camLook = new THREE.Vector3(), camRight = new THREE.Vector3(), camUp = new THREE.Vector3(0, 1, 0);
  let snapCamera = true;
  function updateCamera(dt) {
    const sf = clamp(ship.speed / 85, 0, 1.45);
    const back = 11 + sf * 3 + fx.boost * 4;
    camTarget.copy(ship.pos).addScaledVector(ship.fwd, -back).addScaledVector(ship.n, 4.0);
    camRight.crossVectors(ship.fwd, ship.n).normalize();
    camTarget.addScaledVector(camRight, -ship.driftDir * fx.drift * 3.2);
    if (snapCamera) { camera.position.copy(camTarget); camUp.copy(ship.n); snapCamera = false; }
    else camera.position.lerp(camTarget, 1 - Math.exp(-11 * dt));
    if (fx.shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * fx.shake * 1.4;
      camera.position.y += (Math.random() - 0.5) * fx.shake * 1.4;
      camera.position.z += (Math.random() - 0.5) * fx.shake * 1.4;
    }
    camUp.lerp(ship.n, 1 - Math.exp(-4 * dt)).normalize();
    camera.up.copy(camUp);
    camLook.copy(ship.pos).addScaledVector(ship.fwd, 16).addScaledVector(ship.n, 1.2);
    camera.lookAt(camLook);
    const fov = 66 + sf * 14 + fx.boost * 20 + fx.drift * 5;
    if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  // ---------- Resize ----------
  window.addEventListener('resize', function () {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.setSize(w / 2, h / 2);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  });

  // ---------- Bucle ----------
  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 30);
    TWEEN.update();

    const locked = race.state !== 'racing' && race.state !== 'finished';
    const inp = race.state === 'finished' ? FINISH_INPUT : input;
    ship.update(dt, inp, locked);
    world.stepSimulation(dt, 10, 1 / 120);
    ship.sync(dt, inp, locked);
    particles.update(dt);
    streaks.update(ship.pos, ship.vel, ship.fwd, ship.n);

    // Progreso acumulado con signo: la meta cuenta solo hacia delante y sin falsos disparos
    let d = ship.idx - race.prevIdx;
    if (d > track.N / 2) d -= track.N; else if (d < -track.N / 2) d += track.N;
    race.progress += d; race.prevIdx = ship.idx;
    const now = performance.now();
    if (race.state === 'racing') {
      if (race.progress >= (race.laps + 1) * track.N) onLapComplete(now);
      // Pads de turbo
      for (let i = 0; i < track.pads.length; i++) {
        let di = ship.idx - track.pads[i].idx;
        if (di > track.N / 2) di -= track.N; else if (di < -track.N / 2) di += track.N;
        if (Math.abs(di) <= 1 && Math.abs(ship.lateral) < 8) ship.boost(1.6);
      }
      if (race.state === 'racing') hud.setTimes(now - race.t0, now - race.lapStart);
    }
    hud.setSpeed(Math.abs(ship.speed) * 3.6, Math.abs(ship.speed) / 122);
    hud.drawMap(ship.pos);

    updateCamera(dt);
    stars.position.copy(camera.position);
    if (useBloom) composer.render(); else renderer.render(scene, camera);
  }

  resetRace();
  frame();
}
