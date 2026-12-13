(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Phones playing in a browser (e.g. the guest who opened an invite):
  // - Full screen: browsers only allow it from a tap, so the first tap (and
  //   any later one after the player left full screen) asks for it. Only on
  //   Android browsers: iPhone Safari has no full screen for pages, and the
  //   Android app is already full screen.
  // - Screen kept awake on the room, connected and game screens (Wake Lock API),
  //   so a phone waiting for the partner doesn't dim and lock.

  const ua = navigator.userAgent;
  const inApp = !!(ns.native && ns.native.inApp);
  const android = /Android/i.test(ua);
  const root = document.documentElement;
  const canFullscreen = !!(root.requestFullscreen && document.fullscreenEnabled);

  function goFullscreen() {
    if (!canFullscreen || document.fullscreenElement) return;
    const p = root.requestFullscreen({ navigationUI: 'hide' });
    if (p && p.then) {
      p.then(() => {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(() => {});
      }).catch(() => { /* refused: keep going as is */ });
    }
  }

  if (android && !inApp) {
    // click (not pointerdown): it carries user activation on touch screens.
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('input, a, #diag')) return; // keyboard, links (download, other pages), diagnostics
      goFullscreen();
    }, true);
  }

  // -- First gesture (F2) ------------------------------------------------------
  // A guest whose saved game resumes by itself (?room= of that game) never
  // tapped this page: browsers keep sound and navigator.vibrate locked until
  // the first tap. That tap unlocks them: vibration needs nothing more than
  // the tap itself (sticky user activation); sound, once there is a sound
  // module (ns.audio, F3), is unlocked here inside the same gesture.
  // touchend/click/keydown are the events iOS accepts for audio.

  let gestured = false;

  function onFirstGesture(e) {
    if (e && e.isTrusted === false) return; // a script's click() unlocks nothing
    try { if (ns.audio && typeof ns.audio.unlock === 'function') ns.audio.unlock(); } catch (e) { console.error(e); }
    if (gestured) return;
    gestured = true;
    if (ns.diag) ns.diag.log('1º toque na página: som e vibração liberados');
    for (const ev of GESTURE_EVENTS) document.removeEventListener(ev, onFirstGesture, true);
  }

  const GESTURE_EVENTS = ['touchend', 'click', 'keydown'];
  for (const ev of GESTURE_EVENTS) document.addEventListener(ev, onFirstGesture, true);

  // -- Wake lock ------------------------------------------------------------

  const AWAKE_SCREENS = ['sala', 'conectado', 'jogo'];
  let lock = null;
  let asking = false;

  function wantAwake() {
    if (document.hidden || !ns.ui) return false;
    return AWAKE_SCREENS.indexOf(ns.ui.screen) >= 0;
  }

  function tick() {
    if (!('wakeLock' in navigator)) return;
    if (wantAwake()) {
      if (lock || asking) return;
      asking = true;
      navigator.wakeLock.request('screen').then((l) => {
        lock = l;
        l.addEventListener('release', () => { if (lock === l) lock = null; });
      }).catch(() => { /* not allowed now (e.g. battery saver): try later */ })
        .finally(() => { asking = false; });
    } else if (lock) {
      const l = lock;
      lock = null;
      l.release().catch(() => {});
    }
  }

  setInterval(tick, 1000);

  // For the diagnostics panel.
  function state() {
    if (!('wakeLock' in navigator)) return 'sem suporte';
    return lock ? 'ativo' : (wantAwake() ? 'pedindo' : 'livre');
  }

  ns.immersive = { goFullscreen, state, get gestured() { return gestured; } };
})();
