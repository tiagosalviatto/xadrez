// basquete-cena.js: everything that moves on the stage of the basketball game. It reads the flights worked out by the rule and never changes them.
import * as THREE from 'three';
import { soft, lerMalha, V, PAL, WHO } from '../kit.js';
import { bocados } from './piao-pecas.js';
import * as P from './basquete-pecas.js';
import * as R from './basquete-regra.js';

const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mist = (a, b, k) => a + (b - a) * k, rnd = Math.random, SOL = new THREE.Color(PAL.sun);
// Where each one stands on MY screen: I am always in the middle, so everybody has the same throw. [x, z, height of the stand, size]
export const VAGAS = {
  1: [[0, 0, 0, 1]],
  2: [[0, 0, 0, 1], [1.84, -1.5, 0.35, 0.82]],
  3: [[0, 0, 0, 1], [-1.86, -1.5, 0.35, 0.78], [1.86, -1.5, 0.35, 0.78]],
  4: [[0, 0, 0, 1], [-1.86, -1.5, 0.35, 0.74], [1.86, -1.5, 0.35, 0.74], [2.2, -4.6, 1.3, 0.74]],
};
const ORELHA = { bolota: 1.69, faisca: 1.8, broto: 1.97, onda: 2.06 }; // top of the ears: the ball rests there
const NUVENS = [[-7, -2.6, -9, 1.0, 0], [7.4, -2.2, -10, 1.1, 1], [-6, -3.6, -1, 0.8, 1], [6.2, -3.8, -2, 0.85, 0]];
const MAXB = 56, MAXF = 7, GINGA = 0.62; // GINGA: how far a new ball swings in the hand

/** gente = players with me first. */
export async function criarCena({ palco, gente, som, vibra, eu }) {
  const G = palco.grupo, q = gente.length, vagas = VAGAS[q] || VAGAS[4], O = new THREE.Object3D(), K = new THREE.Color(), quem = (k) => ({ id: gente[k].i });
  const luz = palco.luz, sc = luz.shadow.camera, antes = { l: sc.left, r: sc.right, t: sc.top, b: sc.bottom, c: luz.color.clone(), i: luz.intensity }; Object.assign(sc, { left: -11, right: 9, top: 9, bottom: -10 }); sc.updateProjectionMatrix();
  const tab = P.tabela(), aro = P.aro(), rede = P.rede(), mastro = P.mastro(), noite = P.tarde(), alvo = new THREE.Group(); aro.G.add(rede.m); alvo.add(tab.G, aro.G); G.add(P.quadra(), mastro.G, alvo, noite);
  const nuvem = await lerMalha(new URL('../../assets/malhas/nuvem.bin', import.meta.url)), nuvens = new THREE.InstancedMesh(nuvem, soft(0xffffff, { roughness: 0.7, clearcoat: 0, sss: 0.55, rim: 0.3 }), NUVENS.length); nuvens.frustumCulled = false; nuvens.receiveShadow = true;
  NUVENS.forEach(([x, y, z, s, e], i) => { O.position.set(x, y, z); O.rotation.set(0, e ? Math.PI : 0, 0); O.scale.setScalar(s); O.updateMatrix(); nuvens.setMatrixAt(i, O.matrix); }); G.add(nuvens);
  const malha = P.bolas(MAXB), fogos = Array.from({ length: MAXF }, P.chama), estrelas = bocados(P.estrelinha(), soft(0xffffff, { sss: 0.55, rim: 0.4 }), 44, { peso: 9, gira: 7, freia: 1.6 }), brasas = bocados(P.gota(), soft(0xffffff, { sss: 0.9, rim: 0.3 }), 26, { peso: -2.2, gira: 2, freia: 2.4, cresce: true }); G.add(malha, estrelas.m, brasas.m, ...fogos.map(f => f.m));
  let cam = null; malha.onBeforeRender = (_, __, c) => { if (c.isPerspectiveCamera) cam = c; };

  // ---- people
  const T = gente.map((c, k) => {
    const [x, z, h, tam] = vagas[k], b = palco.mascote(c.w, tam); b.x = x; b.z = z + 0.12; b.y = b.chao = h; b.ry = Math.PI - Math.atan2(-x, z - R.ARO_Z) * 0; b.id = c.i; if (h) { const e = P.estrado(WHO[c.w].c, h); e.position.set(x, 0, z + 0.12); G.add(e); }
    b.ry = Math.PI + Math.atan2(x, z - R.ARO_Z); // looks at the hoop
    const esc = k ? tam * 0.98 : 1; return { k, c, b, x, z, h, tam, esc, vy: 0, mao: V(x, h + ORELHA[c.w] * tam + R.BOLA * (k ? tam * 0.98 : 1) * 0.92 + 0.04, z), cor: new THREE.Color(WHO[c.w].c).lerp(new THREE.Color(0xffffff), k ? 0.28 : 0), ult: -1e9, seq: 0, calor: 0, oy: 0, voy: 0, ox: 0, dx: 0, vox: 0, festa: false, giro: rnd() * 6 };
  });
  const rostos = T.map(p => p.b.g.children.filter(o => !o.castShadow)), cara = (p, v) => { for (const o of rostos[p.k]) o.visible = v; }; for (const p of T) cara(p, false); // seen from behind: no faces to draw until the party
  const voando = []; let tempo = 0, treme = 0, dobro = 0, pisca = 0, agacha = false; const c0 = [0, R.ARO_Y], c1 = [0, R.ARO_Y, 0], vel = [0, 0], ace = [0, 0];
  // ---- springs of the hoop: dip (x), roll (z); of the board; of each row of the net
  const mola = (k, d) => ({ p: 0, v: 0, passo(h, alvo = 0) { this.v += ((alvo - this.p) * k - d * this.v) * h; this.p += this.v * h; } }), mAx = mola(420, 9), mAz = mola(420, 9), mTx = mola(260, 8), mTz = mola(120, 6), mMx = mola(40, 3.2);
  const filas = Array.from({ length: P.FILAS + 1 }, () => ({ x: 0, y: 0, z: 0, s: 1, vx: 0, vy: 0, vz: 0, vs: 0 }));
  function anda(dt, dentro) {
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let s = 0; s < n; s++) {
      mAx.passo(h); mAz.passo(h); mTx.passo(h); mTz.passo(h, -vel[0] * 0.035); mMx.passo(h, -vel[0] * 0.16);
      for (let i = 1; i <= P.FILAS; i++) {
        const a = filas[i], u = filas[i - 1], t = i / P.FILAS, r0 = rede.raio(t), y = -t * P.REDE_Y; let tx = u.x * 0.94, tz = u.z * 0.94, ty = u.y * 1.02, ts = 1, k = 320, ks = 340, am = 13;
        for (const d of dentro) { const e = d.y - (y + a.y); if (Math.abs(e) < R.BOLA + 0.05) { const p = Math.sqrt(Math.max(0, (R.BOLA + 0.05) ** 2 - e * e)) + 0.05; if (p > r0 * 0.9) { ts = Math.max(ts, p / r0 * 1.06); ks = 1500; } tx = d.x; tz = d.z; k = 700; ty += -0.24 * t; } }
        a.vx += ((tx - a.x) * k - am * a.vx - ace[0] * t * 0.9) * h; a.vz += ((tz - a.z) * k - am * a.vz) * h; a.vy += ((ty - a.y) * 260 - 8 * a.vy) * h; a.vs += ((ts - a.s) * ks - (ts > 1 ? 40 : 9) * a.vs) * h; a.x = cl(a.x + a.vx * h, -0.55 * t, 0.55 * t); a.y = cl(a.y + a.vy * h, -0.6, 0.62 * t); a.z = cl(a.z + a.vz * h, -0.55 * t, 0.55 * t); a.s = cl(a.s + a.vs * h, 0.55, 2);
      }
    }
    filas.forEach((a, i) => rede.uni.uN.value[i].set(a.x, a.y, a.z, a.s));
  }
  const soltas = { e: 0, b: 0 }; // until when each kind of loose bit has something to draw
  const brasa = (...a) => { soltas.b = tempo + 1; brasas.solta(...a); };
  function solta(p, n, f, cor, g = 1) { soltas.e = tempo + 1.2; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = f * (0.45 + rnd() * 0.75); estrelas.solta(p.x, p.y, p.z, Math.cos(a) * v, 1 + rnd() * f * 0.7, Math.sin(a) * v * 0.6 + 0.6, (0.09 + rnd() * 0.12) * g, 0.5 + rnd() * 0.4, i % 3 ? cor : 0xffffff); } }

  // ---- balls in the air
  /** A throw leaves. e = {i, v flight, quente}, f = room time now. Late news of the others starts at the hand and catches up before the hoop. */
  function lanca(k, e, f) {
    const p = T[k], v = e.v, tarde = f - v.t0, contato = v.ev[0] ? v.ev[0][0] : v.fim; if (tarde > v.fim + 200) return;
    voando.push({ k, e, v, arde: e.quente || e.extra > 0, lag: Math.max(0, tarde), contato, prox: 0, vira: rnd() * 6, ax: V(-1, (rnd() - 0.5) * 0.5, 0).normalize(), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, rnd() * 0.5 - 0.25, 0.15)), x: 0, y: 0, z: 0, brasa: 0, some: false }); if (voando.length > MAXB - q) voando.shift();
    p.ult = f - Math.min(tarde, 120); if (p.b.y <= p.b.chao + 0.01) { p.vy = k ? 3 : 3.6; p.b.y += 0.02; } p.b.estica(5); p.pegou = false; som('throw_toss', { b: quem(k) }); if ((e.quente || e.extra > 0) && !k) som('dive_whoosh', { b: quem(k) });
  }
  const pos = (o, ms, out) => { // where the ball of flight o is at ms after its throw
    const v = o.v, t = o.lag && ms < o.contato ? cl((ms - o.lag) / Math.max(60, o.contato - o.lag)) * o.contato : ms, u = cl(t / 1000 / R.PASSO, 0, v.n - 1.001), i = Math.floor(u), a = u - i, A = v.p, j = i * 3; out.set(mist(A[j], A[j + 3], a), mist(A[j + 1], A[j + 4], a), mist(A[j + 2], A[j + 5], a));
    const l = 1 - cl(t / o.contato); if (l > 0) { const m = T[o.k].mao; out.x += (m.x + v.sai * GINGA * T[o.k].esc) * l; out.y += (m.y - R.MAO) * l; out.z += m.z * l; } return out;
  };
  const avisos = []; // what the game wants to know: [player, throw, x, y, z]
  function evento(o, [, tipo, f, x, y, z]) {
    const meu = !o.k, b = quem(o.k), forte = cl(f / 12), lx = x - c1[0], lz = z - R.ARO_Z, cor = WHO[T[o.k].c.w].c;
    if (tipo === R.TIPOS.aro) { mAx.v += lz * f * 0.42; mAz.v -= lx * f * 0.42; if (f > (meu ? 1.5 : 6)) som('bumper_bounce', { b, v: 2 + 4 * forte }); filas.forEach((a, i) => { if (i) { a.vy += f * 0.1; a.vx += lx * f * 0.06; } }); if (meu) vibra(12); }
    else if (tipo === R.TIPOS.tabela) { mTx.v -= f * 0.16; mTz.v -= lx * f * 0.05; if (meu || f > 6) som('bean_bump', { b, v: 1.5 + 3.5 * forte }); if (meu) vibra(8); }
    else if (tipo === R.TIPOS.cesta) { const l = o.v.limpo; avisos.push([o.k, o.e, x, y, z]); pisca = Math.max(pisca, meu ? 1 : 0.6); solta(V(x, y + 0.15, z), (l ? 7 : 4) + (o.arde && meu ? 5 : 0) - (meu ? 0 : 2), l ? 4.4 : 3.2, o.arde ? PAL.sun : cor, meu ? 1.15 : 0.8); som('collect_chime', { de: gente[o.k].i }); if (l) som('suction_thwop', { b }); if (meu) { vibra(o.arde ? [25, 30, 45] : l ? [18, 25, 18] : 22); T[0].b.estica(2.5); if (o.arde) treme = 0.09; } }
    else if (f > 3 && meu) som('land_squish', { b, v: f * 0.6 });
  }
  const A1 = V(), A2 = V(), VD = V(0, 0.1, 1), LD = V(), M = new THREE.Matrix4(), dentro = [];
  let nf = 0; function fogo(p, forca, dir, l) { // p ball place, dir where the tongues point (world)
    if (forca < 0.03 || nf >= MAXF) return; const f = fogos[nf++]; f.m.visible = true; f.uni.f.value = forca; f.uni.t.value = tempo; f.uni.l.value = l; A1.copy(dir).addScaledVector(VD, -dir.dot(VD)); if (A1.lengthSq() < 0.01) A1.set(0, 1, 0).addScaledVector(VD, -VD.y); A1.normalize(); LD.crossVectors(A1, VD); M.makeBasis(LD, A1, VD); f.m.quaternion.setFromRotationMatrix(M); f.m.position.copy(p).addScaledVector(VD, -0.3); return f;
  }

  function pessoa(p, dt, f, S) {
    const b = p.b, s = S.pessoas[p.k], desde = f - p.ult; p.vy -= 19 * dt;
    if (b.y > b.chao || p.vy > 0) { b.y += p.vy * dt; b.vy = p.vy; if (b.y <= b.chao) { b.y = b.chao; if (p.vy < -1.5) b.aperta(-p.vy * 0.8); p.vy = b.vy = 0; } } else p.vy = 0;
    if (p.festa && b.y <= b.chao + 0.01) { p.vy = 5; b.y += 0.02; b.estica(4); som('jump_boing', { b: quem(p.k) }); } if (p.festa) { b.ry += (Math.PI * 2 + Math.sin(tempo * 5) * 0.15 - b.ry) * Math.min(1, 7 * dt); }
    const mao = p.festa ? 0.75 : desde < 220 ? 1.05 : 0.8; b.bracoE = mist(b.bracoE ?? 0.8, mao, Math.min(1, 16 * dt)); b.bracoD = b.bracoE;
    // ball in the hand: pops up, swings until it is steady, sinks with the finger
    const nasce = cl((desde - 60) / 130), h = dt / 2; for (let i = 0; i < 2; i++) { p.voy += (((p.k ? 0 : S.dedo.y) - p.oy) * 320 - 17 * p.voy) * h; p.oy += p.voy * h; p.vox += (((p.k ? 0 : S.dedo.x) - p.dx) * 240 - 16 * p.vox) * h; p.dx += p.vox * h; } const ginga = R.balanco(f - s.ult, s.ult); p.ox = p.dx + ginga * GINGA * p.esc; // the swing the rule counts, drawn as it is
    if (nasce > 0 && !p.pegou) { p.pegou = true; p.voy += 3.4; b.aperta(1.6); p.giro += 1.3; }
    p.seq = s.seq; const alvo = s.seq >= R.QUENTE || s.virada ? 1 : s.seq * 0.22; if (alvo >= 1 && !p.aceso) { p.aceso = true; som('turbo_boost', { b: quem(p.k) }); if (!p.k) vibra([20, 20, 40]); solta(p.mao, 10, 4, PAL.sun); } else if (alvo < 1) p.aceso = false; p.calor += (alvo - p.calor) * Math.min(1, 12 * dt);
    if (S.acabou || p.festa) p.guarda = Math.max(0, (p.guarda ?? 1) - dt * 5); else p.guarda = 1; const e = nasce * (1 + 0.35 * Math.sin(nasce * Math.PI)) * p.guarda;
    A2.set(p.mao.x + p.ox, p.mao.y + p.oy + (b.y - b.chao) * 0.8 + (b.s - 1) * ORELHA[p.c.w] * p.tam + Math.sin(tempo * 3 + p.k) * 0.02, p.mao.z); return e > 0.01 ? e : 0;
  }
  const n1 = V(), v1 = V(); let nb = 0;
  function poe(p, escala, cor, quat) { O.position.copy(p); O.quaternion.copy(quat); O.scale.setScalar(escala); O.updateMatrix(); malha.setMatrixAt(nb, O.matrix); malha.setColorAt(nb, cor); nb++; }
  const QM = new THREE.Quaternion(), EU = new THREE.Euler();

  return {
    T, voando, avisos, alvo, lanca, fogos, camera: () => cam, solta, malha, brasas: brasas.m,
    /** S = { D, pessoas: [{seq}], dedo: {x, y} how my ball follows the finger, acabou } */
    quadro(dt, f, S) {
      tempo += dt; nb = nf = 0; dentro.length = 0; for (const g of fogos) g.m.visible = false; if (cam) VD.copy(cam.position).sub(alvo.position).normalize();
      R.cesta(Math.max(0, f), S.D, c1); const vx = dt > 0 ? (c1[0] - c0[0]) / dt : 0, vy = dt > 0 ? (c1[1] - c0[1]) / dt : 0; ace[0] = cl(dt > 0 ? (vx - vel[0]) / dt : 0, -30, 30); vel[0] = vx; vel[1] = vy; c0[0] = c1[0]; c0[1] = c1[1];
      if (c1[2] > 0.05 && !agacha) { agacha = true; som('grab_squeak', {}); } else if (!c1[2] && agacha) { agacha = false; if (f < S.D) som('dive_whoosh', {}); }
      // balls in flight
      for (let i = voando.length - 1; i >= 0; i--) {
        const o = voando[i], ms = f - o.v.t0, vida = Math.min(o.v.morre, o.v.fim + (o.v.caiu ? (o.k ? 420 : 560) : o.k ? 650 : 1000)); if (ms > vida || ms < -400) { voando.splice(i, 1); continue; }
        while (o.prox < o.v.ev.length && ms >= o.v.ev[o.prox][0]) evento(o, o.v.ev[o.prox++]);
        const m = Math.max(0, ms); pos(o, m, n1); pos(o, m + 16, v1).sub(n1).divideScalar(0.016); const mudou = v1.length(), t = cl(m / o.contato), et = o.k ? mist(T[o.k].esc * 0.94, 0.86, t) : 1, some = cl((vida - ms) / 200), nasce = o.lag ? cl((ms - o.lag) / 90) : 1;
        LD.set(v1.z, 0, -v1.x); if (LD.lengthSq() > 0.01) { QM.setFromAxisAngle(LD.normalize(), (o.v.caiu && m > o.v.caiu ? 0.4 : m < o.contato ? -1 : 1) * Math.min(12, mudou * 0.9) * dt); o.q.premultiply(QM); }
        if (o.v.caiu && m >= o.v.caiu - 30) { const ry = n1.y - c1[1]; if (ry < 0.4 && ry > -P.REDE_Y - 0.5) dentro.push({ x: n1.x - c1[0], y: ry, z: n1.z - R.ARO_Z }); }
        poe(n1, et * some * nasce, T[o.k].cor, o.q);
        if (o.arde) { const perto = cl((n1.distanceTo(alvo.position) - 1.1) / 2.6), pas = m < o.v.fim && perto > 0.1 && !(m > o.contato); fogo(n1, (pas ? perto : 0) * et * (o.k ? 0.85 : 1), v1.negate().normalize(), cl(mudou / 9, 0.5, 1.2) * (o.k ? 0.45 : 1) * (1 - cl((t - 0.14) / 0.3) * 0.88)); if (pas && t < 0.5 && (o.brasa -= dt) < 0) { o.brasa = o.k ? 0.14 : 0.035; const s = o.k ? 0.13 : 0.2; brasa(n1.x + (rnd() - 0.5) * 0.4, n1.y + (rnd() - 0.5) * 0.4, n1.z + 0.2, (rnd() - 0.5) * 0.8, 0.4, 0.5, s * (0.6 + rnd() * 0.6), 0.34 + rnd() * 0.2, [0xffd21f, 0xff8a1f, 0xff4f3a][Math.floor(rnd() * 3)]); } }
      }
      // people and the balls in their hands
      for (const p of T) { const e = pessoa(p, dt, f, S); if (e) { EU.set(0.45 + p.oy * 0.8, 0.25 + p.giro, -p.ox * 1.2); QM.setFromEuler(EU); poe(A2, e * p.esc, p.cor, QM); if (p.calor > 0.05) { n1.copy(A2); LD.set(p.vox * 0.05, 1, 0); v1.copy(LD); fogo(n1, Math.min(1, p.calor * 1.0) * p.esc * e, v1, p.calor * (p.k ? 0.45 : 0.9)); if (p.aceso && rnd() < dt * (p.k ? 4 : 9)) brasa(A2.x + (rnd() - 0.5) * 0.7, A2.y + 0.3, A2.z - 0.2, (rnd() - 0.5), 1.8, 0, 0.12, 0.45, rnd() < 0.5 ? 0xffd21f : 0xff8a1f); } } }
      malha.count = nb; malha.instanceMatrix.needsUpdate = true; malha.instanceColor.needsUpdate = true;
      // hoop, board, mast, net
      anda(dt, dentro); const ag = c1[2] * c1[2]; alvo.position.set(c1[0], c1[1] - 0.13 * ag, R.ARO_Z); alvo.scale.set(1 + 0.05 * ag, 1 - 0.07 * ag, 1); aro.G.rotation.set(mAx.p * 0.12, 0, mAz.p * 0.12); tab.G.rotation.set(mTx.p * 0.12, 0, mTz.p * 0.6 + mTx.p * 0); mastro.uni.uB.value.set(c1[0], alvo.position.y - R.ARO_Y, mMx.p + ag * 0.16 * Math.sin(tempo * 40));
      // last seconds: evening falls, the board blinks and the hoop turns gold
      const quer = f >= R.marcos(S.D).dobro ? 1 : 0; dobro += (quer - dobro) * Math.min(1, 3.5 * dt); noite.visible = dobro > 0.01; noite.material.uniforms.k.value = dobro * 0.96; luz.color.copy(antes.c).lerp(K.set(0xffc08a), dobro * 0.75); luz.intensity = antes.i * (1 - 0.12 * dobro); aro.uni.uQ.value = tab.uni.uQ.value = dobro; pisca = Math.max(0, pisca - dt * 1.6);
      for (let i = 0; i < P.LUZES; i++) { const corre = (Math.floor(tempo * (quer ? 9 : 5)) + i) % 3 === 0, on = quer || pisca > 0 ? corre : i % 2 === 0; tab.luz.setColorAt(i, K.set(on ? 0xffe14a : quer ? 0xff5a9e : 0xffffff)); } tab.luz.instanceColor.needsUpdate = true;
      estrelas.passo(dt); brasas.passo(dt); estrelas.m.visible = tempo < soltas.e; brasas.m.visible = tempo < soltas.b; treme *= Math.exp(-10 * dt); G.position.set(Math.sin(tempo * 71) * treme, Math.cos(tempo * 83) * treme, 0);
    },
    comemora(ks) { for (const p of T) if (ks.includes(p.k)) { p.festa = true; cara(p, true); } },
    festa(dt) { for (const p of T) if (p.festa && rnd() < dt * 12) solta(V(p.b.x, p.b.y + 1.8 * p.tam, p.b.z), 3, 4, rnd() < 0.5 ? PAL.sun : WHO[p.c.w].c); },
    fim() { for (const p of T) cara(p, true); Object.assign(sc, { left: antes.l, right: antes.r, top: antes.t, bottom: antes.b }); sc.updateProjectionMatrix(); luz.color.copy(antes.c); luz.intensity = antes.i; mastro.mat.dispose(); },
  };
}
