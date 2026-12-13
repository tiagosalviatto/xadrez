// view3d.js — the 3D chess VIEW (ES module). Contract items 3 and 4 (F1), F3.
//
// The view is only a view: the truth is the UCI move list held by ns.rules /
// ns.match. No dependency on rules or network. Every repositioning without
// animation goes through ONE function (rebuildPieces): setPosition, setSets,
// the WebGL context restore and dispose/mount all use it.
//
//   import { view3d } from './view/view3d.js?v=f3a';   // also default export
//   await view3d.mount(canvas);
//   view3d.setSets({ w: setObj, b: setObj });           // ns.sets.load(...) results
//   view3d.setBoard(boardDef);                          // ns.boards.load(...) result
//   view3d.setOrientation('w');
//   view3d.setPosition(game.pieces());
//   await view3d.animateMove(info);                     // MoveInfo of ns.rules
//   view3d.playCheck('e8'); view3d.playMate('e8', 'w'); view3d.playAssembly();
//   const off = view3d.onFx((e) => audio.play(e.type, e.set));
//
// Pieces: SetObj.makePiece(type, color), base at y=0. Each piece is
// root (moves on x/z) > body (lift, hop, squash, lean, tip over) > set object
// (vis: the turn pulse hops this one, so it never fights the lift).
//
// F1b: the camera belongs to the player (camera.js: presets PADRÃO / DE CIMA /
// BAIXA, 2-finger gestures from gestures.js, remembered in localStorage),
// taps resolve "target first" in screen px (pick.js), projectSquare() and
// pickCheck() expose the tap mapping, playTurnPulse() is the SUA VEZ wave.
//
// F3: one set per colour (setSets) and a swappable board (setBoard). The
// animation style comes from the set of the piece that moves (motion.js:
// 'peso' / 'elastico'); a captured piece goes in the style of ITS set; check
// and mate in the style of the king's set. Particles and the check glow are
// fx.js (one Points + one disc). onFx() reports 'lift', 'land', 'capture',
// 'check', 'mate', 'assemble', 'assembled' at the instant they happen in the
// picture (sound and vibration in sync). setSpeed(0.5) = "rápida".
// Everything is still render-on-demand: frames only while a job, a tween, a
// particle or a gesture is alive.

import * as THREE from 'three';
import { createBrinquedoSet } from '../sets/brinquedo.js?v=f3a';
import { createStage, CAMERA } from './scene.js?v=f3a';
import { createBoard, createHighlights, squareToXZ, xzToSquare, isSquare, FILES } from './board.js?v=f3a';
import { createPicker, TARGET_MIN_PX, TARGET_K } from './pick.js?v=f3a';
import { createAnimator, ease } from './anim.js?v=f3a';
import { createTilt } from './tilt.js?v=f3a';
import { PRESETS, PRESET_ORDER, LIMITS, presetState, loadState, saveState, normAz } from './camera.js?v=f3a';
import { createGestures } from './gestures.js?v=f3a';
import { profileOf, setTip } from './motion.js?v=f3a';
import { createFx } from './fx.js?v=f3a';

const LIFT = 0.12;             // selected piece rises this much
const LIFT_MS = 120;
const ROOK_DELAY_MS = 120;     // castling: the rook starts after the king
const STALL_MS = 1500;         // jobs pending and no frame for this long = rAF stalled: land them
const CAM_MS = 400;            // preset / reset transition
const SNAP_MS = 180;           // azimuth snap / zoom recentre after a gesture
const SAVE_MS = 350;           // wheel zoom: settle + save after this pause
const PULSE_SPREAD_MS = 450;   // turn pulse: the farthest piece starts this late
const PULSE_MS = 380;          // turn pulse: one piece's glow + hop
const PULSE_HOP = 0.06;        // squares
const PULSE_WATCHDOG_MS = 2500;
const ASSEMBLY_MS = 2200;      // ceremony default (contract: <= 2500)
const ASSEMBLY_MAX_MS = 2500;
const ASSEMBLY_REDUCED_MS = 200;
const ASSEMBLE_EVENT_GAP = 70; // ms between two 'assemble' events (sound would be noise)
const TINT = {                 // material variants (shared clones, one per level)
  gold: { levels: 8, color: 0xffd27a, max: 0.85 },
  red: { levels: 8, color: 0xff2414, max: 0.6 },    // the disc at the base carries most of the red
  fade: { levels: 12 },
};
const SKIP_PRIO = { assembled: 5, mate: 4, check: 3, capture: 2 };   // the one event a skip still fires
const MAX_PIECES = 48;         // shadow instances (32 + room for promotions in flight)
const BLOB_OPACITY = 0.72;
const TYPES = 'pnbrqk';

const reducedMotion = typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- state

let canvasEl = null;
let mountPromise = null;
let stage = null;
let animator = null;           // move / check / mate / ceremony jobs (cancelled by setPosition)
let camAnim = null;            // camera transitions (never touched by setPosition)
let pulse = null;              // turn pulse
let particles = null;          // fx.js (lives in the world; rebuilt with it)
let gestures = null;
let picker = null;
let world = null;              // {board, hl, piecesGroup, shadows}
let pending = [];              // logical position while there is no world
const bySquare = new Map();    // square -> record (logical, final position)
const live = new Set();        // records currently in the scene
let nextId = 1;
let orientation = 'w';
let visible = true;
let highlights = { selected: null, targets: [], lastMove: null, check: null };
let pendingInsets = null;      // kept so a re-mount keeps the UI bars
const tapFns = new Set();
const viewFns = new Set();
const fxFns = new Set();
let viewDirty = false;
let lastViewKey = '';
let camTween = null;
let saveTimer = 0;
let settleTimer = 0;
let camState = loadState() || presetState('padrao');   // survives dispose/re-mount
const listeners = [];          // [target, type, fn, opts] for dispose
let sets = { w: null, b: null };  // SetObj per colour (null = default until mount)
let fallbackSet = null;
let boardDef = null;           // BoardDef (null = Madeira)
let speed = 1;
let matePose = null;           // {square, color, pose}: the mated king stays down across rebuilds
let assembling = 0;            // ceremony jobs pending (a tap anywhere skips them)
let lastFrameAt = 0;
let lastQueueAt = 0;
let stallTimer = 0;
let lastAssembleEv = -1e9;
let perf = null;               // _debug frame-time recorder
let debugClock = null;         // _debug.clock(ms): animations follow this instead of rAF time

function on(target, type, fn, opts) {
  target.addEventListener(type, fn, opts);
  listeners.push([target, type, fn, opts]);
}

const requestRender = () => { if (stage) stage.requestRender(); };

// ---------------------------------------------------------------- sets and boards

const isSetObj = (s) => !!(s && typeof s.makePiece === 'function');

// Brinquedo from the registry when it is already there (same geometry as the
// lobby), else our own copy. Its motion is 'elastico' either way.
function defaultSet() {
  try {
    const reg = window.Xadrez && window.Xadrez.sets;
    const s = reg && typeof reg.get === 'function' ? reg.get('brinquedo') : null;
    if (isSetObj(s)) return s;
  } catch (err) { /* registry not there: fall back */ }
  if (!fallbackSet) fallbackSet = { motion: 'elastico', ...createBrinquedoSet(THREE) };
  if (!fallbackSet.motion) fallbackSet.motion = 'elastico';
  return fallbackSet;
}

function setFor(color) {
  if (!sets.w) sets.w = defaultSet();
  if (!sets.b) sets.b = defaultSet();
  return color === 'b' ? sets.b : sets.w;
}

const defaultBoard = Object.freeze({ id: 'madeira', name: 'MADEIRA', build: (renderer) => createBoard(renderer) });

// Size facts per set and type: blob radius, foot radius (tipping pivot), height.
const metricsCache = new WeakMap();   // set -> {type: {radius, baseR, height}}
function metricsFor(set, type) {
  let m = metricsCache.get(set);
  if (!m) { m = {}; metricsCache.set(set, m); }
  if (m[type]) return m[type];
  const obj = set.makePiece(type, 'w');
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  const wide = Math.max(size.x, size.z);
  const h = (obj.userData && obj.userData.height) || size.y || 1;
  m[type] = {
    radius: Math.min(0.5, Math.max(0.22, 0.62 * wide)),
    baseR: Math.min(0.38, Math.max(0.12, 0.45 * wide)),
    height: h,
  };
  return m[type];
}

// ---------------------------------------------------------------- input normalisation

function normPieces(pieces) {
  const out = [];
  const seen = new Set();
  for (const p of Array.isArray(pieces) ? pieces : []) {
    if (!p || !isSquare(p.square) || !TYPES.includes(p.type) || (p.color !== 'w' && p.color !== 'b')) {
      console.warn('[view3d] peça inválida ignorada:', p);
      continue;
    }
    if (seen.has(p.square)) { console.warn('[view3d] casa repetida ignorada:', p.square); continue; }
    seen.add(p.square);
    out.push({ square: p.square, type: p.type, color: p.color });
  }
  return out;
}

function normHighlights(h) {
  h = h || {};
  const sq = (s) => (isSquare(s) ? s : null);
  const targets = [];
  for (const t of Array.isArray(h.targets) ? h.targets : []) {
    const s = t && sq(t.sq || t.to);
    if (s) targets.push({ sq: s, capture: !!t.capture });
  }
  const lm = h.lastMove && sq(h.lastMove.from) && sq(h.lastMove.to)
    ? { from: h.lastMove.from, to: h.lastMove.to } : null;
  return { selected: sq(h.selected), targets, lastMove: lm, check: sq(h.check) };
}

const listKey = (list) => list.map((p) => p.square + p.color + p.type).sort().join(' ');

// Logical-only move (no world yet): keeps `pending` right for the mount.
function applyToList(list, info) {
  const at = (s) => list.findIndex((p) => p.square === s);
  const drop = (s) => { const i = at(s); if (i >= 0) list.splice(i, 1); };
  const i = at(info.from);
  if (i < 0) return false;
  const mover = list[i];
  if (info.captured && isSquare(info.captured.square)) drop(info.captured.square);
  drop(info.to);
  mover.square = info.to;
  if (info.promotion) mover.type = info.promotion;
  if (info.castle) {
    const r = at(info.castle.rookFrom);
    if (r >= 0) list[r].square = info.castle.rookTo;
  }
  return true;
}

// ---------------------------------------------------------------- pieces

function makeRecord(type, color, square) {
  const set = setFor(color);
  const vis = set.makePiece(type, color);
  const body = new THREE.Group();
  body.add(vis);
  const root = new THREE.Group();
  root.add(body);
  const meshes = [];
  vis.traverse((o) => { if (o.isMesh) meshes.push({ mesh: o, base: o.material }); });
  const m = metricsFor(set, type);
  const rec = {
    id: nextId++, type, color, square, root, body, vis, meshes, set,
    tintKey: '', fadeAmt: 0, pose: null,
    liftTarget: 0, liftTween: null, anim: 0, dying: false,
    radius: m.radius, baseR: m.baseR, height: m.height,
  };
  root.userData.rec = rec;
  const p = squareToXZ(square);
  root.position.set(p.x, 0, p.z);
  return rec;
}

function addRecord(rec) {
  world.piecesGroup.add(rec.root);
  live.add(rec);
}

function removeRecord(rec) {
  rec.removed = true;
  if (rec.liftTween) { rec.liftTween.cancel(); rec.liftTween = null; }
  if (rec.root.parent) rec.root.parent.remove(rec.root);
  live.delete(rec);
}

// The mated king lying down (motion.js tip pose). Kept in matePose so a
// rebuild of the SAME position (context restore, setSets) keeps it down.
function setPose(rec, pose) {
  rec.pose = pose || null;
  if (pose) {
    setTip(rec.body, pose.dx, pose.dz, pose.ang, pose.r);
    matePose = { square: rec.square, color: rec.color, pose: { ...pose } };
  } else if (matePose && matePose.square === rec.square) {
    matePose = null;
  }
}

// THE single repositioning path (no animation). keepPose: the same position
// redrawn (context restore, setSets): the mated king stays down.
function rebuildPieces(list, keepPose = false) {
  if (animator) animator.cancel();
  if (pulse) pulse.skip();   // pulse: restores materials on the old records, resolves
  if (particles) particles.clear();
  assembling = 0;
  resetBoardPose();
  for (const rec of Array.from(live)) removeRecord(rec);
  bySquare.clear();
  for (const p of list) {
    const rec = makeRecord(p.type, p.color, p.square);
    bySquare.set(p.square, rec);
    addRecord(rec);
  }
  if (!keepPose) matePose = null;
  if (matePose) {
    const k = bySquare.get(matePose.square);
    if (k && k.type === 'k' && k.color === matePose.color) setPose(k, matePose.pose);
    else matePose = null;
  }
  applyLifts(true);
  updateShadows();
  requestRender();
}

function currentList() {
  if (!world) return pending.map((p) => ({ ...p }));
  const out = [];
  for (const [square, rec] of bySquare) out.push({ square, type: rec.type, color: rec.color });
  return out;
}

// Selected piece up, every other one down. Pieces in an animation get their
// target applied when it ends; a mated king stays where it fell.
function applyLifts(instant) {
  for (const rec of live) {
    if (rec.pose) continue;
    const want = (!rec.dying && rec.square && rec.square === highlights.selected) ? LIFT : 0;
    // NaN forces a re-evaluation when the move ends (the arc lands at y=0,
    // so a piece selected during its own flight must rise again afterwards).
    if (rec.anim > 0) { rec.liftTarget = NaN; continue; }
    if (!instant && want === rec.liftTarget) continue;   // already there or on its way
    rec.liftTarget = want;
    if (rec.liftTween) { rec.liftTween.cancel(); rec.liftTween = null; }
    const y0 = rec.body.position.y;
    if (instant || reducedMotion || Math.abs(y0 - want) < 1e-4) {
      rec.body.position.y = want;
      continue;
    }
    rec.liftTween = animator.tween(LIFT_MS, (e) => {
      rec.body.position.y = y0 + (want - y0) * e;
    });
  }
  requestRender();
}

// ---------------------------------------------------------------- material tints

// Shared clones of the set's materials, one per (kind, level), so a piece can
// glow or fade without owning materials: 'gold' / 'red' only change the
// emissive uniform (same shader program as the base); 'fade' is transparent
// (one more program per material family, compiled ahead by prewarm()).
// The clones are ours (disposed when their set goes away); the bases never.
const tintCache = new Map();   // base material -> {gold: [], red: [], fade: []}
function tintMaterial(base, kind, level) {
  let entry = tintCache.get(base);
  if (!entry) { entry = {}; tintCache.set(base, entry); }
  let arr = entry[kind];
  if (!arr) {
    arr = [];
    const cfg = TINT[kind];
    for (let i = 1; i <= cfg.levels; i++) {
      const m = base.clone();
      if (kind === 'fade') {
        m.transparent = true;
        m.opacity = (base.opacity == null ? 1 : base.opacity) * (1 - i / cfg.levels);
        m.depthWrite = false;
      } else if (m.emissive) {
        m.emissive.setHex(cfg.color);
        m.emissiveIntensity = cfg.max * i / cfg.levels;
      }
      m.name = (base.name || 'mat') + '-' + kind + i;
      arr.push(m);
    }
    entry[kind] = arr;
  }
  return arr[level - 1];
}

function setTint(rec, kind, amount) {
  const cfg = TINT[kind];
  if (!cfg) return;
  const a = Math.max(0, Math.min(1, amount || 0));
  const level = Math.round(a * cfg.levels);
  if (kind === 'fade') rec.fadeAmt = a;
  const key = level ? kind + level : '';
  if (key === rec.tintKey) return;
  // A fade never goes back to a glow halfway (the victim stays faded).
  rec.tintKey = key;
  for (const m of rec.meshes) {
    if (!level || Array.isArray(m.base)) { m.mesh.material = m.base; continue; }
    m.mesh.material = tintMaterial(m.base, kind, level);
  }
}

// Turn pulse glow (gold). Pieces in a check / mate animation keep their red.
function setGlow(rec, amount) {
  if (rec.anim > 0 && rec.tintKey && rec.tintKey[0] === 'r') return;
  setTint(rec, 'gold', amount);
}

// Drops the clones of materials no live piece uses any more (after setSets).
function pruneTints() {
  const used = new Set();
  for (const rec of live) for (const m of rec.meshes) used.add(m.base);
  for (const [base, entry] of tintCache) {
    if (used.has(base)) continue;
    for (const k in entry) for (const m of entry[k]) m.dispose();
    tintCache.delete(base);
    // Disposing the clones may free the fade program: if this set comes back
    // (lobby carousel CLÁSSICO -> BRINQUEDO -> CLÁSSICO) prewarm() must compile
    // it again, or the first capture compiles it on its first frame (a hitch).
    warmed.delete(base);
  }
}

// Compiles, ahead of time, the shader programs an animation would otherwise
// compile on its first frame (a visible hitch on a phone): the transparent
// variant of each piece material (captures fade) and the particles.
let warmed = new WeakSet();
function prewarm() {
  if (!stage || !world || stage.lost || !stage.scene) return;
  const scene = stage.scene;
  const tmp = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.001, 0.001, 0.001);
  for (const rec of live) {
    for (const m of rec.meshes) {
      if (Array.isArray(m.base) || warmed.has(m.base)) continue;
      warmed.add(m.base);
      const mesh = new THREE.Mesh(geo, tintMaterial(m.base, 'fade', 6));
      mesh.position.set(0, -40, 0);
      tmp.add(mesh);
    }
  }
  // Sets that can upload their textures ahead (Clássico: SetObj.prepare).
  for (const s of [sets.w, sets.b]) {
    if (s && typeof s.prepare === 'function' && !warmed.has(s)) {
      warmed.add(s);
      try { s.prepare(stage.renderer); } catch (err) { console.warn('[view3d] prepare do set:', err); }
    }
  }
  const discWas = particles ? particles.disc.visible : false;
  const ptsWas = particles ? particles.points.visible : false;
  if (particles) { particles.disc.visible = true; particles.points.visible = true; }
  scene.add(tmp);
  // compile(), never compileAsync(): with KHR_parallel_shader_compile the
  // driver already builds the programs in the background after compile()
  // (three only waits for them at their first draw). compileAsync() adds a
  // 10 ms poll that reads properties.get(material).currentProgram.isReady()
  // and throws an uncaught TypeError when one of those materials is
  // disposed before it is ready (the lobby does setSets + setBoard in one
  // tick: the old board's materials, and pruneTints' clones, go away).
  try {
    stage.renderer.compile(scene, stage.camera);
  } catch (err) {
    console.warn('[view3d] prewarm:', err);
  }
  scene.remove(tmp);
  if (particles) { particles.disc.visible = discWas; particles.points.visible = ptsWas; }
  geo.dispose();
}

// ---------------------------------------------------------------- blob shadows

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

// One InstancedMesh for every blob; per-instance colour .r is the opacity
// factor, so the shadow fades and shrinks as the piece rises.
function makeShadows() {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x000000, map: radialTexture(), transparent: true, opacity: BLOB_OPACITY, depthWrite: false,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n#if defined( USE_COLOR )\n\tdiffuseColor.a *= vColor.r;\n#endif',
    );
  };
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat, MAX_PIECES);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < MAX_PIECES; i++) mesh.setColorAt(i, white);
  mesh.count = 0;
  return mesh;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _col = new THREE.Color();

function updateShadows() {
  if (!world) return;
  const sh = world.shadows;
  const by = world.boardY || 0;
  let i = 0;
  for (const rec of live) {
    if (i >= MAX_PIECES) break;
    const y = Math.max(0, rec.body.position.y - (rec.pose ? rec.pose.r : 0));
    const k = 1 / (1 + 0.9 * y);
    const s = Math.max(0, Math.min(rec.body.scale.x, rec.body.scale.z));
    const r = rec.radius * k * Math.min(1, s);
    _pos.set(rec.root.position.x + rec.body.position.x, 0.004 + by, rec.root.position.z + rec.body.position.z);
    _scl.set(r, 1, r);
    sh.setMatrixAt(i, _m.compose(_pos, _q, _scl));
    const a = k * k * Math.min(1, s) * (1 - rec.fadeAmt) * (world.boardVis == null ? 1 : world.boardVis);
    sh.setColorAt(i, _col.setRGB(a, a, a));
    i++;
  }
  sh.count = i;
  sh.instanceMatrix.needsUpdate = true;
  if (sh.instanceColor) sh.instanceColor.needsUpdate = true;
}

// ---------------------------------------------------------------- world

function boardObject(b) { return b && (b.object3d || b.group) || null; }

function buildBoard() {
  const def = boardDef || defaultBoard;
  let b = null;
  try {
    b = def.build(stage.renderer);
  } catch (err) {
    console.error('[view3d] tabuleiro ' + (def.id || '?') + ' falhou; usando Madeira:', err);
  }
  if (!boardObject(b)) b = createBoard(stage.renderer);
  if (typeof b.setOrientation === 'function') b.setOrientation(orientation);
  return b;
}

function buildWorld() {
  const scene = stage.buildScene();
  const board = buildBoard();
  const hl = createHighlights();
  hl.set(highlights);
  const piecesGroup = new THREE.Group();
  piecesGroup.name = 'pieces';
  const shadows = makeShadows();
  particles = createFx(() => (stage ? stage.renderer.domElement.height : 0));
  particles.setSpeed(speed);
  scene.add(boardObject(board), hl.group, piecesGroup, shadows, particles.group);
  world = { board, hl, piecesGroup, shadows, boardY: 0, boardVis: null };
}

function disposeBoard(b) {
  const obj = boardObject(b);
  if (obj && obj.parent) obj.parent.remove(obj);
  try { if (b && typeof b.dispose === 'function') b.dispose(); } catch (err) { console.warn('[view3d] dispose do tabuleiro:', err); }
}

function disposeWorld() {
  if (!world) return;
  disposeBoard(world.board);
  world.hl.dispose();
  world.shadows.geometry.dispose();
  world.shadows.material.map.dispose();
  world.shadows.material.dispose();
  world.shadows.dispose();
  if (particles) particles.dispose();
  particles = null;
  world = null;
}

// The ceremony moves/scales the board; a cancel must not leave it there.
function resetBoardPose() {
  if (!world) return;
  const obj = boardObject(world.board);
  if (obj) { obj.position.set(0, 0, 0); obj.scale.set(1, 1, 1); obj.rotation.set(0, 0, 0); }
  world.boardY = 0;
  world.boardVis = null;
  if (canvasEl && canvasEl.style.opacity !== '') canvasEl.style.opacity = '';
}

// ---------------------------------------------------------------- fx events

function onFx(fn) {
  if (typeof fn !== 'function') return () => {};
  fxFns.add(fn);
  return () => fxFns.delete(fn);
}

// {type, set, square, color} (+ winner on 'mate', skipped: true when it
// fires because the animation was skipped).
function emit(type, rec, extra, skipped) {
  if (type === 'assemble') {
    const now = performance.now();
    if (now - lastAssembleEv < ASSEMBLE_EVENT_GAP) return;
    lastAssembleEv = now;
  }
  if (!fxFns.size) return;
  let square = null;
  if (rec) square = xzToSquare(rec.root.position.x, rec.root.position.z);
  const ev = {
    type,
    set: rec && rec.set ? rec.set.id || null : (sets.w && sets.w.id) || null,
    square,
    color: rec ? rec.color : null,
  };
  if (extra) Object.assign(ev, extra);
  if (skipped) ev.skipped = true;
  for (const fn of Array.from(fxFns)) {
    try { fn(ev); } catch (err) { console.error('[view3d] onFx:', err); }
  }
}

// The context motion.js profiles push their tracks through (see motion.js).
function makeCtx(tracks) {
  return {
    reduced: reducedMotion,
    push(at, dur, fn) { tracks.push({ at, dur, fn }); },
    ev(at, type, rec, extra) {
      tracks.push({ at, dur: 0, event: true, skipPrio: SKIP_PRIO[type] || 0, fn: (p, skipped) => emit(type, rec, extra, skipped) });
    },
    burst(at, kind, x, y, z, n) {
      tracks.push({ at, dur: 0, event: true, skipPrio: 0, fn: (p, skipped) => {
        if (!skipped && particles && visible) particles.burst(kind, x, y + (world ? world.boardY : 0), z, n);
      } });
    },
    tint: setTint,
    disc(rec, amount) {
      if (!particles) return;
      if (!rec || !(amount > 0)) { particles.setDisc(0, 0, 0); return; }
      particles.setDisc(rec.root.position.x, rec.root.position.z, amount, Math.max(0.45, 1.9 * rec.baseR));
    },
    remove(rec) { if (rec.root.parent || live.has(rec)) removeRecord(rec); },
    add(rec) { if (!rec.root.parent && !rec.removed && world) addRecord(rec); },
    pose(rec, p) { if (!rec.removed) setPose(rec, p); },
  };
}

// Some WebViews (and background panes) stop rAF without setting
// document.hidden; a job promise must never hang the caller. While jobs are
// pending, no frame for STALL_MS = land everything (final state, promises true).
function armStallGuard() {
  lastQueueAt = performance.now();
  if (stallTimer) return;
  stallTimer = setInterval(() => {
    if (!animator || !animator.busy()) { clearInterval(stallTimer); stallTimer = 0; return; }
    if (debugClock === null && performance.now() - Math.max(lastFrameAt, lastQueueAt) > STALL_MS) {
      console.warn('[view3d] sem quadros com animação pendente: pulando para o fim');
      skipAnimation();
    }
  }, 400);
}

// Common tail of every job: a hidden view gets no frames, so land it now.
function started(done) {
  if (!visible || document.hidden || (stage && stage.lost)) animator.skip();
  else armStallGuard();
  return done;
}

// ---------------------------------------------------------------- move animation (item 4)

function animateMove(info) {
  if (!info || !isSquare(info.from) || !isSquare(info.to)) {
    console.warn('[view3d] animateMove: MoveInfo inválido', info);
    return Promise.resolve(false);
  }
  if (!world) {
    // No scene yet: the logical position is updated and shown at mount.
    const ok = applyToList(pending, info);
    if (!ok) console.warn('[view3d] animateMove sem peça em', info.from);
    return Promise.resolve(ok);
  }
  const mover = bySquare.get(info.from);
  if (!mover) {
    console.warn('[view3d] animateMove: nenhuma peça em ' + info.from + ' (use setPosition para ressincronizar)');
    return Promise.resolve(false);
  }
  if (matePose) matePose = null;   // the game goes on: nobody is lying down any more

  // 1) Logical state goes final NOW (picking, highlights and queued moves see it).
  const victims = [];
  const vsq = info.captured && isSquare(info.captured.square) ? info.captured.square : null;
  if (vsq && bySquare.get(vsq) && bySquare.get(vsq) !== mover) { victims.push(bySquare.get(vsq)); bySquare.delete(vsq); }
  const occ = bySquare.get(info.to);
  if (occ && occ !== mover) { victims.push(occ); bySquare.delete(info.to); }   // defensive
  bySquare.delete(info.from);

  let rook = null, rookFrom = null, rookTo = null;
  if (info.castle && isSquare(info.castle.rookFrom) && isSquare(info.castle.rookTo)) {
    rook = bySquare.get(info.castle.rookFrom) || null;
    if (rook) {
      rookFrom = info.castle.rookFrom;
      rookTo = info.castle.rookTo;
      bySquare.delete(rookFrom);
      bySquare.set(rookTo, rook);
      rook.square = rookTo;
    }
  }

  let promoted = null;
  if (info.promotion && TYPES.includes(info.promotion)) {
    promoted = makeRecord(info.promotion, mover.color, info.to);
    promoted.body.scale.setScalar(0.0001);
    bySquare.set(info.to, promoted);
    mover.dying = true;
    mover.square = null;
  } else {
    bySquare.set(info.to, mover);
    mover.square = info.to;
  }
  for (const v of victims) { v.dying = true; v.square = null; }

  for (const r of [mover, rook]) {
    if (!r) continue;
    r.anim++;
    if (r.liftTween) { r.liftTween.cancel(); r.liftTween = null; }
  }
  applyLifts(false);

  // 2) Visual timeline, built when this job starts (after earlier ones).
  const from = squareToXZ(info.from), to = squareToXZ(info.to);
  const done = animator.enqueue(() => {
    const tracks = [];
    const C = makeCtx(tracks);
    const prof = profileOf(mover.set);
    const mv = prof.move(C, mover, from, to, 0, { capture: victims.length > 0 });
    if (rook) profileOf(rook.set).move(C, rook, squareToXZ(rookFrom), squareToXZ(rookTo), reducedMotion ? 0 : ROOK_DELAY_MS, {});
    for (const victim of victims) {
      if (victim.removed) continue;
      profileOf(victim.set).capture(C, victim, mv.land, to.x - from.x, to.z - from.z);
    }
    if (promoted && !promoted.removed) prof.promote(C, mover, promoted, mv.land);
    return {
      tracks,
      onEnd() {
        for (const r of [mover, rook]) if (r) r.anim = Math.max(0, r.anim - 1);
        applyLifts(false);
        updateShadows();
      },
    };
  });
  return started(done);
}

// The king in check: sways (peso) or jumps and shakes (elastico), red glow.
// Queued after any move still playing; <= 700 ms.
function playCheck(kingSquare) {
  return playKing(kingSquare, (prof, C, k) => prof.check(C, k, 0));
}

// The mated king falls (slowly / spinning with confetti) and stays down.
// 'mate' fires when it hits the board. <= 1500 ms.
function playMate(kingSquare, winnerColor) {
  const winner = winnerColor === 'w' || winnerColor === 'b' ? winnerColor : null;
  return playKing(kingSquare, (prof, C, k) => prof.mate(C, k, 0, winner));
}

function playKing(sq, plan) {
  if (!world || !animator) return Promise.resolve(false);
  const k = isSquare(sq) ? bySquare.get(sq) : null;
  if (!k || k.type !== 'k') {
    console.warn('[view3d] sem rei em', sq);
    return Promise.resolve(false);
  }
  k.anim++;
  if (k.liftTween) { k.liftTween.cancel(); k.liftTween = null; }
  const done = animator.enqueue(() => {
    const tracks = [];
    if (!k.removed && !k.dying) plan(profileOf(k.set), makeCtx(tracks), k);
    return {
      tracks,
      onEnd() {
        k.anim = Math.max(0, k.anim - 1);
        applyLifts(false);
        updateShadows();
      },
    };
  });
  return started(done);
}

// The connection ceremony: the board rises and the pieces drop onto their
// squares in a wave (back ranks first, then the pawns; centre files first),
// each in the style of its set. <= 2500 ms, a tap anywhere or skipAnimation()
// ends it, prefers-reduced-motion = a 200 ms fade. Works with whatever
// position, sets and board are shown. 'assemble' per piece (throttled) and
// 'assembled' once at the end (also when skipped).
const WAVE_RANKS = [1, 8, 2, 7, 3, 6, 4, 5];
function playAssembly(opts = {}) {
  if (!world || !animator) return Promise.resolve(false);
  skipAnimation();                 // anything still playing lands first
  const total = Math.max(600, Math.min(ASSEMBLY_MAX_MS, Number(opts && opts.ms) || ASSEMBLY_MS));
  const recs = Array.from(bySquare.values()).filter((r) => !r.dying && !r.removed);
  matePose = null;                 // everybody stands up for the ceremony
  for (const r of recs) {
    if (r.pose) { r.pose = null; r.body.position.set(0, 0, 0); r.body.quaternion.identity(); }
    r.anim++;
    if (r.liftTween) { r.liftTween.cancel(); r.liftTween = null; }
  }
  assembling++;
  const done = animator.enqueue(() => {
    const tracks = [];
    const C = makeCtx(tracks);
    const setId = (sets.w && sets.w.id) || null;
    if (reducedMotion) {
      C.ev(0, 'assemble', null, { set: setId });
      C.push(0, ASSEMBLY_REDUCED_MS, (p) => { if (canvasEl) canvasEl.style.opacity = p >= 1 ? '' : String(p.toFixed(3)); });
      C.ev(ASSEMBLY_REDUCED_MS, 'assembled', null, { set: setId });
      return { tracks, onEnd: endAssembly };
    }
    // Start state: board small and below, every piece hidden.
    for (const r of recs) { r.body.scale.setScalar(0.0001); r.body.position.set(0, 0, 0); r.body.quaternion.identity(); }
    const B = Math.min(520, 0.22 * total);
    const boardAnim = (p) => {
      const obj = world && boardObject(world.board);
      if (!obj) return;
      if (p >= 1) { obj.position.y = 0; obj.scale.set(1, 1, 1); obj.rotation.y = 0; world.boardY = 0; world.boardVis = null; return; }
      const e = ease.outBack(p, 1.4);
      const s = Math.max(0.001, 0.55 + 0.45 * e);
      obj.scale.set(s, s, s);
      obj.position.y = world.boardY = -1.4 * (1 - ease.outCubic(p));
      obj.rotation.y = -0.35 * (1 - ease.outCubic(p));
      world.boardVis = ease.outQuad(p);
    };
    boardAnim(0);
    C.ev(0, 'assemble', null, { set: setId });
    C.push(0, B, boardAnim);
    // Rows of the wave, in WAVE_RANKS order among the ranks that have pieces.
    const rows = WAVE_RANKS.filter((rk) => recs.some((r) => +r.square[1] === rk));
    const PIECE_MS = 700;           // longest per-piece animation (elastico)
    const start = B * 0.75;
    const rowGap = rows.length ? Math.max(60, (total - start - PIECE_MS) / rows.length) : 0;
    const fileGap = rowGap * 0.28;
    let end = B;
    for (const r of recs) {
      const row = rows.indexOf(+r.square[1]);
      const f = r.square.charCodeAt(0) - 97;
      const step = Math.floor(Math.abs(f - 3.5));        // 0 (d, e) .. 3 (a, h)
      const at = start + row * rowGap + step * fileGap;
      end = Math.max(end, profileOf(r.set).assemble(C, r, at));
    }
    C.ev(end, 'assembled', null, { set: setId });
    return { tracks, onEnd: endAssembly };
  });
  function endAssembly() {
    assembling = Math.max(0, assembling - 1);
    for (const r of recs) r.anim = Math.max(0, r.anim - 1);
    resetBoardPose();
    applyLifts(false);
    updateShadows();
  }
  return started(done);
}

function skipAnimation() {
  if (animator) animator.skip();
  if (pulse) pulse.skip();
  if (particles) particles.clear();
  updateShadows();
  requestRender();
}

// 1 = normal, 0.5 = "rápida" (F4). Applies to jobs that start after the call.
function setSpeed(k) {
  const v = Number(k);
  speed = isFinite(v) && v > 0 ? Math.min(3, Math.max(0.1, v)) : 1;
  if (animator) animator.setSpeed(speed);
  if (particles) particles.setSpeed(speed);
  return speed;
}

// ---------------------------------------------------------------- frame loop

function onFrame(now) {
  if (debugClock !== null) now = debugClock;
  const t = performance.now();
  if (perf) {
    if (perf.prev > 0) perf.intervals.push(now - perf.prev);
    perf.prev = now;
  }
  lastFrameAt = t;
  const more = animator.step(now);
  const camMore = camAnim ? camAnim.step(now) : false;
  const pulseMore = pulse ? pulse.step(now) : false;
  const fxMore = particles ? particles.step(now) : false;
  updateShadows();
  if (viewDirty) emitView();
  if (perf) perf.cpu.push(performance.now() - t);
  return more || camMore || pulseMore || fxMore;
}

// ---------------------------------------------------------------- turn pulse (B)

// The wave over the player's pieces when the turn becomes theirs: each piece
// glows and hops 0.06 square, delayed by its distance to the king. < 1 s,
// never blocks taps, skipAnimation() ends it, reduced motion = one glow.
function playTurnPulse(color) {
  if (color !== 'w' && color !== 'b') return Promise.resolve(false);
  if (!world || !pulse) return Promise.resolve(false);
  pulse.skip();   // one pulse at a time
  const recs = [];
  for (const rec of bySquare.values()) if (rec.color === color && !rec.dying) recs.push(rec);
  if (!recs.length) return Promise.resolve(true);
  const king = recs.find((r) => r.type === 'k');
  const k = king ? squareToXZ(king.square) : { x: 0, z: 0 };
  // Distances NOW: the builder below runs on a later frame, when a move that
  // started in between may already have cleared rec.square (a captured piece).
  const dists = recs.map((r) => { const p = squareToXZ(r.square); return Math.hypot(p.x - k.x, p.z - k.z); });
  const maxD = Math.max(1, ...dists);
  const done = pulse.enqueue(() => {
    const tracks = recs.map((rec, i) => ({
      at: reducedMotion ? 0 : dists[i] / maxD * PULSE_SPREAD_MS,
      dur: reducedMotion ? PULSE_MS * 1.5 : PULSE_MS,
      fn: (p) => {
        if (rec.dying || rec.removed) { rec.vis.position.y = 0; return; }   // captured meanwhile: its fade owns the material
        if (p >= 1) { setGlow(rec, 0); rec.vis.position.y = 0; return; }
        const w = Math.sin(Math.PI * p);
        setGlow(rec, w);
        rec.vis.position.y = reducedMotion ? 0 : PULSE_HOP * Math.sin(Math.PI * Math.min(1, p * 1.25));
      },
    }));
    return { tracks };
  });
  if (!visible || document.hidden) pulse.skip();
  const guard = setTimeout(() => { if (pulse) pulse.skip(); }, PULSE_WATCHDOG_MS);
  done.then(() => clearTimeout(guard));
  return done;
}

// ---------------------------------------------------------------- camera (A)

function rig() { return stage && stage.rig; }

function viewInfo() {
  const r = rig();
  const s = r ? r.state : camState;
  return {
    preset: s.preset,
    elev: Math.round(s.elev * 10) / 10,
    zoom: Math.round(s.zoom * 100) / 100,
    az: Math.round(normAz(s.az) * 10) / 10,
    custom: r ? r.isCustom() : false,
  };
}

function emitView() {
  viewDirty = false;
  const info = viewInfo();
  const key = `${info.preset}|${info.elev}|${info.zoom}|${info.az}|${info.custom}`;
  if (key === lastViewKey) return;
  lastViewKey = key;
  for (const fn of Array.from(viewFns)) {
    try { fn(info); } catch (err) { console.error('[view3d] onViewChange:', err); }
  }
}

function onViewChange(fn) {
  if (typeof fn !== 'function') return () => {};
  viewFns.add(fn);
  try { fn(viewInfo()); } catch (err) { console.error('[view3d] onViewChange:', err); }
  return () => viewFns.delete(fn);
}

function camChanged() {
  const r = rig();
  if (r) camState = r.get();
  viewDirty = true;
  if (stage) stage.updateCamera();
}

// Saves THIS state (a snapshot), not whatever camState is when the timer
// fires: during a 400 ms preset transition camChanged() keeps overwriting
// camState with the in-between pose, and saving that would bring the next
// session back at a half-way elevation ("DE CIMA*" at 60 deg).
function saveSoon(s = camState) {
  const snap = { ...s };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveState(snap), 120);
}

function stopCamTween() {
  if (camTween) { camTween.cancel(); camTween = null; }
}

// Animated (or instant) move of the camera state to `to` (partial state).
function animateCam(to, ms) {
  const r = rig();
  stopCamTween();
  if (!r) { camState = { ...camState, ...to }; saveSoon(); return Promise.resolve(true); }
  const from = r.get();
  const target = { ...from, ...to };
  const dAz = normAz(target.az - from.az);
  const lerp = (e) => ({
    preset: target.preset,
    elev: from.elev + (target.elev - from.elev) * e,
    az: from.az + dAz * e,
    zoom: from.zoom + (target.zoom - from.zoom) * e,
    tx: from.tx + (target.tx - from.tx) * e,
    tz: from.tz + (target.tz - from.tz) * e,
  });
  camState = { ...target };
  saveSoon(target);
  if (!ms || reducedMotion || !camAnim || !visible || document.hidden) {
    r.set(lerp(1));
    camChanged();
    return Promise.resolve(true);
  }
  const tw = camAnim.tween(ms, (e) => { r.set(lerp(e)); camChanged(); }, ease.inOutCubic);
  camTween = tw;
  return tw.promise.then((ok) => { if (camTween === tw) camTween = null; return ok; });
}

function setPreset(name, animate = true) {
  if (!PRESETS[name]) { console.warn('[view3d] setPreset: preset desconhecido', name); return Promise.resolve(false); }
  return animateCam(presetState(name), animate ? CAM_MS : 0);
}

// The preset last asked for. camState, not the rig: the rig only takes the
// new preset on the transition's first frame (two quick VISÃO taps, or a
// WebView that stalls rAF, would read the old one).
function getPreset() { return camState.preset; }

function resetView(animate = true) { return setPreset(getPreset(), animate); }

// After a gesture: snap to the player's side if close, recentre near 1x, save.
function settleCamera() {
  const r = rig();
  if (!r) return;
  const s = r.get();
  const to = {};
  if (s.az !== 0 && Math.abs(normAz(s.az)) < LIMITS.SNAP_AZ) to.az = 0;
  if (s.zoom !== 1 && s.zoom < LIMITS.RECENTER_ZOOM) { to.zoom = 1; to.tx = 0; to.tz = 0; }
  if (Object.keys(to).length) animateCam(to, SNAP_MS);
  else { camState = s; saveSoon(s); }
}

function clientToCanvas(x, y) {
  const rc = canvasEl.getBoundingClientRect();
  return { x: x - rc.left, y: y - rc.top };
}

// Pinch zoom of the current 2-finger gesture, NOT clamped. The rig clamps to
// 1..3, so feeding it the increments directly made a ratchet at 1x: fingers
// that came 5% closer while twisting did nothing (already at 1x) and coming
// back apart zoomed in, so a pure twist ended at ~1.08x and stayed there
// (F1b end-to-end test). The rig now follows clamp(gestureZoom).
let gestureZoom = null;

const gestureCb = {
  onTap(x, y) { handleTap(x, y); },
  onGestureStart() {
    stopCamTween();
    clearTimeout(settleTimer);
    const r = rig();
    gestureZoom = r ? r.state.zoom : null;
  },
  onGesture(inc) {
    const r = rig();
    if (!r) return;
    r.orbit(inc.dAz, inc.dElev);
    if (inc.zoom !== 1) {
      if (gestureZoom === null) gestureZoom = r.state.zoom;
      gestureZoom *= inc.zoom;
      const want = Math.min(LIMITS.MAX_ZOOM, Math.max(LIMITS.MIN_ZOOM, gestureZoom));
      const p = clientToCanvas(inc.cx, inc.cy);
      if (Math.abs(want / r.state.zoom - 1) > 1e-6) r.zoomAt(want / r.state.zoom, p.x, p.y);
    }
    camChanged();
  },
  onGestureEnd() { gestureZoom = null; settleCamera(); },
  onDoubleTap2() { resetView(true); },
  onWheel(factor, x, y) {
    const r = rig();
    if (!r) return;
    stopCamTween();
    const p = clientToCanvas(x, y);
    r.zoomAt(factor, p.x, p.y);
    camChanged();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settleCamera, SAVE_MS);
  },
};

function isGesturing() { return !!(gestures && gestures.isGesturing()); }

// ---------------------------------------------------------------- input

function currentTargets() { return highlights.targets.map((t) => t.sq); }

function handleTap(clientX, clientY) {
  if (!world || !stage || stage.lost || !picker) return;
  const r = picker.pick(clientX, clientY, world.piecesGroup, currentTargets(), highlights.selected);
  const ev = { square: r.square, pieceSquare: r.pieceSquare, client: r.client, target: r.target, pieces: r.pieces };
  for (const fn of Array.from(tapFns)) {
    try { fn(ev); } catch (err) { console.error('[view3d] onTap:', err); }
  }
}

// Square -> {x, y, w, h}: centre and approximate size on screen, client CSS
// px, with the current camera. null if not mounted or not a square.
function projectSquare(sq) {
  return picker && isSquare(sq) ? picker.projectSquare(sq) : null;
}

// Any finger on the screen freezes the parallax (a tap never changes square).
const activePointers = new Set();
function onAnyDown(e) {
  activePointers.add(e.pointerId);
  tiltCtl.setFrozen(true);
  // The ceremony is skippable by a touch anywhere (lobby buttons included).
  if (assembling > 0) skipAnimation();
}
function onAnyUp(e) {
  activePointers.delete(e.pointerId);
  if (!activePointers.size) tiltCtl.setFrozen(false);
}

function onVisibility() {
  if (!document.hidden) return;
  // Hidden tab: rAF stops, so finish animations now (their promises resolve).
  skipAnimation();
  if (camAnim) camAnim.skip();
  // A pointerup lost while hidden would leave the parallax frozen for good.
  unfreezeAll();
}
function unfreezeAll() {
  activePointers.clear();
  if (gestures) gestures.reset();
  tiltCtl.setFrozen(false);
}

// iOS Safari can leave the page scrolled after the name keyboard closes; the
// board canvas is position:fixed and a scrolled layout viewport is one of the
// suspects of bug C1 (taps landing on the neighbour square). Nothing on the
// game screen scrolls, so put it back at 0,0 whenever the board shows.
function unscroll() {
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- tap self-test (C)

const CHECK_VIEWPORTS = [[393, 852], [390, 664], [430, 932]];
const CHECK_CAMS = [
  { name: 'padrao', st: presetState('padrao') },
  { name: 'cima', st: presetState('cima') },
  { name: 'baixa', st: presetState('baixa') },
  { name: 'padrao zoom2', st: { ...presetState('padrao'), zoom: 2, tx: -1.5, tz: -1.5 } },
  { name: 'padrao giro90', st: { ...presetState('padrao'), az: 90 } },
  { name: 'cima zoom2 giro90', st: { ...presetState('cima'), zoom: 2, az: 90, tx: 1.5, tz: 1 } },
  { name: 'baixa zoom3 giro-135', st: { ...presetState('baixa'), zoom: 3, az: -135, tx: 2.5, tz: -2.5 } },
];

// Where the page and the canvas are, for the iPhone (bug C1 hypothesis a).
function envReport() {
  const rc = canvasEl ? canvasEl.getBoundingClientRect() : null;
  const vv = window.visualViewport;
  const r1 = (v) => Math.round(v * 10) / 10;
  const env = {
    ua: navigator.userAgent,
    dpr: window.devicePixelRatio,
    inner: [window.innerWidth, window.innerHeight],
    client: canvasEl ? [canvasEl.clientWidth, canvasEl.clientHeight] : null,
    rect: rc ? [r1(rc.left), r1(rc.top), r1(rc.width), r1(rc.height)] : null,
    buffer: stage ? [stage.renderer.domElement.width, stage.renderer.domElement.height] : null,
    vv: vv ? { w: r1(vv.width), h: r1(vv.height), top: r1(vv.offsetTop), left: r1(vv.offsetLeft), pageTop: r1(vv.pageTop), scale: vv.scale } : null,
    scroll: [window.scrollX, window.scrollY],
    insets: stage ? { ...stage.view.insets } : null,
    offY: stage ? r1(stage.view.offY) : null,
  };
  const warn = [];
  if (rc && (Math.abs(rc.left) > 0.5 || Math.abs(rc.top) > 0.5)) warn.push('canvas fora de 0,0');
  if (rc && (Math.abs(rc.width - window.innerWidth) > 1 || Math.abs(rc.height - window.innerHeight) > 1)) warn.push('canvas != innerWidth/innerHeight');
  if (vv && (Math.abs(vv.offsetTop) > 0.5 || Math.abs(vv.offsetLeft) > 0.5)) warn.push('visualViewport deslocado');
  if (vv && Math.abs(vv.scale - 1) > 0.01) warn.push('página com zoom ' + vv.scale);
  if (window.scrollX || window.scrollY) warn.push('página rolada');
  if (rc && env.buffer && Math.abs(env.buffer[0] / env.buffer[1] - rc.width / rc.height) > 0.01) warn.push('aspecto do buffer != aspecto do canvas');
  // The 64-square check maps projection and tap through the SAME camera and
  // rect, so it cannot see a camera sized from another measurement; this can.
  if (rc && stage && (Math.abs(stage.view.W - rc.width) > 0.5 || Math.abs(stage.view.H - rc.height) > 0.5)) warn.push('câmera medida ' + r1(stage.view.W) + 'x' + r1(stage.view.H) + ' != canvas');
  if (rc && stage && rc.height && Math.abs(stage.camera.aspect - rc.width / rc.height) > 0.001) warn.push('aspecto da câmera != aspecto do canvas');
  env.warnings = warn;
  return env;
}

// For each of the 64 squares: project its centre, pick at that point, and
// check the board-plane square (and the target-first resolution) is the same
// square. Runs over presets, zoom, rotation and phone-sized canvases, then
// puts everything back. Synchronous; nothing is rendered meanwhile.
function pickCheck(opts = {}) {
  if (!stage || !picker || !canvasEl) return { errors: -1, checked: 0, details: ['vista não montada'] };
  const viewports = opts.viewports || (opts.current ? [null] : [null, ...CHECK_VIEWPORTS]);
  const cams = opts.cams || CHECK_CAMS;
  const r = stage.rig;
  const saved = r.get();
  const st = canvasEl.style;
  const savedStyle = { width: st.width, height: st.height, right: st.right, bottom: st.bottom };
  let checked = 0, errors = 0, offscreen = 0;
  const details = [];
  const runs = [];
  const env = envReport();
  try {
    for (const vp of viewports) {
      if (vp) {
        st.right = 'auto'; st.bottom = 'auto';
        st.width = vp[0] + 'px'; st.height = vp[1] + 'px';
      } else {
        st.width = savedStyle.width; st.height = savedStyle.height;
        st.right = savedStyle.right; st.bottom = savedStyle.bottom;
      }
      stage.fit();
      const rc = picker.rect();
      for (const cam of cams) {
        r.set(cam.st);
        r.apply();
        let runErr = 0, runOff = 0, minH = Infinity;
        for (const f of FILES) for (let rank = 1; rank <= 8; rank++) {
          const sq = f + rank;
          const p = picker.projectSquare(sq, rc);
          checked++;
          if (!p) { errors++; runErr++; details.push(`${cam.name} ${vp ? vp.join('x') : 'atual'} ${sq}: sem projeção`); continue; }
          const inside = p.x >= rc.left && p.x <= rc.right && p.y >= rc.top && p.y <= rc.bottom;
          if (!inside) { offscreen++; runOff++; } else minH = Math.min(minH, p.h);
          const got = picker.planeSquare(p.x, p.y, rc);
          // Target first: this square and its neighbours all marked.
          const f0 = f.charCodeAt(0);
          const near = [sq];
          for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            const n = String.fromCharCode(f0 + df) + (rank + dr);
            if (isSquare(n)) near.push(n);
          }
          const tgt = picker.targetAt(p.x, p.y, near, rc);
          if (got !== sq || tgt !== sq) {
            errors++; runErr++;
            if (details.length < 40) details.push(`${cam.name} ${vp ? vp.join('x') : 'atual'} ${sq}: plano=${got} alvo=${tgt} @${Math.round(p.x)},${Math.round(p.y)}`);
          }
        }
        runs.push({ viewport: vp ? vp.join('x') : `atual ${Math.round(rc.width)}x${Math.round(rc.height)}`, cam: cam.name, errors: runErr, offscreen: runOff, minSquareH: isFinite(minH) ? Math.round(minH * 10) / 10 : null });
      }
    }
  } finally {
    st.width = savedStyle.width; st.height = savedStyle.height;
    st.right = savedStyle.right; st.bottom = savedStyle.bottom;
    r.set(saved);
    stage.fit();
    camChanged();
  }
  return { errors, checked, offscreen, details, runs, env, targetReach: { minPx: TARGET_MIN_PX, k: TARGET_K } };
}

// ---------------------------------------------------------------- tilt

const tiltCtl = createTilt({
  onChange(yaw, pitch) { if (stage) stage.setTilt(yaw, pitch); },
});

const tilt = {
  enable() { tiltCtl.enable(); },             // SYNCHRONOUS: call inside the click handler
  disable() { tiltCtl.disable(); },
  recalibrate() { tiltCtl.recalibrate(); },
  state() { return tiltCtl.getState(); },
};

// ---------------------------------------------------------------- public API

function mount(canvas) {
  if (mountPromise && canvas === canvasEl) return mountPromise;
  if (mountPromise) dispose();
  canvasEl = canvas;
  mountPromise = new Promise((resolve) => {
    // The sets (shared geometries/materials) survive dispose/re-mount.
    setFor('w');
    animator = createAnimator(requestRender);
    animator.setSpeed(speed);
    camAnim = createAnimator(requestRender);
    pulse = createAnimator(requestRender);
    stage = createStage(canvas, {
      onFrame,
      onCameraChange() { viewDirty = true; },
      // Lost in the middle of an animation: land everything (promises true),
      // the restore below redraws the final position.
      onContextLost() { skipAnimation(); },
      onContextRestored() {
        const list = currentList();
        disposeWorld();
        buildWorld();
        warmed = new WeakSet();
        rebuildPieces(list, true);
        prewarm();
      },
    });
    picker = createPicker(stage.camera, canvas);
    stage.rig.set(camState);
    if (pendingInsets) stage.setInsets(pendingInsets);
    stage.setOrientation(orientation);
    buildWorld();
    rebuildPieces(pending, true);
    pending = [];
    warmed = new WeakSet();   // a new renderer: nothing is compiled / uploaded in it yet
    gestures = createGestures(canvas, gestureCb);
    on(window, 'pointerdown', onAnyDown, true);
    on(window, 'pointerup', onAnyUp, true);
    on(window, 'pointercancel', onAnyUp, true);
    on(window, 'blur', unfreezeAll);
    on(document, 'visibilitychange', onVisibility);
    stage.setVisible(visible);
    stage.fit();
    prewarm();
    resolve();
  });
  // A WebGL failure becomes a rejected promise, and mount() can be retried.
  // A failure after the stage exists (e.g. in buildWorld) must not leave its
  // resize/context listeners behind: dispose() tears down whatever was made.
  mountPromise.catch(() => { dispose(); });
  return mountPromise;
}

// {w: SetObj, b: SetObj} (either may be omitted = keep). Rebuilds the pieces
// on the current position without animating; a move still flying lands first
// (its promise resolves true). The mated king stays down.
function setSets(s) {
  const w = s && isSetObj(s.w) ? s.w : null;
  const b = s && isSetObj(s.b) ? s.b : null;
  if (s && ((s.w && !w) || (s.b && !b))) console.warn('[view3d] setSets: SetObj inválido ignorado', s);
  const nw = w || sets.w, nb = b || sets.b;
  if (nw === sets.w && nb === sets.b) return false;
  sets = { w: nw, b: nb };
  if (!world) return true;
  if (animator) animator.skip();
  if (pulse) pulse.skip();
  rebuildPieces(currentList(), true);
  pruneTints();
  prewarm();
  return true;
}

function getSets() { return { w: setFor('w'), b: setFor('b') }; }

// BoardDef {id, build(renderer) -> {object3d|group, setOrientation?, dispose?}}.
// Swaps the board without animating (pieces, highlights and camera stay).
function setBoard(def) {
  if (!def || typeof def.build !== 'function') {
    console.warn('[view3d] setBoard: BoardDef inválido', def);
    return false;
  }
  if (def === boardDef) return false;
  boardDef = def;
  if (!world || !stage || !stage.scene) return true;
  const old = world.board;
  const nb = buildBoard();
  const oldObj = boardObject(old), newObj = boardObject(nb);
  if (oldObj) {
    newObj.position.copy(oldObj.position);
    newObj.scale.copy(oldObj.scale);
    newObj.rotation.copy(oldObj.rotation);
  }
  disposeBoard(old);
  stage.scene.add(newObj);
  world.board = nb;
  requestRender();
  return true;
}

function getBoard() { return boardDef || defaultBoard; }

function setOrientation(color) {
  orientation = color === 'b' ? 'b' : 'w';
  if (!stage) return;
  stage.setOrientation(orientation);
  if (world && typeof world.board.setOrientation === 'function') world.board.setOrientation(orientation);
  requestRender();
}

function setPosition(pieces) {
  const list = normPieces(pieces);
  if (!world) { if (animator) animator.cancel(); pending = list; return; }
  // The same position again (a resync after mate): the king stays down.
  rebuildPieces(list, !!matePose && listKey(list) === listKey(currentList()));
}

function setHighlights(h) {
  highlights = normHighlights(h);
  if (!world) return;
  world.hl.set(highlights);
  applyLifts(false);
  requestRender();
}

function onTap(fn) {
  if (typeof fn !== 'function') return () => {};
  tapFns.add(fn);
  return () => tapFns.delete(fn);
}

function setInsets(ins) {
  if (ins) pendingInsets = { ...pendingInsets, ...ins };
  if (stage) stage.setInsets(ins);
}

function setVisible(v) {
  visible = !!v;
  tiltCtl.setPaused(!visible);
  if (!stage) return;
  if (!visible) {
    skipAnimation();
    if (camAnim) camAnim.skip();
    if (gestures) gestures.reset();
  } else {
    unscroll();
  }
  stage.setVisible(visible);
}

function dispose() {
  for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
  listeners.length = 0;
  activePointers.clear();
  if (gestures) gestures.dispose();
  gestures = null;
  tiltCtl.disable();
  clearTimeout(settleTimer);
  clearTimeout(saveTimer);
  clearInterval(stallTimer);
  stallTimer = 0;
  // A transition in flight lands on its target first (never save a half-way pose).
  if (camAnim && stage) camAnim.skip();
  if (stage) camState = stage.rig.get();
  saveState(camState);
  if (stage || world) pending = currentList();
  if (pulse) pulse.skip();
  if (camAnim) camAnim.cancel();
  camTween = null;
  if (animator) animator.cancel();
  resetBoardPose();
  assembling = 0;
  for (const rec of Array.from(live)) removeRecord(rec);
  bySquare.clear();
  disposeWorld();
  if (stage) stage.dispose();
  stage = null;
  picker = null;
  animator = null;
  camAnim = null;
  pulse = null;
  mountPromise = null;
  canvasEl = null;
}

// Not part of the contract: for dev/view-test and console debugging.
const _debug = {
  get stage() { return stage; },
  get camera() { return stage && stage.camera; },
  CAMERA,
  busy: () => !!(animator && animator.busy()),
  // Logical position + any visual leftover that does not match it.
  snapshot() {
    const pieces = currentList().sort((a, b) => (a.square < b.square ? -1 : 1));
    const anomalies = [];
    if (world) {
      for (const [sq, rec] of bySquare) {
        const p = squareToXZ(sq);
        if (!live.has(rec)) anomalies.push(sq + ': fora da cena');
        if (Math.abs(rec.root.position.x - p.x) > 1e-6 || Math.abs(rec.root.position.z - p.z) > 1e-6) anomalies.push(sq + ': posição');
        if (rec.pose) continue;   // the mated king lies down on purpose
        if (Math.abs(rec.body.scale.x - 1) > 1e-6 || Math.abs(rec.body.scale.y - 1) > 1e-6 || Math.abs(rec.body.scale.z - 1) > 1e-6) anomalies.push(sq + ': escala');
        const wantY = sq === highlights.selected ? LIFT : 0;
        if (!rec.liftTween && Math.abs(rec.body.position.y - wantY) > 1e-6) anomalies.push(sq + ': altura');
        if (Math.abs(rec.body.position.x) > 1e-6 || Math.abs(rec.body.position.z) > 1e-6) anomalies.push(sq + ': deslocada');
        if (Math.abs(rec.body.quaternion.w - 1) > 1e-6) anomalies.push(sq + ': inclinada');
        if (rec.fadeAmt > 0) anomalies.push(sq + ': transparente');
        if (!(pulse && pulse.busy()) && (rec.tintKey || Math.abs(rec.vis.position.y) > 1e-6)) anomalies.push(sq + ': brilho/pulso não terminou');
      }
      if (live.size !== bySquare.size) anomalies.push(`peças na cena ${live.size} != lógicas ${bySquare.size}`);
      const obj = boardObject(world.board);
      if (obj && (Math.abs(obj.scale.x - 1) > 1e-6 || Math.abs(obj.position.y) > 1e-6)) anomalies.push('tabuleiro fora do lugar');
      if (canvasEl && canvasEl.style.opacity !== '') anomalies.push('canvas com opacidade ' + canvasEl.style.opacity);
      if (particles && particles.discOn && !(animator && animator.busy())) anomalies.push('brilho de xeque ficou aceso');
    }
    return { pieces, anomalies, live: live.size, mate: matePose ? matePose.square : null };
  },
  // Square centre -> client px (to simulate taps).
  squareToClient(sq, y = 0) {
    if (!stage || !isSquare(sq)) return null;
    const p = squareToXZ(sq);
    const s = stage.project(p.x, y, p.z);
    const rect = canvasEl.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y };
  },
  get rig() { return stage && stage.rig; },
  get gestures() { return gestures; },
  viewInfo,
  env: envReport,
  pulseBusy: () => !!(pulse && pulse.busy()),
  PRESET_ORDER,
  pick(clientX, clientY) {
    return picker ? picker.pick(clientX, clientY, world && world.piecesGroup, highlights.targets.map((t) => t.sq), highlights.selected) : null;
  },
  previewPitch(p) { if (stage) stage.setTilt(stage.view.yaw, p); },
  loseContext(restoreMs = 500) {
    const ext = stage && stage.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), restoreMs);
    return true;
  },
  // Frame-time recorder: perfStart(); ...; perfStop() -> numbers (ms).
  perfStart() { perf = { prev: 0, intervals: [], cpu: [], frames0: stage ? stage.stats.frames : 0, render0: stage ? stage.stats.renderMs : 0, t0: performance.now() }; },
  perfStop() {
    if (!perf) return null;
    const p = perf;
    perf = null;
    const stat = (a) => {
      if (!a.length) return { n: 0 };
      const s = a.slice().sort((x, y) => x - y);
      const q = (k) => s[Math.min(s.length - 1, Math.floor(k * s.length))];
      const sum = s.reduce((x, y) => x + y, 0);
      return { n: s.length, avg: +(sum / s.length).toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2) };
    };
    const frames = stage ? stage.stats.frames - p.frames0 : 0;
    const renderMs = stage ? stage.stats.renderMs - p.render0 : 0;
    return {
      ms: Math.round(performance.now() - p.t0), frames,
      interval: stat(p.intervals), cpuLogic: stat(p.cpu),
      renderAvg: frames ? +(renderMs / frames).toFixed(2) : 0,
    };
  },
  get particles() { return particles ? particles.alive : 0; },
  // Freezes animation time at `ms` (a number) and draws one frame; null gives
  // time back to rAF. For screenshots of an exact instant.
  clock(ms) { debugClock = typeof ms === 'number' && isFinite(ms) ? ms : null; requestRender(); },
  renderInfo() { const i = stage && stage.renderer.info.render; return i ? { calls: i.calls, triangles: i.triangles, points: i.points } : null; },
  planned: () => (animator ? animator.planned() : []),   // planned ms of the last jobs (move, check, ...)
  get speed() { return speed; },
  get sets() { return { w: sets.w && sets.w.id, b: sets.b && sets.b.id, wMotion: profileOf(sets.w).id, bMotion: profileOf(sets.b).id }; },
  get board() { return world ? world.board.id || (boardDef && boardDef.id) || 'madeira' : null; },
  tintClones() { let n = 0; for (const e of tintCache.values()) for (const k in e) n += e[k].length; return n; },
};

function requestRenderPublic() { requestRender(); }

export const view3d = {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRender: requestRenderPublic, dispose,
  setPreset, getPreset, resetView, onViewChange, playTurnPulse, isGesturing,
  projectSquare, pickCheck,
  setSets, getSets, setBoard, getBoard, playCheck, playMate, playAssembly, setSpeed, onFx,
  PRESETS, PRESET_ORDER,
  _debug,
};
export {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRenderPublic as requestRender, dispose,
  setPreset, getPreset, resetView, onViewChange, playTurnPulse, isGesturing,
  projectSquare, pickCheck,
  setSets, getSets, setBoard, getBoard, playCheck, playMate, playAssembly, setSpeed, onFx,
};
export default view3d;
