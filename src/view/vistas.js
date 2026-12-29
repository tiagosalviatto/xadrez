// vistas.js — the view the UI talks to (published as ns.view3d by bridge.js).
//
// view3d.js (the 3D scene) plus classica.js (the flat board), one on screen at
// a time. The flat one is a 4th preset, 'classica', of the ⋯ > Visão row.
//
//   - It only takes the screen during a game (setGame(true), called by ui.js):
//     the lobby, its ceremony and the set carousel stay in 3D.
//   - Both always get the state (position, highlights, orientation, insets), so
//     changing the view never needs the UI to redraw anything.
//   - While the flat board is up, the 3D is setVisible(false): it draws no
//     frame, lands every animation at once, and its sounds are dropped here.
//
// Everything not listed below goes straight to view3d.

import { view3d } from './view3d.js?v=c1';
import * as flat from './classica.js?v=c1';

const KEY = 'xadrez-vista-classica';
const INFO = Object.freeze({ preset: 'classica', elev: 90, zoom: 1, az: 0, custom: false });

let chosen = false;          // the player picked Clássica (remembered)
let game = false;            // a game is on screen
let visible = false;
let info3d = null;           // last view3d.onViewChange
const viewFns = new Set();

try { chosen = localStorage.getItem(KEY) === '1'; } catch (e) { /* default */ }

const on2d = () => chosen && game;

function apply() {
  document.body.classList.toggle('vista-classica', on2d());
  // The one leaving first: what it still had to land is silent, never doubled.
  if (on2d()) { view3d.setVisible(false); flat.setVisible(visible); }
  else { flat.setVisible(false); view3d.setVisible(visible); }
}

function emitView(s) {
  for (const fn of Array.from(viewFns)) { try { fn(s); } catch (err) { console.error('[vistas] onViewChange:', err); } }
}
view3d.onViewChange((s) => { info3d = s; if (!chosen) emitView(s); });

// Runs the call on both; the answer is the one of the view on screen.
const both = (name) => (...a) => {
  const r3 = view3d[name](...a);
  const r2 = flat[name](...a);
  return on2d() ? r2 : r3;
};

const syncReduced = () => flat.setReducedMotion(view3d.isReducedMotion());

export const vistas = {
  ...view3d,

  mount(canvas) {
    flat.mount(canvas);
    syncReduced();
    try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => setTimeout(syncReduced, 0)); } catch (e) { /* old browser */ }
    const p = view3d.mount(canvas);
    apply();
    return p;
  },
  setGame(v) { game = !!v; apply(); },
  setVisible(v) { visible = !!v; apply(); },

  setPreset(name, animate = true) {
    const was = chosen;
    chosen = name === 'classica';
    try { localStorage.setItem(KEY, chosen ? '1' : '0'); } catch (e) { /* this session only */ }
    if (chosen) { apply(); emitView(INFO); return Promise.resolve(true); }
    if (was) apply();
    // Coming from the flat board the camera is simply there: no flight from
    // a view the player had left.
    const p = view3d.setPreset(name, animate && !was);
    if (was && info3d) emitView({ ...info3d, preset: name });
    return p;
  },
  getPreset() { return chosen ? 'classica' : view3d.getPreset(); },
  onViewChange(fn) {
    if (typeof fn !== 'function') return () => {};
    viewFns.add(fn);
    if (chosen) fn(INFO); else if (info3d) fn(info3d);
    return () => viewFns.delete(fn);
  },

  setPosition: both('setPosition'),
  setHighlights: both('setHighlights'),
  setOrientation: both('setOrientation'),
  setInsets: both('setInsets'),
  setSpeed: both('setSpeed'),
  skipAnimation: both('skipAnimation'),
  animateMove: both('animateMove'),
  playCheck: both('playCheck'),
  playMate: both('playMate'),
  setReducedMotion(v) { const r = view3d.setReducedMotion(v); syncReduced(); return r; },
  // The site has no "your turn" wave: the HUD already says it.
  playTurnPulse(c) { return on2d() ? Promise.resolve(true) : view3d.playTurnPulse(c); },

  onTap(fn) {
    const a = view3d.onTap(fn), b = flat.onTap(fn);
    return () => { a(); b(); };
  },
  // The flat pieces speak with the voice of each side's set.
  onFx(fn) {
    const a = view3d.onFx((e) => { if (!on2d()) fn(e); });
    const b = flat.onFx((e) => {
      if (!on2d()) return;
      const s = view3d.getSets()[e.color === 'b' ? 'b' : 'w'];
      fn({ ...e, set: (s && s.id) || null });
    });
    return () => { a(); b(); };
  },
  projectSquare(sq) { return on2d() ? flat.projectSquare(sq) : view3d.projectSquare(sq); },
  // Clássica only: the board's box in layout px (no CSS transform in it), or null.
  caixa() { return on2d() ? flat.caixa() : null; },
  isGesturing() { return !on2d() && view3d.isGesturing(); },
};
export default vistas;
