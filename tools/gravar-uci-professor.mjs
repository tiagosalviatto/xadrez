// gravar-uci-professor.mjs — records REAL Stockfish 19 lite transcripts for the
// UCI reader tests of src/professor.js (plan 5.2 item 3).
//
//   node tools/gravar-uci-professor.mjs            writes dev/professor-uci-gravado.js
//   node tools/gravar-uci-professor.mjs --dry      only prints
//   node tools/gravar-uci-professor.mjs --caso <nome>   records only that case and keeps
//        the others from the existing file (the 'stop-cedo' cut point depends on the
//        clock, so a full rerun changes its golden values)
//
// The npm build of Stockfish.js runs in Node with its .wasm next to it (the
// same files the game loads in a Worker). Each case sends exactly what
// src/professor.js sends (ucinewgame, isready, position, go nodes 250000
// movetime 1500) and records every line from the 'go' to the 'bestmove'.
// The expected reading of each transcript is NOT computed here: it is written
// by hand in dev/professor-motor-test.js after reading the lines (golden
// test), so the reader is never checked against itself.
//
// SF by node count is deterministic (P0 lesson 4), so a rerun gives the same
// lines except for nps/time and, in the 'stop' case, the cut point.

import { spawn } from 'node:child_process';
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOTOR = path.join(RAIZ, 'vendor', 'stockfish-19.0.2', 'stockfish-19-lite-single.js');
const SAIDA = path.join(RAIZ, 'dev', 'professor-uci-gravado.js');
const GO = 'go nodes 250000 movetime 1500';

// position: the exact 'position ...' command. stopMs: send 'stop' this long after 'go'.
const CASOS = [
  { nome: 'abertura', position: 'position startpos moves e2e4 e7e5', nota: 'MultiPV 3 normal, com linhas upperbound/lowerbound no meio' },
  { nome: 'garfo', position: 'position fen r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', nota: 'Cc7+ ganha a torre' },
  { nome: 'mate-a-favor', position: 'position startpos moves e2e4 e7e5 f1c4 b8c6 d1h5 g8f6', nota: 'Dxf7# (mate 1) e outras linhas com cp' },
  { nome: 'mate-contra', position: 'position fen 8/8/8/4k3/8/8/8/3QK3 b - - 0 1', nota: 'as pretas levam mate: score mate -n' },
  { nome: 'levou-mate', position: 'position startpos moves f2f3 e7e5 g2g4 d8h4', nota: 'mate do louco: lado a jogar está em mate, bestmove (none)' },
  { nome: 'afogado', position: 'position fen 7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', nota: 'afogado: bestmove (none), score cp 0' },
  { nome: 'stop-cedo', position: 'position startpos moves d2d4 g8f6 c2c4 e7e6', stopMs: 25, nota: 'stop 25 ms depois do go (a vigia): bestmove com a busca pela metade' },
  { nome: 'lance-unico', position: 'position fen 4k3/8/8/8/8/8/3r4/4K3 w - - 0 1', nota: 'só há 1 ou 2 lances legais: MultiPV 3 devolve menos linhas' },
  { nome: 'bound-no-fim', position: 'position startpos moves d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8 g1f3 b8d7', nota: 'a busca para nos nós com o multipv 3 em lowerbound, e a linha exata anterior do k=3 é o novo melhor lance' }
];

function abrir() {
  const proc = spawn(process.execPath, [MOTOR], { cwd: path.dirname(MOTOR) });
  const rl = readline.createInterface({ input: proc.stdout });
  let coletor = null;
  rl.on('line', (l) => { if (coletor) coletor(l); });
  const enviar = (s) => proc.stdin.write(s + '\n');
  const esperar = (fim) => new Promise((resolve) => {
    const linhas = [];
    coletor = (l) => { linhas.push(l); if (fim(l)) { coletor = null; resolve(linhas); } };
  });
  return { proc, enviar, esperar };
}

async function main() {
  const dry = process.argv.includes('--dry');
  const i = process.argv.indexOf('--caso');
  const so = i > 0 ? process.argv[i + 1] : null;
  if (so && !CASOS.some((c) => c.nome === so)) throw new Error('caso desconhecido: ' + so);
  const m = abrir();
  m.enviar('uci');
  const handshake = await m.esperar((l) => l === 'uciok');
  m.enviar('setoption name MultiPV value 3');
  m.enviar('isready');
  await m.esperar((l) => l === 'readyok');
  const nome = (handshake.find((l) => l.startsWith('id name')) || '').slice(8);
  const out = [];
  for (const c of CASOS) {
    if (so && c.nome !== so) continue;
    m.enviar('ucinewgame');
    m.enviar('isready');
    await m.esperar((l) => l === 'readyok');
    m.enviar(c.position);
    const p = m.esperar((l) => l.startsWith('bestmove'));
    m.enviar(GO);
    if (c.stopMs) setTimeout(() => m.enviar('stop'), c.stopMs);
    const linhas = await p;
    out.push({ nome: c.nome, nota: c.nota, position: c.position, go: GO + (c.stopMs ? ' (+ stop ' + c.stopMs + ' ms)' : ''), linhas });
    console.log(c.nome.padEnd(14), String(linhas.length).padStart(4), 'linhas ·', linhas[linhas.length - 1]);
  }
  m.enviar('quit');
  m.proc.stdin.end();
  let casos = out;
  if (so) {
    const velho = require(SAIDA);
    casos = CASOS.map((c) => (c.nome === so ? out[0] : velho.casos.find((x) => x.nome === c.nome))).filter(Boolean);
  }
  const dados = { motor: nome, gravado: new Date().toISOString().slice(0, 10), handshake, casos };
  const js = '// GERADO por tools/gravar-uci-professor.mjs: transcrições REAIS do ' + nome + '.\n' +
    '// Não editar à mão (o gabarito fica em dev/professor-motor-test.js).\n' +
    '(function () {\n  const dados = ' + JSON.stringify(dados, null, 1) + ';\n' +
    "  if (typeof window !== 'undefined') window.ProfessorUciGravado = dados;\n" +
    "  if (typeof module !== 'undefined' && module.exports) module.exports = dados;\n})();\n";
  if (!dry) { fs.writeFileSync(SAIDA, js); console.log('gravado', path.relative(RAIZ, SAIDA), (js.length / 1024).toFixed(1) + ' KB'); }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
