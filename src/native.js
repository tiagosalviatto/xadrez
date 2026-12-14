(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Bridge to the Android app, which runs this same page in a WebView and
  // exposes `window.XadrezNative`. In a browser it doesn't exist and
  // everything here is a no-op (except vibrate, which is a web API).
  //
  // The app emulates an NFC tag (Host Card Emulation) holding the "active
  // invite": while the room screen is up we keep it pointed at the room link,
  // so another phone touching this one opens the invite. The app drops the
  // invite after 3 s without a refresh, so we re-send it every second from the
  // logic tick (src/tick.js, setInterval), never from requestAnimationFrame:
  // the page is static most of the time and rAF may not run at all.

  const bridge = window.XadrezNative || null;
  const inApp = !!bridge || /XadrezApp\//.test(navigator.userAgent);

  function call(fn, arg) {
    if (!bridge || typeof bridge[fn] !== 'function') return null;
    try { return String(arg === undefined ? bridge[fn]() : bridge[fn](arg)); } catch (e) { return null; }
  }

  let inviteUrl = null;
  let inviteAt = 0;
  let nfc = { state: 'none', at: -Infinity };

  // Last setInvite answer, for the diagnostics panel.
  const lastInvite = { result: null, at: 0, url: null, ok: 0, errors: 0 };

  ns.native = {
    available: !!bridge,
    inApp,
    lastInvite,

    // Keep the NFC invite pointing at `url` (cheap to call every tick).
    // Returns the app's answer ("ok" | "error:<reason>") when it actually
    // called the app, null when throttled or outside the app.
    syncInvite(url) {
      if (!bridge) return null;
      const now = performance.now();
      // F5c: 650 ms (was 900): with the 250 ms tick this re-sends every ~750 ms, so one
      // late tick still keeps the gap under 1 s (TTL in the app: 3 s).
      if (url === inviteUrl && now - inviteAt < 650) return null;
      inviteUrl = url;
      inviteAt = now;
      const r = call('setInvite', url);
      const result = r === null ? 'error:bridge call failed' : r;
      lastInvite.result = result;
      lastInvite.at = Date.now();
      lastInvite.url = url;
      if (result === 'ok') lastInvite.ok++; else lastInvite.errors++;
      return result;
    },

    // Stop offering an invite (left the room screen).
    clearInvite() {
      if (!bridge || inviteUrl === null) return;
      inviteUrl = null;
      call('clearInvite');
    },

    // "on" | "off" | "none" | "nohce" (asks the app at most once a second).
    nfcState() {
      if (!bridge) return 'none';
      const now = performance.now();
      if (now - nfc.at > 1000) nfc = { state: call('nfcState') || 'none', at: now };
      return nfc.state;
    },

    openNfcSettings() { call('openNfcSettings'); nfc.at = -Infinity; },

    // App version name ("" outside the app or if the app doesn't say).
    version() { return call('version') || ''; },

    // The app's own log (NFC APDUs, lifecycle), oldest first. Replaces
    // "adb logcat -s XadrezHCE": the build PC has no admin rights for adb.
    nativeLogs() { return call('logs') || ''; },

    // Vibration API. Works on Android (Chrome; in the app's WebView only with
    // the VIBRATE permission in the manifest, to be confirmed in F0), not on
    // iOS. Returns what navigator.vibrate returned (false = refused/absent).
    vibrate(ms) {
      try {
        return !!(navigator.vibrate && navigator.vibrate(ms));
      } catch (e) { return false; }
    }
  };
})();
