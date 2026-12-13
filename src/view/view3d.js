// view3d.js — the 3D chess VIEW (ES module). Contract items 3 and 4 (F1).
//
// The view is only a view: the truth is the UCI move list held by ns.rules /
// ns.match. No dependency on rules or network. Every repositioning without
// animation goes through ONE function (rebuildPieces): setPosition, the WebGL
// context restore and dispose/mount all use it.
//
//   import { view3d } from './view/view3d.js?v=f1a';   // also default export
//   await view3d.mount(canvas);
//   view3d.setOrientation('w');
//   view3d.setPosition(game.pieces());
//   await view3d.animateMove(info);                     // MoveInfo of ns.rules
//
// Pieces: createBrinquedoSet(THREE).makePiece(type, color), base at y=0.
// Each piece is root (moves on x/z) > body (lift, hop, squash, scale) > set mesh.

import * as THREE from 'three';
import { createBrinquedoSet } from '../sets/brinquedo.js?v=f1a';
import { createStage, CAMERA } from './scene.js?v=f1a';
import { createBoard, createHighlights, squareToXZ, isSquare } from './board.js?v=f1a';
import { createPicker } from './pick.js?v=f1a';
import { createAnimator, ease } from './anim.js?v=f1a';
import { createTilt } from './tilt.js?v=f1a';

const LIFT = 0.12;             // selected piece rises this much
const LIFT_MS = 120;
const RAISE_MS = 60;           // move: lift-off before the arc
const SQUASH_MS = 110;         // move: landing squash
const CAPTURE_MS = 200;        // victim shrinks and disappears
const ROOK_DELAY_MS = 120;     // castling: the rook starts after the king
const PROMO_MS = 180;          // promotion pop 0 -> 1.1 -> 1
const REDUCED_MS = 150;        // prefers-reduced-motion: plain slide
const WATCHDOG_MS = 2500;      // a move still not landed by then is skipped (rAF stalled)
const TAP_SLOP_PX = 14;        // a pointer that moved more than this is not a tap
const MAX_PIECES = 48;         // shadow instances (32 + room for promotions in flight)
const BLOB_OPACITY = 0.72;
const TYPES = 'pnbrqk';

const reducedMotion = typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- state

let canvasEl = null;
let mountPromise = null;
let stage = null;
let set = null;
let animator = null;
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
const shadowR = {};            // type -> blob radius
const listeners = [];          // [target, type, fn, opts] for dispose

function on(target, type, fn, opts) {
  target.addEventListener(type, fn, opts);
  listeners.push([target, type, fn, opts]);
}

const requestRender = () => { if (stage) stage.requestRender(); };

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

function radiusFor(type) {
  if (shadowR[type]) return shadowR[type];
  const size = new THREE.Box3().setFromObject(set.makePiece(type, 'w')).getSize(new THREE.Vector3());
  shadowR[type] = Math.min(0.5, Math.max(0.22, 0.62 * Math.max(size.x, size.z)));
  return shadowR[type];
}

function makeRecord(type, color, square) {
  const vis = set.makePiece(type, color);
  const body = new THREE.Group();
  body.add(vis);
  const root = new THREE.Group();
  root.add(body);
  const rec = {
    id: nextId++, type, color, square, root, body,
    liftTarget: 0, liftTween: null, anim: 0, dying: false, radius: radiusFor(type),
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

// THE single repositioning path (no animation).
function rebuildPieces(list) {
  if (animator) animator.cancel();
  for (const rec of Array.from(live)) removeRecord(rec);
  bySquare.clear();
  for (const p of list) {
    const rec = makeRecord(p.type, p.color, p.square);
    bySquare.set(p.square, rec);
    addRecord(rec);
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

// Selected piece up, every other one down. Pieces in a move animation get
// their target applied when the move ends.
function applyLifts(instant) {
  for (const rec of live) {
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
  let i = 0;
  for (const rec of live) {
    if (i >= MAX_PIECES) break;
    const y = Math.max(0, rec.body.position.y);
    const k = 1 / (1 + 0.9 * y);
    const s = Math.max(0, rec.body.scale.x);
    const r = rec.radius * k * Math.min(1, s);
    _pos.set(rec.root.position.x, 0.004, rec.root.position.z);
    _scl.set(r, 1, r);
    sh.setMatrixAt(i, _m.compose(_pos, _q, _scl));
    const a = k * k * Math.min(1, s);
    sh.setColorAt(i, _col.setRGB(a, a, a));
    i++;
  }
  sh.count = i;
  sh.instanceMatrix.needsUpdate = true;
  if (sh.instanceColor) sh.instanceColor.needsUpdate = true;
}

// ---------------------------------------------------------------- world

function buildWorld() {
  const scene = stage.buildScene();
  const board = createBoard(stage.renderer);
  board.setOrientation(orientation);
  const hl = createHighlights();
  hl.set(highlights);
  const piecesGroup = new THREE.Group();
  piecesGroup.name = 'pieces';
  const shadows = makeShadows();
  scene.add(board.group, hl.group, piecesGroup, shadows);
  world = { board, hl, piecesGroup, shadows };
}

function disposeWorld() {
  if (!world) return;
  world.board.dispose();
  world.hl.dispose();
  world.shadows.geometry.dispose();
  world.shadows.material.map.dispose();
  world.shadows.material.dispose();
  world.shadows.dispose();
  world = null;
}

// ---------------------------------------------------------------- move animation (item 4)

function hopTracks(tracks, rec, from, to, at, squash) {
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const root = rec.root, body = rec.body;
  if (reducedMotion) {
    let y0 = null;
    tracks.push({ at, dur: REDUCED_MS, fn: (p) => {
      if (y0 === null) y0 = body.position.y;
      const e = ease.outQuad(p);
      root.position.set(from.x + (to.x - from.x) * e, 0, from.z + (to.z - from.z) * e);
      body.position.y = y0 * (1 - e);
    } });
    return at + REDUCED_MS;
  }
  const H = 0.15 + 0.04 * dist;
  const dur = Math.min(420, Math.max(240, 200 + 25 * dist));
  let y0 = null, yUp = LIFT;
  tracks.push({ at, dur: RAISE_MS, fn: (p) => {
    if (y0 === null) { y0 = body.position.y; yUp = Math.max(y0, LIFT); }
    body.position.y = y0 + (yUp - y0) * ease.outQuad(p);
  } });
  tracks.push({ at: at + RAISE_MS, dur, fn: (p) => {
    if (y0 === null) { y0 = body.position.y; yUp = Math.max(y0, LIFT); }
    const e = ease.inOutCubic(p);
    root.position.set(from.x + (to.x - from.x) * e, 0, from.z + (to.z - from.z) * e);
    body.position.y = p >= 1 ? 0 : yUp * (1 - e) + H * Math.sin(Math.PI * p);
    const s = p >= 1 ? 1 : 1 + 0.05 * Math.sin(Math.PI * p);
    body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
  } });
  const land = at + RAISE_MS + dur;
  if (squash) {
    tracks.push({ at: land, dur: SQUASH_MS, fn: (p) => {
      const k = p >= 1 ? 0 : Math.sin(Math.PI * p);
      body.scale.set(1 + 0.06 * k, 1 - 0.12 * k, 1 + 0.06 * k);
    } });
  }
  return land;
}

function popScale(p) {
  if (p >= 1) return 1;
  if (p < 0.6) return 1.1 * ease.outQuad(p / 0.6);
  return 1.1 - 0.1 * ease.inOutQuad((p - 0.6) / 0.4);
}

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

  // 2) Visual timeline, built when this job starts (after earlier moves).
  const from = squareToXZ(info.from), to = squareToXZ(info.to);
  const done = animator.enqueue(() => {
    const tracks = [];
    const land = hopTracks(tracks, mover, from, to, 0, !promoted);
    if (rook) {
      const rookAt = reducedMotion ? 0 : ROOK_DELAY_MS;
      hopTracks(tracks, rook, squareToXZ(rookFrom), squareToXZ(rookTo), rookAt, true);
    }
    for (const victim of victims) {
      tracks.push({ at: land, dur: reducedMotion ? 0 : CAPTURE_MS, fn: (p) => {
        if (p >= 1) { removeRecord(victim); return; }
        victim.body.scale.setScalar(Math.max(0.0001, 1 - ease.inOutQuad(p)));
      } });
    }
    if (promoted) {
      tracks.push({ at: land, dur: reducedMotion ? 0 : PROMO_MS, fn: (p) => {
        if (mover.root.parent) removeRecord(mover);
        if (!promoted.root.parent && !promoted.removed) addRecord(promoted);
        promoted.body.scale.setScalar(Math.max(0.0001, reducedMotion ? 1 : popScale(p)));
      } });
    }
    return {
      tracks,
      onEnd() {
        for (const r of [mover, rook]) if (r) r.anim = Math.max(0, r.anim - 1);
        applyLifts(false);
        updateShadows();
      },
    };
  });
  // Invisible view or hidden tab: no frames will come, so land it now.
  if (!visible || document.hidden) animator.skip();
  // Watchdog: some WebViews (and background panes) stop rAF without setting
  // document.hidden; a move promise must never hang the caller.
  const guard = setTimeout(() => { if (animator) animator.skip(); }, WATCHDOG_MS);
  done.then(() => clearTimeout(guard));
  return done;
}

function skipAnimation() {
  if (animator) animator.skip();
  updateShadows();
  requestRender();
}

// ---------------------------------------------------------------- frame loop

function onFrame(now) {
  const more = animator.step(now);
  updateShadows();
  return more;
}

// ---------------------------------------------------------------- input

let down = null;
const activePointers = new Set();

function onPointerDown(e) {
  down = { id: e.pointerId, x: e.clientX, y: e.clientY };
}

function onPointerUp(e) {
  if (!down || down.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  down = null;
  if (moved > TAP_SLOP_PX || !world || !stage || stage.lost) return;
  const r = picker.pick(e.clientX, e.clientY, world.piecesGroup, highlights.targets.map((t) => t.sq));
  const ev = { square: r.square, pieceSquare: r.pieceSquare };
  for (const fn of Array.from(tapFns)) {
    try { fn(ev); } catch (err) { console.error('[view3d] onTap:', err); }
  }
}

// Any finger on the screen freezes the parallax (a tap never changes square).
function onAnyDown(e) {
  activePointers.add(e.pointerId);
  tiltCtl.setFrozen(true);
}
function onAnyUp(e) {
  activePointers.delete(e.pointerId);
  if (!activePointers.size) tiltCtl.setFrozen(false);
}

function onVisibility() {
  if (!document.hidden) return;
  // Hidden tab: rAF stops, so finish animations now (their promises resolve).
  if (animator) animator.skip();
  // A pointerup lost while hidden would leave the parallax frozen for good.
  unfreezeAll();
}
function unfreezeAll() {
  activePointers.clear();
  down = null;
  tiltCtl.setFrozen(false);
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
    // The set (shared geometries/materials) survives dispose/re-mount: a new
    // one per mount would only duplicate the same buffers.
    if (!set) set = createBrinquedoSet(THREE);
    animator = createAnimator(requestRender);
    stage = createStage(canvas, {
      onFrame,
      onContextLost() { if (animator) animator.skip(); },
      onContextRestored() {
        const list = currentList();
        disposeWorld();
        buildWorld();
        rebuildPieces(list);
      },
    });
    picker = createPicker(stage.camera, canvas);
    if (pendingInsets) stage.setInsets(pendingInsets);
    stage.setOrientation(orientation);
    buildWorld();
    rebuildPieces(pending);
    pending = [];
    on(canvas, 'pointerdown', onPointerDown);
    on(canvas, 'pointerup', onPointerUp);
    on(canvas, 'pointercancel', () => { down = null; });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(window, 'pointerdown', onAnyDown, true);
    on(window, 'pointerup', onAnyUp, true);
    on(window, 'pointercancel', onAnyUp, true);
    on(window, 'blur', unfreezeAll);
    on(document, 'visibilitychange', onVisibility);
    stage.setVisible(visible);
    stage.fit();
    resolve();
  });
  // A WebGL failure becomes a rejected promise, and mount() can be retried.
  // A failure after the stage exists (e.g. in buildWorld) must not leave its
  // resize/context listeners behind: dispose() tears down whatever was made.
  mountPromise.catch(() => { dispose(); });
  return mountPromise;
}

function setOrientation(color) {
  orientation = color === 'b' ? 'b' : 'w';
  if (!stage) return;
  stage.setOrientation(orientation);
  if (world) world.board.setOrientation(orientation);
  requestRender();
}

function setPosition(pieces) {
  const list = normPieces(pieces);
  if (!world) { if (animator) animator.cancel(); pending = list; return; }
  rebuildPieces(list);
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
  if (!visible && animator) animator.skip();
  stage.setVisible(visible);
}

function dispose() {
  for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
  listeners.length = 0;
  activePointers.clear();
  down = null;
  tiltCtl.disable();
  if (stage || world) pending = currentList();
  if (animator) animator.cancel();
  for (const rec of Array.from(live)) removeRecord(rec);
  bySquare.clear();
  disposeWorld();
  if (stage) stage.dispose();
  stage = null;
  picker = null;
  animator = null;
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
        if (Math.abs(rec.body.scale.x - 1) > 1e-6 || Math.abs(rec.body.scale.y - 1) > 1e-6) anomalies.push(sq + ': escala');
        const wantY = sq === highlights.selected ? LIFT : 0;
        if (!rec.liftTween && Math.abs(rec.body.position.y - wantY) > 1e-6) anomalies.push(sq + ': altura');
      }
      if (live.size !== bySquare.size) anomalies.push(`peças na cena ${live.size} != lógicas ${bySquare.size}`);
    }
    return { pieces, anomalies, live: live.size };
  },
  // Square centre -> client px (to simulate taps).
  squareToClient(sq, y = 0) {
    if (!stage || !isSquare(sq)) return null;
    const p = squareToXZ(sq);
    const s = stage.project(p.x, y, p.z);
    const rect = canvasEl.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y };
  },
  pick(clientX, clientY) {
    return picker ? picker.pick(clientX, clientY, world && world.piecesGroup, highlights.targets.map((t) => t.sq)) : null;
  },
  previewPitch(p) { if (stage) stage.setTilt(stage.view.yaw, p); },
  loseContext() {
    const ext = stage && stage.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 500);
    return true;
  },
};

function requestRenderPublic() { requestRender(); }

export const view3d = {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRender: requestRenderPublic, dispose,
  _debug,
};
export {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRenderPublic as requestRender, dispose,
};
export default view3d;
