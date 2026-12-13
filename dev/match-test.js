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
  //   MatchTest.run({ Chess, rulesSrc, matchSrc }) -> Promise<{passed, failed, details}>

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
        lost: false, peerLeft: false, ready: false, lg: null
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
        bus.send(side, 'lobby', { name: r.mp.name, ready: r.mp.ready, lg: r.mp.lg });
      },
      deliver(ev, p) {
        if (ev === 'lobby') {
          r.mp.peer.ready = !!p.ready;
          r.mp.peer.lg = typeof p.lg === 'string' ? p.lg : null;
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

  async function run(env) {
    const results = { passed: 0, failed: 0, details: [] };
    // rules for direct checks (same source, its own window).
    const win = { Xadrez: { Chess: env.Chess } };
    // eslint-disable-next-line no-new-func
    new Function('window', env.rulesSrc)(win);
    const E = Object.assign({}, env, { rules: win.Xadrez.rules });
    for (const sc of scenarios) {
      const t0 = Date.now();
      let ok = false, info = '';
      try { info = sc.fn(E) || ''; ok = true; } catch (e) { info = (e && e.message) || String(e); }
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

  const api = { run, render, seeded, makePair, reloadGuest, scenarios };
  if (typeof window !== 'undefined') window.MatchTest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
