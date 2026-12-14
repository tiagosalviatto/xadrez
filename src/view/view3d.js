// view3d.js — the 3D chess VIEW (ES module). Contract items 3 and 4 (F1), F3.
//
// The view is only a view: the truth is the UCI move list held by ns.rules /
// ns.match. No dependency on rules or network. Every repositioning without
// animation goes through ONE function (rebuildPieces): setPosition, setSets,
// the WebGL context restore and dispose/mount all use it.
//
//   import { view3d } from './view/view3d.js?v=p1';   // also default export
//   await view3d.mount(canvas);
//   view3d.setSets({ w: setObj, b: setObj });           // ns.sets.load(...) results
//   view3d.setBoard(boardDef);                          // ns.boards.load(...) result
//   view3d.setOrientation('w');
//   view3d.setPosition(game.pieces());
//   await view3d.animateMove(info);                     // MoveInfo of ns.rules
//   view3d.playCheck('e8'); view3d.playMate('e8', 'w'); view3d.playAssembly();
//   const off = view3d.onFx((e) => audio.play(e.type, e.set));
//   view3d.playAssembly();             // F4: no need to wait for prewarmAll() first
//   view3d.setSpeed(0.5); view3d.setReducedMotion(true | false | null); view3d.getDpr();
//   view3d.getDprInfo(); view3d.resetDpr();                                 // F4b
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
//
// F4 (performance):
// - Shader / upload prewarm: every set and board the registry has loaded,
//   their fade variants, the particles, the check disc and the highlights are
//   compiled and DRAWN once, off-screen, while nobody watches an animation
//   (idle time after mount / setSets / setBoard / a registry download). The
//   first ceremony then compiles nothing. prewarmAll() -> Promise<bool> and
//   isWarm() are there for benches and diagnostics; the UI does NOT wait for
//   them (the F4 integration removed that wait): a ceremony asked for while
//   still cold draws what it shows synchronously BEFORE its first frame (a
//   pause instead of a ceremony that jumps ahead).
// - Adaptive DPR: starts at min(devicePixelRatio, 2) (or the level this
//   device remembered in localStorage 'xadrez-dpr'). While animating, a frame
//   time average above 22 ms for a sustained stretch TRIES one level down
//   (2 -> 1.5 -> 1.25). A step that does not make the frames measurably
//   faster is undone at once (and the session stops trying): that is how the
//   iPhone's Low Power Mode (rAF at 30 fps whatever the work) costs one short
//   window at the lower level, once, and nothing is saved. A steady 30 fps is
//   NOT skipped up front: a GPU that misses every other vsync at DPR 2 shows
//   the same cadence with an idle main thread, and lowering the DPR is the
//   cure there (F4b verification). One that helps is kept for the session but only REMEMBERED
//   after a sustained confirmation: in a later animation the old level is
//   probed again; saved only if it is slow again and the lower level fast
//   again (a passing hitch is told apart: old level fast now = back to it,
//   nothing saved). ?dpr=N fixes it (test), ?dpr=auto forgets the remembered
//   level. getDpr(), getDprInfo() -> {dpr, cap, saved, mode: 'auto'|'fixo',
//   device, phase}, resetDpr() (AJUSTES: forget and go back to automatic).
// - setReducedMotion(true|false|null): the app's option over the system's
//   prefers-reduced-motion (null = follow the system, live).
// - setSpeed(0.5) also shortens the turn pulse and the selection lift.
//
// P1 (the professor Oscar, docs/plano-professor.md 3.1): setHighlights()
// takes `dica: {de, para}` (or null): a flat amber arrow + rings, built in
// board.js createHighlights (so the 'scene' prewarm compiles it). A NEW hint
// enters once: the arrow grows from the origin in 520 ms and the destination
// ring pulses once; reduced motion = fade in 200 ms, no pulse. Then no more
// frames (render on demand: 0 frames at rest with the hint on screen). The
// last-move tint goes down to 0.2 while a hint is up.

import * as THREE from 'three';
import { createBrinquedoSet } from '../sets/brinquedo.js?v=p1';
import { createStage, CAMERA } from './scene.js?v=p1';
import { createBoard, createHighlights, squareToXZ, xzToSquare, isSquare, FILES } from './board.js?v=p1';
import { createPicker, TARGET_MIN_PX, TARGET_K } from './pick.js?v=p1';
import { createAnimator, ease } from './anim.js?v=p1';
import { createTilt } from './tilt.js?v=p1';
import { PRESETS, PRESET_ORDER, LIMITS, presetState, loadState, saveState, normAz } from './camera.js?v=p1';
import { createGestures } from './gestures.js?v=p1';
import { profileOf, setTip } from './motion.js?v=p1';
import { createFx } from './fx.js?v=p1';

const LIFT = 0.12;             // selected piece rises this much
const LIFT_MS = 120;
const ROOK_DELAY_MS = 120;     // castling: the rook starts after the king
const STALL_MS = 1500;         // jobs pending and no frame for this long = rAF stalled: land them
const ASSEMBLY_STALL_MS = 5000; // the connection ceremony: frames may pause longer (GPU busy compiling) before it is landed
const MAX_FRAME_GAP_MS = 700;  // a longer gap (and > 4x the usual frame) = main thread stuck: the job's clock waits (anim.js)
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

// Adaptive DPR (F4).
const DPR_STEPS = [2, 1.5, 1.25];
const DPR_KEY = 'xadrez-dpr';
const DPR_SLOW_MS = 22;        // average frame time above this = too slow
const DPR_EMA_K = 0.1;         // moving-average weight of one frame
const DPR_MIN_FRAMES = 12;     // frames before the average means anything
const DPR_SUSTAIN = 24;        // consecutive slow-average frames before a step down
const DPR_CLAMP_MS = 100;      // one hitch (GC, compile, tab switch) counts as 100 ms at most
const DPR_SETTLE = 2;          // frames ignored right after a level change (buffer reallocation)
const DPR_WINDOW = 24;         // frames averaged by a trial / probe / reconfirm window
const DPR_GAIN = 0.9;          // a level "helps" when its window average is below 90% of the other's
const DPR_PROBE_AFTER_MS = 4000;   // a kept step is probed (old level again) this long later, in another animation
const DPR_MAX_TRIALS = 3;      // steps tried per session at most
// "Capped" cadence (diagnostic only, dprInfo().capped and the step's note):
// the median interval is the 30 fps period, most intervals equal it (within
// DPR_LOCK_TOL_MS of the median) and the frame's own main-thread work (logic
// + render submit) is under half of it. Low Power Mode and a GPU that misses
// every other vsync both look like this, so it does NOT gate the step: the
// trial window tells them apart (no gain = undone, not saved).
const DPR_CAP_MS = 1000 / 30;
const DPR_CAP_TOL_MS = 3;
const DPR_RING = 24;
const DPR_LOCK_TOL_MS = 2.5;
const DPR_LOCK_FRAC = 0.75;
const DPR_IDLE_FRAC = 0.5;

// Prewarm (F4).
const WARM_DELAY_MS = 150;     // after the event that asked for it, then idle time
const WARM_RETRY_MS = 400;     // something is animating: try again this much later
const WARM_READY_MAX_MS = 1500;   // KHR_parallel_shader_compile: wait for the programs this long at most
const WARM_GIVEUP_MS = 12000;  // prewarmAll() resolves false after this
// F4c: gentle prewarm while the host's NFC invite is up (see warmGentle()).
const WARM_SLICE_GAP_MS = 150; // between two slices: the 250 ms tick (setInvite) gets its turn
const WARM_SLICE_COLD_MS = 2;  // a getUniforms() that took longer did the link wait: end of the slice
const WARM_FENCE_POLL_MS = 100; // the GPU process still busy: look again this much later
const WARM_FENCE_MAX_MS = 6000; // a fence that never signals stops gating after this

// Reduced motion: the system setting, live, unless the app overrides it.
const reducedMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
let reducedOverride = null;    // null = follow the system
let reducedMotion = !!(reducedMq && reducedMq.matches);

// ---------------------------------------------------------------- state

let canvasEl = null;
let mountPromise = null;
let stage = null;
let animator = null;           // move / check / mate / ceremony jobs (cancelled by setPosition)
let camAnim = null;            // camera transitions (never touched by setPosition)
let pulse = null;              // turn pulse
let dicaAnim = null;           // P1: the hint's entrance (arrow grows, ring pulses)
let dicaKey = '';              // the hint on screen ('' = none): a new one plays the entrance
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
let highlights = { selected: null, targets: [], lastMove: null, check: null, dica: null };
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

// One line in the game's ?diag panel (ns.diag, another front), if present.
function diag(msg) {
  try {
    const d = window.Xadrez && window.Xadrez.diag;
    if (d && typeof d.log === 'function') d.log('vista: ' + msg);
  } catch (err) { /* no panel */ }
}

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
  const dica = h.dica && sq(h.dica.de) && sq(h.dica.para) && h.dica.de !== h.dica.para
    ? { de: h.dica.de, para: h.dica.para } : null;
  return { selected: sq(h.selected), targets, lastMove: lm, check: sq(h.check), dica };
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
  vis.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push({ mesh: o, base: o.material });
    if (!Array.isArray(o.material) && !baseOwner.has(o.material)) baseOwner.set(o.material, set);
  });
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
    rec.liftTween = animator.tween(LIFT_MS * speed, (e) => {
      rec.body.position.y = y0 + (want - y0) * e;
    });
  }
  requestRender();
}

// ---------------------------------------------------------------- material tints

// Shared clones of the set's materials, one per (kind, level), so a piece can
// glow or fade without owning materials: 'gold' / 'red' only change the
// emissive uniform (same shader program as the base); 'fade' is transparent
// (one more program per material family, compiled and drawn ahead by the
// prewarm below).
// The clones are ours (disposed when their set goes away); the bases never.
const tintCache = new Map();   // base material -> {gold: [], red: [], fade: []}
const baseOwner = new Map();   // base material -> SetObj it belongs to (pruneTints keeps known sets)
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

// Drops the clones of materials no live piece uses any more (after setSets),
// except those of the sets the game knows (current, default, registry): those
// stay compiled and drawn (the prewarm), so the lobby carousel CLÁSSICO ->
// BRINQUEDO -> CLÁSSICO compiles nothing again. Bounded: 2 sets x a few
// materials x 28 clones.
function pruneTints() {
  const used = new Set();
  for (const rec of live) for (const m of rec.meshes) used.add(m.base);
  const known = new Set(knownSets());
  for (const [base, entry] of tintCache) {
    if (used.has(base) || known.has(baseOwner.get(base))) continue;
    for (const k in entry) for (const m of entry[k]) m.dispose();
    tintCache.delete(base);
    const owner = baseOwner.get(base);
    if (owner) warmedSets.delete(owner);   // its fade program may be gone: warm it again if it comes back
    baseOwner.delete(base);
  }
}

// ---------------------------------------------------------------- prewarm (F4)
//
// The first frame that uses a shader program pays for it: the link (three
// asks for the program log on first use, a synchronous wait for the driver),
// the geometry and texture uploads, and on some drivers (SwiftShader, some
// mobile GPUs) a draw-time variant of the program. Measured on the headless
// bench: the first ceremony lost 1.7 s + 1.0 s to it. So, while nobody is
// watching an animation, everything an animation can show is compiled
// (phase 1, all at once: cheap, the driver links in the background) and then
// drawn once, one UNIT per idle task (phase 2) so the page stays responsive
// in between: 'scene' (the scene as it is + particles, check disc and
// highlights), then each known set (both colours, every type, and the fade
// variant a capture uses), then each loaded board. A unit's frame is replaced
// by a normal frame in the same task (the browser only presents the last
// one). Never during an animation, a gesture or with a finger down.

let warmedSets = new WeakSet();    // SetObj drawn in THIS renderer
let warmedBoards = new WeakSet();  // BoardDef drawn in THIS renderer
let warmedExtras = false;          // the 'scene' unit (particles, disc, highlights)
let warmTimer = 0;
let warmIdle = 0;
let warmRunning = false;
let warmPending = null;            // {units: [...], t0} between phase 1 and the last draw
const warmWaiters = new Set();     // resolve fns of prewarmAll()
const warmLog = [];                // {phase, ms, unit, why} (debug)
let warmFrames = 0;                // renders done by the prewarm (outside stage.stats.frames)
let warmSlices = 0;                // F4c: gentle slices done (debug)
let linkedPrograms = new WeakSet(); // F4c: WebGLPrograms whose first use (link wait) is done
let warmFence = null;              // F4c: {sync, t0}: GL work queued by the gentle prewarm (WebGL2 fence)
let regOff = [];                   // registry onChange unsubscribers

function registry(kind) {
  try {
    const r = window.Xadrez && window.Xadrez[kind];
    return r && typeof r.get === 'function' && Array.isArray(r.list) ? r : null;
  } catch (err) { return null; }
}

function readyOf(kind) {
  const r = registry(kind);
  const out = [];
  if (!r) return out;
  for (const it of r.list) {
    try { const v = r.get(it.id); if (v) out.push(v); } catch (err) { /* not loaded */ }
  }
  return out;
}

// Current sets first (they are what the ceremony shows), then the rest.
function knownSets() {
  const out = [];
  for (const s of [sets.w, sets.b, fallbackSet, ...readyOf('sets')]) if (isSetObj(s) && !out.includes(s)) out.push(s);
  return out;
}

// Same id = same build (the default Madeira and the registry's Madeira).
function knownBoards() {
  const out = [boardDef || defaultBoard];
  for (const b of readyOf('boards')) {
    if (b && typeof b.build === 'function' && !out.some((o) => o === b || (o.id && o.id === b.id))) out.push(b);
  }
  return out;
}

function warmTodo() {
  return {
    sets: knownSets().filter((s) => !warmedSets.has(s)),
    boards: knownBoards().filter((b) => !warmedBoards.has(b)),
    extras: !warmedExtras,
  };
}

const todoEmpty = (t) => !t.sets.length && !t.boards.length && !t.extras;

function isWarm() {
  if (!stage || !world || stage.lost) return false;
  return todoEmpty(warmTodo());
}

// Something on screen is moving (or a finger is down): not now.
function warmBusy() {
  return !!((animator && animator.busy()) || (pulse && pulse.busy()) || (particles && particles.alive) ||
    camTween || assembling > 0 || isGesturing() || activePointers.size);
}

function settleWarmWaiters() {
  if (!warmWaiters.size) return;
  const ok = isWarm();
  if (!ok && stage && !stage.lost) return;
  for (const fn of Array.from(warmWaiters)) fn(ok);
  warmWaiters.clear();
}

// F5c (spec-palco 3.1): the host's SALA has no 3D. While `warmHold` (set by
// the UI while screen === 'sala'), no prewarm at all; it resumes on release.
// warmNow() (the ceremony's own warm-up) ignores it: no ceremony on the SALA.
let warmHold = false;
function setWarmHold(on) {
  on = !!on;
  if (on === warmHold) return;
  warmHold = on;
  if (on) { cancelWarm(); dropFence(); }
  else if (stage && world && !stage.lost && !isWarm()) scheduleWarm(0);
}

function scheduleWarm(delay = WARM_DELAY_MS) {
  if (warmHold) return;
  if (!stage || !world) return;
  if (warmTimer || warmIdle) return;
  warmTimer = setTimeout(() => {
    warmTimer = 0;
    const go = () => { warmIdle = 0; warmStep(); };
    if (typeof requestIdleCallback === 'function') warmIdle = requestIdleCallback(go, { timeout: 800 });
    else go();
  }, Math.max(0, delay));
}

function cancelWarm() {
  clearTimeout(warmTimer);
  warmTimer = 0;
  if (warmIdle && typeof cancelIdleCallback === 'function') cancelIdleCallback(warmIdle);
  warmIdle = 0;
  if (warmPending) for (const u of warmPending.units) disposeUnit(u);
  warmPending = null;
  dropFence();
}

// Small, inside the view (a draw outside the frustum may skip the fragment
// stage), spread over the centre; the frame is replaced anyway.
function placeWarm(group, obj, k) {
  const i = group.children.length;
  obj.position.set(((i % 6) - 2.5) * 0.5, 0.2, (Math.floor(i / 6) % 4 - 1.5) * 0.5);
  obj.scale.multiplyScalar(k);
  obj.traverse((o) => { o.frustumCulled = false; });
  group.add(obj);
}

// One unit = {kind: 'scene' | 'set' | 'board', target, group, temp}.
function buildUnits(todo) {
  const units = [];
  if (todo.extras) units.push({ kind: 'scene', target: null, group: new THREE.Group(), temp: null });
  for (const set of todo.sets) {
    const group = new THREE.Group();
    for (const color of ['w', 'b']) {
      for (const type of TYPES) {
        let obj = null;
        try { obj = set.makePiece(type, color); } catch (err) { console.warn('[view3d] prewarm makePiece:', err); }
        if (!obj) continue;
        const fades = [];
        obj.traverse((o) => {
          if (!o.isMesh || Array.isArray(o.material)) return;
          if (!baseOwner.has(o.material)) baseOwner.set(o.material, set);
          // the fade variant (a capture), on the same geometry
          fades.push(new THREE.Mesh(o.geometry, tintMaterial(o.material, 'fade', 6)));
        });
        placeWarm(group, obj, 0.25);
        for (const f of fades) placeWarm(group, f, 0.25);
      }
    }
    if (typeof set.prepare === 'function') {
      try { set.prepare(stage.renderer); } catch (err) { console.warn('[view3d] prepare do set:', err); }
    }
    units.push({ kind: 'set', target: set, group, temp: null });
  }
  for (const def of todo.boards) {
    const group = new THREE.Group();
    let temp = null;
    if (def !== (boardDef || defaultBoard)) {   // the one in the scene is drawn by any frame
      try { temp = def.build(stage.renderer); } catch (err) { console.warn('[view3d] prewarm do tabuleiro ' + (def.id || '?') + ':', err); }
      const obj = boardObject(temp);
      if (obj) placeWarm(group, obj, 0.2);
      else temp = null;
    }
    units.push({ kind: 'board', target: def, group, temp });
  }
  for (const u of units) u.group.name = 'prewarm-' + u.kind;
  return units;
}

function disposeUnit(u) {
  if (u.group.parent) u.group.parent.remove(u.group);
  if (u.temp) disposeBoard(u.temp);
  u.temp = null;
}

const unitName = (u) => u.kind + (u.target && u.target.id ? ':' + u.target.id : '');

// Everything hidden that an animation can show, on (the 'scene' unit).
function warmExtrasOn() {
  if (particles) {
    for (const kind of ['dust', 'glint', 'confetti', 'pop']) particles.burst(kind, 0, 0.3, 0, 1);
    particles.step(performance.now());
    particles.setDisc(0, 0, 0.6);
  }
  if (world) world.hl.set({ selected: 'e2', targets: [{ sq: 'e4', capture: false }, { sq: 'd5', capture: true }], lastMove: { from: 'e7', to: 'e5' }, check: 'e1', dica: { de: 'b1', para: 'c3' } });
}

function warmExtrasOff() {
  if (particles) particles.clear();
  if (world) world.hl.set(highlights);
}

// Phase 1: compile() only (never compileAsync: with KHR_parallel_shader_compile
// the driver builds the programs in the background after compile() anyway, and
// three's compileAsync polls properties.get(material).currentProgram.isReady()
// every 10 ms and throws an uncaught TypeError when one of those materials is
// disposed before it is ready: the lobby does setSets + setBoard in one tick).
function warmCompile(units) {
  const scene = stage.scene;
  for (const u of units) scene.add(u.group);
  const discWas = particles ? particles.disc.visible : false;
  const ptsWas = particles ? particles.points.visible : false;
  if (particles) { particles.disc.visible = true; particles.points.visible = true; }
  try {
    stage.renderer.compile(scene, stage.camera);
  } catch (err) {
    console.warn('[view3d] prewarm:', err);
  }
  if (particles) { particles.disc.visible = discWas; particles.points.visible = ptsWas; }
  for (const u of units) scene.remove(u.group);
}

// Are the programs linked yet (KHR_parallel_shader_compile)? Our own poll,
// defensive: a program three dropped meanwhile is simply not in the list.
function programsReady() {
  try {
    const r = stage.renderer;
    if (!r.extensions.has('KHR_parallel_shader_compile')) return true;
    for (const p of r.info.programs || []) if (typeof p.isReady === 'function' && !p.isReady()) return false;
  } catch (err) { /* treat as ready */ }
  return true;
}

// Phase 2, one unit: a frame with it, then the normal frame in the same task.
function warmDraw(u) {
  const scene = stage.scene;
  const r = stage.renderer;
  scene.add(u.group);
  if (u.kind === 'scene') warmExtrasOn();
  try {
    r.render(scene, stage.camera);
    warmFrames++;
  } catch (err) {
    console.warn('[view3d] prewarm (desenho):', err);
  }
  if (u.kind === 'scene') warmExtrasOff();
  disposeUnit(u);
  updateShadows();
  // Always (also while the view is hidden): the canvas must never keep the
  // warm frame as its last presented picture.
  if (!stage.lost) {
    try { r.render(scene, stage.camera); warmFrames++; } catch (err) { console.warn('[view3d] prewarm (quadro):', err); }
  }
  if (u.kind === 'scene') { warmedExtras = true; warmedBoards.add(boardDef || defaultBoard); }
  else if (u.kind === 'set') warmedSets.add(u.target);
  else warmedBoards.add(u.target);
}

function logWarm(phase, t0, what, why) {
  warmLog.push({ phase, ms: Math.round(performance.now() - t0), what, why, at: Math.round(t0) });
  if (warmLog.length > 60) warmLog.shift();
}

// F4c: the host's SALA in the app. The NFC invite lives on a 250 ms tick
// (setInvite about once a second; the app drops it 3 s after the last one),
// so a main-thread task longer than ~1 s there risks the invite. Measured on
// the headless bench (CPU 4x, 1.5 Mbps, cold cache, COMEÇAR before the 3D had
// loaded): the 'scene' unit's draw was ONE ~2 s task in the SALA (tick
// stopped 1.9-2.6 s, up to 3.06 s between two setInvite calls). Nearly all of
// it is the first use of the new programs (three's getUniforms(): a
// synchronous wait for the GPU process to compile and link). compile() itself
// only queues that work (~50 ms), and GL work runs in order: the first
// synchronous call waits for EVERYTHING queued before it (measured: 1.9-4.1 s
// for the first getUniforms(), 30-80 ms each after that, the mount's
// environment map included). So while the invite is up the prewarm goes
// gentle: the same bulk compile(), then a WebGL2 fence, polled without
// waiting; only when it signalled are the programs' first uses taken, in
// slices (one that had to wait ends its slice), and then the units drawn, one
// per slice, WARM_SLICE_GAP_MS apart. Not deferred to the lobby: the first
// ceremony would come cold (warmNow before its first frame = the same 2 s).
function warmGentle() {
  try {
    const X = window.Xadrez;
    if (!X || !X.native || !X.native.available) return false;   // no app bridge: no NFC invite to keep
    return !!(X.ui && typeof X.ui.inviteUrl === 'function' && X.ui.inviteUrl());
  } catch (err) { return false; }
}

function programList() {
  try { return stage.renderer.info.programs || []; } catch (err) { return []; }
}

// The GPU process runs GL work in order, so any synchronous GL call waits for
// everything queued before it (the mount's environment map, uploads, other
// compiles). A WebGL2 fence tells, without waiting, when that work is done:
// the gentle prewarm makes its next synchronous call (a program's first use)
// only after its fence signalled (or WARM_FENCE_MAX_MS passed).
function fenceNow() {
  dropFence();
  try {
    const gl = stage.renderer.getContext();
    if (typeof gl.fenceSync !== 'function') return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (sync) warmFence = { sync, t0: performance.now() };
  } catch (err) { warmFence = null; }
}

function dropFence() {
  if (!warmFence) return;
  try { stage.renderer.getContext().deleteSync(warmFence.sync); } catch (err) { /* context gone */ }
  warmFence = null;
}

// Still busy with what was queued before the fence? (non-blocking: the
// status only changes between tasks)
function gpuBusy() {
  if (!warmFence) return false;
  let done = true;
  try {
    const gl = stage.renderer.getContext();
    done = gl.getSyncParameter(warmFence.sync, gl.SYNC_STATUS) === gl.SIGNALED;
  } catch (err) { done = true; }
  if (!done && performance.now() - warmFence.t0 < WARM_FENCE_MAX_MS) return true;
  if (!done) logWarm('cerca', warmFence.t0, 'não sinalizou', 'desisti de esperar');
  dropFence();
  return false;
}

// First use of the programs not used yet. Cheap ones (already linked, or
// used by a render) are only marked; stops after the first that had to wait
// (WARM_SLICE_COLD_MS). With KHR_parallel_shader_compile a program the
// driver is still building is left for later (until WARM_READY_MAX_MS after
// phase 1). Returns 'spent' (a slice went to a wait), 'waiting' or 'done'.
function warmLinkSome(why) {
  const parallel = (() => { try { return stage.renderer.extensions.has('KHR_parallel_shader_compile'); } catch (err) { return false; } })();
  const waitedOut = !warmPending || performance.now() - warmPending.t0 >= WARM_READY_MAX_MS;
  let waiting = false;
  for (const p of programList().slice()) {
    if (!p || linkedPrograms.has(p) || typeof p.getUniforms !== 'function') continue;
    if (parallel && !waitedOut && typeof p.isReady === 'function') {
      let ready = true;
      try { ready = p.isReady(); } catch (err) { ready = true; }
      if (!ready) { waiting = true; continue; }
    }
    const t0 = performance.now();
    try { p.getUniforms(); } catch (err) { console.warn('[view3d] prewarm (programa):', err); }
    linkedPrograms.add(p);
    if (performance.now() - t0 >= WARM_SLICE_COLD_MS) {
      warmSlices++;
      logWarm('ligar', t0, 'programa ' + (p.name || p.id || '?'), why);
      return 'spent';
    }
  }
  return waiting ? 'waiting' : 'done';
}

// One gentle step (warmPending exists, its bulk compile() issued with a
// fence behind it). true = this step did something (or waits) and the next
// one is scheduled; false = every program is in: the caller draws a unit.
function warmGentleStep(why) {
  if (!warmPending.fenced) {
    // the bulk compile may predate the invite (MENU): fence it before any first use
    warmPending.fenced = true;
    fenceNow();
    scheduleWarm(WARM_FENCE_POLL_MS);
    return true;
  }
  if (gpuBusy()) { scheduleWarm(WARM_FENCE_POLL_MS); return true; }
  const link = warmLinkSome(why);
  if (link === 'spent') { scheduleWarm(WARM_SLICE_GAP_MS); return true; }
  if (link === 'waiting') { scheduleWarm(50); return true; }
  return false;
}

// One step of the idle prewarm: phase 1 for everything not warm, then one
// unit per step (after the programs are ready or WARM_READY_MAX_MS). F4c:
// while warmGentle(), phase 1 is the program pipeline above instead.
function warmStep() {
  if (warmHold) return;
  if (!stage || !world || stage.lost || warmRunning) return;
  if (warmBusy()) { scheduleWarm(WARM_RETRY_MS); return; }
  warmRunning = true;
  try {
    const gentle = warmGentle();
    const why = gentle ? 'ocioso (convite NFC)' : 'ocioso';
    if (!warmPending || !warmPending.units.length) {
      const todo = warmTodo();
      if (todoEmpty(todo)) { warmPending = null; settleWarmWaiters(); return; }
      const t0 = performance.now();
      warmPending = { units: buildUnits(todo), t0 };
      warmCompile(warmPending.units);
      logWarm('compilar', t0, warmPending.units.map(unitName).join(' '), why);
      if (gentle) { warmPending.fenced = true; fenceNow(); scheduleWarm(WARM_FENCE_POLL_MS); return; }
      scheduleWarm(programsReady() ? 0 : 50);
      return;
    }
    if (gentle) {
      if (warmGentleStep(why)) return;
    } else if (!programsReady() && performance.now() - warmPending.t0 < WARM_READY_MAX_MS) { scheduleWarm(50); return; }
    const u = warmPending.units.shift();
    const t0 = performance.now();
    warmDraw(u);
    logWarm('desenhar', t0, unitName(u), why);
    if (!warmPending.units.length) warmPending = null;
    if (gentle) fenceNow();
    if (isWarm()) settleWarmWaiters();
    else scheduleWarm(gentle ? WARM_SLICE_GAP_MS : 0);
  } finally {
    warmRunning = false;
  }
}

// What the ceremony shows (the current board and pieces, particles) has
// never been drawn in this renderer.
function sceneCold() {
  return !warmedExtras || !warmedSets.has(setFor('w')) || !warmedSets.has(setFor('b')) ||
    !warmedBoards.has(boardDef || defaultBoard);
}

// The ceremony asked while that is cold: the 'scene' unit (the scene as it is
// now + particles, disc, highlights), now. The fade variants and the other
// sets / boards stay for idle time.
function warmNow(why) {
  if (!stage || !world || stage.lost || !sceneCold()) return false;
  const t0 = performance.now();
  let u = warmPending && warmPending.units.find((x) => x.kind === 'scene');
  if (u) warmPending.units.splice(warmPending.units.indexOf(u), 1);
  else u = buildUnits({ sets: [], boards: [], extras: true })[0];
  warmCompile([u]);
  warmDraw(u);
  logWarm('cena', t0, unitName(u), why);
  diag(`${why}: pré-aquecida na hora (${Math.round(performance.now() - t0)} ms)`);
  if (!isWarm()) scheduleWarm();
  return true;
}

// For the UI: resolves true when every loaded set / board is compiled and
// drawn (at once when it already is), false when the view is not mounted,
// the context is lost or it took more than WARM_GIVEUP_MS. Starts the work
// right away (still never during an animation). The UI caps its own wait.
function prewarmAll() {
  if (!stage || !world || stage.lost) return Promise.resolve(false);
  if (isWarm()) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (done) return; done = true; clearTimeout(guard); warmWaiters.delete(fin); resolve(v); };
    const guard = setTimeout(() => fin(isWarm()), WARM_GIVEUP_MS);
    warmWaiters.add(fin);
    if (!warmTimer && !warmIdle && !warmRunning) scheduleWarm(0);
  });
}

function resetWarm() {
  cancelWarm();
  warmedSets = new WeakSet();
  warmedBoards = new WeakSet();
  warmedExtras = false;
  linkedPrograms = new WeakSet();
}

// Phase 1 right away for whatever is not warm yet (what the F3 prewarm did
// synchronously), the draws in the next idle tasks.
function warmFirstCompile() {
  if (warmHold) return;
  if (!stage || !world || stage.lost) return;
  if (warmBusy() || warmRunning) { scheduleWarm(); return; }
  cancelWarm();
  const todo = warmTodo();
  if (todoEmpty(todo)) return;
  const t0 = performance.now();
  warmPending = { units: buildUnits(todo), t0 };
  warmCompile(warmPending.units);
  logWarm('compilar', t0, warmPending.units.map(unitName).join(' '), 'montagem/troca');
  if (warmGentle()) { warmPending.fenced = true; fenceNow(); scheduleWarm(WARM_FENCE_POLL_MS); return; }   // F4c
  scheduleWarm();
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

// prebuilt: a scene stage.buildScene() made in an earlier mount step (F4c).
function buildWorld(prebuilt) {
  const scene = prebuilt || stage.buildScene();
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
      if (reducedMotion) return;   // no particles in reduced motion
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
// F5c: a long task (shader compile under load) also delays this interval; a
// tick that comes late means the main thread was busy, not that rAF stopped,
// so rAF gets a fresh STALL_MS from then (the host's first ceremony was being
// skipped whole right after a 3.9 s compile).
let stallTickAt = 0;
let stallLimit = STALL_MS;
function armStallGuard(ms = STALL_MS) {
  lastQueueAt = performance.now();
  stallLimit = Math.max(stallLimit, ms);
  if (stallTimer) return;
  stallTickAt = performance.now();
  stallTimer = setInterval(() => {
    if (!animator || !animator.busy()) { clearInterval(stallTimer); stallTimer = 0; stallLimit = STALL_MS; return; }
    const now = performance.now();
    const late = now - stallTickAt > 1000;   // the interval is 400 ms
    stallTickAt = now;
    if (late) { lastQueueAt = Math.max(lastQueueAt, now); return; }
    if (debugClock === null && now - Math.max(lastFrameAt, lastQueueAt) > stallLimit) {
      console.warn('[view3d] sem quadros com animação pendente: pulando para o fim');
      skipAnimation();
    }
  }, 400);
}

// Common tail of every job: a hidden view gets no frames, so land it now.
function started(done, stallMs) {
  if (!visible || document.hidden || (stage && stage.lost)) animator.skip();
  else armStallGuard(stallMs);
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
  // Still cold (the UI did not wait for prewarmAll): draw what the ceremony
  // shows NOW, before its first frame (a pause with the board still, instead
  // of a ceremony whose first frame eats its first second). Other sets and
  // boards stay for idle time.
  if (visible && !document.hidden) warmNow('cerimônia');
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
    const waited = animator.absorbed ? animator.absorbed() : 0;
    if (waited > 0) diag(`cerimônia: esperou ${waited} ms de travadas (sem quadro)`);
    for (const r of recs) r.anim = Math.max(0, r.anim - 1);
    resetBoardPose();
    applyLifts(false);
    updateShadows();
  }
  // F5c: the first ceremony comes right after the mount and the prewarm; with
  // the GPU still compiling, frames can pause > 1.5 s on a visible page. The
  // ceremony waits up to 5 s for them (then resumes where it froze, anim.js)
  // instead of being landed whole.
  return started(done, ASSEMBLY_STALL_MS);
}

function skipAnimation() {
  if (animator) animator.skip();
  if (pulse) pulse.skip();
  if (dicaAnim) dicaAnim.skip();
  if (particles) particles.clear();
  updateShadows();
  requestRender();
}

// 1 = normal, 0.5 = "rápida" (F4). Applies to jobs that start after the call.
function setSpeed(k) {
  const v = Number(k);
  speed = isFinite(v) && v > 0 ? Math.min(3, Math.max(0.1, v)) : 1;
  if (animator) animator.setSpeed(speed);
  if (pulse) pulse.setSpeed(speed);
  if (particles) particles.setSpeed(speed);
  if (dicaAnim) dicaAnim.setSpeed(speed);
  return speed;
}

function getSpeed() { return speed; }

// ---------------------------------------------------------------- reduced motion (F4)

// true / false = the app's option wins; null = follow the system setting
// (prefers-reduced-motion, live). Jobs already playing keep their style; a
// switch to reduced lands them at once (nothing keeps hopping).
function setReducedMotion(v) {
  reducedOverride = v === null || v === undefined ? null : !!v;
  applyReduced();
  return reducedMotion;
}

function isReducedMotion() { return reducedMotion; }

function applyReduced() {
  const was = reducedMotion;
  reducedMotion = reducedOverride !== null ? reducedOverride : !!(reducedMq && reducedMq.matches);
  if (reducedMotion && !was && stage) skipAnimation();
  tiltCtl.setReduced(reducedMotion);   // gyroscope parallax off while reduced (F4b)
}

if (reducedMq) {
  const onMq = () => applyReduced();
  if (typeof reducedMq.addEventListener === 'function') reducedMq.addEventListener('change', onMq);
  else if (typeof reducedMq.addListener === 'function') reducedMq.addListener(onMq);
}

// ---------------------------------------------------------------- adaptive DPR (F4, F4b)

// Phases: 'observando' (watching for a sustained slow stretch) ->
// 'testando' (one level down, a window measures it) -> 'mantido' (it helped;
// kept for the session, not saved) -> 'sondando' (later animation: the old
// level again for one window) -> 'reconfirmando' (back down, one window) ->
// saved, 'observando' again from the new level. 'encerrado' = nothing more
// this session (lowest level, a step that did not help, too many trials, or
// a fixed ?dpr=N).
const dpr = {
  fixed: null,       // ?dpr=N: this cap, no adaptation, nothing saved
  cap: DPR_STEPS[0],
  ema: 0, n: 0, slow: 0,
  prevNow: -1,       // rAF time of the previous frame when it asked for another
  lastWork: 0,       // ms of main-thread work (logic + step) of the last onFrame
  inChain: false,    // the last measured frame followed an animated one
  seq: 0,            // animation chains seen (a probe waits for another one)
  ring: [],          // last DPR_RING [interval, work] samples
  phase: 'observando',
  trial: null,       // {from, to, before, after, probe, t, seq}
  win: null,         // {skip, n, sum} of the running window
  trials: 0,
  done: false,       // nothing more to gain this session
  steps: [],         // [{from, to, ema}] (debug)
  log: [],           // decisions (debug)
  slowSim: null,     // _debug: fn(dpr) -> ms of busy work per animated frame
};

function readDprPrefs() {
  let q = null;
  try { q = new URLSearchParams(location.search).get('dpr'); } catch (err) { /* no URL */ }
  if (q === 'auto' || q === 'reset') {
    try { localStorage.removeItem(DPR_KEY); } catch (err) { /* private mode */ }
  } else if (q !== null && q !== '') {
    const n = Number(q.replace(',', '.'));
    if (isFinite(n) && n > 0) { dpr.fixed = n; dpr.cap = n; dpr.done = true; dpr.phase = 'encerrado'; return; }
  }
  const saved = savedDpr();
  if (saved !== null) dpr.cap = saved;
}

function savedDpr() {
  let v = NaN;
  try { v = Number(localStorage.getItem(DPR_KEY)); } catch (err) { /* private mode */ }
  return DPR_STEPS.includes(v) ? v : null;
}

function saveDpr(v) {
  try { localStorage.setItem(DPR_KEY, String(v)); } catch (err) { /* private mode */ }
}
readDprPrefs();

function getDpr() {
  if (stage) return stage.view.dpr;
  return Math.min(window.devicePixelRatio || 1, dpr.cap);
}

// For AJUSTES / diagnostics.
function getDprInfo() {
  return {
    dpr: getDpr(), cap: dpr.cap, saved: savedDpr(),
    mode: dpr.fixed ? 'fixo' : 'auto',
    device: window.devicePixelRatio || 1,
    phase: dpr.phase,
  };
}

// AJUSTES "resolução automática": forgets the remembered level (and a
// ?dpr=N of a test URL) and starts the automatic adaptation over from the
// top level, this session included. Redraws once at the new resolution.
function resetDpr() {
  try { localStorage.removeItem(DPR_KEY); } catch (err) { /* private mode */ }
  dpr.fixed = null;
  dprRestart(DPR_STEPS[0]);
  diag('DPR: automático de novo (nível lembrado esquecido)');
  if (stage) requestRender();
  return getDprInfo();
}

function dprRestart(cap) {
  Object.assign(dpr, {
    cap, ema: 0, n: 0, slow: 0, prevNow: -1, inChain: false, ring: [],
    phase: dpr.fixed ? 'encerrado' : 'observando', trial: null, win: null, trials: 0,
    done: !!dpr.fixed, steps: [], log: [],
  });
  if (stage) stage.setMaxDpr(cap);
}

function dprNote(msg) {
  dpr.log.push(msg);
  if (dpr.log.length > 20) dpr.log.shift();
  diag(msg);
}

// The level as the device sees it (a 1.5 cap on a 1.25 screen is 1.25).
const dprLevel = (cap) => Math.min(window.devicePixelRatio || 1, cap);

function setDprCap(cap) {
  dpr.cap = cap;
  dpr.win = { skip: DPR_SETTLE, n: 0, sum: 0 };
  dpr.ring = [];
  if (stage) stage.setMaxDpr(cap);
}

function dprStop(phase = 'encerrado') {
  dpr.phase = phase;
  dpr.done = true;
  dpr.trial = null;
  dpr.win = null;
}

function dprWatch() {
  dpr.phase = 'observando';
  dpr.trial = null;
  dpr.win = null;
  dpr.ema = 0; dpr.n = 0; dpr.slow = 0;
  dpr.ring = [];
  if (dpr.trials >= DPR_MAX_TRIALS) dprStop();
}

// A steady 30 fps cadence with idle frames (Low Power Mode, a 30 Hz panel,
// or a GPU missing every other vsync). Diagnostic only, see DPR_CAP_MS.
function cadenceCapped() {
  const r = dpr.ring;
  if (r.length < DPR_MIN_FRAMES) return false;
  const iv = r.map((x) => x[0]).sort((a, b) => a - b);
  const wk = r.map((x) => x[1]).sort((a, b) => a - b);
  const med = iv[iv.length >> 1];
  const medWork = wk[wk.length >> 1];
  if (Math.abs(med - DPR_CAP_MS) > DPR_CAP_TOL_MS) return false;
  const near = iv.filter((v) => Math.abs(v - med) <= DPR_LOCK_TOL_MS).length;
  return near >= DPR_LOCK_FRAC * iv.length && medWork < DPR_IDLE_FRAC * med;
}

// Called from onFrame, BEFORE the render of that frame (a resized drawing
// buffer starts blank; this frame fills it). Only frames that follow an
// animated frame count, so nothing here runs at rest. `work` = main-thread
// ms of the PREVIOUS frame (its logic + its render() call).
function measureFrame(now, work) {
  const chained = dpr.prevNow >= 0;
  const iv = chained ? now - dpr.prevNow : 0;
  dpr.prevNow = -1;
  if (!chained) { dpr.inChain = false; return; }
  if (dpr.done || iv <= 0 || document.hidden || !visible) return;
  if (!dpr.inChain) { dpr.inChain = true; dpr.seq++; }
  const x = Math.min(DPR_CLAMP_MS, iv);
  const w = Math.max(0, Math.min(DPR_CLAMP_MS, Number(work) || 0));
  dpr.ring.push([x, w]);
  if (dpr.ring.length > DPR_RING) dpr.ring.shift();
  dpr.ema = dpr.n ? dpr.ema + (x - dpr.ema) * DPR_EMA_K : x;
  dpr.n++;

  if (dpr.phase === 'mantido') {
    const tr = dpr.trial;
    if (now - tr.t >= DPR_PROBE_AFTER_MS && dpr.seq !== tr.seq) {
      dpr.phase = 'sondando';
      dprNote(`DPR: sondando ${dprLevel(tr.from)} de novo (o ${dprLevel(tr.to)} ajudou mesmo?)`);
      setDprCap(tr.from);
    }
    return;
  }
  if (dpr.win) {
    const wn = dpr.win;
    if (wn.skip > 0) { wn.skip--; return; }
    wn.sum += x;
    wn.n++;
    if (wn.n < DPR_WINDOW) return;
    windowDone(wn.sum / wn.n, now);
    return;
  }
  // 'observando'
  if (dpr.n < DPR_MIN_FRAMES) return;
  if (dpr.ema > DPR_SLOW_MS) dpr.slow++;
  else dpr.slow = 0;
  if (dpr.slow >= DPR_SUSTAIN) stepDprDown(now);
}

function windowDone(avg, now) {
  const tr = dpr.trial;
  const lv = (c) => dprLevel(c);
  const ms = (v) => v.toFixed(1);
  dpr.win = null;
  if (dpr.phase === 'testando') {
    tr.after = avg;
    if (avg < tr.before * DPR_GAIN) {
      // Helped, as far as this window says: kept for the session, NOT saved
      // (the slow stretch may simply have ended; the probe tells).
      dpr.phase = 'mantido';
      tr.t = now;
      tr.seq = dpr.seq;
      dprNote(`DPR ${lv(tr.to)} ajudou (${ms(tr.before)} -> ${ms(avg)} ms): mantido, ainda não lembrado`);
    } else {
      // No gain (Low Power Mode, CPU-bound, ...): back to the previous level,
      // nothing saved, no more trials this session.
      dprNote(`DPR ${lv(tr.to)} não ajudou (${ms(tr.before)} -> ${ms(avg)} ms): de volta a ${lv(tr.from)}, não lembrado`);
      setDprCap(tr.from);
      dprStop();
    }
  } else if (dpr.phase === 'sondando') {
    tr.probe = avg;
    if (avg > DPR_SLOW_MS && tr.after < avg * DPR_GAIN) {
      dpr.phase = 'reconfirmando';
      dprNote(`DPR ${lv(tr.from)} continua lento (${ms(avg)} ms contra ${ms(tr.after)}): de volta a ${lv(tr.to)} para reconfirmar`);
      setDprCap(tr.to);
    } else {
      // The old level is fine now: the slow stretch was passing.
      dprNote(`DPR ${lv(tr.from)} rápido de novo (${ms(avg)} ms): a lentidão era passageira, fica ${lv(tr.from)}, não lembrado`);
      dprWatch();
    }
  } else if (dpr.phase === 'reconfirmando') {
    if (avg < tr.probe * DPR_GAIN) {
      if (!dpr.fixed) saveDpr(tr.to);
      dprNote(`DPR ${lv(tr.to)} confirmado (${ms(tr.probe)} -> ${ms(avg)} ms): lembrado`);
      dprWatch();
    } else {
      // Inconsistent (the lower level is slow too now): keep it for the
      // session (the old one was slow a moment ago), save nothing, stop.
      dprNote(`DPR ${lv(tr.to)} não reconfirmou (${ms(tr.probe)} -> ${ms(avg)} ms): fica na sessão, não lembrado`);
      dprStop();
    }
  }
}

function stepDprDown(now) {
  const dev = window.devicePixelRatio || 1;
  const cur = Math.min(dev, dpr.cap);
  const next = DPR_STEPS.find((v) => v < dpr.cap - 1e-6 && v < cur - 1e-6);
  if (next === undefined || !stage) { dprStop(); return; }
  const capped = cadenceCapped();
  dpr.trials++;
  dpr.steps.push({ from: cur, to: Math.min(dev, next), ema: +dpr.ema.toFixed(1) });
  dpr.trial = { from: dpr.cap, to: next, before: dpr.ema, after: null, probe: null, t: now, seq: dpr.seq };
  dpr.phase = 'testando';
  dprNote(`DPR ${cur} -> ${Math.min(dev, next)} (quadro médio ${dpr.ema.toFixed(1)} ms${capped ? ', cadência presa em 30 fps' : ''}): testando`);
  dpr.ema = 0; dpr.n = 0; dpr.slow = 0;
  setDprCap(next);
}


// ---------------------------------------------------------------- frame loop

function onFrame(now) {
  const rafNow = now;
  const t0 = performance.now();
  if (debugClock === null) measureFrame(rafNow, dpr.lastWork + (stage ? stage.stats.lastRenderMs : 0));
  if (debugClock !== null) now = debugClock;
  const t = performance.now();
  if (perf) {
    if (perf.prev > 0) perf.intervals.push(now - perf.prev);
    perf.prev = now;
  }
  lastFrameAt = t;
  const more = animator.step(now, debugClock === null ? MAX_FRAME_GAP_MS : 0);
  const camMore = camAnim ? camAnim.step(now) : false;
  const pulseMore = pulse ? pulse.step(now) : false;
  const fxMore = particles ? particles.step(now) : false;
  const dicaMore = dicaAnim ? dicaAnim.step(now) : false;
  updateShadows();
  if (viewDirty) emitView();
  const anim = more || pulseMore || fxMore || dicaMore;
  if (anim && dpr.slowSim && debugClock === null) {
    const until = performance.now() + Math.max(0, Number(dpr.slowSim(getDpr())) || 0);
    while (performance.now() < until) { /* _debug: a slow phone */ }
  }
  if (perf) perf.cpu.push(performance.now() - t);
  // Only animation frames feed the DPR average (a gesture's frames follow
  // the finger's event rate, not the GPU).
  dpr.prevNow = anim ? rafNow : -1;
  dpr.lastWork = performance.now() - t0;
  return more || camMore || pulseMore || fxMore || dicaMore;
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
tiltCtl.setReduced(reducedMotion);   // the parallax follows the view's reduced motion (system or app)

const tilt = {
  enable() { tiltCtl.enable(); },             // SYNCHRONOUS: call inside the click handler
  disable() { tiltCtl.disable(); },
  recalibrate() { tiltCtl.recalibrate(); },
  state() { return tiltCtl.getState(); },    // .blocked = 'reduced' while reduced motion holds it off
};

// ---------------------------------------------------------------- public API

// F4c (verification): the mount was ONE main-thread task (WebGL context
// ~30%, the PMREM environment map ~50%, world + pieces + first compile the
// rest): 1.6-4.6 s on the headless bench at CPU 4x with the machine loaded,
// i.e. up to 4.7 s between two setInvite calls on the host's SALA (the app
// drops the NFC invite 3 s after the last one). While warmGentle() (app +
// invite up) it runs in four steps instead. A step starts at once when the
// time since the last setInvite plus its estimate (the longest step so far,
// x2 for the PMREM step, x1.3 after it) fits in MOUNT_BUDGET_MS, or when the
// invite was re-sent less than MOUNT_FRESH_MS ago; otherwise it waits for
// the tick that re-sends it (MOUNT_STEP_WAIT_MS at most). A fast phone never waits; a slow
// one freezes for one step (~1/2 of the mount at most: the PMREM) instead of
// the whole mount, right after a setInvite. Waiting for EVERY step (the first
// try) delayed the mount by up to 3.6 s and, under load, the prewarm with it
// (1 of 4 bench runs had the first ceremony cold).
// Between the steps stage exists and world does not: every public function
// already guards on world (setPosition keeps `pending`, setSets/setBoard
// wait, warm steps skip) and a frame without stage.scene draws nothing.
// Elsewhere (browser, no invite) the mount stays synchronous, as before.
const MOUNT_STEP_WAIT_MS = 1200;
const MOUNT_BUDGET_MS = 1800; // since the last setInvite + the next step's estimate (TTL 3 s, tick 250 ms)
const MOUNT_FRESH_MS = 150;   // a setInvite this recent: go whatever the estimate
let mountToken = null;
const mountSteps = [];        // debug: [{step, ms, waited}]

// ms since the app last got the invite (Infinity when unknown).
function sinceInvite() {
  try {
    const li = window.Xadrez && window.Xadrez.native && window.Xadrez.native.lastInvite;
    return li && li.at ? Math.max(0, Date.now() - li.at) : Infinity;
  } catch (err) { return Infinity; }
}

function mount(canvas) {
  if (mountPromise && canvas === canvasEl) return mountPromise;
  if (mountPromise) dispose();
  canvasEl = canvas;
  const token = {};
  mountToken = token;
  mountSteps.length = 0;
  let envScene = null;
  const steps = [
    () => mountStage(canvas),
    () => { if (!world) envScene = stage.buildScene(); },    // PMREM: the longest piece
    () => { if (!world) buildWorld(envScene); envScene = null; },
    () => mountFinish(canvas),
  ];
  mountPromise = new Promise((resolve, reject) => {
    if (!warmGentle()) {
      for (const s of steps) s();
      resolve();
      return;
    }
    let i = 0;
    let est = 0;   // the longest step so far
    const run = (waited) => {
      const t0 = performance.now();
      steps[i]();
      const ms = performance.now() - t0;
      est = Math.max(est, ms);
      mountSteps.push({ step: i, ms: Math.round(ms), waited: Math.round(waited) });
      i++;
      if (i >= steps.length) { resolve(); return; }
      const w0 = performance.now();
      const poll = () => {
        if (mountToken !== token) return;   // disposed meanwhile: abandoned
        const waited = performance.now() - w0;
        // the PMREM step (1) has measured ~2x the context step (0); later
        // steps are shorter than the longest so far
        const since = sinceInvite();
        const go = since < MOUNT_FRESH_MS || since + est * (i === 1 ? 2 : 1.3) <= MOUNT_BUDGET_MS;
        if (warmGentle() && !go && waited < MOUNT_STEP_WAIT_MS) { setTimeout(poll, 20); return; }
        try { run(waited); } catch (err) { reject(err); }
      };
      setTimeout(poll, 0);   // after the tick that was due meanwhile (it may re-send the invite)
    };
    run(0);   // the first step now: the UI already aligned it with the tick (ui.js mountAligned)
  });
  // A WebGL failure becomes a rejected promise, and mount() can be retried.
  // A failure after the stage exists (e.g. in buildWorld) must not leave its
  // resize/context listeners behind: dispose() tears down whatever was made.
  mountPromise.catch(() => { dispose(); });
  return mountPromise;
}

function mountStage(canvas) {
  // The sets (shared geometries/materials) survive dispose/re-mount.
  setFor('w');
  animator = createAnimator(requestRender);
  animator.setSpeed(speed);
  camAnim = createAnimator(requestRender);
  pulse = createAnimator(requestRender);
  pulse.setSpeed(speed);                        // setSpeed() before (re)mount holds for the turn pulse too
  dicaAnim = createAnimator(requestRender);
  dicaAnim.setSpeed(speed);                     // P1: "Animação: rápida" speeds the hint's entrance too
  stage = createStage(canvas, {
    onFrame,
    onCameraChange() { viewDirty = true; },
    // Lost in the middle of an animation: land everything (promises true),
    // the restore below redraws the final position.
    onContextLost() { skipAnimation(); },
    onContextRestored() {
      const list = currentList();
      cancelWarm();
      disposeWorld();
      buildWorld();
      resetWarm();
      rebuildPieces(list, true);
      warmFirstCompile();
    },
  });
  if (dpr.cap !== stage.maxDpr) stage.setMaxDpr(dpr.cap);
  picker = createPicker(stage.camera, canvas);
  stage.rig.set(camState);
  if (pendingInsets) stage.setInsets(pendingInsets);
  stage.setOrientation(orientation);
}

function mountFinish(canvas) {
  rebuildPieces(pending, true);
  pending = [];
  resetWarm();              // a new renderer: nothing is compiled / uploaded in it yet
  gestures = createGestures(canvas, gestureCb);
  on(window, 'pointerdown', onAnyDown, true);
  on(window, 'pointerup', onAnyUp, true);
  on(window, 'pointercancel', onAnyUp, true);
  on(window, 'blur', unfreezeAll);
  on(document, 'visibilitychange', onVisibility);
  stage.setVisible(visible);
  stage.fit();
  // Registry downloads (Clássico, Mármore) get warmed when they land.
  for (const kind of ['sets', 'boards']) {
    const r = registry(kind);
    if (r && typeof r.onChange === 'function') {
      try {
        const off = r.onChange((id, st) => { if (st && st.state === 'ready') scheduleWarm(); });
        if (typeof off === 'function') regOff.push(off);
      } catch (err) { console.warn('[view3d] registry.onChange:', err); }
    }
  }
  warmFirstCompile();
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
  // A set that is already warm (the registry ones, warmed when they loaded)
  // costs nothing here; a new one gets its programs started now (compile is
  // cheap and asynchronous in the driver) and its draw in the next idle time.
  if (!isWarm()) warmFirstCompile();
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
  const cur = boardDef || defaultBoard;
  if (world && def.id && def.id === cur.id && boardObject(world.board)) {
    // The same board under another def object (the default Madeira vs the
    // registry's, which the lobby sets right before the ceremony): keep the
    // one built and uploaded (F4: a rebuild re-uploads its texture in the
    // frame before the ceremony).
    if (warmedBoards.has(cur)) warmedBoards.add(def);
    boardDef = def;
    return true;
  }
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
  if (!isWarm()) scheduleWarm();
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
  playDicaEntrance();
  applyLifts(false);
  requestRender();
}

// P1: the entrance of a NEW hint (the same hint pushed again plays nothing).
const DICA_GROW_MS = 520;      // --t-luz, eased like --assenta
const DICA_PULSE_MS = 380;     // the destination ring, once, after the arrow lands
const DICA_FADE_MS = 200;      // reduced motion: opacity only
const assenta = (t) => 1 - Math.pow(1 - t, 4);   // ~cubic-bezier(.22, 1, .36, 1)
function playDicaEntrance() {
  const d = highlights.dica;
  const key = d ? d.de + d.para : '';
  if (key === dicaKey) return;
  dicaKey = key;
  if (dicaAnim) dicaAnim.cancel();
  const hl = world && world.hl;
  if (!hl || typeof hl.dicaAnim !== 'function') return;
  if (!d) { hl.dicaAnim(1, 1, 1); return; }
  if (!dicaAnim || !visible || document.hidden) { hl.dicaAnim(1, 1, 1); return; }
  if (reducedMotion) {
    hl.dicaAnim(1, 0, 1);
    dicaAnim.tween(DICA_FADE_MS, (e) => hl.dicaAnim(1, e, 1), ease.linear);
    return;
  }
  hl.dicaAnim(0, 1, 1);
  dicaAnim.enqueue(() => ({
    tracks: [
      { at: 0, dur: DICA_GROW_MS, fn: (p) => hl.dicaAnim(assenta(p), 1, 1) },
      { at: DICA_GROW_MS - 60, dur: DICA_PULSE_MS, fn: (p) => hl.dicaAnim(null, null, p >= 1 ? 1 : 1 + 0.28 * Math.sin(Math.PI * p)) },
    ],
  }));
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
  stallLimit = STALL_MS;
  // A transition in flight lands on its target first (never save a half-way pose).
  if (camAnim && stage) camAnim.skip();
  if (stage) camState = stage.rig.get();
  saveState(camState);
  cancelWarm();
  for (const off of regOff) { try { off(); } catch (err) { /* gone */ } }
  regOff = [];
  for (const fn of Array.from(warmWaiters)) fn(false);
  warmWaiters.clear();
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
  if (dicaAnim) dicaAnim.cancel();
  dicaAnim = null;
  dicaKey = '';
  mountPromise = null;
  mountToken = null;   // F4c: a stepped mount still running stops here
  canvasEl = null;
}

// Not part of the contract: for dev/view-test and console debugging.
let feedClock = 0;      // dprFeed's synthetic clock
let feedChain = false;  // dprFeed: the last synthetic frame was animated (calls continue one chain)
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
  // P1: the hint as drawn ({visible, len, grow, alpha, pulse, lastOpacity, from, to}) and whether its entrance runs.
  dica: () => (world && world.hl.dicaInfo ? Object.assign(world.hl.dicaInfo(), { key: dicaKey, busy: !!(dicaAnim && dicaAnim.busy()) }) : null),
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
  pulsePlanned: () => (pulse ? pulse.planned() : []),    // same for the turn pulse (F4)
  get speed() { return speed; },
  get sets() { return { w: sets.w && sets.w.id, b: sets.b && sets.b.id, wMotion: profileOf(sets.w).id, bMotion: profileOf(sets.b).id }; },
  get board() { return world ? world.board.id || (boardDef && boardDef.id) || 'madeira' : null; },
  tintClones() { let n = 0; for (const e of tintCache.values()) for (const k in e) n += e[k].length; return n; },
  // F4
  programs: () => (stage ? (stage.renderer.info.programs || []).length : 0),
  memory: () => (stage ? { ...stage.renderer.info.memory, programs: (stage.renderer.info.programs || []).length } : null),
  warmLog: () => warmLog.slice(),
  get warmFrames() { return warmFrames; },
  get warmSlices() { return warmSlices; },
  mountSteps: () => mountSteps.slice(),
  warmGentle: () => warmGentle(),
  warmHold: () => warmHold,
  warmTodo: () => { const t = warmTodo(); return { sets: t.sets.map((x) => x.id || '?'), boards: t.boards.map((x) => x.id || '?'), extras: t.extras }; },
  get reducedOverride() { return reducedOverride; },
  dprInfo: () => ({
    dpr: getDpr(), cap: dpr.cap, fixed: dpr.fixed, device: window.devicePixelRatio || 1,
    ema: +dpr.ema.toFixed(2), n: dpr.n, slow: dpr.slow,
    confirm: dpr.trial ? { ...dpr.trial } : null,   // name kept from F4 (the running trial)
    phase: dpr.phase, trials: dpr.trials, seq: dpr.seq, capped: cadenceCapped(),
    win: dpr.win ? { ...dpr.win } : null,
    done: dpr.done, steps: dpr.steps.slice(), log: dpr.log.slice(),
    saved: (() => { try { return localStorage.getItem(DPR_KEY); } catch (err) { return null; } })(),
    buffer: stage ? [stage.renderer.domElement.width, stage.renderer.domElement.height] : null,
  }),
  // Back to a fresh session at `cap` (tests only: the game never goes up by itself).
  dprReset(cap = DPR_STEPS[0], { forget = true } = {}) {
    if (forget) { try { localStorage.removeItem(DPR_KEY); } catch (err) { /* private mode */ } }
    dpr.fixed = null;
    dprRestart(cap);
    feedChain = false;
    return getDpr();
  },
  // Feeds synthetic frames to the DPR logic, no render. Each item: a number
  // (interval ms; the frame counts as busy the whole interval), {iv, work}
  // (work = main-thread ms of the frame), or null / {gap: ms} (the animation
  // chain ends: rest for `gap` ms, default 1000). The synthetic clock keeps
  // going across calls (a probe waits DPR_PROBE_AFTER_MS), and so does the
  // animation chain until a gap.
  dprFeed(items) {
    let t = Math.max(feedClock, performance.now());
    let chained = feedChain;
    for (const it of items) {
      if (it === null || (typeof it === 'object' && 'gap' in it)) {
        t += it && isFinite(it.gap) ? it.gap : 1000;
        dpr.prevNow = -1;
        measureFrame(t, 0);
        chained = false;
        continue;
      }
      const iv = typeof it === 'number' ? it : Number(it.iv);
      const work = typeof it === 'number' ? it : Number(it.work) || 0;
      if (!chained) { dpr.prevNow = -1; measureFrame(t, 0); chained = true; }
      dpr.prevNow = t; t += iv; measureFrame(t, work);
    }
    dpr.prevNow = -1;
    feedClock = t;
    feedChain = chained;
    return getDpr();
  },
  // fn(currentDpr) -> ms of busy work added to every animated frame (null = off).
  slowFrames(fn) { dpr.slowSim = typeof fn === 'function' ? fn : (typeof fn === 'number' ? () => fn : null); },
};

function requestRenderPublic() { requestRender(); }

export const view3d = {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRender: requestRenderPublic, dispose,
  setPreset, getPreset, resetView, onViewChange, playTurnPulse, isGesturing,
  projectSquare, pickCheck,
  setSets, getSets, setBoard, getBoard, playCheck, playMate, playAssembly, setSpeed, onFx,
  prewarmAll, isWarm, getDpr, getDprInfo, resetDpr, setReducedMotion, isReducedMotion, getSpeed,
  setWarmHold,
  PRESETS, PRESET_ORDER,
  _debug,
};
export {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRenderPublic as requestRender, dispose,
  setPreset, getPreset, resetView, onViewChange, playTurnPulse, isGesturing,
  projectSquare, pickCheck,
  setSets, getSets, setBoard, getBoard, playCheck, playMate, playAssembly, setSpeed, onFx,
  prewarmAll, isWarm, getDpr, getDprInfo, resetDpr, setReducedMotion, isReducedMotion, getSpeed,
  setWarmHold,
};
export default view3d;
