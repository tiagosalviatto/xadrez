(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // A chess game between the two phones of a room (ns.room). The truth is the
  // list of UCI moves; ns.rules validates every move on both sides.
  //
  // Authority: the HOST keeps the official record. The guest plays
  // optimistically (applies its own move at once); the host accepts from the
  // guest only the next ply, legal, on the guest's turn and with the same
  // position hash (fh). Anything else is answered with `st` (the official
  // moves + result), and the guest repositions without animation ('sync').
  // The host never takes back a move and never changes a result once set, so
  // its record only grows: that is what makes late, duplicated or reordered
  // messages harmless.
  //
  // Reliable messages (start, mv, resign, offer, reply) sit in an outbox and
  // are re-sent every second until acknowledged (`sack` for start, `ack`
  // otherwise; ack.k tells resign/offer/reply apart, a move's ack has no k).
  // Receiving is idempotent: a repeat is acknowledged again and changes
  // nothing. A guest that sees something it can't fit asks with `need`
  // (re-sent every second until an `st` arrives); it also asks after the
  // room comes back from "lost".
  //
  // Draw offers: only on the opponent's turn (right after your own move,
  // as over the board), so the offerer can't move while it stands. Any move
  // ends it. One offer per ply.
  //
  // Driven by update(dt) from the logic tick (src/tick.js, 250 ms). Uses
  // only ns.room's API (mp, send, subscribe, setReady), so dev/match-test.js
  // can run two of these against an in-memory network.

  const RESEND = 1;        // s between re-sends of an unacknowledged message
  const REASONS = ['mate', 'stalemate', 'insufficient', 'threefold', 'fifty', 'resign', 'agreement'];

  const state = {
    phase: 'idle',       // idle | ready | playing | ended
    gid: null,           // game id "<n>.<random>" (n grows with each game of the room)
    myColor: null,       // 'w' | 'b'
    white: null,         // 'host' | 'guest'
    names: null,         // { w, b }
    game: null,          // ns.rules Game
    result: null,        // null | { winner: 'w'|'b'|null, reason }
    drawOffer: null,     // null | { from: 'me'|'peer', ply }
    pending: false,      // my last move not acknowledged yet
    meReady: false,
    peerReady: false
  };

  const handlers = Object.create(null);
  let curMp = null;        // the room this state belongs to
  let outbox = [];         // [{ key, ev, payload, t }]
  let needPending = false; // guest: waiting for an `st`
  let needT = 0;
  let answered = Object.create(null); // ply -> ok: draw offers I answered (this game)
  let offeredPly = -1;     // ply of my last draw offer (one per ply: a repeat would be ignored by the peer)
  let gameCount = 0;       // host: games started in this room
  let lastWhite = null;    // host: 'host'|'guest' of the last game (colors alternate)
  let lobbyLg = null;      // last game id this side announces in the lobby
  let hostPly = 0;         // guest: highest ply the host is known to have (st/mv)
  let hostResult = false;  // guest: the host is known to have a result
  let wasLost = false;
  let peerKey = null;      // host: guest id:page, to notice a reloaded guest
  let subscribed = false;

  function log(msg) { if (ns.diag) ns.diag.log(msg); }
  function rng() { return (ns.match && typeof ns.match.rng === 'function') ? ns.match.rng() : Math.random(); }
  function room() { return ns.room; }
  function mp() { return ns.room ? ns.room.mp : null; }
  function role() { const m = mp(); return m ? m.role : null; }
  function isHost() { return role() === 'host'; }
  function other(c) { return c === 'w' ? 'b' : 'w'; }
  function gidN(g) { const n = parseInt(String(g || '').split('.')[0], 10); return n > 0 ? n : 0; }

  function emit(type, data) {
    const list = handlers[type];
    if (!list) return;
    for (const fn of list.slice()) { try { fn(data); } catch (e) { console.error(e); } }
  }
  function changed() { emit('state', state); }

  function on(type, fn) {
    (handlers[type] = handlers[type] || []).push(fn);
    return () => {
      const l = handlers[type];
      if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
    };
  }

  function send(ev, payload) {
    const r = room();
    return r ? !!r.send(ev, payload) : false;
  }

  // -- Outbox (reliable messages) -------------------------------------------

  function queue(key, ev, payload) {
    outbox = outbox.filter(o => o.key !== key);
    outbox.push({ key, ev, payload, t: 0 });
    send(ev, payload);
  }
  function unqueue(key) { outbox = outbox.filter(o => o.key !== key); }
  function unqueueWhere(fn) { outbox = outbox.filter(o => !fn(o)); }

  // -- Helpers ---------------------------------------------------------------

  function lastMoveOf(game) {
    const m = game.moves();
    if (!m.length) return null;
    const u = m[m.length - 1];
    return { from: u.slice(0, 2), to: u.slice(2, 4) };
  }

  function syncPayload() {
    const g = state.game;
    return {
      pieces: g.pieces(),
      lastMove: lastMoveOf(g),
      check: g.inCheck() ? g.kingSquare(g.turn()) : null
    };
  }

  function validResult(r) {
    if (r == null) return null;
    if (typeof r !== 'object' || REASONS.indexOf(r.reason) < 0) return undefined;
    if (r.winner !== null && r.winner !== 'w' && r.winner !== 'b') return undefined;
    return { winner: r.winner, reason: r.reason };
  }

  function sameResult(a, b) {
    if (!a || !b) return a === b;
    return a.winner === b.winner && a.reason === b.reason;
  }

  // Sets the result (once) and moves to 'ended'.
  function finish(result) {
    state.result = result;
    state.drawOffer = null;
    unqueueWhere(o => o.ev === 'offer');
    if (state.phase === 'playing') state.phase = 'ended';
    log('fim da partida: ' + result.reason + (result.winner ? ' (vencem ' + (result.winner === 'w' ? 'brancas' : 'pretas') + ')' : ''));
    emit('end', { result });
  }

  // After any move was applied to state.game (mine or the peer's).
  function afterMove() {
    state.drawOffer = null;
    unqueueWhere(o => o.ev === 'offer');
    if (!state.result) {
      const r = state.game.result();
      if (r) finish(r);
    }
  }

  // `rej` = ply of the guest's move this st refuses (if it answers one): the
  // guest only takes back its own pending move when told so, because an st
  // that merely crossed that move on the wire looks the same otherwise.
  function sendSt(rej) {
    if (!state.game) return;
    const p = { gid: state.gid, moves: state.game.moves(), result: state.result };
    if (rej) p.rej = rej;
    send('st', p);
  }

  function askState() {
    if (isHost() || !state.gid) return;
    if (!needPending) log('pedindo o estado oficial ao anfitrião (need)');
    needPending = true;
    needT = 0;
    send('need', { gid: state.gid, ply: state.game ? state.game.ply() : 0 });
  }

  // Host side: the guest said something that doesn't fit -> official state.
  // Guest side: ask for it.
  function disagree(rej) { if (isHost()) sendSt(rej); else askState(); }

  function resetGame() {
    outbox = [];
    needPending = false;
    answered = Object.create(null);
    offeredPly = -1;
    hostPly = 0;
    hostResult = false;
    state.drawOffer = null;
    state.pending = false;
  }

  // The room changed (created, left, replaced): start over.
  function resetAll() {
    resetGame();
    state.phase = 'idle';
    state.gid = null;
    state.myColor = null;
    state.white = null;
    state.names = null;
    state.game = null;
    state.result = null;
    state.meReady = false;
    state.peerReady = false;
    gameCount = 0;
    lastWhite = null;
    lobbyLg = null;
    wasLost = false;
    peerKey = null;
  }

  function setLobby(ready) {
    const r = room();
    if (r && typeof r.setReady === 'function') r.setReady(!!ready, lobbyLg);
  }

  // -- Starting a game ---------------------------------------------------------

  // false = could not build the game (ns.Chess not loaded yet: src/bridge.js
  // is a module and may finish after the room is up). Nothing changes then,
  // so the host's re-sent start tries again.
  function begin(gid, white, names) {
    let game;
    try { game = ns.rules.create(); } catch (e) { log('partida não iniciada: ' + e.message); return false; }
    resetGame();
    const host = isHost();
    state.gid = gid;
    state.white = white;
    state.names = names;
    state.myColor = (white === 'host') === host ? 'w' : 'b';
    state.game = game;
    state.result = null;
    state.phase = 'playing';
    state.meReady = false;
    state.peerReady = false;
    lobbyLg = gid;
    setLobby(false);
    log('partida ' + gid + ': eu jogo de ' + (state.myColor === 'w' ? 'brancas' : 'pretas'));
    emit('start', { myColor: state.myColor, names });
    changed();
    return true;
  }

  // Host: both ready -> draw the colors (first game) or alternate them.
  function hostStart() {
    const m = mp();
    const white = lastWhite ? (lastWhite === 'host' ? 'guest' : 'host') : (rng() < 0.5 ? 'host' : 'guest');
    const hostName = m.name || '?';
    const guestName = (m.peer && m.peer.name) || '?';
    const names = white === 'host' ? { w: hostName, b: guestName } : { w: guestName, b: hostName };
    const gid = (gameCount + 1) + '.' + Math.floor(rng() * 0x100000).toString(36);
    if (!begin(gid, white, names)) return;
    gameCount++;
    lastWhite = white;
    queue('start', 'start', { gid, white, names });
  }

  // -- Messages ----------------------------------------------------------------

  function onStart(p) {
    if (isHost() || typeof p.gid !== 'string') return;
    if (p.gid === state.gid) { send('sack', { gid: p.gid }); return; }
    if (gidN(p.gid) <= gidN(state.gid)) return; // an older game, late
    if (p.white !== 'host' && p.white !== 'guest') return;
    const names = p.names && typeof p.names === 'object'
      ? { w: String(p.names.w || '?').slice(0, 16), b: String(p.names.b || '?').slice(0, 16) }
      : { w: '?', b: '?' };
    if (!begin(p.gid, p.white, names)) return; // no sack: the start comes again
    send('sack', { gid: p.gid });
    // This start may be a re-send for a reloaded page, in the middle of the
    // game: the host answers the sack with one st, which may be lost. Asking
    // (re-sent until an st arrives) makes that reliable; on a fresh game the
    // st is empty and changes nothing.
    askState();
  }

  function onSack(p) {
    if (!isHost() || p.gid !== state.gid) return;
    const had = outbox.some(o => o.key === 'start');
    unqueue('start');
    // The guest may have (re)joined after moves were made: bring it up to date.
    if (had && state.game && (state.game.ply() > 0 || state.result)) sendSt();
  }

  function ack(ply, k) {
    const p = { gid: state.gid, ply };
    if (k) p.k = k;
    send('ack', p);
  }

  function onAck(p) {
    if (p.gid !== state.gid || typeof p.ply !== 'number') return;
    if (!isHost() && p.k === 'resign') hostResult = true; // the host has a result now
    if (!p.k) {
      if (!isHost() && p.ply > hostPly) hostPly = p.ply; // the host has my move
      // A move ack also covers any earlier move of mine.
      unqueueWhere(o => o.ev === 'mv' && o.payload.ply <= p.ply);
      if (state.pending && !outbox.some(o => o.ev === 'mv')) { state.pending = false; changed(); }
      return;
    }
    unqueue(p.k + ':' + p.ply);
  }

  function onMv(p) {
    if (p.gid !== state.gid || !state.game || typeof p.ply !== 'number' || !ns.rules.isUci(p.uci)) return;
    const g = state.game;
    const host = isHost();
    if (!host && p.ply > hostPly) hostPly = p.ply;
    const ply = g.ply();
    if (p.ply <= ply) {
      // Already have it (a repeat) or a different move at that ply.
      if (g.moves()[p.ply - 1] === p.uci) ack(p.ply); else disagree(p.ply);
      return;
    }
    const peerColor = other(state.myColor);
    if (p.ply !== ply + 1 || state.result || g.turn() !== peerColor) {
      // Missing moves, out of turn or after the end: host refuses (st),
      // guest asks for the official state.
      disagree(p.ply);
      return;
    }
    const info = g.applyUci(p.uci, typeof p.fh === 'string' ? p.fh : undefined);
    if (!info) { log('lance recusado: ' + p.uci + ' (ply ' + p.ply + ')'); disagree(p.ply); return; }
    // The peer moved after my move: it has mine.
    unqueueWhere(o => o.ev === 'mv');
    state.pending = false;
    ack(p.ply);
    emit('move', { info, by: 'peer' });
    afterMove();
    changed();
  }

  function onNeed(p) {
    if (!isHost() || p.gid !== state.gid) return;
    sendSt();
  }

  // Guest: the host's official state.
  function onSt(p) {
    if (isHost() || p.gid !== state.gid || !Array.isArray(p.moves)) return;
    const res = validResult(p.result);
    if (res === undefined) return;
    // The host's record only grows: a shorter one, or one without the result
    // we know it has, is an old message that arrived late.
    if (p.moves.length < hostPly || (hostResult && !res)) return;
    // The host just doesn't have my pending move yet (this st was sent before
    // it arrived): nothing to take back, the move is still being re-sent.
    const mine = state.game.moves();
    if (mine.length === p.moves.length + 1 && p.rej !== mine.length &&
        outbox.some(o => o.key === 'mv:' + mine.length) &&
        mine.slice(0, p.moves.length).join() === p.moves.join()) {
      needPending = false;
      return;
    }
    let game;
    try { game = ns.rules.create(p.moves); } catch (e) { log('st inválido: ' + e.message); return; }
    hostPly = p.moves.length;
    if (res) hostResult = true;
    needPending = false;
    // My moves are settled now (the host has them, or refused them). My draw
    // offer stays on its way only if the moves didn't change: it still
    // follows the same position.
    const sameMoves = game.moves().join() === state.game.moves().join();
    unqueueWhere(o => o.ev === 'mv' || (o.ev === 'offer' && !sameMoves));
    const wasPending = state.pending;
    state.pending = false;
    let finalRes = res || game.result();
    // My own resignation or accepted draw stands until the host answers it
    // with a result of its own (its messages are re-sent until acknowledged;
    // this st may simply be older than that).
    const local = state.result && (state.result.reason === 'resign' || state.result.reason === 'agreement');
    if (!finalRes && local) finalRes = state.result;
    const same = sameMoves && sameResult(finalRes, state.result);
    if (same) { if (wasPending) changed(); return; }
    log('estado oficial recebido: ' + game.ply() + ' lances' + (finalRes ? ', fim: ' + finalRes.reason : ''));
    state.game = game;
    if (!sameMoves) { state.drawOffer = null; offeredPly = -1; }
    emit('sync', syncPayload());
    const hadResult = state.result;
    if (finalRes && !sameResult(finalRes, hadResult)) {
      state.result = null;
      finish(finalRes);
    } else if (!finalRes && hadResult) {
      // The result was mine alone (e.g. my mating move, refused by the host):
      // the game goes on, even if I already went back to the room screen.
      state.result = null;
      if (state.phase !== 'playing') {
        state.phase = 'playing';
        if (state.meReady) { state.meReady = false; setLobby(false); }
      }
    }
    changed();
  }

  function onResign(p) {
    if (p.gid !== state.gid || !state.game || typeof p.ply !== 'number') return;
    ack(p.ply, 'resign');
    if (!isHost()) hostResult = true;
    const want = { winner: state.myColor, reason: 'resign' };
    if (!state.result) {
      finish(want);
      changed();
      if (p.ply !== state.game.ply()) disagree();
    } else if (!sameResult(state.result, want)) {
      disagree();
    }
  }

  function onOffer(p) {
    if (p.gid !== state.gid || !state.game || typeof p.ply !== 'number') return;
    const ply = state.game.ply();
    if (p.ply > ply) return; // I don't have the move it follows yet: no ack, it comes again
    ack(p.ply, 'offer');
    if (p.ply < ply || p.ply in answered || state.result) return; // expired or answered
    if (state.drawOffer && state.drawOffer.from === 'peer' && state.drawOffer.ply === p.ply) return;
    if (state.game.turn() !== state.myColor) return; // offers come on the receiver's turn
    state.drawOffer = { from: 'peer', ply: p.ply };
    emit('offer', { from: 'peer' });
    changed();
  }

  function onReply(p) {
    if (p.gid !== state.gid || !state.game || typeof p.ply !== 'number') return;
    ack(p.ply, 'reply');
    const mine = state.drawOffer && state.drawOffer.from === 'me' && state.drawOffer.ply === p.ply;
    if (mine) {
      state.drawOffer = null;
      unqueue('offer:' + p.ply);
      if (p.ok && !state.result) finish({ winner: null, reason: 'agreement' });
      emit('offerAnswer', { ok: !!p.ok });
      changed();
      return;
    }
    if (p.ok && !(state.result && state.result.reason === 'agreement')) disagree();
  }

  function subscribe() {
    if (subscribed || !ns.room || typeof ns.room.subscribe !== 'function') return;
    subscribed = true;
    const r = ns.room;
    const wrap = (fn) => (p) => {
      if (!p || typeof p !== 'object') return;
      if (mp() !== curMp) checkRoom();
      fn(p);
    };
    r.subscribe('start', wrap(onStart));
    r.subscribe('sack', wrap(onSack));
    r.subscribe('mv', wrap(onMv));
    r.subscribe('ack', wrap(onAck));
    r.subscribe('need', wrap(onNeed));
    r.subscribe('st', wrap(onSt));
    r.subscribe('resign', wrap(onResign));
    r.subscribe('offer', wrap(onOffer));
    r.subscribe('reply', wrap(onReply));
  }

  function checkRoom() {
    const m = mp();
    if (m === curMp) return;
    curMp = m;
    resetAll();
    changed();
  }

  // -- Actions -------------------------------------------------------------------

  function connected() {
    const m = mp();
    return !!(m && m.peer && !m.peerLeft);
  }

  // PRONTO / not ready, on the connected screen (before a game or after
  // backToRoom). Returns false when not possible now.
  function setReady(ready) {
    subscribe();
    checkRoom();
    if (state.phase !== 'idle' && state.phase !== 'ready') return false;
    if (ready && !connected()) return false;
    state.meReady = !!ready;
    state.phase = ready ? 'ready' : 'idle';
    setLobby(ready);
    changed();
    return true;
  }

  function canPlay() {
    return state.phase === 'playing' && !state.result && state.game &&
      state.game.turn() === state.myColor;
  }

  // My move. Applied at once and sent. null = not my turn / illegal.
  function play(uci) {
    checkRoom();
    if (!canPlay()) return null;
    const info = state.game.applyUci(uci);
    if (!info) return null;
    const ply = info.ply;
    const fh = state.game.fenHash();
    state.pending = true;
    queue('mv:' + ply, 'mv', { gid: state.gid, ply, uci, fh });
    emit('move', { info, by: 'me' });
    afterMove();
    changed();
    return info;
  }

  function resign() {
    checkRoom();
    if (state.phase !== 'playing' || state.result || !state.game) return false;
    const ply = state.game.ply();
    finish({ winner: other(state.myColor), reason: 'resign' });
    queue('resign:' + ply, 'resign', { gid: state.gid, ply });
    changed();
    return true;
  }

  // Only on the opponent's turn (right after my move); once per ply.
  // Same rule as offerDraw(), without side effects (the UI greys the button).
  function canOfferDraw() {
    if (state.phase !== 'playing' || state.result || !state.game || state.drawOffer) return false;
    const g = state.game;
    return !(g.turn() === state.myColor || g.ply() === 0 || g.ply() === offeredPly);
  }

  function offerDraw() {
    checkRoom();
    if (!canOfferDraw()) return false;
    const g = state.game;
    const ply = g.ply();
    offeredPly = ply;
    state.drawOffer = { from: 'me', ply };
    queue('offer:' + ply, 'offer', { gid: state.gid, ply });
    changed();
    return true;
  }

  function answerDraw(ok) {
    checkRoom();
    const o = state.drawOffer;
    if (!o || o.from !== 'peer' || state.result) return false;
    answered[o.ply] = !!ok;
    state.drawOffer = null;
    queue('reply:' + o.ply, 'reply', { gid: state.gid, ply: o.ply, ok: !!ok });
    if (ok) finish({ winner: null, reason: 'agreement' });
    changed();
    return true;
  }

  // After the end: back to the connected screen, for a new PRONTO. The last
  // game stays in state (gid, game, result) until the next one starts, and
  // late messages about it are still answered.
  function backToRoom() {
    checkRoom();
    if (state.phase !== 'ended') return false;
    state.phase = 'idle';
    state.meReady = false;
    setLobby(false);
    changed();
    return true;
  }

  // -- Tick ---------------------------------------------------------------------

  function update(dt) {
    subscribe();
    checkRoom();
    const m = mp();
    if (!m) return;
    dt = dt > 0 ? dt : 0;
    const host = m.role === 'host';
    let dirty = false;

    // Partner's PRONTO, from the lobby (room.js). The host only counts it if
    // the guest has seen the same last game (a late "ready" from before the
    // previous game must not start a new one).
    const peer = m.peer && !m.peerLeft ? m.peer : null;
    const peerLg = peer && typeof peer.lg === 'string' ? peer.lg : null;
    const peerReady = !!(peer && peer.ready && (!host || peerLg === lobbyLg));
    if (peerReady !== state.peerReady) { state.peerReady = peerReady; dirty = true; }

    // Guest that doesn't know the host's last game (it reloaded, or the start
    // is still on its way): announce that one, so a later PRONTO counts.
    if (!host && peerLg && peerLg !== lobbyLg && !state.meReady && gidN(peerLg) > gidN(lobbyLg)) {
      lobbyLg = peerLg;
      setLobby(false);
    }

    if (host && state.phase === 'ready' && state.meReady && state.peerReady && connected()) {
      hostStart();
      return;
    }

    // Host: a reloaded guest page lost the game -> send start (then st) again.
    if (host && peer) {
      const key = (peer.id || '') + ':' + (peer.nonce || '');
      if (peerKey && key !== peerKey && state.gid && peer.id && peerKey.split(':')[0] === peer.id &&
          (state.phase === 'playing' || state.phase === 'ended')) {
        log('convidado recarregou: reenviando a partida');
        queue('start', 'start', { gid: state.gid, white: state.white, names: state.names });
      }
      peerKey = key;
    }

    // Back from "lost": the guest asks for the official state.
    const lost = !!m.lost;
    if (wasLost && !lost && !host && state.gid) askState();
    wasLost = lost;

    for (const o of outbox) {
      o.t += dt;
      if (o.t >= RESEND) { o.t = 0; send(o.ev, o.payload); }
    }
    if (needPending) {
      needT += dt;
      if (needT >= RESEND) askState();
    }
    if (dirty) changed();
  }

  // Debug/test view of the internals (not used by the UI).
  function debug() {
    return {
      outbox: outbox.map(o => o.key),
      needPending,
      hostPly,
      lobbyLg,
      gameCount,
      lastWhite
    };
  }

  ns.match = {
    state, on, setReady, play, resign, offerDraw, answerDraw, backToRoom, update,
    canPlay, canOfferDraw, debug,
    rng: null // tests may set a seeded random() here
  };
  subscribe();
})();
