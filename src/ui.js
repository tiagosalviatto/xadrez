(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // DOM user interface (no canvas): real buttons are real user gestures, so
  // full screen, vibration and the NFC settings intent work without tricks.
  // Screens are static <section>s in index.html; update() runs from the logic
  // tick (src/tick.js) and only writes to the DOM when a value changed.
  //
  // Also hosts the diagnostics panel (?diag, or 5 taps on the version) used
  // by the F0 tests on real phones.

  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const inFrame = window.top !== window;

  // -- Diagnostics log ------------------------------------------------------
  // Kept in localStorage (not in iframes, which share it) so it survives a
  // reload AND an app restart: in the APK, sessionStorage dies with the
  // WebView, and the lines that matter (the time away) were lost in F0 tests.

  const LOG_KEY = 'xadrez-diag-log';
  const LOG_MAX = 300;
  let logLines = [];
  if (!inFrame) {
    try { logLines = JSON.parse(localStorage.getItem(LOG_KEY) || '[]') || []; } catch (e) { logLines = []; }
    if (!Array.isArray(logLines)) logLines = [];
  }
  let logDirty = true;

  function stamp(ms) {
    return ns.tick ? ns.tick.fmtTime(ms || Date.now()) : new Date(ms || Date.now()).toISOString().slice(11, 23);
  }

  function log(msg) {
    logLines.push(stamp() + ' ' + msg);
    if (logLines.length > LOG_MAX) logLines.splice(0, logLines.length - LOG_MAX);
    logDirty = true;
    if (!inFrame) {
      try { localStorage.setItem(LOG_KEY, JSON.stringify(logLines)); } catch (e) { /* ignore */ }
    }
  }

  ns.diag = { log, lines: () => logLines.slice() };

  (function () {
    let nav = '';
    try {
      const e = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      nav = e ? ' (' + e.type + ')' : '';
    } catch (e) { /* ignore */ }
    log('--- página carregada' + nav + ', visibilidade ' + document.visibilityState);
  })();
  document.addEventListener('visibilitychange', () => log('visibilitychange → ' + document.visibilityState));
  window.addEventListener('pagehide', (e) => log('pagehide (persisted=' + e.persisted + ')'));
  window.addEventListener('pageshow', (e) => log('pageshow (persisted=' + e.persisted + ')'));
  window.addEventListener('online', () => log('online'));
  window.addEventListener('offline', () => log('offline'));
  // Page Lifecycle API (Chrome/WebView): the page was frozen / unfrozen.
  document.addEventListener('freeze', () => log('freeze'));
  document.addEventListener('resume', () => log('resume'));
  if (ns.net) ns.net.onStatus((s) => log('net → ' + s));

  // -- Screens --------------------------------------------------------------

  const SCREENS = ['menu', 'nome', 'sala', 'convite', 'conectado'];
  let screen = null;
  let nameIntent = null;  // 'host' | 'guest' while on the name screen
  let nameFrom = 'menu';  // screen to go back to from the name screen
  let inviteCode = null;  // guest: room code from ?room=
  let flashTimer = null;
  const shown = Object.create(null); // last text written per element id

  function show(name) {
    if (SCREENS.indexOf(name) < 0) return;
    for (const s of SCREENS) $('s-' + s).classList.toggle('active', s === name);
    if (screen !== name) log('tela ' + name.toUpperCase());
    screen = name;
    if (name === 'sala') drawQr();
    update();
  }

  function setText(id, text) {
    if (shown[id] === text) return;
    shown[id] = text;
    $(id).textContent = text;
  }

  function toggle(id, on) { $(id).classList.toggle('hidden', !on); }

  function setClass(id, cls) {
    const el = $(id);
    if (el.dataset.cls === cls) return;
    if (el.dataset.cls) el.classList.remove(...el.dataset.cls.split(' '));
    if (cls) el.classList.add(...cls.split(' '));
    el.dataset.cls = cls;
  }

  function room() { return ns.room.mp; }

  // URL the NFC invite must hold right now, or null (src/tick.js).
  function inviteUrl() {
    const mp = room();
    return screen === 'sala' && mp && mp.role === 'host' ? mp.url : null;
  }

  // -- Flows ----------------------------------------------------------------

  function askName(intent, from) {
    nameIntent = intent;
    nameFrom = from;
    $('i-name').value = ns.store.name;
    show('nome');
    // Inside the tap that brought us here, so phones open the keyboard.
    try { $('i-name').focus(); } catch (e) { /* ignore */ }
  }

  function confirmName(e) {
    if (e) e.preventDefault();
    if (screen !== 'nome') return;
    const typed = ns.store.cleanName($('i-name').value);
    if (typed) ns.store.name = typed;
    const name = typed || 'JOGADOR';
    $('i-name').blur();
    if (nameIntent === 'host') startHost(name);
    else if (nameIntent === 'guest') startGuest(name);
    nameIntent = null;
  }

  function startHost(name) {
    ns.room.host(name);
    listenRoom();
    show('sala');
  }

  function startGuest(name) {
    if (!inviteCode) { show('menu'); return; }
    ns.room.join(inviteCode, name);
    listenRoom();
    show('convite');
  }

  // App-level messages of this stub, for the lifetime of the room.
  function listenRoom() {
    ns.room.on('vib', (p) => {
      const ms = Math.max(20, Math.min(1000, (p && p.ms) | 0 || 200));
      const ok = ns.native.vibrate(ms);
      const mp = room();
      flash((mp && mp.peer ? mp.peer.name.toUpperCase() : 'O PARCEIRO') + ' VIBROU O SEU CELULAR' + (ok ? '' : ' (este aparelho não vibra)'));
      log('vib recebido → navigator.vibrate(' + ms + ') = ' + ok);
    });
  }

  function vibrate() {
    const ok = ns.native.vibrate(200);
    const sent = ns.room.send('vib', { ms: 200 });
    flash('VOCÊ VIBROU' + (ok ? '' : ' (este aparelho não vibra)') + (sent ? '' : ' · não enviado'));
    log('VIBRAR: navigator.vibrate(200) = ' + ok + ', enviado = ' + sent);
  }

  function flash(text) {
    const el = $('c-vib');
    el.textContent = text;
    el.classList.remove('on');
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('on');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => el.classList.remove('on'), 2500);
  }

  // Guest opened an invite link (?room=XXXXXX).
  function openInvite(code, auto) {
    inviteCode = code;
    log('convite aberto: sala ' + code + (auto ? ' (auto)' : ''));
    if (auto) { startGuest('CONVIDADO'); return; } // dev/duo.html
    show('convite');
  }

  // Back: one screen back; false on the menu (the Android app then closes).
  function back() {
    if (diagOpen) { openDiag(false); return true; }
    switch (screen) {
      case 'nome':
        show(nameFrom === 'convite' && inviteCode ? 'convite' : 'menu');
        return true;
      case 'sala':
      case 'conectado':
        ns.room.leave();
        inviteCode = null;
        show('menu');
        return true;
      case 'convite':
        if (room()) ns.room.leave(); else ns.room.clearInviteUrl();
        inviteCode = null;
        show('menu');
        return true;
      default:
        return false;
    }
  }

  // -- Per-tick refresh -----------------------------------------------------

  function update() {
    if (!screen) return;
    const mp = room();
    const net = ns.net;

    // Follow the room: both phones land on CONECTADO once paired; the host
    // goes back to waiting when the guest leaves.
    if ((screen === 'sala' || screen === 'convite') && mp && mp.peer) { show('conectado'); return; }
    if (screen === 'conectado' && !mp) { show('menu'); return; }
    if (screen === 'conectado' && mp.role === 'host' && !mp.peer) { show('sala'); return; }
    if (screen === 'sala' && !mp) { show('menu'); return; }

    if (screen === 'sala') updateSala(mp, net);
    else if (screen === 'convite') updateConvite(mp, net);
    else if (screen === 'conectado') updateConectado(mp, net);

    if (diagOpen) updateDiag();
  }

  function drawQr() {
    const mp = room();
    const box = $('sala-qr');
    if (!mp) return;
    if (box.dataset.url === mp.url) return;
    const c = ns.qr && ns.qr.bitmap(mp.url, 8);
    box.textContent = '';
    if (c) box.appendChild(c);
    else box.textContent = 'QR indisponível';
    box.dataset.url = mp.url;
  }

  function updateSala(mp, net) {
    setText('sala-code', mp.code);
    setText('sala-url', mp.url.replace(/^https?:\/\//, ''));

    let err = '', status = '', cls = 'status ok blink';
    if (mp.error === 'supabase') {
      err = 'SUPABASE NÃO CONFIGURADO — preencha src/config.js. O QR e o convite por NFC continuam funcionando para teste.';
    } else if (mp.error) {
      err = 'sem conexão com o servidor: ' + mp.error;
    } else if (net.status === 'joined') {
      status = 'aguardando o outro jogador…';
    } else {
      status = net.status === 'reconnecting' ? 'reconectando…' : 'conectando…';
      cls = 'status warn blink';
    }
    if (mp.verRejects) status += (status ? ' ' : '') + '(um aparelho com versão diferente tentou entrar: recarreguem a página)';
    setText('sala-err', err);
    toggle('sala-err', !!err);
    setText('sala-status', status);
    setClass('sala-status', cls);

    // How this phone can invite.
    const nfc = ns.native.available ? ns.native.nfcState() : null;
    // The app refused the invite (e.g. a page path its UrlRules don't allow):
    // don't ask to touch phones, say why instead.
    const inv = ns.native.lastInvite;
    const refused = nfc === 'on' && !!inv.result && inv.result !== 'ok' && inv.url === mp.url;
    toggle('nfc-on', nfc === 'on' && !refused);
    toggle('nfc-off', nfc === 'off');
    toggle('nfc-none', refused || (!!nfc && nfc !== 'on' && nfc !== 'off'));
    setText('nfc-none', refused
      ? 'convite por NFC recusado pelo app (' + inv.result.replace(/^error:/, '') + '): use o QR'
      : 'este celular não convida por NFC: use o QR');
    toggle('b-apk', !nfc && isAndroid && !ns.native.inApp);
    toggle('nfc-ios', !nfc && isIOS);
    setText('sala-qrhint', nfc === 'on'
      ? 'o outro celular lê o QR com a câmera, ou encosta neste (NFC)'
      : 'o outro celular aponta a câmera para o QR');
  }

  function updateConvite(mp, net) {
    setText('conv-code', mp ? mp.code : (inviteCode || ''));
    toggle('conv-ask', !mp);
    toggle('conv-wait', !!mp);
    if (!mp) return;
    let msg, cls = 'status ok';
    const waited = ns.room.waitingForHost();
    if (mp.error === 'supabase') { msg = 'SUPABASE NÃO CONFIGURADO — preencha src/config.js'; cls = 'status bad'; }
    else if (mp.error === 'version') { msg = 'versão diferente da do anfitrião: recarreguem a página nos dois celulares'; cls = 'status bad'; }
    else if (mp.full) { msg = 'sala ocupada por outro aparelho — tentando de novo…'; cls = 'status warn'; }
    else if (mp.error) { msg = 'sem conexão com o servidor: ' + mp.error; cls = 'status bad'; }
    else if (net.status !== 'joined') { msg = net.status === 'reconnecting' ? 'reconectando…' : 'conectando…'; cls = 'status warn blink'; }
    else if (waited > 8) { msg = 'ninguém respondeu nesta sala — o convite pode ter expirado'; cls = 'status warn'; }
    else { msg = 'chamando o anfitrião…'; cls = 'status ok blink'; }
    setText('conv-status', msg);
    setClass('conv-status', cls);
  }

  function updateConectado(mp, net) {
    const peerName = mp.peer ? mp.peer.name : '?';
    setText('c-code', mp.code);
    setText('c-me', mp.name);
    setText('c-me-role', 'VOCÊ · ' + (mp.role === 'host' ? 'ANFITRIÃO' : 'CONVIDADO'));
    setText('c-peer', peerName);
    setText('c-peer-role', mp.role === 'host' ? 'CONVIDADO' : 'ANFITRIÃO');
    const s = net.stats;
    setText('c-rtt', s.rtt == null ? '-' : Math.round(s.rtt) + ' ms (média ' + Math.round(s.rttAvg) + ')');
    setText('c-rate', '↑ ' + s.sentRate + '  ↓ ' + s.recvRate);
    const sil = net.peerSilence();
    setText('c-net', net.status + (sil === Infinity ? '' : ' · ouvido há ' + sil.toFixed(1) + ' s'));

    let title = '', msg = '';
    if (mp.displaced) {
      title = 'OUTRO APARELHO ENTROU';
      msg = 'alguém ocupou o seu lugar nesta sala';
    } else if (mp.peerLeft) {
      title = peerName.toUpperCase() + ' SAIU';
      msg = 'a sala foi fechada no outro celular';
    } else if (mp.lost) {
      title = 'CONEXÃO PERDIDA';
      msg = net.status !== 'joined'
        ? 'sem conexão com o servidor: reconectando…'
        : peerName + ' não responde há ' + (sil === Infinity ? '?' : Math.floor(sil)) + ' s — esperando voltar…';
    }
    toggle('c-overlay', !!title);
    setText('c-ov-title', title);
    setText('c-ov-msg', msg);
  }

  // -- Diagnostics panel ----------------------------------------------------

  let diagOpen = false;
  let diagAt = 0;
  let taps = [];

  function openDiag(on) {
    diagOpen = !!on;
    toggle('diag', diagOpen);
    logDirty = true;
    diagAt = 0;
    if (diagOpen) updateDiag();
  }

  function secsAgo(ms) { return ms ? ((Date.now() - ms) / 1000).toFixed(1) + ' s' : '-'; }

  function liveText() {
    const t = ns.tick.stats;
    const n = ns.net;
    const s = n.stats;
    const mp = room();
    const inv = ns.native.lastInvite;
    const appVer = ns.native.version();
    let invite;
    if (!ns.native.available) invite = 'sem ponte XadrezNative (navegador)';
    else if (!inviteUrl()) invite = 'fora da tela SALA' + (inv.result ? ' · último: ' + inv.result + ' há ' + secsAgo(inv.at) : '');
    else invite = (inv.result || '-') + ' há ' + secsAgo(inv.at) + ' · ok ' + inv.ok + ' · erros ' + inv.errors;
    const lines = [
      'página ' + ns.config.VERSION + ' · PROTO ' + ns.config.PROTO + ' · app ' + (appVer || '-') +
        ' · no app: ' + (ns.native.inApp ? 'sim' : 'não') + ' · ponte: ' + (ns.native.available ? 'sim' : 'não'),
      'UA: ' + ua,
      'nfcState: ' + ns.native.nfcState(),
      'syncInvite: ' + invite,
      'tick: último ' + t.lastGap + ' ms · MAIOR ' + (t.maxGap / 1000).toFixed(2) + ' s' +
        (t.maxGapAt ? ' às ' + ns.tick.fmtTime(t.maxGapAt) + (t.maxGapHidden ? ' (oculta)' : ' (visível)') : '') +
        ' · medindo desde ' + ns.tick.fmtTime(t.since) + ' · ticks ' + t.ticks,
      'visibilidade: ' + document.visibilityState + ' · online: ' + (navigator.onLine ? 'sim' : 'não') +
        ' · wake lock: ' + (ns.immersive ? ns.immersive.state() : '-') +
        ' · tela cheia: ' + (document.fullscreenElement ? 'sim' : 'não'),
      'net: ' + n.status + (n.code ? ' ' + n.code : '') + ' · rtt ' + (s.rtt == null ? '-' : Math.round(s.rtt) + ' ms') +
        ' · ↑' + s.sentRate + '/s ↓' + s.recvRate + '/s · total ↑' + s.sent + ' ↓' + s.recv +
        (s.dropped ? ' · descartadas ' + s.dropped : '') + (s.lastError ? ' · erro ' + s.lastError : ''),
      'id: ' + n.clientId + ':' + n.pageNonce + ' · supabase: ' + (n.configured() ? 'configurado' : 'NÃO configurado'),
      'sala: ' + (mp ? mp.role + ' ' + mp.code + ' · parceiro ' + (mp.peer ? mp.peer.name : '-') +
        ' · perdida ' + (mp.lost ? 'SIM' : 'não') + ' · perdas ' + mp.lostCount +
        (mp.lastLostSecs ? ' (última ' + mp.lastLostSecs.toFixed(1) + ' s)' : '') : '-') +
        ' · tela ' + screen
    ];
    return lines.join('\n');
  }

  function updateDiag() {
    const now = performance.now();
    if (now - diagAt < 500) return;
    diagAt = now;
    $('d-live').textContent = liveText();
    // In the app, the native log (NFC APDUs) changes on its own: redraw every time.
    const appLog = ns.native.available ? ns.native.nativeLogs() : '';
    if (logDirty || appLog) {
      logDirty = false;
      let text = logLines.slice().reverse().join('\n'); // newest first
      if (appLog) {
        const appLines = appLog.trim().split('\n').reverse().slice(0, 60);
        text += '\n\n--- app Android / NFC (mais novo primeiro)\n' + appLines.join('\n');
      }
      $('d-log').textContent = text;
    }
  }

  function copyLog() {
    const appLog = ns.native.available ? ns.native.nativeLogs() : '';
    const text = 'XADREZ 3D · DIAGNÓSTICO · ' + new Date().toString() + '\n' + liveText() +
      '\n\n--- log (mais antigo primeiro)\n' + logLines.join('\n') + '\n' +
      (appLog ? '\n--- app Android / NFC (mais antigo primeiro)\n' + appLog : '');
    const done = (ok) => {
      const b = $('d-copy');
      b.textContent = ok ? 'COPIADO!' : 'FALHOU: SELECIONE O TEXTO';
      setTimeout(() => { b.textContent = 'COPIAR LOG'; }, 2000);
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      done(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => done(true), fallback);
    } else fallback();
  }

  // Five taps on the version within 3 s open the panel.
  function versionTap() {
    const now = performance.now();
    taps = taps.filter(t => now - t < 3000);
    taps.push(now);
    if (taps.length >= 5) { taps = []; openDiag(!diagOpen); }
  }

  // -- Setup ----------------------------------------------------------------

  function init() {
    const appVer = ns.native.version();
    $('ver').textContent = 'v' + ns.config.VERSION + (appVer ? ' · app ' + appVer : '');
    $('ver').addEventListener('click', versionTap);

    $('b-play').addEventListener('click', () => askName('host', 'menu'));
    $('b-enter').addEventListener('click', () => askName('guest', 'convite'));
    $('f-name').addEventListener('submit', confirmName);
    $('b-nfc').addEventListener('click', () => { log('LIGAR NFC'); ns.native.openNfcSettings(); });
    $('b-vib').addEventListener('click', vibrate);
    $('b-apk').addEventListener('click', () => log('BAIXAR APP'));
    document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => back()));

    $('d-copy').addEventListener('click', copyLog);
    $('d-reset').addEventListener('click', () => { ns.tick.resetMax(); log('máximo do tick zerado'); diagAt = 0; updateDiag(); });
    $('d-close').addEventListener('click', () => openDiag(false));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); back(); }
    });

    if (new URLSearchParams(location.search).has('diag')) openDiag(true);
    show('menu');
  }

  ns.ui = {
    init, show, update, back, openInvite, inviteUrl, openDiag,
    get screen() { return screen; }
  };
})();
