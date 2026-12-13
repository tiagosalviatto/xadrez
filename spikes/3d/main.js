// main.js — F0(b) 3D spike: measures fps, legibility, touch precision and the
// gyroscope flow on real phones. Throwaway code, but written so the pieces
// that survive (camera fit, picking, on-demand loop) can move to src/.
//
// Board convention (shared by every front):
//   1 square = 1 unit, board centred on the origin, squares in x,z [-4,4],
//   a1 at (x=-3.5, z=+3.5), h8 at (x=+3.5, z=-3.5), white on +z.
//   Pieces: base at y=0, king 1.2-1.4 tall, white knight looks to -z.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createTilt } from './tilt.js?v=f0c';

const V = 'f0a';
const GLTF_URL = '../../assets/classico/raw-1k/chess_set_1k.gltf';
const BRINQUEDO_URL = '../../src/sets/brinquedo.js?v=' + V;

const FOV = 32;                    // vertical FOV, degrees
// Camera presets, degrees above the board plane. Tiago's tests (2026-12-12,
// Poco X8 Pro): 50 beat 62 on touch, then he asked for 39 as the resting angle
// and 20 as the flattest the tilt may go.
const ELEVATIONS = [39, 50, 62];
const MIN_ELEV = 20;               // the tilt never takes the camera flatter than this

// Light presets, switchable with the LUZ button for an A/B on the phone.
// NOVA (v2) is the fix for the flat white pieces; ANTIGA is v1 as tested.
const LIGHTS = [
  { label: 'NOVA', env: 0.5, key: 2.6, fill: 0.45, blob: 0.72, keyBehind: true },
  { label: 'ANTIGA', env: 1.0, key: 1.6, fill: 0, blob: 0.55, keyBehind: false },
];
let lightIdx = 0;
let LIGHT = LIGHTS[0];
const DPR_CHOICES = [2, 1.5, 1];   // cap on devicePixelRatio
const FIT_HALF = 4.2;              // half-size framed: 8 squares + a sliver of the frame
const FIT_NDC = 0.98;              // horizontal margin: 1% of the width on each side
const PIECE_TOP_FIT = 1.45;        // piece tops that must stay on screen
const KING_TARGET_H = 1.35;        // classic set is scaled so the king is this tall
const LIFT = 0.15;                 // selected piece lift
const SNAP_RADIUS = 0.5;           // "sticky" touch radius around a marked target, in squares
const JUMP_MS = 400;
const SQUASH_MS = 140;
const TAP_SLOP_PX = 14;            // a pointer that moved more than this is not a tap

const FILES = 'abcdefgh';
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const MODES = [
  { label: 'CLÁSSICO', w: 'classico', b: 'classico' },
  { label: 'BRINQUEDO', w: 'brinquedo', b: 'brinquedo' },
  { label: 'MISTO', w: 'classico', b: 'brinquedo' },
  { label: 'MISTO INVERTIDO', w: 'brinquedo', b: 'classico' },
];

// Measured offline from the vertex profile of chess_set_1k.gltf (the muzzle
// sticks out at 55-70% of the knight height): the white knight mesh looks to
// +z and the black one to -z. The convention wants white -> -z, black -> +z.
const CLASSIC_LOCAL_FACING_Z = { w: +1, b: -1 };
const WANTED_FACING_Z = { w: -1, b: +1 };

// ---------------------------------------------------------------- DOM / HUD

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const hudEl = $('hud');
const tapEl = $('tap');
const tapSubEl = $('tapSub');
const loadingEl = $('loading');
const topEl = $('top');
const bottomEl = $('bottom');
const btn = {
  set: $('btnSet'), cam: $('btnCam'), flip: $('btnFlip'), anim: $('btnAnim'),
  dpr: $('btnDpr'), tilt: $('btnTilt'), recal: $('btnRecal'), ctx: $('btnCtx'),
  light: $('btnLight'), pitch: $('btnPitch'), yaw: $('btnYaw'), gain: $('btnGain'),
};
const GAINS = [0.8, 1.0, 0.4, 0.6];  // pitch gain choices (FORÇA): 1.0 = board fully "on the table"

function setLoading(text) {
  loadingEl.textContent = text || '';
  loadingEl.classList.toggle('hidden', !text);
}

const fmt = (n, d = 2) => n.toFixed(d).replace('.', ',');
const squareName = (f, r) => FILES[f] + (r + 1);

window.Xadrez = window.Xadrez || {};
window.__spike3dBooted = true;   // index.html shows an error if this never happens

// ---------------------------------------------------------------- renderer

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (err) {
  setLoading('WebGL2 indisponível neste navegador: ' + (err && err.message || err));
  throw err;
}
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
const raycaster = new THREE.Raycaster();
const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const view = {
  elevIdx: 0, flipped: false, dprIdx: 0,
  yaw: 0, pitch: 0, dist: 30, offY: 0,
  px: null,                       // pixels per square, see measureSquares()
};

let modeIdx = 0;
const sets = { classico: null, brinquedo: null };
let brinquedoError = 'carregando…';
let brinquedoKingH = null;

let world = null;                 // everything that lives on the GPU; rebuilt on context restore
let pieces = [];                  // {id,type,color,f,r, root, body, shadowR, busy}
let selected = null;
let targets = [];                 // [{f,r}] fake targets: the 8 neighbours
let animOn = false;
let animGen = 0;
let contextLost = false;
const ctxStats = { lost: 0, restored: 0 };
let notice = '';                  // one-off message shown in the HUD
let noticeUntil = 0;

function flash(msg, ms = 2500) {
  notice = msg;
  noticeUntil = performance.now() + ms;
}

// ---------------------------------------------------------------- tween

const ease = {
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuad: (t) => 1 - (1 - t) * (1 - t),
};
const tweens = new Set();

// update(t) gets raw progress 0..1; resolves when done.
function tween(ms, update) {
  return new Promise((resolve) => {
    tweens.add({ t0: -1, ms, update, resolve });
    requestRender();
  });
}
// Waits while still rendering (keeps fps measurement continuous during ANIMAR).
const hold = (ms) => tween(ms, () => {});

function stepTweens(now) {
  for (const tw of tweens) {
    if (tw.t0 < 0) tw.t0 = now;
    const t = Math.min(1, (now - tw.t0) / tw.ms);
    tw.update(t);
    if (t >= 1) {
      tweens.delete(tw);
      tw.resolve();
    }
  }
}

// ---------------------------------------------------------------- on-demand loop

let rafPending = false;
const frameTimes = [];
let lastRenderAt = -1e9;
const renderInfo = { calls: 0, tris: 0 };

function requestRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(frame);
}

function frame(now) {
  rafPending = false;
  stepTweens(now);
  if (world && !contextLost) {
    renderer.render(world.scene, camera);
    renderInfo.calls = renderer.info.render.calls;
    renderInfo.tris = renderer.info.render.triangles;
    frameTimes.push(now);
    while (frameTimes.length && now - frameTimes[0] > 2000) frameTimes.shift();
    lastRenderAt = now;
  }
  if (tweens.size) requestRender();
}

// fps over the last 2 s of rendering; gaps > 250 ms are idle time, not frames.
function fpsStats() {
  const now = performance.now();
  if (now - lastRenderAt > 500) return null;
  let sum = 0, n = 0, worst = 0;
  for (let i = 1; i < frameTimes.length; i++) {
    const dt = frameTimes[i] - frameTimes[i - 1];
    if (dt > 250) continue;
    sum += dt; n++;
    if (dt > worst) worst = dt;
  }
  if (!n) return null;
  return { fps: 1000 / (sum / n), worst };
}

// ---------------------------------------------------------------- sets

function loadGltf() {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(GLTF_URL, resolve, (e) => {
      if (e.lengthComputable) setLoading('carregando modelo… ' + Math.round(100 * e.loaded / e.total) + '%');
    }, reject);
  });
}

// Wraps the Poly Haven glTF in the same interface as createBrinquedoSet:
// makePiece(type, color) -> new Object3D sharing geometry and materials.
function createClassicSet(gltfRoot) {
  const TYPE = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  const tmpl = {};
  let boardNode = null;
  gltfRoot.traverse((o) => {
    const m = /^piece_(pawn|knight|bishop|rook|queen|king)_(white|black)/.exec(o.name);
    if (m) {
      const key = TYPE[m[1]] + (m[2] === 'white' ? 'w' : 'b');
      if (!tmpl[key]) tmpl[key] = o;
    } else if (o.name === 'board') {
      boardNode = o;
    }
  });
  for (const t of 'pnbrqk') for (const c of 'wb') {
    if (!tmpl[t + c]) throw new Error('glTF sem a peça ' + t + c);
  }
  if (!boardNode) throw new Error('glTF sem o nó "board"');

  // Square size: white king and queen stand on adjacent files.
  const sq = Math.abs(tmpl.kw.position.x - tmpl.qw.position.x);
  const box = new THREE.Box3();
  const kingClone = tmpl.kw.clone();
  kingClone.position.set(0, 0, 0);
  box.setFromObject(kingClone);
  const kingH = (box.max.y - box.min.y) / sq;                   // in squares (~1.64)
  const shrink = Math.min(1, KING_TARGET_H / kingH);
  const pieceScale = shrink / sq;

  function makePiece(type, color) {
    const src = tmpl[type + color];
    const vis = src.clone();                                    // shares geometry + material
    vis.position.set(0, 0, 0);
    const g = new THREE.Group();
    g.add(vis);
    g.scale.setScalar(pieceScale);
    if (CLASSIC_LOCAL_FACING_Z[color] !== WANTED_FACING_Z[color]) g.rotation.y = Math.PI;
    return g;
  }

  // Board: 1/sq scale, playing surface at y=0, centred. The texture already has
  // a dark square at (-x,+z) = a1 (checked offline), so no rotation.
  function makeBoard() {
    const b = boardNode.clone();
    b.position.set(0, 0, 0);
    const bb = new THREE.Box3().setFromObject(b);
    const s = 1 / sq;
    const g = new THREE.Group();
    b.position.set(-(bb.min.x + bb.max.x) / 2, -bb.max.y, -(bb.min.z + bb.max.z) / 2);
    g.add(b);
    g.scale.setScalar(s);
    return g;
  }

  return {
    id: 'classico', name: 'Clássico', makePiece, makeBoard,
    info: { sq, kingH, shrink, kingFinal: kingH * shrink },
  };
}

async function loadBrinquedo() {
  try {
    const mod = await import(BRINQUEDO_URL);
    if (typeof mod.createBrinquedoSet !== 'function') throw new Error('createBrinquedoSet não exportada');
    const set = mod.createBrinquedoSet(THREE);
    if (!set || typeof set.makePiece !== 'function') throw new Error('set sem makePiece');
    for (const t of 'pnbrqk') for (const c of 'wb') {
      const o = set.makePiece(t, c);
      if (!o || !o.isObject3D) throw new Error(`makePiece('${t}','${c}') não devolveu Object3D`);
    }
    const king = set.makePiece('k', 'w');
    const bb = new THREE.Box3().setFromObject(king);
    brinquedoKingH = bb.max.y - bb.min.y;
    sets.brinquedo = set;
    brinquedoError = null;
  } catch (err) {
    brinquedoError = (err && err.message) || String(err);
    console.warn('[spike3d] brinquedo indisponível:', err);
  }
}

// ---------------------------------------------------------------- world

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

async function buildWorld() {
  world = null;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x23262d);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  // Lighting v2 (Tiago's test: white pieces looked flat, with no shading or
  // highlight, while black ones read well). v1 lit everything from the
  // player's side with a strong environment, which flattens light materials.
  // Now: weaker environment, a warm KEY light from behind-left of the board
  // (as seen by the player) that draws a rim and a highlight on the near
  // pieces, and a cool, weak FILL from the front-right so the faces facing the
  // player keep some shading. The rig follows VIRAR (see placeLights).
  scene.environmentIntensity = LIGHT.env;
  const key = new THREE.DirectionalLight(0xfff1dc, LIGHT.key);
  const fill = new THREE.DirectionalLight(0xdbe6ff, LIGHT.fill);
  scene.add(key, key.target, fill, fill.target);

  const gltf = await loadGltf();
  sets.classico = createClassicSet(gltf.scene);
  scene.add(sets.classico.makeBoard());

  // Blob shadows: one InstancedMesh (1 draw call) for all 32 pieces. Per-instance
  // colour .r is reused as opacity, so the shadow fades as the piece rises.
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000, map: radialTexture(), transparent: true, opacity: LIGHT.blob, depthWrite: false,
  });
  shadowMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n#if defined( USE_COLOR )\n\tdiffuseColor.a *= vColor.r;\n#endif',
    );
  };
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shadowMat, 32);
  shadows.frustumCulled = false;
  for (let i = 0; i < 32; i++) shadows.setColorAt(i, new THREE.Color(1, 1, 1));
  shadows.renderOrder = 1;
  scene.add(shadows);

  const squareHL = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xffd400, transparent: true, opacity: 0.45, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  squareHL.position.y = 0.005;
  squareHL.visible = false;
  squareHL.renderOrder = 2;
  scene.add(squareHL);

  // Target markers are drawn on top of everything (no depth test) so pieces never hide them.
  const targetsMesh = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.22, 0.36, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }),
    8,
  );
  targetsMesh.count = 0;
  targetsMesh.frustumCulled = false;
  targetsMesh.renderOrder = 10;
  scene.add(targetsMesh);

  const piecesGroup = new THREE.Group();
  scene.add(piecesGroup);

  world = { scene, envRT, shadows, squareHL, targetsMesh, piecesGroup, key, fill };
  placeLights();
  buildPieceViews();
}

// ---------------------------------------------------------------- pieces

function initialPieces() {
  const list = [];
  for (let f = 0; f < 8; f++) {
    list.push({ type: BACK_RANK[f], color: 'w', f, r: 0 });
    list.push({ type: 'p', color: 'w', f, r: 1 });
    list.push({ type: 'p', color: 'b', f, r: 6 });
    list.push({ type: BACK_RANK[f], color: 'b', f, r: 7 });
  }
  return list.map((p, id) => ({ ...p, id, root: null, body: null, shadowR: 0.35, busy: false }));
}

const pieceAt = (f, r) => pieces.find((p) => p.f === f && p.r === r) || null;

// Rebuilds every piece Object3D from the plain state (type, color, f, r):
// the same path serves mode changes and WebGL context restore.
function buildPieceViews() {
  if (!world) return;
  world.piecesGroup.clear();
  const mode = MODES[modeIdx];
  const tmpBox = new THREE.Box3();
  const size = new THREE.Vector3();
  for (const p of pieces) {
    const set = sets[p.color === 'w' ? mode.w : mode.b];
    const vis = set.makePiece(p.type, p.color);
    vis.traverse((o) => { if (o.isMesh) o.userData.pieceId = p.id; });
    tmpBox.setFromObject(vis).getSize(size);
    p.shadowR = Math.min(0.5, Math.max(0.22, 0.62 * Math.max(size.x, size.z)));
    p.body = new THREE.Group();
    p.body.add(vis);
    p.root = new THREE.Group();
    p.root.add(p.body);
    p.root.position.set(p.f - 3.5, 0, 3.5 - p.r);
    p.busy = false;
    world.piecesGroup.add(p.root);
    updateShadow(p);
  }
  setSelection(null);
  world.squareHL.visible = false;
  requestRender();
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _col = new THREE.Color();

function updateShadow(p) {
  if (!world || !p.root) return;
  const y = Math.max(0, p.body.position.y);
  const k = 1 / (1 + 0.9 * y);
  _pos.set(p.root.position.x, 0.004, p.root.position.z);
  _scl.set(p.shadowR * k, 1, p.shadowR * k);
  world.shadows.setMatrixAt(p.id, _m.compose(_pos, _q, _scl));
  world.shadows.setColorAt(p.id, _col.setRGB(k * k, k * k, k * k));
  world.shadows.instanceMatrix.needsUpdate = true;
  world.shadows.instanceColor.needsUpdate = true;
}

function setLift(p, y) {
  const y0 = p.body.position.y;
  const body = p.body;
  return tween(120, (t) => {
    if (p.body !== body) return;   // view was rebuilt meanwhile
    body.position.y = y0 + (y - y0) * ease.outQuad(t);
    updateShadow(p);
  });
}

function setSelection(p) {
  if (selected && selected !== p && selected.body) setLift(selected, 0);
  selected = p;
  targets = [];
  if (p) {
    setLift(p, LIFT);
    for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
      const f = p.f + df, r = p.r + dr;
      if ((df || dr) && f >= 0 && f < 8 && r >= 0 && r < 8) targets.push({ f, r });
    }
  }
  if (world) {
    const tm = world.targetsMesh;
    targets.forEach((t, i) => tm.setMatrixAt(i, _m.makeTranslation(t.f - 3.5, 0.02, 3.5 - t.r)));
    tm.count = targets.length;
    tm.instanceMatrix.needsUpdate = true;
  }
  requestRender();
}

// Arc jump with inOutCubic, then a squash on landing. State (f,r) changes at
// the start; the view catches up.
async function jump(p, f, r) {
  const from = p.root.position.clone();
  const to = new THREE.Vector3(f - 3.5, 0, 3.5 - r);
  const dist = from.distanceTo(to);
  const H = 0.35 + 0.06 * dist;
  const y0 = p.body.position.y;
  p.f = f;
  p.r = r;
  await tween(JUMP_MS, (t) => {
    const e = ease.inOutCubic(t);
    p.root.position.lerpVectors(from, to, e);
    p.body.position.y = y0 * (1 - e) + H * Math.sin(Math.PI * t);
    const s = 1 + 0.06 * Math.sin(Math.PI * t);
    p.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
    updateShadow(p);
  });
  await tween(SQUASH_MS, (t) => {
    const k = Math.sin(Math.PI * t);
    p.body.scale.set(1 + 0.08 * k, 1 - 0.16 * k, 1 + 0.08 * k);
  });
  p.root.position.copy(to);
  p.body.scale.set(1, 1, 1);
  p.body.position.y = 0;
  updateShadow(p);
}

async function animLoop(gen) {
  while (animOn && gen === animGen) {
    const cands = pieces.filter((p) => !p.busy && p !== selected);
    const p = cands[Math.floor(Math.random() * cands.length)];
    const empties = [];
    if (p) {
      for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        const d = Math.max(Math.abs(f - p.f), Math.abs(r - p.r));
        if (d >= 1 && d <= 4 && !pieceAt(f, r)) empties.push({ f, r });
      }
    }
    if (!p || !empties.length) { await hold(100); continue; }
    const dest = empties[Math.floor(Math.random() * empties.length)];
    const home = { f: p.f, r: p.r };
    p.busy = true;
    // finally: PARAR in the middle of a hop must not leave the piece locked
    // ("peça em animação" forever, and excluded from the next ANIMAR).
    // After PARAR the piece still hops home, so the board is back in the
    // initial position for the legibility and touch tests.
    try {
      await jump(p, dest.f, dest.r);
      if (gen === animGen) await hold(150);
      if (!pieces.includes(p)) break;          // set changed: p is a stale piece
      if (!pieceAt(home.f, home.r)) await jump(p, home.f, home.r);
    } finally {
      p.busy = false;
    }
    if (gen !== animGen) break;
    await hold(120);
  }
}

// ---------------------------------------------------------------- lights

// Positions are given for the white player's view (+z = near side) and
// mirrored when the board is seen from the black side, so every player gets
// the same light: key behind-left, fill front-right.
function placeLights() {
  if (!world) return;
  const s = view.flipped ? -1 : 1;
  LIGHT = LIGHTS[lightIdx];
  world.scene.environmentIntensity = LIGHT.env;
  world.key.intensity = LIGHT.key;
  world.fill.intensity = LIGHT.fill;
  world.shadows.material.opacity = LIGHT.blob;
  if (LIGHT.keyBehind) world.key.position.set(-5 * s, 9, -6 * s);
  else world.key.position.set(3, 10, 6);           // v1: fixed, from the white side
  world.fill.position.set(6 * s, 5, 8 * s);
  world.key.target.position.set(0, 0, 0);
  world.fill.target.position.set(0, 0, 0);
}

// ---------------------------------------------------------------- camera

function placeCamera(dist, yawDeg, pitchDeg) {
  const elev = THREE.MathUtils.degToRad(Math.max(MIN_ELEV, Math.min(88, ELEVATIONS[view.elevIdx] + pitchDeg)));
  const az = (view.flipped ? Math.PI : 0) + THREE.MathUtils.degToRad(yawDeg);
  camera.position.set(
    dist * Math.cos(elev) * Math.sin(az),
    dist * Math.sin(elev),
    dist * Math.cos(elev) * Math.cos(az),
  );
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
}

const FIT_POINTS = [];
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  FIT_POINTS.push(new THREE.Vector3(sx * FIT_HALF, 0, sz * FIT_HALF));
  FIT_POINTS.push(new THREE.Vector3(sx * 4, PIECE_TOP_FIT, sz * 3.5));
}
const _v = new THREE.Vector3();

// Projects the fit points; null if one is behind the camera.
function projectedExtents() {
  let xMax = 0, yMin = Infinity, yMax = -Infinity;
  for (const pt of FIT_POINTS) {
    _v.copy(pt).applyMatrix4(camera.matrixWorldInverse);
    if (_v.z > -camera.near) return null;
    _v.applyMatrix4(camera.projectionMatrix);
    xMax = Math.max(xMax, Math.abs(_v.x));
    yMin = Math.min(yMin, _v.y);
    yMax = Math.max(yMax, _v.y);
  }
  return { xMax, yMin, yMax };
}

// Free vertical band between the top HUD and the bottom controls (CSS px).
function layoutBand(H) {
  const top = topEl.getBoundingClientRect().bottom;
  const bottom = bottomEl.getBoundingClientRect().top;
  if (bottom - top < H * 0.4) return { top: 0, bottom: H };   // landscape: overlay
  return { top, bottom };
}

// Portrait framing: the whole board across the screen width with a small
// margin, then the image is shifted (view offset) to sit in the free band.
function fitCamera() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CHOICES[view.dprIdx]));
  renderer.setSize(W, H, false);
  camera.fov = FOV;
  camera.aspect = W / H;
  camera.clearViewOffset();
  camera.updateProjectionMatrix();

  const band = layoutBand(H);
  const bandH = band.bottom - band.top;
  let lo = 4, hi = 600;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    placeCamera(mid, 0, 0);
    const e = projectedExtents();
    const ok = e && e.xMax <= FIT_NDC && (e.yMax - e.yMin) / 2 * H <= bandH * 0.98;
    if (ok) hi = mid; else lo = mid;
  }
  view.dist = hi;
  placeCamera(hi, 0, 0);
  const e = projectedExtents();
  const contentPx = (1 - (e.yMin + e.yMax) / 2) / 2 * H;   // content centre, px from top
  view.offY = contentPx - (band.top + band.bottom) / 2;
  camera.setViewOffset(W, H, 0, view.offY, W, H);
  camera.updateProjectionMatrix();
  measureSquares(W, H);
  placeCamera(view.dist, view.yaw, view.pitch);
  requestRender();
}

// Pixels per square (CSS px) at the neutral pose: centre, near row, far row.
function measureSquares(W, H) {
  const proj = (x, z) => {
    _v.set(x, 0, z).project(camera);
    return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H };
  };
  const sizeAt = (cx, cz) => {
    const w = Math.abs(proj(cx + 0.5, cz).x - proj(cx - 0.5, cz).x);
    const h = Math.abs(proj(cx, cz + 0.5).y - proj(cx, cz - 0.5).y);
    return { w, h };
  };
  const nearZ = view.flipped ? -3.5 : 3.5;
  view.px = { center: sizeAt(0, 0), near: sizeAt(0, nearZ), far: sizeAt(0, -nearZ) };
}

// ---------------------------------------------------------------- touch

const tapStats = {};              // elevation -> [distances]
let lastTap = null;
const activePointers = new Set();
let down = null;
const _ndc = new THREE.Vector2();
const _hit = new THREE.Vector3();

function handleTap(clientX, clientY) {
  if (!world || contextLost) return;
  const rect = canvas.getBoundingClientRect();
  _ndc.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);

  // Info only: which piece the finger is literally on (F1 may pick pieces first).
  let rayPiece = null;
  const hits = raycaster.intersectObject(world.piecesGroup, true);
  for (const h of hits) {
    const id = h.object.userData.pieceId;
    if (id != null) { rayPiece = pieces[id]; break; }
  }

  if (!raycaster.ray.intersectPlane(boardPlane, _hit)) {
    lastTap = { text: 'fora do tabuleiro', rayPiece };
    requestRender();
    return;
  }
  const x = _hit.x, z = _hit.z;
  let f = -1, r = -1, snapped = false;
  if (selected && targets.length) {
    let best = SNAP_RADIUS;
    for (const t of targets) {
      const d = Math.hypot(x - (t.f - 3.5), z - (3.5 - t.r));
      if (d <= best) { best = d; f = t.f; r = t.r; snapped = true; }
    }
  }
  if (!snapped) {
    f = Math.floor(x + 4);
    r = Math.floor(4 - z);
  }
  if (f < 0 || f > 7 || r < 0 || r > 7) {
    lastTap = { text: 'fora das casas', rayPiece };
    world.squareHL.visible = false;
    setSelection(null);
    return;
  }
  const dist = Math.hypot(x - (f - 3.5), z - (3.5 - r));
  const elev = ELEVATIONS[view.elevIdx];
  (tapStats[elev] = tapStats[elev] || []).push(dist);
  lastTap = { name: squareName(f, r), dist, snapped, rayPiece };

  world.squareHL.position.set(f - 3.5, 0.005, 3.5 - r);
  world.squareHL.visible = true;

  const occ = pieceAt(f, r);
  if (snapped && !occ) {
    const p = selected;
    selected = null;              // no lowering tween: jump() starts from the lifted height
    setSelection(null);
    p.busy = true;
    jump(p, f, r).then(() => { p.busy = false; });
  } else if (occ && occ.busy) {
    flash('peça em animação');
    setSelection(null);
  } else if (occ) {
    setSelection(occ === selected ? null : occ);
  } else {
    setSelection(null);
  }
  requestRender();
}

canvas.addEventListener('pointerdown', (e) => {
  down = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', (e) => {
  if (!down || down.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  down = null;
  if (moved <= TAP_SLOP_PX) handleTap(e.clientX, e.clientY);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Any finger on the screen freezes the parallax.
window.addEventListener('pointerdown', (e) => {
  activePointers.add(e.pointerId);
  tilt.setFrozen(true);
}, true);
const releasePointer = (e) => {
  activePointers.delete(e.pointerId);
  if (!activePointers.size) tilt.setFrozen(false);
};
window.addEventListener('pointerup', releasePointer, true);
window.addEventListener('pointercancel', releasePointer, true);

// ---------------------------------------------------------------- tilt

const tilt = createTilt({
  onChange(yaw, pitch) {
    view.yaw = yaw;
    view.pitch = pitch;
    placeCamera(view.dist, yaw, pitch);
    requestRender();
  },
  onStatus() { updateButtons(); },
});

// Debug hook (console / automated checks on a PC without a gyroscope):
// window.__spike3d.previewPitch(-19) shows what the tilt does at its extreme.
window.__spike3d = {
  previewPitch(p) {
    view.pitch = p;
    placeCamera(view.dist, view.yaw, p);
    requestRender();
    return Math.max(MIN_ELEV, Math.min(88, ELEVATIONS[view.elevIdx] + p));
  },
};

// ---------------------------------------------------------------- buttons

function updateButtons() {
  btn.set.textContent = 'SET: ' + MODES[modeIdx].label;
  btn.cam.textContent = 'CÂMERA ' + ELEVATIONS[view.elevIdx] + '°';
  btn.flip.textContent = view.flipped ? 'VIRAR (PRETAS)' : 'VIRAR (BRANCAS)';
  btn.anim.textContent = animOn ? 'PARAR' : 'ANIMAR';
  btn.anim.classList.toggle('on', animOn);
  btn.dpr.textContent = 'DPR ' + String(DPR_CHOICES[view.dprIdx]).replace('.', ',');
  const ts = tilt.getState();
  btn.tilt.textContent = ts.listening ? 'DESLIGAR EFEITO 3D' : 'ATIVAR EFEITO 3D';
  btn.tilt.classList.toggle('on', ts.listening);
  const tu = tilt.getTuning();
  btn.light.textContent = 'LUZ: ' + LIGHTS[lightIdx].label;
  btn.pitch.textContent = 'ALTURA: ' + (tu.pitchSign < 0 ? 'MESA' : 'INVERTIDA');
  btn.yaw.textContent = 'LADOS: ' + (tu.yawGain === 0 ? 'DESL.' : tu.yawSign < 0 ? 'MESA' : 'INVERTIDO');
  btn.gain.textContent = 'FORÇA ' + String(tu.pitchGain).replace('.', ',');
}

btn.light.addEventListener('click', () => {
  lightIdx = (lightIdx + 1) % LIGHTS.length;
  placeLights();
  requestRender();
  updateButtons();
});

btn.pitch.addEventListener('click', () => {
  tilt.setTuning({ pitchSign: -tilt.getTuning().pitchSign });
  updateButtons();
});

// MESA -> INVERTIDO -> DESL. -> MESA
btn.yaw.addEventListener('click', () => {
  const tu = tilt.getTuning();
  if (tu.yawGain === 0) tilt.setTuning({ yawGain: 0.4, yawSign: -1 });
  else if (tu.yawSign < 0) tilt.setTuning({ yawSign: 1 });
  else tilt.setTuning({ yawGain: 0 });
  updateButtons();
});

btn.gain.addEventListener('click', () => {
  const cur = tilt.getTuning().pitchGain;
  const next = GAINS[(GAINS.indexOf(cur) + 1) % GAINS.length];
  // max pitch grows with the gain so a stronger effect is not clipped early
  tilt.setTuning({ pitchGain: next, maxPitch: Math.round(20 + (next - 0.8) * 20) });
  updateButtons();
});

function stopAnim() {
  animOn = false;
  animGen++;
}

btn.set.addEventListener('click', () => {
  let next = modeIdx;
  for (let i = 0; i < MODES.length; i++) {
    next = (next + 1) % MODES.length;
    const m = MODES[next];
    if (sets[m.w] && sets[m.b]) break;
  }
  if (next === modeIdx) flash('brinquedo indisponível');
  modeIdx = next;
  stopAnim();
  pieces = initialPieces();
  buildPieceViews();
  updateButtons();
});

btn.cam.addEventListener('click', () => {
  view.elevIdx = (view.elevIdx + 1) % ELEVATIONS.length;
  fitCamera();
  updateButtons();
});

btn.flip.addEventListener('click', () => {
  view.flipped = !view.flipped;
  placeLights();
  fitCamera();
  updateButtons();
});

btn.anim.addEventListener('click', () => {
  if (animOn) {
    stopAnim();
  } else {
    animOn = true;
    animGen++;
    setSelection(null);
    animLoop(animGen);
  }
  updateButtons();
});

btn.dpr.addEventListener('click', () => {
  view.dprIdx = (view.dprIdx + 1) % DPR_CHOICES.length;
  fitCamera();
  updateButtons();
});

// enable() must be the first thing in this handler (iOS user activation).
btn.tilt.addEventListener('click', () => {
  if (tilt.getState().listening) tilt.disable();
  else tilt.enable();
  updateButtons();
});

btn.recal.addEventListener('click', () => {
  tilt.recalibrate();
  flash('neutro = próxima leitura do sensor');
});

btn.ctx.addEventListener('click', () => {
  const ext = renderer.getContext().getExtension('WEBGL_lose_context');
  if (!ext) { flash('WEBGL_lose_context indisponível'); return; }
  ext.loseContext();
  setTimeout(() => ext.restoreContext(), 1000);
});

// ---------------------------------------------------------------- context loss

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  ctxStats.lost++;
  stopAnim();
  updateButtons();
  setLoading('contexto WebGL perdido — aguardando restauração…');
});

// three.js re-inits its own state first (its listener was added earlier);
// GPU-side content (env map, textures) is rebuilt by recreating the world.
canvas.addEventListener('webglcontextrestored', async () => {
  contextLost = false;
  setLoading('recriando cena…');
  try {
    await buildWorld();           // pieces are rebuilt from their (f, r) state, not animated
    ctxStats.restored++;
    fitCamera();
    setLoading(null);
  } catch (err) {
    setLoading('falha ao recriar a cena: ' + (err && err.message || err));
    console.error(err);
  }
});

// ---------------------------------------------------------------- resize

let resizeTimer = 0;
function onResize() {
  fitCamera();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(fitCamera, 300);   // iOS reports the final size late
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onResize);

// ---------------------------------------------------------------- HUD

function updateHud() {
  const lines = [];
  const fs = fpsStats();
  lines.push(fs ? `fps ${fmt(fs.fps, 1)} · pior quadro ${Math.round(fs.worst)} ms` : 'parado (sem render)');
  lines.push(`draw calls ${renderInfo.calls} · triângulos ${renderInfo.tris.toLocaleString('pt-BR')}`);
  const W = canvas.clientWidth, H = canvas.clientHeight, dpr = renderer.getPixelRatio();
  lines.push(`DPR ${fmt(dpr, 2)} (aparelho ${fmt(window.devicePixelRatio || 1, 2)}, teto ${fmt(DPR_CHOICES[view.dprIdx], 1)}) · ${W}×${H} css · ${Math.round(W * dpr)}×${Math.round(H * dpr)} px`);
  if (view.px) {
    const p = view.px;
    lines.push(`casa (px css): centro ${Math.round(p.center.w)}×${Math.round(p.center.h)} · perto ${Math.round(p.near.w)}×${Math.round(p.near.h)} · fundo ${Math.round(p.far.w)}×${Math.round(p.far.h)}`);
  }
  if (W > H) lines.push('paisagem: fora do escopo do spike (o jogo é em retrato); medir só em retrato');
  lines.push(`set ${MODES[modeIdx].label} · câmera ${ELEVATIONS[view.elevIdx]}° FOV ${FOV} · visão ${view.flipped ? 'pretas' : 'brancas'}`);
  const ts = tilt.getState();
  let g = `giroscópio: ${ts.status} · permissão: ${ts.permission}`;
  if (ts.listening) {
    const elevNow = Math.max(MIN_ELEV, Math.min(88, ELEVATIONS[view.elevIdx] + ts.pitch));
    g += ` · câmera agora ${fmt(elevNow, 1)}° · lados ${fmt(ts.yaw, 1)}° · eventos ${ts.validCount}`;
  }
  if (ts.frozen) g += ' · congelado (dedo)';
  lines.push(g);
  if (ts.reducedMotion) lines.push('aviso: o sistema pede "reduzir movimento"; efeito 3D fica desligado por padrão');
  const ci = sets.classico && sets.classico.info;
  const b = brinquedoError ? `brinquedo indisponível (${brinquedoError})` : `brinquedo ok, rei ${fmt(brinquedoKingH, 2)}`;
  lines.push((ci ? `clássico: rei ${fmt(ci.kingFinal, 2)} (escala ${fmt(ci.shrink, 2)}) · ` : '') + b);
  if (ctxStats.lost || ctxStats.restored) lines.push(`contexto WebGL: perdido ${ctxStats.lost} · restaurado ${ctxStats.restored}`);
  if (notice && performance.now() < noticeUntil) lines.push('» ' + notice);
  hudEl.textContent = lines.join('\n');

  if (lastTap) {
    if (lastTap.name) {
      tapEl.textContent = `${lastTap.name} · ${fmt(lastTap.dist)} casa do centro${lastTap.snapped ? ' · GRUDOU' : ''}`;
    } else {
      tapEl.textContent = lastTap.text;
    }
    const elev = ELEVATIONS[view.elevIdx];
    const arr = tapStats[elev] || [];
    let sub = lastTap.rayPiece ? `raio na peça: ${squareName(lastTap.rayPiece.f, lastTap.rayPiece.r)}` : 'raio não tocou peça';
    if (arr.length) {
      const mean = arr.reduce((a, b2) => a + b2, 0) / arr.length;
      sub += ` · toques a ${elev}°: n=${arr.length} média ${fmt(mean)} máx ${fmt(Math.max(...arr))}`;
    }
    tapSubEl.textContent = sub;
  }
}
setInterval(updateHud, 250);

// ---------------------------------------------------------------- boot

async function boot() {
  updateButtons();
  setLoading('carregando modelo…');
  pieces = initialPieces();
  const brinquedoReady = loadBrinquedo();
  try {
    await buildWorld();
  } catch (err) {
    setLoading('falha ao carregar o modelo: ' + (err && err.message || err));
    console.error(err);
    return;
  }
  await brinquedoReady;
  fitCamera();
  setLoading(null);
  updateButtons();
  updateHud();
}

window.Xadrez.spike3d = { renderer, camera, view, get world() { return world; }, get pieces() { return pieces; } };
boot();
