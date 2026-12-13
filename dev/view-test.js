// view-test.js — bench for src/view/view3d.js (dev only, ES module).
//
// Tap-tap chess against yourself on one screen, no network. A tiny local
// adapter over chess.js produces MoveInfo exactly as contract item 2 does
// (ns.rules is another front; this copy only exists for the bench).
// SEQUÊNCIA AUTO plays a fixed game covering en passant, promotion with
// capture, both castlings and a check, and checks after every move that the
// view's final state equals chess.js (pieces, positions, scale, height).
//
// F1b: VISÃO cycles the camera presets, PULSO plays the SUA VEZ wave,
// AUTOTESTE TOQUE runs view3d.pickCheck() (64 squares x presets x zoom x
// rotation x phone viewports), HUD CÂMERA shows elev/az/zoom. On the PC,
// SHIFT + drag = 2-finger drag (tilt / orbit) and the wheel = pinch zoom.
//
// F3: SETS / TABULEIRO / CERIMÔNIA / RÁPIDA buttons; moves that give check
// or mate also play view3d.playCheck / playMate (as the UI does); ?cenarios
// runs runScenarios(): every animation (move, knight, capture, castling, en
// passant, promotion, check, mate, ceremony, skip mid-flight, setSets
// mid-flight, context lost mid-flight, tap on the ceremony) for each set combo
// (Brinquedo, Clássico, mixed), checking the final state, the onFx events
// (order, set, timing) and the time budgets, plus frame times per profile and
// "no render at rest".
//
// Console / automation: window.__viewTest = {ok, errors, warnings, booted,
//   auto, runAuto(opts), goto(ply), tapSquare(sq), tapAt(x, y), view, game(),
//   pickCheck, scenarios, runScenarios(opts), applyCombo(i), fx (events)}.

import * as THREE from 'three';
import { view3d } from '../src/view/view3d.js?v=f3a';
import { Chess } from '../vendor/chess-1.4.0.js';

const T = window.__viewTest;
const $ = (id) => document.getElementById(id);

// Fixed game: e.p. (5), promotion with capture (9), O-O-O (12), O-O (15),
// check (18), plain captures (7, 18, 19).
const SEQ = 'e2e4 d7d5 e4e5 f7f5 e5f6 b8c6 f6g7 c8e6 g7h8q d8d7 g1f3 e8c8 f1c4 a7a6 e1g1 c6d4 d2d3 d4f3 g2f3'.split(' ');
const SKIP_AT = new Set([3, 11]);   // these moves get skipAnimation() mid-flight

// ---------------------------------------------------------------- mini rules adapter

function createGame(moves = []) {
  const c = new Chess();
  const list = [];
  const other = (col) => (col === 'w' ? 'b' : 'w');

  function pieces() {
    const out = [];
    for (const row of c.board()) for (const p of row) if (p) out.push({ square: p.square, type: p.type, color: p.color });
    return out;
  }

  function legalTargets(from) {
    const p = c.get(from);
    if (!p || p.color !== c.turn()) return [];
    const by = new Map();
    for (const m of c.moves({ square: from, verbose: true })) {
      if (by.has(m.to)) continue;   // the 4 promotion choices share a square
      by.set(m.to, {
        to: m.to,
        capture: !!m.captured,
        promotion: !!m.promotion,
        castle: m.isKingsideCastle() || m.isQueensideCastle(),
      });
    }
    return Array.from(by.values());
  }

  function castleTargetFromRookTap(kingSq, rookSq) {
    const k = c.get(kingSq), r = c.get(rookSq);
    if (!k || !r || k.type !== 'k' || r.type !== 'r' || k.color !== r.color) return null;
    const rank = kingSq[1];
    if (kingSq !== 'e' + rank || (rank !== '1' && rank !== '8')) return null;
    if (rookSq === 'h' + rank) return 'g' + rank;
    if (rookSq === 'a' + rank) return 'c' + rank;
    return null;
  }

  function applyUci(uci) {
    if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
    const from = uci.slice(0, 2), to = uci.slice(2, 4), promo = uci[4] || undefined;
    const m = c.moves({ square: from, verbose: true }).find((x) => x.to === to && x.promotion === promo);
    if (!m) return null;
    c.move({ from, to, promotion: promo });
    list.push(uci);
    let castle = null;
    if (m.isKingsideCastle()) castle = { rookFrom: 'h' + from[1], rookTo: 'f' + from[1] };
    if (m.isQueensideCastle()) castle = { rookFrom: 'a' + from[1], rookTo: 'd' + from[1] };
    return {
      uci, san: m.san, from, to, color: m.color, piece: m.piece,
      captured: m.captured
        ? { type: m.captured, color: other(m.color), square: m.isEnPassant() ? to[0] + from[1] : to }
        : null,
      promotion: m.promotion || null,
      castle,
      check: c.inCheck(),
      ply: list.length,
    };
  }

  function kingSquare(color) {
    const s = c.findPiece({ type: 'k', color });
    return s && s[0] || null;
  }

  function result() {
    if (c.isCheckmate()) return { winner: other(c.turn()), reason: 'mate' };
    if (c.isStalemate()) return { winner: null, reason: 'stalemate' };
    if (c.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
    if (c.isThreefoldRepetition()) return { winner: null, reason: 'threefold' };
    if (c.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty' };
    return null;
  }

  for (const u of moves) if (!applyUci(u)) throw new Error('lance inválido na lista: ' + u);

  return {
    fen: () => c.fen(), turn: () => c.turn(), moves: () => list.slice(), ply: () => list.length,
    pieces, legalTargets, castleTargetFromRookTap, applyUci, inCheck: () => c.inCheck(),
    kingSquare, result, get: (s) => c.get(s),
  };
}

// ---------------------------------------------------------------- bench state

let game = createGame();
let orientation = 'w';
let selected = null;
let targets = [];          // legalTargets(selected)
let lastMove = null;
let lastSan = '';
let animating = 0;
let promoWait = null;      // {from, to}
let autoRunning = false;
let tapCount = 0;
let hudCam = true;
let viewInfo = null;      // last onViewChange payload
const PRESET_LABEL = { padrao: 'PADRÃO', cima: 'DE CIMA', baixa: 'BAIXA' };

const statusEl = $('status');
const hudEl = $('hud');
const msgEl = $('msg');
const promoEl = $('promo');

function msg(text) {
  msgEl.textContent = text || '';
  msgEl.classList.toggle('hidden', !text);
}

const fmt = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');

function pushHighlights() {
  view3d.setHighlights({
    selected,
    targets: targets.map((t) => ({ sq: t.to, capture: t.capture })),
    lastMove,
    check: game.inCheck() ? game.kingSquare(game.turn()) : null,
  });
}

function updateStatus() {
  const r = game.result();
  const turn = game.turn() === 'w' ? 'BRANCAS' : 'PRETAS';
  let s = r ? `FIM: ${r.reason}${r.winner ? ' · vencem ' + (r.winner === 'w' ? 'brancas' : 'pretas') : ''}`
    : `vez das ${turn}${game.inCheck() ? ' · XEQUE' : ''}`;
  if (lastSan) s += ` · ${game.ply()}. ${lastSan}`;
  statusEl.textContent = s;
}

function updateHud() {
  const st = view3d._debug.stage;
  const ts = view3d.tilt.state();
  const lines = [];
  if (st && st.view.px) {
    const p = st.view.px;
    lines.push(`casa px: centro ${Math.round(p.center.w)}×${Math.round(p.center.h)} · perto ${Math.round(p.near.w)}×${Math.round(p.near.h)} · fundo ${Math.round(p.far.w)}×${Math.round(p.far.h)} · quadros ${st.stats.frames}`);
  }
  if (hudCam && viewInfo) {
    lines.push(`câmera: ${PRESET_LABEL[viewInfo.preset]}${viewInfo.custom ? '*' : ''} · elev ${fmt(viewInfo.elev)}° · az ${fmt(viewInfo.az)}° · zoom ${viewInfo.zoom.toFixed(2).replace('.', ',')}x${view3d.isGesturing() ? ' · GESTO' : ''}`);
  }
  let g = `giroscópio: ${ts.status} · permissão: ${ts.permission}`;
  if (ts.listening) g += ` · lados ${fmt(ts.yaw)}° altura ${fmt(ts.pitch)}°`;
  lines.push(g);
  lines.push(`erros ${T.errors.length} · avisos ${T.warnings.length}${T.pickCheck ? ` · autoteste toque: ${T.pickCheck.errors} erros/${T.pickCheck.checked}` : ''}${T.auto ? ` · auto: ${T.auto.done ? (T.auto.ok ? 'OK' : 'FALHOU') : 'rodando ' + T.auto.steps.length + '/' + SEQ.length}` : ''}`);
  hudEl.textContent = lines.join('\n');
  $('bTilt').textContent = ts.listening ? 'DESLIGAR EFEITO 3D' : 'ATIVAR EFEITO 3D';
  $('bTilt').classList.toggle('on', ts.listening);
  $('bAuto').classList.toggle('on', autoRunning);
}

function setInsets() {
  view3d.setInsets({ top: $('top').offsetHeight, bottom: $('bottom').offsetHeight });
}

// ---------------------------------------------------------------- playing

function compareWithRules(label) {
  const snap = view3d._debug.snapshot();
  const want = game.pieces().map((p) => p.square + p.color + p.type).sort().join(' ');
  const got = snap.pieces.map((p) => p.square + p.color + p.type).sort().join(' ');
  const problems = snap.anomalies.slice();
  if (want !== got) problems.push('posição difere do chess.js');
  if (problems.length) T.errors.push(`${label}: ${problems.join('; ')}`);
  return problems;
}

// Plays one move; a check / mate also queues view3d.playCheck / playMate
// right away (they play after the move lands). during(ms) hooks: {at, fn}.
async function play(uci, { skipAfterMs = -1, during = [] } = {}) {
  const info = game.applyUci(uci);
  if (!info) { T.errors.push('lance recusado: ' + uci); return null; }
  selected = null;
  targets = [];
  lastMove = { from: info.from, to: info.to };
  lastSan = info.san;
  pushHighlights();
  updateStatus();
  animating++;
  const t0 = performance.now();
  const times = {};
  const stamp = (k) => (r) => { times[k] = Math.round(performance.now() - t0); return r; };
  const proms = [view3d.animateMove(info).then(stamp('move'))];
  const res0 = game.result();
  const kingSq = game.kingSquare(game.turn());
  if (res0 && res0.reason === 'mate') proms.push(view3d.playMate(kingSq, res0.winner).then(stamp('mate')));
  else if (info.check) proms.push(view3d.playCheck(kingSq).then(stamp('check')));
  if (skipAfterMs >= 0) setTimeout(() => { times.skipAt = Math.round(performance.now() - t0); view3d.skipAnimation(); }, skipAfterMs);
  for (const d of during) setTimeout(d.fn, d.at);
  const all = await Promise.all(proms);
  animating--;
  all.forEach((res, i) => { if (res !== true) T.errors.push(`${uci}: animação ${i} resolveu ${res}`); });
  const problems = animating ? [] : compareWithRules('após ' + uci);
  if (!animating && !autoRunning && !scenRunning && !game.result()) view3d.playTurnPulse(game.turn());
  return { uci, san: info.san, info, problems, times, results: all };
}

function select(sq) {
  selected = sq;
  targets = sq ? game.legalTargets(sq) : [];
  if (sq && !targets.length) { selected = null; }
  pushHighlights();
}

function ownPieceAt(sq) {
  const p = sq && game.get(sq);
  return !!(p && p.color === game.turn());
}

// Tap-tap policy of the bench (the real one belongs to the UI front).
function handleTap(t) {
  const { square, pieceSquare } = t;
  tapCount++;
  T.lastTap = t;
  if (autoRunning || promoWait || game.result()) return;
  if (animating) { view3d.skipAnimation(); return; }
  if (selected) {
    const isTarget = (s) => s && targets.find((t) => t.to === s);
    let dest = isTarget(square) || isTarget(pieceSquare);
    // Tapping the own rook with the king selected = castling.
    if (!dest) {
      for (const s of [pieceSquare, square]) {
        const ct = s && game.castleTargetFromRookTap(selected, s);
        if (ct && isTarget(ct)) { dest = isTarget(ct); break; }
      }
    }
    if (dest) {
      if (dest.promotion) {
        promoWait = { from: selected, to: dest.to };
        promoEl.classList.remove('hidden');
        return;
      }
      play(selected + dest.to);
      return;
    }
    const s = pickOwn(t);
    select(s && s !== selected ? s : null);
    return;
  }
  select(pickOwn(t));
}

// Which own piece a tap selects (reference for the UI front, F1b): the piece
// the ray hit wins; if it cannot move, the own piece that CAN move whose
// projected square is closest to the finger (among the board square under
// the finger and the other pieces the ray crossed) wins instead.
function pickOwn(t) {
  const canMove = (s) => game.legalTargets(s).length > 0;
  const a = ownPieceAt(t.pieceSquare) ? t.pieceSquare : null;
  const b = ownPieceAt(t.square) && t.square !== a ? t.square : null;
  if (a && !canMove(a) && t.client) {
    let best = null, bestD = Infinity;
    for (const s of [t.square, ...(t.pieces || [])]) {
      if (!s || s === a || !ownPieceAt(s) || !canMove(s)) continue;
      const p = view3d.projectSquare(s);
      const d = p ? Math.hypot(p.x - t.client.x, p.y - t.client.y) : Infinity;
      if (d < bestD) { bestD = d; best = s; }
    }
    if (best) return best;
  }
  return a || b;
}

promoEl.addEventListener('click', (e) => {
  const p = e.target && e.target.dataset && e.target.dataset.p;
  if (!p || !promoWait) return;
  const { from, to } = promoWait;
  promoWait = null;
  promoEl.classList.add('hidden');
  play(from + to + p);
});

function reset(moves = []) {
  game = createGame(moves);
  selected = null;
  targets = [];
  const hist = game.moves();
  lastMove = hist.length ? { from: hist[hist.length - 1].slice(0, 2), to: hist[hist.length - 1].slice(2, 4) } : null;
  lastSan = '';
  view3d.setPosition(game.pieces());
  pushHighlights();
  updateStatus();
}

// Position after `ply` moves of the auto sequence, without animation.
function goto(ply) {
  reset(SEQ.slice(0, Math.max(0, Math.min(SEQ.length, ply))));
  const problems = compareWithRules('goto ' + ply);
  return { ply: game.ply(), fen: game.fen(), check: game.inCheck(), problems };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAuto({ pause = 250, stopAt = SEQ.length } = {}) {
  if (autoRunning) return T.auto;
  autoRunning = true;
  updateHud();
  reset();
  T.auto = { done: false, ok: false, steps: [] };
  try {
    for (let i = 0; i < Math.min(stopAt, SEQ.length); i++) {
      const t0 = performance.now();
      const r = await play(SEQ[i], { skipAfterMs: SKIP_AT.has(i) ? 40 : -1 });
      T.auto.steps.push({
        uci: SEQ[i], san: r && r.san, ms: Math.round(performance.now() - t0),
        skipped: SKIP_AT.has(i), problems: r ? r.problems : ['recusado'],
      });
      await sleep(pause);
    }
    T.auto.ok = T.auto.steps.every((s) => !s.problems.length) && T.auto.steps.length === Math.min(stopAt, SEQ.length);
  } catch (err) {
    T.errors.push('auto: ' + (err && err.stack || err));
  } finally {
    T.auto.done = true;
    autoRunning = false;
    refreshOk();
    updateHud();
  }
  return T.auto;
}

// Simulated tap at the centre of a square (bench automation).
function tapSquare(sq, y = 0) {
  const p = view3d._debug.squareToClient(sq, y);
  if (!p) return null;
  const canvas = $('c');
  const opts = { bubbles: true, clientX: p.x, clientY: p.y, pointerId: 77, isPrimary: true, pointerType: 'touch' };
  canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
  canvas.dispatchEvent(new PointerEvent('pointerup', opts));
  return view3d._debug.pick(p.x, p.y);
}

// Simulated 1-finger tap at client px (bench automation).
function tapAt(x, y, id = 78) {
  const canvas = $('c');
  const opts = { bubbles: true, clientX: x, clientY: y, pointerId: id, isPrimary: true, pointerType: 'touch' };
  canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
  canvas.dispatchEvent(new PointerEvent('pointerup', opts));
  return T.lastTap;
}

function runPickCheck(opts) {
  const r = view3d.pickCheck(opts);
  T.pickCheck = r;
  if (r.errors) T.errors.push(`autoteste toque: ${r.errors} erros (${r.details.slice(0, 3).join(' | ')})`);
  return r;
}

function refreshOk() {
  T.ok = T.booted && T.errors.length === 0 && (!T.auto || (T.auto.done && T.auto.ok)) &&
    (!T.scenarios || (T.scenarios.done && T.scenarios.ok));
}

// ---------------------------------------------------------------- buttons

$('bFlip').addEventListener('click', () => {
  orientation = orientation === 'w' ? 'b' : 'w';
  view3d.setOrientation(orientation);
  $('bFlip').textContent = orientation === 'w' ? 'VIRAR' : 'VIRAR (PRETAS)';
});
$('bSkip').addEventListener('click', () => view3d.skipAnimation());
// enable() first and synchronously (iOS user activation).
$('bTilt').addEventListener('click', () => {
  if (view3d.tilt.state().listening) view3d.tilt.disable();
  else view3d.tilt.enable();
  updateHud();
});
$('bAuto').addEventListener('click', () => { runAuto(); });
$('bReset').addEventListener('click', () => { if (!autoRunning) reset(); });
$('bView').addEventListener('click', () => {
  const order = view3d.PRESET_ORDER;
  const cur = view3d.getPreset();
  // A changed view first goes back to its own preset; then the next one.
  const next = viewInfo && viewInfo.custom ? cur : order[(order.indexOf(cur) + 1) % order.length];
  view3d.setPreset(next);
});
$('bPulse').addEventListener('click', () => { view3d.playTurnPulse(game.turn()); });
$('bCheck').addEventListener('click', () => {
  const r = runPickCheck();
  const worst = r.runs.reduce((m, x) => (x.minSquareH != null && x.minSquareH < m ? x.minSquareH : m), Infinity);
  msg(`autoteste toque: ${r.errors} erros em ${r.checked} (${r.runs.length} combinações; casa mais rasa ${Math.round(worst)} px)` +
    (r.env.warnings.length ? `\nalertas: ${r.env.warnings.join(', ')}` : ''));
  setTimeout(() => msg(null), 4000);
});
$('bHud').addEventListener('click', () => {
  hudCam = !hudCam;
  $('bHud').classList.toggle('on', hudCam);
  updateHud();
});
$('bCtx').addEventListener('click', () => {
  if (!view3d._debug.loseContext()) msg('WEBGL_lose_context indisponível');
});
$('bSets').addEventListener('click', () => { applyCombo((combo + 1) % COMBOS.length).catch((e) => msg(String(e.message || e))); });
$('bBoard').addEventListener('click', () => { applyBoard(boardId === 'madeira' ? 'marmore' : 'madeira').catch((e) => msg(String(e.message || e))); });
$('bAsm').addEventListener('click', () => { if (!autoRunning && !scenRunning) view3d.playAssembly(); });
$('bSpeed').addEventListener('click', () => {
  const k = view3d._debug.speed === 1 ? 0.5 : 1;
  view3d.setSpeed(k);
  $('bSpeed').textContent = 'RÁPIDA: ' + (k === 1 ? 'NÃO' : 'SIM');
});

// ---------------------------------------------------------------- sets and boards (F3)

const COMBOS = [
  { label: 'BRINQUEDO', w: 'brinquedo', b: 'brinquedo' },
  { label: 'CLÁSSICO', w: 'classico', b: 'classico' },
  { label: 'MISTO', w: 'classico', b: 'brinquedo' },
];
let combo = 0;
let boardId = 'madeira';
let reg = null;            // src/sets/registry.js (other front) when present
const setCache = {};

async function loadRegistry() {
  try {
    reg = await import('../src/sets/registry.js?v=f3a');
    if (!reg.sets || !reg.boards) reg = null;
  } catch (err) {
    reg = null;
    T.warnings.push('registry.js indisponível: ' + (err && err.message || err));
  }
  T.registry = !!reg;
}

async function loadSet(id) {
  if (setCache[id]) return setCache[id];
  let s = null;
  if (reg) {
    s = await reg.sets.load(id);
  } else if (id === 'brinquedo') {
    const m = await import('../src/sets/brinquedo.js?v=f3a');
    s = { motion: 'elastico', ...m.createBrinquedoSet(THREE) };
  } else {
    try {
      const m = await import('../src/sets/classico.js?v=f3a');
      s = m.createClassicoSet(THREE, await m.loadGlb(m.CLASSICO_URL, m.CLASSICO_BYTES));
    } catch (err) {
      const b = await loadSet('brinquedo');
      s = { ...b, id: 'classico-falso', motion: 'peso' };
      T.warnings.push('Clássico indisponível, usando Brinquedo com motion peso: ' + (err && err.message || err));
    }
  }
  setCache[id] = s;
  return s;
}

async function applyCombo(i) {
  combo = i;
  const c = COMBOS[i];
  const [w, b] = await Promise.all([loadSet(c.w), loadSet(c.b)]);
  view3d.setSets({ w, b });
  $('bSets').textContent = 'SETS: ' + c.label;
  return { w, b };
}

async function applyBoard(id) {
  if (!reg) { msg('sem registry.js: só Madeira'); setTimeout(() => msg(null), 1500); return false; }
  const def = await reg.boards.load(id);
  view3d.setBoard(def);
  boardId = id;
  $('bBoard').textContent = 'TABULEIRO: ' + (id === 'madeira' ? 'MADEIRA' : 'MÁRMORE');
  return true;
}

// ---------------------------------------------------------------- scenarios (F3)

let scenRunning = false;
const fxLog = [];          // every onFx event {t, ...}
const now = () => performance.now();
const T00 = now();
const rel = (evs, base) => evs.map((e) => ({ ...e, t: e.t - base }));

// Moves before + the move under test. Budgets in ms (normal speed); SLACK
// covers one late frame of the software GL of the headless bench.
const SLACK = 140;
const SCEN = [
  { name: 'lance', pre: [], uci: 'e2e4', expect: ['lift', 'land'], move: [350, 560] },
  { name: 'cavalo', pre: [], uci: 'g1f3', expect: ['lift', 'land'], move: [350, 560] },
  { name: 'captura', pre: ['e2e4', 'd7d5'], uci: 'e4d5', expect: ['lift', 'land', 'capture'], victim: 'b', move: [350, 760] },
  { name: 'roque', pre: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'], uci: 'e1g1', expect: ['lift', 'land'], lands: 2, move: [350, 700] },
  { name: 'en passant', pre: ['e2e4', 'a7a6', 'e4e5', 'd7d5'], uci: 'e5d6', expect: ['lift', 'land', 'capture'], victim: 'b', move: [350, 760] },
  { name: 'promoção', pre: SEQ.slice(0, 8), uci: 'g7h8q', expect: ['lift', 'land', 'capture'], victim: 'b', move: [350, 800] },
  { name: 'xeque', pre: ['e2e4', 'f7f6'], uci: 'd1h5', expect: ['lift', 'land', 'check'], king: 'b', move: [350, 560], check: 700 },
  { name: 'mate', pre: ['f2f3', 'e7e5', 'g2g4'], uci: 'd8h4', expect: ['lift', 'land', 'mate'], king: 'w', move: [350, 560], mate: 1500 },
];

async function settle(ms = 80) {
  await sleep(ms);
  for (let i = 0; i < 40 && (view3d._debug.busy() || view3d._debug.particles); i++) await sleep(50);
}

function sampleParticles(state) {
  const id = setInterval(() => { state.maxParticles = Math.max(state.maxParticles, view3d._debug.particles); }, 16);
  return () => clearInterval(id);
}

async function runOne(sc, c, extra = {}) {
  reset(sc.pre);
  await settle();
  const setOf = (color) => (color === 'w' ? COMBOS[c].w : COMBOS[c].b);
  const row = { name: sc.name + (extra.tag ? ' · ' + extra.tag : ''), combo: COMBOS[c].label, problems: [] };
  const mark = fxLog.length;
  const st = { maxParticles: 0 };
  const stop = sampleParticles(st);
  view3d._debug.perfStart();
  const base = Math.round(now() - T00);
  const r = await play(sc.uci, extra.opts || {});
  const pf = view3d._debug.perfStop();
  const plans = view3d._debug.planned().slice(-(r && r.results ? r.results.length : 1));
  await settle();
  stop();
  const evs = rel(fxLog.slice(mark), base);
  row.planned = plans;
  row.times = r && r.times;
  row.events = evs.map((e) => `${e.type}@${e.t}${e.skipped ? '(pulado)' : ''}:${e.set || '-'}`).join(' ');
  row.perf = pf;
  row.particles = st.maxParticles;
  if (!r) { row.problems.push('lance recusado'); return row; }
  row.problems.push(...r.problems);
  if (extra.check) extra.check(row, r, evs);
  else {
    for (const t of sc.expect) if (!evs.some((e) => e.type === t)) row.problems.push('faltou evento ' + t);
    const types = evs.map((e) => e.type);
    if (types.indexOf('lift') > types.indexOf('land')) row.problems.push('land antes de lift');
    if (sc.lands && types.filter((t) => t === 'land').length < sc.lands) row.problems.push('roque: menos de 2 pousos');
    // Budgets on the PLANNED timeline (deterministic); wall-clock is reported
    // (r.times) but the headless software GL draws a frame every ~100-300 ms.
    const mv = plans[0];
    if (!(mv >= sc.move[0] && mv <= sc.move[1])) row.problems.push(`lance planejado ${mv} ms fora de ${sc.move.join('-')}`);
    if (r.times.move > (sc.move[1] + (sc.check || sc.mate || 0)) * 4 + 1500) row.problems.push(`lance levou ${r.times.move} ms de relógio`);
    const lift = evs.find((e) => e.type === 'lift');
    if (lift && lift.set !== setOf(lift.color)) row.problems.push(`lift com set ${lift.set}, esperado ${setOf(lift.color)}`);
    if (sc.victim) {
      const cap = evs.find((e) => e.type === 'capture');
      if (cap && cap.set !== setOf(sc.victim)) row.problems.push(`capture com set ${cap.set}, esperado ${setOf(sc.victim)} (set da vítima)`);
      if (cap && setOf(sc.victim) === 'brinquedo' && st.maxParticles < 30) row.problems.push('sem confete na captura Brinquedo (' + st.maxParticles + ')');
    }
    if (sc.check) {
      const d = plans[1];
      if (!(d <= sc.check)) row.problems.push(`xeque planejado ${d} ms > ${sc.check}`);
      const ce = evs.find((e) => e.type === 'check');
      if (ce && ce.set !== setOf(sc.king)) row.problems.push(`check com set ${ce.set}`);
    }
    if (sc.mate) {
      const d = plans[1];
      if (!(d <= sc.mate)) row.problems.push(`mate planejado ${d} ms > ${sc.mate}`);
      const me = evs.find((e) => e.type === 'mate');
      if (me && (me.set !== setOf(sc.king) || me.winner !== 'b')) row.problems.push(`mate com set ${me && me.set} winner ${me && me.winner}`);
      const snap = view3d._debug.snapshot();
      if (snap.mate !== 'e1') row.problems.push('rei não ficou caído (mate=' + snap.mate + ')');
      // Same position redrawn with other sets: the king stays down.
      await applyCombo((c + 1) % COMBOS.length);
      if (view3d._debug.snapshot().mate !== 'e1') row.problems.push('setSets levantou o rei caído');
      await applyCombo(c);
    }
  }
  const snap = view3d._debug.snapshot();
  if (snap.anomalies.length) row.problems.push(...snap.anomalies);
  return row;
}

async function runScenarios({ combos = [0, 1, 2], restMs = 1200 } = {}) {
  if (scenRunning || autoRunning) return T.scenarios;
  scenRunning = true;
  const out = { done: false, ok: false, rows: [], perf: {}, rest: null };
  T.scenarios = out;
  const errs0 = T.errors.length;
  try {
    for (const c of combos) {
      await applyCombo(c);
      for (const sc of SCEN) out.rows.push(await runOne(sc, c));

      // skip mid-flight: promise true at once, final state exact, at most one event after the skip
      out.rows.push(await runOne(SCEN[2], c, {
        tag: 'pulada aos 120 ms',
        opts: { skipAfterMs: 120 },
        check(row, r, evs) {
          if (r.times.move > 120 + SLACK + 60) row.problems.push('skip demorou ' + r.times.move + ' ms');
          // Events after the skip call actually ran (the 120 ms timer fires late
          // on the software-GL bench, so a 'lift' due at ~110 ms may land at 117).
          const at = r.times.skipAt != null ? r.times.skipAt : 120;
          const late = evs.filter((e) => e.t > at + 1 || e.skipped);
          if (late.length > 1 || late.some((e) => !e.skipped)) row.problems.push('eventos depois do skip (aos ' + at + ' ms): ' + late.map((e) => e.type + '@' + e.t + (e.skipped ? '*' : '')).join(','));
        },
      }));

      // setSets mid-flight: lands, rebuilds with the other sets, nothing left over
      const other = (c + 1) % COMBOS.length;
      out.rows.push(await runOne(SCEN[1], c, {
        tag: 'setSets aos 150 ms',
        opts: { during: [{ at: 150, fn: () => { applyCombo(other); } }] },
        check(row, r) {
          if (r.results.some((x) => x !== true)) row.problems.push('promessa != true');
        },
      }));
      await sleep(100);
      const s = view3d._debug.sets;
      if (s.w !== (setCache[COMBOS[other].w] || {}).id) out.rows[out.rows.length - 1].problems.push('sets não trocaram: ' + JSON.stringify(s));
      await applyCombo(c);

      // WebGL context lost mid-flight: lands, the restore rebuilds 32 pieces with the same sets
      const restored0 = view3d._debug.stage.stats.restored;
      out.rows.push(await runOne(SCEN[2], c, {
        tag: 'contexto perdido aos 100 ms',
        opts: { during: [{ at: 100, fn: () => view3d._debug.loseContext(300) }] },
        check(row, r) {
          if (r.results.some((x) => x !== true)) row.problems.push('promessa != true');
        },
      }));
      for (let i = 0; i < 60 && view3d._debug.stage.stats.restored === restored0; i++) await sleep(50);
      const rowCtx = out.rows[out.rows.length - 1];
      if (view3d._debug.stage.stats.restored === restored0) rowCtx.problems.push('contexto não voltou');
      else {
        const f0 = view3d._debug.stage.stats.frames;
        view3d.requestRender();
        await sleep(120);
        if (view3d._debug.stage.stats.frames === f0) rowCtx.problems.push('não renderizou depois de restaurar');
        const sn = view3d._debug.snapshot();
        if (sn.live !== 31 || sn.anomalies.length) rowCtx.problems.push(`depois de restaurar: ${sn.live} peças, ${sn.anomalies.join('; ')}`);
        if (view3d._debug.sets.w !== (setCache[COMBOS[c].w] || {}).id) rowCtx.problems.push('restauração trocou os sets');
      }

      // ceremony, full
      reset();
      await settle();
      {
        const row = { name: 'cerimônia', combo: COMBOS[c].label, problems: [] };
        const mark = fxLog.length;
        const st = { maxParticles: 0 };
        const stop = sampleParticles(st);
        view3d._debug.perfStart();
        const t0 = now();
        const base = Math.round(t0 - T00);
        const ok = await view3d.playAssembly();
        row.times = { total: Math.round(now() - t0) };
        row.perf = view3d._debug.perfStop();
        row.planned = view3d._debug.planned().slice(-1);
        await settle();
        stop();
        row.particles = st.maxParticles;
        const evs = rel(fxLog.slice(mark), base);
        const asm = evs.filter((e) => e.type === 'assemble').length;
        const done = evs.filter((e) => e.type === 'assembled');
        row.events = `assemble x${asm}, assembled x${done.length} @${done[0] && done[0].t}`;
        if (ok !== true) row.problems.push('promessa ' + ok);
        if (!(row.planned[0] <= 2500)) row.problems.push('cerimônia planejada ' + row.planned[0] + ' ms > 2500');
        if (row.times.total > 2500 * 3) row.problems.push('cerimônia levou ' + row.times.total + ' ms de relógio');
        if (asm < 1 || asm > 33) row.problems.push('assemble x' + asm);
        if (done.length !== 1 || done[0].skipped) row.problems.push('assembled x' + done.length);
        const sn = view3d._debug.snapshot();
        if (sn.anomalies.length) row.problems.push(...sn.anomalies);
        out.rows.push(row);
      }

      // ceremony skipped by a touch
      {
        const row = { name: 'cerimônia · toque aos 500 ms', combo: COMBOS[c].label, problems: [] };
        const mark = fxLog.length;
        const t0 = now();
        const base = Math.round(t0 - T00);
        const p = view3d.playAssembly();
        await sleep(500);
        const tTap = now();
        const cv = $('c');
        const opts = { bubbles: true, clientX: 30, clientY: 300, pointerId: 91, isPrimary: true, pointerType: 'touch' };
        cv.dispatchEvent(new PointerEvent('pointerdown', opts));
        cv.dispatchEvent(new PointerEvent('pointerup', opts));
        const ok = await p;
        row.times = { total: Math.round(now() - t0), afterTap: Math.round(now() - tTap) };
        await settle();
        const done = rel(fxLog.slice(mark), base).filter((e) => e.type === 'assembled');
        row.events = done.map((e) => `assembled@${e.t}${e.skipped ? '(pulado)' : ''}`).join(' ');
        if (ok !== true) row.problems.push('promessa ' + ok);
        if (row.times.afterTap > 60) row.problems.push('toque levou ' + row.times.afterTap + ' ms para pular');
        if (done.length !== 1 || !done[0].skipped) row.problems.push('assembled não veio marcado como pulado');
        const sn = view3d._debug.snapshot();
        if (sn.anomalies.length) row.problems.push(...sn.anomalies);
        out.rows.push(row);
      }
    }
    // Shader prewarm survives a set swap (lobby carousel) and a re-mount: the
    // first Clássico capture after them must not compile a program on its
    // first frame (a visible hitch on a phone). Compares the program count of
    // the renderer before and after the capture.
    if (combos.includes(1)) {
      const progs = () => (view3d._debug.stage.renderer.info.programs || []).length;
      const firstCapture = async (name, before) => {
        const row = { name, combo: COMBOS[1].label, problems: [] };
        await before();
        await applyCombo(1);
        reset(['e2e4', 'd7d5']);
        await settle();
        // Two frames really drawn first (after a re-mount the headless rAF
        // can pause once; a capture skipped by the stall guard would draw no
        // fade frame and pass without proving anything).
        const stats = () => view3d._debug.stage.stats;
        for (let k = 0; k < 2; k++) {
          const f0 = stats().frames;
          view3d.requestRender();
          for (let i = 0; i < 80 && stats().frames === f0; i++) await sleep(50);
        }
        const p0 = progs();
        const w0 = T.warnings.length;
        const fr0 = stats().frames;
        const r = await play('e4d5');
        const drawn = stats().frames - fr0;
        await settle();
        const p1 = progs();
        row.events = `programas ${p0} -> ${p1}, ${drawn} quadros na captura`;
        if (!r) row.problems.push('lance recusado');
        if (drawn < 2 || T.warnings.slice(w0).some((w) => /sem quadros/.test(w))) row.problems.push('captura sem quadros desenhados: teste inconclusivo');
        if (p1 > p0) row.problems.push(`compilou ${p1 - p0} programa(s) na 1ª captura (prewarm perdido)`);
        out.rows.push(row);
      };
      await firstCapture('prewarm · Clássico → Brinquedo → Clássico', async () => {
        await applyCombo(0);
        reset();
        await settle();
      });
      // As on most phones (SwiftShader lacks it): with KHR_parallel_shader_compile,
      // sets and board swapped in the same tick (the lobby applying the
      // partner's choice) must not throw (three's compileAsync poll read a
      // disposed material: uncaught TypeError ... 'isReady').
      if (reg) {
        const row = { name: 'prewarm · setSets + setBoard no mesmo tick (KHR_parallel)', combo: COMBOS[1].label, problems: [] };
        const uncaught = [];
        const onErr = (e) => uncaught.push(String(e.message || e));
        window.addEventListener('error', onErr);
        const ex = view3d._debug.stage.renderer.extensions;
        const has0 = ex.has;
        ex.has = (n) => (n === 'KHR_parallel_shader_compile' ? true : has0.call(ex, n));
        try {
          for (let i = 0; i < 3; i++) {
            await applyCombo(1);
            await applyBoard(i % 2 ? 'madeira' : 'marmore');
            await sleep(80);
            await applyCombo(0);
            await sleep(80);
          }
          await sleep(200);
        } finally {
          ex.has = has0;
          window.removeEventListener('error', onErr);
          await applyBoard('madeira');
        }
        row.events = `${uncaught.length} erros não capturados`;
        if (uncaught.length) row.problems.push(uncaught.length + 'x ' + uncaught[0]);
        out.rows.push(row);
      }
      await firstCapture('prewarm · dispose + mount', async () => {
        await applyCombo(1);
        view3d.dispose();
        await view3d.mount($('c'));
        setInsets();
        view3d.setOrientation(orientation);
        await settle();
      });
    }

    reset();
    await settle(300);
    // At rest: no frame at all. First wait for the last frame already asked
    // for (a software-GL frame can take > 1 s) to come and go.
    const stats = view3d._debug.stage.stats;
    for (let i = 0, f = -1; i < 40; i++) { if (stats.frames === f) break; f = stats.frames; await sleep(700); }
    view3d._debug.perfStart();
    await sleep(restMs);
    out.rest = view3d._debug.perfStop();
    if (out.rest.frames !== 0) out.rows.push({ name: 'repouso', combo: '-', problems: [`${out.rest.frames} quadros em ${restMs} ms parado`] });
    // Frame times per profile (moves only, all scenarios of the combo).
    for (const c of combos) {
      const rows = out.rows.filter((r) => r.combo === COMBOS[c].label && r.perf && r.perf.interval && r.perf.interval.n && !/cerim/.test(r.name));
      const iv = rows.flatMap((r) => Array(r.perf.interval.n).fill(r.perf.interval.avg));
      out.perf[COMBOS[c].label] = {
        frames: rows.reduce((a, r) => a + r.perf.frames, 0),
        intervalAvg: iv.length ? +(iv.reduce((a, b) => a + b, 0) / iv.length).toFixed(1) : null,
        intervalP95Max: rows.length ? Math.max(...rows.map((r) => r.perf.interval.p95)) : null,
        renderAvg: rows.length ? +(rows.reduce((a, r) => a + r.perf.renderAvg * r.perf.frames, 0) / Math.max(1, rows.reduce((a, r) => a + r.perf.frames, 0))).toFixed(2) : null,
        logicAvg: rows.length ? +(rows.reduce((a, r) => a + (r.perf.cpuLogic.avg || 0), 0) / rows.length).toFixed(2) : null,
      };
    }
    out.newErrors = T.errors.slice(errs0);
    out.ok = out.rows.every((r) => !r.problems.length) && out.newErrors.length === 0;
  } catch (err) {
    T.errors.push('cenários: ' + (err && err.stack || err));
  } finally {
    out.done = true;
    scenRunning = false;
    refreshOk();
  }
  return out;
}

// ---------------------------------------------------------------- boot

const origError = console.error.bind(console);
console.error = (...a) => { T.errors.push(a.map(String).join(' ')); origError(...a); };
const origWarn = console.warn.bind(console);
console.warn = (...a) => { T.warnings.push(a.map(String).join(' ')); origWarn(...a); };

Object.assign(T, {
  runAuto, goto, tapSquare, tapAt, reset, SEQ, runPickCheck, runScenarios, applyCombo, applyBoard, play,
  view: view3d,
  game: () => game,
  tapCount: () => tapCount,
  fx: fxLog,
});

async function boot() {
  await loadRegistry();
  if (reg) {
    // As the game: ns.sets / ns.boards published, Brinquedo ready before the mount.
    window.Xadrez = Object.assign(window.Xadrez || {}, { sets: reg.sets, boards: reg.boards });
    try { await reg.sets.load('brinquedo'); } catch (err) { T.errors.push(String(err)); }
  }
  view3d.onFx((e) => { fxLog.push({ t: Math.round(now() - T00), ...e }); });
  try {
    await view3d.mount($('c'));
  } catch (err) {
    msg('falha ao montar a vista: ' + (err && err.message || err));
    T.errors.push(String(err && err.stack || err));
    return;
  }
  setInsets();
  window.addEventListener('resize', setInsets);
  view3d.onTap(handleTap);
  view3d.onViewChange((info) => {
    viewInfo = info;
    $('bView').textContent = 'VISÃO: ' + PRESET_LABEL[info.preset] + (info.custom ? '*' : '');
    updateHud();
  });
  view3d.setOrientation(orientation);
  reset();
  msg(null);
  T.booted = true;
  refreshOk();
  updateHud();
  setInterval(() => { refreshOk(); updateHud(); }, 250);
  if (/[?&]pickcheck\b/.test(location.search)) runPickCheck();
  if (/[?&]cenarios\b/.test(location.search)) runScenarios();
  else if (/[?&]auto\b/.test(location.search)) runAuto();
  else if (orientation === game.turn()) view3d.playTurnPulse(game.turn());
}
boot();
