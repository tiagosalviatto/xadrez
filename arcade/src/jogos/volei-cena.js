// volei-cena.js: everything that moves on the stage of the beach volleyball. Reads the table (volei-mesa.js) and never changes it.
// The whole island turns so that my slice is always at the bottom: camera, light, sea and sky stay the same on every phone.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, V, PAL, WHO } from '../kit.js';
import { bocados, estrela, clarao, rastro } from './piao-pecas.js';
import * as P from './volei-pecas.js'; import * as R from './volei-regra.js';
/** Same surface with a quarter of the triangles for the spheres of the kit (33 x 25 points); anything else as it is, without uv. */
function leve(g) {
  const p = g.attributes.position; g = g.clone(); g.deleteAttribute('uv'); if (p.count !== 825) return g.index ? g : g.setIndex([...Array(p.count).keys()]);
  const I = []; for (let y = 0; y < 24; y += 2) for (let x = 0; x < 32; x += 2) { const a = y * 33 + x + 2, b = y * 33 + x, c = (y + 2) * 33 + x, d = c + 2; if (y) I.push(a, b, d); if (y < 22) I.push(b, c, d); } return g.setIndex(I);
}
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mist = (a, b, k) => a + (b - a) * k, volta = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rnd = Math.random, DEITA = 0.326; // DEITA: how far into a somersault a mascot lies on its belly

export const CAMERA = { 2: { el: 58, fov: 40, fim: 0.93 }, 3: { el: 68, fov: 44, fim: 0.97 }, 4: { el: 68, fov: 44, fim: 0.97 } }, TAM = { 2: 1.2, 3: 1.25, 4: 1.3 }; // the camera; size of the mascots
/** gente = players in the order of the room; eu = my index or -1. */
export function criarCena({ palco, gente, eu, mesa, som, vibra }) {
  // tinta: colour of the marks on the sand; plain yellow would vanish there
  const q = gente.length, G = palco.grupo, { rx, rz } = R.CAMPO[q], giro = -R.rumo(Math.max(0, eu), q), fixo = new THREE.Group(), quem = (k) => ({ id: gente[k].i }), tinta = (k) => (gente[k].w === 'faisca' ? 0xff8f00 : WHO[gente[k].w].c); G.rotation.y = giro; fixo.rotation.y = -giro; G.add(fixo);
  const luz = palco.luz, sc = luz.shadow.camera, antes = [sc.left, sc.right, sc.top, sc.bottom], S = Math.max(rx, rz) + 2.2; Object.assign(sc, { left: -S, right: S, top: S, bottom: -S }); sc.updateProjectionMatrix();
  // ---- camera: my slice near, the whole island inside the width
  const pts = [], { el, fov, fim } = CAMERA[q]; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; pts.push(V(Math.sin(a) * (rx + 0.2), 0, Math.cos(a) * (rz + 0.4))); } palco.camera({ pontos: pts, el, faixa: [q === 2 ? 0.17 : 0.25, fim], margem: 0.995, fov });
  const nuvens = G.parent ? G.parent.children.filter(o => o.isMesh && o !== G && o.position.y === -4) : []; for (const n of nuvens) n.visible = false; // the low clouds of the stage would stick out of the sea
  // ---- things
  const cores = P.coresDe(gente), chao = P.areia(rx, rz, cores), jarra = P.maquina(), bola = P.bola(), seta = new THREE.Mesh(P.seta(), soft(eu >= 0 ? tinta(eu) : PAL.sun, { sss: 0.5, rim: 0.4 })), mira = P.mira(), ondas = [P.onda(), P.onda()], mar = P.mar(rx, rz, -giro), pes = P.pegadas(46), uRede = { uTempo: { value: 0 } }, redes = [];
  G.add(chao.m, P.boia(rx, rz, cores), jarra, bola, seta, mira.m, pes.m, ...ondas.map(o => o.m)); mar.m.position.y = -0.95; const JARRA = q > 2 ? 0.86 : 1; fixo.add(mar.m); seta.castShadow = false; seta.visible = false;
  for (let k = 0; k < q; k++) { const a = R.rumo(k + 0.5, q), l = 1 / Math.hypot(Math.sin(a) / rx, Math.cos(a) / rz), uni = { uTempo: uRede.uTempo, uBate: { value: new THREE.Vector2(0, 2) } }, m = P.rede(l, uni); m.rotation.y = a; G.add(m); redes.push({ m, a, uni, p: 0, v: 0 }); }
  const toys = [], poeToy = (m, x, z, y, r, s = 1) => { m.position.set(x, y, z); m.rotation.y = r; m.scale.multiplyScalar(s); m.traverse(o => { o.castShadow = false; }); fixo.add(m); toys.push({ m, y, f: rnd() * 6, r }); };
  const palmas = (...l) => { const ms = l.map(([e, x, z, r]) => { const m = P.palmeira(e); m.position.set(x, 0, z); m.rotation.y = r; m.updateMatrix(); m.geometry.applyMatrix4(m.matrix); return m; }), m = new THREE.Mesh(mergeGeometries(ms.map(o => o.geometry)), ms[0].material); for (const o of ms) o.geometry.dispose(); ms[1].material.dispose(); poeToy(m, 0, 0, -0.5, 0); toys.at(-1).leve = 0.08; }; // both palms in one draw
  const E = Math.max(rx, 4.6); if (q === 2) { palmas([1.25, -4.9, -7.4, 0.5], [1.05, 4.6, -8.6, 2.6]); poeToy(P.guardaSol(), 5.7, -4.4, -0.6, 0.4, 0.8); poeToy(P.rosquinha(), -4.0, 6.7, -0.75, 0.3, 0.9); } else { palmas([1.55, -E * 0.86, -rz - 2.4, 0.4], [1.3, E * 0.78, -rz - 3.4, 2.5]); poeToy(P.rosquinha(), -E * 0.6, rz + 2.35, -0.75, 0.3, 1.15); poeToy(P.guardaSol(), E * 0.62, rz + 2.1, -0.6, 0.2, 0.95); }
  const graos = bocados(new THREE.SphereGeometry(1, 12, 8).deleteAttribute('uv'), soft(0xffffff, { roughness: 0.9, clearcoat: 0, sss: 0.4, rim: 0.1 }), 60, { peso: 13, gira: 3, freia: 1.5 }), estrelas = bocados(estrela(1, 0.5), soft(0xffffff, { sss: 0.55, rim: 0.4 }), 30, { peso: 8, gira: 7, freia: 1.4 }), flash = clarao(); G.add(graos.m, estrelas.m, flash.m); flash.t = 9;
  const fitas = gente.map(c => { const r = rastro(WHO[c.w].c, 16); r.m.visible = false; G.add(r.m); return r; });

  // ---- people
  const T = gente.map((c, k) => { const m = palco.mascote(c.w, TAM[q]), b = mesa.corpos[k]; m.x = b.x; m.z = b.z; m.y = 3 + k * 0.6; m.vy = 0; m.ry = Math.atan2(-b.x, -b.z); m.id = c.i; return { k, c, m, b, tam: TAM[q], deita: 0, levanta: 0, festa: false, triste: 0, sobe: 0, passo: 0, olha: 0 }; });
  // One face per mascot instead of ten little meshes: same materials, fewer and lighter draws.
  const caras = T.map(t => { const velhas = t.m.g.children.filter(o => o.isMesh && !o.castShadow), L = new Map(); for (const o of velhas) { const k = o.material.type + o.material.color.getHex(); if (!L.has(k)) L.set(k, []); L.get(k).push(o); o.visible = false; }
    const novas = [...L.values()].map(l => { const m = new THREE.Mesh(mergeGeometries(l.map(o => leve(o.geometry))), l[0].material); m.frustumCulled = false; t.m.g.add(m); return m; }); return { velhas, novas, g: t.m.g }; });
  let acabou = false, tempo = 0, treme = 0, off = V(), sumiu = null, nasce = 1, apertaB = 0, velB = 0, eixo = V(0, 1, 0), jarraS = 1, jarraV = 0, foiMeu = null, setaK = 0, marcaK = 0, quenteDe = -1, congela = 0; const at = { x: 0, y: 0, z: 0, u: 0 }, ant = V(), pos = V(), quat = new THREE.Quaternion(), qd = new THREE.Quaternion(), eixoG = V(), vel = V(), brilho = { v: 0 }, corK = new THREE.Color();
  const solto = { g: 0, e: 0 }, areiaVoa = (x, z, n, f, y = 0.1) => { solto.g = tempo + 0.8; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.35 + rnd() * 0.8); graos.solta(x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, Math.cos(a) * v, f * (0.5 + rnd() * 0.8), Math.sin(a) * v, 0.07 + rnd() * 0.12, 0.4 + rnd() * 0.35, i % 3 ? 0xffd891 : 0xfff0c8); } };
  const brinda = (x, y, z, n, cor, f = 4) => { solto.e = tempo + 1; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.4 + rnd() * 0.7); estrelas.solta(x, y, z, Math.cos(a) * v, 1.5 + rnd() * f * 0.8, Math.sin(a) * v, 0.13 + rnd() * 0.15, 0.55 + rnd() * 0.35, i % 3 ? cor : 0xffffff); } };
  let no = 0; const abre = (x, z, tam, cor) => { const o = ondas[no++ % 2]; o.t = 0; o.d = tam; o.m.position.set(x, 0.03 + 0.004 * (no % 2), z); o.uni.c.value.set(cor); };
  const amassa = (f, x = 0, y = 1, z = 0) => { velB -= f; eixo.set(x, y, z).normalize(); };

  /** What happened on the table. */
  function diz(ev, d) {
    if (ev === 'voo') { // a new flight: the ball goes on from where it was seen
      const a = d; if (a.v.n >= 0) { mesa.bola(at); off.copy(pos).sub(ant.set(at.x, at.y, at.z)); if (off.length() > 6) off.set(0, 0, 0); } else off.set(0, 0, 0);
      quenteDe = a.v.n >= 0 && (a.v.tipo === R.CORTE) ? a.v.de : -1; if (quenteDe >= 0) { fitas[quenteDe].limpa(); } marcaK = 0; return;
    }
    if (ev === 'encosta') { // on my head: the ball flattens and waits for the thumb
      const t = T[d.k]; t.m.aperta(d.raso ? 3 : 5); amassa(d.raso ? 5 : 9); som('bumper_bounce', { b: quem(d.k), v: d.raso ? 2 : 3.5 }); vibra(d.raso ? [15, 20, 25] : 14); if (d.raso) areiaVoa(t.b.x, t.b.z, 10, 2.6); return;
    }
    if (ev === 'toque') {
      const t = T[d.k], corte = d.tipo === R.CORTE, h = d.h, dx = h[4] - h[2], dz = h[5] - h[3], l = Math.hypot(dx, dz) || 1; if (d.k !== eu) { t.m.aperta(4); som('bumper_bounce', { b: quem(d.k), v: 3 }); if (d.tipo >= R.SALVA && t.deita <= 0) mergulha(t, h[2] / 100 - t.b.x, h[3] / 100 - t.b.z); }
      t.olha = Math.atan2(dx, dz); t.bate = 0; if (corte) { t.sobe = 5.2; t.m.estica(7); amassa(14, dx / l, 0.3, dz / l); flash.t = 0; flash.uni.c.value.set(WHO[t.c.w].c); flash.uni.s.value = rnd() * 6; flash.m.position.copy(pos); som('bean_bump', { b: quem(d.k), v: 5 }); som('throw_toss', { b: quem(d.k) }); if (d.k === eu) { vibra([20, 15, 35]); treme = Math.max(treme, 0.1); congela = 0.04; } }
      else { t.sobe = Math.max(t.sobe, d.tipo === R.LOBE ? 2.4 : 0); t.m.estica(4); amassa(7); if (d.tipo === R.SALVA) som('jump_boing', { b: quem(d.k) }); else som('throw_toss', { b: quem(d.k) }); } return;
    }
    if (ev === 'mergulho') return mergulha(T[d.k], d.dx, d.dz);
    if (ev === 'parede') { const t = T[d.k]; t.m.aperta(2); if (tempo - (t.muro || -9) > 0.7) { t.muro = tempo; som('bumper_bounce', { b: quem(d.k), v: 2 }); vibra(6); } return; }
    if (ev === 'queda') {
      const [, , perde, ganha, , juiz] = d.e, x = pos.x, z = pos.z; sumiu = { t: 0, x, y: pos.y, z, vy: -9, vx: vel.x * 0.12, vz: vel.z * 0.12, n: 0 }; const p = T[perde], meu = perde === eu; if (juiz) sumiu.vy = -5;
      p.triste = 1; p.m.stun = 0.8; p.m.aperta(5); som('land_squish', { v: 9 }); som('stumble_wobble', { b: quem(perde) }); abre(x, z, 2.6, 0xfff0c8); areiaVoa(x, z, 20, 4.4); treme = Math.max(treme, meu ? 0.14 : 0.05); if (meu) vibra([60, 40, 60]); redes.forEach(r => { r.v += (rnd() - 0.5) * 2; });
      for (const t of T) if (t.k === ganha || (ganha < 0 && t.k !== perde)) { t.ganhou = 0.001; som('collect_chime', { de: t.c.i }); if (t.k === eu) vibra([25, 30, 45]); }
    }
  }
  function mergulha(t, dx, dz) { t.deita = 0.001; t.dir = Math.atan2(dx, dz); t.m.estica(5); som('dive_whoosh', { b: quem(t.k) }); }

  function pessoa(t, dt, f, a) {
    const { m, b } = t, v = Math.hypot(b.vx, b.vz), porte = TAM[q] * mesa.L.porte(t.k); t.tam += (porte - t.tam) * Math.min(1, 5 * dt); if (Math.abs(porte - t.porte) > 0.05) { m.estica(5); } t.porte = porte; m.tam = t.tam; const caido = t.k === eu ? b.cai > mesa.agora() || !!mesa.salto : !!b.deitado; if (caido && t.deita <= 0 && !t.festa) mergulha(t, b.vx, b.vz);
    m.x = b.x; m.z = b.z; m.vx = b.vx; m.vz = b.vz;
    // up and down
    if (t.sobe > 0) { m.vy = t.sobe; m.y = Math.max(m.y, 0.03); t.sobe = 0; }
    if (t.deita > 0) { // belly dive: a leap, then the sand
      t.deita += dt; const vai = cl(t.deita / 0.13), fica = caido || t.deita < 0.45; t.levanta = fica ? 0 : t.levanta + dt; const k = fica ? vai : 1 - cl(t.levanta / 0.16); m.gira = Math.max(0.001, DEITA * k * k * (3 - 2 * k)); m.y = Math.sin(vai * Math.PI) * 0.35 * (vai < 1 ? 1 : 0) - 0.34 * k * t.tam; m.vy = 0; m.chao = Math.min(0, m.y); m.ry = t.dir; m.bracoE = m.bracoD = 0.9 * k; if (vai >= 1 && !t.pousou) { t.pousou = true; m.aperta(6); som('land_squish', { b: quem(t.k), v: 6 }); areiaVoa(m.x + Math.sin(t.dir) * 0.7, m.z + Math.cos(t.dir) * 0.7, 14, 3.4); pes.poe(m.x + Math.sin(t.dir) * 0.35, m.z + Math.cos(t.dir) * 0.35, t.dir, 1.15 * t.tam, 1.9 * t.tam); } if (!fica && k <= 0) { t.deita = 0; m.gira = 0; m.chao = 0; m.y = 0; t.pousou = false; m.vy = 2.6; m.y = 0.03; m.estica(4); t.levanta = 0; }
      return;
    }
    if (m.y > 0 || m.vy) { m.vy -= 17 * dt; m.y += m.vy * dt; if (m.y <= 0) { if (m.vy < -2.4) { m.aperta(-m.vy * 1.1); som('land_squish', { b: quem(t.k), v: -m.vy }); areiaVoa(m.x, m.z, 5, 1.8); } m.y = 0; m.vy = 0; } }
    const ph = m.ph; m.ph += dt * (v > 0.3 && m.y <= 0 ? 5 + v * 2.7 : 0); const pisa = v > 0.9 && m.y <= 0 && Math.floor(m.ph / Math.PI) !== Math.floor(ph / Math.PI);
    if (pisa) { som('footstep_bean', { b: quem(t.k), v }); const l = Math.floor(m.ph / Math.PI) & 1 ? 1 : -1, dirV = Math.atan2(b.vx, b.vz); pes.poe(m.x + Math.cos(dirV) * 0.24 * l * t.tam, m.z - Math.sin(dirV) * 0.24 * l * t.tam, dirV, 0.34 * t.tam, 0.5 * t.tam); if (v > 3.4 && rnd() < 0.5) areiaVoa(m.x, m.z, 2, 1.2); }
    // where it looks: runs forward, else at the ball; to the player when it wins
    const paraBola = Math.atan2(pos.x - m.x, pos.z - m.z), frente = Math.atan2(-m.x, -m.z); let quer = t.festa || t.ganhou ? -giro : v > 1.1 ? Math.atan2(b.vx, b.vz) : sumiu || Math.hypot(pos.x - m.x, pos.z - m.z) < 0.5 ? frente : paraBola; t.bate = (t.bate ?? 9) + dt; if (t.bate < 0.3) quer = t.olha; m.ry += volta(quer - m.ry) * Math.min(1, (t.bate < 0.3 ? 18 : 10) * dt);
    // arms: up for the ball that comes to me, swing while running
    const vem = a.v.k === t.k && a.v.k >= 0 && !sumiu && a.fim - mesa.agora() < 420 ? 1 : 0, sw = Math.sin(m.ph * 2) * 0.3 * cl(v / 4), alvoB = t.bate < 0.22 ? 1.2 : t.ganhou || t.festa ? 0.95 : vem ? 0.85 : t.triste > 0 ? -0.15 : 0.05; t.arm = mist(t.arm ?? 0, alvoB, Math.min(1, 18 * dt)); m.bracoE = t.arm + sw * (1 - vem); m.bracoD = t.arm - sw * (1 - vem);
    if (t.ganhou) { t.ganhou += dt; if (m.y <= 0 && t.ganhou < 0.85) { m.vy = 5; m.y = 0.03; m.estica(5); som('jump_boing', { b: quem(t.k) }); } if (t.ganhou > 1.05) t.ganhou = 0; } t.triste = Math.max(0, t.triste - dt * 1.1); if (t.triste > 0 && m.stun > 0) { m.stun -= dt; m.ry += Math.sin(tempo * 22) * 0.02; }
    if (t.festa && m.y <= 0) { m.vy = 5.4; m.y = 0.03; m.estica(5); som('jump_boing', { b: quem(t.k) }); }
  }

  function aBola(dt, f, a) {
    const h = dt / 2; for (let i = 0; i < 2; i++) { velB += (-apertaB * 420 - 15 * velB) * h; apertaB = cl(apertaB + velB * h, -0.42, 0.42); }
    ant.copy(pos); let esc = 1, vis = true; const t = mesa.agora(), v = a.v;
    if (acabou && !sumiu) { if (bola.visible && nasce >= 1 && pos.y > 0) sumiu = { t: 0, x: pos.x, y: pos.y, z: pos.z, vy: 0, vx: vel.x * 0.4, vz: vel.z * 0.4, n: 0 }; else { bola.visible = false; pos.y = -9; chao.uni.uS.value.w = 0; return; } }
    if (sumiu) { // fell: thud, two small bounces, pops
      const s = sumiu; s.t += dt; s.vy -= 20 * dt; s.y += s.vy * dt; s.x += s.vx * dt; s.z += s.vz * dt; if (s.y < R.BOLA * 0.92) { s.y = R.BOLA * 0.92; if (s.n < 3) { amassa(s.n ? 5 : 12); if (s.n) som('land_squish', { v: 3 }); } s.vy = s.n < 2 ? 4.4 - s.n * 1.8 : 0; s.n++; }
      pos.set(s.x, s.y, s.z); esc = s.t > 0.52 ? 1 - (s.t - 0.52) / 0.13 : 1; if (s.t > 0.65) { sumiu = null; nasce = 0; vis = false; som('ui_pop', {}); brinda(s.x, s.y, s.z, 5, 0xffffff, 2.4); }
      off.set(0, 0, 0);
    } else {
      mesa.bola(at); const cedo = v.t0 - t; if (v.n < 0 && cedo > 0) { const k = cl((430 - cedo) / 300); if (k > 0 && !(nasce > 0)) { jarraV += 7; som('suction_thwop', {}); } nasce = k; esc = k * (1 + 0.3 * Math.sin(k * Math.PI)) * 0.9; vis = k > 0; pos.set(0, 1.05 + 0.7 * k * (2 - k), 0); } else { if (v.n < 0 && nasce < 2) { nasce = 2; jarraV -= 11; amassa(-8); som('jump_boing', {}); brinda(0, 1.6, 0, 6, PAL.sun, 3); } off.multiplyScalar(Math.exp(-13 * dt)); pos.set(at.x + off.x, at.y + off.y, at.z + off.z); }
      if (mesa.segura) { const s = T[eu]; pos.y = Math.min(pos.y, 1.62 * s.tam * s.m.s + s.m.y + R.BOLA * 0.8); if (mesa.segura.raso) pos.y = Math.max(0.95, Math.min(pos.y, 1.05)); }
    }
    if (dt > 0) { ant.sub(pos).multiplyScalar(-1 / dt); vel.lerp(ant, Math.min(1, 20 * dt)); } const lv = Math.hypot(vel.x, vel.z); if (lv > 0.3 && !mesa.segura) { eixoG.set(vel.z, 0, -vel.x).normalize(); qd.setFromAxisAngle(eixoG, Math.min(9, lv * 0.75) * dt); quat.premultiply(qd); }
    // flatten along the hit, keep the drawing turning inside
    const sy = 1 + apertaB, sl = 1 / Math.sqrt(sy); bola.visible = vis; bola.matrixAutoUpdate = false; qd.setFromUnitVectors(eixoG.set(0, 1, 0), eixo); M1.makeRotationFromQuaternion(qd); M2.copy(M1).transpose(); M3.makeScale(sl * esc, sy * esc, sl * esc); bola.matrix.makeTranslation(pos.x, pos.y, pos.z).multiply(M1).multiply(M3).multiply(M2).multiply(M4.makeRotationFromQuaternion(quat)); bola.matrixWorldNeedsUpdate = true;
    const alt = Math.max(0, pos.y - R.BOLA), sm = chao.uni.uS.value; sm.set(pos.x, pos.z, R.BOLA * mist(1.02, 0.5, cl(alt / 5)), vis && Math.hypot(pos.x, pos.z) > 0.6 ? mist(0.85, 0.42, cl(alt / 5)) * esc : 0);
    for (const [k, r] of fitas.entries()) { const on = k === quenteDe && !sumiu && a.v.n >= 0; r.forca = mist(r.forca || 0, on ? 1 : 0, Math.min(1, (on ? 20 : 7) * dt)); r.m.visible = r.forca > 0.03; if (r.m.visible) r.passo(pos.x, pos.y - 0.1, pos.z, r.forca * 0.9); }
    // nets shiver when the ball passes over them
    for (const r of redes) { const lz = pos.x * Math.sin(r.a) + pos.z * Math.cos(r.a), lx = pos.x * Math.cos(r.a) - pos.z * Math.sin(r.a); if (r.lado && Math.sign(lx) !== r.lado && lz > 0 && pos.y < 3.4 && !sumiu && Math.abs(lx) < 2) { r.v += Math.sign(lx) * 1.5; r.uni.uBate.value.y = lz; } r.lado = Math.sign(lx); r.v += (-160 * r.p - 5 * r.v) * dt; r.p = cl(r.p + r.v * dt, -0.3, 0.3); r.uni.uBate.value.x = r.p; }
  }
  const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), M4 = new THREE.Matrix4();

  /** Where it lands and whose it is. */
  function marca(dt, a) {
    const t = mesa.agora(), v = a.v, falta = a.fim - t, cedo = v.n < 0 ? v.t0 - t : 0, on = !sumiu && cedo < 480 && t > 0 && !acabou, meu = v.k === eu; marcaK = mist(marcaK, on ? 1 : 0, Math.min(1, (on ? 16 : 14) * dt)); const T4 = chao.uni.uT.value, T2 = chao.uni.uT2.value, porte = mesa.L.porte(v.k);
    if (on) { T4.set(v.x1, v.z1, (meu ? R.ALCANCE[q] * porte : 0.78) * (1 + 0.3 * (1 - marcaK)), 1); chao.uni.uK.value.set(tinta(v.k)); T2.set(T4.z + Math.max(0, falta) / 1000 * (meu ? 1.75 : 1.2), meu ? 1 : 0, 0.5 + 0.5 * Math.sin(tempo * 14), v.k); } T4.w = marcaK * (meu || eu < 0 ? 1 : 0.8);
    const m = chao.uni.uMeu.value; m.x = eu; brilho.v = mist(brilho.v, on && meu ? 0.75 + 0.25 * Math.sin(tempo * 9) : 0, Math.min(1, 12 * dt)); m.y = brilho.v;
    if (on && meu && foiMeu !== v) { foiMeu = v; som('ui_pop', { b: quem(eu) }); vibra(9); setaK = 0.001; }
    setaK = mist(setaK, on && meu && falta > 330 ? 1 : 0, Math.min(1, 14 * dt)); seta.visible = setaK > 0.03; if (seta.visible) { seta.position.set(v.x1, 1.0 + Math.abs(Math.sin(tempo * 6)) * 0.5, v.z1); seta.scale.setScalar(setaK * 1.25); seta.rotation.set(-el * 0.013, -giro, 0, 'YXZ'); }
    const w = mesa.arma, me = eu >= 0 ? mesa.corpos[eu] : null; mira.k = mist(mira.k || 0, w || (me && T[eu].bate < 0.12 && mira.foi) ? 1 : 0, Math.min(1, 22 * dt)); if (w) { mira.foi = true; if (w !== mira.w) { mira.w = w; const o = R.mira(eu, q, v.x1, v.z1, w.x, w.z, mesa.peso, (k) => mesa.corpos[k]); mira.a = o ? Math.atan2(o.x - v.x1, o.z - v.z1) : Math.atan2(w.x, w.z); } mira.m.rotation.y = mira.a; mira.uni.c.value.set(tinta(eu)); } else if (mira.k < 0.05) mira.foi = false; mira.m.visible = mira.k > 0.04; if (mira.m.visible) { mira.m.position.set(me.x, 0.05, me.z); mira.m.scale.setScalar(0.7 + 0.3 * mira.k); mira.uni.o.value = mira.k * 0.95; }
  }
    return {
    T, diz, pos, chao, seta, bola, fixo, toys, mar, get sumiu() { return sumiu; },
    quadro(dt, f) {
      if (congela > 0) { congela -= dt; dt *= 0.15; } tempo += dt; const a = mesa.noAr(); aBola(dt, f, a); marca(dt, a); for (const t of T) pessoa(t, dt, f, a);
      jarraV += (260 * (1 - jarraS) - 10 * jarraV) * dt; jarraS = cl(jarraS + jarraV * dt, 0.6, 1.5); jarra.scale.set(JARRA / Math.sqrt(jarraS), jarraS * JARRA, JARRA / Math.sqrt(jarraS)); uRede.uTempo.value = mar.uni.t.value = tempo;
      for (const o of toys) { o.m.position.y = o.y + Math.sin(tempo * 1.3 + o.f) * 0.09; const g = o.leve ?? 1; o.m.rotation.set(Math.sin(tempo * 0.9 + o.f) * 0.045 * g, o.r + Math.sin(tempo * 0.4 + o.f) * 0.1 * g, Math.cos(tempo * 1.1 + o.f) * 0.045 * g); }
      for (const o of ondas) { o.t = (o.t ?? 9) + dt; const e = o.t / 0.5; o.m.visible = e < 1; if (e < 1) { o.uni.e.value = e; o.m.scale.setScalar(o.d * 2); } }
      flash.t += dt; const e = flash.t / 0.2; flash.m.visible = e < 1; if (e < 1) { flash.uni.e.value = e; flash.m.scale.setScalar(3.1); flash.m.rotation.set(-0.9, 0, 0); flash.m.quaternion.setFromEuler(new THREE.Euler(-0.9, 0, 0)).premultiply(qd.setFromAxisAngle(eixoG.set(0, 1, 0), -giro)); }
      graos.passo(dt); estrelas.passo(dt); pes.passo(dt); graos.m.visible = tempo < solto.g; estrelas.m.visible = tempo < solto.e; treme *= Math.exp(-9 * dt); G.position.set(Math.sin(tempo * 71) * treme, 0, Math.cos(tempo * 83) * treme);
    },
    acaba() { acabou = true; }, comemora(ks) { for (const t of T) { t.ganhou = 0; if (ks.includes(t.k)) t.festa = true; } },
    festa(dt) { for (const t of T) if (t.festa && rnd() < dt * 12) brinda(t.m.x, 1.9, t.m.z, 2, rnd() < 0.5 ? PAL.sun : WHO[t.c.w].c, 4); },
    voa(x, z) { mira.m.visible = false; areiaVoa(x, z, 26, 4.2); graos.passo(0.16); graos.m.visible = true; },
    /** Screen place of a point over player k. */
    naTela(k, y) { const t = T[k], c = Math.cos(giro), s = Math.sin(giro); return palco.naTela(t.m.x * c + t.m.z * s, y, -t.m.x * s + t.m.z * c); },
    fim() { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); for (const n of nuvens) n.visible = true; for (const c of caras) { for (const m of c.novas) { c.g.remove(m); m.geometry.dispose(); } for (const o of c.velhas) o.visible = true; } for (const t of T) { t.m.gira = 0; t.m.bracoE = t.m.bracoD = 0; } G.rotation.y = 0; },
  };
}
