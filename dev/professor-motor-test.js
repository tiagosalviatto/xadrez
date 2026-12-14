(function () {
  // Tests of the professor's engine runtime (src/professor.js), plan 5.2
  // items 3, 4 and 5. No network, no real engine:
  //
  //   U  UCI reader: REAL Stockfish 19 lite transcripts (dev/professor-uci-gravado.js,
  //      recorded by tools/gravar-uci-professor.mjs) with the expected reading
  //      written here by hand (golden), plus two synthetic cases the real engine
  //      did not produce (multipv out of order, a lowerbound that changes the best).
  //   F  queue and races: a FAKE engine Worker and a fake analyst Worker on a
  //      simulated clock (the late bestmove of an old search is discarded,
  //      cancelling on your own move, the watchdog at 2.5 s / 4 s, a failure does
  //      not spend, background, end of game).
  //   C  counter: persisted per gid, resume, new game zeroes it, reload in the
  //      middle, same position does not spend, ?dev without limit.
  //
  // src/professor.js is run from its source text in its own fake window (like
  // dev/match-test.js) and each scenario builds an instance with
  // ns.professor._criar(amb), injecting Worker, clock, store and document.
  //
  //   browser: dev/professor-motor-test.html
  //   node:    node dev/professor-motor-test.js     (exit code 1 if anything fails)
  //   ProfessorMotorTest.run({ professorSrc, gravado }) -> Promise<{passed, failed, details}>

  // -- small asserts -----------------------------------------------------------------
  function eq(a, b, msg) {
    const ja = JSON.stringify(a), jb = JSON.stringify(b);
    if (ja !== jb) throw new Error((msg || 'valor') + ': esperado ' + jb + ', veio ' + ja);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'falhou'); }
  async function micro() { for (let i = 0; i < 40; i++) await Promise.resolve(); }

  // -- simulated clock -------------------------------------------------------------------
  function relogio() {
    const R = { t: 0, seq: 0, timers: [] };
    R.setTimeout = (fn, ms) => { const h = { at: R.t + Math.max(0, ms || 0), fn, seq: R.seq++ }; R.timers.push(h); return h; };
    R.clearTimeout = (h) => { const i = R.timers.indexOf(h); if (i >= 0) R.timers.splice(i, 1); };
    R.agora = () => R.t;
    // Runs every timer due up to t + ms, in time order, flushing promises between them.
    R.avancar = async (ms) => {
      const fim = R.t + ms;
      await micro();
      for (;;) {
        R.timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
        const h = R.timers[0];
        if (!h || h.at > fim) break;
        R.timers.shift();
        R.t = h.at;
        h.fn();
        await micro();
      }
      R.t = fim;
      await micro();
    };
    return R;
  }

  // -- fake Stockfish Worker ------------------------------------------------------------
  // cfg: cargaMs (uciok delay), buscaMs (go -> bestmove), stopMs (stop -> bestmove),
  // ignoraStop, travaGo (never answers go), semUciok, erroNaCarga (onerror),
  // resposta(positionCmd) -> { linhas: [...info], melhor, ponder? }
  function motorFalso(R, cfg, registro) {
    const c = Object.assign({ cargaMs: 150, buscaMs: 300, stopMs: 5 }, cfg || {});
    const w = { cmds: [], morto: false, onmessage: null, onerror: null, url: null, busca: null, pos: null };
    const post = (l, ms) => R.setTimeout(() => { if (!w.morto && w.onmessage) w.onmessage({ data: l }); }, ms || 0);
    function responder(b) {
      if (b.feito) return;
      b.feito = true;
      if (w.busca === b) w.busca = null;
      R.clearTimeout(b.h);
      const r = b.r;
      for (const l of r.linhas || []) if (!w.morto && w.onmessage) w.onmessage({ data: l });
      if (!w.morto && w.onmessage) w.onmessage({ data: 'bestmove ' + (r.melhor || '(none)') + (r.ponder ? ' ponder ' + r.ponder : '') });
    }
    w.postMessage = (cmd) => {
      if (w.morto) return;
      w.cmds.push([R.t, cmd]);
      if (registro) registro.push(cmd);
      if (cmd === 'uci') {
        if (c.erroNaCarga) { R.setTimeout(() => { if (w.onerror) w.onerror({ message: 'falso: wasm não baixou', preventDefault() {} }); }, c.cargaMs); return; }
        if (c.semUciok) return;
        post('id name Falso 1', c.cargaMs); post('uciok', c.cargaMs);
      } else if (cmd === 'isready') post('readyok', 1);
      else if (cmd.indexOf('position') === 0) w.pos = cmd;
      else if (cmd.indexOf('go') === 0) {
        if (c.travaGo) return;
        const r = (c.resposta && c.resposta(w.pos)) || { linhas: ['info depth 10 multipv 1 score cp 30 nodes 250000 nps 800000 pv a2a3 a7a6'], melhor: 'a2a3' };
        const b = { r, pos: w.pos, feito: false };
        b.h = R.setTimeout(() => responder(b), typeof c.buscaMs === 'function' ? c.buscaMs(w.pos) : c.buscaMs);
        w.busca = b;
      } else if (cmd === 'stop') {
        const b = w.busca;
        if (b && !c.ignoraStop) R.setTimeout(() => responder(b), c.stopMs);
      }
    };
    w.terminate = () => { w.morto = true; };
    return w;
  }

  // -- fake analyst Worker -----------------------------------------------------------------
  // cfg: ms, erro (answers {erro}), outroLance (a move outside the lines), escolhe (index
  // of the MultiPV line it picks), semResposta, semTexto, lancaNaCriacao, antigo (old core:
  // English san only). Same shape as analista.js sends (san English, sanPt).
  function analistaFalso(R, cfg) {
    const c = Object.assign({ ms: 40 }, cfg || {});
    const w = { msgs: [], morto: false, onmessage: null, onerror: null, url: null, opts: null };
    w.postMessage = (m) => {
      w.msgs.push(m);
      if (c.semResposta) return;
      const pv = m.entrada.pvs[c.escolhe || 0];
      let uci = pv.lance;
      if (c.outroLance) uci = 'h2h3';
      const resultado = {
        lance: c.antigo
          ? { de: uci.slice(0, 2), para: uci.slice(2, 4), promo: uci[4] || null, san: 'Nf3' }
          : { de: uci.slice(0, 2), para: uci.slice(2, 4), promo: uci[4] || null, uci, san: 'Nf3', sanPt: 'Cf3' },
        fatos: [{ tipo: 'teste', peso: 1, confirmado: true, dados: {} }],
        texto: c.semTexto ? null : { titulo: 'Cavalo para f3', frase: 'Frase de teste para ' + uci + '.', id: 'teste#' + uci },
        escolha: { indice: c.escolhe || 0, trocou: !!c.escolhe }
      };
      R.setTimeout(() => {
        if (w.morto || !w.onmessage) return;
        w.onmessage({ data: c.erro ? { id: m.id, erro: 'falso: quebrou' } : { id: m.id, resultado } });
      }, c.ms);
    };
    w.terminate = () => { w.morto = true; };
    return w;
  }

  function lojaFalsa(inicial) {
    const m = new Map(Object.entries(inicial || {}));
    return {
      m,
      getJSON: (k, d) => { if (!m.has(k)) return d; try { return JSON.parse(m.get(k)); } catch (e) { return d; } },
      setJSON: (k, v) => { if (v == null) m.delete(k); else m.set(k, JSON.stringify(v)); return true; },
      bruto: (k) => m.get(k)
    };
  }

  function docFalso() {
    const ls = [];
    return {
      hidden: false,
      addEventListener: (ev, fn) => { if (ev === 'visibilitychange') ls.push(fn); },
      mudar(h) { this.hidden = h; for (const f of ls.slice()) f(); }
    };
  }

  // A world: one professor instance over fakes. o: { motor, analista, simd, dev, loja, R, doc, Chess }
  function mundo(env, o) {
    o = o || {};
    const R = o.R || relogio();
    const loja = o.loja || lojaFalsa();
    const doc = o.doc === undefined ? docFalso() : o.doc;
    const motores = [], analistas = [], cmds = [];
    const win = { Xadrez: {} };
    // eslint-disable-next-line no-new-func
    new Function('window', env.professorSrc)(win);
    const P = win.Xadrez.professor._criar({
      base: 'http://teste/xadrez/src/professor.js?v=p1', v: 'p1', dev: !!o.dev, doc,
      criarWorker: (url, opts) => {
        if (/analista/.test(url)) {
          if (o.analista && o.analista.lancaNaCriacao) throw new Error('falso: module worker não suportado');
          const a = analistaFalso(R, o.analista); a.url = url; a.opts = opts; analistas.push(a); return a;
        }
        const m = motorFalso(R, typeof o.motor === 'function' ? o.motor(motores.length) : o.motor, cmds);
        m.url = url; motores.push(m); return m;
      },
      setTimeout: R.setTimeout, clearTimeout: R.clearTimeout, agora: R.agora,
      simd: () => (o.simd === undefined ? true : o.simd),
      store: loja, limite: 3, Chess: () => o.Chess || null, log: null
    });
    const estados = [], gastas = [], falhas = [];
    P.on('estado', (e) => estados.push(e.estado));
    P.on('gasta', (g) => gastas.push(g));
    P.on('falha', (f) => falhas.push(f));
    return { P, R, loja, doc, motores, analistas, cmds, estados, gastas, falhas, win };
  }

  // A legal-looking game: ply n -> the first n moves of this list.
  const JOGO = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'f8c5', 'c2c3', 'd7d6', 'e1g1', 'e8g8'];
  const lances = (n) => JOGO.slice(0, n);
  const posCmd = (n) => 'position startpos' + (n ? ' moves ' + lances(n).join(' ') : '');

  const GO = 'go nodes 250000 movetime 1500';

  // Reads a recorded transcript with the module's own reader.
  function ler(env, linhas) {
    const win = { Xadrez: {} };
    // eslint-disable-next-line no-new-func
    new Function('window', env.professorSrc)(win);
    const L = win.Xadrez.professor._uci.criarLeitor();
    let r = null;
    for (const l of linhas) { const x = L.linha(l); if (x) { r = x; break; } }
    return r;
  }
  const caso = (env, nome) => {
    const c = env.gravado.casos.find((x) => x.nome === nome);
    if (!c) throw new Error('transcrição ausente: ' + nome);
    return c;
  };
  const resumoPvs = (r) => r.pvs.map((p) => p.lance + ':' + (p.mate != null ? '#' + p.mate : p.cp) + '@' + p.prof + (p.aproximado ? '~' : '')).join(' ');

  const scenarios = [];
  const T = (name, fn) => scenarios.push({ name, fn });

  // ================================================================ U: UCI reader
  T('U1 real · abertura: 3 linhas, a de cada multipv na última profundidade completa', (env) => {
    const r = ler(env, caso(env, 'abertura').linhas);
    eq(r.melhor, 'g1f3', 'melhor'); eq(r.ponder, 'g8f6', 'ponder'); eq(r.fim, 'lance', 'fim');
    eq(r.pvs.map((p) => p.lance), ['g1f3', 'b1c3', 'd2d4'], 'lances');
    eq(r.pvs.map((p) => p.cp), [31, 13, 10], 'notas');
    eq(r.pvs.map((p) => p.prof), [14, 13, 13], 'profundidades (pv2/pv3 ficam na 13: a 14 não terminou para elas)');
    eq(r.nos, 250180, 'nós'); eq(r.prof, 14, 'prof');
    eq(r.pvs[0].pv.slice(0, 3), ['g1f3', 'g8f6', 'd2d4'], 'pv');
    return resumoPvs(r);
  });
  T('U2 real · garfo: Cc7+ é o 1º, sem mate', (env) => {
    const r = ler(env, caso(env, 'garfo').linhas);
    eq(r.melhor, 'b5c7'); eq(r.pvs.map((p) => p.lance), ['b5c7', 'b5d4', 'b5c3']);
    eq(r.pvs.map((p) => p.cp), [-5, -10, -13]);
    ok(r.pvs.every((p) => p.mate === undefined), 'sem mate');
    return resumoPvs(r);
  });
  T('U3 real · mate a favor: mate 1 no 1º, cp nos outros, bestmove sem ponder', (env) => {
    const r = ler(env, caso(env, 'mate-a-favor').linhas);
    eq(r.melhor, 'h5f7'); eq(r.ponder, null, 'ponder');
    eq(r.pvs[0].mate, 1, 'mate'); eq(r.pvs[0].cp, undefined, 'sem cp junto do mate');
    eq(r.pvs.map((p) => p.lance), ['h5f7', 'h5h4', 'h5g5']);
    eq(r.pvs.slice(1).map((p) => p.cp), [-239, -246]);
    return resumoPvs(r);
  });
  T('U4 real · mate contra: score mate -13 lido com o sinal', (env) => {
    const r = ler(env, caso(env, 'mate-contra').linhas);
    eq(r.melhor, 'e5e4'); eq(r.pvs[0].mate, -13, 'mate -n');
    eq(r.pvs.slice(1).map((p) => p.cp), [-651, -653]);
    return resumoPvs(r);
  });
  T('U5 real · levou mate: bestmove (none) + score mate 0 → sem lance, fim "mate"', (env) => {
    const r = ler(env, caso(env, 'levou-mate').linhas);
    eq(r.melhor, null); eq(r.pvs, []); eq(r.fim, 'mate');
    return 'bestmove (none) · ' + r.fim;
  });
  T('U6 real · afogado: bestmove (none) + score cp 0 → fim "afogado"', (env) => {
    const r = ler(env, caso(env, 'afogado').linhas);
    eq(r.melhor, null); eq(r.fim, 'afogado');
    return 'bestmove (none) · ' + r.fim;
  });
  T('U7 real · stop cedo: a última linha do multipv 3 é upperbound → fica a da prof. 11', (env) => {
    const linhas = caso(env, 'stop-cedo').linhas;
    ok(linhas.some((l) => /multipv 3 score cp 14 upperbound/.test(l)), 'a transcrição devia ter a linha upperbound');
    const r = ler(env, linhas);
    eq(r.melhor, 'b1c3'); eq(r.pvs.map((p) => p.lance), ['b1c3', 'g1f3', 'c1f4']);
    eq(r.pvs[2].cp, 13, 'cp do pv3 (não o 14 do upperbound)'); eq(r.pvs[2].prof, 11, 'prof do pv3');
    eq(r.pvs[2].pv.length > 2, true, 'pv inteira, não a pv curta do upperbound');
    return resumoPvs(r);
  });
  T('U8 real · só 2 lances legais: MultiPV 3 devolve 2 linhas (cp 0 e mate -12)', (env) => {
    const r = ler(env, caso(env, 'lance-unico').linhas);
    eq(r.melhor, 'e1d2'); eq(r.pvs.length, 2, 'linhas');
    eq(r.pvs[0].cp, 0); eq(r.pvs[1].mate, -12);
    return resumoPvs(r);
  });
  T('U8b real · multipv 3 termina em lowerbound e o exato antigo do k=3 virou o melhor → a vaga vai para o lance exato mais recente de outro lance', (env) => {
    const linhas = caso(env, 'bound-no-fim').linhas;
    ok(linhas.some((l) => /multipv 3 score cp 12 lowerbound/.test(l)), 'a transcrição devia terminar o k=3 em lowerbound');
    const r = ler(env, linhas);
    eq(r.melhor, 'd1c2');
    eq(r.pvs.map((p) => p.lance + ':' + p.cp + '@' + p.prof), ['d1c2:24@14', 'c4d5:20@14', 'a1c1:23@13']);
    return resumoPvs(r);
  });
  T('U9 sintético · multipv fora de ordem (estilo Lozza) sai ordenado por k', (env) => {
    const r = ler(env, [
      'info depth 9 multipv 3 score cp 5 nodes 900 pv d2d4 d7d5',
      'info depth 9 multipv 1 score cp 40 nodes 900 pv e2e4 e7e5',
      'info depth 9 multipv 2 score cp 20 nodes 900 pv g1f3 g8f6',
      'info depth 10 multipv 2 score cp 22 nodes 1500 pv g1f3 d7d5',
      'bestmove e2e4 ponder e7e5'
    ]);
    eq(r.pvs.map((p) => p.lance + p.cp), ['e2e440', 'g1f322', 'd2d45']);
    eq(r.pvs[1].prof, 10, 'pv2 da prof. 10');
    return resumoPvs(r);
  });
  T('U10 sintético · lowerbound muda o melhor: o lance do bestmove vem 1º (aproximado)', (env) => {
    const r = ler(env, [
      'info depth 12 multipv 1 score cp 20 nodes 5000 pv e2e4 e7e5',
      'info depth 12 multipv 2 score cp 10 nodes 5000 pv d2d4 d7d5',
      'info depth 13 multipv 1 score cp 60 lowerbound nodes 7000 pv c2c4',
      'bestmove c2c4'
    ]);
    eq(r.pvs.map((p) => p.lance), ['c2c4', 'e2e4', 'd2d4']);
    eq(r.pvs[0].aproximado, true); eq(r.pvs[0].cp, 60);
    const r2 = ler(env, ['info depth 1 currmove e2e4 currmovenumber 1', 'bestmove g1f3 ponder g8f6']);
    eq(r2.pvs, [{ lance: 'g1f3', pv: ['g1f3', 'g8f6'], prof: null, k: 1, aproximado: true }], 'sem nenhuma linha com pv');
    return resumoPvs(r) + ' | sem info: ' + resumoPvs(r2);
  });
  T('U11 lerInfo: info string, mate negativo, bounds, campos', (env) => {
    const win = { Xadrez: {} };
    // eslint-disable-next-line no-new-func
    new Function('window', env.professorSrc)(win);
    const u = win.Xadrez.professor._uci;
    eq(u.lerInfo('info string NNUE evaluation using nn-xyz.nnue enabled'), null, 'string');
    eq(u.lerInfo('bestmove e2e4'), null, 'não é info');
    const a = u.lerInfo('info depth 7 seldepth 9 multipv 2 score mate -3 nodes 812 nps 4000 hashfull 1 time 3 pv e1f1 a2a1');
    eq([a.depth, a.multipv, a.mate, a.cp, a.nodes, a.pv.join(' ')], [7, 2, -3, undefined, 812, 'e1f1 a2a1']);
    eq(u.lerInfo('info depth 5 score cp 30 lowerbound nodes 9 pv e2e4').bound, 'lowerbound');
    eq(u.lerInfo('info depth 5 score cp 30 upperbound nodes 9 pv e2e4').bound, 'upperbound');
    eq(u.sanPt('Nxe5+'), 'Cxe5+'); eq(u.sanPt('Qxh7#'), 'Dxh7#'); eq(u.sanPt('Rad1'), 'Tad1');
    eq(u.sanPt('Kf1'), 'Rf1'); eq(u.sanPt('e8=Q+'), 'e8=D+'); eq(u.sanPt('Bb5'), 'Bb5'); eq(u.sanPt('O-O'), 'O-O');
    eq(u.GO, GO, 'comando go');
    return 'ok';
  });
  T('U12 real ponta a ponta: transcrição da abertura pelo Worker falso → dica g1f3 (Cf3)', async (env) => {
    const lin = caso(env, 'abertura').linhas;
    const W = mundo(env, { motor: { resposta: (pos) => (pos === posCmd(2) ? { linhas: lin.slice(0, -1), melhor: 'g1f3', ponder: 'g8f6' } : null) } });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(1000);
    const r = await p;
    ok(r.ok, JSON.stringify(r));
    eq(r.dica.uci, 'g1f3'); eq(r.dica.lance.sanPt, 'Cf3');
    const pvs = W.analistas[0].msgs[0].entrada.pvs;
    eq(pvs.map((x) => x.lance + ':' + x.cp), ['g1f3:31', 'b1c3:13', 'd2d4:10'], 'pvs ao analista');
    eq(pvs.map((x) => typeof x.prof), ['number', 'number', 'number'], 'a profundidade vai junto (o analista não troca por linha mais rasa)');
    eq(r.dica.motor.parou, 'nós', 'parou por nós (250180 ≥ 250000)');
    return r.dica.titulo + ' · ' + r.dica.lance.sanPt;
  });

  // ================================================================ F: queue and races
  T('F1 1º pedido: abrindo → pensando → mostrando; comandos UCI na ordem; caminhos dos Workers', async (env) => {
    const W = mundo(env);
    W.P.partida('g1');
    eq(W.P.estado, 'pronta', 'antes');
    eq(W.motores.length + W.analistas.length, 0, 'nada criado antes do 1º toque');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    eq(W.P.estado, 'abrindo', 'logo após o toque');
    await W.R.avancar(200);
    eq(W.P.estado, 'pensando', 'motor carregado, buscando');
    await W.R.avancar(1000);
    const r = await p;
    ok(r.ok && r.gasta, JSON.stringify(r));
    eq(W.P.estado, 'mostrando');
    eq(W.estados, ['pronta', 'abrindo', 'pensando', 'mostrando'], 'sequência de estados');
    eq(W.cmds, ['uci', 'setoption name MultiPV value 3', 'isready', 'ucinewgame', 'isready', posCmd(2), GO], 'comandos');
    eq(W.motores[0].url, 'http://teste/xadrez/vendor/stockfish-19.0.2/stockfish-19-lite-single.js', 'URL do motor');
    eq(W.analistas[0].url, 'http://teste/xadrez/src/professor/analista.js?v=p1', 'URL do analista');
    eq(W.analistas[0].opts, { type: 'module' }, 'module worker');
    eq(W.gastas, [{ gid: 'g1', n: 1, limite: 3, semLimite: false }], 'evento gasta');
    eq(r.dica.titulo, 'Dica do Oscar · 1 de 3', 'título');
    eq(r.dica.texto.frase, 'Frase de teste para a2a3.', 'frase do analista');
    return W.estados.join(' → ') + ' · ' + r.dica.titulo;
  });
  T('F2 bestmove velho descartado: cancelar no lance + pedido novo esperam o bestmove antigo', async (env) => {
    const W = mundo(env, { motor: { buscaMs: 1000, stopMs: 400, resposta: (pos) => ({ linhas: [], melhor: pos === posCmd(2) ? 'f1c4' : 'b1c3' }) } });
    W.P.partida('g1');
    const pA = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(400); // searching A
    eq(W.P.estado, 'pensando');
    W.P.cancelar('lance');
    const rA = await pA;
    eq(rA, { ok: false, motivo: 'cancelada', detalhe: 'lance' }, 'A cancelada');
    eq(W.P.estado, 'pronta', 'após cancelar');
    // The game went on (opponent answered): B asked while A's bestmove is still on its way.
    await W.R.avancar(50);
    const pB = W.P.pedir({ gid: 'g1', ply: 4, moves: lances(4) });
    await W.R.avancar(100);
    const goB = W.cmds.lastIndexOf(GO);
    eq(W.cmds.indexOf(posCmd(4)), -1, 'B não pode mandar position antes do bestmove de A');
    await W.R.avancar(2000);
    const rB = await pB;
    ok(rB.ok, JSON.stringify(rB));
    eq(rB.dica.uci, 'b1c3', 'lance de B (o f1c4 de A foi descartado)');
    eq(W.P.diag().descartadas, 1, 'descartadas');
    eq(W.P.contador('g1').usadas, 1, 'só B gasta');
    const seqCmds = W.cmds.slice(W.cmds.indexOf('stop'));
    eq(seqCmds, ['stop', 'ucinewgame', 'isready', posCmd(4), GO], 'depois do stop');
    ok(goB >= 0, 'go');
    return 'A f1c4 descartado, B ' + rB.dica.uci + ' · usadas ' + W.P.contador('g1').usadas;
  });
  T('F3 cancelar durante "abrindo": a carga continua, nada de go, nada gasto; o próximo usa o motor já aberto', async (env) => {
    const W = mundo(env, { motor: { cargaMs: 800 } });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(200);
    eq(W.P.estado, 'abrindo');
    W.P.cancelar('lance');
    eq((await p).motivo, 'cancelada');
    await W.R.avancar(1500);
    eq(W.cmds.includes(GO), false, 'sem go');
    eq(W.P.contador().usadas, 0);
    const p2 = W.P.pedir({ gid: 'g1', ply: 4, moves: lances(4) });
    eq(W.P.estado, 'pensando', 'motor já pronto: direto para pensando');
    await W.R.avancar(1000);
    ok((await p2).ok, 'segundo pedido');
    eq(W.motores.length, 1, 'um Worker só'); eq(W.P.diag().cargas, 1, 'uma carga');
    return 'cancelada em abrindo; 2º pedido sem recarga';
  });
  T('F4 cancelar enquanto o analista pensa: a resposta dele é descartada, nada gasto', async (env) => {
    const W = mundo(env, { analista: { ms: 600 } });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(600); // engine done (150 + 300), analyst running
    eq(W.analistas[0].msgs.length, 1, 'analista recebeu');
    W.P.cancelar('sync');
    eq((await p).detalhe, 'sync');
    await W.R.avancar(1000);
    eq(W.P.estado, 'pronta'); eq(W.P.contador().usadas, 0); eq(W.gastas.length, 0);
    return 'ok';
  });
  T('F5 vigia 2,5 s: motor lento recebe stop aos 2500 ms depois do go; a dica sai (parou: vigia)', async (env) => {
    const W = mundo(env, { motor: { buscaMs: 10000, stopMs: 30 } });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(5000);
    const r = await p;
    ok(r.ok, JSON.stringify(r));
    const m = W.motores[0].cmds;
    const tGo = m.find((x) => x[1] === GO)[0], tStop = m.find((x) => x[1] === 'stop')[0];
    eq(tStop - tGo, 2500, 'stop após o go');
    eq(r.dica.motor.parou, 'vigia');
    eq(W.P.diag().vigiaStop, 1);
    return 'stop em +' + (tStop - tGo) + ' ms · dica em ' + r.dica.ms + ' ms';
  });
  T('F6 vigia 4 s: motor travado → terminate aos 4000 ms, "falhou", NADA gasto; o próximo recria o Worker', async (env) => {
    const W = mundo(env, { motor: (i) => (i === 0 ? { travaGo: true, ignoraStop: true } : {}) });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(3900);
    eq(W.motores[0].morto, false, 'vivo aos 3,9 s');
    await W.R.avancar(500);
    eq(W.motores[0].morto, true, 'terminate');
    const r = await p;
    eq([r.ok, r.motivo, r.mensagem], [false, 'falhou', 'O professor não respondeu. A dica não foi gasta.']);
    eq(W.P.estado, 'falhou'); eq(W.P.contador().usadas, 0, 'não gastou');
    eq(W.falhas.length, 1); eq(W.falhas[0].seguidas, 1);
    const p2 = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(1000);
    const r2 = await p2;
    ok(r2.ok, 'segundo pedido ok');
    eq(W.motores.length, 2, 'Worker novo'); eq(W.P.diag().falhasSeguidas, 0, 'zera após sucesso');
    eq(W.P.contador().usadas, 1);
    return 'terminate em 4 s; 2º Worker ok';
  });
  T('F7 2 falhas seguidas → indisponível até a próxima partida (gid novo)', async (env) => {
    const W = mundo(env, { motor: { erroNaCarga: true } });
    W.P.partida('g1');
    const r1 = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(500);
    eq((await r1).motivo, 'falhou');
    const r2 = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(500);
    const x2 = await r2;
    eq([x2.motivo, x2.mensagem], ['indisponivel', 'Professor indisponível neste celular']);
    eq(W.P.estado, 'indisponivel');
    const n = W.motores.length;
    const x3 = await W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    eq(x3.motivo, 'indisponivel'); eq(W.motores.length, n, 'nem tenta');
    W.P.partida('g2');
    eq(W.P.estado, 'pronta', 'partida nova');
    eq(W.P.contador('g1').usadas, 0, 'nada gasto');
    return 'falhou → indisponível → partida nova: pronta';
  });
  T('F8 sem SIMD: indisponível já no partida(), sem Worker nenhum', async (env) => {
    const W = mundo(env, { simd: false });
    W.P.partida('g1');
    eq(W.P.estado, 'indisponivel');
    const r = await W.P.pedir({ gid: 'g1', ply: 0, moves: [] });
    eq([r.ok, r.motivo, r.mensagem], [false, 'indisponivel', 'Professor indisponível neste celular']);
    eq(W.motores.length + W.analistas.length, 0);
    return 'ok';
  });
  T('F9 toque duplo na mesma posição: a mesma promessa, um go só', async (env) => {
    const W = mundo(env);
    W.P.partida('g1');
    const a = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    const b = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    ok(a === b, 'mesma promessa');
    await W.R.avancar(1000);
    eq(W.cmds.filter((c) => c === GO).length, 1); eq(W.P.contador().usadas, 1);
    return 'ok';
  });
  T('F10 analista falha / trava / outro lance / Worker de módulo recusado → frase genérica, dica sai e gasta', async (env) => {
    const out = [];
    for (const [nome, cfg, ms] of [['erro', { erro: true }, 1000], ['trava', { semResposta: true }, 5000], ['lance fora das linhas', { outroLance: true }, 1000], ['sem módulo', { lancaNaCriacao: true }, 1000], ['sem texto', { semTexto: true }, 1000]]) {
      const W = mundo(env, { analista: cfg });
      W.P.partida('g1');
      const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
      await W.R.avancar(ms);
      const r = await p;
      ok(r.ok, nome + ': ' + JSON.stringify(r));
      eq(r.dica.analista, nome === 'sem texto' ? 'sem-texto' : 'reserva', nome);
      ok(/^É o lance que o Oscar recomenda/.test(r.dica.texto.frase), nome + ' frase genérica');
      eq(r.dica.uci, 'a2a3', nome + ' lance do motor');
      eq(W.P.contador().usadas, 1, nome + ' gasta');
      out.push(nome);
    }
    return out.join(', ');
  });
  T('F11 página ao fundo: cancela a dica em voo (sem gastar); 2 min ao fundo → terminate; voltar antes não mata', async (env) => {
    const W = mundo(env, { motor: { buscaMs: 1000 } });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(400);
    W.doc.mudar(true);
    eq((await p).detalhe, 'fundo');
    await W.R.avancar(60000);
    W.doc.mudar(false);
    await W.R.avancar(120000);
    eq(W.motores[0].morto, false, 'voltou antes dos 2 min');
    // A shown hint stays when the page goes hidden; after 2 min hidden the engine goes.
    const p2 = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(2000);
    ok((await p2).ok);
    W.doc.mudar(true);
    eq(W.P.estado, 'mostrando', 'dica mostrada fica');
    await W.R.avancar(119000);
    eq(W.motores[0].morto, false, 'aos 119 s');
    await W.R.avancar(2000);
    eq(W.motores[0].morto, true, 'aos 121 s');
    eq(W.analistas[0].morto, true, 'analista também, aos 121 s');
    eq(W.P.contador().usadas, 1, 'só a entregue gasta');
    return 'ok';
  });
  T('F12 fimDaPartida: terminate do motor E do analista; jogo novo recarrega os dois', async (env) => {
    const W = mundo(env);
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(1000); await p;
    W.P.fimDaPartida();
    eq(W.motores[0].morto, true, 'motor encerrado'); eq(W.analistas[0].morto, true, 'analista encerrado');
    eq([W.P.diag().motor, W.P.diag().analista], ['parado', 'parado'], 'diag no fim');
    eq(W.P.estado, 'pronta', 'cartão some');
    W.P.partida('g2');
    const p2 = W.P.pedir({ gid: 'g2', ply: 0, moves: [] });
    await W.R.avancar(1000);
    ok((await p2).ok); eq(W.motores.length, 2); eq(W.analistas.length, 2); eq(W.analistas[1].morto, false, 'analista novo vivo');
    return 'ok';
  });
  T('F13 bestmove (none): "sem-lance", não gasta e não conta falha', async (env) => {
    const W = mundo(env, { motor: { resposta: () => ({ linhas: ['info depth 0 score mate 0'], melhor: null }) } });
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 4, moves: lances(4) });
    await W.R.avancar(1000);
    eq(await p, { ok: false, motivo: 'sem-lance', mensagem: 'xeque-mate' });
    eq(W.P.contador().usadas, 0); eq(W.P.diag().falhasSeguidas, 0); eq(W.P.estado, 'pronta');
    return 'ok';
  });
  T('F14 entrada inválida: cor fora da vez, lance malformado, ply incoerente', async (env) => {
    const W = mundo(env);
    eq((await W.P.pedir({ gid: 'g1', moves: lances(2), cor: 'b' })).motivo, 'entrada');
    eq((await W.P.pedir({ gid: 'g1', moves: ['e2e9'] })).motivo, 'entrada');
    eq((await W.P.pedir({ gid: 'g1', ply: 3, moves: lances(2) })).motivo, 'entrada');
    eq((await W.P.pedir({ moves: [] })).motivo, 'entrada');
    eq(W.motores.length, 0);
    return 'ok';
  });
  T('F15 ocultar (✕) volta a pronta; um lance (cancelar) tira a dica mostrada', async (env) => {
    const W = mundo(env);
    W.P.partida('g1');
    const p = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(1000); await p;
    eq(W.P.estado, 'mostrando'); ok(W.P.dicaAtual, 'dicaAtual');
    W.P.ocultar();
    eq(W.P.estado, 'pronta'); eq(W.P.dicaAtual, null);
    await W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    eq(W.P.estado, 'mostrando', 'reaberta');
    W.P.cancelar('lance');
    eq(W.P.estado, 'pronta', 'lance próprio tira a dica');
    return 'ok';
  });

  T('F16 fim da partida durante "abrindo" + pedido da partida nova logo em seguida: Worker novo, nada herdado da carga morta', async (env) => {
    const W = mundo(env, { motor: { cargaMs: 800 } });
    W.P.partida('g1');
    const a = W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await W.R.avancar(300);
    W.P.fimDaPartida();
    W.P.partida('g2');
    const b = W.P.pedir({ gid: 'g2', ply: 0, moves: [] });
    eq((await a).detalhe, 'fim');
    await W.R.avancar(2000);
    const rb = await b;
    ok(rb.ok, JSON.stringify(rb));
    eq([W.motores.length, W.motores[0].morto, W.motores[1].morto], [2, true, false]);
    eq(W.P.diag().falhas, 0, 'sem falha contada');
    eq(W.motores[0].cmds.map((c) => c[1]), ['uci'], 'o Worker morto não recebeu mais nada');
    return 'ok';
  });

  T('F17 o analista escolhe a 2ª linha do MultiPV: a dica é esse lance (motor.melhor guarda o 1º); ultimaFrase vai ao analista', async (env) => {
    const W = mundo(env, {
      analista: { escolhe: 1 },
      motor: { resposta: () => ({ linhas: ['info depth 12 multipv 1 score cp 40 nodes 250000 pv d2d4 d7d5', 'info depth 12 multipv 2 score cp 35 nodes 250000 pv g1f3 g8f6'], melhor: 'd2d4' }) }
    });
    W.P.partida('g1');
    const r = await gastar(W, 'g1', 2);
    ok(r.ok, JSON.stringify(r));
    eq([r.dica.uci, r.dica.lance.uci, r.dica.motor.melhor, r.dica.escolha.trocou, r.dica.analista], ['g1f3', 'g1f3', 'd2d4', true, 'ok']);
    eq(r.dica.texto, { titulo: 'Cavalo para f3', frase: 'Frase de teste para g1f3.', id: 'teste#g1f3' });
    W.P.cancelar('lance');
    await gastar(W, 'g1', 4);
    eq(W.analistas[0].msgs[0].entrada.ultimaFrase, undefined, '1ª dica: sem frase anterior');
    eq(W.analistas[0].msgs[1].entrada.ultimaFrase, 'teste#g1f3', '2ª dica recebe o id da anterior');
    const reaberta = await W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    eq([reaberta.repetida, reaberta.dica.uci], [true, 'g1f3'], 'reabrir devolve o lance escolhido');
    return 'dica ' + r.dica.uci + ' (motor: ' + r.dica.motor.melhor + ')';
  });

  T('F18 antes do 1º uso (sala, lobby): página ao fundo e diag() não testam SIMD, não emitem estado, não criam Worker', async (env) => {
    let simdN = 0;
    const W = mundo(env, { simd: undefined });
    // count the SIMD test through a second instance with a counting probe
    const doc = docFalso();
    const win = { Xadrez: {} };
    // eslint-disable-next-line no-new-func
    new Function('window', env.professorSrc)(win);
    const R = relogio();
    const P = win.Xadrez.professor._criar({
      base: 'http://teste/xadrez/src/professor.js?v=p1', v: 'p1', dev: false, doc,
      criarWorker: () => { throw new Error('Worker criado antes do 1º uso'); },
      setTimeout: R.setTimeout, clearTimeout: R.clearTimeout, agora: R.agora,
      simd: () => { simdN++; return true; }, store: lojaFalsa(), limite: 3, Chess: () => null, log: null
    });
    const estados = [];
    P.on('estado', (e) => estados.push(e.estado));
    doc.mudar(true); doc.mudar(false); doc.mudar(true);
    const d = P.diag();
    await R.avancar(130000);
    eq([simdN, estados.length, d.simd, d.estado, d.motor, d.analista], [0, 0, null, null, 'parado', 'parado']);
    // the first game read runs it once
    P.partida('g1');
    eq([simdN, P.estado], [1, 'pronta']);
    ok(W.P, 'mundo');
    return 'SIMD testado só no jogo (1 vez)';
  });

  // ================================================================ C: counter
  async function gastar(W, gid, ply) {
    const p = W.P.pedir({ gid, ply, moves: lances(ply) });
    await W.R.avancar(1000);
    return p;
  }
  T('C1 3 dicas por partida, persistidas por gid; a 4ª → sem-dicas', async (env) => {
    const W = mundo(env);
    W.P.partida('g1');
    const ts = [];
    for (const ply of [0, 2, 4]) { const r = await gastar(W, 'g1', ply); ok(r.ok && r.gasta, 'ply ' + ply); ts.push(r.dica.titulo); W.P.cancelar('lance'); }
    eq(ts, ['Dica do Oscar · 1 de 3', 'Dica do Oscar · 2 de 3', 'Dica do Oscar · 3 de 3']);
    eq(W.P.estado, 'sem-dicas');
    const r4 = await gastar(W, 'g1', 6);
    eq(r4, { ok: false, motivo: 'sem-dicas' });
    const salvo = JSON.parse(W.loja.bruto('dicas'));
    eq([salvo.gid, salvo.usadas, salvo.mostradas.map((m) => m.ply)], ['g1', 3, [0, 2, 4]], 'chave xadrez-dicas');
    eq(W.P.contador(), { gid: 'g1', usadas: 3, limite: 3, semLimite: false, restantes: 0 });
    eq(W.cmds.filter((c) => c === GO).length, 3, 'a 4ª nem buscou');
    return ts.join(' / ');
  });
  T('C2 retomada (página nova, mesmo gid): continua contado; reabrir uma dica já vista é grátis mesmo sem dicas', async (env) => {
    const loja = lojaFalsa();
    const A = mundo(env, { loja });
    A.P.partida('g1');
    for (const ply of [0, 2, 4]) { await gastar(A, 'g1', ply); A.P.cancelar('lance'); }
    const B = mundo(env, { loja }); // reloaded page, resumed game (F2 keeps the gid)
    B.P.partida('g1');
    eq(B.P.estado, 'sem-dicas', 'retomada');
    eq(B.P.contador().usadas, 3);
    const r = await B.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    eq([r.ok, r.gasta, r.repetida, r.dica.titulo, r.dica.lance.sanPt], [true, false, true, 'Dica do Oscar · 2 de 3', 'Cf3']);
    eq(B.motores.length, 0, 'sem motor para reabrir');
    return 'ok';
  });
  T('C3 partida nova (gid novo) zera; a chave passa a ser da partida nova', async (env) => {
    const loja = lojaFalsa();
    const W = mundo(env, { loja });
    W.P.partida('g1');
    await gastar(W, 'g1', 0); W.P.cancelar('lance');
    await gastar(W, 'g1', 2); W.P.cancelar('lance');
    W.P.partida('g2');
    eq(W.P.contador(), { gid: 'g2', usadas: 0, limite: 3, semLimite: false, restantes: 3 });
    eq(JSON.parse(loja.bruto('dicas')).gid, 'g1', 'ler não grava');
    const r = await gastar(W, 'g2', 0);
    eq(r.dica.titulo, 'Dica do Oscar · 1 de 3');
    eq(JSON.parse(loja.bruto('dicas')), { gid: 'g2', usadas: 1, mostradas: [JSON.parse(loja.bruto('dicas')).mostradas[0]] });
    eq(W.P.contador('g1').usadas, 0, 'a partida velha some (uma chave só)');
    return 'ok';
  });
  T('C4 recarga no meio de uma dica: nada gravado; a página nova gasta só uma', async (env) => {
    const loja = lojaFalsa();
    const A = mundo(env, { loja, motor: { buscaMs: 1000 } });
    A.P.partida('g1');
    A.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    await A.R.avancar(500); // searching: the page reloads now (A is just dropped)
    eq(loja.bruto('dicas'), undefined, 'nada gravado antes da entrega');
    const B = mundo(env, { loja });
    B.P.partida('g1');
    eq(B.P.contador().usadas, 0);
    const r = await gastar(B, 'g1', 2);
    ok(r.ok && r.gasta);
    eq(B.P.contador().usadas, 1);
    return 'ok';
  });
  T('C5 mesma posição (gid+ply) não gasta: de novo, após ✕, após recarga; ply diferente gasta', async (env) => {
    const loja = lojaFalsa();
    const W = mundo(env, { loja });
    W.P.partida('g1');
    const r1 = await gastar(W, 'g1', 2);
    const r2 = await W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    W.P.ocultar();
    const r3 = await W.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    const B = mundo(env, { loja });
    const r4 = await B.P.pedir({ gid: 'g1', ply: 2, moves: lances(2) });
    eq([r1.gasta, r2.gasta, r3.gasta, r4.gasta], [true, false, false, false]);
    eq([r2.dica.uci, r4.dica.uci, r4.dica.texto.frase], [r1.dica.uci, r1.dica.uci, r1.dica.texto.frase], 'a mesma dica');
    eq(W.cmds.filter((c) => c === GO).length, 1, 'um go só');
    W.P.cancelar('lance');
    const r5 = await gastar(W, 'g1', 4);
    eq(r5.gasta, true); eq(W.P.contador().usadas, 2);
    return 'ok';
  });
  T('C6 ?dev: sem limite e visível no título e no contador', async (env) => {
    const W = mundo(env, { dev: true });
    W.P.partida('g1');
    let r;
    for (const ply of [0, 2, 4, 6, 8]) { r = await gastar(W, 'g1', ply); ok(r.ok && r.gasta, 'ply ' + ply); W.P.cancelar('lance'); }
    eq(r.dica.titulo, 'Dica do Oscar · 5 · sem limite (?dev)');
    eq(W.P.estado, 'pronta', 'nunca sem-dicas');
    const c = W.P.contador();
    eq([c.usadas, c.semLimite, c.restantes], [5, true, Infinity]);
    eq(W.gastas[4], { gid: 'g1', n: 5, limite: 3, semLimite: true });
    return r.dica.titulo;
  });
  T('C7 valor corrompido na chave: lido como partida zerada', async (env) => {
    const loja = lojaFalsa({ dicas: '{isto não é json' });
    const W = mundo(env, { loja });
    W.P.partida('g1');
    eq(W.P.contador().usadas, 0); eq(W.P.estado, 'pronta');
    const r = await gastar(W, 'g1', 0);
    ok(r.ok); eq(JSON.parse(loja.bruto('dicas')).usadas, 1);
    return 'ok';
  });

  async function run(env) {
    const results = { passed: 0, failed: 0, details: [] };
    for (const sc of scenarios) {
      if (env.only && sc.name.indexOf(env.only) !== 0) continue;
      const t0 = Date.now();
      let good = false, info = '';
      // The clock is simulated: a promise that never settles would end the run
      // silently, so a real 5 s guard turns it into a failure.
      let guarda = null;
      const travou = new Promise((_, rej) => { guarda = setTimeout(() => rej(new Error('travou: uma promessa nunca resolveu')), 5000); });
      try { info = (await Promise.race([sc.fn(env), travou])) || ''; good = true; } catch (e) { info = (e && e.message) || String(e); }
      clearTimeout(guarda);
      const d = { name: sc.name, ok: good, info, ms: Date.now() - t0 };
      results.details.push(d);
      if (good) results.passed++; else results.failed++;
    }
    return results;
  }

  // -- Browser page (same look as dev/match-test.html) -------------------------------
  function render(results, el) {
    const top = document.getElementById('summary');
    if (top) {
      const done = results.passed + results.failed;
      top.textContent = (results.failed ? 'FALHOU ' : 'PASSOU ') + results.passed + '/' + done +
        (results.failed ? ' (' + results.failed + ' falharam)' : '');
      top.className = results.failed ? 'bad' : 'good';
    }
    if (!el) return;
    el.innerHTML = '';
    for (const d of results.details) {
      const li = document.createElement('li');
      li.className = d.ok ? 'good' : 'bad';
      const b = document.createElement('b');
      b.textContent = (d.ok ? 'PASSOU ' : 'FALHOU ') + d.name + ' (' + d.ms + ' ms)';
      const s = document.createElement('div');
      s.textContent = d.info;
      li.appendChild(b); li.appendChild(s);
      el.appendChild(li);
    }
  }

  const api = { run, render, scenarios, relogio, motorFalso, analistaFalso, lojaFalsa };
  if (typeof window !== 'undefined') window.ProfessorMotorTest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // -- Node: node dev/professor-motor-test.js [prefixo] -------------------------------
  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    const fs = require('node:fs');
    const path = require('node:path');
    const professorSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'professor.js'), 'utf8');
    const gravado = require(path.join(__dirname, 'professor-uci-gravado.js'));
    run({ professorSrc, gravado, only: process.argv[2] }).then((res) => {
      for (const d of res.details) console.log((d.ok ? 'PASSOU ' : 'FALHOU ') + d.name + (d.ok ? '' : '\n       ' + d.info));
      console.log((res.failed ? 'FALHOU ' : 'PASSOU ') + res.passed + '/' + (res.passed + res.failed));
      process.exitCode = res.failed ? 1 : 0;
    }).catch((e) => { console.error(e); process.exitCode = 1; });
  }
})();
