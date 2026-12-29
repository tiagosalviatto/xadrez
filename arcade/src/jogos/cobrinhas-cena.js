// cobrinhas-cena.js: everything Cobrinhas draws. No rules here (those live in cobrinhas.js).
// Nothing is allocated per frame: bodies, tiles, fruit and beads write into buffers created once.
import { V, PAL, WHO, soft, puff, tube, mesh, netMesh, ell, cap, blend } from '../kit.js';
export const MAXCEL = 40, ANEIS = 7; // longest body in cells, rings per cell
const LADOS = 18, MAXR = MAXCEL * ANEIS + 8, cosL = Array.from({ length: LADOS }, (_, j) => Math.cos(j / LADOS * 6.28319)), senL = Array.from({ length: LADOS }, (_, j) => Math.sin(j / LADOS * 6.28319));

// The glossy clearcoat turns the last pixel of a silhouette black at some angles: never darker than the colour itself in the shade.
function goma(cor, o) { const m = soft(cor, { fin: 'goma', ...o }), velho = m.onBeforeCompile, chave = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { velho.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'if (!(dot(outgoingLight, vec3(1.)) < 1e3)) outgoingLight = diffuseColor.rgb;\noutgoingLight = max(outgoingLight, diffuseColor.rgb * .7);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => chave + 'limpo'; return m; }

// ---------------------------------------------------------------- field: pillows that ride a small water surface, striped ring
export function campo(THREE, grupo, W, H) {
  const base = mesh(puff(W + 1.25, 1.7, H + 1.25, 0.72, 8), soft(PAL.violet, { clearcoat: 0, sheen: 0 }), 0, -0.98, 0), fundo = mesh(puff(W * 0.78, 1.7, H * 0.78, 0.8, 7), soft(0x6f42e0, { clearcoat: 0, sheen: 0 }), 0, -2.3, 0); base.renderOrder = 2; fundo.renderOrder = 3; // after the tiles, so the hidden part costs nothing
  base.castShadow = fundo.castShadow = false; grupo.add(base, fundo);
  const g = puff(0.97, 0.5, 0.97, 0.2, 4, 0.035), ix = g.index.array, py = g.attributes.position, fica = []; for (let i = 0; i < ix.length; i += 3) if (Math.max(py.getY(ix[i]), py.getY(ix[i + 1]), py.getY(ix[i + 2])) > 0) fica.push(ix[i], ix[i + 1], ix[i + 2]); g.setIndex(fica); // nobody sees the underside
  const N = W * H, T = new THREE.InstancedMesh(g, soft(0xffffff, { roughness: 0.36, clearcoat: 0, sheen: 0, sss: 0.26, rim: 0.1 }), N), M = new THREE.Matrix4(), ca = new THREE.Color(0xf4eeff), cb = new THREE.Color(0xcfbcff), h = new Float32Array(N), v = new Float32Array(N), peso = new Float32Array(N);
  for (let i = 0; i < N; i++) { const x = i % W, z = (i / W) | 0; T.setMatrixAt(i, M.makeTranslation(x - W / 2 + 0.5, -0.25, z - H / 2 + 0.5)); T.setColorAt(i, (x + z) & 1 ? cb : ca); } T.castShadow = false; T.receiveShadow = true; T.frustumCulled = false; T.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grupo.add(T);
  const r = 0.4, k = 0.95, y = 0.1, s = new THREE.CurvePath(), X = W / 2 + r * 0.94, Z = H / 2 + r * 0.94, L = (a, b) => s.add(new THREE.LineCurve3(a, b)), Q = (a, b, c) => s.add(new THREE.QuadraticBezierCurve3(a, b, c));
  L(V(-X + k, y, -Z), V(X - k, y, -Z)); Q(V(X - k, y, -Z), V(X, y, -Z), V(X, y, -Z + k)); L(V(X, y, -Z + k), V(X, y, Z - k)); Q(V(X, y, Z - k), V(X, y, Z), V(X - k, y, Z)); L(V(X - k, y, Z), V(-X + k, y, Z)); Q(V(-X + k, y, Z), V(-X, y, Z), V(-X, y, Z - k)); L(V(-X, y, Z - k), V(-X, y, -Z + k)); Q(V(-X, y, -Z + k), V(-X, y, -Z), V(-X + k, y, -Z));
  const n = Math.round(s.getLength() / 1.5 / 2) * 2, len = s.getLength(), rg = tube(s, (t) => r * (0.88 + 0.12 * Math.pow(Math.abs(Math.sin(t * n * Math.PI)), 0.5)), n * 14, 20), u = rg.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) / len * n / 2);
  const bate = { value: new THREE.Vector4(0, 0, 0, 0) }, mr = soft(PAL.sun, { c2: 0xffffff, map: branco(THREE), pat: 'aa(sin(vMapUv.x*6.28319))' }), velho = mr.onBeforeCompile, chave = mr.customProgramCacheKey();
  mr.onBeforeCompile = (q, z) => { velho.call(mr, q, z); q.uniforms.uB = bate; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uB;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec2 d=position.xz-uB.xy; transformed.xz += uB.zw*exp(-dot(d,d)*.55); }'); }; mr.customProgramCacheKey = () => chave + 'anel';
  grupo.add(mesh(rg, mr)); let amp = 0, va = 0, nx = 0, nz = 0;
  return {
    onda(cel, f) { if (cel >= 0 && cel < N) v[cel] += f; }, pisa(cel, f) { if (cel >= 0 && cel < N) peso[cel] = Math.max(peso[cel], f); }, alturas: h,
    batida(x, z, dx, dz) { bate.value.x = x; bate.value.y = z; nx = dx; nz = dz; va = 7; },
    quadro(dt) {
      const m = T.instanceMatrix.array, q = Math.min(0.033, dt) / 2;
      for (let p = 0; p < 2; p++) { for (let i = 0; i < N; i++) { const x = i % W, a = x ? h[i - 1] : 0, b = x < W - 1 ? h[i + 1] : 0, c = i >= W ? h[i - W] : 0, d = i < N - W ? h[i + W] : 0; v[i] += ((a + b + c + d - 4 * h[i]) * 95 - (h[i] + peso[i]) * 110 - v[i] * 5) * q; } for (let i = 0; i < N; i++) h[i] = Math.max(-0.16, Math.min(0.2, h[i] + v[i] * q)); }
      for (let i = 0; i < N; i++) { m[i * 16 + 13] = -0.25 + h[i]; peso[i] = 0; } T.instanceMatrix.needsUpdate = true;
      va += (-420 * amp - 13 * va) * dt; amp += va * dt; bate.value.z = nx * amp; bate.value.w = nz * amp;
    },
  };
}
let pix = null; const branco = (THREE) => { pix = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); pix.needsUpdate = true; return pix; };

// ---------------------------------------------------------------- body: one tube, vertices rewritten in place
export function corpo(THREE, grupo, w) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(MAXR * LADOS * 3), N = new Float32Array(MAXR * LADOS * 3), U = new Float32Array(MAXR * LADOS * 2), I = [];
  for (let i = 0; i < MAXR - 1; i++) for (let j = 0; j < LADOS; j++) { const a = i * LADOS + j, b = a + LADOS, a1 = i * LADOS + (j + 1) % LADOS, b1 = a1 + LADOS; I.push(a, b, a1, b, b1, a1); }
  const at = (n, a, k) => { const q = new THREE.BufferAttribute(a, k); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; }, ap = at('position', P, 3), an = at('normal', N, 3), au = at('uv', U, 2); g.setIndex(I);
  const m = mesh(g, goma(WHO[w].c, { c2: WHO[w].c2, map: branco(THREE), pat: 'aa(cos(6.28319*(vMapUv.x-.8))-.62)', roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08, sheen: 0, sss: 0.42, rim: 0.34 })); m.frustumCulled = false; grupo.add(m);
  const cx = new Float32Array(MAXR), cz = new Float32Array(MAXR), D = new Float32Array(MAXR), B = new Float32Array(MAXR);
  return { m, cx, cz, D, get n() { return this.q; }, q: 0,
    // Distances from the head of every ring: regular ones, then four closer ones that round the tail.
    aneis(L) { let n = 0; for (let s = 0; s < L - 0.32 && n < MAXR - 5; s += 1 / ANEIS) D[n++] = s; for (const e of [0.3, 0.14, 0.045, 0]) D[n++] = Math.max(0, L - e); return (this.q = n); },
    // cx, cz filled by the caller for every ring. raio: thickness factor; onda: side wave; bojo: [distances]; sobe: jelly wave when celebrating
    escreve(L, raio, t, onda, bojo, nb, sobe, alturas) {
      const n = this.q; let v = 0, u = 0, ax = 0, az = 1;
      for (let i = 0; i < n; i++) { const s = D[i], e = L - s; let b = 0.352 + 0.042 * Math.cos(6.28319 * (s - 0.3)) + 0.012 * Math.sin(t * 5 - s * 3); for (let k = 0; k < nb; k++) { const d = (s - bojo[k]) / 0.42; if (d * d < 9) b += 0.15 * Math.exp(-d * d); } const c = Math.max(0, 1 - e / 1.7); B[i] = Math.max(0.002, b * Math.sqrt(Math.max(0, 1 - c * c)) * raio); }
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), z = Math.min(n - 1, i + 1); let tx = cx[z] - cx[a], tz = cz[z] - cz[a]; const l = Math.hypot(tx, tz); if (l > 1e-4) { tx /= l; tz /= l; ax = tx; az = tz; } else { tx = ax; tz = az; }
        const sx = -tz, sz = tx, r = B[i], dr = (B[z] - B[a]) / Math.max(0.02, D[z] - D[a]), s = D[i], w = Math.min(1, s * 0.8) * onda * Math.sin(s * 2.1 + t * 7), x = cx[i] + sx * w, zz = cz[i] + sz * w, y = r * 0.94 + 0.02 + (alturas ? alturas(x, zz) : 0) + (sobe ? sobe * Math.max(0, Math.sin(t * 9 - s * 1.4)) * Math.min(1, s) : 0), nl = 1 / Math.sqrt(1 + dr * dr);
        for (let j = 0; j < LADOS; j++) { const c = cosL[j], q = senL[j]; P[v] = x + sx * c * r; P[v + 1] = y + q * r * 0.94; P[v + 2] = zz + sz * c * r; N[v] = (sx * c - tx * dr) * nl; N[v + 1] = q * nl; N[v + 2] = (sz * c - tz * dr) * nl; v += 3; U[u] = s; u += 2; }
      }
      g.setDrawRange(0, (n - 1) * LADOS * 6); for (const [q, k] of [[ap, v], [an, v], [au, u]]) { q.clearUpdateRanges(); q.addUpdateRange(0, k); q.needsUpdate = true; }
    } };
}

// ---------------------------------------------------------------- fruit: three shapes, instanced
export const CORES = [0xff3d47, 0xff8c1a, 0x9a35e8];
export function frutas(THREE, grupo, max) {
  const F = [
    blend([[ell(0, 0.33, 0, 0.35, 0.31, 0.35), 0], [ell(-0.14, 0.44, 0, 0.21, 0.19, 0.25), 0.1], [ell(0.14, 0.44, 0, 0.21, 0.19, 0.25), 0.1]]), // apple
    blend([[ell(0, 0.35, 0, 0.37, 0.34, 0.37), 0]]), // orange
    blend([[ell(-0.15, 0.44, 0.02, 0.19, 0.19, 0.19), 0], [ell(0.17, 0.44, 0, 0.19, 0.19, 0.19), 0.05], [ell(0.01, 0.42, 0.18, 0.18, 0.18, 0.18), 0.05], [ell(0, 0.46, -0.17, 0.18, 0.18, 0.18), 0.05], [ell(-0.02, 0.2, 0.05, 0.2, 0.2, 0.2), 0.05]]), // berries
  ], corpo = F.map((f, k) => { const g = netMesh(f, [-0.46, -0.06, -0.46], [0.46, 0.76, 0.46], 0.052), m = new THREE.InstancedMesh(g, goma(CORES[k], { sss: 0.5, rim: 0.45 }), max); m.castShadow = true; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grupo.add(m); return m; });
  const lg = netMesh(blend([[cap(0, 0.55, 0, 0.03, 0.8, 0, 0.04), 0], [ell(0.19, 0.80, 0, 0.19, 0.07, 0.11), 0.04]]), [-0.12, 0.44, -0.18], [0.44, 0.94, 0.18], 0.032), fl = new THREE.InstancedMesh(lg, soft(0x23c96b), max * 3); fl.castShadow = true; fl.frustumCulled = false; fl.count = 0; grupo.add(fl);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = V(0, 0, 0), s = V(1, 1, 1), e = new THREE.Euler();
  return { comeca() { corpo.forEach(c => { c.count = 0; }); fl.count = 0; }, poe(k, x, y, z, esc, ry, rz, sq = 1) { if (esc < 0.02) return; const c = corpo[k]; if (c.count >= max) return; p.set(x, y, z); q.setFromEuler(e.set(0.12, ry, rz)); s.set(esc / Math.sqrt(sq), esc * sq, esc / Math.sqrt(sq)); M.compose(p, q, s); c.setMatrixAt(c.count++, M); fl.setMatrixAt(fl.count++, M); }, acaba() { corpo.forEach(c => { c.instanceMatrix.needsUpdate = true; }); fl.instanceMatrix.needsUpdate = true; } };
}

// ---------------------------------------------------------------- jelly beads
export function contas(THREE, grupo, W, H, max = 220) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), goma(0xffffff, { sss: 0.55 }), max), X = new Float32Array(max * 8), a = m.instanceMatrix.array, c = new THREE.Color(); a.fill(0); for (let i = 0; i < max; i++) { a[i * 16 + 15] = 1; m.setColorAt(i, c); } let prox = 0; m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grupo.add(m);
  return {
    solta(x, y, z, vx, vy, vz, r, cor, vida) { let i = 0; while (i < max && X[i * 8 + 7] > 0) i++; if (i === max) { i = prox; prox = (prox + 1) % max; } if (i >= m.count) m.count = i + 1; X.set([x, y, z, vx, vy, vz, r, vida], i * 8); m.setColorAt(i, c.set(cor)); m.instanceColor.needsUpdate = true; },
    quadro(dt) {
      let vivas = 0; for (let i = 0; i < m.count; i++) { const o = i * 8, b = i * 16; if (X[o + 7] <= 0) { a[b] = a[b + 5] = a[b + 10] = 0; continue; } vivas = i + 1; X[o + 7] -= dt; let sq = 1; const r = X[o + 6] * Math.min(1, Math.max(0, X[o + 7]) * 3.5);
        X[o + 4] -= 21 * dt; X[o] += X[o + 3] * dt; X[o + 1] += X[o + 4] * dt; X[o + 2] += X[o + 5] * dt; const lx = W / 2 - r, lz = H / 2 - r; if (Math.abs(X[o]) > lx && Math.abs(X[o]) < lx + 0.5 && X[o + 1] < 0.7) { X[o] = Math.sign(X[o]) * lx; X[o + 3] *= -0.6; } if (Math.abs(X[o + 2]) > lz && Math.abs(X[o + 2]) < lz + 0.5 && X[o + 1] < 0.7) { X[o + 2] = Math.sign(X[o + 2]) * lz; X[o + 5] *= -0.6; }
        if (X[o + 1] < r && X[o + 4] < 0 && Math.abs(X[o]) < W / 2 + 0.8 && Math.abs(X[o + 2]) < H / 2 + 0.8) { X[o + 1] = r; X[o + 4] *= -0.58; X[o + 3] *= 0.8; X[o + 5] *= 0.8; } sq = 1 + Math.max(-0.28, Math.min(0.3, (Math.abs(X[o + 4]) - 2.2) * 0.05)) * (X[o + 1] < r * 2.5 ? 1 : 0.4);
        a[b] = a[b + 10] = r / Math.sqrt(sq); a[b + 5] = r * sq; a[b + 12] = X[o]; a[b + 13] = X[o + 1]; a[b + 14] = X[o + 2]; }
      m.count = vivas; m.visible = vivas > 0; m.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- "this one is you": puffy arrow over the head and a ring on the floor
export function marcador(THREE, grupo) {
  const g = netMesh(blend([[cap(-0.19, 0.16, 0, 0.19, 0.16, 0, 0.15), 0], [cap(-0.17, 0.14, 0, 0, -0.17, 0, 0.14, 0.1), 0.1], [cap(0.17, 0.14, 0, 0, -0.17, 0, 0.14, 0.1), 0.1], [ell(0, 0.06, 0, 0.2, 0.18, 0.16), 0.1]]), [-0.4, -0.34, -0.22], [0.4, 0.38, 0.22], 0.04);
  const seta = mesh(g, goma(0xff7a1a, {})), aro = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false })); aro.rotation.x = -Math.PI / 2; seta.castShadow = false; grupo.add(seta, aro); return { seta, aro };
}
