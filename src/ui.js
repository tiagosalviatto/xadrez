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
  //
  // F2: resume (CONTINUAR COM <nome> on the menu; a guest whose saved game is
  // of the invite's room goes back to it by itself), the connection-lost
  // overlay's ENCERRAR SEM RESULTADO after 10 min, the HISTÓRICO overlay
  // (ns.history) and the head-to-head line on the end card. The game itself
  // (save, resume protocol, abandon) is ns.match; the history queue is
  // ns.history: this file only calls their public API and survives either
  // one missing (old/partial deploy).
  //
  // F3: CONECTADO is the LOBBY (docs/plano.md, Jornada step 4): the 3D board
  // behind it in the starting position with the chosen sets, carousels SET
  // and TABULEIRO (ns.sets / ns.boards from src/sets/registry.js, live in the
  // scene through view3d.setSets / setBoard), the mix switch, the partner's
  // status ({set, ld} of its lobby, room.setLobbyInfo) and PRONTO, enabled
  // once the sets this phone needs are loaded. The connection ceremony: a
  // CSS opening on CONVITE while the 3D downloads, then view3d.playAssembly
  // on both phones when the pair forms (first lobby entry of each pairing).
  // Sounds and vibration follow view3d.onFx (ns.audio, src/audio.js); a
  // move that checks or mates plays view3d.playCheck / playMate, and the end
  // card waits for the mate. Every view/registry call is guarded: an older
  // view or no registry leaves the lobby working with what exists.
  //
  // F4: the AJUSTES panel (#ajustes: animation speed, reduced motion, sound,
  // vibration; remembered on this phone and applied at boot), the CRÉDITOS
  // link on the menu, the captured pieces + material (+N) beside each game
  // bar (ns.match.material, from the move list), "servidor dormindo" on SALA
  // / CONVITE (ns.net.health). The shader prewarm is the view's own (idle
  // time, and a cold ceremony warms what it shows first): the UI only reports
  // view3d.isWarm() in ?diag.
  //
  // F4b: the lobby chip EFEITO 3D (#c-tilt, the same tiltClick as the
  // game's ⋯; "desligado (movimento reduzido)" from tilt.state().blocked),
  // AJUSTES QUALIDADE GRÁFICA + REDEFINIR (view3d.getDprInfo / resetDpr) and
  // the "gire o celular" overlay (#rotate) for a phone browser in landscape.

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
      const inLobby = name === 'conectado';
      document.body.classList.toggle('in-game', inGame);
      document.body.classList.toggle('in-lobby', inLobby);
      if (!inLobby) document.body.classList.remove('lobby-wait');
      if (!inGame) {
        document.body.classList.remove('g-lost');
        document.body.classList.remove('g-ended');
        resumeWait = null;
        invitingInGame = false;
        if (name !== 'menu' && name !== 'convite') pendingResume = null;
        sheetOpen = false;
        promo = null;
        sel = null;
        targets = [];
        startPulseGid = null;
        hideGestureHint();
      }
      if (ns.ready && ns.view3d) ns.view3d.setVisible(inGame || inLobby);
      if (inLobby) {
        lobbyShown = false; // the lobby scene (start position, sets) is set again
        notePairing('conectado');
        setInsetsNow();
        setTimeout(setInsetsNow, 300);
      } else if (assembling && V()) V().skipAnimation(); // the ceremony never outlives the lobby
      if (inGame) {
        notePairing('jogo');
        setInsetsNow();
        applyView();
        setTimeout(setInsetsNow, 300); // iOS settles the bar sizes late
        scheduleStartPulse();
        maybeGestureHint();
      }
    }
    if (name === 'sala') drawQr();
    if (name === 'menu') updateMenu(true);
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

  // URL the NFC invite must hold right now, or null (src/tick.js). F2: also
  // on the game screen while the host waits for the guest to come back (its
  // tab may be gone: touching the phones again reopens the same room).
  function inviteUrl() {
    const mp = room();
    if (!mp || mp.role !== 'host') return null;
    if (screen === 'sala') return mp.url;
    if (screen === 'jogo' && invitingInGame) return mp.url;
    return null;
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
    preload('COMEÇAR');
    ns.room.host(name);
    listenRoom();
    show('sala');
  }

  function startGuest(name) {
    if (!inviteCode) { show('menu'); return; }
    preload('ENTRAR');
    ns.room.join(inviteCode, name);
    listenRoom();
    show('convite');
  }

  // App-level messages of this stub, for the lifetime of the room.
  // F3: the pair forms on the guest's 'welcome' / the host's accepted
  // 'hello': both land in the lobby on that very message (not on the next
  // tick), so the two ceremonies start ~one latency apart.
  function listenRoom() {
    ns.room.on('welcome', () => { try { update(); } catch (e) { console.error(e); } });
    ns.room.on('hello', () => { try { update(); } catch (e) { console.error(e); } });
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

  // -- Resume (F2) -------------------------------------------------------------
  // ns.match.savedGame(): the game this device saved (not over, < 24 h) or
  // null. Resuming = the same room again (host: room.host(name, code); guest:
  // room.join(code, name, {auto:true}), no tap needed) + match.resume(saved),
  // which restores the game and fires 'start' + 'sync' (the board comes back
  // through the same setPos as any resync). The JOGO screen then shows
  // "VOLTANDO À PARTIDA COM <nome>…" until the other phone is back.

  let resumeWait = null;      // { name, role } from resume until the partner is back
  // A resume asked before chess.js loaded (src/bridge.js is a module and
  // finishes after main.js: a guest's ?room= reload resumes at boot, and
  // match.resume -> rules.create needs ns.Chess). Run by onReady.
  let pendingResume = null;
  let resumingNow = false;    // inside match.resume(): its 'start' is not a new game
  let invitingInGame = false; // host's NFC invite kept alive on JOGO (waiting for the guest)
  let menuAt = 0;

  function savedGame() {
    try {
      return ns.match && typeof ns.match.savedGame === 'function' ? ns.match.savedGame() || null : null;
    } catch (e) { console.error(e); return null; }
  }

  function savedPeer(s) {
    const n = s.peerName || (s.names && s.myColor ? s.names[other(s.myColor)] : '');
    return ns.store.cleanName(n) || 'o outro jogador';
  }

  function agoText(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (!(s >= 0) || !isFinite(s)) return '';
    if (s < 60) return 'agora';
    if (s < 3600) return 'há ' + Math.floor(s / 60) + ' min';
    return 'há ' + Math.floor(s / 3600) + ' h';
  }

  // Menu: CONTINUAR COM <nome> when there is a saved game. Re-read every 2 s
  // while the menu is up (it expires after 24 h; another tab may change it).
  function updateMenu(force) {
    const now = performance.now();
    if (!force && now - menuAt < 2000) return;
    menuAt = now;
    const s = savedGame();
    toggle('b-continue', !!s);
    $('b-play').classList.toggle('primary', !s);
    if (!s) return;
    const plies = Array.isArray(s.moves) ? s.moves.length : 0;
    const sub = ['você de ' + (s.myColor === 'b' ? 'pretas' : 'brancas'),
      plies ? Math.ceil(plies / 2) + (Math.ceil(plies / 2) === 1 ? ' lance' : ' lances') : 'no começo',
      s.savedAt ? agoText(s.savedAt) : ''].filter(Boolean).join(' · ');
    setText('b-continue-name', 'CONTINUAR COM ' + savedPeer(s).toUpperCase());
    setText('b-continue-sub', pendingResume ? (loadFailed ? 'o jogo não carregou: recarregue' : 'carregando o jogo…') : sub);
  }

  function continueClick() {
    const s = savedGame();
    if (!s) { log('CONTINUAR: a partida salva não vale mais'); updateMenu(true); return; }
    log('CONTINUAR COM ' + savedPeer(s));
    resumeGame(s);
  }

  // JOGAR COM ALGUÉM: a saved game is discarded, after a confirmation.
  function playClick() {
    const s = savedGame();
    if (!s) { askName('host', 'menu'); return; }
    askConfirm({
      title: 'COMEÇAR OUTRA?',
      msg: 'a partida com ' + savedPeer(s) + ' será descartada.',
      yes: 'DESCARTAR E COMEÇAR',
      onYes() {
        pendingResume = null;
        try { if (typeof ns.match.discardSaved === 'function') ns.match.discardSaved(); } catch (e) { console.error(e); }
        log('partida salva descartada (JOGAR COM ALGUÉM)');
        updateMenu(true);
        askName('host', 'menu');
      }
    });
  }

  // true = the game is back on screen (waiting for the partner) or will be
  // once chess.js has loaded (pendingResume); false = only the room is back.
  function resumeGame(s) {
    if (typeof ns.Chess !== 'function') {
      // Nothing touches the room yet: room + resume run together in onReady
      // (a guest's hello must already carry the restored gid/ply).
      pendingResume = s;
      log('retomada aguardando o jogo carregar (chess.js)');
      if (s.role === 'guest') { inviteCode = s.code; show('convite'); } else { show('menu'); updateMenu(true); }
      return true;
    }
    pendingResume = null;
    preload('CONTINUAR');
    const myName = ns.store.cleanName(s.names && s.myColor ? s.names[s.myColor] : '') || ns.store.name || 'JOGADOR';
    const peer = savedPeer(s);
    log('retomando a partida ' + s.gid + ' com ' + peer + ' (' + (s.role === 'host' ? 'anfitrião' : 'convidado') +
      ', sala ' + s.code + ', ' + (Array.isArray(s.moves) ? s.moves.length : 0) + ' lances)');
    // Room first: ns.match starts over whenever the room changes, so the
    // game must be restored into the new room, not before it.
    if (s.role === 'host') ns.room.host(myName, s.code);
    else { inviteCode = s.code; ns.room.join(s.code, myName, { auto: true }); }
    listenRoom();
    resumeWait = { name: peer, role: s.role };
    resumingNow = true;
    let ok = false;
    try { ok = ns.match.resume(s); } catch (e) { console.error(e); ok = false; }
    resumingNow = false;
    const st = mst();
    if (ok === false || !st || st.phase !== 'playing') {
      log('retomada falhou: seguindo só com a sala');
      resumeWait = null;
      show(s.role === 'host' ? 'sala' : 'convite');
      return false;
    }
    show('jogo');
    return true;
  }

  function onResumed(e) {
    const by = e && e.by;
    log('partida retomada' + (by ? ' (fechada pelo ' + (by === 'host' ? 'anfitrião' : 'convidado') + ')' : ''));
    resumeWait = null;
    if (screen === 'jogo') toast('PARTIDA RETOMADA');
    update();
  }

  // Guest opened an invite link (?room=XXXXXX).
  function openInvite(code, auto) {
    inviteCode = code;
    // F2: a saved game of this very room (Safari reloaded or dropped the tab,
    // or the link was opened again in a new tab): back to it, no ENTRAR.
    const s = savedGame();
    if (s && s.role === 'guest' && s.code === code) {
      log('convite aberto: sala ' + code + ' · partida salva com ' + savedPeer(s) + ': voltando sozinho');
      resumeGame(s); // failed = joined as a plain guest (convite): done either way
      return;
    }
    log('convite aberto: sala ' + code + (auto ? ' (auto)' : ''));
    if (auto) { startGuest('CONVIDADO'); return; } // dev/duo.html
    show('convite');
  }

  // Back: one screen back; false on the menu (the Android app then closes).
  function back() {
    if (diagOpen) { openDiag(false); return true; }
    if (dlgOpen()) { closeDlg(); return true; }
    if (ajOpen) { closeSettings(); return true; }
    if (histOpen) { closeHist(); return true; }
    switch (screen) {
      case 'nome':
        show(nameFrom === 'convite' && inviteCode ? 'convite' : 'menu');
        return true;
      case 'jogo':
        // Never leaves straight away: closes what is open, or asks.
        if (promo) { closePromo(); clearSel(); return true; }
        if (sheetOpen) { closeSheet(); return true; }
        // Connection lost (or waiting for a resume): leaving keeps the game
        // saved, no resignation (the menu ⋯ is under the overlay anyway).
        if (lostShown) {
          askConfirm({
            title: 'SAIR DA SALA?',
            msg: 'a partida com ' + peerNameNow() + ' fica salva neste aparelho por 24 h: CONTINUAR no menu.',
            yes: 'SAIR DA SALA',
            onYes() { log('SAIR DA SALA (conexão perdida, voltar)'); leaveRoom(); }
          });
          return true;
        }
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
        pendingResume = null;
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
    mountAlignCheck();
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

    // F3: my set + load progress to the partner; sets/board on the view.
    if (mp) pushLobbyInfo();
    syncLook();

    if (screen === 'menu') updateMenu(false);
    else if (screen === 'sala') updateSala(mp, net);
    else if (screen === 'convite') updateConvite(mp, net);
    else if (screen === 'conectado') updateConectado(mp, net);
    else if (screen === 'jogo') updateJogo(mp, net, st);
    if (screen !== 'jogo') { document.body.classList.remove('g-lost'); document.body.classList.remove('g-ended'); }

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
    const sv = mp.error === 'supabase' ? null : serverTrouble(); // F4
    if (mp.error === 'supabase') {
      err = 'SUPABASE NÃO CONFIGURADO — preencha src/config.js. O QR e o convite por NFC continuam funcionando para teste.';
    } else if (sv) {
      err = sv;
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
    toggle('sala-retry', !!sv);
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
    const pr = !mp && pendingResume;
    toggle('conv-ask', !mp && !pr);
    toggle('conv-wait', !!mp || !!pr);
    if (pr) {
      toggle('conv-retry', false);
      // F2: resume waiting for chess.js (onReady runs it).
      setText('conv-status', loadFailed ? 'o jogo não carregou: recarregue a página'
        : 'VOLTANDO À PARTIDA COM ' + savedPeer(pr).toUpperCase() + '… carregando o jogo');
      setClass('conv-status', loadFailed ? 'status bad' : 'status ok blink');
      return;
    }
    if (!mp) return;
    // F3: what the opening is hiding (three.js, then the pieces).
    let ld = '';
    if (loadFailed) ld = 'o 3D não carregou: recarregue a página';
    else if (!ns.ready) ld = 'preparando o tabuleiro 3D…';
    else {
      const sst = setStat(mySet);
      ld = sst.state === 'ready' ? 'tabuleiro 3D pronto ✓' : sst.state === 'error' ? 'as peças não baixaram' : 'baixando as peças · ' + pctOf(sst) + '%';
    }
    setText('conv-load', ld);
    let msg, cls = 'status ok';
    const waited = ns.room.waitingForHost();
    const sv = mp.error === 'supabase' || mp.error === 'version' ? null : serverTrouble(); // F4
    toggle('conv-retry', !!sv);
    if (mp.error === 'supabase') { msg = 'SUPABASE NÃO CONFIGURADO — preencha src/config.js'; cls = 'status bad'; }
    else if (sv) { msg = sv; cls = 'status bad'; }
    else if (mp.error === 'version') { msg = 'versão diferente da do anfitrião: recarreguem a página nos dois celulares'; cls = 'status bad'; }
    else if (mp.full) { msg = 'sala ocupada por outro aparelho — tentando de novo…'; cls = 'status warn'; }
    else if (mp.error) { msg = 'sem conexão com o servidor: ' + mp.error; cls = 'status bad'; }
    else if (net.status !== 'joined') { msg = net.status === 'reconnecting' ? 'reconectando…' : 'conectando…'; cls = 'status warn blink'; }
    else if (waited > 8) { msg = 'ninguém respondeu nesta sala — o convite pode ter expirado'; cls = 'status warn'; }
    else { msg = 'chamando o anfitrião…'; cls = 'status ok blink'; }
    setText('conv-status', msg);
    setClass('conv-status', cls);
  }

  // F4: "servidor dormindo". ns.net.health (src/net.js probe()) after a few
  // sockets in a row that never opened: the text for SALA / CONVITE, or null
  // (connected, still trying, or a verdict that adds nothing: slow, unknown).
  const SLEEPING_TEXT = 'o servidor do jogo está dormindo (fica assim depois de dias sem uso). O Tiago precisa acordá-lo no painel do Supabase; depois recarregue.';
  function serverTrouble() {
    const n = ns.net;
    const h = n && n.health;
    if (!h || n.status === 'joined') return null;
    if (h.state === 'sleeping') return SLEEPING_TEXT;
    if (h.state === 'offline') return 'sem conexão com a internet: confira o Wi-Fi ou os dados móveis do aparelho.';
    if (h.state === 'network') return 'o servidor do jogo respondeu, mas a conexão com ele não abre neste aparelho: sem conexão com a internet? (rede instável ou bloqueada)';
    return null;
  }

  function serverRetry() {
    const n = ns.net;
    log('TENTAR DE NOVO (servidor: ' + (n.health ? n.health.state : '-') + ')');
    try { if (typeof n.retry === 'function') n.retry(); } catch (e) { console.error(e); }
    update();
  }

  function updateConectado(mp, net) {
    const peerName = mp.peer ? mp.peer.name : '?';
    setText('c-code', mp.code);
    setText('c-me', mp.name);
    setText('c-me-role', 'VOCÊ · ' + (mp.role === 'host' ? 'ANFITRIÃO' : 'CONVIDADO'));
    setText('c-peer', peerName);
    setText('c-peer-role', mp.role === 'host' ? 'CONVIDADO' : 'ANFITRIÃO');
    const s = net.stats;
    setText('c-rtt', s.rtt == null ? '' : Math.round(s.rtt) + ' ms');
    const sil = net.peerSilence();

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
    const online = !!mp.peer && !mp.peerLeft && !mp.lost;
    setClass('c-dot', !online ? 'dot bad' : (net.status !== 'joined' || sil > 4) ? 'dot warn' : 'dot');

    // F3: the 3D preview and the ceremony.
    lobbyScene();
    maybeAssemble();

    const st = mst();
    const reg = SR();
    const locked = !!(st && st.meReady);

    // Carousels.
    const setList = listOf(reg, FB_SETS);
    const boardList = listOf(BR(), FB_BOARDS);
    toggle('c-set', !!reg);
    toggle('c-board', !!BR());
    setText('c-set-name', nameOf(setList, mySet));
    const ss = setStat(mySet);
    // PRONTO with a set still missing (the partner switched sets after my
    // PRONTO): say so here, or the start is held with no visible reason.
    const need = neededSets();
    const setsOk = setsReady(need);
    const needBad = need.find(id => setStat(id).state === 'error');
    let sub = subText(ss);
    let subBad = ss.state === 'error', subWarn = ss.state === 'loading';
    if (locked && !setsOk) {
      sub = needBad ? 'peças do outro não baixaram' : 'baixando peças do outro · ' + loadedPct(need) + '%';
      subBad = !!needBad; subWarn = !needBad;
    } else if (locked) sub = 'cancele o PRONTO para trocar';
    else if (needBad && needBad !== mySet) { sub = 'as peças do outro não baixaram'; subBad = true; }
    setText('c-set-sub', sub);
    setClass('c-set-sub', 'car-sub' + (subBad ? ' bad' : subWarn ? ' warn' : ''));
    $('c-set').classList.toggle('locked', locked);
    setText('c-board-name', nameOf(boardList, myBoard));
    const bs = boardStat(myBoard);
    setText('c-board-sub', subText(bs));
    setClass('c-board-sub', 'car-sub' + (bs.state === 'error' ? ' bad' : bs.state === 'loading' ? ' warn' : ''));
    $('c-mix-dele').setAttribute('aria-checked', String(mix === 'dele'));
    $('c-mix-meu').setAttribute('aria-checked', String(mix === 'meu'));
    $('c-mix-dele').disabled = locked;
    $('c-mix-meu').disabled = locked;
    toggle('b-vib', devMode);
    // F4b: EFEITO 3D chip (same state as the game's ⋯).
    const tiltSt = tiltNow();
    watchTilt(tiltSt);
    updateTiltChip(tiltSt);

    // PRONTO (F1). Disabled while the 3D (three.js + chess.js) still loads:
    // a game can't start without ns.Chess, and the board must be there. F3:
    // and while a set this phone needs (mine, and the partner's unless "tudo
    // no meu set") is still downloading. A set that failed makes it a retry
    // button (the carousel's retry only covers my own set).
    const btn = $('b-ready');
    let label, cls = 'btn big', disabled = false;
    if (loadFailed || viewState === 'failed') {
      label = '3D NÃO CARREGOU · RECARREGAR';
    } else if (!ns.ready || viewState === 'loading') {
      label = 'carregando 3D…';
      disabled = true;
    } else if (st && st.meReady) {
      label = 'PRONTO ✓ · CANCELAR'; // cancelling always works
    } else if (!setsOk) {
      label = needBad ? 'TENTAR BAIXAR DE NOVO' : 'carregando peças ' + loadedPct(need) + '%…';
      disabled = !needBad;
    } else {
      label = 'PRONTO';
      cls = 'btn primary big';
      disabled = !online || !st;
    }
    setText('b-ready', label);
    setClass('b-ready', cls);
    if (btn.disabled !== disabled) btn.disabled = disabled;

    // The partner: "escolhendo · CLÁSSICO", "carregando 70%", "✓ PRONTO".
    let peerMsg = '', peerCls = 'status';
    if (online && st) {
      const p = mp.peer;
      if (st.peerReady && typeof p.ld === 'number' && p.ld < 100) { peerMsg = peerName + ' ✓ PRONTO · carregando peças ' + p.ld + '%'; peerCls = 'status warn'; }
      else if (st.peerReady) { peerMsg = peerName + ' ✓ PRONTO'; peerCls = 'status ok'; }
      else if (typeof p.ld === 'number' && p.ld < 100) { peerMsg = peerName + ' · carregando ' + p.ld + '%'; peerCls = 'status warn'; }
      else {
        peerMsg = peerName + ' · escolhendo' + (p.set ? ' · ' + nameOf(setList, p.set) : '');
        peerCls = 'status warn';
      }
      if (st.peerReady !== lastPeerReady) {
        if (st.peerReady && lastPeerReady === false) sound('ready', mySet);
        lastPeerReady = st.peerReady;
      }
    }
    setText('c-peer-ready', peerMsg);
    setClass('c-peer-ready', peerCls);

    // Last game of this room, if any (the next one swaps the colors).
    const last = st && st.result && st.names ? resultLine(st) + ' · próxima: cores trocadas' : '';
    setText('c-last', last ? 'última partida: ' + last : '');
    toggle('c-last', !!last);
    fitLastLine(!!last);

    // The CSS opening over the board area while there is no 3D yet (or the
    // ceremony waits a moment for the chosen set).
    let intro = '';
    if (viewState === 'failed' || loadFailed) intro = '';
    else if (!ns.ready || viewState !== 'ok') intro = 'conectado com ' + peerName + ' · preparando o tabuleiro 3D…';
    else if (assembleWaiting()) intro = 'conectado com ' + peerName + ' · peças ' + pctOf(setStat(mySet)) + '%';
    toggle('c-intro', !!intro);
    if (intro) setText('c-intro-msg', intro);
    document.body.classList.toggle('lobby-wait', !!intro);

    // The panel may change height (last-game line): keep the board between the bars.
    // F4b: the top bar too (the EFEITO 3D chip takes 2 lines while reduced
    // motion holds it off; without this the view kept the old top inset).
    const ph = Math.round($('c-panel').getBoundingClientRect().height);
    const th = $('c-top').offsetHeight;
    if (ph !== lobbyPanelH || th !== lobbyTopH) { lobbyPanelH = ph; lobbyTopH = th; setInsetsNow(); }
  }

  // F4b: the "última partida" line only where the board keeps its band
  // between the bars (camera.js FIT.BAND_MIN = 0.4 of the height; under it the
  // view drops the insets and the board slides under the bars). Measured, not
  // a fixed max-height: it depends on the names, the chip's lines and the
  // compact layout (<= 760 px). Hidden by a class (.nofit); the cost of the
  // line is measured when it is hidden, so it comes back when it fits again.
  const LAST_BAND = 0.405;   // BAND_MIN plus a little for the rounding of the insets
  let lastNoFit = false, lastCost = 0;
  function lobbyBand() {
    const H = $('board').clientHeight || window.innerHeight;
    const t = $('c-top'), p = $('c-panel');
    return { H, band: H - (t.offsetTop + t.offsetHeight) - (H - p.offsetTop) };
  }
  function fitLastLine(want) {
    const el = $('c-last');
    if (!want) { if (lastNoFit) { lastNoFit = false; el.classList.remove('nofit'); } return; }
    const { H, band } = lobbyBand();
    if (!H) return;
    if (!lastNoFit) {
      if (!el.offsetHeight || band >= H * LAST_BAND) return;   // fits (or the CSS hides it)
      el.classList.add('nofit');
      lastNoFit = true;
      lastCost = lobbyBand().band - band;
    } else if (band - lastCost >= H * LAST_BAND) {
      el.classList.remove('nofit');
      lastNoFit = false;
    }
  }

  function readyClick() {
    if (loadFailed || viewState === 'failed') { log('RECARREGAR (3D não carregou)'); location.reload(); return; }
    const st = mst();
    if (!st || !ns.ready) return;
    const want = !st.meReady;
    if (want && !setsReady(neededSets())) {
      // PEÇAS NÃO BAIXARAM · TENTAR DE NOVO
      const bad = neededSets().filter(id => setStat(id).state === 'error');
      if (bad.length) { log('PRONTO: tentar baixar de novo ' + bad.join(', ')); bad.forEach(id => retryLoad('set', id)); }
      return;
    }
    const ok = ns.match.setReady(want);
    log((want ? 'PRONTO' : 'PRONTO cancelado') + (ok ? '' : ' (recusado: sem parceiro)'));
    if (ok) sound(want ? 'ready' : 'ui', mySet);
    update();
  }

  // -- Lobby (F3): sets, boards, the 3D preview, the connection ceremony --------
  // ns.sets / ns.boards (src/sets/registry.js, published by src/bridge.js):
  // list, status(id) {state, pct}, load(id) (idempotent, retried after an
  // error), get(id) (only once loaded). The view: setSets({w, b}),
  // setBoard(def), playAssembly({ms}), onFx(fn), playCheck/playMate.
  // Choices are remembered on this phone ('xadrez-set', 'xadrez-tabuleiro',
  // 'xadrez-mix'); the set goes to the partner in the lobby, the board and the
  // mix never leave the phone.

  const SET_KEY = 'set';             // localStorage keys (ns.store adds 'xadrez-')
  const BOARD_KEY = 'tabuleiro';
  const MIX_KEY = 'mix';
  const DEFAULT_SET = 'classico';
  const FALLBACK_SET = 'brinquedo';  // procedural: ready at once, shown while another set downloads
  const DEFAULT_BOARD = 'madeira';
  const FB_SETS = [{ id: 'classico', name: 'CLÁSSICO' }, { id: 'brinquedo', name: 'BRINQUEDO' }];
  const FB_BOARDS = [{ id: 'madeira', name: 'MADEIRA' }, { id: 'marmore', name: 'MÁRMORE' }];
  const ASSEMBLY_MS = 2200;          // contract: <= 2500
  const ASSEMBLY_WAIT_MS = 4000;     // the ceremony waits this long at most for the chosen set
  const ASSEMBLY_LATE_MS = 15000;    // a 3D that mounts later than this after the pairing skips it
  const devMode = new URLSearchParams(location.search).has('dev');

  function SR() { const r = ns.sets; return r && typeof r.load === 'function' && typeof r.status === 'function' ? r : null; }
  function BR() { const r = ns.boards; return r && typeof r.load === 'function' && typeof r.status === 'function' ? r : null; }
  function listOf(reg, fb) { return reg && Array.isArray(reg.list) && reg.list.length ? reg.list : fb; }
  function nameOf(list, id) { const x = list.find(i => i.id === id); return x ? x.name : String(id || '?').toUpperCase(); }
  function knownSet(id) { return !!id && listOf(SR(), FB_SETS).some(x => x.id === id); }
  // F5: a manifest entry with dev: true (a pipeline-sets pilot) is left out of
  // the set carousel unless the page has ?dev. It stays a known set (a peer
  // that picked it is still shown with its pieces).
  function pickable(list) {
    const r = SR();
    if (devMode || !r || typeof r.info !== 'function') return list;
    return list.filter(x => { const d = r.info(x.id); return !(d && d.dev); });
  }
  function uniq(a) { return a.filter((x, i) => x && a.indexOf(x) === i); }

  function pref(key, list, def) {
    const v = ns.store.get(key, def);
    return list.some(x => x.id === v) ? v : def;
  }
  let mySet = pref(SET_KEY, FB_SETS, DEFAULT_SET);
  let myBoard = pref(BOARD_KEY, FB_BOARDS, DEFAULT_BOARD);
  let mix = ns.store.get(MIX_KEY, 'dele') === 'meu' ? 'meu' : 'dele';

  function statOf(reg, id) {
    if (!reg) return { state: 'ready', pct: 100 }; // no registry (old bridge): nothing to wait for
    try { return reg.status(id) || { state: 'idle', pct: 0 }; } catch (e) { return { state: 'error', pct: 0, error: String(e) }; }
  }
  function setStat(id) { return statOf(SR(), id); }
  function boardStat(id) { return statOf(BR(), id); }
  function pctOf(st) { return st.state === 'ready' ? 100 : Math.max(0, Math.min(99, Math.round(st.pct || 0))); }
  function subText(st) {
    if (st.state === 'loading') return 'carregando ' + pctOf(st) + '%';
    if (st.state === 'error') return 'não baixou · toque para tentar de novo';
    return '';
  }

  // A failed download is retried by a tap (retryLoad) or by itself every
  // LOAD_RETRY_MS while something still asks for it (syncLook every tick):
  // a 4G drop during the download must not leave a PRONTO held forever.
  // An id this page doesn't list (a newer partner's set) is tried once.
  const LOAD_RETRY_MS = 10000;
  const loadErrAt = Object.create(null); // kind+id -> performance.now() of the last failure
  function loadFrom(reg, kind, id) {
    if (!reg || !id) return;
    const st = statOf(reg, id);
    if (st.state === 'ready' || st.state === 'loading') return;
    const errAt = loadErrAt[kind + id];
    if (st.state === 'error' && errAt != null) {
      if (!listOf(reg, []).some(x => x.id === id)) return;
      if (performance.now() - errAt < LOAD_RETRY_MS) return;
    }
    const t0 = performance.now();
    let p;
    try { p = reg.load(id); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(() => {
      log(kind + ' ' + id + ' carregado em ' + Math.round(performance.now() - t0) + ' ms');
      soon();
    }, (err) => {
      loadErrAt[kind + id] = performance.now();
      log(kind + ' ' + id + ' falhou: ' + ((err && err.message) || err));
      soon();
    });
  }
  function loadSet(id) { loadFrom(SR(), 'set', id); }
  function loadBoard(id) { loadFrom(BR(), 'tabuleiro', id); }
  function retryLoad(kind, id) {
    delete loadErrAt[kind + id];
    if (kind === 'set') loadSet(id); else loadBoard(id);
    update();
  }

  // COMEÇAR / ENTRAR / CONTINUAR: the downloads start hidden behind the
  // pairing (the chosen set and the Clássico, the default; the chosen board).
  // Before src/bridge.js has loaded there is no registry yet: onReady repeats.
  let preloadWanted = false;
  function preload(why) {
    if (!preloadWanted) log('downloads dos sets começam (' + why + ')');
    preloadWanted = true;
    for (const id of uniq([mySet, DEFAULT_SET, FALLBACK_SET])) loadSet(id);
    for (const id of uniq([myBoard, DEFAULT_BOARD])) loadBoard(id);
  }

  let soonTimer = null;
  function soon() {
    if (soonTimer) return;
    soonTimer = setTimeout(() => { soonTimer = null; update(); }, 60);
  }

  // The sets this phone needs for the next game: mine, and the partner's
  // unless "tudo no meu set" (a set id this page doesn't know shows as mine).
  function neededSets() {
    const mp = room();
    const ps = mp && mp.peer && !mp.peerLeft ? mp.peer.set : null;
    const out = [mySet];
    if (mix === 'dele' && knownSet(ps) && ps !== mySet) out.push(ps);
    return out;
  }
  function setsReady(ids) { return !SR() || ids.every(id => setStat(id).state === 'ready'); }
  function loadedPct(ids) {
    if (!ns.ready) return 0;
    if (!SR()) return 100;
    return Math.min.apply(null, ids.map(id => pctOf(setStat(id))));
  }

  // Host: the start waits for this phone's sets and the partner's (its ld).
  function startGate() {
    const mp = room();
    if (!mp || !SR()) return true;
    if (!setsReady(neededSets())) return false;
    const ld = mp.peer ? mp.peer.ld : null;
    return !(typeof ld === 'number' && ld < 100);
  }

  // Lobby info for the partner, every update (room.js sends only changes).
  function pushLobbyInfo() {
    const r = ns.room;
    if (!r || typeof r.setLobbyInfo !== 'function' || !room()) return;
    r.setLobbyInfo({ set: mySet, ld: loadedPct(neededSets()) });
  }

  // Which set each color shows now. Game: the game's sets (st.sets, fixed by
  // the host), or both in my own set with "tudo no meu set". Lobby: mine on
  // my side, the partner's choice opposite. Missing sets are loaded; until
  // then the other color's set, or the Brinquedo, stands in.
  function wantedLook() {
    const st = mst();
    if (screen === 'jogo' && st && st.sets && st.myColor) {
      const mine = st.sets[st.myColor];
      return mix === 'meu' ? { w: mine, b: mine, near: st.myColor } : { w: st.sets.w, b: st.sets.b, near: st.myColor };
    }
    const mp = room();
    const ps = mp && mp.peer && !mp.peerLeft && knownSet(mp.peer.set) ? mp.peer.set : null;
    const far = mix === 'meu' || !ps ? mySet : ps;
    const near = lobbyColor();
    return near === 'w' ? { w: mySet, b: far, near } : { w: far, b: mySet, near };
  }

  function shownSet(reg, want, alt) {
    for (const id of [want, alt, FALLBACK_SET]) {
      if (!id) continue;
      try { if (reg.get(id)) return id; } catch (e) { /* not loaded */ }
    }
    return null;
  }

  let lookSets = '';   // "w/b" set ids on the view now
  let lookBoard = '';  // board id on the view now
  function syncLook() {
    const v = V();
    if (!v || viewState !== 'ok' || (screen !== 'jogo' && screen !== 'conectado')) return;
    const reg = SR();
    if (reg && typeof v.setSets === 'function' && !(animating > 0) && !assembling) {
      const want = wantedLook();
      loadSet(want.w);
      loadSet(want.b);
      const near = want.near;
      const far = other(near);
      const ids = {};
      ids[near] = shownSet(reg, want[near], null);
      ids[far] = shownSet(reg, want[far], ids[near]);
      const key = ids.w && ids.b ? ids.w + '/' + ids.b : '';
      if (key && key !== lookSets) {
        lookSets = key;
        try {
          v.setSets({ w: reg.get(ids.w), b: reg.get(ids.b) });
          log('vista: peças ' + key + (ids.w !== want.w || ids.b !== want.b ? ' (no lugar de ' + want.w + '/' + want.b + ', baixando)' : ''));
        } catch (e) { console.error(e); log('setSets falhou: ' + e.message); }
      }
    }
    const br = BR();
    if (br && typeof v.setBoard === 'function' && !assembling) {
      loadBoard(myBoard);
      const id = shownSet(br, myBoard, DEFAULT_BOARD);
      if (id && id !== lookBoard) {
        lookBoard = id;
        try { v.setBoard(br.get(id)); log('vista: tabuleiro ' + id); } catch (e) { console.error(e); log('setBoard falhou: ' + e.message); }
      }
    }
  }

  // The set the pieces of `color` show (sounds the UI plays itself: turn, check after a resync).
  function setOfColor(color) {
    const ids = lookSets.split('/');
    return (color === 'b' ? ids[1] : ids[0]) || mySet;
  }

  // Lobby camera side: the color I will probably play next (colors swap
  // after each game; before the first one: white).
  function lobbyColor() {
    const st = mst();
    return st && st.gid && st.myColor ? other(st.myColor) : 'w';
  }

  let initialCache = null;
  function initialPieces() {
    if (initialCache) return initialCache;
    try { initialCache = ns.rules.create().pieces(); } catch (e) { return null; }
    return initialCache;
  }

  // The lobby scene, once per visit: start position, no highlights, my side.
  let lobbyShown = false;
  let lobbyPanelH = 0;
  let lobbyTopH = 0;
  let lastPeerReady = null;
  function lobbyScene() {
    const v = V();
    if (lobbyShown || !v || viewState !== 'ok' || screen !== 'conectado') return;
    const pcs = initialPieces();
    if (!pcs) return;
    lobbyShown = true;
    v.setOrientation(lobbyColor());
    sel = null;
    targets = [];
    promo = null;
    hl = { lastMove: null, check: null };
    pushHighlights();
    setPos(pcs);
    syncLook();
    setInsetsNow();
  }

  function cycle(kind, dir) {
    const st = mst();
    if (kind === 'set') {
      if (st && st.meReady) { flash('CANCELE O PRONTO PARA TROCAR AS PEÇAS'); return; }
      const list = pickable(listOf(SR(), FB_SETS));
      const i = Math.max(0, list.findIndex(x => x.id === mySet));
      mySet = list[(i + dir + list.length) % list.length].id;
      ns.store.set(SET_KEY, mySet);
      loadSet(mySet);
      log('SET → ' + mySet);
      sound('ui', mySet);
    } else {
      const list = listOf(BR(), FB_BOARDS);
      const i = Math.max(0, list.findIndex(x => x.id === myBoard));
      myBoard = list[(i + dir + list.length) % list.length].id;
      ns.store.set(BOARD_KEY, myBoard);
      loadBoard(myBoard);
      log('TABULEIRO → ' + myBoard);
      sound('ui', mySet);
    }
    const mid = $(kind === 'set' ? 'c-set' : 'c-board').querySelector('.car-mid');
    mid.classList.remove('swap');
    void mid.offsetWidth;
    mid.classList.add('swap');
    pushLobbyInfo(); // the partner sees the new set at once
    update();
  }

  function setMix(m) {
    const st = mst();
    if (st && st.meReady) return;
    if (m !== 'meu' && m !== 'dele') return;
    if (m !== mix) { mix = m; ns.store.set(MIX_KEY, m); log('peças do outro → ' + (m === 'meu' ? 'tudo no meu set' : 'no set dele')); sound('ui', mySet); }
    update();
  }

  // -- Connection ceremony (part 2): view3d.playAssembly -------------------------
  // Due on the first lobby entry of each pairing (this room object and this
  // partner id): a rematch, a reconnection or a page that resumed straight
  // into the game don't repeat it. Both phones enter the lobby on the same
  // message (welcome / hello), so both start within ~one latency. It never
  // holds anything: PRONTO works during it, a tap anywhere skips it, and a
  // view without playAssembly just skips it.
  let assembleFor = null;   // { mp, peer } of the pairing it was due for
  let assembleDue = false;
  let assembleSince = 0;
  let assembling = false;
  let assembleSeq = 0;
  let assembleCount = 0;

  function notePairing(where) {
    const mp = room();
    if (!mp || !mp.peer) return;
    if (assembleFor && assembleFor.mp === mp && assembleFor.peer === mp.peer.id) return;
    assembleFor = { mp, peer: mp.peer.id };
    assembleDue = where === 'conectado';
    assembleSince = performance.now();
  }

  // The chosen set is still downloading and the ceremony waits for it a bit.
  function assembleWaiting() {
    return assembleDue && viewState === 'ok' && !!SR() && !SR().get(mySet) &&
      performance.now() - assembleSince < ASSEMBLY_WAIT_MS;
  }

  function maybeAssemble() {
    if (!assembleDue || screen !== 'conectado') return;
    const st = mst();
    const v = V();
    if (st && st.phase === 'playing') { assembleDue = false; return; }
    if (performance.now() - assembleSince > ASSEMBLY_LATE_MS) { assembleDue = false; log('cerimônia pulada (o 3D chegou tarde)'); return; }
    if (!v || viewState !== 'ok' || !lobbyShown || assembleWaiting()) return;
    if (typeof v.playAssembly !== 'function') { assembleDue = false; log('cerimônia: vista sem playAssembly'); return; }
    // F4: no wait for view3d.prewarmAll() here. The view warms in idle time
    // and, if the ceremony comes cold, warms only what it shows before its
    // first frame; waiting for the whole prewarm (cap 1.5 s) made the two
    // phones start up to ~2.8 s apart on the PC (F3 asks <= 2.5 s).
    assembleDue = false;
    syncLook(); // the sets that will assemble
    assembling = true;
    assembleCount++;
    const seq = ++assembleSeq;
    const t0 = performance.now();
    log('cerimônia: montando o tabuleiro');
    let p;
    try { p = Promise.resolve(v.playAssembly({ ms: ASSEMBLY_MS })); } catch (e) { p = Promise.reject(e); }
    const done = (how) => {
      if (seq !== assembleSeq || !assembling) return;
      assembling = false;
      log('cerimônia: ' + how + ' em ' + Math.round(performance.now() - t0) + ' ms');
      update();
    };
    p.then(() => done('fim'), (e) => { console.error(e); done('erro'); });
    setTimeout(() => done('tempo esgotado'), ASSEMBLY_MS + 2500); // never stuck "assembling"
  }

  // -- Sound and vibration (F3) ----------------------------------------------------
  // view3d.onFx gives the instant of each event in the animation; ns.audio
  // plays the set's voice. Vibration: short on capture, check, mate and at
  // the end of the ceremony (Android; the iPhone doesn't vibrate).

  const FX_MAX = 40;
  let fxLog = [];

  function sound(name, setId) {
    const a = ns.audio;
    if (!a || typeof a.play !== 'function') return false;
    try { return !!a.play(name, setId); } catch (e) { console.error(e); return false; }
  }
  // Game vibrations (capture, check, mate, the opponent's move...): only with
  // VIBRAÇÃO on (AJUSTES). The ?dev VIBRAR test ignores it.
  function buzz(pattern) {
    if (!prefs.vib) return false;
    try { return ns.native.vibrate(pattern); } catch (e) { return false; }
  }
  function fxSet(e) {
    const s = e && e.set;
    return typeof s === 'string' ? s : (s && typeof s.id === 'string' ? s.id : null);
  }

  function onFx(e) {
    if (!e || typeof e.type !== 'string') return;
    const set = fxSet(e);
    fxLog.push({ t: Math.round(performance.now()), type: e.type, set, square: e.square || null, color: e.color || null });
    if (fxLog.length > FX_MAX) fxLog.splice(0, fxLog.length - FX_MAX);
    switch (e.type) {
      case 'land': sound('land', set); break;
      case 'capture': sound('capture', set); buzz(35); break;
      case 'check': sound('check', set); buzz([30, 60, 30]); break;
      case 'mate': sound('mate', set); buzz([50, 90, 180]); break;
      case 'assemble': sound('assemble', set || mySet); break;
      case 'assembled': buzz(40); break;
      default: break; // 'lift': silent
    }
  }

  // -- AJUSTES (F4) ------------------------------------------------------------------
  // One panel (#ajustes) opened from the menu, the lobby and the game's ⋯.
  // Remembered on this phone (ns.store, 'xadrez-' prefix): 'anim'
  // (normal|rapida -> view3d.setSpeed 1 / 0.5), 'movimento' (sistema|ligado
  // -> view3d.setReducedMotion null / true, plus html.rm for the CSS
  // animations), 'vibracao' (1|0, buzz()); the sound is ns.audio's own
  // setting ('xadrez-som', audio.mute). Applied at boot (the view's part once
  // src/bridge.js has loaded, again after mount) and on every change.

  const ANIM_KEY = 'anim';
  const RM_KEY = 'movimento';
  const VIB_KEY = 'vibracao';
  const prefs = {
    anim: ns.store.get(ANIM_KEY, 'normal') === 'rapida' ? 'rapida' : 'normal',
    rm: ns.store.get(RM_KEY, 'sistema') === 'ligado' ? 'ligado' : 'sistema',
    vib: ns.store.get(VIB_KEY, '1') !== '0'
  };
  let ajOpen = false;
  let viewPrefsNote = '';  // what the view accepted (diagnostics)

  function systemReduced() {
    try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  function reducedNow() { return prefs.rm === 'ligado' || systemReduced(); }

  // Vibration row only where it can vibrate: the APK, or a browser with
  // navigator.vibrate (Android Chrome; never the iPhone).
  function canVibrate() {
    return !!(ns.native && (ns.native.inApp || ns.native.available)) || typeof navigator.vibrate === 'function';
  }

  function applyPrefs() {
    document.documentElement.classList.toggle('rm', prefs.rm === 'ligado');
    const v = V();
    if (!v) return;
    const notes = [];
    try {
      if (typeof v.setSpeed === 'function') { v.setSpeed(prefs.anim === 'rapida' ? 0.5 : 1); notes.push('velocidade ' + (prefs.anim === 'rapida' ? '0,5' : '1')); }
      else notes.push('vista sem setSpeed');
    } catch (e) { console.error(e); }
    try {
      if (typeof v.setReducedMotion === 'function') { v.setReducedMotion(prefs.rm === 'ligado' ? true : null); notes.push('mov. reduzido ' + (prefs.rm === 'ligado' ? 'ligado' : 'do sistema')); }
      else notes.push('vista sem setReducedMotion');
    } catch (e) { console.error(e); }
    viewPrefsNote = notes.join(' · ');
  }

  function openSettings() {
    if (!ajOpen) { log('AJUSTES aberto'); dprNote = ''; }
    ajOpen = true;
    sheetOpen = false;
    toggle('ajustes', true);
    renderSettings();
    update();
  }

  function closeSettings() {
    ajOpen = false;
    toggle('ajustes', false);
    update();
  }

  function renderSettings() {
    const a = ns.audio;
    const cur = { anim: prefs.anim, movimento: prefs.rm, som: a && !a.muted ? '1' : '0', vibracao: prefs.vib ? '1' : '0' };
    document.querySelectorAll('#ajustes [data-aj]').forEach((b) => {
      b.setAttribute('aria-checked', String(cur[b.dataset.aj] === b.dataset.v));
      if (b.dataset.aj === 'som') b.disabled = !a;
    });
    toggle('aj-vib', canVibrate());
    setText('aj-rm-sub', prefs.rm === 'sistema'
      ? 'no aparelho agora: ' + (systemReduced() ? 'ligado' : 'desligado')
      : 'animações viram um deslize curto; sem pulos nem confete');
    setText('aj-ver', 'v' + ns.config.VERSION);
    renderDprRow();
  }

  // F4b: QUALIDADE GRÁFICA: AUTOMÁTICA + REDEFINIR (view3d.resetDpr: forget
  // the level this phone remembered and adapt again from the top). The
  // current resolution comes from view3d.getDprInfo() when the view has it:
  // {dpr, cap, saved, mode: 'auto'|'fixo', device, phase}.
  let dprNote = '';  // "redefinida" right after the tap

  function fmtX(n) {
    return typeof n === 'number' && isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') + '×' : '?';
  }

  function dprInfo() {
    const v = V();
    try { return v && typeof v.getDprInfo === 'function' ? v.getDprInfo() : null; } catch (e) { return null; }
  }

  function renderDprRow() {
    const v = V();
    const canReset = !!(v && typeof v.resetDpr === 'function');
    const info = dprInfo();
    const fixed = !!(info && info.mode === 'fixo');
    setText('aj-dpr-mode', fixed ? 'FIXA' : 'AUTOMÁTICA');
    const btn = $('aj-dpr-reset');
    if (btn.disabled !== !canReset) btn.disabled = !canReset;
    let sub = '';
    if (!ns.ready) sub = 'o 3D ainda está carregando';
    else if (!canReset) sub = 'esta versão do 3D não ajusta a qualidade';
    else if (info) {
      sub = 'agora: ' + fmtX(info.dpr) + ' (tela ' + fmtX(info.device) + ')';
      if (fixed) sub += ' · fixada pelo endereço';
      else if (typeof info.saved === 'number' && isFinite(info.saved) && info.saved > 0) sub += ' · lembrada: ' + fmtX(info.saved);
    } else {
      try { if (typeof v.getDpr === 'function') sub = 'agora: ' + fmtX(v.getDpr()); } catch (e) { /* ignore */ }
    }
    if (dprNote) sub = dprNote + (sub ? ' · ' + sub : '');
    setText('aj-dpr-sub', sub);
  }

  function dprResetClick() {
    const v = V();
    if (!v || typeof v.resetDpr !== 'function') return;
    let info = null;
    try { info = v.resetDpr(); } catch (e) { console.error(e); }
    if (!info) info = dprInfo();
    log('AJUSTES: qualidade gráfica redefinida' + (info ? ' (dpr ' + info.dpr + ', teto ' + info.cap + ')' : ''));
    dprNote = 'redefinida';
    sound('ui', mySet);
    renderSettings();
  }

  function settingClick(key, val) {
    if (key === 'anim') {
      prefs.anim = val === 'rapida' ? 'rapida' : 'normal';
      ns.store.set(ANIM_KEY, prefs.anim);
    } else if (key === 'movimento') {
      prefs.rm = val === 'ligado' ? 'ligado' : 'sistema';
      ns.store.set(RM_KEY, prefs.rm);
    } else if (key === 'vibracao') {
      prefs.vib = val !== '0';
      ns.store.set(VIB_KEY, prefs.vib ? '1' : '0');
      if (prefs.vib) buzz(40); // feedback, inside the tap
    } else if (key === 'som') {
      const a = ns.audio;
      if (!a) return;
      a.unlock(); // inside the tap
      a.mute(val === '0');
      if (!a.muted) sound('ui', mySet);
    } else return;
    applyPrefs();
    if (key !== 'som') {
      log('AJUSTES: ' + key + ' → ' + val + (viewPrefsNote ? ' (' + viewPrefsNote + ')' : ''));
      sound('ui', mySet);
    }
    renderSettings();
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
    agreement: 'EMPATE COMBINADO',
    abandoned: 'SEM RESULTADO'
  };
  const LOAD_TIMEOUT_MS = 12000; // no 'xadrez-ready' by then: "recarregue"
  const LOST_LEAVE_AFTER = 20;   // s before SAIR shows on the connection-lost overlay
  const PENDING_SHOW_AFTER = 1500; // ms: "enviando…" only when the ack is late
  const ABANDON_AFTER = 600;     // s lost before ENCERRAR SEM RESULTADO (plano.md: 10 min)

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
  let pulseOn = false;       // view3d.playTurnPulse running (taps end it, never wait for it)
  let pulseSeq = 0;
  let startPulseGid = null;  // game whose start pulse (white) waits for the JOGO screen
  let startPulseTimer = null;
  let viewPreset = 'padrao'; // last preset reported by the view (VISÃO button)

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
    if (r.reason === 'abandoned') return 'ENCERRADA SEM RESULTADO';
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
    runPendingResume();
    if (viewState !== 'loading' || !ns.view3d) return;
    const v = ns.view3d;
    v.setVisible(screen === 'jogo' || screen === 'conectado');
    v.onTap(onBoardTap);
    // F3: sounds/vibration at the instant of each animation event.
    if (typeof v.onFx === 'function') { try { v.onFx(onFx); } catch (e) { console.error(e); } }
    // F3: the procedural set and board are always there (stand-ins while a
    // download runs); the rest starts if COMEÇAR/ENTRAR already asked for it.
    loadSet(FALLBACK_SET);
    loadBoard(DEFAULT_BOARD);
    if (preloadWanted || room()) preload('3D carregado');
    if (SR() && typeof SR().onChange === 'function') { try { SR().onChange(soon); } catch (e) { console.error(e); } }
    if (BR() && typeof BR().onChange === 'function') { try { BR().onChange(soon); } catch (e) { console.error(e); } }
    if (typeof v.onViewChange === 'function') v.onViewChange(onViewChange);
    applyPrefs(); // F4: AJUSTES (speed, reduced motion) before anything animates
    try { if (typeof v.getPreset === 'function' && PRESET_NAME[v.getPreset()]) viewPreset = v.getPreset(); } catch (e) { /* default */ }
    mountAligned(() => v.mount($('board')).then(() => {
      viewState = 'ok';
      applyPrefs(); // again: a view may only take them once mounted
      log('vista 3D montada' + (viewPrefsNote ? ' (' + viewPrefsNote + ')' : ''));
      if (screen === 'jogo') { setInsetsNow(); applyView(); }
      if (screen === 'conectado') { lobbyShown = false; setInsetsNow(); }
      update();
    }, (err) => {
      viewState = 'failed';
      viewErr = String((err && err.message) || err);
      log('vista 3D falhou: ' + viewErr);
      showLoadError('o 3D não abriu neste aparelho (' + viewErr + ')');
      update();
    }));
    update();
  }

  // F4c: the view's mount is one long main-thread task (WebGL context,
  // environment map, first fit: 1.3-2.1 s on the headless bench at CPU 4x,
  // when COMEÇAR came before the 3D had loaded). On the host's SALA in the
  // app that is the longest freeze left (the prewarm there is gentle, see
  // view3d warmGentle), and the app drops the NFC invite 3 s after the last
  // setInvite (re-sent about once a second by the tick). So there the mount
  // waits, at most MOUNT_ALIGN_MAX_MS, for the tick that has just re-sent the
  // invite, and runs right after it: the freeze starts with the whole 3 s
  // ahead instead of up to 0.9 s less. (Verification: under load the mount
  // measured 1.6-4.6 s, so view3d now also splits it in steps there, each
  // one timed against the invite the same way; this wait covers the first.)
  const MOUNT_ALIGN_MAX_MS = 1500;
  let mountWait = null;   // {fn, since}
  function nfcInviteUp() { return !!(ns.native && ns.native.available && inviteUrl()); }
  function mountAligned(fn) {
    if (!nfcInviteUp()) { fn(); return; }
    mountWait = { fn, since: performance.now() };
    log('vista 3D: montagem espera o próximo reenvio do convite NFC');
  }
  function mountAlignCheck() {
    if (!mountWait) return;
    const li = ns.native && ns.native.lastInvite;
    const fresh = !!(li && li.at && Date.now() - li.at < 150);
    if (nfcInviteUp() && !fresh && performance.now() - mountWait.since < MOUNT_ALIGN_MAX_MS) return;
    const fn = mountWait.fn;
    mountWait = null;
    setTimeout(fn, 0);   // after this tick: the setInvite it just sent is out
  }

  // F2: the resume asked before chess.js loaded. Re-read the save (it may
  // have expired or been replaced meanwhile) and only resume the same game,
  // from the screen it was asked on.
  function runPendingResume() {
    const p = pendingResume;
    if (!p) return;
    pendingResume = null;
    const s = savedGame();
    const where = p.role === 'guest' ? 'convite' : 'menu';
    if (!s || s.gid !== p.gid || s.role !== p.role || screen !== where) {
      log('retomada pendente cancelada');
      if (screen === 'menu') updateMenu(true);
      update();
      return;
    }
    resumeGame(s);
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
    if (!v || (screen !== 'jogo' && screen !== 'conectado')) return;
    const H = $('board').clientHeight || window.innerHeight;
    const lobby = screen === 'conectado'; // F3: the lobby's bars
    let top, bottom;
    if (lobby) {
      // Layout boxes, not getBoundingClientRect: the panel slides in with a
      // CSS transform (lpanel-in, 420 ms), and a measure taken mid-slide (at
      // show() and +300 ms) framed the board ~140 px too low, with the
      // player's own back rank hidden behind the panel until the next resize.
      const t = $('c-top'), p = $('c-panel');
      top = t.offsetTop + t.offsetHeight;
      bottom = H - p.offsetTop;
    } else {
      // F4: plus the captured-pieces strips (fixed height, even when empty).
      top = $('g-top').getBoundingClientRect().bottom + ($('g-cap-peer').offsetHeight || 0);
      bottom = H - $('g-bottom').getBoundingClientRect().top + ($('g-cap-me').offsetHeight || 0);
    }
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

  // F4c: the history lists only the games this phone played (src/history.js
  // mark()): the game id, the room, my colour and the names, from its start.
  function markGame() {
    const h = ns.history;
    const st = mst();
    if (!h || typeof h.mark !== 'function' || !st || !st.gid) return;
    const mp = room();
    try {
      h.mark(st.gid, { room: mp ? mp.code : null, color: st.myColor,
        white_name: st.names ? st.names.w : null, black_name: st.names ? st.names.b : null });
    } catch (err) { console.error(err); }
  }

  function onMatchStart(e) {
    markGame();
    sheetOpen = false;
    closeDlg();
    if (assembling && V()) V().skipAnimation(); // F3: the game starts over the ceremony
    applyView();
    if (resumingNow) {
      // match.resume(): the saved game is back, not a new one (no "VOCÊ
      // JOGA DE", no start pulse: the overlay says where we are).
      log('partida restaurada: eu de ' + colorName(e.myColor).toLowerCase());
      startPulseGid = null;
      pendingStartToast = null;
      update();
      return;
    }
    log('partida começou: eu de ' + colorName(e.myColor).toLowerCase());
    if (histOpen) closeHist(); // the partner's PRONTO started it while the history was open
    if (ajOpen) closeSettings();
    // White moves first: the turn pulse plays once the board is on screen.
    const st = mst();
    startPulseGid = e.myColor === 'w' && st ? st.gid : null;
    if (screen === 'jogo') { toast('VOCÊ JOGA DE ' + colorName(e.myColor)); scheduleStartPulse(); }
    else pendingStartToast = 'VOCÊ JOGA DE ' + colorName(e.myColor);
    update();
  }

  // -- Turn pulse (SUA VEZ on the board) ------------------------------------------
  // view3d.playTurnPulse(myColor): a wave of light over my pieces. Fired when
  // the turn becomes mine: after the opponent's move animation lands, and at
  // the start of a game as white. Never after 'sync' (a resync is not news).

  function canPulse() {
    const v = V();
    const st = mst();
    return !!(v && typeof v.playTurnPulse === 'function' && screen === 'jogo' && viewState === 'ok' && !document.hidden &&
      st && st.phase === 'playing' && !st.result && st.game && st.game.turn() === st.myColor &&
      !promo && !sheetOpen && !dlgOpen() && !histOpen && !ajOpen && !lostShown);
  }

  function firePulse() {
    if (!canPulse()) return false;
    const v = V();
    const seq = ++pulseSeq;
    pulseOn = true;
    sound('turn', setOfColor(mst().myColor)); // F3: discreet
    const done = () => { if (seq === pulseSeq) pulseOn = false; };
    try { Promise.resolve(v.playTurnPulse(mst().myColor)).then(done, done); } catch (e) { console.error(e); done(); }
    return true;
  }

  // Start of the game as white: a beat after the JOGO screen shows (the bars
  // settle and the "VOCÊ JOGA DE" toast appears first).
  function scheduleStartPulse() {
    if (!startPulseGid || screen !== 'jogo') return;
    clearTimeout(startPulseTimer);
    startPulseTimer = setTimeout(() => {
      const st = mst();
      const gid = startPulseGid;
      startPulseGid = null;
      if (st && st.gid === gid && st.game && st.game.ply() === 0) firePulse();
    }, 450);
  }

  // -- VISÃO (camera presets) ---------------------------------------------------------
  // The view owns the camera, the gestures and the remembered view
  // (localStorage 'xadrez-view'); this button only cycles the presets and
  // shows the current one (view3d.onViewChange).

  const PRESETS = ['padrao', 'cima', 'baixa'];
  const PRESET_NAME = { padrao: 'PADRÃO', cima: 'DE CIMA', baixa: 'BAIXA' };

  function hasPresets() {
    const v = V();
    return !!(v && typeof v.setPreset === 'function');
  }

  function onViewChange(s) {
    if (s && PRESET_NAME[s.preset]) viewPreset = s.preset;
    if (screen === 'jogo') setText('g-view-name', PRESET_NAME[viewPreset]);
  }

  function viewClick() {
    const v = V();
    if (!v || typeof v.setPreset !== 'function') return;
    // Our own record, not v.getPreset(): that one reads the rig, which keeps
    // the OLD preset until the transition's first frame (two quick taps, or a
    // WebView that stalls rAF, stuck the button on DE CIMA). viewPreset is
    // kept by onViewChange and by this click.
    const cur = viewPreset;
    const next = PRESETS[(PRESETS.indexOf(cur) + 1) % PRESETS.length];
    v.setPreset(next, true);
    viewPreset = next;
    setText('g-view-name', PRESET_NAME[next]);
    log('VISÃO → ' + PRESET_NAME[next]);
  }

  // -- Gesture hint (first game on this device, once) --------------------------------

  const HINT_KEY = 'xadrez-hint-gestos';
  const HINT_MS = 6000;
  let hintTimer = null;
  let hintOn = false;
  let hintDone = false; // this page load (also when localStorage is unavailable)

  function isTouch() {
    return (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  }

  function maybeGestureHint(force) {
    if (hintOn || (!force && hintDone) || !hasPresets()) return;
    if (!force) {
      if (!isTouch()) return;
      let seen = null;
      try { seen = localStorage.getItem(HINT_KEY); } catch (e) { seen = null; }
      if (seen) { hintDone = true; return; }
    }
    hintDone = true;
    try { localStorage.setItem(HINT_KEY, String(Date.now())); } catch (e) { /* once per load then */ }
    clearTimeout(hintTimer);
    // After the "VOCÊ JOGA DE" toast has had a moment.
    hintTimer = setTimeout(showGestureHint, 900);
  }

  function showGestureHint() {
    if (screen !== 'jogo') return;
    const el = $('g-hint');
    // Just above the bottom bar, whatever its height (safe area, two-line button).
    const bar = $('g-bottom').getBoundingClientRect();
    const H = window.innerHeight || document.documentElement.clientHeight;
    if (bar.height) el.style.bottom = Math.round(H - bar.top + 12) + 'px';
    toggle('g-hint', true);
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    hintOn = true;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(hideGestureHint, HINT_MS);
    log('dica de gestos mostrada');
  }

  function hideGestureHint() {
    clearTimeout(hintTimer);
    if (!hintOn) return;
    hintOn = false;
    $('g-hint').classList.remove('on');
    toggle('g-hint', false);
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
    if (e.by === 'peer') buzz(30);
    // F3: check / mate, read now (the game may move on before the animation
    // lands). The king in check is the side to move after this move.
    const g = st && st.game;
    let res = null;
    try { res = g ? g.result() : null; } catch (err) { res = null; }
    const mate = !!(info.check && res && res.reason === 'mate');
    const kingSq = info.check && g ? g.kingSquare(other(info.color)) : null;
    const v = V();
    if (v) {
      const gen = posGen;
      const t0 = performance.now();
      animating++;
      Promise.resolve(v.animateMove(info)).then((ok) => {
        // false without a setPos since = the view could not play it (no piece
        // on `from`): put it back in line with the game.
        if (ok === false && gen === posGen) {
          animating = Math.max(0, animating - 1);
          log('vista fora de sincronia: reposicionando');
          setPos();
          update();
          return;
        }
        // The opponent's move landed and nothing repositioned the board since
        // (a sync would have): now it is my turn on the board too.
        const after = () => {
          if (e.by === 'peer' && gen === posGen && animating === 0) firePulse();
          update();
        };
        // Check / mate on the board (both phones). If a tap skipped this move,
        // the king's reaction is skipped too: it goes straight to its final
        // pose (a mated king lies down, same as a skip during playMate) and
        // view3d fires only its 'check' / 'mate' event (sound + vibration),
        // so the end card comes at once and the board looks the same either way.
        if (kingSq && gen === posGen) {
          const p = playKing(mate, kingSq, info.color); // counts in `animating` itself
          if (skipAt >= t0) { try { v.skipAnimation(); } catch (err) { console.error(err); } }
          animating = Math.max(0, animating - 1);
          p.then(after);
        } else {
          animating = Math.max(0, animating - 1);
          if (kingSq) sound(mate ? 'mate' : 'check', setOfColor(other(info.color)));
          after();
        }
      }, (err) => {
        animating = Math.max(0, animating - 1);
        console.error(err);
        setPos();
        update();
      });
    }
    update();
  }

  // view3d.playCheck(kingSquare) / playMate(kingSquare, winnerColor): the
  // king's own reaction, in the style of its set. Counted in `animating`
  // (taps skip it, the end card waits for the mate). A view without them, or
  // one that never resolves, doesn't hold anything (sound only / watchdog).
  const KING_WATCHDOG_MS = { check: 3000, mate: 6000 };
  let skipAt = -1; // performance.now() of the last tap that skipped an animation

  function playKing(mate, sq, winner) {
    const v = V();
    const fn = v && (mate ? v.playMate : v.playCheck);
    if (typeof fn !== 'function') return Promise.resolve();
    animating++;
    let p;
    try { p = Promise.resolve(mate ? v.playMate(sq, winner) : v.playCheck(sq)); } catch (err) { console.error(err); p = Promise.resolve(); }
    let ended = false;
    return new Promise((resolve) => {
      const end = () => {
        if (ended) return;
        ended = true;
        animating = Math.max(0, animating - 1);
        resolve();
      };
      p.then(end, (err) => { console.error(err); end(); });
      setTimeout(end, mate ? KING_WATCHDOG_MS.mate : KING_WATCHDOG_MS.check);
    });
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
    markGame();
    sheetOpen = false;
    promo = null;
    resumeWait = null;
    // Head-to-head on the end card: after the host's ns.history.record (same
    // 'end', maybe after this handler) and again once the host's upload had
    // time to land (the guest reads the server).
    endScoreSoon(400);
    endScoreSoon(4000);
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

  // view3d.onTap: { square, pieceSquare, client }. pieceSquare = the piece the
  // ray hit (what the eye sees: at 39° a tall piece covers the foot of the one
  // behind); square = the square under the finger on the board plane; client
  // = the tap in CSS px.
  //
  // F1b, "ALVO PRIMEIRO" (bugs C1/C2 of the phone test): with a piece
  // selected, the legal targets are resolved in SCREEN space first. Each
  // target's centre is projected (view3d.projectSquare) and a tap within
  // max(28 px, 0.6 x the square's size on screen) of one plays it (closest
  // wins), before any piece the ray hit. The far rank at 39° has squares of
  // ~38x22 px, half hidden behind the pawn that is about to promote: a tap
  // there used to hit the pawn and re-select it.
  function onBoardTap(t) {
    if (screen !== 'jogo') { lastTap = { ignored: 'fora da partida' }; return; } // lobby: the ceremony skips on pointerdown
    noteBoardTouch(t);
    if (promo || sheetOpen || dlgOpen() || histOpen || ajOpen) { lastTap = { ignored: 'tela/diálogo' }; return; }
    const v = V();
    if (animating > 0 && v) { v.skipAnimation(); skipAt = performance.now(); lastTap = { ignored: 'animação pulada' }; return; }
    // The turn pulse never holds a tap back: it just ends.
    if (pulseOn && v) v.skipAnimation();
    if (!ns.match || !ns.match.canPlay()) { if (sel) clearSel(); lastTap = { ignored: 'não é a sua vez' }; return; }
    const r = resolveTap(t);
    noteTap(t, r);
    switch (r.kind) {
      case 'promo': openPromo(r.from, r.to); break;
      case 'move': doPlay(r.from + r.to); break;
      case 'select': select(r.sq); break;
      case 'clear': clearSel(); break;
      default: break;
    }
  }

  // GHOST CLICK (F1b end-to-end test, the main cause of bug C2). A board tap
  // is handled on pointerup; the phone then sends the compatibility click of
  // that SAME touch, hit-tested AFTER the tap was handled. When the tap opened
  // the promotion picker, that click landed on the picker's backdrop, which
  // closes it and clears the selection: the picker flashed for one frame and
  // the promotion "never registered", however precise the tap (measured in
  // headless Chrome with real touch input: pointerup board -> click #g-promo).
  // Any click that belongs to a board touch but reaches something else (the
  // picker, the end-of-game card) is swallowed here, before its handlers. A
  // click on the board itself goes on (Android full screen uses it).
  const GHOST_MS = 600;
  const GHOST_PX = 48;  // generous: Chrome may move a click a little (touch adjustment)
  let ghost = null; // {t, x, y}: the last board tap

  function noteBoardTouch(t) {
    const c = t && t.client;
    ghost = c && isFinite(c.x) && isFinite(c.y) ? { t: performance.now(), x: c.x, y: c.y } : null;
  }

  function onGhostClick(e) {
    if (!ghost || performance.now() - ghost.t > GHOST_MS) return;
    if (e.target === $('board')) return;
    if (Math.hypot(e.clientX - ghost.x, e.clientY - ghost.y) > GHOST_PX) return;
    ghost = null;
    e.preventDefault();
    e.stopImmediatePropagation();
    ghostCount++;
    tapLog.push(stamp() + ' clique fantasma do toque no tabuleiro engolido (' + ((e.target && e.target.id) || (e.target && e.target.tagName) || '?') + ')');
    if (tapLog.length > TAPS_MAX) tapLog.splice(0, tapLog.length - TAPS_MAX);
  }
  let ghostCount = 0;

  const TAP_REACH_MIN_PX = 28;  // a target this close to the finger always wins...
  const TAP_REACH_FRAC = 0.6;   // ...or 0.6 x the square's size on screen, if bigger
  const OWN_WINS_WHEN_CLOSER = true; // see resolveTap: an own piece closer to the finger beats a target

  // Square centre on screen ({x, y, w, h}, CSS px) or null (old view, off screen).
  function projected(sq) {
    const v = V();
    if (!v || typeof v.projectSquare !== 'function') return null;
    let p = null;
    try { p = v.projectSquare(sq); } catch (e) { p = null; }
    return p && isFinite(p.x) && isFinite(p.y) ? p : null;
  }

  // Size of a square on screen: geometric mean of its projected width and
  // height (at 39° a far square is ~38x22; using the width alone would reach
  // past the next square's centre once zoomed in).
  function reachOf(p) {
    const size = Math.sqrt(Math.max(0, p.w || 0) * Math.max(0, p.h || 0));
    return Math.max(TAP_REACH_MIN_PX, TAP_REACH_FRAC * size);
  }

  // Closest candidate ({sq, ...}) whose projected centre is within reach of
  // the finger, with its distance; null if none.
  function nearestOnScreen(client, cands) {
    if (!client || !cands.length) return null;
    let best = null;
    for (const c of cands) {
      const p = projected(c.sq);
      if (!p) continue;
      const d = Math.hypot(client.x - p.x, client.y - p.y);
      if (d <= reachOf(p) && (!best || d < best.d)) best = { c, d };
    }
    return best;
  }

  // Targets of the selected piece as tap candidates. Castling by the rook: a
  // tap on the own rook stands for the king's castle target on that side.
  function targetCands(g) {
    const out = targets.map(t => ({ sq: t.to, dest: t }));
    for (const t of targets) {
      if (!t.castle) continue;
      const rookSq = (t.to[0] === 'g' ? 'h' : 'a') + t.to[1];
      if (g.castleTargetFromRookTap(sel, rookSq) === t.to) out.push({ sq: rookSq, dest: t });
    }
    return out;
  }

  // Tap -> what it means: {kind: 'move'|'promo'|'select'|'clear'|'none', ...}.
  function resolveTap(t) {
    const g = mst().game;
    // The F1b view already puts its own screen-space target in `square`
    // (square = target || plane square). The UI decides here, so a square
    // that is only the view's target is not "the square under the finger".
    const square = (t && t.square && !(t.target && t.square === t.target) ? t.square : null);
    const pieceSquare = (t && t.pieceSquare) || null;
    const c = t && t.client;
    const client = c && isFinite(c.x) && isFinite(c.y) ? { x: c.x, y: c.y } : null;
    if (sel) {
      const cands = targetCands(g);
      // 1) Screen space: the target closest to the finger, within reach.
      //    Exception: the finger is even closer to the centre of an own piece
      //    it is on: the selected one (deselect) or another movable one the
      //    ray hit (select it). Squares are only ~23-30 px apart on screen,
      //    less than the 28 px reach, so without this a tap meant to deselect
      //    a piece on a far rank played its move one square ahead, and with
      //    Ng1 selected a tap on the f2 pawn's body (ray AND plane on f2)
      //    played Nf3 (both measured on 420x745). The promotion square right
      //    behind the pawn (C2) still wins: its visible strip is above the
      //    pawn, closer to the target's centre than to the pawn's.
      let near = nearestOnScreen(client, cands);
      if (near && OWN_WINS_WHEN_CLOSER) {
        const candSq = new Set(cands.map(x => x.sq));
        const mine = [sel];
        if (pieceSquare && pieceSquare !== sel && !candSq.has(pieceSquare) && ownAt(pieceSquare) &&
            g.legalTargets(pieceSquare).length) mine.push(pieceSquare);
        for (const s of mine) {
          const ps = projected(s);
          if (ps && Math.hypot(client.x - ps.x, client.y - ps.y) < near.d) { near = null; break; }
        }
      }
      let hit = near ? near.c : null;
      let via = near ? 'tela ' + Math.round(near.d) + 'px' : '';
      // 2) The finger is on a target square on the board plane (big squares
      //    when zoomed in), then the ray hit a piece standing on a target
      //    (a capture: a tall victim covers the squares behind it). Also the
      //    only path when the view has no projectSquare.
      if (!hit) {
        const find = (s) => (s ? cands.find(x => x.sq === s) || null : null);
        hit = find(square);
        if (hit) via = 'casa';
        else if ((hit = find(pieceSquare))) via = 'peça';
      }
      if (hit) return { kind: hit.dest.promotion ? 'promo' : 'move', from: sel, to: hit.dest.to, via };
      // 3) Not a target: another own piece, or deselect.
      const s = pickOwn(pieceSquare, square, client);
      if (s && s !== sel) return { kind: 'select', sq: s };
      return { kind: 'clear' };
    }
    const s = pickOwn(pieceSquare, square, client);
    return s ? { kind: 'select', sq: s } : { kind: 'none' };
  }

  // Which own piece a tap selects. The piece the ray hit wins if it can move.
  // If not (or the ray hit nothing of mine): the own piece on the square
  // under the finger, if it can move (at 39° the e1 king covers most of the
  // e2 pawn, and a tap on "e2" that lands on the king means the pawn); then
  // the own movable piece whose projected square is closest to the finger,
  // within reach. Last resort: whatever own piece was hit.
  function pickOwn(pieceSquare, square, client) {
    const st = mst();
    const g = st.game;
    const movable = (s) => g.legalTargets(s).length > 0;
    const a = ownAt(pieceSquare) ? pieceSquare : null;
    const b = ownAt(square) && square !== a ? square : null;
    if (a && movable(a)) return a;
    if (b && movable(b)) return b;
    if (client) {
      const own = g.pieces()
        .filter(p => p.color === st.myColor && p.square !== a && movable(p.square))
        .map(p => ({ sq: p.square }));
      const near = nearestOnScreen(client, own);
      if (near) return near.c.sq;
    }
    return a || b;
  }

  // Last taps for the diagnostics panel / COPIAR LOG (not the main log: a
  // game has ~100 taps and they would push the connection lines out).
  const TAPS_MAX = 30;
  let tapLog = [];
  let lastTap = null;

  function noteTap(t, r) {
    const c = t && t.client;
    lastTap = { square: (t && t.square) || null, pieceSquare: (t && t.pieceSquare) || null,
      client: c ? { x: Math.round(c.x), y: Math.round(c.y) } : null, result: r };
    let what;
    switch (r.kind) {
      case 'move': case 'promo': what = (r.kind === 'promo' ? 'promoção ' : 'lance ') + r.from + r.to + ' (' + r.via + ')'; break;
      case 'select': what = 'seleciona ' + r.sq; break;
      case 'clear': what = 'desmarca'; break;
      default: what = 'nada';
    }
    tapLog.push(stamp() + ' (' + (c ? Math.round(c.x) + ',' + Math.round(c.y) : '?') + ') casa ' +
      (lastTap.square || '-') + ' peça ' + (lastTap.pieceSquare || '-') + (sel ? ' sel ' + sel : '') + ' → ' + what);
    if (tapLog.length > TAPS_MAX) tapLog.splice(0, tapLog.length - TAPS_MAX);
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
  // F4b: the one routine for the game's ⋯ (#m-tilt) and the lobby chip
  // (#c-tilt). The message goes where it can be seen: the game's toast, or
  // the lobby's flash line.
  function tiltClick() {
    const tilt = ns.view3d && ns.view3d.tilt;
    const s = tilt ? tilt.state() : null;
    if (tilt) { if (s.listening || s.status === 'pedindo permissão') tilt.disable(); else tilt.enable(); }
    if (!tilt) return;
    const now = tilt.state();
    log('EFEITO 3D → ' + now.status + ' (permissão ' + now.permission + ')' +
      (now.blocked ? ' · bloqueado: ' + now.blocked : '') + (screen === 'conectado' ? ' [lobby]' : ''));
    sheetOpen = false;
    if (now.listening && now.blocked === 'reduced') notice('MOVIMENTO REDUZIDO: EFEITO 3D DESLIGADO');
    else if (now.listening) notice('EFEITO 3D LIGADO');
    else if (now.status === 'desligado') notice('EFEITO 3D DESLIGADO');
    update();
  }

  // A short message on the screen that is up: the game's toast or the
  // lobby's flash line (#g-toast is inside the JOGO screen).
  function notice(text) {
    if (screen === 'conectado') flash(text); else toast(text);
  }

  // The gyroscope state, or null (3D not loaded, or an older view).
  function tiltNow() {
    try {
      const t = ns.ready && ns.view3d ? ns.view3d.tilt : null;
      return t && typeof t.state === 'function' ? t.state() : null;
    } catch (e) { return null; }
  }

  function tiltLabel(s) {
    if (!s) return 'EFEITO 3D';
    // F4b: reduced motion holds the parallax off (tilt.js getState().blocked).
    if (s.blocked === 'reduced') return 'EFEITO 3D: DESLIGADO (MOVIMENTO REDUZIDO)';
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
    if (s.status === 'negado') notice('EFEITO 3D NEGADO: NO IPHONE, FECHE E ABRA O SAFARI PARA PEDIR DE NOVO');
    else if (s.status === 'sem sensor') notice('O GIROSCÓPIO NÃO MANDOU DADOS');
    else if (s.status === 'erro na permissão') notice('ERRO AO PEDIR O GIROSCÓPIO');
    else if (s.status === 'sem API') notice('ESTE NAVEGADOR NÃO TEM GIROSCÓPIO');
    // F4b: the outcomes that only come after the click (the permission
    // prompt answered; reduced motion holding it off).
    else if (s.status === 'movimento reduzido') notice('MOVIMENTO REDUZIDO: EFEITO 3D DESLIGADO');
    else if (prev === 'pedindo permissão' && s.listening) notice('EFEITO 3D LIGADO');
  }

  // F4b: the lobby chip (Jornada 4): "EFEITO 3D: LIGADO / DESLIGADO", and
  // "DESLIGADO (movimento reduzido)" while reduced motion holds it off.
  function chipText(s) {
    if (!s) return ['EFEITO 3D', ''];
    if (s.blocked === 'reduced') return ['EFEITO 3D: DESLIGADO', '(movimento reduzido)'];
    if (s.listening) return [s.status === 'sem sensor' ? 'EFEITO 3D: SEM SENSOR' : 'EFEITO 3D: LIGADO', ''];
    switch (s.status) {
      case 'pedindo permissão': return ['EFEITO 3D: PEDINDO…', ''];
      case 'negado': return ['EFEITO 3D: NEGADO', ''];
      case 'sem API': return ['EFEITO 3D: SEM GIROSCÓPIO', ''];
      case 'erro na permissão': return ['EFEITO 3D: ERRO', ''];
      default: return ['EFEITO 3D: DESLIGADO', ''];
    }
  }

  function updateTiltChip(s) {
    const [t, sub] = chipText(s);
    setText('c-tilt-t', t);
    setText('c-tilt-s', sub);
    toggle('c-tilt-s', !!sub);
    const on = !!(s && s.listening && !s.blocked && s.status !== 'sem sensor');
    setClass('c-tilt', 'chip' + (on ? ' on' : s && (s.blocked || s.status === 'negado' || s.status === 'sem sensor') ? ' warn' : ''));
    const btn = $('c-tilt');
    if (btn.disabled !== !s) btn.disabled = !s;
    // Pressed = what the chip shows (a choice held off by reduced motion
    // reads DESLIGADO, so it is not "pressed" for a screen reader either).
    const pressed = String(!!(s && s.listening && !s.blocked));
    if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed);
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
    updateCaptures(st);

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
    setText('g-turn-text', turn);
    setClass('g-turn', turnCls);

    // VISÃO: only with a view that has presets.
    toggle('g-view', hasPresets());
    setText('g-view-name', PRESET_NAME[viewPreset]);

    let note = '';
    if (playing && st.drawOffer && st.drawOffer.from === 'me') note = 'empate oferecido…';
    else if (playing && g.inCheck() && g.turn() === peer) note = 'XEQUE!';
    setText('g-peer-note', note);

    // Menu ⋯
    const tiltState = tiltNow();
    watchTilt(tiltState);
    toggle('g-sheet', sheetOpen);
    if (sheetOpen) {
      const canOffer = playing && ns.match.canOfferDraw();
      $('m-draw').disabled = !canOffer;
      $('m-resign').disabled = !playing;
      $('m-tilt').disabled = !tiltState;
      setText('m-tilt', tiltLabel(tiltState));
      // F4b: not while reduced motion holds the effect off (the label says
      // DESLIGADO; recentring would do nothing and the sheet got taller).
      toggle('m-recal', !!(tiltState && tiltState.listening && !tiltState.blocked));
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
    // F4c: the end card sits over the bottom bar; the bar's text used to show
    // under its lower edge (styles.css hides the bar meanwhile).
    document.body.classList.toggle('g-ended', ended && animating === 0);
    if (ended) {
      setText('e-title', REASON_TEXT[st.result.reason] || st.result.reason);
      setText('e-msg', winnerText(st));
      if (endScoreGid !== st.gid) { endScoreGid = st.gid; toggle('e-score', false); endScoreSoon(0); }
      setClass('e-msg', 'status ' + (!st.result.winner ? 'warn' : st.result.winner === my ? 'ok' : 'bad'));
    }

    // Connection lost during the game: board dimmed behind, SAIR only later,
    // ENCERRAR SEM RESULTADO after 10 min. F2: while a resume waits for the
    // partner, the same overlay says "VOLTANDO À PARTIDA COM <nome>…"; the
    // host also shows the room's QR again (and keeps the NFC invite alive).
    let lt = '', lm = '', leaveNow = false, waiting = false, invite = false;
    if (st.phase === 'playing') {
      const peerBack = !!(mp.peer && !mp.peerLeft && !mp.lost && !mp.displaced && net.status === 'joined');
      if (resumeWait && peerBack) resumeWait = null; // 'resumed' may come a bit later (or never, old match.js)
      const host = mp.role === 'host';
      const serverDown = net.status !== 'joined';
      if (mp.displaced) {
        lt = 'OUTRO APARELHO ENTROU';
        lm = 'alguém ocupou o seu lugar nesta sala';
        leaveNow = true;
      } else if (resumeWait) {
        const rn = resumeWait.name;
        waiting = true;
        lt = 'VOLTANDO À PARTIDA COM ' + rn.toUpperCase() + '…';
        if (mp.error === 'supabase') lm = 'SUPABASE NÃO CONFIGURADO — preencha src/config.js';
        else if (mp.error === 'version') lm = 'versão diferente da do outro celular: recarreguem a página nos dois';
        else if (serverDown) lm = 'conectando ao servidor…';
        else if (host) lm = 'esperando ' + rn + ' voltar · se a página dele fechou, encostem os celulares ou ele lê o QR';
        else if (mp.full) lm = 'a sala está com outro aparelho: tentando de novo…';
        else lm = 'chamando ' + rn + '… o jogo dele precisa estar aberto';
        invite = host;
      } else if (mp.role === 'guest' && mp.peerLeft) {
        lt = pName.toUpperCase() + ' SAIU';
        lm = 'o jogo foi fechado no outro celular · se ' + pName + ' voltar, a partida continua';
        leaveNow = true;
      } else if (!mp.peer || mp.peerLeft) {
        lt = 'CONEXÃO PERDIDA';
        lm = pName + ' saiu da página · esperando voltar…';
        invite = host;
      } else if (mp.lost) {
        lt = 'CONEXÃO PERDIDA';
        lm = serverDown
          ? 'sem conexão com o servidor: reconectando… · esperando ' + pName
          : 'esperando ' + pName + ' · sem resposta há ' + (sil === Infinity ? '?' : durText(sil));
        invite = host && !serverDown;
      }
    }
    if (lt && !lostSince) lostSince = performance.now();
    if (!lt) lostSince = 0;
    lostShown = !!lt;
    invitingInGame = !!lt && invite;
    toggle('g-lost', !!lt);
    $('g-lost').classList.toggle('resuming', waiting);
    document.body.classList.toggle('g-lost', !!lt);
    if (lt) {
      const localSecs = (performance.now() - lostSince) / 1000;
      const secs = lostSecs(localSecs);
      setText('l-title', lt);
      setText('l-msg', lm + (secs >= 60 ? ' · ' + durText(secs) + ' sem conexão' : ''));
      const showLeave = leaveNow || secs >= LOST_LEAVE_AFTER;
      toggle('l-leave', showLeave);
      toggle('l-note', showLeave && !mp.displaced);
      toggle('l-abandon', !mp.displaced && secs >= ABANDON_AFTER && typeof ns.match.abandon === 'function');
      toggle('l-invite', invitingInGame);
      if (invitingInGame) drawLostQr(mp);
    }
  }

  // -- Captured pieces (F4) ------------------------------------------------------------
  // ns.match.material(moves): what each side captured + the material balance,
  // from the move list (so it is the same after a resume or an st). Mine go
  // above the bottom bar, the partner's under the top bar, as small chess
  // glyphs grouped by type (pawns first), the leader's strip ending in +N.
  // Redrawn when the ply changes, once the move's animation has landed (the
  // piece leaves the board, then shows up in the strip).

  const CAP_ORDER = ['p', 'n', 'b', 'r', 'q'];
  const CAP_GLYPH = { p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B' }; // filled glyphs, tinted by CSS
  const VS15 = '\uFE0E'; // text presentation: iOS draws U+265F as an emoji otherwise
  let capKey = '';
  let capInfo = null;

  function updateCaptures(st) {
    const g = st.game;
    const key = (st.gid || '') + ':' + g.ply() + ':' + st.myColor;
    if (key === capKey) return;
    if (animating > 0 && capKey.split(':')[0] === String(st.gid || '')) return; // after the landing
    capKey = key;
    let m = null;
    try { m = ns.match && typeof ns.match.material === 'function' ? ns.match.material(g.moves()) : null; } catch (e) { console.error(e); m = null; }
    capInfo = m;
    const my = st.myColor;
    const peer = other(my);
    const adv = m ? (my === 'w' ? m.adv : -m.adv) : 0;
    fillCap('g-cap-me', m ? m[my] : null, peer, adv > 0 ? adv : 0);
    fillCap('g-cap-peer', m ? m[peer] : null, my, adv < 0 ? -adv : 0);
  }

  // caps {p, n, b, r, q} captured by one player; `color` = the color of those
  // pieces (the other player's); plus = material lead to show (0 = none).
  function fillCap(id, caps, color, plus) {
    const el = $(id);
    el.textContent = '';
    el.className = 'gcap c' + color;
    const words = [];
    if (caps) {
      for (const t of CAP_ORDER) {
        const n = Math.max(0, Math.min(16, caps[t] | 0));
        if (!n) continue;
        const grp = document.createElement('span');
        grp.className = 'cg';
        for (let i = 0; i < n; i++) {
          const ic = document.createElement('i');
          ic.textContent = CAP_GLYPH[t] + VS15;
          grp.appendChild(ic);
        }
        el.appendChild(grp);
        words.push(n + ' ' + (n > 1 ? { p: 'peões', n: 'cavalos', b: 'bispos', r: 'torres', q: 'damas' } : { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama' })[t]);
      }
    }
    if (plus > 0) {
      const b = document.createElement('b');
      b.className = 'adv';
      b.textContent = '+' + plus;
      el.appendChild(b);
    }
    el.dataset.text = words.join(', ') + (plus > 0 ? ' (+' + plus + ')' : '');
  }

  // Seconds of connection lost: the larger of ns.match.lostFor() (on a
  // resumed page it counts from the resume, not from the real drop) and the
  // time this overlay has been up.
  function lostSecs(local) {
    let s = null;
    try { if (ns.match && typeof ns.match.lostFor === 'function') s = Number(ns.match.lostFor()); } catch (e) { s = null; }
    return s != null && isFinite(s) && s > 0 ? Math.max(s, local) : local;
  }

  function durText(secs) {
    if (!isFinite(secs)) return '?';
    if (secs < 60) return Math.floor(secs) + ' s';
    if (secs < 3600) return Math.floor(secs / 60) + ' min';
    return Math.floor(secs / 3600) + ' h ' + Math.floor((secs % 3600) / 60) + ' min';
  }

  function drawLostQr(mp) {
    const box = $('l-qr');
    if (box.dataset.url !== mp.url) {
      const c = ns.qr && ns.qr.bitmap(mp.url, 6);
      box.textContent = '';
      if (c) box.appendChild(c);
      else box.textContent = 'QR indisponível';
      box.dataset.url = mp.url;
    }
    const nfc = ns.native.available ? ns.native.nfcState() : null;
    setText('l-qrhint', (nfc === 'on' ? 'encoste os celulares ou leia o QR' : 'o outro celular lê o QR') + ' · sala ' + mp.code);
  }

  // ENCERRAR SEM RESULTADO (10 min lost): reason 'abandoned', no winner, goes
  // to the history like any other end.
  function abandonAsk() {
    askConfirm({
      title: 'ENCERRAR SEM RESULTADO?',
      msg: 'a partida com ' + peerNameNow() + ' termina sem vencedor e fica assim no histórico. Não dá para desfazer.',
      yes: 'ENCERRAR',
      onYes() {
        let ok = false;
        try { ok = !!ns.match.abandon(); } catch (e) { console.error(e); }
        log('ENCERRAR SEM RESULTADO' + (ok ? '' : ' (recusado)'));
        if (!ok) toast('AINDA NÃO DÁ PARA ENCERRAR');
        update();
      }
    });
  }

  // -- HISTÓRICO (F2) ---------------------------------------------------------
  // ns.history (src/history.js): list({limit}) -> Promise of rows of the
  // table public.partidas (newest first; falls back to this device's cache +
  // its upload queue, queued rows marked pending), headToHead(a, b) ->
  // Promise {a, b, empates, total}, onChange(fn). Rows are plain data from
  // the network: only ever written with textContent.

  const REASON_PT = {
    mate: 'xeque-mate',
    stalemate: 'afogamento',
    insufficient: 'material insuficiente',
    threefold: 'três repetições',
    fifty: 'regra dos 50 lances',
    resign: 'desistência',
    agreement: 'empate combinado',
    abandoned: 'encerrada sem resultado'
  };
  const HIST_LIMIT = 30;
  const HIST_AUTO_GAP = 8000;   // ms: a history change reloads an open list at most this often
  let histOpen = false;
  let histSeq = 0;
  let histLoading = false;
  let histAt = 0;               // performance.now() of the last load
  let histChangeTimer = null;
  let lostShown = false;        // the connection-lost overlay is up (JOGO)
  let endScoreGid = null;       // game whose end card asked for the score
  let endScoreSeq = 0;
  let endScoreAt = 0;
  // onChange-driven refreshes, capped: a list()/headToHead() that rewrites
  // the cache may fire onChange again, and must not loop.
  const HIST_AUTO_MAX = 3;
  let histAutoN = 0;            // since the list was opened
  let endAutoGid = null;
  let endAutoN = 0;             // for the game on the end card

  function H() { return ns.history && typeof ns.history.list === 'function' ? ns.history : null; }

  // Upload the queue now (TENTAR DE NOVO); the tick also calls it (src/tick.js).
  function flushHistory() {
    const h = ns.history;
    if (!h || typeof h.flush !== 'function') return;
    try { const p = h.flush(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) { console.error(e); }
  }

  // The two names of the active room, [me, partner], or null (no room, or
  // the partner's name is still unknown).
  function roomPair() {
    const mp = room();
    if (!mp) return null;
    const st = mst();
    let me = mp.name;
    let peer = mp.peer && !mp.displaced ? mp.peer.name : null;
    if (st && st.gid && st.names && st.myColor) {
      me = st.names[st.myColor] || me;
      peer = st.names[other(st.myColor)] || peer;
    }
    return me && peer && peer !== '?' ? [me, peer] : null;
  }

  function scoreText(pair, r) {
    const A = pair[0].toUpperCase();
    const B = pair[1].toUpperCase();
    const n = (x) => (Number(x) > 0 ? Math.floor(Number(x)) : 0);
    if (!r || !n(r.total)) return A + ' 0 × 0 ' + B + ' · primeira partida';
    const e = n(r.empates);
    return A + ' ' + n(r.a) + ' × ' + n(r.b) + ' ' + B + (e ? ' · ' + e + (e === 1 ? ' empate' : ' empates') : '');
  }

  function headToHead(pair) {
    const h = H();
    if (!h || typeof h.headToHead !== 'function') return Promise.reject(new Error('sem placar'));
    return Promise.resolve().then(() => h.headToHead(pair[0], pair[1]));
  }

  function openHist() {
    if (!histOpen) { log('HISTÓRICO aberto'); histAutoN = 0; }
    histOpen = true;
    sheetOpen = false;
    toggle('hist', true);
    loadHist();
    update();
  }

  function closeHist() {
    histOpen = false;
    histSeq++; // late answers are ignored
    histLoading = false;
    toggle('hist', false);
    update();
  }

  function setHistStatus(text, cls) {
    $('h-status').textContent = text;
    $('h-status').className = 'hint small' + (cls ? ' ' + cls : '');
  }

  function loadHist() {
    const h = H();
    const seq = ++histSeq;
    histAt = performance.now();
    toggle('h-retry', false);
    if (!h) {
      $('h-list').textContent = '';
      toggle('h-score', false);
      setHistStatus('histórico indisponível nesta versão da página', 'warn');
      return;
    }
    histLoading = true;
    if (!$('h-list').children.length) setHistStatus('carregando…');

    const pair = roomPair();
    toggle('h-score', !!pair);
    if (pair) {
      const el = $('h-score');
      if (!el.dataset.pair || el.dataset.pair !== pair.join('\n')) {
        el.textContent = pair[0].toUpperCase() + ' × ' + pair[1].toUpperCase() + ' · …';
        el.dataset.pair = pair.join('\n');
      }
      headToHead(pair).then((r) => {
        if (seq !== histSeq) return;
        el.textContent = scoreText(pair, r);
        const sm = document.createElement('small');
        sm.textContent = 'placar do confronto';
        el.appendChild(sm);
      }, (err) => {
        if (seq !== histSeq) return;
        log('placar indisponível: ' + ((err && err.message) || err));
        toggle('h-score', false);
      });
    }

    Promise.resolve().then(() => h.list({ limit: HIST_LIMIT })).then((rows) => {
      if (seq !== histSeq) return;
      histLoading = false;
      histAt = performance.now();
      renderHist(Array.isArray(rows) ? rows : [], rows);
    }, (err) => {
      if (seq !== histSeq) return;
      histLoading = false;
      histAt = performance.now();
      const msg = String((err && err.message) || err || 'erro');
      log('histórico: erro ao ler (' + msg + ')');
      setHistStatus('não deu para ler o histórico (' + msg + ')', 'bad');
      toggle('h-retry', true);
    });
  }

  // The rows came from this device's cache, not from the server? history.js
  // may flag the array (offline / fromCache / source / error).
  function fromCache(rows) {
    return !!(rows && (rows.offline || rows.fromCache || rows.cached || rows.error ||
      (rows.source && rows.source !== 'server' && rows.source !== 'remote' && rows.source !== 'none')));
  }

  function isPending(r) {
    return !!(r && (r.pendente || r.pending || r._pendente || r._pending || r.status === 'pendente' || r.status === 'pending'));
  }

  function renderHist(rows, raw) {
    const list = $('h-list');
    list.textContent = '';
    const cache = fromCache(raw);
    const n = rows.length;
    // The server answered but has no table yet (supabase/partidas.sql not
    // run): say so instead of "no connection".
    const why = raw && typeof raw.error === 'string' && /não existe/.test(raw.error)
      ? 'o servidor ainda não tem a tabela do histórico' : 'sem conexão com o servidor';
    if (!n) {
      // F4c: the empty state (only this phone's games are listed now).
      setHistStatus(cache ? why : '', cache ? 'warn' : '');
      toggle('h-retry', cache);
      const li = document.createElement('li');
      li.className = 'hempty';
      const ico = div('hempty-ico', '\u265E');   // ♞
      ico.setAttribute('aria-hidden', 'true');
      li.appendChild(ico);
      li.appendChild(div('hempty-t', 'Nenhuma partida ainda'));
      li.appendChild(div('hempty-s', cache ? 'e nada guardado neste aparelho' : 'a primeira fica guardada aqui'));
      list.appendChild(li);
      return;
    }
    setHistStatus(cache
      ? why + ': mostrando o que está guardado neste aparelho'
      : (n === 1 ? 'a última partida' : 'as últimas ' + n + ' partidas'), cache ? 'warn' : '');
    toggle('h-retry', cache);
    const frag = document.createDocumentFragment();
    for (const x of rows) {
      const r = unwrapRow(x);
      if (r) frag.appendChild(histRow(r));
    }
    list.appendChild(frag);
  }

  // A queue item may wrap its row ({row|entry, ...}): flatten it, keeping
  // the pending mark.
  function unwrapRow(x) {
    if (!x || typeof x !== 'object') return null;
    const inner = x.row || x.entry;
    if (x.gid || !inner || typeof inner !== 'object') return x;
    return Object.assign({}, inner, { pendente: isPending(x) || isPending(inner) });
  }

  function div(cls, text) {
    const el = document.createElement('div');
    el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function shortDate(v) {
    const d = new Date(v);
    if (!v || isNaN(d.getTime())) return '';
    const p = (x) => String(x).padStart(2, '0');
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return (sameDay ? 'hoje' : p(d.getDate()) + '/' + p(d.getMonth() + 1) +
      (d.getFullYear() !== today.getFullYear() ? '/' + String(d.getFullYear()).slice(2) : '')) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function mmss(secs) {
    const s = Math.max(0, Math.round(Number(secs) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function histRow(r) {
    const li = document.createElement('li');
    li.className = 'hrow';
    const wn = String(r.white_name || '?');
    const bn = String(r.black_name || '?');

    const l1 = div('h1');
    l1.appendChild(div('hdate', shortDate(r.ended_at || r.started_at)));
    if (isPending(r)) {
      const tag = document.createElement('span');
      tag.className = 'hpend';
      tag.textContent = 'PENDENTE';
      tag.title = 'ainda não enviada ao servidor';
      l1.appendChild(tag);
    }
    li.appendChild(l1);

    const l2 = div('h2');
    l2.appendChild(document.createTextNode('Brancas '));
    const b1 = document.createElement('b'); b1.textContent = wn; l2.appendChild(b1);
    l2.appendChild(document.createTextNode(' × Pretas '));
    const b2 = document.createElement('b'); b2.textContent = bn; l2.appendChild(b2);
    li.appendChild(l2);

    // F4c: coloured from this phone's side (history.js marks my colour:
    // r.minha 'w' | 'b'); unknown side = neutral.
    const reason = REASON_PT[r.reason] || String(r.reason || '');
    const mine = r.minha === 'w' || r.minha === 'b' ? r.minha : null;
    let res, cls = 'h3';
    if (r.reason === 'abandoned') res = 'sem resultado';
    else if (r.winner === 'w' || r.winner === 'b') {
      res = 'venceu ' + (r.winner === 'w' ? wn + ' (brancas)' : bn + ' (pretas)');
      const k = !mine ? 'win-other' : r.winner === mine ? 'win' : 'loss';
      cls += ' ' + k;
      li.classList.add(k);
    } else { res = 'empate'; cls += ' draw'; if (mine) li.classList.add('draw'); }
    li.appendChild(div(cls, res + (reason && r.reason !== 'abandoned' ? ' · ' + reason : r.reason === 'abandoned' ? ' · conexão perdida' : '')));

    const plies = Math.max(0, Number(r.plies) || 0);
    const moves = Math.ceil(plies / 2);
    li.appendChild(div('h4', moves + (moves === 1 ? ' lance' : ' lances') + ' · ' + mmss(r.duration_s)));
    // F3: the sets of the game (white × black), when known.
    if (r.white_set && r.black_set) {
      const sl = listOf(SR(), FB_SETS);
      li.appendChild(div('hsets', 'peças: ' + nameOf(sl, String(r.white_set)).toLowerCase() + ' × ' + nameOf(sl, String(r.black_set)).toLowerCase()));
    }
    return li;
  }

  // ns.history.onChange: the queue or the cache changed (a game recorded, an
  // upload went through). Debounced; an open list / the end card reload at
  // most every HIST_AUTO_GAP, LATE rather than never (the upload that just
  // landed must show: skipping it left the host's end card without the game
  // it had just finished), and at most HIST_AUTO_MAX times.
  function onHistChange() {
    clearTimeout(histChangeTimer);
    histChangeTimer = setTimeout(() => {
      const now = performance.now();
      if (histOpen && histAutoN < HIST_AUTO_MAX) {
        histAutoN++;
        setTimeout(() => { if (histOpen && !histLoading) loadHist(); }, Math.max(0, HIST_AUTO_GAP - (now - histAt)));
      }
      const st = mst();
      if (screen === 'jogo' && st && st.phase === 'ended' && st.result) {
        if (endAutoGid !== st.gid) { endAutoGid = st.gid; endAutoN = 0; }
        if (endAutoN < HIST_AUTO_MAX) {
          endAutoN++;
          endScoreSoon(Math.max(0, HIST_AUTO_GAP - (now - endScoreAt)));
        }
      }
    }, 800);
  }

  // End card: "PLACAR · TI 3 × 1 OI · 1 empate".
  function endScoreSoon(ms) {
    setTimeout(refreshEndScore, ms || 0);
  }

  function refreshEndScore() {
    const st = mst();
    if (screen !== 'jogo' || !st || st.phase !== 'ended' || !st.result || !st.names || !st.myColor) return;
    const pair = [st.names[st.myColor], st.names[other(st.myColor)]];
    if (!pair[0] || !pair[1]) return;
    const gid = st.gid;
    const seq = ++endScoreSeq;
    endScoreAt = performance.now();
    headToHead(pair).then((r) => {
      const now = mst();
      if (seq !== endScoreSeq || !now || now.gid !== gid) return;
      setText('e-score', 'PLACAR · ' + scoreText(pair, r));
      toggle('e-score', true);
    }, () => {
      if (seq === endScoreSeq) toggle('e-score', false);
    });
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

  // F4: the 3D view's own pixel ratio (adaptive: 2 -> 1.5 -> 1.25).
  function renderDpr() {
    const v = V();
    try { return v && typeof v.getDpr === 'function' ? ' (3D ' + v.getDpr() + ')' : ''; } catch (e) { return ''; }
  }

  function warmText() {
    const v = V();
    let w = '-';
    try { if (v && typeof v.isWarm === 'function') w = v.isWarm() ? 'sim' : 'não'; } catch (e) { w = 'erro'; }
    return w;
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
    const sv = savedGame();
    lines.push('salva: ' + (sv ? sv.gid + ' · ' + sv.role + ' · sala ' + sv.code + ' · ' +
      (Array.isArray(sv.moves) ? sv.moves.length : 0) + ' lances · com ' + savedPeer(sv) +
      (sv.savedAt ? ' · gravada ' + agoText(sv.savedAt) : '') : '-') +
      (resumeWait ? ' · RETOMANDO (esperando ' + resumeWait.name + ')' : '') +
      (lostShown ? ' · perdida há ' + durText(lostSecs(lostSince ? (performance.now() - lostSince) / 1000 : 0)) : ''));
    if (ns.history && typeof ns.history.status === 'function') {
      try { lines.push('histórico: ' + JSON.stringify(ns.history.status())); } catch (e) { /* optional */ }
    } else lines.push('histórico: ' + (ns.history ? 'carregado' : 'src/history.js AUSENTE'));
    // F3
    const mpx = room();
    lines.push('lobby: set ' + mySet + ' (' + setStat(mySet).state + ' ' + pctOf(setStat(mySet)) + '%) · tabuleiro ' + myBoard +
      ' (' + boardStat(myBoard).state + ') · ' + (mix === 'meu' ? 'tudo no meu set' : 'outro no set dele') +
      ' · ld ' + loadedPct(neededSets()) + ' · outro ' + (mpx && mpx.peer ? (mpx.peer.set || '-') + '/' + (mpx.peer.ld == null ? '-' : mpx.peer.ld) : '-') +
      ' · vista ' + (lookSets || '-') + ' + ' + (lookBoard || '-') + ' · cerimônia ' + (assembling ? 'TOCANDO' : assembleDue ? 'pendente' : assembleCount + 'x'));
    if (ns.audio && typeof ns.audio.state === 'function') { try { lines.push('som: ' + JSON.stringify(ns.audio.state())); } catch (e) { /* optional */ } }
    // F4
    lines.push('ajustes: animação ' + prefs.anim + ' · mov. reduzido ' + prefs.rm + (systemReduced() ? ' (sistema: ligado)' : '') +
      ' · vibração ' + (prefs.vib ? 'ligada' : 'desligada') + (canVibrate() ? '' : ' (sem vibração)') + (viewPrefsNote ? ' · vista: ' + viewPrefsNote : '') +
      ' · aquecida ' + warmText());
    const hh = ns.net.health;
    if (hh) lines.push('servidor: ' + hh.state + (hh.detail ? ' (' + hh.detail + ')' : '') + ' · sockets sem abrir ' + hh.openFails + ' · sondagens ' + hh.probes);
    if (capInfo) lines.push('capturas: brancas ' + JSON.stringify(capInfo.w) + ' · pretas ' + JSON.stringify(capInfo.b) + ' · material ' + capInfo.adv);
    const tilt = ns.ready && ns.view3d ? ns.view3d.tilt.state() : null;
    lines.push('3D: ' + (ns.ready ? 'carregado' + (ns.loadMs != null ? ' em ' + ns.loadMs + ' ms' : '') : (loadFailed ? 'FALHOU' : 'carregando')) +
      ' · vista ' + viewState + (viewErr ? ' (' + viewErr + ')' : '') + ' · animando ' + animating +
      (tilt ? ' · giroscópio ' + tilt.status + ' / permissão ' + tilt.permission : ''));
    const cv = $('board');
    const vv = window.visualViewport;
    lines.push('tela: janela ' + window.innerWidth + 'x' + window.innerHeight +
      (vv ? ' · visualViewport ' + Math.round(vv.width) + 'x' + Math.round(vv.height) + ' +' + Math.round(vv.offsetTop) : '') +
      ' · canvas ' + cv.clientWidth + 'x' + cv.clientHeight + ' · dpr ' + (window.devicePixelRatio || 1) + renderDpr() +
      ' · visão ' + viewPreset);
    if (tapLog.length) lines.push('toques (mais novo primeiro):\n  ' + tapLog.slice(-8).reverse().join('\n  '));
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
      (tapLog.length ? '\n--- últimos ' + tapLog.length + ' toques no tabuleiro (mais antigo primeiro)\n' + tapLog.join('\n') + '\n' : '') +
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

  // -- "Gire o celular" (F4b; docs/plano.md, Jornada) -----------------------------
  // A phone browser (the guest, or a host on the iPhone) turned to landscape
  // gets a full-screen "gire o celular" over everything. Nothing underneath
  // changes: the screens, the game and the room keep running. Not in the APK
  // (locked in portrait; its user agent has 'XadrezApp/'), not on big screens
  // (tablet, PC: shortest screen side >= 600 px), not in an iframe
  // (dev/duo.html).
  // Landscape = screen.orientation.type when the browser has it (the
  // device's orientation: a virtual keyboard doesn't change it), else
  // window.orientation (old iOS), else the orientation media query, which
  // the keyboard CAN flip (it shortens the viewport). In every case the page
  // must also be wider than the phone's short side, which only a real turn
  // does: the keyboard shortens the viewport, it never widens it (and a
  // split-screen window shaped like a portrait phone stays without it).
  const ROT_BIG = 600;        // shortest screen side (CSS px) of a tablet/PC
  const ROT_WIDE = 1.15;      // fallback: innerWidth > short side x this = turned
  let rotateOn = false;

  function rotateInfo() {
    const scr = window.screen || {}; // not `screen`: this file's current screen name
    const sw = scr.width || 0, sh = scr.height || 0;
    const short = Math.min(sw, sh);
    const so = scr.orientation;
    const app = !!(ns.native && ns.native.inApp) || /XadrezApp\//.test(ua);
    const applies = !inFrame && !app && short > 0 && short < ROT_BIG;
    // Layout width: a keyboard never changes it, a pinch zoom neither.
    const w = Math.max(window.innerWidth || 0, document.documentElement.clientWidth || 0);
    const wide = w > short * ROT_WIDE;
    let how, turned;
    if (so && typeof so.type === 'string' && so.type) { how = 'screen.orientation'; turned = so.type.indexOf('landscape') === 0; }
    else if (typeof window.orientation === 'number') { how = 'window.orientation'; turned = Math.abs(window.orientation) === 90; }
    else {
      how = 'matchMedia';
      try { turned = matchMedia('(orientation: landscape)').matches; } catch (e) { turned = window.innerWidth > window.innerHeight; }
    }
    return { on: rotateOn, applies, landscape: !!turned && wide, turned: !!turned, wide, how, type: so && so.type || null, sw, sh, w, iw: window.innerWidth, ih: window.innerHeight, app, inFrame };
  }

  function checkRotate() {
    const r = rotateInfo();
    const want = r.applies && r.landscape;
    if (want === rotateOn) return;
    rotateOn = want;
    toggle('rotate', want);
    document.body.classList.toggle('rotate-on', want);
    log('"gire o celular" ' + (want ? 'mostrado' : 'escondido') + ' (' + r.how + (r.type ? ' ' + r.type : '') + ', ' + r.iw + 'x' + r.ih + ')');
  }

  function initRotate() {
    // iOS reports the new orientation a little after the event: check again.
    const soon = () => { checkRotate(); setTimeout(checkRotate, 350); };
    window.addEventListener('resize', soon);
    window.addEventListener('orientationchange', soon);
    window.addEventListener('pageshow', soon);
    try { const so = window.screen && window.screen.orientation; if (so && typeof so.addEventListener === 'function') so.addEventListener('change', soon); } catch (e) { /* ignore */ }
    checkRotate();
  }

  function init() {
    applyPrefs(); // F4: html.rm now; the view's part in onReady
    const appVer = ns.native.version();
    $('ver').textContent = 'v' + ns.config.VERSION + (appVer ? ' · app ' + appVer : '');
    $('ver').addEventListener('click', versionTap);

    $('b-play').addEventListener('click', playClick);
    $('b-continue').addEventListener('click', continueClick);
    $('b-hist').addEventListener('click', openHist);
    $('c-hist').addEventListener('click', openHist);
    $('m-hist').addEventListener('click', () => { sheetOpen = false; openHist(); });
    $('h-close').addEventListener('click', closeHist);
    $('h-retry').addEventListener('click', () => { log('HISTÓRICO: tentar de novo'); flushHistory(); loadHist(); });
    $('l-abandon').addEventListener('click', abandonAsk);
    $('b-enter').addEventListener('click', () => { preload('ENTRAR'); askName('guest', 'convite'); });
    $('f-name').addEventListener('submit', confirmName);
    $('b-nfc').addEventListener('click', () => { log('LIGAR NFC'); ns.native.openNfcSettings(); });
    $('b-vib').addEventListener('click', vibrate);
    $('b-apk').addEventListener('click', () => log('BAIXAR APP'));
    // On CONECTADO the SAIR DA SALA buttons leave at once (an explicit
    // button); the Android back button asks first (back()).
    document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => {
      if (screen === 'conectado') leaveRoom(); else back();
    }));

    // CONECTADO (lobby): PRONTO, carousels, mix, sound.
    $('b-ready').addEventListener('click', readyClick);
    $('c-set-prev').addEventListener('click', () => cycle('set', -1));
    $('c-set-next').addEventListener('click', () => cycle('set', 1));
    $('c-board-prev').addEventListener('click', () => cycle('board', -1));
    $('c-board-next').addEventListener('click', () => cycle('board', 1));
    $('c-set').querySelector('.car-mid').addEventListener('click', () => { if (setStat(mySet).state === 'error') retryLoad('set', mySet); });
    $('c-board').querySelector('.car-mid').addEventListener('click', () => { if (boardStat(myBoard).state === 'error') retryLoad('tabuleiro', myBoard); });
    $('c-mix-dele').addEventListener('click', () => setMix('dele'));
    $('c-mix-meu').addEventListener('click', () => setMix('meu'));
    // F4: AJUSTES (menu, lobby, game ⋯) and its switches.
    $('b-settings').addEventListener('click', openSettings);
    $('c-settings').addEventListener('click', openSettings);
    $('m-settings').addEventListener('click', () => { sheetOpen = false; openSettings(); });
    $('aj-close').addEventListener('click', closeSettings);
    $('ajustes').addEventListener('click', (e) => { if (e.target === $('ajustes')) closeSettings(); });
    document.querySelectorAll('#ajustes [data-aj]').forEach((b) => b.addEventListener('click', () => settingClick(b.dataset.aj, b.dataset.v)));
    $('b-credits').addEventListener('click', () => log('CRÉDITOS'));
    $('sala-retry').addEventListener('click', serverRetry);
    $('conv-retry').addEventListener('click', serverRetry);
    // A touch anywhere skips the ceremony (PRONTO etc. still work).
    window.addEventListener('pointerdown', () => {
      if (assembling && V()) { V().skipAnimation(); log('cerimônia pulada por toque'); }
    }, true);
    // F3: the host's start waits for the sets (ns.match.startGate).
    if (ns.match) ns.match.startGate = startGate;

    // JOGO: menu ⋯, dialogs, promotion, end, connection lost.
    $('g-menu').addEventListener('click', openSheet);
    $('g-view').addEventListener('click', viewClick);
    // The gesture hint goes away at the first touch anywhere (it never takes
    // the touch itself: pointer-events none).
    window.addEventListener('pointerdown', () => { if (hintOn) hideGestureHint(); }, true);
    // Compatibility click of a board tap that lands on an overlay it opened (bug C2).
    window.addEventListener('click', onGhostClick, true);
    $('m-tilt').addEventListener('click', tiltClick); // tilt.enable() synchronously inside
    $('c-tilt').addEventListener('click', tiltClick); // F4b: lobby chip, the same routine
    $('aj-dpr-reset').addEventListener('click', dprResetClick);
    initRotate();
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
    ns.match.on('resumed', onResumed); // F2 (ignored by a match.js without it)
    if (ns.history && typeof ns.history.onChange === 'function') {
      try { ns.history.onChange(onHistChange); } catch (e) { console.error(e); }
    }

    // WebGL context lost and back (F2 check): the view rebuilds its scene from
    // its own last position; then the match state is put back through the
    // same path as any resync (applyView -> setPos), after the view's own
    // listener (it is added later, at mount, so it runs after this one).
    $('board').addEventListener('webglcontextlost', () => log('WebGL: contexto perdido'));
    $('board').addEventListener('webglcontextrestored', () => {
      log('WebGL: contexto de volta: reposicionando pela partida');
      setTimeout(() => {
        lookSets = ''; lookBoard = ''; // F3: put the sets/board back too
        if (screen === 'jogo') applyView();
        if (screen === 'conectado') lobbyShown = false;
        update();
      }, 0);
    });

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
      ready(on) { return ns.match.setReady(on !== false); },
      // F1b: self-test of the view's picking (64 squares x presets/zoom/turn
      // x viewports; must report 0 errors). Item C of the F1b plan.
      pickCheck(opts) {
        const v = V();
        if (!v || typeof v.pickCheck !== 'function') return { error: 'view3d.pickCheck indisponível' };
        return v.pickCheck(opts);
      },
      // A real tap (pointer events on the canvas, through the view's own
      // input path) at the projected centre of `sq`. Returns what the UI made
      // of it: {sq, client, tap: {square, pieceSquare, client, result}, sel,
      // promo, ply}. tap is null if the view did not report a tap.
      tapSquare(sq) {
        const v = V();
        if (!v || typeof v.projectSquare !== 'function') return { error: 'view3d.projectSquare indisponível' };
        const p = projected(sq);
        if (!p) return { error: 'casa fora da tela: ' + sq };
        lastTap = null;
        synthTap(p.x, p.y);
        const st = mst();
        return {
          sq, client: { x: Math.round(p.x), y: Math.round(p.y) }, tap: lastTap,
          sel, promo: promo ? { ...promo } : null, ply: st && st.game ? st.game.ply() : 0
        };
      },
      // A tap at any client point (same path as tapSquare).
      tapAt(x, y) { lastTap = null; synthTap(x, y); return { tap: lastTap, sel, promo: promo ? { ...promo } : null }; },
      // The UI's tap handler fed directly with a view3d.onTap object
      // ({square, pieceSquare, client}): tests the resolution alone.
      tapEvent(t) { lastTap = null; onBoardTap(t); return { tap: lastTap, sel, promo: promo ? { ...promo } : null }; },
      promote(p) { choosePromo(p || 'q'); return mst() && mst().game ? mst().game.moves().slice(-1)[0] : null; },
      selected() { return { sel, targets: targets.map(t => t.to) }; },
      taps() { return tapLog.slice(); },
      ghostClicks() { return ghostCount; },
      pulse() { return firePulse(); },
      gestureHint() { hintOn = false; maybeGestureHint(true); return true; },
      view() { return { preset: viewPreset, gesturing: !!(V() && V().isGesturing && V().isGesturing()) }; },
      // F2
      saved() { return savedGame(); },
      resumeState() { return { resumeWait: resumeWait ? { ...resumeWait } : null, lostShown, inviting: invitingInGame }; },
      hist() { return { open: histOpen, loading: histLoading, rows: $('h-list').children.length, status: $('h-status').textContent, score: $('h-score').textContent }; },
      openHist() { openHist(); return true; },
      endScore() { return $('e-score').classList.contains('hidden') ? null : $('e-score').textContent; },
      // F3
      lobby() {
        const mp = room();
        return {
          set: mySet, board: myBoard, mix, need: neededSets(), ld: loadedPct(neededSets()), gate: startGate(),
          setStatus: setStat(mySet), boardStatus: boardStat(myBoard),
          peerSet: mp && mp.peer ? mp.peer.set || null : null, peerLd: mp && mp.peer ? mp.peer.ld : null,
          look: lookSets, lookBoard, assembling, assembleDue, assembleCount, lobbyShown,
          ready: $('b-ready').textContent, readyDisabled: $('b-ready').disabled,
          peerStatus: $('c-peer-ready').textContent, intro: !$('c-intro').classList.contains('hidden')
        };
      },
      // Same path as the carousel buttons (refused while PRONTO, like them).
      setSet(id) { const l = listOf(SR(), FB_SETS); for (let i = 0; i < l.length && mySet !== id; i++) cycle('set', 1); return mySet === id; },
      setBoard(id) { const l = listOf(BR(), FB_BOARDS); for (let i = 0; i < l.length && myBoard !== id; i++) cycle('board', 1); return myBoard === id; },
      setMix(m) { setMix(m); return mix; },
      fx() { return fxLog.slice(); },
      audio() { return ns.audio && ns.audio.state ? ns.audio.state() : null; },
      animating() { return animating; },
      // F4
      settings() { return { anim: prefs.anim, rm: prefs.rm, vib: prefs.vib, muted: ns.audio ? !!ns.audio.muted : null, open: ajOpen, vibRow: !$('aj-vib').classList.contains('hidden'), html: document.documentElement.classList.contains('rm'), view: viewPrefsNote, dpr: { mode: $('aj-dpr-mode').textContent, sub: $('aj-dpr-sub').textContent, canReset: !$('aj-dpr-reset').disabled } }; },
      // F4b
      tiltChip() { return { text: $('c-tilt').textContent, cls: $('c-tilt').className, disabled: $('c-tilt').disabled, pressed: $('c-tilt').getAttribute('aria-pressed'), state: tiltNow() }; },
      rotate() { return rotateInfo(); },
      setting(key, val) { settingClick(key, val); return this.settings(); },
      openSettings() { openSettings(); return true; },
      captures() { return { me: $('g-cap-me').dataset.text || '', peer: $('g-cap-peer').dataset.text || '', meCls: $('g-cap-me').className, peerCls: $('g-cap-peer').className, meGlyphs: $('g-cap-me').querySelectorAll('i').length, peerGlyphs: $('g-cap-peer').querySelectorAll('i').length, meAdv: ($('g-cap-me').querySelector('.adv') || {}).textContent || '', peerAdv: ($('g-cap-peer').querySelector('.adv') || {}).textContent || '', info: capInfo }; },
      warm() { return { warm: warmText(), assembleDue }; },
      server() { return Object.assign({}, ns.net.health || {}, { text: serverTrouble(), net: ns.net.status }); }
    };
    log('?dev: window.Xadrez.debug ligado');
  }

  // One-finger tap as the phone sends it: pointerdown + pointerup on the
  // canvas, same point, touch pointer (the view's gesture code sees a single
  // finger that did not move).
  let synthId = 7000;
  function synthTap(x, y) {
    const cv = $('board');
    const id = ++synthId;
    const o = { pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y,
      bubbles: true, cancelable: true, composed: true, button: 0, width: 10, height: 10, pressure: 0.5 };
    cv.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 }));
    cv.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0, pressure: 0 }));
  }

  ns.ui = {
    init, show, update, back, openInvite, inviteUrl, openDiag,
    get screen() { return screen; }
  };
})();
