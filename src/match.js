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
  // only ns.room's API (mp, send, subscribe, setReady, setGame), so
  // dev/match-test.js can run two of these against an in-memory network.
  //
  // F2, persistence and resume. Each side saves the game in localStorage
  // ('xadrez-partida', see persist()) BEFORE sending mv/ack/start/sack, and
  // whenever the result changes. savedGame() returns it while it can be
  // resumed (not over, saved < 24 h ago); resume(saved) restores it into the
  // room of the same code (host: room.host(name, code); guest:
  // room.join(code, name, {auto:true})) and fires 'start' {resumed:true} +
  // 'sync'. The room carries {gid, ply} in hello/welcome (room.setGame) so
  // the two pages find each other again; the host then re-sends start + st
  // and both fire 'resumed' {by: side that came back}. The host's record
  // stays the truth: it takes at most ONE move from the guest (the pending
  // one, re-sent from the guest's outbox), anything else is answered with st.
  // After 10 min without the partner, abandon() ends the game with no result
  // (reason 'abandoned'), also told to the partner ('abandon', reliable).
  // The host records every finished game in ns.history (Supabase queue);
  // the guest only keeps it in the local cache (ns.history.remember).
  //
  // F3 (PROTO 4), sets. Each side announces its set in the lobby (room.js
  // setLobbyInfo -> mp.set / mp.peer.set). The host fixes the set of each
  // color when it draws the colors: start carries sets {w, b} (the set of the
  // player of that color). state.sets keeps them; they are saved with the
  // game (and come back on resume), go to the history (white_set/black_set)
  // and to the 'start' event. A start without sets (never sent by PROTO 4,
  // kept for robustness) means the default set for both. ns.match.startGate
  // (optional function, set by the UI) holds the host's start while it
  // returns false (e.g. a set this phone needs is still downloading).

  const RESEND = 1;        // s between re-sends of an unacknowledged message
  const REASONS = ['mate', 'stalemate', 'insufficient', 'threefold', 'fifty', 'resign', 'agreement', 'abandoned'];
  const SAVE_KEY = 'partida';          // localStorage 'xadrez-partida' (ns.store adds the prefix)
  const SAVE_V = 1;                    // format of the saved game
  const SAVE_MAX_MS = 24 * 3600 * 1000; // older saved games don't resume
  const ABANDON_AFTER = 600;           // s without the partner before abandon() (ENCERRAR SEM RESULTADO)
  const DEFAULT_SET = 'classico';      // F3: a side that announced no set plays with this one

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
    peerReady: false,
    startedAt: 0,        // ms (Date.now) when the game started (host's clock)
    sets: null           // F3: { w, b } set ids of this game (fixed by the host at the start)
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
  // F2
  let gamePeerId = null;   // host: clientId of this game's guest (it may claim the seat back)
  let resumeWait = false;  // host: resumed, waiting for the guest to come back
  let resumeBy = null;     // guest: 'guest' (I resumed) | 'host' (its new page welcomed me): 'resumed' on the next st
  let pendingBuild = null; // resumed moves waiting for ns.Chess (src/bridge.js still loading)
  let awaySince = 0;       // Date.now() since the partner is missing during a game (0 = here)
  let recordedGid = null;  // gid already given to ns.history (once per game)

  function log(msg) { if (ns.diag) ns.diag.log(msg); }
  function rng() { return (ns.match && typeof ns.match.rng === 'function') ? ns.match.rng() : Math.random(); }
  function room() { return ns.room; }
  function mp() { return ns.room ? ns.room.mp : null; }
  function role() { const m = mp(); return m ? m.role : null; }
  function isHost() { return role() === 'host'; }
  function other(c) { return c === 'w' ? 'b' : 'w'; }
  function gidN(g) { const n = parseInt(String(g || '').split('.')[0], 10); return n > 0 ? n : 0; }
  function now() { return Date.now(); }
  function plyColor(n) { return n % 2 === 1 ? 'w' : 'b'; } // who made ply n (1-based)
  function isSetId(s) { return typeof s === 'string' && /^[a-z][a-z0-9_-]{0,15}$/.test(s); }
  // A {w, b} of set ids, or the default for what is missing/invalid.
  function cleanSets(x) {
    const o = x && typeof x === 'object' ? x : {};
    return { w: isSetId(o.w) ? o.w : DEFAULT_SET, b: isSetId(o.b) ? o.b : DEFAULT_SET };
  }
  function curMoves() { return state.game ? state.game.moves() : (pendingBuild ? pendingBuild.slice() : []); }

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
    persist();
    toHistory();
    emit('end', { result });
  }

  // -- Persistence (F2) --------------------------------------------------------

  function storage() {
    const st = ns.store;
    if (!st || typeof st.getJSON !== 'function') return null;
    // Not inside iframes (dev/duo.html): two frames share one localStorage
    // and would overwrite each other's game (net.js keeps no clientId there either).
    try { if (window.top !== window) return null; } catch (e) { return null; }
    return st;
  }

  function isCodeLike(c) {
    if (ns.net && typeof ns.net.isCode === 'function') return ns.net.isCode(c);
    return typeof c === 'string' && /^[A-Z0-9]{6}$/.test(c);
  }

  function validSaved(s) {
    if (!s || typeof s !== 'object' || s.v !== SAVE_V) return null;
    if (typeof s.gid !== 'string' || !s.gid || (s.role !== 'host' && s.role !== 'guest') || !isCodeLike(s.code)) return null;
    if (s.white !== 'host' && s.white !== 'guest') return null;
    if (s.myColor !== 'w' && s.myColor !== 'b') return null;
    if (!s.names || typeof s.names !== 'object' || !Array.isArray(s.moves)) return null;
    const isUci = ns.rules && typeof ns.rules.isUci === 'function' ? ns.rules.isUci : (u) => typeof u === 'string';
    if (!s.moves.every(isUci)) return null;
    if (!(typeof s.savedAt === 'number' && s.savedAt > 0)) return null;
    if (s.result != null && validResult(s.result) === undefined) return null;
    s.sets = cleanSets(s.sets); // F3; a save from 0.3 has none: the default set
    return s;
  }

  function readSaved() {
    const st = storage();
    return st ? validSaved(st.getJSON(SAVE_KEY, null)) : null;
  }

  // Saves the current game ('xadrez-partida'). Called before every mv / ack /
  // start / sack and whenever the result changes. A guest's result that
  // depends on its own unacknowledged move (e.g. its mating move) is not
  // saved yet: on a reload the move is re-sent and the result comes back.
  function persist() {
    const st = storage();
    const m = mp();
    if (!st || !m || m.displaced || !state.gid || !state.names || !state.myColor) return false;
    const host = m.role === 'host';
    const peerName = state.names[other(state.myColor)] || (m.peer && m.peer.name) || '';
    const rec = {
      v: SAVE_V,
      code: m.code,
      role: m.role,
      gid: state.gid,
      white: state.white,
      names: { w: state.names.w, b: state.names.b },
      myColor: state.myColor,
      moves: curMoves(),
      result: state.result && (host || !state.pending) ? { winner: state.result.winner, reason: state.result.reason } : null,
      startedAt: state.startedAt || now(),
      savedAt: now(),
      peerName,
      peerId: host ? gamePeerId : ((m.peer && m.peer.id) || null),
      sets: cleanSets(state.sets)
    };
    return st.setJSON(SAVE_KEY, rec);
  }

  // The game this device can resume: saved, not over, saved < 24 h ago.
  // A host's game that expired unfinished goes to the history as abandoned
  // (once: the saved copy is marked).
  function savedGame() {
    const s = readSaved();
    if (!s || s.result) return null;
    if (now() - s.savedAt < SAVE_MAX_MS) return JSON.parse(JSON.stringify(s));
    if (s.role === 'host') {
      recordSaved(s, { winner: null, reason: 'abandoned' });
      const st = storage();
      if (st) st.setJSON(SAVE_KEY, Object.assign({}, s, { result: { winner: null, reason: 'abandoned' } }));
    }
    return null;
  }

  // JOGAR COM ALGUÉM over a saved game. The host's unfinished game (with at
  // least one move) goes to the history as abandoned, ended at its last save.
  function discardSaved() {
    const s = readSaved();
    if (s && s.role === 'host' && !s.result && s.moves.length > 0) recordSaved(s, { winner: null, reason: 'abandoned' });
    const st = storage();
    if (st) st.setJSON(SAVE_KEY, null);
    return !!s;
  }

  // -- History (F2) -------------------------------------------------------------

  function iso(ms) { try { return new Date(ms).toISOString(); } catch (e) { return new Date().toISOString(); } }

  function historyRow(gid, room, names, sets, result, moves, startedAt, endedAt) {
    const ss = cleanSets(sets);
    const start = startedAt > 0 ? startedAt : endedAt;
    return {
      gid,
      room: room || null,
      white_name: (names && names.w) || '?',
      black_name: (names && names.b) || '?',
      white_set: ss.w,
      black_set: ss.b,
      winner: result.winner,
      reason: result.reason,
      plies: moves.length,
      moves: moves.join(' '),
      started_at: iso(start),
      ended_at: iso(endedAt),
      duration_s: Math.max(0, Math.round((endedAt - start) / 1000)),
      app_version: (ns.config && ns.config.VERSION) || null
    };
  }

  function recordSaved(s, result) {
    const h = ns.history;
    if (!h || typeof h.record !== 'function') return;
    try { h.record(historyRow(s.gid, s.code, s.names, s.sets, result, s.moves, s.startedAt, s.savedAt)); } catch (e) { console.error(e); }
  }

  // At the end of every game: the host records it (server queue), the guest
  // only remembers what it saw (local cache). The host records once per game
  // (its result never changes); the guest's view may still be corrected by an
  // st, so it updates its cache entry.
  function toHistory() {
    const h = ns.history;
    const m = mp();
    if (!h || !m || !state.result || !state.gid) return;
    const row = historyRow(state.gid, m.code, state.names, state.sets, state.result, curMoves(), state.startedAt, now());
    try {
      if (m.role === 'host') {
        if (recordedGid === state.gid || typeof h.record !== 'function') return;
        recordedGid = state.gid;
        h.record(row);
      } else if (typeof h.remember === 'function') {
        h.remember(row);
      }
    } catch (e) { console.error(e); }
  }

  // -- Room link (F2): what hello/welcome carry ------------------------------------

  function gameActive() { return !!state.gid && state.phase === 'playing' && !state.result; }

  function syncRoomGame() {
    const r = room();
    if (!r || typeof r.setGame !== 'function' || !mp()) return;
    // A guest whose own last move (maybe the final one) isn't acknowledged
    // yet still looks for the host.
    const active = gameActive() || (!isHost() && !!state.gid && state.pending && state.phase !== 'idle');
    if (!active) { if (mp().game) r.setGame(null); return; }
    const ply = state.game ? state.game.ply() : (pendingBuild ? pendingBuild.length : 0);
    // minPly (guest): the shortest host record it can take back. Its own last
    // move doesn't count, pending or acked: the guest can always re-send it
    // (resendMine) and the host takes it as its +1. Acked counts too because a
    // killed host may lose its last localStorage write (Chromium commits
    // localStorage a few seconds late); without this the two pages would
    // never find each other again.
    let minPly = ply;
    if (!isHost() && ply > 0 && plyColor(ply) === state.myColor) minPly = ply - 1;
    // peerName (host): a guest whose storage is gone gets the seat back by name (room.js).
    const peerName = isHost() && state.names ? state.names[other(state.myColor)] || null : null;
    const g = mp().game;
    if (g && g.gid === state.gid && g.ply === ply && g.minPly === minPly && g.peerId === gamePeerId && g.peerName === peerName) return;
    r.setGame({ gid: state.gid, ply, minPly, peerId: gamePeerId, peerName, active: true });
  }

  // Partner missing during a game (lost, left, not back yet after a resume).
  function refreshAway() {
    const m = mp();
    const away = gameActive() && (!m || !m.peer || m.peerLeft || m.lost || m.displaced);
    if (!away) awaySince = 0;
    else if (!awaySince) awaySince = now();
  }

  function lostFor() {
    refreshAway();
    return awaySince ? Math.max(0, (now() - awaySince) / 1000) : 0;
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
    resumeBy = null;
    pendingBuild = null;
    awaySince = 0;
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
    state.sets = null;
    gameCount = 0;
    lastWhite = null;
    lobbyLg = null;
    wasLost = false;
    peerKey = null;
    state.startedAt = 0;
    gamePeerId = null;
    resumeWait = false;
    recordedGid = null;
  }

  function setLobby(ready) {
    const r = room();
    if (r && typeof r.setReady === 'function') r.setReady(!!ready, lobbyLg);
  }

  // -- Starting a game ---------------------------------------------------------

  // false = could not build the game (ns.Chess not loaded yet: src/bridge.js
  // is a module and may finish after the room is up). Nothing changes then,
  // so the host's re-sent start tries again.
  function begin(gid, white, names, startedAt, sets) {
    let game;
    try { game = ns.rules.create(); } catch (e) { log('partida não iniciada: ' + e.message); return false; }
    resetGame();
    const host = isHost();
    const m = mp();
    resumeWait = false;
    gamePeerId = host && m && m.peer ? m.peer.id || null : null;
    state.startedAt = typeof startedAt === 'number' && startedAt > 0 ? startedAt : now();
    state.gid = gid;
    state.white = white;
    state.names = names;
    state.sets = cleanSets(sets);
    state.myColor = (white === 'host') === host ? 'w' : 'b';
    state.game = game;
    state.result = null;
    state.phase = 'playing';
    state.meReady = false;
    state.peerReady = false;
    lobbyLg = gid;
    persist();
    syncRoomGame();
    setLobby(false);
    log('partida ' + gid + ': eu jogo de ' + (state.myColor === 'w' ? 'brancas' : 'pretas') +
      ' · sets ' + state.sets.w + '/' + state.sets.b);
    emit('start', { myColor: state.myColor, names, sets: { w: state.sets.w, b: state.sets.b } });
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
    // F3: each player's set goes with the color that player got.
    const hostSet = isSetId(m.set) ? m.set : DEFAULT_SET;
    const guestSet = m.peer && isSetId(m.peer.set) ? m.peer.set : DEFAULT_SET;
    const sets = white === 'host' ? { w: hostSet, b: guestSet } : { w: guestSet, b: hostSet };
    const gid = (gameCount + 1) + '.' + Math.floor(rng() * 0x100000).toString(36);
    if (!begin(gid, white, names, undefined, sets)) return;
    gameCount++;
    lastWhite = white;
    queue('start', 'start', startPayload());
  }

  function startPayload() {
    const ss = cleanSets(state.sets);
    return { gid: state.gid, white: state.white, names: state.names, t: state.startedAt, sets: { w: ss.w, b: ss.b } };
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
    if (pendingBuild) return; // a resumed game still loading: the start comes again
    if (!begin(p.gid, p.white, names, p.t, p.sets)) return; // no sack: the start comes again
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
      if (state.pending && !outbox.some(o => o.ev === 'mv')) {
        state.pending = false;
        // A resumed guest whose re-sent last move ends the game (its mate):
        // the result was held back while the move was pending (buildPending).
        const r = !state.result && state.game ? state.game.result() : null;
        if (r) finish(r);
        persist();
        changed();
      }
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
    persist(); // saved before the ack: the sender may forget the move once acked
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
    if (isHost() || p.gid !== state.gid || !Array.isArray(p.moves) || !state.game) return;
    const res = validResult(p.result);
    if (res === undefined) return;
    // The host's record only grows: a shorter one, or one without the result
    // we know it has, is an old message that arrived late.
    if (p.moves.length < hostPly || (hostResult && !res)) return;
    // F2: the first official state after a resume closes the cycle.
    if (resumeBy) { const by = resumeBy; resumeBy = null; log('partida retomada (' + by + ')'); emit('resumed', { by }); }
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
    const local = state.result && (state.result.reason === 'resign' || state.result.reason === 'agreement' ||
      state.result.reason === 'abandoned');
    if (!finalRes && local) finalRes = state.result;
    const same = sameMoves && sameResult(finalRes, state.result);
    if (same) { if (wasPending) { persist(); changed(); } return; }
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
    persist();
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

  // The partner gave up waiting for us (abandon(), 10 min lost): no result.
  // The host's own result, if it has one, stands (it answers with st).
  function onAbandon(p) {
    if (p.gid !== state.gid || typeof p.ply !== 'number' || (!state.game && !pendingBuild)) return;
    ack(p.ply, 'abandon');
    if (!isHost()) hostResult = true;
    const want = { winner: null, reason: 'abandoned' };
    if (!state.result) { finish(want); changed(); }
    else if (!sameResult(state.result, want)) disagree();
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
    r.subscribe('abandon', wrap(onAbandon));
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
    persist(); // saved before it is sent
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
    if (ok) finish({ winner: null, reason: 'agreement' }); // saved before the reply goes
    queue('reply:' + o.ply, 'reply', { gid: state.gid, ply: o.ply, ok: !!ok });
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

    if (host && state.phase === 'ready' && state.meReady && state.peerReady && connected() && gateOpen()) {
      hostStart();
      return;
    }

    // A resumed game whose chess.js only arrived now (src/bridge.js).
    if (pendingBuild) buildPending();

    // Host: a reloaded guest page lost the game -> send start (then st) again.
    // F2: also a new page (new id) that came back with the game id, and the
    // guest's first page after this host resumed (once the resumed game is
    // built: until then the guest just waits, seated).
    if (host && peer && !pendingBuild) {
      const key = (peer.id || '') + ':' + (peer.nonce || '');
      const sameId = !!peerKey && !!peer.id && peerKey.split(':')[0] === peer.id;
      const claimed = !!state.gid && peer.gid === state.gid;
      const inGame = !!state.gid && (state.phase === 'playing' || state.phase === 'ended');
      if (inGame && ((peerKey && key !== peerKey && (sameId || claimed)) || resumeWait)) {
        const by = resumeWait ? 'host' : 'guest';
        log(resumeWait ? 'convidado voltou: reenviando a partida retomada' : 'convidado recarregou: reenviando a partida');
        resumeWait = false;
        if (peer.id && peer.id !== gamePeerId) { gamePeerId = peer.id; persist(); }
        queue('start', 'start', startPayload());
        sendSt();
        if (gameActive()) emit('resumed', { by });
      }
      peerKey = key;
    }

    // Guest: the host came back on a new page (it was killed and resumed).
    if (!host && m.hostNew) {
      m.hostNew = false;
      if (state.gid && (gameActive() || state.pending)) {
        if (!resumeBy) resumeBy = 'host';
        // The new page's record is the truth from now on (the old page's
        // late messages are locked out by net.js): it may be one move short.
        hostPly = 0;
        hostResult = false;
        resendMine();
        askState();
      }
    }

    // Back from "lost": the guest asks for the official state.
    const lost = !!m.lost;
    if (wasLost && !lost && !host && state.gid) askState();
    wasLost = lost;

    syncRoomGame();
    refreshAway();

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

  // F3: the UI's optional hold on the host's start (sets still loading).
  function gateOpen() {
    const g = ns.match && ns.match.startGate;
    if (typeof g !== 'function') return true;
    try { return !!g(); } catch (e) { console.error(e); return true; }
  }

  // -- Resume (F2) ----------------------------------------------------------------

  // Guest: my own last move goes out again (the host acks a repeat, takes it
  // as its +1, or answers with st). Used after a resume and when the host
  // comes back on a new page.
  function resendMine() {
    const game = state.game;
    if (isHost() || !game || state.result) return;
    const ply = game.ply();
    if (ply === 0 || plyColor(ply) !== state.myColor || outbox.some(o => o.key === 'mv:' + ply)) return;
    state.pending = true;
    queue('mv:' + ply, 'mv', { gid: state.gid, ply, uci: game.moves()[ply - 1], fh: game.fenHash() });
  }

  // Builds the resumed game once ns.Chess exists. true = built (or nothing to do).
  function buildPending() {
    if (!pendingBuild) return true;
    let game;
    try { game = ns.rules.create(pendingBuild); } catch (e) { return false; }
    pendingBuild = null;
    state.game = game;
    log('partida retomada montada: ' + game.ply() + ' lances');
    if (!isHost()) {
      // My own last move may never have reached the host: send it again.
      resendMine();
      askState();
    }
    emit('sync', syncPayload());
    const r = game.result();
    if (r && !state.result && (isHost() || !state.pending)) finish(r);
    syncRoomGame();
    changed();
    return true;
  }

  // Restores a saved game (savedGame()) into the room of the same code and
  // role, opening it if the UI hasn't (host: room.host(name, code); guest:
  // room.join(code, name, {auto:true})). Fires 'start' {resumed:true} and
  // 'sync' (once chess.js is loaded: until then the phase is already
  // 'playing' with state.game null, and 'sync' follows). false = nothing to
  // resume.
  function resume(saved) {
    subscribe();
    const s = validSaved(saved);
    if (!s || s.result || now() - s.savedAt >= SAVE_MAX_MS || !ns.room) return false;
    const myName = (s.names && s.names[s.myColor]) || (ns.store && ns.store.name) || 'JOGADOR';
    let m = mp();
    if (!m || m.role !== s.role || m.code !== s.code) {
      if (s.role === 'host') ns.room.host(myName, s.code);
      else ns.room.join(s.code, myName, { auto: true });
      m = mp();
    }
    if (!m || m.role !== s.role || m.code !== s.code) return false;
    checkRoom();
    if (state.gid === s.gid && (state.phase === 'playing' || state.phase === 'ended')) return true; // already here
    resetGame();
    const names = { w: String(s.names.w || '?').slice(0, 16), b: String(s.names.b || '?').slice(0, 16) };
    state.gid = s.gid;
    state.white = s.white;
    state.names = names;
    state.sets = cleanSets(s.sets);
    state.myColor = s.myColor;
    state.game = null;
    state.result = null;
    state.phase = 'playing';
    state.meReady = false;
    state.peerReady = false;
    state.startedAt = typeof s.startedAt === 'number' && s.startedAt > 0 ? s.startedAt : s.savedAt;
    lobbyLg = s.gid;
    gameCount = Math.max(gameCount, gidN(s.gid));
    lastWhite = s.white;
    gamePeerId = typeof s.peerId === 'string' ? s.peerId : null;
    peerKey = null;
    recordedGid = null;
    if (m.role === 'host') resumeWait = true; else resumeBy = 'guest';
    pendingBuild = s.moves.slice();
    awaySince = now();
    log('retomando a partida ' + s.gid + ' (' + s.moves.length + ' lances, ' + m.role + ')');
    setLobby(false);
    emit('start', { myColor: state.myColor, names, sets: { w: state.sets.w, b: state.sets.b }, resumed: true });
    if (!buildPending()) { syncRoomGame(); changed(); }
    return true;
  }

  // ENCERRAR SEM RESULTADO: only after ABANDON_AFTER s without the partner.
  function abandon() {
    checkRoom();
    if (!gameActive() || lostFor() < ABANDON_AFTER) return false;
    const ply = curMoves().length;
    finish({ winner: null, reason: 'abandoned' });
    queue('abandon:' + ply, 'abandon', { gid: state.gid, ply });
    syncRoomGame();
    changed();
    return true;
  }

  // -- F4: captured pieces and material ----------------------------------------
  // Derived from the move list only (the truth), so it reads the same after a
  // resume, an st or a reload. material(moves?) (default: the current game)
  // -> { w: {p, n, b, r, q}, b: {...}, adv, ply } or null (no chess.js, or a
  // list that doesn't replay). w = pieces captured BY white (black pieces),
  // en passant included; adv = white's material on the board minus black's
  // (p1 n3 b3 r5 q9), so a promotion counts too. The replay is cached and
  // extended move by move while the list only grows (one game), and rebuilt
  // when it doesn't (a new game, a shorter st).
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let matCache = null; // { moves: [uci], game, caps: {w, b} }

  function emptyCaps() { return { p: 0, n: 0, b: 0, r: 0, q: 0 }; }

  function material(moves) {
    if (moves == null) moves = state.game ? state.game.moves() : [];
    if (!Array.isArray(moves) || !ns.rules || typeof ns.Chess !== 'function') return null;
    let c = matCache;
    const prefix = c && c.moves.length <= moves.length && c.moves.every((u, i) => u === moves[i]);
    if (!prefix) {
      try { c = { moves: [], game: ns.rules.create(), caps: { w: emptyCaps(), b: emptyCaps() } }; } catch (e) { return null; }
    }
    for (let i = c.moves.length; i < moves.length; i++) {
      const info = c.game.applyUci(moves[i]);
      if (!info) { matCache = null; return null; }
      c.moves.push(moves[i]);
      if (info.captured && VALUE[info.captured.type] != null && info.captured.type !== 'k') c.caps[info.color][info.captured.type]++;
    }
    matCache = c;
    let adv = 0;
    for (const p of c.game.pieces()) adv += (p.color === 'w' ? 1 : -1) * (VALUE[p.type] || 0);
    return { w: Object.assign({}, c.caps.w), b: Object.assign({}, c.caps.b), adv, ply: c.moves.length };
  }

  // Debug/test view of the internals (not used by the UI).
  function debug() {
    return {
      outbox: outbox.map(o => o.key),
      needPending,
      hostPly,
      lobbyLg,
      gameCount,
      lastWhite,
      gamePeerId,
      resumeWait,
      resumeBy,
      pendingBuild: !!pendingBuild,
      awaySince
    };
  }

  ns.match = {
    state, on, setReady, play, resign, offerDraw, answerDraw, backToRoom, update,
    canPlay, canOfferDraw, debug,
    savedGame, resume, discardSaved, abandon, lostFor,
    material, // F4: captured pieces + material balance, from the move list
    ABANDON_AFTER, DEFAULT_SET,
    startGate: null, // F3: optional () => bool, set by the UI (see gateOpen)
    rng: null // tests may set a seeded random() here
  };
  subscribe();
  // chess.js arrives with src/bridge.js: build a resumed game right away, so
  // the view (mounted on the same event) finds it.
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('xadrez-ready', () => { if (pendingBuild) buildPending(); });
    }
  } catch (e) { /* no window events (tests) */ }
})();
