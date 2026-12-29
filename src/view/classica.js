// classica.js — the flat 2D view "Clássica" (ES module, no three.js, no rules).
//
// Inspired by chess.com's default board. The numbers in PARAMS were read from
// the live site (computed CSS of chess.com/analysis, 2026-12-28: board
// "green", pieces "neo", animation "default"). The pieces are our own drawings
// (classica-pecas.js). The one approximate value is MOVE_MS: the site
// animates in JS, so it was sampled frame by frame (~160 ms, ease-in-out).
//
// Same calls as view3d for what a game needs; src/view/vistas.js picks which of
// the two is on screen. Only transform / opacity move (compositor), nothing
// runs while the board is still.
//
// Input: tap-tap (like the 3D views) and drag. Both end in the same onTap
// event, so ui.js keeps the only word on what a touch means.

import { pieceUrl } from './classica-pecas.js?v=c1';

export const PARAMS = Object.freeze({
  LIGHT: '#ebecd0',
  DARK: '#739552',
  HIGHLIGHT: 'rgba(255, 255, 51, .5)',   // last move and selected square
  CHECK: 'rgba(255, 0, 0, .5)',          // their checkBlinkingSquareColor
  HINT: 'rgba(0, 0, 0, .14)',            // legal move dot / capture ring
  ARROW: 'rgba(255, 170, 0, .8)',
  MOVE_MS: 160,
  MOVE_EASE: 'cubic-bezier(.42, 0, .58, 1)',
  DRAG_SCALE: 1.3,                       // their dragScale, on touch
});

const FILES = 'abcdefgh';
const TYPES = 'pnbrqk';
const MATE_HOLD_MS = 450;    // the end screen waits for the mark on the king
const DRAG_SLOP_PX = 8;
const DROP_FRESH_MS = 1500;  // a dropped piece is already there: no slide
const BAND_MIN = 0.4;        // same rule as camera.js: thinner band = ignore the insets
const SVGNS = 'http://www.w3.org/2000/svg';

const isSquare = (s) => typeof s === 'string' && /^[a-h][1-8]$/.test(s);
const div = (cls) => { const e = document.createElement('div'); e.className = cls; return e; };

let root = null, boardEl = null, marksEl = null, piecesEl = null, coordEl = null, arrowEl = null, hoverEl = null;
let recs = new Map();        // square -> {type, color, square, el}
let orientation = 'w';
let highlights = { selected: null, targets: [], lastMove: null, check: null, dica: null };
let insets = { top: 0, bottom: 0 };
let visible = false, reduced = false, speed = 1;
let job = null;              // the move on its way: {finish(skipped)}
let drag = null, dropped = null, resizeObs = null;
const tapFns = new Set(), fxFns = new Set();

// ---------------------------------------------------------------- geometry

function cell(sq) {
  const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
  return orientation === 'w' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}
function squareAt(cx, cy) {
  const b = boardEl.getBoundingClientRect();
  const x = Math.floor((cx - b.left) / b.width * 8), y = Math.floor((cy - b.top) / b.height * 8);
  if (!(x >= 0 && x < 8 && y >= 0 && y < 8)) return null;
  return orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
}
const at = (sq) => { const c = cell(sq); return `translate(${c.x * 100}%, ${c.y * 100}%)`; };

// Edge to edge on a phone, a multiple of 8 px so every square is whole pixels.
function layout() {
  if (!root) return;
  const W = root.clientWidth || window.innerWidth, H = root.clientHeight || window.innerHeight;
  let { top, bottom } = insets;
  if (H - top - bottom < BAND_MIN * H) { top = 0; bottom = 0; }
  const size = Math.max(8, Math.floor(Math.min(W, H - top - bottom) / 8) * 8);
  boardEl.style.width = boardEl.style.height = size + 'px';
  boardEl.style.left = Math.round((W - size) / 2) + 'px';
  boardEl.style.top = Math.round(top + (H - top - bottom - size) / 2) + 'px';
}

// {x, y, w, h} in client px. `plano`: nothing stands taller than its square.
export function projectSquare(sq) {
  if (!boardEl || !isSquare(sq)) return null;
  const b = boardEl.getBoundingClientRect(), c = cell(sq), s = b.width / 8;
  return { x: b.left + (c.x + 0.5) * s, y: b.top + (c.y + 0.5) * s, w: s, h: s, plano: true };
}

// The board's box in layout px: what the end screen measures, whatever CSS
// transform is on #board2d by then.
export function caixa() {
  if (!boardEl) return null;
  const top = boardEl.offsetTop, h = boardEl.offsetHeight;
  return { top, bottom: top + h + 8, cy: top + h / 2 };   // 8 px of air below, as ui.js boardBox
}

// ---------------------------------------------------------------- drawing

function drawCoords() {
  let out = '';
  for (let i = 0; i < 8; i++) {
    const rank = orientation === 'w' ? 8 - i : i + 1;
    const file = orientation === 'w' ? FILES[i] : FILES[7 - i];
    out += `<text x=".75" y="${i ? 3.25 + 12.5 * i : 3.5}" fill="${i % 2 ? PARAMS.LIGHT : PARAMS.DARK}">${rank}</text>` +
      `<text x="${10 + 12.5 * i}" y="99" fill="${i % 2 ? PARAMS.DARK : PARAMS.LIGHT}">${file}</text>`;
  }
  coordEl.innerHTML = out;
}

function mark(cls, sq) {
  const e = div('b2d-m ' + cls);
  e.style.transform = at(sq);
  marksEl.appendChild(e);
}

function drawMarks() {
  if (!root) return;
  marksEl.textContent = '';
  const h = highlights;
  const yellow = new Set([h.lastMove && h.lastMove.from, h.lastMove && h.lastMove.to, h.selected].filter(Boolean));
  if (h.check) yellow.delete(h.check);
  for (const sq of yellow) mark('b2d-hl', sq);
  if (h.check) mark('b2d-xeque', h.check);
  for (const t of h.targets) mark(t.capture ? 'b2d-cap' : 'b2d-dot', t.sq);
  drawArrow();
}

// The hint: an arrow from centre to centre; the knight's goes in an L.
function drawArrow() {
  arrowEl.textContent = '';
  const d = highlights.dica;
  if (!d) return;
  const mid = (sq) => { const c = cell(sq); return [c.x * 12.5 + 6.25, c.y * 12.5 + 6.25]; };
  const a = mid(d.de), b = mid(d.para);
  const dx = b[0] - a[0], dy = b[1] - a[1], ax = Math.abs(dx) / 12.5, ay = Math.abs(dy) / 12.5;
  const knight = Math.min(ax, ay) > 0.9 && Math.min(ax, ay) < 1.1 && Math.max(ax, ay) > 1.9 && Math.max(ax, ay) < 2.1;
  const elbow = !knight ? null : ax > ay ? [b[0], a[1]] : [a[0], b[1]];
  const p = elbow || a, len = Math.hypot(b[0] - p[0], b[1] - p[1]);
  const u = [(b[0] - p[0]) / len, (b[1] - p[1]) / len];
  const neck = [b[0] - u[0] * 4.5, b[1] - u[1] * 4.5];
  // It starts off the centre, so the piece stays readable.
  const q = elbow || b, l0 = Math.hypot(q[0] - a[0], q[1] - a[1]);
  const s = [a[0] + (q[0] - a[0]) / l0 * 4.5, a[1] + (q[1] - a[1]) / l0 * 4.5];
  const line = document.createElementNS(SVGNS, 'path');
  line.setAttribute('d', `M${s}${elbow ? 'L' + elbow : ''}L${neck}`);
  line.setAttribute('class', 'b2d-haste');
  const head = document.createElementNS(SVGNS, 'path');
  head.setAttribute('d', `M${neck[0] - u[1] * 3.3} ${neck[1] + u[0] * 3.3}L${b}L${neck[0] + u[1] * 3.3} ${neck[1] - u[0] * 3.3}z`);
  head.setAttribute('class', 'b2d-ponta');
  arrowEl.append(line, head);
}

function makePiece(p) {
  const el = div('b2d-p');
  el.style.backgroundImage = pieceUrl(p.color, p.type);
  el.style.transform = at(p.square);
  piecesEl.appendChild(el);
  return { type: p.type, color: p.color, square: p.square, el };
}

const listKey = () => Array.from(recs.values(), (r) => r.square + r.color + r.type).sort().join();

// ---------------------------------------------------------------- events and jobs

function emit(type, rec, extra) {
  const ev = Object.assign({ type, square: rec.square, color: rec.color }, extra);
  for (const fn of Array.from(fxFns)) { try { fn(ev); } catch (err) { console.error('[classica] onFx:', err); } }
}

export function skipAnimation() { if (job) job.finish(true); }

// Runs `land` after ms (at once when nobody can see it). A timer, not a frame:
// a page that stops drawing never leaves the caller's promise hanging.
function run(ms, land) {
  skipAnimation();
  return new Promise((resolve) => {
    let timer = 0;
    const me = {
      finish(skipped) {
        if (job !== me) return;
        job = null;
        clearTimeout(timer);
        land(!!skipped);
        resolve(true);
      },
    };
    job = me;
    if (ms <= 0 || !visible || document.hidden) me.finish(true);
    else timer = setTimeout(() => me.finish(false), ms);
  });
}

function slide(rec, from, ms) {
  rec.el.style.transform = at(rec.square);
  if (ms <= 0 || !visible || document.hidden) return null;
  rec.el.classList.add('b2d-anda');
  return rec.el.animate([{ transform: at(from) }, { transform: at(rec.square) }], { duration: ms, easing: PARAMS.MOVE_EASE });
}

export function animateMove(info) {
  if (!info || !isSquare(info.from) || !isSquare(info.to)) return Promise.resolve(false);
  skipAnimation();
  endDrag();
  const mover = recs.get(info.from);
  if (!mover) return Promise.resolve(false);
  clearMate();
  const vsq = info.captured && isSquare(info.captured.square) ? info.captured.square : info.to;
  const victim = recs.get(vsq) !== mover ? recs.get(vsq) : null;
  if (victim) recs.delete(vsq);
  recs.delete(info.from);
  mover.square = info.to;
  recs.set(info.to, mover);
  const own = dropped && dropped.from === info.from && dropped.to === info.to && performance.now() - dropped.t < DROP_FRESH_MS;
  dropped = null;
  const ms = reduced ? 0 : PARAMS.MOVE_MS * speed;
  const anims = [slide(mover, info.from, own ? 0 : ms)];
  const moved = [mover];
  let rookMs = 0;
  if (info.castle && recs.get(info.castle.rookFrom)) {
    const rook = recs.get(info.castle.rookFrom);
    recs.delete(info.castle.rookFrom);
    rook.square = info.castle.rookTo;
    recs.set(rook.square, rook);
    anims.push(slide(rook, info.castle.rookFrom, ms));
    moved.push(rook);
    rookMs = ms;
  }
  return run(own ? rookMs : ms, () => {
    for (const a of anims) if (a) a.cancel();
    for (const r of moved) r.el.classList.remove('b2d-anda');
    if (victim) victim.el.remove();
    if (info.promotion && TYPES.includes(info.promotion)) {
      mover.type = info.promotion;
      mover.el.style.backgroundImage = pieceUrl(mover.color, mover.type);
    }
    // One sound per move, like the site: the capture replaces the landing.
    emit(victim ? 'capture' : 'land', victim ? { square: info.to, color: victim.color } : mover);
  });
}

function blink(sq) {
  if (reduced || !visible || document.hidden) return;
  const e = marksEl.querySelector('.b2d-xeque');
  if (e && sq === highlights.check) e.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }], { duration: 200 * speed, iterations: 2 });
}

// Never holds the game: the player in check can answer during the blink.
export function playCheck(sq) {
  const k = recs.get(sq);
  if (!k || k.type !== 'k') return Promise.resolve(false);
  blink(sq);
  emit('check', k);
  return Promise.resolve(true);
}

export function playMate(sq, winner) {
  const k = recs.get(sq);
  if (!k || k.type !== 'k') return Promise.resolve(false);
  clearMate();
  const m = div('b2d-mate');
  m.textContent = '#';
  k.el.appendChild(m);
  blink(sq);
  emit('mate', k, { winner: winner === 'w' || winner === 'b' ? winner : null });
  return run(reduced ? 0 : MATE_HOLD_MS * speed, () => {});
}
function clearMate() { if (piecesEl) for (const m of piecesEl.querySelectorAll('.b2d-mate')) m.remove(); }

// ---------------------------------------------------------------- state from the game

export function setPosition(pieces) {
  if (!root) return;
  skipAnimation();
  endDrag();
  const list = (Array.isArray(pieces) ? pieces : []).filter((p) => p && isSquare(p.square) && TYPES.includes(p.type) && (p.color === 'w' || p.color === 'b'));
  // The same position again (a resync after mate) keeps the mark on the king.
  if (recs.size && list.map((p) => p.square + p.color + p.type).sort().join() === listKey()) return;
  piecesEl.textContent = '';
  recs = new Map();
  for (const p of list) if (!recs.has(p.square)) recs.set(p.square, makePiece(p));
}

export function setHighlights(h) {
  h = h || {};
  const sq = (s) => (isSquare(s) ? s : null);
  highlights = {
    selected: sq(h.selected),
    targets: (Array.isArray(h.targets) ? h.targets : []).filter((t) => t && sq(t.sq)),
    lastMove: h.lastMove && sq(h.lastMove.from) && sq(h.lastMove.to) ? h.lastMove : null,
    check: sq(h.check),
    dica: h.dica && sq(h.dica.de) && sq(h.dica.para) && h.dica.de !== h.dica.para ? h.dica : null,
  };
  drawMarks();
}

export function setOrientation(c) {
  const o = c === 'b' ? 'b' : 'w';
  if (o === orientation || !root) { orientation = o; return; }
  skipAnimation();
  endDrag();
  orientation = o;
  drawCoords();
  drawMarks();
  for (const r of recs.values()) r.el.style.transform = at(r.square);
}

export function setInsets(i) { insets = { ...insets, ...i }; layout(); }
export function setSpeed(k) { speed = k > 0 ? k : 1; }
export function setReducedMotion(v) { reduced = !!v; if (reduced) skipAnimation(); }
export function setVisible(v) {
  visible = !!v;
  if (!visible) { skipAnimation(); endDrag(); } else layout();
}
export function onTap(fn) { tapFns.add(fn); return () => tapFns.delete(fn); }
export function onFx(fn) { fxFns.add(fn); return () => fxFns.delete(fn); }

// ---------------------------------------------------------------- input

function tap(x, y) {
  const square = squareAt(x, y);
  const ev = { square, pieceSquare: square && recs.has(square) ? square : null, client: { x, y }, target: null, pieces: [] };
  for (const fn of Array.from(tapFns)) { try { fn(ev); } catch (err) { console.error('[classica] onTap:', err); } }
}

function endDrag() {
  if (!drag) return;
  if (drag.rec) {
    drag.rec.el.classList.remove('b2d-anda');
    drag.rec.el.style.transform = at(drag.rec.square);
  }
  hoverEl.style.display = 'none';
  drag = null;
}

function onDown(e) {
  if (drag) { endDrag(); return; }        // a 2nd finger cancels the 1st one's touch
  if (!e.isPrimary || e.button > 0) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', from: squareAt(e.clientX, e.clientY), rec: null, dead: false };
  try { root.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
}

function onMove(e) {
  const d = drag;
  if (!d || e.pointerId !== d.id || d.dead) return;
  if (!d.rec) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_SLOP_PX) return;
    // The UI decides whether this piece may be picked up: selecting it is a
    // plain tap; if it did not become the selected one, there is no drag.
    const rec = d.from && recs.get(d.from);
    if (rec && highlights.selected !== d.from) tap(d.x, d.y);
    if (drag !== d) return;
    if (!rec || highlights.selected !== d.from || recs.get(d.from) !== rec) { d.dead = true; return; }
    d.rec = rec;
    rec.el.classList.add('b2d-anda');
  }
  // Layout px of the board (the menu may be scaling it).
  const b = boardEl.getBoundingClientRect(), s = b.width / 8;
  const x = (e.clientX - b.left) / s - 0.5, y = (e.clientY - b.top) / s - 0.5;
  d.rec.el.style.transform = `translate(${x * 100}%, ${y * 100}%)` + (d.touch ? ` scale(${PARAMS.DRAG_SCALE})` : '');
  const over = squareAt(e.clientX, e.clientY);
  hoverEl.style.display = over ? 'block' : 'none';
  if (over) hoverEl.style.transform = at(over);
}

function onUp(e) {
  const d = drag;
  if (!d || e.pointerId !== d.id) return;
  if (d.dead) { drag = null; return; }
  if (!d.rec) { drag = null; tap(e.clientX, e.clientY); return; }
  const to = squareAt(e.clientX, e.clientY), from = d.from;
  endDrag();
  // Dropped on a legal square: the same as tapping its centre. Anywhere else
  // the piece goes home and stays selected.
  if (!to || !highlights.targets.some((t) => t.sq === to)) return;
  dropped = { from, to, t: performance.now() };
  const p = projectSquare(to);
  tap(p.x, p.y);
}

// ---------------------------------------------------------------- mount

export function mount(after) {
  if (root) return;
  root = div('');
  root.id = 'board2d';
  root.setAttribute('aria-label', 'tabuleiro, visão clássica');
  boardEl = div('b2d');
  marksEl = div('b2d-camada');
  piecesEl = div('b2d-camada');
  hoverEl = div('b2d-m b2d-hover');
  hoverEl.style.display = 'none';
  coordEl = document.createElementNS(SVGNS, 'svg');
  arrowEl = document.createElementNS(SVGNS, 'svg');
  for (const [s, cls] of [[coordEl, 'b2d-coord'], [arrowEl, 'b2d-seta']]) {
    s.setAttribute('viewBox', '0 0 100 100');
    s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
  }
  const st = boardEl.style;
  for (const k of ['LIGHT', 'DARK', 'HIGHLIGHT', 'CHECK', 'HINT', 'ARROW']) st.setProperty('--b2d-' + k.toLowerCase(), PARAMS[k]);
  boardEl.append(coordEl, marksEl, hoverEl, piecesEl, arrowEl);
  root.appendChild(boardEl);
  after.insertAdjacentElement('afterend', root);
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) endDrag(); });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  if (typeof ResizeObserver === 'function') { resizeObs = new ResizeObserver(layout); resizeObs.observe(root); }
  drawCoords();
  drawMarks();
  layout();
}
