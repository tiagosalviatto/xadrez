(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Minimal Supabase Realtime "Broadcast" client for 2-player rooms: both
  // phones join the channel "xadrez-<CODE>" and relay small JSON messages through
  // Supabase (no server of our own). Speaks the Phoenix protocol (vsn 1.0.0)
  // over one WebSocket, so the game keeps having no dependencies.
  //
  // Also does, for every room: a ping/pong every PING_MS of silence (round-trip time + "is the
  // other phone still there?"), dead-socket detection and automatic reconnect,
  // and an optional on-screen debug line when the URL has "?net".
  //
  // Every message carries the sender's id (`_f`). Once the game locks onto its
  // partner (setPeer), messages from anyone else in the room are ignored.

  const HEARTBEAT_MS = 8000;    // also our dead-socket probe: unanswered -> reopen
  const PING_MS = 3000;         // max quiet time before a ping (liveness + RTT); game traffic also counts
  const JOIN_RETRY_MS = 1200;   // Realtime answers "initializing" on a cold project
  const OPEN_DEADLINE_MS = 10000; // socket open + channel join must finish by then
  const MAX_BUFFERED = 64 * 1024; // drop state messages when the uplink is backed up
  const HIDDEN_REOPEN_MS = 3000;  // back from background after this long: fresh socket
  const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
  const ROOM_LEN = 6;

  function randomString(len, alphabet) {
    const out = [];
    const buf = new Uint32Array(len);
    window.crypto.getRandomValues(buf);
    for (let i = 0; i < len; i++) out.push(alphabet[buf[i] % alphabet.length]);
    return out.join('');
  }

  // Tells our messages apart. Inside the Android app (user agent contains
  // "XadrezApp/") it is kept in localStorage, so the host keeps its identity
  // across app restarts (needed by the F2 resume). In a browser it is kept for
  // the tab's lifetime (sessionStorage), as in axis-invaders, so a reload,
  // e.g. iOS reloading a tab it evicted, comes back as the same player.
  // Never stored in iframes (dev/duo.html): two frames of one tab would share it.
  const inApp = /XadrezApp\//.test(navigator.userAgent);
  const clientId = (function () {
    const KEY = 'xadrez-client';
    let store = null;
    try { store = inApp ? window.localStorage : window.sessionStorage; } catch (e) { /* ignore */ }
    let id = null;
    const top = window.top === window;
    try { if (top && store) id = store.getItem(KEY); } catch (e) { /* ignore */ }
    if (!id || id.length !== 8) {
      id = randomString(8, ROOM_ALPHABET);
      try { if (top && store) store.setItem(KEY, id); } catch (e) { /* ignore */ }
    }
    return id;
  })();
  // Differs on every page load: a duplicated tab (same sessionStorage, same
  // id) or a reload can be told apart from the page that was already there.
  const pageNonce = randomString(6, ROOM_ALPHABET);

  let ws = null;
  let code = null;        // room code we want to be in (null = none)
  let topic = null;
  let status = 'idle';    // idle | connecting | joined | reconnecting | closed
  let ref = 0;
  let joinRef = null;
  let peerId = null;      // partner we listen to (null = anyone)...
  let peerNonce = null;   // ...and which page of it (a reload or a duplicated tab is another page)
  let retryTimer = null;  // reconnect or join retry (one at a time)
  let deadlineTimer = null;
  let heartbeatTimer = null;
  let pingTimer = null;
  let pendingHb = null;   // ref of an unanswered heartbeat
  let failures = 0;       // failed opens/joins since the last successful join
  let lastSentAt = 0;
  let lastPingAt = -Infinity;
  let backoff = 500;
  let hiddenAt = 0;
  let joinWaiters = [];   // resolvers of connect() promises
  let gate = null;        // setGate(): lets some messages from other pages through

  const handlers = Object.create(null); // event -> [fn]
  const statusFns = [];

  const stats = {
    rtt: null,          // last round trip in ms
    rttAvg: null,       // smoothed
    lastPeerAt: 0,      // performance.now() of the last message from the partner
    sentRate: 0, recvRate: 0, // messages per second (last full second)
    sent: 0, recv: 0, dropped: 0,
    joinErrors: 0, lastError: ''
  };
  let sentThisSec = 0, recvThisSec = 0, secStart = performance.now();

  function setStatus(s) {
    if (status === s) return;
    status = s;
    for (const fn of statusFns) { try { fn(s); } catch (e) { console.error(e); } }
  }

  function configured() {
    const cfg = ns.config || {};
    return !!(cfg.supabaseUrl && cfg.supabaseAnonKey && cfg.supabaseUrl.indexOf('SEUPROJETO') < 0);
  }

  function wsUrl() {
    const cfg = ns.config;
    return cfg.supabaseUrl.replace(/^http/, 'ws') +
      '/realtime/v1/websocket?apikey=' + encodeURIComponent(cfg.supabaseAnonKey) + '&vsn=1.0.0';
  }

  function raw(obj) {
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(obj));
    return true;
  }

  function join() {
    retryTimer = null;
    joinRef = String(++ref);
    const payload = {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: '', enabled: false },
        postgres_changes: [],
        private: false
      }
    };
    // access_token must be a JWT. The legacy anon key is one ("eyJ...", as in
    // axis-invaders); a new publishable key (sb_publishable_...) is not, and
    // public channels only need it as the apikey of the socket URL.
    const key = String(ns.config.supabaseAnonKey);
    if (/^eyJ/.test(key)) payload.access_token = key;
    raw({ topic, event: 'phx_join', ref: joinRef, join_ref: joinRef, payload });
  }

  function clearTimers() {
    clearTimeout(retryTimer); retryTimer = null;
    clearTimeout(deadlineTimer); deadlineTimer = null;
    clearInterval(heartbeatTimer); heartbeatTimer = null;
    clearInterval(pingTimer); pingTimer = null;
    pendingHb = null;
  }

  // A connect() that keeps failing is reported to its caller (who shows an
  // error) while retries go on in the background.
  function failWaiters(reason) {
    if (!joinWaiters.length) return;
    const w = joinWaiters; joinWaiters = [];
    w.forEach(r => r.reject(new Error(reason)));
  }

  // -- F4: "servidor dormindo" -------------------------------------------------
  // The Supabase Free project pauses after ~7 days without use; its Realtime
  // socket then never opens. Cheap and honest check: only after
  // PROBE_AFTER attempts in a row whose socket never even opened (a slow
  // network still opens it, late, and resets the count; a socket that opened
  // but didn't join is not counted), one GET of the REST root with the
  // apikey tells why:
  //   5xx / 540 (paused)                         -> 'sleeping'
  //   network error, and this page's own origin  -> 'sleeping' (internet works,
  //     answers (the paused project may answer     the project doesn't)
  //     without CORS headers, i.e. a network error)
  //   network error, own origin unreachable too  -> 'offline'
  //   navigator.onLine === false                 -> 'offline'
  //   any other HTTP answer (2xx/4xx)            -> 'network' (server awake: the
  //                                                  phone's connection)
  //   no answer within PROBE_TIMEOUT_MS          -> 'unknown' (slow: say nothing new)
  // A join clears it ('ok'). At most one probe per PROBE_EVERY_MS. The UI
  // reads ns.net.health; retry() reconnects at once (TENTAR DE NOVO).
  const PROBE_AFTER = 3;
  const PROBE_TIMEOUT_MS = 8000;
  const PROBE_EVERY_MS = 30000;
  let openFails = 0;      // attempts in a row whose socket never opened
  let sockOpened = false; // the current attempt's socket fired onopen
  let probing = false;
  let probeAt = -Infinity;
  let probeSeq = 0;
  const health = { state: 'ok', detail: '', at: 0, openFails: 0, probes: 0 };

  function setHealth(s, detail) {
    if (health.state === s && health.detail === (detail || '')) return;
    health.state = s;
    health.detail = detail || '';
    health.at = Date.now();
    if (ns.diag) ns.diag.log('servidor: ' + s + (detail ? ' (' + detail + ')' : ''));
  }

  function withTimeout(p, ms) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), ms);
      p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
    });
  }

  function getOnce(url, headers) {
    const f = window.fetch;
    if (typeof f !== 'function') return Promise.reject(new Error('sem fetch'));
    let p;
    try { p = Promise.resolve(f.call(window, url, { method: 'GET', headers: headers || {}, cache: 'no-store' })); } catch (e) { p = Promise.reject(e); }
    return withTimeout(p, PROBE_TIMEOUT_MS);
  }

  function probe() {
    if (probing || !code || !configured()) return;
    if (performance.now() - probeAt < PROBE_EVERY_MS) return;
    probing = true;
    probeAt = performance.now();
    health.probes++;
    const seq = ++probeSeq;
    const done = (s, detail) => {
      if (seq !== probeSeq) return;
      probing = false;
      if (status === 'joined') { setHealth('ok'); return; } // joined meanwhile: nothing to say
      setHealth(s, detail);
    };
    if (navigator.onLine === false) { done('offline', 'navigator.onLine = false'); return; }
    if (health.state === 'ok') setHealth('probing');
    const cfg = ns.config;
    const key = String(cfg.supabaseAnonKey);
    const h = { apikey: key };
    if (/^eyJ/.test(key)) h.Authorization = 'Bearer ' + key;
    getOnce(cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/', h).then((r) => {
      const st = Number(r && r.status) || 0;
      if (st >= 500 || st === 0) done('sleeping', 'REST ' + (st || '?'));
      else done('network', 'REST ' + st);
    }, (err) => {
      const why = String((err && err.message) || err);
      if (why === 'timeout') { done('unknown', 'REST sem resposta em ' + PROBE_TIMEOUT_MS / 1000 + ' s'); return; }
      // Network error: the project, or this phone? Ask our own origin.
      let own = null;
      try { own = location.origin && /^https?:/.test(location.origin) ? location.origin + location.pathname : null; } catch (e) { own = null; }
      if (!own) { done('sleeping', 'REST: ' + why); return; }
      getOnce(own + (own.indexOf('?') < 0 ? '?' : '&') + 'probe=' + Date.now()).then(
        (r) => done(Number(r && r.status) > 0 ? 'sleeping' : 'offline', 'REST: ' + why + ' · site ' + (r && r.status)),
        (e2) => done(String((e2 && e2.message) || e2) === 'timeout' ? 'unknown' : 'offline', 'REST: ' + why + ' · site: ' + ((e2 && e2.message) || e2)));
    });
  }

  // Forgets the verdict, the count and any probe still running (its answer
  // is dropped): on TENTAR DE NOVO, and when a room is left or another one
  // opened (a verdict belongs to the room it was reached in).
  function resetHealth() {
    probeSeq++;
    probing = false;
    probeAt = -Infinity;
    openFails = 0;
    health.openFails = 0;
    setHealth('ok');
  }

  // TENTAR DE NOVO: reconnect now (also forgets the last verdict).
  function retry() {
    resetHealth();
    if (!code) return false;
    failures = 0;
    backoff = 500;
    open();
    return true;
  }

  function scheduleReconnect() {
    if (!code) return;
    clearTimers();
    if (!sockOpened) {
      openFails++;
      health.openFails = openFails;
      // The phone itself says it has no network: no need to wait or ask.
      if (navigator.onLine === false) { probeSeq++; probing = false; setHealth('offline', 'navigator.onLine = false'); }
      else if (openFails >= PROBE_AFTER) probe();
    }
    if (++failures >= 3) failWaiters(stats.lastError || 'sem conexão com o servidor');
    setStatus('reconnecting');
    retryTimer = setTimeout(open, backoff);
    backoff = Math.min(4000, backoff * 2);
  }

  function heartbeat() {
    if (pendingHb) { scheduleReconnect(); return; } // last one never answered: socket is dead
    pendingHb = String(++ref);
    raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: pendingHb });
  }

  function open() {
    if (!code) return;
    clearTimers();
    if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; try { ws.close(); } catch (e) { /* ignore */ } }
    if (status !== 'reconnecting') setStatus('connecting');
    let sock;
    sockOpened = false;
    try { sock = new WebSocket(wsUrl()); } catch (e) { ws = null; scheduleReconnect(); return; }
    ws = sock;
    // Socket open + channel join must complete in time, or start over.
    deadlineTimer = setTimeout(() => { if (sock === ws) scheduleReconnect(); }, OPEN_DEADLINE_MS);
    sock.onopen = () => {
      if (sock !== ws) return;
      sockOpened = true;
      openFails = 0;
      health.openFails = 0;
      join();
      heartbeatTimer = setInterval(heartbeat, HEARTBEAT_MS);
    };
    sock.onmessage = (m) => { if (sock === ws) onMessage(m.data); };
    sock.onerror = () => { /* onclose follows */ };
    sock.onclose = () => { if (sock === ws) scheduleReconnect(); };
  }

  function onMessage(data) {
    let msg;
    try { msg = JSON.parse(data); } catch (e) { return; }

    if (msg.topic === 'phoenix') {
      if (msg.ref === pendingHb) pendingHb = null; // socket is alive
      return;
    }
    if (msg.topic !== topic) return;

    if (msg.event === 'phx_reply' && msg.ref === joinRef) {
      if (msg.payload && msg.payload.status === 'ok') {
        clearTimeout(deadlineTimer); deadlineTimer = null;
        backoff = 500;
        failures = 0;
        stats.joinErrors = 0;
        stats.lastError = '';
        startPing();
        probeSeq++; probing = false; // a probe still running has nothing left to say
        setHealth('ok');
        const w = joinWaiters; joinWaiters = [];
        w.forEach(r => r.resolve());
        setStatus('joined'); // last: a listener may close/switch rooms
      } else {
        // "InitializingProjectConnection" right after a cold start is normal;
        // anything else (bad key, private-only channels...) is kept for ?net.
        const reason = (msg.payload && msg.payload.response && msg.payload.response.reason) || 'join refused';
        stats.joinErrors++;
        stats.lastError = String(reason).slice(0, 80);
        const transient = /Initializing/i.test(reason);
        if (!transient || stats.joinErrors >= 5) failWaiters(stats.lastError);
        clearTimeout(retryTimer);
        retryTimer = setTimeout(join, transient ? JOIN_RETRY_MS : Math.min(15000, JOIN_RETRY_MS * stats.joinErrors));
      }
      return;
    }
    if (msg.event === 'phx_error' || msg.event === 'phx_close') {
      if (msg.join_ref && msg.join_ref !== joinRef) return; // about an older join
      if (code) {
        clearTimeout(retryTimer);
        clearInterval(pingTimer); pingTimer = null;
        setStatus('reconnecting');
        retryTimer = setTimeout(join, JOIN_RETRY_MS);
      }
      return;
    }
    if (msg.event !== 'broadcast' || !msg.payload) return;

    const ev = msg.payload.event;
    const payload = msg.payload.payload || {};
    const from = payload._f;
    // Anyone but the partner's page (a third phone, a duplicated tab, a
    // reloaded page of the partner) is ignored, except for hello, which the
    // host answers, and whatever the gate lets through (F2 resume: room.js
    // lets a guest that lost its host accept a `welcome` from a NEW page of
    // the host carrying the same game id and a ply >= its own; the room then
    // re-locks onto that page with setPeer). Such messages don't count as
    // the partner being alive.
    const fromPeer = !peerId || (from === peerId && (!peerNonce || payload._n === peerNonce));
    if (!fromPeer && ev !== 'hello' && !gateOpen(ev, payload)) return;
    stats.recv++; recvThisSec++;
    if (fromPeer) stats.lastPeerAt = performance.now();

    if (ev === 'ping') { send('pong', { t: payload.t, to: from, tn: payload._n }); return; }
    if (ev === 'pong') {
      if (isForMe(payload)) {
        stats.rtt = performance.now() - payload.t;
        stats.rttAvg = stats.rttAvg == null ? stats.rtt : stats.rttAvg * 0.8 + stats.rtt * 0.2;
      }
      return;
    }
    const list = handlers[ev];
    if (list) for (const fn of list.slice()) { try { fn(payload); } catch (e) { console.error(e); } }
  }

  // The ping proves we're alive and measures RTT. It goes out whenever we've
  // been quiet for PING_MS (so the partner never hears silence much longer
  // than that), but not while game traffic already flows (fewer billed
  // messages), except one every 10 s to keep the RTT fresh.
  function startPing() {
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      const now = performance.now();
      if (now - lastSentAt < PING_MS && now - lastPingAt < 10000) return;
      lastPingAt = now;
      send('ping', { t: now });
    }, 500);
  }

  function tickRates() {
    const now = performance.now();
    if (now - secStart >= 1000) {
      stats.sentRate = sentThisSec; stats.recvRate = recvThisSec;
      sentThisSec = 0; recvThisSec = 0; secStart = now;
    }
  }

  // Broadcast `payload` as `event` to the partner. Dropped (returns false)
  // while not joined or while the uplink is backed up: callers send state
  // continuously and the next message supersedes this one.
  function send(event, payload) {
    if (status !== 'joined' || !ws) return false;
    if (ws.bufferedAmount > MAX_BUFFERED) { stats.dropped++; return false; }
    const data = Object.assign({}, payload, { _f: clientId, _n: pageNonce });
    const ok = raw({
      topic, event: 'broadcast', ref: String(++ref), join_ref: joinRef,
      payload: { type: 'broadcast', event, payload: data }
    });
    if (ok) { stats.sent++; sentThisSec++; lastSentAt = performance.now(); }
    return ok;
  }

  // Join room `roomCode`. Resolves once joined (reconnects keep retrying).
  function connect(roomCode) {
    if (!isCode(roomCode)) return Promise.reject(new Error('bad room code'));
    if (!configured()) return Promise.reject(new Error('realtime not configured'));
    if (code === roomCode && status === 'joined') return Promise.resolve();
    const p = new Promise((resolve, reject) => joinWaiters.push({ resolve, reject }));
    if (code === roomCode) return p; // already on its way
    if (code) leaveRoom();
    resetHealth(); // F4: nothing from an earlier room
    code = roomCode;
    topic = 'realtime:xadrez-' + roomCode;
    peerId = null; peerNonce = null;
    stats.rtt = stats.rttAvg = null;
    stats.lastPeerAt = 0;
    stats.joinErrors = 0; stats.lastError = '';
    failures = 0;
    backoff = 500;
    open();
    return p;
  }

  function leaveRoom() {
    code = null;
    clearTimers();
    if (ws) {
      if (status === 'joined') raw({ topic, event: 'phx_leave', ref: String(++ref), join_ref: joinRef, payload: {} });
      ws.onclose = ws.onmessage = ws.onopen = null;
      try { ws.close(); } catch (e) { /* ignore */ }
      ws = null;
    }
    peerId = null; peerNonce = null;
  }

  // Leave the room for good (no reconnect).
  function close() {
    const wasIn = !!code;
    leaveRoom();
    resetHealth(); // F4
    const w = joinWaiters; joinWaiters = [];
    w.forEach(r => r.reject(new Error('closed')));
    if (wasIn) setStatus('closed');
  }

  // Gate for messages from pages other than the partner's: fn(event,
  // payload) -> true lets one through. One gate at a time (null = none).
  function setGate(fn) { gate = typeof fn === 'function' ? fn : null; }
  function gateOpen(ev, payload) {
    if (!gate) return false;
    try { return !!gate(ev, payload); } catch (e) { console.error(e); return false; }
  }

  // Lock onto the partner's page: only its messages count from now on. Its
  // silence is measured from now (not from whoever spoke last before).
  function setPeer(id, nonce) {
    peerId = id || null;
    peerNonce = (peerId && nonce) || null;
    if (peerId) {
      stats.lastPeerAt = performance.now();
      lastPingAt = -Infinity; // measure the new partner's RTT right away, not up to 10 s later
    }
  }

  // A reply addressed to this page ({to: clientId, tn: pageNonce}). `tn` is
  // what tells this page apart from a duplicated tab with the same id.
  function isForMe(p) {
    return p.to === clientId && (p.tn == null || p.tn === pageNonce);
  }

  // Subscribe to an event; returns an unsubscribe function.
  function on(event, fn) {
    (handlers[event] = handlers[event] || []).push(fn);
    return () => {
      const l = handlers[event];
      if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
    };
  }

  function onStatus(fn) {
    statusFns.push(fn);
    return () => { const i = statusFns.indexOf(fn); if (i >= 0) statusFns.splice(i, 1); };
  }

  // Seconds since the partner was last heard from (Infinity = never).
  function peerSilence() {
    return stats.lastPeerAt ? (performance.now() - stats.lastPeerAt) / 1000 : Infinity;
  }

  // Phones suspend or silently kill sockets in the background (and on Wi-Fi
  // <-> 4G switches) while still reporting them open: after a real absence,
  // start a fresh socket instead of trusting the old one.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = performance.now(); return; }
    if (!code) return;
    const away = hiddenAt ? performance.now() - hiddenAt : 0;
    if (!ws || ws.readyState > 1 || away > HIDDEN_REOPEN_MS) {
      if (status === 'joined') setStatus('reconnecting');
      backoff = 500;
      open();
    }
  });

  // -- Room codes / invite URL ---------------------------------------------

  function newCode() { return randomString(ROOM_LEN, ROOM_ALPHABET); }

  function isCode(s) {
    if (typeof s !== 'string' || s.length !== ROOM_LEN) return false;
    for (const ch of s) if (ROOM_ALPHABET.indexOf(ch) < 0) return false;
    return true;
  }

  // Invite link for a room, on whatever host the game is served from (GitHub
  // Pages, localhost or a LAN address), so it works while testing too.
  function roomUrl(roomCode) {
    return location.origin + location.pathname + '?room=' + roomCode;
  }

  // Room code from "?room=" in the current URL, or null.
  function codeFromLocation() {
    const c = (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase();
    return isCode(c) ? c : null;
  }

  // -- "?net" debug line ---------------------------------------------------

  if (new URLSearchParams(location.search).has('net')) {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:4px;top:4px;z-index:50;font:11px monospace;' +
      'color:#3eff70;background:rgba(0,0,0,0.6);padding:2px 5px;pointer-events:none;text-align:left';
    const attachEl = () => document.body.appendChild(el);
    if (document.body) attachEl(); else document.addEventListener('DOMContentLoaded', attachEl);
    setInterval(() => {
      tickRates();
      const rtt = stats.rtt == null ? '-' : Math.round(stats.rtt) + 'ms (avg ' + Math.round(stats.rttAvg) + ')';
      const peer = peerSilence() === Infinity ? 'never' : peerSilence().toFixed(1) + 's ago';
      el.textContent = 'NET ' + status + (code ? ' ' + code : '') + ' · rtt ' + rtt +
        ' · peer ' + peer + ' · up ' + stats.sentRate + '/s down ' + stats.recvRate + '/s' +
        (stats.dropped ? ' · dropped ' + stats.dropped : '') +
        (stats.lastError ? ' · ' + stats.lastError : '');
    }, 500);
  } else {
    setInterval(tickRates, 500);
  }

  ns.net = {
    connect, close, send, on, onStatus, setPeer, setGate, isForMe, peerSilence, configured,
    retry, health, // F4: "servidor dormindo" (see probe())
    newCode, isCode, roomUrl, codeFromLocation,
    get status() { return status; },
    get code() { return code; },
    stats,
    clientId,
    pageNonce,
    inApp
  };
})();
