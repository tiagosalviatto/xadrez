// analista-core.js — the professor's (Oscar's) fact analyzer and phrase
// catalog (docs/plano-professor.md 3.3 / 3.4 / 3.5).
//
// Pure ES module: no DOM, no Node API. The same file runs in the analyst
// module Worker (src/professor/analista.js), in Node (tools/bancada-professor.mjs,
// tools/prep-aberturas.mjs) and in dev/professor-test.html.
// chess.js is imported by relative path: import maps do not apply inside a
// Worker (plan 2.2), and the vendored file name is already immutable.
//
// ---- API (what the runtime calls) -------------------------------------------------
//
//   analisar(entrada, opcoes?) -> {
//     lance: { de, para, promo, san, uci, sanEn, peca, captura },   // san in Portuguese (Cf3, Dxh7#, O-O)
//     fatos: [{ tipo, peso, confirmado, dados }],                    // of the chosen move, highest peso first
//     texto: { titulo, frase, id },     // titulo = the move in words ("Cavalo para f3"), frase <= 200 chars
//     escolha: { indice, trocou, perdaCp, candidatos },              // which MultiPV line was chosen and why
//     linha: { plies, ganho, mate }
//   }
//
//   entrada = {
//     moves: [uci...]   the WHOLE game so far, from the initial position (never just a FEN:
//                       the last move tells a recapture from a free piece, lesson 1 of P0)
//     pvs:  [{ lance, cp | mate, pv: [uci...] }]   up to 3 engine lines, best first (MultiPV)
//     cor:  'w' | 'b'   the side asking; must be the side to move (default: it is)
//     ply:  number      optional, not used (the position comes from moves; a
//                       different ply convention in the caller can never break a hint)
//     ultimaFrase       optional: the last phrase shown in this game (text or texto.id); the
//                       same template is not used twice in a row
//     fen               optional, tests and benches only: start position instead of the
//                       initial one. With fen and no moves the previous move is unknown
//                       and captures that even the material are treated as recaptures.
//   }
//
//   carregarAberturas(json)      installs assets/professor/aberturas-v1.json (already parsed).
//   prepararAberturas(url?)      fetch + carregarAberturas, once; returns a Promise<boolean>.
//                                Inside a Worker it starts by itself when the module loads.
//   Without the book, analisar() still works: the opening facts are just absent.
//
// opcoes: { indice } analyzes that MultiPV line only (the detector bench uses it);
//         without it the move is CHOSEN (see escolherLance). Also ligados, plyLinha, ganhoMin...
//
// ---- The rules --------------------------------------------------------------------
//
// THE rule (plan 3.3): a fact only becomes a phrase when the code checked it.
// Tactical facts need the engine line: the first CONFIG.plyLinha half-moves of
// the pv are replayed with chess.js, pending captures at the end are resolved
// by a tiny capture-only search, and the material won (pawn = 1) must reach
// CONFIG.ganhoMin, or the line must mate. Facts the line does not confirm are
// kept with confirmado: false and peso CONFIG.pesoNaoConfirmado, and NEVER
// become a phrase (lesson 2 of P0).
//
// Text = 1 main phrase (the confirmed fact with the highest peso, plan 3.4)
// + at most 1 complement (unico-lance, abertura, alternativas, in this order),
// only if the whole fits in CONFIG.maxFrase characters.

import { Chess } from '../../vendor/chess-1.4.0.js';

// -- Values and settings --------------------------------------------------------

// Material values (plan 3.3). The king has no material value; for "worth more
// than" comparisons valorCmp() puts it above everything.
export const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const VALOR_REI = 100;
export const valorCmp = (tipo) => (tipo === 'k' ? VALOR_REI : VALOR[tipo]);

// Score used for a mate inside the line (far above any material swing).
export const MATE = 1000;

export const CONFIG = {
  plyLinha: 6,          // half-moves of the pv replayed (the suggested move included)
  ganhoMin: 2,          // material won on the line that confirms a tactic
  qsProf: 4,            // depth of the capture-only search at the end of the line
  lancesAlvo: 3,        // fork: the line must take a target within this many of our moves
  pesoNaoConfirmado: 5, // peso of a fact the line did not confirm (never a phrase)
  janelaCp: 30,         // move choice: alternatives within this many cp of the best
  unicoCp: 150,         // complement 'unico-lance': best - 2nd >= this
  unicoSegundoMax: 300, // ...but not when the 2nd still wins by this much (cp): "the others lose" would be false
  unicoMelhorMin: -500, // ...nor when even the best loses by this much: every line is lost, the gap is noise
  alternativasMin: -300, // complement 'alternativas' only while the move itself is not losing ("also good" would be false)
  alternativasCp: 30,   // complement 'alternativas': best - 2nd <= this
  lanceMaxAbertura: 10, // desenvolvimento / centro: up to this full-move number
  maxFrase: 200,        // characters of the whole phrase (main + complement)
  pesoConcreto: 56,     // facts below this (principles, plain trades) give way to 'preciso' under unico-lance
  notaPrincipio: 300,   // roque / desenvolvimento / centro only count while |score| < this (cp)
  // Detector switches (plan 5.1: below 80 % precision a detector stays off).
  ligados: {
    'peca-pendurada': true,
    garfo: true,
    cravada: true
  }
};

// The facts of plan 3.3, in the priority order of plan 3.4 (peso = priority:
// higher wins). detectar: null = not implemented (P2). tatico: true = never
// reported for a move that mates (the mate is the lesson).
// fraco: true = a fact that describes the move but does not explain it; it
// never justifies choosing a MultiPV line other than the first.
// Departures from the plan's table, on purpose:
//  - 'resistir', 'forcado', 'sai-do-xeque', 'retomada', 'ganha-peao' and
//    'ganha-material' are new: without them the honest phrase in those
//    positions was the generic one, which then claimed "no tactic here".
//  - 'defende-mate' (P2 in the plan) is in, for mate-in-1 threats only: it is
//    cheap and stops the generic phrase from hiding a forced defense.
//  - Plan rank 10 is "abertura + desenvolvimento/centro": desenvolvimento and
//    centro come first (they teach), the opening name rides as the complement.
//  - 'troca-favoravel' splits in 'ganha' (takes a piece worth more, peso 60)
//    and 'troca' (same value: peso 41, fraco).
//  - 'desfaz-cravada' (62) and 'ataque-peao' (48) are new: the real-game bench
//    showed ...Bd7 against Qa4/Bb5 and e4-e5 against Nf6 explained only as
//    "develops a piece" / "takes the center", true but not the reason.
//  - 'abertura' in the mode "the game leaves the book" weighs 40 (below a trade).
//  - roque / desenvolvimento / centro need |score| < CONFIG.notaPrincipio, and
//    under 'unico-lance' every fact below CONFIG.pesoConcreto gives way to the
//    'preciso' phrase (see principioVale and redigir).
export const FATOS = [
  { tipo: 'mate', peso: 100, detectar: detectarMate },
  { tipo: 'forcado', peso: 98, detectar: detectarForcado },
  { tipo: 'resistir', peso: 97, detectar: detectarResistir },
  { tipo: 'defende-mate', peso: 95, detectar: detectarDefendeMate },
  { tipo: 'xeque-duplo', peso: 90, detectar: null },
  { tipo: 'garfo', peso: 85, tatico: true, detectar: detectarGarfo },
  { tipo: 'espeto', peso: 84, tatico: true, detectar: null },
  { tipo: 'ataque-descoberto', peso: 83, tatico: true, detectar: null },
  { tipo: 'cravada', peso: 82, tatico: true, detectar: detectarCravada },
  { tipo: 'peca-pendurada', peso: 75, tatico: true, detectar: detectarPecaPendurada },
  { tipo: 'sai-do-xeque', peso: 72, detectar: detectarSaiDoXeque },
  { tipo: 'salva-peca', peso: 70, detectar: detectarSalvaPeca },
  { tipo: 'promocao', peso: 65, detectar: detectarPromocao },
  { tipo: 'desfaz-cravada', peso: 62, detectar: detectarDesfazCravada },
  { tipo: 'troca-favoravel', peso: 60, detectar: detectarTrocaFavoravel },
  { tipo: 'retomada', peso: 58, detectar: detectarRetomada },
  { tipo: 'ganha-peao', peso: 57, detectar: detectarGanhaPeao },
  { tipo: 'ganha-material', peso: 56, detectar: detectarGanhaMaterial },
  { tipo: 'roque', peso: 50, detectar: detectarRoque },
  { tipo: 'ataque-peao', peso: 48, detectar: detectarAtaquePeao },
  { tipo: 'desenvolvimento', peso: 47, detectar: detectarDesenvolvimento },
  { tipo: 'centro', peso: 46, detectar: detectarCentro },
  { tipo: 'abertura', peso: 45, detectar: detectarAbertura },
  { tipo: 'troca', peso: 41, fraco: true, detectar: detectarTroca },
  { tipo: 'coluna-aberta', peso: 40, detectar: null },
  { tipo: 'rei-ativo', peso: 39, detectar: null },
  // Complements (plan 3.4): never the main phrase, need MultiPV.
  { tipo: 'unico-lance', peso: 0, complemento: true, detectar: detectarUnicoLance },
  { tipo: 'alternativas', peso: 0, complemento: true, detectar: detectarAlternativas }
];
const FATO_POR_TIPO = Object.fromEntries(FATOS.map((f) => [f.tipo, f]));

// -- Small board helpers ----------------------------------------------------------

export const outra = (cor) => (cor === 'w' ? 'b' : 'w');

const COLUNAS = 'abcdefgh';
const casaDe = (c, f) => COLUNAS[c] + (f + 1);
const colFil = (casa) => [casa.charCodeAt(0) - 97, casa.charCodeAt(1) - 49];
const dentro = (c, f) => c >= 0 && c < 8 && f >= 0 && f < 8;

const DIR_B = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const DIR_T = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRECOES = { b: DIR_B, r: DIR_T, q: DIR_B.concat(DIR_T) };

// Plays a UCI move ("e2e4", "e7e8q"); returns the chess.js verbose move or null.
export function jogarUci(chess, uci) {
  if (typeof uci !== 'string' || uci.length < 4) return null;
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  } catch (e) {
    return null; // chess.js 1.x throws on an illegal move
  }
}

// Every piece on the board: [{ casa, cor, tipo }].
function pecas(chess) {
  const out = [];
  const tab = chess.board();
  for (const linha of tab) for (const p of linha) if (p) out.push({ casa: p.square, cor: p.color, tipo: p.type });
  return out;
}

// -- Material -----------------------------------------------------------------------

export function material(chess) {
  const m = { w: 0, b: 0 };
  for (const linha of chess.board()) for (const p of linha) if (p) m[p.color] += VALOR[p.type];
  return m;
}

// Material balance from cor's point of view.
export function saldo(chess, cor) {
  const m = material(chess);
  return m[cor] - m[outra(cor)];
}

// Capture-only search (quiescence) with stand-pat, alpha-beta, depth-limited.
// Returns the material balance from the side to move's point of view once the
// pending captures are resolved. Used at the end of the replayed line so a line
// cut in the middle of an exchange does not count a piece that is about to be
// taken back.
//
// A side in check may not "stand pat" (keep the material as it is): it must
// answer the check, so every legal evasion is searched. Without this, a line
// cut right after a capture WITH check counted the checking side's loss as
// never happening (verifier, real-game position 0MwQw before the puzzle: Rf1
// "pin" confirmed with ganho 2 while the line nets 0 after ...Nxf4+ Rxf4 Qxf4).
//
// Speed (P1): chess.js's public moves({verbose}) builds a Move object per move,
// with its SAN (which tests check AND mate by generating the replies) and two
// FENs; in this search that cost up to ~250 ms per line. So the search runs on
// chess.js 1.4.0's internal _moves / _makeMove / _undoMove (the vendored file
// is pinned by its name), with the material kept incrementally. Same moves, same
// order, same result as the public version below, which stays as the fallback
// if a future chess.js drops the internals (and is what the tests compare to).
const INTERNO = typeof Chess.prototype._moves === 'function' &&
  typeof Chess.prototype._makeMove === 'function' && typeof Chess.prototype._undoMove === 'function';
const ganhoInterno = (m) => (m.captured ? VALOR[m.captured] : 0) + (m.promotion ? VALOR[m.promotion] - 1 : 0);

function quiescenciaInterna(chess, alfa, beta, prof, parado) {
  if (prof <= 0) return parado;
  const legais = chess._moves({ legal: true });
  const xeque = chess.inCheck();
  if (legais.length === 0) return xeque ? -MATE : parado;
  if (xeque) {
    let melhor = -Infinity;
    for (const m of legais.sort((a, b) => ganhoBruto(b) - ganhoBruto(a))) {
      chess._makeMove(m);
      const v = -quiescenciaInterna(chess, -beta, -alfa, prof - 1, -(parado + ganhoInterno(m)));
      chess._undoMove();
      if (v > melhor) melhor = v;
      if (v >= beta) return v;
      if (v > alfa) alfa = v;
    }
    return melhor;
  }
  if (parado >= beta) return parado;
  if (parado > alfa) alfa = parado;
  const capturas = legais.filter((m) => m.captured || m.promotion)
    .sort((a, b) => ganhoBruto(b) - ganhoBruto(a));
  for (const m of capturas) {
    chess._makeMove(m);
    const v = -quiescenciaInterna(chess, -beta, -alfa, prof - 1, -(parado + ganhoInterno(m)));
    chess._undoMove();
    if (v >= beta) return v;
    if (v > alfa) alfa = v;
  }
  return alfa;
}

export function quiescencia(chess, alfa, beta, prof, publica) {
  if (INTERNO && !publica) return quiescenciaInterna(chess, alfa, beta, prof, saldo(chess, chess.turn()));
  const parado = saldo(chess, chess.turn());
  if (prof <= 0) return parado;
  const legais = chess.moves({ verbose: true });
  if (legais.length === 0) return chess.inCheck() ? -MATE : parado;
  if (chess.inCheck()) {
    let melhor = -Infinity;
    for (const m of legais.sort((a, b) => ganhoBruto(b) - ganhoBruto(a))) {
      chess.move(m);
      const v = -quiescencia(chess, -beta, -alfa, prof - 1, true);
      chess.undo();
      if (v > melhor) melhor = v;
      if (v >= beta) return v;
      if (v > alfa) alfa = v;
    }
    return melhor;
  }
  if (parado >= beta) return parado;
  if (parado > alfa) alfa = parado;
  // Most valuable victim first, then least valuable attacker.
  const capturas = legais.filter((m) => m.captured || m.promotion)
    .sort((a, b) => ganhoBruto(b) - ganhoBruto(a));
  for (const m of capturas) {
    chess.move(m);
    const v = -quiescencia(chess, -beta, -alfa, prof - 1, true);
    chess.undo();
    if (v >= beta) return v;
    if (v > alfa) alfa = v;
  }
  return alfa;
}
const ganhoBruto = (m) => (m.captured ? VALOR[m.captured] * 10 : 0) + (m.promotion ? 80 : 0) - VALOR[m.piece];

// Replays the first n half-moves of a line (pv[0] = the suggested move) from
// fen, then resolves pending captures. ganho = material won by cor, pawn = 1
// (MATE if the line mates for cor, -MATE if against).
export function repetirLinha(fen, cor, pv, n, qsProf) {
  const chess = new Chess(fen);
  const inicial = saldo(chess, cor);
  const plies = [];
  let mate = null;
  for (const uci of (pv || []).slice(0, n)) {
    const m = jogarUci(chess, uci);
    if (!m) break; // a broken line is cut where it breaks
    plies.push(m);
    if (chess.isCheckmate()) { mate = m.color; break; }
  }
  let ganho;
  if (mate) {
    ganho = mate === cor ? MATE : -MATE;
  } else {
    const v = quiescencia(chess, -Infinity, Infinity, qsProf === undefined ? CONFIG.qsProf : qsProf);
    ganho = (chess.turn() === cor ? v : -v) - inicial;
  }
  return { plies, mate, ganho, fenFinal: chess.fen() };
}

// -- Attack and defense helpers ------------------------------------------------------

// Is the piece on casa defended by its own side (cor)? Counts x-ray defense
// through an enemy slider (as the Lichess puzzle tagger does): a defender
// standing behind the rook that attacks the square still defends it.
export function defendida(chess, casa, cor) {
  if (chess.attackers(casa, cor).length) return true;
  for (const a of chess.attackers(casa, outra(cor))) {
    const p = chess.get(a);
    if (p && (p.type === 'b' || p.type === 'r' || p.type === 'q')) {
      const copia = new Chess(chess.fen(), { skipValidation: true });
      copia.remove(a);
      if (copia.attackers(casa, cor).length) return true;
    }
  }
  return false;
}

// After our move (the opponent to move), is our piece on casa simply lost?
// True when the opponent has a LEGAL capture there and the piece is either
// undefended or can be taken by something cheaper. Legal moves, not raw
// attacks: a pinned attacker, or one busy answering a check, cannot take.
function casaRuim(ctx, casa) {
  const p = ctx.depois.get(casa);
  if (!p) return true;
  const capturas = ctx.legaisDepois().filter((m) => m.to === casa);
  if (!capturas.length) return false;
  if (!defendida(ctx.depois, casa, p.color)) return true;
  return capturas.some((m) => valorCmp(m.piece) < valorCmp(p.type));
}

// Follows a set of the opponent's pieces along the line (they may move away)
// and returns our first capture of one of them, within our next `maxLances`
// moves after the suggested one; null if none.
function capturaDeAlvo(plies, casas, cor, maxLances) {
  const vivas = new Set(casas);
  let nossos = 0;
  for (let i = 1; i < plies.length; i++) {
    const m = plies[i];
    if (m.color === cor) {
      nossos++;
      if (nossos > maxLances) break;
      if (m.captured && vivas.has(m.to)) return { ply: i, casa: m.to, peca: m.captured };
    } else if (vivas.has(m.from)) {
      vivas.delete(m.from);
      vivas.add(m.to);
    }
  }
  return null;
}

// -- Input -----------------------------------------------------------------------

// Normalizes the input: plays the game moves, checks whose turn it is, and
// makes every pv start with its own move.
export function lerEntrada(entrada) {
  const e = entrada || {};
  const jogo = e.fen ? new Chess(e.fen) : new Chess();
  let anterior = null;
  const moves = Array.isArray(e.moves) ? e.moves : [];
  for (const uci of moves) {
    const m = jogarUci(jogo, uci);
    if (!m) throw new Error('lance inválido na partida: ' + uci);
    anterior = m;
  }
  const cor = e.cor || jogo.turn();
  if (cor !== jogo.turn()) throw new Error('não é a vez de ' + cor);
  const pvs = [];
  for (const p of e.pvs || []) {
    if (!p || typeof p.lance !== 'string') continue;
    // The same move twice (an engine reader that mixed depths): keep the first.
    if (pvs.some((x) => x.lance === p.lance)) continue;
    const pv = Array.isArray(p.pv) ? p.pv.slice() : [];
    if (pv[0] !== p.lance) pv.unshift(p.lance);
    const linha = { lance: p.lance, pv };
    if (typeof p.mate === 'number') linha.mate = p.mate;
    else if (typeof p.cp === 'number') linha.cp = p.cp;
    // The engine reader may complete the list with a shallower exact line or put
    // a bound ('aproximado') first: their scores are not comparable to the others.
    if (typeof p.prof === 'number') linha.prof = p.prof;
    if (p.aproximado) linha.aproximado = true;
    pvs.push(linha);
  }
  return {
    fen: jogo.fen(),
    cor,
    anterior,
    // fen given and no moves: the previous move is unknown (benches only; the
    // runtime always sends the whole game).
    semHistorico: !!e.fen && !moves.length,
    // The opening book only makes sense for a game from the initial position.
    moves: e.fen ? null : moves.slice(),
    pvs,
    ultimaFrase: typeof e.ultimaFrase === 'string' ? e.ultimaFrase : ''
  };
}

// Score of a line on one scale: mate in n (ours) = 10000 - n, being mated in
// n = -10000 + n, else cp. null when the line has no score.
export function nota(pv) {
  if (!pv) return null;
  if (typeof pv.mate === 'number') return pv.mate > 0 ? 10000 - pv.mate : -10000 - pv.mate;
  if (typeof pv.cp === 'number') return pv.cp;
  return null;
}

// The position with the other side to move ("null move"), to ask "what would
// the opponent do if it were his turn?". null when the side to move is in
// check (the question makes no sense then).
function trocarVez(chess) {
  if (chess.inCheck()) return null;
  const f = chess.fen().split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  try {
    return new Chess(f.join(' '), { skipValidation: true });
  } catch (e) {
    return null;
  }
}

// Everything the detectors share, computed once per analysed line.
function montarContexto(ent, indice, cfg, comum) {
  const pv = ent.pvs[indice];
  if (!pv) throw new Error('sem linha do motor no índice ' + indice);
  const antes = comum.antes;
  const depois = new Chess(ent.fen);
  const lance = jogarUci(depois, pv.lance);
  if (!lance) throw new Error('lance do motor ilegal: ' + pv.lance);
  const linha = repetirLinha(ent.fen, ent.cor, pv.pv, cfg.plyLinha, cfg.qsProf);
  let legais = null;
  return {
    ent,
    indice,
    cor: ent.cor,
    adv: outra(ent.cor),
    anterior: ent.anterior,
    antes,
    depois,
    lance,
    pv,
    linha,
    cfg,
    comum,
    legaisDepois: () => legais || (legais = depois.moves({ verbose: true }))
  };
}

// What does not depend on the line: the position before the move and the
// "null move" questions (pieces in danger, mate threat), computed lazily once
// for all the MultiPV candidates.
function montarComum(ent) {
  const antes = new Chess(ent.fen);
  const c = { antes, _nulo: undefined, _perigo: undefined, _ameaca: undefined, _legais: undefined, _livro: undefined };
  c.legaisAntes = () => c._legais || (c._legais = antes.moves({ verbose: true }));
  c.nuloLegais = () => {
    if (c._nulo === undefined) {
      const n = trocarVez(antes);
      c._nulo = n ? n.moves({ verbose: true }) : null;
    }
    return c._nulo;
  };
  // Our pieces (not pawns) the opponent could win if it were his move: a legal
  // capture of an undefended piece, or by something cheaper. Map casa -> tipo.
  c.perigo = () => {
    if (c._perigo !== undefined) return c._perigo;
    const caps = c.nuloLegais();
    const out = new Map();
    if (caps) {
      for (const m of caps) {
        if (!m.captured || m.captured === 'p' || m.captured === 'k') continue;
        if (out.has(m.to)) continue;
        if (valorCmp(m.piece) < VALOR[m.captured] || !defendida(antes, m.to, ent.cor)) out.set(m.to, m.captured);
      }
    }
    return (c._perigo = out);
  };
  // A mate in 1 the opponent threatens (SAN ends with '#'), or null.
  c.ameacaMate = () => {
    if (c._ameaca !== undefined) return c._ameaca;
    const l = c.nuloLegais();
    return (c._ameaca = (l && l.find((m) => m.san.endsWith('#'))) || null);
  };
  c.livro = () => (c._livro === undefined ? (c._livro = livroDaPartida(ent)) : c._livro);
  return c;
}

// Common confirmation (plan 3.3): the line mates for us, or wins >= ganhoMin.
function linhaConfirma(ctx) {
  return ctx.linha.mate === ctx.cor || ctx.linha.ganho >= ctx.cfg.ganhoMin;
}

// -- Detector: peça pendurada --------------------------------------------------------
//
// The suggested move captures a piece (not a pawn) that had no defender
// (x-ray defense counts, see defendida). A recapture is a trade, not a free
// piece: if the opponent's last move took something on this same square worth
// at least as much as what we take back, it is not a hanging piece.
// Confirmation: the line wins >= ganhoMin (or mates).
//
// Plan 3.3 also counted "a piece worth more than the capturer" (BxQ with the
// queen defended). The bench (5.1) showed 0 of 15 such cases carry the Lichess
// hangingPiece theme: it is a real material win, but not a "hanging" piece, and
// the phrase would lie ("estava sem defesa"). That case belongs to
// 'troca-favoravel' (P1), so it is left out here.
function detectarPecaPendurada(ctx) {
  const { antes, lance, adv, anterior } = ctx;
  if (!lance.captured || lance.captured === 'p') return null;
  if (defendida(antes, lance.to, adv)) return null;
  if (anterior && anterior.to === lance.to && anterior.captured &&
      VALOR[anterior.captured] >= VALOR[lance.captured]) return null;
  // No history (benches only): a capture that evens the material after a
  // capture is probably a recapture (P0 lesson 1).
  if (ctx.ent.semHistorico && ehRetomada(ctx)) return null;
  return {
    confirmado: linhaConfirma(ctx),
    dados: {
      peca: lance.captured,
      casa: lance.to,
      por: lance.piece,
      ganho: ctx.linha.ganho
    }
  };
}

// -- Detector: garfo ------------------------------------------------------------------
//
// The piece that moved attacks >= 2 enemy pieces (pawns do not count), each of
// them the king, or worth more than the attacker, or undefended and not able
// to hit back at the attacker. The attacker must not simply be lost on its
// square (casaRuim). King moves and castling are left out (as Lichess does).
// Confirmation: the line takes one of the targets within CONFIG.lancesAlvo of
// our moves and the line wins >= ganhoMin. Plan 3.3 also
// accepted "the line wins >= 2" with no link to the targets; the bench showed
// that lets an unrelated gain (a discovered attack behind the knight) confirm
// a fork, so the capture of a target is required. A line that mates does not
// confirm it either: then the reason is the mate (its own fact, priority 1),
// and "fork" would be the wrong lesson (bench: Qh6+ ... Qxg7#).
function detectarGarfo(ctx) {
  const { depois, lance, cor, adv } = ctx;
  const tipo = lance.promotion || lance.piece;
  if (tipo === 'k') return null;
  if (casaRuim(ctx, lance.to)) return null;
  const vAtacante = valorCmp(tipo);
  const contraAtacam = depois.attackers(lance.to, adv);
  const alvos = [];
  for (const p of pecas(depois)) {
    if (p.cor !== adv || p.tipo === 'p') continue;
    if (!depois.attackers(p.casa, cor).includes(lance.to)) continue;
    const vale = p.tipo === 'k' || valorCmp(p.tipo) > vAtacante ||
      (!defendida(depois, p.casa, adv) && !contraAtacam.includes(p.casa));
    if (vale) alvos.push({ casa: p.casa, peca: p.tipo });
  }
  if (alvos.length < 2) return null;
  const captura = capturaDeAlvo(ctx.linha.plies, alvos.map((a) => a.casa), cor, ctx.cfg.lancesAlvo);
  const confirmado = !ctx.linha.mate && !!captura && ctx.linha.ganho >= ctx.cfg.ganhoMin;
  return {
    confirmado,
    dados: {
      peca: tipo,
      casa: lance.to,
      alvos,
      xeque: depois.inCheck(),
      ganho: ctx.linha.ganho,
      capturouAlvo: captura
    }
  };
}

// -- Detector: cravada -------------------------------------------------------------------
//
// After the move, one of our sliders (B, R, Q) sees along a line an enemy piece
// P1 (not the king, not a pawn) and, right behind it, an enemy piece P2 worth
// more than P1, or the king. The pin must be CREATED by this move (the moved
// piece, or a line it opened): pins that already existed before are ignored.
// Discarded when the pin does not bind: P1 can slide along the line and take
// the pinner for free or for a fair trade, or the pinner is simply lost.
// Confirmation: the line takes P1 or P2 (followed if they move) within
// CONFIG.lancesAlvo of our moves, AND wins >= ganhoMin beyond what the move
// itself captured. A mating line does not confirm it (same reason as the
// fork: the mate is the lesson). Plan 3.3 accepted "wins >= 2" or "P1
// attacked more than defended"; the bench showed both confirm pins that are a
// side effect of taking a hanging piece (Qxb3 also "pins" Bb4 to the queen),
// and the pin then outranks the real reason (priority 4 vs 5).

// Every pin of cor's sliders on the board: [{ atacante, tipoAtacante, p1, tipoP1, p2, tipoP2, diagonal }].
export function cravadas(chess, cor) {
  const out = [];
  const adv = outra(cor);
  for (const s of pecas(chess)) {
    if (s.cor !== cor || !DIRECOES[s.tipo]) continue;
    const [c0, f0] = colFil(s.casa);
    for (const [dc, df] of DIRECOES[s.tipo]) {
      let c = c0 + dc, f = f0 + df;
      let p1 = null;
      while (dentro(c, f)) {
        const casa = casaDe(c, f);
        const p = chess.get(casa);
        if (p) {
          if (p.color !== adv) break;
          if (!p1) {
            p1 = { casa, tipo: p.type };
          } else {
            if (p1.tipo !== 'k' && p1.tipo !== 'p' && (p.type === 'k' || valorCmp(p.type) > valorCmp(p1.tipo))) {
              out.push({
                atacante: s.casa, tipoAtacante: s.tipo,
                p1: p1.casa, tipoP1: p1.tipo,
                p2: casa, tipoP2: p.type,
                diagonal: dc !== 0 && df !== 0
              });
            }
            break;
          }
        }
        c += dc; f += df;
      }
    }
  }
  return out;
}

function detectarCravada(ctx) {
  const { antes, depois, cor, adv } = ctx;
  const velhas = new Set(cravadas(antes, cor).map((k) => k.p1 + k.p2));
  const novas = cravadas(depois, cor).filter((k) => !velhas.has(k.p1 + k.p2));
  const validas = [];
  for (const k of novas) {
    // Can P1 slide along the pin line (and so take the pinner)?
    const desliza = k.tipoP1 === 'q' || k.tipoP1 === (k.diagonal ? 'b' : 'r');
    if (desliza) {
      const pinnerDefendido = defendida(depois, k.atacante, cor);
      if (!pinnerDefendido || valorCmp(k.tipoP1) <= valorCmp(k.tipoAtacante)) continue;
    }
    // A relative pin to a DEFENDED piece worth no more than the pinner does not
    // bind: if P1 steps away, pinner x P2 is an even (or losing) trade.
    // (Verifier, bench 08uBQ: Qxb4+ "pins" Bc4 to Qd4 guarded by Rd1; the real
    // reason is the hanging knight, and the pin outranked it.)
    if (k.tipoP2 !== 'k' && valorCmp(k.tipoP2) <= valorCmp(k.tipoAtacante) && defendida(depois, k.p2, adv)) continue;
    if (casaRuim(ctx, k.atacante)) continue;
    validas.push(k);
  }
  if (!validas.length) return null;
  // Prefer the pin to the king, then the most valuable P2.
  validas.sort((a, b) => valorCmp(b.tipoP2) - valorCmp(a.tipoP2));
  const k = validas[0];
  const atacantesP1 = depois.attackers(k.p1, cor).length;
  const defensoresP1 = depois.attackers(k.p1, adv).length;
  const captura = capturaDeAlvo(ctx.linha.plies, [k.p1, k.p2], cor, ctx.cfg.lancesAlvo);
  const tomadoPeloLance = ctx.lance.captured ? VALOR[ctx.lance.captured] : 0;
  const ganhoDaCravada = ctx.linha.ganho - tomadoPeloLance;
  const confirmado = !ctx.linha.mate && !!captura && ganhoDaCravada >= ctx.cfg.ganhoMin;
  return {
    confirmado,
    dados: {
      atacante: k.atacante,
      peca: k.tipoAtacante,
      cravada: { casa: k.p1, peca: k.tipoP1 },
      atras: { casa: k.p2, peca: k.tipoP2 },
      absoluta: k.tipoP2 === 'k',
      atacantesP1,
      defensoresP1,
      ganho: ctx.linha.ganho,
      ganhoDaCravada,
      capturouAlvo: captura
    }
  };
}

// -- Recapture -----------------------------------------------------------------------
//
// 'sim' when the opponent's last move captured on the square we now capture on
// (a trade being completed). With no history (benches only), 'provavel' when
// the last move was a capture or a pawn move (half-move clock 0) and our
// capture brings the material from behind back to exactly even. false otherwise.
function ehRetomada(ctx) {
  const { lance, anterior, antes, cor, ent } = ctx;
  if (!lance.captured) return false;
  // Taking back MORE than the opponent took there (his queen took a defended
  // pawn: Dxd5?? Cxd5) is not "completing a trade": it wins material, and
  // 'troca-favoravel' / 'peca-pendurada' must explain it (content review).
  if (anterior) return anterior.to === lance.to && !!anterior.captured && VALOR[lance.captured] <= VALOR[anterior.captured] ? 'sim' : false;
  if (!ent.semHistorico) return false;
  const relogio = ent.fen.split(' ')[4];
  const s = saldo(antes, cor);
  return relogio === '0' && s < 0 && s + VALOR[lance.captured] === 0 ? 'provavel' : false;
}

// -- Detectors added in P1 -----------------------------------------------------------
// Each one returns null (the fact does not apply) or { confirmado, dados }.
// confirmado: false keeps the fact for the record but it never becomes a phrase.

function detectarMate(ctx) {
  const n = ctx.pv.mate;
  if (typeof n !== 'number' || n <= 0) return null;
  // Mate in 1 is checked on the board; longer mates trust the engine's own score.
  return { confirmado: n > 1 || ctx.depois.isCheckmate(), dados: { n } };
}

function detectarResistir(ctx) {
  const n = ctx.pv.mate;
  if (typeof n !== 'number' || n >= 0) return null;
  return { confirmado: true, dados: { n: -n } };
}

function detectarForcado(ctx) {
  return ctx.comum.legaisAntes().length === 1 ? { confirmado: true, dados: {} } : null;
}

// The opponent threatens mate in 1 (if it were his move) and after our move he
// no longer has it. A move that gives check is left out: the check only
// postpones the threat.
function detectarDefendeMate(ctx) {
  const ameaca = ctx.comum.ameacaMate();
  if (!ameaca) return null;
  if (ctx.depois.inCheck()) return null;
  if (ctx.legaisDepois().some((m) => m.san.endsWith('#'))) return null;
  return { confirmado: true, dados: { ameaca: sanPt(ameaca.san).replace(/#$/, ''), casa: ameaca.to } };
}

function casaDoRei(chess, cor) {
  for (const p of pecas(chess)) if (p.tipo === 'k' && p.cor === cor) return p.casa;
  return null;
}

function detectarSaiDoXeque(ctx) {
  const { antes, lance, cor, adv } = ctx;
  if (!antes.inCheck()) return null;
  const atacantes = antes.attackers(casaDoRei(antes, cor), adv);
  let modo = 'bloqueia';
  if (lance.piece === 'k') modo = 'rei';
  else if (lance.captured && atacantes.includes(lance.to)) modo = 'toma';
  return { confirmado: true, dados: { modo, atacantes } };
}

// One of our pieces (not a pawn) was in danger before the move (see
// montarComum.perigo) and is not after it. Confirmation: the line does not lose
// material (ganho >= -1).
function detectarSalvaPeca(ctx) {
  const { antes, depois, lance, cor } = ctx;
  if (antes.inCheck()) return null;
  const perigo = ctx.comum.perigo();
  if (!perigo.size) return null;
  const lista = [...perigo].sort((a, b) => VALOR[b[1]] - VALOR[a[1]]);
  for (const [casa, tipo] of lista) {
    const moveu = lance.from === casa;
    const nova = moveu ? lance.to : casa;
    const p = depois.get(nova);
    if (!p || p.color !== cor) continue;
    // A check only postpones the capture of a piece that stayed: not "saved"
    // (bench: Bxf7+ "saves" Bg5 while the point is ...Rf8 Bxd8).
    if (!moveu && depois.inCheck()) continue;
    if (casaRuim(ctx, nova)) continue;
    let modo = 'outro';
    if (moveu) modo = lance.captured ? 'fugiu-tomando' : 'fugiu';
    else if (lance.captured && ctx.comum.nuloLegais().some((m) => m.to === casa && m.from === lance.to)) modo = 'tomou';
    return { confirmado: ctx.linha.ganho >= -1, dados: { peca: tipo, casa, nova, modo, captura: lance.captured || null } };
  }
  return null;
}

// One of our pieces was pinned to our king or queen (an enemy slider, see
// cravadas()) and after the move it is not: the move blocks the line, takes
// the pinner, or moves the queen out of it. King moves and castling are left
// out (they have their own facts), and so is the pinned piece moving away.
// Confirmation: the pinned piece is not simply lost and the line keeps the material.
function detectarDesfazCravada(ctx) {
  const { antes, depois, lance, cor, adv } = ctx;
  if (lance.piece === 'k') return null;
  // Same "does it bind?" rule as detectarCravada: a pin to a defended piece
  // worth no more than the pinner (queen pinned by a queen) is not a pin.
  const velhas = cravadas(antes, adv).filter((k) => k.tipoP2 === 'k' ||
    (k.tipoP2 === 'q' && !(valorCmp(k.tipoP2) <= valorCmp(k.tipoAtacante) && defendida(antes, k.p2, cor))));
  if (!velhas.length) return null;
  const agora = new Set(cravadas(depois, adv).map((k) => k.p1 + k.p2));
  for (const k of velhas) {
    if (lance.from === k.p1) continue;
    const p2 = lance.from === k.p2 ? lance.to : k.p2;
    if (agora.has(k.p1 + p2)) continue;
    const p = depois.get(k.p1);
    if (!p || p.color !== cor) continue;
    return {
      confirmado: ctx.linha.ganho >= -1 && !casaRuim(ctx, k.p1),
      dados: { p1: k.tipoP1, casa: k.p1, p2: k.tipoP2, atacante: k.tipoAtacante, casaAtacante: k.atacante }
    };
  }
  return null;
}

// No enemy pawn ahead of casa on its file or the two next to it.
function passado(chess, casa, cor) {
  const [c, f] = colFil(casa);
  const adv = outra(cor);
  const passo = cor === 'w' ? 1 : -1;
  for (let cc = c - 1; cc <= c + 1; cc++) {
    if (cc < 0 || cc > 7) continue;
    for (let ff = f + passo; ff >= 0 && ff < 8; ff += passo) {
      const p = chess.get(casaDe(cc, ff));
      if (p && p.type === 'p' && p.color === adv) return false;
    }
  }
  return true;
}

function detectarPromocao(ctx) {
  const { lance, cor } = ctx;
  if (lance.promotion) {
    const seguro = !casaRuim(ctx, lance.to) || ctx.linha.ganho >= ctx.cfg.ganhoMin || ctx.linha.mate === cor;
    return { confirmado: seguro, dados: { modo: 'promove', promo: lance.promotion, casa: lance.to } };
  }
  if (lance.piece !== 'p') return null;
  const fil = +lance.to[1];
  const rel = cor === 'w' ? fil : 9 - fil;
  if (rel < 6 || !passado(ctx.depois, lance.to, cor)) return null;
  return { confirmado: !casaRuim(ctx, lance.to), dados: { modo: 'passado', casa: lance.to, passos: 8 - rel } };
}

// Takes a piece worth more than the one that takes (not a recapture, not a
// promotion). Confirmation: the line wins >= ganhoMin.
function detectarTrocaFavoravel(ctx) {
  const { lance, antes, adv } = ctx;
  if (!lance.captured || lance.promotion || lance.piece === 'k') return null;
  if (VALOR[lance.captured] <= VALOR[lance.piece]) return null;
  if (ehRetomada(ctx)) return null;
  return {
    confirmado: ctx.linha.ganho >= ctx.cfg.ganhoMin && ctx.linha.mate !== adv,
    dados: { peca: lance.piece, alvo: lance.captured, casa: lance.to, defendida: defendida(antes, lance.to, adv) }
  };
}

function detectarRetomada(ctx) {
  const r = ehRetomada(ctx);
  if (!r) return null;
  return { confirmado: true, dados: { alvo: ctx.lance.captured, casa: ctx.lance.to, provavel: r === 'provavel' } };
}

// Takes an undefended pawn (pieces are 'peca-pendurada'). Confirmation: the
// line wins at least the pawn.
function detectarGanhaPeao(ctx) {
  const { lance, antes, adv } = ctx;
  if (lance.captured !== 'p' || lance.flags.includes('e')) return null;
  if (ehRetomada(ctx)) return null;
  if (defendida(antes, lance.to, adv)) return null;
  return { confirmado: ctx.linha.ganho >= 1, dados: { casa: lance.to } };
}

// The line wins material (>= ganhoMin) and the engine agrees the position is
// good (>= +1 pawn): a combination the specific detectors did not name.
function detectarGanhaMaterial(ctx) {
  const n = nota(ctx.pv);
  if (ctx.linha.mate || ctx.linha.ganho < ctx.cfg.ganhoMin || n === null || n < 100) return null;
  return { confirmado: true, dados: { ganho: ctx.linha.ganho } };
}

// A principle (castle, develop, center) is the reason of the engine's move in
// a normal position. When the score is already lopsided (|score| >= 300 cp, or
// a mate), the move is almost always about something concrete the detectors do
// not name: then "it develops a piece" would be true but not the reason
// (bench: ...e5 "takes the center" at -7.4 while the point was the king's
// escape). Such facts stay unconfirmed and the text falls to the honest generic.
function principioVale(ctx) {
  const n = nota(ctx.pv);
  return n !== null && Math.abs(n) < ctx.cfg.notaPrincipio;
}

function detectarRoque(ctx) {
  const f = ctx.lance.flags;
  const lado = f.includes('k') ? 'pequeno' : f.includes('q') ? 'grande' : null;
  if (!lado) return null;
  return { confirmado: principioVale(ctx), dados: { lado } };
}

const lanceNumero = (chess) => +chess.fen().split(' ')[5];
const CASAS_INICIAIS = { w: { n: ['b1', 'g1'], b: ['c1', 'f1'] }, b: { n: ['b8', 'g8'], b: ['c8', 'f8'] } };
const CENTRO = ['d4', 'e4', 'd5', 'e5'];

// A pawn move that attacks an enemy piece (not a pawn, not the king): the piece
// usually has to move, and the pawn gains a tempo (e4-e5 against Nf6, a3
// against Bb4). Confirmation: the pawn is not simply lost, and the line does
// not lose material. A principle-level fact: it never beats a concrete one.
function detectarAtaquePeao(ctx) {
  const { lance, depois, cor, adv } = ctx;
  if (lance.piece !== 'p' || lance.captured || lance.promotion) return null;
  const [c, f] = colFil(lance.to);
  const fr = f + (cor === 'w' ? 1 : -1);
  const alvos = [];
  for (const dc of [-1, 1]) {
    if (!dentro(c + dc, fr)) continue;
    const casa = casaDe(c + dc, fr);
    const p = depois.get(casa);
    if (p && p.color === adv && p.type !== 'p' && p.type !== 'k') alvos.push({ casa, peca: p.type });
  }
  if (!alvos.length) return null;
  alvos.sort((a, b) => VALOR[b.peca] - VALOR[a.peca]);
  return {
    confirmado: !casaRuim(ctx, lance.to) && ctx.linha.ganho >= -1,
    dados: { alvo: alvos[0].peca, casa: alvos[0].casa, duplo: alvos.length > 1 }
  };
}

function detectarDesenvolvimento(ctx) {
  const { lance, cor, antes } = ctx;
  if (lanceNumero(antes) > ctx.cfg.lanceMaxAbertura) return null;
  if (lance.captured || (lance.piece !== 'n' && lance.piece !== 'b')) return null;
  if (!CASAS_INICIAIS[cor][lance.piece].includes(lance.from)) return null;
  return { confirmado: principioVale(ctx) && !casaRuim(ctx, lance.to), dados: { peca: lance.piece, casa: lance.to } };
}

function detectarCentro(ctx) {
  const { lance, cor, antes, depois } = ctx;
  if (lanceNumero(antes) > ctx.cfg.lanceMaxAbertura) return null;
  if (lance.captured || lance.flags.includes('k') || lance.flags.includes('q')) return null;
  if (lance.piece === 'p' && CENTRO.includes(lance.to)) {
    return { confirmado: principioVale(ctx) && !casaRuim(ctx, lance.to), dados: { modo: 'ocupa', casa: lance.to } };
  }
  let a = 0, d = 0;
  for (const c of CENTRO) { a += antes.attackers(c, cor).length; d += depois.attackers(c, cor).length; }
  if (d - a < 2) return null;
  return { confirmado: principioVale(ctx) && !casaRuim(ctx, lance.to), dados: { modo: 'vigia', ganho: d - a } };
}

function detectarAbertura(ctx) {
  if (!LIVRO) return null;
  const info = ctx.comum.livro();
  if (!info.dentro) return null;
  const i = LIVRO.pos.get(epd(ctx.depois));
  if (i !== undefined) {
    const idx = i >= 0 ? i : info.nome;
    if (idx < 0) return null;
    return { confirmado: true, dados: { modo: 'livro', nome: LIVRO.nomes[idx] } };
  }
  if (info.nome < 0) return null;
  // "The game leaves the book" describes, it does not explain: below a plain trade.
  return { confirmado: true, peso: 40, dados: { modo: 'saiu', nome: LIVRO.nomes[info.nome] } };
}

// A capture of a defended piece of the same value (not a recapture).
// Confirmation: the line does not lose material.
function detectarTroca(ctx) {
  const { lance, antes, cor, adv } = ctx;
  if (!lance.captured || lance.promotion || lance.piece === 'k') return null;
  if (VALOR[lance.captured] !== VALOR[lance.piece]) return null;
  if (ehRetomada(ctx)) return null;
  if (lance.flags.includes('e') || !defendida(antes, lance.to, adv)) return null;
  return {
    confirmado: ctx.linha.ganho >= -1,
    dados: { peca: lance.piece, alvo: lance.captured, casa: lance.to, aFrente: saldo(antes, cor) >= 1 }
  };
}

// Complements (only about the MultiPV).
function detectarUnicoLance(ctx) {
  const pvs = ctx.ent.pvs;
  if (ctx.indice !== 0 || pvs.length < 2) return null;
  const n0 = nota(pvs[0]), n1 = nota(pvs[1]);
  if (n0 === null || n1 === null) return null;
  const mateSo = pvs[0].mate > 0 && !(pvs[1].mate > 0);
  if (!mateSo && n0 - n1 < ctx.cfg.unicoCp) return null;
  // "The others lose a lot" is false when the 2nd line still wins comfortably
  // (content review: mate in 5 vs +16.9 called "the only move"), and noise when
  // every line is already lost (-21.8 vs -22.1 called "precise").
  // In a lost position the claim stays only when the best is the one move
  // that is not mated (the block that avoids mate while the others lose to it).
  const soEleEscapa = pvs[1].mate < 0 && !(pvs[0].mate < 0);
  if (n1 >= ctx.cfg.unicoSegundoMax || (n0 <= ctx.cfg.unicoMelhorMin && !soEleEscapa)) return null;
  return { confirmado: true, dados: { dif: n0 - n1 } };
}

function detectarAlternativas(ctx) {
  const pvs = ctx.ent.pvs;
  const n = nota(pvs[ctx.indice]);
  if (n === null) return null;
  // A mating move needs no "also good" (mate in 1 next to a mate in 4 read as
  // "worth almost the same"), and in a lost position "is also a good path" is false.
  if (pvs[ctx.indice].mate > 0 || n < ctx.cfg.alternativasMin) return null;
  for (let j = 0; j < pvs.length; j++) {
    if (j === ctx.indice) continue;
    const nj = nota(pvs[j]);
    if (nj === null || Math.abs(nj - n) > ctx.cfg.alternativasCp) continue;
    if (pvs[ctx.indice].mate > 0 && !(pvs[j].mate > 0)) continue;
    const m = ctx.comum.legaisAntes().find((x) => x.from + x.to + (x.promotion || '') === pvs[j].lance);
    if (m) return { confirmado: true, dados: { lance2: sanPt(m.san), indice: j } };
  }
  return null;
}

// -- Opening book --------------------------------------------------------------------
//
// assets/professor/aberturas-v1.json = { v, fonte, nomes: [[eco, nomePt, genero]], pos: { epd: i } }
// i >= 0: the position has that name; i = -1: on a book line, but unnamed.
// The key is epd() below, the SAME function the tool (tools/prep-aberturas.mjs)
// uses: placement, side to move, castling, and the en passant square only when
// an en passant capture is legal (chess.js 1.4 fen() already prints it only
// then, the same rule as the Lichess dist/ files).

let LIVRO = null;
let promessaLivro = null;

export function epd(chess) {
  return chess.fen().split(' ').slice(0, 4).join(' ');
}

export function carregarAberturas(dados) {
  if (!dados || !Array.isArray(dados.nomes) || !dados.pos || typeof dados.pos !== 'object') {
    throw new Error('aberturas: formato inválido');
  }
  LIVRO = { nomes: dados.nomes, pos: new Map(Object.entries(dados.pos)) };
  return LIVRO.pos.size;
}

export function aberturasCarregadas() {
  return !!LIVRO;
}

// fetch + carregarAberturas, once. Resolves true/false (never rejects: without
// the book the professor still works).
export function prepararAberturas(url) {
  if (LIVRO) return Promise.resolve(true);
  if (promessaLivro) return promessaLivro;
  if (typeof fetch !== 'function') return Promise.resolve(false);
  const alvo = url || new URL('../../assets/professor/aberturas-v1.json', import.meta.url).href;
  promessaLivro = fetch(alvo)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((d) => { carregarAberturas(d); return true; })
    .catch(() => { promessaLivro = null; return false; });
  return promessaLivro;
}

// Replays the game from the initial position: is every position so far on a
// book line (dentro), and the index of the last named one (nome, -1 if none).
function livroDaPartida(ent) {
  if (!LIVRO || !ent.moves) return { dentro: false, nome: -1 };
  const g = new Chess();
  let nome = -1;
  for (const uci of ent.moves) {
    jogarUci(g, uci);
    const i = LIVRO.pos.get(epd(g));
    if (i === undefined) return { dentro: false, nome };
    if (i >= 0) nome = i;
  }
  return { dentro: true, nome };
}

// Inside the analyst Worker the book starts loading as soon as the module does.
if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' &&
    self instanceof WorkerGlobalScope) { // eslint-disable-line no-undef
  prepararAberturas();
}

// -- Words: SAN in Portuguese and the move in full -----------------------------------

const LETRA_PT = { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' };

// chess.js SAN (English letters) -> Portuguese: Nf3 -> Cf3, Qxh7# -> Dxh7#,
// e8=Q -> e8=D, O-O stays.
export function sanPt(san) {
  return String(san).replace(/^[KQRBN]/, (c) => LETRA_PT[c]).replace(/=([QRBN])/, (m, c) => '=' + LETRA_PT[c]);
}

// Same words as the Palco "last move" line (src/ui.js, lastMoveHtml: NOME_PECA,
// ART, "moveu o cavalo para f3", "tomou o bispo em e4", "fez o roque pequeno",
// "promoveu um peão a dama em e8", "deu xeque"), as a title.
export const NOME_PECA = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
const FEMININO = { r: true, q: true };
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function formaPeca(forma, tipo) {
  const f = !!FEMININO[tipo];
  const nome = NOME_PECA[tipo];
  switch (forma.toLowerCase()) {
    case 'nome': return nome;
    case 'o': return (f ? 'a ' : 'o ') + nome;
    case 'um': return (f ? 'uma ' : 'um ') + nome;
    case 'seu': return (f ? 'sua ' : 'seu ') + nome;
    case 'do': return (f ? 'da ' : 'do ') + nome;
    case 'no': return (f ? 'na ' : 'no ') + nome;
    case 'pelo': return (f ? 'pela ' : 'pelo ') + nome;
    default: return null;
  }
}

export function lanceExtenso(m) {
  let t;
  if (m.flags.includes('k')) t = 'Roque pequeno';
  else if (m.flags.includes('q')) t = 'Roque grande';
  else if (m.promotion) {
    t = m.captured
      ? 'Peão toma ' + formaPeca('o', m.captured) + ' em ' + m.to + ' e vira ' + NOME_PECA[m.promotion]
      : 'Promoção a ' + NOME_PECA[m.promotion] + ' em ' + m.to;
  } else if (m.captured) {
    t = maiuscula(NOME_PECA[m.piece]) + ' toma ' + formaPeca('o', m.captured) + (m.flags.includes('e') ? ' en passant' : '') + ' em ' + m.to;
  } else {
    t = maiuscula(NOME_PECA[m.piece]) + ' para ' + m.to;
  }
  if (m.san.endsWith('#')) t += ', xeque-mate';
  else if (m.san.endsWith('+')) t += ', com xeque';
  return t;
}

// -- Phrase catalog (plan 3.5) -------------------------------------------------------
//
// Placeholders:
//   {lance} {lance2} {casa} {de} {n} ... plain values (see descrever()).
//   {FORMA_VAR} a piece variable in a grammatical form, with the article from the
//     piece type (peão, cavalo, bispo, rei: masculine; torre, dama: feminine):
//     FORMA = o | um | seu | do | no | pelo | nome; capitalized (O, Seu, Nome...)
//     capitalizes the result. VAR = peca, alvo, alvo1, alvo2, p1, p2, atacante, promo.
//     {o_peca} -> "o cavalo", {Seu_peca} -> "Sua torre", {pelo_alvo} -> "pela dama".
//   {g_VAR|masc|fem} picks by the gender of VAR (a piece, or the opening).
// Never a player's name (gender unknown): "o adversário", "as pretas".
// Rule: 1 main idea per phrase; the complement is a separate short sentence.
export const FRASES = {
  'mate.1': [
    'Xeque-mate! Com {lance}, o rei adversário não tem para onde fugir.',
    'Este lance dá mate: {lance}. Procure sempre os xeques primeiro.',
    '{lance} é xeque-mate: o rei está atacado e não há como escapar nem bloquear.'
  ],
  'mate.n': [
    'Há um mate em {n} começando com {lance}. Calcule as respostas do adversário até o fim.',
    'Existe um mate forçado em {n} lances. O primeiro passo é {lance}.',
    'Mate em {n}: tudo começa com {lance}, e o adversário não consegue escapar.'
  ],
  resistir: [
    'A posição está muito difícil: o adversário tem um mate forçado. {lance} resiste o máximo possível.',
    'Há um mate forçado contra você. Com {lance}, o mate demora o máximo possível, e o adversário ainda precisa encontrá-lo.',
    'Situação crítica: o adversário tem mate forçado. {lance} adia o mate o máximo que dá.'
  ],
  forcado: [
    'Só existe um lance possível aqui: {lance}.',
    'Lance forçado: {lance} é a única jogada legal.',
    'Não há escolha nesta posição: o único lance permitido é {lance}.'
  ],
  'defende-mate': [
    'Cuidado: o adversário ameaça mate com {ameaca}. {lance} fecha essa porta.',
    'Antes de atacar, defenda: {cor_adv} ameaçam {ameaca}, que seria mate. {lance} impede.',
    'Há uma ameaça de mate em {casa_ameaca}. {lance} é a defesa.'
  ],
  garfo: [
    'Garfo! Com {lance}, {o_peca} ataca {alvos} ao mesmo tempo. Não dá para salvar {os_dois}.',
    '{lance} ataca duas peças de uma vez: {o_alvo1} em {casa1} e {o_alvo2} em {casa2}. Uma delas vai cair.',
    'Ataque duplo: {o_peca} em {casa} mira {alvos}. O adversário só consegue salvar uma peça.'
  ],
  'garfo.xeque': [
    'Garfo! {lance} dá xeque e ataca {o_alvo} ao mesmo tempo. O adversário tem de cuidar do rei, e {o_alvo} cai.',
    'Com {lance}, {o_peca} ataca o rei e {o_alvo} de uma vez. Depois de resolver o xeque, o adversário perde {o_alvo}.',
    'Xeque com garfo: {lance} acerta o rei e {o_alvo} em {casa_alvo}. Primeiro o rei, depois a peça.'
  ],
  'cravada.absoluta': [
    '{lance} crava {o_p1} em {casa_p1}: {g_p1|ele|ela} não pode sair da linha, senão o rei ficaria em xeque.',
    'Cravada: depois de {lance}, {o_p1} em {casa_p1} não pode sair da linha, porque o rei está atrás.',
    '{O_atacante} prende {o_p1} na frente do rei ({lance}). Agora dá para atacar a peça presa com mais forças.'
  ],
  'cravada.relativa': [
    '{lance} prende {o_p1} na frente {do_p2}. Se {o_p1} sair da linha, {o_p2} fica na mira {do_atacante}.',
    'Cravada: com {lance}, {o_p1} em {casa_p1} fica na frente {do_p2}. Se {g_p1|ele|ela} sair, {o_p2} fica {g_p2|exposto|exposta}.',
    'Com {lance}, {o_atacante} mira {o_p1} e, atrás {g_p1|dele|dela}, {o_p2}. A peça da frente fica presa.'
  ],
  pendurada: [
    '{O_alvo} em {casa} ficou sem defesa. Pode tomar de graça: {lance}.',
    'Peça grátis: ninguém protege {o_alvo} em {casa}. {lance} ganha {um_alvo} {g_alvo|inteiro|inteira}.',
    '{lance} toma {o_alvo}, que estava sem proteção. Sempre confira se o adversário deixou alguma peça solta.'
  ],
  'xeque.rei': [
    'O rei está em xeque, e {casa} é a casa que o motor prefere para ele: {lance}.',
    'Xeque! A resposta que o motor prefere é levar o rei para {casa}: {lance}.',
    'Para fugir do xeque, {lance}. Das casas possíveis, é a que o motor prefere.'
  ],
  'xeque.bloqueia': [
    'Você está em xeque. {lance} coloca {o_peca} no caminho e bloqueia o ataque.',
    'Para sair do xeque, bloqueie: {lance} fecha a linha da peça que ataca o rei.',
    'Xeque! Em vez de mover o rei, {lance} tapa o xeque com {o_peca}.'
  ],
  'xeque.toma': [
    'Você está em xeque, e dá para tomar a peça que ataca: {lance}.',
    '{lance} resolve o xeque eliminando a peça que atacava o rei.',
    'Xeque! A melhor saída é capturar quem dá o xeque: {lance}.'
  ],
  'salva.fugiu': [
    '{Seu_peca} em {de} estava {g_peca|atacado e mal defendido|atacada e mal defendida}. {lance} tira {g_peca|ele|ela} do perigo.',
    'Cuidado com {seu_peca} em {de}: {g_peca|ele|ela} podia ser {g_peca|tomado|tomada}. Com {lance}, sai do ataque.',
    'Antes de atacar, salve o que está em perigo: {lance} tira {seu_peca} do ataque.'
  ],
  'salva.fugiu.toma': [
    '{Seu_peca} em {de} estava sob ataque. {lance} sai do perigo e ainda toma {o_alvo}.',
    'Cuidado com {seu_peca} em {de}: {g_peca|ele|ela} podia ser {g_peca|tomado|tomada}. {lance} foge tomando {o_alvo}.',
    'Antes de tudo, salve {seu_peca}: {lance} tira {g_peca|ele|ela} do ataque e leva {o_alvo} junto.'
  ],
  'salva.tomou': [
    '{Seu_peca} em {de} estava sob ataque. {lance} elimina a peça que atacava.',
    'A melhor defesa {do_peca} em {de} é tomar quem ameaça: {lance}.',
    '{lance} toma o atacante, e {seu_peca} em {de} fica a salvo.'
  ],
  'salva.outro': [
    '{Seu_peca} em {de} estava em perigo. {lance} resolve o problema.',
    'Primeiro a defesa: {seu_peca} em {de} estava sob ataque, e {lance} cuida disso.',
    '{lance} salva {seu_peca} em {de}, que podia ser {g_peca|tomado|tomada}.'
  ],
  'desfaz-cravada': [
    '{O_p1} em {casa_p1} estava {g_p1|cravado|cravada} na frente {do_p2}. {lance} desfaz a cravada.',
    'Peça cravada é peça presa: {lance} solta {o_p1} de {casa_p1}, que estava na mira {do_atacante}.',
    '{lance} tira a pressão da cravada sobre {o_p1} em {casa_p1}. Agora {g_p1|ele|ela} pode voltar a se mexer.'
  ],
  promocao: [
    '{lance}: o peão chega ao fim do tabuleiro e vira {um_promo}.',
    'Promoção! Com {lance}, o peão se transforma em {um_promo}.',
    '{lance} leva o peão até a última fileira, onde ele vira {um_promo}.'
  ],
  passado: [
    'Seu peão está livre: não há peões adversários na frente nem nas colunas vizinhas. {lance} deixa ele a {passos} de virar dama.',
    'Peão passado avançando: com {lance}, ele fica a {passos} da promoção.',
    '{lance} empurra o peão passado. Quanto mais perto da última fileira, mais trabalho ele dá ao adversário.'
  ],
  ganha: [
    '{lance} troca {o_peca} {pelo_alvo}. {Nome_alvo} vale {v_alvo}, {nome_peca} vale {v_peca}: troca a seu favor.',
    'Mesmo que o adversário retome, {lance} ganha material: {o_alvo} vale mais que {o_peca}.',
    '{lance} leva {o_alvo} com {o_peca}. Dar uma peça que vale menos por uma que vale mais é bom negócio.'
  ],
  retomada: [
    'O adversário acabou de tomar em {casa}. {lance} toma de volta e completa a troca.',
    'Troca em andamento: {lance} retoma em {casa}.',
    '{lance} devolve a captura em {casa}. Numa troca, não esqueça de retomar.'
  ],
  'retomada.provavel': [
    '{lance} toma {o_alvo} e deixa o material igual de novo.',
    'Com {lance}, o material volta a ficar equilibrado.',
    '{lance} recupera o material: depois da captura, as forças ficam iguais.'
  ],
  'ganha-peao': [
    'O peão em {casa} está sem defesa: {lance} ganha um peão.',
    'Peão de graça: ninguém protege o peão em {casa}, e {lance} o leva.',
    '{lance} toma um peão solto. Um peão a mais pode decidir o final.'
  ],
  'ganha-material': [
    '{lance} começa uma sequência que ganha material. Antes de jogar, calcule as respostas do adversário.',
    'Há uma combinação aqui: depois de {lance}, o adversário não consegue evitar perder material.',
    'Com {lance}, a melhor sequência para os dois lados termina com material a mais para você.'
  ],
  roque: [
    'Roque {lado}: o rei vai para um canto protegido e a torre entra no jogo. Dois ganhos num lance só.',
    '{lance} põe o rei em segurança e traz a torre para perto do centro.',
    'Rei seguro primeiro: com o roque ({lance}), o rei sai do meio do tabuleiro.'
  ],
  'ataque-peao': [
    '{lance} ataca {o_alvo} com um peão. Peça atacada por peão costuma ter de sair, e você ganha tempo.',
    'Com {lance}, o peão ameaça {o_alvo} em {casa_alvo}. O adversário vai ter de cuidar da peça.',
    '{lance} expulsa {o_alvo} de {casa_alvo}: um peão atacando uma peça ganha espaço e tempo.'
  ],
  desenvolvimento: [
    'Desenvolva antes de atacar: {lance} põe mais uma peça em jogo.',
    '{lance} tira {o_peca} da casa inicial. No começo da partida, cada lance deve trazer uma peça nova para o jogo.',
    '{O_peca} sai para {casa} ({lance}). Cavalos e bispos em jogo cedo dão mais opções no meio-jogo.'
  ],
  'centro.ocupa': [
    '{lance} ocupa o centro. Quem controla o centro tem mais espaço para as peças.',
    'Peão no centro: {lance}. As casas d4, e4, d5 e e5 são as mais importantes do começo da partida.',
    '{lance} disputa o centro com um peão e abre caminho para as peças.'
  ],
  'centro.vigia': [
    '{lance} aumenta o controle das casas centrais.',
    'Com {lance}, {o_peca} passa a vigiar o centro.',
    '{lance} põe mais força sobre o centro, que é o que mais importa no começo da partida.'
  ],
  'abertura.livro': [
    'Vocês estão {na_abertura}. {lance} é um lance da teoria.',
    '{lance} segue o livro de aberturas: é {a_abertura}.',
    'Teoria de abertura: {lance} é um lance conhecido {na_abertura}.'
  ],
  'abertura.saiu': [
    'Aqui a partida sai do livro de aberturas ({abertura}). Daqui em diante, siga os princípios: peças para fora, rei seguro.',
    'Fim da teoria {da_abertura}: {lance} já é um lance fora do livro. Pense em desenvolver e proteger o rei.',
    '{lance} deixa o livro de aberturas para trás ({abertura}). A partir de agora vale o plano, não a memória.'
  ],
  'troca.simplifica': [
    'Com material a mais, trocar peças deixa a vantagem mais fácil de aproveitar. {lance} troca {o_peca} {pelo_alvo}.',
    'Você está à frente no material, e cada troca deixa a vantagem mais clara: {lance}.',
    'Simplificar ajuda quem tem mais material: {lance} troca peças de mesmo valor.'
  ],
  'troca.igual': [
    '{lance} troca {o_peca} {pelo_alvo}, peças de mesmo valor. Depois da troca, veja quem ficou com as peças mais ativas.',
    'Troca de peças iguais: {lance}. O material continua equilibrado, e o motor prefere essa troca aqui.',
    '{lance} toma {o_alvo}; se o adversário retomar, a troca fica igual. É a troca que o motor prefere.'
  ],
  'troca.peoes': [
    '{lance} troca peões. O material continua igual, e a estrutura de peões muda.',
    'Troca de peões: {lance}. Depois dela, veja quais colunas e diagonais se abriram.',
    '{lance} troca um peão por outro. É a troca que o motor prefere aqui.'
  ],
  // The title already says where the piece goes ("Bispo para f6"): the
  // generic phrase does not repeat it, and claims nothing beyond what was
  // checked (the line wins no material).
  generico: [
    'O melhor aqui é {lance}. Antes de jogar, veja o que muda para as suas peças e as do adversário.',
    '{lance} é o lance que o motor prefere. Não há ganho imediato de material; pense no que ele prepara ou impede.',
    'Sem ganho imediato de material, {lance} é a escolha do motor. Pergunte-se o que o adversário queria fazer e como este lance responde.'
  ],
  'generico.captura': [
    '{lance} toma {o_alvo} em {casa}. Não é ganho imediato de material: o motor gosta da posição que fica depois.',
    '{lance} é o lance que o motor prefere: {o_peca} toma {o_alvo}. Veja o que muda depois da captura.',
    'O melhor aqui é tomar {o_alvo} em {casa}: {lance}.'
  ],
  // Main phrase when the move is the only good one and no concrete fact explains it.
  preciso: [
    'Lance preciso: {lance} é praticamente o único bom aqui; os outros pioram bastante a posição. Procure por que eles falham.',
    'Atenção a esta posição: só {lance} mantém tudo em ordem, e os outros lances pioram bastante a posição. Antes de jogar, veja o que ele resolve.',
    'Aqui não há margem: {lance} é o lance certo e quase o único. Compare com as outras opções para entender a diferença.'
  ],
  // Complements: one short sentence after the main phrase.
  'c.unico': [
    'Atenção: este é praticamente o único lance bom; os outros pioram bastante a posição.',
    'Não há boa alternativa: os outros lances pioram bastante a posição.',
    'É o lance certo e quase o único: as outras opções são bem piores.'
  ],
  'c.abertura.livro': [
    'Vocês estão {na_abertura}.',
    'Isto é {a_abertura}.',
    'É um lance da teoria {da_abertura}.'
  ],
  'c.abertura.saiu': [
    'Aqui a partida sai do livro ({abertura}).',
    'Daqui em diante, a partida sai do livro de aberturas.',
    'Com este lance, acaba a teoria {da_abertura}.'
  ],
  'c.alternativas': [
    'Há outras boas opções aqui, como {lance2}.',
    '{lance2} também é um bom caminho.',
    'Não é o único bom lance: {lance2} vale quase o mesmo.'
  ]
};

// Fills a template. v: plain values; v.__p: piece variables (type letters);
// v.__g: genders ('m' | 'f') of other variables (the opening).
export function preencher(tpl, v) {
  const genero = (k) => (v.__p && v.__p[k] ? (FEMININO[v.__p[k]] ? 'f' : 'm') : (v.__g && v.__g[k]) || 'm');
  return tpl
    .replace(/\{g_(\w+)\|([^|}]*)\|([^}]*)\}/g, (all, k, m, f) => (genero(k) === 'f' ? f : m))
    .replace(/\{(\w+)\}/g, (all, k) => {
      if (v[k] !== undefined && v[k] !== null) return String(v[k]);
      const i = k.indexOf('_');
      if (i > 0 && v.__p) {
        const forma = k.slice(0, i), nome = k.slice(i + 1);
        const tipo = v.__p[nome];
        if (tipo) {
          const t = formaPeca(forma, tipo);
          if (t !== null) return forma[0] === forma[0].toUpperCase() ? maiuscula(t) : t;
        }
      }
      return all; // left as is: the tests catch any '{'
    });
}

// FNV-1a 32-bit: the phrase seed (plan 3.5: same position, same phrase).
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Is this template the one used in the last phrase? ultima may be the text
// shown or the texto.id returned. By text: the rendered phrase, or its longest
// fixed part (>= 12 chars), appears in ultima.
function repete(chave, i, tpl, txt, ultima) {
  if (!ultima) return false;
  if (ultima.split('+').some((p) => p === chave + '#' + i)) return true;
  if (ultima.includes(txt)) return true;
  const fixas = tpl.split(/\{[^}]*\}/).map((s) => s.trim()).filter((s) => s.length >= 12);
  return fixas.some((s) => ultima.includes(s));
}

function escolherTemplate(chave, vars, semente, ultima, limite) {
  const lista = FRASES[chave];
  if (!lista || !lista.length) return null;
  const n = lista.length;
  const ini = ((semente ^ hashStr(chave)) >>> 0) % n;
  let reserva = null;
  for (let k = 0; k < n; k++) {
    const i = (ini + k) % n;
    const txt = preencher(lista[i], vars);
    if (txt.length > limite) continue;
    if (repete(chave, i, lista[i], txt, ultima)) { if (!reserva) reserva = { chave, i, txt }; continue; }
    return { chave, i, txt };
  }
  return reserva;
}

// Opening name for a phrase: the full name if short, else the family.
// A variant the translation left in English ("Defesa Francesa: Queen's Knight")
// shows only the family.
const VARIANTE_EN = /\b(Fool|Reversed|Beginner|Two|Three|Four|Knights?|Accepted|Declined|Early|Attack|Variation|Defen[cs]e|Gambit|Line|System|Opening|Trap|Mate|Queen|King|Bishop|Rook|Pawn|Exchange|Advance|Main|Classical|Modern|Old|New|Deferred|Indian|Game|Wing|Center|Centre|Closed|Open|Folly|with|and|the|of)\b|'s\b/;
export function nomeCurto(nome) {
  const i = nome.indexOf(':');
  if (i > 0 && VARIANTE_EN.test(nome.slice(i + 1))) return nome.slice(0, i);
  return nome.length <= 48 ? nome : nome.split(':')[0];
}
function varsAbertura(v, entrada) {
  const nome = nomeCurto(entrada[1]);
  const f = entrada[2] === 'f';
  v.abertura = nome;
  v.na_abertura = (f ? 'na ' : 'no ') + nome;
  v.da_abertura = (f ? 'da ' : 'do ') + nome;
  v.a_abertura = (f ? 'a ' : 'o ') + nome;
  v.__g.abertura = f ? 'f' : 'm';
}

// Fact -> catalog key + values.
function descrever(fato, ctx) {
  const l = ctx.lance;
  const d = fato.dados;
  const v = {
    lance: sanPt(l.san),
    casa: l.to,
    de: l.from,
    cor_adv: ctx.adv === 'b' ? 'as pretas' : 'as brancas',
    __p: { peca: l.promotion || l.piece },
    __g: {}
  };
  switch (fato.tipo) {
    case 'mate': v.n = d.n; return { chave: d.n === 1 ? 'mate.1' : 'mate.n', v };
    case 'resistir': return { chave: 'resistir', v };
    case 'forcado': return { chave: 'forcado', v };
    case 'defende-mate': v.ameaca = d.ameaca; v.casa_ameaca = d.casa; return { chave: 'defende-mate', v };
    case 'garfo': {
      const naoRei = d.alvos.filter((a) => a.peca !== 'k');
      const pegou = d.capturouAlvo ? naoRei.find((a) => a.peca === d.capturouAlvo.peca) : null;
      if (d.alvos.some((a) => a.peca === 'k')) {
        const a = pegou || naoRei[0];
        if (!a) return null;
        v.__p.alvo = a.peca; v.casa_alvo = a.casa;
        return { chave: 'garfo.xeque', v };
      }
      const ord = pegou ? [pegou].concat(naoRei.filter((a) => a !== pegou)) : naoRei;
      const [a1, a2] = ord;
      v.__p.alvo1 = a1.peca; v.__p.alvo2 = a2.peca;
      v.casa1 = a1.casa; v.casa2 = a2.casa;
      const fem = FEMININO[a1.peca] && FEMININO[a2.peca];
      v.os_dois = fem ? 'as duas' : 'os dois';
      v.alvos = a1.peca === a2.peca
        ? (fem ? 'as duas ' : 'os dois ') + { p: 'peões', n: 'cavalos', b: 'bispos', r: 'torres', q: 'damas' }[a1.peca]
        : formaPeca('o', a1.peca) + ' e ' + formaPeca('o', a2.peca);
      return { chave: 'garfo', v };
    }
    case 'cravada':
      v.__p.p1 = d.cravada.peca; v.__p.p2 = d.atras.peca; v.__p.atacante = d.peca;
      v.casa_p1 = d.cravada.casa;
      return { chave: d.absoluta ? 'cravada.absoluta' : 'cravada.relativa', v };
    case 'peca-pendurada': v.__p.alvo = d.peca; return { chave: 'pendurada', v };
    case 'sai-do-xeque': return { chave: 'xeque.' + d.modo, v };
    case 'salva-peca':
      v.__p.peca = d.peca; v.de = d.casa;
      if (d.captura) v.__p.alvo = d.captura;
      return { chave: { fugiu: 'salva.fugiu', 'fugiu-tomando': 'salva.fugiu.toma', tomou: 'salva.tomou' }[d.modo] || 'salva.outro', v };
    case 'desfaz-cravada':
      v.__p.p1 = d.p1; v.__p.p2 = d.p2; v.__p.atacante = d.atacante; v.casa_p1 = d.casa;
      return { chave: 'desfaz-cravada', v };
    case 'promocao':
      if (d.modo === 'promove') { v.__p.promo = d.promo; return { chave: 'promocao', v }; }
      v.passos = d.passos === 1 ? 'um passo' : 'dois passos';
      return { chave: 'passado', v };
    case 'troca-favoravel':
      v.__p.alvo = d.alvo; v.v_alvo = VALOR[d.alvo]; v.v_peca = VALOR[d.peca];
      return { chave: 'ganha', v };
    case 'retomada': v.__p.alvo = d.alvo; return { chave: d.provavel ? 'retomada.provavel' : 'retomada', v };
    case 'ganha-peao': return { chave: 'ganha-peao', v };
    case 'ganha-material': return { chave: 'ganha-material', v };
    case 'roque': v.lado = d.lado; return { chave: 'roque', v };
    case 'desenvolvimento': return { chave: 'desenvolvimento', v };
    case 'ataque-peao': v.__p.alvo = d.alvo; v.casa_alvo = d.casa; return { chave: 'ataque-peao', v };
    case 'centro': return { chave: 'centro.' + d.modo, v };
    case 'abertura': varsAbertura(v, d.nome); return { chave: 'abertura.' + d.modo, v };
    case 'troca':
      v.__p.alvo = d.alvo;
      if (d.peca === 'p' && d.alvo === 'p') return { chave: 'troca.peoes', v };
      return { chave: d.aFrente ? 'troca.simplifica' : 'troca.igual', v };
    case 'unico-lance': return { chave: 'c.unico', v };
    case 'alternativas': v.lance2 = d.lance2; return { chave: 'c.alternativas', v };
    default: return null;
  }
}

// The main fact of an analysis: the confirmed non-complement fact with the
// highest peso (fatos are sorted), or null.
function principal(fatos) {
  return fatos.find((f) => f.confirmado && !FATO_POR_TIPO[f.tipo].complemento) || null;
}

// Main phrase + at most one complement (plan 3.4), <= cfg.maxFrase chars.
function redigir(ctx, fatos, cfg) {
  const semente = hashStr(ctx.ent.fen);
  const ultima = ctx.ent.ultimaFrase;
  let main = null, fatoMain = null;
  // When every other move loses a lot (unico-lance), a principle or a plain
  // trade is almost never the reason: say the move is precise and stop there,
  // instead of teaching "develop a piece" for a move that parries a tactic.
  const unico = fatos.find((x) => x.tipo === 'unico-lance' && x.confirmado);
  for (const f of fatos) {
    if (!f.confirmado || FATO_POR_TIPO[f.tipo].complemento) continue;
    if (unico && f.peso < cfg.pesoConcreto) break;
    const dsc = descrever(f, ctx);
    if (!dsc) continue;
    main = escolherTemplate(dsc.chave, dsc.v, semente, ultima, cfg.maxFrase);
    if (main) { fatoMain = f; break; }
  }
  if (!main && unico) {
    main = escolherTemplate('preciso', { lance: sanPt(ctx.lance.san), __g: {} }, semente, ultima, cfg.maxFrase);
    return { titulo: lanceExtenso(ctx.lance), frase: main.txt, id: main.chave + '#' + main.i };
  }
  if (!main) {
    const l = ctx.lance;
    const v = { lance: sanPt(l.san), casa: l.to, de: l.from, __p: { peca: l.piece }, __g: {} };
    if (l.captured) v.__p.alvo = l.captured;
    main = escolherTemplate(l.captured ? 'generico.captura' : 'generico', v, semente, ultima, cfg.maxFrase);
  }
  let frase = main.txt;
  let id = main.chave + '#' + main.i;
  // Complements, in plan order: unico-lance, abertura (when the main is not it), alternativas.
  const semCompl = fatoMain && (fatoMain.tipo === 'resistir' || fatoMain.tipo === 'forcado');
  if (!semCompl) {
    const ordem = ['unico-lance', 'abertura', 'alternativas'];
    for (const tipo of ordem) {
      if (fatoMain && fatoMain.tipo === tipo) continue;
      const f = fatos.find((x) => x.tipo === tipo && x.confirmado);
      if (!f) continue;
      let chave, v;
      if (tipo === 'abertura') {
        v = { __g: {} };
        varsAbertura(v, f.dados.nome);
        chave = 'c.abertura.' + f.dados.modo;
      } else {
        const dsc = descrever(f, ctx);
        chave = dsc.chave; v = dsc.v;
      }
      const c = escolherTemplate(chave, v, semente + 1, ultima, cfg.maxFrase - frase.length - 1);
      if (c) { frase += ' ' + c.txt; id += '+' + c.chave + '#' + c.i; break; }
    }
  }
  return { titulo: lanceExtenso(ctx.lance), frase, id };
}

// -- Analysis of one line, move choice, entry point -----------------------------------

function analisarLinha(ent, indice, cfg, comum) {
  const ctx = montarContexto(ent, indice, cfg, comum);
  // A move that mates is explained by the mate alone: no tactic on top of it.
  const daMate = ctx.depois.isCheckmate();
  const fatos = [];
  for (const f of FATOS) {
    if (!f.detectar || cfg.ligados[f.tipo] === false) continue;
    if (daMate && f.tatico) continue;
    const r = f.detectar(ctx);
    if (!r) continue;
    const confirmado = r.confirmado !== false;
    const peso = !confirmado ? cfg.pesoNaoConfirmado : typeof r.peso === 'number' ? r.peso : f.peso;
    fatos.push({ tipo: f.tipo, peso, confirmado, dados: r.dados });
  }
  fatos.sort((a, b) => b.peso - a.peso);
  return { ctx, fatos, principal: principal(fatos) };
}

// Move choice (decided by Tiago: 1 move per hint; MultiPV 3 only inside).
// Candidates: the lines scored within cfg.janelaCp of the best (so never one
// that loses >= 50 cp to it), and only mates when the best line mates. The
// first line stays unless a candidate's main fact is of a HIGHER level:
//   3 concrete  (peso >= cfg.pesoConcreto: mate, tactics, saving a piece...),
//                compared by peso inside the level
//   2 principle (roque, desenvolvimento, centro, ataque-peao, a book move)
//   0 nothing   (the generic phrase, and the 'fraco' facts that only describe:
//               a plain trade, "the game leaves the book")
// So a quiet move is traded for a developing move, a development for a free
// pawn, a pawn for a fork; but never a book move for another principle (that
// would only churn the engine's order without teaching more). Ties keep the
// engine's order.
function nivel(f, cfg) {
  if (!f) return [0, 0];
  if (FATO_POR_TIPO[f.tipo].fraco) return [0, 0];
  if (f.tipo === 'abertura') return f.dados.modo === 'saiu' ? [0, 0] : [2, 0];
  if (f.peso >= cfg.pesoConcreto) return [3, f.peso];
  return [2, 0];
}
const compararNivel = (a, b) => (a[0] - b[0]) || (a[1] - b[1]);
export function candidatos(pvs, cfg) {
  const c = cfg || CONFIG;
  const n0 = nota(pvs[0]);
  const out = [0];
  if (n0 === null) return out;
  const mate0 = pvs[0].mate > 0;
  // A line whose score is a bound, or from a shallower depth than the first,
  // never replaces the engine's choice (its score is not comparable).
  if (pvs[0].aproximado) return out;
  const prof0 = typeof pvs[0].prof === 'number' ? pvs[0].prof : null;
  for (let i = 1; i < pvs.length; i++) {
    const n = nota(pvs[i]);
    if (n === null || n0 - n > c.janelaCp) continue;
    if (pvs[i].aproximado || (prof0 !== null && typeof pvs[i].prof === 'number' && pvs[i].prof < prof0)) continue;
    if (mate0 && !(pvs[i].mate > 0)) continue;
    out.push(i);
  }
  return out;
}

export function analisar(entrada, opcoes) {
  const o = opcoes || {};
  const cfg = Object.assign({}, CONFIG, o, { ligados: Object.assign({}, CONFIG.ligados, o.ligados) });
  const ent = lerEntrada(entrada);
  if (!ent.pvs.length) return { lance: null, linha: null, fatos: [], texto: null, escolha: null };
  const comum = montarComum(ent);
  const indices = typeof o.indice === 'number' ? [o.indice] : candidatos(ent.pvs, cfg);
  let escolhida = null;
  const resumo = [];
  for (const i of indices) {
    const a = analisarLinha(ent, i, cfg, comum);
    resumo.push({ indice: i, lance: a.ctx.pv.lance, principal: a.principal ? a.principal.tipo : null });
    if (!escolhida) { escolhida = a; continue; }
    if (compararNivel(nivel(a.principal, cfg), nivel(escolhida.principal, cfg)) > 0) escolhida = a;
  }
  const ctx = escolhida.ctx;
  const texto = redigir(ctx, escolhida.fatos, cfg);
  const l = ctx.lance;
  const n0 = nota(ent.pvs[0]), nc = nota(ctx.pv);
  return {
    lance: {
      de: l.from, para: l.to, promo: l.promotion || null, san: sanPt(l.san),
      uci: ctx.pv.lance, sanEn: l.san, peca: l.piece, captura: l.captured || null
    },
    linha: { plies: ctx.linha.plies.length, ganho: ctx.linha.ganho, mate: ctx.linha.mate },
    fatos: escolhida.fatos,
    texto,
    escolha: {
      indice: ctx.indice,
      trocou: ctx.indice !== indices[0],
      perdaCp: n0 !== null && nc !== null ? n0 - nc : null,
      candidatos: resumo
    }
  };
}
