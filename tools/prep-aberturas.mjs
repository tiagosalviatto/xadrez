// prep-aberturas.mjs — builds assets/professor/aberturas-v1.json, the opening
// book of the professor (docs/plano-professor.md 2.1, 3.3 "abertura", 3.5).
//
//   node tools/prep-aberturas.mjs --tsv <folder with a.tsv ... e.tsv> [--relatorio]
//
// Source: lichess-org/chess-openings (CC0, dedication in its README), the
// a.tsv ... e.tsv files (columns eco, name, pgn). Every position along every
// line goes in the book, keyed by epd() FROM src/professor/analista-core.js (the
// same function the analyst uses, so the key can never drift): the position
// at the end of a line gets the index of its name, the positions on the way
// get -1 ("on a book line, unnamed"); a named position keeps its name even if
// another line passes through it.
//
// Names are translated with tools/aberturas-pt.json: the 149 families by hand,
// the variants by a small word-order rule (see traduzirSegmento). A segment the
// rule does not understand stays in English (plan 3.5). --relatorio prints the
// segments left in English.
//
// Output: { v: 1, fonte, nomes: [[eco, nomePt, genero]], pos: { epd: indice } }.
// Never edit the JSON by hand; bump the -v1 in the name if the format changes
// (plan 2.2: the name carries the version, the browser cache never mixes).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = await import(pathToFileURL(path.join(RAIZ, 'src', 'professor', 'analista-core.js')).href);
const { Chess } = await import(pathToFileURL(path.join(RAIZ, 'vendor', 'chess-1.4.0.js')).href);

const argv = process.argv.slice(2);
const arg = (nome) => { const i = argv.indexOf('--' + nome); return i >= 0 ? argv[i + 1] : undefined; };
const pasta = arg('tsv');
if (!pasta) {
  console.error('uso: node tools/prep-aberturas.mjs --tsv <pasta do chess-openings com a.tsv ... e.tsv> [--relatorio]');
  process.exit(2);
}
const SAIDA = path.join(RAIZ, 'assets', 'professor', 'aberturas-v1.json');
const PT = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tools', 'aberturas-pt.json'), 'utf8'));

// -- Translation of a variant segment ----------------------------------------------
//
// English puts the head noun last ("Najdorf Variation", "Two Knights Defense",
// "Smith-Morra Gambit Accepted"); Portuguese puts it first and the modifiers
// after it, agreeing in gender: "Variante Najdorf", "Defesa dos Dois Cavalos",
// "Gambito Smith-Morra Aceito". Order after the head: proper names, adjectives
// (the one next to the head first), complements ("do Rei"), participles.

const naoTraduzidos = new Map();
const SAN = /^(\.{0,3})([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?[+#]?|O-O(-O)?)$/;

function traduzirSegmento(seg) {
  if (PT.segmentos[seg]) return PT.segmentos[seg];
  if (seg.startsWith('with ')) return 'com ' + seg.slice(5).split(' ').map(palavraSan).join(' ');
  const t = seg.split(' ');
  let h = -1;
  for (let i = t.length - 1; i >= 0; i--) if (PT.nucleos[t[i]]) { h = i; break; }
  if (h < 0) {
    // No head noun: proper names / SAN only (kept), or one adjective (agrees with "Variante").
    if (t.length === 1 && PT.adjetivos[t[0]]) return PT.adjetivos[t[0]][1];
    if (t.every((w) => ehNome(w) || SAN.test(w))) return t.map(palavraSan).join(' ');
    return falhou(seg);
  }
  const [nucleo, g] = PT.nucleos[t[h]];
  const fem = g === 'f' ? 1 : 0;
  const nomes = [], adjs = [], comps = [], parts = [];
  for (let i = 0; i < h;) {
    // longest complement first ("Two Knights", "Move Order")
    let achou = false;
    for (let n = Math.min(3, h - i); n >= 1; n--) {
      const k = t.slice(i, i + n).join(' ');
      if (PT.complementos[k]) { comps.push(PT.complementos[k]); i += n; achou = true; break; }
    }
    if (achou) continue;
    const w = t[i];
    if (PT.adjetivos[w]) adjs.push(PT.adjetivos[w][fem]);
    else if (SAN.test(w)) nomes.push(palavraSan(w));
    else if (ehNome(w)) nomes.push(w);
    else return falhou(seg);
    i++;
  }
  for (let i = h + 1; i < t.length; i++) {
    if (PT.participios[t[i]]) parts.push(PT.participios[t[i]][fem]);
    else return falhou(seg);
  }
  return [nucleo].concat(nomes, adjs.reverse(), comps, parts).join(' ');
}

// A proper name: capitalized (or a number, or a known lowercase particle like
// "de", "von") and not a dictionary word.
function ehNome(w) {
  if (PT.minusculas.includes(w)) return true;
  if (/^\d+$/.test(w)) return true;
  if (PT.adjetivos[w] || PT.nucleos[w] || PT.complementos[w] || PT.participios[w]) return false;
  return /^[A-ZÀ-Ý]/.test(w) && !/^(The|And|Of|With)$/.test(w);
}
function palavraSan(w) {
  const m = SAN.exec(w);
  return m ? m[1] + core.sanPt(m[2]) : w;
}
function falhou(seg) {
  naoTraduzidos.set(seg, (naoTraduzidos.get(seg) || 0) + 1);
  return seg;
}

function traduzir(nome) {
  const i = nome.indexOf(':');
  const fam = i < 0 ? nome : nome.slice(0, i);
  const f = PT.familias[fam];
  if (!f) throw new Error('família sem tradução em tools/aberturas-pt.json: ' + fam);
  if (i < 0) return { nome: f[0], g: f[1] };
  const segs = nome.slice(i + 1).split(',').map((s) => s.trim()).filter(Boolean).map(traduzirSegmento);
  return { nome: f[0] + ': ' + segs.join(', '), g: f[1] };
}

// -- Build ---------------------------------------------------------------------------

const t0 = Date.now();
const linhas = [];
for (const letra of 'abcde') {
  const arq = path.join(pasta, letra + '.tsv');
  const txt = fs.readFileSync(arq, 'utf8').split('\n');
  if (!/^eco\tname\tpgn/.test(txt[0])) throw new Error('cabeçalho inesperado em ' + arq);
  for (const l of txt.slice(1)) {
    if (!l.trim()) continue;
    const [eco, name, pgn] = l.split('\t');
    linhas.push({ eco, name, pgn });
  }
}

const nomes = [];
const pos = Object.create(null);
let repetidas = 0;
const familiasUsadas = new Set();
for (const l of linhas) {
  const ch = new Chess();
  ch.loadPgn(l.pgn);
  const lances = ch.history({ verbose: true });
  const g = new Chess();
  for (let k = 0; k < lances.length; k++) {
    g.move(lances[k]);
    const chave = core.epd(g);
    if (k === lances.length - 1) {
      const tr = traduzir(l.name);
      familiasUsadas.add(l.name.split(':')[0]);
      if (pos[chave] !== undefined && pos[chave] >= 0) { repetidas++; continue; } // first name wins
      nomes.push([l.eco, tr.nome, tr.g]);
      pos[chave] = nomes.length - 1;
    } else if (pos[chave] === undefined) {
      pos[chave] = -1;
    }
  }
}

const saida = {
  v: 1,
  fonte: 'lichess-org/chess-openings (CC0), traduzido por tools/prep-aberturas.mjs',
  nomes,
  pos
};
fs.mkdirSync(path.dirname(SAIDA), { recursive: true });
const json = JSON.stringify(saida);
fs.writeFileSync(SAIDA, json);

const totalPos = Object.keys(pos).length;
const comNome = Object.values(pos).filter((i) => i >= 0).length;
let segTot = 0;
for (const l of linhas) { const i = l.name.indexOf(':'); if (i >= 0) segTot += l.name.slice(i + 1).split(',').length; }
const segFalhou = [...naoTraduzidos.values()].reduce((a, b) => a + b, 0);
console.log('linhas', linhas.length, '| famílias', familiasUsadas.size, '| nomes', nomes.length,
  '| posições', totalPos, '(com nome', comNome + ')', '| finais repetidos', repetidas);
console.log('segmentos de variante', segTot, '| ficaram em inglês', segFalhou, '(' + (100 * segFalhou / segTot).toFixed(1) + '%)',
  '| distintos', naoTraduzidos.size);
console.log('gravado', path.relative(RAIZ, SAIDA), (json.length / 1024).toFixed(0) + ' KB', '|', Date.now() - t0, 'ms');
if (argv.includes('--relatorio')) {
  for (const [s, n] of [...naoTraduzidos].sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(4), s);
}
