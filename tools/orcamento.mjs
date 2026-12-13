// tools/orcamento.mjs — reads pipeline-sets/_config/orcamento-tecnico.md, the
// ONE place where the limits of a piece set live (F5). Pure ES module, no
// dependencies: used by tools/prep-set.mjs (Node) and dev/asset-test.js
// (browser), so the prep script and the bench can never disagree.
//
//   import { parseBudget, levelOf, BUDGET_PATH } from './orcamento.mjs';
//   const { limits, problems } = parseBudget(markdownText);
//   limits.pawnTriangles = {meta: 1500, teto: 2000, bloqueio: 2500}
//   levelOf(1640, limits.pawnTriangles) = 'teto'
//
// The rows are found by the start of their first cell (BUDGET_ROWS). If the
// file is reorganised, `problems` lists what was not found: the callers fail
// loudly instead of guessing. Numbers are pt-BR ("1.500" = 1500, "0,76" =
// 0.76); a {{PLACEHOLDER}} cell (setup not done) reads as null. KB = 1000 B
// (prep-classico.mjs BUDGET = 1.2e6 B is the file's "1.200 KB").

export const BUDGET_PATH = 'pipeline-sets/_config/orcamento-tecnico.md';

// key: [label, how]. how: 'mtb' = meta | teto | bloqueio columns; 'mb' = meta
// | bloqueio; 'max' / 'min' / 'range' = a rule in the first column; 'text'.
export const BUDGET_ROWS = {
  pawnTriangles: ['Triângulos, peão', 'mtb'],
  otherTriangles: ['Triângulos, outras peças', 'mtb'],
  triangles32: ['Triângulos, 32 peças', 'mtb'],
  vertices: ['Vértices por molde', 'mtb'],
  glbBytes: ['`.glb` das peças', 'mtb'],
  materialFamilies: ['Famílias de material por set', 'mtb'],
  textures: ['Texturas por set', 'mtb'],
  meshesPerPiece: ['Por peça', 'mb'],
  footDiameter: ['Diâmetro do pé', 'max'],
  maxWidth: ['Largura máxima em qualquer altura', 'max'],
  kingHeight: ['Altura do rei', 'range'],
  pawnRatio: ['Peão', 'max'],
  kingQueen: ['Rei vs dama', 'min'],
  moveMs: ['Lance', 'mb'],
  captureMs: ['Captura', 'mb'],
  checkMs: ['Xeque (tremor)', 'mb'],
  mateMs: ['Mate (tombo até a pose final)', 'mb'],
  particles: ['Partículas por evento', 'mb'],
  soundCount: ['Sons', 'text'],
  soundLength: ['Duração', 'text'],
};

// pt-BR numbers in a table cell.
export function numbersIn(cell) {
  const out = [];
  const re = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?/g;
  let m;
  while ((m = re.exec(String(cell)))) out.push(Number(m[1].replace(/\./g, '') + (m[2] ? '.' + m[2] : '')));
  return out;
}

function tableRows(md) {
  return md.split(/\r?\n/).filter((l) => /^\s*\|/.test(l) && !/^\s*\|\s*-/.test(l))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
}

export function parseBudget(md) {
  const rows = tableRows(md);
  const limits = {};
  const problems = [];
  for (const [key, [label, how]] of Object.entries(BUDGET_ROWS)) {
    const hits = rows.filter((r) => r[0] === label || r[0].startsWith(label + ' ') || r[0].startsWith(label + ','));
    const exact = hits.filter((r) => r[0] === label);
    const row = exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : null;
    if (!row) { problems.push(`${label}: ${hits.length} linhas`); continue; }
    const cell = (i) => (row[i] === undefined || /\{\{/.test(row[i]) ? [] : numbersIn(row[i]));
    const first = (i) => (cell(i).length ? cell(i)[0] : null);
    // bloqueio: the number after ">" ("índice precisa de Uint32 (> 65.535)" = 65535).
    const bloq = (i) => {
      const t = row[i] === undefined || /\{\{/.test(row[i]) ? '' : row[i];
      const n = numbersIn(t.includes('>') ? t.slice(t.indexOf('>')) : t);
      return n.length ? n[0] : null;
    };
    if (how === 'mtb') limits[key] = { meta: first(1), teto: first(2), bloqueio: bloq(3) };
    else if (how === 'mb') limits[key] = { meta: first(1), teto: null, bloqueio: bloq(2) };
    else if (how === 'max') limits[key] = { max: first(1) };
    else if (how === 'min') limits[key] = { min: first(1) };
    else if (how === 'range') limits[key] = { min: first(1), max: cell(1).length > 1 ? cell(1)[1] : null };
    else limits[key] = { text: row.slice(1) };
  }
  // "Texturas por set | 0 a 3 | 6 JPEG | > 6 ou > 512 px": meta is the range's top.
  if (limits.textures) {
    const row = rows.find((r) => r[0] === BUDGET_ROWS.textures[0]);
    const m = row ? numbersIn(row[1]) : [];
    if (m.length > 1) limits.textures.meta = m[1];
  }
  if (limits.glbBytes) for (const k of ['meta', 'teto', 'bloqueio']) if (limits.glbBytes[k] !== null) limits.glbBytes[k] *= 1000;
  // Sound lengths: "`land` `turn` `ui` ≤ 0,3 s; `capture` `check` ≤ 0,6 s; `mate` ≤ 1,5 s" | "> 2 s".
  if (limits.soundLength) {
    const meta = {};
    for (const part of String(limits.soundLength.text[0] || '').split(';')) {
      const names = (part.match(/`([a-z]+)`/g) || []).map((x) => x.slice(1, -1));
      const n = numbersIn(part)[0];
      for (const s of names) meta[s] = n;
    }
    const b = numbersIn(limits.soundLength.text[1] || '');
    limits.soundLength = { meta, bloqueio: b.length ? b[0] : null };
  }
  return { limits, problems };
}

// Level of a value against {meta, teto, bloqueio} (smaller is better; the
// bloqueio column reads "> N"): 'meta' | 'teto' | 'acima do teto' | 'bloqueio'.
// Above the meta with no teto column = 'teto' (passes only with a written reason).
export function levelOf(v, L) {
  if (L.bloqueio !== null && L.bloqueio !== undefined && v > L.bloqueio) return 'bloqueio';
  if (L.meta === null || L.meta === undefined || v <= L.meta) return 'meta';
  if (L.teto !== null && L.teto !== undefined) return v <= L.teto ? 'teto' : 'acima do teto';
  return 'teto';
}
