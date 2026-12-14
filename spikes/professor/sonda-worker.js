// Xadrez 3D · spike do professor: "sonda" de carga do motor.
//
// Só para MEDIR a carga (não é o caminho do jogo). O jogo vai criar o Worker
// direto no .js do motor; esta sonda carrega o mesmo .js com importScripts
// para poder ler, de DENTRO do Worker, o PerformanceResourceTiming do .wasm
// (bytes que vieram pela rede e se veio do cache). A página principal não
// enxerga as requisições feitas pelo Worker.
//
//   new Worker('sonda-worker.js?motor=sf&frio=123#' + encodeURIComponent(urlDoWasm))
//
// - motor=sf|lozza
// - frio=<n>: acrescenta ?frio=<n> ao .js (e a página põe o mesmo no .wasm
//   do hash) para forçar o download, sem cache.
// - O Stockfish.js lê o endereço do .wasm em self.location.hash (que aqui é
//   o hash DESTA sonda): é o "truque do #" da seção 2.2 do plano, executado.
//
// Quando o motor responde o 1º "readyok", a sonda manda à página um objeto
// {__recursos: [...]} com as entradas de recursos deste Worker.

(function () {
  'use strict';
  var p = new URLSearchParams(self.location.search);
  var motor = p.get('motor');
  var frio = p.get('frio');
  var url = motor === 'lozza' ? 'lozza11.0.js' : '../../vendor/stockfish-19.0.2/stockfish-19-lite-single.js';
  if (frio) url += '?frio=' + encodeURIComponent(frio);

  var post = self.postMessage.bind(self);
  var mandou = false;
  function recursos() {
    var out = [];
    try {
      var es = self.performance && performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
      for (var i = 0; i < es.length; i++) {
        var r = es[i];
        out.push({
          name: String(r.name).split('/').pop().slice(0, 80),
          transferSize: r.transferSize, encodedBodySize: r.encodedBodySize, decodedBodySize: r.decodedBodySize,
          duration: Math.round(r.duration), responseStatus: r.responseStatus, deliveryType: r.deliveryType,
          protocol: r.nextHopProtocol,
        });
      }
    } catch (e) { out.push({ erro: String(e) }); }
    return out;
  }
  // Os dois motores chamam o postMessage global: esta versão repassa tudo e,
  // no 1º readyok, manda também as entradas de recursos.
  // Se o navegador não deixar trocar o postMessage, segue sem os recursos
  // (a página espera 1,5 s e anota "n/d"); o motor carrega do mesmo jeito.
  try {
    self.postMessage = function (m) {
      post(m);
      if (!mandou && typeof m === 'string' && /(^|\n)readyok/.test(m)) {
        mandou = true;
        setTimeout(function () { post({ __recursos: recursos() }); }, 0);
      }
    };
  } catch (e) { /* sem sonda */ }
  try {
    importScripts(url);
  } catch (e) {
    post({ __erro: 'importScripts falhou: ' + (e && e.message || e) });
  }
})();
