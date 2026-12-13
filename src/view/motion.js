// motion.js — animation personality per piece set (ES module). F3, F5.
//
// F5: a profile is DATA. Each event (move, capture, check, mate, assemble,
// promote, plus the react / pose hooks) has a STYLE (a choreography written
// once below) and the style's numbers (durations, heights, angles, squash,
// springs, particles). The two presets reproduce F3 exactly:
//   peso      Clássico, "real weight": move 'arco' (low arc, ~4 deg lean toward
//             the move, firm spring landing with a minimal settle), capture
//             'tomba' (the victim tips over sideways and fades), check
//             'balanca' (the king sways = tremor, red glow at its base), mate
//             'tomba' (the king tips over slowly = tombo), assemble 'cai'.
//   elastico  Brinquedo: move 'salto' (squash before take-off, high jump,
//             stretch in the air, overshoot on landing), capture 'puf' (the
//             attacker stomps, the victim goes "puf" in confetti), check 'pula'
//             (the king jumps and shakes), mate 'gira' (spins and falls on its
//             side with confetti), assemble 'quica'.
// The knight always jumps (higher arc) in both.
//
// SetObj.motion (from src/sets/manifest.js through the registry) is either a
// preset name ('peso' | 'elastico'; anything else = 'peso', as in F3) or a
// spec object, so a new profile can be only parameters:
//   { base: 'peso',                      preset to start from
//     id: 'latao',                       optional name (debug / bench)
//     tune: { arco: 1.2, inclinacao: 6, duracao: 0.9, tremor: 4,
//             quique: 8, mateDuracao: 1.1 },   the form's knobs (TUNE_LIMITS;
//                                        out-of-range values are clamped)
//     particles: { move: 'dust', capture: 'glint', captureGround: 'dust',
//                  mate: 'dust', assemble: null },   kinds of fx.js KINDS
//     move: { style: 'salto', arc: { base: 0.3 } },   any event: another
//                                        style and / or raw numbers (deep merge
//                                        over that style's defaults) }
// A spec that changes nothing resolves to the preset itself (same object, same
// id). New choreography (another verb: "slides", "teleports") is still code: a
// new style in STYLES, with its reduced-motion path and a run of
// dev/view-test.html?cenarios.
//
// A profile only PUSHES TRACKS into the job timeline the view builds (anim.js
// jobs, so skip / speed / FIFO work the same for everything). It gets a
// context C from view3d.js:
//   C.reduced                 reduced motion (system setting or the app's
//                             option, view3d.setReducedMotion): no hops,
//                             squash, particles or shaking; a move is a short
//                             slide, a capture a fade, check / mate only a
//                             static highlight (the mated king is simply shown
//                             lying down). C.burst is a no-op then.
//   C.push(at, dur, fn)       state track; fn(1) must leave the final state
//   C.ev(at, type, rec, x?)   onFx event at that instant ('lift', 'land', ...)
//   C.burst(at, kind, x, y, z, n?)  particles at that instant (fx.js)
//   C.tint(rec, kind, amount) material swap: 'gold' | 'red' glow, 'fade' 0..1
//   C.disc(rec|null, amount)  red glow disc under a king (null hides it)
//   C.remove(rec) / C.add(rec) take a record out of / into the scene
//   C.pose(rec, pose|null)    remember a final pose (the mated king lying down)
// A record: {root (x/z on the board), body (lift, squash, lean), vis (the
// set's object), type, color, baseR (foot radius), height}.
// Every function returns the time (ms, relative to the job) at which its
// part of the picture is over; the profile's own durations are the "normal"
// speed (anim.js multiplies them by view3d.setSpeed).
//
// Hooks for the UX tasks (optional, NEUTRAL by default: they push nothing and
// return `at`, so a profile without them changes nothing):
//   react(C, rec, at, kind)   a piece reacts (reactions sent by the other
//                             player; style 'nenhum' | 'pulinho')
//   pose(C, rec, at)          the VS-screen / mascot pose (style 'nenhum' |
//                             'pulinho')
// view3d does not call them yet (that is the UI task, together with a network
// message for reactions).
//
// measureProfile(profile) runs a profile against a dry context and returns its
// planned durations and largest particle bursts, for the budget checks
// (dev/asset-test.js, pipeline-sets/_config/orcamento-tecnico.md section 7).

import * as THREE from 'three';
import { ease } from './anim.js?v=f4c';

const DEG = Math.PI / 180;
const _ax = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qs = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Tilts body's top toward the horizontal direction (dx, dz) by `ang` rad
// (rotation about the foot centre), optionally after a spin about y.
export function setLean(body, dx, dz, ang, spinY = 0) {
  const L = Math.hypot(dx, dz);
  if (L < 1e-6 || Math.abs(ang) < 1e-7) {
    if (spinY) body.quaternion.setFromAxisAngle(_up, spinY);
    else body.quaternion.identity();
    return;
  }
  _ax.set(dz / L, 0, -dx / L);
  _q.setFromAxisAngle(_ax, ang);
  if (spinY) { _qs.setFromAxisAngle(_up, spinY); _q.multiply(_qs); }
  body.quaternion.copy(_q);
}

// Tipping over about the foot's edge in direction (dx, dz): the foot centre
// rises and slides so the piece pivots on its rim instead of sinking.
export function setTip(body, dx, dz, ang, r) {
  const L = Math.hypot(dx, dz) || 1;
  const ux = dx / L, uz = dz / L;
  setLean(body, ux, uz, ang);
  const k = r * (1 - Math.cos(ang));
  body.position.set(ux * k, r * Math.sin(ang), uz * k);
}

// The mated king falls backwards toward its own side (the back rank is
// usually crowded sideways, the frame behind it is free), a little toward
// the centre file so the fall reads from either player's camera.
function fallDir(k) {
  const back = k.color === 'b' ? -1 : 1;
  const side = k.root.position.x <= 0 ? 0.45 : -0.45;
  const L = Math.hypot(side, 1);
  return { dx: side / L, dz: back / L };
}

function resetBody(body) {
  body.position.set(0, 0, 0);
  body.scale.set(1, 1, 1);
  body.quaternion.identity();
}

// A particle burst described by {kind, n, y, ...}; kind null = none.
function burstOf(C, at, fx, x, y, z, n) {
  if (fx && fx.kind) C.burst(at, fx.kind, x, y, z, n);
}

// Plain slide for prefers-reduced-motion (every style).
function slide(C, rec, from, to, at) {
  const MS = 150;
  let y0 = null;
  C.ev(at, 'lift', rec);
  C.push(at, MS, (p) => {
    if (y0 === null) y0 = rec.body.position.y;
    const e = ease.outQuad(p);
    rec.root.position.set(from.x + (to.x - from.x) * e, 0, from.z + (to.z - from.z) * e);
    rec.body.position.y = p >= 1 ? 0 : y0 * (1 - e);
    if (p >= 1) { rec.body.scale.set(1, 1, 1); rec.body.quaternion.identity(); }
  });
  C.ev(at + MS, 'land', rec);
  return { land: at + MS, end: at + MS };
}

function reducedVanish(C, v, at) {
  C.ev(at, 'capture', v);
  C.push(at, 150, (p) => { C.tint(v, 'fade', p); if (p >= 1) C.remove(v); });
  return at + 150;
}

// Reduced motion, check / mate: the red highlight switches on, stays still for
// `ms` and switches off (no pulse, no sway). Every style.
function staticGlow(C, k, at, ms, amount) {
  C.push(at, ms, (p) => {
    if (p >= 1) { C.tint(k, 'red', 0); C.disc(null, 0); return; }
    C.tint(k, 'red', amount);
    C.disc(k, 1);
  });
  return at + ms;
}

// Squash keeping the volume: vertical factor sy.
function squashY(body, sy) { body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy)); }

// ================================================================ styles
// Each style: run(P) -> the event function; P = that event's parameters.

// ---------------------------------------------------------------- move

function moveArco(P) {
  // Returns {land, end}. o.capture: the move takes a piece (stronger landing).
  return function move(C, rec, from, to, at, o = {}) {
    if (C.reduced) return slide(C, rec, from, to, at);
    const body = rec.body, root = rec.root;
    const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
    const knight = rec.type === 'n';
    const RAISE = P.raiseMs;
    const FLY = knight ? P.fly.knight : clamp(P.fly.base + P.fly.perSq * dist, P.fly.min, P.fly.max);
    const H = knight ? P.arc.knight : P.arc.base + P.arc.perSq * dist;     // low arc
    const LEAN = P.leanDeg * DEG;
    const SETTLE = P.settleMs;
    let y0 = null, yUp = 0;
    const init = () => { if (y0 === null) { y0 = body.position.y; yUp = Math.max(y0, P.liftMin); } };
    C.ev(at, 'lift', rec);
    C.push(at, RAISE, (p) => {
      init();
      body.position.y = y0 + (yUp - y0) * ease.outQuad(p);
      setLean(body, dx, dz, LEAN * 0.35 * ease.outQuad(p));
    });
    C.push(at + RAISE, FLY, (p) => {
      init();
      const e = ease.inOutCubic(p);
      root.position.set(from.x + dx * e, 0, from.z + dz * e);
      if (p >= 1) { body.position.y = 0; setLean(body, 0, 0, 0); return; }
      body.position.y = yUp * (1 - e) + H * Math.sin(Math.PI * p);
      // leans into the move, straightens for the landing
      setLean(body, dx, dz, LEAN * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, p * 1.3))) * (1 - ease.inQuad(p)));
    });
    const land = at + RAISE + FLY;
    C.ev(land, 'land', rec);
    burstOf(C, land, P.fx, to.x, P.fx && P.fx.y, to.z, P.fx && (o.capture ? P.fx.nCapture : P.fx.n));
    const amp = o.capture ? P.captureAmp : 1;
    C.push(land, SETTLE, (p) => {
      if (p >= 1) { body.scale.set(1, 1, 1); body.position.x = body.position.z = 0; setLean(body, 0, 0, 0); return; }
      const k = ease.spring(p, P.spring[0], P.spring[1]);        // firm: one small overshoot
      body.scale.set(1 + P.bulge * amp * k, 1 - P.squash * amp * k, 1 + P.bulge * amp * k);
      // minimal tremor: a fast, tiny settle of the top
      setLean(body, dx, dz, -P.wobbleDeg * DEG * amp * Math.exp(-P.wobbleDecay * p) * Math.sin(P.wobbleFreq * Math.PI * p));
    });
    return { land, end: land + SETTLE };
  };
}

function moveSalto(P) {
  return function move(C, rec, from, to, at, o = {}) {
    if (C.reduced) return slide(C, rec, from, to, at);
    const body = rec.body, root = rec.root;
    const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
    const knight = rec.type === 'n';
    const CROUCH = P.crouchMs;
    const FLY = knight ? P.fly.knight : clamp(P.fly.base + P.fly.perSq * dist, P.fly.min, P.fly.max);
    const H = knight ? P.arc.knight : P.arc.base + P.arc.perSq * dist;      // high jump
    const LAND = P.landMs;
    const SQ = P.crouch;                                // crouch height factor
    let y0 = null;
    const init = () => { if (y0 === null) y0 = body.position.y; };
    C.push(at, CROUCH, (p) => {                         // anticipation: squash
      init();
      const e = ease.outQuad(p);
      const sy = 1 - (1 - SQ) * e;
      squashY(body, sy);
    });
    const go = at + CROUCH;
    C.ev(go, 'lift', rec);
    C.push(go, FLY, (p) => {
      init();
      const e = ease.inOutQuad(p);
      root.position.set(from.x + dx * e, 0, from.z + dz * e);
      if (p >= 1) { body.position.y = 0; body.scale.set(1, 1, 1); setLean(body, 0, 0, 0); return; }
      body.position.y = y0 * (1 - e) + H * Math.sin(Math.PI * p);
      // stretch with the vertical speed, blended out of the crouch
      const v = Math.abs(Math.cos(Math.PI * p));
      const stretch = 1 + P.stretch * v;
      const b = Math.min(1, p / P.stretchBlend);
      const sy = SQ + (stretch - SQ) * ease.outQuad(b);
      squashY(body, sy);
      setLean(body, dx, dz, P.leanDeg * DEG * Math.cos(Math.PI * p) * (knight ? P.knightLean : 1));
    });
    const land = go + FLY;
    C.ev(land, 'land', rec);
    burstOf(C, land, P.fx, to.x, P.fx && P.fx.y, to.z, P.fx && (o.capture ? P.fx.nCapture : P.fx.n));
    const depth = o.capture ? P.captureDepth : P.depth;     // a capture is a stomp
    C.push(land, LAND, (p) => {
      if (p >= 1) { body.scale.set(1, 1, 1); return; }
      const k = ease.spring(p, P.spring[0], P.spring[1]);    // squash, overshoot, settle
      const sy = 1 - depth * k;
      squashY(body, sy);
    });
    return { land, end: land + LAND };
  };
}

// ---------------------------------------------------------------- capture
// Victim of a capture, in ITS set's style. `at` = the attacker's impact;
// (dx, dz) = the attacker's direction.

function captureTomba(P) {
  return function capture(C, v, at, dx, dz) {
    if (C.reduced) return reducedVanish(C, v, at);
    const t0 = Math.max(0, at - P.leadMs);
    const FALL = P.fallMs, FADE_AT = P.fadeAtMs, FADE = P.fadeMs;
    if (Math.hypot(dx, dz) < 1e-6) { dx = 1; dz = 0; }
    // Art pass (F3): "tomba para o lado" (plan). Falling straight away from
    // the attacker hid the victim behind the piece that had just landed in
    // front of it (both cameras look along z). It now falls mostly along x
    // (sideways on either player's screen): away from the attacker's x, or
    // toward the centre files for a capture along a file, plus a little away.
    {
      const L0 = Math.hypot(dx, dz);
      const ax = dx / L0, az = dz / L0;
      const sx = Math.abs(ax) > 0.2 ? Math.sign(ax) : (v.root.position.x <= 0 ? 1 : -1);
      dx = sx; dz = 0.35 * az;
    }
    const r = v.baseR;
    C.ev(at, 'capture', v);
    burstOf(C, at, P.impact, v.root.position.x, P.impact && P.impact.y * v.height, v.root.position.z, P.impact && P.impact.n);
    C.push(t0, FALL, (p) => {
      const th = P.angleDeg * DEG * ease.inQuad(p);
      setTip(v.body, dx, dz, th, r);
    });
    const L = Math.hypot(dx, dz);
    if (P.ground && P.ground.kind) {
      C.burst(t0 + FALL, P.ground.kind, v.root.position.x + dx / L * P.ground.reach * v.height, P.ground.y,
        v.root.position.z + dz / L * P.ground.reach * v.height, P.ground.n);
    }
    C.push(t0 + FADE_AT, FADE, (p) => {
      C.tint(v, 'fade', p);
      if (p >= 1) C.remove(v);
    });
    return t0 + FADE_AT + FADE;       // peso: 470 ms after it starts tipping (<= 600)
  };
}

function capturePuf(P) {
  return function capture(C, v, at) {
    if (C.reduced) return reducedVanish(C, v, at);
    const t0 = Math.max(0, at - P.leadMs);
    const FLAT = P.flatMs, POOF = P.poofMs;
    C.push(t0, FLAT, (p) => {                          // flattened by the stomp
      const e = ease.outQuad(p);
      v.body.scale.set(1 + P.flatX * e, 1 - P.flatY * e, 1 + P.flatX * e);
    });
    const puf = t0 + FLAT;
    C.ev(puf, 'capture', v);
    burstOf(C, puf, P.fx, v.root.position.x, P.fx && P.fx.y, v.root.position.z, P.fx && P.fx.n);
    C.push(puf, POOF, (p) => {
      const s = 1 - ease.inQuad(p);
      v.body.scale.set(Math.max(0.0001, P.poofX * s), Math.max(0.0001, P.poofY * s), Math.max(0.0001, P.poofX * s));
      if (p >= 1) C.remove(v);
    });
    return puf + POOF;    // elastico: 240 ms after the stomp starts; the whole move <= 750
  };
}

// ---------------------------------------------------------------- check (tremor)

function checkBalanca(P) {
  return function check(C, k, at) {
    C.ev(at, 'check', k);
    const MS = P.ms;
    if (C.reduced) return staticGlow(C, k, at, MS, P.glow);
    const dir = k.color === 'w' ? -1 : 1;      // sways toward the enemy side
    C.push(at, MS, (p) => {
      if (p >= 1) { C.tint(k, 'red', 0); C.disc(null, 0); setLean(k.body, 0, 0, 0); return; }
      const w = Math.sin(Math.PI * p);
      C.tint(k, 'red', P.glow * w);
      C.disc(k, w);
      setLean(k.body, 0.35, dir, P.swayDeg * DEG * Math.sin(P.swayCycles * Math.PI * p) * (1 - p));
    });
    return at + MS;
  };
}

function checkPula(P) {
  return function check(C, k, at) {
    C.ev(at, 'check', k);
    const HOP = P.hopMs, SHAKE = P.shakeMs;
    const body = k.body;
    if (C.reduced) return staticGlow(C, k, at, HOP + SHAKE, P.glow);
    C.push(at, HOP + SHAKE, (p) => {
      const w = p >= 1 ? 0 : Math.sin(Math.PI * p);
      C.tint(k, 'red', P.glow * w);
      C.disc(k, w);
    });
    C.push(at, HOP, (p) => {
      if (p >= 1) { body.position.y = 0; body.scale.set(1, 1, 1); return; }
      body.position.y = P.hop * Math.sin(Math.PI * p);
      const sy = 1 + P.hopStretch * Math.cos(Math.PI * p);
      squashY(body, sy);
    });
    C.push(at + HOP, SHAKE, (p) => {
      if (p >= 1) { setLean(body, 0, 0, 0); body.scale.set(1, 1, 1); return; }
      setLean(body, 1, 0, P.shakeDeg * DEG * Math.sin(P.shakeCycles * Math.PI * p) * (1 - p));
      const sy = 1 - P.shakeSquash * ease.spring(Math.min(1, p * 2), P.spring[0], P.spring[1]);
      squashY(body, sy);
    });
    return at + HOP + SHAKE;         // elastico: 650 ms
  };
}

// ---------------------------------------------------------------- mate (tombo)

function mateTomba(P) {
  return function mate(C, k, at, winner) {
    const RISE = P.riseMs, FALL = P.fallMs, BOUNCE = P.bounceMs;
    const { dx, dz } = fallDir(k);
    const r = k.baseR;
    const ANG = P.angleDeg * DEG;
    if (C.reduced) {
      C.push(at, 0, () => { setTip(k.body, dx, dz, ANG, r); C.pose(k, { dx, dz, ang: ANG, r }); });
      C.ev(at, 'mate', k, { winner });
      return staticGlow(C, k, at, RISE + FALL + BOUNCE, P.glow);
    }
    C.push(at, RISE + FALL + BOUNCE, (p) => {
      const w = p >= 1 ? 0 : Math.min(1, p * P.glowIn) * (1 - ease.inQuad(p));
      C.tint(k, 'red', P.glow * w);
      C.disc(k, p >= 1 ? 0 : w);
    });
    C.push(at, RISE, (p) => {             // a last wobble
      setLean(k.body, dx, dz, -P.wobbleDeg * DEG * Math.sin(Math.PI * p));
    });
    C.push(at + RISE, FALL, (p) => {      // slow topple, gravity at the end
      setTip(k.body, dx, dz, ANG * ease.inCubic(p), r);
    });
    const hit = at + RISE + FALL;
    C.ev(hit, 'mate', k, { winner });
    burstOf(C, hit, P.fx, k.root.position.x + dx * (P.fx && P.fx.reach) * k.height, P.fx && P.fx.y,
      k.root.position.z + dz * (P.fx && P.fx.reach) * k.height, P.fx && P.fx.n);
    C.push(hit, BOUNCE, (p) => {
      const a = ANG - P.bounceDeg * DEG * Math.sin(Math.PI * Math.min(1, p * 1.4)) * (1 - p);
      setTip(k.body, dx, dz, p >= 1 ? ANG : a, r);
      if (p >= 1) C.pose(k, { dx, dz, ang: ANG, r });
    });
    return hit + BOUNCE;                  // peso: 1460 ms
  };
}

function mateGira(P) {
  return function mate(C, k, at, winner) {
    const SPIN = P.spinMs, FALL = P.fallMs, BOUNCE = P.bounceMs;
    const { dx, dz } = fallDir(k);
    const r = k.baseR;
    const ANG = P.angleDeg * DEG;
    const body = k.body;
    if (C.reduced) {
      C.push(at, 0, () => { setTip(body, dx, dz, ANG, r); C.pose(k, { dx, dz, ang: ANG, r }); });
      C.ev(at, 'mate', k, { winner });
      return staticGlow(C, k, at, SPIN + FALL + BOUNCE, P.glow);
    }
    C.push(at, SPIN + FALL + BOUNCE, (p) => {
      const w = p >= 1 ? 0 : Math.min(1, p * P.glowIn) * (1 - ease.inQuad(p));
      C.tint(k, 'red', P.glow * w);
      C.disc(k, p >= 1 ? 0 : w);
    });
    C.push(at, SPIN, (p) => {               // hop and spin
      if (p >= 1) { body.position.set(0, 0, 0); body.scale.set(1, 1, 1); setLean(body, 0, 0, 0); return; }
      body.position.set(0, P.hop * Math.sin(Math.PI * p), 0);
      const sy = 1 + P.hopStretch * Math.cos(Math.PI * p);
      squashY(body, sy);
      setLean(body, 0, 0, 0, 2 * P.turns * Math.PI * ease.inOutQuad(p));
    });
    C.push(at + SPIN, FALL, (p) => {         // dizzy: falls on its side
      setTip(body, dx, dz, ANG * ease.inQuad(p), r);
    });
    const hit = at + SPIN + FALL;
    C.ev(hit, 'mate', k, { winner });
    burstOf(C, hit, P.fx, k.root.position.x + dx * (P.fx && P.fx.reach) * k.height, P.fx && P.fx.y,
      k.root.position.z + dz * (P.fx && P.fx.reach) * k.height, P.fx && P.fx.n);
    C.push(hit, BOUNCE, (p) => {             // rubbery rebound
      const a = ANG - P.bounceDeg * DEG * Math.abs(ease.spring(p, P.spring[0], P.spring[1])) * (p < 1 ? 1 : 0);
      setTip(body, dx, dz, a, r);
      if (p >= 1) C.pose(k, { dx, dz, ang: ANG, r });
    });
    return hit + BOUNCE;                     // elastico: 1330 ms
  };
}

// ---------------------------------------------------------------- assemble (ceremony)

function assembleCai(P) {
  // Falls from above onto its square, firm landing.
  return function assemble(C, rec, at) {
    const body = rec.body;
    const DROP = P.drop, FALL = P.fallMs, SETTLE = P.settleMs;
    C.push(at, FALL, (p) => {
      body.scale.set(1, 1, 1);
      body.position.y = p >= 1 ? 0 : DROP * (1 - ease.inQuad(p));
    });
    const land = at + FALL;
    C.ev(land, 'assemble', rec);
    burstOf(C, land, P.fx, rec.root.position.x, P.fx && P.fx.y, rec.root.position.z, P.fx && P.fx.n);
    C.push(land, SETTLE, (p) => {
      const k = ease.spring(p, P.spring[0], P.spring[1]);
      body.scale.set(1 + P.bulge * k, 1 - P.squash * k, 1 + P.bulge * k);
    });
    return land + SETTLE;
  };
}

function assembleQuica(P) {
  return function assemble(C, rec, at) {
    const body = rec.body;
    const DROP = P.drop, FALL = P.fallMs, HOP = P.hopMs, LAND = P.landMs;
    C.push(at, FALL, (p) => {
      const sy = p >= 1 ? 1 : 1 + P.fallStretch * ease.inQuad(p);   // stretches as it speeds up
      squashY(body, sy);
      body.position.y = p >= 1 ? 0 : DROP * (1 - ease.inQuad(p));
    });
    const hit = at + FALL;
    C.ev(hit, 'assemble', rec);
    burstOf(C, hit, P.fx, rec.root.position.x, P.fx && P.fx.y, rec.root.position.z, P.fx && P.fx.n);
    C.push(hit, HOP, (p) => {                // one bounce
      if (p >= 1) { body.position.y = 0; return; }
      body.position.y = P.hop * Math.sin(Math.PI * p);
      const sy = p < 0.25 ? 1 - P.hitSquash * Math.sin(Math.PI * p * 2) : 1 + P.hopStretch * Math.sin(Math.PI * p);
      squashY(body, sy);
    });
    C.push(hit + HOP, LAND, (p) => {
      if (p >= 1) { body.scale.set(1, 1, 1); return; }
      const sy = 1 - P.landSquash * ease.spring(p, P.spring[0], P.spring[1]);
      squashY(body, sy);
    });
    return hit + HOP + LAND;
  };
}

// ---------------------------------------------------------------- promote

function promoteBrilho(P) {
  // Glow + small pop of the promoted piece.
  return function promote(C, pawn, piece, at) {
    const overshoot = P.overshoot;
    const GLOW = C.reduced ? 0 : P.glowMs;
    const POP = C.reduced ? 0 : P.popMs;
    const p0 = piece.root.position;   // the promotion square (the pawn's root is still on 'from' now)
    C.push(at, GLOW, (p) => {
      C.tint(pawn, 'gold', p);
      if (p >= 1) C.remove(pawn);
    });
    burstOf(C, at + GLOW * 0.6, P.fx, p0.x, P.fx && P.fx.y, p0.z, P.fx && P.fx.n);
    C.push(at + GLOW, POP, (p) => {
      C.add(piece);
      let s = 1;
      if (p < 1) s = p < 0.6 ? (1 + overshoot) * ease.outQuad(p / 0.6) : 1 + overshoot - overshoot * ease.inOutQuad((p - 0.6) / 0.4);
      piece.body.scale.setScalar(Math.max(0.0001, s));
      C.tint(piece, 'gold', p >= 1 ? 0 : 1 - p);
    });
    return at + GLOW + POP;
  };
}

// ---------------------------------------------------------------- hooks (UX)

function nenhum() {
  return function none(C, rec, at) { return at; };
}

// A small hop with squash, for reactions and the VS pose. Reduced motion: none.
function pulinho(P) {
  return function hop(C, rec, at) {
    if (C.reduced) return at;
    const body = rec.body;
    C.push(at, P.ms, (p) => {
      if (p >= 1) { body.position.y = 0; body.scale.set(1, 1, 1); return; }
      body.position.y = P.hop * Math.sin(Math.PI * p);
      squashY(body, 1 + P.stretch * Math.cos(Math.PI * p));
    });
    return at + P.ms;
  };
}

// ================================================================ parameters

// STYLES[event][style] = {run, defaults}. Numbers in ms, squares (1 = one
// square), degrees and plain factors. The defaults are F3's constants.
export const STYLES = {
  move: {
    arco: {
      run: moveArco,
      defaults: {
        raiseMs: 70, liftMin: 0.1, settleMs: 150,
        fly: { base: 220, perSq: 28, min: 250, max: 330, knight: 300 },   // move total 470-550 ms
        arc: { base: 0.06, perSq: 0.025, knight: 0.62 },
        leanDeg: 4,
        spring: [2.5, 5], squash: 0.05, bulge: 0.025, captureAmp: 1.4,
        wobbleDeg: 1.0, wobbleDecay: 6, wobbleFreq: 7,
        fx: { kind: 'dust', y: 0.03, n: 8, nCapture: 12 },
      },
    },
    salto: {
      run: moveSalto,
      defaults: {
        crouchMs: 70, landMs: 150, crouch: 0.78,
        fly: { base: 230, perSq: 24, min: 260, max: 330, knight: 320 },   // move total 480-550 ms
        arc: { base: 0.34, perSq: 0.05, knight: 0.95 },
        stretch: 0.2, stretchBlend: 0.18, leanDeg: 9, knightLean: 0.5,
        depth: 0.28, captureDepth: 0.38, spring: [2.6, 4.5],
        fx: { kind: 'pop', y: 0.05, n: 5, nCapture: 7 },
      },
    },
  },
  capture: {
    tomba: {
      run: captureTomba,
      defaults: {
        leadMs: 60, fallMs: 320, fadeAtMs: 170, fadeMs: 300, angleDeg: 84,
        impact: { kind: 'glint', y: 0.35, n: 8 },              // y in piece heights
        ground: { kind: 'dust', y: 0.03, n: 7, reach: 0.5 },   // reach in piece heights
      },
    },
    puf: {
      run: capturePuf,
      defaults: {
        leadMs: 40, flatMs: 130, poofMs: 110,
        flatX: 0.45, flatY: 0.82, poofX: 1.45, poofY: 0.18,
        fx: { kind: 'confetti', y: 0.3, n: 46 },
      },
    },
  },
  check: {
    balanca: { run: checkBalanca, defaults: { ms: 640, glow: 0.85, swayDeg: 3.2, swayCycles: 3 } },
    pula: {
      run: checkPula,
      defaults: {
        hopMs: 270, shakeMs: 380, glow: 0.85, hop: 0.32, hopStretch: 0.16,
        shakeDeg: 11, shakeCycles: 7, shakeSquash: 0.18, spring: [2.5, 4],
      },
    },
  },
  mate: {
    tomba: {
      run: mateTomba,
      defaults: {
        riseMs: 260, fallMs: 980, bounceMs: 220, angleDeg: 90, wobbleDeg: 2.5, bounceDeg: 5,
        glow: 0.9, glowIn: 4,
        fx: { kind: 'dust', y: 0.03, n: 14, reach: 0.6 },
      },
    },
    gira: {
      run: mateGira,
      defaults: {
        spinMs: 700, fallMs: 330, bounceMs: 300, angleDeg: 90, hop: 0.5, hopStretch: 0.12, turns: 2,
        bounceDeg: 14, spring: [3, 4.5], glow: 0.9, glowIn: 5,
        fx: { kind: 'confetti', y: 0.2, n: 64, reach: 0.5 },
      },
    },
  },
  assemble: {
    cai: {
      run: assembleCai,
      defaults: { drop: 2.4, fallMs: 300, settleMs: 150, spring: [2.5, 5], squash: 0.06, bulge: 0.03, fx: { kind: 'dust', y: 0.03, n: 3 } },
    },
    quica: {
      run: assembleQuica,
      defaults: {
        drop: 2.6, fallMs: 280, hopMs: 200, landMs: 200, fallStretch: 0.25, hop: 0.28,
        hitSquash: 0.3, hopStretch: 0.08, landSquash: 0.22, spring: [2.6, 4.5], fx: null,
      },
    },
  },
  promote: {
    brilho: { run: promoteBrilho, defaults: { overshoot: 0.06, glowMs: 150, popMs: 220, fx: { kind: 'glint', y: 0.5, n: 14 } } },
  },
  react: {
    nenhum: { run: nenhum, defaults: {} },
    pulinho: { run: pulinho, defaults: { ms: 360, hop: 0.25, stretch: 0.1 } },
  },
  pose: {
    nenhum: { run: nenhum, defaults: {} },
    pulinho: { run: pulinho, defaults: { ms: 600, hop: 0.45, stretch: 0.08 } },
  },
};

export const EVENTS = Object.freeze(Object.keys(STYLES));

// Presets: style per event + the numbers that differ from the style's defaults.
export const PRESET_SPECS = {
  peso: {
    move: { style: 'arco' }, capture: { style: 'tomba' }, check: { style: 'balanca' },
    mate: { style: 'tomba' }, assemble: { style: 'cai' }, promote: { style: 'brilho', overshoot: 0.06 },
    react: { style: 'nenhum' }, pose: { style: 'nenhum' },
  },
  elastico: {
    move: { style: 'salto' }, capture: { style: 'puf' }, check: { style: 'pula' },
    mate: { style: 'gira' }, assemble: { style: 'quica' }, promote: { style: 'brilho', overshoot: 0.2 },
    react: { style: 'nenhum' }, pose: { style: 'nenhum' },
  },
};

// The form's knobs (pipeline-sets/shared/perfis-movimento.md section 3).
// Factors multiply the preset; degrees replace it. Clamped to these ranges.
export const TUNE_LIMITS = Object.freeze({
  arco: [0.7, 1.4],          // x arc heights of the move (and the knight's)
  inclinacao: [0, 8],        // degrees of lean in the move
  duracao: [0.8, 1.2],       // x durations of the move and the capture
  tremor: [0, 6],            // degrees of the check's sway / shake
  quique: [0, 10],           // degrees of the mated king's rebound
  mateDuracao: [0.8, 1.2],   // x durations of the mate
});

// Particle slot of each `particles` key: [event, path inside its params].
const PARTICLE_SLOTS = {
  move: ['move', 'fx'],
  capture: { tomba: ['capture', 'impact'], puf: ['capture', 'fx'] },
  captureGround: { tomba: ['capture', 'ground'] },
  mate: ['mate', 'fx'],
  assemble: ['assemble', 'fx'],
  promote: ['promote', 'fx'],
};

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
function clone(o) { return isObj(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)])) : Array.isArray(o) ? o.slice() : o; }
function merge(dst, src) {
  for (const [k, v] of Object.entries(src || {})) {
    if (isObj(v) && isObj(dst[k])) merge(dst[k], v);
    else dst[k] = clone(v);
  }
  return dst;
}

const warned = new Set();
function warn(msg) {
  if (warned.has(msg)) return;
  warned.add(msg);
  console.warn('[motion] ' + msg);
}

// Event params with a style: {style, ...numbers}. Unknown style = the base's.
function eventParams(ev, baseEv, over) {
  let style = (over && over.style) || baseEv.style;
  if (!STYLES[ev][style]) { warn(`estilo desconhecido ${ev}.${style}; usando ${baseEv.style}`); style = baseEv.style; }
  const out = style === baseEv.style ? clone(baseEv) : merge({ style }, clone(STYLES[ev][style].defaults));
  if (over) { const o = clone(over); delete o.style; merge(out, o); }
  out.style = style;
  return out;
}

function presetParams(name) {
  const spec = PRESET_SPECS[name];
  const out = {};
  for (const ev of EVENTS) out[ev] = eventParams(ev, merge({ style: spec[ev].style }, clone(STYLES[ev][spec[ev].style].defaults)), spec[ev]);
  return out;
}

const scaleKeys = (o, keys, k) => { for (const key of keys) if (typeof o[key] === 'number') o[key] *= k; };
const scaleObj = (o, k) => { if (o) for (const key of Object.keys(o)) if (typeof o[key] === 'number') o[key] *= k; };

function applyTune(P, tune) {
  const t = {};
  for (const [k, v] of Object.entries(tune || {})) {
    const lim = TUNE_LIMITS[k];
    if (!lim) { warn('ajuste desconhecido: ' + k); continue; }
    if (typeof v !== 'number' || !isFinite(v)) { warn(`ajuste ${k} inválido: ${v}`); continue; }
    const c = clamp(v, lim[0], lim[1]);
    if (c !== v) warn(`ajuste ${k} = ${v} fora de ${lim[0]}..${lim[1]}; usando ${c}`);
    t[k] = c;
  }
  if (t.arco !== undefined) scaleObj(P.move.arc, t.arco);
  if (t.inclinacao !== undefined) P.move.leanDeg = t.inclinacao;
  if (t.duracao !== undefined) {
    scaleObj(P.move.fly, t.duracao);
    scaleKeys(P.move, ['raiseMs', 'settleMs', 'crouchMs', 'landMs'], t.duracao);
    scaleKeys(P.capture, ['leadMs', 'fallMs', 'fadeAtMs', 'fadeMs', 'flatMs', 'poofMs'], t.duracao);
  }
  if (t.tremor !== undefined) {
    if ('swayDeg' in P.check) P.check.swayDeg = t.tremor;
    if ('shakeDeg' in P.check) P.check.shakeDeg = t.tremor;
  }
  if (t.quique !== undefined && 'bounceDeg' in P.mate) P.mate.bounceDeg = t.quique;
  if (t.mateDuracao !== undefined) scaleKeys(P.mate, ['riseMs', 'fallMs', 'bounceMs', 'spinMs'], t.mateDuracao);
}

function applyParticles(P, particles) {
  for (const [slot, kind] of Object.entries(particles || {})) {
    const where = PARTICLE_SLOTS[slot];
    if (!where) { warn('partícula para evento desconhecido: ' + slot); continue; }
    const [ev, key] = Array.isArray(where) ? where : (where[P[(slot === 'captureGround' ? 'capture' : slot)].style] || []);
    if (!ev) { if (kind) warn(`o estilo ${P.capture.style} não tem partícula "${slot}"`); continue; }
    if (kind === null || kind === false) { if (P[ev][key]) P[ev][key] = null; continue; }
    if (typeof kind !== 'string') { warn(`partícula ${slot} inválida`); continue; }
    if (P[ev][key]) P[ev][key].kind = kind;
    else warn(`partícula ${slot} = ${kind}: o estilo ${P[ev].style} não tem números para ela (dê ${ev}.${key} completo)`);
  }
}

// Spec -> full parameter table {move: {style, ...}, capture: ..., ...}.
export function resolveMotion(spec) {
  if (typeof spec === 'string' || !isObj(spec)) return presetParams(spec === 'elastico' ? 'elastico' : 'peso');
  const P = presetParams(spec.base === 'elastico' ? 'elastico' : 'peso');
  for (const ev of EVENTS) if (spec[ev]) P[ev] = eventParams(ev, P[ev], spec[ev]);
  applyParticles(P, spec.particles);
  applyTune(P, spec.tune);
  return P;
}

// Parameter table -> profile {id, params, move, capture, check, mate, assemble,
// promote, react, pose}.
export function makeProfile(params, id = 'custom') {
  const prof = { id, params };
  for (const ev of EVENTS) prof[ev] = STYLES[ev][params[ev].style].run(params[ev]);
  return Object.freeze(prof);
}

const peso = makeProfile(presetParams('peso'), 'peso');
const elastico = makeProfile(presetParams('elastico'), 'elastico');
export const PROFILES = Object.freeze({ peso, elastico });

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bySpec = new WeakMap();

// SetObj -> profile. A string: the preset ('elastico' only when asked for;
// anything else is 'peso', as in F3). An object: resolved once per object; a
// spec equal to a preset gives that preset.
export function profileOf(set) {
  const m = set && set.motion;
  if (!isObj(m)) return m === 'elastico' ? elastico : peso;
  let prof = bySpec.get(m);
  if (prof) return prof;
  const params = resolveMotion(m);
  const base = m.base === 'elastico' ? elastico : peso;
  prof = sameJson(params, base.params) ? base : makeProfile(params, typeof m.id === 'string' ? m.id : base.id + '*');
  bySpec.set(m, prof);
  return prof;
}

// Planned durations of a profile (normal speed, normal motion), by running it
// against a dry context: {move, moveCapture, capture, check, mate, assemble,
// promote, react, pose, particles: largest burst}. moveCapture = the attacker's
// move + its own victim's capture (what view-test calls "captura").
export function measureProfile(prof) {
  const rec = (type, color, x, z) => {
    const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
    root.position.set(x, 0, z);
    return { root, body, vis: body, type, color, baseR: 0.3, height: 1.35 };
  };
  let bursts = 0;
  const ends = [];
  const C = {
    reduced: false,
    push(at, dur) { ends.push(at + (dur || 0)); },
    ev(at) { ends.push(at); },
    burst(at, kind, x, y, z, n) { bursts = Math.max(bursts, n || 0); ends.push(at); },
    tint() {}, disc() {}, remove() {}, add() {}, pose() {},
  };
  const run = (fn) => { ends.length = 0; const r = fn(); return Math.max(typeof r === 'number' ? r : r.end, ...ends); };
  const out = { move: 0, moveCapture: 0, capture: 0 };
  for (const [t, d] of [['p', 1], ['p', 2], ['q', 7], ['r', 7 * Math.SQRT2], ['n', Math.sqrt(5)]]) {
    out.move = Math.max(out.move, run(() => prof.move(C, rec(t, 'w', 0, 0), { x: 0, z: 0 }, { x: d, z: 0 }, 0, {})));
    out.moveCapture = Math.max(out.moveCapture, run(() => {
      const mv = prof.move(C, rec(t, 'w', 0, 0), { x: 0, z: 0 }, { x: d, z: 0 }, 0, { capture: true });
      const e = prof.capture(C, rec('p', 'b', d, 0), mv.land, d, 0);
      return Math.max(mv.end, e);
    }));
    out.capture = Math.max(out.capture, run(() => prof.capture(C, rec('p', 'b', d, 0), 0, d, 0)));
  }
  out.check = Math.max(run(() => prof.check(C, rec('k', 'w', 0.5, 3.5), 0)), run(() => prof.check(C, rec('k', 'b', -0.5, -3.5), 0)));
  out.mate = Math.max(run(() => prof.mate(C, rec('k', 'w', 0.5, 3.5), 0, 'b')), run(() => prof.mate(C, rec('k', 'b', -0.5, -3.5), 0, 'w')));
  out.assemble = run(() => prof.assemble(C, rec('k', 'w', 0.5, 3.5), 0));
  out.promote = run(() => prof.promote(C, rec('p', 'w', 0.5, -2.5), rec('q', 'w', 0.5, -3.5), 0));
  out.react = run(() => prof.react(C, rec('k', 'w', 0, 0), 0, 'oi'));
  out.pose = run(() => prof.pose(C, rec('k', 'w', 0, 0), 0));
  out.particles = bursts;
  for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  return out;
}

export { resetBody };
