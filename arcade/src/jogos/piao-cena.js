// piao-cena.js: everything that moves on the stage of the spinning tops.
// It only reads the drawn places and the state; it never touches the rule.
import * as THREE from 'three';
import { soft, lerMalha, V, PAL, WHO } from '../kit.js';
import { tigela, pe, piao, estrela, bocados, clarao, rastro, FUNDO, CURVA, ASSENTO, TAM } from './piao-pecas.js';
import * as R from './piao-regra.js';

const lim = (v, a, b) => Math.max(a, Math.min(b, v)), giraCurto = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rnd = Math.random;
const CHAO = -4.6; // height of the clouds a top falls into
const DESCE = 24;  // steps a top takes to land at the start of a round
const NUVENS = [   // rows of clouds from back to front, in bowl radii: x, height, z, size, mirrored
  [-1.45, -0.5, -1.5, 0.62, 0], [1.5, -0.6, -1.6, 0.68, 1], [-1.3, -0.95, 0.2, 0.46, 1], [1.4, -1.0, 0.0, 0.52, 0], [-1.15, -1.55, 1.15, 0.5, 0],
  [1.2, -1.75, 1.2, 0.56, 1], [-0.2, -2.35, 1.75, 0.62, 1], [-1.5, -2.7, 1.9, 0.6, 0], [1.35, -2.75, 1.9, 0.62, 0],
];

export async function criarCena({ palco, jogadores, eus, q, som, vibra }) {
  const G = palco.grupo, R0 = R.TIGELA[q], T = tigela(R0), quem = (k) => ({ id: jogadores[k].i }), O = new THREE.Object3D();
  G.add(T.m, pe(R0));
  const nuvem = await lerMalha(new URL('../../assets/malhas/nuvem.bin', import.meta.url));
  const algodao = soft(0xffffff, { roughness: 0.7, clearcoat: 0, sss: 0.55, rim: 0.3 }), nuvens = new THREE.InstancedMesh(nuvem, algodao, NUVENS.length);
  NUVENS.forEach(([x, y, z, s, e], i) => {
    O.position.set(x * R0, y * R0, z * R0); O.rotation.set(0, (i % 3 - 1) * 0.16 + (e ? Math.PI : 0), 0); O.scale.setScalar(s * R0 * 0.27); O.updateMatrix(); nuvens.setMatrixAt(i, O.matrix);
  });
  nuvens.receiveShadow = true; nuvens.frustumCulled = false; G.add(nuvens);

  // ---- loose bits
  const estrelas = bocados(estrela(1), soft(0xffffff, { sss: 0.55, rim: 0.4 }), 72, { peso: 9, gira: 7, freia: 1.6 });
  const fofo = bocados(new THREE.SphereGeometry(1, 14, 10), soft(0xffffff, { roughness: 0.8, clearcoat: 0, sss: 0.6, rim: 0.3 }), 64, { peso: 1.2, gira: 1, freia: 3, cresce: true });
  const tontas = new THREE.InstancedMesh(estrela(0.13, 0.05), soft(PAL.sun, { sss: 0.7 }), q * 3); tontas.frustumCulled = false;
  const clar = [clarao(), clarao()], trofeu = new THREE.Mesh(estrela(0.62, 0.42), soft(PAL.sun, { sss: 0.6, rim: 0.4 })); trofeu.visible = false; trofeu.castShadow = true;
  G.add(estrelas.m, fofo.m, tontas, trofeu, ...clar.map(c => c.m));
  function faisca(x, y, z, n, f, cor = PAL.sun) {
    for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.45 + rnd() * 0.75); estrelas.solta(x, y, z, Math.cos(a) * v, 1.5 + rnd() * f * 0.55, Math.sin(a) * v, 0.09 + rnd() * 0.12, 0.5 + rnd() * 0.35, i % 3 ? cor : 0xffffff); }
  }
  function pluf(x, y, z, n, f) {
    for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.4 + rnd() * 0.7), c = Math.cos(a), s = Math.sin(a); fofo.solta(x + c * 0.3, y, z + s * 0.3, c * v, f * (0.35 + rnd() * 0.7), s * v, 0.2 + rnd() * 0.26, 0.55 + rnd() * 0.35); }
  }

  // ---- tops: place > tilt > squash along any axis (eixo, forma, corpo) > body and rider
  const J = jogadores.map((c, k) => {
    const g = () => new THREE.Group(), lugar = g(), tomba = g(), eixo = g(), forma = g(), corpo = g(), gira = piao(c.w), m = palco.mascote(c.w, TAM), vento = rastro(WHO[c.w].c);
    lugar.add(tomba); tomba.add(eixo); eixo.add(forma); forma.add(corpo); corpo.add(gira); m.pai(corpo); m.y = ASSENTO; G.add(lugar, vento.m); lugar.scale.setScalar(R.RAIO / 0.76);
    return { k, cor: WHO[c.w].c, lugar, tomba, eixo, forma, corpo, gira, m, vento,
      x: 0, y: 6, z: 0, vx: 0, vz: 0, ox: 0, oz: 0, // drawn place, speed, what a hit is holding back
      tx: 0, tz: 0, wx: 0, wz: 0,                   // tilt and its speed
      e: 1, ve: 0, h: 1, vh: 0,                     // length along the axis, height
      giro: k, vg: 15, caiuEm: 0, olha: 0, tonto: 0, beira: 0, sopro: 0, zuniu: 0, para: 0, fora: 0, rodada: -1, chegou: false, espia: null, pula: 0 };
  });
  if (eus >= 0) T.uni.uC.value.set(J[eus].cor);
  const rumo = { x: 0, y: -1 }; let k = 1, vk = 0, mole = 0, tempo = 0, murchou = false, perto = 1, treme = 0, tro = null, ic = 0, vazia = false; const tr = V(0, 0, 0);
  /** Height and slope of the skin at distance r from the middle, for a bowl of radius Rn. */
  const altura = (r, Rn) => { const f = FUNDO * Rn / R0, d = r - Rn; return d <= 0 ? f * (r / Rn) ** CURVA : f + 0.17 * (1 - ((d - 0.25) / 0.25) ** 2) - Math.max(0, d - 0.25) * 1.2; };
  const ladeira = (r, Rn) => (r < Rn ? Math.atan(CURVA * FUNDO / R0 * (r / Rn) ** (CURVA - 1)) : 0);

  // ---- moments
  /** Two tops hit. f = closing speed, w = share of i in it. */
  function choque(i, j, f, x, z, w) {
    const A = J[i], B = J[j], dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l, forte = lim((f - 2) / 9, 0, 1), meu = i === eus || j === eus, b = quem(meu ? eus : i);
    for (const [p, s, parte] of [[A, -1, 1 - w], [B, 1, w]]) { // whoever takes more bends more
      const g = 0.35 + parte; p.corpo.rotation.y = Math.atan2(nz, nx); p.eixo.rotation.y = -p.corpo.rotation.y; p.ve -= (3 + 9 * forte) * g; p.para = 0.016 + 0.05 * forte;
      p.wx += nx * s * (2 + 9 * forte) * g; p.wz += nz * s * (2 + 9 * forte) * g; p.vg *= 1 - 0.5 * forte * parte; p.m.empurra(nx * s, nz * s, 2 + 5 * forte * g); p.m.aperta(2 + 4 * forte);
    }
    if (f > 4) {
      const c = clar[ic ^= 1], y = altura(Math.hypot(x, z), R0 * k) + 0.8; c.uni.e.value = 0; c.uni.s.value = rnd() * 6; c.m.visible = true; faisca(x, y, z, Math.round(5 + 13 * forte), 3 + 4.5 * forte);
      c.m.position.set(x, y + 0.1, z - 0.35); c.m.rotation.x = -0.95; c.m.scale.setScalar(2.5 + 2.2 * forte); // behind the riders: their faces are the photo
    }
    treme = Math.max(treme, forte * 0.16); tr.set(nx, 0.5, nz);
    som('bean_bump', { b, v: 1 + f * 0.4 }); if (f > 6) som('bumper_bounce', { b, v: 2 + 4 * forte }); if (f > 9.5) som('ball_clack', { b, v: f * 0.7 }); if (meu) vibra(f > 8 ? [35, 25, 70] : f > 4 ? 30 : 12);
  }
  function cai(p, n) { p.fora = 1; p.caiuEm = n; som('throw_toss', { b: quem(p.k) }); if (p.k === eus) vibra([60, 40, 90]); p.m.estica(5); p.m.bracoE = p.m.bracoD = 0.9; p.vento.limpa(); }
  function plop(p) { const { x, z } = p.lugar.position; p.fora = 2; p.lugar.visible = false; pluf(x, CHAO + 0.5, z, 16, 3.4); faisca(x, CHAO + 0.8, z, 5, 3, p.cor); som('pocket_gulp', { b: quem(p.k) }); som('land_squish', { b: quem(p.k), v: 7 }); }
  /** Out of the round: the rider pops up on a little cloud behind the bowl and watches. */
  function assiste(p) {
    const n = J.filter(o => o.espia).length, g = p.espia = new THREE.Group(), c = new THREE.Mesh(nuvem, algodao); c.scale.setScalar(0.38); c.position.y = -0.6; g.add(c); G.add(g);
    g.position.y = -2.4; p.lado = (vazia ? { 2: [-0.6, 0.6], 3: [-1, 0, 1], 4: [-1, -0.34, 0.34, 1] }[q] : q === 3 ? [-1, 1, 0] : [-1, 1, 0, 0])[vazia ? p.k : n]; p.vy = 7.2; p.pousou = false; p.m.pai(g); Object.assign(p.m, { y: 0, ry: 0, tam: 1, bracoE: 0.5, bracoD: 0.5 }); som('recover_pop', { b: quem(p.k) });
  }
  function volta(p) {
    if (p.espia) { p.m.pai(p.corpo); G.remove(p.espia); p.espia = null; p.m.tam = TAM; p.m.y = ASSENTO; }
    Object.assign(p, { fora: 0, chegou: false, tx: 0, tz: 0, wx: 0, wz: 0, e: 1, ve: 0, h: 1, vh: 0, ox: 0, oz: 0 }); p.lugar.visible = true; p.m.bracoE = p.m.bracoD = 0; p.vento.limpa();
  }

  // ---- one frame, in parts
  function bacia(dt, S) { // the bowl: follows the rule while it shrinks, swells back with a wobble
    const modo = S.s[R.MODO], alvo = S.f < 0 ? 1 : S.Rn / R0, some = alvo < 0.999 && modo !== R.CAINDO, u = T.uni, h = dt / 3;
    if (modo === R.CAINDO || S.f < 0) for (let i = 0; i < 3; i++) { vk += ((alvo - k) * 130 - 13 * vk) * h; k += vk * h; } else { vk = 0; k += (alvo - k) * Math.min(1, 14 * dt); }
    mole += ((some ? 0.55 + 0.45 * (1 - alvo) : 0) - mole) * Math.min(1, 5 * dt); u.k.value = k; u.mole.value = mole; u.t.value = tempo; u.quente.value = some ? 0.5 + 0.5 * Math.sin(tempo * 9) : 0;
    if (some && !murchou && modo === R.JOGO) { murchou = true; som('stumble_wobble'); som('dive_whoosh'); vibra([15, 30, 15]); } if (modo === R.CAINDO) murchou = vazia = false;
  }
  /** Springs, in small steps so that a slow phone does not shake. gx, gz: where the top wants to lean. */
  function molas(p, dt, gx, gz, v) {
    if (p.para > 0) return; const n = Math.ceil(dt * 120), h = dt / n, comp = v > 3 ? 1 + Math.min(0.12, v * 0.011) : 1; p.giro += p.vg * dt;
    if (v > 3 && Math.abs(p.ve) < 0.6 && Math.abs(p.e - 1) < 0.14) { p.corpo.rotation.y = Math.atan2(p.vz, p.vx); p.eixo.rotation.y = -p.corpo.rotation.y; } // no hit going on: stretch along the way it goes
    for (let i = 0; i < n; i++) {
      p.wx += ((gx - p.tx) * 190 - 15 * p.wx) * h; p.wz += ((gz - p.tz) * 190 - 15 * p.wz) * h; p.tx = lim(p.tx + p.wx * h, -0.75, 0.75); p.tz = lim(p.tz + p.wz * h, -0.75, 0.75);
      p.ve += ((comp - p.e) * 420 - 17 * p.ve) * h; p.e = lim(p.e + p.ve * h, 0.62, 1.35); p.vh += ((1 - p.h) * 300 - 14 * p.vh) * h; p.h = lim(p.h + p.vh * h, 0.6, 1.4);
    }
  }
  function cavaleiro(p, dt, v) {
    const m = p.m; m.vx = p.vx * 1.3; m.vz = p.vz * 1.3;
    if (!p.espia) {
      m.x = m.z = 0; m.y = m.chao = ASSENTO; if (p.tonto > 0.3 || p.fora) p.olha += 15 * dt; else { p.olha = giraCurto(p.olha); p.olha += (lim(p.vx * 0.1, -0.5, 0.5) - p.olha) * Math.min(1, 8 * dt); } m.ry = p.olha; // faces the camera, spins when dizzy
      const susto = Math.max(p.tonto, p.beira), a = 0.4 * Math.sin(tempo * 26); if (!p.fora) { m.bracoE = susto * (0.5 + a) + 0.12 + v * 0.03; m.bracoD = susto * (0.5 - a) + 0.12 + v * 0.03; } return;
    }
    const g = p.espia.position, zr = R0 * k + 1.35, y = FUNDO * k * 0.6 + 0.4; g.x = p.lado * R0 * k * 0.62; g.z = -Math.sqrt(zr * zr - g.x * g.x);
    if (p.pousou) { g.y = y + Math.sin(tempo * 2.2 + p.k) * 0.05; m.bracoE = m.bracoD = 0.15 + 0.12 * Math.sin(tempo * 7 + p.k); return; }
    p.vy -= 19 * dt; g.y += p.vy * dt; if (p.vy < 0 && g.y < y) { p.pousou = true; m.aperta(6); som('land_squish', { b: quem(p.k), v: 3 }); }
  }
  function umPiao(p, dt, S) {
    const { s, n, f } = S, b = p.k * R.P, modo = s[R.MODO], on = s[b + R.VIVO] === 1, [x, z] = S.ve(p.k), Rk = R0 * k, sombra = T.uni.uS.value[p.k];
    if (p.rodada !== s[R.RODADA]) { p.rodada = s[R.RODADA]; volta(p); p.x = x; p.z = z; }
    if (on && p.fora) { volta(p); p.chegou = true; p.y = Math.max(p.y, -1); } // the fall was taken back by a late command
    // Out by the rule, but a late command could still save it: it teeters on the rim until that is impossible. Then it falls for good.
    const fora = !on && s[b + R.CAIU] > 0; if (fora && !p.fora && n - s[b + R.CAIU] >= 4 && S.certo(s[b + R.CAIU])) cai(p, n); const caiu = n - p.caiuEm, segura = fora && !p.fora;
    // place: a hit holds it for a few frames, then it catches up
    if (p.para > 0) { p.para -= dt; p.ox = p.x - x; p.oz = p.z - z; } else { const d = Math.exp(-(S.f > 0 && s[R.MODO] === R.FIM ? 9 : 26) * dt); p.ox *= d; p.oz *= d; }
    p.x = x + p.ox; p.z = z + p.oz; p.vx = s[b + R.VX]; p.vz = s[b + R.VZ];
    if (segura) { const l = Math.hypot(p.x, p.z) || 1e-6, d = Math.min(l, Rk + 0.36 + 0.05 * Math.sin(tempo * 17)); p.x *= d / l; p.z *= d / l; p.ox = p.x - x; p.oz = p.z - z; p.vx *= 0.3; p.vz *= 0.3; }
    const r = Math.hypot(p.x, p.z) || 1e-6, ux = p.x / r, uz = p.z / r, v = Math.hypot(p.vx, p.vz), chao = altura(Math.min(r, Rk + 0.7), Rk); let px = p.x, pz = p.z;
    // height: coming down at the start of a round, falling, or on the skin
    const t = modo === R.CAINDO ? n - s[R.DESDE] : f < 0 ? (f + 2300 - p.k * 230) * 0.06 : 99, alto = t < DESCE ? (1 - (t / DESCE) ** 2) * 6.5 : 0;
    if (t >= DESCE && !p.chegou) { p.chegou = true; p.vh = -9; som('land_squish', { b: quem(p.k), v: 5 }); pluf(px, chao + 0.1, pz, 5, 1.6); p.m.aperta(5); }
    p.lugar.visible = p.fora < 2 && t > 0;
    if (p.fora === 1) { const seg = caiu / 60, d = Rk + 0.42 + Math.min(1.35, seg * 2.4); px = ux * (d - seg * 2.6 * Math.abs(ux)); pz = uz * d + Math.abs(ux) * seg * 4.6; p.y = FUNDO * k + 0.1 + 2.8 * seg - 15 * seg * seg; if (p.y < CHAO + 0.2) plop(p); } // kept close to the bowl; at the sides it curves to the front, or it would leave the screen
    else if (!p.fora) { const y = chao + alto; p.y = p.y < y - 0.02 && t >= DESCE ? p.y + (y - p.y) * Math.min(1, 18 * dt) : y; }
    p.lugar.position.set(px, p.y, pz);
    // tilt: leans into the pull (mine at once, before the physics answers), circles when dizzy, hangs over the edge
    const tonto = on && s[b + R.TONTO] > 0, beira = segura ? 1 : on && modo === R.JOGO ? lim((r - Rk + 0.35) / 0.5, 0, 1) : 0; p.tonto += ((tonto ? 1 : 0) - p.tonto) * Math.min(1, (tonto ? 20 : 4) * dt);
    if (beira > 0.45 && p.beira <= 0.45) { som('stumble_wobble', { b: quem(p.k) }); if (p.k === eus) vibra(20); } p.beira = beira;
    const mx = p.k === eus ? S.manche.x : 0, mz = p.k === eus ? S.manche.z : 0, pende = beira * 0.45 - ladeira(r, Rk) * 0.6, bamba = 0.035 + 0.3 * p.tonto + (segura ? 0.34 : 0.22) * beira, a = tempo * (segura ? 19 : 13) + p.k;
    p.vg += ((on ? 15 + v * 0.8 : 9) - p.vg) * Math.min(1, 1.6 * dt); molas(p, dt, p.vx * 0.035 + mx * 0.16 + ux * pende + Math.cos(a) * bamba, p.vz * 0.035 + mz * 0.16 + uz * pende + Math.sin(a) * bamba, v);
    if (p.fora === 1) p.tomba.quaternion.setFromAxisAngle(V(uz, 0, -ux), 1.2 + caiu / 8); else p.tomba.rotation.set(p.tz, 0, -p.tx);
    p.gira.rotation.y = -p.giro; const w = 1 / Math.sqrt(p.e * p.h); p.forma.scale.set(p.e * w, p.h / Math.sqrt(p.h), w); cavaleiro(p, dt, v);
    // shadow, wind, dust
    const alt = Math.max(0, p.y - chao); sombra.set(px, pz, 1.42 * (1 + alt * 0.1), p.fora || t <= 0 ? 0 : 0.95 / (1 + alt * 0.7));
    p.sopro += ((on && !alto ? lim((v - 2.2) / 4, 0, 1) : 0) - p.sopro) * Math.min(1, 9 * dt); p.vento.m.visible = p.sopro > 0.02; p.vento.passo(px, p.y + 0.3, pz, p.sopro);
    p.zuniu -= dt; if (on && v > 6.8 && p.zuniu < 0 && !tonto) { p.zuniu = p.k === eus ? 1.6 : 3; som('dive_whoosh', { b: quem(p.k) }); }
    if (on && r > Rk * 0.72 && v > 3 && rnd() < dt * 14) fofo.solta(px - p.vx * 0.05, p.y + 0.1, pz - p.vz * 0.05, -p.vx * 0.15, 0.8, -p.vz * 0.15, 0.1, 0.4);
    if (p.fora === 2 && !p.espia && (vazia || (modo === R.JOGO && caiu > 70))) assiste(p);
  }
  function enfeites(dt, S) {
    J.forEach((p, i) => { const { x, y, z } = p.lugar.position; for (let j = 0; j < 3; j++) { const a = tempo * 7 + j * 2.094; O.position.set(x + Math.cos(a) * 0.8, y + 2.25 + Math.sin(a * 2) * 0.05, z + Math.sin(a) * 0.8); O.rotation.set(-0.5, a, 0); O.scale.setScalar(p.fora ? 0 : p.tonto); O.updateMatrix(); tontas.setMatrixAt(i * 3 + j, O.matrix); } }); tontas.instanceMatrix.needsUpdate = true; // stars around a dizzy head
    for (const c of clar) if (c.m.visible && (c.uni.e.value += dt / 0.24) >= 1) c.m.visible = false;
    if (eus >= 0) { const p = J[eus], mk = T.uni.uM.value, d = T.uni.uD.value, u = Math.min(1, 24 * dt); mk.set(p.x, p.z, 1.42, mk.w + ((p.chegou && !p.fora ? 1 : 0) - mk.w) * Math.min(1, 14 * dt));
      const l = Math.hypot(S.manche.x, S.manche.z); if (l > 0.05) { rumo.x = S.manche.x / l; rumo.y = S.manche.z / l; } const f = Math.max(l, 0.12); d.x += (rumo.x * f - d.x) * u; d.y += (rumo.y * f - d.y) * u; } // the arrow stays, small, when the finger rests: it says which top is mine
    if (tro) { // star of the round over the winner's head
      tro.t += dt; const { x, y, z } = J[tro.k].lugar.position, u = lim(tro.t / 0.32, 0, 1) - 1, some = lim((tro.t - 0.75) / 0.2, 0, 1); trofeu.visible = tro.t < 0.95;
      trofeu.scale.setScalar(Math.max(0.001, (1 + 2.2 * u ** 3 + 1.2 * u ** 2) * (1 - some))); trofeu.position.set(x, y + 3.5, z); trofeu.rotation.set(-0.45, Math.sin(tro.t * 5) * 0.5, 0); if (tro.t > 1) tro = null;
    }
    estrelas.passo(dt); fofo.passo(dt);
    treme *= Math.exp(-9 * dt); G.position.copy(tr).multiplyScalar(Math.sin(tempo * 75) * treme); perto += (lim(1 + (1 - k) * 0.95, 1, 1.5) - perto) * Math.min(1, 6 * dt); G.scale.setScalar(perto); // the eye comes closer while the bowl shrinks
  }
  return { J, T, choque,
    /** S = { s state, n step, f phase, ve(k) drawn place, certo(n) step n is settled, Rn radius, manche {x, z}: my pull, -1..1 } */
    quadro(dt, S) { tempo += dt; bacia(dt, S); for (const p of J) umPiao(p, dt, S); enfeites(dt, S); },
    ponto(k) { const p = J[k]; tro = { k, t: 0 }; p.m.estica(6); p.vh += 5; som('collect_chime', { b: quem(k), de: jogadores[k].i }); faisca(p.x, p.y + 2, p.z, 10, 3); },
    /** Nobody won the round: they all pop up on the cloud together, arms open. */
    ninguem() { vazia = true; som('grab_squeak', { release: true }); },
    festa(ks, dt) {
      for (const k of ks) {
        const p = J[k], a = p.pula, g = p.lugar.position; p.pula += dt * 6.4; const y = Math.abs(Math.sin(p.pula)); if (Math.floor(p.pula / Math.PI) !== Math.floor(a / Math.PI)) { p.vh -= 6; som('jump_boing', { b: quem(k) }); }
        g.y += y * 0.8; p.m.bracoE = p.m.bracoD = 0.5 + 0.5 * y; if (rnd() < dt * 14) faisca(g.x, g.y + 1.6, g.z, 3, 4, rnd() < 0.5 ? PAL.sun : p.cor);
      }
    },
  };
}
