// view3d.js — the 3D chess VIEW (ES module). Contract items 3 and 4 (F1).
//
// The view is only a view: the truth is the UCI move list held by ns.rules /
// ns.match. No dependency on rules or network. Every repositioning without
// animation goes through ONE function (rebuildPieces): setPosition, the WebGL
// context restore and dispose/mount all use it.
//
//   import { view3d } from './view/view3d.js?v=f1b';   // also default export
//   await view3d.mount(canvas);
//   view3d.setOrientation('w');
//   view3d.setPosition(game.pieces());
//   await view3d.animateMove(info);                     // MoveInfo of ns.rules
//
// Pieces: createBrinquedoSet(THREE).makePiece(type, color), base at y=0.
// Each piece is root (moves on x/z) > body (lift, hop, squash, scale) > set mesh
// (vis: the turn pulse hops this one, so it never fights the lift).
//
// F1b: the camera belongs to the player (camera.js: presets PADRÃO / DE CIMA /
// BAIXA, 2-finger gestures from gestures.js, remembered in localStorage),
// taps resolve "target first" in screen px (pick.js), projectSquare() and
// pickCheck() expose the tap mapping, playTurnPulse() is the SUA VEZ wave.

import * as THREE from 'three';
import { createBrinquedoSet } from '../sets/brinquedo.js?v=f1a';
import { createStage, CAMERA } from './scene.js?v=f1b';
import { createBoard, createHighlights, squareToXZ, isSquare, FILES } from './board.js?v=f1b';
import { createPicker, TARGET_MIN_PX, TARGET_K } from './pick.js?v=f1b';
import { createAnimator, ease } from './anim.js?v=f1b';
import { createTilt } from './tilt.js?v=f1b';
import { PRESETS, PRESET_ORDER, LIMITS, presetState, loadState, saveState, normAz } from './camera.js?v=f1b';
import { createGestures } from './gestures.js?v=f1b';

const LIFT = 0.12;             // selected piece rises this much
const LIFT_MS = 120;
const RAISE_MS = 60;           // move: lift-off before the arc
const SQUASH_MS = 110;         // move: landing squash
const CAPTURE_MS = 200;        // victim shrinks and disappears
const ROOK_DELAY_MS = 120;     // castling: the rook starts after the king
const PROMO_MS = 180;          // promotion pop 0 -> 1.1 -> 1
const REDUCED_MS = 150;        // prefers-reduced-motion: plain slide
const WATCHDOG_MS = 2500;      // a move still not landed by then is skipped (rAF stalled)
const CAM_MS = 400;            // preset / reset transition
const SNAP_MS = 180;           // azimuth snap / zoom recentre after a gesture
const SAVE_MS = 350;           // wheel zoom: settle + save after this pause
const PULSE_SPREAD_MS = 450;   // turn pulse: the farthest piece starts this late
const PULSE_MS = 380;          // turn pulse: one piece's glow + hop
const PULSE_HOP = 0.06;        // squares
const GLOW_LEVELS = 8;         // emissive steps (shared material clones)
const GLOW_COLOR = 0xffd27a;
const GLOW_MAX = 0.85;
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
let animator = null;           // move animations (cancelled by setPosition)
let camAnim = null;            // camera transitions (never touched by setPosition)
let fx = null;                 // turn pulse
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
let viewDirty = false;
let lastViewKey = '';
let camTween = null;
let saveTimer = 0;
let settleTimer = 0;
let camState = loadState() || presetState('padrao');   // survives dispose/re-mount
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
  const meshes = [];
  vis.traverse((o) => { if (o.isMesh) meshes.push({ mesh: o, base: o.material }); });
  const rec = {
    id: nextId++, type, color, square, root, body, vis, meshes, glow: 0,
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
  if (fx) fx.skip();   // pulse: restores materials on the old records, resolves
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
  if (fx) fx.skip();
  updateShadows();
  requestRender();
}

// ---------------------------------------------------------------- frame loop

function onFrame(now) {
  const more = animator.step(now);
  const camMore = camAnim ? camAnim.step(now) : false;
  const fxMore = fx ? fx.step(now) : false;
  updateShadows();
  if (viewDirty) emitView();
  return more || camMore || fxMore;
}

// ---------------------------------------------------------------- turn pulse (B)

// Shared emissive clones of the set's materials, one per glow level, so a
// piece can glow without owning materials (same shader program: only the
// emissive uniform differs, nothing recompiles).
const glowCache = new Map();   // base material -> [clone level 1..GLOW_LEVELS]
function glowMaterial(base, level) {
  let arr = glowCache.get(base);
  if (!arr) {
    arr = [];
    for (let i = 1; i <= GLOW_LEVELS; i++) {
      const m = base.clone();
      if (m.emissive) {
        m.emissive.setHex(GLOW_COLOR);
        m.emissiveIntensity = GLOW_MAX * i / GLOW_LEVELS;
      }
      m.name = (base.name || 'mat') + '-glow' + i;
      arr.push(m);
    }
    glowCache.set(base, arr);
  }
  return arr[level - 1];
}

function setGlow(rec, amount) {
  const level = Math.max(0, Math.min(GLOW_LEVELS, Math.round(amount * GLOW_LEVELS)));
  if (level === rec.glow) return;
  rec.glow = level;
  for (const m of rec.meshes) m.mesh.material = level ? glowMaterial(m.base, level) : m.base;
}

// The wave over the player's pieces when the turn becomes theirs: each piece
// glows and hops 0.06 square, delayed by its distance to the king. < 1 s,
// never blocks taps, skipAnimation() ends it, reduced motion = one glow.
function playTurnPulse(color) {
  if (color !== 'w' && color !== 'b') return Promise.resolve(false);
  if (!world || !fx) return Promise.resolve(false);
  fx.skip();   // one pulse at a time
  const recs = [];
  for (const rec of bySquare.values()) if (rec.color === color && !rec.dying) recs.push(rec);
  if (!recs.length) return Promise.resolve(true);
  const king = recs.find((r) => r.type === 'k');
  const k = king ? squareToXZ(king.square) : { x: 0, z: 0 };
  const dist = (r) => { const p = squareToXZ(r.square); return Math.hypot(p.x - k.x, p.z - k.z); };
  const maxD = Math.max(1, ...recs.map(dist));
  const done = fx.enqueue(() => {
    const tracks = recs.map((rec) => ({
      at: reducedMotion ? 0 : dist(rec) / maxD * PULSE_SPREAD_MS,
      dur: reducedMotion ? PULSE_MS * 1.5 : PULSE_MS,
      fn: (p) => {
        if (p >= 1) { setGlow(rec, 0); rec.vis.position.y = 0; return; }
        const w = Math.sin(Math.PI * p);
        setGlow(rec, w);
        rec.vis.position.y = reducedMotion ? 0 : PULSE_HOP * Math.sin(Math.PI * Math.min(1, p * 1.25));
      },
    }));
    return { tracks };
  });
  if (!visible || document.hidden) fx.skip();
  const guard = setTimeout(() => { if (fx) fx.skip(); }, WATCHDOG_MS);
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
}
function onAnyUp(e) {
  activePointers.delete(e.pointerId);
  if (!activePointers.size) tiltCtl.setFrozen(false);
}

function onVisibility() {
  if (!document.hidden) return;
  // Hidden tab: rAF stops, so finish animations now (their promises resolve).
  if (animator) animator.skip();
  if (fx) fx.skip();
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
    // The set (shared geometries/materials) survives dispose/re-mount: a new
    // one per mount would only duplicate the same buffers.
    if (!set) set = createBrinquedoSet(THREE);
    animator = createAnimator(requestRender);
    camAnim = createAnimator(requestRender);
    fx = createAnimator(requestRender);
    stage = createStage(canvas, {
      onFrame,
      onCameraChange() { viewDirty = true; },
      onContextLost() { if (animator) animator.skip(); if (fx) fx.skip(); },
      onContextRestored() {
        const list = currentList();
        disposeWorld();
        buildWorld();
        rebuildPieces(list);
      },
    });
    picker = createPicker(stage.camera, canvas);
    stage.rig.set(camState);
    if (pendingInsets) stage.setInsets(pendingInsets);
    stage.setOrientation(orientation);
    buildWorld();
    rebuildPieces(pending);
    pending = [];
    gestures = createGestures(canvas, gestureCb);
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
  if (!visible) {
    if (animator) animator.skip();
    if (fx) fx.skip();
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
  // A transition in flight lands on its target first (never save a half-way pose).
  if (camAnim && stage) camAnim.skip();
  if (stage) camState = stage.rig.get();
  saveState(camState);
  if (stage || world) pending = currentList();
  if (fx) fx.skip();
  if (camAnim) camAnim.cancel();
  camTween = null;
  if (animator) animator.cancel();
  for (const rec of Array.from(live)) removeRecord(rec);
  bySquare.clear();
  disposeWorld();
  if (stage) stage.dispose();
  stage = null;
  picker = null;
  animator = null;
  camAnim = null;
  fx = null;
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
        if (!(fx && fx.busy()) && (rec.glow || Math.abs(rec.vis.position.y) > 1e-6)) anomalies.push(sq + ': pulso não terminou');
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
  get rig() { return stage && stage.rig; },
  get gestures() { return gestures; },
  viewInfo,
  env: envReport,
  pulseBusy: () => !!(fx && fx.busy()),
  PRESET_ORDER,
  pick(clientX, clientY) {
    return picker ? picker.pick(clientX, clientY, world && world.piecesGroup, highlights.targets.map((t) => t.sq), highlights.selected) : null;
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
  setPreset, getPreset, resetView, onViewChange, playTurnPulse, isGesturing,
  projectSquare, pickCheck,
  PRESETS, PRESET_ORDER,
  _debug,
};
export {
  mount, setOrientation, setPosition, animateMove, skipAnimation, setHighlights,
  onTap, tilt, setVisible, setInsets, requestRenderPublic as requestRender, dispose,
  setPreset, getPreset, resetView, onViewChange, playTurnPulse, isGesturing,
  projectSquare, pickCheck,
};
export default view3d;
