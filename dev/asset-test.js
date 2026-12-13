// asset-test.js — bench for the F3 sets and boards (dev only, ES module).
//
// Part A, the raw files made by tools/prep-classico.mjs:
//   assets/classico/pecas-v1.glb (12 template nodes p_w..k_b) and
//   assets/tabuleiros/marmore-v1.glb (node "board"):
//   - the 12 names exist, each node has an identity transform;
//   - pivot at the base centre (bbox min y = 0, foot centred on x = z = 0);
//   - king ~1.35 squares tall; white knight looks to -z, black to +z;
//   - board top at y = 0, centred, 8 squares fit inside it.
// Part B, the game's registry (src/sets/registry.js = ns.sets / ns.boards):
//   - lists, nothing downloaded at import, real progress, idempotent load,
//     error status + Portuguese message + retry (fetch made to fail once),
//     stalled download (fake fetch that goes silent) rejects instead of hanging;
//   - per set (Clássico, Brinquedo): 12 pieces, base on y=0, foot centred,
//     userData.height, heights in order, knight facing, triangles, shared
//     geometry/material between clones, motion;
//   - per board (Madeira, Mármore): build(renderer) shape, top at y=0, and the
//     8x8 grid seen from above (a1 dark, light/dark edges on the integer lines).
// Part C: one scene, initial position with the game's light v2 and blob
//   shadows, 393x852 portrait, camera 39° / FOV 32.
//   URL: ?set=classico|brinquedo (both colours) or ?w=..&b=.., ?board=madeira|marmore,
//   ?orient=b (black's view), ?hud=0 (clean screenshot), ?checks=0 (skip A/B).
//   Console: __assetTest.show({w, b, board, orient}) re-lays the scene;
//   __assetTest.look(x, y, z, tx, ty, tz) moves the camera, look() restores it.
// Result: window.__assetTest = {ok, done, sizes, triangles, errors, checks, ...}.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { sets, boards } from '../src/sets/registry.js?v=f3a';
import { loadGlb, CLASSICO_BYTES } from '../src/sets/classico.js?v=f3a';

const T = window.__assetTest;
const hud = document.getElementById('hud');
const Q = new URLSearchParams(location.search);

const URLS = {
  pieces: '../assets/classico/pecas-v1.glb',
  board: '../assets/tabuleiros/marmore-v1.glb',
};
const NAMES = ['p_w', 'n_w', 'b_w', 'r_w', 'q_w', 'k_w', 'p_b', 'n_b', 'b_b', 'r_b', 'q_b', 'k_b'];
const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const W = 393, H = 852;                 // portrait phone frame (CSS px)
const FOV = 32, ELEV = 39;              // as the game
const LIGHT = { env: 0.5, key: 2.6, fill: 0.45 };
const FIT_HALF = 4.2;                   // as the spike: 8 squares + a sliver of the frame
const FIT_NDC = 0.98;
const PIECE_TOP_FIT = 1.45;
const BRINQUEDO_MAX_TRI = 3000;

// a1 = (-3.5, 0, +3.5); file f = 0..7 -> x, rank r = 0..7 -> z.
const squareToXZ = (f, r) => [f - 3.5, 3.5 - r];

function check(name, cond, detail) {
  T.checks[name] = { ok: !!cond, detail };
  if (!cond) T.errors.push(`check ${name} falhou: ${detail}`);
}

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
// Mirrored for black, as scene.js does.
const key = new THREE.DirectionalLight(0xfff1dc, LIGHT.key);
const fill = new THREE.DirectionalLight(0xdbe6ff, LIGHT.fill);
scene.add(key, key.target, fill, fill.target);
let orient = Q.get('orient') === 'b' ? 'b' : 'w';
function placeLights() {
  const s = orient === 'b' ? -1 : 1;
  key.position.set(-5 * s, 9, -6 * s);
  fill.position.set(6 * s, 5, 8 * s);
}

const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 400);

function placeCamera(dist) {
  const e = THREE.MathUtils.degToRad(ELEV);
  const s = orient === 'b' ? -1 : 1;
  camera.position.set(0, dist * Math.sin(e), s * dist * Math.cos(e));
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

// ---------------------------------------------------------------- helpers

async function loadGlbRaw(url, name) {
  // '?bench' keeps these fetches apart from the registry's in Resource Timing.
  const res = await fetch(url + '?bench', { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  T.sizes[name] = buf.byteLength;
  const base = new URL(url, location.href).href.replace(/[^/]*$/, '');
  return new Promise((resolve, reject) => new GLTFLoader().parse(buf, base, resolve, reject));
}

function trianglesOf(obj) {
  let t = 0;
  obj.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const g = o.geometry;
    const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
    t += o.isInstancedMesh ? n * o.count : n;
  });
  return t;
}

const isIdentity = (o) => o.position.lengthSq() === 0 && o.quaternion.equals(new THREE.Quaternion()) &&
  o.scale.equals(new THREE.Vector3(1, 1, 1));

// World-space vertices of every mesh under obj.
function worldVerts(obj) {
  obj.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) out.push(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).clone());
  });
  return out;
}

// Foot centre: bbox (x,z) of the vertices in the lowest 3% of the height;
// muzzle: mean z of the vertices at 55-70% of the height (knight facing).
function measure(obj) {
  const vs = worldVerts(obj);
  const box = new THREE.Box3().setFromPoints(vs);
  const h = box.max.y - box.min.y;
  const foot = new THREE.Box3();
  let s = 0, n = 0;
  for (const v of vs) {
    if (v.y <= box.min.y + 0.03 * h) foot.expandByPoint(v);
    if (v.y >= box.min.y + 0.55 * h && v.y <= box.min.y + 0.70 * h) { s += v.z; n++; }
  }
  return {
    box, h, minY: box.min.y, cx: (foot.min.x + foot.max.x) / 2, cz: (foot.min.z + foot.max.z) / 2,
    muzzleZ: n ? s / n : 0, width: Math.max(box.max.x - box.min.x, box.max.z - box.min.z),
  };
}

const r3 = (x) => +x.toFixed(3);

// ---------------------------------------------------------------- Part A: raw files

async function partA() {
  const t0 = performance.now();
  const [pg, bg] = await Promise.all([loadGlbRaw(URLS.pieces, 'pieces'), loadGlbRaw(URLS.board, 'board')]);
  T.loadMs = Math.round(performance.now() - t0);

  const tmpl = {};
  for (const n of NAMES) tmpl[n] = pg.scene.getObjectByName(n);
  const missing = NAMES.filter((n) => !tmpl[n]);
  check('names', missing.length === 0, missing.length ? 'faltando ' + missing.join(',') : '12 nós');
  if (missing.length) throw new Error('GLB de peças sem ' + missing.join(','));
  check('identity', NAMES.every((n) => isIdentity(tmpl[n])), 'transform dos nós = identidade');

  const pivots = {};
  let pivotOk = true;
  for (const n of NAMES) {
    const m = measure(tmpl[n]);
    pivots[n] = { minY: +m.minY.toFixed(5), cx: +m.cx.toFixed(5), cz: +m.cz.toFixed(5), h: +m.h.toFixed(4) };
    if (Math.abs(m.minY) > 1e-3 || Math.hypot(m.cx, m.cz) > 1e-3) pivotOk = false;
  }
  T.pivots = pivots;
  check('pivots', pivotOk, 'base em y=0 e pé centrado');
  check('kingHeight', Math.abs(pivots.k_w.h - 1.35) < 0.01 && Math.abs(pivots.k_b.h - 1.35) < 0.01, `rei ${pivots.k_w.h}/${pivots.k_b.h}`);
  const mzw = measure(tmpl.n_w).muzzleZ, mzb = measure(tmpl.n_b).muzzleZ;
  check('knightFacing', mzw < 0 && mzb > 0, `focinho branco z=${mzw.toFixed(3)} (quer <0), preto z=${mzb.toFixed(3)} (quer >0)`);

  const boardNode = bg.scene.getObjectByName('board');
  check('boardNode', !!boardNode, 'nó "board"');
  const bb = new THREE.Box3().setFromObject(bg.scene);
  check('boardTop', Math.abs(bb.max.y) < 1e-3, `topo y=${bb.max.y.toFixed(4)}`);
  check('boardCentred', Math.abs(bb.min.x + bb.max.x) < 1e-3 && Math.abs(bb.min.z + bb.max.z) < 1e-3, 'centrado');
  check('boardFits8', bb.max.x >= 4 && bb.max.z >= 4, `meia largura ${bb.max.x.toFixed(4)}`);
  T.boardHalf = +bb.max.x.toFixed(4);

  T.triangles.piecesTemplates = trianglesOf(pg.scene);
  T.triangles.board = trianglesOf(bg.scene);
  T.triangles.perTemplate = Object.fromEntries(NAMES.map((n) => [n, trianglesOf(tmpl[n])]));
}

// ---------------------------------------------------------------- Part B: registry

const glbFetches = (name) => performance.getEntriesByType('resource')
  .filter((e) => e.name.includes(name) && !e.name.includes('?bench'));

async function stallCheck() {
  const realFetch = window.fetch;
  const run = async (fake) => {
    window.fetch = fake;
    const t0 = performance.now();
    const prog = [];
    let msg = '';
    try {
      await Promise.race([
        loadGlb('../assets/classico/pecas-v1.glb?stall', CLASSICO_BYTES, (p) => prog.push(p), { stallMs: 300 }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('TRAVOU (sem watchdog)')), 15000)),
      ]);
      msg = 'resolveu?!';
    } catch (e) { msg = e.message; }
    window.fetch = realFetch;
    const ms = Math.round(performance.now() - t0);
    return { ok: /parou/.test(msg), detail: `${ms} ms · "${msg}" · progresso [${prog.join(',')}]` };
  };
  try {
    const body = await run(() => Promise.resolve(new Response(
      new ReadableStream({ start(c) { c.enqueue(new Uint8Array(4096)); } }),   // 4 KB, then silence
      { headers: { 'Content-Length': String(CLASSICO_BYTES) } })));
    const fetchHang = await run(() => new Promise(() => {}));
    return { body, fetch: fetchHang };
  } finally {
    window.fetch = realFetch;
  }
}

async function registryLoads() {
  check('setList', JSON.stringify(sets.list.map((s) => s.id)) === '["classico","brinquedo"]' &&
    sets.list[0].name === 'CLÁSSICO' && sets.list[1].name === 'BRINQUEDO', JSON.stringify(sets.list));
  check('boardList', JSON.stringify(boards.list.map((s) => s.id)) === '["madeira","marmore"]' &&
    boards.list[0].name === 'MADEIRA' && boards.list[1].name === 'MÁRMORE', JSON.stringify(boards.list));

  // Nothing downloaded just by importing the registry.
  const st0 = { c: sets.status('classico'), m: boards.status('marmore') };
  check('noBootDownload', st0.c.state === 'idle' && st0.m.state === 'idle' &&
    glbFetches('pecas-v1.glb').length === 0 && glbFetches('marmore-v1.glb').length === 0,
  `classico ${st0.c.state}, marmore ${st0.m.state}`);

  // Procedural entries are ready as soon as load() returns (no await).
  const b0 = sets.status('brinquedo').state;
  sets.load('brinquedo');
  boards.load('madeira');
  check('proceduralSync', b0 === 'idle' && !!sets.get('brinquedo') && !!boards.get('madeira') &&
    sets.status('brinquedo').state === 'ready', `brinquedo ${b0} -> ${sets.status('brinquedo').state}, madeira ${boards.status('madeira').state}`);

  // Unknown id.
  let unk = '';
  try { await sets.load('xyz'); } catch (e) { unk = e.message; }
  check('unknownId', /desconhecido/.test(unk) && sets.status('xyz').state === 'error', unk || 'não rejeitou');

  // Error path: the first Clássico download fails (fetch rejected), status
  // becomes 'error' with a Portuguese message, and the next load retries.
  const realFetch = window.fetch;
  window.fetch = (url, opts) => (String(url).includes('pecas-v1.glb') && !String(url).includes('?bench')
    ? Promise.reject(new TypeError('Failed to fetch')) : realFetch(url, opts));
  let errMsg = '';
  try { await sets.load('classico'); } catch (e) { errMsg = e.message; }
  window.fetch = realFetch;
  const stErr = sets.status('classico');
  check('errorStatus', stErr.state === 'error' && /conexão/.test(stErr.error || '') && /Não foi possível carregar/.test(errMsg),
    `status ${stErr.state} "${stErr.error}" · rejeição "${errMsg}"`);

  // Stalled download: headers arrive, then no byte ever (phone switching
  // networks). Without the watchdog loadGlb hangs forever (registry stuck in
  // 'loading', lobby start gate never opens, no retry). With stallMs = 300 it
  // must reject with "a conexão parou" instead of hanging, both when the body
  // stalls and when fetch itself never answers (15 s cap, not 300 ms: timers
  // run late while the bench's main thread is busy).
  T.stall = await stallCheck();
  check('stallBody', T.stall.body.ok, T.stall.body.detail);
  check('stallFetch', T.stall.fetch.ok, T.stall.fetch.detail);

  // Real loads, with progress.
  const prog = { classico: [], marmore: [] };
  const t0 = performance.now();
  const pC1 = sets.load('classico', (p) => prog.classico.push(p));
  const pC2 = sets.load('classico');
  const loadingSt = sets.status('classico').state;
  const pM = boards.load('marmore', (p) => prog.marmore.push(p));
  const [c1, c2, brq, mad, mar] = await Promise.all([pC1, pC2, sets.load('brinquedo'), boards.load('madeira'), pM]);
  T.registryLoadMs = Math.round(performance.now() - t0);
  const c3 = await sets.load('classico');
  T.progress = prog;
  check('idempotent', pC1 === pC2 && c1 === c2 && c2 === c3 && sets.get('classico') === c1 &&
    sets.load('brinquedo') instanceof Promise && glbFetches('pecas-v1.glb').length === 1,
  `mesma promessa ${pC1 === pC2}, mesmo objeto ${c1 === c3}, downloads ${glbFetches('pecas-v1.glb').length}`);
  const mono = (a) => a.every((x, i) => i === 0 || x >= a[i - 1]);
  check('progress', loadingSt === 'loading' && mono(prog.classico) && prog.classico.at(-1) === 100 &&
    mono(prog.marmore) && prog.marmore.at(-1) === 100 && sets.status('classico').pct === 100 &&
    sets.status('classico').state === 'ready',
  `classico [${prog.classico.join(',')}] marmore [${prog.marmore.join(',')}]`);
  const res = (n) => { const e = glbFetches(n)[0]; return e ? e.decodedBodySize || e.encodedBodySize || 0 : 0; };
  T.sizes.registryPieces = res('pecas-v1.glb');
  T.sizes.registryBoard = res('marmore-v1.glb');
  return { classico: c1, brinquedo: brq, madeira: mad, marmore: mar };
}

function checkSet(set, id) {
  const P = `set_${id}_`;
  check(P + 'shape', set && set.id === id && typeof set.makePiece === 'function' && typeof set.dispose === 'function' &&
    set.motion === (id === 'classico' ? 'peso' : 'elastico'), `id ${set && set.id}, motion ${set && set.motion}`);
  const info = {};
  let baseOk = true, footOk = true, hOk = true;
  const bad = [];
  for (const c of ['w', 'b']) {
    for (const t of TYPES) {
      const o = set.makePiece(t, c);
      const m = measure(o);
      const tri = trianglesOf(o);
      info[t + c] = { h: r3(m.h), minY: r3(m.minY), cx: r3(m.cx), cz: r3(m.cz), w: r3(m.width), tri, uh: o.userData.height };
      if (Math.abs(m.minY) > 0.01) { baseOk = false; bad.push(`${t}${c} base y=${r3(m.minY)}`); }
      if (Math.hypot(m.cx, m.cz) > 0.03) { footOk = false; bad.push(`${t}${c} pé (${r3(m.cx)},${r3(m.cz)})`); }
      if (!(Math.abs((o.userData.height || 0) - m.box.max.y) < 0.02)) { hOk = false; bad.push(`${t}${c} height ${o.userData.height} vs ${r3(m.box.max.y)}`); }
      if (t === 'n') info[t + c].muzzleZ = r3(m.muzzleZ);
    }
  }
  T.sets[id] = info;
  check(P + 'base', baseOk, baseOk ? 'base em y=0' : bad.join('; '));
  check(P + 'foot', footOk, footOk ? 'pé centrado (< 0,03)' : bad.join('; '));
  check(P + 'height', hOk, hOk ? 'userData.height = topo' : bad.join('; '));
  const h = (t) => info[t + 'w'].h;
  check(P + 'order', h('p') < h('r') && h('p') < h('n') && h('p') < h('b') && h('b') < h('k') && h('q') < h('k') &&
    Math.max(h('r'), h('n'), h('b')) < h('q'),
  TYPES.map((t) => t + '=' + h(t)).join(' '));
  check(P + 'knight', info.nw.muzzleZ < 0 && info.nb.muzzleZ > 0, `branco ${info.nw.muzzleZ}, preto ${info.nb.muzzleZ}`);
  // Clones share geometry and material.
  const a = [], b = [];
  set.makePiece('q', 'w').traverse((o) => { if (o.isMesh) a.push(o); });
  set.makePiece('q', 'w').traverse((o) => { if (o.isMesh) b.push(o); });
  check(P + 'shared', a.length > 0 && a.length === b.length && a.every((m, i) => m.geometry === b[i].geometry && m.material === b[i].material),
    `${a.length} malhas por peça`);
  if (id === 'brinquedo') {
    const maxTri = Math.max(...Object.values(info).map((x) => x.tri));
    check(P + 'triangles', maxTri < BRINQUEDO_MAX_TRI, `máx ${maxTri} por peça (limite ${BRINQUEDO_MAX_TRI})`);
  }
}

// Grid seen from straight above: 64 px per square, 512x512 = the 8x8 squares.
function gridCheck(boardObj, id) {
  const P = `board_${id}_`;
  const gs = new THREE.Scene();
  gs.add(new THREE.AmbientLight(0xffffff, 2.5));
  gs.add(boardObj);
  const cam = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 50);
  cam.position.set(0, 10, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  const N = 512;
  const rt = new THREE.WebGLRenderTarget(N, N);
  renderer.setRenderTarget(rt);
  renderer.render(gs, cam);
  const px = new Uint8Array(N * N * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
  renderer.setRenderTarget(null);
  rt.dispose();
  gs.remove(boardObj);
  // World (x, z) -> luminance. Image row 0 is the bottom of the view, which
  // (camera up = -z) is z = +4, the white side.
  const lum = (x, z) => {
    const i = Math.min(N - 1, Math.max(0, Math.floor((x + 4) / 8 * N)));
    const j = Math.min(N - 1, Math.max(0, Math.floor((4 - z) / 8 * N)));
    const k = (j * N + i) * 4;
    return 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2];
  };
  // Square means (inner 60%) -> threshold between the two classes.
  const means = [];
  for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
    const [x, z] = squareToXZ(f, r);
    let s = 0, n = 0;
    for (let a = -0.3; a <= 0.3001; a += 0.1) for (let b = -0.3; b <= 0.3001; b += 0.1) { s += lum(x + a, z + b); n++; }
    means.push({ f, r, m: s / n, dark: (f + r) % 2 === 0 });
  }
  const darkMax = Math.max(...means.filter((q) => q.dark).map((q) => q.m));
  const lightMin = Math.min(...means.filter((q) => !q.dark).map((q) => q.m));
  check(P + 'parity', darkMax < lightMin, `a1 e casas escuras ≤ ${darkMax.toFixed(0)} < claras ≥ ${lightMin.toFixed(0)}`);
  const thr = (darkMax + lightMin) / 2;
  // Edges: walk along the middle of each rank / file and find where the class
  // flips; every flip must sit on an integer line (square border).
  const step = 1 / 64;
  let worst = 0;
  const flips = [];
  for (let line = 0; line < 8; line++) {
    const mid = line - 3.5;
    for (const axis of ['x', 'z']) {
      let prev = null;
      for (let u = -3.95; u <= 3.95; u += step) {
        const v = axis === 'x' ? lum(u, mid) : lum(mid, u);
        const cls = v > thr;
        if (prev !== null && cls !== prev) {
          const dev = Math.abs(u - step / 2 - Math.round(u - step / 2));
          flips.push(dev);
          worst = Math.max(worst, dev);
        }
        prev = cls;
      }
    }
  }
  // 16 lines x 7 inner borders = 112 flips when every square is uniform.
  T.boards[id] = { thr: Math.round(thr), flips: flips.length, worstEdge: +worst.toFixed(3) };
  check(P + 'grid', flips.length >= 112 && worst < 0.08,
    `${flips.length} trocas claro/escuro (esperado ≥ 112), maior desvio da linha ${worst.toFixed(3)} casa`);
}

function checkBoard(def, id) {
  const P = `board_${id}_`;
  const b = def.build(renderer);
  check(P + 'shape', def.id === id && b && b.object3d && b.object3d.isObject3D && b.group === b.object3d &&
    typeof b.setOrientation === 'function' && typeof b.dispose === 'function', 'build(renderer) -> {object3d, group, setOrientation, dispose}');
  // Top = highest point of the opaque board meshes (labels are an overlay).
  const box = new THREE.Box3();
  b.object3d.updateMatrixWorld(true);
  b.object3d.traverse((o) => {
    if (o.isMesh && !(o.material && o.material.transparent)) box.expandByObject(o);
  });
  check(P + 'top', Math.abs(box.max.y) < 0.005, `topo y=${box.max.y.toFixed(4)}`);
  check(P + 'covers', box.min.x <= -4 && box.max.x >= 4 && box.min.z <= -4 && box.max.z >= 4,
    `x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}, z ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}`);
  b.setOrientation('b');
  b.setOrientation('w');
  T.triangles['board_' + id] = trianglesOf(b.object3d);
  gridCheck(b.object3d, id);
  b.dispose();
}

// ---------------------------------------------------------------- Part C: the scene

let shown = null;          // {board, group, set ids}
const blobTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, map: blobTex, transparent: true, opacity: 0.72, depthWrite: false });
const blobGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

async function show(opts = {}) {
  const wId = opts.w || 'classico', bId = opts.b || wId, boardId = opts.board || 'madeira';
  orient = opts.orient === 'b' ? 'b' : 'w';
  const [ws, bs, bd] = await Promise.all([sets.load(wId), sets.load(bId), boards.load(boardId)]);
  if (shown) {
    scene.remove(shown.board.object3d, shown.group);
    shown.board.dispose();
  }
  const board = bd.build(renderer);
  board.setOrientation(orient);
  const group = new THREE.Group();
  const radius = {};
  const put = (set, type, color, f, r) => {
    const o = set.makePiece(type, color);
    const [x, z] = squareToXZ(f, r);
    o.position.set(x, 0, z);
    group.add(o);
    const k = set.id + type;
    if (!radius[k]) {
      const s = new THREE.Box3().setFromObject(set.makePiece(type, 'w')).getSize(new THREE.Vector3());
      radius[k] = Math.min(0.5, Math.max(0.22, 0.62 * Math.max(s.x, s.z)));
    }
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.position.set(x, 0.004, z);
    blob.scale.set(radius[k], 1, radius[k]);
    blob.renderOrder = 2;
    group.add(blob);
  };
  for (let f = 0; f < 8; f++) {
    put(ws, BACK_RANK[f], 'w', f, 0);
    put(ws, 'p', 'w', f, 1);
    put(bs, 'p', 'b', f, 6);
    put(bs, BACK_RANK[f], 'b', f, 7);
  }
  scene.add(board.object3d, group);
  shown = { board, group, w: wId, b: bId, boardId };
  placeLights();
  const dist = fitCamera();
  renderer.info.reset();
  renderer.render(scene, camera);
  T.render = {
    combo: `${wId}/${bId}/${boardId}/${orient}`,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    textures: renderer.info.memory.textures,
    geometries: renderer.info.memory.geometries,
    cameraDist: +dist.toFixed(2),
  };
  T.triangles.position32 = trianglesOf(group) - 32 * 2;   // minus the blob quads
  return T.render;
}

// Close inspection: the 6 types of one set in a column per colour (white at
// x<0 showing its back, black at x>0 facing the camera), game elevation.
async function lineup(opts = {}) {
  const set = await sets.load(opts.set || 'brinquedo');
  const bd = await boards.load(opts.board || 'madeira');
  orient = 'w';
  if (shown) { scene.remove(shown.board.object3d, shown.group); shown.board.dispose(); }
  const board = bd.build(renderer);
  const group = new THREE.Group();
  TYPES.forEach((t, i) => {
    for (const c of ['w', 'b']) {
      const o = set.makePiece(t, c);
      o.position.set(c === 'w' ? -0.55 : 0.55, 0, 2.8 - 1.15 * i);
      group.add(o);
    }
  });
  scene.add(board.object3d, group);
  shown = { board, group };
  placeLights();
  const e = THREE.MathUtils.degToRad(opts.elev || ELEV);
  const d = opts.dist || 11;
  camera.position.set(0, d * Math.sin(e), 0.2 + d * Math.cos(e));
  camera.lookAt(0, 0.5, 0.2);
  camera.updateMatrixWorld(true);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- main

async function main() {
  T.sets = {};
  T.boards = {};
  const runChecks = Q.get('checks') !== '0';
  if (runChecks) {
    const loaded = await registryLoads();
    await partA();
    checkSet(loaded.classico, 'classico');
    checkSet(loaded.brinquedo, 'brinquedo');
    checkBoard(loaded.madeira, 'madeira');
    checkBoard(loaded.marmore, 'marmore');
  }

  const setQ = Q.get('set');
  await show({ w: Q.get('w') || setQ || 'classico', b: Q.get('b') || setQ || Q.get('w') || 'classico', board: Q.get('board') || 'madeira', orient });

  T.look = (...a) => {
    if (a.length >= 3) {
      camera.position.set(a[0], a[1], a[2]);
      camera.lookAt(a[3] || 0, a[4] || 0, a[5] || 0);
    } else fitCamera();
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
  };
  T.show = show;
  T.lineup = lineup;
  T.gridCheck = (obj, id) => { gridCheck(obj, id); return T.checks['board_' + id + '_grid']; };

  T.ok = T.errors.length === 0;
  T.done = true;
  if (Q.get('hud') === '0') { hud.style.display = 'none'; return; }
  const kb = (b) => (b / 1024).toFixed(0) + ' KB';
  const fails = Object.entries(T.checks).filter(([, v]) => !v.ok).map(([k]) => k);
  hud.textContent =
    `assets ${T.ok ? 'OK' : 'ERRO'} · ${Object.keys(T.checks).length} checks` +
    (T.sizes.pieces ? ` · peças ${kb(T.sizes.pieces)} · mármore ${kb(T.sizes.board)}` : '') + '\n' +
    (T.sets.brinquedo ? `brinquedo tri/peça máx ${Math.max(...Object.values(T.sets.brinquedo).map((x) => x.tri))}` +
      ` · clássico moldes ${T.triangles.piecesTemplates}\n` : '') +
    `cena ${T.render.combo}: ${T.render.drawCalls} draw calls · ${T.render.triangles} tri · 32 peças ${T.triangles.position32} tri\n` +
    (fails.length ? '✗ ' + fails.join(' ✗ ') + '\n' + T.errors.join('\n') : 'todos os checks ✓');
}

main().catch((err) => {
  T.errors.push(String(err && (err.stack || err.message) || err));
  T.ok = false;
  T.done = true;
  hud.textContent = 'ERRO: ' + T.errors.join('\n');
  console.error(err);
});
