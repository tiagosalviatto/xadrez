// tools/prep-classico.mjs — builds the game's "Clássico" pieces and "Mármore"
// board from the raw Poly Haven "Chess Set" (CC0, Riley Queen).
//
// Run ONCE, on the PC, from the repo root:
//     node tools/prep-classico.mjs
//
// Input (never modified):  assets/classico/raw-1k/chess_set_1k.gltf (+ .bin, textures/)
// Output:                  assets/classico/pecas-v1.glb
//                          assets/tabuleiros/marmore-v1.glb
//
// Dependencies live OUTSIDE the repo (no node_modules in git). Install them once
// with the exact versions below, into any folder, and point XADREZ_GLTF_TOOLS at it:
//     npm install --prefix "%TEMP%\xadrez-gltf-tools" @gltf-transform/core@4.5.1 @gltf-transform/functions@4.5.1 sharp@0.35.6
// If XADREZ_GLTF_TOOLS is not set, the script looks in <os temp>/xadrez-gltf-tools.
// See tools/README.md.
//
// What it does (all in vertex data: every output node has an identity transform):
//   pieces: keep 1 node per type+colour (the first one found), rename to p_w..k_b,
//           move the pivot to the base centre, rotate 180° about y (knight facing),
//           scale by SHRINK / SQ, join primitives, dedup, quantize NORMAL and
//           TEXCOORD_0 (KHR_mesh_quantization; POSITION stays float so no node
//           transform is needed), textures -> JPEG 512 px q85.
//   board:  keep only "board", centre it, playing surface at y=0, scale 1 / SQ,
//           same quantization, textures -> JPEG 1024 px q85.
// It refuses to write if a sanity check fails (knight facing, king height, pivots).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

// ---------------------------------------------------------------- configuration

const PINNED = {
  '@gltf-transform/core': '4.5.1',
  '@gltf-transform/functions': '4.5.1',
  sharp: '0.35.6',
};
const DEPS_DIR = process.env.XADREZ_GLTF_TOOLS || path.join(os.tmpdir(), 'xadrez-gltf-tools');

const SRC = 'assets/classico/raw-1k/chess_set_1k.gltf';
const OUT_PIECES = 'assets/classico/pecas-v1.glb';
const OUT_BOARD = 'assets/tabuleiros/marmore-v1.glb';

const KING_TARGET_H = 1.35;        // same target as spikes/3d/main.js (KING_TARGET_H)
const PIECE_TEX_PX = 512;
const BOARD_TEX_PX = 1024;
const JPEG_QUALITY = 85;
const QUANT = { normal: 8, texcoord: 12 }; // bits; 8 -> int8 normals, 12 -> uint16 UVs
const BUDGET = { pieces: 1.2e6, board: 1.0e6 };

const TYPE = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const ORDER = ['p_w', 'n_w', 'b_w', 'r_w', 'q_w', 'k_w', 'p_b', 'n_b', 'b_b', 'r_b', 'q_b', 'k_b'];

// Measured on the raw mesh (and re-checked below): the white knight looks to +z,
// the black one to -z. The game wants white -> -z and black -> +z, so BOTH are
// rotated 180° about y. All pieces get the same rotation, so the set stays coherent.
const ROTATE_Y_180 = true;

// ---------------------------------------------------------------- dependencies

function loadDeps() {
  const req = createRequire(path.join(DEPS_DIR, 'noop.js'));
  const mods = {};
  for (const [name, want] of Object.entries(PINNED)) {
    let pkg;
    try {
      // package.json is not always in "exports": walk up from the entry point.
      let dir = path.dirname(req.resolve(name));
      for (;;) {
        const f = path.join(dir, 'package.json');
        if (fs.existsSync(f)) { pkg = JSON.parse(fs.readFileSync(f, 'utf8')); if (pkg.name === name) break; }
        const up = path.dirname(dir);
        if (up === dir) throw new Error('package.json not found');
        dir = up;
      }
    } catch {
      console.error(`\n[prep] "${name}" não encontrado em ${DEPS_DIR}.\n` +
        `Instale (uma vez, fora do repo) e rode de novo:\n` +
        `  npm install --prefix "${DEPS_DIR}" ${Object.entries(PINNED).map(([n, v]) => n + '@' + v).join(' ')}\n` +
        `ou aponte XADREZ_GLTF_TOOLS para a pasta onde instalou.\n`);
      process.exit(2);
    }
    if (pkg.version !== want) {
      console.error(`[prep] ${name} ${pkg.version} instalado, esperado ${want}. Reinstale com a versão fixada.`);
      process.exit(2);
    }
    mods[name] = req(name);
  }
  return mods;
}

const deps = loadDeps();
const { NodeIO } = deps['@gltf-transform/core'];
const { KHRMeshQuantization } = createRequire(path.join(DEPS_DIR, 'noop.js'))('@gltf-transform/extensions');
const { dedup, prune, quantize, textureCompress, transformMesh, joinPrimitives } = deps['@gltf-transform/functions'];
const sharp = deps.sharp;

if (!fs.existsSync(SRC)) {
  console.error(`[prep] ${SRC} não existe. Rode a partir da raiz do repo.`);
  process.exit(2);
}

// ---------------------------------------------------------------- small math (column-major mat4, as glTF)

const mat4 = {
  identity: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  translation: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  scale: (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1],
  rotY180: () => [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
  mul(a, b) {                               // a * b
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

// Base centre: bbox centre (x,z) of the vertices in the lowest 3% of the height,
// i.e. the round foot. For the knight the head overhangs the foot, so the
// whole-mesh bbox would be wrong; the foot is what sits on the square.
function baseCentre(pts) {
  const { min, max } = bbox(pts);
  const h = max[1] - min[1];
  const foot = bbox(pts.filter((p) => p[1] <= min[1] + 0.03 * h));
  return [(foot.min[0] + foot.max[0]) / 2, min[1], (foot.min[2] + foot.max[2]) / 2];
}

// Knight "muzzle" direction: mean z of the vertices at 55-70% of the height
// (the muzzle sticks out there), relative to the pivot. Sign = facing.
function knightFacingZ(pts) {
  const { min, max } = bbox(pts);
  const h = max[1] - min[1];
  const band = pts.filter((p) => p[1] >= min[1] + 0.55 * h && p[1] <= min[1] + 0.70 * h);
  return band.reduce((s, p) => s + p[2], 0) / band.length;
}

function triangles(doc) {
  let t = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    t += (prim.getIndices() ? prim.getIndices().getCount() : prim.getAttribute('POSITION').getCount()) / 3;
  }
  return t;
}

function trianglesPerNode(doc) {
  const out = {};
  for (const node of doc.getRoot().listNodes()) {
    const m = node.getMesh();
    if (!m) continue;
    out[node.getName()] = m.listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
  }
  return out;
}

// glTF-Transform 4.5.1 quantize() only declares KHR_mesh_quantization when
// POSITION is quantized (isQuantizedPrimitive looks at POSITION's type for every
// semantic). We quantize NORMAL/TEXCOORD_0 only, so declare it ourselves: int8
// normals and uint16 UVs are not valid core glTF without the extension.
function declareQuantization(doc) {
  const FLOAT = 5126;
  const quantized = doc.getRoot().listMeshes().some((m) => m.listPrimitives().some((p) =>
    p.listSemantics().some((s) => p.getAttribute(s).getComponentType() !== FLOAT)));
  if (quantized) doc.createExtension(KHRMeshQuantization).setRequired(true);
  return quantized;
}

const check = (cond, msg) => { if (!cond) { console.error('[prep] FALHOU: ' + msg); process.exit(1); } };
const fmtB = (n) => n.toLocaleString('pt-BR') + ' B';
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');

// ---------------------------------------------------------------- measurements on the raw file

const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

async function readSource() {
  return io.read(SRC);
}

function findTemplates(doc) {
  const tmpl = {};
  let board = null;
  for (const node of doc.getRoot().listNodes()) {
    const m = /^piece_(pawn|knight|bishop|rook|queen|king)_(white|black)/.exec(node.getName());
    if (m) {
      const key = TYPE[m[1]] + '_' + (m[2] === 'white' ? 'w' : 'b');
      if (!tmpl[key]) tmpl[key] = node;
    } else if (node.getName() === 'board') {
      board = node;
    }
  }
  for (const k of ORDER) check(tmpl[k], `glTF sem a peça ${k}`);
  check(board, 'glTF sem o nó "board"');
  return { tmpl, board };
}

const src0 = await readSource();
const { tmpl: T0, board: B0 } = findTemplates(src0);

// Square size: the white king and queen stand on adjacent files.
const SQ = Math.abs(T0.k_w.getTranslation()[0] - T0.q_w.getTranslation()[0]);
const kingPts = meshPositions(T0.k_w.getMesh());
const kingBox = bbox(kingPts);
const KING_H_SQ = (kingBox.max[1] - kingBox.min[1]) / SQ;   // ~1.64 squares
const SHRINK = Math.min(1, KING_TARGET_H / KING_H_SQ);      // same formula as the spike
const PIECE_SCALE = SHRINK / SQ;
const BOARD_SCALE = 1 / SQ;

check(SQ > 0.05 && SQ < 0.07, `casa medida estranha: ${SQ}`);
const rawFacing = { w: Math.sign(knightFacingZ(meshPositions(T0.n_w.getMesh()))), b: Math.sign(knightFacingZ(meshPositions(T0.n_b.getMesh()))) };
check(rawFacing.w === +1 && rawFacing.b === -1,
  `o cavalo cru mudou de direção (branco ${rawFacing.w}, preto ${rawFacing.b}); revise ROTATE_Y_180`);

console.log('[prep] fonte:', SRC);
console.log(`[prep] casa SQ = ${SQ.toFixed(7)} m · rei = ${KING_H_SQ.toFixed(4)} casas · SHRINK = ${SHRINK.toFixed(5)} · escala peças = ${PIECE_SCALE.toFixed(4)} · escala tabuleiro = ${BOARD_SCALE.toFixed(4)}`);

// ---------------------------------------------------------------- pieces

async function buildPieces() {
  const doc = await readSource();
  const root = doc.getRoot();
  const { tmpl, board } = findTemplates(doc);
  const keep = new Set(Object.values(tmpl));
  const scene = root.getDefaultScene() || root.listScenes()[0];

  // Drop every node that is not a template (other copies + board).
  for (const node of root.listNodes()) if (!keep.has(node)) node.dispose();
  void board;

  const report = {};
  for (const key of ORDER) {
    const node = tmpl[key];
    const mesh = node.getMesh();
    // One primitive per piece (the bishop has 2 with the same material: its slit).
    const prims = mesh.listPrimitives();
    if (prims.length > 1) {
      const joined = joinPrimitives(prims);
      for (const p of prims) { mesh.removePrimitive(p); p.dispose(); }
      mesh.addPrimitive(joined);
    }
    const pivot = baseCentre(meshPositions(mesh));
    let m = mat4.translation(-pivot[0], -pivot[1], -pivot[2]);
    if (ROTATE_Y_180) m = mat4.mul(mat4.rotY180(), m);
    m = mat4.mul(mat4.scale(PIECE_SCALE), m);
    transformMesh(mesh, m);

    node.setName(key).setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
    mesh.setName(key);
    report[key] = { pivotOffsetSq: [pivot[0] / SQ, pivot[1] / SQ, pivot[2] / SQ].map((x) => +x.toFixed(4)) };
  }
  // Scene order = ORDER (only cosmetic, makes the file easy to read).
  for (const n of scene.listChildren()) scene.removeChild(n);
  for (const key of ORDER) scene.addChild(tmpl[key]);

  // Sanity checks on the final vertex data.
  for (const key of ORDER) {
    const pts = meshPositions(tmpl[key].getMesh());
    const b = bbox(pts);
    const foot = baseCentre(pts);
    check(Math.abs(b.min[1]) < 1e-5, `${key}: base fora de y=0 (${b.min[1]})`);
    check(Math.hypot(foot[0], foot[2]) < 1e-4, `${key}: pivô fora do centro da base`);
    report[key].height = +(b.max[1] - b.min[1]).toFixed(4);
    report[key].footprint = +Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]).toFixed(4);
  }
  const fw = knightFacingZ(meshPositions(tmpl.n_w.getMesh()));
  const fb = knightFacingZ(meshPositions(tmpl.n_b.getMesh()));
  check(fw < 0 && fb > 0, `cavalos olhando errado (branco z=${fw}, preto z=${fb})`);
  check(Math.abs(report.k_w.height - KING_TARGET_H) < 0.01, `rei com ${report.k_w.height} casas`);

  // Can black share geometry with white? Compare the vertex streams byte by byte.
  const share = {};
  for (const t of 'pnbrqk') {
    const pw = tmpl[t + '_w'].getMesh().listPrimitives()[0];
    const pb = tmpl[t + '_b'].getMesh().listPrimitives()[0];
    const same = (a, b) => a && b && Buffer.compare(Buffer.from(a.getArray().buffer, a.getArray().byteOffset, a.getArray().byteLength),
      Buffer.from(b.getArray().buffer, b.getArray().byteOffset, b.getArray().byteLength)) === 0;
    share[t] = {
      POSITION: same(pw.getAttribute('POSITION'), pb.getAttribute('POSITION')),
      NORMAL: same(pw.getAttribute('NORMAL'), pb.getAttribute('NORMAL')),
      TEXCOORD_0: same(pw.getAttribute('TEXCOORD_0'), pb.getAttribute('TEXCOORD_0')),
      indices: same(pw.getIndices(), pb.getIndices()),
    };
  }

  await doc.transform(
    prune(),
    dedup(),            // shares only accessors that are byte-identical (see `share`)
    quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: QUANT.normal, quantizeTexcoord: QUANT.texcoord }),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [PIECE_TEX_PX, PIECE_TEX_PX], quality: JPEG_QUALITY }),
    prune(),
  );
  check(declareQuantization(doc), 'peças: quantize não rodou');
  for (const n of root.listNodes()) {
    const t = n.getTranslation(), s = n.getScale(), r = n.getRotation();
    check(t.every((x) => x === 0) && s.every((x) => x === 1) && r[3] === 1, `${n.getName()}: transform não é identidade após quantize`);
  }
  doc.getRoot().getAsset().generator = 'Xadrez tools/prep-classico.mjs (glTF-Transform ' + PINNED['@gltf-transform/core'] + ')';
  return { doc, report, share };
}

// ---------------------------------------------------------------- board

async function buildBoard() {
  const doc = await readSource();
  const root = doc.getRoot();
  const { board } = findTemplates(doc);
  for (const node of root.listNodes()) if (node !== board) node.dispose();

  const mesh = board.getMesh();
  const b = bbox(meshPositions(mesh));
  // Board node has no transform in the raw file; the pieces stand on its top face.
  const m = mat4.mul(mat4.scale(BOARD_SCALE),
    mat4.translation(-(b.min[0] + b.max[0]) / 2, -b.max[1], -(b.min[2] + b.max[2]) / 2));
  transformMesh(mesh, m);
  board.setName('board').setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  mesh.setName('board');

  const nb = bbox(meshPositions(mesh));
  check(Math.abs(nb.max[1]) < 1e-5, 'tabuleiro: topo fora de y=0');
  check(Math.abs(nb.min[0] + nb.max[0]) < 1e-4 && Math.abs(nb.min[2] + nb.max[2]) < 1e-4, 'tabuleiro: não centrado');

  await doc.transform(
    prune(),
    dedup(),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: QUANT.normal, quantizeTexcoord: QUANT.texcoord }),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [BOARD_TEX_PX, BOARD_TEX_PX], quality: JPEG_QUALITY }),
    prune(),
  );
  check(declareQuantization(doc), 'tabuleiro: quantize não rodou');
  doc.getRoot().getAsset().generator = 'Xadrez tools/prep-classico.mjs (glTF-Transform ' + PINNED['@gltf-transform/core'] + ')';
  return {
    doc,
    report: {
      halfSizeSq: +(nb.max[0]).toFixed(4),
      thicknessSq: +(-nb.min[1]).toFixed(4),
    },
  };
}

// ---------------------------------------------------------------- write + report

async function writeGlb(doc, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(file, bytes);
  return bytes;
}

function textureReport(doc) {
  return doc.getRoot().listTextures().map((t) => {
    const s = t.getSize();
    return `${t.getName()} ${s[0]}x${s[1]} ${t.getMimeType()} ${fmtB(t.getImage().byteLength)}`;
  });
}

const pieces = await buildPieces();
const boardOut = await buildBoard();
const piecesBytes = await writeGlb(pieces.doc, OUT_PIECES);
const boardBytes = await writeGlb(boardOut.doc, OUT_BOARD);

console.log('\n[prep] ' + OUT_PIECES);
console.log(`  ${fmtB(piecesBytes.byteLength)} (meta ≤ ${fmtB(BUDGET.pieces)}) · md5 ${md5(piecesBytes)}`);
console.log(`  triângulos: ${triangles(pieces.doc)} nos 12 moldes · ${JSON.stringify(trianglesPerNode(pieces.doc))}`);
console.log('  texturas: \n    ' + textureReport(pieces.doc).join('\n    '));
console.log('  peças (altura e largura em casas, deslocamento do pivô cru em casas):');
for (const k of ORDER) console.log(`    ${k}: h=${pieces.report[k].height} w=${pieces.report[k].footprint} pivô=${pieces.report[k].pivotOffsetSq}`);
console.log('  branca = preta (bytes iguais, compartilhado pelo dedup):');
for (const [t, s] of Object.entries(pieces.share)) console.log(`    ${t}: ${Object.entries(s).map(([k, v]) => k + '=' + (v ? 'sim' : 'não')).join(' ')}`);

console.log('\n[prep] ' + OUT_BOARD);
console.log(`  ${fmtB(boardBytes.byteLength)} (meta ≤ ${fmtB(BUDGET.board)}) · md5 ${md5(boardBytes)}`);
console.log(`  triângulos: ${triangles(boardOut.doc)} · meia largura ${boardOut.report.halfSizeSq} casas · espessura ${boardOut.report.thicknessSq} casas`);
console.log('  texturas: \n    ' + textureReport(boardOut.doc).join('\n    '));

let over = false;
if (piecesBytes.byteLength > BUDGET.pieces) { console.warn(`[prep] AVISO: ${OUT_PIECES} passou da meta.`); over = true; }
if (boardBytes.byteLength > BUDGET.board) { console.warn(`[prep] AVISO: ${OUT_BOARD} passou da meta.`); over = true; }
console.log(over ? '\n[prep] gerado, MAS acima da meta.' : '\n[prep] ok.');
