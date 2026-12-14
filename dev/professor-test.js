(function () {
  // Unit tests of the professor's fact analyzer (src/professor/analista-core.js),
  // plan 5.2 item 1 (P0 subset: the three detectors of the spike + the line).
  //
  // Hand-written positions, one idea each: a real fork, a fork the engine line
  // does not confirm, a fork whose piece is simply lost, a pin created by the
  // move (by the piece and by an opened line) vs a pin that already existed, a
  // "pin" the pinned piece can break by taking, a hanging piece, a capture that
  // is a trade (defended piece, recapture), the material along the line.
  //
  // Used by dev/professor-test.html (browser) and runnable in node:
  //   node dev/professor-test.js        (exit code 1 if anything fails)
  //   ProfessorTest.run({ core }) -> Promise<{passed, failed, details}>
  // core = the analista-core.js module (import * as core).

  function fato(res, tipo) {
    return res.fatos.find((f) => f.tipo === tipo) || null;
  }
  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || 'valor') + ': esperado ' + JSON.stringify(b) + ', veio ' + JSON.stringify(a));
  }
  function ok(v, msg) {
    if (!v) throw new Error(msg || 'falhou');
  }
  function resumo(res) {
    return res.fatos.map((f) => f.tipo + (f.confirmado ? '' : '(?)') + ':' + f.peso).join(', ') || 'nenhum fato';
  }

  const scenarios = [
    {
      name: '1 garfo real: Cc7+ ataca rei e torre, a linha toma a torre',
      fn: (core) => {
        const r = core.analisar({
          fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
          pvs: [{ lance: 'b5c7', cp: 500, pv: ['b5c7', 'e8d7', 'c7a8'] }]
        });
        const f = fato(r, 'garfo');
        ok(f, 'garfo não detectado (' + resumo(r) + ')');
        eq(f.confirmado, true, 'confirmado');
        eq(f.peso, 85, 'peso');
        eq(f.dados.xeque, true, 'xeque');
        eq(f.dados.alvos.map((a) => a.peca).sort().join(''), 'kr', 'alvos');
        eq(f.dados.capturouAlvo && f.dados.capturouAlvo.casa, 'a8', 'captura do alvo');
        eq(r.linha.ganho, 5, 'ganho na linha');
        return resumo(r);
      }
    },
    {
      name: '2 falso garfo: Ce5 ataca dois bispos soltos, mas a linha não ganha nada',
      fn: (core) => {
        // Black answers Be4, which saves the c6 bishop and guards g6.
        const r = core.analisar({
          fen: '4k3/8/2b3b1/8/8/5N2/8/4K3 w - - 0 1',
          pvs: [{ lance: 'f3e5', cp: 0, pv: ['f3e5', 'c6e4', 'e1f2'] }]
        });
        const f = fato(r, 'garfo');
        ok(f, 'a geometria do garfo devia ser vista (' + resumo(r) + ')');
        eq(f.confirmado, false, 'confirmado');
        eq(f.peso, core.CONFIG.pesoNaoConfirmado, 'peso rebaixado');
        eq(r.linha.ganho, 0, 'ganho');
        return resumo(r);
      }
    },
    {
      name: '3 mesmo garfo, agora confirmado: a linha toma um bispo',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/2b3b1/8/8/5N2/8/4K3 w - - 0 1',
          pvs: [{ lance: 'f3e5', cp: 300, pv: ['f3e5', 'g6f5', 'e5c6'] }]
        });
        const f = fato(r, 'garfo');
        ok(f && f.confirmado, 'garfo confirmado (' + resumo(r) + ')');
        eq(r.linha.ganho, 3, 'ganho');
        return resumo(r);
      }
    },
    {
      name: '4 sem garfo: o cavalo do "garfo" fica onde um peão o toma',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/2bp2b1/8/8/5N2/8/4K3 w - - 0 1',
          pvs: [{ lance: 'f3e5', cp: -200, pv: ['f3e5', 'd6e5'] }]
        });
        eq(fato(r, 'garfo'), null, 'garfo');
        eq(r.linha.ganho, -3, 'ganho');
        return resumo(r);
      }
    },
    {
      name: '5 cravada criada pela peça que moveu: Bb5 crava o cavalo no rei',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1',
          pvs: [{ lance: 'f1b5', cp: 300, pv: ['f1b5', 'e8e7', 'b5c6'] }]
        });
        const f = fato(r, 'cravada');
        ok(f && f.confirmado, 'cravada confirmada (' + resumo(r) + ')');
        eq(f.dados.absoluta, true, 'absoluta');
        eq(f.dados.cravada.casa, 'c6', 'peça cravada');
        eq(f.dados.atras.peca, 'k', 'atrás');
        return resumo(r);
      }
    },
    {
      name: '6 cravada criada por linha aberta: o cavalo sai e o bispo de a4 crava',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/2n5/1N6/B7/8/8/4K3 w - - 0 1',
          pvs: [{ lance: 'b5c3', cp: 300, pv: ['b5c3', 'e8e7', 'a4c6'] }]
        });
        const f = fato(r, 'cravada');
        ok(f && f.confirmado, 'cravada confirmada (' + resumo(r) + ')');
        eq(f.dados.atacante, 'a4', 'peça que crava');
        return resumo(r);
      }
    },
    {
      name: '7 cravada pré-existente: o lance é outro, não conta',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/2n5/1B6/8/8/8/4K2R w - - 0 1',
          pvs: [{ lance: 'h1h7', cp: 300, pv: ['h1h7', 'e8d8', 'b5c6'] }]
        });
        eq(fato(r, 'cravada'), null, 'cravada');
        return resumo(r);
      }
    },
    {
      name: '8 "cravada" que não prende: o bispo cravado toma o bispo solto',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/3b4/8/8/8/8/8/4KB2 w - - 0 1',
          pvs: [{ lance: 'f1b5', cp: -300, pv: ['f1b5', 'd7b5'] }]
        });
        eq(fato(r, 'cravada'), null, 'cravada');
        return resumo(r);
      }
    },
    {
      name: '9 peça pendurada: a torre toma o cavalo sem defesa',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1',
          pvs: [{ lance: 'd1d5', cp: 300, pv: ['d1d5', 'e8e7'] }]
        });
        const f = fato(r, 'peca-pendurada');
        ok(f && f.confirmado, 'peça pendurada confirmada (' + resumo(r) + ')');
        eq(f.dados.peca, 'n', 'peça');
        eq(r.linha.ganho, 3, 'ganho');
        return resumo(r);
      }
    },
    {
      name: '10 troca, não pendurada: a torre toma cavalo defendido por peão',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1',
          pvs: [{ lance: 'd1d5', cp: -200, pv: ['d1d5', 'e6d5'] }]
        });
        eq(fato(r, 'peca-pendurada'), null, 'peça pendurada');
        eq(r.linha.ganho, -2, 'ganho');
        return resumo(r);
      }
    },
    {
      name: '11 retomada, não pendurada: o adversário acabou de tomar nessa casa',
      fn: (core) => {
        // Black played Bxd5 (took our knight); exd5 takes back: a trade, even
        // though the bishop on d5 has no defender.
        const r = core.analisar({
          fen: '4k3/5b2/8/3N4/4P3/8/8/4K3 b - - 0 1',
          moves: ['f7d5'],
          pvs: [{ lance: 'e4d5', cp: 0, pv: ['e4d5', 'e8e7'] }]
        });
        eq(fato(r, 'peca-pendurada'), null, 'peça pendurada');
        return resumo(r);
      }
    },
    {
      name: '12 peão toma cavalo defendido: ganha material, mas não é "pendurada"',
      fn: (core) => {
        const r = core.analisar({
          fen: '4k3/8/4p3/3n4/4P3/8/8/4K3 w - - 0 1',
          pvs: [{ lance: 'e4d5', cp: 200, pv: ['e4d5', 'e6d5'] }]
        });
        eq(fato(r, 'peca-pendurada'), null, 'peça pendurada');
        eq(r.linha.ganho, 2, 'ganho');
        return resumo(r);
      }
    },
    {
      name: '13 lance que dá mate: sem garfo nem cravada (o fato é o mate)',
      fn: (core) => {
        // Lichess 0RsFY: Qf2# also "attacks" the king and the d2 knight.
        const r = core.analisar({
          fen: '1k4r1/pp6/3P4/1P2Qp2/8/P2P1Kp1/3N3q/R3R2r b - - 4 33',
          pvs: [{ lance: 'h2f2', mate: 1, pv: ['h2f2'] }]
        });
        eq(fato(r, 'garfo'), null, 'garfo');
        eq(fato(r, 'cravada'), null, 'cravada');
        eq(r.linha.mate, 'b', 'mate na linha');
        return resumo(r);
      }
    },
    {
      name: '14 material na linha: a linha corta no meio da troca e a busca de capturas completa',
      fn: (core) => {
        const l = core.repetirLinha('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', 'w', ['d1d5'], 6);
        eq(l.plies.length, 1, 'meios-lances');
        eq(l.ganho, -2, 'ganho (Txd5 e o peão retoma)');
        const l2 = core.repetirLinha('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', 'w', ['d1d5', 'e6d5', 'e1e2', 'd5d4', 'e2d3', 'd4d3', 'a1a2'], 6);
        eq(l2.plies.length, 5, 'para no lance ilegal (d4-d3 com o rei em d3)');
        return 'ganho ' + l.ganho + ' / ' + l2.ganho;
      }
    },
    {
      name: '15 entrada: pv sem o próprio lance, vez errada, sem linhas',
      fn: (core) => {
        const e = core.lerEntrada({ moves: ['e2e4'], pvs: [{ lance: 'e7e5', cp: 20, pv: ['g1f3'] }] });
        eq(e.cor, 'b', 'cor');
        eq(e.pvs[0].pv.join(' '), 'e7e5 g1f3', 'pv completa');
        eq(e.anterior.san, 'e4', 'lance anterior');
        let erro = '';
        try { core.lerEntrada({ cor: 'w', moves: ['e2e4'], pvs: [] }); } catch (x) { erro = x.message; }
        ok(/vez/.test(erro), 'devia recusar a vez errada');
        eq(core.analisar({ pvs: [] }).fatos.length, 0, 'sem linhas, sem fatos');
        return 'ok';
      }
    },
    {
      name: '16 linha cortada logo depois de uma captura com xeque: quem está em xeque não "fica parado"',
      fn: (core) => {
        // Real game (Lichess, position before puzzle 0MwQw), SF 19 lite line.
        // Rf1 "pins" Bf4 to Qf6, but after gxf4 Nxf4+ Rxf4 Qxf4 the material is
        // even (cp -58). The 6th half-move is ...Nxf4+: White is in check and
        // cannot keep the bishop "for free" (stand pat); Rxf4 Qxf4 must be seen.
        const r = core.analisar({
          fen: 'r7/pp3pk1/2p2qn1/3p2n1/3P1b2/2PQ2P1/PP1N2KP/R3R3 w - - 0 23',
          pvs: [{ lance: 'e1f1', cp: -58, pv: ['e1f1', 'a8h8', 'd3e2', 'f6d6', 'g3f4', 'g6f4', 'f1f4', 'd6f4', 'e2e5', 'f4e5'] }]
        });
        ok(r.linha.ganho < core.CONFIG.ganhoMin, 'ganho devia ficar abaixo de ' + core.CONFIG.ganhoMin + ', veio ' + r.linha.ganho);
        const f = fato(r, 'cravada');
        ok(!f || !f.confirmado, 'a cravada não devia ser confirmada (' + resumo(r) + ')');
        return 'ganho ' + r.linha.ganho + ' | ' + resumo(r);
      }
    },
    {
      name: '17 "cravada" que não prende: o Bc4 "cravado" na dama defendida pela torre; o motivo é o cavalo solto',
      fn: (core) => {
        // Lichess puzzle 08uBQ (CC0), SF 19 lite line. Qxb4+ takes the hanging
        // knight and lines up with Bc4 and Qd4, but Qd4 is guarded by Rd1 and
        // worth no more than the black queen: the bishop is free to move.
        const r = core.analisar({
          fen: '5rk1/4q2p/4pppP/1p1b4/pNrQ1P2/3B2P1/PKP5/3R4 w - - 4 30',
          moves: ['d3c4'],
          pvs: [{ lance: 'e7b4', cp: 474, pv: ['e7b4', 'b2c1', 'b4a3', 'c1b1', 'd5c4', 'd1d3', 'a3b4', 'b1c1', 'b4e7', 'd4d7'] }]
        });
        eq(fato(r, 'cravada'), null, 'cravada');
        const f = fato(r, 'peca-pendurada');
        ok(f && f.confirmado, 'peça pendurada confirmada (' + resumo(r) + ')');
        eq(r.fatos[0].tipo, 'peca-pendurada', 'fato principal');
        return resumo(r);
      }
    }
  ];

  async function run(env) {
    const core = env.core;
    const results = { passed: 0, failed: 0, details: [] };
    for (const sc of scenarios) {
      const t0 = Date.now();
      let good = false, info = '';
      try { info = (await sc.fn(core)) || ''; good = true; } catch (e) { info = (e && e.message) || String(e); }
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

  const api = { run, render, scenarios };
  if (typeof window !== 'undefined') window.ProfessorTest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // -- Node: node dev/professor-test.js ----------------------------------------------
  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const alvo = pathToFileURL(path.join(__dirname, '..', 'src', 'professor', 'analista-core.js')).href;
    import(alvo).then((core) => run({ core })).then((res) => {
      for (const d of res.details) console.log((d.ok ? 'PASSOU ' : 'FALHOU ') + d.name + (d.ok ? '' : '\n       ' + d.info));
      console.log((res.failed ? 'FALHOU ' : 'PASSOU ') + res.passed + '/' + (res.passed + res.failed));
      process.exitCode = res.failed ? 1 : 0;
    }).catch((e) => { console.error(e); process.exitCode = 1; });
  }
})();
