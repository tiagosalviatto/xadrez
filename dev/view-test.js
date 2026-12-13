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
// F4: MOVIMENTO (setReducedMotion null / true / false), PRÉ-AQUECER
// (prewarmAll), DPR and prewarm state in the HUD. runScenarios() also runs
// the F4 scenarios (runF4): ceremony after prewarmAll on a cold mount (and
// without waiting), adaptive DPR with synthetic and with really slow frames,
// reduced motion switched live, setSpeed(0.5) on every animation, memory
// after 20 set / board swaps; the worst long task of a ceremony comes from a
// PerformanceObserver('longtask').
//
// Console / automation: window.__viewTest = {ok, errors, warnings, booted,
//   auto, runAuto(opts), goto(ply), tapSquare(sq), tapAt(x, y), view, game(),
//   pickCheck, scenarios, runScenarios(opts), applyCombo(i), fx (events)}.

import * as THREE from 'three';
import { view3d } from '../src/view/view3d.js?v=f4c';
import { Chess } from '../vendor/chess-1.4.0.js';
import '../src/sets/manifest.js?v=f4c';   // window.Xadrez.setManifest: set names for ?sets=

const T = window.__viewTest;
const $ = (id) => document.getElementById(id);

// Long tasks (Chrome): the worst main-thread block inside a time window.
const longTasks = [];
try {
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) longTasks.push([e.startTime, e.duration]);
    if (longTasks.length > 600) longTasks.splice(0, 200);
  }).observe({ type: 'longtask', buffered: true });
} catch (err) { /* not Chrome */ }
const worstTask = (t0, t1) => Math.round(Math.max(0, ...longTasks.filter(([st, d]) => st + d >= t0 && st <= t1).map(([, d]) => d)));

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
  const di = view3d._debug.dprInfo();
  lines.push(`DPR ${di.dpr} (teto ${di.cap}${di.fixed ? ', fixo ?dpr' : ''}${di.done ? ', parado' : ''}, média ${di.ema} ms) · pré-aquecido ${view3d.isWarm() ? 'sim' : 'não'} · movimento reduzido ${view3d.isReducedMotion() ? 'sim' : 'não'} (${view3d._debug.reducedOverride === null ? 'sistema' : 'app'}) · velocidade ${view3d.getSpeed()}`);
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
  const times = { t0: Math.round(t0 - T00) };   // F4: same clock as the fx log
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
const RED_LABEL = { null: 'SISTEMA', true: 'REDUZIDO', false: 'NORMAL' };
$('bRed').addEventListener('click', () => {
  const cur = view3d._debug.reducedOverride;
  const next = cur === null ? true : cur === true ? false : null;
  view3d.setReducedMotion(next);
  $('bRed').textContent = 'MOVIMENTO: ' + RED_LABEL[String(next)];
  updateHud();
});
$('bWarm').addEventListener('click', () => {
  const t0 = performance.now();
  view3d.prewarmAll().then((ok) => {
    msg(`prewarmAll: ${ok} em ${Math.round(performance.now() - t0)} ms`);
    setTimeout(() => msg(null), 2500);
    updateHud();
  });
});
$('bSpeed').addEventListener('click', () => {
  const k = view3d._debug.speed === 1 ? 0.5 : 1;
  view3d.setSpeed(k);
  $('bSpeed').textContent = 'RÁPIDA: ' + (k === 1 ? 'NÃO' : 'SIM');
});

// ---------------------------------------------------------------- sets and boards (F3)

// The three combos the scenarios use by index: 0 = set A alone (ready at
// once, the mount default), 1 = set B alone, 2 = mixed (B white, A black).
// Default A = brinquedo, B = classico (as F3). F5: ?sets=a,b runs every
// scenario with two other sets of the manifest (a new set: ?sets=brinquedo,novo
// or ?sets=novo,classico), with no edit here.
const SETS_Q = (/[?&]sets=([a-z0-9_,-]+)/.exec(location.search) || [])[1];
const [SET_A, SET_B] = SETS_Q && SETS_Q.split(',').length === 2 ? SETS_Q.split(',') : ['brinquedo', 'classico'];
const labelOf = (id) => {
  const m = ((window.Xadrez || {}).setManifest || []).find((d) => d.id === id);
  return m ? m.name : id.toUpperCase();
};
const COMBOS = [
  { label: labelOf(SET_A), w: SET_A, b: SET_A },
  { label: labelOf(SET_B), w: SET_B, b: SET_B },
  { label: 'MISTO', w: SET_B, b: SET_A },
];
let combo = 0;
let boardId = 'madeira';
let reg = null;            // src/sets/registry.js (other front) when present
const setCache = {};

async function loadRegistry() {
  try {
    reg = await import('../src/sets/registry.js?v=f4c');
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
    const m = await import('../src/sets/brinquedo.js?v=f4c');
    s = { motion: 'elastico', ...m.createBrinquedoSet(THREE) };   // motion: as src/sets/manifest.js
  } else {
    try {
      const m = await import('../src/sets/classico.js?v=f4c');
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
  if (r) r.base = base;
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

async function runScenarios({ combos = [0, 1, 2], restMs = 1200, f4 = true } = {}) {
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
          // (skipAt counts from play()'s start, the events from `base` a few
          // ms earlier: on the software-GL bench that gap reached 24 ms.)
          const at = (r.times.skipAt != null ? r.times.skipAt : 120) + Math.max(0, (r.times.t0 || 0) - (r.base || 0));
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

    if (f4) await runF4(out);

    reset();
    await settle(300);
    // At rest: no frame at all. First wait for the last frame already asked
    // for (a software-GL frame can take > 1 s) to come and go.
    const stats = view3d._debug.stage.stats;
    for (let i = 0, f = -1; i < 40; i++) { if (stats.frames === f) break; f = stats.frames; await sleep(700); }
    await view3d.prewarmAll();   // a pending idle prewarm is a one-off, not "rendering at rest"
    await quiet();
    const wf0 = view3d._debug.warmFrames;
    view3d._debug.perfStart();
    await sleep(restMs);
    out.rest = view3d._debug.perfStop();
    out.rest.warmFrames = view3d._debug.warmFrames - wf0;
    if (out.rest.frames !== 0 || out.rest.warmFrames !== 0) out.rows.push({ name: 'repouso', combo: '-', problems: [`${out.rest.frames} quadros (+${out.rest.warmFrames} de prewarm) em ${restMs} ms parado`] });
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

// ---------------------------------------------------------------- F4 scenarios

const progs = () => view3d._debug.programs();

// No frame asked for and none drawn for 400 ms (the software GL of the
// headless bench can hold a requested rAF for a second or more).
async function quiet(maxMs = 15000) {
  const st = view3d._debug.stage;
  const t0 = now();
  let f = st.stats.frames, since = now();
  while (now() - t0 < maxMs) {
    await sleep(100);
    if (st.rafPending || st.stats.frames !== f || view3d._debug.busy()) { f = st.stats.frames; since = now(); continue; }
    if (now() - since >= 400) return true;
  }
  return false;
}

async function remount() {
  view3d.dispose();
  await view3d.mount($('c'));
  setInsets();
  view3d.setOrientation(orientation);
  reset();
}

// Samples snapshot anomalies of one square while an animation plays.
function sampleSquare(sq, re) {
  const seen = new Set();
  const id = setInterval(() => {
    for (const a of view3d._debug.snapshot().anomalies) if (a.startsWith(sq + ':') && re.test(a)) seen.add(a);
  }, 10);
  return () => { clearInterval(id); return Array.from(seen); };
}

async function runF4(out) {
  const D = view3d._debug;
  const row = (name, combo = '-') => { const r = { name, combo, problems: [] }; out.rows.push(r); return r; };
  const lastPlan = () => D.planned().slice(-1)[0];

  // 1) Ceremony on a cold page after prewarmAll (what the UI does, with a cap).
  {
    const r = row('F4 prewarm · cerimônia depois do prewarmAll', 'MISTO');
    await applyCombo(2);
    if (reg) await applyBoard('marmore');
    await remount();
    const tW = now();
    const ok = await Promise.race([view3d.prewarmAll(), sleep(20000).then(() => 'teto')]);
    const warmMs = Math.round(now() - tW);
    const wl = D.warmLog().filter((e) => e.at >= tW - 5000).map((e) => `${e.phase} ${e.what} ${e.ms}ms`).join(', ');
    await settle(100);
    const p0 = progs();
    const log0 = D.warmLog().length;
    D.perfStart();
    const t0 = now();
    const done = await view3d.playAssembly();
    const t1 = now();
    const pf = D.perfStop();
    const p1 = progs();
    const sync = D.warmLog().slice(log0).filter((e) => e.why === 'cerimônia');
    r.times = { warmMs, total: Math.round(t1 - t0) };
    r.perf = pf;
    r.events = `prewarmAll=${ok} em ${warmMs} ms; programas ${p0}->${p1}; maior tarefa longa na cerimônia ${worstTask(t0, t1)} ms; intervalo máx ${pf.interval.max} ms em ${pf.frames} quadros; prewarm: ${wl}`;
    r.longTask = worstTask(t0, t1);
    if (ok !== true) r.problems.push('prewarmAll não terminou: ' + ok);
    if (done !== true) r.problems.push('cerimônia resolveu ' + done);
    if (p1 > p0) r.problems.push(`compilou ${p1 - p0} programa(s) durante a cerimônia`);
    if (sync.length) r.problems.push('a cerimônia ainda pré-aqueceu na hora');
    if (!view3d.isWarm()) r.problems.push('isWarm() falso depois da cerimônia');
  }
  // 2) Cold, no wait: the ceremony warms synchronously BEFORE its first frame.
  {
    const r = row('F4 prewarm · cerimônia fria sem esperar', 'MISTO');
    await remount();
    const t0 = now();
    const p = view3d.playAssembly();
    const tCall = now();
    const p0 = progs();
    const done = await p;
    const t1 = now();
    const p1 = progs();
    const sync = D.warmLog().filter((e) => e.why === 'cerimônia').slice(-1)[0];
    r.times = { call: Math.round(tCall - t0), total: Math.round(t1 - t0) };
    r.planned = D.planned().slice(-1);
    r.events = `pausa antes da cerimônia ${Math.round(tCall - t0)} ms (prewarm síncrono ${sync ? sync.ms : '-'} ms); programas ${p0}->${p1}; maior tarefa longa depois da pausa ${worstTask(tCall + 1, t1)} ms`;
    r.longTask = worstTask(tCall + 1, t1);
    if (done !== true) r.problems.push('cerimônia resolveu ' + done);
    if (p1 > p0) r.problems.push(`compilou ${p1 - p0} programa(s) depois do primeiro quadro`);
    if (!sync) r.problems.push('não houve prewarm síncrono (já estava quente?)');
  }
  if (reg) await applyBoard('madeira');
  await applyCombo(0);
  reset();
  await settle();

  // 3) Adaptive DPR, logic only (synthetic frame times, nothing rendered).
  {
    const r = row('F4 DPR · lógica (quadros sintéticos)');
    const dev = window.devicePixelRatio || 1;
    const fill = (n, v) => Array(n).fill(v);
    const info = () => D.dprInfo();
    // Slow frames one by one until the level changes (the frames after a
    // step are the confirmation window, fed separately).
    const feedUntilStep = (ms) => { const d0 = view3d.getDpr(); for (let i = 0; i < 200 && view3d.getDpr() === d0; i++) D.dprFeed([ms]); };
    if (dev < 1.5) {
      r.events = 'aparelho com DPR ' + dev + ': nada a reduzir';
    } else {
      const top = Math.min(dev, 2);
      const lvl = (v) => Math.min(dev, v);
      const steps = [];
      // F4b: frame time that depends on the level (a GPU that a lower DPR helps).
      const feedRule = (n, f) => { for (let i = 0; i < n; i++) D.dprFeed([f(view3d.getDpr())]); };
      D.dprReset(2);
      D.dprFeed(fill(80, 16));
      steps.push('16 ms: ' + view3d.getDpr());
      if (view3d.getDpr() !== top) r.problems.push('baixou com 16 ms');
      feedUntilStep(30);
      steps.push('30 ms: ' + view3d.getDpr() + ' (média ' + info().steps.slice(-1)[0].ema + ' ms)');
      if (view3d.getDpr() !== lvl(1.5)) r.problems.push('não baixou para 1,5 com 30 ms');
      D.dprFeed(fill(40, 30));
      steps.push('sem ganho: ' + view3d.getDpr() + ' parado=' + info().done + ' salvo=' + info().saved);
      if (!info().done || info().saved !== null) r.problems.push('sem ganho mas salvou ou continuou');
      if (view3d.getDpr() !== top) r.problems.push('sem ganho e não voltou ao DPR anterior');
      D.dprFeed(fill(100, 40));
      if (view3d.getDpr() !== top) r.problems.push('baixou de novo depois de parar');
      // Helped: kept for the session, saved only after the probe (old level
      // slow again in a later animation) and the reconfirmation.
      D.dprReset(2);
      feedRule(80, (d) => (d > 1.6 ? 30 : 14));
      steps.push('com ganho: ' + view3d.getDpr() + ' salvo=' + info().saved);
      if (view3d.getDpr() !== lvl(1.5)) r.problems.push('com ganho não ficou em 1,5');
      if (info().saved !== null) r.problems.push('gravou sem confirmação sustentada');
      D.dprFeed([{ gap: 5000 }]);
      feedRule(80, (d) => (d > 1.6 ? 30 : 14));
      steps.push('confirmado: ' + view3d.getDpr() + ' salvo=' + info().saved);
      if (info().saved !== '1.5') r.problems.push('lentidão sustentada não salvou 1.5 (' + info().saved + ')');
      D.dprFeed(fill(120, 8));
      if (view3d.getDpr() !== lvl(1.5)) r.problems.push('subiu no meio da partida');
      if (dev > 1.25) {
        feedRule(80, (d) => (d > 1.3 ? 30 : 12));
        D.dprFeed([{ gap: 5000 }]);
        feedRule(80, (d) => (d > 1.3 ? 30 : 12));
        steps.push('segundo degrau: ' + view3d.getDpr() + ' salvo=' + info().saved);
        if (view3d.getDpr() !== 1.25 || info().saved !== '1.25') r.problems.push('segundo degrau errado');
      }
      // A passing slowdown: the step looks like it helped, the probe finds
      // the old level fast again -> back to it, nothing saved.
      D.dprReset(2);
      feedUntilStep(30);
      D.dprFeed(fill(40, 14));
      D.dprFeed([{ gap: 5000 }]);
      D.dprFeed(fill(40, 14));
      steps.push('passageira: ' + view3d.getDpr() + ' salvo=' + info().saved);
      if (view3d.getDpr() !== top || info().saved !== null) r.problems.push('lentidão passageira ficou baixa ou foi gravada');
      // iPhone Low Power Mode: rAF at 30 fps, idle frames -> one trial, no
      // gain, undone at once, nothing saved, no more trials this session.
      D.dprReset(2);
      D.dprFeed(Array.from({ length: 300 }, () => ({ iv: 33.33, work: 2 })));
      steps.push('30 fps ociosos: ' + view3d.getDpr() + ' parado=' + info().done + ' salvo=' + info().saved);
      if (view3d.getDpr() !== top || info().saved !== null || !info().done || info().steps.length > 1) r.problems.push('30 fps constantes (Pouco Consumo) ficaram baixos, gravaram ou continuaram tentando');
      D.dprReset(2);
      D.dprFeed([...fill(30, 16), 2500, ...fill(40, 16)]);
      steps.push('um engasgo de 2,5 s: ' + view3d.getDpr());
      if (view3d.getDpr() !== top) r.problems.push('um engasgo isolado baixou o DPR');
      r.events = steps.join(' · ');
      D.dprReset(2);
    }
  }
  // 4) Adaptive DPR with really slow frames (busy work in every animated frame).
  {
    const r = row('F4 DPR · quadros lentos simulados', 'BRINQUEDO');
    const dev = window.devicePixelRatio || 1;
    D.dprReset(2);
    const cv = $('c');
    const b0 = [cv.width, cv.height];
    D.slowFrames((d) => (d > 1.6 ? 45 : 0));
    reset();
    let n = 0;
    for (const uci of SEQ.slice(0, 10)) {
      if (view3d.getDpr() < Math.min(dev, 2)) break;
      await play(uci);
      n++;
    }
    D.slowFrames(null);
    await settle();
    await quiet();
    const di = D.dprInfo();
    const rc = cv.getBoundingClientRect();
    r.events = `DPR ${Math.min(dev, 2)} -> ${di.dpr} depois de ${n} lances; buffer ${b0.join('x')} -> ${cv.width}x${cv.height}; passos ${JSON.stringify(di.steps)}; salvo ${di.saved}`;
    if (dev >= 1.5 && !(di.dpr < Math.min(dev, 2))) r.problems.push('não baixou com quadros de 45 ms');
    if (Math.abs(cv.width - Math.floor(rc.width * di.dpr)) > 1) r.problems.push(`buffer ${cv.width} != ${Math.floor(rc.width * di.dpr)}`);
    const sn = D.snapshot();
    if (sn.anomalies.length) r.problems.push(...sn.anomalies);
    const f0 = D.stage.stats.frames;
    await sleep(1000);
    if (D.stage.stats.frames !== f0) r.problems.push('quadros em repouso depois de baixar o DPR');
    D.dprReset(2);
    reset();
    await settle();
  }
  // 5) Reduced motion, switched live.
  {
    const r = row('F4 movimento reduzido · ao vivo', 'BRINQUEDO');
    await applyCombo(0);
    const ev = [];
    view3d.setReducedMotion(true);
    if (!view3d.isReducedMotion()) r.problems.push('setReducedMotion(true) não ligou');
    // capture = slide + fade, no confetti
    reset(['e2e4', 'd7d5']);
    await settle();
    let st = { maxParticles: 0 };
    let stop = sampleParticles(st);
    const cap = await play('e4d5');
    await settle();
    stop();
    const capPlan = lastPlan();
    ev.push(`captura ${capPlan} ms, ${st.maxParticles} partículas`);
    if (!cap || !(capPlan <= 320)) r.problems.push('captura reduzida planejada ' + capPlan + ' ms');
    if (st.maxParticles) r.problems.push('partículas no modo reduzido: ' + st.maxParticles);
    // check = static highlight: the king never moves (and in normal mode it does)
    const kingMoves = async () => {
      reset(['e2e4', 'f7f6']);
      await settle();
      const end = sampleSquare('e8', /inclinada|escala|deslocada|altura/);
      await play('d1h5');
      await settle();
      return end();
    };
    const still = await kingMoves();
    ev.push('xeque: rei ' + (still.length ? 'mexeu ' + still.join(',') : 'parado'));
    if (still.length) r.problems.push('rei mexeu no xeque reduzido: ' + still.join(', '));
    // mate: the king is shown lying down, no particles
    reset(['f2f3', 'e7e5', 'g2g4']);
    await settle();
    st = { maxParticles: 0 };
    stop = sampleParticles(st);
    await play('d8h4');
    await settle();
    stop();
    if (D.snapshot().mate !== 'e1') r.problems.push('mate reduzido sem o rei deitado');
    if (st.maxParticles) r.problems.push('partículas no mate reduzido');
    ev.push(`mate ${lastPlan()} ms, ${st.maxParticles} partículas`);
    // ceremony = 200 ms fade; turn pulse = one glow, no wave
    reset();
    await settle();
    await view3d.playAssembly();
    const asmPlan = lastPlan();
    if (!(asmPlan <= 200)) r.problems.push('cerimônia reduzida ' + asmPlan + ' ms');
    await view3d.playTurnPulse('w');
    const pulsePlan = D.pulsePlanned().slice(-1)[0];
    ev.push(`cerimônia ${asmPlan} ms, pulso ${pulsePlan} ms`);
    // live: normal again, the same check moves the king (proves the sampler)
    view3d.setReducedMotion(false);
    const moved = await kingMoves();
    ev.push('normal: rei ' + (moved.length ? 'mexeu' : 'parado'));
    if (!moved.length) r.problems.push('no modo normal o rei não mexeu (amostrador cego?)');
    // switched to reduced in the middle of a move: lands at once, clean
    reset(['e2e4', 'd7d5']);
    await settle();
    const t0 = now();
    const pm = play('e4d5', { during: [{ at: 100, fn: () => view3d.setReducedMotion(true) }] });
    const res = await pm;
    const took = Math.round(now() - t0);
    await settle();
    ev.push(`trocado no meio do lance: terminou em ${took} ms`);
    if (!res || res.results.some((x) => x !== true)) r.problems.push('lance trocado no meio: promessa != true');
    const sn = D.snapshot();
    if (sn.anomalies.length) r.problems.push(...sn.anomalies);
    view3d.setReducedMotion(null);
    const sys = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (view3d.isReducedMotion() !== sys) r.problems.push('setReducedMotion(null) não voltou ao sistema');
    r.events = ev.join(' · ');
  }
  // 6) setSpeed(0.5): every animation half as long; callable at any moment.
  {
    const r = row('F4 velocidade 0,5', 'CLÁSSICO');
    await applyCombo(1);
    const ev = [];
    const measure = async (k) => {
      view3d.setSpeed(k);
      const o = {};
      reset(['e2e4', 'd7d5']); await settle(); await play('e4d5'); await settle(); o.capture = lastPlan();
      reset(['e2e4', 'f7f6']); await settle(); await play('d1h5'); await settle(); o.check = D.planned().slice(-2);
      reset(['f2f3', 'e7e5', 'g2g4']); await settle(); await play('d8h4'); await settle(); o.mate = D.planned().slice(-2);
      reset(); await settle(); await view3d.playAssembly(); o.ceremony = lastPlan();
      await view3d.playTurnPulse('w'); o.pulse = D.pulsePlanned().slice(-1)[0];
      return o;
    };
    const n1 = await measure(1);
    const n05 = await measure(0.5);
    const half = (a, b) => Math.abs(b - a / 2) <= 2;
    ev.push(`captura ${n1.capture}->${n05.capture}`, `lance+xeque ${n1.check}->${n05.check}`, `lance+mate ${n1.mate}->${n05.mate}`, `cerimônia ${n1.ceremony}->${n05.ceremony}`, `pulso ${n1.pulse}->${n05.pulse}`);
    if (!half(n1.capture, n05.capture)) r.problems.push('captura não caiu pela metade');
    for (let i = 0; i < 2; i++) {
      if (!half(n1.check[i], n05.check[i])) r.problems.push('xeque não caiu pela metade');
      if (!half(n1.mate[i], n05.mate[i])) r.problems.push('mate não caiu pela metade');
    }
    if (!half(n1.ceremony, n05.ceremony)) r.problems.push('cerimônia não caiu pela metade');
    if (!half(n1.pulse, n05.pulse)) r.problems.push('pulso SUA VEZ não caiu pela metade');
    // in the middle of a move: no error, this move keeps its speed, the next one is fast
    view3d.setSpeed(1);
    reset(['e2e4', 'd7d5']);
    await settle();
    const res = await play('e4d5', { during: [{ at: 100, fn: () => view3d.setSpeed(0.5) }] });
    await settle();
    const p1 = lastPlan();
    await play('e7e6');
    await settle();
    const p2 = lastPlan();
    ev.push(`trocada no meio: este ${p1}, o próximo ${p2}`);
    if (!res || res.results.some((x) => x !== true)) r.problems.push('trocar no meio: promessa != true');
    if (!(p2 < p1)) r.problems.push('o lance seguinte não ficou rápido');
    // a speed chosen before (re)mount holds for every animator, the pulse too
    view3d.setSpeed(0.5);
    await remount();
    await settle();
    reset(['e2e4', 'd7d5']); await settle(); await play('e4d5'); await settle();
    const rmCap = lastPlan();
    await view3d.playTurnPulse('w');
    const rmPulse = D.pulsePlanned().slice(-1)[0];
    ev.push(`depois de remontar: captura ${rmCap}, pulso ${rmPulse}`);
    if (!half(n1.capture, rmCap)) r.problems.push('remontado: captura perdeu a velocidade 0,5');
    if (!half(n1.pulse, rmPulse)) r.problems.push('remontado: pulso SUA VEZ perdeu a velocidade 0,5');
    view3d.setSpeed(1);
    const sn = D.snapshot();
    if (sn.anomalies.length) r.problems.push(...sn.anomalies);
    r.events = ev.join(' · ');
  }
  // 7) Memory: 20 set / board swaps (lobby carousel), nothing grows.
  {
    const r = row('F4 memória · 20 trocas de set e tabuleiro');
    const snap = () => ({ ...D.memory(), clones: D.tintClones(), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null });
    // Compared in the SAME state: i = 4 and 16 (Clássico + Mármore), 7 and 19
    // (Clássico + Madeira).
    const m = {};
    for (let i = 0; i < 20; i++) {
      await applyCombo(i % 3);
      if (reg) await applyBoard(i % 4 < 2 ? 'marmore' : 'madeira');
      reset();
      await view3d.prewarmAll();
      await settle(30);
      // Snapshot only at rest: on the software-GL bench the first frame of a
      // rebuilt board can come 0.5-1 s late (GPU process busy), and before it
      // its programs / texture are not counted yet (a timing artefact, not a leak).
      if ([4, 7, 16, 19].includes(i)) { await quiet(); m[i] = snap(); }
    }
    r.events = `5ª/17ª troca: ${JSON.stringify(m[4])} / ${JSON.stringify(m[16])} · 8ª/20ª: ${JSON.stringify(m[7])} / ${JSON.stringify(m[19])}`;
    for (const [a, b] of [[4, 16], [7, 19]]) {
      for (const k of ['geometries', 'textures', 'programs', 'clones']) {
        if (m[b][k] > m[a][k]) r.problems.push(`${k} cresceu ${m[a][k]} -> ${m[b][k]} (troca ${a + 1} -> ${b + 1})`);
      }
    }
    if (reg) await applyBoard('madeira');
    await applyCombo(0);
    reset();
    await settle();
  }
}

// ---------------------------------------------------------------- boot

const origError = console.error.bind(console);
console.error = (...a) => { T.errors.push(a.map(String).join(' ')); origError(...a); };
const origWarn = console.warn.bind(console);
console.warn = (...a) => { T.warnings.push(a.map(String).join(' ')); origWarn(...a); };

Object.assign(T, {
  runAuto, goto, tapSquare, tapAt, reset, SEQ, runPickCheck, runScenarios, applyCombo, applyBoard, play, runF4,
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
    try { await reg.sets.load(SET_A); } catch (err) { T.errors.push(String(err)); }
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
  // As the UI before the ceremony: let the idle prewarm finish first (its
  // GPU work would otherwise delay the first frames of the sequence).
  if (/[?&](cenarios|auto)\b/.test(location.search)) await Promise.race([view3d.prewarmAll(), sleep(20000)]);
  if (/[?&]cenarios\b/.test(location.search)) runScenarios();
  else if (/[?&]auto\b/.test(location.search)) runAuto();
  else if (orientation === game.turn()) view3d.playTurnPulse(game.turn());
}
boot();
