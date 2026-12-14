// Xadrez 3D · spike do professor (P0): o motor no aparelho.
//
// Tudo o que é pesado roda em Web Workers; a thread principal só troca
// mensagens, mede o relógio e (com "3D ligado") desenha a vista 3D real.
// Critérios: docs/plano-professor.md, tabela 5.3. Leitura: LEIAME.md.
//
// Ordem de uma rodada (cada etapa grava o texto parcial no sessionStorage,
// para sobreviver a uma recarga da aba):
//   aparelho → 3D (opcional) → 10 s de linha de base → SF: carga fria com
//   download forçado + 1ª busca, carga 1ª no endereço real, carga morna no
//   caminho do jogo + 20 buscas → Lozza: carga fria + 1ª busca, morna + 20
//   buscas → estresse (opcional): +20 buscas do SF → texto final.

(function () {
  'use strict';

  var VERSAO = 'spike-prof p0-2';
  var Q = new URLSearchParams(location.search);
  var POS = window.SPIKE_POSICOES || [];
  // ?semsf (bancada): aponta o motor para arquivos que não existem, para testar o caminho "o SF falhou".
  var SF_JS = '../../vendor/stockfish-19.0.2/' + (Q.has('semsf') ? 'nao-existe' : 'stockfish-19-lite-single') + '.js';
  var SF_WASM = '../../vendor/stockfish-19.0.2/' + (Q.has('semsf') ? 'nao-existe' : 'stockfish-19-lite-single') + '.wasm';
  var LZ_JS = 'lozza11.0.js';
  var CFG = {
    sf: { nome: 'Stockfish 19 lite', multipv: 3, nodes: 250000, go: 'go nodes 250000 movetime 1500' },
    lz: { nome: 'Lozza 11', multipv: 1, nodes: 220000, go: 'go nodes 220000 movetime 1500' },
  };
  var VIGIA_STOP = 2500, VIGIA_MATA = 4000;   // plano 1.1: stop aos 2,5 s, terminate aos 4 s
  var BASE_MS = 10000;
  var CHAVE = 'xadrez-spike-professor';

  var $ = function (id) { return document.getElementById(id); };
  var agora = function () { return performance.now(); };
  var dorme = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var MB = function (b) { return (b / 1048576).toFixed(1); };
  var KB = function (b) { return Math.round(b / 1024).toLocaleString('pt-BR'); };
  var seg = function (ms) { return (ms / 1000).toFixed(2).replace('.', ','); };
  var mil = function (n) { return n == null ? '-' : Math.round(n).toLocaleString('pt-BR'); };
  var mediana = function (a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  var pad = function (s, n) { s = String(s); while (s.length < n) s += ' '; return s; };
  var padL = function (s, n) { s = String(s); while (s.length < n) s = ' ' + s; return s; };

  // ------------------------------------------------------------ estado

  var S = null;           // a rodada atual
  var parado = false;
  var vivos = [];         // Motores abertos (para o Parar)
  var erros = [];
  window.__spike = { estado: 'pronto', texto: '', resultado: null };

  window.addEventListener('error', function (e) { erros.push('erro: ' + (e.message || e.type) + (e.filename ? ' @' + String(e.filename).split('/').pop() + ':' + e.lineno : '')); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; erros.push('promessa: ' + String(r && (r.message || r) || r).slice(0, 200)); });

  // ------------------------------------------------------------ recarga da aba (iPhone)
  // sessionStorage sobrevive quando o iOS mata a aba por memória e a recarrega.
  var mem0 = lerSessao();
  mem0.cargas = (mem0.cargas || 0) + 1;
  var recarregou = null;
  if (mem0.rodando) {
    recarregou = { etapa: mem0.etapa || '?', parcial: mem0.parcial || '', quando: mem0.inicio };
    mem0.recargas = (mem0.recargas || 0) + 1;
  }
  mem0.rodando = false;
  gravarSessao(mem0);

  function lerSessao() { try { return JSON.parse(sessionStorage.getItem(CHAVE) || '{}') || {}; } catch (e) { return {}; } }
  function gravarSessao(o) { try { sessionStorage.setItem(CHAVE, JSON.stringify(o)); } catch (e) { /* cheio ou bloqueado */ } }
  function marcar(etapa) {
    var o = lerSessao(); o.rodando = true; o.etapa = etapa;
    if (S) { try { o.parcial = texto(true); } catch (e) { /* ainda sem dados */ } }
    gravarSessao(o);
  }

  // ------------------------------------------------------------ aparelho

  function simd() {
    if (Q.has('semsimd')) return false;   // bancada: força o caminho sem SIMD
    try {
      return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
    } catch (e) { return false; }
  }

  function aparelho() {
    var ua = navigator.userAgent;
    var a = { ua: ua };
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    a.ios = ios;
    var mOs = ua.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))? like Mac OS X/);
    var mVer = ua.match(/Version\/(\d+)(?:\.(\d+))?/);
    if (ios) {
      // O Safari 26 congela o "OS 18_x" do UA; o "Version/" diz a versão real do Safari/iOS.
      a.iosVer = mVer ? mVer[1] + '.' + (mVer[2] || 0) : (mOs ? mOs[1] + '.' + mOs[2] : '?');
      a.iosOS = mOs ? mOs[1] + '.' + mOs[2] + (mOs[3] ? '.' + mOs[3] : '') : '?';
      var v = (mVer ? [+mVer[1], +(mVer[2] || 0)] : mOs ? [+mOs[1], +mOs[2]] : [0, 0]);
      a.ios164 = v[0] > 16 || (v[0] === 16 && v[1] >= 4);
      a.navegador = /CriOS/.test(ua) ? 'Chrome no iOS (motor do Safari)' : /FxiOS/.test(ua) ? 'Firefox no iOS (motor do Safari)' : 'Safari';
    }
    var mAnd = ua.match(/Android (\d+(?:\.\d+)?)/);
    if (mAnd) a.android = mAnd[1];
    var mCh = ua.match(/Chrome\/(\d+)\.[\d.]+/);
    if (mCh) a.chrome = mCh[1];
    a.webview = /; wv\)/.test(ua) || !!window.XadrezNative;
    a.noApp = !!window.XadrezNative;
    a.nucleos = navigator.hardwareConcurrency || null;
    a.memoriaGB = navigator.deviceMemory || null;
    a.simd = simd();
    a.simdForcado = Q.has('semsimd');
    a.coi = !!self.crossOriginIsolated;
    a.sab = typeof SharedArrayBuffer !== 'undefined';
    a.dpr = window.devicePixelRatio || 1;
    a.tela = screen.width + 'x' + screen.height;
    a.janela = innerWidth + 'x' + innerHeight;
    var c = navigator.connection;
    if (c) a.conexao = (c.type || '') + (c.effectiveType ? ' ' + c.effectiveType : '') + (c.downlink ? ' ' + c.downlink + ' Mb/s' : '') + (c.rtt != null ? ' rtt ' + c.rtt : '');
    return a;
  }

  function aparelhoAlta(a) {   // modelo/versão completa (só Chrome Android; pode não vir)
    var d = navigator.userAgentData;
    if (!d || !d.getHighEntropyValues) return Promise.resolve();
    return Promise.race([
      d.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList']).then(function (h) {
        a.modelo = h.model || null; a.plataforma = (d.platform || '') + ' ' + (h.platformVersion || '');
        var full = (h.fullVersionList || []).map(function (b) { return b.brand + ' ' + b.version; }).filter(function (s) { return !/Not.A.Brand/i.test(s); });
        a.marcas = full.join(', ');
      }).catch(function () {}),
      dorme(800),
    ]);
  }

  // ------------------------------------------------------------ relógio da thread principal
  // setInterval de 250 ms (como o tick.js do jogo): atraso = intervalo real − 250.

  var tk = { fase: null, last: agora(), st: {}, ult: [] };
  setInterval(function () {
    var n = agora(), late = Math.max(0, n - tk.last - 250);
    tk.last = n;
    if (tk.pular) { tk.pular = false; return; }
    tk.ult.push(late); if (tk.ult.length > 40) tk.ult.shift();
    if (!tk.fase || document.hidden) return;
    var s = tk.st[tk.fase] || (tk.st[tk.fase] = { n: 0, soma: 0, max: 0, longas: 0, longaMax: 0, quadros: 0, quadroMax: 0, t0: n });
    s.n++; s.soma += late; if (late > s.max) s.max = late; s.t1 = n;
  }, 250);
  try {
    new PerformanceObserver(function (l) {
      if (!tk.fase) return;
      var s = tk.st[tk.fase]; if (!s) return;
      l.getEntries().forEach(function (e) { s.longas++; if (e.duration > s.longaMax) s.longaMax = e.duration; });
    }).observe({ type: 'longtask', buffered: false });
  } catch (e) { /* Safari: sem longtask */ }
  function fase(nome) { tk.fase = nome; }

  var ocultas = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && S && S.rodando) ocultas++;
    // Na volta, o 1º tick mede o intervalo do timer estrangulado do fundo (~1 s), não o motor: pula.
    if (!document.hidden) tk.pular = true;
  });

  // ------------------------------------------------------------ motor (Worker UCI)

  function Motor(nome) { this.nome = nome; this.w = null; this.ws = []; this.erro = null; this.buf = []; }
  Motor.prototype.abrir = function (url) {
    var self = this;
    this.recursos = new Promise(function (r) { self._rec = r; });
    this.w = new Worker(url);
    vivos.push(this);
    this.w.onmessage = function (ev) {
      var d = ev.data;
      if (d && typeof d === 'object') {
        if (d.__recursos) self._rec(d.__recursos);
        if (d.__erro) self.falhar(d.__erro);
        return;
      }
      var ls = String(d).split('\n');
      for (var i = 0; i < ls.length; i++) {
        var l = ls[i]; if (!l) continue;
        self.buf.push(l);
        for (var j = 0; j < self.ws.length; j++) {
          var w = self.ws[j];
          if (w.re.test(l)) { self.ws.splice(j, 1); clearTimeout(w.t); w.res(l); break; }
        }
      }
    };
    this.w.onerror = function (ev) { self.falhar('erro no Worker: ' + (ev.message || '?')); if (ev.preventDefault) ev.preventDefault(); };
  };
  Motor.prototype.falhar = function (msg) {
    this.erro = this.erro || msg;
    var ws = this.ws; this.ws = [];
    ws.forEach(function (w) { clearTimeout(w.t); w.rej(new Error(msg)); });
  };
  Motor.prototype.manda = function (c) { if (this.w) this.w.postMessage(c); };
  Motor.prototype.espera = function (re, ms) {
    var self = this;
    if (this.erro) return Promise.reject(new Error(this.erro));
    return new Promise(function (res, rej) {
      var w = { re: re, res: res, rej: rej };
      w.t = setTimeout(function () { var i = self.ws.indexOf(w); if (i >= 0) self.ws.splice(i, 1); rej(new Error('sem resposta em ' + ms + ' ms (' + re + ')')); }, ms);
      self.ws.push(w);
    });
  };
  Motor.prototype.fechar = function () {
    if (this.w) { this.w.terminate(); var i = vivos.indexOf(this); if (i >= 0) vivos.splice(i, 1); }
    this.w = null; this.falhar('fechado');
  };

  // Carga até readyok. sonda: lê os recursos de dentro do Worker.
  function carregar(qual, modo) {
    var m = new Motor(qual);
    var url;
    var t = Date.now();
    if (modo === 'jogo') url = qual === 'sf' ? SF_JS : LZ_JS;
    else {
      url = 'sonda-worker.js?motor=' + (qual === 'sf' ? 'sf' : 'lozza') + (modo === 'fria' ? '&frio=' + t : '');
      if (qual === 'sf') {
        var wasm = new URL(SF_WASM, location.href).href + (modo === 'fria' ? '?frio=' + t : '');
        url += '#' + encodeURIComponent(wasm);
      }
    }
    var t0 = agora();
    m.abrir(url);
    m.manda('uci');
    return m.espera(/^uciok/, modo === 'jogo' ? 60000 : 30000).then(function () {
      var tUci = agora() - t0;
      m.manda('isready');
      return m.espera(/^readyok/, 60000).then(function () {
        var r = { modo: modo, ms: agora() - t0, uciMs: tUci, motor: m, idname: (m.buf.find(function (l) { return l.indexOf('id name') === 0; }) || '').slice(8) };
        if (modo === 'jogo') return r;
        return Promise.race([m.recursos, dorme(1500).then(function () { return null; })]).then(function (rec) { r.recursos = rec; return r; });
      });
    });
  }

  // A sonda é só para medir; se ela falhar neste navegador, a 1ª dica fria
  // vem pelo caminho do jogo (sem download forçado) e o erro fica anotado.
  function cargaFria(qual) {
    var c = Q.has('semsonda') ? Promise.reject(new Error('sonda desligada por ?semsonda (teste)')) : carregar(qual, 'fria');
    return c.catch(function (e) {
      erros.push('sonda (' + qual + ' fria) falhou: ' + String(e && e.message || e).slice(0, 120) + ' · usando o caminho do jogo');
      return carregar(qual, 'jogo').then(function (r) { r.modo = 'jogo (sonda falhou)'; return r; });
    });
  }

  // O que os recursos dizem: rede, cache ou revalidação (304).
  function lerRecurso(rec, ext, frio) {
    if (!rec) return { txt: 'tempo de recurso: n/d (sem dados da sonda)' };
    var e = rec.filter(function (x) { return x.name && x.name.split('?')[0].slice(-ext.length) === ext; }).pop();
    if (!e) return { txt: 'tempo de recurso: n/d (sem entrada para ' + ext + ')' };
    var de;
    // Com ?frio o endereço é novo: não pode ter vindo do cache. Se o navegador diz 0 bytes
    // (alguns Safari não informam transferSize), é falta de dado, não cache.
    if (frio && e.deliveryType !== 'cache' && !e.transferSize) de = 'n/d (o navegador não informa os bytes; o ?frio obriga a baixar)';
    else if (e.deliveryType === 'cache' || (e.transferSize === 0 && e.decodedBodySize > 0)) de = 'cache';
    else if (e.transferSize > 0 && e.encodedBodySize > 0 && e.transferSize < e.encodedBodySize * 0.5) de = 'revalidou (304)';
    else if (e.transferSize > 0) de = 'rede';
    else de = 'n/d';
    return {
      de: de, transf: e.transferSize, cod: e.encodedBodySize, dec: e.decodedBodySize, dur: e.duration,
      txt: 'veio de: ' + de + ' · transferido ' + (e.transferSize ? KB(e.transferSize) + ' KB' : '0') +
        (e.encodedBodySize ? ' · corpo ' + KB(e.encodedBodySize) + ' KB' : '') + (e.decodedBodySize ? ' (' + KB(e.decodedBodySize) + ' KB aberto)' : '') +
        ' · download ' + e.duration + ' ms' + (e.protocol ? ' · ' + e.protocol : ''),
    };
  }

  // Uma busca: ucinewgame, position, isready, go. Vigia aos 2,5 s (stop) e 4 s (terminate).
  function buscar(m, pos, cfg) {
    m.manda('ucinewgame');
    m.manda('position fen ' + pos.fen);
    m.manda('isready');
    return m.espera(/^readyok/, 15000).then(function () {
      m.buf = [];
      var t0 = agora(), vig = null, stopT, mataT, travou = false;
      var bm = m.espera(/^bestmove/, 600000);
      m.manda(cfg.go);
      stopT = setTimeout(function () { vig = 'stop'; m.manda('stop'); }, VIGIA_STOP);
      bm.catch(function () {});
      var mata = new Promise(function (res) { mataT = setTimeout(function () { travou = true; res(null); }, VIGIA_MATA); });
      return Promise.race([bm, mata]).then(function (linha) {
        clearTimeout(stopT); clearTimeout(mataT);
        var ms = agora() - t0;
        if (travou) { m.fechar(); return { id: pos.id, ms: ms, travou: true }; }
        var r = { id: pos.id, ms: ms, best: linha.split(/\s+/)[1], vigia: vig };
        var info = m.buf.filter(function (l) { return /^info .*\bdepth \d+/.test(l); });
        var comPv = info.filter(function (l) { return /\bpv\b/.test(l) && !/\bmultipv ([2-9]|\d\d)/.test(l); });
        var ult = comPv[comPv.length - 1] || info[info.length - 1] || '';
        var comNos = info.filter(function (l) { return /\bnodes \d+/.test(l); });
        var un = comNos[comNos.length - 1] || '';
        var g = function (re, s) { var x = s.match(re); return x ? +x[1] : null; };
        r.depth = g(/\bdepth (\d+)/, ult);
        r.nodes = g(/\bnodes (\d+)/, un);
        r.nps = g(/\bnps (\d+)/, un);
        if (!r.nps && r.nodes) r.nps = Math.round(r.nodes / (ms / 1000));
        var comSc = comPv.filter(function (l) { return /\bscore (cp|mate) -?\d+/.test(l); });
        var sc = (comSc[comSc.length - 1] || ult).match(/score (cp|mate) (-?\d+)/);
        r.score = sc ? (sc[1] === 'mate' ? '#' + sc[2] : sc[2]) : null;
        r.parou = vig ? 'vigia' : (r.nodes != null && r.nodes >= cfg.nodes ? 'nós' : 'tempo');
        // Referência do PC (posicoes.js). SF: só compara se chegou aos nós (aí é determinístico).
        // 'igual*' = mesmo lance com outro nº de nós (estranho, mas o lance é o que importa).
        var ref = pos.ref && pos.ref[cfg === CFG.sf ? 'sf' : 'lozza'];
        if (ref && ref.best) {
          r.refBest = ref.best;
          if (r.parou !== 'nós') r.ref = 'n/a';
          else if (cfg === CFG.sf) r.ref = r.best !== ref.best ? 'DIFERENTE' : (r.nodes === ref.nodes ? 'igual' : 'igual*');
          else r.ref = r.best === ref.best ? 'igual' : 'difere';
        } else r.ref = 'sem ref';
        return r;
      });
    });
  }

  // ------------------------------------------------------------ 3D real do jogo

  var V = null;   // {view3d, stage, frames}
  function pecasDaFen(fen) {
    var out = [], linhas = fen.split(' ')[0].split('/');
    for (var r = 0; r < 8; r++) {
      var f = 0;
      for (var i = 0; i < linhas[r].length; i++) {
        var ch = linhas[r][i];
        if (/\d/.test(ch)) { f += +ch; continue; }
        out.push({ square: 'abcdefgh'[f] + (8 - r), type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? 'w' : 'b' });
        f++;
      }
    }
    return out;
  }

  function montar3D() {
    var t0 = agora();
    $('palco3d').classList.remove('oculto');
    if (V) {   // "Rodar de novo": a cena continua montada
      if (!V.girando) { V.girando = true; girar(); }
      return Promise.resolve({ mountMs: 0, importMs: 0, setMs: 0, gpu: V.gpu, jaMontado: true });
    }
    $('rot3d').textContent = 'montando o 3D…';
    return Promise.all([import('../../src/sets/registry.js?v=f5'), import('../../src/view/view3d.js?v=f5')]).then(function (mods) {
      var reg = mods[0], view3d = mods[1].view3d || mods[1].default;
      window.Xadrez = Object.assign(window.Xadrez || {}, { sets: reg.sets, boards: reg.boards });
      var tImp = agora() - t0;
      return Promise.all([Promise.resolve(reg.sets.load('classico')), Promise.resolve(reg.boards.load('madeira'))]).then(function (sb) {
        var tSet = agora() - t0;
        return view3d.mount($('c3d')).then(function () {
          view3d.setInsets({ top: 0, bottom: 0 });
          view3d.setSets({ w: sb[0], b: sb[0] });
          view3d.setBoard(sb[1]);
          view3d.setPosition(pecasDaFen(POS[0] ? POS[0].fen : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w'));
          V = { view3d: view3d, importMs: tImp, setMs: tSet, mountMs: agora() - t0, girando: true, gpu: gpuNome(view3d) };
          girar();
          $('rot3d').textContent = '3D vivo · Clássico + Madeira';
          return V;
        });
      });
    });
  }

  // Gira devagar (offset de "giroscópio" de ±12°): o 3D desenha todo quadro,
  // como numa partida com o efeito 3D ligado. É o pior caso, de propósito.
  function girar() {
    var ultimo = 0;
    function q(t) {
      if (!V || !V.girando) return;
      try {
        var st = V.view3d._debug && V.view3d._debug.stage;
        if (st && st.setTilt) st.setTilt(12 * Math.sin(t / 4000 * Math.PI * 2), 5 * Math.sin(t / 6100 * Math.PI * 2));
        else V.view3d.requestRender();
      } catch (e) { /* segue */ }
      if (tk.fase && ultimo) {
        var s = tk.st[tk.fase];
        if (s) { s.quadros++; var dt = t - ultimo; if (dt > s.quadroMax) s.quadroMax = dt; }
      }
      ultimo = t;
      requestAnimationFrame(q);
    }
    requestAnimationFrame(q);
  }

  function gpuNome(view3d) {
    try {
      var r = view3d._debug.stage.renderer, gl = r.getContext();
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).slice(0, 120) + (r.capabilities && r.capabilities.isWebGL2 ? ' · WebGL2' : '');
    } catch (e) { return null; }
  }

  // A 1ª vez que o 3D desenha, o navegador compila os materiais (tarefas longas).
  // Numa partida isso já passou quando alguém pede dica: espera 3 s seguidos de
  // relógio calmo (atraso < 50 ms), no máximo 12 s, antes da linha de base.
  function assentar() {
    var t0 = agora();
    tk.ult = [];
    return new Promise(function (res) {
      (function ve() {
        var u = tk.ult.slice(-12);
        if (u.length >= 12 && Math.max.apply(null, u) < 50) return res({ ms: agora() - t0, limite: false });
        if (agora() - t0 > 12000) return res({ ms: agora() - t0, limite: true });
        if (parado) return res({ ms: agora() - t0, limite: true });
        setTimeout(ve, 250);
      })();
    });
  }

  // ------------------------------------------------------------ memória

  function memoria(rotulo) {
    var o = { rotulo: rotulo };
    if (performance.memory) { o.heap = performance.memory.usedJSHeapSize; o.heapTot = performance.memory.totalJSHeapSize; o.limite = performance.memory.jsHeapSizeLimit; }
    if (V) { try { var g = V.view3d._debug.memory(); if (g) o.gl = g.geometries + ' geometrias · ' + g.textures + ' texturas'; } catch (e) { /* sem debug */ } }
    S.mem.push(o);
    if (self.crossOriginIsolated && performance.measureUserAgentSpecificMemory) {
      return Promise.race([performance.measureUserAgentSpecificMemory().then(function (r) { o.ua = r.bytes; }).catch(function (e) { o.uaErro = String(e).slice(0, 80); }), dorme(5000)]);
    }
    return Promise.resolve();
  }

  // ------------------------------------------------------------ progresso

  var passosTotal = 1, passosFeitos = 0, tInicio = 0, etapaAtual = '';
  function progresso(txt, sub) {
    passosFeitos++;
    etapaAtual = txt + (sub ? ' (' + sub + ')' : '');
    var pct = Math.min(100, Math.round(passosFeitos / passosTotal * 100));
    $('barra').style.width = pct + '%';
    $('etapa').innerHTML = '';
    $('etapa').appendChild(document.createTextNode(txt));
    var sm = document.createElement('small');
    sm.textContent = (sub ? sub + ' · ' : '') + Math.round((agora() - tInicio) / 1000) + ' s';
    $('etapa').appendChild(sm);
    marcar(txt);
  }
  function verificaParado() { if (parado) throw new Error('PARADO'); }

  // ------------------------------------------------------------ a rodada

  function rodar(opts) {
    parado = false; erros.length = 0; ocultas = 0;
    tk.st = {};
    var o = lerSessao(); o.rodadas = (o.rodadas || 0) + 1; o.inicio = Date.now(); gravarSessao(o);
    S = { opts: opts, rodando: true, ap: aparelho(), mem: [], cargas: {}, buscas: { sf: [], lz: [], estresse: [] }, um: {}, rodada: o.rodadas, inicio: new Date() };
    var ref = opts.referencia;
    var temSimd = S.ap.simd;
    var n = POS.length;
    passosTotal = 1 + (opts.com3d ? 2 : 0) + (ref ? 0 : 1) + (temSimd ? 3 + n + (ref ? n : 0) : 0) + 2 + n + (ref ? n : 0) + (opts.estresse && !ref ? 1 + n : 0);
    passosFeitos = 0; tInicio = agora();
    window.__spike.estado = 'rodando';
    var avs = $('semsimd');
    if (!temSimd) {
      avs.classList.remove('oculto');
      avs.innerHTML = '';
      avs.appendChild(document.createTextNode('Este celular não tem WebAssembly SIMD: o Stockfish não roda nele. O teste vai medir só o Lozza (plano B).'));
      if (S.ap.simdForcado) { var sm = document.createElement('small'); sm.textContent = 'Simulado pelo parâmetro ?semsimd (teste de bancada).'; avs.appendChild(sm); }
    } else avs.classList.add('oculto');

    var p = aparelhoAlta(S.ap).then(function () { progresso('Lendo o aparelho'); return memoria('início'); });

    if (opts.com3d) p = p.then(function () {
      verificaParado(); progresso('Montando a cena 3D do jogo', 'set Clássico + tabuleiro');
      return montar3D().then(function (v) { S.v3d = { ok: true, mountMs: v.mountMs, importMs: v.importMs, setMs: v.setMs, dpr: tryDpr(), gpu: v.gpu, jaMontado: !!v.jaMontado }; },
        function (e) { S.v3d = { ok: false, erro: String(e && e.message || e).slice(0, 160) }; $('rot3d').textContent = '3D falhou'; })
        .then(function () { return memoria('3D montado'); });
    });

    if (opts.com3d) p = p.then(function () {
      verificaParado(); progresso('Esperando o 3D assentar', 'compila os materiais na 1ª vez');
      return assentar().then(function (r) { if (S.v3d) S.v3d.assentou = r; });
    });

    if (!ref) p = p.then(function () {
      verificaParado(); progresso('Medindo 10 s sem busca (linha de base)', 'não toque na tela');
      fase('base');
      return dorme(BASE_MS).then(function () { fase(null); });
    });

    // ---- Stockfish
    // Se o Stockfish falhar (carga, WASM, busca travada), a rodada NÃO para: anota o erro e
    // segue para o Lozza, que é justamente o plano B para esse caso. Só o Parar interrompe.
    function sfFalhou(e) {
      if (parado) throw e;
      S.sfErro = String(e && e.message || e).slice(0, 200);
      erros.push('Stockfish falhou: ' + S.sfErro + ' · seguindo para o Lozza');
      fase(null);
      vivos.slice().forEach(function (m) { try { m.fechar(); } catch (x) { /* já foi */ } });
    }
    if (temSimd) {
      p = p.then(function () { return Promise.resolve().then(function () {
        verificaParado(); progresso('Stockfish: 1ª dica com download forçado', 'baixa ~1,2 MB');
        fase('sf-carga');
        return cargaFria('sf').then(function (r) {
          S.cargas.sfFria = r; r.wasm = lerRecurso(r.recursos, '.wasm', r.modo === 'fria'); r.js = lerRecurso(r.recursos, 'single.js', r.modo === 'fria');
          r.motor.manda('setoption name MultiPV value ' + CFG.sf.multipv);
          return buscar(r.motor, POS[0], CFG.sf).then(function (b) { S.um.sf = { carga: r.ms, busca: b.ms, total: r.ms + b.ms, b: b }; r.motor.fechar(); });
        });
      }).then(function () {
        verificaParado(); progresso('Stockfish: carga no endereço real');
        return carregar('sf', 'real').then(function (r) { S.cargas.sfReal = r; r.wasm = lerRecurso(r.recursos, '.wasm'); r.motor.fechar(); },
          function (e) { erros.push('sonda (endereço real) falhou: ' + String(e && e.message || e).slice(0, 120)); });
      }).then(function () {
        verificaParado(); progresso('Stockfish: carga morna (como no jogo)');
        return carregar('sf', 'jogo').then(function (r) { S.cargas.sfMorna = r; fase(null); return memoria('SF carregado'); });
      }).then(function () {
        var m = S.cargas.sfMorna.motor;
        m.manda('setoption name MultiPV value ' + CFG.sf.multipv);
        fase('sf');
        return serie(m, CFG.sf, S.buscas.sf, 'Stockfish');
      }).then(function () {
        fase(null);
        return memoria('após 20 dicas SF');
      }).then(function () {
        if (!ref) { S.cargas.sfMorna.motor.fechar(); return; }
        fase(null);
        return serie(S.cargas.sfMorna.motor, CFG.sf, S.buscas.estresse, 'Stockfish (repetição)').then(function () { S.cargas.sfMorna.motor.fechar(); });
      }).catch(sfFalhou); });
    }

    // ---- Lozza
    p = p.then(function () {
      verificaParado(); progresso('Lozza: 1ª dica com download forçado', '~290 KB');
      fase('lz-carga');
      return cargaFria('lz').then(function (r) {
        S.cargas.lzFria = r; r.js = lerRecurso(r.recursos, 'lozza11.0.js', r.modo === 'fria');
        return buscar(r.motor, POS[0], CFG.lz).then(function (b) { S.um.lz = { carga: r.ms, busca: b.ms, total: r.ms + b.ms, b: b }; r.motor.fechar(); });
      });
    }).then(function () {
      verificaParado(); progresso('Lozza: carga morna (como no jogo)');
      return carregar('lz', 'jogo').then(function (r) { S.cargas.lzMorna = r; fase(null); });
    }).then(function () {
      fase('lz');
      return serie(S.cargas.lzMorna.motor, CFG.lz, S.buscas.lz, 'Lozza');
    }).then(function () {
      fase(null);
      return memoria('após 20 dicas Lozza');
    }).then(function () {
      if (!ref) { S.cargas.lzMorna.motor.fechar(); return; }
      S.buscas.lzRep = [];
      return serie(S.cargas.lzMorna.motor, CFG.lz, S.buscas.lzRep, 'Lozza (repetição)').then(function () { S.cargas.lzMorna.motor.fechar(); });
    });

    // ---- estresse: +20 dicas seguidas com o 3D montado
    if (opts.estresse && !ref) p = p.then(function () {
      verificaParado();
      var qual = temSimd && !S.sfErro ? 'sf' : 'lz';
      progresso('Estresse: ' + (qual === 'sf' ? 'Stockfish' : 'Lozza') + ' de novo', '20 dicas seguidas');
      return carregar(qual, 'jogo').then(function (r) {
        S.cargas.estresse = r; S.estresseMotor = qual;
        if (qual === 'sf') r.motor.manda('setoption name MultiPV value ' + CFG.sf.multipv);
        fase('estresse');
        return serie(r.motor, qual === 'sf' ? CFG.sf : CFG.lz, S.buscas.estresse, 'Estresse').then(function () { fase(null); r.motor.fechar(); return memoria('após estresse'); });
      });
    });

    return p.then(function () { S.fim = 'completo'; }, function (e) {
      fase(null);
      S.fim = parado ? 'INTERROMPIDO (botão Parar)' : 'FALHOU: ' + String(e && e.message || e).slice(0, 200);
      vivos.slice().forEach(function (m) { try { m.fechar(); } catch (x) { /* já foi */ } });
    }).then(function () {
      S.rodando = false;
      S.duracao = agora() - tInicio;
      if (V) V.girando = false;
      var o = lerSessao(); o.rodando = false; o.parcial = ''; gravarSessao(o);
      return S;
    });
  }

  function tryDpr() { try { return V && V.view3d.getDpr ? V.view3d.getDpr() : null; } catch (e) { return null; } }

  function serie(m, cfg, destino, rotulo) {
    var i = 0;
    function um() {
      if (i >= POS.length) return Promise.resolve();
      verificaParado();
      var pos = POS[i];
      progresso(rotulo + ': posição ' + (i + 1) + ' de ' + POS.length, pos.nome.slice(0, 48));
      if (V) { try { V.view3d.setPosition(pecasDaFen(pos.fen)); } catch (e) { /* segue */ } }
      i++;
      return buscar(m, pos, cfg).then(function (r) {
        destino.push(r);
        if (r.travou) throw new Error(rotulo + ' travou na posição ' + pos.id + ' (sem resposta em 4 s)');
        return um();
      });
    }
    return um();
  }

  // ------------------------------------------------------------ vereditos (tabela 5.3)

  function vereditos() {
    var v = [], a = S.ap, rede = S.opts.rede;
    var add = function (estado, titulo, det) { v.push({ estado: estado, titulo: titulo, det: det }); };
    if (S.fim && S.fim !== 'completo') add('falha', 'Rodada incompleta', S.fim + ' · os vereditos abaixo usam só o que deu tempo de medir');
    add(a.simd ? 'passa' : 'falha', 'WASM SIMD', a.simd ? (S.sfErro ? 'o aparelho tem SIMD, mas o Stockfish falhou (veja abaixo)' : 'o Stockfish roda neste aparelho') : 'sem SIMD: o Stockfish não roda aqui; as medidas abaixo são do Lozza (plano B)' + (a.simdForcado ? ' · SIMULADO por ?semsimd' : ''));
    if (S.sfErro) add('falha', 'Stockfish', 'falhou neste aparelho: ' + S.sfErro + ' · o teste seguiu para o Lozza');
    var princ = S.buscas.sf.length ? 'sf' : 'lz', nomeP = princ === 'sf' ? 'Stockfish' : 'Lozza';
    if (a.ios) add(a.ios164 ? 'passa' : 'falha', 'iOS 16.4 ou mais novo', 'Safari ' + a.iosVer);
    var um = S.um[princ];
    if (um) {
      var t = um.total, lim = rede === '4g' ? 3000 : 2000;
      var ok = t <= lim;
      var redeTxt = rede === 'wifi' ? 'Wi-Fi' : rede === '4g' ? '4G' : 'rede não informada; vale o limite do Wi-Fi';
      add(ok ? 'passa' : 'falha', '1ª dica fria (' + nomeP + ')', seg(t) + ' s (carga ' + seg(um.carga) + ' + busca ' + seg(um.busca) + ') · limite ' + seg(lim) + ' s · ' + redeTxt);
    }
    var sf = S.buscas.sf.filter(function (r) { return !r.travou; });
    if (sf.length) {
      var med = mediana(sf.map(function (r) { return r.ms; }));
      var porTempo = sf.filter(function (r) { return r.parou !== 'nós'; }).length;
      add(med <= 1500 ? 'passa' : 'falha', 'Dica morna (Stockfish)', 'mediana ' + seg(med) + ' s em ' + sf.length + ' buscas · limite 1,50 s' +
        (porTempo ? ' · ' + porTempo + ' pararam pelo tempo (1,5 s) antes dos 250 mil nós: dica mais rasa' : ''));
      var comp = sf.filter(function (r) { return r.ref === 'igual' || r.ref === 'igual*' || r.ref === 'DIFERENTE'; });
      var dif = comp.filter(function (r) { return r.ref === 'DIFERENTE'; });
      var est = comp.filter(function (r) { return r.ref === 'igual*'; });
      var semRef = sf.filter(function (r) { return r.ref === 'sem ref'; }).length;
      if (comp.length) add(dif.length ? 'falha' : 'passa', 'Mesmo lance do PC', dif.length ? dif.length + ' de ' + comp.length + ' DIFERENTES: suspeita de problema no WASM' :
        comp.length + ' de ' + comp.length + ' iguais (buscas que chegaram aos 250 mil nós)' + (est.length ? '; ' + est.length + ' com nº de nós diferente do PC' : ''));
      else if (semRef === sf.length) add('anota', 'Mesmo lance do PC', 'sem referência no arquivo posicoes.js');
      else add('anota', 'Mesmo lance do PC', 'sem comparação: nenhuma busca chegou aos 250 mil nós (parou pelo tempo)');
      var npsMed = mediana(sf.map(function (r) { return r.nps || 0; }));
      var noNos = sf.filter(function (r) { return r.parou === 'nós'; }).length;
      add('anota', 'Nós por segundo (Stockfish)', mil(npsMed) + ' nós/s (mediana) · 250 mil nós levam ~' + seg(250000 / npsMed * 1000) + ' s · chegou aos 250 mil em ' + noNos + ' de ' + sf.length);
    }
    // A 1ª dica de uma partida inclui a carga do motor: as cargas entram no veredito junto com as buscas.
    var fp = S.buscas.sf.length ? 'sf' : 'lz';
    var b = tk.st.base, d = tk.st[fp], dc = tk.st[fp + '-carga'];
    if (b && (d || dc)) {
      var mx = Math.max(d ? d.max : 0, dc ? dc.max : 0);
      var dd = mx - b.max;
      add(dd <= 100 ? 'passa' : 'falha', 'Atraso do relógio durante as dicas', 'maior atraso ' + Math.round(mx) + ' ms (buscas ' + (d ? Math.round(d.max) : '-') + ' · cargas ' + (dc ? Math.round(dc.max) : '-') + ') contra ' + Math.round(b.max) + ' ms sem busca (+' + Math.round(Math.max(0, dd)) + ' ms; limite +100 ms)');
    }
    var com3dDicas = S.opts.com3d && S.v3d && S.v3d.ok ? S.buscas[princ].length + S.buscas.estresse.length : 0;
    if (com3dDicas >= 20) add('passa', 'A aba não recarregou', com3dDicas + ' dicas com o 3D montado' + (a.ios ? '' : ' (o teste que importa é no iPhone)'));
    else if (S.opts.com3d && S.v3d && !S.v3d.ok) add('falha', 'Cena 3D', 'não montou: ' + S.v3d.erro);
    var lz = S.buscas.lz.filter(function (r) { return !r.travou; });
    if (princ === 'lz' && lz.length) {
      var medL = mediana(lz.map(function (r) { return r.ms; }));
      add(medL <= 1500 ? 'passa' : 'falha', 'Dica morna (Lozza)', 'mediana ' + seg(medL) + ' s em ' + lz.length + ' buscas · limite 1,50 s');
    }
    if (lz.length) add('anota', 'Lozza (plano B)', 'mediana ' + seg(mediana(lz.map(function (r) { return r.ms; }))) + ' s · ' + mil(mediana(lz.map(function (r) { return r.nps || 0; }))) + ' nós/s');
    if (ocultas) add('falha', 'Página foi para o fundo', ocultas + ' vez(es) durante o teste: os tempos podem estar errados. Rode de novo sem trocar de app');
    add('anota', 'Não medido aqui', 'convite NFC com o professor aquecido, calor, seta no tabuleiro');
    return v;
  }

  // ------------------------------------------------------------ texto do resultado

  function linhaCarga(r, rot) {
    if (!r) return null;
    var s = rot + ': ' + Math.round(r.ms) + ' ms até readyok (uciok ' + Math.round(r.uciMs) + ' ms)' + (/falhou/.test(r.modo) ? ' [SONDA FALHOU: sem download forçado]' : '');
    if (r.wasm) s += '\n    .wasm ' + r.wasm.txt;
    if (r.js && r.modo.indexOf('jogo') < 0) s += '\n    .js   ' + r.js.txt;
    return s;
  }
  function linhasBuscas(lista, cfg) {
    var out = ['  #  posição   ms    nós      nós/s    prof lance  ref    nota  parou'];
    lista.forEach(function (r, i) {
      if (r.travou) { out.push('  ' + padL(i + 1, 2) + ' ' + pad(r.id, 8) + ' TRAVOU (vigia de 4 s)'); return; }
      out.push('  ' + padL(i + 1, 2) + ' ' + pad(r.id, 8) + padL(Math.round(r.ms), 5) + ' ' + padL(r.nodes == null ? '-' : r.nodes, 7) + ' ' + padL(r.nps == null ? '-' : r.nps, 9) +
        ' ' + padL(r.depth == null ? '-' : r.depth, 4) + ' ' + pad(r.best || '-', 6) + ' ' + pad(r.ref === 'igual' ? '=' : r.ref === 'igual*' ? '=*' : r.ref === 'DIFERENTE' ? 'DIFERENTE(pc ' + r.refBest + ')' : r.ref === 'difere' ? 'difere(pc ' + r.refBest + ')' : r.ref || '-', 6) +
        ' ' + padL(r.score == null ? '-' : r.score, 5) + '  ' + (r.parou || '-'));
    });
    var ok = lista.filter(function (r) { return !r.travou; });
    if (ok.length) {
      var ms = ok.map(function (r) { return r.ms; });
      out.push('  resumo: mediana ' + Math.round(mediana(ms)) + ' ms · maior ' + Math.round(Math.max.apply(null, ms)) + ' ms · nós/s mediano ' + mil(mediana(ok.map(function (r) { return r.nps || 0; }))) +
        ' · prof. mediana ' + mediana(ok.map(function (r) { return r.depth || 0; })) + ' · parou por nós ' + ok.filter(function (r) { return r.parou === 'nós'; }).length + '/' + ok.length +
        ' · vigia ' + ok.filter(function (r) { return r.parou === 'vigia'; }).length);
      out.push('  ref: "=" mesmo lance do PC · "=*" mesmo lance, outro nº de nós · "n/a" parou pelo tempo (não dá para comparar) · "sem ref" o PC não tem referência fixa');
    }
    return out.join('\n');
  }
  function linhaTick(nome, rot) {
    var s = tk.st[nome]; if (!s) return null;
    var dur = ((s.t1 || s.t0) - s.t0) / 1000;
    var t = '  ' + pad(rot, 22) + 'maior atraso ' + padL(Math.round(s.max), 4) + ' ms · média ' + (s.n ? (s.soma / s.n).toFixed(1).replace('.', ',') : '-') + ' ms · ' + s.n + ' ticks';
    if (s.longas) t += ' · tarefas longas ' + s.longas + ' (maior ' + Math.round(s.longaMax) + ' ms)';
    if (V && s.quadros && dur > 0) t += ' · 3D ' + Math.round(s.quadros / dur) + ' quadros/s (maior intervalo entre quadros ' + Math.round(s.quadroMax) + ' ms)';
    return t;
  }

  function texto(parcial) {
    var a = S.ap, L = [];
    L.push('XADREZ 3D · SPIKE PROFESSOR · ' + S.inicio.toString());
    L.push('página ' + VERSAO + ' · rodada ' + S.rodada + ' nesta aba · cargas da aba ' + (lerSessao().cargas || 1) +
      ' · 3D ' + (S.opts.com3d ? 'ligado' : 'desligado') + ' · estresse ' + (S.opts.estresse ? 'sim' : 'não') +
      ' · rede informada ' + ({ wifi: 'Wi-Fi', '4g': '4G', '?': 'não sei' }[S.opts.rede] || '?') + (S.opts.referencia ? ' · MODO REFERÊNCIA' : ''));
    L.push('estado: ' + (parcial ? 'PARCIAL (rodando: ' + etapaAtual.slice(0, 90) + ')' : S.fim) + (S.duracao ? ' · duração ' + Math.round(S.duracao / 1000) + ' s' : ''));
    if (recarregou) L.push('RECARGA: a aba recarregou sozinha numa rodada anterior, na etapa "' + recarregou.etapa + '"');
    L.push('UA: ' + a.ua);
    L.push('aparelho: ' + (a.ios ? 'iPhone/iPad · Safari ' + a.iosVer + ' (OS no UA ' + a.iosOS + ') · ' + a.navegador : (a.android ? 'Android ' + a.android : 'outro')) +
      (a.chrome ? ' · Chrome ' + a.chrome : '') + ' · WebView ' + (a.webview ? 'SIM' : 'não') + ' · no app ' + (a.noApp ? 'SIM' : 'não') +
      (a.modelo ? ' · modelo ' + a.modelo : '') + (a.plataforma ? ' · ' + a.plataforma.trim() : ''));
    if (a.marcas) L.push('versões: ' + a.marcas);
    L.push('núcleos ' + (a.nucleos || 'n/d') + ' · memória ' + (a.memoriaGB ? '~' + a.memoriaGB + ' GB' : 'n/d') + ' · dpr ' + a.dpr + ' · tela ' + a.tela + ' · janela ' + a.janela +
      (a.conexao ? ' · conexão ' + a.conexao : ''));
    L.push('SIMD: ' + (a.simd ? 'sim' : 'NÃO') + (a.simdForcado ? ' (FORÇADO por ?semsimd)' : '') + ' · crossOriginIsolated: ' + (a.coi ? 'sim' : 'não') + ' · SharedArrayBuffer: ' + (a.sab ? 'existe' : 'não'));
    if (!parcial) {
      L.push('');
      L.push('--- vereditos (plano 5.3)');
      vereditos().forEach(function (x) { L.push('[' + (x.estado === 'passa' ? 'PASSA' : x.estado === 'falha' ? 'NÃO PASSA' : 'ANOTAR') + '] ' + x.titulo + ': ' + x.det); });
    }
    L.push('');
    L.push('--- cargas até readyok');
    [linhaCarga(S.cargas.sfFria, 'SF fria (download forçado)'), linhaCarga(S.cargas.sfReal, 'SF 1ª no endereço real'), linhaCarga(S.cargas.sfMorna, 'SF morna (caminho do jogo)'),
      linhaCarga(S.cargas.lzFria, 'Lozza fria (download forçado)'), linhaCarga(S.cargas.lzMorna, 'Lozza morna (caminho do jogo)'), linhaCarga(S.cargas.estresse, 'estresse: carga morna')]
      .forEach(function (x) { if (x) L.push(x); });
    if (S.cargas.sfMorna && S.cargas.sfMorna.idname) L.push('motor: ' + S.cargas.sfMorna.idname);
    if (S.um.sf) L.push('1ª dica fria SF: ' + Math.round(S.um.sf.total) + ' ms (carga ' + Math.round(S.um.sf.carga) + ' + busca ' + Math.round(S.um.sf.busca) + ') · lance ' + S.um.sf.b.best + (S.um.sf.b.ref ? ' ref ' + S.um.sf.b.ref : '') + ' · ' + S.um.sf.b.nodes + ' nós');
    if (S.um.lz) L.push('1ª dica fria Lozza: ' + Math.round(S.um.lz.total) + ' ms (carga ' + Math.round(S.um.lz.carga) + ' + busca ' + Math.round(S.um.lz.busca) + ') · lance ' + S.um.lz.b.best);
    if (S.buscas.sf.length) { L.push(''); L.push('--- buscas Stockfish (MultiPV 3 · go nodes 250000 movetime 1500 · ucinewgame a cada posição)'); L.push(linhasBuscas(S.buscas.sf, CFG.sf)); }
    if (S.buscas.lz.length) { L.push(''); L.push('--- buscas Lozza (MultiPV 1 · go nodes 220000 movetime 1500; ref só informativa)'); L.push(linhasBuscas(S.buscas.lz, CFG.lz)); }
    if (S.buscas.estresse.length) { L.push(''); L.push('--- ' + (S.opts.referencia ? 'repetição SF (determinismo)' : 'estresse (' + (S.estresseMotor === 'lz' ? 'Lozza' : 'Stockfish') + ', +20 dicas seguidas)')); L.push(linhasBuscas(S.buscas.estresse, S.estresseMotor === 'lz' ? CFG.lz : CFG.sf)); }
    if (S.buscas.lzRep) { L.push(''); L.push('--- repetição Lozza (determinismo)'); L.push(linhasBuscas(S.buscas.lzRep, CFG.lz)); }
    L.push('');
    L.push('--- thread principal (setInterval 250 ms; atraso = intervalo − 250)');
    [linhaTick('base', 'sem busca (10 s)'), linhaTick('sf-carga', 'cargas do SF'), linhaTick('sf', 'buscas SF'), linhaTick('lz-carga', 'cargas do Lozza'), linhaTick('lz', 'buscas Lozza'), linhaTick('estresse', 'estresse')]
      .forEach(function (x) { if (x) L.push(x); });
    L.push('');
    L.push('--- 3D');
    if (!S.opts.com3d) L.push('  desligado nesta rodada');
    else if (!S.v3d) L.push('  ainda não montado');
    else if (S.v3d.ok) {
      if (S.v3d.jaMontado) L.push('  já estava montado (rodada anterior nesta página)');
      else L.push('  montado em ' + Math.round(S.v3d.mountMs) + ' ms (módulos ' + Math.round(S.v3d.importMs) + ' · set/tabuleiro ' + Math.round(S.v3d.setMs) + ') · DPR do 3D ' + (tryDpr() || '-') + ' · girando ±12° o tempo todo (pior caso)');
      if (S.v3d.assentou) L.push('  assentou em ' + Math.round(S.v3d.assentou.ms) + ' ms' + (S.v3d.assentou.limite ? ' (NÃO assentou: parou no limite de 12 s)' : ' (3 s seguidos com atraso < 50 ms)'));
      L.push('  GPU: ' + (S.v3d.gpu || 'n/d'));
    }
    else L.push('  FALHOU: ' + S.v3d.erro);
    L.push('');
    L.push('--- memória');
    if (!performance.memory) L.push('  performance.memory: n/d (só existe no Chrome)');
    L.push('  measureUserAgentSpecificMemory: ' + (self.crossOriginIsolated ? 'disponível' : 'n/d (exige isolamento de origem; o Pages não manda COOP/COEP)'));
    S.mem.forEach(function (m) {
      L.push('  ' + pad(m.rotulo, 22) + (m.heap != null ? 'heap JS da página ' + MB(m.heap) + ' MB (de ' + MB(m.heapTot) + ')' : '') + (m.ua != null ? ' · total UA ' + MB(m.ua) + ' MB' : '') + (m.gl ? ' · ' + m.gl : ''));
    });
    L.push('  (a memória do Worker e do WASM não aparece aqui; no iPhone o teste é "a aba não recarregou")');
    if (erros.length) { L.push(''); L.push('--- erros'); erros.slice(0, 12).forEach(function (e) { L.push('  ' + e); }); }
    return L.join('\n');
  }

  // ------------------------------------------------------------ tela

  var opts = { com3d: !Q.has('sem3d'), estresse: Q.has('estresse'), rede: '?', referencia: Q.has('referencia') };
  if (opts.referencia) { opts.com3d = false; opts.estresse = false; }
  function pintaOpcoes() {
    $('op3d').setAttribute('aria-pressed', String(opts.com3d));
    $('opestresse').setAttribute('aria-pressed', String(opts.estresse));
    Array.prototype.forEach.call(document.querySelectorAll('#rede .chip'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.rede === opts.rede)); });
  }
  $('op3d').onclick = function () { opts.com3d = !opts.com3d; pintaOpcoes(); };
  $('opestresse').onclick = function () { opts.estresse = !opts.estresse; pintaOpcoes(); };
  Array.prototype.forEach.call(document.querySelectorAll('#rede .chip'), function (b) { b.onclick = function () { opts.rede = b.dataset.rede; pintaOpcoes(); }; });
  pintaOpcoes();

  if (recarregou) {
    var av = $('recarga');
    av.classList.remove('oculto');
    av.innerHTML = '';
    av.appendChild(document.createTextNode('A página recarregou sozinha durante o teste (na etapa "' + recarregou.etapa + '"). Isso é o que queríamos saber: copie o resultado parcial abaixo e cole na conversa.'));
    var sm = document.createElement('small');
    sm.textContent = 'Se foi você que recarregou ou saiu da página, ignore este aviso e rode de novo.';
    av.appendChild(sm);
    if (recarregou.parcial) {
      $('saida').classList.remove('oculto');
      $('texto').textContent = 'A ABA RECARREGOU SOZINHA na etapa "' + recarregou.etapa + '"\n\n' + recarregou.parcial;
      window.__spike.texto = $('texto').textContent;
    }
  }

  var wake = null;
  function acordado(on) {
    try {
      if (on && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wake = w; }).catch(function () {});
      else if (!on && wake) { wake.release(); wake = null; }
    } catch (e) { /* sem wake lock */ }
  }

  function mostrarResultado() {
    var t = texto(false);
    $('texto').textContent = t;
    window.__spike.texto = t;
    window.__spike.resultado = S;
    var ul = $('vereditos'); ul.innerHTML = '';
    vereditos().forEach(function (x) {
      var li = document.createElement('li'); li.className = x.estado;
      var b = document.createElement('b'); b.textContent = x.estado === 'passa' ? 'PASSA' : x.estado === 'falha' ? 'NÃO PASSA' : 'ANOTAR';
      var sp = document.createElement('span'); sp.textContent = x.titulo;
      var em = document.createElement('em'); em.textContent = x.det; sp.appendChild(em);
      li.appendChild(b); li.appendChild(sp); ul.appendChild(li);
    });
    $('saida').classList.remove('oculto');
    if (navigator.share) $('compartilhar').classList.remove('oculto');
    try { $('progresso').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* antigo */ }
  }

  $('comecar').onclick = function () {
    $('comecar').disabled = true;
    $('opcoes').classList.add('oculto');
    $('parar').classList.remove('oculto');
    $('progresso').classList.remove('oculto');
    $('saida').classList.add('oculto');
    $('recarga').classList.add('oculto');
    recarregou = null;
    acordado(true);
    rodar(Object.assign({}, opts)).then(function () {
      acordado(false);
      $('parar').classList.add('oculto');
      $('barra').style.width = '100%';
      $('etapa').textContent = S.fim === 'completo' ? 'Pronto! Copie o resultado e cole na conversa.' : S.fim;
      mostrarResultado();
      $('comecar').disabled = false;
      $('comecar').textContent = 'Rodar de novo';
      $('opcoes').classList.remove('oculto');
      window.__spike.estado = 'fim';
      if (opts.referencia) window.__spike.ref = refJson();
    });
  };
  $('parar').onclick = function () {
    parado = true;
    vivos.slice().forEach(function (m) { try { m.fechar(); } catch (e) { /* já foi */ } });
    $('etapa').textContent = 'Parando…';
  };

  function copiado(ok) {
    var b = $('copiar');
    b.textContent = ok ? 'Copiado!' : 'Não deu: use "Selecionar o texto"';
    setTimeout(function () { b.textContent = 'Copiar resultado'; }, 2500);
  }
  $('copiar').onclick = function () {
    var t = $('texto').textContent;
    var plano = function () {
      var ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); copiado(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { copiado(true); }, plano);
    else plano();
  };
  $('compartilhar').onclick = function () {
    navigator.share({ title: 'Xadrez 3D · spike professor', text: $('texto').textContent }).catch(function () {});
  };
  $('selecionar').onclick = function () {
    var r = document.createRange(); r.selectNodeContents($('texto'));
    var s = getSelection(); s.removeAllRanges(); s.addRange(r);
  };

  // Modo referência: JSON {id: {sf:{best,nodes,depth}, lozza:{...}}} + determinismo (2 passadas).
  function refJson() {
    var o = { __quando: new Date().toISOString(), __ua: navigator.userAgent };
    POS.forEach(function (p, i) {
      var a = S.buscas.sf[i], b = S.buscas.estresse[i], c = S.buscas.lz[i], d = (S.buscas.lzRep || [])[i];
      o[p.id] = {
        sf: a ? { best: a.best, nodes: a.nodes, depth: a.depth, ms: Math.round(a.ms), parou: a.parou, repete: b ? (b.best === a.best && b.nodes === a.nodes) : null } : null,
        lozza: c ? { best: c.best, nodes: c.nodes, depth: c.depth, ms: Math.round(c.ms), parou: c.parou, repete: d ? (d.best === c.best && d.nodes === c.nodes) : null } : null,
      };
    });
    return o;
  }

  if (Q.has('auto')) setTimeout(function () { $('comecar').click(); }, 300);
})();
