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

  const LOST_AFTER = 8;       // seconds of silence before "connection lost"
  const SEAT_GRACE = 15;      // a silent guest keeps its seat this long before another id may take it
  const HELLO_EVERY = 1.5;    // guest re-sends hello until welcomed...
  const HELLO_EVERY_FULL = 3; // ...and slower while the seat is held for someone else
  const LOBBY_EVERY = 1;      // lobby state is re-sent (cheap, self-healing)

  function PROTO() { return (ns.config && ns.config.PROTO) || 1; }
  function log(msg) { if (ns.diag) ns.diag.log(msg); }
  function cleanName(s) { return ns.store ? ns.store.cleanName(s) : String(s || '').slice(0, 16); }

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

  function host(name) {
    if (mp) leave();
    const code = ns.net.newCode();
    mp = newMp('host', code, name);
    log('sala criada ' + code + ' (anfitrião)');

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
      const seatFree = !mp.peer || mp.peerLeft ||
        (sameGuest ? gone >= LOST_AFTER : (mp.lost && gone > SEAT_GRACE));
      if (!samePage && !seatFree) { ns.net.send('full', { to: id, tn: page }); return; }
      const fresh = !mp.peer || !samePage;
      if (!sameGuest) mp.peer = { id, name: '?' };
      // A new page of the guest starts not ready: the old page's PRONTO
      // (kept in mp.peer until the new lobby arrives) must not count.
      if (!samePage) { mp.peer.nonce = page; mp.peer.ready = false; mp.peer.lg = null; }
      ns.net.setPeer(id, page);
      const n = cleanName(p.name);
      if (n) mp.peer.name = n;
      mp.peerLeft = false;
      ns.net.send('welcome', { v: PROTO(), to: id, tn: page, name: mp.name });
      sendLobby();
      if (fresh) log('convidado entrou: ' + mp.peer.name + ' (' + id + ':' + page + ')');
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

  function join(code, name) {
    if (mp) leave();
    mp = newMp('guest', code, name);
    log('entrando na sala ' + code + ' (convidado)');

    listen('welcome', (p) => {
      if (!ns.net.isForMe(p)) return;
      if (p.v !== PROTO()) { versionError(); return; }
      const first = !mp.peer;
      mp.welcomed = true;
      mp.full = false;
      ns.net.setPeer(p._f, p._n);
      mp.peer = mp.peer || { name: '?' };
      const n = cleanName(p.name);
      if (n) mp.peer.name = n;
      if (first) log('conectado ao anfitrião ' + mp.peer.name);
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
    ns.net.send('hello', { v: PROTO(), name: mp.name });
  }

  function sendLobby() {
    if (!mp) return;
    mp.t.lobby = 0;
    const p = { name: mp.name, ready: !!mp.ready, lg: mp.lg || null };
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

    const helloEvery = mp.full ? HELLO_EVERY_FULL : HELLO_EVERY;
    if (mp.role === 'guest' && !mp.welcomed && !mp.errorSticky && !mp.displaced &&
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
    setReady, subscribe,
    on: listen,
    configured: () => ns.net.configured(),
    get mp() { return mp; },
    LOST_AFTER
  };
})();
