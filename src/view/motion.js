// motion.js — animation personality per piece set (ES module). F3.
//
// Two profiles, picked by SetObj.motion ('peso' | 'elastico'; anything else
// = 'peso'):
//   peso      Clássico, "real weight": low arc, ~4 deg lean toward the move,
//             firm spring landing with a minimal settle; the victim tips over
//             sideways and fades; check = the king sways with a red glow at
//             its base; mate = the king tips over slowly.
//   elastico  Brinquedo: squash before take-off, high jump, stretch in the
//             air, overshoot on landing; the attacker stomps and the victim
//             goes "puf" in confetti; check = the king jumps and shakes;
//             mate = the king spins and falls on its side with confetti.
// The knight always jumps (higher arc) in both.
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

import * as THREE from 'three';
import { ease } from './anim.js?v=f4a';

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

// Plain slide for prefers-reduced-motion (both profiles).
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

function reducedVanish(C, v, at, kind) {
  C.ev(at, 'capture', v);
  C.push(at, 150, (p) => { C.tint(v, 'fade', p); if (p >= 1) C.remove(v); });
  return at + 150;
}

// Reduced motion, check / mate: the red highlight switches on, stays still for
// `ms` and switches off (no pulse, no sway). Both profiles.
function staticGlow(C, k, at, ms, amount) {
  C.push(at, ms, (p) => {
    if (p >= 1) { C.tint(k, 'red', 0); C.disc(null, 0); return; }
    C.tint(k, 'red', amount);
    C.disc(k, 1);
  });
  return at + ms;
}

// Glow + small pop of the promoted piece, shared by both profiles.
function promote(C, pawn, piece, at, overshoot) {
  const GLOW = C.reduced ? 0 : 150;
  const POP = C.reduced ? 0 : 220;
  const p0 = piece.root.position;   // the promotion square (the pawn's root is still on 'from' now)
  C.push(at, GLOW, (p) => {
    C.tint(pawn, 'gold', p);
    if (p >= 1) C.remove(pawn);
  });
  C.burst(at + GLOW * 0.6, 'glint', p0.x, 0.5, p0.z, 14);
  C.push(at + GLOW, POP, (p) => {
    C.add(piece);
    let s = 1;
    if (p < 1) s = p < 0.6 ? (1 + overshoot) * ease.outQuad(p / 0.6) : 1 + overshoot - overshoot * ease.inOutQuad((p - 0.6) / 0.4);
    piece.body.scale.setScalar(Math.max(0.0001, s));
    C.tint(piece, 'gold', p >= 1 ? 0 : 1 - p);
  });
  return at + GLOW + POP;
}

// ---------------------------------------------------------------- peso (Clássico)

const peso = {
  id: 'peso',

  // Returns {land, end}. o.capture: the move takes a piece (stronger landing).
  move(C, rec, from, to, at, o = {}) {
    if (C.reduced) return slide(C, rec, from, to, at);
    const body = rec.body, root = rec.root;
    const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
    const knight = rec.type === 'n';
    const RAISE = 70;
    const FLY = knight ? 300 : clamp(220 + 28 * dist, 250, 330);   // move total 470-550 ms
    const H = knight ? 0.62 : 0.06 + 0.025 * dist;     // low arc
    const LEAN = 4 * DEG;
    const SETTLE = 150;
    let y0 = null, yUp = 0;
    const init = () => { if (y0 === null) { y0 = body.position.y; yUp = Math.max(y0, 0.1); } };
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
    C.burst(land, 'dust', to.x, 0.03, to.z, o.capture ? 12 : 8);
    const amp = o.capture ? 1.4 : 1;
    C.push(land, SETTLE, (p) => {
      if (p >= 1) { body.scale.set(1, 1, 1); body.position.x = body.position.z = 0; setLean(body, 0, 0, 0); return; }
      const k = ease.spring(p, 2.5, 5);        // firm: one small overshoot
      body.scale.set(1 + 0.025 * amp * k, 1 - 0.05 * amp * k, 1 + 0.025 * amp * k);
      // minimal tremor: a fast, tiny settle of the top
      setLean(body, dx, dz, -1.0 * DEG * amp * Math.exp(-6 * p) * Math.sin(7 * Math.PI * p));
    });
    return { land, end: land + SETTLE };
  },

  // Victim of a capture, in ITS set's style. `at` = the attacker's impact;
  // (dx, dz) = the attacker's direction (the victim falls sideways, away from it).
  capture(C, v, at, dx, dz) {
    if (C.reduced) return reducedVanish(C, v, at);
    const t0 = Math.max(0, at - 60);
    const FALL = 320, FADE_AT = 170, FADE = 300;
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
    C.burst(at, 'glint', v.root.position.x, 0.35 * v.height, v.root.position.z, 8);
    C.push(t0, FALL, (p) => {
      const th = 84 * DEG * ease.inQuad(p);
      setTip(v.body, dx, dz, th, r);
    });
    const L = Math.hypot(dx, dz);
    C.burst(t0 + FALL, 'dust', v.root.position.x + dx / L * 0.5 * v.height, 0.03, v.root.position.z + dz / L * 0.5 * v.height, 7);
    C.push(t0 + FADE_AT, FADE, (p) => {
      C.tint(v, 'fade', p);
      if (p >= 1) C.remove(v);
    });
    return t0 + FADE_AT + FADE;       // 470 ms after it starts tipping (<= 600)
  },

  check(C, k, at) {
    C.ev(at, 'check', k);
    const MS = 640;
    if (C.reduced) return staticGlow(C, k, at, MS, 0.85);
    const dir = k.color === 'w' ? -1 : 1;      // sways toward the enemy side
    C.push(at, MS, (p) => {
      if (p >= 1) { C.tint(k, 'red', 0); C.disc(null, 0); setLean(k.body, 0, 0, 0); return; }
      const w = Math.sin(Math.PI * p);
      C.tint(k, 'red', 0.85 * w);
      C.disc(k, w);
      setLean(k.body, 0.35, dir, 3.2 * DEG * Math.sin(3 * Math.PI * p) * (1 - p));
    });
    return at + MS;
  },

  mate(C, k, at, winner) {
    const RISE = 260, FALL = 980, BOUNCE = 220;
    const { dx, dz } = fallDir(k);
    const r = k.baseR;
    const ANG = 90 * DEG;
    if (C.reduced) {
      C.push(at, 0, () => { setTip(k.body, dx, dz, ANG, r); C.pose(k, { dx, dz, ang: ANG, r }); });
      C.ev(at, 'mate', k, { winner });
      return staticGlow(C, k, at, RISE + FALL + BOUNCE, 0.9);
    }
    C.push(at, RISE + FALL + BOUNCE, (p) => {
      const w = p >= 1 ? 0 : Math.min(1, p * 4) * (1 - ease.inQuad(p));
      C.tint(k, 'red', 0.9 * w);
      C.disc(k, p >= 1 ? 0 : w);
    });
    C.push(at, RISE, (p) => {             // a last wobble
      setLean(k.body, dx, dz, -2.5 * DEG * Math.sin(Math.PI * p));
    });
    C.push(at + RISE, FALL, (p) => {      // slow topple, gravity at the end
      setTip(k.body, dx, dz, ANG * ease.inCubic(p), r);
    });
    const hit = at + RISE + FALL;
    C.ev(hit, 'mate', k, { winner });
    C.burst(hit, 'dust', k.root.position.x + dx * 0.6 * k.height, 0.03, k.root.position.z + dz * 0.6 * k.height, 14);
    C.push(hit, BOUNCE, (p) => {
      const a = ANG - 5 * DEG * Math.sin(Math.PI * Math.min(1, p * 1.4)) * (1 - p);
      setTip(k.body, dx, dz, p >= 1 ? ANG : a, r);
      if (p >= 1) C.pose(k, { dx, dz, ang: ANG, r });
    });
    return hit + BOUNCE;                  // 1460 ms
  },

  // Ceremony: falls from above onto its square, firm landing.
  assemble(C, rec, at) {
    const body = rec.body;
    const DROP = 2.4, FALL = 300, SETTLE = 150;
    C.push(at, FALL, (p) => {
      body.scale.set(1, 1, 1);
      body.position.y = p >= 1 ? 0 : DROP * (1 - ease.inQuad(p));
    });
    const land = at + FALL;
    C.ev(land, 'assemble', rec);
    C.burst(land, 'dust', rec.root.position.x, 0.03, rec.root.position.z, 3);
    C.push(land, SETTLE, (p) => {
      const k = ease.spring(p, 2.5, 5);
      body.scale.set(1 + 0.03 * k, 1 - 0.06 * k, 1 + 0.03 * k);
    });
    return land + SETTLE;
  },

  promote(C, pawn, piece, at) { return promote(C, pawn, piece, at, 0.06); },
};

// ---------------------------------------------------------------- elastico (Brinquedo)

const elastico = {
  id: 'elastico',

  move(C, rec, from, to, at, o = {}) {
    if (C.reduced) return slide(C, rec, from, to, at);
    const body = rec.body, root = rec.root;
    const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
    const knight = rec.type === 'n';
    const CROUCH = 70;
    const FLY = knight ? 320 : clamp(230 + 24 * dist, 260, 330);   // move total 480-550 ms
    const H = knight ? 0.95 : 0.34 + 0.05 * dist;      // high jump
    const LAND = 150;
    const SQ = 0.78;                                    // crouch height factor
    let y0 = null;
    const init = () => { if (y0 === null) y0 = body.position.y; };
    C.push(at, CROUCH, (p) => {                         // anticipation: squash
      init();
      const e = ease.outQuad(p);
      const sy = 1 - (1 - SQ) * e;
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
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
      const stretch = 1 + 0.2 * v;
      const b = Math.min(1, p / 0.18);
      const sy = SQ + (stretch - SQ) * ease.outQuad(b);
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      setLean(body, dx, dz, 9 * DEG * Math.cos(Math.PI * p) * (knight ? 0.5 : 1));
    });
    const land = go + FLY;
    C.ev(land, 'land', rec);
    C.burst(land, 'pop', to.x, 0.05, to.z, o.capture ? 7 : 5);
    const depth = o.capture ? 0.38 : 0.28;              // a capture is a stomp
    C.push(land, LAND, (p) => {
      if (p >= 1) { body.scale.set(1, 1, 1); return; }
      const k = ease.spring(p, 2.6, 4.5);               // squash, overshoot, settle
      const sy = 1 - depth * k;
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    });
    return { land, end: land + LAND };
  },

  capture(C, v, at, dx, dz) {
    if (C.reduced) return reducedVanish(C, v, at);
    const t0 = Math.max(0, at - 40);
    const FLAT = 130, POOF = 110;
    C.push(t0, FLAT, (p) => {                          // flattened by the stomp
      const e = ease.outQuad(p);
      v.body.scale.set(1 + 0.45 * e, 1 - 0.82 * e, 1 + 0.45 * e);
    });
    const puf = t0 + FLAT;
    C.ev(puf, 'capture', v);
    C.burst(puf, 'confetti', v.root.position.x, 0.3, v.root.position.z, 46);
    C.push(puf, POOF, (p) => {
      const s = 1 - ease.inQuad(p);
      v.body.scale.set(Math.max(0.0001, 1.45 * s), Math.max(0.0001, 0.18 * s), Math.max(0.0001, 1.45 * s));
      if (p >= 1) C.remove(v);
    });
    return puf + POOF;    // 240 ms after the stomp starts; the whole move <= 750
  },

  check(C, k, at) {
    C.ev(at, 'check', k);
    const HOP = 270, SHAKE = 380;
    const body = k.body;
    if (C.reduced) return staticGlow(C, k, at, HOP + SHAKE, 0.85);
    C.push(at, HOP + SHAKE, (p) => {
      const w = p >= 1 ? 0 : Math.sin(Math.PI * p);
      C.tint(k, 'red', 0.85 * w);
      C.disc(k, w);
    });
    C.push(at, HOP, (p) => {
      if (p >= 1) { body.position.y = 0; body.scale.set(1, 1, 1); return; }
      body.position.y = 0.32 * Math.sin(Math.PI * p);
      const sy = 1 + 0.16 * Math.cos(Math.PI * p);
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    });
    C.push(at + HOP, SHAKE, (p) => {
      if (p >= 1) { setLean(body, 0, 0, 0); body.scale.set(1, 1, 1); return; }
      setLean(body, 1, 0, 11 * DEG * Math.sin(7 * Math.PI * p) * (1 - p));
      const sy = 1 - 0.18 * ease.spring(Math.min(1, p * 2), 2.5, 4);
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    });
    return at + HOP + SHAKE;         // 650 ms
  },

  mate(C, k, at, winner) {
    const SPIN = 700, FALL = 330, BOUNCE = 300;
    const { dx, dz } = fallDir(k);
    const r = k.baseR;
    const ANG = 90 * DEG;
    const body = k.body;
    if (C.reduced) {
      C.push(at, 0, () => { setTip(body, dx, dz, ANG, r); C.pose(k, { dx, dz, ang: ANG, r }); });
      C.ev(at, 'mate', k, { winner });
      return staticGlow(C, k, at, SPIN + FALL + BOUNCE, 0.9);
    }
    C.push(at, SPIN + FALL + BOUNCE, (p) => {
      const w = p >= 1 ? 0 : Math.min(1, p * 5) * (1 - ease.inQuad(p));
      C.tint(k, 'red', 0.9 * w);
      C.disc(k, p >= 1 ? 0 : w);
    });
    C.push(at, SPIN, (p) => {               // hop and spin two turns
      if (p >= 1) { body.position.set(0, 0, 0); body.scale.set(1, 1, 1); setLean(body, 0, 0, 0); return; }
      body.position.set(0, 0.5 * Math.sin(Math.PI * p), 0);
      const sy = 1 + 0.12 * Math.cos(Math.PI * p);
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      setLean(body, 0, 0, 0, 4 * Math.PI * ease.inOutQuad(p));
    });
    C.push(at + SPIN, FALL, (p) => {         // dizzy: falls on its side
      setTip(body, dx, dz, ANG * ease.inQuad(p), r);
    });
    const hit = at + SPIN + FALL;
    C.ev(hit, 'mate', k, { winner });
    C.burst(hit, 'confetti', k.root.position.x + dx * 0.5 * k.height, 0.2, k.root.position.z + dz * 0.5 * k.height, 64);
    C.push(hit, BOUNCE, (p) => {             // rubbery rebound
      const a = ANG - 14 * DEG * Math.abs(ease.spring(p, 3, 4.5)) * (p < 1 ? 1 : 0);
      setTip(body, dx, dz, a, r);
      if (p >= 1) C.pose(k, { dx, dz, ang: ANG, r });
    });
    return hit + BOUNCE;                     // 1330 ms
  },

  assemble(C, rec, at) {
    const body = rec.body;
    const DROP = 2.6, FALL = 280, HOP = 200, LAND = 200;
    C.push(at, FALL, (p) => {
      const sy = p >= 1 ? 1 : 1 + 0.25 * ease.inQuad(p);   // stretches as it speeds up
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      body.position.y = p >= 1 ? 0 : DROP * (1 - ease.inQuad(p));
    });
    const hit = at + FALL;
    C.ev(hit, 'assemble', rec);
    C.push(hit, HOP, (p) => {                // one bounce
      if (p >= 1) { body.position.y = 0; return; }
      body.position.y = 0.28 * Math.sin(Math.PI * p);
      const sy = p < 0.25 ? 1 - 0.3 * Math.sin(Math.PI * p * 2) : 1 + 0.08 * Math.sin(Math.PI * p);
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    });
    C.push(hit + HOP, LAND, (p) => {
      if (p >= 1) { body.scale.set(1, 1, 1); return; }
      const sy = 1 - 0.22 * ease.spring(p, 2.6, 4.5);
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    });
    return hit + HOP + LAND;
  },

  promote(C, pawn, piece, at) { return promote(C, pawn, piece, at, 0.2); },
};

export const PROFILES = Object.freeze({ peso, elastico });

// SetObj -> profile ('elastico' only when asked for; anything else is 'peso').
export function profileOf(set) {
  return set && set.motion === 'elastico' ? elastico : peso;
}

export { resetBody };
