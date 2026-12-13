(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Sound effects (F3 contract item 5): ns.audio.
  //
  //   unlock()            inside a real tap (src/immersive.js calls it on the
  //                       first one; this file also resumes the context on later
  //                       taps, e.g. after iOS suspended it on an app switch).
  //   play(name, setId?)  'land' 'capture' 'check' 'mate' 'turn' 'assemble'
  //                       'ready' 'ui'; setId picks the set's voice ('classico'
  //                       wood and felt, low and dry; 'brinquedo' plastic, high,
  //                       "boing" and "puf"). Unknown set = classico. Returns
  //                       true if a sound started.
  //   mute(bool)          persisted in localStorage 'xadrez-som' ('0' = off).
  //   muted               getter; state() for the diagnostics panel.
  //
  // Synth: ZzFX (src/vendor/zzfx.js, zzfxBuffer). Each sound is rendered once
  // per set into an AudioBuffer (2 variants with ZzFX's own random pitch) and
  // replayed: playing is a BufferSource, nothing more. No AudioContext exists
  // before the first tap (browsers block it and Chrome warns in the console);
  // sounds asked before that are simply dropped.
  //
  // Timing is the caller's: the UI plays them from view3d.onFx, at the
  // instant of the animation (a landing, a capture), so sound and picture
  // stay together.

  const KEY = 'som';             // localStorage 'xadrez-som' (ns.store adds the prefix)
  const MASTER = 0.7;
  const VARIANTS = 2;

  // ZzFX parameters: volume, randomness, frequency, attack, sustain, release,
  // shape (0 sin, 1 tri, 2 saw, 3 tan, 4 noise, 5 square), shapeCurve, slide,
  // deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation,
  // bitCrush, delay, sustainVolume, decay, tremolo, filter (<0 low-pass Hz,
  // >0 high-pass Hz).
  const VOICES = {
    // Wood on felt: short low knocks, low-passed (no ring), a dark toll for mate.
    classico: {
      land:     [1.6, .05, 150, 0, .005, .07, 1, 1.8, -6, 0, 0, 0, 0, .3, 0, 0, 0, .6, .015, 0, -1400],
      capture:  [1.8, .05, 120, 0, .03, .14, 1, 2, -10, 0, 0, 0, .07, .4, 0, 0, 0, .55, .02, 0, -1200],
      check:    [1.5, 0, 220, 0, .12, .1, 1, 1.5, 0, 0, 0, 0, .11, .2, 0, 0, 0, .7, .01, 0, -1800],
      mate:     [1.4, 0, 82, .01, .35, .9, 0, 1, -.5, 0, 0, 0, 0, 0, 0, 0, .12, .5, .1, 0, -600],
      turn:     [.45, 0, 600, 0, 0, .04, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, .01, 0, -2500],
      assemble: [.7, 0, 196, .01, .12, .35, 1, 1, 0, 0, 98, .08, .1, 0, 0, 0, .05, .7, .04],
      ready:    [.7, 0, 392, .005, .05, .25, 0, 1, 0, 0, 196, .07, 0, 0, 0, 0, 0, .6, .03],
      ui:       [.4, 0, 300, 0, 0, .025, 1, 1, 0, 0, 0, 0, 0, .5, 0, 0, 0, 1, .005, 0, -2000]
    },
    // Plastic toy: high, bouncy ("boing" = sliding pitch with a wobble), the
    // capture is an airy "puf", the mate a cartoon "wah-wah".
    brinquedo: {
      land:     [1, .05, 420, 0, .03, .14, 0, 1, 18, 0, 0, 0, 0, 0, 12, 0, 0, .7, .02],
      capture:  [1.2, .2, 900, 0, .02, .18, 4, 1, -20, 0, 0, 0, 0, 1, 0, 0, 0, .6, .03, 0, 600],
      check:    [1, 0, 520, 0, .1, .1, 0, 1, 20, 0, 0, 0, .09, 0, 10, 0, 0, .7, .02],
      mate:     [1, 0, 700, .02, .45, .5, 1, 1, -12, 0, 0, 0, .16, 0, 0, 0, 0, .6, .1, .35, -2500],
      turn:     [.5, 0, 900, 0, 0, .05, 0, 1, 40, 0, 0, 0, 0, 0, 0, 0, 0, 1, .01],
      assemble: [.8, 0, 523, 0, .1, .3, 0, 1, 0, 0, 262, .06, .08, 0, 0, 0, 0, .7, .03],
      ready:    [.7, 0, 784, 0, .04, .2, 0, 1, 0, 0, 392, .06, 0, 0, 0, 0, 0, .6, .02],
      ui:       [.4, 0, 1200, 0, 0, .02, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, .005]
    }
  };
  const NAMES = Object.keys(VOICES.classico);
  const DEFAULT_SET = 'classico';

  let ctx = null;
  let master = null;
  let unlocked = false;
  let failed = '';
  let muted = readMuted();
  let played = 0;
  const cache = Object.create(null); // 'set:name' -> [AudioBuffer]

  function log(msg) { if (ns.diag) ns.diag.log(msg); }

  function readMuted() {
    try { return !!(ns.store && ns.store.get(KEY, '1') === '0'); } catch (e) { return false; }
  }

  function voiceOf(setId) { return VOICES[setId] ? setId : DEFAULT_SET; }

  // The context: only created inside a tap (unlock).
  function ensure() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) { failed = 'sem Web Audio'; return null; }
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = MASTER;
      master.connect(ctx.destination);
    } catch (e) {
      ctx = null;
      failed = String((e && e.message) || e);
      return null;
    }
    return ctx;
  }

  function unlock() {
    const a = ensure();
    if (!a) return false;
    if (a.state !== 'running' && typeof a.resume === 'function') {
      try { const p = a.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
    }
    if (!unlocked) {
      unlocked = true;
      // iOS: a (silent) sound started inside the tap is what really unlocks.
      try {
        const b = a.createBuffer(1, 1, 22050);
        const s = a.createBufferSource();
        s.buffer = b;
        s.connect(a.destination);
        s.start(0);
      } catch (e) { /* ignore */ }
      log('som liberado (' + a.state + ', ' + a.sampleRate + ' Hz)');
      prewarm();
    }
    return true;
  }

  // Renders the sounds a game needs first, spread over idle moments (each
  // render is a few ms; the first landing must not hitch).
  function prewarm() {
    const todo = [];
    // Most used first; the long ones (mate, assemble) last.
    const order = ['land', 'capture', 'turn', 'ui', 'ready', 'check', 'assemble', 'mate'];
    for (const n of order) for (const set of Object.keys(VOICES)) todo.push([set, n]);
    const step = () => {
      const x = todo.shift();
      if (!x) return;
      buffers(x[0], x[1]);
      setTimeout(step, 30);
    };
    setTimeout(step, 50);
  }

  function buffers(setId, name) {
    const key = setId + ':' + name;
    let list = cache[key];
    if (list && list.length >= VARIANTS) return list;
    if (!ctx || typeof zzfxBuffer !== 'function') return null;
    const params = VOICES[setId] && VOICES[setId][name];
    if (!params) return null;
    list = cache[key] = list || [];
    try {
      // eslint-disable-next-line no-undef
      while (list.length < VARIANTS) list.push(zzfxBuffer(ctx, ...params));
    } catch (e) {
      failed = 'zzfx: ' + ((e && e.message) || e);
      return null;
    }
    return list;
  }

  function play(name, setId) {
    if (muted || !unlocked || !ctx || NAMES.indexOf(name) < 0) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (ctx.state === 'closed') return false;
    const list = buffers(voiceOf(setId), name);
    if (!list || !list.length) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = list[(Math.random() * list.length) | 0];
      src.connect(master);
      src.start();
      played++;
      return true;
    } catch (e) {
      failed = String((e && e.message) || e);
      return false;
    }
  }

  function mute(on) {
    muted = !!on;
    try { if (ns.store) ns.store.set(KEY, muted ? '0' : '1'); } catch (e) { /* ignore */ }
    log('som ' + (muted ? 'desligado' : 'ligado'));
    return muted;
  }

  function state() {
    return {
      muted,
      unlocked,
      ctx: ctx ? ctx.state : 'nenhum',
      played,
      erro: failed || null
    };
  }

  // Later taps: iOS suspends ("interrupted") the context on an app switch or
  // a call, and only a tap may resume it.
  function onTap() {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
  }
  try {
    for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, onTap, true);
  } catch (e) { /* no document (tests) */ }

  ns.audio = {
    unlock, play, mute, state, NAMES,
    sets: Object.keys(VOICES),
    get muted() { return muted; }
  };
})();
