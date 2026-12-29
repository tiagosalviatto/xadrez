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
  // F5c: ?dev shows the development leftovers (.dev-only: the 3D spikes on the
  // menu, room code/URL, ms, the ⋯'s DIAGNÓSTICO) and installs ns.debug.
  const DEV = new URLSearchParams(location.search).has('dev');
  if (DEV) document.documentElement.classList.add('dev');

  // F5c: extension points for the SALA+LOBBY and PARTIDA+FIM packages (each
  // one registers its own; BASE only calls them). screenHooks: fn(prev, name)
  // after every screen change. backHooks: fn() -> true when it handled the
  // back button (after diagnostics, dialog, AJUSTES and HISTÓRICO). debugExtra:
  // merged into ns.debug (?dev).
  const screenHooks = [];
  const backHooks = [];
  const debugExtra = {};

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
      if (ns.ready && ns.view3d) {
        if (typeof ns.view3d.setGame === 'function') ns.view3d.setGame(inGame); // Clássica: only over a game
        ns.view3d.setVisible(inGame || inLobby);
      }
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
    if (prev !== name) {
      for (const fn of screenHooks) { try { fn(prev, name); } catch (e) { console.error(e); } }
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
      flash((mp && mp.peer ? mp.peer.name : 'O outro') + ' vibrou o seu celular' + (ok ? '' : ' (este celular não vibra)'));
      log('vib recebido → navigator.vibrate(' + ms + ') = ' + ok);
    });
    // P1: the other used a hint of the professor (optional message of PROTO 4).
    ns.room.on('dica', (p) => { try { onPeerDica(p); } catch (e) { console.error(e); } });
  }

  function vibrate() {
    const ok = ns.native.vibrate(200);
    const sent = ns.room.send('vib', { ms: 200 });
    flash('Você vibrou' + (ok ? '' : ' (este celular não vibra)') + (sent ? '' : ' · não enviado'));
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
    // F5c: with a saved game, CONTINUAR is the primary and JOGAR COM ALGUÉM steps down.
    $('b-play').classList.toggle('btn1', !s);
    $('b-play').classList.toggle('btn2', !!s);
    if (!s) return;
    const plies = Array.isArray(s.moves) ? s.moves.length : 0;
    const sub = ['você de ' + (s.myColor === 'b' ? 'pretas' : 'brancas'),
      plies ? Math.ceil(plies / 2) + (Math.ceil(plies / 2) === 1 ? ' lance' : ' lances') : 'no começo',
      s.savedAt ? agoText(s.savedAt) : ''].filter(Boolean).join(' · ');
    setText('b-continue-name', 'Continuar com ' + savedPeer(s));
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
      title: 'Começar outra?',
      msg: 'A partida com ' + savedPeer(s) + ' será descartada.',
      yes: 'Descartar e começar',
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
    dicaGuard('sync');
    if (screen === 'jogo') toast('Partida retomada');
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
    for (const fn of backHooks) {
      try { if (fn() === true) return true; } catch (e) { console.error(e); }
    }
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
            title: 'Sair da sala?',
            msg: 'A partida com ' + peerNameNow() + ' fica salva neste celular por 24 h: é só tocar em Continuar no menu.',
            yes: 'Sair da sala',
            onYes() { log('SAIR DA SALA (conexão perdida, voltar)'); leaveRoom(); }
          });
          return true;
        }
        leaveGame();
        return true;
      case 'conectado':
        // F0 lesson: back here closed the room by accident. Ask first.
        askConfirm({
          title: 'Sair da sala?',
          msg: 'A conexão com ' + peerNameNow() + ' será fechada. Para jogarem de novo, outro convite.',
          yes: 'Sair da sala',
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

  // F5c (spec-palco 3.2): the SALA's "chrome". The 2D board and the seats are
  // #palco2d (salaEnter, p2dFill); here the top seat's pill, the instruction
  // for how this phone invites, the server's trouble and the QR.
  function updateSala(mp, net) {
    setText('sala-code', mp.code);
    setText('sala-url', mp.url.replace(/^https?:\/\//, ''));

    // Server trouble (spec 2.13): title + text + Tentar de novo, in place of
    // the instruction and the chips while it lasts; the board and seats stay.
    let et = '', em = '';
    const sv = mp.error === 'supabase' ? null : serverTroubleParts(); // F4
    if (mp.error === 'supabase') { et = 'Supabase não configurado'; em = 'Preencha src/config.js. O QR e o convite por NFC continuam funcionando para teste.'; }
    else if (sv) { et = sv.title; em = sv.text; }
    else if (mp.error) { et = 'Sem conexão com o servidor'; em = String(mp.error); }
    setText('sala-err-t', et);
    setText('sala-err-m', em);
    toggle('sala-err', !!(et || em));
    document.body.classList.toggle('sala-erro', !!(et || em));   // my seat's "pronto" goes dim (css/sala.css)
    toggle('sala-retry', !!sv);
    toggle('sala-instr', !sv);

    // The top seat: "falta 1" once the room is up, "conectando…" before.
    const pill = $('p2d-falta');
    const joined = net.status === 'joined';
    setText('p2d-falta', joined ? 'falta 1' : net.status === 'reconnecting' ? 'reconectando…' : 'conectando…');
    const pcls = 'pilula-estado' + (joined ? ' outro' : '');
    if (pill.className !== pcls) pill.className = pcls;
    toggle('sala-ver', !!mp.verRejects);
    // #palco2d is aria-hidden (decoration): the seat's state for screen readers
    setText('sala-sr', 'Quem vem? ' + $('p2d-falta').textContent +
      (mp.verRejects ? '. Um celular com outra versão tentou entrar. Recarreguem a página nos dois.' : ''));

    // How this phone can invite: touching (NFC on), "turn NFC on", or the QR
    // on the page (no NFC here, a browser, an iPhone, or the app refused the
    // invite, e.g. a page path its UrlRules don't allow: then say why).
    const nfc = ns.native.available ? ns.native.nfcState() : null;
    const inv = ns.native.lastInvite;
    const refused = nfc === 'on' && !!inv.result && inv.result !== 'ok' && inv.url === mp.url;
    const mode = nfc === 'on' && !refused ? 'nfc' : nfc === 'off' ? 'off' : 'qr';
    toggle('nfc-on', mode === 'nfc');
    toggle('nfc-off', mode === 'off');
    toggle('sala-qrpag', mode === 'qr');
    toggle('sala-b-qr', mode !== 'qr');
    toggle('sala-b-link', mode === 'qr');
    const why = refused ? 'O app recusou o convite por encostar (' + inv.result.replace(/^error:/, '') + ').'
      : (!!nfc && nfc !== 'on' && nfc !== 'off') ? 'Este celular não convida encostando.' : '';
    setText('nfc-none', why);
    toggle('nfc-none', mode === 'qr' && !!why);
    toggle('b-apk', mode === 'qr' && !nfc && isAndroid && !ns.native.inApp);
    toggle('nfc-ios', mode === 'qr' && !nfc && isIOS);
    document.body.classList.toggle('sala-qrpag', mode === 'qr');
    if (mode === 'qr' && qrSheet) closeQrSheet();
    placeQr(mode === 'qr');
  }

  // -- SALA's QR sheet, copy link (F5c) -----------------------------------------
  let qrSheet = false;
  function placeQr(onPage) {
    const box = $('sala-qr');
    const want = $(onPage ? 'sala-qr-aqui' : 'sala-qr-folha');
    if (box.parentNode !== want) want.appendChild(box);
  }
  function openQrSheet() {
    if (qrSheet || screen !== 'sala') return;
    qrSheet = true;
    drawQr();
    placeQr(false);
    toggle('sala-folha', true);
    document.body.classList.add('sala-qr');
    sound('ui', mySet);
    log('SALA: mostrar QR');
  }
  function closeQrSheet() {
    if (!qrSheet) return;
    qrSheet = false;
    toggle('sala-folha', false);
    document.body.classList.remove('sala-qr');
  }
  function copyLink() {
    const mp = room();
    if (!mp || !mp.url) return;
    const url = mp.url;
    const ok = () => { toast('Link copiado'); log('link da sala copiado'); };
    const fail = () => { toast('Não deu para copiar'); log('copiar link falhou'); };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        const r = document.execCommand('copy');
        ta.remove();
        if (r) ok(); else fail();
      } catch (e) { fail(); }
    };
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') navigator.clipboard.writeText(url).then(ok, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  // -- #palco2d: the 2D board of the SALA and of the arrival (F5c, spec 3.2-3.3) --
  // Built once (initSala): a perspective grid (SVG, the geometry measured on
  // the game's start render, Palco montarTabuleiro) and 48 silhouettes in
  // HTML divs: my half (near, .m), the other one's half (far, .o), and its
  // outline (.gh, all inside ONE div that breathes: an infinite animation on
  // one HTML element, never on SVG <g>). Everything after that is CSS classes
  // on <body> with animation-delay: it keeps moving while the 3D mounts.
  const P2D_Y = [69, 108, 147, 190, 236, 286, 340, 400, 467];   // rank edges, 8th (top) to 1st
  const P2D_FILA = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  function p2dHalf(y) { return 284 + 0.26667 * (y - 150); }      // half width of the board at y
  function p2dX(i, y) { return 452 + (i - 4) / 4 * p2dHalf(y); }
  function p2dBuild() {
    const tab = $('p2d-tab');
    const grade = tab.querySelector('.p2d-grade');
    const fant = tab.querySelector('.p2d-fantasma');
    const Y = P2D_Y;
    let h = '';
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const y0 = Y[r], y1 = Y[r + 1];
      const p = [[p2dX(f, y0), y0], [p2dX(f + 1, y0), y0], [p2dX(f + 1, y1), y1], [p2dX(f, y1), y1]].map(q => q[0].toFixed(1) + ',' + q[1]).join(' ');
      h += '<polygon points="' + p + '" fill="#f3eee4" fill-opacity="' + ((r + f) % 2 === 0 ? '.10' : '.025') + '"/>';
    }
    h += '<polygon points="' + p2dX(0, 69).toFixed(1) + ',69 ' + p2dX(8, 69).toFixed(1) + ',69 ' + p2dX(8, 467).toFixed(1) + ',467 ' + p2dX(0, 467).toFixed(1) + ',467" fill="none" stroke="#f3eee4" stroke-opacity=".28" stroke-width="2"/>';
    grade.innerHTML = h;
    const pc = (type, f, r, cls, svgCls, d, dc, parent) => {
      const cy = (Y[r] + Y[r + 1]) / 2;
      const cx = (p2dX(f, cy) + p2dX(f + 1, cy)) / 2;
      const tam = p2dHalf(cy) * 0.30;                       // the symbol's 100x100 box, in grid units
      const el = document.createElement('div');
      el.className = 'pc ' + cls;
      el.dataset.t = type;
      el.style.cssText = 'left:' + ((cx - tam / 2) / 9.04).toFixed(2) + '%;top:' + (((cy + 6) - tam * 0.94) / 5.49).toFixed(2) +
        '%;width:' + (tam / 9.04).toFixed(2) + '%;height:' + (tam / 5.49).toFixed(2) + '%;z-index:' + (3 + r) + ';--d:' + d + 'ms;--dc:' + dc + 'ms';
      el.innerHTML = pieceSvg('classico', type, svgCls);
      parent.appendChild(el);
    };
    const ORDER = [4, 3, 5, 2, 6, 1, 7, 0];   // back rank: from the centre out
    // Mine (near). --d: the SALA's entry (pawns in a wave, 55 ms apart, then
    // the back rank from the centre out, 70 ms); --dc: the guest's arrival (300-900 ms).
    for (let f = 0; f < 8; f++) pc('p', f, 6, 'm fundo', 'sil-claro', f * 55, 300 + f * 12, tab);
    ORDER.forEach((f, i) => pc(P2D_FILA[f], f, 7, 'm', 'sil-claro', 520 + i * 70, 396 + i * 12, tab));
    // The other one's outline, breathing in the SALA (one div).
    for (let f = 0; f < 8; f++) { pc(P2D_FILA[f], f, 0, 'gh', 'p2d-gh', 0, 0, fant); pc('p', f, 1, 'gh', 'p2d-gh', 0, 0, fant); }
    // The other one's pieces. --d: the host's arrival (32 ms apart: 0-1030 ms);
    // --dc: the guest's (the host's half first, 0-500 ms).
    ORDER.forEach((f, i) => pc(P2D_FILA[f], f, 0, 'o', 'sil-outro', i * 32, i * 5, tab));
    for (let f = 0; f < 8; f++) pc('p', f, 1, 'o', 'sil-outro', 256 + f * 32, 40 + f * 5, tab);
  }
  // Names and sets on the stage. The sets: brinquedo -> its silhouettes, any other -> Clássico (spec 6.3).
  function p2dFill(meName, peerName, meSet, peerSet) {
    const sym = (set, t) => '#p-' + (set === 'brinquedo' ? 'brinquedo' : 'classico') + '-' + PIECE_PT[t];
    document.querySelectorAll('#p2d-tab .pc').forEach((el) => {
      const set = el.classList.contains('m') ? meSet : peerSet;
      const href = sym(set, el.dataset.t);
      const u = el.querySelector('use');
      if (u && u.getAttribute('href') !== href) u.setAttribute('href', href);
    });
    const fit = (id, text) => { const el = $(id); el.textContent = text; el.style.setProperty('--n', String(Math.max(3, text.length))); };
    $('p2d-eu-nome').textContent = meName || '';
    $('p2d-outro-nome').textContent = peerName || '';
    fit('p2d-vs-eu', meName || '');
    fit('p2d-vs-outro', peerName || '');
    fit('p2d-chegou-t', peerName ? peerName + ' chegou!' : '');
  }
  // The SALA's stage, every time the screen opens: my half falls in once
  // (sound 'assemble' twice and 'ready' at the end), the other half breathes.
  let salaSeq = 0;
  function salaEnter() {
    const mp = room();
    const b = document.body;
    chegadaReset('sala');
    p2dFill(mp ? mp.name : (ns.store.name || ''), '', mySet, DEFAULT_SET);
    $('p2d-placar').classList.remove('tem');
    b.classList.remove('p2d-sala');
    void $('palco2d').offsetWidth;   // restart the entry animations
    b.classList.add('p2d-sala');
    const seq = ++salaSeq;
    const t0 = performance.now();
    const later = (ms, name) => setTimeout(() => {
      // a sound more than 300 ms late (main thread busy) is dropped, not played out of step
      if (seq !== salaSeq || screen !== 'sala' || performance.now() - t0 > ms + 300) return;
      sound(name, mySet);
    }, ms);
    if (!reducedNow()) { later(300, 'assemble'); later(900, 'assemble'); }
    later(reducedNow() ? 200 : 1500, 'ready');
  }

  // F5c (Palco 2.4): the 3D's load line at the foot of CONVITE. Before
  // three.js arrives there is no percentage: a light runs along it; then my
  // set's progress (it starts at ENTRAR); gone once everything is here.
  function convLoad(mp) {
    const bar = $('conv-load');
    let st;
    if (loadFailed) st = 'pronta';
    else if (!ns.ready) st = 'indo';
    else if (!mp && !pendingResume) st = 'pronta';
    else {
      const sst = setStat(mySet);
      st = sst.state === 'ready' || sst.state === 'error' ? 'pronta' : Math.max(0.04, pctOf(sst) / 100);
    }
    const key = typeof st === 'number' ? 'p' + Math.round(st * 100) : st;
    if (bar.dataset.k === key) return;
    bar.dataset.k = key;
    bar.classList.toggle('indo', st === 'indo');
    bar.classList.toggle('pronta', st === 'pronta');
    if (typeof st === 'number') bar.style.setProperty('--p', st.toFixed(2));
  }

  // CONVITE (guest). Pedido: "Entrar como <nome>" when this phone knows the
  // name (straight in, no NOME screen). Entrando: the king breathes and one
  // line says what is happening; the errors of 2.13 in plain words.
  function updateConvite(mp, net) {
    setText('conv-code', mp ? mp.code : (inviteCode || ''));
    convLoad(mp);
    const pr = !mp && pendingResume;
    const asking = !mp && !pr;
    toggle('conv-ask', asking);
    toggle('conv-wait', !asking);
    toggle('conv-frase', asking);
    $('s-convite').classList.toggle('entrando', !asking && !loadFailed);
    $('s-convite').classList.toggle('esperando', !asking);
    const nm = ns.store.name;
    setText('b-enter', nm ? 'Entrar como ' + nm : 'Entrar');
    setText('b-rename', nm ? 'Não é ' + nm + '? Trocar nome' : 'Trocar nome');
    toggle('b-rename', asking && !!nm);
    if (asking) return;
    let head = '', text = '', small = '', retry = false, reload = false, dots = false;
    if (pr) {
      // F2: resume waiting for chess.js (onReady runs it).
      if (loadFailed) { text = 'O jogo não carregou. Recarregue a página.'; reload = true; }
      else { head = 'Voltando à partida com ' + savedPeer(pr) + '…'; small = 'carregando o jogo'; dots = true; }
    } else {
      const waited = ns.room.waitingForHost();
      const sv = mp.error === 'supabase' || mp.error === 'version' ? null : serverTroubleParts(); // F4
      if (mp.error === 'supabase') text = 'Supabase não configurado: preencha src/config.js.';
      else if (sv) { head = sv.title; text = sv.text; retry = true; }
      else if (mp.error === 'version') { text = 'Este convite é de outra versão do jogo. Recarreguem a página nos dois celulares.'; reload = true; }
      else if (mp.full) { text = 'A sala está ocupada por outro celular. Tentando de novo…'; }
      else if (mp.error) text = 'Sem conexão com o servidor (' + mp.error + ').';
      else if (net.status !== 'joined') { text = 'Chamando…'; small = net.status === 'reconnecting' ? 'reconectando' : 'conectando'; dots = true; }
      else if (waited > 8) text = 'Ninguém respondeu. O convite pode ter expirado: encostem os celulares de novo.';
      else text = 'Chamando…';
      if (loadFailed && !reload) { small = 'O jogo não carregou. Recarregue a página.'; dots = false; reload = true; }
    }
    // One headline (t22) + its text (t15), or one line (t15) + a small one (t13).
    setText('conv-status', head || text);
    setClass('conv-status', head ? 't22' : 't15');
    setText('conv-sub', head ? text : small);
    setClass('conv-sub', (head ? 't15' : 't13') + (dots ? ' com-pontos' : ''));
    toggle('conv-retry', retry);
    toggle('conv-reload', reload);
  }

  // F4: "servidor dormindo". ns.net.health (src/net.js probe()) after a few
  // sockets in a row that never opened: the text for SALA / CONVITE, or null
  // (connected, still trying, or a verdict that adds nothing: slow, unknown).
  // F5c: the texts of spec 2.13, as {title, text} (serverTroubleParts) for
  // the new layouts, or as one line (serverTrouble) for the SALA as it is.
  const SLEEPING_TEXT = 'Acontece depois de alguns dias sem uso. Quem cuida do jogo precisa acordá-lo pelo painel; depois, toque em Tentar de novo.';
  const SERVER_TEXT = {
    sleeping: { title: 'O servidor do jogo está dormindo', text: SLEEPING_TEXT },
    offline: { title: 'Sem internet', text: 'Confira o Wi-Fi ou os dados móveis.' },
    network: { title: 'Não deu para falar com o servidor', text: 'A rede deste celular pode estar bloqueando a conexão.' }
  };
  function serverTroubleParts() {
    const n = ns.net;
    const h = n && n.health;
    if (!h || n.status === 'joined') return null;
    return SERVER_TEXT[h.state] || null;
  }
  function serverTrouble() {
    const p = serverTroubleParts();
    return p ? p.title + '. ' + p.text : null;
  }

  function serverRetry() {
    const n = ns.net;
    log('TENTAR DE NOVO (servidor: ' + (n.health ? n.health.state : '-') + ')');
    try { if (typeof n.retry === 'function') n.retry(); } catch (e) { console.error(e); }
    update();
  }

  // F5c (spec-palco 3.5): the lobby. The other one's seat (name, state: "escolhendo ·
  // Brinquedo", "Ana confirmou · Brinquedo", "conexão fraca…", dashed "caiu da
  // rede…"), the carousels, the mix switch, Pronto, Histórico and Efeito 3D.
  // No room code, no ms, no connection dot (?dev only). A sheet only when there
  // is a decision (the other left, another phone took my place).
  function updateConectado(mp, net) {
    const peerName = mp.peer ? mp.peer.name : '?';
    setText('c-code', mp.code);
    setText('c-peer', peerName);
    const s = net.stats;
    setText('c-rtt', s.rtt == null ? '' : Math.round(s.rtt) + ' ms');
    const sil = net.peerSilence();

    let title = '', msg = '';
    if (mp.displaced) {
      title = 'Outro celular entrou no seu lugar';
      msg = 'Alguém abriu este convite em outro aparelho. Para jogarem de novo, outro convite.';
    } else if (mp.peerLeft) {
      title = peerName + ' saiu da sala';
      msg = 'A sala foi fechada no outro celular. Para jogarem de novo, outro convite.';
    }
    toggle('c-overlay', !!title);
    setText('c-ov-title', title);
    setText('c-ov-msg', msg);
    const online = !!mp.peer && !mp.peerLeft && !mp.lost;
    setClass('c-dot', !online ? 'dot bad' : (net.status !== 'joined' || sil > 4) ? 'dot warn' : 'dot');

    // F3: the 3D preview and the ceremony; F5c: the 2D arrival before it.
    lobbyScene();
    chegadaTick();
    maybeAssemble();

    const st = mst();
    const reg = SR();
    const locked = !!(st && st.meReady);

    // Carousels: the name (sentence case), a line above it ("Suas peças", or
    // what is wrong / loading), a 2 px bar while a download runs.
    const setList = listOf(reg, FB_SETS);
    const boardList = listOf(BR(), FB_BOARDS);
    toggle('c-set', !!reg);
    toggle('c-board', !!BR());
    setText('c-set-name', nice(nameOf(setList, mySet)));
    const ss = setStat(mySet);
    // PRONTO with a set still missing (the partner switched sets after my
    // PRONTO): say so here, or the start is held with no visible reason.
    const need = neededSets();
    const setsOk = setsReady(need);
    const needBad = need.find(id => setStat(id).state === 'error');
    let sub = ss.state === 'error' ? 'não baixou · toque aqui' : ss.state === 'loading' ? 'baixando' : '';
    let subBad = ss.state === 'error', subWarn = ss.state === 'loading';
    let barPct = ss.state === 'loading' ? pctOf(ss) : -1;
    if (locked && !setsOk) {
      sub = needBad ? 'as peças do outro não baixaram' : 'baixando as peças do outro';
      subBad = !!needBad; subWarn = !needBad;
      barPct = needBad ? -1 : loadedPct(need);
    } else if (locked) sub = 'cancele o Pronto para trocar';
    else if (needBad && needBad !== mySet) { sub = 'as peças do outro não baixaram'; subBad = true; }
    carSub('c-set', sub, subBad, subWarn, barPct);
    $('c-set').classList.toggle('locked', locked);
    setText('c-board-name', nice(nameOf(boardList, myBoard)));
    const bs = boardStat(myBoard);
    carSub('c-board', bs.state === 'error' ? 'não baixou · toque aqui' : bs.state === 'loading' ? 'baixando' : '',
      bs.state === 'error', bs.state === 'loading', bs.state === 'loading' ? pctOf(bs) : -1);
    $('c-mix-dele').setAttribute('aria-checked', String(mix === 'dele'));
    $('c-mix-meu').setAttribute('aria-checked', String(mix === 'meu'));
    $('c-mix-dele').disabled = locked;
    $('c-mix-meu').disabled = locked;
    toggle('b-vib', devMode);
    // F4b: Efeito 3D chip (same state as the game's ⋯).
    const tiltSt = tiltNow();
    watchTilt(tiltSt);
    updateTiltChip(tiltSt);

    // Pronto (F1). Disabled while the 3D (three.js + chess.js) still loads:
    // a game can't start without ns.Chess, and the board must be there. F3:
    // and while a set this phone needs (mine, and the partner's unless "tudo
    // no meu set") is still downloading. A set that failed makes it a retry
    // button (the carousel's retry only covers my own set).
    const btn = $('b-ready');
    let label, cls = 'btn1', disabled = false;
    if (loadFailed || viewState === 'failed') {
      label = 'O 3D não abriu · recarregar';
      cls = 'btn2';
    } else if (!ns.ready || viewState === 'loading') {
      label = 'preparando o tabuleiro…';
      disabled = true;
    } else if (st && st.meReady) {
      label = 'Pronto · toque para cancelar'; // cancelling always works
      cls = 'btn2 pronto-ok';
    } else if (!setsOk) {
      label = needBad ? 'Tentar baixar de novo' : 'baixando as peças…';
      disabled = !needBad;
      if (needBad) cls = 'btn2';
    } else {
      label = 'Pronto';
      disabled = !online || !st;
    }
    setText('b-ready', label);
    if (btn.className !== cls) btn.className = cls;
    if (btn.disabled !== disabled) btn.disabled = disabled;

    // The other one: "escolhendo · Brinquedo", "baixando as peças · Brinquedo",
    // "Ana confirmou · Brinquedo" (gelo, check). The set's name stays on this
    // line (the e2e reads it here). Network: "conexão fraca…", dashed "caiu da rede…".
    let peerMsg = '', peerCls = 'l-estado';
    const p = mp.peer;
    const tail = p && p.set ? ' · ' + nice(nameOf(setList, p.set)) : '';
    if (mp.lost) { peerMsg = net.status !== 'joined' ? 'reconectando' : 'caiu da rede'; peerCls += ' caiu com-pontos'; }
    else if (!online) peerMsg = '';
    else if (net.status !== 'joined' || sil > 4) { peerMsg = 'conexão fraca…'; peerCls += ' fraca'; }
    else if (st) {
      const loading = typeof p.ld === 'number' && p.ld < 100;
      if (st.peerReady) { peerMsg = peerName + ' confirmou' + (loading ? ' · baixando as peças' : '') + tail; peerCls += ' ok'; }
      else peerMsg = (loading ? 'baixando as peças' : 'escolhendo') + tail;
      if (st.peerReady !== lastPeerReady) {
        if (st.peerReady && lastPeerReady === false) sound('ready', mySet);
        lastPeerReady = st.peerReady;
      }
    }
    setText('c-peer-ready', peerMsg);
    const pl = $('c-peer-linha');
    if (pl.className !== peerCls) pl.className = peerCls;
    $('c-outro').classList.toggle('caiu', !!mp.lost);

    // Last game of this room, if any (the next one swaps the colors).
    const last = st && st.result && st.names && st.myColor ? lastGameLine(st) : '';
    setText('c-last', last);
    toggle('c-last', !!last);
    fitLastLine(!!last);

    // While there is no 3D yet (or the ceremony waits a moment for the chosen
    // set): "preparando o tabuleiro…" over the board area. Not during the 2D
    // arrival, which covers the screen anyway.
    const cheg = !!(chegada && !chegada.out);
    let intro = '';
    if (viewState === 'failed' || loadFailed || cheg) intro = '';
    else if (!ns.ready || viewState !== 'ok') intro = 'preparando o tabuleiro';
    else if (assembleWaiting()) intro = 'baixando as peças';
    toggle('c-intro', !!intro);
    if (intro) setText('c-intro-msg', intro);
    document.body.classList.toggle('lobby-wait', !!intro || cheg);
    lobbyCerSync();

    // The panel may change height (last-game line): keep the board between the bars.
    // F4b: the top bar too (the Efeito 3D chip takes 2 lines while reduced
    // motion holds it off; without this the view kept the old top inset).
    const ph = Math.round($('c-panel').getBoundingClientRect().height);
    const th = $('c-top').offsetHeight;
    if (ph !== lobbyPanelH || th !== lobbyTopH) { lobbyPanelH = ph; lobbyTopH = th; setInsetsNow(); }
  }

  // "CLÁSSICO" -> "Clássico" (the registries' names are in capitals; the Palco has no caps lock).
  function nice(name) {
    const t = String(name || '');
    return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  }

  // A carousel's line above the name: the label, or what is wrong / loading
  // instead of it; the 2 px bar under the name while a download runs (pct, -1 = none).
  const carBar = Object.create(null);
  function carSub(id, sub, bad, warn, pct) {
    setText(id + '-sub', sub);
    setClass(id + '-sub', 'car-sub' + (bad ? ' bad' : warn ? ' warn' : ''));
    const el = $(id);
    el.classList.toggle('com-sub', !!sub);
    el.classList.toggle('carregando', pct >= 0);
    const v = pct >= 0 ? Math.max(0.04, pct / 100).toFixed(3) : '';
    if (v && carBar[id] !== v) { carBar[id] = v; $(id + '-bar').style.transform = 'scaleX(' + v + ')'; }
  }

  // "Última: Ana venceu (xeque-mate) · agora você joga de pretas" (spec 3.5).
  // Built here from st.result (names as typed, no capitals).
  function lastGameLine(st) {
    const r = st.result;
    const peer = peerNameNow();
    const why = (REASON_TEXT[r.reason] || r.reason || '').toLowerCase();
    let who;
    if (r.reason === 'abandoned') who = 'encerrada sem resultado';
    else if (!r.winner) who = r.reason === 'agreement' ? 'empate combinado' : 'empate (' + why + ')';
    else if (r.reason === 'resign') who = r.winner === st.myColor ? peer + ' desistiu' : 'você desistiu';
    else who = (r.winner === st.myColor ? 'você venceu' : peer + ' venceu') + ' (' + why + ')';
    return 'Última: ' + who + ' · agora você joga de ' + (other(st.myColor) === 'w' ? 'brancas' : 'pretas');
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
  // F5c: on the host's SALA the procedural Brinquedo is not built (one
  // main-thread task of 0.2-0.7 s at CPU 4x, no download to hide): it is
  // built when the SALA is left (initSala's screen hook). Downloads go on.
  const salaDeferred = new Set();
  function loadFrom(reg, kind, id) {
    if (!reg || !id) return;
    if (kind === 'set' && id === FALLBACK_SET && screen === 'sala') { salaDeferred.add(id); return; }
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
      if (st && st.meReady) { flash('Cancele o Pronto para trocar as peças'); return; }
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
    if (assembleDue) chegadaStart(); // F5c: the 2D arrival, once per new partner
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
    // F5c: the 2D arrival hands over to the 3D (chegadaSai), not before.
    if (chegada && !chegada.out) return;
    if (!v || viewState !== 'ok' || !lobbyShown || assembleWaiting()) return;
    if (typeof v.playAssembly !== 'function') { assembleDue = false; log('cerimônia: vista sem playAssembly'); return; }
    // F5c (spec 3.3): after the lobby's mount, the prewarm gets up to 2.5 s
    // (warmGate), covered by the 2D arrival; the host no longer mounts or
    // warms on the SALA. A ceremony still cold is covered by the view's own
    // warmNow() (a pause before its first frame, not a jump).
    if (performance.now() - assembleSince < CHEGADA_MAX_MS && !warmGateCheck()) return;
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
    // never stuck "assembling" (+3 s: the stall time view3d may absorb, anim.js)
    setTimeout(() => done('tempo esgotado'), ASSEMBLY_MS + 5500);
  }

  // F5c (spec 3.3): "3D ready" for the first ceremony = mounted, the lobby
  // scene set, and the prewarm resolved or 2.5 s passed (whichever first).
  // Asked once per pairing, right after the lobby's mount.
  const WARM_GATE_MS = 2500;
  let warmGate = null;   // { for, done, t0, how }
  function warmGateCheck() {
    if (!assembleFor) return true;
    if (warmGate && warmGate.for === assembleFor) return warmGate.done;
    const v = V();
    if (!v || viewState !== 'ok' || !lobbyShown || screen !== 'conectado') return false;
    const g = { for: assembleFor, done: false, t0: performance.now(), how: '' };
    warmGate = g;
    if (typeof v.prewarmAll !== 'function') { g.done = true; g.how = 'sem prewarmAll'; return true; }
    const fin = (how) => {
      if (g.done) return;
      g.done = true;
      g.how = how;
      g.ms = Math.round(performance.now() - g.t0);
      log('cerimônia: aquecimento ' + how + ' em ' + g.ms + ' ms');
      soon();
    };
    let p;
    try { p = Promise.resolve(v.prewarmAll()); } catch (e) { p = Promise.resolve(false); }
    p.then((ok) => fin(ok ? 'pronto' : 'incompleto'), () => fin('erro'));
    setTimeout(() => fin('no limite de 2,5 s'), WARM_GATE_MS);
    return false;
  }

  // -- The 2D arrival (F5c, spec-palco 3.3) ---------------------------------------
  // At the pairing (show('conectado') on welcome/hello, once per new partner)
  // ONE set of classes goes on <body> (p2d-chegada + p2d-anf | p2d-conv) and
  // everything else is animation-delay in css/sala.css: CSS animations of
  // transform/opacity on HTML elements run on the compositor and keep going
  // while the main thread is stuck in the 3D mount; a setTimeout would not.
  // JS acts again only to hand over to the 3D (chegadaSai): at >= 3600 ms
  // (host; guest 2900; reduced motion 900) once the 3D is ready, or at 6000
  // ms whatever happens. A tap on the stage skips to the names (p2d-ff) and,
  // with the 3D ready, hands over at once.
  const CHEGADA_MAX_MS = 6000;
  const P2D_CLASSES = ['p2d-chegada', 'p2d-anf', 'p2d-conv', 'p2d-sai', 'p2d-ff'];
  let chegada = null;       // { t0, anf, rm, min, out, ff, outAt, why }
  let chegadaLast = null;   // the last one (debug)
  let dicaFor = null;       // the room that already had "Escolham as peças"
  let chegadaHold = false;  // ?dev only (debug.chegadaHold): no hand-over while set

  function chegadaStart() {
    const mp = room();
    if (!mp || !mp.peer) return;
    const anf = mp.role === 'host';
    const rm = reducedNow();
    const b = document.body;
    const peerSet = knownSet(mp.peer.set) ? mp.peer.set : DEFAULT_SET;
    p2dFill(mp.name, mp.peer.name, mySet, peerSet);
    $('p2d-outro-sub').textContent = anf ? 'chegou' : 'chamou você';
    $('p2d-placar').classList.remove('tem');
    b.classList.remove(...P2D_CLASSES, 'p2d-sala');
    void $('palco2d').offsetWidth;   // restart
    b.classList.add('p2d-chegada', anf ? 'p2d-anf' : 'p2d-conv', 'lobby-cer');
    // The 3D under the 2D stage draws no frame (a frame's first use of each
    // program is a synchronous compile, seconds under load): the view's idle
    // prewarm compiles in the background meanwhile (warmGate waits for it).
    const v = V();
    if (v && typeof v.setVisible === 'function') v.setVisible(false);
    const c = { t0: performance.now(), anf, rm, min: rm ? 900 : anf ? 3600 : 2900, out: false, ff: false, outAt: 0, why: '' };
    chegada = c;
    chegadaLast = c;
    log('chegada 2D (' + (anf ? 'anfitrião' : 'convidado') + ', ' + (mp.peer.name || '?') + ')');
    // Sounds: JS timers, so a late one (main thread busy) is dropped.
    const at = (ms, name) => {
      if (ms <= 0) { sound(name, mySet); return; }
      setTimeout(() => { if (chegada === c && !c.out && !c.ff && performance.now() - c.t0 <= ms + 300) sound(name, mySet); }, ms);
    };
    if (anf) at(0, 'ready');
    at(anf ? 300 : 0, 'assemble');
    if (!rm) at(anf ? 1900 : 1200, 'land');
    // The pair's score on this phone (asked now, shown from 2160 / 1460 ms if any).
    const showAt = rm ? 900 : anf ? 2160 : 1460;
    try {
      headToHead([mp.name, mp.peer.name]).then((r) => {
        const n = (x) => (Number(x) > 0 ? Math.floor(Number(x)) : 0);
        if (chegada !== c || c.out || !r || !n(r.total)) return;
        $('p2d-pl-eu').textContent = String(n(r.a));
        $('p2d-pl-outro').textContent = String(n(r.b));
        const el = $('p2d-placar');
        el.style.animationDelay = Math.max(0, Math.round(showAt - (performance.now() - c.t0))) + 'ms';
        el.classList.add('tem');
      }, () => { /* no score: nothing shows */ });
    } catch (e) { /* no history */ }
    setTimeout(soon, c.min + 20);
    setTimeout(soon, CHEGADA_MAX_MS + 20);
  }

  // The 3D can take over: mounted, the lobby scene set, warmed (or 2.5 s), the chosen set here.
  function chegadaPronta() {
    return viewState === 'ok' && !!V() && lobbyShown && warmGateCheck() && !assembleWaiting();
  }

  function chegadaTick() {
    const c = chegada;
    if (!c || c.out || screen !== 'conectado') return;
    const el = performance.now() - c.t0;
    if (viewState === 'ok' && lobbyShown) warmGateCheck();   // the prewarm starts right after the mount
    if (chegadaHold) return;   // ?dev: screenshots of the arrival frozen on a frame
    const failed = viewState === 'failed' || loadFailed;
    if ((el >= c.min || c.ff) && chegadaPronta()) chegadaSai('3D pronto');
    else if ((el >= c.min || c.ff) && failed) chegadaSai('3D falhou');
    else if (el >= CHEGADA_MAX_MS) chegadaSai('limite de 6 s, sem 3D');
  }

  function chegadaSai(why) {
    const c = chegada;
    if (!c || c.out) return;
    c.out = true;
    c.outAt = performance.now();
    c.why = why;
    log('chegada: entrega ao 3D em ' + Math.round(c.outAt - c.t0) + ' ms (' + why + ')');
    const v = V();
    if (v && typeof v.setVisible === 'function' && screen === 'conectado') v.setVisible(true);
    maybeAssemble();   // the 3D ceremony starts now (a cold scene warms before its first frame)
    document.body.classList.add('p2d-sai');
    setTimeout(() => chegadaFim(c), 560);
  }

  function chegadaFim(c) {
    if (chegada !== c) return;
    chegada = null;
    document.body.classList.remove(...P2D_CLASSES);
    if (screen === 'conectado') update();
  }

  function chegadaReset(why) {
    if (chegada) log('chegada interrompida (' + why + ')');
    chegada = null;
    document.body.classList.remove(...P2D_CLASSES);
  }

  // A tap on the stage during the arrival: straight to the names (VS, still), and
  // with the 3D ready, hand over now.
  function chegadaSkip() {
    const c = chegada;
    if (!c || c.out || c.ff) return;
    c.ff = true;
    document.body.classList.add('p2d-ff');
    log('chegada pulada por toque');
    chegadaTick();
  }

  // Lobby bars hidden and without taps during the arrival and the 3D ceremony
  // (spec 3.4). The first time in a room, "Escolham as peças" for 4 s once they show.
  function lobbyCerSync() {
    const b = document.body;
    const cer = screen === 'conectado' && (!!chegada || assembling);
    if (b.classList.contains('lobby-cer') === cer) return;
    b.classList.toggle('lobby-cer', cer);
    const mp = room();
    if (!cer && mp && dicaFor !== mp && screen === 'conectado') {
      dicaFor = mp;
      const panel = $('c-panel');
      panel.classList.add('dica');
      setTimeout(() => panel.classList.remove('dica'), 5000);
    }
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

  // F5c: html.rm whenever motion is reduced, by the system OR by AJUSTES (the
  // CSS of every package only writes html.rm rules). The view gets the AJUSTES
  // override only (it reads the system setting itself).
  function applyPrefs() {
    document.documentElement.classList.toggle('rm', reducedNow());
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

  // The system setting changed while the page is open (matchMedia 'change').
  function onSystemMotion() {
    applyPrefs();
    log('movimento reduzido do sistema: ' + (systemReduced() ? 'ligado' : 'desligado'));
    if (ajOpen) renderSettings();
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
      ? 'no celular agora: ' + (systemReduced() ? 'ligado' : 'desligado')
      : 'sem pulos nem confete; tudo aparece devagar');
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
    setText('aj-dpr-mode', fixed ? 'fixa' : 'automática');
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

  // F5c: sentence case (no caps lock in the interface).
  const REASON_TEXT = {
    mate: 'xeque-mate',
    stalemate: 'afogamento',
    insufficient: 'material insuficiente',
    threefold: 'três repetições',
    fifty: 'regra dos 50 lances',
    resign: 'desistência',
    agreement: 'empate combinado',
    abandoned: 'sem resultado'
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

  // F5c: a piece silhouette from the sprite at the top of <body> (index.html).
  // setId 'brinquedo' -> the Brinquedo symbols; any other set (Latão in ?dev
  // too) -> Clássico. type: 'k','q','r','b','n','p' or 'rei','dama',...
  // cls: e.g. 'sil-claro' / 'sil-escuro' / 'sil-outro'. Returns markup.
  const PIECE_PT = { k: 'rei', q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo', p: 'peao' };
  function pieceSvg(setId, type, cls) {
    const t = PIECE_PT[String(type || '').toLowerCase()] || (Object.values(PIECE_PT).indexOf(type) >= 0 ? type : 'peao');
    const set = setId === 'brinquedo' ? 'brinquedo' : 'classico';
    return '<svg viewBox="0 0 100 100"' + (cls ? ' class="' + String(cls).replace(/[^\w -]/g, '') + '"' : '') +
      ' aria-hidden="true"><use href="#p-' + set + '-' + t + '"/></svg>';
  }

  function peerNameNow() {
    const st = mst();
    if (st && st.names && st.myColor) return st.names[other(st.myColor)] || '?';
    const mp = room();
    return mp && mp.peer ? mp.peer.name : 'o outro jogador';
  }

  // "VOCÊ VENCEU · xeque-mate" etc. (lobby line and end card).
  // F5c: names as typed (no caps), no article, no gender.
  function winnerText(st) {
    const r = st.result;
    if (!r) return '';
    if (r.reason === 'abandoned') return 'Encerrada sem resultado';
    if (!r.winner) return 'Empate';
    if (r.reason === 'resign') {
      return r.winner === st.myColor ? peerNameNow() + ' desistiu · você venceu' : 'Você desistiu';
    }
    return r.winner === st.myColor ? 'Você venceu' : peerNameNow() + ' venceu';
  }

  // "Ana venceu (xeque-mate)" (the lobby's "Última" line reads it).
  function resultLine(st) {
    const r = st.result;
    if (r && (r.reason === 'resign' || r.reason === 'abandoned')) return winnerText(st);
    if (r && r.reason === 'agreement') return 'Empate combinado';
    return winnerText(st) + ' (' + (REASON_TEXT[r.reason] || r.reason) + ')';
  }

  // -- Loading the 3D (src/bridge.js) -----------------------------------------

  function onReady() {
    loadFailed = false;
    toggle('load-err', false);
    runPendingResume();
    if (viewState !== 'loading' || !ns.view3d) return;
    const v = ns.view3d;
    if (typeof v.setGame === 'function') v.setGame(screen === 'jogo');
    v.setVisible((screen === 'jogo' || screen === 'conectado') && !(chegada && !chegada.out)); // F5c: not under the 2D arrival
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
    // F5c (spec 3.1): no 3D on the host's SALA: no prewarm there, and the
    // mount waits until the screen leaves it (mountGated).
    if (typeof v.setWarmHold === 'function') v.setWarmHold(screen === 'sala');
    mountGated(() => v.mount($('board')).then(() => {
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

  // F5c: the host's SALA no longer mounts at all (mountGated); this alignment
  // now only covers the invite kept up on the game screen (invitingInGame).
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
    // F5c: held because the SALA was up. Once it isn't, the arrival's first
    // frame goes to the screen (rAF, then a task after it) before the mount
    // freezes the main thread; the arrival then runs on the compositor.
    if (mountWait.sala) {
      if (screen === 'sala') return;
      const fn = mountWait.fn;
      mountWait = null;
      log('vista 3D: montagem liberada (' + screen + ')');
      let went = false;
      const go = () => {
        if (went) return;
        went = true;
        setTimeout(() => {
          // back on the SALA in the meantime (the guest left at once): hold it again
          if (screen === 'sala') { mountWait = { fn, sala: true, since: performance.now() }; log('vista 3D: montagem adiada de novo (voltou à SALA)'); return; }
          fn();
        }, 0);
      };
      requestAnimationFrame(go);
      setTimeout(go, 1000);   // a hidden page has no frames
      return;
    }
    const li = ns.native && ns.native.lastInvite;
    const fresh = !!(li && li.at && Date.now() - li.at < 150);
    if (nfcInviteUp() && !fresh && performance.now() - mountWait.since < MOUNT_ALIGN_MAX_MS) return;
    const fn = mountWait.fn;
    mountWait = null;
    setTimeout(fn, 0);   // after this tick: the setInvite it just sent is out
  }

  // F5c (spec 3.1): the mount is not allowed while screen === 'sala' (the 3D
  // is not shown there, and its 2-5 s freeze dropped the NFC invite, TTL 3 s).
  // It runs right after the SALA is left (mountAlignCheck). Elsewhere as
  // before (mountAligned: the host's invite kept on the game screen).
  function mountGated(fn) {
    if (screen === 'sala') {
      mountWait = { fn, sala: true, since: performance.now() };
      log('vista 3D: montagem adiada até sair da SALA');
      return;
    }
    mountAligned(fn);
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

  // F5c: a short sheet at the foot, "O 3D não carregou (motivo)." + Recarregar
  // (the whole sheet reloads). Sentence case whatever the caller wrote.
  function showLoadError(text) {
    let t = String(text || '').trim();
    t = t.charAt(0).toUpperCase() + t.slice(1);
    if (t && !/[.!?…]$/.test(t)) t += '.';
    $('load-err-msg').textContent = t;
    toggle('load-err', true);
  }

  function onLoadError() {
    if (ns.ready) return;
    loadFailed = true;
    showLoadError(ns.loadError ? 'O 3D não carregou (' + ns.loadError + ').' : 'O 3D não carregou.');
    update();
  }

  // -- View helpers --------------------------------------------------------------

  // Real heights of the bars, so the board fits between them. F5c: one
  // function per package (lobbyInsets: SALA+LOBBY, gameInsets: PARTIDA+FIM),
  // each returning {top, bottom} in CSS px; setInsetsNow only dispatches.
  function boardH() { return $('board').clientHeight || window.innerHeight; }

  function lobbyInsets() {
    // Layout boxes, not getBoundingClientRect: the panel slides in with a
    // CSS transform (lpanel-in, 420 ms), and a measure taken mid-slide (at
    // show() and +300 ms) framed the board ~140 px too low, with the
    // player's own back rank hidden behind the panel until the next resize.
    const t = $('c-top'), p = $('c-panel');
    return { top: t.offsetTop + t.offsetHeight, bottom: boardH() - p.offsetTop };
  }

  function gameInsets() {
    // F5c: the band between the two HUD blocks (the bottom one includes the
    // last move), 8 px of air each side. Layout boxes (offsetTop: fixed
    // elements, no transform): hugHud moves the blocks only visually, so the
    // camera never chases them.
    const t = $('g-top'), b = $('g-bottom');
    // P1: + the pixels the hint's card needs on a short screen (dicaAjustar)
    return { top: t.offsetTop + t.offsetHeight + 8, bottom: boardH() - b.offsetTop + 8 + dicaShift };
  }

  // F5c (spec 4.6.3): the HUD hugs the board. With zoom 1, the PADRÃO view
  // and no gesture, each block slides (translateY, 260 ms) towards the board
  // until 16 px from it, only towards it, at most 140 px. Visible top = the far
  // rank's centre − half a square − 1.15 × its width (the pieces' height);
  // bottom = the near rank's centre + half a square + 8. Any other view: back
  // to the edges.
  const HUG_MAX = 140;
  let hugTimer = null;
  let hug = { top: 0, bottom: 0 };
  let viewZoom = 1, viewCustom = false;
  function hugSoon(ms) {
    clearTimeout(hugTimer);
    hugTimer = setTimeout(hugHud, ms == null ? 350 : ms);
  }
  function boardBox() {
    const v = V();
    const st = mst();
    if (!v || typeof v.projectSquare !== 'function' || !st) return null;
    const black = st.myColor === 'b';
    const far = black ? '1' : '8', near = black ? '8' : '1';
    const ps = (r) => ['a' + r, 'h' + r].map(sq => v.projectSquare(sq)).filter(Boolean);
    const F = ps(far), N = ps(near);
    if (F.length < 2 || N.length < 2) return null;
    return {
      top: Math.min(...F.map(p => p.y - p.h / 2 - (p.plano ? 0 : 1.15 * p.w))),
      bottom: Math.max(...N.map(p => p.y + p.h / 2 + 8)),
      cy: (Math.min(...F.map(p => p.y)) + Math.max(...N.map(p => p.y))) / 2
    };
  }
  function hugHud() {
    let top = 0, bottom = 0;
    const ok = screen === 'jogo' && viewState === 'ok' && !sheetOpen && !document.body.classList.contains('g-ended') &&
      (viewPreset === 'padrao' || viewPreset === 'classica') && viewZoom === 1 && !viewCustom && !(V() && V().isGesturing && V().isGesturing());
    const box = ok ? boardBox() : null;
    if (box) {
      const t = $('g-top'), b = $('g-bottom');
      const tBottom = t.offsetTop + t.offsetHeight;
      top = Math.round(Math.max(0, Math.min(HUG_MAX, box.top - 16 - tBottom)));
      // F5c: the gesture hint rides just above the bottom block: its height
      // counts, or the hug would carry it onto the near rank.
      const hintH = hintOn ? $('g-hint').offsetHeight + 12 : 0;
      bottom = Math.round(Math.max(0, Math.min(HUG_MAX, b.offsetTop - hintH - (box.bottom + 16))));
    }
    if (top === hug.top && bottom === hug.bottom) return;
    hug = { top, bottom };
    $('g-top').style.transform = top ? 'translateY(' + top + 'px)' : '';
    $('g-bottom').style.transform = bottom ? 'translateY(' + (-bottom) + 'px)' : '';
  }

  function setInsetsNow() {
    const v = V();
    if (!v || (screen !== 'jogo' && screen !== 'conectado')) return;
    const r = screen === 'conectado' ? lobbyInsets() : gameInsets();
    if (r && r.top > 0 && r.bottom > 0) v.setInsets({ top: Math.round(r.top), bottom: Math.round(r.bottom) });
  }

  function pushHighlights() {
    const v = V();
    if (!v) return;
    v.setHighlights({
      selected: sel,
      targets: targets.map(t => ({ sq: t.to, capture: !!t.capture })),
      lastMove: hl.lastMove,
      check: hl.check,
      // P1: the professor's hint (mine only; the other phone never draws it)
      dica: dicaArrow()
    });
  }
  function dicaArrow() {
    const d = dicaNaTela();
    return d ? { de: d.lance.de, para: d.lance.para } : null;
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
    el.style.top = '';
    el.textContent = text;
    el.classList.remove('gelo');
    el.classList.remove('on');
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 2200);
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
    fimReset(); // F5c: a new (or resumed) game, a new end (and the board back in place)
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
    const t = 'Você joga de ' + corPt(e.myColor);
    if (screen === 'jogo') { toast(t); scheduleStartPulse(); }
    else pendingStartToast = t;
    update();
  }

  // F5c: 'brancas' / 'pretas' (lowercase, the HUD and the sentences).
  function corPt(c) { return c === 'w' ? 'brancas' : 'pretas'; }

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

  const PRESETS = ['padrao', 'cima', 'baixa', 'classica'];
  const PRESET_NAME = { padrao: 'Padrão', cima: 'De cima', baixa: 'Baixa', classica: 'Clássica' };

  function hasPresets() {
    const v = V();
    return !!(v && typeof v.setPreset === 'function');
  }

  function onViewChange(s) {
    if (s && PRESET_NAME[s.preset]) viewPreset = s.preset;
    dicaVista(s);
    // F5c: what hugHud needs (zoom 1, the preset's own view).
    if (s && typeof s.zoom === 'number') viewZoom = s.zoom;
    if (s) viewCustom = !!s.custom;
    if (screen === 'jogo') { setText('g-view-name', PRESET_NAME[viewPreset]); hugSoon(); }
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
    dicaRefit();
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
    if (hintOn || (!force && hintDone) || !hasPresets() || viewPreset === 'classica') return; // no camera to move there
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
    // F5c: inside the bottom block, just above it (CSS): it follows hugHud.
    toggle('g-hint', true);
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    hintOn = true;
    hugHud();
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
    hugSoon(0);
  }

  function onMatchMove(e) {
    const st = mst();
    const info = e.info;
    dicaGuard('lance'); // P1: a move drops the hint (not spent)
    promo = null;
    sel = null;
    targets = [];
    hl.lastMove = { from: info.from, to: info.to };
    hl.check = st && st.game && st.game.inCheck() ? st.game.kingSquare(st.game.turn()) : null;
    pushHighlights();
    if (e.by === 'peer') buzz(30);
    // My move got me out of the check: a check band still on screen would say
    // "Xeque!" about a position that is gone.
    if (e.by === 'me') xequeOff();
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
        // F5c (Mesa, calm): the check band on the edge of the board, on the
        // phone that got the check. Not when that move ends the game (mate, or
        // a perpetual check that makes the threefold / fifty-move draw): the
        // end card takes over.
        if (kingSq && !res && gen === posGen && st && info.color !== st.myColor) xequeCutIn();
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
    dicaGuard('sync'); // P1: only if the position changed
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
    // P1: the hint goes, the engine Worker is terminated (memory)
    if (PROF()) { try { PROF().fimDaPartida(); } catch (err) { console.error(err); } }
    dicaReq = null;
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
    toast(e.ok ? 'Empate aceito' : 'Empate recusado: o jogo segue');
    update();
  }

  // -- F5c: check band, turn beam, tap ring ------------------------------------------

  // The check, calm (direção Mesa, at Tiago's request; it replaced the Palco
  // cut-in): a narrow --xeque band, "Xeque!" + the piece that gives it ("cavalo
  // em c2"), slides in against the edge of the board on my side (the projected
  // near rank, same measure as hugHud), holds 1,2 s and settles into the state
  // text below. 1900 ms of CSS (transform/opacity), no shake, no flash, never
  // takes the touch, not rendered at rest. "Rápida" or reduced motion: no band
  // (the red edge and "sua vez · saia do xeque" still say it). The class keeps
  // its old name (s-cutin): test hooks and benches wait for it.
  const XF_H = 52;          // .g-xfaixa height (css/partida.css)
  const XF_MS = 1900;
  let cutTimer = null;

  // "cavalo em c2" (the piece(s) giving check, the moved one first); '' when
  // the position has no check (test hook) or the rules can't say.
  function xequeQuem(st) {
    const g = st && st.game;
    if (!g || typeof ns.Chess !== 'function') return '';
    try {
      if (!g.inCheck()) return '';
      const ch = new ns.Chess(g.fen());
      const by = other(g.turn());
      const sqs = typeof ch.attackers === 'function' ? (ch.attackers(g.kingSquare(g.turn()), by) || []).slice() : [];
      const info = lastMoveInfo(st);
      const first = info ? (info.castle && sqs.indexOf(info.castle.rookTo) >= 0 ? info.castle.rookTo : info.to) : null;
      sqs.sort((a, b) => (b === first) - (a === first));
      return sqs.map((sq) => {
        const p = ch.get(sq);
        return p && NOME_PECA[p.type] ? NOME_PECA[p.type] + ' em ' + sq : null;
      }).filter(Boolean).join(' e ');
    } catch (e) { return ''; }
  }

  // Top of the band. It touches the board's near edge from below (6 px over
  // the squares' edge = the frame), so it never hides my own back rank: the
  // king in check is there. With room before my HUD (4 px of air) it sits in
  // that gap; without it (HUD hugging at 16 px: small phones) it covers my
  // name row and ends right above "sua vez · saia do xeque", where it
  // settles. Never above the top block. No projection (no view): above my HUD.
  function xequeTop() {
    const hudTop = $('g-bottom').getBoundingClientRect().top;
    const stateTop = $('g-turn-text').getBoundingClientRect().top;
    const topMin = $('g-top').getBoundingClientRect().bottom + 4;
    let box = null;
    try { box = boardBox(); } catch (e) { box = null; }
    let top;
    if (!box) top = hudTop - 8 - XF_H;
    else {
      top = box.bottom - 8 - 6;
      if (top + XF_H > hudTop - 4) top = stateTop - 2 - XF_H;
    }
    top = Math.max(top, topMin);
    return Math.round(Math.min(top, window.innerHeight - XF_H));
  }

  function xequeCutIn() {
    if (screen !== 'jogo' || reducedNow() || prefs.anim === 'rapida') return;
    const el = $('s-jogo');
    const fx = $('g-xfaixa');
    el.classList.remove('s-cutin');
    setText('g-xquem', xequeQuem(mst()));
    fx.style.top = xequeTop() + 'px';
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('s-cutin');
    clearTimeout(cutTimer);
    cutTimer = setTimeout(() => el.classList.remove('s-cutin'), XF_MS + 50);
  }

  function xequeOff() {
    clearTimeout(cutTimer);
    $('s-jogo').classList.remove('s-cutin');
  }

  let beamKey = '';
  // Once per change of turn: amber rises (I just played), ice comes down (it's me now).
  function turnBeam(st, playing) {
    const g = st.game;
    const key = (st.gid || '') + ':' + g.ply();
    if (key === beamKey) return;
    const first = !beamKey || beamKey.split(':')[0] !== String(st.gid || '');
    beamKey = key;
    if (first || !playing || reducedNow() || g.ply() === 0) return;
    const el = $('g-beams');
    el.classList.remove('sobe', 'desce');
    void el.offsetWidth;
    el.classList.add(g.turn() === st.myColor ? 'desce' : 'sobe');
  }

  // A 64 px ring where my finger touched the board (520 ms).
  function tapRing(e) {
    if (screen !== 'jogo' || !e.isPrimary || reducedNow() || promo || sheetOpen || dlgOpen() || histOpen || ajOpen) return;
    if (document.body.classList.contains('g-ended') && !fimVer) return;
    const d = document.createElement('div');
    d.className = 'g-tap';
    d.style.left = Math.round(e.clientX) + 'px';
    d.style.top = Math.round(e.clientY) + 'px';
    $('s-jogo').appendChild(d);
    setTimeout(() => d.remove(), 620);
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
    if (e.target === $('board') || e.target.id === 'board2d') return;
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
      toast('Lance não aceito');
      clearSel();
    }
    return info;
  }

  function openPromo(from, to) {
    promo = { from, to };
    // F5c: the pieces in my set (silhouettes from the sprite).
    const st = mst();
    const my = st && st.myColor;
    const set = (st && st.sets && st.sets[my]) || setOfColor(my);
    const cls = my === 'b' ? 'sil-escuro' : 'sil-claro';
    document.querySelectorAll('#g-promo .p-sil').forEach((el) => { el.innerHTML = pieceSvg(set, el.dataset.t, cls); });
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
    const st = mst();
    if (st && st.myColor) sound('ui', setOfColor(st.myColor));
    doPlay(uci);
    update();
  }

  // -- Menu ⋯ and dialogs -----------------------------------------------------------

  function openSheet() { sheetOpen = true; hideGestureHint(); update(); }
  function closeSheet() { sheetOpen = false; update(); }

  function dlgOpen() { return !$('dlg').classList.contains('hidden'); }

  // F5c: a short sheet. {title, msg, yes, onYes, perigo}: perigo (default
  // true: every confirmation today has no way back) draws the action in red
  // outline; perigo: false draws it as the amber primary.
  function askConfirm(o) {
    $('dlg-title').textContent = o.title;
    $('dlg-msg').textContent = o.msg || '';
    $('dlg-yes').textContent = o.yes || 'OK';
    $('dlg-yes').className = o.perigo === false ? 'btn1' : 'btn-perigo';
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
      title: 'Sair da partida?',
      msg: 'Conta como desistência: ' + peerNameNow() + ' vence. Vocês continuam na sala.',
      yes: 'Desistir e sair',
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
      title: 'Desistir?',
      msg: peerNameNow() + ' vence a partida.',
      yes: 'Desistir',
      onYes() { if (ns.match.resign()) log('DESISTIR'); update(); }
    });
  }

  function offerDrawClick() {
    sheetOpen = false;
    // F5c: the state says it (HUD + this sheet), no toast on success.
    if (ns.match.offerDraw()) log('empate oferecido');
    else toast('Só dá para propor empate logo depois do seu lance');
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
    if (now.listening && now.blocked === 'reduced') notice('Movimento reduzido: efeito 3D desligado');
    else if (now.listening) notice('Efeito 3D ligado');
    else if (now.status === 'desligado') notice('Efeito 3D desligado');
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

  // F5c: the support line under "Efeito 3D" in the ⋯ sheet (the switch shows on/off).
  function tiltLabel(s) {
    if (!s) return 'indisponível agora';
    // F4b: reduced motion holds the parallax off (tilt.js getState().blocked).
    if (s.blocked === 'reduced') return 'desligado pelo movimento reduzido';
    if (s.listening) return s.status === 'sem sensor' ? 'o giroscópio não mandou dados' : 'o tabuleiro segue o celular';
    switch (s.status) {
      case 'pedindo permissão': return 'pedindo permissão…';
      case 'negado': return 'o iPhone negou: feche e abra o Safari';
      case 'sem API': return 'sem giroscópio neste navegador';
      case 'erro na permissão': return 'não deu para pedir: toque de novo';
      default: return 'desligado';
    }
  }

  // One toast when the gyroscope ends up somewhere the player should know.
  function watchTilt(s) {
    if (!s || s.status === lastTiltStatus) return;
    const prev = lastTiltStatus;
    lastTiltStatus = s.status;
    if (prev === null) return;
    if (s.status === 'negado') notice('O iPhone negou o giroscópio: feche e abra o Safari para pedir de novo');
    else if (s.status === 'sem sensor') notice('O giroscópio não mandou dados');
    else if (s.status === 'erro na permissão') notice('Não deu para pedir o giroscópio');
    else if (s.status === 'sem API') notice('Este navegador não tem giroscópio');
    // F4b: the outcomes that only come after the click (the permission
    // prompt answered; reduced motion holding it off).
    else if (s.status === 'movimento reduzido') notice('Movimento reduzido: efeito 3D desligado');
    else if (prev === 'pedindo permissão' && s.listening) notice('Efeito 3D ligado');
  }

  // F4b/F5c: the lobby chip "Efeito 3D" with a switch; under it, in t13, what
  // holds it off or what it is waiting for (the switch shows on / off).
  function chipText(s) {
    if (!s) return ['Efeito 3D', ''];
    if (s.blocked === 'reduced') return ['Efeito 3D', 'movimento reduzido'];
    if (s.listening) return ['Efeito 3D', s.status === 'sem sensor' ? 'sem sensor' : ''];
    switch (s.status) {
      case 'pedindo permissão': return ['Efeito 3D', 'pedindo…'];
      case 'negado': return ['Efeito 3D', 'o iPhone negou'];
      case 'sem API': return ['Efeito 3D', 'sem giroscópio'];
      case 'erro na permissão': return ['Efeito 3D', 'erro na permissão'];
      default: return ['Efeito 3D', ''];
    }
  }

  function updateTiltChip(s) {
    const [t, sub] = chipText(s);
    setText('c-tilt-t', t);
    setText('c-tilt-s', sub);
    toggle('c-tilt-s', !!sub);
    const on = !!(s && s.listening && !s.blocked && s.status !== 'sem sensor');
    setClass('c-tilt', 'chip l-tilt' + (on ? ' on' : s && (s.blocked || s.status === 'negado' || s.status === 'sem sensor') ? ' warn' : ''));
    const btn = $('c-tilt');
    if (btn.disabled !== !s) btn.disabled = !s;
    // Pressed = what the chip shows (a choice held off by reduced motion
    // reads DESLIGADO, so it is not "pressed" for a screen reader either).
    const pressed = String(!!(s && s.listening && !s.blocked));
    if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed);
  }

  // -- JOGO screen refresh ------------------------------------------------------------

  // F5c (Palco): no bars. Two blocks of text over the board, the turn as a
  // light on the edge (amber = me at the bottom, ice = the other at the top,
  // red when I am in check), the other's network state in their own line,
  // the last move as a sentence. Every write goes through setText/setClass/
  // toggle (only on change): this runs on every tick.
  function updateJogo(mp, net, st) {
    if (pendingStartToast) { toast(pendingStartToast); pendingStartToast = null; }
    const g = st && st.game;
    if (!g) return;
    const my = st.myColor;
    const peer = other(my);
    const names = st.names || {};
    const pName = names[peer] || '?';

    setText('g-peer', pName);
    setText('g-peer-color', corPt(peer) + peerDicaMark(st)); // P1: "pretas · 1 dica"
    setText('g-me', names[my] || mp.name || '?');
    setText('g-me-color', corPt(my));
    updateCaptures(st);

    const sil = net.peerSilence();
    const playing = st.phase === 'playing' && !st.result;
    const ended = st.phase === 'ended' && !!st.result;
    if (st.pending) { if (!pendingSince) pendingSince = performance.now(); } else pendingSince = 0;
    const late = pendingSince && performance.now() - pendingSince > PENDING_SHOW_AFTER;
    const myTurn = playing && g.turn() === my;
    const check = playing && g.inCheck();

    // Connection lost during the game: never over the board. A pill under the
    // top block ("Ana caiu da rede…"), the other's line goes dashed, the board
    // dims (opacity); SAIR only later, ENCERRAR SEM RESULTADO after 10 min.
    // F2: while a resume waits for the partner, the same pill says "voltando
    // à partida com Ana…"; the host also has the room's QR again (and keeps
    // the NFC invite alive). Guest whose host left / another phone took the
    // seat: a short sheet with the decision.
    let lt = '', lm = '', leaveNow = false, invite = false, dropped = false;
    if (st.phase === 'playing') {
      const peerBack = !!(mp.peer && !mp.peerLeft && !mp.lost && !mp.displaced && net.status === 'joined');
      if (resumeWait && peerBack) resumeWait = null; // 'resumed' may come a bit later (or never, old match.js)
      const host = mp.role === 'host';
      const serverDown = net.status !== 'joined';
      if (mp.displaced) {
        lt = 'Outro celular entrou no seu lugar';
        lm = 'Alguém abriu o convite desta sala em outro aparelho.';
        leaveNow = true;
      } else if (resumeWait) {
        const rn = resumeWait.name;
        lt = 'voltando à partida com ' + rn + '…';
        if (mp.error === 'supabase') lm = 'Supabase não configurado: preencha src/config.js';
        else if (mp.error === 'version') lm = 'versão diferente da do outro celular: recarreguem a página nos dois';
        else if (serverDown) lm = 'conectando ao servidor…';
        else if (host) lm = 'esperando ' + rn + ' voltar';
        else if (mp.full) lm = 'a sala está com outro aparelho: tentando de novo…';
        else lm = 'chamando ' + rn + '… o jogo precisa estar aberto no outro celular';
        invite = host;
        dropped = true;
      } else if (mp.role === 'guest' && mp.peerLeft) {
        lt = pName + ' saiu da sala';
        lm = 'O jogo foi fechado no outro celular. Se ' + pName + ' voltar, a partida continua.';
        leaveNow = true;
      } else if (!mp.peer || mp.peerLeft) {
        lt = pName + ' caiu da rede…';
        lm = 'esperando voltar';
        invite = host;
        dropped = true;
      } else if (mp.lost) {
        lt = serverDown ? 'conectando ao servidor…' : pName + ' caiu da rede…';
        lm = serverDown ? 'sem conexão com o servidor: reconectando' : 'sem resposta há ' + (sil === Infinity ? '?' : durText(sil));
        invite = host && !serverDown;
        dropped = true;
      }
    }
    if (lt && !lostSince) lostSince = performance.now();
    if (!lt) lostSince = 0;
    lostShown = !!lt;
    invitingInGame = !!lt && invite;

    // Turn light (classes on #s-jogo: t-me / t-other / s-xeque; off at the end
    // and while the connection is lost).
    setClass('s-jogo', playing && !lt ? (myTurn ? (check ? 't-me s-xeque' : 't-me') : 't-other') : '');
    $('s-jogo').classList.toggle('g-caiu', dropped);
    turnBeam(st, playing);

    // My line (bottom) and the other's (top).
    let me = '', meCls = '';
    if (!playing) me = ended && fimVer ? 'fim de partida' : '';
    else if (myTurn) { me = check ? 'sua vez · saia do xeque' : 'sua vez'; meCls = check ? 'xeque ponto' : 'voce ponto'; }
    else if (late) me = 'enviando…';
    setText('g-turn-text', me);
    setClass('g-turn-text', meCls);
    let pn = '', pnCls = '';
    if (!playing) pn = ended && fimVer ? 'fim de partida' : '';
    else if (dropped) { pn = 'caiu da rede…'; pnCls = 'caiu ponto'; }
    else if (net.status !== 'joined' || sil > 4) pn = 'conexão fraca…';
    else if (st.drawOffer && st.drawOffer.from === 'peer') { pn = 'propôs empate'; pnCls = 'outro ponto'; }
    else if (!myTurn && check) { pn = 'está em xeque'; pnCls = 'xeque ponto'; }
    else if (st.drawOffer && st.drawOffer.from === 'me') { pn = 'decide sobre o empate…'; pnCls = 'outro ponto'; }
    else if (!myTurn) { pn = 'está pensando…'; pnCls = 'outro ponto'; }
    setText('g-peer-note', pn);
    setClass('g-peer-note', pnCls);

    // The last move, from the state (also right after a resume or a sync). A
    // mate is the end's business, except while looking at the board after it.
    const mated = st.result && st.result.reason === 'mate';
    showLast(mated && !fimVer ? '' : lastMoveHtml(st));

    // VISÃO (a row of the ⋯ sheet): only with a view that has presets.
    toggle('g-view', hasPresets());
    setText('g-view-name', PRESET_NAME[viewPreset]);

    // Menu ⋯ (a short sheet; the board steps back while it is open).
    const tiltState = tiltNow();
    watchTilt(tiltState);
    toggle('g-sheet', sheetOpen);
    document.body.classList.toggle('g-menu-on', sheetOpen);
    if (sheetOpen) {
      const canOffer = playing && ns.match.canOfferDraw();
      $('m-draw').disabled = !canOffer;
      $('m-resign').disabled = !playing;
      $('m-tilt').disabled = !tiltState;
      setText('m-tilt-sub', tiltLabel(tiltState));
      setPressed('m-tilt', !!(tiltState && tiltState.listening && !tiltState.blocked));
      // F4b: not while reduced motion holds the effect off.
      toggle('m-recal', !!(tiltState && tiltState.listening && !tiltState.blocked));
      setPressed('m-som', !(ns.audio && ns.audio.muted));
      setText('m-leave', playing ? 'Sair da partida' : 'Voltar à sala');
      setText('m-note', !playing ? 'a partida acabou' : st.drawOffer && st.drawOffer.from === 'me'
        ? 'proposta enviada: esperando ' + pName
        : canOffer ? pName + ' decide' : 'só logo depois do seu lance, uma vez por lance');
      setText('m-resign-sub', playing ? 'a vitória vai para ' + pName : 'a partida acabou');
    }

    // Promotion picker: only while it is still my move.
    if (promo && !(ns.match.canPlay())) promo = null;
    toggle('g-promo', !!promo);

    // Draw offer from the opponent.
    const offer = playing && st.drawOffer && st.drawOffer.from === 'peer';
    toggle('g-offer', !!offer);
    if (offer) setText('o-title', pName + ' propõe empate');

    // The end, after the last move landed (the mated king lay down first).
    const endUp = ended && animating === 0;
    document.body.classList.toggle('g-ended', endUp);
    if (!endUp && fimVer) fimVer = false;
    toggle('g-end', endUp && !fimVer);
    toggle('g-verres', endUp && fimVer);
    document.body.classList.toggle('fim-ver', endUp && fimVer);
    // P1: the professor's chip, card and ⋯ line.
    updateDica(st, playing && !lt && !endUp, myTurn, endUp);
    if (endUp) {
      if (fimGid !== st.gid) fimStart(st);
      if (endScoreGid !== st.gid) { endScoreGid = st.gid; endScoreSoon(0); }
      // "Ana quer revanche": the other's PRONTO after this game (the
      // protocol already carries it: match.js peerReady, counted by the host
      // only with this game's id).
      setText('e-quer-t', pName + ' quer revanche');
      document.body.classList.toggle('fim-quer', !!st.peerReady && st.result.reason !== 'abandoned');
    }

    // Connection, on screen.
    toggle('g-lost', !!lt);
    setClass('g-lost', leaveNow ? 'decide' : '');
    document.body.classList.toggle('g-lost', !!lt);
    if (lt) {
      const localSecs = (performance.now() - lostSince) / 1000;
      const secs = lostSecs(localSecs);
      setText('l-title', lt);
      setText('l-msg', lm + (secs >= 60 && !leaveNow ? ' · ' + durText(secs) + ' sem conexão' : ''));
      // the same clock as "sem resposta há N s" (silence, which starts ~8 s
      // before the loss is declared): the button at "20 s", as the text says
      const silNow = mp.lost ? sil : 0;
      const showLeave = leaveNow || Math.max(secs, isFinite(silNow) ? silNow : 0) >= LOST_LEAVE_AFTER;
      toggle('l-leave', showLeave);
      toggle('l-note', showLeave && !mp.displaced);
      toggle('l-abandon', !mp.displaced && secs >= ABANDON_AFTER && typeof ns.match.abandon === 'function');
      toggle('l-qrhint', invitingInGame);
      toggle('l-qrbtn', invitingInGame);
      if (invitingInGame) drawLostQr(mp);
      else lostQrOpen = false;
      toggle('l-invite', invitingInGame && lostQrOpen);
      // F5c: never over the board (spec 4.5). The pill in the room ABOVE the
      // top block (the hug leaves it empty), the actions where the last move
      // was (it gives way while the connection is down, CSS body.g-lost).
      const gl = $('g-lost');
      const Hs = boardH();
      const topR = $('g-top').getBoundingClientRect();
      const ph = $('l-box').offsetHeight || 60;
      const pillTop = Math.max(8, Math.round(topR.top - 8 - ph));
      setVar(gl, '--l-top', pillTop + 'px');
      const stR = $('g-turn-text').getBoundingClientRect();
      const ah = $('l-acts').offsetHeight || 60;
      const actsTop = Math.round(Math.min(stR.bottom + 10, Hs - ah - 12));
      setVar(gl, '--l-acts-top', actsTop + 'px');
    } else {
      lostQrOpen = false;
      toggle('l-invite', false);
    }
  }

  // aria-pressed only on change.
  function setPressed(id, on) {
    const el = $(id), v = String(!!on);
    if (el.getAttribute('aria-pressed') !== v) el.setAttribute('aria-pressed', v);
  }
  // A CSS custom property only on change.
  function setVar(el, name, val) {
    if (el.style.getPropertyValue(name) !== val) el.style.setProperty(name, val);
  }

  // -- F5c: the last move as a sentence (spec 4.2) ----------------------------------
  // Built from the STATE (g.moves()), not from the event, so it is right after
  // a resume or an st: the last move is replayed on a game of its own
  // (incremental, like match.material) to know capture / castle / check.

  const ART = { p: 'o peão', n: 'o cavalo', b: 'o bispo', r: 'a torre', q: 'a dama', k: 'o rei' };
  const SEU = { p: 'seu peão', n: 'seu cavalo', b: 'seu bispo', r: 'sua torre', q: 'sua dama', k: 'seu rei' };
  const NOME_PECA = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
  let lmc = null; // { gid, moves: [uci], game, info }
  let lastShown = null, lastSwapTimer = null;

  function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

  // The last move's info (rules.applyUci) + `checker`: the piece type that
  // gives the check when it is the piece that moved (or the castling rook);
  // null for a discovered check. null before the first move.
  function lastMoveInfo(st) {
    const g = st && st.game;
    if (!g || !ns.rules) return null;
    const moves = g.moves();
    let c = lmc;
    const same = c && c.gid === st.gid && c.moves.length <= moves.length && c.moves.every((u, i) => u === moves[i]);
    if (!same) {
      try { c = { gid: st.gid, moves: [], game: ns.rules.create(), info: null }; } catch (e) { return null; }
    }
    for (let i = c.moves.length; i < moves.length; i++) {
      const info = c.game.applyUci(moves[i]);
      if (!info) { lmc = null; return null; }
      c.moves.push(moves[i]);
      c.info = info;
      if (i === moves.length - 1 && info.check) {
        info.checker = null;
        try {
          const ksq = c.game.kingSquare(other(info.color));
          const ch = typeof ns.Chess === 'function' ? new ns.Chess(c.game.fen()) : null;
          const att = ch && typeof ch.attackers === 'function' ? ch.attackers(ksq, info.color) || [] : [];
          if (att.indexOf(info.to) >= 0) info.checker = info.promotion || info.piece;
          else if (info.castle && att.indexOf(info.castle.rookTo) >= 0) info.checker = 'r';
        } catch (e) { info.checker = null; }
      }
    }
    lmc = c;
    return moves.length ? c.info : null;
  }

  function lastMoveHtml(st) {
    const my = st.myColor;
    const names = st.names || {};
    const peerName = esc(names[other(my)] || '?');
    const info = lastMoveInfo(st);
    if (!info) {
      if (!st.game) return '';
      return '<span class="tx">' + (my === 'w' ? '<b class="v">Você</b>' : '<b class="o">' + peerName + '</b>') + ' começa</span>';
    }
    const mine = info.color === my;
    const who = mine ? '<b class="v">Você</b>' : '<b class="o">' + peerName + '</b>';
    const setId = (st.sets && st.sets[info.color]) || setOfColor(info.color);
    let icon = info.promotion || info.piece;
    let txt;
    const mate = st.result && st.result.reason === 'mate';
    if (info.check) {
      if (info.checker) icon = info.checker;
      txt = who + (mate ? ' deu xeque-mate' : ' deu xeque') + (info.checker ? ' com ' + ART[info.checker] : '');
    } else if (info.castle) {
      icon = 'k';
      txt = who + ' fez o roque ' + (info.to[0] === 'g' ? 'pequeno' : 'grande');
    } else if (info.promotion) {
      txt = who + ' promoveu um peão a ' + NOME_PECA[info.promotion] + ' em ' + info.to;
    } else if (info.captured) {
      const t = info.captured.type;
      const ep = info.captured.square !== info.to;
      txt = who + ' tomou ' + (mine ? ART[t] : SEU[t]) + (ep ? ' en passant' : '') + ' em ' + info.to;
    } else {
      txt = who + ' moveu ' + ART[info.piece] + ' para ' + info.to;
    }
    return pieceSvg(setId, icon, info.color === 'w' ? 'sil-claro' : 'sil-escuro') + '<span class="tx">' + txt + '</span>';
  }

  // Sai antes de entrar: the old sentence fades out (180 ms), then the new one.
  function showLast(html) {
    if (html === lastShown) return;
    const el = $('g-last');
    const first = lastShown === null || !el.innerHTML;
    lastShown = html;
    clearTimeout(lastSwapTimer);
    if (first || !html) { el.innerHTML = html; el.classList.remove('troca'); return; }
    el.classList.add('troca');
    lastSwapTimer = setTimeout(() => { el.innerHTML = lastShown; el.classList.remove('troca'); }, 190);
  }

  // -- P1: the professor Oscar's hints (docs/plano-professor.md 2.4, 3.1, 3.2, 4) ------
  // ns.professor (src/professor.js) owns the engine, the analyst, the counter
  // (3 per game per player, per gid, saved: a reload gives nothing back) and
  // the cancellations by id; this part only draws it and wires it to the game:
  // - the chip "Dica · 3" on my state line (#g-dica-chip, inside #g-bottom but
  //   absolutely placed: the block's height, gameInsets and the camera never move);
  // - the card #g-dica, OUTSIDE #g-bottom (over it; the block fades out first);
  // - the arrow + rings on the board (view3d.setHighlights dica), mine only;
  // - the 'dica' message {gid, n} to the other phone (an optional message of
  //   PROTO 4, src/config.js): an ice toast "<nome> usou uma dica · 1 de 3" +
  //   "· 1 dica" beside their colour in my HUD. An older client ignores it.
  // The professor is NEVER asked anything outside the game screen: no Worker,
  // no download in the room or the lobby (the NFC invite needs the tick).
  // A hint exists only on my turn: my move, a sync / resume that changed the
  // position, the end, leaving the screen and the page going to the
  // background (the module's own) cancel it WITHOUT spending it.

  const DICA_ABRINDO_MS = 400;   // "abrindo…" only after this (a warm engine says "pensando…")
  const DICA_OUTRO_KEY = 'dicas-outro'; // localStorage 'xadrez-dicas-outro' = {gid, n}: the other's mark survives a reload
  let dicaReq = null;            // the position I asked about {gid, ply, last}
  let dicaGid = null;            // the game ns.professor was told about
  let dicaSince = 0;             // performance.now() of the last pedir()
  let dicaChipKey = '';
  let dicaCardKey = '';
  let dicaPeer = null;           // {gid, n}: the other's hints in this game
  let dicaFitKey = '';           // what dicaAjustar last measured
  let dicaShift = 0;             // extra bottom inset (px) while the card is up on a short screen
  let dicaSrKey = '';            // what the screen reader was last told
  let dicaSrTimer = 0;
  let dicaFocoChip = false;      // the chip had the focus when it was tapped (keyboard / screen reader)

  function PROF() { const p = ns.professor; return p && typeof p.pedir === 'function' ? p : null; }
  function dicaLimite() { return (ns.config && ns.config.DICAS_POR_PARTIDA) || 3; }
  function posOf(st) {
    const m = st && st.game ? st.game.moves() : [];
    return { gid: st ? st.gid : null, ply: m.length, last: m.length ? m[m.length - 1] : null };
  }
  const samePos = (a, b) => !!(a && b && a.gid === b.gid && a.ply === b.ply && a.last === b.last);

  // The hint drawn on the board / in the card: only the one of THIS position.
  function dicaNaTela() {
    const pr = PROF();
    const st = mst();
    // dicaReq first: pushHighlights runs in the lobby too, and reading
    // .estado there would run the professor's SIMD test outside the game
    if (!pr || !st || !dicaReq || pr.estado !== 'mostrando') return null;
    const d = pr.dicaAtual;
    if (!d || !d.lance || !samePos(dicaReq, posOf(st))) return null;
    return d;
  }

  // The position changed under a hint (a move, a sync, a resume): drop it, not spent.
  function dicaGuard(why) {
    const pr = PROF();
    const st = mst();
    // nothing asked in this game: nothing to drop (and no professor read
    // outside the game screen: a 'sync' also comes in the lobby)
    if (!pr || !dicaReq) return;
    const e = pr.estado;
    if (e !== 'abrindo' && e !== 'pensando' && e !== 'mostrando') return;
    const playing = st && st.phase === 'playing' && !st.result;
    if (!playing || !samePos(dicaReq, posOf(st)) || !ns.match.canPlay()) {
      if (pr.cancelar(why)) log('dica cancelada (' + why + ')');
      dicaReq = null;
      pushHighlights();
    }
  }

  function dicaPartida(st) {
    const pr = PROF();
    if (!pr || !st || !st.gid || dicaGid === st.gid) return;
    dicaGid = st.gid;
    dicaReq = null;
    pr.partida(st.gid);
    const saved = ns.store.getJSON(DICA_OUTRO_KEY, null);
    dicaPeer = saved && saved.gid === st.gid && saved.n > 0 ? { gid: saved.gid, n: saved.n | 0 } : null;
  }

  function dicaTap() {
    const pr = PROF();
    const st = mst();
    if (!pr || !st || !st.game || screen !== 'jogo') return;
    if (!ns.match.canPlay() || st.pending) { toast('A dica só vale na sua vez'); return; }
    dicaPartida(st);
    const e = pr.estado;
    if (e === 'abrindo' || e === 'pensando') return; // already on its way
    if (e === 'indisponivel') { toast('Professor indisponível neste celular'); return; }
    const req = posOf(st);
    dicaReq = req;
    dicaSince = performance.now();
    dicaFocoChip = document.activeElement === $('g-dica-chip');
    log('DICA pedida (lance ' + req.ply + ', estado ' + e + ')');
    pr.pedir({ gid: st.gid, moves: st.game.moves(), cor: st.myColor }).then((r) => {
      if (!r) return;
      if (r.ok) {
        log('dica ' + (r.repetida ? 'reaberta' : r.dica.n) + ': ' + (r.dica.lance && r.dica.lance.sanPt) +
          (r.dica.ms != null ? ' em ' + r.dica.ms + ' ms' : '') + ' (' + r.dica.analista + ')');
        if (!samePos(req, posOf(mst()))) dicaGuard('sync');
      } else if (r.motivo === 'sem-dicas') toast('As ' + dicaLimite() + ' dicas desta partida acabaram');
      else if (r.motivo === 'falhou' || r.motivo === 'indisponivel') { toast(r.mensagem || 'O professor não respondeu. A dica não foi gasta.'); log('dica: ' + r.motivo + ' (' + (r.detalhe || '') + ')'); }
      else if (r.motivo !== 'cancelada') log('dica: ' + r.motivo + (r.mensagem ? ' (' + r.mensagem + ')' : ''));
      update();
    });
    update();
  }

  function dicaFechar() {
    const pr = PROF();
    if (pr) pr.ocultar();
    log('dica fechada (✕)');
  }

  // A hint was just spent: tell the other phone (courtesy, no resend).
  function dicaGasta(ev) {
    const st = mst();
    if (!st || ev.gid !== st.gid) return;
    const sent = ns.room.send('dica', { gid: ev.gid, n: ev.n });
    log('dica ' + ev.n + (ev.semLimite ? ' (?dev, sem limite)' : ' de ' + ev.limite) + ' gasta · aviso ' + (sent ? 'enviado' : 'NÃO enviado'));
  }

  // 'dica' from the other phone: {gid, n}.
  function onPeerDica(p) {
    const st = mst();
    const n = p && Number.isInteger(p.n) && p.n > 0 && p.n < 1000 ? p.n : 0;
    if (!n || !st || typeof p.gid !== 'string' || p.gid !== st.gid) { log('aviso de dica ignorado (' + String(JSON.stringify(p)).slice(0, 80) + ')'); return; }
    if (dicaPeer && dicaPeer.gid === p.gid && dicaPeer.n >= n) return; // repeated / late
    dicaPeer = { gid: p.gid, n };
    ns.store.setJSON(DICA_OUTRO_KEY, dicaPeer);
    const lim = dicaLimite();
    log('o outro usou a dica ' + n);
    if (screen === 'jogo') toastGelo(peerNameNow(), ' usou uma dica · ' + n + (n <= lim ? ' de ' + lim : ''));
    update();
  }
  function peerDicaMark(st) {
    if (!dicaPeer || !st || dicaPeer.gid !== st.gid) return '';
    return ' · ' + dicaPeer.n + (dicaPeer.n > 1 ? ' dicas' : ' dica');
  }

  // Per tick (updateJogo): chip, card, the ⋯ line. Writes only on change.
  function updateDica(st, playing, myTurn, endUp) {
    const pr = PROF();
    const chip = $('g-dica-chip');
    if (!pr || !playing) {
      toggle('g-dica-chip', false);
      document.body.classList.toggle('g-dica-on', false);
      dicaAjustar(false);
      dicaFalar(null);
      $('g-bottom').classList.toggle('com-dica', false);
      toggle('m-dicas', false);
      if (dicaChipKey) { dicaChipKey = ''; $('g-turn-text').style.paddingRight = ''; }
      return;
    }
    dicaPartida(st);
    dicaGuard('sync');
    const e = pr.estado;
    const c = pr.contador(st.gid);
    const resto = c.semLimite ? '∞' : String(c.restantes);
    let label = '', cls = '', aria = '';
    const mine = myTurn && !st.pending;
    if (e === 'abrindo' || e === 'pensando') {
      const abrindo = e === 'abrindo' && performance.now() - dicaSince > DICA_ABRINDO_MS;
      label = '<span class="com-pontos">' + (abrindo ? 'abrindo' : 'pensando') + '</span>';
      cls = 'ocupado';
      aria = abrindo ? 'abrindo o professor' : 'o professor está pensando';
    } else if (e === 'indisponivel') {
      label = 'Indisponível'; cls = 'apagado'; aria = 'Professor indisponível neste celular';
    } else if (e === 'sem-dicas') {
      label = 'Sem dicas'; cls = 'apagado'; aria = 'As ' + c.limite + ' dicas desta partida acabaram';
    } else {
      label = 'Dica · <b>' + resto + '</b>';
      cls = mine ? '' : 'apagado';
      aria = 'Pedir uma dica do Oscar: ' + (c.semLimite ? 'sem limite' : resto + ' de ' + c.limite + ' restantes') + (mine ? '' : ' (só na sua vez)');
    }
    toggle('g-dica-chip', true);
    $('g-bottom').classList.toggle('com-dica', true);
    const key = label + '|' + cls;
    if (key !== dicaChipKey) {
      dicaChipKey = key;
      $('g-dica-chip-t').innerHTML = label;
      chip.className = 'chip g-dica-chip' + (cls ? ' ' + cls : '');
      chip.setAttribute('aria-label', aria);
      // the state text never runs under the chip
      $('g-turn-text').style.paddingRight = (chip.offsetWidth + 10) + 'px';
    }

    // The card: the hint of this position, unless a sheet / the picker / the
    // offer / a dialog is up (the arrow stays) or the game is over.
    const d = dicaNaTela();
    const offer = st.drawOffer && st.drawOffer.from === 'peer';
    const cardOn = !!d && !endUp && !sheetOpen && !promo && !offer && !dlgOpen() && !histOpen && !ajOpen;
    if (d) {
      const lance = d.lance || {};
      const tit = d.texto && d.texto.titulo;
      const ck = d.gid + '|' + d.ply + '|' + d.uci + '|' + d.titulo;
      if (ck !== dicaCardKey) {
        dicaCardKey = ck;
        setText('g-dica-tit', d.titulo || 'Dica do Oscar');
        setText('g-dica-lance', tit || ('Jogue ' + (lance.sanPt || d.uci)));
        // "(Cf3)" beside "Cavalo para f3"; not for a plain pawn push ("Peão para e4 (e4)")
        setText('g-dica-san', tit && lance.sanPt && lance.sanPt !== lance.para ? '(' + lance.sanPt + ')' : '');
        setText('g-dica-frase', (d.texto && d.texto.frase) || '');
      }
    }
    const wasOn = document.body.classList.contains('g-dica-on');
    document.body.classList.toggle('g-dica-on', cardOn);
    dicaAjustar(cardOn);
    dicaFalar(cardOn ? d : null);
    if (cardOn !== wasOn) {
      // focus follows the card for keyboard / screen-reader users: the chip
      // under it is hidden while it is up
      if (cardOn && dicaFocoChip) { dicaFocoChip = false; try { $('g-dica-x').focus({ preventScroll: true }); } catch (e) { /* old engines */ } }
      else if (!cardOn && $('g-dica').contains(document.activeElement)) { try { $('g-dica-chip').focus({ preventScroll: true }); } catch (e) { /* old engines */ } }
    }

    // ⋯: the hints left (information only).
    toggle('m-dicas', true);
    if (sheetOpen) setText('m-dicas-sub', c.semLimite ? 'sem limite (?dev) · ' + c.usadas + ' usada' + (c.usadas === 1 ? '' : 's')
      : c.restantes + ' de ' + c.limite + ' restante' + (c.restantes === 1 ? '' : 's'));
  }

  // The card must not cover the board (plan 3.2). On a short screen (Safari on
  // an iPhone SE / mini: ~375x548 visible) or with a long phrase it may not fit
  // between the near rank and its own bottom edge. First the compact layout
  // (smaller text, tighter padding); if even that does not fit, the camera
  // gets the missing pixels as extra bottom inset while the card is up (the
  // board steps up once, then rests: still 0 frames). Measured only when the
  // card, the screen size or the view preset changes, never per tick.
  function dicaAjustar(cardOn) {
    const key = cardOn ? dicaCardKey + '|' + boardH() + 'x' + window.innerWidth : '';
    if (key === dicaFitKey) return;
    // The board still stepping back from the ⋯ sheet (a CSS transform on the
    // canvas, which projectSquare sees): measure on a later tick.
    if (cardOn) {
      const tr = getComputedStyle($('board')).transform;
      if (tr && tr !== 'none' && tr !== 'matrix(1, 0, 0, 1, 0, 0)') return;
    }
    dicaFitKey = key;
    const card = $('g-dica');
    if (dicaShift) { dicaShift = 0; setInsetsNow(); }
    card.classList.remove('compacta');
    if (!cardOn) return;
    const box = boardBox();
    if (!box) { log('dica: tabuleiro sem medida, cartão sem ajuste'); return; }
    const fundo = boardH() - (parseFloat(getComputedStyle(card).bottom) || 0);
    const livre = fundo - box.bottom; // box.bottom already has 8 px of air below the near rank
    if (card.offsetHeight <= livre) { log('dica: cartão ' + card.offsetHeight + ' px cabe (livre ' + Math.round(livre) + ' px, ' + viewPreset + ')'); return; }
    card.classList.add('compacta');
    const falta = Math.ceil(card.offsetHeight - livre);
    if (falta > 0) {
      dicaShift = falta;
      setInsetsNow();
      log('dica: cartão ' + card.offsetHeight + ' px, livre ' + Math.round(livre) + ' px → tabuleiro sobe ' + falta + ' px');
    }
  }

  // The camera moved (a preset, the double tap back): measure again once it
  // has stopped moving (onViewChange fires on every frame of a transition;
  // like hugSoon, 400 ms after the last one), even if the card is hidden right
  // now (the preset is picked in the ⋯ sheet, and the card comes back while
  // the camera may still be flying). Never on a pinch / custom framing: that
  // is the player's own choice. Our own setInsets does not change this key.
  let dicaRefitTimer = 0;
  let dicaViewKey = '';
  function dicaVista(s) {
    if (!s || s.custom) return;
    const k = s.preset + '|' + s.elev + '|' + s.zoom + '|' + s.az;
    if (k === dicaViewKey) return;
    dicaViewKey = k;
    dicaRefit();
  }
  function dicaRefit() {
    clearTimeout(dicaRefitTimer);
    if (screen !== 'jogo' || !dicaReq) return;
    dicaRefitTimer = setTimeout(() => { dicaFitKey = ''; if (screen === 'jogo') update(); }, 400);
  }

  // Screen readers: one status region that is always in the tree (the card is
  // visibility:hidden until it opens, and a live region born hidden is not
  // announced). Cleared when the card goes, so reopening it speaks again.
  function dicaFalar(d) {
    const el = $('g-dica-sr');
    if (!el) return;
    const key = d ? d.gid + '|' + d.ply + '|' + d.uci : '';
    if (key === dicaSrKey) return;
    dicaSrKey = key;
    clearTimeout(dicaSrTimer);
    el.textContent = '';
    if (!d) return;
    const lance = d.lance || {};
    const tit = d.texto && d.texto.titulo;
    const msg = (d.titulo || 'Dica do Oscar') + ': ' + (tit || ('Jogue ' + (lance.sanPt || d.uci))) + '. ' + ((d.texto && d.texto.frase) || '');
    dicaSrTimer = setTimeout(() => { el.textContent = msg; }, 250);
  }

  // The ice toast (the other's action): "<b>Ana</b> usou uma dica · 1 de 3".
  // In the game it sits just under the top block (which may hug the board):
  // otherwise it would cover the very mark it announces.
  function toastGelo(name, rest) {
    const el = $('g-toast');
    if (screen === 'jogo') {
      const r = $('g-top').getBoundingClientRect();
      if (r.bottom > 0) el.style.top = Math.round(r.bottom + 8) + 'px';
    }
    el.textContent = '';
    const b = document.createElement('b');
    b.textContent = name;
    el.appendChild(b);
    el.appendChild(document.createTextNode(rest));
    el.classList.add('gelo');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 2200);
  }

  function initDica() {
    const pr = PROF();
    // an index.html older than this ui.js (cache): no chip, and init() goes on
    if (!$('g-dica-chip') || !$('g-dica')) { log('dica: index.html sem o chip (cache antigo)'); return; }
    $('g-dica-chip').addEventListener('click', dicaTap);
    $('g-dica-x').addEventListener('click', dicaFechar);
    if (!pr) { log('professor: src/professor.js ausente'); return; }
    let soon = 0;
    pr.on('estado', (ev) => {
      if (ev.estado === 'mostrando' || ev.anterior === 'mostrando') pushHighlights();
      // never a nested update() (this may fire from inside one)
      if (screen === 'jogo' && !soon) soon = setTimeout(() => { soon = 0; update(); }, 0);
    });
    pr.on('gasta', dicaGasta);
    screenHooks.push((prev, name) => {
      // Leaving the game: nothing of the professor survives (memory; the room
      // and the lobby must stay light for the NFC invite).
      if (prev === 'jogo' && name !== 'jogo') {
        dicaReq = null;
        dicaGid = null;
        document.body.classList.remove('g-dica-on');
        // the next screen's camera never inherits the card's extra inset
        dicaShift = 0; dicaFitKey = ''; dicaSrKey = '';
        clearTimeout(dicaRefitTimer); clearTimeout(dicaSrTimer);
        $('g-dica').classList.remove('compacta');
        if ($('g-dica-sr')) $('g-dica-sr').textContent = '';
        try { pr.fimDaPartida(); } catch (e) { console.error(e); }
      }
    });
    Object.assign(debugExtra, {
      // P1: what the hint shows now (tests and screenshots).
      dica() {
        const p = PROF();
        const st = mst();
        const chip = $('g-dica-chip');
        const card = $('g-dica');
        const v = V();
        return {
          estado: p ? p.estado : null, contador: p && st ? p.contador(st.gid) : null,
          chip: chip.classList.contains('hidden') ? null : { text: chip.textContent, cls: chip.className, aria: chip.getAttribute('aria-label') },
          card: document.body.classList.contains('g-dica-on') ? { title: $('g-dica-tit').textContent, lance: $('g-dica-lance').textContent,
            san: $('g-dica-san').textContent, frase: $('g-dica-frase').textContent, opacity: getComputedStyle(card).opacity } : null,
          dica: p && p.dicaAtual ? { uci: p.dicaAtual.uci, n: p.dicaAtual.n, analista: p.dicaAtual.analista, ms: p.dicaAtual.ms, ply: p.dicaAtual.ply } : null,
          naTela: !!dicaNaTela(), peer: dicaPeer, peerColor: $('g-peer-color').textContent,
          compacta: card.classList.contains('compacta'), shift: dicaShift, sr: $('g-dica-sr') ? $('g-dica-sr').textContent : null,
          foco: document.activeElement ? document.activeElement.id || document.activeElement.tagName : null,
          sheet: $('m-dicas').classList.contains('hidden') ? null : $('m-dicas').textContent,
          arrow: v && v._debug && v._debug.dica ? v._debug.dica() : null,
          diag: p ? p.diag() : null
        };
      },
      dicaTap() { dicaTap(); return PROF() ? PROF().estado : null; },
      dicaFechar() { dicaFechar(); return PROF() ? PROF().estado : null; }
    });
  }

  // -- F5c: FIM (spec 5) --------------------------------------------------------------
  // A full-screen layer over the canvas, in beats (body classes, css/partida.css):
  // win (Palco): impact (+ "Xeque-mate", sparks, the board grows) → title on
  // top + score → my number rolls → actions. Loss (Mesa): the board rises and
  // goes cold first → small title below it → score → the other's number rolls
  // → consolation + actions. Draw: the loss's rhythm without the cold. A tap
  // skips to the end. "Ver o tabuleiro" hides the layer (its own flag, not the
  // tick's toggle) until "Ver o resultado".

  const FIM_CLS = ['fim', 'fim-k-win', 'fim-k-lose', 'fim-k-draw', 'fim-k-none', 'fim-mate', 'fim-up', 'fim-f1', 'fim-f2',
    'fim-f3', 'fim-roll', 'fim-f4', 'fim-fx', 'fim-ff', 'fim-quer', 'fim-ver', 'fim-apertado'];
  let fimGid = null;
  let fimVer = false;
  let fimKind = null;
  let fimTimers = [];
  let fimScore = null; // { a, b, e, total } once it arrived
  let fimScoreGid = null; // the game fimScore belongs to (it may arrive before the layer)
  let fimPair = null;     // [me, peer] names of that score
  let lostQrOpen = false;

  function fimClear() { for (const t of fimTimers) clearTimeout(t); fimTimers = []; }
  function fimReset() {
    fimClear();
    fimGid = null;
    fimVer = false;
    fimKind = null;
    fimScore = null;
    fimScoreGid = null;
    fimPair = null;
    toggle('e-score', false);
    document.body.classList.remove(...FIM_CLS);
  }
  function fimAt(ms, fn) { if (ms >= 0) fimTimers.push(setTimeout(fn, ms)); }
  function fimHas(c) { return document.body.classList.contains(c); }

  // "no lance 23" (full moves: ply 45 is move 23).
  function lanceN(st) { const p = st.game ? st.game.ply() : 0; return Math.max(1, Math.ceil(p / 2)); }

  function fimTexts(st, kind) {
    const r = st.result;
    const pName = (st.names || {})[other(st.myColor)] || '?';
    const n = lanceN(st);
    const none = !st.game || st.game.ply() === 0;
    let head = '', why = '';
    const info = r.reason === 'mate' ? lastMoveInfo(st) : null;
    if (kind === 'win') {
      head = 'Você venceu';
      if (r.reason === 'mate') why = 'Xeque-mate no lance ' + n + (info && info.checker ? ', com ' + ART[info.checker] + '.' : '.');
      else if (r.reason === 'resign') why = none ? pName + ' desistiu antes do primeiro lance.' : pName + ' desistiu no lance ' + n + '.';
      else why = REASON_TEXT[r.reason] || r.reason;
    } else if (kind === 'lose') {
      if (r.reason === 'resign') { head = 'Você desistiu.'; why = none ? 'Desistência antes do primeiro lance' : 'Desistência no lance ' + n; }
      else { head = pName + ' levou essa.'; why = r.reason === 'mate' ? 'Xeque-mate no lance ' + n : (REASON_TEXT[r.reason] || r.reason); }
    } else if (kind === 'draw') {
      head = 'Empate.';
      why = { stalemate: 'por afogamento', insufficient: 'por material insuficiente', threefold: 'por três repetições',
        fifty: 'pela regra dos 50 lances', agreement: 'combinado' }[r.reason] || '';
    } else {
      head = 'Partida encerrada sem resultado.';
    }
    setText('e-head', head);
    setText('e-title', why);
    // Rematch: the colors swap (the host alternates them: match.js lastWhite).
    const abandoned = kind === 'none';
    setText('e-again-t', abandoned ? 'Voltar à sala' : 'Revanche');
    const nx = other(st.myColor);
    $('e-next').innerHTML = abandoned ? '' : '<i class="' + (nx === 'w' ? 'b' : 'p') + '" aria-hidden="true"></i><span>agora você joga de ' + corPt(nx) + '</span>';
    toggle('e-ver', !abandoned);
    setText('e-msg', '');
  }

  // Where things go: the board's box on screen (projected squares), the
  // loss's lift (Δ: the board's centre up to 33 % of the height, more if the
  // text below needs room, never past the top), the block below the board.
  function fimLayout(kind) {
    const end = $('g-end');
    const H = window.innerHeight || document.documentElement.clientHeight;
    // Clássica: the board's own layout box (this screen may already be moving it)
    const plana = V() && typeof V().caixa === 'function' ? V().caixa() : null;
    const box = plana || boardBox();
    const acts = $('e-acoes');
    const actsTop = acts.offsetTop || H * 0.78;
    const below = $('e-baixo');
    const tit = $('e-tit');
    const up = kind === 'lose' || kind === 'draw' || kind === 'none';
    // room the text below the board needs (title for loss/draw, the score,
    // even before it arrives: ~100 px with its legend)
    const needBelow = (up ? tit.offsetHeight + 14 : 0) + (kind === 'none' ? 0 : Math.max(below.offsetHeight, 100)) + 14;
    let dy = 0, esc = 1, boardBottom = box ? box.bottom : H * 0.62;
    if (box) {
      // loss/draw: the board's centre up to 33 % of the height (the Mesa's
      // "board first"), more if the text needs room, never past the top.
      // Win: the board stays, unless the score needs room (low screens):
      // then it moves up as far as the title lets it.
      const top = up ? $('g-menu').offsetTop + 4 : tit.offsetTop + tit.offsetHeight + 8;
      const want = up ? Math.max(0, box.cy - H * 0.33) : 0;
      const need = Math.max(0, box.bottom - (actsTop - needBelow));
      const maxUp = Math.max(0, box.top - top);
      dy = Math.min(Math.max(want, need), maxUp);
      boardBottom = box.bottom - dy;
      // The flat board is a full square, taller than the 3D one in perspective:
      // when it does not fit between the title and the score, it shrinks into
      // that band (the CSS scales from the middle of the screen).
      const free = actsTop - needBelow - top, h = box.bottom - box.top;
      if (plana && h > free && free > 0) {
        esc = Math.max(0.5, free / h);
        dy = H / 2 + (box.cy - H / 2) * esc - (top + h * esc / 2);
        boardBottom = top + h * esc;
      }
    }
    let y = Math.round(Math.min(boardBottom + 10, actsTop - needBelow));
    y = Math.max(y, Math.round(H * 0.3));
    end.style.setProperty('--fim-below', y + 'px');
    document.body.style.setProperty('--fim-dy', (-Math.round(dy)) + 'px');
    document.body.style.setProperty('--fim-esc', esc.toFixed(3));
    // the score: right after the title (loss/draw) or right below the board (win)
    const py = up ? y + tit.offsetHeight + 14 : Math.max(y, Math.round(tit.offsetTop + tit.offsetHeight + 16));
    const placar = Math.round(Math.min(py, actsTop - Math.max(below.offsetHeight, 100) - 12));
    end.style.setProperty('--fim-placar', placar + 'px');
    // Low screens: no room for "Ana quer revanche" above the button and the
    // legend at once: when the pill shows, the legend gives way (CSS).
    document.body.classList.toggle('fim-apertado', actsTop - (placar + 100) < 40);
  }

  function fimSparks() {
    const el = $('e-faisca');
    if (el.childElementCount) return;
    let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    let h = '';
    for (let i = 0; i < 28; i++) {   // 28 deterministic sparks (same seed always)
      const ang = -Math.PI / 2 + (r() - 0.5) * Math.PI * 1.5, d = 90 + r() * 150;
      const cor = r() < 0.7 ? 'var(--voce)' : 'var(--giz)';
      h += '<i style="--x:' + (Math.cos(ang) * d * 1.2).toFixed(0) + 'px;--y:' + (Math.sin(ang) * d).toFixed(0) + 'px;--r:' +
        (r() * 540 - 270).toFixed(0) + 'deg;--a:' + (r() * 120).toFixed(0) + 'ms;--dur:' + (1000 + r() * 400).toFixed(0) + 'ms;--c:' + cor + '"></i>';
    }
    el.innerHTML = h;
  }

  function fimStart(st) {
    // a score that already arrived for this game stays (the 400 ms refresh
    // often lands while the mated king is still falling)
    const keep = fimScoreGid === st.gid ? { s: fimScore, p: fimPair } : null;
    fimReset();
    xequeOff(); // the end card takes over from a check band still running
    fimGid = st.gid;
    if (keep && keep.s) { fimScore = keep.s; fimScoreGid = st.gid; fimPair = keep.p; }
    const r = st.result;
    const kind = r.reason === 'abandoned' ? 'none' : !r.winner ? 'draw' : r.winner === st.myColor ? 'win' : 'lose';
    const mate = r.reason === 'mate';
    fimKind = kind;
    fimTexts(st, kind);
    if (kind === 'win' && mate) fimSparks();
    const b = document.body.classList;
    b.add('fim', 'fim-k-' + kind);
    if (mate) b.add('fim-mate');
    if (kind !== 'win') b.add('fim-up');
    if (fimScore && fimPair) { renderPlacar(fimPair, fimScore, false); toggle('e-score', true); if (kind === 'win') fimLegend(); }
    fimLayout(kind);
    const mySet = setOfColor(st.myColor);
    const rm = reducedNow();
    const T = rm ? { f1: 0, f2: 600, f3: 600, roll: -1, f4: 1200 }
      : kind === 'win' ? { f1: 150, f2: 1900, f3: 1900, roll: 2600, f4: 3600 }
        : kind === 'none' ? { f1: 250, f2: 1500, f3: -1, roll: -1, f4: 2400 }
          : { f1: 250, f2: 1500, f3: 2800, roll: kind === 'lose' ? 3500 : -1, f4: 4100 };
    log('fim: ' + kind + ' (' + r.reason + ')' + (rm ? ' · movimento reduzido' : ''));
    fimAt(T.f1, () => {
      b.add('fim-f1');
      // the mate's own sound already played (view3d 'mate' event): not again
      if (kind === 'win' && mate && !rm) fimAt(180, () => sound('ready', mySet));
    });
    fimAt(T.f2, () => { b.add('fim-f2', 'fim-fx'); });
    fimAt(T.f3, () => b.add('fim-f3'));
    fimAt(T.roll, () => { b.add('fim-roll'); if (fimScore) sound(kind === 'win' ? 'ready' : 'ui', mySet); });
    fimAt(T.f4, () => { b.add('fim-f4'); if (T.f3 < 0) b.add('fim-f3'); fimLegend(); sound('land', mySet); });
  }

  // A tap anywhere on the layer before the actions: straight to the end state.
  function fimSkip() {
    if (!fimGid || fimHas('fim-f4')) return;
    fimClear();
    const b = document.body.classList;
    b.add('fim-ff', 'fim-f1', 'fim-f2', 'fim-f3', 'fim-roll', 'fim-f4', 'fim-fx');
    fimLegend();
    log('fim pulado por toque');
    requestAnimationFrame(() => requestAnimationFrame(() => b.remove('fim-ff')));
  }

  function fimVerTabuleiro(on) {
    if (on === fimVer) return;
    fimVer = !!on;
    log(fimVer ? 'VER O TABULEIRO' : 'VER O RESULTADO');
    if (!fimVer) {
      // back in the final state, without replaying anything
      const b = document.body.classList;
      b.add('fim-ff', 'fim-f1', 'fim-f2', 'fim-f3', 'fim-roll', 'fim-f4', 'fim-fx');
      requestAnimationFrame(() => requestAnimationFrame(() => b.remove('fim-ff')));
    }
    update();
  }

  // Rematch in one tap: back to the room + PRONTO (the same two messages as
  // the two taps of before). Without the sets ready (or the partner), just the
  // room. "Encerrada sem resultado": only back to the room.
  function rematchClick() {
    const st = mst();
    const abandoned = st && st.result && st.result.reason === 'abandoned';
    log(abandoned ? 'VOLTAR À SALA (fim)' : 'REVANCHE');
    if (!ns.match.backToRoom()) { update(); return; }
    const mp = room();
    if (!abandoned && mp && mp.peer && !mp.peerLeft && ns.ready && setsReady(neededSets())) {
      if (ns.match.setReady(true)) { log('PRONTO (revanche)'); sound('ready', mySet); }
    }
    update();
  }

  // The score's legend (win: with the score; loss/draw: the consolation, at the end).
  function fimLegend() {
    const s = fimScore;
    const st = mst();
    if (!s || !st || !st.result || !fimKind) { setText('e-msg', ''); return; }
    const pName = (st.names || {})[other(st.myColor)] || '?';
    const a = s.a, b = s.b, k = fimKind;
    let t = '';
    if (s.total <= 1) t = k === 'win' ? 'A primeira é sua.' : 'A primeira partida de vocês.';
    else if (k === 'win') t = a > b ? (a - b === 1 ? 'Você passou na frente.' : 'Você está ' + (a - b) + ' na frente.') : a === b ? a + ' a ' + b + '. Empatou o placar.' : pName + ' ainda está ' + (b - a) + ' na frente.';
    else if (k === 'lose') t = a === b ? a + ' a ' + b + '. A próxima desempata.' : a > b ? 'Você ainda está na frente: ' + a + ' a ' + b + '.' : pName + ' está ' + (b - a) + ' na frente.';
    else if (k === 'draw') t = a === b ? a + ' a ' + b + '. Segue empatado.' : a > b ? 'Você segue na frente: ' + a + ' a ' + b + '.' : pName + ' segue na frente: ' + b + ' a ' + a + '.';
    setText('e-msg', t);
  }

  // -- Captured pieces (F4) ------------------------------------------------------------
  // ns.match.material(moves): what each side captured + the material balance,
  // from the move list (so it is the same after a resume or an st). Mine go
  // above the bottom bar, the partner's under the top bar, as small chess
  // glyphs grouped by type (pawns first), the leader's strip ending in +N.
  // Redrawn when the ply changes, once the move's animation has landed (the
  // piece leaves the board, then shows up in the strip).

  const CAP_ORDER = ['p', 'n', 'b', 'r', 'q'];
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
  // F5c: one <i> per piece with the silhouette of ITS set inside (same set as
  // the piece had on the board; Clássico for a set without silhouettes).
  function fillCap(id, caps, color, plus) {
    const el = $(id);
    el.textContent = '';
    el.className = 'gcap c' + color;
    const st = mst();
    const setId = (st && st.sets && st.sets[color]) || setOfColor(color);
    const cls = color === 'w' ? 'sil-claro' : 'sil-escuro';
    const words = [];
    const row = document.createElement('span');
    row.className = 'cgs';
    el.appendChild(row);
    if (caps) {
      for (const t of CAP_ORDER) {
        const n = Math.max(0, Math.min(16, caps[t] | 0));
        if (!n) continue;
        const grp = document.createElement('span');
        grp.className = 'cg';
        for (let i = 0; i < n; i++) {
          const ic = document.createElement('i');
          ic.innerHTML = pieceSvg(setId, t, cls);
          grp.appendChild(ic);
        }
        row.appendChild(grp);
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
    setText('l-qrhint', nfc === 'on' ? 'Encostem os celulares de novo ou mostre o QR' : 'O outro celular lê o QR');
    setText('l-code', 'sala ' + mp.code);
  }

  // ENCERRAR SEM RESULTADO (10 min lost): reason 'abandoned', no winner, goes
  // to the history like any other end.
  function abandonAsk() {
    askConfirm({
      title: 'Encerrar sem resultado?',
      msg: 'A partida com ' + peerNameNow() + ' termina sem vencedor e fica assim no histórico. Não dá para desfazer.',
      yes: 'Encerrar',
      onYes() {
        let ok = false;
        try { ok = !!ns.match.abandon(); } catch (e) { console.error(e); }
        log('ENCERRAR SEM RESULTADO' + (ok ? '' : ' (recusado)'));
        if (!ok) toast('Ainda não dá para encerrar');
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
    $('h-status').className = 't13' + (cls ? ' ' + cls : '');
  }

  // F5c: the score at the top of HISTÓRICO: my name (âmbar) · "6 – 5" ·
  // the other's name (gelo), "neste celular" under it. r null = loading.
  // dataset.text keeps the one-line form (scoreText) for ns.debug.hist().
  function span(cls, text) {
    const el = document.createElement('span');
    el.className = cls;
    el.textContent = text;
    return el;
  }
  function renderHistScore(el, pair, r) {
    const n = (x) => (Number(x) > 0 ? Math.floor(Number(x)) : 0);
    el.textContent = '';
    el.appendChild(span('hs-n meu t17', pair[0]));
    el.appendChild(span('hs-num pico-56', r ? n(r.a) + ' \u2013 ' + n(r.b) : '\u2013'));
    el.appendChild(span('hs-n dele t17', pair[1]));
    let leg = 'carregando…';
    if (r) {
      const e = n(r.empates);
      leg = (n(r.total) ? 'neste celular' : 'primeira partida · neste celular') + (e ? ' · ' + e + (e === 1 ? ' empate' : ' empates') : '');
    }
    el.appendChild(span('hs-leg t13', leg));
    el.dataset.text = r ? scoreText(pair, r) : pair[0].toUpperCase() + ' × ' + pair[1].toUpperCase() + ' · …';
  }

  function loadHist() {
    const h = H();
    const seq = ++histSeq;
    histAt = performance.now();
    toggle('h-retry', false);
    if (!h) {
      $('h-list').textContent = '';
      toggle('h-score', false);
      setHistStatus('histórico indisponível nesta versão da página');
      return;
    }
    histLoading = true;
    if (!$('h-list').children.length) setHistStatus('carregando…');

    const pair = roomPair();
    toggle('h-score', !!pair);
    if (pair) {
      const el = $('h-score');
      if (!el.dataset.pair || el.dataset.pair !== pair.join('\n')) {
        renderHistScore(el, pair, null);
        el.dataset.pair = pair.join('\n');
      }
      headToHead(pair).then((r) => {
        if (seq !== histSeq) return;
        renderHistScore(el, pair, r || { a: 0, b: 0, empates: 0, total: 0 });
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
      setHistStatus('Não deu para ler o histórico.', 'bad');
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
      li.innerHTML = pieceSvg('classico', 'k', '');   // static markup, no row data
      li.appendChild(div('t17', 'Nenhuma partida ainda'));
      li.appendChild(div('t13', cache ? 'e nada guardado neste celular' : 'a primeira fica guardada aqui'));
      list.appendChild(li);
      return;
    }
    setHistStatus(cache ? why + ': mostrando o que está guardado neste celular' : '', cache ? 'warn' : '');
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

  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function shortDate(v) {
    const d = new Date(v);
    if (!v || isNaN(d.getTime())) return '';
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'hoje';
    const y = new Date(today.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return 'ontem';
    return d.getDate() + ' ' + MESES[d.getMonth()] + (d.getFullYear() !== today.getFullYear() ? ' ' + d.getFullYear() : '');
  }

  function histDur(secs) {
    const s = Math.max(0, Math.round(Number(secs) || 0));
    return s < 60 ? s + ' s' : Math.round(s / 60) + ' min';
  }

  function setLabel(id) {
    const t = nameOf(listOf(SR(), FB_SETS), String(id)).toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // F5c (Palco 2.9): one row per game, from this phone's side when history.js
  // knows my colour (r.minha): pill "Você venceu" (âmbar) / "Ana venceu"
  // (gelo) / "Empate" / "Sem resultado"; "Tiago × Ana"; "13 dez · xeque-mate
  // · 24 lances · 8 min · Clássico × Brinquedo". Row data from the network:
  // textContent only.
  function histRow(r) {
    const li = document.createElement('li');
    li.className = 'hrow';
    const wn = String(r.white_name || '?');
    const bn = String(r.black_name || '?');
    const mine = r.minha === 'w' || r.minha === 'b' ? r.minha : null;
    const me = mine ? (mine === 'w' ? wn : bn) : wn;
    const him = mine ? (mine === 'w' ? bn : wn) : bn;

    let pill, pcls = '';
    if (r.reason === 'abandoned') pill = 'Sem resultado';
    else if (r.winner === 'w' || r.winner === 'b') {
      const k = !mine ? 'win-other' : r.winner === mine ? 'win' : 'loss';
      li.classList.add(k);
      if (k === 'win') { pill = 'Você venceu'; pcls = ' voce'; }
      else if (k === 'loss') { pill = him + ' venceu'; pcls = ' outro'; }
      else pill = (r.winner === 'w' ? wn : bn) + ' venceu';
    } else { pill = 'Empate'; if (mine) li.classList.add('draw'); }

    const l1 = div('h1');
    l1.appendChild(span('pilula-estado' + pcls, pill));
    if (isPending(r)) l1.appendChild(span('t13', 'ainda não enviada'));
    li.appendChild(l1);
    li.appendChild(div('h2 t17', me + ' × ' + him));

    const plies = Math.max(0, Number(r.plies) || 0);
    const moves = Math.ceil(plies / 2);
    const bits = [shortDate(r.ended_at || r.started_at)];
    if (r.reason && r.reason !== 'abandoned' && r.reason !== 'agreement') bits.push(REASON_PT[r.reason] || String(r.reason));
    if (r.reason === 'agreement') bits.push('combinado');
    if (r.reason === 'abandoned') bits.push('conexão perdida');
    bits.push(moves + (moves === 1 ? ' lance' : ' lances'), histDur(r.duration_s));
    // F3: the sets of the game (mine × the other's), when known.
    if (r.white_set && r.black_set) {
      const ws = setLabel(r.white_set), bs = setLabel(r.black_set);
      bits.push(mine === 'b' ? bs + ' × ' + ws : ws + ' × ' + bs);
    }
    // Each bit whole on its line (no "Clássico ×" / "Brinquedo" split).
    const l3 = div('h3 t13');
    bits.filter(Boolean).forEach((b, k) => {
      if (k) l3.appendChild(document.createTextNode(' · '));
      l3.appendChild(span('', b));
    });
    li.appendChild(l3);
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
    if (DEV) log('placar do fim: pedido ' + seq);
    headToHead(pair).then((r) => {
      const now = mst();
      if (seq !== endScoreSeq || !now || now.gid !== gid) return;
      // F5c: the end's score (names, big numbers; the winner's rolls n−1 → n
      // if it arrived before its beat). No data: no score.
      const n = (x) => (Number(x) > 0 ? Math.floor(Number(x)) : 0);
      log('placar do fim: ' + n(r.a) + ' × ' + n(r.b) + ' (' + n(r.total) + ' partidas, ' + (r.source || '?') + ')');
      if (!n(r.total)) { fimScore = null; fimScoreGid = gid; toggle('e-score', false); fimLegend(); return; }
      const prev = fimScoreGid === gid ? fimScore : null;
      const sc = { a: n(r.a), b: n(r.b), e: n(r.empates), total: n(r.total) };
      if (prev && prev.a === sc.a && prev.b === sc.b && prev.e === sc.e) { toggle('e-score', true); return; }
      fimScore = sc;
      fimScoreGid = gid;
      fimPair = pair;
      renderPlacar(pair, sc, !!prev);
      toggle('e-score', true);
      if (fimHas('fim-f4') || (fimKind === 'win' && fimHas('fim-f3'))) fimLegend();
    }, () => {
      if (seq === endScoreSeq && !fimScore) toggle('e-score', false);
    });
  }

  // Numbers via CSS (--a / --b): a rolling digit is two values, and the
  // block's text stays one readable line (.f-sr, also what debug.endScore reads).
  function renderPlacar(pair, s, again) {
    const late = again || fimHas('fim-roll');
    const rollMe = fimKind === 'win' && !late && s.a > 0;
    const rollPeer = fimKind === 'lose' && !late && s.b > 0;
    const num = (v, roll, cls) => '<span class="roll' + (roll ? ' vai ' + cls : '') + '" style="--a:\'' + (roll ? v - 1 : v) +
      '\';--b:\'' + v + '\'"><i></i></span>';
    const emp = s.e ? s.e + (s.e === 1 ? ' empate' : ' empates') : '';
    $('e-score').innerHTML =
      '<span class="f-sr">' + esc(pair[0]) + ' ' + s.a + ' × ' + s.b + ' ' + esc(pair[1]) + (emp ? ' · ' + emp : '') + ' · neste celular</span>' +
      '<span class="lado" aria-hidden="true"><b>' + esc(pair[0]) + '</b><small>você</small></span>' +
      '<span class="num" aria-hidden="true">' + num(s.a, rollMe, 'ganho') + '<span class="traco">–</span>' + num(s.b, rollPeer, 'perda') + '</span>' +
      '<span class="lado d" aria-hidden="true"><b>' + esc(pair[1]) + '</b><small>&nbsp;</small></span>' +
      // F5c: "neste celular" is about the score, not the other's name: its own line under it
      '<span class="f-pleg t13" aria-hidden="true">o placar de vocês neste celular' + (emp ? ' · ' + emp : '') + '</span>';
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
    if (ns.professor && typeof ns.professor.diag === 'function') {
      try {
        const pd = ns.professor.diag();
        lines.push('professor: ' + pd.estado + ' · motor ' + pd.motor + ' · analista ' + pd.analista + ' · simd ' + pd.simd +
          ' · carga ' + (pd.cargaMs == null ? '-' : pd.cargaMs + ' ms') + ' · buscas ' + pd.buscas + ' · descartadas ' + pd.descartadas +
          ' · falhas ' + pd.falhas + ' · vigia ' + pd.vigiaStop + '/' + pd.vigiaMata +
          (pd.ultima ? ' · última ' + pd.ultima.ms + ' ms ' + pd.ultima.nos + ' nós prof ' + pd.ultima.prof + ' (' + pd.ultima.parou + ')' : '') +
          (dicaPeer ? ' · o outro usou ' + dicaPeer.n : ''));
      } catch (e) { /* optional */ }
    }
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

  // F5c: init() split by package (spec 7.1): each one wires only its own
  // screens. Mechanical: the same addEventListener lines as before, regrouped.
  function initBase() {
    applyPrefs(); // F4: html.rm now; the view's part in onReady
    // F5c: html.rm follows the system setting live too.
    try {
      const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', onSystemMotion);
      else if (mq && typeof mq.addListener === 'function') mq.addListener(onSystemMotion);
    } catch (e) { /* ignore */ }
    const appVer = ns.native.version();
    $('ver').textContent = 'v' + ns.config.VERSION + (appVer ? ' · app ' + appVer : '');
    $('ver').addEventListener('click', versionTap);

    // MENU, NOME, CONVITE
    $('b-play').addEventListener('click', playClick);
    $('b-continue').addEventListener('click', continueClick);
    $('b-hist').addEventListener('click', openHist);
    // F5c: "Entrar como <nome>" goes straight in when this phone knows the
    // name; without one (or "Trocar nome") the NOME screen as before.
    $('b-enter').addEventListener('click', () => {
      preload('ENTRAR');
      const nm = ns.store.name;
      if (nm && screen === 'convite' && inviteCode) { log('ENTRAR como ' + nm); startGuest(nm); }
      else askName('guest', 'convite');
    });
    $('b-rename').addEventListener('click', () => { preload('ENTRAR'); askName('guest', 'convite'); });
    $('conv-reload').addEventListener('click', () => location.reload());
    $('f-name').addEventListener('submit', confirmName);
    // On CONECTADO the SAIR DA SALA buttons leave at once (an explicit
    // button); the Android back button asks first (back()).
    document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => {
      if (screen === 'conectado') leaveRoom(); else back();
    }));
    $('b-credits').addEventListener('click', () => log('CRÉDITOS'));
    $('conv-retry').addEventListener('click', serverRetry);

    // HISTÓRICO
    $('h-close').addEventListener('click', closeHist);
    $('h-scrim').addEventListener('click', closeHist);
    $('h-retry').addEventListener('click', () => { log('HISTÓRICO: tentar de novo'); flushHistory(); loadHist(); });
    if (ns.history && typeof ns.history.onChange === 'function') {
      try { ns.history.onChange(onHistChange); } catch (e) { console.error(e); }
    }

    // F4: AJUSTES (menu, lobby, game ⋯) and its switches.
    $('b-settings').addEventListener('click', openSettings);
    $('aj-close').addEventListener('click', closeSettings);
    $('aj-scrim').addEventListener('click', closeSettings);
    document.querySelectorAll('#ajustes [data-aj]').forEach((b) => b.addEventListener('click', () => settingClick(b.dataset.aj, b.dataset.v)));
    $('aj-dpr-reset').addEventListener('click', dprResetClick);
    initRotate();

    // Confirmation sheet, load error.
    $('dlg-yes').addEventListener('click', () => { const fn = dlgYes; closeDlg(); if (fn) fn(); });
    $('dlg-no').addEventListener('click', closeDlg);
    $('dlg-scrim').addEventListener('click', closeDlg);
    $('load-err').addEventListener('click', () => location.reload());
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(setInsetsNow, 200);
    });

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

    // Diagnostics.
    $('d-copy').addEventListener('click', copyLog);
    $('d-reset').addEventListener('click', () => { ns.tick.resetMax(); log('máximo do tick zerado'); diagAt = 0; updateDiag(); });
    $('d-close').addEventListener('click', () => openDiag(false));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); back(); }
    });
  }

  function initSala() {
    $('b-nfc').addEventListener('click', () => { log('LIGAR NFC'); ns.native.openNfcSettings(); });
    $('b-apk').addEventListener('click', () => log('BAIXAR APP'));
    $('sala-retry').addEventListener('click', serverRetry);
    // F5c: the QR behind a chip (a sheet), copy link, the 2D stage.
    $('sala-b-qr').addEventListener('click', openQrSheet);
    $('sala-b-link').addEventListener('click', copyLink);
    $('sala-f-link').addEventListener('click', copyLink);
    $('sala-f-fechar').addEventListener('click', closeQrSheet);
    $('sala-folha-x').addEventListener('click', closeQrSheet);
    $('sala-scrim').addEventListener('click', closeQrSheet);
    p2dBuild();
    // A tap on the stage during the arrival skips it (to the names; hands over if the 3D is ready).
    $('palco2d').addEventListener('pointerdown', chegadaSkip);
    screenHooks.push((prev, name) => {
      // No prewarm while the SALA is up (also when the view is already
      // mounted: the guest left the lobby and the host is back here).
      const v = V();
      if (v && typeof v.setWarmHold === 'function') v.setWarmHold(name === 'sala');
      if (prev === 'sala') {
        closeQrSheet();
        document.body.classList.remove('p2d-sala', 'sala-qrpag', 'sala-erro');
        // after the next screen's first frame (the arrival's must reach the compositor first)
        if (salaDeferred.size) {
          const ids = Array.from(salaDeferred);
          salaDeferred.clear();
          let went = false;
          const go = () => {
            if (went) return;
            went = true;
            setTimeout(() => {
              // back on the SALA in the meantime: deferred again
              if (screen === 'sala') { ids.forEach((id) => salaDeferred.add(id)); return; }
              ids.forEach(loadSet);
            }, 0);
          };
          requestAnimationFrame(go);
          setTimeout(go, 1000);   // a hidden page has no frames
        }
      }
      if (name === 'sala') {
        // F5c: back on the SALA = the partner left (bye). The next pairing is a
        // new arrival on BOTH phones, even when the same guest comes back with
        // the same id (sessionStorage): the guest's page always plays it.
        assembleFor = null;
        assembleDue = false;
        salaEnter();
      }
      if (name !== 'conectado') {
        if (chegada) chegadaReset('tela ' + name);
        document.body.classList.remove('lobby-cer');
        $('c-panel').classList.remove('dica');
      }
    });
    // Back (Android) closes the QR sheet before leaving the SALA.
    backHooks.push(() => {
      if (screen === 'sala' && qrSheet) { closeQrSheet(); return true; }
      return false;
    });
    debugExtra.chegada = () => {
      const c = chegada || chegadaLast;
      const now = performance.now();
      return {
        active: !!chegada, out: c ? c.out : null, anf: c ? c.anf : null, ff: c ? c.ff : null, min: c ? c.min : null,
        elapsedMs: c ? Math.round((c.out ? c.outAt : now) - c.t0) : null, outMs: c && c.out ? Math.round(c.outAt - c.t0) : null, why: c ? c.why : null,
        warmGate: warmGate ? { done: warmGate.done, how: warmGate.how, ms: warmGate.ms } : null,
        mountWait: mountWait ? { sala: !!mountWait.sala, ms: Math.round(now - mountWait.since) } : null,
        body: Array.from(document.body.classList).filter(x => /^p2d|^lobby|^sala/.test(x)).join(' ')
      };
    };
    // ?dev: hold the hand-over (screenshots of the arrival, frozen with getAnimations()).
    debugExtra.chegadaHold = (on) => { chegadaHold = on !== false; if (!chegadaHold) soon(); return chegadaHold; };
    debugExtra.sala = () => ({
      qrSheet, qrOnPage: $('sala-qr').parentNode.id === 'sala-qr-aqui', qrCanvas: !!$('sala-qr').querySelector('canvas'),
      mode: ['nfc-on', 'nfc-off', 'sala-qrpag'].filter(id => !$(id).classList.contains('hidden')).join(','),
      pill: $('p2d-falta').textContent, err: !$('sala-err').classList.contains('hidden'),
      openQr() { openQrSheet(); return qrSheet; }
    });
  }

  function initLobby() {
    $('c-hist').addEventListener('click', openHist);
    $('b-vib').addEventListener('click', vibrate);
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
    $('c-settings').addEventListener('click', openSettings);
    // A touch anywhere skips the 3D ceremony (the lobby's bars are hidden
    // during it, F5c lobby-cer).
    window.addEventListener('pointerdown', () => {
      if (assembling && V()) { V().skipAnimation(); log('cerimônia pulada por toque'); }
    }, true);
    // F3: the host's start waits for the sets (ns.match.startGate).
    if (ns.match) ns.match.startGate = startGate;
    $('c-tilt').addEventListener('click', tiltClick); // F4b: lobby chip, the same routine
  }

  function initJogo() {
    $('m-hist').addEventListener('click', () => { sheetOpen = false; openHist(); });
    $('l-abandon').addEventListener('click', abandonAsk);
    $('m-settings').addEventListener('click', () => { sheetOpen = false; openSettings(); });
    // JOGO: menu ⋯, dialogs, promotion, end, connection lost.
    $('g-menu').addEventListener('click', openSheet);
    $('g-view').addEventListener('click', viewClick);
    // The gesture hint goes away at the first touch anywhere (it never takes
    // the touch itself: pointer-events none).
    window.addEventListener('pointerdown', (e) => {
      if (!hintOn) return;
      // P1: a touch on the hint chip (inside #g-bottom): hiding the gesture
      // hint now re-hugs the block at once and moves the chip from under the
      // finger before the click (seen with reduced motion). A bit later.
      if (e.target && e.target.closest && e.target.closest('#g-dica-chip')) { setTimeout(hideGestureHint, 450); return; }
      hideGestureHint();
    }, true);
    // Compatibility click of a board tap that lands on an overlay it opened (bug C2).
    window.addEventListener('click', onGhostClick, true);
    $('m-tilt').addEventListener('click', tiltClick); // tilt.enable() synchronously inside
    $('m-draw').addEventListener('click', offerDrawClick);
    $('m-resign').addEventListener('click', () => { sheetOpen = false; update(); resignAsk(); });
    $('m-recal').addEventListener('click', () => {
      if (ns.view3d) ns.view3d.tilt.recalibrate();
      sheetOpen = false;
      toast('Efeito 3D recentralizado');
      update();
    });
    $('m-diag').addEventListener('click', () => { sheetOpen = false; update(); openDiag(true); });
    $('m-leave').addEventListener('click', () => { sheetOpen = false; update(); leaveGame(); });
    $('m-close').addEventListener('click', closeSheet);
    $('g-sheet-scrim').addEventListener('click', closeSheet);
    // F5c: Som in the ⋯ sheet = the same preference as AJUSTES.
    $('m-som').addEventListener('click', () => { settingClick('som', ns.audio && ns.audio.muted ? '1' : '0'); update(); });
    document.querySelectorAll('[data-promo]').forEach((b) => b.addEventListener('click', () => choosePromo(b.dataset.promo)));
    $('p-cancel').addEventListener('click', () => { closePromo(); clearSel(); });
    $('p-scrim').addEventListener('click', () => { closePromo(); clearSel(); });
    $('o-yes').addEventListener('click', () => { if (ns.match.answerDraw(true)) log('empate aceito'); update(); });
    $('o-no').addEventListener('click', () => { if (ns.match.answerDraw(false)) log('empate recusado'); update(); });
    $('l-leave').addEventListener('click', () => { log('SAIR DA SALA (conexão perdida)'); leaveRoom(); });
    // F5c: the room's QR again (host waiting for the guest), in a sheet.
    $('l-qrbtn').addEventListener('click', () => { lostQrOpen = true; log('MOSTRAR QR (partida)'); update(); });
    $('l-inv-close').addEventListener('click', () => { lostQrOpen = false; update(); });
    $('l-inv-scrim').addEventListener('click', () => { lostQrOpen = false; update(); });
    // F5c: the tap ring, the HUD hugging the board.
    $('board').addEventListener('pointerdown', tapRing, { passive: true });
    window.addEventListener('resize', () => { if (screen === 'jogo') hugSoon(450); });
    // F5c: the end's layout is in px (fimLayout): redo it when the window
    // changes (Safari's address bar, rotation), debounced.
    let fimRelayout = 0;
    window.addEventListener('resize', () => {
      clearTimeout(fimRelayout);
      fimRelayout = setTimeout(() => {
        if (screen === 'jogo' && fimKind && document.body.classList.contains('fim')) fimLayout(fimKind);
      }, 300);
    });
    screenHooks.push((prev, name) => {
      if (name === 'jogo') { hugSoon(400); return; }
      if (prev === 'jogo') {
        fimReset();
        clearTimeout(hugTimer);
        hug = { top: 0, bottom: 0 };
        $('g-top').style.transform = '';
        $('g-bottom').style.transform = '';
        document.body.classList.remove('g-menu-on');
        xequeOff();
        beamKey = '';
        lostQrOpen = false;
      }
    });
    backHooks.push(() => {
      if (screen !== 'jogo') return false;
      if (lostQrOpen) { lostQrOpen = false; update(); return true; }
      if (fimVer) { fimVerTabuleiro(false); return true; }
      return false;
    });
    Object.assign(debugExtra, {
      // F5c (PARTIDA+FIM): what the screen shows, for tests and screenshots.
      hud() {
        return { top: $('g-peer').textContent, topNote: $('g-peer-note').textContent, me: $('g-me').textContent,
          meNote: $('g-turn-text').textContent, last: $('g-last').textContent, cls: $('s-jogo').className, hug: Object.assign({}, hug),
          insets: screen === 'jogo' ? gameInsets() : null };
      },
      fim() {
        const b = document.body.classList;
        return { gid: fimGid, kind: fimKind, ver: fimVer, cls: FIM_CLS.filter(c => b.contains(c)), head: $('e-head').textContent,
          title: $('e-title').textContent, msg: $('e-msg').textContent, score: fimScore, again: $('e-again').textContent,
          quer: b.contains('fim-quer') ? $('e-quer').textContent : null };
      },
      fimSkip() { fimSkip(); return true; },
      // Screenshots: hold the end at beat n (1 impact/cold, 2 title, 3 score
      // + roll, 4 actions), timers off.
      fimBeat(n) {
        if (!fimGid) return false;
        fimClear();
        const b = document.body.classList;
        b.remove('fim-f1', 'fim-f2', 'fim-f3', 'fim-roll', 'fim-f4', 'fim-fx', 'fim-ff');
        if (n >= 1) b.add('fim-f1');
        if (n >= 2) b.add('fim-f2', 'fim-fx');
        if (n >= 3) b.add('fim-f3', 'fim-roll');
        if (n >= 4) { b.add('fim-f4'); fimLegend(); } else if (fimKind !== 'win') setText('e-msg', '');
        return FIM_CLS.filter(c => b.contains(c));
      },
      verTabuleiro(on) { fimVerTabuleiro(on !== false); return fimVer; },
      openSheet() { openSheet(); return true; },
      closeSheet() { closeSheet(); return true; },
      openPromo(from, to) { openPromo(from || 'a7', to || 'a8'); return true; },
      closePromo() { closePromo(); return true; },
      cutIn() { xequeCutIn(); return $('s-jogo').classList.contains('s-cutin'); },
      // the band as laid out (rect, its text, the board's near edge)
      xfaixa() {
        const fx = $('g-xfaixa'), r = fx.getBoundingClientRect(), box = boardBox(), b = $('g-bottom').getBoundingClientRect();
        return { on: $('s-jogo').classList.contains('s-cutin'), shown: getComputedStyle(fx).display !== 'none',
          rect: [r.left, r.top, r.width, r.height].map(Math.round), text: fx.textContent,
          edge: box ? Math.round(box.bottom - 8) : null, hudTop: Math.round(b.top), sw: document.documentElement.scrollWidth, vw: window.innerWidth };
      },
      cutHold() { clearTimeout(cutTimer); return $('s-jogo').classList.contains('s-cutin'); },
      hugNow() { hugHud(); return Object.assign({}, hug); }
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
  }

  function initFim() {
    // F5c: Revanche = back to the room + PRONTO in one tap.
    $('e-again').addEventListener('click', rematchClick);
    $('e-leave').addEventListener('click', () => { log('SAIR DA SALA (fim de partida)'); leaveRoom(); });
    $('e-ver').addEventListener('click', () => fimVerTabuleiro(true));
    $('g-verres').addEventListener('click', () => fimVerTabuleiro(false));
    // A touch on the layer before the actions skips to the end state.
    $('g-end').addEventListener('pointerdown', fimSkip);
  }

  // F5c (a11y): a sheet that opens takes the focus (its ✕, else its first
  // button) and gives it back to whoever had it when it closes. One observer
  // on the class of each modal container (they open/close by .hidden).
  function initSheetFocus() {
    if (typeof MutationObserver !== 'function') return;
    const back = new Map();
    const shownNow = (el) => !el.classList.contains('hidden');
    const mo = new MutationObserver((recs) => {
      for (const r of recs) {
        const el = r.target;
        const was = r.oldValue != null && !/(^|\s)hidden(\s|$)/.test(r.oldValue);
        const open = shownNow(el);
        if (open === was) continue;
        try {
          if (open) {
            back.set(el, document.activeElement);
            const t = el.querySelector('.x:not(.hidden), button:not([disabled]):not(.hidden)');
            if (t && t.offsetParent !== null) t.focus({ preventScroll: true });
          } else {
            const p = back.get(el);
            back.delete(el);
            if (p && p !== document.body && document.contains(p) && p.offsetParent !== null) p.focus({ preventScroll: true });
          }
        } catch (e) { /* focus is a nicety */ }
      }
    });
    for (const id of ['c-overlay', 'sala-folha', 'l-invite', 'g-sheet', 'g-promo', 'g-offer', 'hist', 'ajustes', 'dlg']) {
      const el = $(id);
      if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    }
  }

  function init() {
    initBase();
    initSala();
    initLobby();
    initJogo();
    initDica();
    initFim();
    initSheetFocus();

    // three.js + chess.js + view (src/bridge.js, an ES module that runs after
    // this file): ready, failed, or never heard from.
    if (ns.ready) onReady();
    else {
      window.addEventListener('xadrez-ready', onReady);
      window.addEventListener('xadrez-load-error', onLoadError);
      setTimeout(() => { if (!ns.ready) onLoadError(); }, LOAD_TIMEOUT_MS);
    }

    // ?dev: hooks for automated tests (dev/duo.html).
    if (DEV) installDebug();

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
      hist() { return { open: histOpen, loading: histLoading, rows: $('h-list').children.length, status: $('h-status').textContent, score: $('h-score').dataset.text || $('h-score').textContent }; },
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
      server() { return Object.assign({}, ns.net.health || {}, { text: serverTrouble(), net: ns.net.status }); },
      // F5c
      pieceSvg(setId, type, cls) { return pieceSvg(setId, type, cls); },
      reduced() { return { now: reducedNow(), system: systemReduced(), html: document.documentElement.classList.contains('rm') }; },
      // Screenshots/tests of the BASE screens without the network.
      toast(t) { toast(String(t)); return true; },
      confirm(o) { askConfirm(Object.assign({ title: 'Teste?', msg: 'Só um teste.', yes: 'Confirmar' }, o || {})); return true; },
      loadError(t) { showLoadError(t || 'O 3D não carregou (teste).'); return true; },
      histRows(rows) { openHist(); histSeq++; histLoading = false; renderHist(rows || [], rows || []); return $('h-list').children.length; }
    };
    // F5c: what the SALA+LOBBY and PARTIDA+FIM packages registered.
    for (const k of Object.keys(debugExtra)) ns.debug[k] = debugExtra[k];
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
