// Brinquedo set: chunky, matte "toy" chess pieces built only from three.js
// primitives (no asset files). ES module that does NOT import 'three': the
// caller passes the THREE namespace in.
//
//   import { createBrinquedoSet } from './sets/brinquedo.js?v=f4c';
//   const set = createBrinquedoSet(THREE);   // same object on every call
//   const wn = set.makePiece('n', 'w');       // new Object3D, base at y=0
//
// Conventions (shared with the other sets, F3 contract):
//   1 square = 1 unit, piece base at y=0, centred on x=z=0 in local space,
//   white knight looks toward -z, black toward +z, userData.height = top.
//
// Look (F3): cream whites, graphite blacks, ONE accent colour per piece type
// (the same on both sides, so the type also reads by colour): pawn mint,
// knight orange, bishop violet, rook sky blue, queen pink, king gold. Big
// heads, fat rounded feet, soft lathe profiles, matte plastic.
//
// Structure of a piece returned by makePiece:
//   root (Group, free for the game to move/rotate/scale)
//     └ body (Mesh: ONE merged geometry per type and colour, with vertex
//             colours for body / accent / eyes; ONE material for the whole set)
// So a piece is 1 draw call, and every makePiece call only creates a Group
// and a Mesh that share the cached geometry and the shared material.
// The black geometry is the white one turned 180° around y (baked).

// Filled by createBrinquedoSet (measured from the generated geometry).
export const BRINQUEDO_INFO = {
  heights: {},        // max y per type (units = squares)
  baseDiameters: {},  // base diameter per type
  triangles: {},      // triangles per piece
  palette: null,      // {body:{w,b}, accent:{p..k}, eye, pupil} as 0xRRGGBB
};

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];

// Art pass (F3): knights turned 60 degrees to their player's left (white
// toward -x, black toward +x), a three-quarter profile from either camera
// instead of "seen from behind / head-on". Same angle as the Clássico set
// (classico.js KNIGHT_TURN); the muzzle still points to the opponent's side.
const KNIGHT_TURN = Math.PI / 3;

const PALETTE = {
  body: { w: 0xf3e6cc, b: 0x434957 },     // cream / graphite
  accent: {
    p: 0x2fbf8c,   // mint
    n: 0xff8a3a,   // orange
    b: 0x9a74f0,   // violet
    r: 0x3a9cf0,   // sky blue
    q: 0xff5a7c,   // pink
    k: 0xffc22e,   // gold
  },
  eye: 0xfffbf2,
  pupil: 0x1c1d24,
};

const LATHE_SEG = 24;   // radial segments of turned bodies
const SMALL_SEG = 12;   // radial segments of small round parts

// One set per THREE namespace: view3d, the registry and the benches all get
// the same geometries and material (no duplicated GPU buffers).
let cached = null;

export function createBrinquedoSet(THREE) {
  if (cached && cached.THREE === THREE) return cached.set;
  const set = buildSet(THREE);
  cached = { THREE, set };
  return set;
}

function buildSet(THREE) {
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();

  // ---------- geometry helpers ----------

  // Applies position / euler rotation / scale to a geometry in place and drops
  // the uv attribute (no textures in this set).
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

  // Turns a polyline [[x, y, cornerRadius, steps?], ...] (x = radius,
  // y = height, bottom to top) into a smooth profile by replacing every
  // interior corner with a quadratic bezier. Gives the soft, molded look.
  function roundProfile(corners, defSteps = 3) {
    const out = [];
    const n = corners.length;
    for (let i = 0; i < n; i++) {
      const [x, y, rr = 0, steps = defSteps] = corners[i];
      if (i === 0 || i === n - 1 || rr <= 0) { out.push(new THREE.Vector2(x, y)); continue; }
      const [ax, ay] = corners[i - 1];
      const [bx, by] = corners[i + 1];
      const la = Math.hypot(ax - x, ay - y);
      const lb = Math.hypot(bx - x, by - y);
      const r = Math.min(rr, la * 0.5, lb * 0.5);
      const sx = x + (ax - x) / la * r, sy = y + (ay - y) / la * r;
      const ex = x + (bx - x) / lb * r, ey = y + (by - y) / lb * r;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, u = 1 - t;
        out.push(new THREE.Vector2(
          u * u * sx + 2 * u * t * x + t * t * ex,
          u * u * sy + 2 * u * t * y + t * t * ey));
      }
    }
    return out;
  }

  function lathe(corners, seg = LATHE_SEG, steps = 3) {
    return place(new THREE.LatheGeometry(roundProfile(corners, steps), seg));
  }

  function sphere(r, p, s, wSeg = SMALL_SEG, hSeg = 8) {
    return place(new THREE.SphereGeometry(r, wSeg, hSeg), p, [0, 0, 0], s || [1, 1, 1]);
  }

  function torus(R, tube, y, tubSeg = LATHE_SEG, radSeg = 6) {
    // TorusGeometry lies in the xy plane; turn it flat (xz plane).
    return place(new THREE.TorusGeometry(R, tube, radSeg, tubSeg), [0, y, 0], [Math.PI / 2, 0, 0]);
  }

  // Capsule whose axis goes from point a to point b (cap centres).
  function capsule(r, a, b, radSeg = SMALL_SEG, capSeg = 3) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    const geo = new THREE.CapsuleGeometry(r, len, capSeg, radSeg);
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    tmpQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    tmpP.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    tmpS.set(1, 1, 1);
    tmpM.compose(tmpP, tmpQ, tmpS);
    geo.applyMatrix4(tmpM);
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    return geo;
  }

  // Merges position + normal of several parts into one indexed geometry with
  // a vertex colour per part. flip = turn 180° around y (black pieces).
  const _c = new THREE.Color();
  function mergeColored(parts, colorOf, flip) {
    let vCount = 0, iCount = 0;
    for (const { g } of parts) {
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const col = new Float32Array(vCount * 3);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    const s = flip ? -1 : 1;
    let vo = 0, io = 0;
    for (const { g, k } of parts) {
      const c = g.attributes.position.count;
      const pa = g.attributes.position.array;
      const na = g.attributes.normal.array;
      _c.setHex(colorOf(k));   // hex is sRGB; Color stores it linear (colour management)
      for (let i = 0; i < c; i++) {
        const o = (vo + i) * 3;
        pos[o] = s * pa[i * 3]; pos[o + 1] = pa[i * 3 + 1]; pos[o + 2] = s * pa[i * 3 + 2];
        nor[o] = s * na[i * 3]; nor[o + 1] = na[i * 3 + 1]; nor[o + 2] = s * na[i * 3 + 2];
        col[o] = _c.r; col[o + 1] = _c.g; col[o + 2] = _c.b;
      }
      // Copy triangles, skipping degenerate ones (lathe/capsule poles).
      const ia = g.index ? g.index.array : null;
      const n = ia ? ia.length : c;
      for (let i = 0; i < n; i += 3) {
        const i0 = ia ? ia[i] : i, i1 = ia ? ia[i + 1] : i + 1, i2 = ia ? ia[i + 2] : i + 2;
        const ux = pa[i1 * 3] - pa[i0 * 3], uy = pa[i1 * 3 + 1] - pa[i0 * 3 + 1], uz = pa[i1 * 3 + 2] - pa[i0 * 3 + 2];
        const wx = pa[i2 * 3] - pa[i0 * 3], wy = pa[i2 * 3 + 1] - pa[i0 * 3 + 1], wz = pa[i2 * 3 + 2] - pa[i0 * 3 + 2];
        const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
        if (cx * cx + cy * cy + cz * cz < 1e-14) continue;
        idx[io++] = i0 + vo; idx[io++] = i1 + vo; idx[io++] = i2 + vo;
      }
      vo += c;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx.slice(0, io), 1));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }

  // Shared chubby pedestal: a fat rounded puck, then a cove up to `topR`.
  function foot(R, topR, topY) {
    return [
      [0, 0, 0],
      [R, 0, 0.035],
      [R + 0.006, 0.07, 0.05],
      [R - 0.035, 0.115, 0.04],
      [R - 0.1, 0.15, 0.06],
      [topR, topY, 0.08],
    ];
  }

  // ---------- pieces (built facing -z, i.e. as white) ----------
  // Each builder returns [{g, k}] with k in 'body' | 'accent' | 'eye' | 'pupil'.

  const B = (g) => ({ g, k: 'body' });
  const A = (g) => ({ g, k: 'accent' });

  function buildPawn() {
    return [
      B(lathe([...foot(0.3, 0.135, 0.26), [0.11, 0.4, 0.04], [0, 0.42, 0]])),
      A(torus(0.13, 0.052, 0.395)),
      // Big round head.
      B(sphere(0.195, [0, 0.555, 0], null, 18, 12)),
    ];
  }

  function buildRook() {
    const parts = [
      B(lathe([
        ...foot(0.33, 0.215, 0.24),
        [0.2, 0.42, 0.06],
        [0.235, 0.57, 0.04],
        [0.235, 0.6, 0.02],
        [0, 0.6, 0],
      ])),
      // Chunky parapet: a rounded drum, a bit wider than the tower.
      B(lathe([
        [0, 0.58, 0],
        [0.285, 0.58, 0.03],
        [0.3, 0.62, 0.03],
        [0.3, 0.7, 0.03],
        [0.19, 0.7, 0.02],
        [0.18, 0.67, 0.02],
        [0, 0.67, 0],
      ], LATHE_SEG, 2)),
      A(torus(0.272, 0.032, 0.6)),
    ];
    // 4 crenellations: beveled annular sectors standing on the rim.
    const bevel = 0.025;
    const rOut = 0.3 - bevel, rIn = 0.185 + bevel;
    const span = (Math.PI * 2) / 4;
    const arc = span * 0.56;
    for (let i = 0; i < 4; i++) {
      // Merlons centred on the diagonals, so the gaps face the four sides.
      const a0 = Math.PI / 4 + i * span - arc / 2, a1 = a0 + arc;
      const sh = new THREE.Shape();
      sh.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      sh.lineTo(Math.cos(a0) * rOut, Math.sin(a0) * rOut);
      sh.absarc(0, 0, rOut, a0, a1, false);
      sh.lineTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
      sh.absarc(0, 0, rIn, a1, a0, true);
      const top = 0.84;
      const depth = top - 0.7 - 2 * bevel;
      const g = new THREE.ExtrudeGeometry(sh, {
        depth, curveSegments: 3, bevelEnabled: true, bevelThickness: bevel,
        bevelSize: bevel, bevelSegments: 1,
      });
      // Shape is in xy, extruded along +z: stand it up (z -> y).
      parts.push(A(place(g, [0, 0.7 + bevel - 0.01, 0], [-Math.PI / 2, 0, 0])));
    }
    // Little arched door on the front (-z) and the back: dark slot.
    for (const sz of [-1, 1]) {
      parts.push({ g: capsule(0.045, [0, 0.27, sz * 0.205], [0, 0.36, sz * 0.205], 8, 2), k: 'pupil' });
    }
    return parts;
  }

  function buildBishop() {
    const parts = [
      B(lathe([...foot(0.3, 0.14, 0.27), [0.1, 0.47, 0.04], [0, 0.49, 0]])),
      A(torus(0.12, 0.05, 0.475)),
      // Mitre: a plump egg.
      B(sphere(0.185, [0, 0.73, 0], [1, 1.32, 1], 18, 12)),
      // Knob on top.
      A(sphere(0.065, [0, 0.995, 0], null, 10, 7)),
    ];
    // Slanted slit: a thin accent disc through the mitre that pokes out of its
    // surface. Built in unit-sphere space and given the mitre's scale.
    const tilt = 0.65, off = 0.28, rr = Math.sqrt(1 - off * off) * 1.04;
    const slit = new THREE.CylinderGeometry(rr, rr, 0.24, 28, 1);
    place(slit, [0, off, 0]);
    place(slit, [0, 0, 0], [0, 0, tilt]);
    place(slit, [0, 0.73, 0], [0, 0, 0], [0.185, 0.185 * 1.32, 0.185]);
    parts.push(A(slit));
    return parts;
  }

  function buildQueen() {
    const parts = [
      B(lathe([
        ...foot(0.33, 0.155, 0.28),
        [0.11, 0.6, 0.05],
        [0.225, 0.88, 0.04],
        [0.22, 0.93, 0.02],
        [0.13, 0.95, 0.03],
        [0.1, 1.0, 0.03],
        [0, 1.02, 0],
      ])),
      A(torus(0.125, 0.05, 0.6)),
      // Ball on top.
      A(sphere(0.085, [0, 1.085, 0], null, 12, 8)),
    ];
    // Crown of chunky balls around the rim.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      parts.push(A(sphere(0.058, [Math.cos(a) * 0.205, 0.94, Math.sin(a) * 0.205], null, 8, 6)));
    }
    return parts;
  }

  function buildKing() {
    return [
      B(lathe([
        ...foot(0.34, 0.165, 0.29),
        [0.12, 0.64, 0.05],
        [0.23, 0.95, 0.03],
        [0.235, 1.0, 0.02],
        [0.14, 1.04, 0.05],
        [0, 1.065, 0],
      ])),
      A(torus(0.135, 0.052, 0.64)),
      // Crown band just under the top.
      A(torus(0.225, 0.04, 0.965)),
      // Chunky rounded cross; arm along x, so it faces z.
      A(capsule(0.06, [0, 1.05, 0], [0, 1.255, 0], 10, 3)),
      A(capsule(0.056, [-0.115, 1.165, 0], [0.115, 1.165, 0], 10, 3)),
    ];
  }

  function buildKnight() {
    const parts = [
      B(lathe([...foot(0.31, 0.2, 0.2), [0.18, 0.24, 0.02, 1], [0, 0.26, 0]])),
      A(torus(0.2, 0.04, 0.205)),
      // Chest: bulges forward (-z) like a Staunton knight.
      B(sphere(0.18, [0, 0.36, -0.035], [0.95, 1.12, 1], 12, 8)),
      // Neck, leaning forward.
      B(capsule(0.145, [0, 0.33, 0.08], [0, 0.64, -0.005], 12, 3)),
      // Head, pointing forward and down.
      B(capsule(0.135, [0, 0.77, 0.035], [0, 0.635, -0.18], 12, 3)),
      // Muzzle: a wider bulb at the front.
      B(sphere(0.12, [0, 0.6, -0.235], [1.08, 0.92, 1.05], 12, 8)),
      // Nostrils.
      { g: sphere(0.022, [-0.05, 0.615, -0.345], null, 6, 4), k: 'pupil' },
      { g: sphere(0.022, [0.05, 0.615, -0.345], null, 6, 4), k: 'pupil' },
    ];
    // Ears: cones on top of the head, leaning back and out.
    for (const sx of [-1, 1]) {
      const ear = new THREE.ConeGeometry(0.06, 0.16, 10, 1);
      parts.push(B(place(ear, [sx * 0.07, 0.875, 0.06], [0.3, 0, -sx * 0.3])));
    }
    // Mane: chunky accent tufts down the back of the neck, plus a forelock.
    const tufts = [
      [0.86, 0.12, 0.07], [0.77, 0.18, 0.07], [0.67, 0.2, 0.068], [0.57, 0.215, 0.066],
      [0.47, 0.23, 0.064], [0.375, 0.235, 0.06],
    ];
    for (const [y, z, r] of tufts) parts.push(A(sphere(r, [0, y, z], [0.62, 1.3, 1], 8, 5)));
    parts.push(A(sphere(0.055, [0, 0.85, -0.05], [0.8, 0.9, 1.2], 10, 6)));
    // Big cartoon eyes: white ball + dark pupil looking forward.
    for (const sx of [-1, 1]) {
      parts.push({ g: sphere(0.05, [sx * 0.108, 0.725, -0.095], null, 10, 7), k: 'eye' });
      parts.push({ g: sphere(0.026, [sx * 0.135, 0.725, -0.128], null, 8, 5), k: 'pupil' });
    }
    return parts;
  }

  const builders = { p: buildPawn, n: buildKnight, b: buildBishop, r: buildRook, q: buildQueen, k: buildKing };

  // ---------- caches ----------

  const geoCache = { w: {}, b: {} };
  for (const t of TYPES) {
    const parts = builders[t]();
    for (const c of ['w', 'b']) {
      const colorOf = (k) => (k === 'body' ? PALETTE.body[c] : k === 'accent' ? PALETTE.accent[t] : PALETTE[k]);
      geoCache[c][t] = mergeColored(parts, colorOf, c === 'b');
    }
    for (const { g } of parts) g.dispose();
    const gw = geoCache.w[t];
    BRINQUEDO_INFO.triangles[t] = gw.index.count / 3;
    BRINQUEDO_INFO.heights[t] = +gw.boundingBox.max.y.toFixed(3);
    BRINQUEDO_INFO.baseDiameters[t] = +(gw.boundingBox.max.x - gw.boundingBox.min.x).toFixed(3);
  }
  BRINQUEDO_INFO.palette = PALETTE;

  // One matte plastic material for the whole set (colours are per vertex).
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0,
  });
  material.name = 'brinquedo';

  function makePiece(type, color) {
    if (color !== 'w' && color !== 'b') throw new Error(`brinquedo: cor desconhecida "${color}"`);
    const geo = geoCache[color][type];
    if (!geo) throw new Error(`brinquedo: peça desconhecida "${type}"`);
    const root = new THREE.Group();
    root.name = `brinquedo-${color}${type}`;
    root.userData = { set: 'brinquedo', type, color, height: BRINQUEDO_INFO.heights[type] };
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'body';
    if (type === 'n') mesh.rotation.y = KNIGHT_TURN;
    root.add(mesh);
    return root;
  }

  // Accent colour of a piece type (0xRRGGBB), e.g. for confetti.
  const accentOf = (type) => PALETTE.accent[type] ?? PALETTE.accent.p;

  // Frees the GPU copies; the set stays usable (three.js uploads again on the
  // next render that needs it). Never called when a single piece is removed.
  function dispose() {
    for (const c in geoCache) for (const t in geoCache[c]) geoCache[c][t].dispose();
    material.dispose();
  }

  // No `motion` here (F5): the animation profile, particles, voice and name
  // shown in the lobby come from src/sets/manifest.js (the registry adds
  // them). Used without the registry (view3d's own fallback, the benches),
  // the set gets 'elastico' from the caller.
  return {
    id: 'brinquedo', name: 'BRINQUEDO', makePiece, accentOf, dispose, info: BRINQUEDO_INFO,
  };
}
