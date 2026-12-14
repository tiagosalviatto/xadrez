(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // ns.professor — the hints of Oscar, the professor (P1; docs/plano-professor.md
  // 2.3-2.5). Stockfish 19 lite in a Worker + the fact analyst in a module
  // Worker; this file only exchanges short messages (nothing heavy on the main
  // thread, plan 2.4). Nothing is downloaded and no Worker exists before the
  // first pedir() (the room screen stays light: the NFC invite needs the tick).
  // The only work before that is the 31-byte WebAssembly.validate of the SIMD
  // check, once, on the first read of .estado / partida().
  //
  // Load order: a classic script after src/config.js and src/store.js (it reads
  // document.currentScript.src for the Worker paths and the ?v=). ns.Chess
  // (bridge.js) is used only for the generic-phrase fallback, at call time.
  //
  // ---------------------------------------------------------------- API
  //
  //   ns.professor.partida(gid)
  //       The game on screen (call on start and on resume). A new gid zeroes
  //       the failure count; the hint counter is per gid (key 'xadrez-dicas').
  //       Emits 'estado'. Cheap: no Worker, no download.
  //
  //   ns.professor.pedir({ gid, ply, moves, cor?, fen? }) -> Promise<resposta>
  //       moves: UCI moves of the whole game ('e2e4', 'e7e8q'), from the
  //       initial position (or from fen, if given). ply defaults to
  //       moves.length; cor ('w'|'b', the side asking) defaults to whose turn
  //       it is. NEVER rejects. resposta:
  //         { ok: true, dica, gasta: true }                 a new hint (now spent)
  //         { ok: true, dica, gasta: false, repetida: true } same gid+ply: same hint, free
  //         { ok: false, motivo, mensagem? } with motivo:
  //           'sem-dicas'    the 3 of this game are gone (never with ?dev)
  //           'indisponivel' no WASM SIMD, or 2 failures in a row this game
  //           'falhou'       engine did not load / watchdog / worker error (NOT spent)
  //           'cancelada'    cancelar() or a newer pedir() came first (NOT spent); detalhe = motivo
  //           'sem-lance'    the side to move has no legal move (mate/stalemate)
  //           'entrada'      bad arguments (mensagem says which)
  //       A second pedir() for the same gid+ply while the first runs returns
  //       the same promise (double tap).
  //
  //   ns.professor.cancelar(motivo) -> bool
  //       Drops the hint in flight ('stop' to the engine, the late bestmove is
  //       discarded by id) WITHOUT spending it. Call it on: your own move
  //       ('lance'), sync/resume ('sync'), game end ('fim'), leaving the game
  //       screen ('saiu'). Any motivo except 'fundo' also takes a shown hint
  //       off ('mostrando' -> 'pronta'). Page hidden is handled here (motivo
  //       'fundo', the shown hint stays).
  //   ns.professor.ocultar()      the card's ✕: 'mostrando' -> 'pronta' (reopen = pedir, free).
  //   ns.professor.fimDaPartida() cancelar('fim') + terminate() of the engine Worker.
  //
  //   ns.professor.estado        'pronta' | 'abrindo' | 'pensando' | 'mostrando' |
  //                              'sem-dicas' | 'falhou' | 'indisponivel'
  //       abrindo   engine Worker loading (1st tap; the UI may show "abrindo…" only after 400 ms)
  //       pensando  search + analysis running
  //       mostrando a hint is on screen (dicaAtual)
  //       falhou    the last try failed (toast "O professor não respondeu. A dica
  //                 não foi gasta."); the chip works as 'pronta'. Leaves on the
  //                 next pedir/cancelar/ocultar/partida.
  //       indisponivel  no SIMD ("Professor indisponível neste celular") or 2
  //                 failures in a row; until the next game (new gid).
  //       "not your turn" and "game over" are the UI's (ns.match.canPlay()).
  //   ns.professor.dicaAtual     the dica on screen, or null.
  //   ns.professor.contador(gid?) -> { gid, usadas, restantes, limite, semLimite }
  //       restantes = Infinity with ?dev (semLimite: true).
  //   ns.professor.on(evento, fn) -> unsubscribe function. Events:
  //       'estado' { estado, anterior, dica }   every change of .estado
  //       'gasta'  { gid, n, limite, semLimite } a hint was just spent: send
  //                ns.room.send('dica', { gid, n }) (plan 4.4; PROTO stays 4)
  //       'falha'  { motivo, mensagem, seguidas } after a failed try
  //   ns.professor.diag()         numbers for the diagnostics panel (cargaMs, buscas,
  //                               descartadas, vigiaStop/vigiaMata, ultima {ms, nos, prof,
  //                               nps, parou}, urls {motor, analista}).
  //   .estado and contador() are cheap (memory cache): fine to read on every tick.
  //
  //   dica = {
  //     gid, ply, cor, uci: 'g1f3', n: 1, limite: 3, semLimite: false,
  //     titulo: 'Dica do Oscar · 1 de 3'      (?dev: 'Dica do Oscar · 4 · sem limite (?dev)')
  //     lance: { de: 'g1', para: 'f3', promo: null, uci: 'g1f3', san: 'Nf3', sanPt: 'Cf3', peca, captura },
  //     texto: { titulo, frase, id },          from the analyst (pt-BR; titulo = the move in
  //                                            words, "Cavalo para f3"; null titulo in the fallback)
  //     fatos: [...], escolha: {...} | null,   from the analyst (diagnostics; [] / null on reopen)
  //       The hint's move is the ANALYST's choice among the 3 engine lines (the
  //       one it can explain); it is never outside them. motor.melhor = engine's 1st.
  //     analista: 'ok' | 'sem-texto' | 'reserva'  'reserva' = analyst failed; both non-ok
  //                                            cases carry the generic phrase (claims nothing)
  //     motor: { ms, nos, prof, nps, parou: 'nós'|'tempo'|'vigia', melhor, pvs } | null on reopen
  //   }
  //
  // ---------------------------------------------------------------- choices
  // - 'ucinewgame' before every search: SF by nodes is then deterministic, the
  //   same position gives the same hint whatever was asked before (P0 lesson 4).
  // - The engine only ever gets 'stop' while it searches; anything else waits
  //   for the bestmove (or for the watchdog's terminate()).
  // - The hint is spent only when the analysed hint is delivered (plan 2.3).
  // - If the analyst fails (module worker refused, timeout), the engine's move
  //   still goes out with a generic phrase that claims nothing (analista:
  //   'reserva'); that counts as a delivered hint.
  //
  // Tests: dev/professor-motor-test.html (+ node dev/professor-motor-test.js),
  // real engine: dev/professor-motor.html. criar(amb) builds an instance with
  // injected Worker/clock/store (the tests use it); ns.professor is criar()
  // over the real page.

  const ARQ_MOTOR = '../vendor/stockfish-19.0.2/stockfish-19-lite-single.js'; // relative to this file
  const ARQ_ANALISTA = 'professor/analista.js';
  const MULTIPV = 3;
  const GO = 'go nodes 250000 movetime 1500';
  const NOS = 250000;
  const T = {
    carga: 20000,     // Worker + uci + readyok (1st time: ~1.2 MB on 4G)
    pronto: 5000,     // ucinewgame + isready before each search
    stop: 2500,       // watchdog: 'stop' this long after 'go' (plan 1.1)
    mata: 4000,       // watchdog: terminate() (plan 1.1)
    analista: 3000,   // analyst answer; then the generic phrase
    fundo: 120000     // engine terminated after 2 min with the page hidden (plan 2.4)
  };
  const FALHAS_MAX = 2;          // in a row -> 'indisponivel' until the next game
  const CHAVE = 'dicas';         // localStorage 'xadrez-dicas' (ns.store adds the prefix)
  const MOSTRADAS_MAX = 24;
  const TITULO = 'Dica do Oscar';
  const FRASE_RESERVA = 'É o lance que o Oscar recomenda aqui. Olhe o que ele ataca e o que ele protege.';
  const MSG_FALHOU = 'O professor não respondeu. A dica não foi gasta.';
  const MSG_INDISPONIVEL = 'Professor indisponível neste celular';
  const SIMD_TESTE = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];

  // -------------------------------------------------------------- pure helpers

  // English SAN -> Portuguese (R rei, D dama, T torre, B bispo, C cavalo).
  const PT = { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' };
  function sanPt(san) { return typeof san === 'string' ? san.replace(/[KQRBN]/g, (c) => PT[c]) : san; }

  // One 'info' line -> { depth, multipv, cp | mate, bound, pv, nodes, nps, time } or null.
  function lerInfo(linha) {
    if (typeof linha !== 'string' || linha.indexOf('info ') !== 0) return null;
    const t = linha.trim().split(/\s+/);
    const r = { multipv: 1, pv: null };
    for (let i = 1; i < t.length; i++) {
      const w = t[i];
      if (w === 'string') return null; // free text: nothing to read
      if (w === 'depth') r.depth = +t[++i];
      else if (w === 'seldepth') r.seldepth = +t[++i];
      else if (w === 'multipv') r.multipv = +t[++i];
      else if (w === 'nodes') r.nodes = +t[++i];
      else if (w === 'nps') r.nps = +t[++i];
      else if (w === 'time') r.time = +t[++i];
      else if (w === 'hashfull' || w === 'tbhits' || w === 'currmovenumber' || w === 'currmove' || w === 'cpuload') i++;
      else if (w === 'score') {
        const k = t[++i], v = +t[++i];
        if (k === 'cp') r.cp = v; else if (k === 'mate') r.mate = v;
        while (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') r.bound = t[++i];
      } else if (w === 'lowerbound' || w === 'upperbound') r.bound = w;
      else if (w === 'pv') { r.pv = t.slice(i + 1); break; }
    }
    return r;
  }

  // Collects the lines of ONE search. linha(l) returns null until 'bestmove',
  // then the reading:
  //   { melhor: uci | null, ponder, pvs: [{ lance, cp | mate, pv, prof, k, aproximado? }],
  //     nos, prof, nps, tempo, fim: 'lance' | 'mate' | 'afogado' }
  // pvs: per multipv k, the LAST line with a pv that is not a lowerbound /
  // upperbound (the last complete depth of k), best first; the line whose move
  // is the bestmove always comes first (a bound line is used for it only when
  // no exact line has that move, marked aproximado). When the moves changed
  // rank in the last, unfinished depth (k=3 a bound line whose older exact
  // line is now the best move), the missing slot is filled with the most
  // recent exact line of another move (its prof says it is older).
  function criarLeitor() {
    const exatas = {};
    const historico = [];
    const limites = {};
    let nos = null, nps = null, tempo = null, prof = null, semPv = null;
    function linha(l) {
      if (typeof l !== 'string') return null;
      if (l.indexOf('bestmove') === 0) return fechar(l);
      const r = lerInfo(l);
      if (!r) return null;
      if (r.nodes != null) nos = r.nodes;
      if (r.nps != null) nps = r.nps;
      if (r.time != null) tempo = r.time;
      if (!r.pv || !r.pv.length) {
        if (r.cp != null || r.mate != null) semPv = r;
        return null;
      }
      const e = { lance: r.pv[0], pv: r.pv, prof: r.depth, k: r.multipv };
      if (r.mate != null) e.mate = r.mate; else if (r.cp != null) e.cp = r.cp;
      if (r.bound) limites[r.multipv] = e;
      else { exatas[r.multipv] = e; historico.push(e); if (r.multipv === 1 && r.depth != null) prof = r.depth; }
      return null;
    }
    function fechar(l) {
      const t = l.trim().split(/\s+/);
      const melhor = t[1] && t[1] !== '(none)' && t[1] !== '0000' ? t[1] : null;
      const ponder = t[2] === 'ponder' ? t[3] || null : null;
      const out = { melhor, ponder, pvs: [], nos, prof, nps, tempo, fim: 'lance' };
      if (!melhor) {
        out.fim = semPv && semPv.mate === 0 ? 'mate' : 'afogado';
        return out;
      }
      let pvs = Object.keys(exatas).map(Number).sort((a, b) => a - b).map((k) => exatas[k]);
      const i = pvs.findIndex((p) => p.lance === melhor);
      if (i > 0) pvs.unshift(pvs.splice(i, 1)[0]);
      else if (i < 0) {
        const lim = Object.keys(limites).map((k) => limites[k]).find((p) => p.lance === melhor);
        pvs.unshift(lim ? Object.assign({}, lim, { aproximado: true }) : { lance: melhor, pv: ponder ? [melhor, ponder] : [melhor], prof: null, k: 1, aproximado: true });
      }
      const vistos = {};
      pvs = pvs.filter((p) => (vistos[p.lance] ? false : (vistos[p.lance] = true)));
      for (let j = historico.length - 1; j >= 0 && pvs.length < MULTIPV; j--) {
        const h = historico[j];
        if (!vistos[h.lance]) { vistos[h.lance] = true; pvs.push(h); }
      }
      out.pvs = pvs.slice(0, MULTIPV);
      return out;
    }
    return { linha };
  }

  // -------------------------------------------------------------- environment

  function ambientePadrao() {
    const w = typeof window !== 'undefined' ? window : {};
    const doc = w.document || null;
    const cur = doc && doc.currentScript;
    const base = (cur && cur.src) || (w.location && w.location.href) || '';
    let v = '';
    try { v = new URL(base).searchParams.get('v') || ''; } catch (e) { /* no URL */ }
    let dev = false;
    try { dev = new URLSearchParams(w.location.search).has('dev'); } catch (e) { /* no location */ }
    return {
      base, v, dev, doc,
      criarWorker: (url, opts) => new w.Worker(url, opts),
      setTimeout: (f, ms) => w.setTimeout(f, ms),
      clearTimeout: (h) => w.clearTimeout(h),
      agora: () => (w.performance ? w.performance.now() : Date.now()),
      simd: () => {
        try { return typeof WebAssembly === 'object' && WebAssembly.validate(new Uint8Array(SIMD_TESTE)); } catch (e) { return false; }
      },
      store: () => ns.store,
      limite: () => (ns.config && ns.config.DICAS_POR_PARTIDA) || 3,
      Chess: () => ns.Chess,
      log: (m) => { if (ns.diag) ns.diag.log(m); }
    };
  }

  // -------------------------------------------------------------- instance

  function criar(ambParcial) {
    const amb = Object.assign(ambientePadrao(), ambParcial || {});
    const lerStore = () => (typeof amb.store === 'function' ? amb.store() : amb.store);
    const limite = () => (typeof amb.limite === 'function' ? amb.limite() : amb.limite) || 3;
    const log = (m) => { try { if (amb.log) amb.log('professor: ' + m); } catch (e) { /* diag off */ } };
    const url = (rel) => { try { return new URL(rel, amb.base).href; } catch (e) { return rel; } };

    const ouvintes = { estado: [], gasta: [], falha: [] };
    function emitir(ev, dado) {
      for (const fn of (ouvintes[ev] || []).slice()) { try { fn(dado); } catch (e) { console.error(e); } }
    }

    // -- state ------------------------------------------------------------
    let simdOk = null;
    const temSimd = () => (simdOk === null ? (simdOk = !!amb.simd()) : simdOk);
    let gid = null;
    let fase = 'ocioso';          // ocioso | abrindo | pensando | mostrando | falhou
    let dicaAtual = null;
    let falhasSeguidas = 0;
    let pedido = null;            // the hint in flight: { id, chave, promessa, resolver, cancelada }
    let seq = 0;
    let ultimoEstado = null;
    let timerFundo = null;
    const st = {
      cargas: 0, cargaMs: null, buscas: 0, descartadas: 0, vigiaStop: 0, vigiaMata: 0,
      falhas: 0, canceladas: 0, analistaReserva: 0, ultima: null, terminates: 0
    };

    function estado() {
      if (fase === 'mostrando') return 'mostrando';
      if (fase === 'abrindo' || fase === 'pensando') return fase;
      if (!temSimd() || falhasSeguidas >= FALHAS_MAX) return 'indisponivel';
      if (fase === 'falhou') return 'falhou';
      if (!amb.dev && gid != null && lerContador(gid).usadas >= limite()) return 'sem-dicas';
      return 'pronta';
    }
    function avisar() {
      const e = estado();
      if (e === ultimoEstado) return;
      const anterior = ultimoEstado;
      ultimoEstado = e;
      emitir('estado', { estado: e, anterior, dica: e === 'mostrando' ? dicaAtual : null });
    }
    function mudarFase(f) { fase = f; if (f !== 'mostrando') dicaAtual = null; avisar(); }

    // -- counter (plan 2.5) ------------------------------------------------
    // Read through a small cache (estado may be read on every tick); a copy is returned.
    let cache = null;
    function lerContador(g) {
      if (!cache || cache.gid !== g) {
        const s = lerStore();
        const o = s && s.getJSON ? s.getJSON(CHAVE, null) : null;
        cache = (!o || o.gid !== g || typeof o.usadas !== 'number')
          ? { gid: g, usadas: 0, mostradas: [] }
          : { gid: g, usadas: o.usadas, mostradas: Array.isArray(o.mostradas) ? o.mostradas : [] };
      }
      return { gid: g, usadas: cache.usadas, mostradas: cache.mostradas.slice() };
    }
    function gravarContador(c) {
      cache = { gid: c.gid, usadas: c.usadas, mostradas: c.mostradas.slice() };
      const s = lerStore();
      if (s && s.setJSON) s.setJSON(CHAVE, c);
    }
    function contador(g) {
      const id = g === undefined ? gid : g;
      const c = id == null ? { usadas: 0 } : lerContador(id);
      const lim = limite();
      return {
        gid: id, usadas: c.usadas, limite: lim, semLimite: !!amb.dev,
        restantes: amb.dev ? Infinity : Math.max(0, lim - c.usadas)
      };
    }
    function titulo(n) {
      return amb.dev ? TITULO + ' · ' + n + ' · sem limite (?dev)' : TITULO + ' · ' + n + ' de ' + limite();
    }

    function partida(g) {
      if (g == null) return;
      g = String(g);
      if (g !== gid) {
        if (pedido) cancelar('partida');
        gid = g;
        falhasSeguidas = 0;
        if (fase !== 'ocioso') mudarFase('ocioso');
      }
      avisar();
    }

    // -- engine Worker -------------------------------------------------------
    const M = { w: null, pronto: false, carregando: null, esperas: [], busca: null };

    function enviar(cmd) { if (M.w) { try { M.w.postMessage(cmd); } catch (e) { matar('postMessage: ' + e.message); } } }

    function esperar(re, ms) {
      return new Promise((res, rej) => {
        const w = { re, res, rej };
        w.t = amb.setTimeout(() => {
          const i = M.esperas.indexOf(w);
          if (i >= 0) M.esperas.splice(i, 1);
          rej(new Error('sem "' + re + '" em ' + ms + ' ms'));
        }, ms);
        M.esperas.push(w);
      });
    }

    function aoLinha(l) {
      for (let i = 0; i < M.esperas.length; i++) {
        const w = M.esperas[i];
        if (l.indexOf(w.re) === 0) { M.esperas.splice(i, 1); amb.clearTimeout(w.t); w.res(l); break; }
      }
      const b = M.busca;
      if (!b) return;
      const r = b.leitor.linha(l);
      if (r) terminarBusca(b, r, null);
    }

    function aoMensagem(ev) {
      const d = ev && ev.data;
      if (typeof d !== 'string') return;
      const ls = d.split('\n');
      for (const l of ls) if (l) aoLinha(l);
    }

    // terminate() the engine; whatever waited on it fails (the next hint reloads it).
    function matar(motivo) {
      const w = M.w;
      M.w = null;
      M.pronto = false;
      M.carregando = null;
      if (w) { try { w.terminate(); } catch (e) { /* already gone */ } st.terminates++; log('motor encerrado (' + motivo + ')'); }
      const es = M.esperas; M.esperas = [];
      for (const x of es) { amb.clearTimeout(x.t); x.rej(new Error(motivo)); }
      if (M.busca) terminarBusca(M.busca, null, new Error(motivo));
    }

    function garantirMotor() {
      if (M.w && M.pronto) return Promise.resolve();
      if (M.carregando) return M.carregando;
      const t0 = amb.agora();
      let w = null;
      const vivo = () => { if (M.w !== w) throw new Error('motor encerrado durante a carga'); };
      const carga = (async () => {
        try {
          w = amb.criarWorker(url(ARQ_MOTOR));
          M.w = w;
          w.onmessage = (ev) => { if (M.w === w) aoMensagem(ev); };
          w.onerror = (ev) => {
            if (ev && ev.preventDefault) ev.preventDefault();
            if (M.w === w) matar('erro no Worker do motor: ' + ((ev && ev.message) || '?'));
          };
          enviar('uci');
          await esperar('uciok', T.carga);
          vivo();
          enviar('setoption name MultiPV value ' + MULTIPV);
          enviar('isready');
          await esperar('readyok', T.carga);
          vivo();
          M.pronto = true;
          st.cargas++;
          st.cargaMs = Math.round(amb.agora() - t0);
          log('motor pronto em ' + st.cargaMs + ' ms');
        } catch (e) {
          if (!w || M.w === w) matar('carga: ' + e.message);
          throw e;
        } finally {
          if (M.carregando === carga) M.carregando = null;
        }
      })();
      M.carregando = carga;
      return carga;
    }

    // Resolves when no search is running (the old one answered or was killed).
    function motorLivre() { return M.busca ? M.busca.fim : Promise.resolve(); }

    function terminarBusca(b, leitura, erro) {
      if (M.busca !== b) return;
      M.busca = null;
      amb.clearTimeout(b.tStop); amb.clearTimeout(b.tMata);
      b.liberar();
      if (b.descartar) { st.descartadas++; b.rej(new Error('descartada')); return; }
      if (erro) b.rej(erro); else b.res(leitura);
    }

    // One search for request id. Throws on failure; resolves with the reading.
    async function buscar(req) {
      await motorLivre();
      if (req.cancelada) throw cancelErro();
      await garantirMotor();
      if (req.cancelada) throw cancelErro();
      enviar('ucinewgame');
      enviar('isready');
      try { await esperar('readyok', T.pronto); } catch (e) { matar('isready: ' + e.message); throw e; }
      if (req.cancelada) throw cancelErro();
      const pos = (req.fen ? 'position fen ' + req.fen : 'position startpos') + (req.moves.length ? ' moves ' + req.moves.join(' ') : '');
      enviar(pos);
      const b = { id: req.id, leitor: criarLeitor(), t0: amb.agora(), vigia: null, descartar: false };
      b.fim = new Promise((r) => { b.liberar = r; });
      const p = new Promise((res, rej) => { b.res = res; b.rej = rej; });
      M.busca = b;
      req.busca = b;
      st.buscas++;
      enviar(GO);
      b.tStop = amb.setTimeout(() => {
        if (M.busca !== b) return;
        b.vigia = 'stop'; st.vigiaStop++;
        log('vigia: stop aos ' + T.stop + ' ms');
        enviar('stop');
      }, T.stop);
      b.tMata = amb.setTimeout(() => {
        if (M.busca !== b) return;
        b.vigia = 'mata'; st.vigiaMata++;
        matar('vigia: sem bestmove em ' + T.mata + ' ms');
      }, T.mata);
      const leitura = await p;
      leitura.ms = Math.round(amb.agora() - b.t0);
      leitura.parou = b.vigia ? 'vigia' : (leitura.nos != null && leitura.nos >= NOS ? 'nós' : 'tempo');
      return leitura;
    }

    function cancelErro() { const e = new Error('cancelada'); e.cancelada = true; return e; }

    // -- analyst Worker -------------------------------------------------------
    const A = { w: null, esperas: new Map(), seq: 0 };

    function garantirAnalista() {
      if (A.w) return A.w;
      try {
        const w = amb.criarWorker(url(ARQ_ANALISTA + (amb.v ? '?v=' + encodeURIComponent(amb.v) : '')), { type: 'module' });
        w.onmessage = (ev) => {
          const d = ev && ev.data;
          if (!d || !A.esperas.has(d.id)) return;
          const x = A.esperas.get(d.id);
          A.esperas.delete(d.id);
          amb.clearTimeout(x.t);
          if (d.erro || !d.resultado) x.rej(new Error(d.erro || 'analista sem resultado'));
          else x.res(d.resultado);
        };
        w.onerror = (ev) => {
          if (ev && ev.preventDefault) ev.preventDefault();
          fecharAnalista('erro no Worker do analista: ' + ((ev && ev.message) || '?'));
        };
        A.w = w;
      } catch (e) {
        log('analista não abriu: ' + e.message);
        A.w = null;
      }
      return A.w;
    }
    function fecharAnalista(motivo) {
      const w = A.w; A.w = null;
      if (w) { try { w.terminate(); } catch (e) { /* gone */ } }
      for (const x of A.esperas.values()) { amb.clearTimeout(x.t); x.rej(new Error(motivo)); }
      A.esperas.clear();
    }
    function analisar(entrada) {
      const w = garantirAnalista();
      if (!w) return Promise.reject(new Error('analista indisponível'));
      const id = ++A.seq;
      return new Promise((res, rej) => {
        const x = { res, rej };
        x.t = amb.setTimeout(() => { A.esperas.delete(id); rej(new Error('analista sem resposta em ' + T.analista + ' ms')); }, T.analista);
        A.esperas.set(id, x);
        try { w.postMessage({ id, entrada }); } catch (e) { A.esperas.delete(id); amb.clearTimeout(x.t); rej(e); }
      });
    }

    // Generic hint when the analyst failed: the move in Portuguese SAN, a phrase that claims nothing.
    function reserva(req, uci) {
      const lance = { de: uci.slice(0, 2), para: uci.slice(2, 4), promo: uci[4] || null, san: uci, sanPt: uci };
      try {
        const C = amb.Chess ? amb.Chess() : null;
        if (typeof C === 'function') {
          const c = req.fen ? new C(req.fen) : new C();
          for (const m of req.moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] || undefined });
          const mv = c.move({ from: lance.de, to: lance.para, promotion: lance.promo || undefined });
          lance.san = mv.san; lance.sanPt = sanPt(mv.san);
        }
      } catch (e) { /* keeps the UCI text */ }
      lance.uci = uci;
      return { lance, texto: { titulo: null, frase: FRASE_RESERVA, id: null }, fatos: [] };
    }

    // -- the hint --------------------------------------------------------------
    function chaveDe(g, ply, moves) { return g + '|' + ply + '|' + (moves.length ? moves[moves.length - 1] : '-'); }

    function validar(p) {
      if (!p || typeof p !== 'object') return 'sem argumentos';
      if (p.gid == null || p.gid === '') return 'gid vazio';
      if (!Array.isArray(p.moves) || p.moves.some((m) => typeof m !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) return 'moves inválidos';
      const ply = p.ply == null ? p.moves.length : p.ply;
      if (!p.fen && ply !== p.moves.length) return 'ply ' + ply + ' ≠ ' + p.moves.length + ' lances';
      if (p.cor != null && p.cor !== 'w' && p.cor !== 'b') return 'cor inválida';
      if (!p.fen && p.cor != null && p.cor !== (p.moves.length % 2 ? 'b' : 'w')) return 'não é a vez de ' + p.cor;
      return null;
    }

    function pedir(p) {
      const erro = validar(p);
      if (erro) return Promise.resolve({ ok: false, motivo: 'entrada', mensagem: erro });
      partida(p.gid);
      const moves = p.moves.slice();
      const ply = p.ply == null ? moves.length : p.ply;
      const fen = p.fen || null;
      const cor = p.cor || (fen ? fen.split(/\s+/)[1] : (moves.length % 2 ? 'b' : 'w'));
      const chave = chaveDe(gid, ply, moves);
      const ultimo = moves.length ? moves[moves.length - 1] : null;

      // Same position: the same hint again, free (plan 2.4).
      const c = lerContador(gid);
      const vista = c.mostradas.find((m) => m && m.ply === ply && m.ultimo === ultimo && m.lance);
      if (vista) {
        if (pedido) cancelar('nova-posicao');
        dicaAtual = montarDica({ gid, ply, cor, uci: vista.uci, n: vista.n, lance: vista.lance, texto: vista.texto, fatos: [], analista: vista.analista || 'ok', motor: null });
        fase = 'mostrando';
        avisar();
        return Promise.resolve({ ok: true, dica: dicaAtual, gasta: false, repetida: true });
      }
      if (!temSimd()) { avisar(); return Promise.resolve({ ok: false, motivo: 'indisponivel', mensagem: MSG_INDISPONIVEL }); }
      if (falhasSeguidas >= FALHAS_MAX) { avisar(); return Promise.resolve({ ok: false, motivo: 'indisponivel', mensagem: MSG_INDISPONIVEL }); }
      if (!amb.dev && c.usadas >= limite()) { avisar(); return Promise.resolve({ ok: false, motivo: 'sem-dicas' }); }
      if (pedido && pedido.chave === chave) return pedido.promessa;
      if (pedido) cancelar('nova-posicao');

      const req = { id: ++seq, chave, gid, ply, cor, fen, moves, cancelada: null, t0: amb.agora() };
      req.promessa = new Promise((r) => { req.resolver = r; });
      pedido = req;
      if (fase === 'mostrando') dicaAtual = null;
      mudarFase(M.pronto ? 'pensando' : 'abrindo');
      garantirAnalista(); // in parallel with the engine (plan 2.3)
      rodar(req);
      return req.promessa;
    }

    async function rodar(req) {
      let leitura;
      try {
        const carga = garantirMotor();
        carga.then(() => { if (pedido === req && fase === 'abrindo') mudarFase('pensando'); }, () => {});
        leitura = await buscar(req);
      } catch (e) {
        if (req.cancelada || e.cancelada || (e && e.message === 'descartada')) return; // already answered by cancelar()
        return falhar(req, 'motor', e.message);
      }
      if (pedido !== req || req.cancelada) { st.descartadas++; return; }
      st.ultima = { ms: leitura.ms, nos: leitura.nos, prof: leitura.prof, nps: leitura.nps, parou: leitura.parou };
      if (!leitura.melhor) {
        pedido = null;
        mudarFase('ocioso');
        req.resolver({ ok: false, motivo: 'sem-lance', mensagem: leitura.fim === 'mate' ? 'xeque-mate' : 'afogado' });
        return;
      }
      const pvs = leitura.pvs.map((x) => {
        const o = { lance: x.lance, pv: x.pv.slice(0, 12) };
        if (x.mate != null) o.mate = x.mate; else if (x.cp != null) o.cp = x.cp;
        // depth and bound go along: the analyst never swaps to a shallower or
        // bound line (their scores are not comparable to the first)
        if (typeof x.prof === 'number') o.prof = x.prof;
        if (x.aproximado) o.aproximado = true;
        return o;
      });
      let r, origem = 'ok';
      try {
        const ultima = lerContador(req.gid).mostradas.slice(-1)[0];
        r = await analisar({
          fen: req.fen || undefined, moves: req.moves, pvs, cor: req.cor, ply: req.ply,
          ultimaFrase: ultima && ultima.texto ? (ultima.texto.id || ultima.texto.frase) : undefined
        });
        // The analyst may pick another MultiPV line (the one it can explain);
        // never a move the engine did not give.
        const uci = r && r.lance ? r.lance.de + r.lance.para + (r.lance.promo || '') : null;
        if (!uci || !pvs.some((x) => x.lance === uci)) throw new Error('analista devolveu um lance fora das linhas do motor: ' + uci);
        if (!r.texto || !r.texto.frase) origem = 'sem-texto';
      } catch (e) {
        if (pedido !== req || req.cancelada) { st.descartadas++; return; }
        log('analista: ' + e.message + ' → frase genérica');
        st.analistaReserva++;
        r = reserva(req, leitura.melhor);
        origem = 'reserva';
      }
      if (pedido !== req || req.cancelada) { st.descartadas++; return; }
      // Delivered: only now the hint is spent (plan 2.3).
      const c = lerContador(req.gid);
      c.usadas += 1;
      const lance = Object.assign({}, r.lance);
      if (!lance.sanPt) lance.sanPt = sanPt(lance.san);
      const uci = lance.de + lance.para + (lance.promo || '');
      lance.uci = uci;
      const texto = r.texto && r.texto.frase ? { titulo: r.texto.titulo || null, frase: r.texto.frase, id: r.texto.id || null } : { titulo: null, frase: FRASE_RESERVA, id: null };
      c.mostradas = c.mostradas.concat([{ ply: req.ply, ultimo: req.moves.length ? req.moves[req.moves.length - 1] : null, uci, n: c.usadas, lance, texto, analista: origem }]).slice(-MOSTRADAS_MAX);
      gravarContador(c);
      falhasSeguidas = 0;
      pedido = null;
      dicaAtual = montarDica({
        gid: req.gid, ply: req.ply, cor: req.cor, uci, n: c.usadas, lance, texto,
        fatos: r.fatos || [], analista: origem, escolha: r.escolha || null,
        motor: { ms: leitura.ms, nos: leitura.nos, prof: leitura.prof, nps: leitura.nps, parou: leitura.parou, melhor: leitura.melhor, pvs }
      });
      dicaAtual.ms = Math.round(amb.agora() - req.t0);
      log('dica ' + c.usadas + ': ' + lance.sanPt + ' (' + dicaAtual.ms + ' ms, ' + leitura.parou + ', ' + origem + ')');
      fase = 'mostrando';
      emitir('gasta', { gid: req.gid, n: c.usadas, limite: limite(), semLimite: !!amb.dev });
      avisar();
      req.resolver({ ok: true, dica: dicaAtual, gasta: true });
    }

    function montarDica(o) {
      return {
        gid: o.gid, ply: o.ply, cor: o.cor, uci: o.uci, n: o.n, limite: limite(), semLimite: !!amb.dev,
        titulo: titulo(o.n), lance: o.lance, texto: o.texto, fatos: o.fatos, analista: o.analista,
        escolha: o.escolha || null, motor: o.motor
      };
    }

    function falhar(req, onde, msg) {
      if (pedido !== req) return;
      pedido = null;
      falhasSeguidas++;
      st.falhas++;
      log('falhou (' + onde + '): ' + msg + ' · seguidas ' + falhasSeguidas);
      const indisponivel = falhasSeguidas >= FALHAS_MAX;
      const mensagem = indisponivel ? MSG_INDISPONIVEL : MSG_FALHOU;
      fase = 'falhou';
      dicaAtual = null;
      emitir('falha', { motivo: onde + ': ' + msg, mensagem, seguidas: falhasSeguidas });
      avisar();
      req.resolver({ ok: false, motivo: indisponivel ? 'indisponivel' : 'falhou', mensagem, detalhe: msg });
    }

    function cancelar(motivo) {
      motivo = motivo || 'cancelada';
      let algo = false;
      const req = pedido;
      if (req) {
        algo = true;
        pedido = null;
        req.cancelada = motivo;
        st.canceladas++;
        if (M.busca && M.busca.id === req.id) { M.busca.descartar = true; enviar('stop'); }
        req.resolver({ ok: false, motivo: 'cancelada', detalhe: motivo });
      }
      if (fase === 'abrindo' || fase === 'pensando' || fase === 'falhou' || (fase === 'mostrando' && motivo !== 'fundo')) {
        algo = algo || fase === 'mostrando';
        mudarFase('ocioso');
      } else avisar();
      return algo;
    }

    function ocultar() { if (fase === 'mostrando' || fase === 'falhou') mudarFase('ocioso'); }

    // Leaving the game frees both Workers: nothing of the professor survives
    // into the lobby or the room (the NFC invite there must stay light). The
    // next game reopens them from the HTTP cache.
    function fimDaPartida() {
      cancelar('fim');
      matar('fim da partida');
      fecharAnalista('fim da partida');
    }

    // -- background (plan 2.4) -------------------------------------------------
    function aoVisibilidade() {
      const d = amb.doc;
      if (!d) return;
      if (d.hidden) {
        // nothing asked yet (the room, the lobby): nothing to do, and no
        // estado read (it would run the SIMD test outside the game)
        if (!pedido && fase === 'ocioso' && !M.w && simdOk === null) return;
        cancelar('fundo');
        if (!timerFundo) timerFundo = amb.setTimeout(() => { timerFundo = null; if (amb.doc && amb.doc.hidden) { matar('2 min em segundo plano'); fecharAnalista('2 min em segundo plano'); } }, T.fundo);
      } else if (timerFundo) {
        amb.clearTimeout(timerFundo);
        timerFundo = null;
      }
    }
    if (amb.doc && amb.doc.addEventListener) amb.doc.addEventListener('visibilitychange', aoVisibilidade);

    function on(ev, fn) {
      if (!ouvintes[ev]) throw new Error('evento desconhecido: ' + ev);
      ouvintes[ev].push(fn);
      return () => { const i = ouvintes[ev].indexOf(fn); if (i >= 0) ouvintes[ev].splice(i, 1); };
    }

    function diag() {
      return Object.assign({
        // estado only once the SIMD test ran (a diagnostics read in the room
        // must not run it: nothing of the professor runs before the game)
        simd: simdOk, estado: simdOk === null ? null : estado(), gid, falhasSeguidas,
        motor: M.w ? (M.pronto ? (M.busca ? 'buscando' : 'pronto') : 'abrindo') : 'parado',
        analista: A.w ? 'aberto' : 'parado', semLimite: !!amb.dev,
        urls: { motor: url(ARQ_MOTOR), analista: url(ARQ_ANALISTA + (amb.v ? '?v=' + encodeURIComponent(amb.v) : '')) }
      }, st, { ultima: st.ultima && Object.assign({}, st.ultima) });
    }

    return {
      partida, pedir, cancelar, ocultar, fimDaPartida, contador, on, diag,
      get estado() { return estado(); },
      get dicaAtual() { return dicaAtual; },
      // tests / dev page
      _aoVisibilidade: aoVisibilidade,
      _T: T
    };
  }

  const inst = criar();
  inst._criar = criar;
  inst._uci = { lerInfo, criarLeitor, sanPt, GO, MULTIPV, NOS };
  ns.professor = inst;
})();
