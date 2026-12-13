(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // DOM user interface: real buttons are real user gestures, so full screen,
  // vibration, the NFC settings intent and the gyroscope permission work
  // without tricks. Screens are static <section>s in index.html; update()
  // runs from the logic tick (src/tick.js) and only writes to the DOM when a
  // value changed.
  //
  // F1: the JOGO screen is a pair of DOM bars over the 3D board (#board,
  // ns.view3d from src/bridge.js). The game itself is ns.match (src/match.js);
  // this file only turns taps into match.play() and match events into view
  // calls. Which screen is up follows the room and the match state (update()).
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

  const SCREENS = ['menu', 'nome', 'sala', 'convite', 'conectado', 'jogo'];
  let screen = null;
  let nameIntent = null;  // 'host' | 'guest' while on the name screen
  let nameFrom = 'menu';  // screen to go back to from the name screen
  let inviteCode = null;  // guest: room code from ?room=
  let flashTimer = null;
  const shown = Object.create(null); // last text written per element id

  function show(name) {
    if (SCREENS.indexOf(name) < 0) return;
    const prev = screen;
    for (const s of SCREENS) $('s-' + s).classList.toggle('active', s === name);
    if (screen !== name) log('tela ' + name.toUpperCase());
    screen = name;
    if (prev !== name) {
      closeDlg(); // a question about the old screen must not survive it
      const inGame = name === 'jogo';
      document.body.classList.toggle('in-game', inGame);
      if (!inGame) {
        document.body.classList.remove('g-lost');
        sheetOpen = false;
        promo = null;
        sel = null;
        targets = [];
      }
      if (ns.ready && ns.view3d) ns.view3d.setVisible(inGame);
      if (inGame) {
        setInsetsNow();
        applyView();
        setTimeout(setInsetsNow, 300); // iOS settles the bar sizes late
      }
    }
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
    if (dlgOpen()) { closeDlg(); return true; }
    switch (screen) {
      case 'nome':
        show(nameFrom === 'convite' && inviteCode ? 'convite' : 'menu');
        return true;
      case 'jogo':
        // Never leaves straight away: closes what is open, or asks.
        if (promo) { closePromo(); clearSel(); return true; }
        if (sheetOpen) { closeSheet(); return true; }
        leaveGame();
        return true;
      case 'conectado':
        // F0 lesson: back here closed the room by accident. Ask first.
        askConfirm({
          title: 'SAIR DA SALA?',
          msg: 'a conexão com ' + peerNameNow() + ' será fechada; para jogarem de novo, outro convite.',
          yes: 'SAIR DA SALA',
          onYes: leaveRoom
        });
        return true;
      case 'sala':
        leaveRoom();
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
    // goes back to waiting when the guest leaves. Then follow the match: a
    // game started (or brought back by the host's st) -> JOGO; back to the
    // room (JOGAR DE NOVO / SAIR DA PARTIDA) -> CONECTADO.
    const st = mst();
    const inGame = !!(st && (st.phase === 'playing' || st.phase === 'ended'));
    if ((screen === 'sala' || screen === 'convite') && mp && mp.peer) { show('conectado'); return; }
    if ((screen === 'conectado' || screen === 'jogo') && !mp) { show('menu'); return; }
    if (screen === 'conectado' && inGame) { show('jogo'); return; }
    if (screen === 'jogo' && !inGame) { show(mp.role === 'host' && !mp.peer ? 'sala' : 'conectado'); return; }
    if (screen === 'conectado' && mp.role === 'host' && !mp.peer) { show('sala'); return; }
    if (screen === 'sala' && !mp) { show('menu'); return; }

    if (screen === 'sala') updateSala(mp, net);
    else if (screen === 'convite') updateConvite(mp, net);
    else if (screen === 'conectado') updateConectado(mp, net);
    else if (screen === 'jogo') updateJogo(mp, net, st);
    if (screen !== 'jogo') document.body.classList.remove('g-lost');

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

    // PRONTO (F1). Disabled while the 3D (three.js + chess.js) still loads:
    // a game can't start without ns.Chess, and the board must be there.
    const st = mst();
    const btn = $('b-ready');
    const online = !!mp.peer && !mp.peerLeft && !mp.lost;
    let label, cls = 'btn big', disabled = false;
    if (loadFailed || viewState === 'failed') {
      label = '3D NÃO CARREGOU · RECARREGAR';
    } else if (!ns.ready || viewState === 'loading') {
      label = 'carregando 3D…';
      disabled = true;
    } else if (st && st.meReady) {
      label = 'PRONTO ✓ · CANCELAR'; // cancelling always works
    } else {
      label = 'PRONTO';
      cls = 'btn primary big';
      disabled = !online || !st;
    }
    setText('b-ready', label);
    setClass('b-ready', cls);
    if (btn.disabled !== disabled) btn.disabled = disabled;

    let peerMsg = '', peerCls = 'status';
    if (online && st) {
      peerMsg = st.peerReady ? peerName + ' ✓ pronto' : peerName + ' está escolhendo…';
      peerCls = st.peerReady ? 'status ok' : 'status warn';
    }
    setText('c-peer-ready', peerMsg);
    setClass('c-peer-ready', peerCls);

    // Last game of this room, if any (the next one swaps the colors).
    const last = st && st.result && st.names ? resultLine(st) + ' · próxima: cores trocadas' : '';
    setText('c-last', last ? 'última partida: ' + last : '');
    toggle('c-last', !!last);
  }

  function readyClick() {
    if (loadFailed || viewState === 'failed') { log('RECARREGAR (3D não carregou)'); location.reload(); return; }
    const st = mst();
    if (!st || !ns.ready) return;
    const want = !st.meReady;
    const ok = ns.match.setReady(want);
    log((want ? 'PRONTO' : 'PRONTO cancelado') + (ok ? '' : ' (recusado: sem parceiro)'));
    update();
  }

  // -- Game (F1): 3D view + ns.match ------------------------------------------
  // The view (ns.view3d) only shows; the truth is ns.match.state.game. Every
  // repositioning without animation goes through setPos() (view3d.setPosition).

  const REASON_TEXT = {
    mate: 'XEQUE-MATE',
    stalemate: 'AFOGAMENTO',
    insufficient: 'MATERIAL INSUFICIENTE',
    threefold: 'TRÊS REPETIÇÕES',
    fifty: 'REGRA DOS 50 LANCES',
    resign: 'DESISTÊNCIA',
    agreement: 'EMPATE COMBINADO'
  };
  const LOAD_TIMEOUT_MS = 12000; // no 'xadrez-ready' by then: "recarregue"
  const LOST_LEAVE_AFTER = 20;   // s before SAIR shows on the connection-lost overlay
  const PENDING_SHOW_AFTER = 1500; // ms: "enviando…" only when the ack is late

  let viewState = 'loading'; // loading | ok | failed (view3d.mount)
  let viewErr = '';
  let loadFailed = false;    // bridge.js error or timeout
  let sel = null;            // selected square
  let targets = [];          // legalTargets(sel)
  let hl = { lastMove: null, check: null };
  let animating = 0;         // animateMove promises in flight
  let posGen = 0;            // bumps on every setPos (tells a cancel from a real failure)
  let promo = null;          // { from, to } while the promotion picker is up
  let sheetOpen = false;     // menu ⋯
  let lostSince = 0;         // performance.now() when the lost overlay appeared
  let pendingSince = 0;
  let lastTiltStatus = null;
  let pendingStartToast = null; // shown once the JOGO screen is up
  let dlgYes = null;
  let toastTimer = null;
  let resizeTimer = null;

  function mst() { return ns.match ? ns.match.state : null; }
  function V() { return ns.ready && ns.view3d ? ns.view3d : null; }
  function other(c) { return c === 'w' ? 'b' : 'w'; }
  function colorName(c) { return c === 'w' ? 'BRANCAS' : 'PRETAS'; }

  function peerNameNow() {
    const st = mst();
    if (st && st.names && st.myColor) return st.names[other(st.myColor)] || '?';
    const mp = room();
    return mp && mp.peer ? mp.peer.name : 'o outro jogador';
  }

  // "VOCÊ VENCEU · xeque-mate" etc. (lobby line and end card).
  function winnerText(st) {
    const r = st.result;
    if (!r) return '';
    if (!r.winner) return 'EMPATE';
    if (r.reason === 'resign') {
      return r.winner === st.myColor ? peerNameNow().toUpperCase() + ' DESISTIU · VOCÊ VENCEU' : 'VOCÊ DESISTIU';
    }
    return r.winner === st.myColor ? 'VOCÊ VENCEU' : peerNameNow().toUpperCase() + ' VENCEU';
  }

  function resultLine(st) {
    return winnerText(st).toLowerCase() + ' (' + (REASON_TEXT[st.result.reason] || st.result.reason).toLowerCase() + ')';
  }

  // -- Loading the 3D (src/bridge.js) -----------------------------------------

  function onReady() {
    loadFailed = false;
    toggle('load-err', false);
    if (viewState !== 'loading' || !ns.view3d) return;
    const v = ns.view3d;
    v.setVisible(screen === 'jogo');
    v.onTap(onBoardTap);
    v.mount($('board')).then(() => {
      viewState = 'ok';
      log('vista 3D montada');
      if (screen === 'jogo') { setInsetsNow(); applyView(); }
      update();
    }, (err) => {
      viewState = 'failed';
      viewErr = String((err && err.message) || err);
      log('vista 3D falhou: ' + viewErr);
      showLoadError('o 3D não abriu neste aparelho (' + viewErr + ')');
      update();
    });
    update();
  }

  function showLoadError(text) {
    $('load-err').textContent = text + ' · TOQUE PARA RECARREGAR';
    toggle('load-err', true);
  }

  function onLoadError() {
    if (ns.ready) return;
    loadFailed = true;
    showLoadError(ns.loadError ? 'o 3D não carregou (' + ns.loadError + ')' : 'o 3D não carregou: recarregue');
    update();
  }

  // -- View helpers --------------------------------------------------------------

  // Real heights of the bars, so the board fits between them.
  function setInsetsNow() {
    const v = V();
    if (!v || screen !== 'jogo') return;
    const H = $('board').clientHeight || window.innerHeight;
    const top = $('g-top').getBoundingClientRect().bottom;
    const bottom = H - $('g-bottom').getBoundingClientRect().top;
    if (top > 0 && bottom > 0) v.setInsets({ top: Math.round(top), bottom: Math.round(bottom) });
  }

  function pushHighlights() {
    const v = V();
    if (!v) return;
    v.setHighlights({
      selected: sel,
      targets: targets.map(t => ({ sq: t.to, capture: !!t.capture })),
      lastMove: hl.lastMove,
      check: hl.check
    });
  }

  function clearSel() {
    sel = null;
    targets = [];
    pushHighlights();
  }

  // The one repositioning path (no animation).
  function setPos(pieces) {
    const v = V();
    const st = mst();
    if (!v) return;
    if (!pieces) { if (!st || !st.game) return; pieces = st.game.pieces(); }
    posGen++;
    v.setPosition(pieces);
  }

  // Whole view from the match state: orientation, pieces, highlights.
  function applyView() {
    const v = V();
    const st = mst();
    if (!v || !st || !st.game) return;
    const g = st.game;
    v.setOrientation(st.myColor === 'b' ? 'b' : 'w');
    setPos(g.pieces());
    const m = g.moves();
    const u = m[m.length - 1];
    hl.lastMove = u ? { from: u.slice(0, 2), to: u.slice(2, 4) } : null;
    hl.check = g.inCheck() ? g.kingSquare(g.turn()) : null;
    promo = null;
    clearSel();
  }

  function toast(text) {
    const el = $('g-toast');
    el.textContent = text;
    el.classList.remove('on');
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
  }

  // -- Match events -> view ------------------------------------------------------

  function onMatchStart(e) {
    log('partida começou: eu de ' + colorName(e.myColor).toLowerCase());
    sheetOpen = false;
    closeDlg();
    applyView();
    if (screen === 'jogo') toast('VOCÊ JOGA DE ' + colorName(e.myColor));
    else pendingStartToast = 'VOCÊ JOGA DE ' + colorName(e.myColor);
    update();
  }

  function onMatchMove(e) {
    const st = mst();
    const info = e.info;
    promo = null;
    sel = null;
    targets = [];
    hl.lastMove = { from: info.from, to: info.to };
    hl.check = st && st.game && st.game.inCheck() ? st.game.kingSquare(st.game.turn()) : null;
    pushHighlights();
    if (e.by === 'peer') ns.native.vibrate(30);
    const v = V();
    if (v) {
      const gen = posGen;
      animating++;
      Promise.resolve(v.animateMove(info)).then((ok) => {
        animating = Math.max(0, animating - 1);
        // false without a setPos since = the view could not play it (no piece
        // on `from`): put it back in line with the game.
        if (ok === false && gen === posGen) { log('vista fora de sincronia: reposicionando'); setPos(); }
        update();
      }, (err) => {
        animating = Math.max(0, animating - 1);
        console.error(err);
        setPos();
        update();
      });
    }
    update();
  }

  function onMatchSync(p) {
    promo = null;
    sel = null;
    targets = [];
    hl.lastMove = p.lastMove || null;
    hl.check = p.check || null;
    setPos(p.pieces);
    pushHighlights();
    update();
  }

  function onMatchEnd() {
    sheetOpen = false;
    promo = null;
    update();
  }

  function onOfferAnswer(e) {
    toast(e.ok ? 'EMPATE ACEITO' : peerNameNow().toUpperCase() + ' RECUSOU O EMPATE');
    update();
  }

  // -- Taps on the board -------------------------------------------------------------

  function ownAt(sq) {
    const st = mst();
    if (!sq || !st || !st.game) return false;
    return st.game.pieces().some(p => p.square === sq && p.color === st.myColor);
  }

  function select(sq) {
    const st = mst();
    sel = sq;
    targets = sq && st && st.game ? st.game.legalTargets(sq) : [];
    pushHighlights();
  }

  // view3d.onTap: { square, pieceSquare }. pieceSquare = the piece the ray hit
  // (what the eye sees: at 39° a tall piece covers the foot of the one behind).
  function onBoardTap(t) {
    if (screen !== 'jogo' || promo || sheetOpen || dlgOpen()) return;
    const v = V();
    if (animating > 0 && v) { v.skipAnimation(); return; }
    if (!ns.match || !ns.match.canPlay()) { if (sel) clearSel(); return; }
    const st = mst();
    const g = st.game;
    const square = t && t.square;
    const pieceSquare = t && t.pieceSquare;
    if (sel) {
      const find = (s) => (s ? targets.find(x => x.to === s) : null);
      let dest = find(square) || find(pieceSquare);
      // King selected + tap on the own rook = castling (if legal).
      if (!dest) {
        for (const s of [pieceSquare, square]) {
          const ct = s ? g.castleTargetFromRookTap(sel, s) : null;
          if (ct && find(ct)) { dest = find(ct); break; }
        }
      }
      if (dest) {
        if (dest.promotion) { openPromo(sel, dest.to); return; }
        doPlay(sel + dest.to);
        return;
      }
      const s = pickOwn(pieceSquare, square);
      if (s && s !== sel) select(s); else clearSel();
      return;
    }
    const s = pickOwn(pieceSquare, square);
    if (s) select(s);
  }

  // Which own piece a tap selects. The piece the ray hit wins, unless it has
  // no legal move and the square under the finger holds an own piece that
  // has one: at 39° the e1 king covers most of the e2 pawn, and a tap on
  // "e2" that lands on the king (no moves at the start) means the pawn.
  function pickOwn(pieceSquare, square) {
    const a = ownAt(pieceSquare) ? pieceSquare : null;
    const b = ownAt(square) && square !== a ? square : null;
    if (a && b) {
      const g = mst().game;
      if (!g.legalTargets(a).length && g.legalTargets(b).length) return b;
    }
    return a || b;
  }

  function doPlay(uci) {
    const info = ns.match.play(uci);
    if (!info) {
      log('lance não aceito: ' + uci);
      toast('LANCE NÃO ACEITO');
      clearSel();
    }
    return info;
  }

  function openPromo(from, to) {
    promo = { from, to };
    update();
  }

  function closePromo() {
    promo = null;
    update();
  }

  function choosePromo(p) {
    if (!promo) return;
    const uci = promo.from + promo.to + p;
    promo = null;
    doPlay(uci);
    update();
  }

  // -- Menu ⋯ and dialogs -----------------------------------------------------------

  function openSheet() { sheetOpen = true; update(); }
  function closeSheet() { sheetOpen = false; update(); }

  function dlgOpen() { return !$('dlg').classList.contains('hidden'); }

  function askConfirm(o) {
    $('dlg-title').textContent = o.title;
    $('dlg-msg').textContent = o.msg || '';
    $('dlg-yes').textContent = o.yes || 'OK';
    dlgYes = o.onYes || null;
    toggle('dlg', true);
  }

  function closeDlg() {
    dlgYes = null;
    toggle('dlg', false);
  }

  function leaveRoom() {
    ns.room.leave();
    inviteCode = null;
    show('menu');
  }

  // SAIR DA PARTIDA: resign and back to the room screen (after the end: just
  // back to the room).
  function leaveGame() {
    const st = mst();
    if (!st) return;
    if (st.phase === 'ended') { ns.match.backToRoom(); update(); return; }
    askConfirm({
      title: 'SAIR DA PARTIDA?',
      msg: 'conta como desistência: ' + peerNameNow() + ' vence. Vocês continuam na sala.',
      yes: 'DESISTIR E SAIR',
      onYes() {
        ns.match.resign();
        ns.match.backToRoom();
        log('SAIR DA PARTIDA');
        update();
      }
    });
  }

  function resignAsk() {
    askConfirm({
      title: 'DESISTIR?',
      msg: peerNameNow() + ' vence a partida.',
      yes: 'DESISTIR',
      onYes() { if (ns.match.resign()) log('DESISTIR'); update(); }
    });
  }

  function offerDrawClick() {
    sheetOpen = false;
    if (ns.match.offerDraw()) { log('empate oferecido'); toast('EMPATE OFERECIDO'); }
    else toast('O EMPATE SÓ PODE SER OFERECIDO LOGO DEPOIS DO SEU LANCE (UMA VEZ)');
    update();
  }

  // EFEITO 3D: enable()/disable() first and synchronously (iOS: the
  // permission prompt needs the click's user activation; no await before it).
  function tiltClick() {
    const tilt = ns.view3d && ns.view3d.tilt;
    const s = tilt ? tilt.state() : null;
    if (tilt) { if (s.listening || s.status === 'pedindo permissão') tilt.disable(); else tilt.enable(); }
    if (!tilt) return;
    const now = tilt.state();
    log('EFEITO 3D → ' + now.status + ' (permissão ' + now.permission + ')');
    sheetOpen = false;
    if (now.listening) toast('EFEITO 3D LIGADO');
    else if (now.status === 'desligado') toast('EFEITO 3D DESLIGADO');
    update();
  }

  function tiltLabel(s) {
    if (!s) return 'EFEITO 3D';
    if (s.listening) return s.status === 'sem sensor' ? 'EFEITO 3D: SEM SENSOR (DESLIGAR)' : 'EFEITO 3D: LIGADO';
    switch (s.status) {
      case 'pedindo permissão': return 'EFEITO 3D: PEDINDO PERMISSÃO…';
      case 'negado': return 'EFEITO 3D: NEGADO (TENTAR DE NOVO)';
      case 'sem API': return 'EFEITO 3D: SEM GIROSCÓPIO';
      case 'erro na permissão': return 'EFEITO 3D: ERRO (TENTAR DE NOVO)';
      default: return 'EFEITO 3D: DESLIGADO';
    }
  }

  // One toast when the gyroscope ends up somewhere the player should know.
  function watchTilt(s) {
    if (!s || s.status === lastTiltStatus) return;
    const prev = lastTiltStatus;
    lastTiltStatus = s.status;
    if (prev === null) return;
    if (s.status === 'negado') toast('EFEITO 3D NEGADO: NO IPHONE, FECHE E ABRA O SAFARI PARA PEDIR DE NOVO');
    else if (s.status === 'sem sensor') toast('O GIROSCÓPIO NÃO MANDOU DADOS');
    else if (s.status === 'erro na permissão') toast('ERRO AO PEDIR O GIROSCÓPIO');
    else if (s.status === 'sem API') toast('ESTE NAVEGADOR NÃO TEM GIROSCÓPIO');
  }

  // -- JOGO screen refresh ------------------------------------------------------------

  function updateJogo(mp, net, st) {
    if (pendingStartToast) { toast(pendingStartToast); pendingStartToast = null; }
    const g = st && st.game;
    if (!g) return;
    const my = st.myColor;
    const peer = other(my);
    const names = st.names || {};
    const pName = names[peer] || '?';

    setText('g-peer', pName);
    setText('g-peer-color', colorName(peer));
    setText('g-me', names[my] || mp.name || '?');
    setText('g-me-color', colorName(my) + ' · VOCÊ');

    // Connection dot.
    const sil = net.peerSilence();
    const gone = !mp.peer || mp.peerLeft || mp.displaced;
    let dot = 'dot';
    if (gone || mp.lost) dot = 'dot bad';
    else if (net.status !== 'joined' || sil > 4) dot = 'dot warn';
    setClass('g-dot', dot);

    // Turn strip.
    const playing = st.phase === 'playing' && !st.result;
    if (st.pending) { if (!pendingSince) pendingSince = performance.now(); } else pendingSince = 0;
    const late = pendingSince && performance.now() - pendingSince > PENDING_SHOW_AFTER;
    let turn, turnCls = 'turn';
    if (!playing) turn = 'FIM DE PARTIDA';
    else if (g.turn() === my) {
      turn = g.inCheck() ? 'SUA VEZ · XEQUE!' : 'SUA VEZ';
      turnCls = g.inCheck() ? 'turn mine check' : 'turn mine';
    } else turn = 'vez de ' + pName + (late ? ' · enviando…' : '');
    setText('g-turn', turn);
    setClass('g-turn', turnCls);

    let note = '';
    if (playing && st.drawOffer && st.drawOffer.from === 'me') note = 'empate oferecido…';
    else if (playing && g.inCheck() && g.turn() === peer) note = 'XEQUE!';
    setText('g-peer-note', note);

    // Menu ⋯
    const tiltState = ns.view3d && ns.ready ? ns.view3d.tilt.state() : null;
    watchTilt(tiltState);
    toggle('g-sheet', sheetOpen);
    if (sheetOpen) {
      const canOffer = playing && ns.match.canOfferDraw();
      $('m-draw').disabled = !canOffer;
      $('m-resign').disabled = !playing;
      $('m-tilt').disabled = !tiltState;
      setText('m-tilt', tiltLabel(tiltState));
      toggle('m-recal', !!(tiltState && tiltState.listening));
      setText('m-leave', playing ? 'SAIR DA PARTIDA' : 'VOLTAR À SALA');
      setText('m-note', !playing ? '' : st.drawOffer && st.drawOffer.from === 'me'
        ? 'empate oferecido: esperando ' + pName
        : canOffer ? '' : 'empate: uma oferta por lance, logo depois do seu');
    }

    // Promotion picker: only while it is still my move.
    if (promo && !(ns.match.canPlay())) promo = null;
    toggle('g-promo', !!promo);

    // Draw offer from the opponent.
    const offer = playing && st.drawOffer && st.drawOffer.from === 'peer';
    toggle('g-offer', !!offer);
    if (offer) {
      setText('o-title', pName.toUpperCase() + ' OFERECE EMPATE');
      setText('o-msg', 'aceitar termina a partida empatada; recusar segue o jogo');
    }

    // End card, after the last move landed.
    const ended = st.phase === 'ended' && !!st.result;
    toggle('g-end', ended && animating === 0);
    if (ended) {
      setText('e-title', REASON_TEXT[st.result.reason] || st.result.reason);
      setText('e-msg', winnerText(st));
      setClass('e-msg', 'status ' + (!st.result.winner ? 'warn' : st.result.winner === my ? 'ok' : 'bad'));
    }

    // Connection lost during the game: board dimmed behind, SAIR only later.
    let lt = '', lm = '', leaveNow = false;
    if (st.phase === 'playing') {
      if (mp.displaced) {
        lt = 'OUTRO APARELHO ENTROU';
        lm = 'alguém ocupou o seu lugar nesta sala';
        leaveNow = true;
      } else if (mp.role === 'guest' && mp.peerLeft) {
        lt = pName.toUpperCase() + ' SAIU';
        lm = 'a sala foi fechada no outro celular';
        leaveNow = true;
      } else if (!mp.peer || mp.peerLeft) {
        lt = 'CONEXÃO PERDIDA';
        lm = pName + ' saiu da página · esperando voltar…';
      } else if (mp.lost) {
        lt = 'CONEXÃO PERDIDA';
        lm = net.status !== 'joined'
          ? 'sem conexão com o servidor: reconectando… · esperando ' + pName
          : 'esperando ' + pName + ' · sem resposta há ' + (sil === Infinity ? '?' : Math.floor(sil)) + ' s';
      }
    }
    if (lt && !lostSince) lostSince = performance.now();
    if (!lt) lostSince = 0;
    toggle('g-lost', !!lt);
    document.body.classList.toggle('g-lost', !!lt);
    if (lt) {
      setText('l-title', lt);
      setText('l-msg', lm);
      toggle('l-leave', leaveNow || (performance.now() - lostSince) / 1000 >= LOST_LEAVE_AFTER);
    }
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
    const st = mst();
    if (st) {
      const g = st.game;
      lines.push('partida: ' + st.phase + (st.gid ? ' ' + st.gid : '') +
        (st.myColor ? ' · eu ' + (st.myColor === 'w' ? 'brancas' : 'pretas') : '') +
        (g ? ' · lance ' + g.ply() + ' · vez ' + g.turn() + ' · fh ' + g.fenHash() : '') +
        (st.result ? ' · fim ' + st.result.reason + '/' + (st.result.winner || '-') : '') +
        (st.pending ? ' · SEM ACK' : '') + (st.drawOffer ? ' · empate ' + st.drawOffer.from : '') +
        ' · pronto eu ' + (st.meReady ? 'sim' : 'não') + ' / outro ' + (st.peerReady ? 'sim' : 'não'));
    }
    const tilt = ns.ready && ns.view3d ? ns.view3d.tilt.state() : null;
    lines.push('3D: ' + (ns.ready ? 'carregado' + (ns.loadMs != null ? ' em ' + ns.loadMs + ' ms' : '') : (loadFailed ? 'FALHOU' : 'carregando')) +
      ' · vista ' + viewState + (viewErr ? ' (' + viewErr + ')' : '') + ' · animando ' + animating +
      (tilt ? ' · giroscópio ' + tilt.status + ' / permissão ' + tilt.permission : ''));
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
    // On CONECTADO the SAIR DA SALA buttons leave at once (an explicit
    // button); the Android back button asks first (back()).
    document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => {
      if (screen === 'conectado') leaveRoom(); else back();
    }));

    // CONECTADO: PRONTO.
    $('b-ready').addEventListener('click', readyClick);

    // JOGO: menu ⋯, dialogs, promotion, end, connection lost.
    $('g-menu').addEventListener('click', openSheet);
    $('m-tilt').addEventListener('click', tiltClick); // tilt.enable() synchronously inside
    $('m-draw').addEventListener('click', offerDrawClick);
    $('m-resign').addEventListener('click', () => { sheetOpen = false; update(); resignAsk(); });
    $('m-recal').addEventListener('click', () => {
      if (ns.view3d) ns.view3d.tilt.recalibrate();
      sheetOpen = false;
      toast('EFEITO 3D RECENTRALIZADO');
      update();
    });
    $('m-diag').addEventListener('click', () => { sheetOpen = false; update(); openDiag(true); });
    $('m-leave').addEventListener('click', () => { sheetOpen = false; update(); leaveGame(); });
    $('m-close').addEventListener('click', closeSheet);
    $('g-sheet').addEventListener('click', (e) => { if (e.target === $('g-sheet')) closeSheet(); });
    document.querySelectorAll('[data-promo]').forEach((b) => b.addEventListener('click', () => choosePromo(b.dataset.promo)));
    $('p-cancel').addEventListener('click', () => { closePromo(); clearSel(); });
    $('g-promo').addEventListener('click', (e) => { if (e.target === $('g-promo')) { closePromo(); clearSel(); } });
    $('o-yes').addEventListener('click', () => { if (ns.match.answerDraw(true)) log('empate aceito'); update(); });
    $('o-no').addEventListener('click', () => { if (ns.match.answerDraw(false)) log('empate recusado'); update(); });
    $('e-again').addEventListener('click', () => { log('JOGAR DE NOVO'); ns.match.backToRoom(); update(); });
    $('e-leave').addEventListener('click', () => { log('SAIR DA SALA (fim de partida)'); leaveRoom(); });
    $('l-leave').addEventListener('click', () => { log('SAIR DA SALA (conexão perdida)'); leaveRoom(); });
    $('dlg-yes').addEventListener('click', () => { const fn = dlgYes; closeDlg(); if (fn) fn(); });
    $('dlg-no').addEventListener('click', closeDlg);
    $('load-err').addEventListener('click', () => location.reload());
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(setInsetsNow, 200);
    });

    // Match events -> view (src/match.js).
    ns.match.on('start', onMatchStart);
    ns.match.on('move', onMatchMove);
    ns.match.on('sync', onMatchSync);
    ns.match.on('end', onMatchEnd);
    ns.match.on('offer', () => update());
    ns.match.on('offerAnswer', onOfferAnswer);
    ns.match.on('state', () => update());

    // three.js + chess.js + view (src/bridge.js, an ES module that runs after
    // this file): ready, failed, or never heard from.
    if (ns.ready) onReady();
    else {
      window.addEventListener('xadrez-ready', onReady);
      window.addEventListener('xadrez-load-error', onLoadError);
      setTimeout(() => { if (!ns.ready) onLoadError(); }, LOAD_TIMEOUT_MS);
    }

    // ?dev: hooks for automated tests (dev/duo.html).
    if (new URLSearchParams(location.search).has('dev')) installDebug();

    $('d-copy').addEventListener('click', copyLog);
    $('d-reset').addEventListener('click', () => { ns.tick.resetMax(); log('máximo do tick zerado'); diagAt = 0; updateDiag(); });
    $('d-close').addEventListener('click', () => openDiag(false));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); back(); }
    });

    if (new URLSearchParams(location.search).has('diag')) openDiag(true);
    show('menu');
  }

  // window.Xadrez.debug (only with ?dev).
  function installDebug() {
    ns.debug = {
      // A move as UCI ("e2e4", "e7e8q"): same path as a tap. SAN or null.
      play(uci) { const info = ns.match.play(uci); return info ? info.san : null; },
      state() {
        const st = mst();
        const g = st && st.game;
        return {
          screen,
          phase: st ? st.phase : null,
          gid: st ? st.gid : null,
          myColor: st ? st.myColor : null,
          names: st ? st.names : null,
          moves: g ? g.moves() : [],
          ply: g ? g.ply() : 0,
          turn: g ? g.turn() : null,
          result: st ? st.result : null,
          drawOffer: st ? st.drawOffer : null,
          pending: st ? st.pending : false,
          meReady: st ? st.meReady : false,
          peerReady: st ? st.peerReady : false,
          ready3d: !!ns.ready,
          view: viewState,
          animating
        };
      },
      fen() { const st = mst(); return st && st.game ? st.game.fen() : null; },
      ready(on) { return ns.match.setReady(on !== false); }
    };
    log('?dev: window.Xadrez.debug ligado');
  }

  ns.ui = {
    init, show, update, back, openInvite, inviteUrl, openDiag,
    get screen() { return screen; }
  };
})();
