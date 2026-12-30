// capota-cena.js: everything that moves on the stage of Capotagem. It reads the drawn places and the state; it never touches the rule.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, lerMalha, V, PAL, WHO } from '../kit.js';
import { bocados, estrela, clarao, rastro } from './piao-pecas.js';
import * as Pe from './capota-pecas.js'; import * as R from './capota-regra.js';

const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), rnd = Math.random, some = (dt, k) => 1 - Math.exp(-k * dt);
const curto = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const VISAO = { 2: 7.3, 3: 7.75, 4: 8.45 }; // half of what the width of the screen shows
/** The spheres of the kit with a quarter of the triangles; anything else as it is. */
function leve(g) {
  const n = g.attributes.position.count; g = g.clone(); g.deleteAttribute('uv'); if (n !== 825) return g.index ? g : g.setIndex([...Array(n).keys()]);
  const I = []; for (let y = 0; y < 24; y += 2) for (let x = 0; x < 32; x += 2) { const a = y * 33 + x + 2, b = y * 33 + x, c = (y + 2) * 33 + x, d = c + 2; if (y) I.push(a, b, d); if (y < 22) I.push(b, c, d); } return g.setIndex(I);
}

export async function criarCena({ palco, jogadores, eus, q, som, vibra }) {
  const G = palco.grupo, mundo = new THREE.Group(), fundo = new THREE.Group(), quem = (k) => ({ id: jogadores[k].i }), O = new THREE.Object3D(), M = new THREE.Matrix4(), K = new THREE.Color(); G.add(mundo, fundo);
  const trilho = Pe.pista(q), base = R.PISTA[q].baixo; mundo.add(trilho.m, Pe.saia(q));

  // ---- light and camera
  const sc = palco.luz.shadow.camera, antes = [sc.left, sc.right, sc.top, sc.bottom], S = R.PISTA[q].larg + 2.6; Object.assign(sc, { left: -S, right: S, top: S, bottom: -S }); sc.updateProjectionMatrix();
  const L = VISAO[q]; palco.camera({ pontos: [V(-L, base, 0), V(L, base, 0), V(-L, base + 9, 0), V(L, base + 9, 0)], el: 17, faixa: [0.36, 0.75], margem: 1, fov: 26 });

  // ---- background
  const nuvem = await lerMalha(new URL('../../assets/malhas/nuvem.bin', import.meta.url)), algodao = soft(0xffffff, { roughness: 0.7, clearcoat: 0, sss: 0.55, rim: 0.3 });
  const NUV = [[-6.6, 8.6, -15, 0.42, 0], [6.6, 14.6, -18, 0.5, 1], [-3.2, 19.6, -22, 0.55, 1], [7.4, 4.6, -12, 0.36, 0]], nuvens = new THREE.InstancedMesh(nuvem, algodao, NUV.length); nuvens.frustumCulled = false;
  const velhas = G.parent.children.filter(o => o.isMesh && o !== G && Math.abs(o.position.x) >= 9 && o.position.z <= -8); for (const o of velhas) o.visible = false; // the stage's own clouds would cross the track
  const morros = Pe.morros(q), porta = Pe.portal(q === 4 ? 5.6 : 5.0, 0.62, PAL.coral, Pe.CREME), baloes = [Pe.balao(PAL.pink, Pe.CREME), Pe.balao(PAL.sky, PAL.sun)], festao = Pe.bandeirolas(V(-L - 3, 15.6, -6), V(L + 3, 16.4, -6), 13, 3.2);
  morros.position.set(0, 0, -14); porta.position.set(0, 0.2, -4.6); porta.scale.y = q === 4 ? 1.22 : 1.12; baloes[0].scale.setScalar(2.3); baloes[1].scale.setScalar(1.55); fundo.add(nuvens, morros, porta, festao, ...baloes); for (const o of [morros, porta, festao, ...baloes]) o.castShadow = false; porta.receiveShadow = true;

  // ---- loose bits
  const cores = jogadores.map(c => WHO[c.w].c), F = Pe.frota(cores), bolhas = Pe.bolhas(q); mundo.add(F.casca, F.extra, F.rodas, bolhas);
  const miuda = Pe.estrelinha(1, 0.5); const trapos = bocados(Pe.retalho(), soft(0xffffff, { sss: 0.5, rim: 0.3 }), 60, { peso: 11, gira: 9, freia: 1.1 }), estrelas = bocados(miuda, soft(0xffffff, { sss: 0.55, rim: 0.4 }), 30, { peso: 8, gira: 7, freia: 1.4 }), fofo = bocados(new THREE.SphereGeometry(1, 10, 7).deleteAttribute('uv'), soft(0xffffff, { roughness: 0.8, clearcoat: 0, sss: 0.6, rim: 0.3 }), 56, { peso: 1, gira: 1, freia: 3, cresce: true });
  const soltas = bocados(F.rodas.geometry, F.rodas.material, 16, { peso: 15, gira: 6, freia: 0.3 }); trapos.m.material.side = THREE.DoubleSide;
  const clar = [clarao(), clarao(), clarao()], prem = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(estrela(0.55, 0.4), soft(PAL.sun, { sss: 0.7, rim: 0.4 })), r = rastro(PAL.sun, 14); m.visible = r.m.visible = false; m.frustumCulled = false; mundo.add(m, r.m); return { m, r, t: -1 }; });
  mundo.add(trapos.m, estrelas.m, fofo.m, soltas.m, ...clar.map(c => c.m)); let ic = 0;
  for (const o of [trapos, estrelas, fofo, soltas]) { const solta = o.solta; o.ate = 0; o.solta = (...a) => { o.ate = Math.max(o.ate, tempo + a[7] + 0.1); solta(...a); }; } // idle pools are not drawn
  const brilha = (x, y, z, n, f, cor) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.4 + rnd() * 0.8); estrelas.solta(x, y, z, Math.cos(a) * v, Math.sin(a) * v + 1.5, (rnd() - 0.4) * f, 0.1 + rnd() * 0.13, 0.45 + rnd() * 0.35, i % 3 ? cor : 0xffffff); } };
  const poeira = (x, y, n, f, vx = 0) => { for (let i = 0; i < n; i++) fofo.solta(x + (rnd() - 0.5) * 0.8, y, 0.4 + rnd(), vx + (rnd() - 0.5) * f * 2, 0.4 + rnd() * f, (rnd() - 0.3) * f, 0.12 + rnd() * 0.17, 0.4 + rnd() * 0.3); };
  const estala = (x, y, tam, cor, z = 1.3) => { const c = clar[ic = (ic + 1) % 3]; c.uni.e.value = 0; c.uni.c.value.set(cor); c.uni.s.value = rnd() * 6; c.m.visible = true; c.m.position.set(x, y, z); c.m.scale.setScalar(tam); };

  // ---- cars: place > turn > squash; the driver rides inside
  const J = jogadores.map((c, k) => {
    const lugar = new THREE.Group(), forma = new THREE.Group(), m = palco.mascote(c.w, Pe.TAM); lugar.add(forma); m.pai(forma); mundo.add(lugar);
    const p = { k, c, cor: cores[k], tinta: c.w === 'faisca' ? 0xffb700 : cores[k], lugar, forma, m, x: 0, y: 0, a: 0, vx: 0, vy: 0, e: 1, ve: 0, tl: 0, vt: 0, giro: 0, mola: [0.1, 0.1], ar: 0, vez: 0, ate: null, incha: 0, chave: 0, foi: 0, fora: false, bolha: 0, alegre: 0, olha: k % 2 ? -0.5 : 0.5, zuniu: 0, para: 0, vyAr: 0, volume: 1, nasce: 1, piscar: 0 };
    const caras = m.g.children.filter(o => o.isMesh && !o.castShadow), porMat = new Map(); // one face instead of ten little meshes
    for (const o of caras) { const id = o.material.type + o.material.color.getHex(); if (!porMat.has(id)) porMat.set(id, []); porMat.get(id).push(o); o.visible = false; }
    const novas = [...porMat.values()].map(l => { const o = new THREE.Mesh(mergeGeometries(l.map(u => leve(u.geometry))), l[0].material); o.frustumCulled = false; m.g.add(o); return o; }); p.desfaz = () => { for (const o of novas) { m.g.remove(o); o.geometry.dispose(); } for (const o of caras) o.visible = true; };
    return p;
  });
  const seta = eus >= 0 ? Pe.seta(J[eus].tinta) : null; if (seta) mundo.add(seta);
  let tempo = 0, treme = 0, congela = 0, zoom = 1, cx = 0, foco = null, setaS = 0, visto = new Array(6).fill(-1e6);

  // ---- moments
  /** A head was touched: the driver starts to swell. Who did it is lit in its own colour. */
  function pego(p, autor) {
    p.incha = 0.001; p.ve -= 6; p.m.bracoE = p.m.bracoD = 1; som('grab_squeak', { b: quem(p.k) }); som('stumble_wobble', { b: quem(p.k) });
    const [hx, hy] = cabeca(p); estala(hx, hy + 0.3, 4.2, autor >= 0 ? J[autor].cor : 0xffffff, -1); if (autor >= 0) { const a = J[autor]; a.ve += 5; a.alegre = 1.5; brilha(hx, hy + 0.4, 0.8, 7, 4, a.cor); }
    if (p.k === eus || autor === eus) { vibra(p.k === eus ? [50, 30, 50] : 30); congela = 0.05; }
  }
  const cabeca = (p) => [p.x - Math.sin(p.a) * 1.2, p.y + Math.cos(p.a) * 1.2];
  /** The bang. A star leaves the balloon and flies to whoever did it. */
  function estouro(p, autor) {
    const [x, y] = cabeca(p); p.fora = true; p.incha = 0; p.lugar.visible = false; estala(x, y, 5.2, PAL.sun); treme = Math.max(treme, p.k === eus || autor === eus ? 0.2 : 0.1);
    for (let i = 0; i < 17; i++) { const a = rnd() * 6.283, v = 4 + rnd() * 6; trapos.solta(x, y, 0.3, Math.cos(a) * v, Math.sin(a) * v + 3, (rnd() - 0.2) * 4, 0.18 + rnd() * 0.24, 0.7 + rnd() * 0.5, i % 4 ? p.cor : WHO[p.c.w].c2); }
    for (let i = 0; i < 4; i++) soltas.solta(p.x + (i < 2 ? -0.9 : 0.9), p.y - 0.2, i % 2 ? 0.7 : -0.7, (i < 2 ? -1 : 1) * (2 + rnd() * 3), 5 + rnd() * 3, (rnd() - 0.3) * 2, 1, 0.9 + rnd() * 0.3);
    poeira(x, y, 8, 3); som('bead_burst', { b: quem(p.k) }); som('paint_splat', { b: quem(p.k) }); if (p.k === eus) vibra([80, 40, 120]);
    if (autor < 0) return; const t = prem.find(o => o.t < 0) || prem[0]; Object.assign(t, { t: 0, x, y, k: autor }); t.m.material.color.set(PAL.sun); t.m.visible = t.r.m.visible = true; t.r.limpa();
  }
  function chegou(p) { p.alegre = 1; p.ve += 6; p.m.estica(6); const [x, y] = cabeca(p); brilha(x, y + 0.6, 0.8, 9, 4, PAL.sun); som('collect_chime', { b: quem(p.k), de: p.c.i }); if (p.k === eus) vibra([20, 30, 45]); }
  function choque(i, j, f, x, y, w) {
    const forte = lim((f - 2.5) / 8), meu = i === eus || j === eus, b = quem(meu ? eus : i); if (f > 4) { estala(x, y, 1.9 + 1.9 * forte, 0xffffff); brilha(x, y, 0.9, Math.round(3 + 9 * forte), 3 + 4 * forte, PAL.sun); }
    for (const [k, parte] of [[i, 1 - w], [j, w]]) { const p = J[k]; p.ve -= (2 + 5 * forte) * (0.4 + parte); p.m.empurra(k === i ? -1 : 1, 0, 2 + 5 * forte * parte); p.m.aperta(2 + 3 * forte); }
    treme = Math.max(treme, forte * 0.12); som('bean_bump', { b, v: 1 + f * 0.4 }); if (f > 4.5) som('bumper_bounce', { b, v: 2 + 4 * forte }); if (meu) vibra(f > 7 ? [30, 20, 45] : 16);
  }
  function volta(p) { Object.assign(p, { fora: false, incha: 0, e: 1, ve: 0, tl: 0, vt: 0, ar: 30, volume: 1, nasce: 0, bolha: 0.01, alegre: 0 }); p.lugar.visible = true; p.m.bracoE = p.m.bracoD = 0.6; som('dimeiawhoosh', { b: quem(p.k) }); }

  // ---- one frame
  function carro(p, dt, E) {
    const { s, n, f } = E, b = p.k * R.P, md = s[b + R.MODO], [x, y, a] = E.ve(p.k), quando = s[b + R.DESDE], meu = p.k === eus;
    if (p.ate !== s[b + R.ATE] && md === R.ANDA) { if (p.ate !== null && s[b + R.ATE] > 0) volta(p); p.ate = s[b + R.ATE]; }
    // caught, burst, or only a scare
    if (md === R.INCHA && !p.incha && !p.fora && Math.abs(quando - p.chave) > 40) { p.chave = quando; pego(p, s[b + R.AUTOR]); }
    if (md === R.FORA && !p.fora && (E.livre || R.podeMostrar(s, p.k, E.firmeEm))) { if (!p.incha) p.chave = quando - R.TICKS.incha; estouro(p, s[b + R.AUTOR]); }
    if (md === R.ANDA && p.incha) { p.incha = 0; p.chave = 0; som('grab_squeak', { b: quem(p.k), release: true }); } if (md === R.ANDA && p.fora) { p.fora = false; p.lugar.visible = true; }
    if (p.fora) { p.bolha = 0; return; }
    p.vx = s[b + R.VX]; p.vy = s[b + R.VY]; p.x = x; p.y = y; p.a = a; const cai = f < 0 ? lim((-f - 2250 + p.k * 180) / 420) : 0; p.y += cai * cai * 11; // the drop at the beginning
    if (f < 0 && !cai && p.nasce) { p.nasce = 0; p.ve = -10; som('land_squish', { b: quem(p.k), v: 6 }); poeira(p.x, p.y - 0.8, 5, 1.6); } p.lugar.visible = cai < 1;
    // ground, landings, jumps
    const ar = md === R.ANDA && n - s[b + R.SOLO] > 3 && f > 0; if (ar) { p.ar++; p.vyAr = Math.min(p.vyAr, p.vy); } else { if (p.ar > 9) { const v = lim(-p.vyAr / 12, 0.2, 1); p.ve -= 13 * v; p.m.aperta(3 + 6 * v); som('land_squish', { b: quem(p.k), v: 3 + 6 * v }); poeira(p.x, p.y - 0.85, Math.round(2 + 5 * v), 1.6); if (meu) vibra(Math.round(8 + 14 * v)); } p.ar = 0; p.vyAr = 0; }
    if (p.vez !== s[b + R.VEZES]) { p.vez = s[b + R.VEZES]; if (f > 0) { p.ve += 11; p.m.estica(6); som('jump_boing', { b: quem(p.k) }); poeira(p.x, p.y - 0.8, 4, 1.5); } }
    const dir = meu ? E.dir : 0, frente = p.vx * Math.cos(p.a) + p.vy * Math.sin(p.a), pisa = !ar && Math.abs(frente) > 5 && dir && Math.sign(dir) !== Math.sign(frente); if (pisa) { if (rnd() < dt * 30) poeira(p.x, p.y - 0.8, 1, 1, p.vx * 0.3); if ((p.zuniu -= dt) < 0) { p.zuniu = 0.6; som('tire_squeal', { b: quem(p.k) }); } }
    if (!ar && Math.abs(frente) > 7 && rnd() < dt * 9) poeira(p.x - Math.sign(frente) * 1.1, p.y - 0.75, 1, 0.8, p.vx * 0.2);
    // springs, in small steps: length of the body, lean of the shell (mine answers the thumb before the physics does)
    const gas = meu ? dir : lim((p.vx - (p.ovx ?? p.vx)) / Math.max(dt, 0.008) / 25, -1, 1); p.ovx = p.vx; const quer = ar ? 0 : gas * 0.13, passos = Math.ceil(dt * 120), h = dt / passos, alto = ar ? 1 + lim(Math.abs(p.vy) * 0.012, 0, 0.12) : 1;
    for (let i = 0; i < passos; i++) { p.ve += ((alto - p.e) * 330 - 15 * p.ve) * h; p.e = lim(p.e + p.ve * h, 0.78, 1.35); p.vt += ((quer - p.tl) * 150 - 13 * p.vt) * h; p.tl += p.vt * h; }
    p.giro -= (ar ? dir * 14 : frente / R.RODA) * dt; for (const i of [0, 1]) p.mola[i] += (lim(R.mola(s, p.k, i), 0, 0.34) - p.mola[i]) * some(dt, 26);
    p.lugar.position.set(p.x, p.y, 0); p.lugar.rotation.z = p.a; const w = 1 / Math.sqrt(p.e); p.forma.scale.set(w, p.e, w); p.forma.rotation.z = p.tl; p.forma.position.y = (p.e - 1) * 0.35;
    // the driver
    const m = p.m, protegido = md === R.ANDA && s[b + R.ATE] > n, co = Math.cos(p.a), se = Math.sin(p.a); m.vx = (p.vx * co + p.vy * se) * 1.2; m.vz = 0; m.x = 0; m.z = 0; p.alegre = Math.max(0, p.alegre - dt * 1.4);
    if (p.incha) { // the balloon: grows in three gulps and trembles
      p.incha = Math.min(1, p.incha + dt / (R.TICKS.incha / 60)); const u = p.incha, v = lim(u * 1.02) ** 0.7 + 0.05 * Math.sin(u * 19), fim = u >= 1 ? 0.05 * Math.sin(tempo * 60) : 0; p.volume = 1 + 1.15 * v + fim; m.bracoE = 0.9 + 0.3 * Math.sin(tempo * 34); m.bracoD = 0.9 - 0.3 * Math.sin(tempo * 34); m.ry = curto(m.ry) * (1 - some(dt, 9));
    } else {
      p.volume += (1 - p.volume) * some(dt, 12); const medo = ar && Math.cos(p.a) < 0.35 ? 1 : 0, feliz = p.alegre > 0 ? 1 : 0, bal = Math.sin(tempo * 24 + p.k), alvo = medo || feliz ? 0.85 : ar ? 0.5 : 0.1; m.bracoE += (alvo + (medo || feliz ? 0.35 * bal : 0) - m.bracoE) * some(dt, 16); m.bracoD += (alvo - (medo || feliz ? 0.35 * bal : 0) - m.bracoD) * some(dt, 16);
      const vira = Math.abs(p.vx) > 1.2 ? Math.sign(p.vx) * 0.62 : 0; p.olha += ((feliz || E.festa ? 0 : vira) - p.olha) * some(dt, 6); m.ry = p.olha;
    }
    m.tam = Pe.TAM * p.volume; m.y = m.chao = Pe.ALTURA_GENTE - 0.12 * (p.volume - 1);
    // bubble of who has just come back
    const quer1 = protegido && f > -500 ? lim((s[b + R.ATE] - n) / 5, 0, 1) : 0; if (p.bolha > 0.5 && !quer1) { som('ui_pop', { b: quem(p.k) }); brilha(p.x, p.y + 0.5, 1, 6, 3, 0xffffff); p.bolha = 0; } else p.bolha += (quer1 - p.bolha) * some(dt, 14);
  }
  function desenha(p, i) {
    p.lugar.updateMatrix(); p.forma.updateMatrix(); const on = p.lugar.visible, z = on ? 1 : 0; M.multiplyMatrices(p.lugar.matrix, p.forma.matrix); if (!z) M.makeScale(0, 0, 0); F.casca.setMatrixAt(i, M); F.extra.setMatrixAt(i, M);
    for (let r = 0; r < 4; r++) { const t = r >> 1, l = r & 1 ? 1 : -1; O.position.set(R.PARTES[t][0], R.CUBO + p.mola[t], l * 0.76); O.rotation.set(0, 0, p.giro); O.scale.setScalar(z); O.updateMatrix(); O.matrix.premultiply(p.lugar.matrix); F.rodas.setMatrixAt(i * 4 + r, O.matrix); }
    O.position.set(p.x, p.y + 0.42, 0); O.rotation.set(0, 0, 0); O.scale.setScalar(on ? 1.95 * p.bolha * (1 + 0.03 * Math.sin(tempo * 9 + i)) : 0); O.updateMatrix(); bolhas.setMatrixAt(i, O.matrix); const c = lim(p.bolha); bolhas.instanceColor.setXYZ(i, c, c, c);
    const ch = R.chao(q, p.x, p.y), alt = Math.max(0, ch.d - 0.9), sol = R.altura(q, p.x); trilho.uni.uS.value[i].set(p.x, sol, 1.5 * (1 + alt * 0.07), on ? 0.85 / (1 + alt * 0.45) : 0);
  }
  function enfeites(dt, E) {
    for (const m of [F.casca, F.extra, F.rodas, bolhas]) m.instanceMatrix.needsUpdate = true; bolhas.instanceColor.needsUpdate = true; bolhas.material.uniforms.t.value = tempo; bolhas.visible = J.some(p => p.bolha > 0.01);
    for (const c of clar) if (c.m.visible && (c.uni.e.value += dt / 0.26) >= 1) c.m.visible = false;
    for (const t of prem) { if (t.t < 0) continue; const p = J[t.k], [x1, y1] = cabeca(p); t.t += dt / 0.52; const u = lim(t.t), k = u * u * (3 - 2 * u), x = t.x + (x1 - t.x) * k, y = t.y + (y1 + 0.4 - t.y) * k + Math.sin(u * Math.PI) * 2.4; t.m.position.set(x, y, 1.5); t.m.rotation.set(0, Math.sin(tempo * 9) * 0.4, tempo * 7); t.m.scale.setScalar(0.6 + 1.1 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1))); t.r.passo(x, y, 1.3, 1); if (t.t >= 1) { t.t = -1; t.m.visible = t.r.m.visible = false; chegou(p); } }
    for (const o of [trapos, estrelas, fofo, soltas]) { o.passo(dt); o.m.visible = tempo < o.ate; }
    if (seta) { const p = J[eus], on = p.lugar.visible && !p.incha && !E.festa ? 1 : 0, cedo = E.f < 2500 || p.bolha > 0.3 ? 1.5 : 1; setaS += (on * cedo - setaS) * some(dt, 12); const [x, y] = cabeca(p); seta.visible = setaS > 0.03; seta.position.set(x, Math.max(y, p.y + 0.6) + 1.38 + Math.max(0, p.m.s - 1) * 2 + Math.max(0, p.e - 1) * 1.5 + 0.1 * Math.sin(tempo * 5), 0.5); seta.scale.setScalar(setaS * 0.72); }
    // the eye comes closer when everybody is close together; the ground stays where it is on the screen
    let a = 99, b = -99, topo = 0; for (const p of J) if (p.lugar.visible && E.f > 0) { a = Math.min(a, p.x); b = Math.max(b, p.x); topo = Math.max(topo, p.y); } const alvo = foco !== null ? 1.18 : a > b || E.f < 0 ? 1 : lim(L / ((b - a) / 2 + 3), lim(L / (Math.max(b, -a) + 1.3), 0.88, 1), topo > 5.5 ? 1.1 : 1.3), meio = foco !== null ? J[foco].x : a > b ? 0 : (a + b) / 2;
    zoom += (alvo - zoom) * some(dt, 1.8); const folga = L * (1 - 1 / zoom), meia = L / zoom - 1.75, sem = a > b; cx += ((foco !== null ? lim(meio, -folga - 1, folga + 1) : lim(lim(meio, -folga, folga), sem ? -9 : b - meia, sem ? 9 : Math.max(b - meia, a + meia))) - cx) * some(dt, 2.6); if (!sem && foco === null) { const beira = L / zoom - 1.25; if (b - cx > beira) cx = b - beira; else if (a - cx < -beira) cx = a + beira; } // whoever is at the edge never leaves the screen
    treme *= Math.exp(-9 * dt);
    mundo.scale.setScalar(zoom); mundo.position.set(-cx * zoom + Math.sin(tempo * 71) * treme, base * (1 - zoom) + Math.cos(tempo * 83) * treme, 0); fundo.position.set(-cx * 0.35, 0, 0); const z2 = 1 + (zoom - 1) * 0.35; fundo.scale.setScalar(z2);
    baloes[0].position.set(-4.6 + Math.sin(tempo * 0.21) * 0.8, 16.4 + Math.sin(tempo * 0.7) * 0.25, -11); baloes[1].position.set(5.0 + Math.sin(tempo * 0.17 + 2) * 0.9, 12.2 + Math.sin(tempo * 0.8 + 1) * 0.25, -13); baloes[0].rotation.set(0, tempo * 0.12, Math.sin(tempo * 0.6) * 0.04); baloes[1].rotation.set(0, -tempo * 0.1, Math.cos(tempo * 0.5) * 0.05);
    NUV.forEach(([x, y, z, e, v], i) => { O.position.set(x + Math.sin(tempo * 0.11 + i * 2) * 0.7, y, z); O.rotation.set(0, v ? Math.PI : 0, 0); O.scale.setScalar(e); O.updateMatrix(); nuvens.setMatrixAt(i, O.matrix); }); nuvens.instanceMatrix.needsUpdate = true;
  }
  return { J, mundo, choque,
    /** E = { s state, n step, f phase, ve(k) drawn place, firmeEm: step the host has settled, dir: my thumb, livre: nothing can change any more, festa } */
    quadro(dt, E) {
      if (congela > 0) { congela -= dt; dt *= 0.12; } tempo += dt; const { s, n } = E;
      if (E.f > 0) for (let i = 0; i < 6; i++) { const f = R.FATOS + i * R.F; if (s[f] > visto[i] + 9 && n - s[f] < 20 && s[f + 3] < 9) { visto[i] = s[f]; choque(s[f + 1], s[f + 2], s[f + 3], s[f + 4], s[f + 5], s[f + 6]); } }
      for (const p of J) carro(p, dt, E); J.forEach(desenha); enfeites(dt, E);
    },
    /** The thumb asked for a jump: the car crouches at once, the physics lifts it 80 ms later. */
    agacha() { if (eus >= 0 && !J[eus].fora) { J[eus].ve -= 7; J[eus].m.aperta(4); } },
    naTela(k, alto) { const p = J[k]; return palco.naTela(p.x * zoom + mundo.position.x, (p.y + alto) * zoom + mundo.position.y, 0); },
    festa(ks, dt) { foco = ks[0]; for (const k of ks) { const p = J[k]; if (!p.lugar.visible) continue; p.alegre = 1; if ((p.pula = (p.pula || 0) - dt) < 0) { p.pula = 0.55; p.ve += 9; p.m.estica(7); som('jump_boing', { b: quem(k) }); } const [x, y] = cabeca(p); if (rnd() < dt * 9) brilha(x, y + 1.2, -0.9, 3, 5.5, rnd() < 0.5 ? PAL.sun : p.cor); } },
    fim() { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); for (const o of velhas) o.visible = true; for (const p of J) { p.desfaz(); p.m.bracoE = p.m.bracoD = 0; } Pe.soltaCasco(); },
  };
}
