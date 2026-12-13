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
  //                       "boing" and "puf"). Unknown set = the manifest's
  //                       first set (classico). Returns true if a sound started.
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

  // F5: the voices live in the set manifest (src/sets/manifest.js, field
  // `voice` of each set: one ZzFX vector per name). Read when a sound is first
  // rendered, so it also works when the manifest arrives after this file
  // (index.html may load it as a classic script before this one; if not, this
  // file asks for it at once, see ensureManifest; the 3D modules import it
  // too). Before the manifest exists nothing plays (play() returns false, as
  // before the first tap).
  //
  // ZzFX parameters: volume, randomness, frequency, attack, sustain, release,
  // shape (0 sin, 1 tri, 2 saw, 3 tan, 4 noise, 5 square), shapeCurve, slide,
  // deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation,
  // bitCrush, delay, sustainVolume, decay, tremolo, filter (<0 low-pass Hz,
  // >0 high-pass Hz).
  const NAMES = ['land', 'capture', 'check', 'mate', 'turn', 'assemble', 'ready', 'ui'];

  function manifest() {
    const m = ns.setManifest;
    return Array.isArray(m) ? m : [];
  }
  // Sets with a voice of their own (prewarm renders these, once each).
  function voiceSets() { return manifest().filter((s) => s && s.voice).map((s) => s.id); }
  // The first set of the manifest is the default voice (and fills a name a
  // set's voice leaves out).
  function defaultSet() { const v = voiceSets(); return v.length ? v[0] : null; }
  // A finish (route D: `base`, no voice of its own) speaks with its base's
  // voice, as the registry gives it the base's other fields; it shares the
  // base's rendered buffers. Anything else without a voice: the default.
  function voiceOwner(setId) {
    const m = manifest();
    let s = m.find((x) => x && x.id === setId);
    if (s && !s.voice && s.base) s = m.find((x) => x && x.id === s.base);
    return s && s.voice ? s.id : null;
  }
  function paramsOf(setId, name) {
    for (const s of manifest()) if (s && s.id === setId && s.voice && Array.isArray(s.voice[name])) return s.voice[name];
    return null;
  }

  // Before F5 the voices were in this file, so UI sounds worked before (and
  // without) the 3D modules. Keep that even when index.html has no classic
  // <script> for the manifest before this one: ask for it now, next to this
  // file and with the same ?v= (it publishes window.Xadrez.setManifest once;
  // the registry's module import of the same file then changes nothing).
  (function ensureManifest() {
    if (ns.setManifest) return;
    try {
      const me = document.currentScript && document.currentScript.src;
      const url = me && me.replace(/\/audio\.js(?=[?#]|$)/, '/sets/manifest.js');
      if (!url || url === me) return;
      const s = document.createElement('script');
      s.src = url;
      s.onerror = () => log('manifesto dos sets não baixou (os sons esperam o 3D)');
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { /* no document (tests) */ }
  })();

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

  function voiceOf(setId) { return voiceOwner(setId) || defaultSet(); }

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
  let prewarmTries = 0;
  function prewarm() {
    // The manifest comes with the 3D modules: wait for it (up to ~20 s).
    if (!voiceSets().length) { if (prewarmTries++ < 40) setTimeout(prewarm, 500); return; }
    const todo = [];
    // Most used first; the long ones (mate, assemble) last.
    const order = ['land', 'capture', 'turn', 'ui', 'ready', 'check', 'assemble', 'mate'];
    for (const n of order) for (const set of voiceSets()) todo.push([set, n]);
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
    if (!setId) return null;
    const params = paramsOf(setId, name) || paramsOf(defaultSet(), name);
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
    get sets() { return voiceSets(); },
    get muted() { return muted; }
  };
})();
