// tools/prep-set.mjs — turns ANY raw glTF / GLB chess set into the game's
// 12-template file (assets/<id>/pecas-v1.glb), driven by a small config
// (F5; generalises tools/prep-classico.mjs, which stays as the record of how
// the Clássico pieces AND the Mármore board were made).
//
// Run on the PC, from the repo root:
//     node tools/prep-set.mjs tools/prep-<id>.config.mjs [--dry] [--out <file.glb>]
//   --dry   measure and report, write nothing
//   --out   write somewhere else (e.g. to compare md5 without touching assets/)
//
// Dependencies: the same pinned glTF-Transform + sharp as prep-classico.mjs,
// OUTSIDE the repo (tools/README.md): XADREZ_GLTF_TOOLS or <os temp>/xadrez-gltf-tools.
//
// What it does (all in vertex data: every output node has an identity transform):
//   keep 1 node per type+colour (config.map), rename to p_w..k_b, optional
//   simplify (rota C), move the pivot to the base centre (foot = lowest 3% of
//   the height), rotate about y (knight facing), scale (config.scale), join
//   primitives, dedup, quantize NORMAL and TEXCOORD_0 (KHR_mesh_quantization;
//   POSITION stays float so no node transform is needed), textures -> JPEG
//   (or dropped, when the material comes from stage 05), then checks pivots,
//   king height and knight facing, and measures the result against
//   pipeline-sets/_config/orcamento-tecnico.md (tools/orcamento.mjs, the same
//   reader as dev/asset-test.js). It refuses to write when a check fails, an
//   item is above the teto / at the bloqueio, or a shape rule (section 6)
//   fails with no written reason in the set's `budget` field of
//   src/sets/manifest.js (the bench's rule); between meta and teto it writes
//   and says whether the manifest already justifies it.
//
// Config (default export of tools/prep-<id>.config.mjs; see prep-classico.config.mjs):
//   id          set id (manifest), only for the report
//   src         raw file (.gltf or .glb), relative to the repo root; never modified
//   out         output .glb (assets/<id>/pecas-v1.glb)
//   map         {pattern: RegExp source with 2 groups (type, colour), type: {raw: 'p'..'k'},
//               color: {raw: 'w'|'b'}} or a function(nodeName) -> 'p_w'..'k_b' | null.
//               The first node found for each key wins.
//   rotateY     degrees about y (multiple of 90), applied to every piece
//   knightRaw   optional {w: +1|-1, b: +1|-1}: expected sign of the raw muzzle z
//               (aborts if the file changes); the output must be w -> -z, b -> +z
//   kingHeight  target king height in squares (1.35 for both current sets)
//   scale       {square: ['k_w', 'q_w'], axis: 0, range: [min, max]}: the square
//               size is the distance between those two nodes on that axis
//               (pieces standing on adjacent files), the pieces are scaled so the
//               king is kingHeight squares tall but never enlarged (Clássico);
//               or {king: true}: king = kingHeight exactly;
//               or {perSquare: n}: n source units = 1 square, no king rule.
//   texPx, jpegQ  texture size and JPEG quality (512, 85)
//   quant       {normal: 8, texcoord: 12} bits
//   simplify    optional {ratio, error} (meshoptimizer simplifier, rota C)
//   dropTextures  true: remove every texture (the set's material is code)
//   generator   text for asset.generator (default "Xadrez tools/prep-set.mjs ...")

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseBudget, levelOf, BUDGET_PATH } from './orcamento.mjs';

// ---------------------------------------------------------------- arguments

const args = process.argv.slice(2);
const cfgPath = args.find((a) => !a.startsWith('--'));
const DRY = args.includes('--dry');
const outIdx = args.indexOf('--out');
const OUT_OVERRIDE = outIdx >= 0 ? args[outIdx + 1] : null;
if (!cfgPath) {
  console.error('uso: node tools/prep-set.mjs tools/prep-<id>.config.mjs [--dry] [--out arquivo.glb]');
  process.exit(2);
}
const CFG = (await import(pathToFileURL(path.resolve(cfgPath)).href)).default;
const need = (k) => { if (CFG[k] === undefined || CFG[k] === null) { console.error(`[prep-set] config sem "${k}"`); process.exit(2); } return CFG[k]; };
const ID = need('id');
const SRC = need('src');
const OUT = OUT_OVERRIDE || need('out');
const KING_TARGET_H = need('kingHeight');
const SCALE = need('scale');
const TEX_PX = CFG.texPx ?? 512;
const JPEG_QUALITY = CFG.jpegQ ?? 85;
const QUANT = CFG.quant ?? { normal: 8, texcoord: 12 };
const ROT_Y = CFG.rotateY ?? 0;
if (ROT_Y % 90 !== 0) { console.error('[prep-set] rotateY precisa ser múltiplo de 90'); process.exit(2); }

// ---------------------------------------------------------------- dependencies (as prep-classico.mjs)

const PINNED = {
  '@gltf-transform/core': '4.5.1',
  '@gltf-transform/functions': '4.5.1',
  sharp: '0.35.6',
};
const DEPS_DIR = process.env.XADREZ_GLTF_TOOLS || path.join(os.tmpdir(), 'xadrez-gltf-tools');

function loadDeps() {
  const req = createRequire(path.join(DEPS_DIR, 'noop.js'));
  const mods = {};
  for (const [name, want] of Object.entries(PINNED)) {
    let pkg;
    try {
      let dir = path.dirname(req.resolve(name));
      for (;;) {
        const f = path.join(dir, 'package.json');
        if (fs.existsSync(f)) { pkg = JSON.parse(fs.readFileSync(f, 'utf8')); if (pkg.name === name) break; }
        const up = path.dirname(dir);
        if (up === dir) throw new Error('package.json not found');
        dir = up;
      }
    } catch {
      console.error(`\n[prep-set] "${name}" não encontrado em ${DEPS_DIR}.\n` +
        `Instale (uma vez, fora do repo) e rode de novo:\n` +
        `  npm install --prefix "${DEPS_DIR}" ${Object.entries(PINNED).map(([n, v]) => n + '@' + v).join(' ')}\n` +
        `ou aponte XADREZ_GLTF_TOOLS para a pasta onde instalou.\n`);
      process.exit(2);
    }
    if (pkg.version !== want) {
      console.error(`[prep-set] ${name} ${pkg.version} instalado, esperado ${want}. Reinstale com a versão fixada.`);
      process.exit(2);
    }
    mods[name] = req(name);
  }
  return { mods, req };
}

const { mods: deps, req: depReq } = loadDeps();
const { NodeIO } = deps['@gltf-transform/core'];
const { KHRMeshQuantization } = depReq('@gltf-transform/extensions');
const { dedup, prune, quantize, textureCompress, transformMesh, joinPrimitives, simplify, weld } = deps['@gltf-transform/functions'];
const sharp = deps.sharp;

if (!fs.existsSync(SRC)) {
  console.error(`[prep-set] ${SRC} não existe. Rode a partir da raiz do repo.`);
  process.exit(2);
}
const budgetFile = fs.existsSync(BUDGET_PATH) ? fs.readFileSync(BUDGET_PATH, 'utf8') : null;
const BUDGET = budgetFile ? parseBudget(budgetFile) : null;
if (!BUDGET || BUDGET.problems.length) {
  console.error(`[prep-set] não consegui ler ${BUDGET_PATH}${BUDGET ? ': ' + BUDGET.problems.join('; ') : ''}`);
  process.exit(2);
}

// The set's written exceptions (`budget` of its entry in src/sets/manifest.js),
// read the same way the bench reads them: a shape rule of section 6 that fails
// passes WITH a reason there (dev/asset-test.js budgetItem), so the script and
// the bench agree (the Clássico's king / queen 1,047 was made before the rule).
// manifest.js is a classic script (window.Xadrez.setManifest): run it against a
// fake window. A new set not in the manifest yet simply has no reasons.
function manifestBudget(id) {
  const f = 'src/sets/manifest.js';
  if (!fs.existsSync(f)) return {};
  try {
    const win = {};
    new Function('window', fs.readFileSync(f, 'utf8'))(win);
    const def = ((win.Xadrez && win.Xadrez.setManifest) || []).find((d) => d.id === id);
    return (def && def.budget) || {};
  } catch (err) {
    console.warn(`[prep-set] não consegui ler ${f}: ${err.message} (sem justificativas)`);
    return {};
  }
}
const REASONS = manifestBudget(ID);
const reasonOf = (k) => (typeof REASONS[k] === 'string' && REASONS[k] ? REASONS[k] : null);

// ---------------------------------------------------------------- small math (column-major mat4, as glTF)

const ORDER = ['p_w', 'n_w', 'b_w', 'r_w', 'q_w', 'k_w', 'p_b', 'n_b', 'b_b', 'r_b', 'q_b', 'k_b'];
const PER_SIDE = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

const mat4 = {
  translation: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  scale: (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1],
  rotY180: () => [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
  // exact quarter turns (no sin/cos rounding): 90 = x -> -z
  rotY: (deg) => {
    const q = ((Math.round(deg / 90) % 4) + 4) % 4;
    if (q === 2) return mat4.rotY180();
    const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q];
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  },
  mul(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  },
};

function meshPositions(mesh) {
  const pts = [];
  const v = [0, 0, 0];
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION');
    for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); pts.push([v[0], v[1], v[2]]); }
  }
  return pts;
}

function bbox(pts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  return { min, max };
}

function baseCentre(pts) {
  const { min, max } = bbox(pts);
  const h = max[1] - min[1];
  const foot = bbox(pts.filter((p) => p[1] <= min[1] + 0.03 * h));
  return [(foot.min[0] + foot.max[0]) / 2, min[1], (foot.min[2] + foot.max[2]) / 2];
}

function footDiameter(pts) {
  const { min, max } = bbox(pts);
  const h = max[1] - min[1];
  const foot = bbox(pts.filter((p) => p[1] <= min[1] + 0.03 * h));
  return Math.max(foot.max[0] - foot.min[0], foot.max[2] - foot.min[2]);
}

function knightFacingZ(pts) {
  const { min, max } = bbox(pts);
  const h = max[1] - min[1];
  const band = pts.filter((p) => p[1] >= min[1] + 0.55 * h && p[1] <= min[1] + 0.70 * h);
  return band.reduce((s, p) => s + p[2], 0) / band.length;
}

function primTriangles(prim) {
  return (prim.getIndices() ? prim.getIndices().getCount() : prim.getAttribute('POSITION').getCount()) / 3;
}

function declareQuantization(doc) {
  const FLOAT = 5126;
  const quantized = doc.getRoot().listMeshes().some((m) => m.listPrimitives().some((p) =>
    p.listSemantics().some((s) => p.getAttribute(s).getComponentType() !== FLOAT)));
  if (quantized) doc.createExtension(KHRMeshQuantization).setRequired(true);
  return quantized;
}

const errors = [];
const check = (cond, msg) => { if (!cond) errors.push(msg); return !!cond; };
const fail = (msg) => { console.error('[prep-set] FALHOU: ' + msg); process.exit(1); };
const fmtB = (n) => n.toLocaleString('pt-BR') + ' B';
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');

// ---------------------------------------------------------------- read + map

const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

function keyOf(name) {
  const map = CFG.map;
  if (typeof map === 'function') return map(name) || null;
  const m = new RegExp(map.pattern).exec(name);
  if (!m) return null;
  const t = map.type[m[1]], c = map.color[m[2]];
  return t && c ? t + '_' + c : null;
}

function findTemplates(doc) {
  const tmpl = {};
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh()) continue;
    const key = keyOf(node.getName());
    if (key && ORDER.includes(key) && !tmpl[key]) tmpl[key] = node;
  }
  const missing = ORDER.filter((k) => !tmpl[k]);
  if (missing.length) fail(`${SRC} sem as peças ${missing.join(', ')} (revise "map" na config)`);
  return tmpl;
}

const doc = await io.read(SRC);
const root = doc.getRoot();
const tmpl = findTemplates(doc);

// ---------------------------------------------------------------- scale

const kingRaw = bbox(meshPositions(tmpl.k_w.getMesh()));
const KING_RAW_H = kingRaw.max[1] - kingRaw.min[1];
let PIECE_SCALE, scaleNote;
if (SCALE.square) {
  const [a, b] = SCALE.square;
  const axis = SCALE.axis ?? 0;
  const SQ = Math.abs(tmpl[a].getTranslation()[axis] - tmpl[b].getTranslation()[axis]);
  if (SCALE.range) check(SQ > SCALE.range[0] && SQ < SCALE.range[1], `casa medida estranha: ${SQ}`);
  const KING_H_SQ = KING_RAW_H / SQ;
  const SHRINK = Math.min(1, KING_TARGET_H / KING_H_SQ);    // never enlarged (as prep-classico.mjs)
  PIECE_SCALE = SHRINK / SQ;
  scaleNote = `casa SQ = ${SQ.toFixed(7)} · rei cru = ${KING_H_SQ.toFixed(4)} casas · SHRINK = ${SHRINK.toFixed(5)}`;
} else if (SCALE.king) {
  PIECE_SCALE = KING_TARGET_H / KING_RAW_H;
  scaleNote = `rei cru = ${KING_RAW_H.toFixed(5)} unidades -> ${KING_TARGET_H} casas`;
} else if (SCALE.perSquare > 0) {
  PIECE_SCALE = 1 / SCALE.perSquare;
  scaleNote = `${SCALE.perSquare} unidades por casa`;
} else fail('scale precisa de square, king ou perSquare');

if (CFG.knightRaw) {
  const w = Math.sign(knightFacingZ(meshPositions(tmpl.n_w.getMesh())));
  const b = Math.sign(knightFacingZ(meshPositions(tmpl.n_b.getMesh())));
  if (!(w === CFG.knightRaw.w && b === CFG.knightRaw.b)) fail(`o cavalo cru mudou de direção (branco ${w}, preto ${b}); revise rotateY e knightRaw`);
}
if (errors.length) fail(errors.join('; '));

console.log(`[prep-set] ${ID}: fonte ${SRC}`);
console.log(`[prep-set] ${scaleNote} · escala das peças = ${PIECE_SCALE.toFixed(4)} · giro y ${ROT_Y}°`);

// ---------------------------------------------------------------- pieces

const keep = new Set(Object.values(tmpl));
const scene = root.getDefaultScene() || root.listScenes()[0];
for (const node of root.listNodes()) if (!keep.has(node)) node.dispose();

if (CFG.simplify) {
  // Rota C: dense sources. Needs meshoptimizer (installed with the functions package).
  const { MeshoptSimplifier } = depReq('meshoptimizer');
  await MeshoptSimplifier.ready;
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: CFG.simplify.ratio, error: CFG.simplify.error }));
}

const report = {};
for (const key of ORDER) {
  const node = tmpl[key];
  const mesh = node.getMesh();
  const prims = mesh.listPrimitives();
  if (prims.length > 1) {
    const mats = new Set(prims.map((p) => p.getMaterial()));
    if (mats.size > 1) fail(`${key}: ${mats.size} materiais na mesma peça (o orçamento pede 1)`);
    const joined = joinPrimitives(prims);
    for (const p of prims) { mesh.removePrimitive(p); p.dispose(); }
    mesh.addPrimitive(joined);
  }
  const pivot = baseCentre(meshPositions(mesh));
  let m = mat4.translation(-pivot[0], -pivot[1], -pivot[2]);
  if (ROT_Y) m = mat4.mul(mat4.rotY(ROT_Y), m);
  m = mat4.mul(mat4.scale(PIECE_SCALE), m);
  transformMesh(mesh, m);
  node.setName(key).setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  mesh.setName(key);
  report[key] = {};
}
for (const n of scene.listChildren()) scene.removeChild(n);
for (const key of ORDER) scene.addChild(tmpl[key]);

for (const key of ORDER) {
  const pts = meshPositions(tmpl[key].getMesh());
  const b = bbox(pts);
  const foot = baseCentre(pts);
  check(Math.abs(b.min[1]) < 1e-5, `${key}: base fora de y=0 (${b.min[1]})`);
  check(Math.hypot(foot[0], foot[2]) < 1e-4, `${key}: pivô fora do centro da base`);
  report[key].height = +(b.max[1] - b.min[1]).toFixed(4);
  report[key].width = +Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]).toFixed(4);
  report[key].foot = +footDiameter(pts).toFixed(4);
}
const fw = knightFacingZ(meshPositions(tmpl.n_w.getMesh()));
const fb = knightFacingZ(meshPositions(tmpl.n_b.getMesh()));
check(fw < 0 && fb > 0, `cavalos olhando errado (branco z=${fw}, preto z=${fb}); revise rotateY`);
if (SCALE.square || SCALE.king) check(Math.abs(report.k_w.height - KING_TARGET_H) < 0.01, `rei com ${report.k_w.height} casas`);
if (errors.length) fail(errors.join('; '));

const transforms = [prune(), dedup(),
  quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: QUANT.normal, quantizeTexcoord: QUANT.texcoord })];
if (CFG.dropTextures) {
  for (const mat of root.listMaterials()) {
    mat.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null)
      .setOcclusionTexture(null).setEmissiveTexture(null);
  }
} else {
  transforms.push(textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [TEX_PX, TEX_PX], quality: JPEG_QUALITY }));
}
transforms.push(prune());
await doc.transform(...transforms);
check(declareQuantization(doc), 'quantize não rodou');
for (const n of root.listNodes()) {
  const t = n.getTranslation(), s = n.getScale(), r = n.getRotation();
  check(t.every((x) => x === 0) && s.every((x) => x === 1) && r[3] === 1, `${n.getName()}: transform não é identidade após quantize`);
}
if (errors.length) fail(errors.join('; '));
doc.getRoot().getAsset().generator = CFG.generator || ('Xadrez tools/prep-set.mjs (glTF-Transform ' + PINNED['@gltf-transform/core'] + ')');

// ---------------------------------------------------------------- measure against the budget

const bytes = await io.writeBinary(doc);
const tri = {}, verts = {};
for (const key of ORDER) {
  const prim = tmpl[key].getMesh().listPrimitives()[0];
  tri[key] = primTriangles(prim);
  verts[key] = prim.getAttribute('POSITION').getCount();
}
let tri32 = 0;
for (const key of ORDER) tri32 += PER_SIDE[key[0]] * tri[key];
const L = BUDGET.limits;
const items = [
  ['pawnTriangles', Math.max(tri.p_w, tri.p_b)],
  ['otherTriangles', Math.max(...ORDER.filter((k) => k[0] !== 'p').map((k) => tri[k]))],
  ['triangles32', tri32],
  ['vertices', Math.max(...Object.values(verts))],
  ['glbBytes', bytes.byteLength],
  ['textures', root.listTextures().length],
];
const rows = items.map(([k, v]) => [k, v, levelOf(v, L[k])]);
const rules = [
  ['footDiameter', Math.max(...ORDER.map((k) => report[k].foot)), (v) => v <= L.footDiameter.max + 0.005, `≤ ${L.footDiameter.max}`],
  ['maxWidth', Math.max(...ORDER.map((k) => report[k].width)), (v) => v <= L.maxWidth.max + 0.005, `≤ ${L.maxWidth.max}`],
  ['kingHeight', report.k_w.height, (v) => v >= L.kingHeight.min && v <= L.kingHeight.max, `${L.kingHeight.min}..${L.kingHeight.max}`],
  ['pawnRatio', +(report.p_w.height / report.k_w.height).toFixed(3), (v) => v <= L.pawnRatio.max, `≤ ${L.pawnRatio.max}`],
  ['kingQueen', +(report.k_w.height / report.q_w.height).toFixed(3), (v) => v >= L.kingQueen.min, `≥ ${L.kingQueen.min}`],
];

console.log(`\n[prep-set] ${OUT}${DRY ? ' (--dry: não gravado)' : ''}`);
console.log(`  ${fmtB(bytes.byteLength)} · md5 ${md5(bytes)}`);
console.log(`  triângulos por molde: ${JSON.stringify(tri)}`);
console.log('  texturas: ' + (root.listTextures().map((t) => `${t.getName()} ${t.getSize().join('x')} ${t.getMimeType()} ${fmtB(t.getImage().byteLength)}`).join('; ') || 'nenhuma'));
console.log('  peças (altura, largura, pé, em casas):');
for (const k of ORDER) console.log(`    ${k}: h=${report[k].height} w=${report[k].width} pé=${report[k].foot}`);
console.log(`  orçamento (${BUDGET_PATH}):`);
for (const [k, v, lvl] of rows) {
  const lim = L[k];
  console.log(`    ${k.padEnd(16)} ${String(v).padStart(9)}  ${lvl.padEnd(13)} (meta ${lim.meta ?? '-'} · teto ${lim.teto ?? '-'} · bloqueio > ${lim.bloqueio ?? '-'})`);
}
// A failed shape rule blocks unless the manifest gives the reason (as the bench).
const ruleFails = [];
const ruleJustified = [];
for (const [k, v, ok, txt] of rules) {
  const pass = ok(v);
  const why = pass ? null : reasonOf(k);
  if (!pass) (why ? ruleJustified : ruleFails).push(k);
  console.log(`    ${k.padEnd(16)} ${String(v).padStart(9)}  ${(pass ? 'ok' : why ? 'FORA (justif.)' : 'FORA').padEnd(13)} (${txt})`);
}
const blocked = rows.filter(([, , l]) => l === 'bloqueio' || l === 'acima do teto');
const teto = rows.filter(([, , l]) => l === 'teto');
if (blocked.length || ruleFails.length) {
  const why = blocked.map(([k, , l]) => k + ' ' + l).concat(ruleFails.map((k) => k + ' fora da regra de forma (sem budget.' + k + ' no manifesto)'));
  console.error(`\n[prep-set] NÃO gravado: ${why.join(', ')}.`);
  process.exit(1);
}
if (!DRY) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, bytes);
}
const tetoTxt = teto.map(([k]) => k + (reasonOf(k) ? ' (justificado)' : ' (SEM justificativa)'));
console.log(teto.length || ruleJustified.length
  ? `\n[prep-set] ${DRY ? 'ok (seco)' : 'gravado'}` +
    (teto.length ? `, com itens no TETO: ${tetoTxt.join(', ')}` : '') +
    (ruleJustified.length ? `; fora da regra de forma, justificado no manifesto: ${ruleJustified.join(', ')}` : '') +
    (teto.some(([k]) => !reasonOf(k)) ? ' -> justificar em budget do manifesto.' : '.')
  : `\n[prep-set] ${DRY ? 'ok (seco)' : 'gravado'}: tudo na meta.`);
console.log(`  bytes para o manifesto: ${bytes.byteLength}`);
