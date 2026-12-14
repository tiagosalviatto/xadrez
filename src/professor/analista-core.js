// analista-core.js — the professor's fact analyzer (docs/plano-professor.md 3.3 / 3.4).
//
// Pure ES module: no DOM, no Worker API, no Node API. The same file runs in the
// analyst Worker (src/professor/analista.js, phase P1), in Node
// (tools/bancada-professor.mjs) and in dev/professor-test.html.
// chess.js is imported by relative path: import maps do not apply inside a
// Worker (plan 2.2), and the vendored file name is already immutable.
//
// What it does: given a position, the engine lines (MultiPV) and the side that
// asked, it returns a list of FACTS about the suggested move. Every fact is
// something the code checked on the board; the phrase layer (P1) never says
// more than the facts.
//
//   analisar({ fen?, moves?, pvs, cor? }, opcoes?) -> {
//     lance: { de, para, promo, san, peca, captura },
//     linha: { plies, ganho, mate },
//     fatos: [{ tipo, peso, confirmado, dados }]   // sorted by peso, highest first
//   }
//
// Input:
//   fen    start position (default: the initial position)
//   moves  UCI moves played from fen (the game so far). The last one is the
//          opponent's previous move, used to tell a recapture from a free piece.
//   pvs    engine lines, best first: [{ lance, cp | mate, pv: [uci...] }].
//          pv may start with lance or not (both are accepted).
//   cor    'w' | 'b', the side asking; must be the side to move (default: it is).
//
// THE rule (plan 3.3): a tactical fact only counts when the engine line
// confirms it. The first CONFIG.plyLinha half-moves of the pv are replayed with
// chess.js, pending captures at the end are resolved by a tiny capture-only
// search, and the material won (pawn = 1) must reach CONFIG.ganhoMin, or the
// line must mate. Unconfirmed tactical facts are kept with confirmado: false
// and a low peso, so the phrase layer can skip them.
//
// Phase P0 implements only: input, piece values, material along the line, and
// the detectors 'peca-pendurada', 'garfo' and 'cravada'. The other facts of the
// plan are listed in FATOS with detectar: null, ready to be filled in P1/P2.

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
  pesoNaoConfirmado: 5, // peso of a tactical fact the line did not confirm
  // Detector switches (plan 5.1: below 80 % precision a detector stays off).
  ligados: {
    'peca-pendurada': true,
    garfo: true,
    cravada: true
  }
};

// The facts of plan 3.3, in the priority order of plan 3.4 (peso = priority:
// higher wins). detectar: null = not implemented yet (P1/P2). tatico: true =
// needs the line's confirmation to keep its peso.
export const FATOS = [
  { tipo: 'mate', peso: 100, tatico: false, detectar: null },
  { tipo: 'defende-mate', peso: 95, tatico: false, detectar: null },
  { tipo: 'xeque-duplo', peso: 90, tatico: false, detectar: null },
  { tipo: 'garfo', peso: 85, tatico: true, detectar: detectarGarfo },
  { tipo: 'espeto', peso: 84, tatico: true, detectar: null },
  { tipo: 'ataque-descoberto', peso: 83, tatico: true, detectar: null },
  { tipo: 'cravada', peso: 82, tatico: true, detectar: detectarCravada },
  { tipo: 'peca-pendurada', peso: 75, tatico: true, detectar: detectarPecaPendurada },
  { tipo: 'salva-peca', peso: 70, tatico: false, detectar: null },
  { tipo: 'promocao', peso: 65, tatico: false, detectar: null },
  { tipo: 'troca-favoravel', peso: 60, tatico: false, detectar: null },
  { tipo: 'roque', peso: 50, tatico: false, detectar: null },
  { tipo: 'abertura', peso: 45, tatico: false, detectar: null },
  { tipo: 'desenvolvimento', peso: 44, tatico: false, detectar: null },
  { tipo: 'centro', peso: 43, tatico: false, detectar: null },
  { tipo: 'coluna-aberta', peso: 40, tatico: false, detectar: null },
  { tipo: 'rei-ativo', peso: 39, tatico: false, detectar: null },
  // Complements (plan 3.4): never the main phrase, need MultiPV.
  { tipo: 'unico-lance', peso: 0, tatico: false, detectar: null },
  { tipo: 'alternativas', peso: 0, tatico: false, detectar: null }
];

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
function quiescencia(chess, alfa, beta, prof) {
  const parado = saldo(chess, chess.turn());
  if (prof <= 0) return parado;
  const legais = chess.moves({ verbose: true });
  if (legais.length === 0) return chess.inCheck() ? -MATE : parado;
  if (chess.inCheck()) {
    let melhor = -Infinity;
    for (const m of legais.sort((a, b) => ganhoBruto(b) - ganhoBruto(a))) {
      chess.move(m);
      const v = -quiescencia(chess, -beta, -alfa, prof - 1);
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
    const v = -quiescencia(chess, -beta, -alfa, prof - 1);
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
  for (const uci of e.moves || []) {
    const m = jogarUci(jogo, uci);
    if (!m) throw new Error('lance inválido na partida: ' + uci);
    anterior = m;
  }
  const cor = e.cor || jogo.turn();
  if (cor !== jogo.turn()) throw new Error('não é a vez de ' + cor);
  const pvs = [];
  for (const p of e.pvs || []) {
    if (!p || typeof p.lance !== 'string') continue;
    const pv = Array.isArray(p.pv) ? p.pv.slice() : [];
    if (pv[0] !== p.lance) pv.unshift(p.lance);
    const linha = { lance: p.lance, pv };
    if (typeof p.mate === 'number') linha.mate = p.mate;
    else if (typeof p.cp === 'number') linha.cp = p.cp;
    pvs.push(linha);
  }
  return { fen: jogo.fen(), cor, anterior, pvs };
}

// Everything the detectors share, computed once per analysis.
function montarContexto(ent, indice, cfg) {
  const pv = ent.pvs[indice];
  if (!pv) throw new Error('sem linha do motor no índice ' + indice);
  const antes = new Chess(ent.fen);
  const depois = new Chess(ent.fen);
  const lance = jogarUci(depois, pv.lance);
  if (!lance) throw new Error('lance do motor ilegal: ' + pv.lance);
  const linha = repetirLinha(ent.fen, ent.cor, pv.pv, cfg.plyLinha, cfg.qsProf);
  let legais = null;
  return {
    cor: ent.cor,
    adv: outra(ent.cor),
    anterior: ent.anterior,
    antes,
    depois,
    lance,
    pv,
    linha,
    cfg,
    legaisDepois: () => legais || (legais = depois.moves({ verbose: true }))
  };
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

// -- Entry point -------------------------------------------------------------------------

// opcoes: { indice (which pv, default 0), ligados: {tipo: bool}, plyLinha, ganhoMin, qsProf, lancesAlvo }
export function analisar(entrada, opcoes) {
  const o = opcoes || {};
  const cfg = Object.assign({}, CONFIG, o, { ligados: Object.assign({}, CONFIG.ligados, o.ligados) });
  const ent = lerEntrada(entrada);
  if (!ent.pvs.length) return { lance: null, linha: null, fatos: [] };
  const ctx = montarContexto(ent, o.indice || 0, cfg);
  // A move that mates is explained by the mate alone: no tactic on top of it.
  const daMate = ctx.depois.isCheckmate();
  const fatos = [];
  for (const f of FATOS) {
    if (!f.detectar || !cfg.ligados[f.tipo]) continue;
    if (daMate && f.tatico) continue;
    const r = f.detectar(ctx);
    if (!r) continue;
    const peso = f.tatico && !r.confirmado ? cfg.pesoNaoConfirmado : f.peso;
    fatos.push({ tipo: f.tipo, peso, confirmado: r.confirmado, dados: r.dados });
  }
  fatos.sort((a, b) => b.peso - a.peso);
  const l = ctx.lance;
  return {
    lance: { de: l.from, para: l.to, promo: l.promotion || null, san: l.san, peca: l.piece, captura: l.captured || null },
    linha: { plies: ctx.linha.plies.length, ganho: ctx.linha.ganho, mate: ctx.linha.mate },
    fatos
  };
}
