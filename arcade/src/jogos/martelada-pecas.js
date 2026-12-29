// martelada-pecas.js: the toys of the game (moles, bomb, helmet, hammer, rings, stars, ink). Shapes are shared, only transforms change.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, PAL, WHO, ell, cap, blend, netMesh, soft, gloss, puff, tube, mesh } from '../kit.js';
const Y = V(0, 1, 0);
// One painted piece of a merged shape: geometry, colour, where, size, turn.
function peca(g, cor, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) {
  g = g.clone(); g.deleteAttribute('uv'); if (!g.index) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); }
  g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)));
  const c = new THREE.Color(cor), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const redondo = (t, k = 6, e = 0.28) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), k)), e);
const estrela = (n, r1, r2) => { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = i / n * Math.PI + Math.PI / 2, r = i & 1 ? r2 : r1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; };

export function pecas() {
  const S = new THREE.SphereGeometry(1, 20, 14), X = puff(0.23, 0.065, 0.06, 0.028, 3), dente = puff(0.105, 0.15, 0.06, 0.022, 3), G = {}, M = {};
  // Bodies are one continuous skin, paws included; faces are one painted mesh each.
  G.toupeira = netMesh(blend([[ell(0, 0.5, 0, 0.57, 0.72, 0.54), 0], [ell(0, 0.98, 0, 0.5, 0.44, 0.48), 0.3], [ell(-0.38, 1.31, 0, 0.145, 0.145, 0.1), 0.08], [ell(0.38, 1.31, 0, 0.145, 0.145, 0.1), 0.08], [ell(0, 0.93, 0.42, 0.26, 0.18, 0.16), 0.12], [cap(-0.47, 0.52, 0.2, -0.36, 0.62, 0.55, 0.12, 0.13), 0.1], [cap(0.47, 0.52, 0.2, 0.36, 0.62, 0.55, 0.12, 0.13), 0.1]]), [-0.85, -0.4, -0.75], [0.85, 1.7, 0.85], 0.058);
  G.bomba = netMesh(blend([[ell(0, 0.72, 0, 0.6, 0.66, 0.58), 0], [cap(0, 1.3, 0, 0, 1.42, 0, 0.17, 0.16), 0.05], [cap(0, 1.42, 0, 0.13, 1.64, 0, 0.055, 0.05), 0.04]]), [-0.75, -0.1, -0.75], [0.75, 1.8, 0.75], 0.058);
  const olhos = (hit) => [-1, 1].flatMap(s => hit ? [0.8, -0.8].map(r => peca(X, PAL.ink, [s * 0.2, 1.13, 0.475], [1, 1, 1], [0, s * 0.25, r])) : [peca(S, PAL.ink, [s * 0.195, 1.13, 0.445], [0.1, 0.138, 0.055]), peca(S, 0xffffff, [s * 0.195 + 0.025, 1.185, 0.492], [0.036, 0.045, 0.016]), peca(S, 0xffffff, [s * 0.195 - 0.025, 1.08, 0.492], [0.017, 0.021, 0.01])]);
  const focinho = [peca(S, 0xff5c8d, [0, 1.0, 0.585], [0.105, 0.075, 0.07]), ...[-1, 1].map(s => peca(S, 0xff9f8a, [s * 0.36, 0.98, 0.36], [0.085, 0.055, 0.04], [0, s * 0.75, 0]))];
  G.cara = mergeGeometries([...olhos(false), ...focinho, ...[-1, 1].map(s => peca(dente, 0xffffff, [s * 0.056, 0.80, 0.555]))]);
  G.caraX = mergeGeometries([...olhos(true), ...focinho, peca(S, 0x7a1240, [0, 0.815, 0.545], [0.1, 0.085, 0.05]), peca(S, 0xff7fa6, [0, 0.775, 0.575], [0.065, 0.04, 0.035])]);
  G.caraBomba = mergeGeometries([-1, 1].flatMap(s => [peca(S, 0xffffff, [s * 0.2, 0.88, 0.5], [0.135, 0.16, 0.07]), peca(S, PAL.ink, [s * 0.165, 0.86, 0.562], [0.055, 0.07, 0.02]), peca(puff(0.3, 0.085, 0.09, 0.04, 3), 0xffd24a, [s * 0.215, 1.045, 0.5], [1, 1, 1], [0, 0, s * 0.42])]).concat([peca(puff(0.3, 0.1, 0.06, 0.045, 3), 0xffffff, [0, 0.62, 0.565], [1, 1, 1], [0.15, 0, 0]), ...[-1, 0, 1].map(s => peca(puff(0.022, 0.1, 0.07, 0.01, 2), PAL.ink, [s * 0.07, 0.62, 0.566], [1, 1, 1], [0.15, 0, 0]))]));
  G.fagulha = new THREE.ExtrudeGeometry(estrela(6, 0.24, 0.11), { depth: 0.03, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); G.fagulha.translate(0, 0, -0.015);
  // Crown: a wall whose top runs in five round points, thick enough to look inflated.
  { const P = [], I = [], n = 60, m = 10; for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, h = 0.13 + 0.17 * Math.pow(0.5 + 0.5 * Math.cos(a * 5), 0.8); for (let j = 0; j <= m; j++) { const b = j / m * 6.2832, up = 0.5 - 0.5 * Math.cos(b), r = 0.29 + up * 0.05 + Math.sin(b) * 0.04; P.push(Math.sin(a) * r, up * h, Math.cos(a) * r); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); w.setIndex(I); w.computeVertexNormals(); G.coroa = mergeGeometries([peca(w, 0xffffff), ...[0, 1, 2, 3, 4].map(k => peca(S, [PAL.pink, PAL.sky, PAL.mint][k % 3], [Math.sin(k * 1.2566) * 0.35, 0.33, Math.cos(k * 1.2566) * 0.35], [0.062, 0.062, 0.062]))]); }
  // Helmet: a fat dome with a rolled brim and a crest.
  { const p = [[0.001, 0.47], [0.2, 0.455], [0.38, 0.38], [0.5, 0.24], [0.55, 0.08], [0.56, 0.02], [0.64, 0.02], [0.69, -0.03], [0.66, -0.09], [0.56, -0.1], [0.5, -0.06]], c = new THREE.CatmullRomCurve3(p.map(([x, y]) => V(x, y, 0))), q = c.getPoints(34).map(v => new THREE.Vector2(Math.max(0.0005, v.x), v.y)), l = new THREE.LatheGeometry(q.reverse(), 40);
    G.capacete = mergeGeometries([peca(l, PAL.sky), peca(new THREE.TorusGeometry(0.5, 0.075, 10, 26, 2.5), 0xffffff, [0, -0.05, 0], [1, 1, 1], [0, Math.PI / 2, 0.32 + Math.PI / 2 - Math.PI / 2]), peca(S, PAL.sun, [0, 0.16, 0.555], [0.12, 0.12, 0.06])]); }
  G.boia = new THREE.TorusGeometry(0.80, 0.27, 18, 52); G.boia.rotateX(Math.PI / 2);
  G.furo = new THREE.CircleGeometry(0.72, 40); G.furo.rotateX(-Math.PI / 2);
  // Hammer: bellows between two caps, axis up; the handle leaves sideways so the thumb never hides the hit.
  G.cabeca = tube(new THREE.LineCurve3(V(0, -1.1, 0), V(0, 1.1, 0.0001)), (t) => 0.74 * (Math.abs(t - 0.5) < 0.255 ? 0.85 + 0.09 * Math.cos((t - 0.5) * 6.283 * 9.8) : 1.06) * redondo(t, 12, 0.3), 130, 36);
  G.cabo = tube(new THREE.LineCurve3(V(0.5, 0, 0), V(3.0, 0, 0.0001)), (t) => 0.19 * redondo(t, 24, 0.4) * (t > 0.84 ? 1.42 : 1), 60, 16);
  G.clarao = new THREE.ExtrudeGeometry(estrela(12, 1.5, 1.0), { depth: 0.05, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 3 }); G.clarao.rotateX(-Math.PI / 2);
  G.estrelinha = new THREE.ExtrudeGeometry(estrela(5, 0.17, 0.085), { depth: 0.05, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }); G.estrelinha.translate(0, 0, -0.025);
  G.bolha = new THREE.SphereGeometry(1, 18, 12);
  { const n = 11, R = [1, 0.62, 1.12, 0.6, 0.92, 0.66, 1.2, 0.58, 1.0, 0.7, 0.85], s = new THREE.Shape(new THREE.SplineCurve([...Array(n + 1).keys()].map(i => { const a = i / n * 6.2832, r = R[i % n]; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); })).getPoints(70)); G.tinta = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelSize: 0.16, bevelThickness: 0.14, bevelSegments: 6 }); G.tinta.rotateX(-Math.PI / 2); }

  const pintado = (o = {}) => { const m = soft(0xffffff, { sss: 0.2, rim: 0.12, ...o }); m.vertexColors = true; return m; }, barriga = { c2: 0xffdcb8, pat: 'aa(1.-length((vO.xy-vec2(0.,.90))/vec2(.27,.19)))*step(.2,vO.z)' };
  M.toupeira = [soft(0xc98a5a, barriga), soft(0xb87850, barriga)]; M.ouro = soft(0xffcf2e, { ...barriga, c2: 0xfff3c4, fin: 'goma' }); M.bomba = soft(0x4a2f8a, { fin: 'goma', sss: 0.35, rim: 0.5, c2: 0xffb52e, pat: 'step(1.36,vO.y)*step(vO.y,1.47)*0.+step(1.47,vO.y)' });
  M.cara = pintado({ roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.04 }); M.fagulha = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd24a).multiplyScalar(1.7) });
  const listra = 'aa(sin(atan(vO.x,vO.z)*8.)-.35)'; M.boia = [soft(PAL.coral, { c2: 0xffffff, pat: listra }), soft(PAL.pink, { c2: 0xffffff, pat: listra })]; M.boiaDe = Object.fromEntries(Object.keys(WHO).map(w => [w, soft(0x4a2f8a, { c2: WHO[w].c, pat: listra })]));
  { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 82, 8, 64, 64, 66); r.addColorStop(0, '#1d0a30'); r.addColorStop(0.7, '#351450'); r.addColorStop(1, '#6a2f86'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; M.furo = new THREE.MeshBasicMaterial({ map: t }); }
  M.cabeca = Object.fromEntries(Object.entries(WHO).map(([w, o]) => [w, soft(o.c, { c2: w === 'faisca' ? 0xffffff : PAL.sun, pat: 'aa(abs(vO.y)-.6)' })])); M.cabo = soft(0xffffff, { c2: PAL.pink, pat: 'aa(sin(vO.x*7.+atan(vO.y,vO.z)))' });
  M.clarao = soft(0xffffff, { sss: 0.9 }); M.solto = soft(0xffffff, { sss: 0.7 }); M.tinta = soft(0x3a1f78, { fin: 'goma', sss: 0.3, rim: 0.35 }); M.ponto = soft(0xd99a00, { roughness: 0.6, clearcoat: 0.1 }); M.pontoOn = Object.fromEntries(Object.entries(WHO).map(([w, o]) => [w, soft(w === 'faisca' ? 0xffffff : o.c, { fin: 'goma' })]));

  // One occupant per hole; vestir() turns it into any kind without creating anything.
  function morador(v) {
    const g = new THREE.Group(), corpo = mesh(G.toupeira, M.toupeira[v]), cara = mesh(G.cara, M.cara), chapeu = mesh(G.capacete, M.cara), pavio = mesh(G.fagulha, M.fagulha, 0.14, 1.72, 0.02); cara.castShadow = pavio.castShadow = false; g.add(corpo, cara, chapeu, pavio); g.visible = false; let ja = '';
    return { g, corpo, cara, chapeu, pavio, vestir(k, x) { const c = k + x; if (c === ja) return; ja = c; const b = k === 'bomba'; corpo.geometry = b ? G.bomba : G.toupeira; corpo.material = b ? M.bomba : k === 'ouro' ? M.ouro : M.toupeira[v]; cara.geometry = b ? G.caraBomba : x ? G.caraX : G.cara; pavio.visible = b; chapeu.visible = (k === 'capacete' && !x) || k === 'ouro'; chapeu.geometry = k === 'ouro' ? G.coroa : G.capacete; k === 'ouro' ? chapeu.position.set(0, 1.36, 0) : chapeu.position.set(0, 1.27, 0); chapeu.rotation.set(k === 'ouro' ? 0.1 : -0.12, 0, 0); chapeu.scale.setScalar(k === 'ouro' ? 0.95 : 0.92); } };
  }
  function martelo(w) { const g = new THREE.Group(), c = new THREE.Group(), a = mesh(G.cabeca, M.cabeca[w]), h = mesh(G.cabo, M.cabo); c.add(a, h); c.position.x = -2.9; g.add(c); g.visible = false; return { g, cabeca: a, cabo: h }; } // origin = end of the handle
  // Loose bits (stars, puffs): one instanced mesh, a ring of slots.
  function soltos(geo, n, pai) {
    const m = new THREE.InstancedMesh(geo, M.solto, n), P = [...Array(n)].map(() => ({ v: 0 })), o = new THREE.Object3D(), c = new THREE.Color(); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; o.scale.setScalar(0); o.updateMatrix(); for (let i = 0; i < n; i++) { m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(0xffffff)); } pai.add(m); let k = 0;
    return { m, solta(x, y, z, vx, vy, vz, cor, vida = 0.6, tam = 1, g = 12) { const p = P[k]; Object.assign(p, { x, y, z, vx, vy, vz, v: vida, t: vida, tam, g, r: Math.random() * 6, w: (Math.random() - 0.5) * 14 }); m.setColorAt(k, c.set(cor)); m.instanceColor.needsUpdate = true; k = (k + 1) % n; }, passo(dt) { for (let i = 0; i < n; i++) { const p = P[i]; if (p.v <= 0) continue; p.v -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const q = Math.max(0, p.v / p.t); o.position.set(p.x, p.y, p.z); o.rotation.set(-0.7, 0, p.r + p.w * (p.t - p.v)); o.scale.setScalar(p.tam * Math.min(1, q * 2.2) * Math.min(1, 0.4 + (1 - q) * 6)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; } };
  }
  const todos = () => Object.values(M).flatMap(x => x.isMaterial ? [x] : Object.values(x));
  return { G, M, Y, morador, martelo, soltos, todos, limpa() { Object.values(G).forEach(g => g.dispose()); todos().forEach(m => { m.map?.dispose(); m.dispose(); }); [S, X, dente].forEach(g => g.dispose()); } };
}
