// Latão set: "watchmaker's brass" chess pieces built only from three.js
// primitives (no asset files). ES module that does NOT import 'three': the
// caller passes the THREE namespace in (same pattern as brinquedo.js).
//
//   import { createLataoSet } from './sets/latao.js?v=...';
//   const set = createLataoSet(THREE);   // same object on every call
//   const wk = set.makePiece('k', 'w');   // new Object3D, base at y=0
//
// Conventions (shared with the other sets, F3 contract):
//   1 square = 1 unit, piece base at y=0, centred on x=z=0 in local space,
//   white knight looks toward -z, black toward +z, userData.height = top.
//
// Look (pipeline-sets run "latao", 2026-12-13, DEMO parameters): turned brass
// with CRISP edges (every profile segment is its own lathe band, so the
// normals break at each corner like a machined part), a few cut facets (pawn
// ball, bishop mitre), gear teeth on the rook and the queen, a knurled watch
// crown under the king's cross, and an extruded, bevelled knight head with a
// screw for an eye. Whites polished light brass, blacks darkened bronze close
// to graphite: TWO materials with the same features (one shader family),
// no maps, no vertex colours.
//
// Structure of a piece returned by makePiece:
//   root (Group, free for the game to move/rotate/scale)
//     └ body (Mesh: ONE merged geometry per type and colour, ONE material per colour)
// So a piece is 1 draw call; makePiece only creates a Group and a Mesh that
// share the cached geometry and material. Black geometry = white turned 180°
// around y (baked). Nothing is built at import time: only in createLataoSet.

export const LATAO_INFO = {
  heights: {},        // max y per type (units = squares)
  baseDiameters: {},  // base diameter per type
  triangles: {},      // triangles per piece
  vertices: {},       // vertices per piece
  buildMs: null,      // time of the last build (performance.now)
  palette: null,
};

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const KNIGHT_TURN = Math.PI / 3;   // same three-quarter turn as the other sets

// Stage 05 of the pipeline: metalness 1 put the whites' median luminance at
// 0.20 under the game's light (band: >= 0.45), so the brass is half metal.
const PALETTE = {
  w: { color: 0xf0dc9c, roughness: 0.34, metalness: 0.5 },  // light brass
  b: { color: 0x434133, roughness: 0.42, metalness: 0.6 },  // darkened bronze, almost graphite
};

const SEG = 20;        // radial segments of turned bands (smooth around)
const SMALL = 12;      // small turned parts

let cached = null;

export function createLataoSet(THREE) {
  if (cached && cached.THREE === THREE) return cached.set;
  const set = buildSet(THREE);
  cached = { THREE, set };
  return set;
}

function buildSet(THREE) {
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();

  function place(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    tmpE.set(r[0], r[1], r[2]);
    tmpQ.setFromEuler(tmpE);
    tmpP.set(p[0], p[1], p[2]);
    tmpS.set(s[0], s[1], s[2]);
    tmpM.compose(tmpP, tmpQ, tmpS);
    geo.applyMatrix4(tmpM);
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    return geo;
  }

  // Turned body with crisp edges: one 2-point lathe per profile segment
  // ([radius, y] from bottom to top), so each band has its own normals.
  function turned(profile, seg = SEG) {
    const out = [];
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      if (r0 < 1e-6 && r1 < 1e-6) continue;
      if (Math.abs(r0 - r1) < 1e-9 && Math.abs(y0 - y1) < 1e-9) continue;
      out.push(place(new THREE.LatheGeometry([new THREE.Vector2(r0, y0), new THREE.Vector2(r1, y1)], seg)));
    }
    return out;
  }

  // Flat-shaded (cut facets): every triangle its own normal.
  function faceted(geo) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.computeVertexNormals();
    return g;
  }

  // Ring with square teeth (gear / crenellation / knurl), extruded upward.
  function gear(rIn, rOut, rTooth, teeth, y, depth, fill, bevel = 0.012, steps = 2) {
    const sh = new THREE.Shape();
    const n = teeth * 2;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const r = i % 2 === 0 ? rTooth : rOut;
      const w = i % 2 === 0 ? fill : 1;   // tooth width share of its slot
      const c = (a0 + a1) / 2, h = (a1 - a0) / 2;
      const b0 = i % 2 === 0 ? c - h * w : a0, b1 = i % 2 === 0 ? c + h * w : a1;
      if (i === 0) sh.moveTo(Math.cos(b0) * r, Math.sin(b0) * r); else sh.lineTo(Math.cos(b0) * r, Math.sin(b0) * r);
      for (let k = 1; k <= steps; k++) {
        const a = b0 + (b1 - b0) * (k / steps);
        sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      if (i % 2 === 0 && w < 1) {
        // flank down to the root circle before the gap
        sh.lineTo(Math.cos(b1) * rOut, Math.sin(b1) * rOut);
        sh.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
      }
    }
    if (rIn > 0) {
      const hole = new THREE.Path();
      hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
      sh.holes.push(hole);
    }
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: depth - 2 * bevel, curveSegments: 6, bevelEnabled: bevel > 0, bevelThickness: bevel,
      bevelSize: bevel, bevelSegments: 1,
    });
    // shape in xy, extruded along +z: stand it up (z -> y)
    return place(g, [0, y + bevel, 0], [-Math.PI / 2, 0, 0]);
  }

  // Bevelled box (cross arms), centred at p.
  function block(w, h, d, p, bevel = 0.012) {
    const sh = new THREE.Shape();
    const x = w / 2 - bevel, y = h / 2 - bevel;
    sh.moveTo(-x, -y); sh.lineTo(x, -y); sh.lineTo(x, y); sh.lineTo(-x, y); sh.lineTo(-x, -y);
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: d - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
    });
    return place(g, [p[0], p[1], p[2] - d / 2 + bevel]);
  }

  // Common foot: base disc, chamfer, plinth, small cove up to the stem.
  const foot = (R) => [
    [0, 0], [R, 0], [R, 0.045], [R - 0.022, 0.067], [R - 0.022, 0.1], [R - 0.06, 0.125],
  ];

  // ---------- pieces (built facing -z, i.e. as white) ----------

  function buildPawn() {
    return [
      ...turned([...foot(0.29), [0.2, 0.15], [0.12, 0.31], [0.105, 0.4],
        [0.165, 0.415], [0.165, 0.448], [0.095, 0.47], [0, 0.47]]),
      // cut ball (facets: 10 around, 6 down)
      faceted(place(new THREE.SphereGeometry(0.152, 10, 7), [0, 0.592, 0])),
    ];
  }

  function buildRook() {
    return [
      ...turned([...foot(0.315), [0.205, 0.15], [0.18, 0.2], [0.2, 0.58],
        [0.255, 0.6], [0.268, 0.62], [0.268, 0.74], [0, 0.74]]),
      // crenellations as gear teeth on the parapet rim
      gear(0.175, 0.24, 0.268, 6, 0.735, 0.105, 0.62, 0.012, 2),
    ];
  }

  function buildBishop() {
    const parts = [
      ...turned([...foot(0.3), [0.19, 0.15], [0.11, 0.33], [0.095, 0.48],
        [0.16, 0.5], [0.16, 0.53], [0.09, 0.55], [0, 0.55]]),
      // mitre: a cut egg
      faceted(place(new THREE.SphereGeometry(0.155, 12, 8), [0, 0.735, 0], [0, 0, 0], [1, 1.36, 1])),
      // knob
      ...turned([[0, 0.93], [0.03, 0.935], [0.048, 0.965], [0.04, 0.995], [0, 1.005]], SMALL),
    ];
    // slanted slit: a thin bevelled blade through the mitre (reads as a cut edge)
    const tilt = 0.6;
    const blade = new THREE.CylinderGeometry(0.135, 0.135, 0.022, 20, 1);
    place(blade, [0, 0, 0], [0, 0, tilt]);
    place(blade, [0, 0.79, 0], [0, 0, 0], [1.16, 1.36, 1.16]);
    parts.push(blade);
    return parts;
  }

  function buildQueen() {
    return [
      ...turned([...foot(0.325), [0.21, 0.15], [0.12, 0.38], [0.1, 0.62],
        [0.165, 0.64], [0.165, 0.665], [0.115, 0.685], [0.2, 0.9], [0.17, 0.92], [0, 0.92]]),
      // crown: a gear with 12 teeth
      gear(0.13, 0.19, 0.215, 12, 0.905, 0.085, 0.55, 0.01, 1),
      // dome and ball
      ...turned([[0, 0.92], [0.135, 0.92], [0.12, 0.99], [0.06, 1.035], [0, 1.045]], SEG),
      faceted(place(new THREE.SphereGeometry(0.052, 8, 6), [0, 1.1, 0])),
    ];
  }

  function buildKing() {
    return [
      ...turned([...foot(0.34), [0.22, 0.15], [0.13, 0.42], [0.11, 0.68],
        [0.175, 0.7], [0.175, 0.73], [0.12, 0.75], [0.215, 1.0], [0.225, 1.03], [0.19, 1.05],
        [0.12, 1.08], [0.075, 1.085], [0, 1.085]]),
      // watch crown: knurled (24 fine teeth)
      gear(0, 0.06, 0.07, 24, 1.08, 0.065, 0.5, 0.006, 1),
      // cross
      block(0.07, 0.19, 0.07, [0, 1.235, 0], 0.012),
      block(0.2, 0.064, 0.07, [0, 1.25, 0], 0.012),
    ];
  }

  // Knight head: a side outline (u = forward = -z, y), extruded along x.
  const KNIGHT_OUTLINE = [
    [-0.17, 0.12], [-0.2, 0.3], [-0.2, 0.45], [-0.15, 0.6], [-0.09, 0.72], [-0.07, 0.82],
    [-0.035, 0.93], [0.0, 0.86], [0.05, 0.84], [0.14, 0.78], [0.26, 0.66], [0.3, 0.6],
    [0.3, 0.55], [0.25, 0.52], [0.13, 0.53], [0.08, 0.47], [0.13, 0.38], [0.18, 0.26], [0.17, 0.12],
  ];
  function buildKnight() {
    const sh = new THREE.Shape();
    KNIGHT_OUTLINE.forEach(([u, y], i) => (i ? sh.lineTo(u, y) : sh.moveTo(u, y)));
    const T = 0.2, bevel = 0.035;
    const head = new THREE.ExtrudeGeometry(sh, {
      depth: T - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
    });
    // shape x = u (forward) -> -z; shape y -> y; extrusion z -> x (centred)
    head.translate(0, 0, -(T - 2 * bevel) / 2);
    place(head, [0, 0, 0], [0, Math.PI / 2, 0]);   // x(u) -> -z, z -> x
    const parts = [
      ...turned([...foot(0.31), [0.22, 0.15], [0.2, 0.18], [0, 0.18]]),
      head,
    ];
    // screw "eyes" on both sides, and a mane ridge (stepped) on the back
    for (const sx of [-1, 1]) {
      parts.push(place(new THREE.CylinderGeometry(0.032, 0.032, 0.03, SMALL, 1), [sx * (T / 2 + 0.005), 0.72, -0.08], [0, 0, Math.PI / 2]));
    }
    for (const [y, z] of [[0.36, 0.205], [0.5, 0.19], [0.63, 0.135]]) {
      parts.push(block(0.11, 0.09, 0.06, [0, y, z], 0.01));
    }
    return parts;
  }

  const builders = { p: buildPawn, n: buildKnight, b: buildBishop, r: buildRook, q: buildQueen, k: buildKing };

  // Merges position + normal of several geometries into one indexed geometry:
  // vertices with the same position AND normal are welded (ExtrudeGeometry is
  // not indexed; welding keeps the crisp edges, whose normals differ), and
  // degenerate triangles are skipped. flip = turn 180° around y (black).
  function merge(parts, flip) {
    let vMax = 0, iCount = 0;
    for (const g of parts) {
      vMax += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(vMax * 3);
    const nor = new Float32Array(vMax * 3);
    const idx = new Uint32Array(iCount);
    const s = flip ? -1 : 1;
    const seen = new Map();
    let vn = 0, io = 0;
    for (const g of parts) {
      const c = g.attributes.position.count;
      const pa = g.attributes.position.array, na = g.attributes.normal.array;
      const remap = new Uint32Array(c);
      for (let i = 0; i < c; i++) {
        const px = s * pa[i * 3], py = pa[i * 3 + 1], pz = s * pa[i * 3 + 2];
        const nx = s * na[i * 3], ny = na[i * 3 + 1], nz = s * na[i * 3 + 2];
        const key = Math.round(px * 1e5) + ',' + Math.round(py * 1e5) + ',' + Math.round(pz * 1e5) + ',' +
          Math.round(nx * 1e3) + ',' + Math.round(ny * 1e3) + ',' + Math.round(nz * 1e3);
        let v = seen.get(key);
        if (v === undefined) {
          v = vn++;
          seen.set(key, v);
          pos[v * 3] = px; pos[v * 3 + 1] = py; pos[v * 3 + 2] = pz;
          nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
        }
        remap[i] = v;
      }
      const ia = g.index ? g.index.array : null;
      const n = ia ? ia.length : c;
      for (let i = 0; i < n; i += 3) {
        const i0 = ia ? ia[i] : i, i1 = ia ? ia[i + 1] : i + 1, i2 = ia ? ia[i + 2] : i + 2;
        const ux = pa[i1 * 3] - pa[i0 * 3], uy = pa[i1 * 3 + 1] - pa[i0 * 3 + 1], uz = pa[i1 * 3 + 2] - pa[i0 * 3 + 2];
        const wx = pa[i2 * 3] - pa[i0 * 3], wy = pa[i2 * 3 + 1] - pa[i0 * 3 + 1], wz = pa[i2 * 3 + 2] - pa[i0 * 3 + 2];
        const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
        if (cx * cx + cy * cy + cz * cz < 1e-14) continue;
        idx[io++] = remap[i0]; idx[io++] = remap[i1]; idx[io++] = remap[i2];
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, vn * 3), 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, vn * 3), 3));
    const I = vn > 65535 ? idx.slice(0, io) : Uint16Array.from(idx.subarray(0, io));
    out.setIndex(new THREE.BufferAttribute(I, 1));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }

  const geoCache = { w: {}, b: {} };
  for (const t of TYPES) {
    const parts = builders[t]();
    geoCache.w[t] = merge(parts, false);
    geoCache.b[t] = merge(parts, true);
    for (const g of parts) g.dispose();
    const gw = geoCache.w[t];
    LATAO_INFO.triangles[t] = gw.index.count / 3;
    LATAO_INFO.vertices[t] = gw.attributes.position.count;
    LATAO_INFO.heights[t] = +gw.boundingBox.max.y.toFixed(3);
    LATAO_INFO.baseDiameters[t] = +(gw.boundingBox.max.x - gw.boundingBox.min.x).toFixed(3);
  }
  LATAO_INFO.palette = PALETTE;

  // Two materials, same features (one shader program family).
  const materials = {};
  for (const c of ['w', 'b']) {
    materials[c] = new THREE.MeshStandardMaterial({ ...PALETTE[c] });
    materials[c].name = 'latao-' + c;
  }

  function makePiece(type, color) {
    if (color !== 'w' && color !== 'b') throw new Error(`latao: cor desconhecida "${color}"`);
    const geo = geoCache[color][type];
    if (!geo) throw new Error(`latao: peça desconhecida "${type}"`);
    const root = new THREE.Group();
    root.name = `latao-${color}${type}`;
    root.userData = { set: 'latao', type, color, height: LATAO_INFO.heights[type] };
    const mesh = new THREE.Mesh(geo, materials[color]);
    mesh.name = 'body';
    if (type === 'n') mesh.rotation.y = KNIGHT_TURN;
    root.add(mesh);
    return root;
  }

  function dispose() {
    for (const c in geoCache) for (const t in geoCache[c]) geoCache[c][t].dispose();
    for (const c in materials) materials[c].dispose();
  }

  LATAO_INFO.buildMs = +((typeof performance !== 'undefined' ? performance : Date).now() - t0).toFixed(2);
  // id / name / motion come from src/sets/manifest.js through the registry.
  return { id: 'latao', name: 'LATÃO', makePiece, dispose, info: LATAO_INFO };
}
