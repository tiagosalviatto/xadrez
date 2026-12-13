// tools/prep-classico.config.mjs — the Clássico pieces through the generic
// tools/prep-set.mjs (F5). Same numbers as tools/prep-classico.mjs, so
//     node tools/prep-set.mjs tools/prep-classico.config.mjs --out <tmp>/pecas.glb
// must give the same bytes as assets/classico/pecas-v1.glb (md5 0afdaec3…).
// The Mármore board is still made only by tools/prep-classico.mjs.
// Model for a new set: copy to tools/prep-<id>.config.mjs and change the fields.

export default {
  id: 'classico',
  src: 'assets/classico/raw-1k/chess_set_1k.gltf',
  out: 'assets/classico/pecas-v1.glb',
  // piece_<type>_<white|black>[_NN]: the first node of each type and colour.
  map: {
    pattern: '^piece_(pawn|knight|bishop|rook|queen|king)_(white|black)',
    type: { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' },
    color: { white: 'w', black: 'b' },
  },
  // Raw white knight looks to +z, black to -z; the game wants the opposite.
  knightRaw: { w: +1, b: -1 },
  rotateY: 180,
  kingHeight: 1.35,
  // Square = distance between the white king and queen nodes (adjacent files);
  // pieces shrunk so the king is 1.35 squares (never enlarged).
  scale: { square: ['k_w', 'q_w'], axis: 0, range: [0.05, 0.07] },
  texPx: 512,
  jpegQ: 85,
  quant: { normal: 8, texcoord: 12 },
  generator: 'Xadrez tools/prep-classico.mjs (glTF-Transform 4.5.1)',
};
