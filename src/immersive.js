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

  ns.immersive = { goFullscreen, state };
})();
