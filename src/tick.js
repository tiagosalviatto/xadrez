(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Logic tick: a setInterval, independent of rendering. It drives the room
  // (handshake, lobby, lost detection) and the game (ns.match), keeps the NFC invite alive while the
  // room screen is up and refreshes the DOM screens.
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
