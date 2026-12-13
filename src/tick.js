(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Logic tick: a setInterval, independent of rendering. It drives the room
  // (handshake, lobby, lost detection) and the game (ns.match), keeps the NFC invite alive while the
  // room screen is up (F2: also while the host waits on the game screen for
  // the guest to come back), refreshes the DOM screens and offers the match
  // history queue a flush (F2).
  //
  // Deliberately NOT requestAnimationFrame: chess sits still ~95% of the time
  // and the 3D view will render on demand only, so rAF may not run for
  // minutes. The Android app drops the NFC invite 3 s after the last
  // setInvite; this tick proves it stays alive on a static screen.
  //
  // It also measures the longest gap between two ticks (wall clock), which
  // shows whether the page's JS is frozen in the background (e.g. the host
  // answering a phone call inside the app).

  const TICK_MS = 250;
  const GAP_LOG_MS = 1500; // gaps longer than this go to the diagnostics log
  // F2: the match-history upload queue (src/history.js) is offered a flush
  // this often; the queue itself decides whether to send now (it backs off
  // to one try a minute after a failure, and flush() with an empty queue
  // sends nothing). The first offer comes a few seconds after load, for
  // games queued in an earlier session.
  const HISTORY_FLUSH_S = 15;
  const HISTORY_FIRST_S = 5;

  const stats = {
    ticks: 0,
    lastGap: 0,        // ms between the last two ticks
    maxGap: 0,         // longest gap since start / last reset
    maxGapAt: 0,       // Date.now() when that gap started
    maxGapHidden: null, // was the page hidden when it ended?
    since: Date.now(), // start of the measuring window
    lastInviteLogged: null
  };

  let timer = null;
  let lastWall = 0;
  let lastPerf = 0;
  let historyT = HISTORY_FLUSH_S - HISTORY_FIRST_S;

  function log(msg) { if (ns.diag) ns.diag.log(msg); }

  function fmtTime(ms) {
    const d = new Date(ms);
    const p = (n, w) => String(n).padStart(w || 2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + p(d.getMilliseconds(), 3);
  }

  function tick() {
    const wall = Date.now();
    const perf = performance.now();
    const gap = wall - lastWall;
    let dt = (perf - lastPerf) / 1000;
    lastWall = wall;
    lastPerf = perf;
    if (!(dt >= 0)) dt = 0;
    if (dt > 60) dt = 60;
    stats.ticks++;
    stats.lastGap = gap;
    if (gap > stats.maxGap) {
      stats.maxGap = gap;
      stats.maxGapAt = wall - gap;
      stats.maxGapHidden = document.hidden;
    }
    if (gap > GAP_LOG_MS) {
      log('tick parado por ' + (gap / 1000).toFixed(1) + ' s (desde ' + fmtTime(wall - gap) +
        ', página ' + (document.hidden ? 'oculta' : 'visível') + ' agora)');
    }

    try { if (ns.room) ns.room.update(dt); } catch (e) { console.error(e); }
    // The chess game (F1): re-sends, PRONTO, recovery after "lost". Right
    // after the room, so it sees this tick's lost/peer state.
    try { if (ns.match) ns.match.update(dt); } catch (e) { console.error(e); }

    // NFC invite: only while the host's room screen is open.
    try {
      const url = ns.ui ? ns.ui.inviteUrl() : null;
      if (url) {
        const r = ns.native.syncInvite(url);
        if (r !== null && r !== stats.lastInviteLogged) {
          stats.lastInviteLogged = r;
          log('syncInvite → ' + r);
        }
      } else {
        ns.native.clearInvite();
        stats.lastInviteLogged = null;
      }
    } catch (e) { console.error(e); }

    try { if (ns.ui) ns.ui.update(); } catch (e) { console.error(e); }

    // Match history upload (F2): never blocks the tick (flush is async).
    historyT += dt;
    if (historyT >= HISTORY_FLUSH_S) {
      historyT = 0;
      try {
        const h = ns.history;
        if (h && typeof h.flush === 'function') {
          const p = h.flush({ auto: true });
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (e) { console.error(e); }
    }
  }

  function start() {
    if (timer) return;
    lastWall = Date.now();
    lastPerf = performance.now();
    timer = setInterval(tick, TICK_MS);
    tick();
  }

  function resetMax() {
    stats.maxGap = 0;
    stats.maxGapAt = 0;
    stats.maxGapHidden = null;
    stats.since = Date.now();
  }

  ns.tick = { start, resetMax, stats, fmtTime, TICK_MS };
})();
