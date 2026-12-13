(function () {
  const ns = window.Xadrez;

  // Boot of the F0(a) stub: DOM screens + logic tick. No requestAnimationFrame
  // anywhere in this page (see src/tick.js).

  // Back button of the Android app: MainActivity's BACK_JS calls
  // window.Xadrez.back(); true = handled (went back one screen), false = we
  // are on the menu and the app should close.
  ns.back = function () {
    try { return !!ns.ui.back(); } catch (e) { console.error(e); return false; }
  };

  ns.ui.init();

  // Opened from an invite (QR code / NFC): go straight to it. "&auto" joins
  // without asking (dev/duo.html).
  const invite = ns.net.codeFromLocation();
  if (invite) ns.ui.openInvite(invite, new URLSearchParams(location.search).has('auto'));

  ns.tick.start();
})();
