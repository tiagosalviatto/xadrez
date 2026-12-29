// letras.js: the wordmark. Each Titan One glyph becomes a vinyl balloon:
// raster -> signed distance -> neighbours press on each other -> Poisson inflation (no medial-axis creases) -> smooth mesh.
import * as THREE from 'three';
import { netMesh, soft, mesh, V } from '../../docs/arcade/render/kit.js';
const PPU = 260; // raster pixels per unit; 1 unit = cap height

// Exact squared euclidean distance transform (Felzenszwalb).
function edt(on, w, h) {
  const INF = 1e12, f = new Float64Array(w * h), n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n); for (let i = 0; i < f.length; i++) f[i] = on[i] ? 0 : INF;
  const line = (o, s, m) => { for (let i = 0; i < m; i++) g[i] = f[o + i * s]; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let i = 1; i < m; i++) { let t; do { const r = v[k]; t = (g[i] + i * i - g[r] - r * r) / (2 * i - 2 * r); } while (t <= z[k] && --k > -1); k++; v[k] = i; z[k] = t; z[k + 1] = INF; }
    k = 0; for (let i = 0; i < m; i++) { while (z[k + 1] < i) k++; f[o + i * s] = (i - v[k]) ** 2 + g[v[k]]; } };
  for (let x = 0; x < w; x++) line(x, w, h); for (let y = 0; y < h; y++) line(y * w, 1, w); return f;
}
function sdf(on, w, h) { const a = edt(on, w, h), off = on.map(v => v ? 0 : 1), b = edt(off, w, h), o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = (on[i] ? 0.5 - Math.sqrt(b[i]) : Math.sqrt(a[i]) - 0.5) / PPU; return o; }
function blur(a, w, h, s) { const r = Math.ceil(s * 3), k = []; let S = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * s * s)); k.push(v); S += v; } let src = a; for (const [dx, dy] of [[1, 0], [0, 1]]) { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0; for (let i = -r; i <= r; i++) t += k[i + r] * src[Math.min(w - 1, Math.max(0, x + dx * i)) + w * Math.min(h - 1, Math.max(0, y + dy * i))]; o[x + y * w] = t / S; } src = o; } return src; }
// Uniform cubic B-spline sampling: C2, so normals never show the raster.
const bs = (a, w, h, ox, oy) => (x, y) => {
  let u = (x + ox) * PPU - 0.5, v = (oy - y) * PPU - 0.5; u = Math.min(w - 3, Math.max(1, u)); v = Math.min(h - 3, Math.max(1, v)); const i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j;
  const c = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], A = c(p), B = c(q); let s = 0; for (let m = 0; m < 4; m++) { const o = (j - 1 + m) * w + i - 1; s += B[m] * (A[0] * a[o] + A[1] * a[o + 1] + A[2] * a[o + 2] + A[3] * a[o + 3]); } return s;
};

// Glyph clean-up for inflation: thinner strokes, wider counters (they must survive at 260 px), rounder corners.
function tidy(a, on, w, h, o) {
  const out = new Uint8Array(w * h), st = [0]; out[0] = 1; while (st.length) { const k = st.pop(), x = k % w; for (const n of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (n >= 0 && n < on.length && !on[n] && !out[n]) { out[n] = 1; st.push(n); } }
  const hole = on.map((v, k) => !v && !out[k] ? 1 : 0), hd = hole.includes(1) ? sdf(hole, w, h) : null, thin = o.thin ?? 0.012, grow = o.grow ?? 0.032, r = o.round ?? 0.07, e = new Uint8Array(w * h);
  for (let k = 0; k < e.length; k++) e[k] = Math.max(a[k] + thin, hd ? grow - hd[k] : -9) + r < 0 ? 1 : 0; const d = sdf(e, w, h); return d.map(v => v - r);
}
export async function wordmark(L, o = {}) {
  await document.fonts.load('100px Titan'); const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  const FS = 1000; g.font = FS + 'px Titan'; const cap = g.measureText('I').actualBoundingBoxAscent / FS, fs = PPU / cap, adv = L.map(l => g.measureText(l.t).width * fs / FS / PPU * (l.sx || 1));
  const total = adv.reduce((a, b) => a + b, 0) + L.reduce((a, l) => a + (l.k || 0), 0), pad = 0.42, w = cv.width = Math.ceil((total + pad * 2) * PPU), h = cv.height = Math.ceil((1.5 + pad * 2) * PPU), ox = w / PPU / 2, oy = h / PPU / 2; let x = -total / 2;
  const D = L.map((l, i) => { x += l.k || 0; l.x = x + adv[i] / 2; x += adv[i]; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.translate((l.x + ox) * PPU, (oy - (l.dy || 0)) * PPU); g.rotate(-(l.r || 0)); g.scale((l.s || 1) * (l.sx || 1), l.s || 1); g.font = fs + 'px Titan'; g.textAlign = 'center'; g.fillText(l.t, 0, PPU / 2);
    const d = g.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h); for (let k = 0; k < on.length; k++) on[k] = d[k * 4 + 3] > 127 ? 1 : 0; return blur(tidy(sdf(on, w, h), on, w, h, o), w, h, 1.6); });
  // Contact: where two letters would overlap, both yield to the middle line and keep a small gap for the seam.
  const gap = o.gap ?? 0.02, A = D.map((a, i) => { const r = new Float32Array(a.length); for (let k = 0; k < r.length; k++) { let v = a[k]; for (const j of [i - 1, i + 1]) if (D[j]) v = Math.max(v, (a[k] - D[j][k]) / 2 + gap); r[k] = v < -0.045 ? 1 : 0; } return blur(sdf(r, w, h).map(v => v - 0.045), w, h, 1.6); }); // the last step rounds the corners the contact cut left
  const G = new THREE.Group(), m = 7, H = 1 / PPU; G.userData = { L, total };
  let sd = 5; const wn = new Float32Array(w * h).map(() => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648 - 0.5; }), n1 = blur(wn, w, h, 5.5), n2 = blur(wn, w, h, 14), noise = n1.map((v, k) => Math.max(-1, Math.min(1, (v - n2[k]) * 5.5 * 7)));
  A.forEach((a, i) => {
    let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let k = 0; k < a.length; k++) if (a[k] < m * H) { const X = k % w, Y = k / w | 0; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    // -lap(u) = 4 inside the glyph grown by m px; a disc gives a half sphere, a stem gives a round tube.
    const u = new Float64Array(w * h), cells = []; for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) if (a[X + Y * w] < m * H) cells.push(X + Y * w); const om = 2 / (1 + Math.sin(Math.PI / 130)), rh = 4 * H * H;
    for (let it = 0; it < 420; it++) for (let c = 0; c < cells.length; c++) { const k = cells[c]; u[k] += om * ((u[k - 1] + u[k + 1] + u[k - w] + u[k + w] + rh) / 4 - u[k]); }
    const ring = cells.filter(k => Math.abs(a[k]) < 0.6 * H).map(k => u[k]).sort((p, q) => p - q), c0 = ring[ring.length * 0.45 | 0], U = new Float32Array(w * h); for (let k = 0; k < U.length; k++) U[k] = u[k] - c0 - (a[k] > m * H ? (a[k] - m * H) * 0.3 : 0);
    // Puckers: smooth noise read at the nearest outline point, so folds run inwards from the weld and fade.
    const pk = o.pucker ?? 0.36; for (const k of cells) if (a[k] < 0) { const gx = (a[k + 1] - a[k - 1]) * PPU / 2, gy = (a[k + w] - a[k - w]) * PPU / 2, d = a[k] * PPU, bx = (k % w) - d * gx, by = (k / w | 0) - d * gy, n = noise[Math.round(bx) + w * Math.round(by)] || 0; U[k] *= 1 + pk * n * Math.exp(a[k] / 0.05); }
    const sU = blur(U, w, h, 1.8), gm = new Float32Array(w * h); for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) { const k = X + Y * w; gm[k] = Math.hypot(sU[k + 1] - sU[k - 1], sU[k + w] - sU[k - w]) * PPU / 2; }
    const kz = o.flat ?? 0.10, fu = bs(sU, w, h, ox, oy), fg = bs(gm, w, h, ox, oy), fa = bs(a, w, h, ox, oy), s = o.depth ?? 0.95, s2 = 1 / (s * s);
    const f = (x, y, z) => { const da = fa(x, y); if (da > 0.03) return Math.hypot(da, z * 0.5); const v = fu(x, y), c = v > 0 ? 1 / (1 + v / kz) : 1; return (z * z * s2 - v * c) / Math.max(0.10, Math.hypot(fg(x, y) * c * c, 2 * z * s2)); }; // c flattens wide areas so N and A do not balloon out of scale
    const l = L[i], lo = [x0 / PPU - ox - 0.03, oy - y1 / PPU - 0.03], hi = [x1 / PPU - ox + 0.03, oy - y0 / PPU + 0.03], q = o.cell ?? 0.015;
    const b = mesh(netMesh(f, [...lo, -0.09], [...hi, 0.5], q), soft(l.c, { ...o.mat, c2: l.c2, pat: l.pat })); G.add(b); l.f = f;
    // Welded seam: a cord all along the outline, a shade deeper than the letter.
    const seam = (x, y, z) => fa(x, y) > 0.05 ? fa(x, y) : Math.hypot(fu(x, y) / Math.max(0.12, fg(x, y)) + 0.003, z - 0.012) - 0.0165; G.add(mesh(netMesh(seam, [...lo, -0.025], [...hi, 0.045], 0.0085), soft(l.seam ?? new THREE.Color(l.c).multiplyScalar(0.72), { ...o.mat })));
  });
  // Plum cushion behind everything: union grown by `rim`, small bays closed, rounded edge.
  const rim = o.rim ?? 0.10, cl = 0.10, un = new Uint8Array(w * h); for (let k = 0; k < un.length; k++) { let d = 9; for (const a of A) d = Math.min(d, a[k]); un[k] = d < rim + cl ? 1 : 0; } const er = sdf(un, w, h); const fb = bs(blur(er, w, h, 5), w, h, ox, oy), T = 0.15, R = 0.13;
  const back = (x, y, z) => { const q = fb(x, y) + cl + R, p = Math.abs(z) - T + R; return Math.min(Math.max(q, p), 0) + Math.hypot(Math.max(q, 0), Math.max(p, 0)) - R; };
  const bk = mesh(netMesh(back, [-ox + 0.05, -oy + 0.05, -0.2], [ox - 0.05, oy - 0.05, 0.2], 0.022), soft(0x2b1255, { sss: 0.2, rim: 0.10, roughness: 0.4, ...o.backMat }), 0, o.backY ?? -0.035, -0.17); G.add(bk);
  // Pool-float valve: base disc, neck and plug, one smooth body, sitting on the surface of the letter.
  L.forEach((l, i) => { for (const [vx, vy, sc = 1, roll = 0.6] of l.valve || []) {
    const x = l.x + vx, y = (l.dy || 0) + vy; let z = 0.5; for (let k = 0; k < 90; k++) z -= l.f(x, y, z) * 0.6; const e = 0.004, n = V(l.f(x + e, y, z) - l.f(x - e, y, z), l.f(x, y + e, z) - l.f(x, y - e, z), l.f(x, y, z + e) - l.f(x, y, z - e)).normalize();
    const disc = (r, t, z0, k) => (X, Y, Z) => { const p = Math.hypot(X, Y) - r + k, q = Math.abs(Z - z0) - t + k; return Math.min(Math.max(p, q), 0) + Math.hypot(Math.max(p, 0), Math.max(q, 0)) - k; };
    const sm = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; }, A = disc(0.105, 0.016, 0, 0.014), B = disc(0.062, 0.05, 0.03, 0.02), C = disc(0.078, 0.02, 0.092, 0.019);
    const g1 = netMesh((X, Y, Z) => sm(sm(A(X, Y, Z), B(X, Y, Z), 0.03), C(X, Y, Z), 0.012), [-0.13, -0.13, -0.05], [0.13, 0.13, 0.14], 0.0065), v = mesh(g1, soft(l.vc ?? 0xffffff, { sss: 0.35, ...o.mat })); v.position.set(x, y, z - 0.004); v.lookAt(v.position.clone().add(n)); v.scale.setScalar(sc); G.add(v); } });
  return G;
}
