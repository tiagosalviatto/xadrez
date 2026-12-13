(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // 2-player room over ns.net (one Supabase Realtime channel per room).
  // Adapted from axis-invaders' coop.js, room part only: create/join/leave,
  // the hello/welcome/ver/full/bye handshake, seat rules, a lobby message
  // re-sent every second and "partner lost / back" detection. No game state
  // yet: the chess protocol (start/mv/ack/st...) comes in F1, resume by game
  // id in F2.
  //
  // F1: the lobby also carries PRONTO ({ready, lg}: lg = id of the last game
  // this side knows, so a late "ready" from before a game can't start the
  // next one). The chess protocol itself lives in src/match.js, which
  // listens through subscribe() and sends through send().
  //
  // Roles: the HOST created the room (shows code, QR and the NFC invite); the
  // GUEST opened the invite link. Both run `update(dt)` from the logic tick
  // (src/tick.js, a setInterval), never from requestAnimationFrame.
  //
  // F2 resume (PROTO 3). ns.match tells the room which game is running
  // (setGame({gid, ply, minPly, peerId, active})):
  // - hello carries {gid, ply} while a game runs; welcome too (host side).
  // - Host: during a game the seat only goes back to the game's guest: a
  //   hello with the game's gid (any id/page: a new tab of the guest) or from
  //   the game's guest id (a reload), once the seated page is gone (left, or
  //   silent for LOST_AFTER). Anyone else gets 'full', also while a reopened
  //   room (host(name, savedCode)) waits for its guest.
  //   Also a hello WITHOUT a game, with the game's guest name (setGame
  //   peerName, case ignored): the guest on a device/tab that lost its storage
  //   (Safari private tab, another browser) typed its name again. It gets
  //   the seat on the same terms and ns.match re-sends start + st.
  // - Guest: while lost (or after the host's bye) in a game it says hello
  //   every 2 s and accepts a welcome from ANY page of the host carrying the
  //   same gid and ply >= its minPly (its record without its own last move,
  //   which ns.match re-sends: a killed host may have lost its last write),
  //   then re-locks onto that page (mp.hostNew tells ns.match the host came
  //   back on a new page).
  //
  // F3 (PROTO 4): the lobby also carries this side's set choice and how far
  // it has loaded what it needs: {set, ld} (setLobbyInfo). The partner's
  // arrive as mp.peer.set (id or null) and mp.peer.ld (0..100 or null). A new
  // set, or ld crossing 100 either way, goes out at once; other ld changes
  // ride the 1 s lobby.

  const LOST_AFTER = 8;       // seconds of silence before "connection lost"
  const SEAT_GRACE = 15;      // a silent guest keeps its seat this long before another id may take it
  const HELLO_EVERY = 1.5;    // guest re-sends hello until welcomed...
  const HELLO_EVERY_FULL = 3; // ...and slower while the seat is held for someone else
  const HELLO_EVERY_LOST = 2; // guest looking for its host again during a game (F2)
  const LOBBY_EVERY = 1;      // lobby state is re-sent (cheap, self-healing)

  function PROTO() { return (ns.config && ns.config.PROTO) || 1; }
  function log(msg) { if (ns.diag) ns.diag.log(msg); }
  function cleanName(s) { return ns.store ? ns.store.cleanName(s) : String(s || '').slice(0, 16); }
  // A set id on the wire (F3): short lowercase id ('classico', 'brinquedo').
  // Unknown ids pass (a newer page may have more sets); the UI decides.
  function isSetId(s) { return typeof s === 'string' && /^[a-z][a-z0-9_-]{0,15}$/.test(s); }
  function sameName(a, b) {
    const x = cleanName(a).toLowerCase();
    return !!x && x === cleanName(b).toLowerCase();
  }

  let mp = null; // the current room (null = none)

  function newMp(role, code, name) {
    return {
      role, code,
      url: ns.net.roomUrl(code),
      name,                  // our own name
      peer: null,            // { id?, nonce?, name }
      welcomed: false,       // guest: host answered our hello
      full: false,           // guest: room already had two players
      displaced: false,      // guest: someone else took our seat while we were away
      peerLeft: false,       // partner said bye
      byeAt: 0,
      lost: false,           // partner (or our socket) silent for too long
      lostAt: 0,             // Date.now() when it became lost
      lostCount: 0,
      lastLostSecs: 0,       // how long the last loss lasted
      joinedAt: 0,           // performance.now() when our socket joined
      error: null,           // shown on screen: 'supabase' | 'version' | text
      errorSticky: false,    // not cleared by a later successful join
      verRejects: 0,         // host: hellos refused for a different PROTO
      ready: false,          // our PRONTO (set by ns.match through setReady)
      lg: null,              // id of the last game we know (ns.match)
      set: null,             // F3: our set choice (id), sent in the lobby
      ld: null,              // F3: 0..100, how much of the sets we need is loaded
      game: null,            // F2: running game, set by ns.match (setGame): { gid, ply, minPly, peerId, peerName, active }
      reopened: false,       // host: host(name, code) reopened a saved room code
      auto: false,           // guest: joined without a user gesture (join(code, name, {auto:true}))
      hostNew: false,        // guest: welcomed back by a NEW page of the host during a game (ns.match consumes it)
      t: { hello: HELLO_EVERY, lobby: 0 },
      unsub: []
    };
  }

  // Subscribe to a partner message for the lifetime of this room.
  function listen(event, fn) {
    const own = mp;
    if (!own) return;
    own.unsub.push(ns.net.on(event, (p) => { if (mp === own) fn(p); }));
  }

  // -- Host --------------------------------------------------------------

  // The game the room carries for resume, or null (ns.match decides).
  function activeGame() {
    const g = mp && mp.game;
    return g && g.active && typeof g.gid === 'string' ? g : null;
  }

  // `code` (optional): reopen that room code (F2: the host's page was
  // recreated and resumes a saved game in the same room).
  function host(name, code) {
    if (mp) leave();
    const reopen = typeof code === 'string' && ns.net.isCode(code);
    if (!reopen) code = ns.net.newCode();
    mp = newMp('host', code, name);
    mp.reopened = reopen;
    log((reopen ? 'sala reaberta ' : 'sala criada ') + code + ' (anfitrião)');

    listen('hello', (p) => {
      const id = p._f;
      const page = p._n; // which page load of that player (net.js pageNonce)
      if (typeof id !== 'string') return;
      if (p.v !== PROTO()) {
        ns.net.send('ver', { to: id, tn: page, v: PROTO() });
        mp.verRejects++;
        log('hello recusado: versão ' + p.v + ' (a nossa é ' + PROTO() + ')');
        return;
      }
      const sameGuest = !!mp.peer && mp.peer.id === id;
      const samePage = sameGuest && mp.peer.nonce === page;
      // How long the seated page has really been gone: its silence (net.js
      // only counts that exact page, not a reload of it), but not counting
      // time our own connection was down.
      const ownUp = mp.joinedAt ? (performance.now() - mp.joinedAt) / 1000 : 0;
      const gone = Math.min(ns.net.peerSilence(), ownUp);
      // A reloaded guest keeps its id (net.js) and takes its seat back once
      // its old page is silent; a second live page with that id (a duplicated
      // tab) doesn't. Another id only gets the seat once the guest left or has
      // been gone a while (its tab storage was wiped): a blip isn't enough.
      let seatFree = !mp.peer || mp.peerLeft ||
        (sameGuest ? gone >= LOST_AFTER : (mp.lost && gone > SEAT_GRACE));
      // F2: during a game the seat is the game's guest's. It claims it back
      // with the game id (a new tab: new id) or its own id (a reload), as
      // soon as the seated page is gone; nobody else gets in.
      const g = activeGame();
      let claims = !!g && typeof p.gid === 'string' && p.gid === g.gid;
      // Same name as the game's guest and no game of its own: its storage is
      // gone (private tab, other browser), it typed the name again.
      if (g && !claims && !sameGuest && typeof p.gid !== 'string' && sameName(p.name, g.peerName)) claims = true;
      if (g && !sameGuest) {
        const known = claims || (!!g.peerId && id === g.peerId);
        seatFree = known && (!mp.peer || mp.peerLeft || gone >= LOST_AFTER);
      }
      if (!samePage && !seatFree) { ns.net.send('full', { to: id, tn: page }); return; }
      const fresh = !mp.peer || !samePage;
      if (!sameGuest) mp.peer = { id, name: '?' };
      // A new page of the guest starts not ready: the old page's PRONTO
      // (kept in mp.peer until the new lobby arrives) must not count.
      if (!samePage) { mp.peer.nonce = page; mp.peer.ready = false; mp.peer.lg = null; mp.peer.ld = null; }
      mp.peer.gid = claims ? g.gid : null; // ns.match: this page came back for the game
      ns.net.setPeer(id, page);
      const n = cleanName(p.name);
      if (n) mp.peer.name = n;
      mp.peerLeft = false;
      const w = { v: PROTO(), to: id, tn: page, name: mp.name };
      if (g) { w.gid = g.gid; w.ply = g.ply; }
      ns.net.send('welcome', w);
      sendLobby();
      if (fresh) log('convidado entrou: ' + mp.peer.name + ' (' + id + ':' + page + ')' + (claims ? ' · voltou à partida ' + g.gid + (p.gid ? '' : ' (pelo nome)') : ''));
    });

    listen('lobby', applyLobby);
    listen('bye', onBye);

    connect();
    return mp;
  }

  // Joins the channel; a permanent failure (e.g. realtime not configured) is
  // shown on screen instead of "connecting..." forever.
  function connect() {
    const own = mp;
    if (!ns.net.configured()) {
      own.error = 'supabase';
      own.errorSticky = true;
      log('Supabase não configurado (src/config.js)');
      return;
    }
    // Retries go on in the background; a later success clears the error
    // (not a version mismatch: reconnecting doesn't fix that).
    own.unsub.push(ns.net.onStatus((s) => {
      if (s !== 'joined' || mp !== own) return;
      if (!own.errorSticky) own.error = null;
      own.joinedAt = performance.now();
    }));
    ns.net.connect(own.code).catch((e) => {
      if (mp === own && ns.net.status !== 'joined') {
        own.error = (e && e.message) || 'erro de conexão';
        log('falha ao conectar: ' + own.error);
      }
    });
  }

  function applyLobby(p) {
    if (!mp.peer) return;
    const n = cleanName(p.name);
    if (n) mp.peer.name = n;
    mp.peer.ready = !!p.ready;
    mp.peer.lg = typeof p.lg === 'string' ? p.lg.slice(0, 24) : null;
    // F3: set choice and load progress (absent = an older page: unknown).
    mp.peer.set = isSetId(p.set) ? p.set : null;
    mp.peer.ld = typeof p.ld === 'number' && isFinite(p.ld) ? Math.max(0, Math.min(100, Math.round(p.ld))) : null;
    // Host side tells which page holds the guest seat: a guest that was
    // replaced while away finds out here.
    if (mp.role === 'guest' && typeof p.g === 'string' &&
        p.g !== ns.net.clientId + ':' + ns.net.pageNonce && !mp.displaced) {
      mp.displaced = true;
      mp.peerLeft = true;
      log('outro aparelho ocupou o nosso lugar na sala');
    }
  }

  function versionError() {
    if (mp.error === 'version') return;
    mp.error = 'version';
    mp.errorSticky = true;
    log('versão diferente da do anfitrião');
  }

  // -- Guest -------------------------------------------------------------

  // Guest looking for its host again during a game (F2): lost, or the
  // host said bye (its page may come back).
  function seekingHost() {
    return !!(mp && mp.role === 'guest' && activeGame() && !mp.displaced &&
      (mp.lost || mp.peerLeft || !mp.welcomed));
  }

  // net.js gate: a welcome from a page other than the locked one, only for
  // the running game, with the host's record at least as long as what the
  // guest needs from it (minPly: our own last move doesn't count, ns.match
  // sends it again).
  function resumeGate(ev, p) {
    if (ev !== 'welcome' || !seekingHost()) return false;
    const g = activeGame();
    return ns.net.isForMe(p) && p.v === PROTO() && p.gid === g.gid &&
      typeof p.ply === 'number' && p.ply >= (g.minPly || 0);
  }

  // `opts.auto`: joined with no user gesture (F2: a reloaded or reopened page
  // going back to its saved game); the UI unlocks audio on the first tap.
  function join(code, name, opts) {
    if (mp) leave();
    mp = newMp('guest', code, name);
    mp.auto = !!(opts && opts.auto);
    log('entrando na sala ' + code + ' (convidado' + (mp.auto ? ', automático' : '') + ')');
    if (typeof ns.net.setGate === 'function') ns.net.setGate(resumeGate);

    listen('welcome', (p) => {
      if (!ns.net.isForMe(p)) return;
      if (p.v !== PROTO()) { versionError(); return; }
      const first = !mp.peer;
      const prev = mp.peer && mp.peer.id ? mp.peer.id + ':' + mp.peer.nonce : null;
      mp.welcomed = true;
      mp.full = false;
      ns.net.setPeer(p._f, p._n);
      mp.peer = mp.peer || { name: '?' };
      mp.peer.id = p._f;
      mp.peer.nonce = p._n;
      const n = cleanName(p.name);
      if (n) mp.peer.name = n;
      if (first) log('conectado ao anfitrião ' + mp.peer.name);
      if (prev && prev !== p._f + ':' + p._n) {
        mp.hostNew = true;
        log('anfitrião voltou numa página nova (' + p._f + ':' + p._n + ')');
      }
      if (mp.peerLeft && !mp.displaced) { mp.peerLeft = false; mp.byeAt = 0; }
      sendLobby();
    });

    // The seat is taken. Before we ever got in: keep asking slowly (it frees
    // up if the other device leaves). After we were in: we were replaced.
    listen('full', (p) => {
      if (!ns.net.isForMe(p)) return;
      if (mp.peer) {
        if (!mp.displaced) log('lugar ocupado por outro aparelho');
        mp.displaced = true; mp.peerLeft = true; return;
      }
      if (!mp.full) log('sala ocupada');
      mp.full = true;
    });
    listen('ver', (p) => { if (ns.net.isForMe(p)) versionError(); });

    listen('lobby', applyLobby);
    listen('bye', () => { if (mp.welcomed || mp.peer) onBye(); }); // not from a stranger before we're in

    // After a reconnect we introduce ourselves again right away to be
    // welcomed back (the host answers the same page at once).
    mp.unsub.push(ns.net.onStatus((s) => {
      if (s !== 'joined' || !mp || mp.role !== 'guest') return;
      mp.t.hello = HELLO_EVERY;
      mp.welcomed = false;
    }));

    connect();
    return mp;
  }

  // -- Shared --------------------------------------------------------------

  function sendHello() {
    const p = { v: PROTO(), name: mp.name };
    const g = activeGame();
    if (g) { p.gid = g.gid; p.ply = g.minPly != null ? g.minPly : g.ply; }
    ns.net.send('hello', p);
  }

  function sendLobby() {
    if (!mp) return;
    mp.t.lobby = 0;
    const p = { name: mp.name, ready: !!mp.ready, lg: mp.lg || null };
    if (mp.set) p.set = mp.set;
    if (mp.ld != null) p.ld = mp.ld;
    if (mp.role === 'host' && mp.peer) p.g = mp.peer.id + ':' + mp.peer.nonce;
    ns.net.send('lobby', p);
  }

  function onBye() {
    if (!mp) return;
    if (mp.role === 'host') {
      if (!mp.peer) return; // nobody seated: a stranger's goodbye
      // Guest left: free the seat and wait for someone else.
      log('convidado saiu (bye)' + (mp.peer ? ': ' + mp.peer.name : ''));
      mp.peer = null;
      mp.lost = false;
      ns.net.setPeer(null);
      return;
    }
    log('anfitrião saiu (bye)');
    mp.peerLeft = true;
    mp.byeAt = performance.now(); // undone if the partner speaks again (see update)
  }

  // Leave the room (VOLTAR, SAIR...). Tells the partner first.
  function leave() {
    if (!mp) return;
    const old = mp;
    ns.net.send('bye', {});
    old.unsub.forEach(fn => fn());
    if (old.role === 'guest' && typeof ns.net.setGate === 'function') ns.net.setGate(null);
    mp = null;
    ns.net.close();
    clearInviteUrl();
    log('saiu da sala ' + old.code);
  }

  // Drop "?room=" so a reload doesn't reopen the invite.
  function clearInviteUrl() {
    if (ns.net.codeFromLocation() && history.replaceState) {
      const q = new URLSearchParams(location.search);
      q.delete('room');
      q.delete('auto');
      const s = q.toString().replace(/=(?=&|$)/g, ''); // keep bare flags like "?diag"
      history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
    }
  }

  // Called by the logic tick (every 250 ms) while in a room.
  function update(dt) {
    if (!mp) return;
    const net = ns.net;
    for (const k in mp.t) mp.t[k] += dt;

    if (net.status === 'joined' && !mp.joinedAt) mp.joinedAt = performance.now();

    // A "bye" is undone when the partner speaks again (e.g. the page came
    // back from the browser's back/forward cache, or was reloaded).
    if (mp.peerLeft && !mp.displaced && mp.byeAt && net.stats.lastPeerAt > mp.byeAt + 100) {
      mp.peerLeft = false;
      log('parceiro voltou depois do bye');
    }

    // Lost: our socket is down, or the partner has been silent too long.
    const wasLost = mp.lost;
    mp.lost = !!mp.peer && !mp.peerLeft &&
      (net.status !== 'joined' || net.peerSilence() > LOST_AFTER);
    if (mp.lost && !wasLost) {
      mp.lostAt = Date.now();
      mp.lostCount++;
      const sil = net.peerSilence();
      log('CONEXÃO PERDIDA (net ' + net.status + ', silêncio ' +
        (sil === Infinity ? '-' : sil.toFixed(1) + ' s') + ')');
    } else if (!mp.lost && wasLost) {
      mp.lastLostSecs = (Date.now() - mp.lostAt) / 1000;
      log('reconectado após ' + mp.lastLostSecs.toFixed(1) + ' s');
    }

    // Guest: hello until welcomed; in a game, also while the host is lost or
    // gone (F2: its page may come back, maybe a new one).
    const seeking = mp.role === 'guest' && activeGame() && (mp.lost || mp.peerLeft);
    const helloEvery = mp.full ? HELLO_EVERY_FULL : (seeking ? HELLO_EVERY_LOST : HELLO_EVERY);
    if (mp.role === 'guest' && (!mp.welcomed || seeking) && !mp.errorSticky && !mp.displaced &&
        net.status === 'joined' && mp.t.hello >= helloEvery) {
      mp.t.hello = 0;
      sendHello();
    }

    if (mp.peer && !mp.peerLeft && mp.t.lobby >= LOBBY_EVERY) sendLobby();
  }

  // Seconds the guest has been in the channel without the host answering.
  function waitingForHost() {
    if (!mp || mp.role !== 'guest' || mp.peer || !mp.joinedAt) return 0;
    return (performance.now() - mp.joinedAt) / 1000;
  }

  // PRONTO for the next game (ns.match). Sent at once and with every lobby.
  function setReady(ready, lg) {
    if (!mp) return false;
    mp.ready = !!ready;
    if (lg !== undefined) mp.lg = lg || null;
    if (mp.peer && !mp.peerLeft) sendLobby();
    return true;
  }

  // F3: this side's lobby info, {set?, ld?} (the UI calls it every tick; only
  // changes count). A new set, or ld reaching or leaving 100, is sent at once
  // (the partner's PRONTO gate and status line follow it); smaller ld steps
  // ride the 1 s lobby.
  function setLobbyInfo(info) {
    if (!mp || !info) return false;
    let now = false;
    if (info.set !== undefined) {
      const s = isSetId(info.set) ? info.set : null;
      if (s !== mp.set) { mp.set = s; now = true; }
    }
    if (info.ld !== undefined) {
      const l = typeof info.ld === 'number' && isFinite(info.ld) ? Math.max(0, Math.min(100, Math.round(info.ld))) : null;
      if (l !== mp.ld) {
        if ((l === 100) !== (mp.ld === 100)) now = true;
        mp.ld = l;
      }
    }
    if (now && mp.peer && !mp.peerLeft) sendLobby();
    return true;
  }

  // F2: the running game, from ns.match (null = none). See the top comment.
  function setGame(info) {
    if (!mp) return false;
    mp.game = info && typeof info.gid === 'string' ? info : null;
    return true;
  }

  // Listen to a partner message for as long as the page lives, whatever the
  // room: fn only runs while there is a room (ns.match subscribes once, at
  // load). Returns an unsubscribe function.
  function subscribe(event, fn) {
    return ns.net.on(event, (p) => { if (mp) fn(p); });
  }

  // An app-level message to the partner while in the room (e.g. 'vib').
  function send(event, payload) {
    if (!mp || !mp.peer) return false;
    return ns.net.send(event, payload || {});
  }

  // Closing/reloading the page: tell the partner right away instead of
  // letting it wait for the silence timeout.
  // Not when the page only goes into the back/forward cache (it may return).
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted && mp) ns.net.send('bye', {});
  });

  ns.room = {
    host, join, leave, update, send, waitingForHost, clearInviteUrl,
    setReady, subscribe, setGame, setLobbyInfo, isSetId,
    on: listen,
    configured: () => ns.net.configured(),
    get mp() { return mp; },
    LOST_AFTER
  };
})();
