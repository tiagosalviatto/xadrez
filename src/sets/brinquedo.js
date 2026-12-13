// Brinquedo set: chubby, low-poly "toy" chess pieces built only from three.js
// primitives (no asset files). ES module that does NOT import 'three': the
// caller passes the THREE namespace in.
//
//   import { createBrinquedoSet } from './sets/brinquedo.js';
//   const set = createBrinquedoSet(THREE);
//   const wn = set.makePiece('n', 'w');   // new Object3D, base at y=0
//
// Conventions (shared with the other sets):
//   1 square = 1 unit, piece base at y=0, centered on x=z=0 in local space.
//   The white knight looks toward -z, the black one toward +z.
//
// Structure of a piece returned by makePiece:
//   root (Group, free for the game to move/rotate/scale)
//     └ pivot (Group, rotation.y = PI for black)
//         ├ body   (Mesh, merged geometry, body material)
//         ├ accent (Mesh, merged geometry, accent material)
//         └ eye    (Mesh, knight only)
// Geometry is built once per piece type and materials once per color; every
// makePiece call only creates Mesh/Group wrappers that share them.

// Filled by createBrinquedoSet (measured from the generated geometry).
export const BRINQUEDO_INFO = {
  targetHeights: { p: 0.65, r: 0.8, n: 0.9, b: 1.0, q: 1.15, k: 1.3 },
  heights: {},        // measured max y per type (units = squares)
  baseDiameters: {},  // measured base diameter per type
  triangles: {},      // triangles per piece (all meshes of one piece)
};

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const PART_KEYS = ['body', 'accent', 'eye'];

// Ivory + coral against navy + mustard. Body colors carry the light/dark
// contrast; accents are small (collars, crown balls, mane, mitre slit).
const PALETTE = {
  w: { body: 0xf3e6c8, accent: 0xff6a55, eye: 0x2b211c },
  b: { body: 0x1e2a47, accent: 0xf0b62e, eye: 0xfff4dc },
};

const LATHE_SEG = 16;   // radial segments of turned bodies (plenty at ~47 px/square)
const SMALL_SEG = 10;   // radial segments of small round parts

export function createBrinquedoSet(THREE) {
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
  function roundProfile(corners, defSteps = 2) {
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

  function lathe(corners, seg = LATHE_SEG, steps = 2) {
    return place(new THREE.LatheGeometry(roundProfile(corners, steps), seg));
  }

  function sphere(r, p, s, wSeg = SMALL_SEG, hSeg = 6) {
    return place(new THREE.SphereGeometry(r, wSeg, hSeg), p, [0, 0, 0], s || [1, 1, 1]);
  }

  function torus(R, tube, y, tubSeg = LATHE_SEG, radSeg = 5) {
    // TorusGeometry lies in the xy plane; turn it flat (xz plane).
    return place(new THREE.TorusGeometry(R, tube, radSeg, tubSeg), [0, y, 0], [Math.PI / 2, 0, 0]);
  }

  // Capsule whose axis goes from point a to point b (cap centers).
  function capsule(r, a, b, radSeg = SMALL_SEG, capSeg = 2) {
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

  // Merges position+normal of several geometries into one indexed geometry.
  function mergeParts(parts) {
    let vCount = 0, iCount = 0;
    for (const g of parts) {
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let vo = 0, io = 0;
    for (const g of parts) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      // Copy triangles, skipping degenerate ones (lathe/capsule poles).
      const pa = g.attributes.position.array;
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
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setIndex(new THREE.BufferAttribute(idx.slice(0, io), 1));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }

  // Shared chubby pedestal: wide rounded foot, then a cove up to `topR`.
  function foot(R, topR, topY) {
    return [
      [0, 0, 0],
      [R, 0, 0.03],
      [R, 0.075, 0.04],
      [R - 0.08, 0.13, 0.05],
      [topR, topY, 0.06],
    ];
  }

  // ---------- pieces (built facing -z, i.e. as white) ----------

  function buildPawn() {
    const body = [
      lathe([...foot(0.3, 0.13, 0.22), [0.1, 0.4, 0.03], [0, 0.42, 0]]),
      sphere(0.165, [0, 0.485, 0], null, 14, 9),
    ];
    const accent = [torus(0.11, 0.045, 0.385)];
    return { body, accent };
  }

  function buildRook() {
    const body = [
      lathe([
        ...foot(0.32, 0.2, 0.22),
        [0.205, 0.55, 0.04],
        [0.265, 0.6, 0.03],
        [0.265, 0.665, 0.02],
        [0.16, 0.665, 0.02],
        [0.15, 0.63, 0.02],
        [0, 0.63, 0],
      ]),
    ];
    // 4 crenellations: beveled annular sectors standing on the rim.
    const bevel = 0.022;
    const rOut = 0.265 - bevel, rIn = 0.165 + bevel;
    const span = (Math.PI * 2) / 4;
    const arc = span * 0.58;
    for (let i = 0; i < 4; i++) {
      // Merlons centered on the diagonals, so the gaps face the four sides.
      const a0 = Math.PI / 4 + i * span - arc / 2, a1 = a0 + arc;
      const sh = new THREE.Shape();
      sh.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      sh.lineTo(Math.cos(a0) * rOut, Math.sin(a0) * rOut);
      sh.absarc(0, 0, rOut, a0, a1, false);
      sh.lineTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
      sh.absarc(0, 0, rIn, a1, a0, true);
      const depth = 0.8 - 0.665 - 2 * bevel;
      const g = new THREE.ExtrudeGeometry(sh, {
        depth, curveSegments: 2, bevelEnabled: true, bevelThickness: bevel,
        bevelSize: bevel, bevelSegments: 1,
      });
      // Shape is in xy, extruded along +z: stand it up (z -> y).
      body.push(place(g, [0, 0.665 + bevel - 0.012, 0], [-Math.PI / 2, 0, 0]));
    }
    const accent = [torus(0.205, 0.035, 0.55)];
    return { body, accent };
  }

  function buildBishop() {
    const body = [
      lathe([...foot(0.3, 0.135, 0.24), [0.1, 0.47, 0.03], [0, 0.49, 0]]),
      // Mitre: elongated ball.
      sphere(0.16, [0, 0.715, 0], [1, 1.38, 1], 14, 10),
      sphere(0.055, [0, 0.955, 0], null, 8, 5),
    ];
    // Slanted slit, drawn as a thin accent disc that cuts through the mitre and
    // pokes out of its surface. Built in unit-sphere space and then given the
    // same non-uniform scale as the mitre, so it hugs the ellipsoid.
    const tilt = 0.7, off = 0.3, rr = Math.sqrt(1 - off * off) * 1.035;
    const slit = new THREE.CylinderGeometry(rr, rr, 0.22, 24, 1);
    place(slit, [0, off, 0]);                       // offset along local up
    place(slit, [0, 0, 0], [0, 0, tilt]);            // tilt the plane
    place(slit, [0, 0.715, 0], [0, 0, 0], [0.16, 0.16 * 1.38, 0.16]);
    const accent = [torus(0.115, 0.045, 0.47), slit];
    return { body, accent };
  }

  function buildQueen() {
    const body = [
      lathe([
        ...foot(0.33, 0.15, 0.27),
        [0.1, 0.6, 0.04],
        [0.205, 0.88, 0.03],
        [0.2, 0.925, 0.02],
        [0.12, 0.95, 0.03],
        [0.09, 1.0, 0.03],
        [0, 1.02, 0],
      ]),
      sphere(0.07, [0, 1.08, 0], null, 10, 6),
    ];
    const accent = [torus(0.115, 0.045, 0.6)];
    // Crown of balls around the rim.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      accent.push(sphere(0.05, [Math.cos(a) * 0.19, 0.935, Math.sin(a) * 0.19], null, 6, 4));
    }
    return { body, accent };
  }

  function buildKing() {
    const body = [
      lathe([
        ...foot(0.34, 0.16, 0.28),
        [0.115, 0.64, 0.04],
        [0.215, 0.96, 0.03],
        [0.215, 1.005, 0.02],
        [0.13, 1.04, 0.04],
        [0, 1.065, 0],
      ]),
    ];
    const accent = [
      torus(0.13, 0.048, 0.64),
      // Cross: two capsules (rounded toy cross), accent-colored so it pops
      // from the high game camera. Arm along x, i.e. it faces z.
      capsule(0.052, [0, 1.05, 0], [0, 1.248, 0], 8, 2),
      capsule(0.05, [-0.1, 1.165, 0], [0.1, 1.165, 0], 8, 2),
    ];
    return { body, accent };
  }

  function buildKnight() {
    const body = [
      lathe([...foot(0.31, 0.2, 0.2), [0.17, 0.24, 0.02, 1], [0, 0.26, 0]], LATHE_SEG),
      // Chest: bulges forward (-z) like a Staunton knight.
      sphere(0.17, [0, 0.36, -0.035], [0.92, 1.15, 1], 10, 7),
      // Neck, leaning forward.
      capsule(0.135, [0, 0.32, 0.075], [0, 0.64, -0.01], 10, 3),
      // Head, pointing forward and down.
      capsule(0.12, [0, 0.765, 0.03], [0, 0.625, -0.17], 10, 3),
      // Muzzle: slightly wider bulb at the front.
      sphere(0.106, [0, 0.6, -0.215], [1.06, 0.92, 1], 10, 6),
    ];
    // Ears: accent-colored cones on top of the head, leaning back and out.
    // Colored so the "two ears" cue survives when seen from behind.
    const accent = [];
    for (const sx of [-1, 1]) {
      const ear = new THREE.ConeGeometry(0.055, 0.14, 8, 1);
      accent.push(place(ear, [sx * 0.068, 0.85, 0.05], [0.3, 0, -sx * 0.28]));
    }
    // Mane: stepped ridge of flattened tufts down the back of the neck.
    const tufts = [
      [0.835, 0.13], [0.74, 0.175], [0.645, 0.18], [0.55, 0.195], [0.455, 0.215], [0.365, 0.225],
    ];
    for (const [y, z] of tufts) accent.push(sphere(0.06, [0, y, z], [0.5, 1.35, 1], 7, 4));
    accent.push(torus(0.2, 0.035, 0.2));
    // Eyes.
    const eye = [];
    for (const sx of [-1, 1]) {
      eye.push(sphere(0.032, [sx * 0.098, 0.715, -0.1], null, 6, 4));
    }
    return { body, accent, eye };
  }

  const builders = { p: buildPawn, n: buildKnight, b: buildBishop, r: buildRook, q: buildQueen, k: buildKing };

  // ---------- caches ----------

  const geoCache = {};
  for (const t of TYPES) {
    const parts = builders[t]();
    const merged = {};
    let tris = 0;
    const box = new THREE.Box3();
    for (const key of PART_KEYS) {
      if (!parts[key] || !parts[key].length) continue;
      merged[key] = mergeParts(parts[key]);
      tris += merged[key].index.count / 3;
      box.union(merged[key].boundingBox);
    }
    geoCache[t] = merged;
    BRINQUEDO_INFO.triangles[t] = tris;
    BRINQUEDO_INFO.heights[t] = +box.max.y.toFixed(3);
    BRINQUEDO_INFO.baseDiameters[t] = +(box.max.x - box.min.x).toFixed(3);
  }

  const matCache = {};
  function materials(color) {
    if (matCache[color]) return matCache[color];
    const pal = PALETTE[color];
    const m = {
      body: new THREE.MeshStandardMaterial({ color: pal.body, roughness: 0.55, metalness: 0 }),
      accent: new THREE.MeshStandardMaterial({ color: pal.accent, roughness: 0.5, metalness: 0 }),
      eye: new THREE.MeshStandardMaterial({ color: pal.eye, roughness: 0.3, metalness: 0 }),
    };
    for (const k in m) m[k].name = `brinquedo-${color}-${k}`;
    matCache[color] = m;
    return m;
  }

  function makePiece(type, color) {
    const geos = geoCache[type];
    if (!geos) throw new Error(`brinquedo: unknown piece type "${type}"`);
    if (color !== 'w' && color !== 'b') throw new Error(`brinquedo: unknown color "${color}"`);
    const mats = materials(color);
    const root = new THREE.Group();
    root.name = `brinquedo-${color}${type}`;
    root.userData = { set: 'brinquedo', type, color };
    const pivot = new THREE.Group();
    pivot.name = 'pivot';
    if (color === 'b') pivot.rotation.y = Math.PI;
    for (const key of PART_KEYS) {
      if (!geos[key]) continue;
      const mesh = new THREE.Mesh(geos[key], mats[key]);
      mesh.name = key;
      mesh.castShadow = true;
      pivot.add(mesh);
    }
    root.add(pivot);
    return root;
  }

  return { id: 'brinquedo', name: 'Brinquedo', makePiece };
}
