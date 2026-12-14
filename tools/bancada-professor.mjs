// bancada-professor.mjs — bench of the professor's tactic detectors (plan 5.1).
//
// Runs in Node, no browser. Three commands:
//
//   node tools/bancada-professor.mjs montar --csv <lichess puzzles .csv> --calmas <calm.json>
//       Builds dev/professor-puzzles.json (CC0): per detector 150 puzzles WITH
//       the theme + 300 WITHOUT (other themes + the 30 calm positions of the
//       engine bench), rating 800-2200, fixed seed, no duplicates.
//
//   node tools/bancada-professor.mjs motor --motor <stockfish-19-lite-single.js> [--amostra N]
//       Runs Stockfish 19 lite (the npm build runs in Node with its .wasm next
//       to it) on the positions, MultiPV 3 + "go nodes 250000", and stores the
//       real lines in dev/professor-puzzles.json (field "sf").
//
//   node tools/bancada-professor.mjs [--revisar <detector>] [--n 20] [--rodada solucao|sf]
//       The bench itself. Round 1 ("solucao"): the engine move = 1st move of
//       the puzzle solution, pv = the rest of the solution. Round 2 ("sf"): the
//       real lines of SF 19 lite stored by "motor". Prints per detector:
//       precision (flagged and the puzzle has the theme / flagged), coverage
//       (flagged with theme / 150) and the number flagged.
//       --revisar prints a fixed-seed sample of n "false positives" (flagged,
//       but the puzzle lacks the Lichess theme) for the manual review;
//       --escopo todas takes them from all ~1000 positions, not only the
//       detector's 150 + 300.
//       Round 3 (needs "motor"): the 2nd and 3rd MultiPV lines, mostly worse
//       moves: how often the geometry is there and how often the line confirms.
//       Round 4 (P1, needs "motor"): the whole hint, as the game gets it
//       (analisar() without indice: move choice + phrase). How often the
//       chosen move is not the engine's 1st, the cp it costs, whether the hint
//       still plays the puzzle solution, the main phrase per kind, the phrase
//       checks (no '{', <= 200 chars) and the time per hint.
//
// Lichess puzzle format (careful): FEN is the position BEFORE the opponent's
// move; the 1st move of "Moves" is the opponent's, the solution starts at the 2nd.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARQ = path.join(RAIZ, 'dev', 'professor-puzzles.json');
const core = await import(pathToFileURL(path.join(RAIZ, 'src', 'professor', 'analista-core.js')).href);
const { Chess } = await import(pathToFileURL(path.join(RAIZ, 'vendor', 'chess-1.4.0.js')).href);

// Detector -> Lichess theme.
const TEMAS = { garfo: 'fork', 'peca-pendurada': 'hangingPiece', cravada: 'pin' };
const DETECTORES = Object.keys(TEMAS);

// -- Command line -------------------------------------------------------------------
const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'bancada';
const arg = (nome, padrao) => {
  const i = argv.indexOf('--' + nome);
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : padrao;
};

// -- Seeded random (mulberry32), same as dev/match-test.js -----------------------------
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function embaralhar(lista, rnd) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista;
}

// ======================================================================================
// montar: build dev/professor-puzzles.json
// ======================================================================================
function montar() {
  const csv = arg('csv');
  const calmasArq = arg('calmas');
  if (!csv || !calmasArq) throw new Error('uso: montar --csv <puzzles.csv> --calmas <calm.json>');
  const SEMENTE = 20261214;
  const rnd = seeded(SEMENTE);
  const POR_TEMA = 150, SEM_POR_DETECTOR = 300, TOTAL = 1000;

  const linhas = fs.readFileSync(csv, 'utf8').split('\n').slice(1).filter(Boolean);
  let todos = linhas.map((l) => {
    const c = l.split(',');
    return {
      id: c[0], fen: c[1], moves: c[2].split(' '), rating: +c[3], rd: +c[4], pop: +c[5],
      jogadas: +c[6], temas: c[7].split(' '), url: c[8]
    };
  });
  const brutos = todos.length;
  // Same quality filter as the engine bench (bench/prep.mjs) + the 800-2200 band.
  todos = todos.filter((r) => r.rating >= 800 && r.rating < 2200 && r.rd <= 90 && r.pop >= 85 && r.jogadas >= 300);
  embaralhar(todos, rnd);

  const usados = new Set();
  const fens = new Set();
  const posicoes = [];
  // Lichess FEN is before the opponent's move: play it to get the position we analyze.
  function aceitar(r, grupo) {
    if (usados.has(r.id)) return false;
    const ch = new Chess(r.fen);
    const m = core.jogarUci(ch, r.moves[0]);
    if (!m) return false;
    const fen = ch.fen();
    const chave = fen.split(' ').slice(0, 4).join(' ');
    if (fens.has(chave)) return false;
    // the whole solution must be legal
    const teste = new Chess(fen);
    for (const u of r.moves.slice(1)) if (!core.jogarUci(teste, u)) return false;
    usados.add(r.id);
    fens.add(chave);
    posicoes.push({
      id: r.id, grupo, rating: r.rating, temas: r.temas,
      fenPuzzle: r.fen, lanceAdv: r.moves[0], fen, solucao: r.moves.slice(1), url: r.url
    });
    return true;
  }
  for (const tema of Object.values(TEMAS)) {
    let n = 0;
    for (const r of todos) { if (n >= POR_TEMA) break; if (r.temas.includes(tema) && aceitar(r, tema)) n++; }
    if (n < POR_TEMA) throw new Error('faltam puzzles com ' + tema + ': ' + n);
  }

  // The 30 calm positions of the engine bench (ends of CC0 opening lines).
  const calmas = JSON.parse(fs.readFileSync(calmasArq, 'utf8'));
  for (const c of calmas) {
    const ch = new Chess();
    ch.loadPgn(c.pgn);
    const moves = ch.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
    if (ch.fen() !== c.fen) throw new Error('calma com FEN diferente do PGN: ' + c.id);
    const chave = c.fen.split(' ').slice(0, 4).join(' ');
    fens.add(chave);
    posicoes.push({
      id: 'calma:' + c.id, grupo: 'calma', rating: null, temas: [], nome: c.name,
      moves, fen: c.fen, solucao: [c.gab.best], url: null
    });
  }

  // Fill up to TOTAL with puzzles that have none of the three themes.
  const temas3 = Object.values(TEMAS);
  for (const r of todos) {
    if (posicoes.length >= TOTAL) break;
    if (!r.temas.some((t) => temas3.includes(t))) aceitar(r, 'outro');
  }

  // Per detector: its 150 WITH + 300 WITHOUT (the 30 calm + 270 drawn from
  // every other puzzle in the file that lacks the theme).
  const conjuntos = {};
  for (const det of DETECTORES) {
    const tema = TEMAS[det];
    const com = posicoes.filter((p) => p.grupo === tema).map((p) => p.id);
    const calmasIds = posicoes.filter((p) => p.grupo === 'calma').map((p) => p.id);
    const candidatos = embaralhar(posicoes.filter((p) => p.grupo !== 'calma' && !p.temas.includes(tema)).map((p) => p.id), rnd);
    const sem = calmasIds.concat(candidatos.slice(0, SEM_POR_DETECTOR - calmasIds.length));
    conjuntos[det] = { tema, com, sem };
  }

  const out = {
    meta: {
      descricao: 'Bancada dos detectores do professor (docs/plano-professor.md 5.1). Gerado por tools/bancada-professor.mjs montar; não editar à mão.',
      origem: [
        'Puzzles: banco de puzzles do Lichess, https://database.lichess.org/#puzzles, arquivo lichess_db_puzzle.csv.zst (Last-Modified 01/12/2026), só o trecho inicial (primeiros 4 MiB comprimidos = ' + brutos + ' puzzles).',
        'Posições calmas: fim de linhas do livro de aberturas lichess-org/chess-openings (https://github.com/lichess-org/chess-openings); "solucao" delas = melhor lance do Stockfish 19 lite com 10 s (gabarito da bancada do motor).'
      ],
      licenca: 'CC0 1.0 (domínio público): banco de puzzles do Lichess e lichess-org/chess-openings.',
      formato: 'fen = posição a analisar (depois do lance do adversário). Puzzles: fenPuzzle + lanceAdv = posição original do Lichess (antes do lance do adversário); solucao[0] = lance a explicar, solucao[1..] = resto da linha. Calmas: moves = lances desde a posição inicial.',
      filtro: 'rating 800-2199, RatingDeviation <= 90, Popularity >= 85, NbPlays >= 300',
      semente: SEMENTE,
      gerado: new Date().toISOString().slice(0, 10)
    },
    conjuntos,
    posicoes
  };
  fs.writeFileSync(ARQ, JSON.stringify(out));
  const porGrupo = {};
  posicoes.forEach((p) => { porGrupo[p.grupo] = (porGrupo[p.grupo] || 0) + 1; });
  console.log('puzzles no CSV', brutos, '| depois do filtro', todos.length);
  console.log('posições', posicoes.length, porGrupo);
  console.log('gravado', path.relative(RAIZ, ARQ), (fs.statSync(ARQ).size / 1024).toFixed(0) + ' KB');
}

// ======================================================================================
// motor: real Stockfish lines (round 2)
// ======================================================================================

// Reads the 'info' lines of one search: per multipv k, the last line that is
// not a lowerbound/upperbound one (plan 2.3).
export function lerLinhasUci(linhas) {
  const porK = new Map();
  for (const l of linhas) {
    if (!l.startsWith('info ') || l.indexOf(' pv ') < 0) continue;
    const t = l.split(' ');
    if (t.includes('lowerbound') || t.includes('upperbound')) continue;
    const val = (nome) => { const i = t.indexOf(nome); return i >= 0 ? t[i + 1] : undefined; };
    const k = +(val('multipv') || 1);
    const s = t.indexOf('score');
    const pv = t.slice(t.indexOf('pv') + 1);
    const linha = { lance: pv[0], pv, prof: +val('depth'), nos: +val('nodes') };
    if (t[s + 1] === 'mate') linha.mate = +t[s + 2]; else linha.cp = +t[s + 2];
    porK.set(k, linha);
  }
  return [...porK.keys()].sort((a, b) => a - b).map((k) => porK.get(k));
}

async function motor() {
  const motorArq = arg('motor');
  if (!motorArq) throw new Error('uso: motor --motor <stockfish-19-lite-single.js> [--amostra N]');
  const NOS = +arg('nos', 250000);
  const dados = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
  let alvo = dados.posicoes;
  const amostra = arg('amostra');
  if (amostra) alvo = embaralhar(alvo.slice(), seeded(7)).slice(0, +amostra);

  const proc = spawn(process.execPath, [path.resolve(motorArq)], { cwd: path.dirname(path.resolve(motorArq)) });
  const rl = readline.createInterface({ input: proc.stdout });
  let coletor = null;
  rl.on('line', (l) => { if (coletor) coletor(l); });
  const enviar = (s) => proc.stdin.write(s + '\n');
  const esperar = (fim) => new Promise((resolve) => {
    const linhas = [];
    coletor = (l) => { linhas.push(l); if (fim(l)) { coletor = null; resolve(linhas); } };
  });
  enviar('uci'); const ids = await esperar((l) => l === 'uciok');
  enviar('setoption name MultiPV value 3');
  enviar('isready'); await esperar((l) => l === 'readyok');
  const nome = (ids.find((l) => l.startsWith('id name')) || '').slice(8);
  console.log('motor:', nome, '| go nodes', NOS, '| MultiPV 3 |', alvo.length, 'posições');

  const t0 = Date.now();
  let i = 0;
  for (const p of alvo) {
    enviar('ucinewgame'); // clean hash: every position is reproducible on its own
    enviar('isready'); await esperar((l) => l === 'readyok');
    const pos = p.fenPuzzle ? 'position fen ' + p.fenPuzzle + ' moves ' + p.lanceAdv
      : 'position startpos moves ' + p.moves.join(' ');
    enviar(pos);
    enviar('go nodes ' + NOS);
    const linhas = await esperar((l) => l.startsWith('bestmove'));
    const melhor = linhas[linhas.length - 1].split(' ')[1];
    const pvs = lerLinhasUci(linhas).map((x) => Object.assign(x, { pv: x.pv.slice(0, 10) }));
    p.sf = { melhor, pvs };
    if (++i % 50 === 0) console.log(i, 'de', alvo.length, ((Date.now() - t0) / i).toFixed(0) + ' ms/pos');
  }
  enviar('quit');
  proc.stdin.end();
  dados.meta.sf = {
    motor: nome + ' (npm stockfish 19.0.2, stockfish-19-lite-single.js + .wasm, rodado no Node ' + process.version + ')',
    busca: 'setoption MultiPV 3; ucinewgame antes de cada posição; go nodes ' + NOS + ' (sem movetime, para ser reprodutível)',
    posicoes: alvo.length,
    gerado: new Date().toISOString().slice(0, 10)
  };
  fs.writeFileSync(ARQ, JSON.stringify(dados));
  console.log('ok,', ((Date.now() - t0) / 1000).toFixed(0), 's; gravado em', path.relative(RAIZ, ARQ));
}

// ======================================================================================
// bancada: precision / coverage per detector
// ======================================================================================

// Input of the analyzer for one position in one round; null if the round has no line.
function entrada(p, rodada) {
  const base = p.fenPuzzle ? { fen: p.fenPuzzle, moves: [p.lanceAdv] } : { moves: p.moves };
  if (rodada === 'solucao') return Object.assign(base, { pvs: [{ lance: p.solucao[0], pv: p.solucao }] });
  if (!p.sf || !p.sf.pvs.length) return null;
  return Object.assign(base, { pvs: p.sf.pvs.map((x) => ({ lance: x.lance, pv: x.pv, cp: x.cp, mate: x.mate })) });
}

function analisarTudo(posicoes, rodada, indice) {
  const res = new Map();
  for (const p of posicoes) {
    const e = entrada(p, rodada);
    if (!e || e.pvs.length <= (indice || 0)) continue;
    try {
      res.set(p.id, core.analisar(e, { indice: indice || 0 }));
    } catch (err) {
      res.set(p.id, { erro: err.message, fatos: [] });
    }
  }
  return res;
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '—');

function medir(dados, res, filtro) {
  const porId = new Map(dados.posicoes.map((p) => [p.id, p]));
  const linhas = [];
  for (const det of DETECTORES) {
    const c = dados.conjuntos[det];
    const ids = c.com.concat(c.sem).filter((id) => res.has(id) && (!filtro || filtro(porId.get(id))));
    let acusou = 0, certo = 0, achou = 0, achouCerto = 0, com = 0;
    for (const id of ids) {
      const p = porId.get(id);
      const tem = p.temas.includes(c.tema);
      if (tem) com++;
      const f = res.get(id).fatos.find((x) => x.tipo === det);
      if (f) { achou++; if (tem) achouCerto++; }
      if (f && f.confirmado) { acusou++; if (tem) certo++; }
    }
    linhas.push({ det, tema: c.tema, n: ids.length, com, acusou, certo, achou, achouCerto });
  }
  return linhas;
}

function imprimir(titulo, linhas) {
  console.log('\n' + titulo);
  console.log('detector        | posições (com tema) | acusou | precisão | cobertura | sem confirmação: acusou / precisão');
  for (const l of linhas) {
    console.log(
      l.det.padEnd(15) + ' | ' + (l.n + ' (' + l.com + ')').padEnd(19) + ' | ' + String(l.acusou).padEnd(6) + ' | ' +
      pct(l.certo, l.acusou).padEnd(8) + ' | ' + pct(l.certo, l.com).padEnd(9) + ' | ' +
      l.achou + ' / ' + pct(l.achouCerto, l.achou)
    );
  }
}

// One readable line per flagged position (manual review).
function descrever(p, r, det, rodada) {
  const f = r.fatos.find((x) => x.tipo === det);
  const e = entrada(p, rodada);
  const ch = new Chess(e.fen || undefined);
  for (const u of e.moves || []) core.jogarUci(ch, u);
  const san = [];
  for (const u of e.pvs[0].pv.slice(0, 8)) { const m = core.jogarUci(ch, u); if (!m) break; san.push(m.san); }
  return [
    '- ' + p.id + ' (' + (p.rating || 'calma') + ') temas: ' + p.temas.join(' '),
    '  fen: ' + (p.fen),
    '  linha: ' + san.join(' ') + '  | ganho ' + r.linha.ganho + (r.linha.mate ? ' mate ' + r.linha.mate : ''),
    '  dados: ' + JSON.stringify(f.dados),
    '  ' + (p.url || '')
  ].join('\n');
}

function bancada() {
  const dados = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
  const revisar = arg('revisar');
  const rodadaRev = arg('rodada', 'solucao');
  const t0 = Date.now();
  const r1 = analisarTudo(dados.posicoes, 'solucao');
  const ms1 = (Date.now() - t0) / dados.posicoes.length;
  const erros = [...r1.values()].filter((x) => x.erro);
  console.log('posições', dados.posicoes.length, '| erros', erros.length, '| análise', ms1.toFixed(1), 'ms/posição (Node)');

  imprimir('RODADA 1: lance = 1º da solução do puzzle, pv = resto da solução (150 com + 300 sem, por detector)', medir(dados, r1));

  const comSf = dados.posicoes.filter((p) => p.sf);
  let r2 = null;
  if (comSf.length) {
    r2 = analisarTudo(comSf, 'sf');
    imprimir('RODADA 2: lance e pv reais do SF 19 lite, nodes 250000, MultiPV 3 (' + comSf.length + ' posições com linha)', medir(dados, r2));
    const igual = (p) => p.sf && p.sf.pvs[0] && p.sf.pvs[0].lance === p.solucao[0];
    imprimir('RODADA 2, só onde o SF jogou o 1º lance da solução (' + comSf.filter(igual).length + ' posições)', medir(dados, r2, igual));
    imprimir('RODADA 1 restrita às mesmas posições da rodada 2', medir(dados, r1, (p) => !!p.sf));

    // Round 3: the alternative lines. In a puzzle the 2nd/3rd moves are
    // usually clearly worse, so a confirmed tactic there is suspicious; this
    // is where the line's confirmation has something to filter.
    console.log('\nRODADA 3: 2º e 3º lances do MultiPV do SF (todas as ~1000 posições; lances quase sempre piores)');
    console.log('detector        | linhas | geometria vista | confirmado | confirmado com nota >= 150 cp abaixo do 1º');
    const alt = [analisarTudo(comSf, 'sf', 1), analisarTudo(comSf, 'sf', 2)];
    const porId = new Map(comSf.map((p) => [p.id, p]));
    const nota = (x) => (x.mate !== undefined ? (x.mate > 0 ? 10000 - x.mate : -10000 - x.mate) : x.cp);
    for (const det of DETECTORES) {
      let n = 0, viu = 0, conf = 0, confPior = 0;
      alt.forEach((res, k) => {
        for (const [id, r] of res) {
          n++;
          const f = r.fatos.find((x) => x.tipo === det);
          if (!f) continue;
          viu++;
          if (!f.confirmado) continue;
          conf++;
          const pvs = porId.get(id).sf.pvs;
          if (nota(pvs[0]) - nota(pvs[k + 1]) >= 150) confPior++;
        }
      });
      console.log(det.padEnd(15) + ' | ' + String(n).padEnd(6) + ' | ' + String(viu).padEnd(15) + ' | ' + String(conf).padEnd(10) + ' | ' + confPior);
    }
  }

  if (comSf.length) rodada4(comSf);

  if (revisar) {
    const res = rodadaRev === 'sf' ? r2 : r1;
    const n = +arg('n', 20);
    const c = dados.conjuntos[revisar];
    const porId = new Map(dados.posicoes.map((p) => [p.id, p]));
    const escopo = arg('escopo') === 'todas' ? dados.posicoes.map((p) => p.id) : c.com.concat(c.sem);
    const fps = escopo.filter((id) => {
      const r = res && res.get(id);
      const f = r && r.fatos.find((x) => x.tipo === revisar);
      return f && f.confirmado && !porId.get(id).temas.includes(c.tema);
    });
    embaralhar(fps, seeded(99));
    console.log('\nREVISÃO: ' + revisar + ', rodada ' + rodadaRev + ': ' + fps.length + ' falsos positivos; amostra de ' + Math.min(n, fps.length) + '\n');
    for (const id of fps.slice(0, n)) console.log(descrever(porId.get(id), res.get(id), revisar, rodadaRev));
  }
}

// Round 4: the whole hint (move choice + phrase) on the positions with SF lines.
function rodada4(posicoes) {
  let n = 0, trocou = 0, perda = 0, solucaoPerdida = 0, solucaoGanha = 0, ruins = 0;
  const porFrase = {}, tempos = [];
  for (const p of posicoes) {
    const e = entrada(p, 'sf');
    if (!e) continue;
    const t0 = performance.now();
    const r = core.analisar(e);
    tempos.push(performance.now() - t0);
    n++;
    if (r.escolha.trocou) { trocou++; perda += r.escolha.perdaCp; }
    const sol = p.solucao[0];
    if (p.sf.pvs[0].lance === sol && r.lance.uci !== sol) solucaoPerdida++;
    if (p.sf.pvs[0].lance !== sol && r.lance.uci === sol) solucaoGanha++;
    const chave = r.texto.id.split('#')[0];
    porFrase[chave] = (porFrase[chave] || 0) + 1;
    if (r.texto.frase.includes('{') || r.texto.frase.length > core.CONFIG.maxFrase) ruins++;
  }
  tempos.sort((a, b) => a - b);
  const q = (f) => tempos[Math.floor(f * (tempos.length - 1))].toFixed(1);
  console.log('\nRODADA 4: a dica inteira (escolha do lance entre os 3 do MultiPV + frase), ' + n + ' posições');
  console.log('trocou o 1º lance do SF: ' + trocou + ' (' + pct(trocou, n) + '), perda média nessas trocas ' +
    (trocou ? (perda / trocou).toFixed(1) : '—') + ' cp, perda média por dica ' + (perda / n).toFixed(2) + ' cp');
  console.log('o SF achava a solução do puzzle e a dica trocou por outro lance: ' + solucaoPerdida + ' | o contrário: ' + solucaoGanha);
  console.log('frases com "{" ou acima de ' + core.CONFIG.maxFrase + ' caracteres: ' + ruins);
  console.log('tempo por dica (ms): mediana ' + q(0.5) + ', p99 ' + q(0.99) + ', máximo ' + tempos[tempos.length - 1].toFixed(1));
  console.log('frase principal: ' + Object.entries(porFrase).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', '));
}

if (cmd === 'montar') montar();
else if (cmd === 'motor') await motor();
else bancada();
