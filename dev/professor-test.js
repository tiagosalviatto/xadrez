(function () {
  // Unit tests of the professor's fact analyzer (src/professor/analista-core.js),
  // plan 5.2 items 1 and 2. Tests 1-17 (P0): the three detectors of the spike +
  // the line. Tests 18-61 (P1): one hand-made position per fact / phrase, the
  // move choice among the MultiPV lines, and the phrase catalog (every phrase
  // with every piece type: no '{', <= 200 chars, articles, SAN in Portuguese,
  // determinism, no repeat of the last phrase), the book key and the time.
  //
  // Hand-written positions, one idea each: a real fork, a fork the engine line
  // does not confirm, a fork whose piece is simply lost, a pin created by the
  // move (by the piece and by an opened line) vs a pin that already existed, a
  // "pin" the pinned piece can break by taking, a hanging piece, a capture that
  // is a trade (defended piece, recapture), the material along the line.
  //
  // Used by dev/professor-test.html (browser) and runnable in node:
  //   node dev/professor-test.js        (exit code 1 if anything fails)
  //   ProfessorTest.run({ core, Chess, aberturas }) -> Promise<{passed, failed, details}>
  // core = the analista-core.js module (import * as core), Chess = chess.js 1.4.0,
  // aberturas = assets/professor/aberturas-v1.json parsed.

  function fato(res, tipo) {
    return res.fatos.find((f) => f.tipo === tipo) || null;
  }
  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || 'valor') + ': esperado ' + JSON.stringify(b) + ', veio ' + JSON.stringify(a));
  }
  function ok(v, msg) {
    if (!v) throw new Error(msg || 'falhou');
  }
  // P1: the phrase catalog key of the hint (texto.id = "key#variant[+complement#variant]").
  function chave(res, k) {
    const c = res.texto && res.texto.id.split('+')[0].split('#')[0];
    if (c !== k) throw new Error('frase: esperado ' + k + ', veio ' + c + ' (' + resumo(res) + ') — ' + (res.texto && res.texto.frase));
  }
  function tem(res, trecho) {
    if (!res.texto.frase.includes(trecho)) throw new Error('a frase devia conter "' + trecho + '": ' + res.texto.frase);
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
    },

    // ===== P1: one hand-made position per fact / phrase (plan 5.2 item 1) =====
    // Checked by the catalog key in texto.id (robust to the seeded variant) and
    // by words the phrase must contain. Helper: dica(core, entrada).
    {
      name: '18 mate em 1: Ta8#, a frase é de mate e o título diz xeque-mate',
      fn: (core) => {
        const r = core.analisar({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', pvs: [{ lance: 'a1a8', mate: 1, pv: ['a1a8'] }] });
        chave(r, 'mate.1');
        eq(r.lance.san, 'Ta8#', 'SAN em português');
        eq(r.texto.titulo, 'Torre para a8, xeque-mate', 'título');
        tem(r, 'Ta8#');
        return r.texto.frase;
      }
    },
    {
      name: '19 mate em 3 pela nota do motor; mate em 1 que não é mate no tabuleiro não vira frase',
      fn: (core) => {
        const r = core.analisar({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', pvs: [{ lance: 'a1a7', mate: 3, pv: ['a1a7'] }] });
        chave(r, 'mate.n');
        tem(r, '3');
        const r2 = core.analisar({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', pvs: [{ lance: 'a1a7', mate: 1, pv: ['a1a7'] }] });
        const f = fato(r2, 'mate');
        ok(f && !f.confirmado, 'mate em 1 sem xeque-mate devia ficar sem confirmação');
        ok(!/^mate/.test(r2.texto.id), 'não pode virar frase de mate: ' + r2.texto.id);
        return r.texto.frase;
      }
    },
    {
      name: '20 mate contra você (resistir): frase honesta, sem complemento',
      fn: (core) => {
        const r = core.analisar({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 b - - 0 1',
          pvs: [{ lance: 'g8f8', mate: -2, pv: ['g8f8'] }, { lance: 'h7h6', mate: -1, pv: ['h7h6'] }] });
        chave(r, 'resistir');
        ok(!r.texto.id.includes('+'), 'sem complemento: ' + r.texto.id);
        return r.texto.frase;
      }
    },
    {
      name: '21 único lance legal (forçado) vence até a peça pendurada',
      fn: (core) => {
        const r = core.analisar({ fen: 'k7/8/8/8/8/8/6q1/7K w - - 1 1', pvs: [{ lance: 'h1g2', cp: 0, pv: ['h1g2'] }] });
        chave(r, 'forcado');
        ok(fato(r, 'peca-pendurada'), 'a dama solta também é fato (' + resumo(r) + ')');
        return r.texto.frase;
      }
    },
    {
      name: '22 defende o mate do corredor: h3 tira a ameaça de Ta1#',
      fn: (core) => {
        const r = core.analisar({ fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', pvs: [{ lance: 'h2h3', cp: -500, pv: ['h2h3'] }] });
        chave(r, 'defende-mate');
        eq(fato(r, 'defende-mate').dados.ameaca, 'Ta1', 'ameaça em SAN pt, sem #');
        return r.texto.frase;
      }
    },
    {
      name: '23 garfo de cavalo em dois bispos: frase com os alvos certos',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/2b3b1/8/8/5N2/8/4K3 w - - 0 1', pvs: [{ lance: 'f3e5', cp: 300, pv: ['f3e5', 'g6f5', 'e5c6'] }] });
        chave(r, 'garfo');
        tem(r, 'bispo');
        return r.texto.frase;
      }
    },
    {
      name: '24 garfo com xeque (Cc7+): rei e torre',
      fn: (core) => {
        const r = core.analisar({ fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', pvs: [{ lance: 'b5c7', cp: 500, pv: ['b5c7', 'e8d7', 'c7a8'] }] });
        chave(r, 'garfo.xeque');
        tem(r, 'a torre');
        eq(r.texto.titulo, 'Cavalo para c7, com xeque', 'título');
        return r.texto.frase;
      }
    },
    {
      name: '25 cravada absoluta (Bb5 no cavalo de c6)',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', pvs: [{ lance: 'f1b5', cp: 300, pv: ['f1b5', 'e8e7', 'b5c6'] }] });
        chave(r, 'cravada.absoluta');
        tem(r, 'o cavalo');
        return r.texto.frase;
      }
    },
    {
      name: '26 cravada relativa: cavalo na frente da torre, gênero da torre certo',
      fn: (core) => {
        const r = core.analisar({ fen: '4r2k/3n4/8/8/8/8/8/K4B2 w - - 0 1', pvs: [{ lance: 'f1b5', cp: 300, pv: ['f1b5', 'h8g8', 'b5d7'] }] });
        chave(r, 'cravada.relativa');
        tem(r, 'torre');
        return r.texto.frase;
      }
    },
    {
      name: '27 peça pendurada: a torre toma o cavalo solto',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', pvs: [{ lance: 'd1d5', cp: 300, pv: ['d1d5', 'e8e7'] }] });
        chave(r, 'pendurada');
        tem(r, 'cavalo');
        eq(r.texto.titulo, 'Torre toma o cavalo em d5', 'título');
        return r.texto.frase;
      }
    },
    {
      name: '28 saída de xeque com o rei',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/8/8/8/r3K3 w - - 0 1', pvs: [{ lance: 'e1e2', cp: -500, pv: ['e1e2'] }] });
        chave(r, 'xeque.rei');
        return r.texto.frase;
      }
    },
    {
      name: '29 saída de xeque bloqueando com o bispo',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/8/8/3B4/r3K3 w - - 0 1', pvs: [{ lance: 'd2c1', cp: -400, pv: ['d2c1'] }] });
        chave(r, 'xeque.bloqueia');
        return r.texto.frase;
      }
    },
    {
      name: '30 saída de xeque tomando a torre que dá xeque (defendida por peão)',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/8/2N2p2/4r3/4K3 w - - 0 1', pvs: [{ lance: 'c3e2', cp: 0, pv: ['c3e2', 'f3e2', 'e1e2'] }] });
        chave(r, 'xeque.toma');
        return r.texto.frase;
      }
    },
    {
      name: '31 salva peça: o cavalo atacado por peão foge',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', pvs: [{ lance: 'e4c3', cp: 0, pv: ['e4c3'] }] });
        chave(r, 'salva.fugiu');
        tem(r, 'cavalo');
        return r.texto.frase;
      }
    },
    {
      name: '32 salva peça tomando o atacante (Txd4 salva o bispo de e3)',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/3p4/4B3/8/3RK3 w - - 0 1', pvs: [{ lance: 'd1d4', cp: 100, pv: ['d1d4'] }] });
        chave(r, 'salva.tomou');
        tem(r, 'bispo');
        return r.texto.frase;
      }
    },
    {
      name: '33 salva peça fugindo e tomando (Cxf6+)',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/5p2/3p4/4N3/8/8/4K3 w - - 0 1', pvs: [{ lance: 'e4f6', cp: 100, pv: ['e4f6', 'e8e7'] }] });
        chave(r, 'salva.fugiu.toma');
        tem(r, 'o peão');
        return r.texto.frase;
      }
    },
    {
      name: '34 xeque que só adia: Bxf7+ não "salva" o bispo que ficou (sem salva-peça)',
      fn: (core) => {
        // White Bg5 attacked by the black queen; Bc4xf7+ gives check. Not a save.
        const r = core.analisar({ fen: 'r1bqk2r/ppp2ppp/2n5/6B1/2B5/8/PPP2PPP/RN1QK2R w KQkq - 0 1',
          pvs: [{ lance: 'c4f7', cp: 50, pv: ['c4f7', 'e8f8'] }] });
        const f = fato(r, 'salva-peca');
        ok(!f, 'xeque não salva o bispo de g5 (' + resumo(r) + ')');
        return resumo(r);
      }
    },
    {
      name: '35 promoção: e8=D, título e artigo da dama',
      fn: (core) => {
        const r = core.analisar({ fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', pvs: [{ lance: 'e7e8q', cp: 900, pv: ['e7e8q'] }] });
        chave(r, 'promocao');
        eq(r.lance.san, 'e8=D', 'SAN pt');
        eq(r.texto.titulo, 'Promoção a dama em e8', 'título');
        tem(r, 'uma dama');
        return r.texto.frase;
      }
    },
    {
      name: '36 peão passado à 7ª fileira',
      fn: (core) => {
        const r = core.analisar({ fen: '8/8/2P5/8/8/8/k7/4K3 w - - 0 1', pvs: [{ lance: 'c6c7', cp: 800, pv: ['c6c7'] }] });
        chave(r, 'passado');
        return r.texto.frase;
      }
    },
    {
      name: '37 troca a favor: bispo toma torre defendida',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/2p5/3r4/8/8/6B1/4K3 w - - 0 1', pvs: [{ lance: 'g2d5', cp: 200, pv: ['g2d5', 'c6d5'] }] });
        chave(r, 'ganha');
        tem(r, 'torre');
        return r.texto.frase;
      }
    },
    {
      name: '38 retomada com histórico: Bxd5 exd5 completa a troca (não é "peça grátis")',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/5b2/8/3N4/4P3/8/8/4K3 b - - 0 1', moves: ['f7d5'], pvs: [{ lance: 'e4d5', cp: 0, pv: ['e4d5', 'e8e7'] }] });
        chave(r, 'retomada');
        tem(r, 'd5');
        return r.texto.frase;
      }
    },
    {
      name: '39 sem histórico (bancada): captura que iguala o material é tratada como retomada',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/p7/8/3b4/4P3/8/8/4K3 w - - 0 1', pvs: [{ lance: 'e4d5', cp: 0, pv: ['e4d5', 'e8e7'] }] });
        chave(r, 'retomada.provavel');
        eq(fato(r, 'peca-pendurada'), null, 'peça pendurada');
        return r.texto.frase;
      }
    },
    {
      name: '40 ganha um peão solto',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1', pvs: [{ lance: 'd1d5', cp: 100, pv: ['d1d5', 'e8e7'] }] });
        chave(r, 'ganha-peao');
        return r.texto.frase;
      }
    },
    {
      name: '41 combinação sem detector próprio (espeto): "sequência que ganha material"',
      fn: (core) => {
        const r = core.analisar({ fen: '2k4q/8/8/8/8/8/R7/4K3 w - - 0 1', pvs: [{ lance: 'a2a8', cp: 800, pv: ['a2a8', 'c8d7', 'a8h8'] }] });
        chave(r, 'ganha-material');
        return r.texto.frase;
      }
    },
    {
      name: '42 roque pequeno em posição normal; com placar desequilibrado o princípio cede',
      fn: (core) => {
        const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
        const r = core.analisar({ fen, pvs: [{ lance: 'e1g1', cp: 20, pv: ['e1g1'] }] });
        chave(r, 'roque');
        eq(r.lance.san, 'O-O', 'SAN');
        eq(r.texto.titulo, 'Roque pequeno', 'título');
        const r2 = core.analisar({ fen, pvs: [{ lance: 'e1g1', cp: 500, pv: ['e1g1'] }] });
        chave(r2, 'generico');
        return r.texto.frase + ' | +5: ' + r2.texto.id;
      }
    },
    {
      name: '43 desenvolvimento (1.e4 e5 2.Cf3) + nome da abertura como complemento',
      fn: (core) => {
        const r = core.analisar({ moves: ['e2e4', 'e7e5'], pvs: [{ lance: 'g1f3', cp: 30, pv: ['g1f3', 'b8c6'] }] });
        chave(r, 'desenvolvimento');
        ok(r.texto.id.includes('+c.abertura'), 'complemento de abertura: ' + r.texto.id);
        return r.texto.frase;
      }
    },
    {
      name: '44 centro: 1.e4 ocupa o centro',
      fn: (core) => {
        const r = core.analisar({ moves: [], pvs: [{ lance: 'e2e4', cp: 30, pv: ['e2e4'] }] });
        chave(r, 'centro.ocupa');
        return r.texto.frase;
      }
    },
    {
      name: '45 peão ataca peça: 1.e4 Cf6 2.e5 expulsa o cavalo',
      fn: (core) => {
        const r = core.analisar({ moves: ['e2e4', 'g8f6'], pvs: [{ lance: 'e4e5', cp: 40, pv: ['e4e5', 'f6d5'] }] });
        chave(r, 'ataque-peao');
        tem(r, 'cavalo');
        return r.texto.frase;
      }
    },
    {
      name: '46 abertura: 1.e4 c5 2.c3 é teoria da Siciliana (Alapin)',
      fn: (core) => {
        const r = core.analisar({ moves: ['e2e4', 'c7c5'], pvs: [{ lance: 'c2c3', cp: 20, pv: ['c2c3'] }] });
        chave(r, 'abertura.livro');
        tem(r, 'Siciliana');
        tem(r, 'na Defesa Siciliana');
        return r.texto.frase;
      }
    },
    {
      name: '47 sai do livro: o 1º lance fora da teoria diz o nome da abertura',
      fn: (core) => {
        const r = core.analisar({ moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'],
          pvs: [{ lance: 'h2h4', cp: 0, pv: ['h2h4'] }] });
        const f = fato(r, 'abertura');
        ok(f && f.dados.modo === 'saiu', 'abertura/saiu (' + resumo(r) + ')');
        ok(/Najdorf|Siciliana/.test(r.texto.frase), 'nome na frase: ' + r.texto.frase);
        return r.texto.frase;
      }
    },
    {
      name: '48 troca igual sem vantagem; com material a mais vira "simplificar"; peões',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/2p5/3b4/8/8/6B1/4K3 w - - 0 1', pvs: [{ lance: 'g2d5', cp: 0, pv: ['g2d5', 'c6d5'] }] });
        chave(r, 'troca.igual');
        const r2 = core.analisar({ fen: '4k3/8/2p5/3b4/8/8/6B1/R3K3 w - - 0 1', pvs: [{ lance: 'g2d5', cp: 500, pv: ['g2d5', 'c6d5'] }] });
        chave(r2, 'troca.simplifica');
        const r3 = core.analisar({ fen: '4k3/8/2p5/3p4/4P3/8/8/4K3 w - - 1 1', pvs: [{ lance: 'e4d5', cp: 0, pv: ['e4d5', 'c6d5'] }] });
        chave(r3, 'troca.peoes');
        return r.texto.frase + ' | ' + r2.texto.frase;
      }
    },
    {
      name: '49 genérico (lance tranquilo) e genérico de captura',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', pvs: [{ lance: 'e1d2', cp: 0, pv: ['e1d2'] }] });
        chave(r, 'generico');
        eq(r.texto.titulo, 'Rei para d2', 'título');
        const r2 = core.analisar({ fen: '4k3/8/2p5/3p4/8/8/8/3RK3 w - - 0 1', pvs: [{ lance: 'd1d5', cp: -300, pv: ['d1d5', 'c6d5'] }] });
        chave(r2, 'generico.captura');
        return r.texto.frase + ' | ' + r2.texto.frase;
      }
    },
    {
      name: '50 lance preciso: sem fato concreto e os outros perdem >= 150 cp',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
          pvs: [{ lance: 'e1d2', cp: 0, pv: ['e1d2'] }, { lance: 'e1f2', cp: -200, pv: ['e1f2'] }] });
        chave(r, 'preciso');
        return r.texto.frase;
      }
    },
    {
      name: '51 desfaz a cravada: Bd2 tapa a linha do Bb4 sobre o Cc3',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/8/1b6/2N5/1P6/2B1K3 w - - 1 1', pvs: [{ lance: 'c1d2', cp: 0, pv: ['c1d2'] }] });
        chave(r, 'desfaz-cravada');
        tem(r, 'cavalo');
        return r.texto.frase;
      }
    },
    {
      name: '52 complementos: único lance (>= 150 cp) e alternativas (<= 30 cp)',
      fn: (core) => {
        const r = core.analisar({ fen: '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1',
          pvs: [{ lance: 'e4c3', cp: 0, pv: ['e4c3'] }, { lance: 'e1d1', cp: -300, pv: ['e1d1'] }] });
        chave(r, 'salva.fugiu');
        ok(r.texto.id.includes('+c.unico'), 'complemento único: ' + r.texto.id);
        const r2 = core.analisar({ moves: ['e2e4', 'e7e5'],
          pvs: [{ lance: 'g1f3', cp: 30, pv: ['g1f3'] }, { lance: 'b1c3', cp: 25, pv: ['b1c3'] }] });
        // the opening complement comes before 'alternativas' when both apply
        ok(/\+c\.(abertura|alternativas)/.test(r2.texto.id), 'complemento: ' + r2.texto.id);
        const r3 = core.analisar({ fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
          pvs: [{ lance: 'e1d2', cp: 0, pv: ['e1d2'] }, { lance: 'e1f2', cp: -10, pv: ['e1f2'] }] });
        ok(r3.texto.id.includes('+c.alternativas') && r3.texto.frase.includes('Rf2'), 'alternativas com Rf2: ' + r3.texto.frase);
        return r.texto.frase + ' | ' + r3.texto.frase;
      }
    },

    // ===== Move choice (decided by Tiago: 1 move per hint, MultiPV only inside) =====
    {
      name: '53 escolha: troca um lance tranquilo por um desenvolvimento a 20 cp; não troca a 40 cp',
      fn: (core) => {
        const base = { moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] };
        const r = core.analisar(Object.assign({}, base, { pvs: [{ lance: 'h2h3', cp: 30, pv: ['h2h3'] }, { lance: 'f1c4', cp: 10, pv: ['f1c4'] }] }));
        eq(r.lance.uci, 'f1c4', 'lance escolhido');
        eq(r.escolha.trocou, true, 'trocou');
        eq(r.escolha.perdaCp, 20, 'perda em cp');
        const r2 = core.analisar(Object.assign({}, base, { pvs: [{ lance: 'h2h3', cp: 30, pv: ['h2h3'] }, { lance: 'f1c4', cp: -10, pv: ['f1c4'] }] }));
        eq(r2.lance.uci, 'h2h3', 'fora da janela de 30 cp fica o 1º');
        return r.texto.titulo + ' | ' + r2.texto.titulo;
      }
    },
    {
      name: '54 escolha: nunca troca mate por não-mate; nunca troca por fato "fraco" (troca igual)',
      fn: (core) => {
        const r = core.analisar({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
          pvs: [{ lance: 'a1a8', mate: 1, pv: ['a1a8'] }, { lance: 'a1a7', cp: 9990, pv: ['a1a7'] }] });
        eq(r.lance.uci, 'a1a8', 'mate');
        const r2 = core.analisar({ fen: '4k3/8/2p5/3b4/8/8/6B1/4K3 w - - 0 1',
          pvs: [{ lance: 'e1d2', cp: 10, pv: ['e1d2'] }, { lance: 'g2d5', cp: 5, pv: ['g2d5', 'c6d5'] }] });
        eq(r2.lance.uci, 'e1d2', 'troca igual não justifica trocar o lance');
        return 'ok';
      }
    },
    {
      name: '55 entrada: lance repetido no MultiPV é ignorado; o ply não muda nada (a posição vem dos lances)',
      fn: (core) => {
        const e = core.lerEntrada({ moves: ['e2e4'], pvs: [{ lance: 'e7e5', cp: 20 }, { lance: 'e7e5', cp: 10 }, { lance: 'c7c5', cp: 15 }] });
        eq(e.pvs.map((p) => p.lance).join(' '), 'e7e5 c7c5', 'pvs sem repetição');
        const r = core.analisar({ moves: ['e2e4'], ply: 7, pvs: [{ lance: 'e7e5', cp: 20, pv: ['e7e5'] }] });
        eq(r.lance.san, 'e5', 'ply ignorado');
        return 'ok';
      }
    },

    // ===== Phrases (plan 5.2 item 2) =====
    {
      name: '56 SAN em português e lance por extenso (mesmas palavras do "último lance" do Palco)',
      fn: (core) => {
        const casos = [['Nf3', 'Cf3'], ['Qxh7#', 'Dxh7#'], ['e8=Q+', 'e8=D+'], ['O-O', 'O-O'], ['O-O-O', 'O-O-O'],
          ['Kxe2', 'Rxe2'], ['Rad1', 'Tad1'], ['Bb5+', 'Bb5+'], ['exd8=N', 'exd8=C'], ['Nbd7', 'Cbd7']];
        for (const [en, pt] of casos) eq(core.sanPt(en), pt, en);
        const m = (o) => Object.assign({ flags: 'n', san: 'x' }, o);
        eq(core.lanceExtenso(m({ piece: 'n', to: 'f3', san: 'Nf3' })), 'Cavalo para f3', 'normal');
        eq(core.lanceExtenso(m({ piece: 'b', to: 'e4', captured: 'r', flags: 'c', san: 'Bxe4' })), 'Bispo toma a torre em e4', 'captura');
        eq(core.lanceExtenso(m({ piece: 'p', to: 'd6', captured: 'p', flags: 'e', san: 'exd6' })), 'Peão toma o peão en passant em d6', 'en passant');
        eq(core.lanceExtenso(m({ piece: 'k', to: 'c1', flags: 'q', san: 'O-O-O' })), 'Roque grande', 'roque');
        eq(core.lanceExtenso(m({ piece: 'q', to: 'h7', captured: 'p', flags: 'c', san: 'Qxh7#' })), 'Dama toma o peão em h7, xeque-mate', 'mate');
        return 'ok';
      }
    },
    {
      name: '57 catálogo: >= 3 variantes por frase, >= 40 no total, só placeholders conhecidos, nada de nome de jogador',
      fn: (core) => {
        let total = 0;
        const conhecidos = /^(lance|lance2|casa|de|n|ameaca|casa_ameaca|cor_adv|alvos|os_dois|casa1|casa2|casa_alvo|casa_p1|lado|passos|v_alvo|v_peca|abertura|na_abertura|da_abertura|a_abertura|(o|O|um|seu|Seu|do|no|pelo|nome|Nome)_(peca|alvo|alvo1|alvo2|p1|p2|atacante|promo)|g_(peca|alvo|alvo1|alvo2|p1|p2|atacante|promo|abertura)\|[^|]*\|[^}]*)$/;
        for (const [k, lista] of Object.entries(core.FRASES)) {
          ok(lista.length >= 3, k + ' tem ' + lista.length + ' variantes');
          total += lista.length;
          for (const t of lista) {
            for (const ph of t.match(/\{[^}]*\}/g) || []) ok(conhecidos.test(ph.slice(1, -1)), 'placeholder desconhecido ' + ph + ' em ' + k);
            ok(!/\b(do|da) \{(nome|jogador)/.test(t), 'nome de jogador com artigo em ' + k);
          }
        }
        ok(total >= 40, 'total ' + total);
        return total + ' frases em ' + Object.keys(core.FRASES).length + ' chaves';
      }
    },
    {
      name: '58 toda frase com todo tipo de peça: sem "{", <= 200, artigos e concordância certos',
      fn: (core) => {
        const tipos = ['p', 'n', 'b', 'r', 'q'];
        const nomeLongo = 'Defesa Siciliana: Variante Najdorf, Ataque Ingl'; // 48 chars (the cap)
        let n = 0;
        for (const [k, lista] of Object.entries(core.FRASES)) {
          for (const t of lista) {
            for (const a of tipos) for (const b of tipos) {
              const v = {
                lance: 'Dxh7#', lance2: 'Cxe5+', casa: 'h7', de: 'g6', n: 3, ameaca: 'Dxh2', casa_ameaca: 'h2',
                cor_adv: 'as pretas', alvos: 'a torre e a dama', os_dois: 'os dois', casa1: 'a8', casa2: 'd8',
                casa_alvo: 'a8', casa_p1: 'c6', lado: 'pequeno', passos: 'dois passos', v_alvo: 9, v_peca: 5,
                abertura: nomeLongo, na_abertura: 'na ' + nomeLongo, da_abertura: 'da ' + nomeLongo, a_abertura: 'a ' + nomeLongo,
                __p: { peca: a, alvo: b, alvo1: a, alvo2: b, p1: a, p2: b, atacante: b, promo: b }, __g: { abertura: 'f' }
              };
              const txt = core.preencher(t, v);
              n++;
              ok(!txt.includes('{') && !txt.includes('}'), 'sobrou chave em ' + k + ': ' + txt);
              ok(txt.length <= 200, k + ' com ' + txt.length + ' caracteres: ' + txt);
              ok(!/\b(o|do|no|pelo|um|seu) (torre|dama)\b/.test(txt), 'artigo masculino com peça feminina: ' + txt);
              ok(!/\b(a|da|na|pela|uma|sua) (peão|cavalo|bispo|rei)\b/.test(txt), 'artigo feminino com peça masculina: ' + txt);
              ok(!/\bpor (o|a) /.test(txt), '"por o/por a" em vez de pelo/pela: ' + txt);
            }
          }
        }
        // gender agreement checked on one phrase per gender
        const fem = core.preencher('{O_alvo} ficou {g_alvo|solto|solta}: {um_alvo} {g_alvo|inteiro|inteira}.', { __p: { alvo: 'r' } });
        eq(fem, 'A torre ficou solta: uma torre inteira.', 'feminino');
        const masc = core.preencher('{O_alvo} ficou {g_alvo|solto|solta}: {um_alvo} {g_alvo|inteiro|inteira}.', { __p: { alvo: 'n' } });
        eq(masc, 'O cavalo ficou solto: um cavalo inteiro.', 'masculino');
        return n + ' frases renderizadas';
      }
    },
    {
      name: '59 determinismo: mesma posição, mesma frase; com ultimaFrase, outra variante',
      fn: (core) => {
        const e = { fen: '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', pvs: [{ lance: 'e4c3', cp: 0, pv: ['e4c3'] }] };
        const a = core.analisar(e), b = core.analisar(e);
        eq(a.texto.frase, b.texto.frase, 'mesma frase');
        const c = core.analisar(Object.assign({}, e, { ultimaFrase: a.texto.frase }));
        ok(c.texto.id !== a.texto.id, 'devia trocar a variante: ' + a.texto.id + ' / ' + c.texto.id);
        const d = core.analisar(Object.assign({}, e, { ultimaFrase: a.texto.id }));
        ok(d.texto.id !== a.texto.id, 'ultimaFrase pelo id também troca');
        return a.texto.id + ' -> ' + c.texto.id;
      }
    },
    {
      name: '60 chave do livro: en passant só quando a captura é legal (mesma função do tool)',
      fn: (core, env) => {
        const g = new env.Chess();
        for (const u of ['e2e4']) core.jogarUci(g, u);
        eq(core.epd(g), 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', '1.e4 sem en passant');
        const h = new env.Chess();
        for (const u of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) core.jogarUci(h, u);
        ok(core.epd(h).endsWith(' d6'), 'en passant legal aparece: ' + core.epd(h));
        return core.epd(h);
      }
    },
    {
      name: '61 tempo: cada dica destes testes abaixo de 150 ms no pior caso (Node: tempo de CPU; navegador: o menor de 5)',
      fn: (core) => {
        const casos = [
          { fen: 'r7/pp3pk1/2p2qn1/3p2n1/3P1b2/2PQ2P1/PP1N2KP/R3R3 w - - 0 23',
            pvs: [{ lance: 'e1f1', cp: -58, pv: ['e1f1', 'a8h8', 'd3e2', 'f6d6', 'g3f4', 'g6f4', 'f1f4', 'd6f4', 'e2e5', 'f4e5'] }] },
          { fen: '5rk1/4q2p/4pppP/1p1b4/pNrQ1P2/3B2P1/PKP5/3R4 w - - 4 30', moves: ['d3c4'],
            pvs: [{ lance: 'e7b4', cp: 474, pv: ['e7b4', 'b2c1', 'b4a3', 'c1b1', 'd5c4', 'd1d3', 'a3b4', 'b1c1', 'b4e7', 'd4d7'] }] }
        ];
        // The wall clock failed under a loaded PC (other jobs at 100 % CPU:
        // 415-762 ms of clock for ~18 ms of CPU). In Node the CPU time of the
        // process; in the page the best of 5 runs (a load spike hits one run,
        // not all five).
        const cpu = typeof process !== 'undefined' && process && typeof process.cpuUsage === 'function';
        const agora = () => (cpu ? (() => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; })() : (typeof performance !== 'undefined' ? performance : Date).now());
        let max = 0;
        for (const c of casos) {
          let melhor = Infinity;
          for (let k = 0; k < 5; k++) {
            const t0 = agora();
            core.analisar(c);
            melhor = Math.min(melhor, agora() - t0);
          }
          max = Math.max(max, melhor);
        }
        ok(max < 150, 'pior caso ' + max.toFixed(1) + ' ms');
        return 'pior ' + max.toFixed(1) + ' ms (' + (cpu ? 'CPU' : 'relógio, menor de 5') + ')';
      }
    },
    // -- Correções da revisão de conteúdo (tarefa D) ----------------------------------
    {
      name: '62 "único lance" não é dito quando o 2º ainda ganha com folga (mate em 5 contra +16,9)',
      fn: (core) => {
        const r = core.analisar({ fen: 'r3k3/pp2n3/6n1/4p3/7P/P2q4/KPR3P1/8 b q - 5 33',
          pvs: [{ lance: 'd3c2', mate: 5, pv: ['d3c2', 'a3a4', 'c2a4', 'a2b1', 'a8d8', 'b2b4'] },
            { lance: 'e5e4', cp: 1693, pv: ['e5e4', 'c2c3', 'd3d5', 'a2a1', 'a8d8', 'g2g3'] },
            { lance: 'a8d8', cp: 1699, pv: ['a8d8', 'c2c1', 'g6f4', 'h4h5', 'd3d2', 'c1f1'] }] });
        ok(!r.fatos.some((f) => f.tipo === 'unico-lance'), 'unico-lance não devia existir: ' + JSON.stringify(r.fatos.map((f) => f.tipo)));
        ok(!/alternativa|único|preciso|margem|perde muito/.test(r.texto.frase), r.texto.frase);
        ok(/mate/.test(r.texto.frase), 'a frase continua sendo a do mate: ' + r.texto.frase);
        return r.texto.frase;
      }
    },
    {
      name: '63 posição perdida: "preciso/único" some (−14,6 contra −17,0), mas fica quando só ele escapa do mate',
      fn: (core) => {
        const a = core.analisar({ fen: 'r3k1n1/ppR5/6n1/4p1B1/3q3P/PK6/1P1b2P1/8 w q - 5 30',
          pvs: [{ lance: 'b3a2', cp: -1459, pv: ['b3a2', 'd4d5', 'a2a1', 'd2g5', 'h4g5', 'g8e7'] },
            { lance: 'g5d2', cp: -1704, pv: ['g5d2', 'd4b6', 'b3a2', 'b6c7', 'd2g5', 'a8c8'] },
            { lance: 'b3c2', cp: -1878, pv: ['b3c2', 'd2g5', 'h4g5', 'g8e7', 'c2b1', 'a8d8'] }] });
        ok(!a.fatos.some((f) => f.tipo === 'unico-lance'), 'perdida: sem unico-lance');
        ok(!/preciso|único|margem/.test(a.texto.frase), a.texto.frase);
        const b = core.analisar({ fen: 'r3k3/pp2n3/6n1/4p3/7P/PK1q4/1PR3P1/8 w q - 4 33',
          pvs: [{ lance: 'c2c3', cp: -2009, pv: ['c2c3', 'd3d5', 'b3c2', 'a8d8', 'c2b1', 'd5e4'] },
            { lance: 'b3a2', mate: -5, pv: ['b3a2', 'd3c2', 'a3a4', 'c2a4', 'a2b1', 'a8d8'] },
            { lance: 'b3a4', mate: -3, pv: ['b3a4', 'd3c2', 'b2b3', 'a7a5', 'h4h5', 'c2c6'] }] });
        ok(b.fatos.some((f) => f.tipo === 'unico-lance' && f.confirmado), 'só ele escapa do mate: unico-lance fica');
        return a.texto.frase + ' || ' + b.texto.frase;
      }
    },
    {
      name: '64 a dama adversária toma um peão defendido: tomar a dama é ganho, não "retomada"',
      fn: (core) => {
        const r = core.analisar({ fen: 'rnbqkb1r/ppp2ppp/5n2/3p4/8/2N5/PPPQ1PPP/R1B1KBNR w KQkq - 0 5', moves: ['d2d5'],
          pvs: [{ lance: 'f6d5', cp: 699, pv: ['f6d5', 'c3d5', 'd8d5', 'g1f3', 'b8c6', 'f1e2'] },
            { lance: 'd8d5', cp: 417, pv: ['d8d5', 'c3d5', 'f6d5', 'g1f3'] }] });
        eq(r.lance.uci, 'f6d5', 'lance');
        ok(!r.fatos.some((f) => f.tipo === 'retomada'), 'não é retomada: ' + JSON.stringify(r.fatos.map((f) => f.tipo)));
        ok(!/completa a troca|retoma|toma de volta|devolve/.test(r.texto.frase), r.texto.frase);
        ok(/dama/.test(r.texto.frase), 'a frase fala da dama: ' + r.texto.frase);
        // a real recapture (same value) still is one: 1.e4 d5 2.exd5 Dxd5
        const t = core.analisar({ moves: ['e2e4', 'd7d5', 'e4d5'], pvs: [{ lance: 'd8d5', cp: 0, pv: ['d8d5', 'b1c3', 'd5a5'] }] });
        ok(t.fatos.some((f) => f.tipo === 'retomada' && f.confirmado), 'Dxd5 depois de exd5 continua retomada: ' + JSON.stringify(t.fatos.map((f) => f.tipo)));
        return r.texto.frase;
      }
    },
    {
      name: '65 "alternativas" nunca ao lado de um mate nem numa posição perdida',
      fn: (core) => {
        const m = core.analisar({ fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
          pvs: [{ lance: 'd1d8', mate: 1, pv: ['d1d8'] }, { lance: 'd1d7', mate: 4, pv: ['d1d7', 'h7h6'] }] });
        eq(m.lance.uci, 'd1d8', 'o mate em 1');
        ok(!m.fatos.some((f) => f.tipo === 'alternativas'), 'mate: sem alternativas');
        ok(!/também|quase o mesmo|outras boas/.test(m.texto.frase), m.texto.frase);
        const p = core.analisar({ fen: 'r3k1n1/ppp5/6n1/4p1B1/1b5P/P7/1PK2qP1/R7 w q - 0 25',
          pvs: [{ lance: 'c2d1', cp: -1903, pv: ['c2d1', 'f2f1', 'd1c2', 'f1c4', 'c2d1', 'c4d3'] },
            { lance: 'c2d3', cp: -1906, pv: ['c2d3', 'f2d4', 'd3e2', 'd4b2', 'e2f3', 'b2a1'] },
            { lance: 'c2c1', cp: -1906, pv: ['c2c1', 'f2e1', 'c1c2', 'e1a1', 'a3b4', 'a1a4'] }] });
        ok(!p.fatos.some((f) => f.tipo === 'alternativas'), 'perdida: sem alternativas');
        ok(!/também|quase o mesmo|outras boas|melhor casa/.test(p.texto.frase), p.texto.frase);
        return m.texto.frase + ' || ' + p.texto.frase;
      }
    },
    {
      name: '66 troca de linha: nunca por uma linha mais rasa nem aproximada (notas não comparáveis)',
      fn: (core) => {
        const L = (lance, cp, prof, ap) => Object.assign({ lance, cp, pv: [lance], prof }, ap ? { aproximado: true } : {});
        eq(JSON.stringify(core.candidatos([L('a', 30, 14), L('b', 20, 14), L('c', 25, 14)])), JSON.stringify([0, 1, 2]), 'mesma profundidade');
        eq(JSON.stringify(core.candidatos([L('a', 30, 14), L('b', 20, 13), L('c', 25, 14)])), JSON.stringify([0, 2]), 'a 2ª é mais rasa');
        eq(JSON.stringify(core.candidatos([L('a', 30, 14), L('b', 20, 14, true)])), JSON.stringify([0]), 'a 2ª é aproximada');
        eq(JSON.stringify(core.candidatos([L('a', 30, 14, true), L('b', 20, 14)])), JSON.stringify([0]), 'a 1ª é aproximada: fica a do motor');
        eq(JSON.stringify(core.candidatos([{ lance: 'a', cp: 30, pv: ['a'] }, { lance: 'b', cp: 20, pv: ['b'] }])), JSON.stringify([0, 1]), 'sem profundidade (bancadas): como antes');
        return 'ok';
      }
    },
    {
      name: '67 nome de abertura: variante que ficou em inglês mostra só a família',
      fn: (core) => {
        eq(core.nomeCurto("Defesa Francesa: Queen's Knight"), 'Defesa Francesa');
        eq(core.nomeCurto('Abertura Inglesa: Defesa Agincourt, Neo-Catalan Declined'), 'Abertura Inglesa');
        eq(core.nomeCurto('Defesa Siciliana: Variante Najdorf'), 'Defesa Siciliana: Variante Najdorf');
        return 'ok';
      }
    }
  ];

  async function run(env) {
    const core = env.core;
    // The opening book (assets/professor/aberturas-v1.json), already parsed:
    // the page fetches it, the Node runner reads it from disk.
    if (env.aberturas) core.carregarAberturas(env.aberturas);
    const results = { passed: 0, failed: 0, details: [] };
    for (const sc of scenarios) {
      const t0 = Date.now();
      let good = false, info = '';
      try { info = (await sc.fn(core, env)) || ''; good = true; } catch (e) { info = (e && e.message) || String(e); }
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
    const fs = require('node:fs');
    const alvo = pathToFileURL(path.join(__dirname, '..', 'src', 'professor', 'analista-core.js')).href;
    const xadrez = pathToFileURL(path.join(__dirname, '..', 'vendor', 'chess-1.4.0.js')).href;
    const aberturas = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'professor', 'aberturas-v1.json'), 'utf8'));
    Promise.all([import(alvo), import(xadrez)]).then(([core, cj]) => run({ core, Chess: cj.Chess, aberturas })).then((res) => {
      for (const d of res.details) console.log((d.ok ? 'PASSOU ' : 'FALHOU ') + d.name + (d.ok ? '' : '\n       ' + d.info));
      console.log((res.failed ? 'FALHOU ' : 'PASSOU ') + res.passed + '/' + (res.passed + res.failed));
      process.exitCode = res.failed ? 1 : 0;
    }).catch((e) => { console.error(e); process.exitCode = 1; });
  }
})();
