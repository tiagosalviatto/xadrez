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
// Console / automation: window.__viewTest = {ok, errors, warnings, booted,
//   auto, runAuto(opts), goto(ply), tapSquare(sq), tapAt(x, y), view, game(),
//   pickCheck}.

import { view3d } from '../src/view/view3d.js?v=f1b';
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

async function play(uci, { skipAfterMs = -1 } = {}) {
  const info = game.applyUci(uci);
  if (!info) { T.errors.push('lance recusado: ' + uci); return null; }
  selected = null;
  targets = [];
  lastMove = { from: info.from, to: info.to };
  lastSan = info.san;
  pushHighlights();
  updateStatus();
  animating++;
  const p = view3d.animateMove(info);
  if (skipAfterMs >= 0) setTimeout(() => view3d.skipAnimation(), skipAfterMs);
  const res = await p;
  animating--;
  if (res !== true) T.errors.push(`animateMove(${uci}) resolveu ${res}`);
  const problems = animating ? [] : compareWithRules('após ' + uci);
  if (!animating && !autoRunning && !game.result()) view3d.playTurnPulse(game.turn());
  return { uci, san: info.san, info, problems };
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
  T.ok = T.booted && T.errors.length === 0 && (!T.auto || (T.auto.done && T.auto.ok));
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

// ---------------------------------------------------------------- boot

const origError = console.error.bind(console);
console.error = (...a) => { T.errors.push(a.map(String).join(' ')); origError(...a); };
const origWarn = console.warn.bind(console);
console.warn = (...a) => { T.warnings.push(a.map(String).join(' ')); origWarn(...a); };

Object.assign(T, {
  runAuto, goto, tapSquare, tapAt, reset, SEQ, runPickCheck,
  view: view3d,
  game: () => game,
  tapCount: () => tapCount,
});

async function boot() {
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
  if (/[?&]auto\b/.test(location.search)) runAuto();
  else if (orientation === game.turn()) view3d.playTurnPulse(game.turn());
}
boot();
