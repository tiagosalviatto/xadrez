// kit.js: soft shapes, materials, light and post of the arcade (grew from docs/arcade/render/kit.js).
// Real time three.js r185 (the chess game's own copy). No path tracing, no retouching.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const PAL = { pink: 0xff4f9a, sun: 0xffcf0f, sky: 0x2fa8ff, mint: 0x1fd6a0, violet: 0x8a5cf5, coral: 0xff7452, cream: 0xfff3e6, lilac: 0xcdb4ff, blush: 0xffb3d4, ice: 0xbfeaff, ink: 0x2a1746 };
export function rng(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- SDF -> smooth mesh (surface nets)
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const len = Math.hypot;
export const ell = (cx, cy, cz, a, b, c) => (x, y, z) => { x -= cx; y -= cy; z -= cz; const k0 = len(x / a, y / b, z / c), k1 = len(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
export const cap = (ax, ay, az, bx, by, bz, r1, r2 = r1) => (x, y, z) => { const dx = bx - ax, dy = by - ay, dz = bz - az; const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz))); return len(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (r1 + (r2 - r1) * t); };
export const blend = (parts) => (x, y, z) => { let d = parts[0][0](x, y, z); for (let i = 1; i < parts.length; i++) d = smin(d, parts[i][0](x, y, z), parts[i][1]); return d; };
export function grad(f, x, y, z, e = 0.004) { return V(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize(); }
export function netMesh(f, lo, hi, s) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / s) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [];
  const ix = (x, y, z) => x + nx * (y + ny * z);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) F[ix(x, y, z)] = f(lo[0] + x * s, lo[1] + y * s, lo[2] + z * s);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let c = 0, a = 0, b = 0, d = 0;
    for (let i = 0; i < 8; i++) for (const k of [1, 2, 4]) if (!(i & k)) {
      const j = i | k, q = (m) => F[ix(x + (m & 1), y + (m >> 1 & 1), z + (m >> 2))], u = q(i), v = q(j);
      if (u < 0 !== v < 0) { const t = u / (u - v); a += (i & 1) + (k === 1 ? t : 0); b += (i >> 1 & 1) + (k === 2 ? t : 0); d += (i >> 2) + (k === 4 ? t : 0); c++; }
    }
    if (!c) continue;
    let p = [lo[0] + (x + a / c) * s, lo[1] + (y + b / c) * s, lo[2] + (z + d / c) * s], g = grad(f, ...p), e = f(...p); p = [p[0] - g.x * e, p[1] - g.y * e, p[2] - g.z * e]; g = grad(f, ...p);
    id[ix(x, y, z)] = P.length / 3; P.push(...p); N.push(g.x, g.y, g.z);
  }
  const st = [1, nx, nx * ny];
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) for (let k = 0; k < 3; k++) {
    const i = ix(x, y, z), u = F[i] < 0, v = F[i + st[k]] < 0; if (u === v) continue;
    const p = st[(k + 1) % 3], q = st[(k + 2) % 3], A = id[i], B = id[i - p], C = id[i - p - q], D = id[i - q];
    if (u) I.push(A, B, C, A, C, D); else I.push(A, C, B, A, D, C);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

// Baked mesh (testes/assar.mjs) -> geometry.
export async function lerMalha(url) {
  let b; for (let i = 0; !b; i++) { // mobile networks drop requests: try again before giving up
    try { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); b = await r.arrayBuffer(); } catch (e) { if (i > 4) throw e; await new Promise(k => setTimeout(k, 400 * 2 ** i)); }
  }
  const d = new DataView(b), nv = d.getUint32(0, true), ni = d.getUint32(4, true), e = d.getFloat32(8, true), q = new Int16Array(b, 12, nv * 3), n = new Int8Array(b, 12 + nv * 6, nv * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(q, v => v / 32767 * e), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n, v => v / 127), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, 12 + nv * 9 + (nv * 9) % 2, ni), 1)); return g;
}

// ---------------------------------------------------------------- materials
// finish: vinil (inflatable), pelucia (soft velvet), goma (jelly). Pattern is drawn in object space, so it never blurs.
export const FIN = {
  vinil: { roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.2, sheen: 0.3, sss: 0.30, rim: 0.22 },
  pelucia: { roughness: 0.95, clearcoat: 0, clearcoatRoughness: 0.5, sheen: 1, sss: 0.34, rim: 0.5, fuzz: 1 },
  goma: { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0, sss: 0.62, rim: 0.6 },
};
export function soft(color, o = {}) {
  const f = { ...FIN[o.fin || 'vinil'], ...o }, m = new THREE.MeshPhysicalMaterial({ color, roughness: f.roughness, clearcoat: f.clearcoat, clearcoatRoughness: f.clearcoatRoughness, sheen: f.sheen, sheenRoughness: 0.45, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.55), map: o.map || null, bumpMap: o.bump || null, bumpScale: o.bs ?? 1 });
  const c2 = new THREE.Color(o.c2 ?? color), pat = o.pat || 'false';
  m.onBeforeCompile = (s) => {
    s.uniforms.c2 = { value: c2 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO; uniform vec3 c2; float hh(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.5); }
      float aa(float d){ float w=fwidth(d)*.8; return smoothstep(-w,w,d); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float k = float(${pat}); diffuseColor.rgb = mix(diffuseColor.rgb, c2, clamp(k,0.,1.)); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      ${f.fuzz ? 'normal = normalize(normal + (vec3(hh(floor(vO*110.)),hh(floor(vO*110.)+3.),hh(floor(vO*110.)+7.))-.5)*.30);' : ''}`)
      .replace('#include <opaque_fragment>', 'if (!(dot(outgoingLight, vec3(1.)) < 1e3)) outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>') // no black pixels on glossy silhouettes
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fr = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 2.6); vec3 b = diffuseColor.rgb; vec3 w = pow(b, vec3(.75));
        float pale = min(b.r,min(b.g,b.b)); totalEmissiveRadiance += b*(1.-.75*pale)*${f.sss.toFixed(3)}*.62 + mix(w, vec3(1.), .25)*fr*(1.-.6*pale)*${f.rim.toFixed(3)}; }`);
  };
  m.customProgramCacheKey = () => pat + (f.fuzz || 0) + f.sss + f.rim; return m;
}
export const gloss = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02, ...o });

// ---------------------------------------------------------------- puffy box (superellipse) and tubes
export function puff(w, h, d, r, seg = 10, bulge = 0) {
  const g = new THREE.BoxGeometry(1, 1, 1, seg * 2, seg * 2, seg * 2), p = g.attributes.position, H = [w / 2, h / 2, d / 2], v = V(0, 0, 0), c = V(0, 0, 0);
  const rr = Math.min(r, ...H), mp = (t, q) => { const a = Math.abs(t) * 2, e = 1 - rr / q; const b = a < 0.5 ? a * 2 * e : e + (1 - e) * Math.sin((a - 0.5) * Math.PI); return Math.sign(t) * b * q; };
  for (let i = 0; i < p.count; i++) {
    v.set(mp(p.getX(i), H[0]), mp(p.getY(i), H[1]), mp(p.getZ(i), H[2]));
    c.set(...[0, 1, 2].map(k => Math.max(-H[k] + rr, Math.min(H[k] - rr, v.getComponent(k))))); const l = v.clone().sub(c); if (l.lengthSq() > 1e-12) { l.setLength(rr); v.copy(c).add(l); }
    if (bulge) { const bx = 1 - (v.x / H[0]) ** 2, by = 1 - (v.y / H[1]) ** 2, bz = 1 - (v.z / H[2]) ** 2; v.x += Math.sign(v.x) * bulge * by * bz * Math.abs(v.x / H[0]); v.y += Math.sign(v.y) * bulge * bx * bz * Math.abs(v.y / H[1]); v.z += Math.sign(v.z) * bulge * bx * by * Math.abs(v.z / H[2]); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-5); m.computeVertexNormals(); return m;
}
// Tube along a curve with radius(t); `t` ends rounded by the radius function. Position attribute stays world; uv.x = arc length.
export function tube(curve, rad, n = 200, m = 28) {
  const L = curve.getLength(), P = [], U = [], I = [], up = V(0, 1, 0);
  for (let i = 0; i <= n; i++) { const t = i / n, p = curve.getPointAt(t), T = curve.getTangentAt(t); let S = V(0, 0, 0).crossVectors(T, up); if (S.lengthSq() < 1e-4) S.set(1, 0, 0); S.normalize(); const W = V(0, 0, 0).crossVectors(S, T), r = Math.max(0.003, rad(t, t * L, L));
    for (let j = 0; j <= m; j++) { const a = j / m * Math.PI * 2; P.push(p.x + (S.x * Math.cos(a) + W.x * Math.sin(a)) * r, p.y + (S.y * Math.cos(a) + W.y * Math.sin(a)) * r, p.z + (S.z * Math.cos(a) + W.z * Math.sin(a)) * r); U.push(t * L, j / m); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
export const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };

// ---------------------------------------------------------------- mascots
// One continuous body per mascot (smooth union), so there are no glued parts. Four silhouettes: the ears identify the player without colour.
export const WHO = {
  bolota: { c: PAL.pink, c2: 0xffd0e4, ear: 'urso' }, faisca: { c: PAL.sun, c2: 0xfff0b8, ear: 'chifre' },
  onda: { c: PAL.sky, c2: 0xd2f0ff, ear: 'coelho' }, broto: { c: PAL.mint, c2: 0xd6ffe6, ear: 'broto' },
};
const EARS = {
  urso: [[ell(-0.40, 1.50, 0, 0.19, 0.19, 0.13), 0.10], [ell(0.40, 1.50, 0, 0.19, 0.19, 0.13), 0.10]],
  coelho: [[cap(-0.2, 1.45, 0, -0.34, 2.02, -0.04, 0.12, 0.145), 0.12], [cap(0.2, 1.45, 0, 0.42, 1.86, 0.02, 0.12, 0.14), 0.12], [cap(0.42, 1.86, 0.02, 0.70, 1.76, 0.08, 0.14, 0.12), 0.08]],
  chifre: [[cap(-0.27, 1.45, 0, -0.42, 1.80, 0, 0.12, 0.045), 0.10], [cap(0.27, 1.45, 0, 0.42, 1.80, 0, 0.12, 0.045), 0.10], [cap(0, 1.52, 0.05, 0, 1.78, 0.02, 0.10, 0.04), 0.10]],
  broto: [[cap(0, 1.5, 0, 0.02, 1.76, 0, 0.055, 0.045), 0.12], [ell(-0.17, 1.86, 0, 0.2, 0.105, 0.09), 0.06], [ell(0.21, 1.90, 0, 0.2, 0.105, 0.09), 0.06]],
};
export function mascot(who, o = {}) {
  const w = WHO[who], a = o.arms || [[-0.86, 0.62, 0.16], [0.86, 0.62, 0.16]], l = o.legs || [[-0.25, 0.10, 0.09], [0.25, 0.10, 0.09]], G = new THREE.Group();
  const f = blend([[ell(0, 0.60, 0, 0.67, 0.50, 0.57), 0], [ell(0, 1.10, 0.02, 0.58, 0.47, 0.52), 0.34],
    [cap(-0.46, 0.74, 0.04, ...a[0], 0.13, 0.155), 0.14], [cap(0.46, 0.74, 0.04, ...a[1], 0.13, 0.155), 0.14],
    [cap(-0.23, 0.36, 0, ...l[0], 0.17, 0.15), 0.14], [cap(0.23, 0.36, 0, ...l[1], 0.17, 0.15), 0.14],
    [ell(l[0][0], l[0][1], l[0][2] + 0.07, 0.17, 0.125, 0.22), 0.1], [ell(l[1][0], l[1][1], l[1][2] + 0.07, 0.17, 0.125, 0.22), 0.1],
    [ell(0, 0.46, -0.50, 0.14, 0.14, 0.14), 0.12], ...EARS[w.ear]]);
  const body = mesh(o.malha || netMesh(f, [-1.25, -0.3, -0.85], [1.25, 2.3, 0.85], o.res || 0.032), soft(w.c, { fin: o.fin, c2: w.c2, pat: 'aa(1.-length((vO.xy-vec2(0.,.53))/vec2(.38,.31)))*step(0.,vO.z)' })); G.add(body);
  const at = (x, y) => { let z = 1; for (let i = 0; i < 60; i++) { const d = f(x, y, z); if (d < 0.001) break; z -= d * 0.7; } return [V(x, y, z), grad(f, x, y, z)]; };
  const stick = (g, m, x, y, out = 0, rz = 0) => { const [p, n] = at(x, y), q = mesh(g, m); q.position.copy(p).addScaledVector(n, out); q.lookAt(G.localToWorld(q.position.clone().add(n))); q.rotateZ(rz); q.castShadow = false; G.add(q); return q; };
  const S = new THREE.SphereGeometry(1, 32, 24), ink = gloss(PAL.ink), wh = new THREE.MeshBasicMaterial({ color: 0xffffff }), mood = o.mood || 'feliz';
  for (const s of [-1, 1]) {
    if (mood === 'uau' || mood === 'feliz') {
      stick(S, ink, s * 0.205, 1.17, 0, 0).scale.set(0.083, mood === 'uau' ? 0.135 : 0.118, 0.042);
      stick(S, wh, s * 0.205 + 0.026, 1.222, 0.036).scale.set(0.027, 0.033, 0.012); stick(S, wh, s * 0.205 - 0.026, 1.125, 0.036).scale.set(0.013, 0.015, 0.008);
    } else stick(new THREE.TorusGeometry(0.085, 0.026, 12, 24, Math.PI), ink, s * 0.205, 1.14, 0.004);
    stick(S, soft(new THREE.Color(w.c).lerp(new THREE.Color(0xff3f78), 0.45), { fin: 'vinil' }), s * 0.375, 1.035, -0.012).scale.set(0.085, 0.058, 0.024);
  }
  if (mood === 'uau') stick(S, gloss(0x7a1240), 0, 0.985, -0.004).scale.set(0.055, 0.07, 0.03);
  else { const b = new THREE.Shape(); b.moveTo(-0.105, 0.03); b.quadraticCurveTo(0, 0.005, 0.105, 0.03); b.bezierCurveTo(0.1, -0.13, -0.1, -0.13, -0.105, 0.03); stick(new THREE.ExtrudeGeometry(b, { depth: 0.012, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 4, curveSegments: 24 }), gloss(0x8a1546), 0, 1.02, -0.004); stick(S, soft(0xff7fa6), 0, 0.963, 0.02).scale.set(0.05, 0.026, 0.012); }
  if (o.sq) G.scale.set(1 / Math.sqrt(o.sq), o.sq, 1 / Math.sqrt(o.sq));
  G.userData.f = f; return G;
}

// ---------------------------------------------------------------- world, light
export function sky(scene, a = 0x6fd0ff, b = 0xffd9ee) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color(a) }, b: { value: new THREE.Color(b) } }, vertexShader: 'varying vec4 p; void main(){ p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p; }', fragmentShader: 'varying vec4 p; uniform vec3 a,b; void main(){ float y=p.y/p.w*.5+.5; gl_FragColor=vec4(mix(b,a,smoothstep(.0,1.,y)),1.);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; scene.add(m);
}
export function cloud(R, w = 3, c = 0xffffff) {
  const parts = [[ell(0, 0, 0, w * 0.5, w * 0.2, w * 0.24), 0]]; for (let i = 0; i < 6; i++) { const t = (i / 5 - 0.5) * 0.85, r = w * (0.13 + 0.12 * (1 - Math.abs(t) * 1.6) + R() * 0.04); parts.push([ell(t * w, r * 0.55, (R() - 0.5) * w * 0.2, r, r * 0.95, r), w * 0.05]); }
  return mesh(netMesh(blend(parts), [-w * 0.8, -w * 0.3, -w * 0.45], [w * 0.8, w * 0.55, w * 0.45], w / 34), soft(c, { fin: 'vinil', roughness: 0.7, clearcoat: 0, sss: 0.55, rim: 0.3 }));
}
export function studio(renderer, scene, o = {}) {
  const s = new THREE.Scene(); s.background = new THREE.Color(0xa9d8ff);
  const panel = (w, h, x, y, z, col, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(6, 5, -7, 9, 4, 0xfff4dc, 9); panel(3, 9, 11, 4, 4, 0xffffff, 3); panel(50, 50, 0, -8, 0, 0xffa9d6, 0.75); panel(14, 3, 0, 12, -8, 0xffffff, 3);
  if (renderer) scene.environment = new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture; scene.environmentIntensity = o.env ?? 0.5;
  const k = new THREE.DirectionalLight(0xfff0d2, o.keyI ?? 2.75), S = o.size ?? 9; k.position.set(...(o.keyPos ?? [-9, 17, 7])); k.castShadow = true; k.shadow.mapSize.set(4096, 4096);
  Object.assign(k.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 60 }); k.shadow.bias = -0.0003; k.shadow.normalBias = 0.03; k.shadow.radius = 6; scene.add(k, k.target);
  scene.add(new THREE.HemisphereLight(0xe6e2ff, 0xff9fd0, o.hemi ?? 0.62));
}

// ---------------------------------------------------------------- post: coloured AO, tilt-shift, bloom, tone map
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export class Post {
  constructor(r, w, h, { ao = 24, rep = 7, foco = 48, msaa = 4 } = {}) { // ao samples x rep rings, blur taps
    this.r = r; const mk = (W, H, s) => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: s });
    this.a = mk(w, h, msaa); this.a.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); this.b1 = mk(w >> 2, h >> 2, 0); this.b2 = mk(w >> 2, h >> 2, 0); this.w = w; this.h = h;
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.Camera();
    this.blur = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, th: { value: 0 } }, vertexShader: VS, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 d; uniform float th; void main(){ vec3 c=vec3(0.); float s=0.; for(int i=-10;i<=10;i++){ float w=exp(-float(i*i)/42.); vec3 k=texture2D(t,vUv+d*float(i)).rgb; if(!(k.r+k.g+k.b<1e4)) k=vec3(0.); c+=max(min(k,vec3(6.))-th,0.)*w; s+=w; } gl_FragColor=vec4(c/s,1.); }' });
    this.fin = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, z: { value: null }, b: { value: null }, px: { value: new THREE.Vector2(1 / w, 1 / h) }, inv: { value: null }, prj: { value: null }, foc: { value: 0.5 }, tilt: { value: 1 }, ao: { value: 1 }, rad: { value: 0.5 }, bloom: { value: 0.35 }, tint: { value: new THREE.Color(0x8d3f9a) } }, vertexShader: VS, fragmentShader: `
      varying vec2 vUv; uniform sampler2D t,z,b; uniform vec2 px; uniform mat4 inv,prj; uniform float foc,tilt,ao,rad,bloom; uniform vec3 tint;
      vec3 P(vec2 u){ vec4 p=inv*vec4(vec3(u,texture2D(z,u).r)*2.-1.,1.); return p.xyz/p.w; }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 N(vec2 u){ vec3 p=P(u); vec3 r=P(u+vec2(px.x,0.))-p,l=p-P(u-vec2(px.x,0.)),a=P(u+vec2(0.,px.y))-p,d=p-P(u-vec2(0.,px.y)); return normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(a.z)<abs(d.z)?a:d)); }
      float occ(vec2 u,float s){ if(texture2D(z,u).r>.9999) return 1.; vec3 p=P(u),n=N(u); float o=0.,j=h(gl_FragCoord.xy+s)*6.283;
        for(int i=0;i<${ao};i++){ float a=j+float(i)*2.39996,r=sqrt((float(i)+.5)/${ao}.); vec4 c=prj*vec4(p+vec3(cos(a),sin(a),0.)*rad*r,1.); vec3 q=P(c.xy/c.w*.5+.5)-p; float L=length(q); o+=max(0.,dot(n,q)/(L+1e-4)-.16)*smoothstep(rad*1.7,0.,L); }
        return clamp(1.-ao*o/${ao}.*2.4,0.,1.); }
      vec3 tm(vec3 c){ float s=.76,x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float e=1.-s,np=1.-e*e/(p+e-s); c*=np/p; return mix(c,vec3(np),1.-1./(.15*(p-np)+1.)); }
      void main(){ float R=smoothstep(.24,.62,abs(vUv.y-foc))*tilt; vec3 c=vec3(0.); float w=0.;
        for(int i=0;i<${foco};i++){ float a=float(i)*2.39996,r=sqrt(float(i)/${foco}.)*R; vec3 k=texture2D(t,vUv+vec2(cos(a),sin(a))*r*px*11.).rgb; if(k.r+k.g+k.b<1e4){ c+=min(k,vec3(5.)); w+=1.; } if(R<.01) break; } c/=max(w,1.);
        float o=0.; for(int i=0;i<${rep};i++){ float a=float(i)*.9; o+=occ(vUv+vec2(cos(a),sin(a))*px*float(i)*.6,float(i)); } o/=${rep}.; c*=mix(tint,vec3(1.),o);
        c+=texture2D(b,vUv).rgb*bloom; gl_FragColor=vec4(tm(c),1.);
        #include <colorspace_fragment>
      }` });
  }
  solta() { for (const t of [this.a, this.b1, this.b2]) t.dispose(); this.a.depthTexture.dispose(); this.blur.dispose(); this.fin.dispose(); this.q.geometry.dispose(); }
  pass(m, rt) { this.q.material = m; this.r.setRenderTarget(rt); this.r.render(this.s, this.c); }
  render(scene, cam, o = {}) {
    this.r.toneMapping = THREE.NoToneMapping; this.r.setRenderTarget(this.a); this.r.render(scene, cam); const B = this.blur.uniforms, F = this.fin.uniforms;
    B.t.value = this.a.texture; B.th.value = 1.0; B.d.value.set(1.6 / this.b1.width, 0); this.pass(this.blur, this.b1); B.t.value = this.b1.texture; B.th.value = 0; B.d.value.set(0, 1.6 / this.b1.height); this.pass(this.blur, this.b2);
    F.t.value = this.a.texture; F.z.value = this.a.depthTexture; F.b.value = this.b2.texture; F.inv.value = cam.projectionMatrixInverse; F.prj.value = cam.projectionMatrix;
    for (const k of ['foc', 'tilt', 'ao', 'rad', 'bloom']) if (o[k] != null) F[k].value = o[k]; this.pass(this.fin, null);
  }
}
