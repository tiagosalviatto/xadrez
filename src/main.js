(function () {
  const ns = window.Xadrez;

  // Boot: DOM screens + logic tick. No requestAnimationFrame in the logic
  // (see src/tick.js); the 3D view renders on demand. The host's saved game
  // (F2) is offered on the menu (CONTINUAR COM <nome>, src/ui.js).

  // Back button of the Android app: MainActivity's BACK_JS calls
  // window.Xadrez.back(); true = handled (went back one screen), false = we
  // are on the menu and the app should close.
  ns.back = function () {
    try { return !!ns.ui.back(); } catch (e) { console.error(e); return false; }
  };

  ns.ui.init();

  // Opened from an invite (QR code / NFC): go straight to it. "&auto" joins
  // without asking (dev/duo.html). F2: if this device saved a game of that
  // room (Safari reloaded or dropped the tab, the link opened again in a new
  // tab), ui.openInvite goes back to the game by itself, no ENTRAR.
  const invite = ns.net.codeFromLocation();
  if (invite) ns.ui.openInvite(invite, new URLSearchParams(location.search).has('auto'));

  ns.tick.start();
})();
