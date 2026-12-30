// botao-cena.js: everything that moves on the stage of button football. Reads the physics (botao-regra.js on ../compasso.js) and never changes it.
// The whole field turns so that my goal is always at the bottom: camera, light and sky stay the same on every phone.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, V, PAL, WHO, rng } from '../kit.js';
import { bocados, estrela, clarao, rastro } from './piao-pecas.js';
import * as P from './botao-pecas.js'; import * as R from './botao-regra.js';
const cl = R.prende, mist = (a, b, k) => a + (b - a) * k, volta = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rnd = Math.random, TAM = { 2: 0.84, 3: 0.86, 4: 0.88 };
/** Same surface with a quarter of the triangles for the spheres of the kit (33 x 25 points). */
function leve(g) {
  const p = g.attributes.position; g = g.clone(); g.deleteAttribute('uv'); if (p.count !== 825) return g.index ? g : g.setIndex([...Array(p.count).keys()]);
  const I = []; for (let y = 0; y < 24; y += 2) for (let x = 0; x < 32; x += 2) { const a = y * 33 + x + 2, b = y * 33 + x, c = (y + 2) * 33 + x, d = c + 2; if (y) I.push(a, b, d); if (y < 22) I.push(b, c, d); } return g.setIndex(I);
}
/** gente = players by side of the field; eu = my side or -1; eles[k] = { i, a, f }: the pull of side k that everybody sees. */
export function criarCena({ palco, gente, eu, M, eles, som, vibra }) {
  const q = M.q, G = palco.grupo, meu = M.lados[Math.max(0, eu)], giro = Math.atan2(-meu.nx, meu.nz), cor = gente.map(c => P.tinta(c.w)), quem = (k) => ({ id: gente[k].i }), A = M.A, cg = Math.cos(giro), sg = Math.sin(giro); G.rotation.y = giro;
  const paraTela = (x, z) => [x * cg + z * sg, -x * sg + z * cg], doPalco = (x, z) => [x * cg - z * sg, x * sg + z * cg];
  const luz = palco.luz, sc = luz.shadow.camera, antes = [sc.left, sc.right, sc.top, sc.bottom], SL = Math.max(M.X, A) + 2.4; Object.assign(sc, { left: -SL, right: SL, top: SL, bottom: -SL }); sc.updateProjectionMatrix();

  const X = q === 3 ? 4.75 : M.X + (q === 2 ? 0.62 : 1.32), topo = q === 3 ? -(2 * (A - M.R) + M.R) - 0.7 : -A - 1.1, C = { 2: { el: 64, fov: 30 }, 3: { el: 66, fov: 34 }, 4: { el: 66, fov: 34 } }[q], enquadra = (e = 0) => palco.camera({ pontos: [V(-X, 0.3, q === 3 ? 1.2 : 0), V(X, 0.3, q === 3 ? 1.2 : 0), V(-X + 1, 0, A), V(X - 1, 0, A), V(0, 0, A + 1.35), V(0, 1.5, topo)], el: C.el, faixa: [0.14, 0.97 - e], margem: 1, fov: C.fov }); enquadra();

  const nuvens = G.parent ? G.parent.children.filter(o => o.isMesh && o.position.y === -4) : []; for (const n of nuvens) n.visible = false; // the low clouds would stick out of the stands
  // ---- things
  const semente = rng(7), chao = P.gramado(M, giro), est = P.estadio(M, gente), rede = P.redes(M), tap = P.tapetes(M, gente), bola = P.bola(), povo = P.torcida(M, gente, giro, semente, X + 0.6), nb = M.nb, disco = gente.map(c => P.botoes(c.w, M.r, nb)), anel = P.aneis(nb), tri = P.trilho(), fan = P.fantasma(), fle = P.flecha(), ela = P.elastico(), deles = gente.map(() => ({ ...P.puxao(), f: 0, op: 0 })), flash = clarao();
  { const b = est.children[0], g = mergeGeometries([povo.banco.geometry, b.geometry]); povo.banco.geometry.dispose(); b.geometry.dispose(); povo.banco.geometry = g; est.remove(b); } // stands and layers under the field in one draw
  G.add(chao, est, rede.m, tap.m, bola.m, povo.banco, povo.m, ...disco, anel.m, tri.m, fan.m, fle.m, ela.m, flash.m, ...deles.map(d => d.m)); for (const d of deles) d.m.visible = false; for (const o of [tri, fan, fle, ela]) o.m.visible = false; tri.m.renderOrder = 1; ela.m.renderOrder = 1; fle.m.renderOrder = 2; flash.t = 9;
  const rolhas = gente.map((c, k) => { const o = P.rolha(M, k, c.w); o.k = 0; o.v = 0; G.add(o); return o; });
  const papel = bocados(new THREE.BoxGeometry(1, 0.62, 0.1).deleteAttribute('uv'), soft(0xffffff, { sss: 0.6, rim: 0.2 }), 90, { peso: 5, gira: 9, freia: 1.5 }), estrelas = bocados(estrela(1, 0.5), soft(0xffffff, { sss: 0.55, rim: 0.4 }), 13, { peso: 8, gira: 7, freia: 1.4 }), fita = rastro(0xffffff, 14); G.add(papel.m, estrelas.m, fita.m); const solto = { p: 0, e: 0 };
  const brinda = (x, y, z, n, c, f = 4) => { solto.e = tempo + 1; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.4 + rnd() * 0.7); estrelas.solta(x, y, z, Math.cos(a) * v, 1.5 + rnd() * f * 0.8, Math.sin(a) * v, 0.12 + rnd() * 0.12, 0.5 + rnd() * 0.35, i % 3 ? c : 0xffffff); } };
  const confete = (x, y, z, n, c, f = 6) => { solto.p = tempo + 2.6; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.2 + rnd() * 0.8); papel.solta(x, y, z, Math.cos(a) * v, f * (0.7 + rnd() * 0.8), Math.sin(a) * v, 0.15 + rnd() * 0.13, 1.3 + rnd(), [c, 0xffffff, PAL.sun, c, PAL.pink][i % 5]); } };

  // ---- keepers: each mascot stands inside a pivot on its goal line, so it can fall to the side
  const goleiro = gente.map((c, k) => { const m = palco.mascote(c.w, TAM[q]), pivo = new THREE.Group(), l = M.lados[k]; pivo.rotation.order = 'YXZ'; pivo.rotation.y = Math.atan2(-l.nx, -l.nz); G.add(pivo); m.pai(pivo); m.id = c.i; m.y = 2.5 + k * 0.5; return { k, m, pivo, l, r: 0, vr: 0, cai: 0, lado: 1, feliz: 0, triste: 0, atento: 0, olha: 0, tam: TAM[q], tapa: 0 }; });
  const caras = goleiro.map(t => { const velhas = t.m.g.children.filter(o => o.isMesh && !o.castShadow), L = new Map(); for (const o of velhas) { const k = o.material.type + o.material.color.getHex(); if (!L.has(k)) L.set(k, []); L.get(k).push(o); o.visible = false; } const novas = [...L.values()].map(l => { const m = new THREE.Mesh(mergeGeometries(l.map(o => leve(o.geometry))), l[0].material); m.frustumCulled = false; t.m.g.add(m); return m; }); return { velhas, novas, g: t.m.g }; }); // one face instead of ten little meshes

  // ---- bodies: 0 = ball, then the buttons side by side
  const nasceu = R.inicio(M), corpos = Array.from({ length: M.nc }, (_, i) => ({ i, k: R.donoDe(M, i), x: nasceu[i * 4], z: nasceu[i * 4 + 1], y: i ? 1.2 + i * 0.22 : 4.6, vy: 0, s: 1, vs: 0, nx: 0, nz: 1, g: 0, vg: 0, ox: 0, oz: 0, tx: 0, tz: 0, some: 1 }));
  let i2 = 0, tempo = 0, treme = 0, ouro = 0, solta = null, estic = 0, op = 0, festa = null, alertou = false, redeF = gente.map(() => ({ u: 0, p: 0, v: 0 })), animo = gente.map(() => 0), dica = 0, cheio = 1, prev = null, prevEm = 0, chama = 0; let S = null; // S = what this frame shows, see quadro()
  const quat = new THREE.Quaternion(), qd = new THREE.Quaternion(), eixo = V(), O = new THREE.Object3D(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), M4 = new THREE.Matrix4(), ex = V(0, 1, 0), VAR = V();
  const bate = (b, nx, nz, f) => { b.vs -= Math.min(9, f * 0.75); b.nx = nx; b.nz = nz; if (b.i) b.vg += (rnd() - 0.5) * f * 1.5; };
  const pulo = (b, v) => { if (b.y > 0.05) return; b.vy = v; b.y = 0.02; b.vs += 4; };

  /** Facts of the physics, once each: a = who, b = whom, v = strength. */
  function fato(tipo, a, b, v, x, z, nx, nz) {
    if (tipo < 4) { // a kick
      const c = corpos[a], f = v / R.VMAX; som('throw_toss', { b: quem(tipo) }); som('bean_bump', { b: quem(tipo), v: 2 + f * 3 }); c.vs += 6; c.nx = nx; c.nz = nz; goleiro[tipo].m.estica(3); if (tipo === eu) { vibra(12 + f * 22); treme = Math.max(treme, 0.04 * f); } animo[tipo] = Math.max(animo[tipo], 0.4); return;
    }
    if (tipo === R.F_BOLA) { const c = corpos[0], o = corpos[b]; bate(c, nx, nz, v); bate(o, nx, nz, v * 0.6); som('ball_clack', { v: 0.6 + v * 0.5 }); if (v < 4.5) return; flash.t = 0; flash.uni.c.value.set(cor[o.k]); flash.uni.s.value = rnd() * 6; flash.m.position.set(c.x + nx * R.RBOLA, 0.45, c.z + nz * R.RBOLA); flash.tam = 0.9 + Math.min(1.2, v * 0.07); som('bumper_bounce', { v: 2 + v * 0.2 }); brinda(c.x, 0.5, c.z, 4, cor[o.k], 3); if (o.k === eu) { vibra(18); treme = Math.max(treme, 0.003 * v); } }
    else if (tipo === R.F_BOTAO) { bate(corpos[a], nx, nz, v * 0.6); bate(corpos[b], nx, nz, v * 0.6); som('ball_clack', { v: 0.4 + v * 0.4 }); }
    else if (tipo === R.F_PAREDE) { bate(corpos[a], nx, nz, v * 0.7); if (v > 1.2) som('bumper_bounce', { v: 1.6 + v * (a ? 0.2 : 0.35) }); }
    else if (tipo === R.F_TRAVE) { bate(corpos[0], nx, nz, v); redeF[a].v += 2; som('ball_clack', { v: 8 }); som('bumper_bounce', { v: 5 }); if (a === eu) { vibra(20); treme = Math.max(treme, 0.05); } animo[a] = 0.5; }
    else if (tipo === R.F_DEFESA) { // b = which side of the keeper
      const t = goleiro[a], forte = Math.min(1, v / 9); t.lado = b >= 0 ? 1 : -1; t.vr += t.lado * (Math.abs(b) * 7 + 2) * (0.4 + forte); t.m.aperta(3 + 4 * forte); t.tapa = 0.45; bate(corpos[0], nx, nz, v); som('bean_bump', { b: quem(a), v: 2 + forte * 3 }); som('bumper_bounce', { b: quem(a), v: 3 + forte * 3 }); if (v < 4) return;
      flash.t = 0; flash.uni.c.value.set(cor[a]); flash.uni.s.value = rnd() * 6; flash.m.position.set(x, 0.6, z); flash.tam = 1.4 + forte; brinda(x, 0.7, z, 6, cor[a], 4); t.feliz = 0.7; animo[a] = 0.8; if (a === eu) { vibra([25, 20, 35]); treme = Math.max(treme, 0.06 * forte); }
    }
  }
  /** A goal nobody can take back: k = whose goal, por = who scored, -1 = own goal. */
  function gol(k, por) {
    const l = M.lados[k], t = goleiro[k], contra = por < 0, u = solta ? solta.u : 0; t.cai = 1.1; t.lado = u >= S.gol(k) ? 1 : -1; t.triste = 1.3; som('pocket_gulp', {}); som('stumble_wobble', { b: quem(k) }); treme = Math.max(treme, k === eu || por === eu ? 0.13 : 0.05); confete(l.gx - l.nx * 0.3, 1.1, l.gz - l.nz * 0.3, 40, contra ? cor[k] : cor[por]);
    if (!contra) { goleiro[por].feliz = 1.4; for (const o of corpos) if (o.k === por) o.festa = 1.2; som('collect_chime', { de: gente[por].i }); for (let i = 0; i < q; i++) animo[i] = i === por ? 1.8 : 0.3; } if (k === eu) vibra([70, 40, 70]); else if (por === eu) vibra([30, 30, 30, 30, 70]);
  }

  // ---- one frame of each thing
  function mola(b, h) { b.vs += (300 * (1 - b.s) - 15 * b.vs) * h; b.s = cl(b.s + b.vs * h, 0.62, 1.4); }
  function anda(b, dt) {
    const ox = b.x, oz = b.z, s = S.s, g = M.G, p = S.ve(b.i), est = b.i ? 0 : s[g + R.BOLA];
    if (!b.i && est === 1) { // in the net: its own little life, the physics only waits
      if (!solta || solta.n !== s[g + R.BDESDE]) { const k = s[g + R.REDE], l = M.lados[k], vx = s[g + R.BX], vz = s[g + R.BZ]; if (!solta || Math.abs(solta.n - s[g + R.BDESDE]) > 20) { solta = { k, u: s[0] * l.tx + s[1] * l.tz, d: A + R.RBOLA * 0.6, vu: (vx * l.tx + vz * l.tz) * 0.6, vd: Math.max(2.5, vx * l.nx + vz * l.nz), y: 0, vy: 1.2, t: 0 }; b.vs -= 3; } solta.n = s[g + R.BDESDE]; }
      const o = solta, l = M.lados[o.k], F = redeF[o.k]; if (!o.certo && S.certo(o.n)) { o.certo = true; som('suction_thwop', {}); } o.t += dt; // until nobody can change it any more, it only drifts over the line
      o.vy -= 16 * dt; o.y += o.vy * dt; if (o.y < 0) { o.y = 0; o.vy = Math.abs(o.vy) * 0.35; } o.d = o.certo ? o.d + o.vd * dt : Math.min(A + 0.42, o.d + Math.min(1.6, o.vd) * dt); if (o.certo) o.u += o.vu * dt; const fim = A + P.FUNDO - 0.12; if (o.d > fim) { const f = o.d - fim; F.u = o.u; F.v += Math.min(1, f) * 170 * dt + o.vd * 0.35 * (o.bateu ? 0 : 1); o.bateu = true; o.vd -= (f * 240 + o.vd * 7) * dt; o.d = Math.min(o.d, fim + 0.65); } o.vd *= Math.exp(-1.2 * dt); o.vu *= Math.exp(-3 * dt); const U = R.GOL.m - 0.4; if (Math.abs(o.u) > U) { o.u = Math.sign(o.u) * U; o.vu *= -0.4; } if (o.bateu && o.vd < 0) o.vd *= Math.exp(-4 * dt);
      const d = Math.max(o.d, A + 0.2); b.x = l.nx * d + l.tx * o.u; b.z = l.nz * d + l.tz * o.u; b.y = o.y;
    } else {
      if (!b.i && solta) { solta = null; if (est === 2) { b.x = b.z = 0; b.some = 0; } } b.x = p[0]; b.z = p[1];
      if (est === 2) { const u = Math.min(1, (S.n - s[g + R.BDESDE]) / R.N.voo), longe = Math.hypot(s[g + R.BX], s[g + R.BZ]) > 0.2; if (longe && b.voa !== s[g + R.BDESDE]) { b.voa = s[g + R.BDESDE]; som('throw_toss', {}); const k = M.lados.findIndex(l => Math.hypot(s[g + R.BX] - l.gx, s[g + R.BZ] - l.gz) < 3); if (k >= 0) { goleiro[k].tapa = 0.35; goleiro[k].m.estica(6); } } b.y = longe ? 7 * u * (1 - u) : 4.6 * (1 - u * u); b.vy = 0; b.caiu = false; }
      else if (!b.i && b.caiu === false) { b.caiu = true; b.y = 0.02; b.vy = 2.8; b.vs -= 5; b.nx = b.nz = 0; som('land_squish', { v: 6 }); }
      if (est !== 2 && (b.y > 0 || b.vy)) { b.vy -= (b.i ? 22 : 17) * dt; b.y += b.vy * dt; if (b.y <= 0) { const v = -b.vy; b.y = 0; b.vy = v > 2.2 ? v * (b.i ? 0.28 : 0.45) : 0; if (v > 1.5) { b.vs -= Math.min(7, v * 0.8); b.nx = 0; b.nz = 0; if (v > 2.4) som('land_squish', { v: v * (b.i ? 0.8 : 1), b: b.i ? quem(b.k) : undefined }); } } }
    }
    if (!b.i) b.some = Math.min(1, b.some + dt * 7); mola(b, dt / 2); mola(b, dt / 2); if (b.i) { b.vg += (-70 * b.g - 6 * b.vg) * dt; b.g += b.vg * dt; if (b.festa > 0) { b.festa -= dt; pulo(b, 3.4 + rnd() * 1.4); } }
    b.vx = dt > 0 ? (b.x - ox) / dt : 0; b.vz = dt > 0 ? (b.z - oz) / dt : 0; b.ox *= Math.exp(-38 * dt); b.oz *= Math.exp(-38 * dt); b.tx *= Math.exp(-14 * dt); b.tz *= Math.exp(-14 * dt);
  }
  const achata = (b, x, y, z, e, rot) => { // flatten along the hit, keep the drawing turning inside
    const sl = 1 / Math.sqrt(b.s); ex.set(b.nx, b.nx || b.nz ? 0 : 1, b.nz).normalize(); qd.setFromUnitVectors(eixo.set(0, 1, 0), ex); M1.makeRotationFromQuaternion(qd); M2.copy(M1).transpose(); M3.makeScale(sl * e, b.s * e, sl * e); return M4.makeTranslation(x, y, z).multiply(M1).multiply(M3).multiply(M2).multiply(rot);
  };
  const ROT = new THREE.Matrix4(), EU = new THREE.Euler();
  function desenha(dt) {
    const b = corpos[0], lv = Math.hypot(b.vx, b.vz); if (lv > 0.05 && lv < 60) { eixo.set(b.vz, 0, -b.vx).normalize(); qd.setFromAxisAngle(eixo, lv * dt / R.RBOLA); quat.premultiply(qd).normalize(); } ROT.makeRotationFromQuaternion(quat); const h0 = solta ? 0.06 : P.altoTapete(M, b.x, b.z); bola.m.matrixAutoUpdate = false; bola.m.matrix.copy(achata(b, b.x, b.y + h0 + R.RBOLA * (b.nx || b.nz ? 1 : b.s), b.z, Math.max(0.001, b.some), ROT)); bola.m.matrixWorldNeedsUpdate = true;
    fita.forca = mist(fita.forca || 0, cl((lv - 5) / 9), Math.min(1, 14 * dt)); fita.m.visible = fita.forca > 0.04; if (fita.m.visible) fita.passo(b.x, 0.16 + b.y, b.z, fita.forca * 0.85); else fita.limpa();
    for (const c of corpos) if (c.i) { const fora = S.fora(c.k); c.some = mist(c.some, fora ? 0 : 1, Math.min(1, 8 * dt)); ROT.makeRotationFromEuler(EU.set(c.tz, -giro + c.g, -c.tx)); disco[c.k].setMatrixAt((c.i - 1) % nb, achata(c, c.x + c.ox, c.y + 0.004, c.z + c.oz, Math.max(0.001, c.some * (c.k === eu ? 0.9 + 0.1 * anel.uni.p.value : 1)), ROT)); } for (const d of disco) d.instanceMatrix.needsUpdate = true;
  }
  function osGoleiros(dt) {
    const perigo = festa || eu < 0 ? null : R.chega(M, S.s, eu); if (!perigo) alertou = false;
    for (const t of goleiro) {
      const { m, l, k } = t, g = { x: S.gol(k), v: S.s[M.K + k * R.PK + R.GV] }, vem = k === eu ? perigo : !festa && R.chega(M, S.s, k), b = corpos[0], fora = S.fora(k); t.tam = mist(t.tam, fora ? 0.0001 : TAM[q], Math.min(1, 6 * dt)); m.tam = t.tam; m.g.visible = t.tam > 0.02;
      t.atento = mist(t.atento, vem ? 1 : 0, Math.min(1, 10 * dt)); t.triste = Math.max(0, t.triste - dt); t.cai = Math.max(0, t.cai - dt); t.tapa = Math.max(0, t.tapa - dt);
      if (m.y > 0 || m.vy) { m.vy -= 19 * dt; m.y += m.vy * dt; if (m.y <= 0) { if (m.vy < -2) { m.aperta(-m.vy * 0.9); som('land_squish', { b: quem(k), v: -m.vy }); } m.y = 0; m.vy = 0; } }
      if ((t.feliz > 0 || festa?.includes(k)) && !t.cai) { t.feliz -= dt; if (m.y <= 0) { m.vy = 4.6; m.y = 0.02; m.estica(5); som('jump_boing', { b: quem(k) }); } }
      // leans into the run, falls flat when beaten, straightens with a spring
      const quer = t.cai > 0.25 ? t.lado * 1.42 : t.tapa > 0 ? t.lado * 0.55 : cl(g.v * 0.16, -0.5, 0.5); t.vr += ((t.cai > 0 ? 130 : 95) * (quer - t.r) - 13 * t.vr) * dt; t.r = cl(t.r + t.vr * dt, -1.55, 1.55); if (t.cai > 0 && Math.abs(t.r) > 1.3 && !t.caido) { t.caido = true; m.aperta(6); som('land_squish', { b: quem(k), v: 7 }); } if (!t.cai) t.caido = false;
      const deita = Math.abs(Math.sin(t.r)), p = R.ponto(M, k, g.x, A - R.GOL.linha); t.pivo.position.set(p[0], 0.13 + deita * 0.34 * t.tam, p[1]); t.pivo.rotation.z = t.r; // local x runs against `along`: a positive roll falls towards it
      m.x = m.z = 0; const v = -g.v; m.vx = v; m.vz = 0; m.ph += dt * (Math.abs(v) > 0.3 ? 5 + Math.abs(v) * 4 : 2); const dx = b.x - p[0], dz = b.z - p[1], olha = cl(volta(Math.atan2(dx, dz) - t.pivo.rotation.y), -0.75, 0.75); m.ry += (((t.feliz > 0 || festa) && k !== eu ? 0 : olha) - m.ry) * Math.min(1, 9 * dt); if (festa?.includes(k)) m.ry += volta(-giro - t.pivo.rotation.y - m.ry) * Math.min(1, 12 * dt);
      const br = t.feliz > 0 || festa?.includes(k) ? 0.95 : t.cai > 0 ? 0.22 : t.tapa > 0 ? 0.7 : 0.28 + 0.62 * t.atento; m.bracoE = mist(m.bracoE || 0, br, Math.min(1, 14 * dt)); m.bracoD = m.bracoE; m.stun = t.triste > 0.2 ? 0.3 : 0;
      const u = tap.uni, uk = u.uK.value, ua = u.uA.value; uk[k] = mist(uk[k], vem ? 0.5 + 0.5 * Math.sin(tempo * 22) : 0, Math.min(1, 16 * dt)); ua[k] = mist(ua[k], k === eu && S.guiando ? 0.9 : 0, Math.min(1, 12 * dt));
      if (vem && k === eu && !alertou) { alertou = true; vibra(14); som('ui_pop', { b: quem(k) }); m.aperta(2.5); }
    }
    redeF.forEach((F, k) => { F.v += (-210 * F.p - 7 * F.v) * dt; F.p = cl(F.p + F.v * dt, -0.35, 0.75); rede.uni.uB.value[k].set(F.u, F.p); });
  }
  /** What my finger is preparing: the forecast comes from the real physics, so the arrow says what will happen if nobody else touches the ball. */
  function mostraMira(dt) {
    const m = S.mira, viva = eu >= 0 && !festa && !S.fora(eu) && S.f > 0; const falta = Math.max(0, S.s[M.K + Math.max(0, eu) * R.PK + R.PRONTO] - S.n); let on = viva && m.i > 0 && m.f > 0.004 && !(m.armado && falta <= S.espera), /* let go: the button springs forward before the physics takes it */ i = m.i, a = m.a, fo = m.f, fraco = 1;
    if (viva && !on && dica > 0) { const p = (tempo * 0.55) % 1, b = corpos[0]; let md = 1e9; for (const c of corpos) if (c.k === eu) { const d = Math.hypot(c.x - b.x, c.z - b.z); if (d < md) { md = d; i = c.i; a = Math.atan2(b.z - c.z, b.x - c.x); } } fo = 0.75 * Math.sin(Math.min(1, p * 1.5) * Math.PI / 2); on = p < 0.86; fraco = 0.75; }
    op = mist(op, on ? fraco : 0, Math.min(1, (on ? 20 : 30) * dt)); estic = on ? mist(estic, fo, Math.min(1, 26 * dt)) : 0; chama = mist(chama, on && m.armado ? 1 : 0, Math.min(1, 14 * dt)); for (const o of [tri, fan, fle, ela]) o.m.visible = on; if (!on) { prev = null; }
    if (on) {
      const c = corpos[i], dx = Math.cos(a), dz = Math.sin(a), v = R.veloc(fo), puxa = 0.3 * estic, t = estic > 0.93 || m.armado ? Math.sin(tempo * 60) * 0.02 : 0; c.ox = -dx * puxa - dz * t; c.oz = -dz * puxa + dx * t; c.tx = dx * 0.16 * estic; c.tz = dz * 0.16 * estic;
      if (!prev || falta < 30 || tempo - prevEm > 0.06) { prev = R.preve(M, S.s, eu, i, dx * v, dz * v, S.n, S.alvos, { espera: S.espera }); prevEm = tempo; }
      const e = prev, rot = Math.atan2(-dx, -dz), K = cor[eu], brilho = m.armado ? 0.9 + 0.1 * Math.sin(tempo * 16) : 1, L = 0.45 + estic * 1.15; m.prev = e; ela.m.position.set(c.x + c.ox - dx * (L + 0.4) / 2, 0.17, c.z + c.oz - dz * (L + 0.4) / 2); ela.m.rotation.y = rot; ela.m.scale.set(1.2, 1, L + 0.4); ela.uni.l.value = L; ela.uni.f.value = estic; ela.uni.o.value = op; ela.uni.c.value.set(K);
      const l = Math.max(0.02, Math.hypot(e.x - c.x, e.z - c.z) - M.r); tri.m.visible = l > 0.1; tri.m.position.set(c.x + dx * (M.r + l / 2), 0.035, c.z + dz * (M.r + l / 2)); tri.m.rotation.y = rot; tri.m.scale.set(0.4, 1, l); tri.uni.l.value = l; tri.uni.t.value = tempo * (1 + 3 * estic); tri.uni.o.value = op; tri.uni.c.value.set(K).multiplyScalar(0.7);
      fan.m.position.set(e.x, 0.04, e.z); fan.m.scale.set(M.r * 2.15, 1, M.r * 2.15); fan.uni.o.value = op * brilho; fan.uni.c.value.set(K); fle.m.visible = e.toca; if (e.toca) { const q2 = 1.25 + estic * 1.25; fle.m.position.set(e.bx + e.nx * (R.RBOLA + q2 / 2 + 0.04), 0.045, e.bz + e.nz * (R.RBOLA + q2 / 2 + 0.04)); fle.m.rotation.y = Math.atan2(-e.nx, -e.nz); fle.m.scale.set(1, 1, q2 + 0.2); fle.uni.l.value = q2; fle.uni.o.value = op * brilho; fle.uni.c.value.set(K).multiplyScalar(0.85); }
    }
    eles.forEach((o, k) => osDeles(deles[k], o, k, dt));
    // rings under my buttons: they fill up while I recharge, and the buttons hop when I may kick again
    const r = 1 - falta / R.N.recarga, pronto = falta === 0; if (viva && pronto && !cheio) { let n = 0; for (const c of corpos) if (c.k === eu) c.salta = 0.01 + 0.05 * n++; som('ui_pop', { b: quem(eu) }); vibra(8); } cheio = pronto; anel.uni.k.value = pronto ? 1 : r; anel.uni.p.value = mist(anel.uni.p.value, pronto ? 1 : 0, Math.min(1, 14 * dt)); if (eu >= 0) anel.uni.c.value.set(cor[eu]); anel.uni.o.value = mist(anel.uni.o.value, viva ? 1 : 0, Math.min(1, 12 * dt)); anel.m.visible = anel.uni.o.value > 0.02; const bat = pronto ? 1 + 0.05 * Math.sin(tempo * 6) : 0.96;
    if (eu >= 0) for (let n = 0; n < nb; n++) { const c = corpos[1 + eu * nb + n], z = M.r * 2.62 * bat; O.position.set(c.x, 0.03, c.z); O.rotation.set(0, -giro, 0); O.scale.set(z, 1, z); O.updateMatrix(); anel.m.setMatrixAt(n, O.matrix); } anel.m.instanceMatrix.needsUpdate = true;
    for (const c of corpos) if (c.salta > 0 && (c.salta -= dt) <= 0) { c.salta = 0; pulo(c, 2.6); }
  }
  /** The pulls of the others, and which way each one goes. */
  function osDeles(d, a, n, dt) {
    const on = n !== eu && !festa && a.i > 0 && a.f > 0.004 && !S.fora(n); d.op = mist(d.op, on ? 1 : 0, Math.min(1, 18 * dt)); d.f = mist(d.f, on ? a.f : 0, Math.min(1, 12 * dt)); d.m.visible = on && d.op > 0.05; if (!on) return; d.a = d.a == null || d.i !== a.i ? a.a : d.a + volta(a.a - d.a) * Math.min(1, 12 * dt); d.i = a.i;
    const c = corpos[a.i], dx = Math.cos(d.a), dz = Math.sin(d.a), L = 0.45 + d.f * 0.75, fr = 0.9 + M.r; c.ox = -dx * 0.22 * d.f; c.oz = -dz * 0.22 * d.f; c.tx = dx * 0.14 * d.f; c.tz = dz * 0.14 * d.f;
    d.m.position.set(c.x + c.ox + dx * (fr - L - 0.4) / 2, 0.165, c.z + c.oz + dz * (fr - L - 0.4) / 2); d.m.rotation.y = Math.atan2(-dx, -dz); d.m.scale.set(0.95, 1, L + 0.4 + fr); d.uni.l.value = L; d.uni.g.value = fr; d.uni.f.value = d.f; d.uni.o.value = d.op; d.uni.t.value = tempo; d.uni.r.value = M.r; d.uni.c.value.set(cor[n]);
  }
  function osOutros(dt) {
    rolhas.forEach((o, k) => { o.v += ((S.fora(k) ? 180 : 0) * (1 - o.k) - (S.fora(k) ? 0 : 180) * o.k - 13 * o.v) * dt; o.k = cl(o.k + o.v * dt, 0, 1.3); o.visible = o.k > 0.03; o.scale.setScalar(Math.max(0.001, o.k)); });
    povo.L.forEach((p, i) => { const a = animo[p.k], h = a > 0 ? Math.abs(Math.sin(tempo * 9 * p.e + p.f)) * Math.min(1, a) * 0.42 : Math.max(0, Math.sin(tempo * 1.7 * p.e + p.f)) * 0.04; O.position.set(p.x, p.y + h, p.z); O.rotation.set(0, p.an + 0.1 * Math.sin(tempo + p.f), 0.08 * Math.sin(tempo * 2.2 * p.e + p.f)); const s = p.e * (1 + (a > 0 ? 0.08 * Math.sin(tempo * 18 * p.e + p.f) : 0)); O.scale.set(p.e, s, p.e); O.updateMatrix(); povo.m.setMatrixAt(i, O.matrix); }); povo.m.instanceMatrix.needsUpdate = true; for (let k = 0; k < q; k++) animo[k] = Math.max(0, animo[k] - dt);
  }
  return {
    M, G, corpos, goleiro, bola, tap, paraTela, doPalco, giro, rede, chao, confete, brinda, povo, enquadra, flash, marcas: { tri, fan, fle, ela, anel }, dica(v) { dica = v; }, redeF, set solta(v) { solta = v; }, get solta() { return solta; },
    fato, gol,
    /** v = { s state, n step, f phase, ve(i) drawn place, certo(n) step n is settled, gol(k) keeper place, fora(k), mira { i, a, f, armado }, espera steps to the kick, alvos of the keepers, guiando, ouro } */
    quadro(dt, v) {
      S = v; tempo += dt; for (const b of corpos) anda(b, dt); osGoleiros(dt); mostraMira(dt); desenha(dt); osOutros(dt);
      ouro = mist(ouro, v.ouro ? 1 : 0, Math.min(1, 5 * dt)); bola.uni.uO.value = ouro; bola.uni.uT.value = tempo; if (ouro > 0.5 && rnd() < dt * 9) { solto.e = Math.max(solto.e, tempo + 0.8); const a = rnd() * 6.28; estrelas.solta(corpos[0].x + Math.cos(a) * 0.45, 0.5 + corpos[0].y, corpos[0].z + Math.sin(a) * 0.45, Math.cos(a), 1.6, Math.sin(a), 0.13, 0.6, i2++ % 2 ? 0xffffff : 0xc9a8ff); }
      flash.t += dt; const e = flash.t / 0.2; flash.m.visible = e < 1; if (e < 1) { flash.uni.e.value = e; flash.m.scale.setScalar(flash.tam || 1.4); flash.m.quaternion.setFromEuler(EU.set(-0.95, 0, 0)).premultiply(qd.setFromAxisAngle(eixo.set(0, 1, 0), -giro)); }
      papel.passo(dt); estrelas.passo(dt); papel.m.visible = tempo < solto.p; estrelas.m.visible = tempo < solto.e; treme *= Math.exp(-9 * dt); G.position.set(Math.sin(tempo * 71) * treme, 0, Math.cos(tempo * 83) * treme);
    },
    festa(ks) { festa = ks; for (const k of ks) { animo[k] = 9; for (const b of corpos) if (b.k === k) b.festa = 9; } }, chuva(dt) { if (festa && rnd() < dt * 9) { const k = festa[Math.floor(rnd() * festa.length)], l = M.lados[k]; confete(l.gx * 0.6 + (rnd() - 0.5) * 4, 2.6, l.gz * 0.6 + (rnd() - 0.5) * 4, 6, cor[k], 3); } },
    fim() { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); for (const n of nuvens) n.visible = true; for (const c of caras) { for (const m of c.novas) { c.g.remove(m); m.geometry.dispose(); } for (const o of c.velhas) o.visible = true; } for (const t of goleiro) { t.m.bracoE = t.m.bracoD = 0; t.m.g.removeFromParent(); } G.rotation.y = 0; G.position.set(0, 0, 0); },
  };
}
