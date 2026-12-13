// asset-test.js — bench for the F3 assets (dev only, ES module).
//
// Loads assets/classico/pecas-v1.glb (12 template nodes p_w..k_b) and
// assets/tabuleiros/marmore-v1.glb (node "board"), lays out the initial
// position with the game's light and camera, and checks the conventions the
// game relies on:
//   - the 12 names exist, each node has an identity transform;
//   - pivot at the base centre (bbox min y = 0, foot centred on x = z = 0);
//   - king ~1.35 squares tall;
//   - white knight looks to -z, black to +z;
//   - board top at y = 0, centred, 8 squares fit inside it.
// Result: window.__assetTest = {ok, done, sizes, triangles, errors, checks}.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const T = window.__assetTest;
const hud = document.getElementById('hud');

const URLS = {
  pieces: '../assets/classico/pecas-v1.glb',
  board: '../assets/tabuleiros/marmore-v1.glb',
};
const NAMES = ['p_w', 'n_w', 'b_w', 'r_w', 'q_w', 'k_w', 'p_b', 'n_b', 'b_b', 'r_b', 'q_b', 'k_b'];
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const W = 393, H = 852;                 // portrait phone frame (CSS px)
const FOV = 32, ELEV = 39;              // as the game
const LIGHT = { env: 0.5, key: 2.6, fill: 0.45 };
const FIT_HALF = 4.2;                   // as the spike: 8 squares + a sliver of the frame
const FIT_NDC = 0.98;
const PIECE_TOP_FIT = 1.45;

// a1 = (-3.5, 0, +3.5); file f = 0..7 -> x, rank r = 0..7 -> z.
const squareToXZ = (f, r) => [f - 3.5, 3.5 - r];

// ---------------------------------------------------------------- renderer + scene

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x23262d);
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, 0.04).texture;
room.dispose();
pmrem.dispose();
scene.environmentIntensity = LIGHT.env;

// White player's view (+z = near side): key behind-left, fill front-right.
const key = new THREE.DirectionalLight(0xfff1dc, LIGHT.key);
key.position.set(-5, 9, -6);
const fill = new THREE.DirectionalLight(0xdbe6ff, LIGHT.fill);
fill.position.set(6, 5, 8);
scene.add(key, key.target, fill, fill.target);

const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 400);

function placeCamera(dist) {
  const e = THREE.MathUtils.degToRad(ELEV);
  camera.position.set(0, dist * Math.sin(e), dist * Math.cos(e));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
}

// Same idea as the spike: closest distance at which the board (plus the tops of
// the near/far pieces) fits the width with a 1% margin on each side.
function fitCamera() {
  const pts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push(new THREE.Vector3(sx * FIT_HALF, 0, sz * FIT_HALF));
    pts.push(new THREE.Vector3(sx * 4, PIECE_TOP_FIT, sz * 3.5));
  }
  const v = new THREE.Vector3();
  const fits = () => pts.every((p) => {
    v.copy(p).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -camera.near) return false;
    v.applyMatrix4(camera.projectionMatrix);
    return Math.abs(v.x) <= FIT_NDC && Math.abs(v.y) <= 0.95;
  });
  let lo = 4, hi = 400;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    placeCamera(mid);
    if (fits()) hi = mid; else lo = mid;
  }
  placeCamera(hi);
  return hi;
}

// ---------------------------------------------------------------- loading

async function loadGlb(url, name) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  T.sizes[name] = buf.byteLength;
  const base = new URL(url, location.href).href.replace(/[^/]*$/, '');
  return new Promise((resolve, reject) => new GLTFLoader().parse(buf, base, resolve, reject));
}

function trianglesOf(obj) {
  let t = 0;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    t += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return t;
}

const isIdentity = (o) => o.position.lengthSq() === 0 && o.quaternion.equals(new THREE.Quaternion()) &&
  o.scale.equals(new THREE.Vector3(1, 1, 1));

// Foot centre: bbox (x,z) of the vertices in the lowest 3% of the height.
function footCentre(mesh) {
  const pos = mesh.geometry.attributes.position;
  const box = new THREE.Box3().setFromBufferAttribute(pos);
  const h = box.max.y - box.min.y;
  const foot = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (v.y <= box.min.y + 0.03 * h) foot.expandByPoint(v);
  }
  return { box, cx: (foot.min.x + foot.max.x) / 2, cz: (foot.min.z + foot.max.z) / 2 };
}

// Knight facing: mean z of the vertices at 55-70% of the height (the muzzle).
function muzzleZ(mesh) {
  const pos = mesh.geometry.attributes.position;
  const box = new THREE.Box3().setFromBufferAttribute(pos);
  const h = box.max.y - box.min.y;
  const v = new THREE.Vector3();
  let s = 0, n = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (v.y >= box.min.y + 0.55 * h && v.y <= box.min.y + 0.70 * h) { s += v.z; n++; }
  }
  return s / n;
}

function check(name, cond, detail) {
  T.checks[name] = { ok: !!cond, detail };
  if (!cond) T.errors.push(`check ${name} falhou: ${detail}`);
}

// ---------------------------------------------------------------- main

async function main() {
  const t0 = performance.now();
  const [pg, bg] = await Promise.all([loadGlb(URLS.pieces, 'pieces'), loadGlb(URLS.board, 'board')]);
  T.loadMs = Math.round(performance.now() - t0);

  // Templates.
  const tmpl = {};
  for (const n of NAMES) tmpl[n] = pg.scene.getObjectByName(n);
  const missing = NAMES.filter((n) => !tmpl[n]);
  check('names', missing.length === 0, missing.length ? 'faltando ' + missing.join(',') : '12 nós');
  if (missing.length) throw new Error('GLB de peças sem ' + missing.join(','));
  const meshOf = (n) => (tmpl[n].isMesh ? tmpl[n] : tmpl[n].getObjectByProperty('isMesh', true));

  check('identity', NAMES.every((n) => isIdentity(tmpl[n])), 'transform dos nós = identidade');

  const pivots = {};
  let pivotOk = true;
  for (const n of NAMES) {
    const { box, cx, cz } = footCentre(meshOf(n));
    pivots[n] = { minY: +box.min.y.toFixed(5), cx: +cx.toFixed(5), cz: +cz.toFixed(5), h: +(box.max.y - box.min.y).toFixed(4) };
    if (Math.abs(box.min.y) > 1e-3 || Math.hypot(cx, cz) > 1e-3) pivotOk = false;
  }
  T.pivots = pivots;
  check('pivots', pivotOk, 'base em y=0 e pé centrado');
  check('kingHeight', Math.abs(pivots.k_w.h - 1.35) < 0.01 && Math.abs(pivots.k_b.h - 1.35) < 0.01, `rei ${pivots.k_w.h}/${pivots.k_b.h}`);
  const mzw = muzzleZ(meshOf('n_w')), mzb = muzzleZ(meshOf('n_b'));
  check('knightFacing', mzw < 0 && mzb > 0, `focinho branco z=${mzw.toFixed(3)} (quer <0), preto z=${mzb.toFixed(3)} (quer >0)`);

  const boardNode = bg.scene.getObjectByName('board');
  check('boardNode', !!boardNode, 'nó "board"');
  const bb = new THREE.Box3().setFromObject(bg.scene);
  check('boardTop', Math.abs(bb.max.y) < 1e-3, `topo y=${bb.max.y.toFixed(4)}`);
  check('boardCentred', Math.abs(bb.min.x + bb.max.x) < 1e-3 && Math.abs(bb.min.z + bb.max.z) < 1e-3, 'centrado');
  check('boardFits8', bb.max.x >= 4 && bb.max.z >= 4, `meia largura ${bb.max.x.toFixed(3)}`);

  T.triangles = {
    piecesTemplates: trianglesOf(pg.scene),
    board: trianglesOf(bg.scene),
    perTemplate: Object.fromEntries(NAMES.map((n) => [n, trianglesOf(tmpl[n])])),
  };

  // Scene: board + 32 clones (clone() shares geometry and material).
  scene.add(bg.scene);
  const pieces = new THREE.Group();
  for (let f = 0; f < 8; f++) {
    const put = (name, r) => {
      const o = tmpl[name].clone();
      const [x, z] = squareToXZ(f, r);
      o.position.set(x, 0, z);
      pieces.add(o);
    };
    put(BACK_RANK[f] + '_w', 0);
    put('p_w', 1);
    put('p_b', 6);
    put(BACK_RANK[f] + '_b', 7);
  }
  scene.add(pieces);
  T.triangles.position32 = trianglesOf(pieces);

  const dist = fitCamera();
  renderer.render(scene, camera);
  T.render = {
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    textures: renderer.info.memory.textures,
    geometries: renderer.info.memory.geometries,
    cameraDist: +dist.toFixed(2),
  };

  // Console helper for close-up inspection: __assetTest.look(x, y, z, tx, ty, tz)
  // moves the camera and re-renders; __assetTest.look() restores the game view.
  T.look = (...a) => {
    if (a.length >= 3) {
      camera.position.set(a[0], a[1], a[2]);
      camera.lookAt(a[3] || 0, a[4] || 0, a[5] || 0);
    } else fitCamera();
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
  };

  T.ok = T.errors.length === 0;
  T.done = true;
  const kb = (b) => (b / 1024).toFixed(0) + ' KB';
  hud.textContent =
    `assets ${T.ok ? 'OK' : 'ERRO'} · peças ${kb(T.sizes.pieces)} · tabuleiro ${kb(T.sizes.board)} · ${T.loadMs} ms\n` +
    `tri: moldes ${T.triangles.piecesTemplates} · 32 peças ${T.triangles.position32} · tabuleiro ${T.triangles.board}\n` +
    `render: ${T.render.drawCalls} draw calls · ${T.render.triangles} tri · câmera ${ELEV}° FOV ${FOV} dist ${T.render.cameraDist}\n` +
    Object.entries(T.checks).map(([k, v]) => (v.ok ? '✓ ' : '✗ ') + k).join('  ') +
    (T.errors.length ? '\n' + T.errors.join('\n') : '');
}

main().catch((err) => {
  T.errors.push(String(err && (err.stack || err.message) || err));
  T.ok = false;
  T.done = true;
  hud.textContent = 'ERRO: ' + T.errors.join('\n');
  console.error(err);
});
