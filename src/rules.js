(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Chess rules: a thin layer over chess.js (vendor/chess-1.4.0.js, an ES
  // module published as ns.Chess by src/bridge.js). The truth of a game is its
  // list of UCI moves ("e2e4", "e7e8q"): a Game is rebuilt from it, and every
  // move goes through applyUci. Both phones run this same code, so automatic
  // endings (mate, stalemate, insufficient material, threefold, fifty moves)
  // are computed on each side and never sent over the network.
  //
  // Works with any chess.js-compatible constructor: ns.Chess is read when a
  // game is created, not when this file loads (the module may load later).

  const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  const SQ_RE = /^[a-h][1-8]$/;
  const FILES = 'abcdefgh';

  function isUci(s) { return typeof s === 'string' && UCI_RE.test(s); }
  function isSquare(s) { return typeof s === 'string' && SQ_RE.test(s); }
  function other(color) { return color === 'w' ? 'b' : 'w'; }

  // FNV-1a, 32 bits, as 8 hex digits. Used as "fh" in the protocol: both sides
  // compare the position after a move without sending the whole FEN.
  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  // First method that exists on the chess object (chess.js 1.x names first,
  // 0.x snake_case as fallback).
  function ask(chess, names) {
    for (const n of names) if (typeof chess[n] === 'function') return !!chess[n]();
    return false;
  }

  function flagsOf(m) { return typeof m.flags === 'string' ? m.flags : ''; }
  function isEp(m) { return typeof m.isEnPassant === 'function' ? m.isEnPassant() : flagsOf(m).indexOf('e') >= 0; }
  function isKside(m) { return typeof m.isKingsideCastle === 'function' ? m.isKingsideCastle() : flagsOf(m).indexOf('k') >= 0; }
  function isQside(m) { return typeof m.isQueensideCastle === 'function' ? m.isQueensideCastle() : flagsOf(m).indexOf('q') >= 0; }

  // Creates a game from a list of UCI moves (default: the initial position).
  // Throws if a move of the list is not a legal UCI move.
  function create(moves) {
    const Chess = ns.Chess;
    if (typeof Chess !== 'function') throw new Error('ns.Chess não carregado (src/bridge.js)');
    const chess = new Chess();
    const list = []; // UCI moves played so far

    function legalFrom(sq) {
      if (!isSquare(sq)) return [];
      try { return chess.moves({ square: sq, verbose: true }) || []; } catch (e) { return []; }
    }

    function fen() { return chess.fen(); }
    function turn() { return chess.turn(); }

    function pieces() {
      const out = [];
      const b = chess.board();
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const p = b[r][f];
          if (p) out.push({ square: p.square || (FILES[f] + (8 - r)), type: p.type, color: p.color });
        }
      }
      return out;
    }

    // Destination squares of the piece on `fromSq` (only if it belongs to the
    // side to move). One entry per square: a promotion is one target.
    function legalTargets(fromSq) {
      const seen = Object.create(null);
      const out = [];
      for (const m of legalFrom(fromSq)) {
        if (seen[m.to]) continue;
        seen[m.to] = true;
        out.push({
          to: m.to,
          capture: !!m.captured,
          promotion: !!m.promotion,
          castle: isKside(m) || isQside(m)
        });
      }
      return out;
    }

    // King selected, then a tap on its own rook: castling on that side, if
    // legal now. Returns the king's destination ('g1'|'c1'|'g8'|'c8') or null.
    function castleTargetFromRookTap(kingSq, rookSq) {
      if (!isSquare(kingSq) || !isSquare(rookSq)) return null;
      const k = chess.get(kingSq);
      const r = chess.get(rookSq);
      const c = chess.turn();
      if (!k || k.type !== 'k' || k.color !== c) return null;
      if (!r || r.type !== 'r' || r.color !== c) return null;
      const rank = c === 'w' ? '1' : '8';
      if (kingSq !== 'e' + rank || rookSq[1] !== rank) return null;
      let want = null;
      if (rookSq[0] === 'h') want = 'g' + rank;
      else if (rookSq[0] === 'a') want = 'c' + rank;
      if (!want) return null;
      for (const m of legalFrom(kingSq)) {
        if (m.to === want && (isKside(m) || isQside(m))) return want;
      }
      return null;
    }

    function inCheck() { return ask(chess, ['isCheck', 'inCheck', 'in_check']); }

    function kingSquare(color) {
      for (const p of pieces()) if (p.type === 'k' && p.color === color) return p.square;
      return null;
    }

    function fenHash() { return fnv1a(chess.fen()); }

    // Plays one UCI move. Illegal (or a 5th character that doesn't match a
    // promotion either way) = null and nothing changes. With `expectFh`, the
    // move is also taken back (null) if the position after it doesn't hash to
    // that value: the protocol's check that both phones see the same board.
    function applyUci(uci, expectFh) {
      if (!isUci(uci)) return null;
      const from = uci.slice(0, 2), to = uci.slice(2, 4), promo = uci[4] || '';
      let m = null;
      for (const c of legalFrom(from)) {
        if (c.to === to && (c.promotion || '') === promo) { m = c; break; }
      }
      if (!m) return null;
      let done;
      try { done = chess.move(promo ? { from, to, promotion: promo } : { from, to }); } catch (e) { return null; }
      if (!done) return null;
      list.push(uci);
      if (expectFh != null && fenHash() !== expectFh) {
        chess.undo();
        list.pop();
        return null;
      }
      let captured = null;
      if (m.captured) {
        // En passant: the captured pawn is beside the destination, on the
        // rank the moving pawn came from.
        const sq = isEp(m) ? to[0] + from[1] : to;
        captured = { type: m.captured, color: other(m.color), square: sq };
      }
      let castle = null;
      if (isKside(m)) castle = { rookFrom: 'h' + from[1], rookTo: 'f' + from[1] };
      else if (isQside(m)) castle = { rookFrom: 'a' + from[1], rookTo: 'd' + from[1] };
      return {
        uci,
        san: m.san || done.san || uci,
        from, to,
        color: m.color,
        piece: m.piece,
        captured,
        promotion: m.promotion || null,
        castle,
        check: inCheck(),
        ply: list.length
      };
    }

    // Automatic end of the game, or null while it goes on.
    function result() {
      if (ask(chess, ['isCheckmate', 'in_checkmate'])) return { winner: other(chess.turn()), reason: 'mate' };
      if (ask(chess, ['isStalemate', 'in_stalemate'])) return { winner: null, reason: 'stalemate' };
      if (ask(chess, ['isInsufficientMaterial', 'insufficient_material'])) return { winner: null, reason: 'insufficient' };
      if (ask(chess, ['isThreefoldRepetition', 'in_threefold_repetition'])) return { winner: null, reason: 'threefold' };
      if (ask(chess, ['isDrawByFiftyMoves'])) return { winner: null, reason: 'fifty' };
      return null;
    }

    const game = {
      fen, turn, pieces, legalTargets, castleTargetFromRookTap, applyUci,
      inCheck, kingSquare, result, fenHash,
      moves: () => list.slice(),
      ply: () => list.length
    };

    if (moves != null) {
      if (!Array.isArray(moves)) throw new Error('lista de lances inválida');
      for (let i = 0; i < moves.length; i++) {
        if (!applyUci(moves[i])) throw new Error('lance ilegal na lista: ' + moves[i] + ' (lance ' + (i + 1) + ')');
      }
    }
    return game;
  }

  ns.rules = { create, isUci, fnv1a };
})();
