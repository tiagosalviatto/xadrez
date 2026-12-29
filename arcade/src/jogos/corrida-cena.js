// corrida-cena.js: everything one sees in the race: air mattress track, bumper karts, gate, arrows, floating toys, confetti.
import { V, PAL, soft, tube, mesh, netMesh } from '../kit.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
// Same shapes as ell/cap/blend in kit.js, with sqrt instead of Math.hypot: the kart body is several times faster.
const q3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z), ell = (cx, cy, cz, a, b, c) => (x, y, z) => { x = (x - cx) / a; y = (y - cy) / b; z = (z - cz) / c; const k0 = q3(x, y, z), k1 = q3(x / a, y / b, z / c); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const cap = (ax, ay, az, bx, by, bz, r) => { const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz; return (x, y, z) => { x -= ax; y -= ay; z -= az; const t = Math.min(1, Math.max(0, (x * dx + y * dy + z * dz) / l)); return q3(x - dx * t, y - dy * t, z - dz * t) - r; }; };
const blend = (L) => (x, y, z) => { let d = L[0][0](x, y, z); for (let i = 1; i < L.length; i++) { const e = L[i][0](x, y, z), k = L[i][1], h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; } return d; };
export const FAIXA = { 2: 1.72, 3: 1.52, 4: 1.4 }; // lane width
const glsl = (THREE, c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; }, branco = (THREE) => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; };
const pontas = (r, L) => (t) => r * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 9 * L), 0.28);

// Where a kart stands: distance s, sideways l (positive = right of the driver), height above the lane h.
export function lugar(P, s, l, o) { const a = P.ang(s), y = P.alt(s), b = P.inclina(s); o.x = P.x(s) - Math.cos(a) * l; o.z = P.z(s) + Math.sin(a) * l; o.y = y + l * b; o.a = a; o.b = b; return o; }

export function criarTrilho(THREE, P, cores) {
  const q = P.q, lw = FAIXA[q], W = q * lw / 2, sec = [], cA = new THREE.Color(PAL.violet), cB = new THREE.Color(PAL.sun), cC = new THREE.Color(PAL.pink);
  // cross section: [lateral, height, uv.y], three strips with their own creases
  const rua = [], M = 9; for (let i = 0; i < q; i++) for (let k = i ? 1 : 0; k <= M; k++) { const u = k / M, e = 0.5 - 0.5 * Math.cos(u * Math.PI); rua.push([-W + (i + e) * lw, 0.085 * Math.pow(1 - Math.pow(Math.abs(e * 2 - 1), 4), 0.6) - 0.05, i + Math.min(0.9999, Math.max(0.0001, e))]); }
  const aro = (s) => { const L = []; for (let i = 0; i <= 14; i++) { const g = i / 14 * 6.2832; L.push([s * (W + 0.27) - Math.cos(g) * 0.35, 0.09 + Math.sin(g) * 0.35, 12]); } return L; }, barriga = []; for (let i = 0; i <= 18; i++) { const g = i / 18 * Math.PI, c = Math.cos(g), k = Math.sin(g); barriga.push([Math.sign(c) * Math.pow(Math.abs(c), 0.7) * (W + 0.36), -0.02 - Math.pow(k, 0.62) * 0.92, 30]); }
  for (const L of [rua, aro(-1), aro(1), barriga]) { const n = L.map((p, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; }); if (L !== rua && L !== barriga) n[0] = n[n.length - 1] = [-1, 0]; sec.push({ L, n }); }
  // one long balloon from the landing to the ramp, both ends rounded
  const ini = P.pouso - 0.8, comp = P.L - (P.pouso - P.lipe) + 1.6, E = 1.0, S = []; for (const u of [0, 0.02, 0.08, 0.18, 0.32, 0.5, 0.75]) S.push(u * E, comp - u * E); for (let i = 0, n = Math.round((comp - 2 * E) / 0.55); i <= n; i++) S.push(E + (comp - 2 * E) * i / n); S.sort((a, b) => a - b);
  const mat = soft(0xffffff, { map: branco(THREE), roughness: 0.42, clearcoat: 0.35, sss: 0.26, rim: 0.12 }); mat.vertexColors = true;
  const U = { uCor: { value: cores.map(c => new THREE.Color(c)) }, uT: { value: 0 }, uF: { value: new THREE.Vector3(0, 0, -1) }, uFc: { value: new THREE.Color(PAL.mint) }, uPad: { value: new THREE.Vector2(P.mod(P.pad), P.padF - P.pad) } }, antes = mat.onBeforeCompile, c = (h) => glsl(THREE, h);
  mat.onBeforeCompile = (s) => { antes(s); Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uCor[${q}], uFc, uF; uniform vec2 uPad; uniform float uT;`).replace('#include <roughnessmap_fragment>', `
    { float s = vMapUv.x, l = vMapUv.y, L = ${P.L.toFixed(4)}; vec3 k;
      if (l < 9.) { float n = clamp(floor(l), 0., ${(q - 1).toFixed(1)}), f = l - n, m = abs(f - .5), w = fwidth(l) + .004, ws = fwidth(s) + .004; vec3 cor = uCor[int(n)];
        k = mix(${c(0xf6f0ff)}, ${c(0xdccffb)}, aa(sin(s * ${(Math.PI * Math.round(P.L / 5) * 2 / P.L).toFixed(6)})));
        float d = mod(s - uF.x, L); bool aviso = d < uF.y && abs(n - uF.z) < .5; if (!aviso) k = mix(k, cor, .92 * (1. - smoothstep(.075 - w, .075 + w, m)));
        float p = mod(s - uPad.x, L); if (p < uPad.y) { float t = fract((p + m * ${(lw * 1.1).toFixed(3)}) / 1.4 - uT * 1.6); k = mix(${c(PAL.sun)}, ${c(0xff5a3c)}, smoothstep(0., .08, t) * (1. - smoothstep(.42, .5, t)) * (1. - smoothstep(.34 - w, .34 + w, m))); }
        if (aviso) { float t = fract((d + m * ${(lw * 1.05).toFixed(3)}) / 1.9), tw = ws / 1.9 * 1.5; float v = smoothstep(0., tw, t) * (1. - smoothstep(.46, .46 + tw, t)) * (1. - smoothstep(.36 - w, .36 + w, m)); k = mix(k, uFc, v); }
        float g = mod(s + 1.0, L); if (g < 2.0) k = mix(vec3(1.), ${c(0x3a1a70)}, mod(floor(g / .5) + floor(l * 4.), 2.));
        k = mix(k, ${c(0x8a5cf5)}, .75 * (1. - smoothstep(.0, .055, min(f, 1. - f)))); }
      else if (l < 20.) k = mix(vColor.rgb, vec3(1.), aa(sin(s * ${(Math.PI * Math.round(P.L / 3) * 2 / P.L).toFixed(6)})));
      else k = ${c(0x7a4cf0)};
      diffuseColor.rgb = k; }
    #include <roughnessmap_fragment>`); }; mat.customProgramCacheKey = () => 'trilho' + q + P.id;
  const g = new THREE.Group(), PED = 14, por = Math.ceil((S.length - 1) / PED), T = V(0, 0, 0), Rr = V(0, 0, 0), Up = V(0, 0, 0), n = V(0, 0, 0), col = new THREE.Color();
  const grau = (s) => { let v = 0; for (const o of P.curvas) { const m = (o.a + o.b) / 2, d = Math.abs(P.rel(s, m)) - (o.b - o.a) / 2; v = Math.max(v, o.grau * Math.min(1, Math.max(0, 1 - (d - 1) / 1.2))); } return v; };
  for (let p = 0; p < PED; p++) {
    const de = p * por, ate = Math.min(S.length - 1, de + por), pos = [], nor = [], uv = [], cor = [], I = []; if (de >= ate) break;
    for (const { L, n: N } of sec) { const base = pos.length / 3, m = L.length;
      for (let i = de; i <= ate; i++) {
        const s = ini + S[i], a = P.ang(s), b = P.inclina(s), e = Math.min(S[i], comp - S[i]), k = Math.min(1, e / E), f = Math.sqrt(Math.max(0, 1 - (1 - k) ** 2)), fora = Math.sqrt(1 - f * f) * (S[i] < comp / 2 ? -1 : 1), ys = P.noVao(s) ? P.alt(P.rel(s, P.lipe) < 3 ? P.lipe - 0.01 : P.pouso + 0.01) : P.alt(s), dy = P.noVao(s) ? 0 : (P.alt(s + 0.3) - P.alt(s - 0.3)) / 0.6;
        T.set(Math.sin(a), Math.max(-0.6, Math.min(0.6, dy)), Math.cos(a)).normalize(); Rr.set(-Math.cos(a), b, Math.sin(a)); Up.crossVectors(Rr, T).normalize(); const gr = grau(s); col.copy(cA).lerp(cB, Math.min(1, gr)).lerp(cC, Math.max(0, gr - 1));
        for (let j = 0; j < m; j++) { const [x, y, u] = L[j], xx = x * (0.35 + 0.65 * f) * (f > 0 ? 1 : 0), yy = (y + 0.35) * f - 0.35; pos.push(P.x(s) - Math.cos(a) * xx, ys + yy + xx * b, P.z(s) + Math.sin(a) * xx); n.set(0, 0, 0).addScaledVector(Rr, N[j][0] * f).addScaledVector(Up, N[j][1] * f).addScaledVector(T, fora).normalize(); nor.push(n.x, n.y, n.z); uv.push(P.mod(s) + (P.mod(s) < P.mod(ini + S[de]) - 1 ? P.L : 0), u); cor.push(col.r, col.g, col.b); }
      }
      for (let i = 0; i < ate - de; i++) for (let j = 0; j < m - 1; j++) { const A = base + i * m + j, B = A + m; I.push(A, A + 1, B, B, A + 1, B + 1); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3)); geo.setIndex(I); g.add(mesh(geo, mat));
  }
  return { g, U, meia: W };
}

// ---------------------------------------------------------------- karts
let GK = null; // shapes, built once per match and shared by the karts
export function formasKart(THREE) {
  const casco = blend([[ell(0, 0.36, -0.05, 0.50, 0.25, 0.86), 0], [ell(0, 0.40, 0.62, 0.36, 0.2, 0.36), 0.2], [ell(0, 0.55, -0.56, 0.44, 0.3, 0.3), 0.18], [cap(-0.47, 0.46, 0.58, -0.47, 0.46, 0.4, 0.13), 0.14], [cap(0.47, 0.46, 0.58, 0.47, 0.46, 0.4, 0.13), 0.14], [cap(-0.45, 0.5, -0.62, -0.45, 0.5, -0.42, 0.16), 0.16], [cap(0.45, 0.5, -0.62, 0.45, 0.5, -0.42, 0.16), 0.16], [cap(-0.2, 0.7, -0.72, -0.24, 0.98, -0.88, 0.06), 0.08], [cap(0.2, 0.7, -0.72, 0.24, 0.98, -0.88, 0.06), 0.08], [cap(-0.42, 1.02, -0.9, 0.42, 1.02, -0.9, 0.1), 0.08]]), cabine = ell(0, 0.72, 0.02, 0.37, 0.42, 0.42);
  const f = (x, y, z) => { const a = casco(x, y, z), b = -cabine(x, y, z), h = Math.max(0.1 - Math.abs(a - b), 0) / 0.1; return Math.max(a, b) + h * h * 0.025; };
  const corpo = netMesh(f, [-0.8, 0, -1.15], [0.8, 1.25, 1.15], 0.066);
  const cv = []; for (let i = 0; i < 24; i++) { const g = i / 24 * 6.28318, c = Math.cos(g), s = Math.sin(g), e = 0.62; cv.push(V(Math.sign(c) * Math.abs(c) ** e * 0.55, 0.24, Math.sign(s) * Math.abs(s) ** e * 0.93)); } const curva = new THREE.CatmullRomCurve3(cv, true), aro = tube(curva, () => 0.155, 72, 16), u = aro.attributes.uv, cl = curva.getLength(); for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) / cl * 14);
  const pr = []; for (let i = 0; i <= 20; i++) { const g = i / 20 * Math.PI, c = Math.cos(g), s = Math.sin(g); pr.push(new THREE.Vector2(Math.max(0.0001, Math.pow(s, 0.45) * 0.265), -Math.sign(c) * Math.pow(Math.abs(c), 0.6) * 0.15)); } const roda = new THREE.LatheGeometry(pr, 28); roda.rotateZ(Math.PI / 2);
  const par = mergeGeometries([roda.clone().translate(-0.56, 0, 0), roda.clone().translate(0.56, 0, 0)]), vol = new THREE.TorusGeometry(0.16, 0.042, 10, 24), farol = new THREE.SphereGeometry(0.105, 20, 14);
  const sombra = new THREE.PlaneGeometry(2.3, 2.9); sombra.rotateX(-Math.PI / 2); const matSombra = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { o: { value: 0.6 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float o; void main(){ gl_FragColor=vec4(.32,.1,.5,o*smoothstep(1.,.5,length(u))); }' });
  return (GK = { sombra, matSombra, corpo, aro, roda, par, vol, farol });
}
export function criarKart(THREE, cor) {
  const G = GK, g = new THREE.Group(), jeito = new THREE.Group(), pint = soft(0xffffff, { c2: cor, pat: 'max(max(aa(.16-abs(vO.x))*step(.1,vO.z), aa(vO.y-.87)), aa(.36-vO.y))' }), sombra = new THREE.Mesh(G.sombra, G.matSombra.clone()), pneu = soft(0x3d2470, { roughness: 0.55, clearcoat: 0.2, c2: 0xffffff, pat: '(aa(.15-length(vO.yz))*(1.-aa(sin(atan(vO.y,vO.z)*5.)-.55)*step(.045,length(vO.yz))))' });
  jeito.add(mesh(G.corpo, pint), mesh(G.aro, soft(cor, { c2: 0xffffff, map: branco(THREE), pat: 'aa(sin(vMapUv.x*3.14159265))' }))); const re = mesh(G.par, pneu, 0, 0.265, -0.55), fe = mesh(G.roda, pneu, -0.56, 0.265, 0.55), fd = mesh(G.roda, pneu, 0.56, 0.265, 0.55); for (const r of [fe, fd]) r.rotation.order = 'YXZ';
  const vol = mesh(G.vol, soft(0xffffff), 0, 0.72, 0.5); vol.rotation.x = -0.75; const luz = new THREE.MeshBasicMaterial({ color: 0xfffbe6 }); for (const s of [-1, 1]) { const m = mesh(G.farol, luz, s * 0.2, 0.44, 0.9); m.scale.set(1, 1, 0.55); m.castShadow = false; jeito.add(m); }
  jeito.add(re, fe, fd, vol); g.add(jeito); g.rotation.order = 'YXZ'; jeito.rotation.order = 'YXZ'; sombra.renderOrder = 1; return { g, jeito, sombra, re, fe, fd, vol, gira: 0 };
}

// Foil balloon star: one smooth skin, thick in the middle, round tips.
function balaoEstrela(THREE) {
  const n = 120, m = 18, P = [], I = [], ro = (a) => 0.6 + 0.42 * Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.15);
  for (const z of [1, -1]) for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) { const a = j / n * 6.283185 + 1.5708, u = Math.sin(i / m * 1.5708), r = ro(j / n * 6.283185) * u; P.push(Math.cos(a) * r, Math.sin(a) * r, z * 0.5 * Math.pow(1 - u * u, 0.5)); }
  for (let k = 0; k < 2; k++) for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const A = k * (m + 1) * (n + 1) + i * (n + 1) + j, B = A + n + 1; if (k) I.push(A, A + 1, B, B, A + 1, B + 1); else I.push(A, B, A + 1, B, B + 1, A + 1); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g = mergeVertices(g, 1e-3); g.computeVertexNormals(); return g;
}
// ---------------------------------------------------------------- around the track
export function criarEnfeites(THREE, P, meia, R, nuvem) {
  const g = new THREE.Group(), o = {}, estrela = balaoEstrela(THREE);
  // gate
  const x = meia + 0.62, alto = 3.5, arco = []; for (let i = 0; i <= 26; i++) { const t = i / 26 * Math.PI, c = Math.cos(t), s = Math.sin(t); arco.push(V(Math.sign(c) * Math.abs(c) ** 0.5 * x, 0, -(Math.abs(s) ** 0.62 * alto - 0.15))); } const curva = new THREE.CatmullRomCurve3(arco), at = tube(curva, (t) => 0.36 + 0.16 * Math.max(0, 1 - Math.min(t, 1 - t) * 12) ** 2, 110, 22).rotateX(Math.PI / 2), n = Math.round(curva.getLength() / 0.8 / 2) * 2 + 1, u = at.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) / curva.getLength() * n);
  const gate = new THREE.Group(), p = lugar(P, 0, 0, {}); gate.position.set(p.x, p.y, p.z); gate.rotation.y = p.a; gate.add(mesh(at, soft(PAL.pink, { c2: 0xffffff, map: branco(THREE), pat: 'aa(sin(vMapUv.x*3.14159265))' }))); o.estrela = mesh(estrela, soft(PAL.sun, { fin: 'goma', rim: 0.35 }), 0, alto + 0.75, 0); o.estrela.scale.setScalar(0.72); gate.add(o.estrela); g.add(gate); o.gate = gate;
  // fat arrows standing on the outer curb of the hard curves
  const ch = tube(new THREE.CatmullRomCurve3([V(-0.34, 0, 0.56), V(-0.06, 0, 0.34), V(0.17, 0, 0.15), V(0.24, 0, 0), V(0.17, 0, -0.15), V(-0.06, 0, -0.34), V(-0.34, 0, -0.56)]), pontas(0.17, 0.6), 48, 18); ch.rotateX(Math.PI / 2); ch.translate(0, 0.95, 0);
  const L = []; for (const c of P.curvas) { if (c.grau < 2) continue; const m = Math.max(2, Math.min(4, Math.round((c.b - c.a) / 4))); for (let i = 0; i < m; i++) { const s = c.a + (c.b - c.a) * (0.22 + 0.62 * i / Math.max(1, m - 1)); if (Math.abs(P.rel(s, P.meio)) < 10) continue; L.push([s, c.lado]); } }
  o.setas = new THREE.InstancedMesh(ch, soft(PAL.sun, { sss: 0.45 }), L.length); o.setas.castShadow = true; o.setas.frustumCulled = false; const D = new THREE.Object3D(); L.forEach(([s, lado], i) => { lugar(P, s, lado * (meia + 0.3), D.userData); D.position.set(D.userData.x, D.userData.y + 0.2, D.userData.z); D.rotation.set(0, D.userData.a + (lado > 0 ? 0 : Math.PI), 0); D.updateMatrix(); o.setas.setMatrixAt(i, D.matrix); });
  g.add(o.setas);
  // toys in the middle of each loop: swim ring with a beach ball, swim ring with a star
  const ilhas = { oito: [[0, -23], [0, 22.5]], rim: [[0, 22.5], [0, -12.5]], cruz: [[11.5, -15.5], [-11, 15.5]] }[P.nome], anel = new THREE.TorusGeometry(2.5, 0.92, 24, 64); anel.rotateX(Math.PI / 2); o.soltos = [];
  ilhas.forEach(([ix, iz], i) => { const k = new THREE.Group(); k.position.set(ix, -1.2, iz); if (P.nome === 'rim' && i) k.scale.setScalar(0.62); k.add(mesh(anel, soft([PAL.coral, PAL.mint][i], { c2: 0xffffff, pat: 'aa(sin(atan(vO.x,vO.z)*7.))' })));
    if (!i) { const b = mesh(new THREE.SphereGeometry(1.95, 48, 32), soft(0xffffff, { map: branco(THREE) })), c = [PAL.pink, 0xffffff, PAL.sun, 0xffffff, PAL.sky, 0xffffff].map(h => glsl(THREE, h)), a = b.material.onBeforeCompile; b.material.onBeforeCompile = (s) => { a(s); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `{ float f = fract(atan(vO.x,vO.z)/6.283185+.5)*6., n = floor(f), w = fwidth(f); w = w > 1. ? .02 : w; vec3 k = ${c[0]}, j = ${c[5]}; ${c.map((v, i) => `if(n>${i - 0.5}&&n<${i + 0.5}){k=${v};j=${c[(i + 5) % 6]};}`).join(' ')} k = mix(j, k, smoothstep(0., w, f-n)); k = mix(k, ${glsl(THREE, PAL.pink)}, aa(abs(vO.y)-1.86)); diffuseColor.rgb = k; }\n#include <roughnessmap_fragment>`); }; b.material.customProgramCacheKey = () => 'praia'; b.position.y = 1.15; b.rotation.z = 0.45; k.add(b); k.userData.b = b; }
    else { const e = mesh(estrela, soft(PAL.sun, { fin: 'goma', rim: 0.35 }), 0, 1.7, 0); e.scale.setScalar(1.5); k.add(e); k.userData.b = e; }
    g.add(k); o.soltos.push(k); });
  // clouds under and around, never over the road
  o.nuvens = new THREE.Group(); if (nuvem) for (let i = 0; i < 22; i++) { const a = i * 2.39996, d = 9 + Math.sqrt(i / 22) * 62, c = new THREE.Mesh(nuvem.geometry, nuvem.material), w = 0.75 + R() * 0.9; c.position.set(Math.cos(a) * d * 0.8, -8.5 - R() * 7, Math.sin(a) * d); c.scale.set(R() < 0.5 ? w : -w, w, w); c.rotation.y = R() * 6.28; o.nuvens.add(c); }
  return { g, ...o };
}

// ---------------------------------------------------------------- confetti and air puffs, fixed pools
export function criarFestim(THREE, max = 150) {
  const cx = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.05, 0.13, 1, 1, 1), soft(0xffffff, { clearcoat: 0 }), max), nv = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), soft(0xffffff, { clearcoat: 0, roughness: 0.8, sss: 0.55 }), 48), C = [], N = [], D = new THREE.Object3D(), nada = new THREE.Matrix4().makeScale(0, 0, 0), k = new THREE.Color(), pal = [PAL.pink, PAL.sun, PAL.sky, PAL.mint, PAL.violet, 0xffffff]; let ic = 0, inn = 0;
  for (const [m, L] of [[cx, C], [nv, N]]) { m.frustumCulled = false; for (let i = 0; i < m.count; i++) { L.push(null); m.setMatrixAt(i, nada); m.setColorAt(i, k.set(0xffffff)); } } nv.castShadow = false; cx.castShadow = false;
  return { malhas: [cx, nv],
    confete(x, y, z, n, f = 5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = f * (0.3 + Math.random() * 0.7); C[ic] = { x, y, z, vx: Math.cos(a) * v * 0.55, vy: v * 1.25, vz: Math.sin(a) * v * 0.55, a: Math.random() * 6, b: Math.random() * 6, wa: Math.random() * 9 - 4.5, t: 0, d: 2 + Math.random() }; cx.setColorAt(ic, k.set(pal[ic % 6])); ic = (ic + 1) % max; } cx.instanceColor.needsUpdate = true; },
    sopro(x, y, z, r = 0.2, vx = 0, vy = 0.6, vz = 0, cor = 0xffffff) { N[inn] = { x, y, z, r, vx, vy, vz, t: 0 }; nv.setColorAt(inn, k.set(cor)); nv.instanceColor.needsUpdate = true; inn = (inn + 1) % 48; },
    passo(dt) {
      let m = false; for (let i = 0; i < max; i++) { const o = C[i]; if (!o) continue; m = true; o.t += dt; if (o.t > o.d) { C[i] = null; cx.setMatrixAt(i, nada); continue; } o.vy -= 9 * dt; const d = Math.exp(-1.7 * dt); o.vx *= d; o.vy *= d; o.vz *= d; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.a += o.wa * dt; o.b += o.wa * 0.7 * dt; D.position.set(o.x, o.y, o.z); D.rotation.set(o.a, o.b, o.a); D.scale.setScalar(Math.min(1, (o.d - o.t) * 3)); D.updateMatrix(); cx.setMatrixAt(i, D.matrix); } if (m) cx.instanceMatrix.needsUpdate = true;
      m = false; D.rotation.set(0, 0, 0); for (let i = 0; i < 48; i++) { const o = N[i]; if (!o) continue; m = true; o.t += dt; const u = o.t / 0.5; if (u >= 1) { N[i] = null; nv.setMatrixAt(i, nada); continue; } o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; D.position.set(o.x, o.y, o.z); D.scale.setScalar(o.r * Math.sin(Math.PI * Math.min(1, 0.2 + u * 0.8)) * (1 + u * 0.8)); D.updateMatrix(); nv.setMatrixAt(i, D.matrix); } if (m) nv.instanceMatrix.needsUpdate = true;
    } };
}
