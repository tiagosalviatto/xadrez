// asset-test.js — bench for the sets and boards (dev only, ES module). F3, F5.
//
// F5: GENERIC. The sets come from the manifest (src/sets/manifest.js, through
// the registry: sets.list / sets.manifest); no set id is written here. Every
// set is checked against the conventions AND the technical budget of
// pipeline-sets/_config/orcamento-tecnico.md (read at run time and parsed by
// tools/orcamento.mjs, the same reader tools/prep-set.mjs uses: one source for
// the pipeline, the prep script and the bench). A new set shows up here by itself.
//
// Part A, the raw .glb files: every set of kind 'glb' in the manifest (12
//   template nodes p_w..k_b) and assets/tabuleiros/marmore-v1.glb (node "board"):
//   - the 12 names exist, each node has an identity transform;
//   - pivot at the base centre (bbox min y = 0, foot centred on x = z = 0);
//   - king 1.35 squares tall (the prep scripts' target); white knight looks to
//     -z, black to +z;
//   - board top at y = 0, centred, 8 squares fit inside it.
// Part B, the game's registry (src/sets/registry.js = ns.sets / ns.boards):
//   - lists = manifest, nothing downloaded at import, real progress,
//     idempotent load, error status + Portuguese message + retry (fetch made to
//     fail once), stalled download rejects instead of hanging (first glb set);
//   - per set: 12 pieces, base on y=0, foot centred, userData.height, heights
//     in order, knight facing, shared geometry/material between clones, the
//     motion profile the manifest asks for, particle kinds that exist, the 8
//     voices, and the budget (orc_<set>_<item>: triangles, vertices, KB,
//     material families, meshes per piece, foot, width, king height, pawn /
//     king, king / queen, move / capture / check / mate durations, particles,
//     sound lengths). An item between the meta and the teto (or above a meta
//     with no teto), or outside a shape rule of section 6, passes only with a
//     written reason in the manifest's `budget` field; above the teto / at the
//     bloqueio it fails;
//   - per board (Madeira, Mármore): build(renderer) shape, top at y=0, and the
//     8x8 grid seen from above (a1 dark, light/dark edges on the integer lines).
// Part C: one scene, initial position with the game's light v2 and blob
//   shadows, 393x852 portrait, camera 39° / FOV 32.
//   URL: ?set=<id> (both colours) or ?w=..&b=.., ?board=madeira|marmore,
//   ?orient=b (black's view), ?hud=0 (clean screenshot), ?checks=0 (skip A/B).
//   Console: __assetTest.show({w, b, board, orient}) re-lays the scene;
//   __assetTest.look(x, y, z, tx, ty, tz) moves the camera, look() restores it;
//   __assetTest.lineup({set}) the 6 types side by side.
// Result: window.__assetTest = {ok, done, sizes, triangles, errors, checks,
//   budget: {limits, sets: {<id>: {<item>: {value, level, reason?}}}}, ...}.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { sets, boards } from '../src/sets/registry.js?v=f4c';
import { loadGlb } from '../src/sets/classico.js?v=f4c';
import { profileOf, measureProfile } from '../src/view/motion.js?v=f4c';
import { kindNames } from '../src/view/fx.js?v=f4c';
import { parseBudget, levelOf, BUDGET_PATH } from '../tools/orcamento.mjs?v=f4c';

const T = window.__assetTest;
const hud = document.getElementById('hud');
const Q = new URLSearchParams(location.search);

const MANIFEST = sets.manifest;
const fullDef = (d) => sets.def(d.id);   // `base` resolved as the registry does
const GLB_SETS = MANIFEST.map(fullDef).filter((d) => d.kind === 'glb');
const BOARD_URL = '../assets/tabuleiros/marmore-v1.glb';
const BUDGET_URL = '../' + BUDGET_PATH;
const NAMES = ['p_w', 'n_w', 'b_w', 'r_w', 'q_w', 'k_w', 'p_b', 'n_b', 'b_b', 'r_b', 'q_b', 'k_b'];
const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const SOUNDS = ['land', 'capture', 'check', 'mate', 'turn', 'assemble', 'ready', 'ui'];
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const PER_SIDE = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const W = 393, H = 852;                 // portrait phone frame (CSS px)
const FOV = 32, ELEV = 39;              // as the game
const LIGHT = { env: 0.5, key: 2.6, fill: 0.45 };
const FIT_HALF = 4.2;                   // as the spike: 8 squares + a sliver of the frame
const FIT_NDC = 0.98;
const PIECE_TOP_FIT = 1.45;
const KING_PREP_H = 1.35;               // tools/prep-*.mjs target

// a1 = (-3.5, 0, +3.5); file f = 0..7 -> x, rank r = 0..7 -> z.
const squareToXZ = (f, r) => [f - 3.5, 3.5 - r];

function check(name, cond, detail) {
  T.checks[name] = { ok: !!cond, detail };
  if (!cond) T.errors.push(`check ${name} falhou: ${detail}`);
}

const fileName = (u) => String(u).replace(/[?#].*$/, '').replace(/^.*\//, '');

// ---------------------------------------------------------------- the budget (orcamento-tecnico.md)

let BUDGET = null;
// One budget item of one set -> a check. Passes at 'meta'; at 'teto' only with
// a reason in the manifest's `budget` field; fails above.
function budgetItem(def, key, value, level, detail) {
  const reason = def.budget && typeof def.budget[key] === 'string' && def.budget[key] ? def.budget[key] : null;
  // 'fora da regra' (section 6) also passes with a reason: a set made before
  // the rule (the Clássico's king / queen) is recorded, not silently accepted.
  const ok = level === 'meta' || level === 'ok' || ((level === 'teto' || level === 'fora da regra') && !!reason);
  T.budget.sets[def.id] = T.budget.sets[def.id] || {};
  T.budget.sets[def.id][key] = { value, level, ...(reason ? { reason } : {}) };
  check(`orc_${def.id}_${key}`, ok, `${detail} → ${level}${(level === 'teto' || level === 'fora da regra') && !reason ? ' sem justificativa no manifesto (budget.' + key + ')' : ''}${reason ? ' (justificado)' : ''}`);
}
function budgetNum(def, key, value, unit = '') {
  const L = BUDGET.limits[key];
  if (!L) { check(`orc_${def.id}_${key}`, false, 'linha do orçamento não encontrada'); return; }
  const lim = `meta ${L.meta ?? '-'}${L.teto !== null ? ' · teto ' + L.teto : ''}${L.bloqueio !== null ? ' · bloqueio > ' + L.bloqueio : ''}`;
  budgetItem(def, key, value, levelOf(value, L), `${value}${unit} (${lim})`);
}
function budgetRule(def, key, value, ok, rule) {
  budgetItem(def, key, value, ok ? 'ok' : 'fora da regra', `${value} (${rule})`);
}

async function loadBudget() {
  const res = await fetch(BUDGET_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${BUDGET_URL}: HTTP ${res.status}`);
  const b = parseBudget(await res.text());
  check('orcamento', b.problems.length === 0, b.problems.length ? 'linhas não encontradas: ' + b.problems.join('; ') : `${Object.keys(b.limits).length} linhas lidas de orcamento-tecnico.md`);
  return b;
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
  const files = [...new Set(GLB_SETS.map((d) => d.file))];
  const [bg, ...pgs] = await Promise.all([loadGlbRaw(BOARD_URL, 'board'), ...files.map((f) => loadGlbRaw('../' + f, f))]);
  T.loadMs = Math.round(performance.now() - t0);
  T.pivots = {};
  T.triangles.perTemplate = {};

  files.forEach((file, i) => {
    const pg = pgs[i];
    const P = 'glb_' + fileName(file).replace(/\.glb$/, '') + '_' + GLB_SETS.find((d) => d.file === file).id + '_';
    const tmpl = {};
    for (const n of NAMES) tmpl[n] = pg.scene.getObjectByName(n);
    const missing = NAMES.filter((n) => !tmpl[n]);
    // manifest `bytes` = the real size (the progress bar when the server hides
    // Content-Length; a stale number after re-running prep-set.mjs goes unseen otherwise).
    const declared = [...new Set(GLB_SETS.filter((d) => d.file === file).map((d) => d.bytes))];
    check(P + 'bytes', declared.length === 1 && declared[0] === T.sizes[file],
      `manifesto ${declared.join('/')} B · arquivo ${T.sizes[file]} B`);
    check(P + 'names', missing.length === 0, missing.length ? 'faltando ' + missing.join(',') : '12 nós');
    if (missing.length) return;
    check(P + 'identity', NAMES.every((n) => isIdentity(tmpl[n])), 'transform dos nós = identidade');
    const pivots = {};
    let pivotOk = true;
    for (const n of NAMES) {
      const m = measure(tmpl[n]);
      pivots[n] = { minY: +m.minY.toFixed(5), cx: +m.cx.toFixed(5), cz: +m.cz.toFixed(5), h: +m.h.toFixed(4) };
      if (Math.abs(m.minY) > 1e-3 || Math.hypot(m.cx, m.cz) > 1e-3) pivotOk = false;
    }
    T.pivots[file] = pivots;
    check(P + 'pivots', pivotOk, 'base em y=0 e pé centrado');
    check(P + 'kingHeight', Math.abs(pivots.k_w.h - KING_PREP_H) < 0.01 && Math.abs(pivots.k_b.h - KING_PREP_H) < 0.01, `rei ${pivots.k_w.h}/${pivots.k_b.h}`);
    const mzw = measure(tmpl.n_w).muzzleZ, mzb = measure(tmpl.n_b).muzzleZ;
    check(P + 'knightFacing', mzw < 0 && mzb > 0, `focinho branco z=${mzw.toFixed(3)} (quer <0), preto z=${mzb.toFixed(3)} (quer >0)`);
    T.triangles['templates:' + file] = trianglesOf(pg.scene);
    T.triangles.perTemplate[file] = Object.fromEntries(NAMES.map((n) => [n, trianglesOf(tmpl[n])]));
  });

  const boardNode = bg.scene.getObjectByName('board');
  check('boardNode', !!boardNode, 'nó "board"');
  const bb = new THREE.Box3().setFromObject(bg.scene);
  check('boardTop', Math.abs(bb.max.y) < 1e-3, `topo y=${bb.max.y.toFixed(4)}`);
  check('boardCentred', Math.abs(bb.min.x + bb.max.x) < 1e-3 && Math.abs(bb.min.z + bb.max.z) < 1e-3, 'centrado');
  check('boardFits8', bb.max.x >= 4 && bb.max.z >= 4, `meia largura ${bb.max.x.toFixed(4)}`);
  T.boardHalf = +bb.max.x.toFixed(4);
  T.triangles.board = trianglesOf(bg.scene);
}

// ---------------------------------------------------------------- Part B: registry

const glbFetches = (name) => performance.getEntriesByType('resource')
  .filter((e) => e.name.includes(name) && !e.name.includes('?bench'));

async function stallCheck(def) {
  const realFetch = window.fetch;
  const run = async (fake) => {
    window.fetch = fake;
    const t0 = performance.now();
    const prog = [];
    let msg = '';
    try {
      await Promise.race([
        loadGlb('../' + def.file + '?stall', def.bytes, (p) => prog.push(p), { stallMs: 300 }),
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
      { headers: { 'Content-Length': String(def.bytes) } })));
    const fetchHang = await run(() => new Promise(() => {}));
    return { body, fetch: fetchHang };
  } finally {
    window.fetch = realFetch;
  }
}

// Manifest entries: the fields the registry, audio.js and motion.js rely on.
function manifestShape() {
  const bad = [];
  const ids = new Set();
  for (const d0 of MANIFEST) {
    const d = fullDef(d0);
    const w = (m) => bad.push(`${d0.id}: ${m}`);
    if (!/^[a-z][a-z0-9_-]{0,15}$/.test(d0.id || '')) w('id inválido (src/room.js isSetId)');
    if (ids.has(d0.id)) w('id repetido');
    ids.add(d0.id);
    if (typeof d.name !== 'string' || !d.name || d.name !== d.name.toUpperCase()) w('name ausente ou fora de MAIÚSCULAS');
    if (d.kind !== 'glb' && d.kind !== 'procedural') w('kind deve ser glb ou procedural');
    if (d.kind === 'glb' && !(typeof d.file === 'string' && /\.glb$/.test(d.file) && d.bytes > 0)) w('glb sem file/bytes');
    if (d0.base && !MANIFEST.some((x) => x.id === d0.base)) w('base desconhecido: ' + d0.base);
    if (!d.motion) w('sem motion');
    if (!d.voice) w('sem voice');
    if (!d.credits) w('sem credits');
    if (!('ui' in d)) w('sem o campo ui (null enquanto não houver kit)');
  }
  return bad;
}

async function registryLoads() {
  const ids = MANIFEST.map((d) => d.id);
  check('setList', JSON.stringify(sets.list.map((s) => s.id)) === JSON.stringify(ids) &&
    sets.list.every((s, i) => s.name === MANIFEST[i].name) && sets.default === ids[0],
  JSON.stringify(sets.list) + ' = manifesto');
  const bad = manifestShape();
  check('manifestShape', bad.length === 0, bad.length ? bad.join('; ') : `${MANIFEST.length} entradas válidas`);
  check('boardList', JSON.stringify(boards.list.map((s) => s.id)) === '["madeira","marmore"]' &&
    boards.list[0].name === 'MADEIRA' && boards.list[1].name === 'MÁRMORE', JSON.stringify(boards.list));

  // Nothing downloaded just by importing the registry.
  const glbIdle = GLB_SETS.map((d) => [d.id, sets.status(d.id).state]);
  const files = [...new Set(GLB_SETS.map((d) => fileName(d.file)))];
  check('noBootDownload', glbIdle.every(([, s]) => s === 'idle') && boards.status('marmore').state === 'idle' &&
    files.every((f) => glbFetches(f).length === 0) && glbFetches('marmore-v1.glb').length === 0,
  `${glbIdle.map(([i, s]) => i + ' ' + s).join(', ')}, marmore ${boards.status('marmore').state}`);

  // Procedural entries are ready as soon as load() returns (no await).
  const procs = MANIFEST.filter((d) => fullDef(d).kind === 'procedural').map((d) => d.id);
  const before = procs.map((id) => sets.status(id).state);
  for (const id of procs) sets.load(id);
  boards.load('madeira');
  check('proceduralSync', before.every((s) => s === 'idle') && procs.every((id) => !!sets.get(id) && sets.status(id).state === 'ready') &&
    !!boards.get('madeira'), `${procs.map((id, i) => id + ' ' + before[i] + ' -> ' + sets.status(id).state).join(', ')}, madeira ${boards.status('madeira').state}`);

  // Unknown id.
  let unk = '';
  try { await sets.load('xyz'); } catch (e) { unk = e.message; }
  check('unknownId', /desconhecido/.test(unk) && sets.status('xyz').state === 'error', unk || 'não rejeitou');

  const first = GLB_SETS[0];
  const loaded = {};
  if (first) {
    const fname = fileName(first.file);
    // Error path: the first download fails (fetch rejected), status becomes
    // 'error' with a Portuguese message, and the next load retries.
    const realFetch = window.fetch;
    window.fetch = (url, opts) => (String(url).includes(fname) && !String(url).includes('?bench')
      ? Promise.reject(new TypeError('Failed to fetch')) : realFetch(url, opts));
    let errMsg = '';
    try { await sets.load(first.id); } catch (e) { errMsg = e.message; }
    window.fetch = realFetch;
    const stErr = sets.status(first.id);
    check('errorStatus', stErr.state === 'error' && /conexão/.test(stErr.error || '') && /Não foi possível carregar/.test(errMsg),
      `${first.id}: status ${stErr.state} "${stErr.error}" · rejeição "${errMsg}"`);

    // Stalled download: headers arrive, then no byte ever (phone switching
    // networks). With stallMs = 300 it must reject with "a conexão parou"
    // instead of hanging, both when the body stalls and when fetch itself
    // never answers (15 s cap: timers run late while the bench is busy).
    T.stall = await stallCheck(first);
    check('stallBody', T.stall.body.ok, T.stall.body.detail);
    check('stallFetch', T.stall.fetch.ok, T.stall.fetch.detail);

    // Real loads, with progress.
    const prog = { set: [], marmore: [] };
    const t0 = performance.now();
    const p1 = sets.load(first.id, (p) => prog.set.push(p));
    const p2 = sets.load(first.id);
    const loadingSt = sets.status(first.id).state;
    const pM = boards.load('marmore', (p) => prog.marmore.push(p));
    const [c1, c2] = await Promise.all([p1, p2, pM]);
    T.registryLoadMs = Math.round(performance.now() - t0);
    const c3 = await sets.load(first.id);
    T.progress = prog;
    check('idempotent', p1 === p2 && c1 === c2 && c2 === c3 && sets.get(first.id) === c1 &&
      (procs.length === 0 || sets.load(procs[0]) instanceof Promise) && glbFetches(fname).length === 1,
    `${first.id}: mesma promessa ${p1 === p2}, mesmo objeto ${c1 === c3}, downloads ${glbFetches(fname).length}`);
    const mono = (a) => a.every((x, i) => i === 0 || x >= a[i - 1]);
    check('progress', loadingSt === 'loading' && mono(prog.set) && prog.set.at(-1) === 100 &&
      mono(prog.marmore) && prog.marmore.at(-1) === 100 && sets.status(first.id).pct === 100 &&
      sets.status(first.id).state === 'ready',
    `${first.id} [${prog.set.join(',')}] marmore [${prog.marmore.join(',')}]`);
  }
  // Every set, every board.
  for (const d of MANIFEST) loaded[d.id] = await sets.load(d.id);
  const res = (n) => { const e = glbFetches(n)[0]; return e ? e.decodedBodySize || e.encodedBodySize || 0 : 0; };
  for (const f of files) T.sizes['registry:' + f] = res(f);
  T.sizes.registryBoard = res('marmore-v1.glb');
  return { sets: loaded, madeira: await boards.load('madeira'), marmore: await boards.load('marmore') };
}

// Material "family" = what decides the shader program: type + maps + flags.
function familyOf(m) {
  const maps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'].filter((k) => !!m[k]);
  return [m.type, maps.join('+'), m.vertexColors ? 'vc' : '', m.transparent ? 'tr' : '', m.alphaTest ? 'at' : '', m.side].join('/');
}

function checkSet(set, def) {
  const id = def.id;
  const P = `set_${id}_`;
  check(P + 'shape', set && set.id === id && set.name === def.name && typeof set.makePiece === 'function' && typeof set.dispose === 'function',
    `id ${set && set.id}, nome ${set && set.name}`);
  const info = {};
  let baseOk = true, footOk = true, hOk = true;
  const bad = [];
  const mats = new Set();
  let meshesMax = 0;
  for (const c of ['w', 'b']) {
    for (const t of TYPES) {
      const o = set.makePiece(t, c);
      const m = measure(o);
      const tri = trianglesOf(o);
      let meshes = 0, verts = 0;
      o.traverse((x) => {
        if (!x.isMesh) return;
        meshes++;
        verts += x.geometry.attributes.position.count;
        for (const mm of [].concat(x.material)) mats.add(mm);
      });
      meshesMax = Math.max(meshesMax, meshes);
      // foot diameter: the lowest 3% of the height (as measure()).
      const vs = worldVerts(o);
      const fb = new THREE.Box3();
      for (const v of vs) if (v.y <= m.minY + 0.03 * m.h) fb.expandByPoint(v);
      const foot = Math.max(fb.max.x - fb.min.x, fb.max.z - fb.min.z);
      info[t + c] = { h: r3(m.h), minY: r3(m.minY), cx: r3(m.cx), cz: r3(m.cz), w: r3(m.width), foot: r3(foot), tri, verts, uh: o.userData.height };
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

  // Motion: the profile the manifest asks for, its particles exist.
  const prof = profileOf(set);
  const want = typeof def.motion === 'string' ? def.motion : (def.motion && (def.motion.id || (def.motion.base || 'peso') + '*'));
  const kinds = new Set(kindNames());
  const used = [];
  for (const ev of Object.keys(prof.params)) {
    for (const v of Object.values(prof.params[ev])) if (v && typeof v === 'object' && typeof v.kind === 'string') used.push(ev + ':' + v.kind);
  }
  check(P + 'motion', prof.id === want || (typeof def.motion === 'object' && prof.id === (def.motion.base || 'peso')),
    `perfil ${prof.id} (manifesto: ${JSON.stringify(def.motion)}${def.particles ? ' + partículas' : ''})`);
  const unknown = used.filter((u) => !kinds.has(u.split(':')[1]));
  check(P + 'particles', unknown.length === 0, unknown.length ? 'tipos inexistentes em fx.js: ' + unknown.join(', ') : used.join(' '));
  // Voice: the 8 names, each a ZzFX vector (<= 21 numbers).
  const v = def.voice || {};
  const badV = SOUNDS.filter((n) => !(Array.isArray(v[n]) && v[n].length > 0 && v[n].length <= 21 && v[n].every((x) => typeof x === 'number' && isFinite(x))));
  check(P + 'voice', badV.length === 0, badV.length ? 'sons faltando ou inválidos: ' + badV.join(', ') : '8 sons');

  // ---- budget (orcamento-tecnico.md)
  const per = (t) => Math.max(info[t + 'w'].tri, info[t + 'b'].tri);
  budgetNum(def, 'pawnTriangles', per('p'));
  budgetNum(def, 'otherTriangles', Math.max(...TYPES.filter((t) => t !== 'p').map(per)), ` (${TYPES.filter((t) => t !== 'p').map((t) => t + ' ' + per(t)).join(', ')})`);
  let tri32 = 0;
  for (const c of ['w', 'b']) for (const t of TYPES) tri32 += PER_SIDE[t] * info[t + c].tri;
  budgetNum(def, 'triangles32', tri32);
  budgetNum(def, 'vertices', Math.max(...Object.values(info).map((x) => x.verts)));
  if (def.kind === 'glb') budgetNum(def, 'glbBytes', T.sizes[def.file] || 0, ' B');
  const fams = new Set([...mats].map(familyOf));
  budgetNum(def, 'materialFamilies', fams.size, ` (${mats.size} materiais: ${[...fams].join(' | ')})`);
  const tex = new Set();
  for (const m of mats) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) if (m[k]) tex.add(m[k]);
  const texMax = Math.max(0, ...[...tex].map((t) => (t.image ? Math.max(t.image.width || 0, t.image.height || 0) : 0)));
  budgetNum(def, 'textures', tex.size, ` (maior ${texMax} px)`);
  if (texMax > 512) budgetItem(def, 'texturePx', texMax, 'bloqueio', `textura de ${texMax} px nas peças (> 512)`);
  budgetNum(def, 'meshesPerPiece', meshesMax);
  const L = BUDGET.limits;
  const footMax = Math.max(...Object.values(info).map((x) => x.foot));
  budgetRule(def, 'footDiameter', r3(footMax), footMax <= L.footDiameter.max + 0.005, `diâmetro do pé ≤ ${L.footDiameter.max}`);
  const wMax = Math.max(...Object.values(info).map((x) => x.w));
  const wWho = Object.entries(info).find(([, x]) => x.w === wMax)[0];
  budgetRule(def, 'maxWidth', wMax, wMax <= L.maxWidth.max + 0.005, `largura máxima ≤ ${L.maxWidth.max} (maior: ${wWho})`);
  const kh = h('k');
  budgetRule(def, 'kingHeight', kh, kh >= L.kingHeight.min && kh <= L.kingHeight.max, `rei entre ${L.kingHeight.min} e ${L.kingHeight.max}`);
  budgetRule(def, 'pawnRatio', r3(h('p') / kh), h('p') <= L.pawnRatio.max * kh + 1e-9, `peão ≤ ${L.pawnRatio.max} × rei`);
  budgetRule(def, 'kingQueen', r3(kh / h('q')), kh >= L.kingQueen.min * h('q') - 1e-9, `rei ≥ ${L.kingQueen.min} × dama`);
  const mp = measureProfile(prof);
  T.motion = T.motion || {};
  T.motion[id] = mp;
  budgetNum(def, 'moveMs', mp.move, ' ms');
  budgetNum(def, 'captureMs', mp.moveCapture, ' ms (lance + captura da vítima)');
  budgetNum(def, 'checkMs', mp.check, ' ms');
  budgetNum(def, 'mateMs', mp.mate, ' ms');
  budgetNum(def, 'particles', mp.particles);
  // Sounds: 8 names; length = attack + decay + sustain + release + delay (s).
  const len = (p) => (p[3] || 0) + (p[18] || 0) + (p[4] || 0) + (p[5] ?? 0.1) + (p[16] || 0);
  const SL = L.soundLength;
  const lens = Object.fromEntries(SOUNDS.filter((n) => Array.isArray(v[n])).map((n) => [n, +len(v[n]).toFixed(3)]));
  const over = Object.entries(lens).filter(([n, s]) => SL.meta[n] !== undefined && s > SL.meta[n]);
  const blocked = Object.entries(lens).filter(([, s]) => SL.bloqueio !== null && s > SL.bloqueio);
  budgetItem(def, 'soundLength', lens, blocked.length ? 'bloqueio' : over.length ? 'teto' : 'meta',
    `${Object.entries(lens).map(([n, s]) => n + ' ' + s + ' s').join(', ')}${over.length ? ' · acima da meta: ' + over.map(([n]) => n).join(', ') : ''}`);
  budgetRule(def, 'soundCount', SOUNDS.length - badV.length, badV.length === 0, '8 nomes');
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
  const wId = opts.w || sets.default, bId = opts.b || wId, boardId = opts.board || 'madeira';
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
  const set = await sets.load(opts.set || sets.list[sets.list.length - 1].id);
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
  T.budget = { limits: null, sets: {} };
  T.manifest = MANIFEST.map((d) => d.id);
  const runChecks = Q.get('checks') !== '0';
  if (runChecks) {
    BUDGET = await loadBudget();
    T.budget.limits = BUDGET.limits;
    const loaded = await registryLoads();
    await partA();
    for (const d of MANIFEST) checkSet(loaded.sets[d.id], fullDef(d));
    checkBoard(loaded.madeira, 'madeira');
    checkBoard(loaded.marmore, 'marmore');
  }

  const setQ = Q.get('set');
  await show({ w: Q.get('w') || setQ || sets.default, b: Q.get('b') || setQ || Q.get('w') || sets.default, board: Q.get('board') || 'madeira', orient });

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
  const setLines = Object.keys(T.sets).map((id) => {
    const b = T.budget.sets[id] || {};
    const teto = Object.entries(b).filter(([, x]) => x.level === 'teto').map(([k]) => k);
    return `${id}: tri/peça máx ${Math.max(...Object.values(T.sets[id]).map((x) => x.tri))} · 32 peças ${b.triangles32 ? b.triangles32.value : '?'}` +
      (b.glbBytes ? ` · ${kb(b.glbBytes.value)}` : '') + (teto.length ? ` · no teto: ${teto.join(', ')}` : '');
  });
  hud.textContent =
    `assets ${T.ok ? 'OK' : 'ERRO'} · ${Object.keys(T.checks).length} checks · sets do manifesto: ${T.manifest.join(', ')}` +
    (T.sizes.board ? ` · mármore ${kb(T.sizes.board)}` : '') + '\n' +
    (setLines.length ? setLines.join('\n') + '\n' : '') +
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
