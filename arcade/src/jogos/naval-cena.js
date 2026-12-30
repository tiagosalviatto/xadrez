// naval-cena.js: everything that moves on the stage of the naval battle: two pools, boats, cannon, bombs, splashes, confetti.
// It knows positions and moments, never rules or network. Shapes: naval-pecas.js.
import { soft, puff, mesh, V, PAL, WHO } from '../kit.js';
import { barco, boia, matBoia, curativo, matCurativo, bomba, canhao, bote, piscina, ALTURA } from './naval-pecas.js';

const TAU = Math.PI * 2, mist = (a, b, k) => a + (b - a) * k, suave = (k) => k * k * (3 - 2 * k), prende = (v, a, b) => Math.min(b, Math.max(a, v));
export const FOV = 16;
const MEIO = 3.38;
/**
 * A duel. Where everything stands on a screen of W x H px whose score ends at `topo`. The radar always takes the whole width; my pool gets the height that is
 * left. On a short screen the opponents move up beside the clock and the cannon goes beside my mascot, so the cells stay big.
 */
function duelo(W, H, topo) {
  const el = W < 380 ? 71 : 68, u = Math.min(W * 0.985 / (MEIO * 2), (H * 0.968 - topo) / (W / H > 0.6 ? 12.4 : 9.4)), S = (H * 0.968 - topo) / (u * Math.sin(el * Math.PI / 180)), alto = (S - 2 - MEIO * 2 - 0.42) / (MEIO * 2), baixa = alto < 0.5;
  const s = prende(baixa ? (S - 0.15 - MEIO * 2 - 0.42) / (MEIO * 2) : alto, 0.34, 0.7), zr = (baixa ? 0.15 : 2) + MEIO, zm = zr + MEIO + 0.42 + MEIO * s, fim = zm + MEIO * s + 0.1, m = fim / 2, xr = -MEIO + MEIO * 2 * s, xc = (xr + MEIO) / 2 + 0.06;
  return {
    el, baixa, topo: -m, base: fim - m, radar: { x: 0, z: zr - m, s: 1 }, esconder: { x: 0, z: zr - m + (baixa ? 0 : 0.7), s: 1 }, luta: { x: -MEIO + MEIO * s, z: zm - m, s },
    canhao: baixa && s < 0.52 ? { x: xr + 0.85, z: zm - m + 0.25, s: 0.78 } : { x: xc, z: zm - m - 1.05, s: 0.94 }, eu: baixa && s < 0.52 ? { x: xr + 2.3, z: zm - m + 0.75, s: 0.82 } : { x: xc, z: zm - m + 1.45, s: 1 },
    fila: [{ x: baixa ? 2.2 : 0, z: zr - m - MEIO - 0.42, s: baixa ? 0.62 : 1.1 }], placa: { x: 0, z: zr - m - MEIO + 0.2 }, largo: 3.4, largoZ: 3.38,
  };
}
/**
 * Three or four people. The same grammar on every phone, whatever is going on: at the top, in the middle, whoever owns the sea under attack; at the bottom,
 * by the cannon, whoever shoots; at the sides, whoever watches. My own sea waits at the bottom left and takes the big place when the target is me.
 */
function roda(W, H, topo, nr, N) {
  const M = N / 2 + 0.38, el = W < 380 ? 71 : 68, sen = Math.sin(el * Math.PI / 180), alto = (H * 0.968 - topo) / sen, fila0 = 1.5, fresta0 = 0.88, u = Math.min(W * 0.93 / (M * 2), alto / (fila0 + M * 2 + fresta0 + M * 2 * 0.35 + 0.1)), S = alto / u, fresta = fresta0 + prende((S - 10.4) * 0.2, 0, 0.14);
  const s = prende((S - fila0 - M * 2 - fresta - 0.1) / (M * 2), 0.35, 0.62), sobra = Math.max(0, S - fila0 - M * 2 * (1 + s) - fresta - 0.1), fila = fila0 + Math.min(0.75, sobra), zr = fila + M, zm = zr + M + fresta + M * s, fim = zm + M * s + 0.1, m = fim / 2;
  const L = W / u / 2, xr = -L + 0.1 + M * 2 * s, xc = (xr + L) / 2, lado = s < 0.52, zf = zr - m - M - 0.42, k = fila * 0.54, h = M * 2 * s, big = prende(h / 2.6, 0.95, 1.3);
  return {
    el, baixa: false, topo: -m, base: fim - m, radar: { x: 0, z: zr - m, s: 1 }, esconder: { x: 0, z: zr - m + prende(S - 10.4, 0, 0.6), s: 1 }, luta: { x: -L + 0.1 + M * s, z: zm - m, s },
    canhao: lado ? { x: xr + 0.95, z: zm - m + 0.45, s: 0.74 } : { x: xc, z: zm - m - 0.5, s: 0.86 }, eu: lado ? { x: xr + 2.65, z: zm - m + 0.75, s: 0.86 } : { x: xc, z: zm - m + 1.55, s: 1 },
    canhaoMim: { x: 1.15, z: zm - m + 0.45, s: big }, euMim: { x: -1.15, z: zm - m + 0.85, s: big }, // the target is me: whoever shoots stands in the middle of my screen
    dono: { x: 0, z: zf, s: k }, lados: (nr === 2 ? [1] : [-1, 1]).map(d => ({ x: d * (L - 0.92), z: zf + 0.1, s: k * 0.7 })), fila: (nr === 2 ? [-1.5, 1.5] : [-2.05, 0, 2.05]).map(x => ({ x, z: zf, s: k * 0.88 })), placa: { z: zr - m - M + 0.2 }, fresta: zr - m + M + fresta / 2, largo: L * 0.99, largoZ: M,
  };
}
export const planta = (W, H, topo, nr, N) => (nr === 1 ? duelo(W, H, topo) : roda(W, H, topo, nr, N));
/** Water of a sea by its owner: deep and light, a hint of the owner's colour in the same blue. */
const aguaDe = (w) => ({ bolota: [0x4a2bc0, 0xa07bff], faisca: [0x0a6fae, 0x45c4e8], onda: [0x0a3fc4, 0x2f95ff], broto: [0x077f86, 0x2fcfb4] }[w] || [0x0a3fc4, 0x2f95ff]);

export function montar({ THREE, palco, gente, olho, rivais, vejoMeu, P, R }) {
  const { N, CASAS, FROTA, TOTAL } = R, O = (N - 1) / 2, META = N / 2, RADAR = P.radar, MEU = P, CANHAO = P.canhao;
  const G = palco.grupo, D = new THREE.Object3D(), cor = new THREE.Color(), v = V(0, 0, 0), add = (o, pai = G) => { pai.add(o); return o; }, minha = WHO[gente[olho].w].c, muitos = rivais.length > 1, tamBoia = 0.62;

  // ---------------------------------------------------------------- ground: a big soft beach mat
  const forma = (a, b, r) => { const s = new THREE.Shape(); s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5); return s; };
  const chao = -0.66, tap = new THREE.ExtrudeGeometry(forma(4.4, (P.base - P.topo) / 2 + 1.1, 1.5), { depth: 0.5, bevelSize: 0.3, bevelThickness: 0.28, bevelSegments: 7, curveSegments: 18 }).rotateX(-Math.PI / 2).translate(0, chao - 0.78, 0.5);
  const esteira = add(mesh(tap, soft(0xffd48f, { c2: 0xfff1d2, pat: 'aa(sin(vO.x*3.1))', sss: 0.22, clearcoat: 0, sheen: 0 }))); esteira.castShadow = false; esteira.renderOrder = 3;

  // ---------------------------------------------------------------- pools: the radar shows the sea of one opponent at a time (dono)
  const radar = piscina({ aro: PAL.violet, base: 0xffffff, funda: 0x0a3fc4, clara: 0x2f95ff, N }), meu = piscina({ aro: minha, base: 0xffffff, funda: 0x0b8fb8, clara: 0x52dfe0, N });
  add(radar.G); add(meu.G); const mares = [radar, meu];
  for (const m of mares) { m.r = new Float32Array(CASAS); m.g = new Float32Array(CASAS); m.b = new Float32Array(CASAS); m.a = new Float32Array(CASAS); m.alvo = { r: new Float32Array(CASAS), g: new Float32Array(CASAS), b: new Float32Array(CASAS) }; m.tranco = 0; m.vt = 0; }
  let dono = 0, emMim = 0, alvoMim = 0, virada = 0; // dono: whose sea the radar shows; emMim: 0..1, how much my sea has taken the big place; virada: the radar turning over
  const veste = () => { if (!muitos) return; const w = gente[rivais[dono]].w, [a, b] = aguaDe(w); radar.veste(WHO[w].c, a, b); }; veste();
  let abre = 0, foco = 0; // abre: 0 hiding, 1 battle. foco: 1 when the turn is mine
  const lugar = (m, c, x = 0, z = 0, y = 0) => m.G.localToWorld(v.set(c % N - O + x, y, Math.floor(c / N) - O + z)).clone(), lugarGrande = (c) => V(RADAR.x + c % N - O, 0, RADAR.z + Math.floor(c / N) - O); // where a cell of the big place will be, even while the seas are still changing places
  function casaEm(m, px, py, margem = 0.4) { const p = palco.chaoEm(px, py, m.G.position.y); if (!p) return null; const x = (p.x - m.G.position.x) / m.G.scale.x + META, z = (p.z - m.G.position.z) / m.G.scale.x + META; return { x: x - 0.5, z: z - 0.5, casa: x < -margem || z < -margem || x > N + margem || z > N + margem ? -1 : prende(Math.floor(z), 0, N - 1) * N + prende(Math.floor(x), 0, N - 1) }; }

  // ---------------------------------------------------------------- boats
  const naAgua = -0.02, novo = (w, i, pai) => { const o = add(barco(i, w), pai); o.visible = false; return { o, i, x: 0, z: 0, y: 0, ry: 0, vx: 0, vz: 0, vy: 0, vr: 0, tx: 0, tz: 0, tr: 0, alto: 0, s: 0, vs: 0, ts: 0, tomba: 0, vira: 0, rol: 0, vrol: 0, fase: i * 2.1 }; };
  const centro = ([x, y, d], i) => { const m = (FROTA[i] - 1) / 2; return [x + (d ? 0 : m) - O, y + (d ? m : 0) - O, d ? -Math.PI / 2 : 0]; };
  const meus = FROTA.map((_, i) => novo(gente[olho].w, i, meu.G)), deles = rivais.map((k) => FROTA.map((_, i) => { const b = novo(gente[k].w, i, radar.G); b.j = rivais.indexOf(k); return b; }));
  function poe(b, lugarB, direto) { const [x, z, r] = centro(lugarB, b.i); b.tx = x; b.tz = z; b.tr = r; if (direto) { b.x = b.tx; b.z = b.tz; b.ry = r; b.vx = b.vz = b.vr = 0; } }
  function barcos(dt, t) {
    for (const b of [...meus, ...deles.flat()]) {
      b.o.visible = (b.s > 0.02 || b.ts > 0) && (b.j == null || b.j === dono); if (b.s <= 0.02 && !b.ts) continue; const mola = (p, vv, alvo, k, c) => { b[vv] += ((alvo - b[p]) * k - b[vv] * c) * dt; b[p] += b[vv] * dt; };
      mola('x', 'vx', b.tx, 260, 22); mola('z', 'vz', b.tz, 260, 22); mola('ry', 'vr', b.tr, 210, 15); mola('y', 'vy', b.alto, 230, 17); mola('s', 'vs', b.ts, 190, 14); b.rol += (-b.rol * 120 - b.vrol * 7) * 0 + b.vrol * dt; b.vrol += (-b.rol * 90 - b.vrol * 5.5) * dt;
      b.vira += (b.tomba - b.vira) * (1 - Math.exp(-3.4 * dt)); const p = suave(prende(b.vira, 0, 1)), bal = (1 - p) * 0.045, afunda = b.o.parent === meu.G ? 0.02 : 0;
      b.o.position.set(b.x, naAgua + 0.08 + b.y + Math.sin(t * 1.7 + b.fase) * 0.025 * (1 - p) + Math.sin(p * Math.PI) * 0.25 + p * (0.02 - afunda), b.z);
      b.o.rotation.set(0, 0, 0); b.o.rotation.order = 'YXZ'; b.o.rotation.y = b.ry; b.o.rotation.x = p * Math.PI * 0.86 + b.rol + Math.sin(t * 1.3 + b.fase) * bal + (b.tr ? b.vx : b.vz) * 0.035; b.o.rotation.z = Math.sin(t * 1.1 + b.fase * 2) * bal * 0.6;
      b.o.scale.setScalar(Math.max(0.001, b.s));
    }
  }

  // ---------------------------------------------------------------- hits: heads in life rings on the radar, bandages on my boats
  const inst = (g, m, n, pai) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.castShadow = true; o.count = n; for (let i = 0; i < n; i++) { D.scale.setScalar(0); D.updateMatrix(); o.setMatrixAt(i, D.matrix); } return add(o, pai); };
  const cabecas = rivais.map((k) => ({ o: inst(boia(gente[k].w), matBoia(), TOTAL, radar.G), L: [] })), faixinhas = { o: inst(curativo(), matCurativo(), TOTAL, meu.G), L: [] };
  function saltador(l, dt) { l.vs += ((l.ts - l.s) * 260 - l.vs * 13) * dt; l.s = Math.max(0, l.s + l.vs * dt); if (l.y > 0 || l.vy > 0) { l.vy -= 15 * dt; l.y = Math.max(0, l.y + l.vy * dt); if (!l.y) { l.vs -= Math.min(5, -l.vy); l.vy = 0; } } }
  function marcas(dt, t) {
    cabecas.forEach((c, j) => { c.o.visible = c.L.length > 0 && j === dono; if (!c.L.length) return; for (let i = 0; i < TOTAL; i++) { const l = c.L[i]; if (!l) D.scale.setScalar(0); else { saltador(l, dt); const e = 1 + (1 - prende(l.s, 0, 1.4)) * 0.3; if (l.cx != null) { const k = 1 - Math.exp(-8 * dt); l.dx += (l.cx - l.dx) * k; l.dz += (l.cz - l.dz) * k; } D.position.set(l.dx, 0.1 + (l.alto || 0) + l.y + Math.sin(t * 1.9 + l.c) * 0.02, l.dz); D.rotation.set(Math.sin(t * 1.5 + l.c * 2) * 0.07, Math.sin(t * 0.9 + l.c) * 0.12, 0); D.scale.set(tamBoia * l.s * e, tamBoia * l.s, tamBoia * l.s * e); } D.updateMatrix(); c.o.setMatrixAt(i, D.matrix); } c.o.instanceMatrix.needsUpdate = true; });
    const f = faixinhas; f.o.visible = f.L.length > 0; if (f.o.visible) { for (let i = 0; i < TOTAL; i++) { const l = f.L[i]; if (!l) D.scale.setScalar(0); else { saltador(l, dt); const b = meus[l.b], a = l.lado, w = prende(1 - b.vira * 1.6, 0, 1); D.position.set(a * Math.cos(b.ry) + b.x, naAgua + 0.1 + b.y + ALTURA[l.b][l.j] + l.y, -a * Math.sin(b.ry) + b.z); D.rotation.set(b.rol, b.ry * 0.3, 0); D.scale.setScalar(Math.max(0, l.s * w * 0.95)); } D.updateMatrix(); f.o.setMatrixAt(i, D.matrix); } f.o.instanceMatrix.needsUpdate = true; }
  }

  // ---------------------------------------------------------------- cannon, bombs and their shadows
  const can = canhao(gente[olho].w); add(can.G); can.G.position.set(CANHAO.x, chao, CANHAO.z); can.mira = 0; can.inc = 0.5; can.tMira = Math.PI; can.tInc = 0.42; can.coice = 0; can.vc = 0;
  const bombas = gente.map(c => { const L = [0, 1, 2].map(() => { const o = add(bomba(c.w)); o.visible = false; return { o, on: false }; }); return L; }).flat(), donoBomba = (i) => Math.floor(i / 3);
  const plano = (frag, n, ordem) => { const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; varying vec3 q; void main(){ u=uv*2.-1.; q=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: frag }), n); o.setColorAt(0, cor.set(0)); o.frustumCulled = false; o.renderOrder = ordem; o.count = 0; return add(o); };
  const sombra = plano('varying vec2 u; varying vec3 q; void main(){ gl_FragColor=vec4(.02,.05,.30,q.r*(1.-smoothstep(.45,1.,length(u)))); }', 16, 5), alvo = plano('varying vec2 u; varying vec3 q; void main(){ float r=length(u), w=fwidth(r)*1.3, a=smoothstep(.70-w,.70,r)*smoothstep(.98,.98-w,r); float g=abs(fract(atan(u.y,u.x)/1.5708+q.g)-.5); a*=smoothstep(.09,.13,g); gl_FragColor=vec4(1.,1.,1.,a*q.r); }', 16, 6);
  /** Throws a bomb from `de` to `ate` (world points); it lands after `dur` seconds and calls `chega`. */
  function lanca(k, de, ate, dur, chega, raio = 1) { const b = bombas.find((b, i) => donoBomba(i) === k && !b.on) || bombas[k * 3]; if (b.on && b.chega) b.chega(); Object.assign(b, { on: true, t: 0, dur, de, ate, chega, raio, gira: Math.random() * 6 }); return b; }
  function voos(dt) {
    let n = 0; for (const b of bombas) {
      b.o.visible = b.on; if (!b.on) continue; b.t += dt; const k = Math.min(1, b.t / b.dur), H = 7.4, h = b.ate.y + 0.2; // up fast, almost straight down
      const q = suave(prende(k * 1.25, 0, 1)), y = mist(b.de.y, h, k) + 4 * H * k * (1 - k), vy = (1 - 2 * k), est = 1 + Math.min(0.34, Math.abs(vy) * 0.4) * (k > 0.02 ? 1 : 0.2), g = 1 / Math.sqrt(est), e = b.raio * mist(1.12, 1, k);
      b.o.position.set(mist(b.de.x, b.ate.x, q), y, mist(b.de.z, b.ate.z, q)); b.o.rotation.set(b.t * 5 + b.gira, b.gira, b.t * 2); b.o.scale.set(e * g, e * est, e * g); if (est > 1.12) { b.o.rotation.set((k - 0.5) * 0.6, b.gira + b.t * 6, 0); }
      const p = prende((k - 0.25) / 0.75, 0, 1); D.rotation.set(0, 0, 0); D.position.set(b.ate.x, b.ate.y + 0.035, b.ate.z); D.scale.setScalar(b.raio * mist(1.9, 0.8, p)); D.updateMatrix(); sombra.setMatrixAt(n, D.matrix); sombra.setColorAt(n, cor.setRGB(0.62 * p, 0, 0)); D.position.y += 0.015; D.scale.setScalar(b.raio * mist(2.3, 1.02, suave(k))); D.updateMatrix(); alvo.setMatrixAt(n, D.matrix); alvo.setColorAt(n++, cor.setRGB(Math.min(1, k * 9), b.t * 0.55 % 1, 0));
      if (k >= 1) { b.on = false; b.o.visible = false; const c = b.chega; b.chega = null; c && c(); }
    }
    for (const o of [sombra, alvo]) { o.count = n; o.visible = n > 0; if (n) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; } }
  }
  const boca = V(0, 0, 0);
  function aponta(p) { const dx = p.x - can.G.position.x, dz = p.z - can.G.position.z; can.tMira = Math.atan2(dx, dz); can.tInc = 0.62; }
  /** The cannon fires: mine in a duel; with more people it belongs to whoever has the turn, always at the big place. */
  function dispara(k, casas, dur, chega) { const L = casas.map(c => (muitos ? lugarGrande(c) : lugar(radar, c))), p = L[0].clone().add(L[L.length - 1]).multiplyScalar(0.5); aponta(p); can.mira = can.tMira; can.inc = can.tInc; can.vc = -9; can.G.rotation.y = can.mira; can.tubo.rotation.x = can.inc; can.G.updateMatrixWorld(true); can.tubo.localToWorld(boca.copy(can.boca)); fumaca(boca, 7); L.forEach((x, i) => lanca(k, boca.clone(), x, dur, i ? null : chega)); }
  // aim: the cell under the finger is outlined, its row and column light up (seen around the thumb) and my bomb hovers above it
  const previas = [0, 1, 2].map(() => { const o = add(bomba(gente[olho].w)); o.visible = false; return o; }), mira = { L: null, w: 0, x: 0, z: 0 };
  function miraEm(casas) { if (casas) { const x = casas.reduce((s, c) => s + c % N, 0) / casas.length, z = Math.floor(casas[0] / N); if (!mira.L) { mira.x = x; mira.z = z; } mira.tx = x; mira.tz = z; mira.n = casas.length; aponta(lugar(radar, casas[0])); } mira.L = casas; }
  function mirando(dt, t) {
    mira.w += ((mira.L ? 1 : 0) - mira.w) * (1 - Math.exp(-dt * (mira.L ? 40 : 14))); const k = 1 - Math.exp(-dt * 32); if (mira.L) { mira.x += (mira.tx - mira.x) * k; mira.z += (mira.tz - mira.z) * k; }
    radar.uni.uMira.value.set((mira.L ? mira.tx : mira.x) + 0.5, (mira.L ? mira.tz : mira.z) + 0.5, mira.n || 1, mira.w > 0.02 ? mira.w : 0);
    previas.forEach((o, i) => { o.visible = !!mira.L && i < mira.n; if (!o.visible) return; const p = radar.G.localToWorld(v.set(mira.x - O + i - (mira.n - 1) / 2, 2.1 + Math.sin(t * 7 + i) * 0.07, mira.z - O)); o.position.copy(p); o.rotation.set(0.25, t * 1.6, 0); o.scale.setScalar(0.86 * mira.w); });
  }
  function doCanhao(dt, t) {
    const giro = Math.atan2(Math.sin(can.tMira - can.mira), Math.cos(can.tMira - can.mira)); can.mira += giro * Math.min(1, dt * 9); can.inc += (can.tInc - can.inc) * Math.min(1, dt * 7); can.vc += (-can.coice * 230 - can.vc * 12) * dt; can.coice = prende(can.coice + can.vc * dt, -0.36, 0.3);
    can.G.rotation.y = can.mira; can.tubo.rotation.x = can.inc + Math.sin(t * 1.6) * 0.02; const s = 1 + can.coice, l = 1 / Math.sqrt(s); can.tubo.scale.set(l, s, l); can.G.position.y = chao; const a = CANHAO, b = P.canhaoMim || CANHAO; can.G.position.x = mist(a.x, b.x, emMim); can.G.position.z = mist(a.z, b.z, emMim); can.G.scale.setScalar(mist(a.s, b.s, emMim) * (0.001 + suave(prende(abre * 1.5 - 0.4, 0, 1))));
  }

  // ---------------------------------------------------------------- particles: drops, confetti, foam puffs, bubbles; one splash crown per target
  const enxame = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.visible = false; D.scale.setScalar(0); D.updateMatrix(); for (let i = 0; i < n; i++) { o.setColorAt(i, cor.set(0xffffff)); o.setMatrixAt(i, D.matrix); } add(o); return { o, i: 0, p: Array.from({ length: n }, () => ({ v: 0 })) }; };
  const gotas = enxame(new THREE.SphereGeometry(1, 10, 8), soft(0xe4f7ff, { fin: 'goma', sss: 0.75, rim: 0.7 }), 110), papel = enxame(puff(0.17, 0.07, 0.13, 0.035, 3), soft(0xffffff, { sss: 0.5 }), 150), espuma = enxame(new THREE.SphereGeometry(1, 14, 10), soft(0xffffff, { roughness: 0.8, clearcoat: 0, sss: 0.7 }), 40);
  const solta = (E, o, c) => { E.i = (E.i + 1) % E.p.length; Object.assign(E.p[E.i], { v: 1, t: 0, ...o }); if (c != null) { E.o.setColorAt(E.i, cor.set(c)); E.o.instanceColor.needsUpdate = true; } };
  function fumaca(p, n) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU; solta(espuma, { x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * 1.3, vy: 1 + Math.random() * 1.6, vz: Math.sin(a) * 1.3, r: 0.17 + Math.random() * 0.13, vida: 0.4 + Math.random() * 0.25 }); } }
  function festim(p, c, n, forca = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = (0.6 + Math.random() * 2.2) * forca; solta(papel, { x: p.x, y: p.y + 0.2, z: p.z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (3.6 + Math.random() * 3.6) * forca, a: Math.random() * 6, b: Math.random() * 6, wa: (Math.random() - 0.5) * 15, wb: (Math.random() - 0.5) * 15, r: 1 }, i % 4 ? c : i % 8 ? 0xffffff : PAL.sun); } }
  function bolhas(p, n, esc = 1) { for (let i = 0; i < n; i++) solta(gotas, { x: p.x + (Math.random() - 0.5) * 0.7 * esc, y: p.y - 0.1, z: p.z + (Math.random() - 0.5) * 0.4 * esc, vx: 0, vz: 0, vy: 0.5 + Math.random() * 0.5, r: (0.05 + Math.random() * 0.07) * esc, bolha: 0.5 + Math.random() * 0.7 }); }
  const gCoroa = (() => { const P = [], I = [], A = 72, B = 12; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const a = i / A * TAU, h = j / B, lob = 0.8 + 0.2 * Math.cos(a * 6), r = 0.2 + 0.14 * h + 0.16 * h * h * h; P.push(Math.cos(a) * r, 0.56 * lob * Math.sin(h * 1.75) / 0.984, Math.sin(a) * r); } for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; })();
  const mCoroa = soft(0xd8f3ff, { fin: 'goma', sss: 0.8, rim: 0.8 }); mCoroa.side = THREE.DoubleSide; const gJato = new THREE.CapsuleGeometry(0.13, 0.75, 6, 18).translate(0, 0.4, 0), coroas = Array.from({ length: 4 }, () => { const g = new THREE.Group(), a = new THREE.Mesh(gCoroa, mCoroa), b = new THREE.Mesh(gJato, mCoroa); g.add(a, b); g.visible = false; add(g); return { g, a, b, t: 9, e: 1 }; }); let ic = 0;
  function respingo(p, e, forca = 1) {
    const c = coroas[ic = (ic + 1) % 4]; c.t = 0; c.e = e; c.f = forca; c.g.position.copy(p); c.g.rotation.y = Math.random() * 6;
    for (let i = 0; i < 15; i++) { const a = Math.random() * TAU, s = (0.5 + Math.random() * 1.2) * e; solta(gotas, { x: p.x + Math.cos(a) * 0.15 * e, y: p.y + 0.1, z: p.z + Math.sin(a) * 0.15 * e, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (2.8 + Math.random() * 3.2) * Math.sqrt(e) * forca, r: (0.045 + Math.random() * 0.065) * e, piso: p.y - 0.1 }); }
  }
  function particulas(dt) {
    const anda = (E, f) => { let n = 0; E.p.forEach((p, i) => { if (!p.v) return; n++; f(p); if (!p.v) D.scale.setScalar(0); D.updateMatrix(); E.o.setMatrixAt(i, D.matrix); }); E.o.visible = n > 0; if (n) E.o.instanceMatrix.needsUpdate = true; };
    anda(gotas, (p) => { p.t += dt; if (p.bolha) { p.y += p.vy * dt; if (p.t > p.bolha) p.v = 0; D.position.set(p.x + Math.sin(p.t * 9 + p.r * 90) * 0.03, p.y, p.z); D.scale.setScalar(p.r * Math.min(1, p.t * 7)); D.rotation.set(0, 0, 0); return; } p.vy -= 15 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.piso) p.v = 0; D.position.set(p.x, p.y, p.z); D.rotation.set(0, 0, 0); D.scale.set(p.r, p.r * (1 + Math.min(0.8, Math.abs(p.vy) * 0.14)), p.r); });
    anda(papel, (p) => { p.t += dt; p.vy = Math.max(-2.6, p.vy - 12 * dt); const q = Math.exp(-1.7 * dt); p.vx *= q; p.vz *= q; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.wa * dt; p.b += p.wb * dt; if (p.y < -0.5 || p.t > 3) p.v = 0; D.position.set(p.x, p.y, p.z); D.rotation.set(p.a, p.b, 0); D.scale.setScalar(p.r * prende((p.y + 0.5) * 2, 0, 1)); });
    anda(espuma, (p) => { p.t += dt; const k = p.t / p.vida; if (k >= 1) p.v = 0; p.vx *= 0.94; p.vz *= 0.94; p.vy *= 0.95; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; D.position.set(p.x, p.y, p.z); D.rotation.set(0, 0, 0); D.scale.setScalar(p.r * Math.sin(Math.min(1, k * 0.85 + 0.15) * Math.PI)); });
    for (const c of coroas) { c.t += dt; const k = c.t / 0.62; c.g.visible = k < 1; if (!c.g.visible) continue; const s = Math.sin(Math.min(1, k) * Math.PI) ** 0.7, a = c.e * (0.75 + k * 0.75); c.a.scale.set(a, c.e * s * 1.15 * c.f + 0.001, a); const j = Math.sin(prende((k - 0.08) / 0.92, 0, 1) * Math.PI); c.b.scale.set(c.e * (1.1 - k * 0.6), c.e * j * 1.7 * c.f + 0.001, c.e * (1.1 - k * 0.6)); }
  }

  // ---------------------------------------------------------------- one frame
  const passa = (m, dt, rapido) => { for (const c of ['r', 'g', 'b']) for (let i = 0; i < CASAS; i++) m[c][i] += (m.alvo[c][i] - m[c][i]) * rapido; const a = m.uni.uS.value.image.data, d = m.uni.uD.value.image.data; for (let i = 0; i < CASAS; i++) { m.a[i] = Math.max(0, m.a[i] - dt * 1.5); a[i * 4] = m.r[i] * 255; a[i * 4 + 1] = m.g[i] * 255; a[i * 4 + 2] = m.b[i] * 255; a[i * 4 + 3] = m.a[i] * 255; d[i * 4 + 3] = m.temBoia && m.temBoia[i] ? 255 : 0; } m.uni.uS.value.needsUpdate = m.uni.uD.value.needsUpdate = true; };
  return {
    P, chao, radar, miraEm, mira, acorda() { radar.vt += 2.6; can.vc -= 4; }, meu, meus, deles, cabecas, faixinhas, can, bombas, lugar, casaEm, poe, centro, lanca, dispara, aponta, festim, respingo, bolhas, fumaca,
    get abre() { return abre; }, set abre(k) { abre = k; }, get dono() { return dono; }, get emMim() { return emMim; }, get virando() { return virada > 0; },
    /** The radar turns to the sea of opponent j. The caller repaints the cells. */
    mostra(j, direto) { if (j !== dono && !direto) { virada = 1; radar.vt += 1.5; } dono = j; veste(); for (const c of ['r', 'g', 'b']) radar[c].fill(0); radar.a.fill(0); },
    /** Is the sea under attack mine? Then it comes to the big place. */
    vemMeu(sim, direto) { alvoMim = Number(sim); if (direto) emMim = alvoMim; },
    /** A bomb touched the water of cell c: ripple and a shake of the pool. */
    treme(m, c, f = 1) { m.a[c] = 1; m.vt -= 1.5 * f; },
    cabeca(j, c, direto) { const l = cabecas[j].L; if (l.some(x => x.c === c) || l.length >= TOTAL) return; l.push({ c, dx: c % N - O, dz: Math.floor(c / N) - O, s: direto ? 1 : 0.2, vs: 0, ts: 1, y: 0, vy: direto ? 0 : 4.6, alto: 0 }); },
    /** A sunk ship keeps one head, in its middle: loose heads are the hits that still matter. */
    junta(j, casas, x, z, direto) { const L = cabecas[j].L.filter(l => casas.includes(l.c)); L.forEach((l, i) => { l.cx = x; l.cz = z; l.alto = 0.18; if (direto) { l.dx = x; l.dz = z; } if (i) { l.ts = 0; if (direto) l.s = 0; } }); },
    remenda(b, j, direto) { const l = faixinhas.L; if (l.some(x => x.b === b && x.j === j)) return; l.push({ b, j, lado: j - (FROTA[b] - 1) / 2, s: direto ? 1 : 0, vs: 0, ts: 1, y: 0, vy: direto ? 0 : 3.4 }); },
    limpa() { cabecas.forEach(c => { c.L.length = 0; }); faixinhas.L.length = 0; for (const m of mares) { for (const c of ['r', 'g', 'b']) m.alvo[c].fill(0); } for (const b of deles.flat()) { b.ts = b.s = 0; b.tomba = b.vira = 0; } for (const b of meus) { b.tomba = b.vira = 0; } for (const b of bombas) { b.on = false; b.o.visible = false; } },
    quadro(dt, t, meuTurno, escurece = true) {
      const e = suave(prende(abre, 0, 1)), A = MEU.esconder, B = MEU.luta; foco += (Number(meuTurno) - foco) * Math.min(1, dt * 9);
      for (const m of mares) { m.vt += (-m.tranco * 210 - m.vt * 11) * dt; m.tranco += m.vt * dt; }
      emMim += prende(alvoMim - emMim, -dt * 3.4, dt * 3.4); virada = Math.max(0, virada - dt * 4.5); const g = e * (1 - suave(emMim)), voa = Math.sin(emMim * Math.PI) * 0.9; // g: 0 = my sea at the big place, 1 = waiting at the bottom
      const sm = mist(A.s, B.s * mist(1, 0.95, foco), g) * (1 + meu.tranco * 0.35), X = mist(A.x, RADAR.x, e), Z = mist(A.z, RADAR.z, e); meu.G.position.set(mist(X, B.x, g), meu.tranco * 0.8 + voa, mist(Z, B.z, g)); meu.G.scale.setScalar(sm);
      const er = prende((abre - 0.25) / 0.75, 0, 1), pop = er < 1 ? 1 - Math.pow(1 - er, 3) * Math.cos(er * 9) : 1; const fica = 1 - suave(prende(emMim * 1.6, 0, 1)), vira = Math.sin(virada * Math.PI); radar.G.visible = er > 0.001 && fica > 0.01; radar.G.scale.setScalar(Math.max(0.001, pop * fica * RADAR.s * (muitos ? 1 - 0.13 * vira : mist(0.94, 1, foco)) * (1 + radar.tranco * 0.18))); radar.G.position.set(RADAR.x, radar.tranco * 0.7 + (1 - er) * 0.5, RADAR.z); G.updateMatrixWorld(true);
      radar.uni.viva.value = muitos ? 1 : mist(0.05, 1, foco); meu.uni.viva.value = 1 - (escurece ? 0.75 * foco * g : 0); for (const m of mares) { m.uni.tempo.value = t; passa(m, dt, 1 - Math.exp(-11 * dt)); }
      barcos(dt, t); marcas(dt, t); doCanhao(dt, t); mirando(dt, t); voos(dt); particulas(dt);
    },
    vejoMeu, bote,
  };
}
