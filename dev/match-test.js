(function () {
  // Protocol test bench for src/match.js + src/rules.js, with NO network.
  //
  // Two independent copies of rules.js + match.js (host and guest) are built
  // from the source text, each with its own window.Xadrez, and a FAKE ns.room
  // each. The two fake rooms talk through an in-memory bus that can LOSE,
  // DUPLICATE, DELAY and REORDER messages, driven by a seeded random, so every
  // run is the same. Time is simulated: one step = one 250 ms logic tick.
  //
  // Used by dev/match-test.html (browser) and runnable in node:
  //   MatchTest.run({ Chess, rulesSrc, matchSrc, configSrc, storeSrc,
  //                   historySrc, netSrc, roomSrc, only? })
  //     -> Promise<{passed, failed, details}>
  // Scenarios 1-20 use a fake room (match.js + rules.js only); 21-32 (F2)
  // run the real net/room/match/store/history over a fake Supabase socket.
  // 33-37 (F3, PROTO 4): sets in the lobby ({set, ld}) and in the start,
  // saved and resumed with the game, in the history, the UI's start gate,
  // and a PROTO 3 page refused by a PROTO 4 one (both ways).

  const TICK = 0.25;

  // -- Seeded random (mulberry32) ----------------------------------------------
  function seeded(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // -- In-memory network ---------------------------------------------------------
  // opts: loss (0..1), dup (0..1), maxDelay (extra ticks, random 0..maxDelay).
  // Base latency: 1 tick. Different random delays reorder messages.
  function makeBus(opts, rnd) {
    const bus = {
      now: 0, seq: 0, queue: [], down: false,
      sent: 0, dropped: 0, duplicated: 0, delivered: 0,
      ends: { host: null, guest: null }, // fake rooms
      opts: Object.assign({ loss: 0, dup: 0, maxDelay: 0 }, opts || {})
    };
    bus.send = function (from, ev, payload) {
      bus.sent++;
      if (bus.down) { bus.dropped++; return true; }
      const o = bus.opts;
      if (o.loss && rnd() < o.loss) { bus.dropped++; return true; }
      const copies = (o.dup && rnd() < o.dup) ? 2 : 1;
      if (copies > 1) bus.duplicated++;
      const to = from === 'host' ? 'guest' : 'host';
      const data = JSON.stringify(payload); // like the real wire: no shared objects
      for (let i = 0; i < copies; i++) {
        const delay = 1 + (o.maxDelay ? Math.floor(rnd() * (o.maxDelay + 1)) : 0);
        bus.queue.push({ at: bus.now + delay, seq: bus.seq++, to, ev, data });
      }
      return true;
    };
    bus.step = function () {
      bus.now++;
      const due = bus.queue.filter(m => m.at <= bus.now).sort((a, b) => a.at - b.at || a.seq - b.seq);
      bus.queue = bus.queue.filter(m => m.at > bus.now);
      for (const m of due) {
        if (bus.down) { bus.dropped++; continue; } // in flight when the link died
        bus.delivered++;
        bus.ends[m.to].deliver(m.ev, JSON.parse(m.data));
      }
    };
    bus.setDown = function (d) {
      bus.down = !!d;
      bus.ends.host.mp.lost = bus.down;
      bus.ends.guest.mp.lost = bus.down;
    };
    return bus;
  }

  // Fake ns.room: the subset match.js uses (mp, send, subscribe, setReady),
  // plus the lobby re-sent every second like src/room.js.
  function makeRoom(side, name, bus) {
    const handlers = Object.create(null);
    const r = {
      mp: {
        role: side, code: 'TESTE1', name,
        peer: { id: side === 'host' ? 'GUESTID1' : 'HOSTID01', nonce: 'PAGE01', name: side === 'host' ? 'Convidado' : 'Anfitriao', ready: false, lg: null },
        lost: false, peerLeft: false, ready: false, lg: null, set: null, ld: null
      },
      lobbyT: 0,
      send(ev, payload) { if (!r.mp.peer) return false; return bus.send(side, ev, payload); },
      subscribe(ev, fn) {
        (handlers[ev] = handlers[ev] || []).push(fn);
        return () => { const l = handlers[ev]; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
      },
      setReady(ready, lg) {
        r.mp.ready = !!ready;
        if (lg !== undefined) r.mp.lg = lg || null;
        r.sendLobby();
        return true;
      },
      sendLobby() {
        r.lobbyT = 0;
        const p = { name: r.mp.name, ready: r.mp.ready, lg: r.mp.lg };
        if (r.mp.set) p.set = r.mp.set;
        if (r.mp.ld != null) p.ld = r.mp.ld;
        bus.send(side, 'lobby', p);
      },
      setLobbyInfo(info) { // F3, like room.js (without the "send at once" rule)
        if (info.set !== undefined) r.mp.set = info.set;
        if (info.ld !== undefined) r.mp.ld = info.ld;
        return true;
      },
      deliver(ev, p) {
        if (ev === 'lobby') {
          r.mp.peer.ready = !!p.ready;
          r.mp.peer.lg = typeof p.lg === 'string' ? p.lg : null;
          r.mp.peer.set = typeof p.set === 'string' ? p.set : null;
          r.mp.peer.ld = typeof p.ld === 'number' ? p.ld : null;
          if (p.name) r.mp.peer.name = p.name;
          return;
        }
        const l = handlers[ev];
        if (l) for (const fn of l.slice()) fn(p);
      },
      tick(dt) {
        r.lobbyT += dt;
        if (r.lobbyT >= 1) r.sendLobby();
      }
    };
    bus.ends[side] = r;
    return r;
  }

  // One phone: its own window.Xadrez with rules + match built from the text.
  function makeSide(env, room, seed) {
    const win = { Xadrez: { Chess: env.Chess, room } };
    // eslint-disable-next-line no-new-func
    new Function('window', env.rulesSrc + '\n;\n' + env.matchSrc)(win);
    const ns = win.Xadrez;
    ns.match.rng = seeded(seed);
    const ev = { start: [], move: [], sync: [], end: [], offer: [], offerAnswer: [] };
    for (const k in ev) ns.match.on(k, (d) => ev[k].push(JSON.parse(JSON.stringify(d))));
    return { ns, match: ns.match, rules: ns.rules, ev, room };
  }

  // A connected pair of phones.
  function makePair(env, netOpts, seed) {
    const rnd = seeded(seed || 1);
    const bus = makeBus(netOpts, rnd);
    const host = makeSide(env, makeRoom('host', 'Anfitriao', bus), (seed || 1) * 7 + 1);
    const guest = makeSide(env, makeRoom('guest', 'Convidado', bus), (seed || 1) * 7 + 2);
    host.name = 'host'; guest.name = 'guest';
    const P = { bus, host, guest, rnd, ticks: 0 };
    P.sides = [host, guest];
    P.tick = function (n) {
      for (let i = 0; i < (n || 1); i++) {
        P.ticks++;
        bus.step();
        for (const s of P.sides) { s.room.tick(TICK); s.match.update(TICK); }
      }
    };
    P.byColor = (c) => (P.host.match.state.myColor === c ? P.host : P.guest);
    P.quiet = function () {
      return P.sides.every(s => { const d = s.match.debug(); return !d.outbox.length && !d.needPending; });
    };
    P.converged = function () {
      const a = P.host.match.state, b = P.guest.match.state; // P.guest may be a reloaded page
      if (!a.game || !b.game) return false;
      return a.gid === b.gid && a.game.moves().join() === b.game.moves().join() &&
        a.game.fenHash() === b.game.fenHash() && JSON.stringify(a.result) === JSON.stringify(b.result);
    };
    // Ticks until cond() (checked after each tick) or the limit.
    P.until = function (cond, max) {
      for (let i = 0; i < (max || 4000); i++) { if (cond()) return true; P.tick(); }
      return cond();
    };
    P.settle = function (max) {
      const ok = P.until(() => P.quiet() && P.converged(), max || 4000);
      P.tick(8); // and stays so
      return ok && P.quiet() && P.converged();
    };
    return P;
  }

  function startGame(P) {
    P.host.match.setReady(true);
    P.guest.match.setReady(true);
    return P.until(() => P.host.match.state.phase === 'playing' && P.guest.match.state.phase === 'playing', 2000);
  }

  // Plays a script of UCI moves; whoever's turn it is (in its own view) plays
  // moves[its ply]. "tap:e1:h1" = king selected, then a tap on the rook
  // (castleTargetFromRookTap). hooks[ply](P) runs once before that ply is played.
  function playScript(P, moves, hooks, max) {
    const errors = [];
    const fired = {};
    const ok = P.until(() => {
      for (const s of P.sides) {
        const st = s.match.state;
        if (!s.match.canPlay()) continue;
        const ply = st.game.ply();
        if (ply >= moves.length) continue;
        if (hooks && hooks[ply] && !fired[ply]) { fired[ply] = true; hooks[ply](P, s); if (!s.match.canPlay()) continue; }
        let uci = moves[ply];
        if (uci.indexOf('tap:') === 0) {
          const [, k, r] = uci.split(':');
          const to = st.game.castleTargetFromRookTap(k, r);
          if (!to) { errors.push('toque na torre ' + r + ' não deu roque'); return true; }
          uci = k + to;
        }
        if (!s.match.play(uci)) { errors.push(s.name + ': play(' + uci + ') recusado no ply ' + ply); return true; }
      }
      const done = P.sides.every(s => s.match.state.game && (s.match.state.game.ply() >= moves.length || s.match.state.result));
      return done && P.quiet() && P.converged();
    }, max || 6000);
    if (errors.length) throw new Error(errors.join('; '));
    P.tick(8);
    return ok && P.converged() && P.quiet();
  }

  // Every legal UCI move of the side to move (exercises pieces + legalTargets).
  function allMoves(game) {
    const out = [];
    const turn = game.turn();
    for (const p of game.pieces()) {
      if (p.color !== turn) continue;
      for (const t of game.legalTargets(p.square)) {
        if (t.promotion) { out.push(p.square + t.to + 'q'); out.push(p.square + t.to + 'n'); } else out.push(p.square + t.to);
      }
    }
    return out;
  }

  // -- Checks --------------------------------------------------------------------
  function expect(cond, msg) { if (!cond) throw new Error(msg); }
  function eq(a, b, msg) {
    const sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error(msg + ': esperado ' + sb + ', veio ' + sa);
  }
  function summary(P) {
    const h = P.host.match.state, g = P.guest.match.state;
    return 'ply ' + (h.game ? h.game.ply() : '-') + '/' + (g.game ? g.game.ply() : '-') +
      ', fh ' + (h.game ? h.game.fenHash() : '-') + '/' + (g.game ? g.game.fenHash() : '-') +
      ', fim ' + JSON.stringify(h.result) + '/' + JSON.stringify(g.result) +
      ', ' + P.ticks + ' ticks, rede: ' + P.bus.sent + ' env, ' + P.bus.dropped + ' perdidas, ' + P.bus.duplicated + ' duplicadas';
  }
  function bothResult(P, r, msg) {
    eq(P.host.match.state.result, r, (msg || 'resultado') + ' (anfitrião)');
    eq(P.guest.match.state.result, r, (msg || 'resultado') + ' (convidado)');
    expect(P.host.match.state.phase === 'ended' && P.guest.match.state.phase === 'ended', 'fase final não é ended nos dois');
  }

  const SCHOLAR = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7'.split(' ');
  const LOSSY = { loss: 0.3, dup: 0.2, maxDelay: 6 };

  // -- Scenarios -----------------------------------------------------------------
  const scenarios = [];
  function scenario(name, fn) { scenarios.push({ name, fn }); }

  scenario('1 mate do pastor, rede perfeita', (env) => {
    const P = makePair(env, {}, 1);
    expect(startGame(P), 'partida não começou');
    const hs = P.host.match.state, gs = P.guest.match.state;
    expect(hs.myColor && gs.myColor && hs.myColor !== gs.myColor, 'cores iguais ou vazias');
    eq(hs.names, gs.names, 'nomes');
    expect(playScript(P, SCHOLAR), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' });
    const w = P.byColor('w');
    expect(w.ev.end.length === 1 && P.byColor('b').ev.end.length === 1, 'evento end não veio uma vez em cada lado');
    expect(w.ev.move.filter(e => e.by === 'peer').length === 3, 'brancas não viram 3 lances do outro');
    expect(P.host.ev.sync.length === 0 && P.guest.ev.sync.length === 0, 'houve sync numa rede perfeita');
    return summary(P);
  });

  scenario('2 mate do pastor com 30% de perda + duplicação + reordenação (10 sementes)', (env) => {
    const out = [];
    for (let seed = 1; seed <= 10; seed++) {
      const P = makePair(env, LOSSY, 100 + seed);
      expect(startGame(P), 'semente ' + seed + ': partida não começou');
      expect(playScript(P, SCHOLAR), 'semente ' + seed + ': não convergiu: ' + summary(P));
      bothResult(P, { winner: 'w', reason: 'mate' }, 'semente ' + seed);
      for (const s of P.sides) expect(s.ev.end.length >= 1 && s.ev.start.length === 1, 'semente ' + seed + ': eventos start/end');
      out.push(P.bus.dropped + 'p/' + P.bus.duplicated + 'd/' + P.ticks + 't');
    }
    return '10 partidas iguais nos dois lados (perdidas/duplicadas/ticks): ' + out.join(' ');
  });

  scenario('3 roque dos dois lados (pequeno pelo toque na torre, grande pelo toque na torre)', (env) => {
    const g0 = env.rules.create();
    eq(g0.castleTargetFromRookTap('e1', 'h1'), null, 'roque na posição inicial');
    const P = makePair(env, LOSSY, 3);
    expect(startGame(P), 'partida não começou');
    const moves = ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'f1c4', 'c8e6', 'tap:e1:h1', 'd8d7', 'b1c3', 'b8c6', 'd2d3', 'tap:e8:a8'];
    expect(playScript(P, moves), 'não convergiu: ' + summary(P));
    const b = P.byColor('b'), w = P.byColor('w');
    const wc = b.ev.move.find(e => e.info.uci === 'e1g1');
    const bc = w.ev.move.find(e => e.info.uci === 'e8c8');
    expect(wc && bc, 'lances de roque não chegaram ao outro lado');
    eq(wc.info.castle, { rookFrom: 'h1', rookTo: 'f1' }, 'roque pequeno (visto pelas pretas)');
    eq(bc.info.castle, { rookFrom: 'a8', rookTo: 'd8' }, 'roque grande (visto pelas brancas)');
    const at = {};
    for (const p of P.host.match.state.game.pieces()) at[p.square] = p.color + p.type;
    eq([at.g1, at.f1, at.c8, at.d8, at.e1 || null, at.h1 || null, at.a8 || null], ['wk', 'wr', 'bk', 'br', null, null, null], 'casas depois dos roques');
    expect(w.ev.move.find(e => e.info.uci === 'e1g1' && e.by === 'me'), 'MoveInfo local do roque');
    const tg = env.rules.create(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']).legalTargets('e1');
    expect(tg.some(t => t.to === 'g1' && t.castle), 'legalTargets não marca castle');
    return summary(P);
  });

  scenario('4 en passant (captured.square correto)', (env) => {
    const P = makePair(env, LOSSY, 4);
    expect(startGame(P), 'partida não começou');
    const moves = ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6'];
    const pre = env.rules.create(moves.slice(0, 4)).legalTargets('e5');
    expect(pre.some(t => t.to === 'd6' && t.capture), 'legalTargets: d6 não é captura');
    expect(playScript(P, moves), 'não convergiu: ' + summary(P));
    for (const s of P.sides) {
      const e = s.ev.move.find(x => x.info.uci === 'e5d6');
      expect(e, s.name + ': sem MoveInfo de e5d6');
      eq(e.info.captured, { type: 'p', color: 'b', square: 'd5' }, s.name + ': captured');
      const sq = s.match.state.game.pieces().map(p => p.square);
      expect(sq.indexOf('d5') < 0 && sq.indexOf('d6') >= 0 && sq.length === 31, s.name + ': tabuleiro depois do en passant');
    }
    return summary(P);
  });

  scenario('5 promoção a dama e a cavalo', (env) => {
    const base = ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'b8c6'];
    const g = env.rules.create(base);
    eq(g.legalTargets('b7').map(t => [t.to, t.promotion, t.capture]), [['b8', true, false], ['a8', true, true]], 'legalTargets da promoção');
    eq(g.applyUci('b7a8'), null, 'promoção sem o 5o caractere foi aceita');
    eq(env.rules.create().applyUci('e2e4q'), null, '5o caractere num lance comum foi aceito');
    const res = [];
    for (const promo of ['q', 'n']) {
      const P = makePair(env, LOSSY, promo === 'q' ? 51 : 52);
      expect(startGame(P), 'partida não começou');
      expect(playScript(P, base.concat(['b7a8' + promo])), promo + ': não convergiu: ' + summary(P));
      for (const s of P.sides) {
        const e = s.ev.move.find(x => x.info.uci === 'b7a8' + promo);
        expect(e, s.name + ': sem MoveInfo');
        expect(e.info.promotion === promo && e.info.piece === 'p', s.name + ': promotion ' + e.info.promotion);
        eq(e.info.captured, { type: 'r', color: 'b', square: 'a8' }, s.name + ': captured');
        const a8 = s.match.state.game.pieces().find(p => p.square === 'a8');
        eq(a8, { square: 'a8', type: promo, color: 'w' }, s.name + ': peça em a8');
      }
      res.push(promo + ': ' + summary(P));
    }
    return res.join(' | ');
  });

  scenario('6 afogamento', (env) => {
    const P = makePair(env, LOSSY, 6);
    expect(startGame(P), 'partida não começou');
    const moves = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' ');
    expect(playScript(P, moves), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: null, reason: 'stalemate' });
    return summary(P);
  });

  scenario('7 três repetições', (env) => {
    const P = makePair(env, LOSSY, 7);
    expect(startGame(P), 'partida não começou');
    const moves = 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'.split(' ');
    expect(playScript(P, moves), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: null, reason: 'threefold' });
    eq(P.host.match.state.game.ply(), 8, 'terminou no lance certo');
    return summary(P);
  });

  scenario('8 material insuficiente', (env) => {
    const P = makePair(env, LOSSY, 8);
    expect(startGame(P), 'partida não começou');
    const moves = INSUFFICIENT.split(' ');
    expect(playScript(P, moves), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: null, reason: 'insufficient' });
    eq(P.host.match.state.game.ply(), moves.length, 'terminou no lance certo');
    return summary(P);
  });

  scenario('9 desistência (com 20% de perda)', (env) => {
    const P = makePair(env, { loss: 0.2, dup: 0.1, maxDelay: 3 }, 9);
    expect(startGame(P), 'partida não começou');
    expect(playScript(P, ['e2e4', 'e7e5', 'g1f3']), 'não convergiu antes: ' + summary(P));
    const g = P.guest;
    const gc = g.match.state.myColor;
    expect(g.match.resign(), 'resign() recusado');
    expect(!g.match.resign(), 'segundo resign() aceito');
    expect(P.settle(), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: gc === 'w' ? 'b' : 'w', reason: 'resign' });
    expect(P.host.match.play('b8c6') === null && P.guest.match.play('b8c6') === null, 'lance aceito depois do fim');
    return summary(P);
  });

  scenario('10 oferta de empate recusada (e uma que expira) e depois aceita', (env) => {
    const P = makePair(env, LOSSY, 10);
    expect(startGame(P), 'partida não começou');
    const W = P.byColor('w'), B = P.byColor('b');
    expect(!W.match.offerDraw(), 'oferta antes de qualquer lance foi aceita');
    expect(playScript(P, ['e2e4']), 'e2e4');
    expect(!B.match.offerDraw(), 'oferta na própria vez foi aceita');
    expect(W.match.offerDraw(), 'brancas não puderam oferecer');
    expect(!W.match.offerDraw(), 'segunda oferta no mesmo lance');
    expect(P.until(() => B.ev.offer.length > 0, 400), 'pretas não receberam a oferta');
    eq(B.match.state.drawOffer, { from: 'peer', ply: 1 }, 'drawOffer nas pretas');
    expect(B.match.answerDraw(false), 'answerDraw(false)');
    expect(P.until(() => W.ev.offerAnswer.length > 0, 400), 'brancas não receberam a resposta');
    eq(W.ev.offerAnswer[0], { ok: false }, 'resposta');
    expect(W.match.state.drawOffer === null && !W.match.state.result, 'estado depois da recusa');
    // Black offers after its move; White moves instead: the offer expires.
    expect(playScript(P, ['e2e4', 'e7e5']), 'e7e5');
    expect(B.match.offerDraw(), 'pretas não puderam oferecer');
    expect(P.until(() => W.ev.offer.length > 0, 400), 'brancas não receberam a oferta');
    expect(playScript(P, ['e2e4', 'e7e5', 'g1f3']), 'g1f3');
    expect(B.match.state.drawOffer === null && W.match.state.drawOffer === null, 'oferta não expirou com o lance');
    expect(!W.match.answerDraw(true), 'aceitou oferta expirada');
    // Black moves, White moves and offers, Black accepts.
    expect(playScript(P, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']), 'f1c4');
    expect(W.match.offerDraw(), 'segunda oferta das brancas');
    expect(P.until(() => B.ev.offer.length > 1, 400), 'pretas não receberam a 2a oferta');
    expect(B.match.answerDraw(true), 'answerDraw(true)');
    expect(P.settle(), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: null, reason: 'agreement' });
    expect(W.ev.offerAnswer.length === 2 && W.ev.offerAnswer[1].ok === true, 'brancas não viram o aceite');
    return summary(P);
  });

  scenario('11 lance fora de vez, ilegal ou com fh errado vindo do convidado é recusado (st)', (env) => {
    const P = makePair(env, {}, 11);
    expect(startGame(P), 'partida não começou');
    const H = P.host, G = P.guest;
    const gc = G.match.state.myColor;
    // Get to a point where it is the HOST's turn.
    const script = SCHOLAR;
    const upto = gc === 'w' ? 1 : 2;
    expect(playScript(P, script.slice(0, upto)), 'início');
    const official = H.match.state.game.moves();
    const send = (payload) => P.bus.send('guest', 'mv', Object.assign({ gid: G.match.state.gid }, payload));
    // (a) Out of turn: a buggy guest moves the host's piece on the host's turn.
    const hostMove = allMoves(H.match.state.game)[0];
    const bad = env.rules.create(official.concat([hostMove]));
    G.match.state.game = bad;
    send({ ply: bad.ply(), uci: hostMove, fh: bad.fenHash() });
    expect(P.settle(400), '(a) não voltou à posição oficial: ' + summary(P));
    eq(G.match.state.game.moves(), official, '(a) lances do convidado');
    eq(H.match.state.game.moves(), official, '(a) o anfitrião mudou');
    expect(G.ev.sync.length === 1, '(a) convidado não recebeu sync');
    // (b) Illegal move, on the guest's turn.
    expect(playScript(P, script.slice(0, upto + 1)), 'lance do anfitrião');
    const off2 = H.match.state.game.moves();
    send({ ply: off2.length + 1, uci: 'e1e8', fh: '00000000' });
    // (c) Legal move but a different position hash (desync), with the guest's
    //     own view changed too: it must come back.
    const legal = allMoves(G.match.state.game)[0];
    const g2 = env.rules.create(off2.concat([legal]));
    G.match.state.game = g2;
    send({ ply: g2.ply(), uci: legal, fh: 'deadbeef' });
    // (d) Skipped ply.
    send({ ply: off2.length + 3, uci: legal, fh: g2.fenHash() });
    expect(P.settle(400), '(b-d) não convergiu: ' + summary(P));
    eq(G.match.state.game.moves(), off2, '(b-d) lances do convidado');
    eq(H.match.state.game.moves(), off2, '(b-d) o anfitrião mudou');
    expect(G.ev.sync.length === 2, '(b-d) convidado: ' + G.ev.sync.length + ' syncs');
    const sy = G.ev.sync[1];
    expect(sy.pieces.length === 32 && sy.lastMove && sy.lastMove.to === off2[off2.length - 1].slice(2, 4), '(b-d) payload do sync');
    // (e) An st that crossed the guest's pending move on the wire (no rej):
    //     the move is NOT taken back; it still reaches the host.
    const before = off2.slice();
    expect(G.match.play(SCHOLAR[before.length]), '(e) play');
    P.bus.send('host', 'st', { gid: G.match.state.gid, moves: before, result: null });
    expect(P.settle(400), '(e) não convergiu: ' + summary(P));
    eq(H.match.state.game.moves(), before.concat([SCHOLAR[before.length]]), '(e) lance do convidado não chegou');
    expect(G.ev.sync.length === 2, '(e) st cruzado tirou o lance do convidado (' + G.ev.sync.length + ' syncs)');
    // And the game goes on normally.
    expect(playScript(P, SCHOLAR), 'depois: não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' });
    return summary(P);
  });

  scenario('12 queda e volta da conexão no meio da partida (sala lost)', (env) => {
    const P = makePair(env, { loss: 0.1, dup: 0.1, maxDelay: 2 }, 12);
    expect(startGame(P), 'partida não começou');
    let downs = 0;
    const cut = (P2, s) => {
      // The side about to move plays while the link is down; it comes back 10 s later.
      P2.bus.setDown(true);
      downs++;
      const st = s.match.state;
      const uci = SCHOLAR[st.game.ply()];
      expect(s.match.play(uci), 'play durante a queda');
      P2.tick(40);
      expect(P2.host.match.state.game.ply() !== P2.guest.match.state.game.ply(), 'lance passou com a rede caída');
      P2.bus.setDown(false);
    };
    expect(playScript(P, SCHOLAR, { 2: cut, 3: cut, 6: cut }), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' });
    eq(downs, 3, 'quedas');
    expect(P.host.match.state.game.fenHash() === P.guest.match.state.game.fenHash(), 'fenHash diferente');
    // Down while nobody moves, then the guest's "need" after coming back.
    return summary(P);
  });

  scenario('13 duas partidas seguidas com cores alternadas', (env) => {
    const P = makePair(env, LOSSY, 13);
    expect(startGame(P), '1a partida não começou');
    const g1 = P.host.match.state.gid, w1 = P.host.match.state.white, n1 = P.host.match.state.names;
    expect(playScript(P, SCHOLAR), '1a: não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' }, '1a');
    expect(P.host.match.backToRoom() && P.guest.match.backToRoom(), 'backToRoom');
    expect(P.host.match.state.phase === 'idle', 'fase depois de backToRoom');
    // Host ready, guest not: no game. Not even with a stale "ready" from
    // before the first game.
    expect(P.host.match.setReady(true), 'setReady anfitrião');
    P.tick(20);
    P.bus.send('guest', 'lobby', { name: 'Convidado', ready: true, lg: null });
    P.tick(2);
    expect(P.host.match.state.phase === 'ready', 'começou sem o convidado pronto (' + P.host.match.state.phase + ')');
    expect(P.guest.match.setReady(true), 'setReady convidado');
    expect(P.until(() => P.host.match.state.phase === 'playing' && P.guest.match.state.phase === 'playing', 1000), '2a partida não começou');
    const s2 = P.host.match.state;
    expect(s2.gid !== g1 && P.guest.match.state.gid === s2.gid, 'gid da 2a partida');
    expect(s2.white !== w1, 'cores não alternaram (' + w1 + ' -> ' + s2.white + ')');
    eq(s2.names, { w: n1.b, b: n1.w }, 'nomes por cor na 2a');
    expect(P.guest.match.state.myColor !== P.guest.ev.start[0].myColor, 'convidado não trocou de cor');
    expect(P.host.match.state.result === null && P.host.match.state.game.ply() === 0, '2a partida não começou do zero');
    expect(playScript(P, SCHOLAR), '2a: não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' }, '2a');
    expect(P.host.ev.start.length === 2 && P.guest.ev.start.length === 2, 'eventos start');
    return '1a ' + g1 + ' brancas=' + w1 + ', 2a ' + s2.gid + ' brancas=' + s2.white + '; ' + summary(P);
  });

  scenario('14 extra: partidas aleatórias com rede ruim, quedas, oferta e desistência (8 sementes)', (env) => {
    const out = [];
    for (let seed = 1; seed <= 8; seed++) {
      const P = makePair(env, LOSSY, 1400 + seed);
      const rnd = seeded(9000 + seed);
      expect(startGame(P), 'semente ' + seed + ': partida não começou');
      const LIMIT = 50;
      let guard = 0;
      while (guard++ < 20000) {
        const hs = P.host.match.state, gs = P.guest.match.state;
        if (hs.result && gs.result && P.quiet() && P.converged()) break;
        if (rnd() < 0.004 && !P.bus.down) P.bus.setDown(true);
        else if (P.bus.down && rnd() < 0.05) P.bus.setDown(false);
        for (const s of P.sides) {
          const st = s.match.state;
          if (st.drawOffer && st.drawOffer.from === 'peer') s.match.answerDraw(rnd() < 0.5);
          if (!s.match.canPlay()) continue;
          if (st.game.ply() >= LIMIT) { if (rnd() < 0.3) s.match.resign(); continue; }
          if (rnd() < 0.3) continue; // thinking
          const ms = allMoves(st.game);
          s.match.play(ms[Math.floor(rnd() * ms.length)]);
          if (rnd() < 0.05) s.match.offerDraw();
        }
        P.tick();
      }
      P.bus.setDown(false);
      expect(P.settle(2000), 'semente ' + seed + ': não convergiu: ' + summary(P));
      const r = P.host.match.state.result;
      expect(r, 'semente ' + seed + ': sem resultado');
      out.push(r.reason + '@' + P.host.match.state.game.ply());
    }
    return 'finais iguais nos dois lados: ' + out.join(' ');
  });

  // -- Extra scenarios from the adversarial review --------------------------------

  // The guest's page reloads: a new copy of rules + match on a new fake room
  // (same bus), and the host's room sees the new page (like src/room.js).
  function reloadGuest(P, env, seed) {
    const room = makeRoom('guest', 'Convidado', P.bus);
    room.mp.peer.nonce = 'PAGE01';
    const side = makeSide(env, room, seed);
    side.name = 'guest';
    const hp = P.host.room.mp.peer;
    hp.nonce = 'PAGE' + seed; hp.ready = false; hp.lg = null;
    P.guest = side;
    P.sides = [P.host, side];
    return side;
  }

  scenario('15 extra: oferta de empate sobrevive a um st (queda e need logo depois da oferta)', (env) => {
    const P = makePair(env, {}, 15);
    expect(startGame(P), 'partida não começou');
    const G = P.guest, H = P.host;
    const moves = G.match.state.myColor === 'w' ? ['e2e4'] : ['e2e4', 'e7e5'];
    expect(playScript(P, moves.slice(0, -1)), 'início');
    P.bus.setDown(true);
    expect(G.match.play(moves[moves.length - 1]), 'play');
    expect(G.match.offerDraw(), 'offerDraw');
    P.tick(4);
    // Link back, but every offer on the wire is lost until the guest's need
    // (sent when the room leaves "lost") has been answered by an st.
    const send = P.bus.send;
    P.bus.send = (f, ev, p) => (ev === 'offer' ? (P.bus.sent++, true) : send(f, ev, p));
    P.bus.down = false;
    P.tick(4);
    P.bus.setDown(false);
    P.tick(8);
    P.bus.send = send;
    expect(P.until(() => H.match.state.drawOffer, 200), 'a oferta nunca chegou ao anfitrião (convidado: ' +
      JSON.stringify(G.match.state.drawOffer) + ', outbox ' + G.match.debug().outbox + ')');
    expect(H.match.answerDraw(true), 'answerDraw');
    expect(P.settle(), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: null, reason: 'agreement' });
    return summary(P);
  });

  scenario('16 extra: segunda oferta no mesmo lance depois de recusada é barrada', (env) => {
    const P = makePair(env, {}, 16);
    expect(startGame(P), 'partida não começou');
    const W = P.byColor('w'), B = P.byColor('b');
    expect(playScript(P, ['e2e4']), 'e2e4');
    expect(W.match.offerDraw(), 'offerDraw');
    expect(P.until(() => B.match.state.drawOffer, 100), 'oferta não chegou');
    expect(B.match.answerDraw(false), 'answerDraw(false)');
    expect(P.until(() => W.ev.offerAnswer.length === 1, 100), 'resposta não chegou');
    expect(!W.match.offerDraw(), 'segunda oferta no mesmo lance aceita (o outro lado a ignoraria e ela ficaria pendurada)');
    expect(playScript(P, ['e2e4', 'e7e5', 'g1f3']), 'lances');
    expect(W.match.offerDraw(), 'oferta no lance seguinte recusada');
    return summary(P);
  });

  scenario('17 extra: start chega antes do chess.js (bridge ainda carregando)', (env) => {
    const P = makePair(env, LOSSY, 17);
    const Chess = P.guest.ns.Chess;
    P.guest.ns.Chess = undefined;
    P.host.match.setReady(true);
    P.guest.match.setReady(true);
    P.tick(30);
    expect(P.guest.match.state.phase === 'ready' && !P.guest.match.state.game, 'convidado mudou de estado sem chess.js');
    P.guest.ns.Chess = Chess;
    expect(playScript(P, SCHOLAR), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' });
    return summary(P);
  });

  scenario('18 extra: convidado recarrega no meio da partida, na vez dele, e o st depois do sack se perde', (env) => {
    const P = makePair(env, LOSSY, 18);
    expect(startGame(P), 'partida não começou');
    const upto = P.guest.match.state.myColor === 'w' ? 2 : 3;
    expect(playScript(P, SCHOLAR.slice(0, upto)), 'início');
    const G = reloadGuest(P, env, 18);
    const send = P.bus.send;
    let lost = 0;
    P.bus.send = (f, ev, p) => (ev === 'st' && !lost++ ? (P.bus.sent++, true) : send(f, ev, p));
    expect(P.until(() => P.converged() && P.quiet(), 600), 'convidado não recuperou a partida: ' + summary(P));
    P.bus.send = send;
    expect(lost >= 1 && G.ev.start.length === 1 && G.ev.sync.length >= 1, 'start/sync no convidado novo: st perdidos ' + lost + ', start ' + G.ev.start.length + ', sync ' + G.ev.sync.length);
    expect(playScript(P, SCHOLAR), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' });
    return summary(P);
  });

  scenario('19 extra: mate do convidado recusado pelo anfitrião depois de ele voltar à sala', (env) => {
    const P = makePair(env, {}, 19);
    expect(startGame(P), 'partida não começou');
    if (P.guest.match.state.myColor !== 'w') {
      // Second game: colors alternate, so the guest gets White.
      expect(P.host.match.resign(), 'resign');
      expect(P.settle(), 'fim da 1a');
      P.host.match.backToRoom(); P.guest.match.backToRoom();
      expect(startGame(P), '2a partida não começou');
    }
    const G = P.guest;
    expect(G.match.state.myColor === 'w', 'convidado não está de brancas');
    expect(playScript(P, SCHOLAR.slice(0, 6)), 'início');
    // Desync: the host refuses the guest's (mating) move.
    const send = P.bus.send;
    P.bus.send = (f, ev, p) => send(f, ev, (ev === 'mv' && f === 'guest') ? Object.assign({}, p, { fh: 'deadbeef' }) : p);
    expect(G.match.play('h5f7') && G.match.state.phase === 'ended', 'mate local');
    expect(G.match.backToRoom() && G.match.setReady(true), 'voltar à sala e PRONTO');
    P.tick(20);
    P.bus.send = send;
    const s = G.match.state;
    expect(s.phase === 'playing' && !s.result && !s.meReady && s.game.ply() === 6, 'convidado não voltou à partida: fase ' + s.phase + ', ply ' + s.game.ply());
    expect(P.host.match.state.phase === 'playing', 'anfitrião saiu da partida');
    expect(playScript(P, SCHOLAR), 'não convergiu: ' + summary(P));
    bothResult(P, { winner: 'w', reason: 'mate' });
    return summary(P);
  });

  scenario('20 extra: empate pela regra dos 50 lances (resultado de rules)', (env) => {
    const win = { Xadrez: { Chess: class extends env.Chess { constructor() { super('8/8/8/4k3/8/8/8/R3K3 w - - 99 80'); } } } };
    // eslint-disable-next-line no-new-func
    new Function('window', env.rulesSrc)(win);
    const g = win.Xadrez.rules.create();
    eq(g.result(), null, 'antes do 100o meio-lance');
    expect(g.applyUci('a1a2'), 'lance');
    eq(g.result(), { winner: null, reason: 'fifty' }, 'depois do 100o meio-lance');
    return 'ok';
  });

  // Found by a search (random games biased to captures), checked with chess.js:
  // 58 plies, ends in insufficient material (K+N vs K), no other ending before.
  const INSUFFICIENT = 'b2b4 b7b6 g1f3 h7h5 c2c3 c7c5 b4c5 b6c5 d1a4 d8a5 a4d7 b8d7 a2a3 a5a3 c1a3 h8h7 a3c5 d7c5 a1a7 a8a7 f3g5 a7c7 g5h7 c5e4 h7f8 e4d2 b1d2 c7c3 e2e4 e8f8 h2h3 c8h3 g2h3 c3h3 f1h3 g7g6 h3g4 h5g4 d2c4 f7f6 c4e3 f8g7 e3g4 g7f7 f2f4 f7g7 g4f6 e7f6 h1h8 g7h8 f4f5 g8h6 f5g6 h8g7 e4e5 g7g6 e5f6 g6f6';

  // ================================================================================
  // -- F2: full stack (real net.js + room.js + match.js + store.js + history.js) ----
  // ================================================================================
  // Each "page" is one load of the game: its own window.Xadrez built from the
  // real sources, on a DEVICE (localStorage, user agent, network on/off) and
  // in a TAB (sessionStorage). The sockets talk to a fake Supabase Realtime
  // (Phoenix join/heartbeat/broadcast, self:false) with 30 ms latency. Time
  // is simulated (setTimeout/setInterval/performance.now/Date), so 10 minutes
  // of "connection lost" take a fraction of a second. A page can be KILLED
  // (Android killing the app: no pagehide, its socket just goes silent) or
  // RELOADED (pagehide -> bye, then killed); a new page on the same device
  // and tab gets the same storage, as on the phone.

  const BASE_DATE = Date.UTC(2026, 11, 13, 21, 0, 0);
  const APK_UA = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/159 Mobile Safari/537.36 XadrezApp/0.3';
  const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1';
  const PGRST205 = { code: 'PGRST205', details: null, hint: null, message: "Could not find the table 'public.partidas' in the schema cache" };

  function makeStorage() {
    const d = Object.create(null);
    return {
      getItem(k) { return k in d ? d[k] : null; },
      setItem(k, v) { d[k] = String(v); },
      removeItem(k) { delete d[k]; },
      _d: d
    };
  }

  function fakeResponse(status, body) {
    const text = body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
    return Promise.resolve({ status, ok: status >= 200 && status < 300, text: () => Promise.resolve(text) });
  }
  // Default for the game pages: the table doesn't exist yet (as tonight).
  function fetchMissingTable() { return fakeResponse(404, PGRST205); }

  const tickMicro = () => new Promise(r => setTimeout(r, 0));
  async function drain(n) { for (let i = 0; i < (n || 5); i++) await tickMicro(); }

  function makeWorld(env, seed) {
    const W = { ms: 0, skew: 0, seq: 0, timers: [], sockets: [], latency: 30, rnd: seeded(seed || 1), filter: null, pages: [] };
    W.now = () => BASE_DATE + W.ms + W.skew;
    W.addTimer = (page, delay, fn, interval) => {
      const t = { id: ++W.seq, at: W.ms + Math.max(0, +delay || 0), fn, interval, page };
      W.timers.push(t);
      return t.id;
    };
    W.clearTimer = (id) => { const i = W.timers.findIndex(t => t.id === id); if (i >= 0) W.timers.splice(i, 1); };
    W.run = (ms) => {
      const end = W.ms + ms;
      for (;;) {
        let best = null;
        for (const t of W.timers) if (t.at <= end && (!best || t.at < best.at || (t.at === best.at && t.id < best.id))) best = t;
        if (!best) { W.ms = end; return; }
        W.ms = best.at;
        if (best.interval) best.at += best.interval; else W.timers.splice(W.timers.indexOf(best), 1);
        if (best.page && best.page.dead) { W.clearTimer(best.id); continue; }
        try { best.fn(); } catch (e) { (W.errors = W.errors || []).push(String((e && e.stack) || e)); }
      }
    };
    W.until = (cond, maxMs, step) => {
      for (let t = 0; t <= (maxMs || 30000); t += (step || 50)) { if (cond()) return true; W.run(step || 50); }
      return cond();
    };
    const linkUp = (page) => !page.dead && !page.device.netDown;
    W.deliver = (sock, obj) => {
      W.addTimer(null, W.latency, () => {
        if (sock.readyState !== 1 || !linkUp(sock.page)) return;
        if (sock.onmessage) sock.onmessage({ data: JSON.stringify(obj) });
      }, 0);
    };
    W.connect = (page, url) => {
      const sock = {
        url, page, readyState: 0, bufferedAmount: 0, topics: new Set(),
        onopen: null, onmessage: null, onclose: null, onerror: null,
        send(data) { if (sock.readyState === 1 && linkUp(page)) W.fromClient(sock, data); },
        close() { sock.readyState = 3; W.sockets = W.sockets.filter(s => s !== sock); }
      };
      W.sockets.push(sock);
      W.addTimer(null, W.latency, () => {
        if (sock.readyState !== 0 || !linkUp(page)) return; // no network: never opens (net.js times out)
        sock.readyState = 1;
        if (sock.onopen) sock.onopen();
      }, 0);
      return sock;
    };
    W.fromClient = (sock, data) => {
      const m = JSON.parse(data);
      if (m.topic === 'phoenix' && m.event === 'heartbeat') {
        W.deliver(sock, { topic: 'phoenix', event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: {} } });
        return;
      }
      if (m.event === 'phx_join') {
        sock.topics.add(m.topic);
        W.deliver(sock, { topic: m.topic, event: 'phx_reply', ref: m.ref, join_ref: m.join_ref, payload: { status: 'ok', response: {} } });
        return;
      }
      if (m.event === 'phx_leave') { sock.topics.delete(m.topic); return; }
      if (m.event !== 'broadcast') return;
      const ev = m.payload && m.payload.event;
      for (const s of W.sockets) {
        if (s === sock || s.readyState !== 1 || !s.topics.has(m.topic)) continue;
        if (W.filter && !W.filter(sock.page, s.page, ev, m.payload.payload)) continue;
        W.deliver(s, { topic: m.topic, event: 'broadcast', payload: m.payload });
      }
    };
    return W;
  }

  function makeDevice(name, ua) { return { name, ua, ls: makeStorage(), netDown: false, fetch: null }; }
  function makeTab() { return { ss: makeStorage() }; }

  // One page load. opts: { tab, chess:false (bridge still loading), fetch, files }
  function makePage(W, env, device, opts) {
    opts = opts || {};
    const page = { W, device, tab: opts.tab || makeTab(), dead: false, listeners: Object.create(null), logs: [] };
    const SimDate = function (...a) { return a.length ? new Date(...a) : new Date(W.now()); };
    SimDate.now = () => W.now();
    SimDate.parse = Date.parse;
    SimDate.UTC = Date.UTC;
    const win = {
      Xadrez: { diag: { log: (m) => page.logs.push((W.ms / 1000).toFixed(2) + ' ' + m) } },
      localStorage: device.ls,
      sessionStorage: page.tab.ss,
      crypto: { getRandomValues(buf) { for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(W.rnd() * 4294967296); return buf; } },
      addEventListener(type, fn) { (page.listeners[type] = page.listeners[type] || []).push(fn); },
      removeEventListener() {},
      dispatchEvent() {},
      fetch: (url, o) => (opts.fetch || device.fetch || fetchMissingTable)(url, o)
    };
    win.top = win;
    if (opts.chess !== false) win.Xadrez.Chess = env.Chess;
    const nav = { userAgent: device.ua };
    const perf = { now: () => W.ms };
    const doc = { hidden: false, addEventListener() {}, body: null, createElement() { return { style: {} }; } };
    const loc = { search: opts.search || '', origin: 'https://x.test', pathname: '/xadrez/' };
    const hist = { replaceState() {} };
    const WS = function (url) { return W.connect(page, url); };
    const st = (fn, d) => W.addTimer(page, d, fn, 0);
    const si = (fn, d) => W.addTimer(page, d, fn, Math.max(1, +d || 0));
    const ct = (id) => W.clearTimer(id);
    const files = opts.files || ['configSrc', 'storeSrc', 'historySrc', 'netSrc', 'roomSrc', 'rulesSrc', 'matchSrc'];
    const src = files.map(f => { if (!env[f]) throw new Error('fonte ausente: ' + f); return env[f]; }).join('\n;\n');
    // eslint-disable-next-line no-new-func
    new Function('window', 'document', 'navigator', 'performance', 'location', 'history', 'WebSocket',
      'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', src)(
      win, doc, nav, perf, loc, hist, WS, st, ct, si, ct, SimDate);
    const ns = win.Xadrez;
    page.win = win; page.ns = ns;
    page.net = ns.net; page.room = ns.room; page.match = ns.match; page.hist = ns.history;
    page.fire = (type, e) => { for (const fn of (page.listeners[type] || []).slice()) fn(e || {}); };
    if (ns.match) {
      ns.match.rng = seeded(Math.floor(W.rnd() * 1e9));
      page.ev = { start: [], sync: [], end: [], resumed: [], move: [] };
      for (const k in page.ev) ns.match.on(k, (d) => page.ev[k].push(JSON.parse(JSON.stringify(d || {}))));
      // src/tick.js: room, then match, every 250 ms.
      let last = W.ms;
      si(() => {
        const dt = (W.ms - last) / 1000; last = W.ms;
        ns.room.update(dt);
        ns.match.update(dt);
      }, 250);
    }
    // Android kills the app: no pagehide, the socket goes silent.
    page.kill = () => {
      page.dead = true;
      W.timers = W.timers.filter(t => t.page !== page);
      for (const s of W.sockets) if (s.page === page) s.readyState = 3;
      W.sockets = W.sockets.filter(s => s.page !== page);
    };
    // Safari reloads the tab: pagehide (bye), then the page is gone.
    page.reload = () => { page.fire('pagehide', { persisted: false }); page.kill(); };
    W.pages.push(page);
    return page;
  }

  // Host on an APK, guest on an iPhone, connected in a room.
  function pairFS(W, env) {
    const S = { hostDev: makeDevice('poco', APK_UA), guestDev: makeDevice('iphone', IOS_UA) };
    S.hostTab = makeTab(); S.guestTab = makeTab();
    S.H = makePage(W, env, S.hostDev, { tab: S.hostTab });
    S.G = makePage(W, env, S.guestDev, { tab: S.guestTab });
    S.H.room.host('Ana');
    S.code = S.H.room.mp.code;
    S.G.room.join(S.code, 'Bia');
    if (!W.until(() => S.H.room.mp.peer && S.G.room.mp.peer && S.G.room.mp.welcomed, 10000)) throw new Error('não pareou');
    return S;
  }

  function startFS(W, a, b) {
    a.match.setReady(true); b.match.setReady(true);
    return W.until(() => a.match.state.phase === 'playing' && b.match.state.phase === 'playing' && a.match.state.game && b.match.state.game, 10000);
  }

  function convFS(a, b) {
    const x = a.match.state, y = b.match.state;
    if (!x.game || !y.game) return false;
    return x.gid === y.gid && x.game.moves().join() === y.game.moves().join() &&
      x.game.fenHash() === y.game.fenHash() && JSON.stringify(x.result) === JSON.stringify(y.result);
  }
  function quietFS(p) { const d = p.match.debug(); return !d.outbox.length && !d.needPending; }

  // Plays `moves` (whoever's turn it is plays moves[ply]) until both pages
  // have them all (or a result) and are quiet.
  function playFS(W, pages, moves, maxMs) {
    let err = null;
    const ok = W.until(() => {
      const [a, b] = pages();
      for (const p of [a, b]) {
        const st = p.match.state;
        if (!p.match.canPlay() || st.game.ply() >= moves.length) continue;
        if (!p.match.play(moves[st.game.ply()])) { err = 'play(' + moves[st.game.ply()] + ') recusado'; return true; }
      }
      return [a, b].every(p => p.match.state.game && (p.match.state.game.ply() >= moves.length || p.match.state.result)) &&
        convFS(a, b) && quietFS(a) && quietFS(b);
    }, maxMs || 60000, 100);
    if (err) throw new Error(err);
    return ok;
  }

  function sumFS(W, a, b) {
    const x = a.match.state, y = b.match.state;
    return 'ply ' + (x.game ? x.game.ply() : '-') + '/' + (y.game ? y.game.ply() : '-') +
      ', fim ' + JSON.stringify(x.result) + '/' + JSON.stringify(y.result) +
      ', t=' + (W.ms / 1000).toFixed(1) + ' s' + (W.errors ? ', ERROS: ' + W.errors.slice(0, 2).join(' | ') : '');
  }
  function logsOf(p, n) { return p.logs.slice(-(n || 12)).join(' / '); }

  function bothFS(a, b, r, msg) {
    eq(a.match.state.result, r, (msg || 'resultado') + ' (anfitrião)');
    eq(b.match.state.result, r, (msg || 'resultado') + ' (convidado)');
  }

  // A new page of the same device resuming its saved game (what src/ui.js does).
  function resumePage(W, env, device, tab, opts) {
    const p = makePage(W, env, device, Object.assign({ tab }, opts || {}));
    const saved = p.match.savedGame();
    if (!saved) return { p, saved: null, ok: false };
    const name = saved.names[saved.myColor];
    if (saved.role === 'host') p.room.host(name, saved.code); else p.room.join(saved.code, name, { auto: true });
    const ok = p.match.resume(saved);
    return { p, saved, ok };
  }

  scenario('21 F2: anfitrião morre no meio (Android mata o app) e retoma na mesma sala', async (env) => {
    const W = makeWorld(env, 21);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 4)), 'início: ' + sumFS(W, S.H, S.G));
    const before = S.H.match.savedGame();
    expect(before && before.role === 'host' && before.moves.length === 4 && before.code === S.code, 'anfitrião não salvou a partida: ' + JSON.stringify(before));
    expect(S.G.match.savedGame() && S.G.match.savedGame().role === 'guest', 'convidado não salvou a partida');
    const hostId = S.H.net.clientId;
    S.H.kill();
    W.run(15000);
    expect(S.G.room.mp.lost, 'convidado não ficou lost');
    const R = resumePage(W, env, S.hostDev, makeTab());
    const H2 = R.p;
    expect(H2.net.clientId === hostId, 'clientId do anfitrião mudou com o app recriado (APK guarda em localStorage)');
    expect(R.saved && R.ok, 'savedGame/resume falhou');
    expect(H2.room.mp.code === S.code && H2.room.mp.reopened, 'não reabriu o mesmo código');
    expect(H2.match.state.phase === 'playing' && H2.ev.start.length === 1 && H2.ev.start[0].resumed === true, 'start {resumed} no anfitrião novo');
    expect(H2.ev.sync.length === 1 && H2.ev.sync[0].pieces.length === 32, 'sync no anfitrião novo');
    expect(W.until(() => convFS(H2, S.G) && !S.G.room.mp.lost && H2.ev.resumed.length && S.G.ev.resumed.length && quietFS(S.G), 30000),
      'não retomou: ' + sumFS(W, H2, S.G) + ' | G: ' + logsOf(S.G) + ' | H2: ' + logsOf(H2));
    eq(H2.ev.resumed[0], { by: 'host' }, 'resumed no anfitrião');
    eq(S.G.ev.resumed[0], { by: 'host' }, 'resumed no convidado');
    expect(S.G.room.mp.peer.nonce === H2.net.pageNonce, 'convidado não travou na página nova');
    expect(playFS(W, () => [H2, S.G], SCHOLAR), 'depois da retomada: ' + sumFS(W, H2, S.G));
    bothFS(H2, S.G, { winner: 'w', reason: 'mate' });
    await drain();
    const q = H2.hist.pending();
    expect(q.length === 1 && q[0].gid === before.gid && q[0].plies === 7 && q[0].reason === 'mate' && q[0].moves === SCHOLAR.join(' '),
      'fila do histórico do anfitrião: ' + JSON.stringify(q));
    expect(/tabela/.test(H2.hist.status().erro), 'erro da tabela inexistente não registrado: ' + JSON.stringify(H2.hist.status()));
    expect(!S.G.hist.pending().length && S.G.hist.cached().some(r => r.gid === before.gid), 'convidado: fila/cache');
    expect(!H2.match.savedGame() && !S.G.match.savedGame(), 'partida terminada continua retomável');
    return sumFS(W, H2, S.G);
  });

  scenario('22 F2: convidado recarrega (mesmo clientId) e volta sozinho, com o chess.js chegando depois', async (env) => {
    const W = makeWorld(env, 22);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 3)), 'início');
    const gid = S.H.match.state.gid;
    const oldId = S.G.net.clientId;
    S.G.reload();
    W.run(3000);
    expect(!S.H.room.mp.peer, 'anfitrião não liberou o lugar depois do bye');
    const R = resumePage(W, env, S.guestDev, S.guestTab, { chess: false });
    const G2 = R.p;
    expect(G2.net.clientId === oldId, 'clientId do convidado mudou no reload (sessionStorage)');
    expect(R.saved && R.saved.role === 'guest' && R.saved.gid === gid && R.ok, 'savedGame/resume do convidado');
    expect(G2.room.mp.auto === true, 'join sem o auto');
    expect(G2.match.state.phase === 'playing' && !G2.match.state.game && G2.ev.start[0].resumed, 'sem chess.js: fase playing e game null');
    W.run(2000);
    G2.ns.Chess = env.Chess; // src/bridge.js terminou
    expect(W.until(() => convFS(S.H, G2) && S.H.ev.resumed.length && G2.ev.resumed.length && quietFS(G2), 30000),
      'não retomou: ' + sumFS(W, S.H, G2) + ' | G2: ' + logsOf(G2) + ' | H: ' + logsOf(S.H));
    eq(S.H.ev.resumed[0], { by: 'guest' }, 'resumed no anfitrião');
    eq(G2.ev.resumed[0], { by: 'guest' }, 'resumed no convidado');
    expect(G2.ev.sync.length >= 1, 'sem sync no convidado');
    expect(S.H.room.mp.peer.nonce === G2.net.pageNonce, 'lugar não voltou para a página nova');
    expect(playFS(W, () => [S.H, G2], SCHOLAR), 'depois: ' + sumFS(W, S.H, G2));
    bothFS(S.H, G2, { winner: 'w', reason: 'mate' });
    return sumFS(W, S.H, G2);
  });

  scenario('23 F2: convidado abre o link numa aba nova (clientId novo, mesmo nome) e retoma', async (env) => {
    const W = makeWorld(env, 23);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 2)), 'início');
    const R = resumePage(W, env, S.guestDev, makeTab());
    const G2 = R.p;
    expect(G2.net.clientId !== S.G.net.clientId, 'aba nova com o mesmo clientId');
    expect(R.ok, 'resume na aba nova');
    W.run(6000);
    expect(G2.room.mp.full && !G2.room.mp.peer && S.H.room.mp.peer.id === S.G.net.clientId,
      'aba nova tomou o lugar com a antiga viva e falando');
    S.G.kill(); // o Safari descartou a aba antiga
    expect(W.until(() => convFS(S.H, G2) && S.H.room.mp.peer.id === G2.net.clientId && G2.ev.resumed.length && S.H.ev.resumed.length && quietFS(G2), 30000),
      'não retomou: ' + sumFS(W, S.H, G2) + ' | G2: ' + logsOf(G2) + ' | H: ' + logsOf(S.H));
    eq(S.H.ev.resumed[0], { by: 'guest' }, 'resumed no anfitrião');
    expect(playFS(W, () => [S.H, G2], SCHOLAR), 'depois: ' + sumFS(W, S.H, G2));
    bothFS(S.H, G2, { winner: 'w', reason: 'mate' });
    return sumFS(W, S.H, G2);
  });

  // A pair where it is the GUEST's turn after `n` plies.
  function guestTurnFS(env, seed) {
    const W = makeWorld(env, seed);
    const S = pairFS(W, env);
    if (!startFS(W, S.H, S.G)) throw new Error('partida não começou');
    const n = S.G.match.state.myColor === 'w' ? 2 : 3;
    if (!playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, n))) throw new Error('início');
    return { W, S, n };
  }

  scenario('24 F2: lance pendente do convidado quando o anfitrião morre (+1 aceito, sem duplicar)', async (env) => {
    const out = [];
    // (a) The host dies before the move arrives: the resumed host takes it as its +1.
    {
      const { W, S, n } = guestTurnFS(env, 241);
      S.H.kill();
      expect(S.G.match.play(SCHOLAR[n]), '(a) play');
      W.run(12000);
      // The re-sent move is lost until the guest has re-locked onto the new
      // host page: the guest must accept the host's welcome (ply n) while its
      // own ply is n+1 (its pending move doesn't count: minPly).
      let H2 = null;
      W.filter = (from, to, ev) => !(from === S.G && ev === 'mv' && !(H2 && S.G.room.mp.peer.nonce === H2.net.pageNonce));
      const R = resumePage(W, env, S.hostDev, makeTab());
      H2 = R.p;
      expect(R.ok && R.saved.moves.length === n, '(a) anfitrião salvo com ' + (R.saved && R.saved.moves.length));
      expect(W.until(() => convFS(R.p, S.G) && quietFS(S.G) && quietFS(R.p), 30000), '(a) não convergiu: ' + sumFS(W, R.p, S.G) + ' | ' + logsOf(S.G));
      eq(R.p.match.state.game.moves(), SCHOLAR.slice(0, n + 1), '(a) lances do anfitrião');
      expect(!S.G.match.state.pending && S.G.ev.sync.length === 0, '(a) convidado reposicionado (' + S.G.ev.sync.length + ' sync)');
      expect(playFS(W, () => [R.p, S.G], SCHOLAR), '(a) fim');
      bothFS(R.p, S.G, { winner: 'w', reason: 'mate' }, '(a)');
      out.push('(a) ' + sumFS(W, R.p, S.G));
    }
    // (b) The host got the move and saved it, but died before its ack left.
    {
      const { W, S, n } = guestTurnFS(env, 242);
      W.filter = (from, to, ev) => !(from === S.H && ev === 'ack');
      expect(S.G.match.play(SCHOLAR[n]), '(b) play');
      expect(W.until(() => S.H.match.state.game.ply() === n + 1, 5000), '(b) lance não chegou');
      S.H.kill();
      W.filter = null;
      expect(S.G.match.state.pending, '(b) o convidado já tinha o ack');
      W.run(12000);
      const R = resumePage(W, env, S.hostDev, makeTab());
      expect(R.ok && R.saved.moves.length === n + 1, '(b) anfitrião não salvou antes do ack');
      expect(W.until(() => convFS(R.p, S.G) && quietFS(S.G) && quietFS(R.p), 30000), '(b) não convergiu: ' + sumFS(W, R.p, S.G));
      eq(R.p.match.state.game.moves(), SCHOLAR.slice(0, n + 1), '(b) duplicou ou perdeu o lance');
      expect(!S.G.match.state.pending, '(b) pendente');
      out.push('(b) ' + sumFS(W, R.p, S.G));
    }
    // (c) The guest reloads with its move unsent: the resumed page re-sends it.
    {
      const { W, S, n } = guestTurnFS(env, 243);
      W.filter = (from, to, ev) => !(from === S.G && ev === 'mv');
      expect(S.G.match.play(SCHOLAR[n]), '(c) play');
      W.run(1500);
      expect(S.H.match.state.game.ply() === n, '(c) lance passou');
      S.G.reload();
      W.filter = null;
      const R = resumePage(W, env, S.guestDev, S.guestTab);
      expect(R.ok && R.saved.moves.length === n + 1, '(c) convidado não salvou antes de enviar');
      expect(W.until(() => convFS(S.H, R.p) && quietFS(R.p), 30000), '(c) não convergiu: ' + sumFS(W, S.H, R.p));
      eq(S.H.match.state.game.moves(), SCHOLAR.slice(0, n + 1), '(c) lances do anfitrião');
      out.push('(c) ' + sumFS(W, S.H, R.p));
    }
    // (d) A guest record with THREE moves beyond the host's (tampered): refused, back to the host's.
    {
      const { W, S } = guestTurnFS(env, 244);
      const official = S.H.match.state.game.moves();
      S.G.reload();
      const key = 'xadrez-partida';
      const rec = JSON.parse(S.guestDev.ls.getItem(key));
      const g = env.rules.create(official);
      const extra = [];
      for (let i = 0; i < 3; i++) { const m = allMoves(g)[0]; g.applyUci(m); extra.push(m); } // guest, host, guest
      rec.moves = official.concat(extra);
      S.guestDev.ls.setItem(key, JSON.stringify(rec));
      const R = resumePage(W, env, S.guestDev, S.guestTab);
      expect(R.ok, '(d) resume');
      expect(W.until(() => convFS(S.H, R.p) && quietFS(R.p), 30000), '(d) não convergiu: ' + sumFS(W, S.H, R.p));
      eq(S.H.match.state.game.moves(), official, '(d) o anfitrião aceitou lances a mais');
      eq(R.p.match.state.game.moves(), official, '(d) o convidado não voltou ao registro do anfitrião');
      out.push('(d) ' + sumFS(W, S.H, R.p));
    }
    return out.join(' | ');
  });

  scenario('25 F2: terceiro aparelho continua recebendo full (na partida e na espera da retomada)', async (env) => {
    const W = makeWorld(env, 25);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 2)), 'início');
    const X = makePage(W, env, makeDevice('terceiro', IOS_UA), {});
    X.room.join(S.code, 'Bia'); // até com o mesmo nome
    W.run(8000);
    expect(X.room.mp.full && !X.room.mp.peer, '(a) terceiro entrou na partida');
    expect(S.H.room.mp.peer.id === S.G.net.clientId, '(a) lugar mudou');
    // (b) Host dies; the guest's network is down; a fourth phone knocks first.
    S.H.kill();
    S.guestDev.netDown = true;
    W.run(12000);
    const R = resumePage(W, env, S.hostDev, makeTab(), { chess: false }); // and its chess.js is late
    expect(R.ok && R.p.match.state.phase === 'playing' && !R.p.match.state.game, '(b) resume sem chess.js');
    // The same-name phone of (a) gives up: with the guest away it would now
    // get the seat back by name (a guest whose storage is gone, scenario 32).
    X.room.leave();
    const X2 = makePage(W, env, makeDevice('quarto', IOS_UA), {});
    X2.room.join(S.code, 'Zé');
    W.run(8000);
    expect(X2.room.mp.full && !X2.room.mp.peer && !R.p.room.mp.peer, '(b) estranho pegou o lugar reservado');
    S.guestDev.netDown = false;
    expect(W.until(() => R.p.room.mp.peer, 40000), '(b) convidado não sentou: ' + logsOf(S.G));
    W.run(3000);
    expect(!R.p.ev.resumed.length && !R.p.match.state.game, '(b) resumed antes de a partida retomada existir');
    R.p.ns.Chess = env.Chess;
    expect(W.until(() => convFS(R.p, S.G) && R.p.room.mp.peer && R.p.room.mp.peer.id === S.G.net.clientId && quietFS(S.G), 40000),
      '(b) convidado não voltou: ' + sumFS(W, R.p, S.G) + ' | ' + logsOf(S.G));
    W.run(6000);
    expect(X2.room.mp.full && !X2.room.mp.peer, '(b) quarto');
    expect(playFS(W, () => [R.p, S.G], SCHOLAR), 'fim');
    bothFS(R.p, S.G, { winner: 'w', reason: 'mate' });
    return sumFS(W, R.p, S.G);
  });

  scenario('26 F2: partida terminada (ou com mais de 24 h) não retoma', async (env) => {
    const W = makeWorld(env, 26);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR), 'mate');
    expect(!S.H.match.savedGame() && !S.G.match.savedGame(), 'terminada: savedGame não é null');
    const raw = JSON.parse(S.hostDev.ls.getItem('xadrez-partida'));
    expect(raw && raw.result && raw.result.reason === 'mate', 'resultado não foi salvo');
    expect(!S.H.match.resume(raw), 'resume aceitou partida terminada');
    S.H.kill();
    const H2 = makePage(W, env, S.hostDev, {});
    expect(!H2.match.savedGame(), 'página nova oferece partida terminada');
    // > 24 h
    const W2 = makeWorld(env, 262);
    const T = pairFS(W2, env);
    expect(startFS(W2, T.H, T.G), '2a partida não começou');
    expect(playFS(W2, () => [T.H, T.G], SCHOLAR.slice(0, 3)), '2a início');
    const s1 = T.H.match.savedGame();
    expect(s1, 'sem partida salva');
    T.H.kill(); T.G.kill();
    W2.skew += 25 * 3600 * 1000;
    const H3 = makePage(W2, env, T.hostDev, {});
    const G3 = makePage(W2, env, T.guestDev, { tab: T.guestTab });
    expect(!H3.match.savedGame() && !G3.match.savedGame(), 'partida de 25 h ainda retomável');
    expect(!H3.match.resume(s1), 'resume aceitou partida de 25 h');
    await drain();
    const q = H3.hist.pending();
    expect(q.length === 1 && q[0].gid === s1.gid && q[0].reason === 'abandoned' && q[0].winner === null && q[0].plies === 3,
      'partida vencida do anfitrião não foi para o histórico como abandonada: ' + JSON.stringify(q));
    expect(!G3.hist.pending().length, 'convidado gravou no servidor');
    expect(!H3.match.savedGame() && H3.hist.pending().length === 1, 'registrou duas vezes');
    return 'terminada e vencida (25 h) não retomam; vencida do anfitrião vai ao histórico como abandoned';
  });

  scenario('27 F2: ENCERRAR SEM RESULTADO só depois de 10 min sem conexão (relógio simulado)', async (env) => {
    const W = makeWorld(env, 27);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 2)), 'início');
    expect(S.G.match.lostFor() === 0 && !S.G.match.abandon(), 'abandon com a conexão boa');
    S.guestDev.netDown = true;
    W.run(5 * 60 * 1000);
    const l5 = S.G.match.lostFor();
    expect(l5 > 280 && l5 < 300, 'lostFor aos 5 min: ' + l5);
    expect(!S.G.match.abandon() && !S.G.match.state.result, 'abandon aos 5 min');
    W.run(5 * 60 * 1000 + 10000);
    expect(S.H.match.lostFor() >= 600, 'anfitrião: lostFor ' + S.H.match.lostFor());
    expect(S.G.match.abandon(), 'abandon depois de 10 min');
    eq(S.G.match.state.result, { winner: null, reason: 'abandoned' }, 'resultado no convidado');
    expect(S.G.match.state.phase === 'ended' && S.G.match.lostFor() === 0, 'fase/lostFor depois do abandon');
    expect(!S.G.match.savedGame(), 'abandonada continua retomável');
    await drain();
    expect(S.G.hist.cached().some(r => r.reason === 'abandoned' && r.winner === null) && !S.G.hist.pending().length, 'convidado: cache/fila');
    S.guestDev.netDown = false;
    expect(W.until(() => S.H.match.state.result && quietFS(S.G), 60000), 'anfitrião não soube do abandono: ' + sumFS(W, S.H, S.G) + ' | ' + logsOf(S.G));
    bothFS(S.H, S.G, { winner: null, reason: 'abandoned' });
    await drain();
    const q = S.H.hist.pending();
    expect(q.length === 1 && q[0].reason === 'abandoned' && q[0].winner === null && q[0].plies === 2, 'histórico do anfitrião: ' + JSON.stringify(q));
    return sumFS(W, S.H, S.G);
  });

  // A page with only config + store + history (no room), and a fake PostgREST.
  function histBench(env, seed, srvOpts) {
    const W = makeWorld(env, seed);
    const srv = Object.assign({ mode: 'missing', rows: Object.create(null), calls: [], dupStatus: 201 }, srvOpts || {});
    const fetch = (url, o) => {
      srv.calls.push({ url, method: o.method, headers: Object.assign({}, o.headers), body: o.body });
      if (srv.mode === 'down') return Promise.reject(new TypeError('Failed to fetch'));
      if (srv.mode === 'missing') return fakeResponse(404, PGRST205);
      if (srv.mode === 'bad') return fakeResponse(400, { code: '23514', message: 'new row violates check constraint' });
      if (o.method === 'POST') {
        const r = JSON.parse(o.body);
        if (srv.rows[r.gid]) return fakeResponse(srv.dupStatus, srv.dupStatus === 409 ? { code: '23505', message: 'duplicate key' } : null);
        srv.rows[r.gid] = r;
        return fakeResponse(201, null);
      }
      const q = new URLSearchParams(url.split('?')[1] || '');
      let rows = Object.keys(srv.rows).map(k => srv.rows[k]);
      const or = q.get('or');
      if (or) {
        srv.lastOr = or;
        const vals = [];
        or.replace(/\.eq\."((?:[^"\\]|\\.)*)"/g, (m0, v) => { vals.push(v.replace(/\\(.)/g, '$1')); return m0; });
        srv.lastOrVals = vals;
        rows = rows.filter(r => (r.white_name === vals[0] && r.black_name === vals[1]) || (r.white_name === vals[2] && r.black_name === vals[3]));
      }
      // F4c: gid=in.("a","b") (PostgREST list, values double-quoted)
      const gin = q.get('gid');
      if (gin) {
        srv.lastIn = gin;
        const m = /^in\.\((.*)\)$/.exec(gin);
        const vals = [];
        if (m) m[1].replace(/"((?:[^"\\]|\\.)*)"/g, (m0, v) => { vals.push(v.replace(/\\(.)/g, '$1')); return m0; });
        srv.inCalls = (srv.inCalls || 0) + 1;
        srv.inSizes = (srv.inSizes || []).concat([vals.length]);
        rows = rows.filter(r => vals.indexOf(r.gid) >= 0);
      }
      rows.sort((a, b) => Date.parse(b.ended_at) - Date.parse(a.ended_at));
      return fakeResponse(200, rows.slice(0, +(q.get('limit') || 1000)));
    };
    const page = makePage(W, env, makeDevice('anfitriao', APK_UA), { fetch, files: ['configSrc', 'storeSrc', 'historySrc'] });
    return { W, srv, page, h: page.ns.history };
  }

  function hrow(gid, w, b, winner, reason, minutesAgo) {
    const end = BASE_DATE - (minutesAgo || 0) * 60000;
    return { gid, room: 'ABCDEF', white_name: w, black_name: b, white_set: 'brinquedo', black_set: 'brinquedo',
      winner, reason, plies: 7, moves: SCHOLAR.join(' '), started_at: end - 300000, ended_at: end, duration_s: 300, app_version: '0.3-f2' };
  }

  scenario('28 F2: histórico com a tabela inexistente (404 PGRST205) e depois OK, sem duplicar', async (env) => {
    const B = histBench(env, 28);
    const { W, srv, h } = B;
    let changes = 0;
    h.onChange(() => changes++);
    expect(h.record(hrow('1.abc', 'Ana', 'Bia', 'w', 'mate', 5)), 'record');
    await drain();
    expect(h.pending().length === 1, 'fila depois do 404: ' + h.pending().length);
    expect(h.status().falhas === 1 && /tabela partidas/.test(h.status().erro), 'status: ' + JSON.stringify(h.status()));
    const post = srv.calls[0];
    expect(post.method === 'POST' && /\/rest\/v1\/partidas\?on_conflict=gid$/.test(post.url), 'URL do POST: ' + post.url);
    expect(post.headers.apikey === B.page.ns.config.supabaseAnonKey && !('Authorization' in post.headers), 'cabeçalhos com chave publishable: ' + JSON.stringify(post.headers));
    expect(post.headers['Content-Type'] === 'application/json' && /resolution=ignore-duplicates/.test(post.headers.Prefer) && /return=minimal/.test(post.headers.Prefer), 'Prefer/Content-Type');
    eq(Object.keys(JSON.parse(post.body)).sort(), 'app_version black_name black_set duration_s ended_at gid moves plies reason room started_at white_name white_set winner'.split(' ').sort(), 'colunas do POST');
    // Within the minute: the tick's flush waits.
    const n0 = srv.calls.length;
    const sk = await h.flush({ auto: true });
    expect(sk.skipped && srv.calls.length === n0, 'flush automático não esperou 1 min');
    // Read while the table is missing: cache + queue (pending).
    const l1 = await h.list({ limit: 30 });
    expect(l1.source === 'cache' && l1.offline && l1.length === 1 && l1[0].pendente === true, 'list offline: ' + JSON.stringify(l1));
    // A minute later the table exists.
    W.skew += 61000;
    srv.mode = 'ok';
    const r1 = await h.flush({ auto: true });
    expect(r1.sent === 1 && r1.left === 0 && !h.pending().length, 'envio depois do SQL: ' + JSON.stringify(r1));
    expect(Object.keys(srv.rows).length === 1 && h.status().falhas === 0, 'servidor/status');
    // The same game again (a re-send): 201 ignored / 409 duplicate -> leaves the queue, no copy.
    expect(h.record(hrow('1.abc', 'Ana', 'Bia', 'w', 'mate', 5)), 'record repetido');
    await drain();
    srv.dupStatus = 409;
    h.record(hrow('1.abc', 'Ana', 'Bia', 'w', 'mate', 5));
    await drain();
    expect(!h.pending().length && Object.keys(srv.rows).length === 1, 'duplicou: fila ' + h.pending().length + ', servidor ' + Object.keys(srv.rows).length);
    expect(h.cached().filter(r => r.gid === '1.abc').length === 1, 'cache duplicado');
    // Network down, then 'online'.
    srv.mode = 'down';
    h.record(hrow('2.def', 'Bia', 'Ana', null, 'agreement', 2));
    await drain();
    expect(h.pending().length === 1 && /rede/.test(h.status().erro), 'rede caída: ' + JSON.stringify(h.status()));
    srv.mode = 'ok';
    B.page.fire('online');
    await drain();
    expect(!h.pending().length && Object.keys(srv.rows).length === 2, 'evento online não enviou');
    const l2 = await h.list({ limit: 30 });
    expect(l2.source === 'server' && !l2.offline && l2.length === 2 && l2[0].gid === '2.def' && !l2.some(r => r.pendente), 'list do servidor: ' + JSON.stringify(l2.map(r => r.gid)));
    // A row the database refuses (check constraint): leaves the queue, kept locally.
    srv.mode = 'bad';
    h.record(hrow('3.ghi', 'Ana', 'Bia', 'b', 'resign', 1));
    await drain();
    expect(!h.pending().length && h.cached().some(r => r.gid === '3.ghi' && r.rejeitada), 'linha recusada');
    // Legacy JWT anon key: also as Authorization.
    srv.mode = 'ok';
    B.page.ns.config.supabaseAnonKey = 'eyJhbGciOiJIUzI1NiJ9.e30.x';
    h.record(hrow('4.jkl', 'Ana', 'Bia', 'w', 'mate', 0));
    await drain();
    const last = srv.calls[srv.calls.length - 1];
    expect(last.headers.Authorization === 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.x' && last.headers.apikey === 'eyJhbGciOiJIUzI1NiJ9.e30.x', 'chave eyJ sem Authorization');
    expect(changes > 0, 'onChange nunca disparou');
    return srv.calls.length + ' chamadas; servidor com ' + Object.keys(srv.rows).length + ' partidas, fila vazia';
  });

  scenario('29 F2: placar do confronto (headToHead) a partir do cache, e do servidor com nomes difíceis', async (env) => {
    const B = histBench(env, 29, { mode: 'down' });
    const { srv, h } = B;
    // What this phone saw (guest cache) + one game still in the queue.
    h.remember(hrow('1.a', 'Ana', 'Bia', 'w', 'mate', 60));        // Ana
    h.remember(hrow('2.b', 'Bia', 'Ana', 'w', 'resign', 50));      // Bia
    h.remember(hrow('3.c', 'Ana', 'Bia', null, 'agreement', 40));  // empate
    h.remember(hrow('4.d', 'Bia', 'Ana', 'b', 'mate', 30));        // Ana
    h.remember(hrow('5.e', 'Ana', 'Bia', null, 'abandoned', 20));  // não conta
    h.remember(hrow('6.f', 'Ana', 'Caio', 'w', 'mate', 10));       // outro confronto
    h.remember(hrow('1.a', 'Ana', 'Bia', 'w', 'mate', 60));        // repetido
    h.record(hrow('7.g', 'Bia', 'Ana', null, 'stalemate', 5));     // na fila: empate
    await drain();
    const r = await h.headToHead('Ana', 'Bia');
    eq([r.a, r.b, r.empates, r.total, r.source], [2, 1, 2, 5, 'cache'], 'Ana x Bia pelo cache');
    const r2 = await h.headToHead('Bia', 'Ana');
    eq([r2.a, r2.b, r2.empates, r2.total], [1, 2, 2, 5], 'Bia x Ana pelo cache');
    const r3 = await h.headToHead('Ana', 'Ninguém');
    eq(r3.total, 0, 'confronto inexistente');
    const l = await h.list({ limit: 3 });
    expect(l.source === 'cache' && l.length === 3 && l[0].gid === '7.g' && l[0].pendente, 'list offline: ' + JSON.stringify(l.map(x => x.gid)));
    // Server up, with names that break a naive PostgREST filter. F4c: only
    // games this phone marked count; 9.z (same names, not played here) doesn't.
    srv.mode = 'ok';
    srv.rows = Object.create(null); // only the server's games below (the queued 7.g is sent on the next flush)
    const odd = 'Zé, o (Bom)';
    const at = new Date(BASE_DATE).toISOString();
    srv.rows['9.x'] = Object.assign(hrow('9.x', odd, 'Ana "A"', 'w', 'mate', 1), { started_at: at, ended_at: at });
    srv.rows['9.y'] = Object.assign(hrow('9.y', 'Ana "A"', odd, null, 'threefold', 1), { started_at: at, ended_at: at });
    srv.rows['9.z'] = Object.assign(hrow('9.z', odd, 'Ana "A"', 'w', 'mate', 1), { started_at: at, ended_at: at });
    h.mark('9.x', { room: 'ABCDEF' });
    h.mark('9.y', { room: 'ABCDEF' });
    const r4 = await h.headToHead(odd, 'Ana "A"');
    eq([r4.a, r4.b, r4.empates, r4.source], [1, 0, 1, 'server'], 'confronto com nomes difíceis no servidor');
    const get = srv.calls.filter(c => c.method === 'GET' && /[?&]gid=/.test(c.url)).pop();
    // encodeURIComponent: no raw quote, comma or space in the gid list (it leaves ( ) as they are: PostgREST's syntax).
    expect(get && !/[ ",&=\\]/.test(get.url.split('gid=')[1].split('&')[0]), 'filtro gid= não está url-encoded: ' + (get && get.url));
    eq(srv.lastIn, 'in.("9.y","9.x")', 'valores do filtro gid=in');
    expect(!srv.calls.some(c => /[?&]or=/.test(c.url)), 'ainda pede por nome (or=)');
    const r5 = await h.headToHead('Ana', 'Bia');
    eq([r5.a, r5.b, r5.empates, r5.source], [2, 1, 2, 'server'], 'Ana x Bia com o servidor (sem as partidas dele): cache local + fila');
    return 'cache: Ana ' + r.a + ' x ' + r.b + ' Bia, ' + r.empates + ' empates; servidor: ' + r4.a + 'x' + r4.b + ' +' + r4.empates;
  });


  // Found by the adversarial review: the resumed guest's pending move is its
  // mating move; the host re-seats it and sends st BEFORE the re-sent move
  // arrives (st says "one move short" and is set aside), then the move is
  // acked. The guest must end the game when that ack comes.
  scenario('30 F2: convidado dá o mate, recarrega antes do ack, e o st chega antes do lance reenviado', async (env) => {
    let W = null, S = null;
    for (let seed = 300; seed < 340; seed++) {
      W = makeWorld(env, seed); S = pairFS(W, env);
      expect(startFS(W, S.H, S.G), 'partida não começou');
      if (S.G.match.state.myColor === 'w') break;
    }
    expect(S.G.match.state.myColor === 'w', 'nenhuma semente deu brancas ao convidado');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 6)), 'início');
    W.filter = (from, to, ev) => !(from === S.G && ev === 'mv');
    expect(S.G.match.play(SCHOLAR[6]), 'mate do convidado');
    W.run(500);
    S.G.reload();
    const t0 = W.ms;
    // The resumed page's move only gets through 3 s later (after the host's st).
    W.filter = (from, to, ev) => !(from !== S.H && ev === 'mv' && W.ms < t0 + 3000);
    const R = resumePage(W, env, S.guestDev, S.guestTab);
    expect(R.ok && R.saved.moves.length === 7 && !R.saved.result, 'convidado: salvo com o lance e sem resultado');
    expect(W.until(() => S.H.match.state.result && R.p.match.state.result && quietFS(R.p), 30000),
      'não terminou: ' + sumFS(W, S.H, R.p) + ' | G2: ' + logsOf(R.p));
    bothFS(S.H, R.p, { winner: 'w', reason: 'mate' });
    expect(R.p.ev.end.length === 1 && !R.p.match.savedGame(), 'convidado: end/save');
    return sumFS(W, S.H, R.p);
  });

  // Found by the adversarial review: Chromium writes localStorage a few
  // seconds late, so a host killed right after acking the guest's move may
  // come back one move short. The guest (its own move acked) must still
  // accept the new host page and re-send that move as the host's +1.
  scenario('31 F2: anfitrião morto perde a última gravação (lance do convidado já confirmado) e mesmo assim retoma', async (env) => {
    const { W, S, n } = guestTurnFS(env, 311);
    const before = S.hostDev.ls.getItem('xadrez-partida');
    expect(S.G.match.play(SCHOLAR[n]), 'play');
    expect(W.until(() => !S.G.match.state.pending && S.H.match.state.game.ply() === n + 1, 5000), 'ack');
    S.hostDev.ls.setItem('xadrez-partida', before); // the last write never reached the disk
    S.H.kill();
    W.run(12000);
    const R = resumePage(W, env, S.hostDev, makeTab());
    expect(R.ok && R.saved.moves.length === n, 'anfitrião deveria voltar com ' + n + ' lances');
    expect(W.until(() => convFS(R.p, S.G) && quietFS(S.G) && quietFS(R.p) && R.p.ev.resumed.length && S.G.ev.resumed.length, 30000),
      'não retomou: ' + sumFS(W, R.p, S.G) + ' | G: ' + logsOf(S.G, 6));
    eq(R.p.match.state.game.moves(), SCHOLAR.slice(0, n + 1), 'o lance do convidado não voltou (ou duplicou)');
    expect(S.G.ev.sync.length === 0, 'convidado reposicionado sem necessidade');
    expect(playFS(W, () => [R.p, S.G], SCHOLAR), 'fim');
    bothFS(R.p, S.G, { winner: 'w', reason: 'mate' });
    return sumFS(W, R.p, S.G);
  });

  scenario('32 F2: convidado sem a partida salva (aba privada / outro aparelho) volta pelo nome; outro nome recebe full', async (env) => {
    const W = makeWorld(env, 32);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 3)), 'início');
    const X = makePage(W, env, makeDevice('estranho', IOS_UA), {});
    X.room.join(S.code, 'Zé');
    const N = makePage(W, env, makeDevice('aba-privada', IOS_UA), {});
    expect(!N.match.savedGame(), 'aparelho novo com partida salva');
    N.room.join(S.code, 'bia'); // mesmo nome, outra caixa
    W.run(6000);
    expect(N.room.mp.full && !N.room.mp.peer && S.H.room.mp.peer.id === S.G.net.clientId,
      'mesmo nome tomou o lugar com o convidado vivo');
    S.G.kill(); // a aba com a partida sumiu
    expect(W.until(() => convFS(S.H, N) && S.H.room.mp.peer.id === N.net.clientId && quietFS(N) &&
      N.match.state.phase === 'playing' && S.H.ev.resumed.length, 40000),
    'não voltou pelo nome: ' + sumFS(W, S.H, N) + ' | N: ' + logsOf(N) + ' | H: ' + logsOf(S.H));
    eq(S.H.ev.resumed[0], { by: 'guest' }, 'resumed no anfitrião');
    expect(X.room.mp.full && !X.room.mp.peer, 'outro nome entrou');
    const ns = N.match.savedGame();
    expect(ns && ns.gid === S.H.match.state.gid && ns.role === 'guest', 'aparelho novo não salvou a partida');
    expect(playFS(W, () => [S.H, N], SCHOLAR), 'fim');
    bothFS(S.H, N, { winner: 'w', reason: 'mate' });
    return sumFS(W, S.H, N);
  });

  // ================================================================================
  // -- F3 (PROTO 4): sets ----------------------------------------------------------
  // ================================================================================

  // The set each player sees for each color: the player's own set goes with
  // the color it got (host -> its color).
  function setsOf(side) { const s = side.match.state; return s.sets ? { w: s.sets.w, b: s.sets.b } : null; }
  function byColor(c1, set1, set2) { return c1 === 'w' ? { w: set1, b: set2 } : { w: set2, b: set1 }; }

  scenario('33 F3: sets no start seguem a cor de cada jogador (2 partidas, rede ruim)', (env) => {
    const P = makePair(env, LOSSY, 33);
    P.host.room.setLobbyInfo({ set: 'classico', ld: 100 });
    P.guest.room.setLobbyInfo({ set: 'brinquedo', ld: 100 });
    // The lobby (1 s, lossy) carries the choices.
    expect(P.until(() => P.host.room.mp.peer.set === 'brinquedo', 200), 'anfitrião não viu o set do convidado: ' + P.host.room.mp.peer.set);
    expect(startGame(P), '1a partida não começou');
    const hc = P.host.match.state.myColor;
    const want = byColor(hc, 'classico', 'brinquedo');
    eq(setsOf(P.host), want, 'sets do anfitrião');
    eq(setsOf(P.guest), want, 'sets do convidado');
    eq(P.guest.ev.start[0].sets, want, 'evento start do convidado');
    eq(P.host.ev.start[0].sets, want, 'evento start do anfitrião');
    expect(playScript(P, SCHOLAR), '1a: ' + summary(P));
    expect(P.host.match.backToRoom() && P.guest.match.backToRoom(), 'backToRoom');
    // Rematch: the colors swap, each set stays with its player. The guest
    // switches to the classic set meanwhile.
    P.guest.room.setLobbyInfo({ set: 'classico' });
    expect(P.until(() => P.host.room.mp.peer.set === 'classico', 200), 'troca de set do convidado não chegou');
    expect(startGame(P), '2a partida não começou');
    expect(P.host.match.state.myColor !== hc, 'cores não trocaram');
    eq(setsOf(P.host), { w: 'classico', b: 'classico' }, 'sets da 2a');
    eq(setsOf(P.guest), setsOf(P.host), 'sets da 2a (convidado)');
    return '1a ' + JSON.stringify(want) + '; 2a ' + JSON.stringify(setsOf(P.host)) + '; ' + summary(P);
  });

  scenario('34 F3: startGate segura o start do anfitrião até os sets carregarem; start sem sets = padrão', (env) => {
    const P = makePair(env, {}, 34);
    let open = false;
    P.host.match.startGate = () => open;
    P.host.room.setLobbyInfo({ set: 'brinquedo' });
    P.guest.room.setLobbyInfo({ set: 'brinquedo' });
    P.host.match.setReady(true);
    P.guest.match.setReady(true);
    P.tick(30);
    expect(P.host.match.state.phase === 'ready' && P.guest.match.state.phase === 'ready', 'começou com o portão fechado: ' + P.host.match.state.phase);
    open = true;
    expect(P.until(() => P.host.match.state.phase === 'playing' && P.guest.match.state.phase === 'playing', 200), 'não começou com o portão aberto');
    eq(setsOf(P.guest), { w: 'brinquedo', b: 'brinquedo' }, 'sets');
    // A start from an older page (no sets): the default set for both, never undefined.
    const Q = makePair(env, {}, 341);
    Q.host.match.setReady(true); Q.guest.match.setReady(true);
    const send = Q.bus.send;
    Q.bus.send = (f, ev, p) => { if (ev === 'start') { p = Object.assign({}, p); delete p.sets; } return send(f, ev, p); };
    expect(Q.until(() => Q.guest.match.state.phase === 'playing', 200), 'start sem sets não começou');
    eq(setsOf(Q.guest), { w: 'classico', b: 'classico' }, 'start sem sets');
    eq(setsOf(Q.host), { w: 'classico', b: 'classico' }, 'anfitrião sem set anunciado');
    return 'portão ok; sem sets -> ' + JSON.stringify(setsOf(Q.guest));
  });

  scenario('35 F3: lobby leva {set, ld} pelo room.js real; histórico grava white_set/black_set', async (env) => {
    const W = makeWorld(env, 35);
    const S = pairFS(W, env);
    S.H.room.setLobbyInfo({ set: 'classico', ld: 40 });
    S.G.room.setLobbyInfo({ set: 'brinquedo', ld: 100 });
    // A new set goes at once (one latency), not with the next 1 s lobby.
    W.run(120);
    expect(S.G.room.mp.peer.set === 'classico' && S.H.room.mp.peer.set === 'brinquedo', 'set não chegou na hora: ' + S.G.room.mp.peer.set + '/' + S.H.room.mp.peer.set);
    W.run(1200);
    expect(S.G.room.mp.peer.ld === 40 && S.H.room.mp.peer.ld === 100, 'ld: ' + S.G.room.mp.peer.ld + '/' + S.H.room.mp.peer.ld);
    S.H.room.setLobbyInfo({ ld: 70 });
    W.run(120);
    expect(S.G.room.mp.peer.ld === 40, 'ld abaixo de 100 não devia ir na hora');
    W.run(1200);
    expect(S.G.room.mp.peer.ld === 70, 'ld 70 não chegou com o lobby');
    S.H.room.setLobbyInfo({ ld: 100 });
    W.run(120);
    expect(S.G.room.mp.peer.ld === 100, 'ld 100 não foi na hora');
    // Garbage from the wire is dropped.
    S.G.room.setLobbyInfo({ set: 'X Y', ld: 'muito' });
    W.run(1200);
    expect(S.H.room.mp.peer.set === null && S.H.room.mp.peer.ld === null, 'lixo aceito: ' + S.H.room.mp.peer.set + '/' + S.H.room.mp.peer.ld);
    S.G.room.setLobbyInfo({ set: 'brinquedo', ld: 100 });
    W.run(1200);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    const want = byColor(S.H.match.state.myColor, 'classico', 'brinquedo');
    eq(setsOf(S.H), want, 'sets (anfitrião)');
    eq(setsOf(S.G), want, 'sets (convidado)');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR), 'partida: ' + sumFS(W, S.H, S.G));
    await drain();
    const q = S.H.hist.pending();
    expect(q.length === 1 && q[0].white_set === want.w && q[0].black_set === want.b, 'histórico sem os sets: ' + JSON.stringify(q.map(r => [r.white_set, r.black_set])));
    const c = S.G.hist.cached().find(r => r.gid === S.H.match.state.gid);
    expect(c && c.white_set === want.w && c.black_set === want.b, 'cache do convidado sem os sets');
    return JSON.stringify(want) + ' · ' + sumFS(W, S.H, S.G);
  });

  scenario('36 F3: retomada guarda os sets (anfitrião morto e convidado em aba nova); save da 0.3 sem sets = padrão', async (env) => {
    const W = makeWorld(env, 36);
    const S = pairFS(W, env);
    S.H.room.setLobbyInfo({ set: 'brinquedo', ld: 100 });
    S.G.room.setLobbyInfo({ set: 'classico', ld: 100 });
    W.run(1500);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    const want = setsOf(S.H);
    expect(want.w !== want.b, 'sets iguais: ' + JSON.stringify(want));
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 3)), 'início');
    eq(S.H.match.savedGame().sets, want, 'save do anfitrião');
    eq(S.G.match.savedGame().sets, want, 'save do convidado');
    S.H.kill();
    W.run(12000);
    const R = resumePage(W, env, S.hostDev, makeTab());
    expect(R.ok, 'resume do anfitrião');
    eq(setsOf(R.p), want, 'sets no anfitrião retomado');
    eq(R.p.ev.start[0].sets, want, 'start {resumed} sem sets');
    expect(W.until(() => convFS(R.p, S.G) && R.p.ev.resumed.length && quietFS(S.G), 30000), 'não retomou: ' + sumFS(W, R.p, S.G));
    // The guest's tab is gone; the link opens in a new tab (new id, same device).
    S.G.kill();
    const G2r = resumePage(W, env, S.guestDev, makeTab());
    expect(G2r.ok, 'resume do convidado');
    eq(setsOf(G2r.p), want, 'sets no convidado retomado');
    expect(W.until(() => convFS(R.p, G2r.p) && quietFS(G2r.p) && G2r.p.ev.resumed.length, 40000), 'convidado não voltou: ' + sumFS(W, R.p, G2r.p));
    expect(playFS(W, () => [R.p, G2r.p], SCHOLAR), 'fim');
    await drain();
    const q = R.p.hist.pending();
    expect(q.length === 1 && q[0].white_set === want.w && q[0].black_set === want.b, 'histórico depois da retomada: ' + JSON.stringify(q.map(r => [r.white_set, r.black_set])));
    // A game saved by 0.3-f2 (no sets field) still resumes, with the default set.
    const dev = makeDevice('velho', APK_UA);
    const old = { v: 1, code: 'PASSAD', role: 'host', gid: '1.old', white: 'host', names: { w: 'Ana', b: 'Bia' }, myColor: 'w',
      moves: ['e2e4'], result: null, startedAt: W.now() - 60000, savedAt: W.now() - 30000, peerName: 'Bia', peerId: null };
    dev.ls.setItem('xadrez-partida', JSON.stringify(old));
    const O = resumePage(W, env, dev, makeTab());
    expect(O.ok, 'save da 0.3 não retomou');
    eq(setsOf(O.p), { w: 'classico', b: 'classico' }, 'save sem sets');
    return JSON.stringify(want) + ' · ' + sumFS(W, R.p, G2r.p);
  });

  scenario('37 F3: PROTO 3 x PROTO 4 não pareiam (nos dois sentidos)', async (env) => {
    const old = Object.assign({}, env, { configSrc: env.configSrc.replace(/PROTO:\s*4\b/, 'PROTO: 3') });
    expect(old.configSrc !== env.configSrc, 'config.js sem PROTO: 4');
    const out = [];
    for (const [hEnv, gEnv, tag] of [[env, old, 'anfitrião 4, convidado 3'], [old, env, 'anfitrião 3, convidado 4']]) {
      const W = makeWorld(env, 37);
      const H = makePage(W, hEnv, makeDevice('poco', APK_UA), {});
      const G = makePage(W, gEnv, makeDevice('iphone', IOS_UA), {});
      H.room.host('Ana');
      G.room.join(H.room.mp.code, 'Bia');
      W.run(8000);
      expect(!H.room.mp.peer && !G.room.mp.peer, tag + ': pareou');
      expect(G.room.mp.error === 'version', tag + ': convidado sem erro de versão (' + G.room.mp.error + ')');
      expect(H.room.mp.verRejects >= 1, tag + ': anfitrião não contou a recusa');
      out.push(tag + ': recusado (' + H.room.mp.verRejects + ' hellos)');
    }
    return out.join('; ');
  });

  // ================================================================================
  // -- F4 ---------------------------------------------------------------------------
  // ================================================================================

  scenario('38 F4: peças capturadas e material derivados da lista (en passant, promoção com captura, cache)', async (env) => {
    const W = makeWorld(env, 38);
    const p = makePage(W, env, makeDevice('poco', APK_UA), {});
    expect(typeof p.match.material === 'function', 'match.material ausente');
    const L = 'e2e4 d7d5 e4d5 c7c6 d5c6 h7h5 c6b7 h5h4 g2g4 h4g3 b7a8q'.split(' ');
    const z = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    const m = p.match.material(L);
    eq(m.w, Object.assign({}, z, { p: 3, r: 1 }), 'brancas capturaram (3 peões + torre na promoção)');
    eq(m.b, Object.assign({}, z, { p: 1 }), 'pretas capturaram (en passant)');
    eq(m.adv, 15, 'vantagem: 46 x 31 (a dama promovida conta)');
    eq(m.ply, 11, 'ply');
    // Move by move (the cache extends) = from scratch, at every ply.
    for (let i = 0; i <= L.length; i++) {
      const inc = p.match.material(L.slice(0, i));
      const q = makePage(W, env, makeDevice('x', IOS_UA), {});
      eq(inc, q.match.material(L.slice(0, i)), 'incremental x do zero no ply ' + i);
    }
    // Another game (not a continuation) is rebuilt, not appended.
    eq(p.match.material(['d2d4', 'e7e5', 'd4e5']).w, Object.assign({}, z, { p: 1 }), 'outra lista');
    eq(p.match.material([]), { w: z, b: z, adv: 0, ply: 0 }, 'lista vazia');
    eq(p.match.material(['e2e5']), null, 'lance ilegal = null');
    // The live game: same numbers on both phones, also after a reload of the guest (st).
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    const white = S.H.match.state.myColor === 'w' ? S.H : S.G;
    expect(playFS(W, () => [S.H, S.G], L), 'partida: ' + sumFS(W, S.H, S.G));
    eq(S.H.match.material(), m, 'anfitrião (partida)');
    eq(S.G.match.material(), m, 'convidado (partida)');
    S.G.reload();
    const R = resumePage(W, env, S.guestDev, S.guestTab);
    expect(R.ok && W.until(() => convFS(S.H, R.p), 20000), 'retomada do convidado');
    eq(R.p.match.material(), m, 'convidado depois de recarregar');
    return 'brancas ' + JSON.stringify(m.w) + ' · pretas ' + JSON.stringify(m.b) + ' · +' + m.adv + ' · ' + (white === S.H ? 'anfitrião' : 'convidado') + ' de brancas';
  });

  // Server health ("servidor dormindo", net.js probe()). The fake socket of a
  // world can refuse (closes before opening) or open after `openMs`.
  function healthWorld(env, seed, sock, fetchFn) {
    const W = makeWorld(env, seed);
    const connect = W.connect;
    W.connect = (page, url) => {
      if (sock.mode === 'ok') return connect(page, url);
      if (sock.mode === 'slow') { // opens late, then behaves like the fake server
        const real = connect(page, url);
        real.readyState = 9; // the fake server's own open timer skips it
        W.addTimer(null, sock.openMs, () => {
          if (real.readyState !== 9) return; // closed by net.js meanwhile (deadline)
          real.readyState = 1;
          if (real.onopen) real.onopen();
        }, 0);
        return real;
      }
      const s = { url, page, readyState: 0, bufferedAmount: 0, topics: new Set(), onopen: null, onmessage: null, onclose: null, onerror: null,
        send() {}, close() { s.readyState = 3; } };
      W.addTimer(null, 40, () => { // refused: closes without ever opening
        if (s.readyState !== 0) return;
        s.readyState = 3;
        if (s.onerror) s.onerror({});
        if (s.onclose) s.onclose({ code: 1006 });
      }, 0);
      return s;
    };
    const dev = makeDevice('poco', APK_UA);
    dev.fetch = fetchFn;
    return { W, p: makePage(W, env, dev, {}) };
  }
  // Promise callbacks only (the fake fetch answers with resolved promises):
  // setTimeout(0) costs ~15 ms on Windows, and these loops run thousands of times.
  async function micro(n) { for (let i = 0; i < (n || 30); i++) await null; }
  async function runAsync(W, ms) { for (let t = 0; t < ms; t += 100) { W.run(100); await micro(); } }
  const NETERR = () => Promise.reject(new TypeError('Failed to fetch'));

  scenario('39 F4: servidor dormindo (540 / recusa) x rede do aparelho x rede lenta', async (env) => {
    const out = [];
    const isRest = (u) => /\/rest\/v1\/$/.test(String(u));
    const cases = [
      ['recusa + REST 540', { mode: 'refuse' }, (u) => isRest(u) ? fakeResponse(540, 'Project paused') : fakeResponse(200, ''), 'sleeping'],
      ['recusa + REST 503', { mode: 'refuse' }, (u) => isRest(u) ? fakeResponse(503, '') : fakeResponse(200, ''), 'sleeping'],
      ['recusa + REST sem CORS/rede, site responde', { mode: 'refuse' }, (u) => isRest(u) ? NETERR() : fakeResponse(200, ''), 'sleeping'],
      ['recusa + REST e site sem rede', { mode: 'refuse' }, () => NETERR(), 'offline'],
      ['recusa + REST 200 (acordado)', { mode: 'refuse' }, () => fakeResponse(200, '{}'), 'network'],
      ['recusa + REST 401 (acordado)', { mode: 'refuse' }, () => fakeResponse(401, '{}'), 'network'],
      ['recusa + REST nunca responde', { mode: 'refuse' }, () => new Promise(() => {}), 'unknown']
    ];
    for (const [tag, sock, f, want] of cases) {
      const { W, p } = healthWorld(env, 39, sock, f);
      p.room.host('Ana');
      let firstSleep = null;
      for (let t = 0; t < 25000; t += 100) {
        W.run(100); await micro();
        if (firstSleep == null && p.net.health.state === 'sleeping') firstSleep = W.ms;
      }
      expect(p.net.health.state === want, tag + ': esperado ' + want + ', veio ' + p.net.health.state + ' (' + p.net.health.detail + ')');
      expect(want === 'sleeping' || firstSleep == null, tag + ': passou por sleeping');
      expect(p.net.health.probes >= 1 && p.net.health.probes <= 1, tag + ': ' + p.net.health.probes + ' sondagens em 25 s (máx. 1 por 30 s)');
      out.push(tag + ' → ' + p.net.health.state + (firstSleep != null ? ' em ' + (firstSleep / 1000).toFixed(1) + ' s' : ''));
    }
    // Slow network: the socket opens after 6 s every time (inside the 10 s
    // deadline): joins, never probes.
    {
      const sock = { mode: 'slow', openMs: 6000 };
      const { W, p } = healthWorld(env, 39, sock, () => fakeResponse(540, ''));
      p.room.host('Ana');
      await runAsync(W, 30000);
      expect(p.net.status === 'joined' && p.net.health.state === 'ok' && p.net.health.probes === 0, 'rede lenta (6 s): ' + p.net.status + ' / ' + p.net.health.state + ' / ' + p.net.health.probes + ' sondagens');
      out.push('rede lenta 6 s → ' + p.net.status + ', ' + p.net.health.probes + ' sondagens');
    }
    // Very slow: sockets that open after 11 s (past the 10 s deadline; one
    // opens during the backoff and resets the count: it did open) and after
    // 25 s (never in time: it probes); the REST answers 200 after 5 s.
    // Never 'sleeping'.
    for (const openMs of [11000, 25000]) {
      const sock = { mode: 'slow', openMs };
      let W0 = null;
      const slowOk = () => new Promise((r) => W0.addTimer(null, 5000, () => r({ status: 200, ok: true, text: () => Promise.resolve('{}') }), 0));
      const hw = healthWorld(env, 39, sock, () => slowOk());
      W0 = hw.W;
      hw.p.room.host('Ana');
      let slept = false;
      for (let t = 0; t < 60000; t += 100) { hw.W.run(100); await micro(); if (hw.p.net.health.state === 'sleeping') slept = true; }
      expect(!slept, 'rede muito lenta (' + openMs / 1000 + ' s): mostrou dormindo');
      if (openMs === 25000) expect(hw.p.net.health.state === 'network' && hw.p.net.health.probes === 1, 'socket nunca a tempo: ' + hw.p.net.health.state + ' / ' + hw.p.net.health.probes);
      out.push('socket abre em ' + openMs / 1000 + ' s → ' + hw.p.net.health.state + ' (' + hw.p.net.health.probes + ' sondagens)');
    }
    // Woken up: TENTAR DE NOVO (retry) joins and clears the verdict.
    {
      const sock = { mode: 'refuse' };
      const { W, p } = healthWorld(env, 39, sock, () => fakeResponse(540, ''));
      p.room.host('Ana');
      await runAsync(W, 8000);
      expect(p.net.health.state === 'sleeping', 'antes de acordar: ' + p.net.health.state);
      sock.mode = 'ok';
      expect(p.net.retry() === true, 'retry()');
      await runAsync(W, 3000);
      expect(p.net.status === 'joined' && p.net.health.state === 'ok' && !p.room.mp.error, 'depois de acordar: ' + p.net.status + ' / ' + p.net.health.state + ' / erro ' + p.room.mp.error);
      out.push('acordou + TENTAR DE NOVO → ' + p.net.status);
    }
    return out.join('; ');
  });

  // A verdict belongs to the room it was reached in: leaving and opening
  // another room (the server was woken meanwhile) must not show "dormindo"
  // while the new socket is still on its way, and a probe still running when
  // the room is left must not land on the next one.
  // -- F4c: the history lists only this phone's games ------------------------------------

  scenario('41 F4c: histórico só com as partidas deste aparelho (gid=in em lotes, sala, perspectiva)', async (env) => {
    const B = histBench(env, 41, { mode: 'ok' });
    const { srv, h } = B;
    const room = (r, code) => Object.assign(r, { room: code });
    // Other people's games (and the automated tests') already on the server.
    srv.rows['1.s1'] = hrow('1.s1', 'TIAGO', 'BIA', 'w', 'mate', 300);
    srv.rows['2.s2'] = hrow('2.s2', 'BIA', 'TIAGO', 'w', 'mate', 200);
    srv.rows['1.s3'] = hrow('1.s3', 'Ti', 'Bibs', 'b', 'mate', 100);
    // A new phone: nothing listed, nothing asked.
    const l0 = await h.list({ limit: 30 });
    expect(l0.length === 0 && l0.source === 'none' && !l0.offline, 'aparelho novo listou: ' + JSON.stringify(l0.map(r => r.gid)) + ' ' + l0.source);
    const s0 = await h.headToHead('TIAGO', 'BIA');
    eq([s0.a, s0.b, s0.empates, s0.total], [0, 0, 0, 0], 'placar num aparelho novo');
    expect(!srv.calls.some(c => c.method === 'GET'), 'aparelho novo consultou o servidor');
    // This phone plays one (the UI marks it at the start, with my colour), as black.
    B.page.ns.store.name = 'TIAGO';
    expect(h.mark('1.m1', { room: 'ROOMAA', color: 'b', white_name: 'BIA', black_name: 'TIAGO' }), 'mark');
    expect(h.record(room(hrow('1.m1', 'BIA', 'TIAGO', 'b', 'mate', 10), 'ROOMAA')), 'record');
    await drain();
    expect(!h.pending().length && srv.rows['1.m1'], 'não subiu');
    const l1 = await h.list({ limit: 30 });
    eq(l1.map(r => r.gid), ['1.m1'], 'lista com partidas de outros');
    expect(l1.source === 'server' && l1[0].minha === 'b', 'perspectiva: ' + JSON.stringify(l1[0]));
    const s1 = await h.headToHead('TIAGO', 'BIA');
    eq([s1.a, s1.b, s1.empates, s1.total, s1.source], [1, 0, 0, 1, 'server'], 'placar somou partidas de outros pelos nomes');
    // Same gid, other room on the server (a stranger's game): not mine; my
    // own copy (remembered here, never uploaded) shows, pending.
    srv.rows['3.zz'] = room(hrow('3.zz', 'TIAGO', 'BIA', 'w', 'mate', 5), 'OUTRA1');
    h.remember(room(hrow('3.zz', 'TIAGO', 'BIA', 'b', 'resign', 5), 'ROOMAA'));
    const l2 = await h.list({ limit: 30 });
    const z = l2.find(r => r.gid === '3.zz');
    expect(z && z.room === 'ROOMAA' && z.winner === 'b' && z.pendente && z.minha === 'w', 'gid repetido de outra sala: ' + JSON.stringify(z));
    const s2 = await h.headToHead('TIAGO', 'BIA');
    eq([s2.a, s2.b, s2.total], [1, 1, 2], 'placar com o gid repetido');
    // Guest side: no colour marked, the phone's name tells it.
    h.remember(room(hrow('4.g1', 'TIAGO', 'BIA', 'w', 'resign', 4), 'ROOMBB'));
    expect(h.colorOf({ gid: '4.g1', room: 'ROOMBB', white_name: 'TIAGO', black_name: 'BIA' }) === 'w', 'cor pelo nome do aparelho');
    // Many games: batches of at most 60 gids.
    for (let i = 0; i < 130; i++) {
      const g = (10 + i) + '.b' + i;
      h.mark(g, { room: 'ROOMCC', color: 'w', white_name: 'TIAGO', black_name: 'BIA' });
      srv.rows[g] = room(hrow(g, 'TIAGO', 'BIA', i % 3 ? 'w' : 'b', 'mate', 400 + i), 'ROOMCC');
    }
    srv.inCalls = 0; srv.inSizes = [];
    const l3 = await h.list({ limit: 200 });
    expect(srv.inCalls === 3 && Math.max.apply(null, srv.inSizes) <= 60, 'lotes: ' + srv.inCalls + ' ' + JSON.stringify(srv.inSizes));
    expect(l3.length === 133 && !l3.some(r => /^\d\.s\d$/.test(r.gid)), 'lista grande: ' + l3.length);
    srv.inCalls = 0; srv.inSizes = [];
    const s3 = await h.headToHead('TIAGO', 'BIA');
    const wins = 130 - Math.ceil(130 / 3); // i % 3 != 0 -> white (TIAGO) won
    eq([s3.a, s3.b, s3.total], [1 + wins + 1, 1 + Math.ceil(130 / 3), 2 + 130 + 1], 'placar com 130 partidas');
    expect(srv.inCalls === 3, 'lotes do placar: ' + srv.inCalls);
    return 'novo: 0 linhas/0 GET; depois: ' + l1.length + ' e ' + l3.length + ' linhas, placar ' + s3.a + '×' + s3.b + ' (' + srv.calls.length + ' chamadas)';
  });

  scenario('42 F4c: partidas de antes desta versão (fila + cache local) viram "minhas" uma vez', async (env) => {
    const B = histBench(env, 42, { mode: 'down' });
    const { h } = B;
    const st = B.page.ns.store;
    st.name = 'Tiago';
    // The old version's storage: queue + cache (the cache also holds rows read
    // from the server, strangers' included).
    st.setJSON('historico-fila', [hrow('5.q', 'TIAGO', 'BIA', 'w', 'mate', 5)]);
    st.setJSON('historico-cache', [
      hrow('1.st', 'Ti', 'Bibs', 'b', 'mate', 50),                                  // stranger (old list())
      Object.assign(hrow('2.lo', 'ANA', 'BIA', 'w', 'resign', 40), { local: true }), // the guest remembered it
      hrow('3.nm', 'BIA', 'TIAGO', 'b', 'mate', 30),                                // has this phone's name
      Object.assign(hrow('4.rj', 'X', 'Y', 'w', 'mate', 20), { rejeitada: true })    // refused by the database
    ]);
    const mine = h.mine().map(m => m.gid).sort();
    eq(mine, ['2.lo', '3.nm', '4.rj', '5.q'], 'migração');
    const m3 = h.mine().find(m => m.gid === '3.nm');
    expect(m3 && m3.c === 'b', 'cor pelo nome na migração: ' + JSON.stringify(m3));
    const l = await h.list({ limit: 30 });
    eq(l.map(r => r.gid).sort(), ['2.lo', '3.nm', '4.rj', '5.q'], 'lista offline depois da migração');
    expect(l.source === 'cache' && l.find(r => r.gid === '5.q').pendente, 'fila pendente');
    // Once: a stranger's row that lands in the cache later is not adopted.
    st.setJSON('historico-cache', st.getJSON('historico-cache', []).concat([hrow('6.st', 'TIAGO', 'Outro', 'w', 'mate', 1)]));
    eq(h.mine().length, 4, 'migrou de novo');
    const s = await h.headToHead('TIAGO', 'BIA');
    eq([s.a, s.b, s.total], [2, 0, 2], 'placar TIAGO x BIA depois da migração');
    return 'minhas: ' + mine.join(' ') + ' · placar ' + s.a + '×' + s.b;
  });

  scenario('43 F4c: partida real marca o gid nos dois aparelhos (anfitrião grava, convidado lembra)', async (env) => {
    const W = makeWorld(env, 43);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    const gid = S.H.match.state.gid;
    expect(playFS(W, () => [S.H, S.G], SCHOLAR), 'partida: ' + sumFS(W, S.H, S.G));
    await drain();
    const mh = S.H.hist.mine().find(m => m.gid === gid), mg = S.G.hist.mine().find(m => m.gid === gid);
    expect(mh && mh.room === S.code && mg && mg.room === S.code, 'gid não marcado: ' + JSON.stringify([mh, mg]));
    const lg = await S.G.hist.list({ limit: 30 });
    expect(lg.length === 1 && lg[0].gid === gid, 'lista do convidado: ' + JSON.stringify(lg.map(r => r.gid)));
    return 'gid ' + gid + ' em ' + S.code + ' · ' + sumFS(W, S.H, S.G);
  });

  // Verifier F4c: the migration marks hundreds of games in one go; they must
  // keep their own dates (ended_at), or list() (which asks the server for the
  // newest limit*3 marked gids) picks an arbitrary slice of them: before the
  // fix all got t = now and the OLDEST cached rows came first.
  scenario('44 F4c: migração grande lista as partidas mais recentes (datas da partida, não da migração)', async (env) => {
    const B = histBench(env, 44, { mode: 'ok' });
    const { srv, h } = B;
    const st = B.page.ns.store;
    st.name = 'TIAGO';
    const cache = [];
    for (let i = 0; i < 150; i++) {
      const g = (i + 1) + '.mg' + i;
      const r = hrow(g, 'TIAGO', 'BIA', 'w', 'mate', 10 + i);   // i = 0 is the newest
      cache.push(r);
      srv.rows[g] = r;
    }
    st.setJSON('historico-cache', cache);
    const mine = h.mine();
    eq(mine.length, 150, 'migradas');
    eq(mine.slice(0, 3).map(m => m.gid), ['1.mg0', '2.mg1', '3.mg2'], 'ordem das migradas (mais recente primeiro)');
    const l = await h.list({ limit: 30 });
    eq([l.source, l.length, l[0].gid, l[29].gid], ['server', 30, '1.mg0', '30.mg29'], 'lista depois de migração grande');
    // A game played now comes before all of them.
    h.mark('9.now', { room: 'ROOMNW', color: 'b', white_name: 'BIA', black_name: 'TIAGO' });
    eq(h.mine()[0].gid, '9.now', 'partida nova no topo');
    return 'migradas 150 · lista ' + l[0].gid + '…' + l[29].gid;
  });

  scenario('40 F4: veredito do servidor não vaza para a próxima sala', async (env) => {
    const out = [];
    {
      const sock = { mode: 'refuse' };
      const { W, p } = healthWorld(env, 40, sock, () => fakeResponse(540, ''));
      p.room.host('Ana');
      await runAsync(W, 8000);
      expect(p.net.health.state === 'sleeping', 'antes de sair: ' + p.net.health.state);
      p.room.leave();
      sock.mode = 'ok'; // woken in the Supabase panel
      p.room.host('Ana');
      W.run(10); await micro();
      expect(p.net.status !== 'joined', 'já entrou (o teste não mede nada): ' + p.net.status);
      expect(p.net.health.state !== 'sleeping', 'sala nova, ainda conectando: ' + p.net.health.state + ' (veredito da sala anterior)');
      await runAsync(W, 3000);
      expect(p.net.status === 'joined' && p.net.health.state === 'ok', 'sala nova: ' + p.net.status + ' / ' + p.net.health.state);
      out.push('sair e criar outra sala → ' + p.net.health.state + ' enquanto conecta');
    }
    {
      // The probe answers 4 s late; the room is left (and another opened, now
      // on a server that works) while it runs.
      let W0 = null;
      const late = () => new Promise((r) => W0.addTimer(null, 4000, () => r({ status: 540, ok: false, text: () => Promise.resolve('') }), 0));
      const sock = { mode: 'refuse' };
      const hw = healthWorld(env, 40, sock, () => late());
      W0 = hw.W;
      const p = hw.p;
      p.room.host('Ana');
      for (let t = 0; t < 10000 && !(p.net.health.probes >= 1); t += 100) { hw.W.run(100); await micro(); }
      expect(p.net.health.probes === 1, 'sondagem não começou');
      p.room.leave();
      sock.mode = 'slow'; sock.openMs = 6000; // the next room connects, slowly
      p.room.host('Ana');
      await runAsync(hw.W, 5000);
      expect(p.net.health.state !== 'sleeping', 'sondagem da sala anterior caiu na nova: ' + p.net.health.state + ' (' + p.net.health.detail + ')');
      await runAsync(hw.W, 5000);
      expect(p.net.status === 'joined', 'sala nova não entrou: ' + p.net.status);
      out.push('sondagem atrasada da sala anterior → ignorada');
    }
    return out.join('; ');
  });

  // ================================================================================
  // -- P1 (professor Oscar) -----------------------------------------------------------
  // ================================================================================

  // Plan 5.2.6: the 'dica' message {gid, n} is an OPTIONAL message of PROTO 4
  // (src/config.js). A client without a listener (0.6-f5, or these pages: the
  // real net/room/match, no ui.js) gets it in the middle of a game and drops it
  // (net.js: handlers[ev] missing = ignored); the game goes on. A page that
  // listens (0.7-p1's ui.js) gets the payload.
  scenario('45 P1: mensagem "dica" no meio da partida: sem ouvinte é ignorada, a partida segue; com ouvinte chega', async (env) => {
    const W = makeWorld(env, 45);
    const S = pairFS(W, env);
    expect(startFS(W, S.H, S.G), 'partida não começou');
    expect(playFS(W, () => [S.H, S.G], SCHOLAR.slice(0, 3)), 'início: ' + sumFS(W, S.H, S.G));
    const gid = S.H.match.state.gid;
    const errs0 = (W.errors || []).length;
    const recv0 = S.G.net.stats.recv, recvH0 = S.H.net.stats.recv;
    // host -> guest and guest -> host, nobody listening
    expect(S.H.room.send('dica', { gid, n: 1 }) === true, 'room.send dica (anfitrião) não enviou');
    expect(S.G.room.send('dica', { gid, n: 1 }) === true, 'room.send dica (convidado) não enviou');
    W.run(3000);
    expect(S.G.net.stats.recv > recv0 && S.H.net.stats.recv > recvH0, 'a mensagem não chegou ao outro (o teste não mediria nada)');
    // the rest of the game, through the same pages
    expect(playFS(W, () => [S.H, S.G], SCHOLAR), 'depois da dica: ' + sumFS(W, S.H, S.G));
    bothFS(S.H, S.G, { winner: 'w', reason: 'mate' }, 'mate depois da dica');
    expect((W.errors || []).length === errs0, 'erros: ' + (W.errors || []).slice(errs0).join(' | '));
    // now with a listener on the guest (what 0.7-p1's ui.js does)
    const got = [];
    S.G.room.on('dica', (p) => got.push(p));
    S.H.room.send('dica', { gid, n: 2 });
    W.run(3000);
    expect(got.length === 1 && got[0].gid === gid && got[0].n === 2, 'ouvinte: ' + JSON.stringify(got));
    return 'sem ouvinte: ignorada nos dois sentidos, mate no lance 7; com ouvinte: {gid, n: 2} chegou';
  });

  async function run(env) {
    const results = { passed: 0, failed: 0, details: [] };
    // rules for direct checks (same source, its own window).
    const win = { Xadrez: { Chess: env.Chess } };
    // eslint-disable-next-line no-new-func
    new Function('window', env.rulesSrc)(win);
    const E = Object.assign({}, env, { rules: win.Xadrez.rules });
    for (const sc of scenarios) {
      if (env.only && sc.name.indexOf(env.only) !== 0) continue;
      const t0 = Date.now();
      let ok = false, info = '';
      try { info = (await sc.fn(E)) || ''; ok = true; } catch (e) { info = (e && e.message) || String(e); }
      const d = { name: sc.name, ok, info, ms: Date.now() - t0 };
      results.details.push(d);
      if (ok) results.passed++; else results.failed++;
      if (env.onResult) env.onResult(d, results);
      await new Promise(r => setTimeout(r, 0));
    }
    return results;
  }

  // -- Browser page ----------------------------------------------------------------
  function render(results, el) {
    const top = document.getElementById('summary');
    if (top) {
      const done = results.passed + results.failed;
      top.textContent = (results.failed ? 'FALHOU ' : 'PASSOU ') + results.passed + '/' + done +
        (results.failed ? ' (' + results.failed + ' falharam)' : '');
      top.className = results.failed ? 'bad' : 'good';
    }
    if (!el) return;
    el.innerHTML = '';
    for (const d of results.details) {
      const li = document.createElement('li');
      li.className = d.ok ? 'good' : 'bad';
      const b = document.createElement('b');
      b.textContent = (d.ok ? 'PASSOU ' : 'FALHOU ') + d.name + ' (' + d.ms + ' ms)';
      const s = document.createElement('div');
      s.textContent = d.info;
      li.appendChild(b); li.appendChild(s);
      el.appendChild(li);
    }
  }

  const api = { run, render, seeded, makePair, reloadGuest, makeWorld, makePage, pairFS, scenarios };
  if (typeof window !== 'undefined') window.MatchTest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
